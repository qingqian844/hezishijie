import {ApiError} from './auth.mjs';
import {grantMedicines,medicineRows,SUMMER_KIT} from './spirit-medicines.mjs';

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

export function createSpiritShop({activeTrial=()=>null,egg,needsStarter,hasEggSpace,purchaseBoxCrystalItem,getBoxCrystals,
 db,one,run,transaction,requireProfile,getLiveActor,read,write,persist,now}){
 db.exec(`CREATE TABLE IF NOT EXISTS spirit_shop_purchases (
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   request_id TEXT NOT NULL,
   intent TEXT NOT NULL,
   receipt TEXT NOT NULL CHECK(json_valid(receipt)),
   PRIMARY KEY(account,request_id)
 ) STRICT;
 CREATE UNIQUE INDEX IF NOT EXISTS one_sprout_egg ON spirit_shop_purchases(account)
  WHERE json_extract(receipt,'$.action')='sproutEgg';
 CREATE TABLE IF NOT EXISTS spirit_summer_kits (
   account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
   request_id TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt))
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
 // July 12–25, self-activation only (7k7k 500583). Locally, an active
 // personal trial qualifies once. No purchase, transfer or monthly reset.
 function summer(account,data,time){
  const old=one('SELECT receipt FROM spirit_summer_kits WHERE account=?',account);
  const until=activeTrial(account,time)?.expiresAt??null;
  const rows=SUMMER_KIT.map(({id,name,hp,mp,count})=>({id,name,hp,mp,count,stock:stock(data,id)}));
  return {until,rows,claim:old?JSON.parse(old.receipt):null};
 }
 function takeSummer(account,body,context){
  const {version:v,requestId,server,until}=body;
  if(Array.isArray(body)||body.confirmed!==true||v!==version||typeof requestId!=='string'||!uuid.test(requestId)||
     !Number.isSafeInteger(server)||server<1||!nonnegative(until)||until===0||
     Object.keys(body).some(k=>!['action','requestId','version','server','confirmed','until'].includes(k)))
   fail('FIELDS','请确认自己的密使体验和夏日礼包。',400);
  return transaction(()=>{
   const profile=here(account,context,server),time=now(),data=read(account);
   const gift=summer(account,data,time),old=gift.claim;
   if(one('SELECT 1 FROM spirit_shop_purchases WHERE account=? AND request_id=?',account,requestId))
    fail('CONFLICT','此单号已经用于商城购买。');
   if(old){
    if(old.requestId!==requestId)fail('TAKEN','每人限领一份，请刷新查看。');
    if(old.until!==until||old.server!==server)fail('CONFLICT','请核对原来的领取单。');
    return view(profile,data,{receipt:old,replayed:true});
   }
   if(gift.until===null)fail('EXPIRED','请先领取本人的免费密使体验。');
   if(gift.until!==until)fail('CHANGED','体验时间变了，请刷新后重新确认。');
   grantMedicines(data,SUMMER_KIT);
   const items=gift.rows.map(({id,stock:before})=>({id,before,after:stock(data,id)}));
   const receipt={action:'summerKit',requestId,version,account,server,at:time,until,items};
   write(account,data);persist(profile);
   run('INSERT INTO spirit_summer_kits VALUES(?,?,?)',account,requestId,JSON.stringify(receipt));
   return view(profile,data,{receipt,replayed:false});
  });
 }
 // Hezi News 254 (1 May 2013) documents the 20% discount and currency.
 // Five is the smallest whole-crystal base yielding a whole sale price.
 // Do not infer a purchase deadline from the separate top-up promotion.
 const bookItem=Object.freeze({id:'spirit-bookworm-egg',name:'小书虫精灵蛋',shopChannel:'spiritRoom',
  currency:'crystals',purchasable:true,listPrice:5,price:4});
 const bookFields=['action','requestId','version','server','confirmed','currency','price','expectedBalance','walletRevision'];
 function bookOffer(profile,data,boxCrystals){
  const {account}=profile;
  const last=one(`SELECT receipt FROM spirit_shop_purchases WHERE account=? AND
    json_extract(receipt,'$.action')='bookwormEgg' ORDER BY rowid DESC LIMIT 1`,account);
  const eggs=data.eggs.filter(e=>e.id==='bookworm').map(e=>e.eggId);
  return {id:'bookworm',price:bookItem.price,listPrice:bookItem.listPrice,currency:bookItem.currency,
    boxCrystals,starter:needsStarter(profile,data),space:hasEggSpace(profile,data),eggs,
    last:last?JSON.parse(last.receipt):null,localPrice:true};
 }
 function buyBookworm(account,body,context){
  const {action,version:v,requestId,server,price,currency,expectedBalance,walletRevision}=body;
  if(Array.isArray(body)||body.confirmed!==true||v!==version||typeof requestId!=='string'||!uuid.test(requestId)||
    !Number.isSafeInteger(server)||server<1||price!==bookItem.price||currency!==bookItem.currency||
    !nonnegative(expectedBalance)||!nonnegative(walletRevision)||Object.keys(body).some(k=>!bookFields.includes(k)))
   fail('FIELDS','请核对小书虫精灵蛋和盒晶报价。',400);
  const intent=JSON.stringify(bookFields.map(k=>body[k]));
  return transaction(()=>{
   const profile=here(account,context,server);
   if(one('SELECT 1 FROM spirit_summer_kits WHERE account=? AND request_id=?',account,requestId))
    fail('CONFLICT','此单号已经用于夏日赠礼。');
   const old=one('SELECT intent,receipt FROM spirit_shop_purchases WHERE account=? AND request_id=?',account,requestId);
   if(old&&old.intent!==intent)fail('CONFLICT','此订单号已经用于另一笔购买。');
   const data=read(account);
   if(old)return view(profile,data,{receipt:JSON.parse(old.receipt),replayed:true});
   const offer=bookOffer(profile,data,getBoxCrystals(account).boxCrystals);
   if(offer.starter)fail('STARTER','请先免费领取初始精灵蛋。');
   if(!offer.space)fail('SPACE','请先给小书虫留一个精灵仓库位置。');
   if(expectedBalance!==offer.boxCrystals.balance||walletRevision!==offer.boxCrystals.revision)
    fail('CHANGED','盒晶余额有变化，请重新确认。');
   let delivered;
   const paid=purchaseBoxCrystalItem(account,{requestId,itemId:bookItem.id,price,currency},{
    resolveItem:id=>id===bookItem.id?bookItem:null,
    grantItem:owner=>{
     delivered=egg(owner,data,'bookworm',false,'manual');
     write(account,data);persist(owner);
    }
   });
   if(paid.replayed||!delivered)fail('CONFLICT','请核对盒晶原单。');
   const r=paid.receipt;
   const receipt={action,requestId,version,server,eggId:delivered.eggId,at:r.createdAt,paymentId:r.id,
    currency,price:r.crystalsSpent,before:r.balanceBefore,after:r.balanceAfter,walletRevision:r.walletRevision};
   run('INSERT INTO spirit_shop_purchases VALUES(?,?,?,?)',account,requestId,intent,JSON.stringify(receipt));
   return view(paid.profile,data,{receipt,replayed:false});
  });
 }
 // 20 June – 3 July 2013 (7k7k 588810 and 589314). As for the
 // medicine kit, a personal free trial replaces a paid activation in
 // this year-round replay. The egg is a separate once-only gift.
 const sproutClaim=account=>one(`SELECT receipt FROM spirit_shop_purchases WHERE account=?
   AND json_extract(receipt,'$.action')='sproutEgg'`,account);
 function sproutOffer(profile,data,until){
  const old=sproutClaim(profile.account),claim=old?JSON.parse(old.receipt):null;
  return {id:'sprout',until,claim,starter:needsStarter(profile,data),space:hasEggSpace(profile,data),
   waiting:!!claim&&data.eggs.some(e=>e.id==='sprout'&&e.eggId===claim.eggId)};
 }
 const sproutFields=['action','requestId','version','server','confirmed','until'];
 function takeSprout(account,body,context){
  const {action,requestId,server,until}=body;
  if(Array.isArray(body)||body.confirmed!==true||body.version!==version||typeof requestId!=='string'||
     !uuid.test(requestId)||!nonnegative(server)||!server||!nonnegative(until)||!until||
     Object.keys(body).some(k=>!sproutFields.includes(k)))fail('FIELDS','请确认小绿芽和本人的密使体验。',400);
  const intent=JSON.stringify(sproutFields.map(k=>body[k]));
  return transaction(()=>{
   const profile=here(account,context,server),data=read(account),time=now();
   if(one('SELECT 1 FROM spirit_summer_kits WHERE account=? AND request_id=?',account,requestId))
    fail('CONFLICT','此单号已经用于夏日赠礼。');
   const old=one('SELECT intent,receipt FROM spirit_shop_purchases WHERE account=? AND request_id=?',account,requestId);
   if(old){
    if(old.intent!==intent)fail('CONFLICT','请核对小绿芽原单。');
    return view(profile,data,{receipt:JSON.parse(old.receipt),replayed:true});
   }
   const offer=sproutOffer(profile,data,activeTrial(account,time)?.expiresAt??null);
   if(offer.claim)fail('TAKEN','已经领过小绿芽，请查看领取记录。');
   if(!offer.until)fail('EXPIRED','请先领取本人的免费密使体验。');
   if(offer.until!==until)fail('CHANGED','体验时间变了，请刷新后重新确认。');
   if(offer.starter)fail('STARTER','请先免费领取初始精灵蛋。');
   if(!offer.space)fail('SPACE','请先给小绿芽腾出一个仓库位置。');
   const {eggId}=egg(profile,data,'sprout',false,'manual');
   const receipt={action,requestId,version,account,server,id:'sprout',eggId,until,at:time};
   write(account,data);persist(profile);
   run('INSERT INTO spirit_shop_purchases VALUES(?,?,?,?)',account,requestId,intent,JSON.stringify(receipt));
   return view(profile,data,{receipt,replayed:false});
  });
 }
 function view(profile,data,extra={}){
  const {account,scene,server,coins}=profile;
  const last=one(`SELECT receipt FROM spirit_shop_purchases WHERE account=? AND
    json_extract(receipt,'$.medicineId') IS NOT NULL ORDER BY rowid DESC LIMIT 1`,account);
  const rows=catalog.map(({id,name,hp,mp})=>({id,name,hp,mp,unitPrice:prices[id],stock:stock(data,id)}));
  const serverTime=now(),gift=summer(account,data,serverTime);
  return {profile,serverTime,shop:{account,scene,server,coins,currency:'coins',version,limit,rows,
    summer:gift,sprout:sproutOffer(profile,data,gift.until),bookworm:bookOffer(profile,data,getBoxCrystals(account).boxCrystals),
    last:last?JSON.parse(last.receipt):null},...extra};
 }
 function getSpiritShop(account,context){
  return transaction(()=>view(here(account,context),read(account)));
 }
 function spiritShopAction(account,body,context){
  if(body?.action==='sproutEgg')return takeSprout(account,body,context);
  if(body?.action==='bookwormEgg')return buyBookworm(account,body,context);
  if(body?.action==='summerKit')return takeSummer(account,body,context);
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
   if(one('SELECT 1 FROM spirit_summer_kits WHERE account=? AND request_id=?',account,requestId))
    fail('CONFLICT','此单号已经用于夏日赠礼。');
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
