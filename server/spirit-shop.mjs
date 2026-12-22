import {ApiError} from './auth.mjs';
import {grantMedicines,medicineRows} from './spirit-medicines.mjs';

// 2012-06-05: choose the quantity in the nursery and use from the bag.
// The article's price table is missing. These are local single-effect
// supplies, priced above brewing. The double-effect bottle stays off sale.
const prices=Object.freeze({leaf:110,spring:180,berry:140});
const catalog=medicineRows({medicines:{leaf:1,spring:1,berry:1}});
const fields=['action','medicineId','quantity','currency','unitPrice','expectedCoins','expectedStock',
 'version','server','confirmed','requestId'];
const nonnegative=n=>Number.isSafeInteger(n)&&n>=0;
const fail=(code,message,status=409)=>{throw new ApiError(status,'SPIRIT_SHOP_'+code,message);};
const version=1,limit=99;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

export function createSpiritShop({db,one,run,transaction,requireProfile,getLiveActor,read,write,persist,now}){
 db.exec(`CREATE TABLE IF NOT EXISTS spirit_shop_purchases (
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   request_id TEXT NOT NULL,
   intent TEXT NOT NULL,
   receipt TEXT NOT NULL CHECK(json_valid(receipt)),
   PRIMARY KEY(account,request_id)
 ) STRICT;`);
 function here(account,context,server){
  const p=requireProfile(account);
  const actor=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
  if(!actor||p.scene!=='spiritRoom'||actor.scene!==p.scene||actor.server!==p.server||
     (server!==undefined&&p.server!==server)||actor.owner!==account||(p.visitOwner||account)!==account||
     actor.teamId||p.visitTeamId)fail('ROOM','请在本人精灵小屋的原站台购买。');
  if(!nonnegative(p.coins))fail('DATA','请重新核对盒币。');
  return p;
 }
 function stock(data,id){
  const n=data.medicines?.[id]??0;
  if(!nonnegative(n))fail('DATA','请重新核对药品数量。');
  return n;
 }
 function view(profile,data,extra={}){
  const {account,scene,server,coins}=profile;
  const last=one('SELECT receipt FROM spirit_shop_purchases WHERE account=? ORDER BY rowid DESC LIMIT 1',account);
  const rows=catalog.map(({id,name,hp,mp})=>({id,name,hp,mp,unitPrice:prices[id],stock:stock(data,id)}));
  return {profile,serverTime:now(),shop:{account,scene,server,coins,currency:'coins',version,limit,rows,
    last:last?JSON.parse(last.receipt):null},...extra};
 }
 function getSpiritShop(account,context){
  return transaction(()=>view(here(account,context),read(account)));
 }
 function spiritShopAction(account,body,context){
  if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).some(k=>!fields.includes(k))||
     body.action!=='buy'||body.confirmed!==true||body.version!==version||typeof body.medicineId!=='string'||
     !Object.hasOwn(prices,body.medicineId)||body.currency!=='coins'||!nonnegative(body.unitPrice)||
     !nonnegative(body.expectedCoins)||!nonnegative(body.expectedStock)||!nonnegative(body.quantity)||
     body.quantity<1||body.quantity>limit||!Number.isSafeInteger(body.server)||body.server<1||
     typeof body.requestId!=='string'||!uuid.test(body.requestId))
   fail('FIELDS','请确认药品、数量和单价。',400);
  const {requestId,medicineId:id,quantity}=body;
  const intent=JSON.stringify(fields.map(k=>body[k]));
  return transaction(()=>{
   const profile=here(account,context,body.server);
   const old=one('SELECT intent,receipt FROM spirit_shop_purchases WHERE account=? AND request_id=?',account,requestId);
   if(old&&old.intent!==intent)fail('CONFLICT','此订单号已用于不同的购买。');
   const data=read(account);
   if(old)return view(profile,data,{receipt:JSON.parse(old.receipt),replayed:true});
   const before=stock(data,id),coinsBefore=profile.coins,unitPrice=prices[id],total=unitPrice*quantity;
   if(body.unitPrice!==unitPrice||before!==body.expectedStock||coinsBefore!==body.expectedCoins)
    fail('CHANGED','余额、单价或库存发生变化，请刷新后确认。');
   if(total>coinsBefore)fail('COINS','盒币不足，请减少购买数量。');
   grantMedicines(data,[{id,count:quantity}]);
   profile.coins-=total;
   const receipt={requestId,version,medicineId:id,quantity,currency:'coins',unitPrice,total,before,after:stock(data,id),
    coinsBefore,coinsAfter:profile.coins,server:profile.server,at:now()};
   write(account,data);persist(profile);
   run('INSERT INTO spirit_shop_purchases VALUES(?,?,?,?)',account,requestId,intent,JSON.stringify(receipt));
   return view(profile,data,{receipt,replayed:false});
  });
 }
 return {getSpiritShop,spiritShopAction};
}
