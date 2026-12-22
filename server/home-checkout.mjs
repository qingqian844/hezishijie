import {createHash,randomUUID} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {envoyFurniture} from './video-furniture.mjs';
import {FURNITURE,LIFE_RULES} from './life-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const catalog=new Map(FURNITURE.map(row=>[row.id,row]));
const allowed=['action','itemId','quantity','currency','price','requestId'];
const giftFields=[...allowed,'recipient','message'];
const envoyFields=[...allowed,'envoyUntil','room'];
function checkEnvoy(profile,body,time,context,activeTrial,getLiveActor){
  const {account,scene,server,visitOwner}=profile;
  const actor=context?.sessionId&&getLiveActor?.(account,{sessionId:context.sessionId});
  if(!actor||actor.scene!==scene||body.room!==scene||actor.server!==server||
     !['home','homeEarly',...LIFE_RULES.homeRooms].includes(scene)||
     (visitOwner&&visitOwner!==account)||(actor.owner||'')!==(visitOwner||'')||
     profile.visitTeamId!=null||actor.teamId!=null)
    fail(409,'HOME_ENVOY_ROOM','请在自己的小家里重新打开家居店。');
  if(body.envoyUntil<=time||activeTrial?.(account,time)?.expiresAt!==body.envoyUntil)
    fail(409,'HOME_ENVOY_CHANGED','密使体验已结束或已变更，请重新打开家居店。');
}

export function giftAddress(account,body) {
  const recipient=requireAccount(body.recipient),message=body.message??'';
  if(recipient===account)fail(400,'GIFT_SELF','请选择其他盒子作为收件人');
  if(typeof message!=='string'||Array.from(message).length>120||/[\u0000-\u001f\u007f]/.test(message))
    fail(400,'INVALID_GIFT_MESSAGE','礼物寄语最多 120 个字，请勿输入控制字符');
  return {recipient,message:message.trim()};
}

// Buying for a friend is not an inventory transfer. Charge once, grant only
// to the intended recipient, and commit stock, mail and payment together.
// The request hash binds the *whole* intent, not just a crystal shop SKU.
export function createHomeCheckout({activeTrial,getLiveActor,db,one,run,transaction,now,requireProfile,persist,missionHooks,
  purchaseBoxCrystalItem,getBoxCrystals,resolveVisit,readHome,homeView,giftView}) {
  db.exec('CREATE TABLE IF NOT EXISTS home_furniture_orders('+
    'account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,'+
    'request_hash TEXT NOT NULL,receipt TEXT NOT NULL,PRIMARY KEY(account,request_id)) STRICT');

  return function checkout(account,body,context) {
    const gifting=body.action==='checkoutGift';
    const red=!gifting&&envoyFurniture(body.itemId);
    const fields=gifting?giftFields:red?envoyFields:allowed;
    if(Array.isArray(body)||Object.keys(body).some(key=>!fields.includes(key)))
      fail(400,'UNKNOWN_FIELD','请求包含不允许修改的字段');
    if(typeof body.requestId!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(body.requestId))
      fail(400,'INVALID_REQUEST_ID','购买编号无效，请重新打开商店');
    const requestId=body.requestId.toLowerCase();
    const {itemId,quantity,price,currency}=body;
    if(!Number.isSafeInteger(quantity)||quantity<1||quantity>LIFE_RULES.maxQuantity)
      fail(400,'INVALID_QUANTITY','请确认购买数量');
    if(typeof itemId!=='string'||!Number.isSafeInteger(price)||price<=0||!['coins','crystals'].includes(currency))
      fail(400,'INVALID_HOME_QUOTE','商品或报价无效，请重新打开商店');
    const {recipient,message}=gifting?giftAddress(account,body):{recipient:null,message:''};
    const intent=[itemId,quantity,price,currency,recipient,message];
    if(red){
      // Legacy clients have only a preview and must never charge for it.
      if(!Number.isSafeInteger(body.envoyUntil)||typeof body.room!=='string')
        fail(404,'FURNITURE_NOT_FOUND','这件家具只供密使在家居店购买。');
      intent.push(body.envoyUntil,body.room);
    }
    const hash=createHash('sha256').update(JSON.stringify(intent)).digest('hex');

    return transaction(()=>{
      const profile=requireProfile(account),time=now();
      function response(receipt,receiver,wallet,replayed=false) {
        const gift=receipt.giftId?giftView(one('SELECT * FROM home_gifts WHERE id=?',receipt.giftId)):null;
        return {profile,home:homeView(profile,readHome(account),time),serverTime:time,
          purchaseReceipt:receipt,receiptId:receipt.id,replayed,
          ...(wallet?{boxCrystals:wallet}:{}),...(gift?{gift}:{}),...(receiver?{recipientProfile:receiver}:{}),
          message:gift?'礼物已经送出':'商品已放入家具仓库'};
      }
      const old=one('SELECT request_hash,receipt FROM home_furniture_orders WHERE account=? AND request_id=?',account,requestId);
      if(old){
        if(old.request_hash!==hash)fail(409,'HOME_ORDER_CONFLICT','该编号已经用于另一笔订单');
        return response(JSON.parse(old.receipt),null,currency==='crystals'?getBoxCrystals(account).boxCrystals:null,true);
      }
      if(red)checkEnvoy(profile,body,time,context,activeTrial,getLiveActor);
      const item=red||catalog.get(itemId);
      if(!item)fail(404,'FURNITURE_NOT_FOUND','家具不存在');
      if(currency!==(item.currency||'coins')||price!==item.price)
        fail(409,'HOME_PRICE_CHANGED','商品价格已变化，请重新打开商店');
      const cost=item.price*quantity;
      if(!Number.isSafeInteger(cost)||cost<=0)fail(409,'INVALID_HOME_PRICE','商品价格无效');
      if(currency==='crystals'&&(quantity!==1||!purchaseBoxCrystalItem||!getBoxCrystals))
        fail(400,'INVALID_PREMIUM_FURNITURE','盒晶家具每次购买一件，请重新确认');
      if(gifting){
        if(!resolveVisit)fail(403,'VISIT_FORBIDDEN','请先和对方成为好友');
        resolveVisit(account,recipient,'home');
      }
      const receiver=gifting?requireProfile(recipient):null,stock=(receiver||profile).inventory.furniture;
      if(stock.length+quantity>LIFE_RULES.maxFurniture)
        fail(409,gifting?'RECIPIENT_CAPACITY':'FURNITURE_CAPACITY',gifting?'对方的家具仓库已满':'家具仓库已满');

      let id,wallet;
      if(currency==='crystals'){
        const sku={id:'home-'+item.id,name:item.name,currency,price:item.price,purchasable:true};
        const paid=purchaseBoxCrystalItem(account,{requestId,itemId:sku.id,currency,price},{
          resolveItem:()=>sku,grantItem:()=>{} // grant below in the same transaction, possibly to a friend
        });
        if(paid.replayed)fail(409,'HOME_ORDER_CONFLICT','请检查上一笔订单记录');
        id=paid.receipt.id;wallet=paid.boxCrystals;
      }else{
        if(profile.coins<cost)fail(409,'INSUFFICIENT_FUNDS','盒币不足');
        profile.coins-=cost;id=randomUUID();
      }
      for(let i=0;i<quantity;i++)stock.push([item.id,item.name,0,'Infinity']);
      const receipt={id,requestId,itemId,quantity,price,currency,cost,purchasedAt:time};
      if(red)Object.assign(receipt,{account,envoyUntil:body.envoyUntil,room:body.room});
      if(gifting){
        receipt.giftId=randomUUID();receipt.recipient=recipient;
        run('INSERT INTO home_gifts VALUES(?,?,?,?,?,?,?,?,?,?,NULL)',receipt.giftId,account,recipient,
          profile.name,receiver.name,item.id,item.name,quantity,message,time);
        persist(receiver);
      }else{
        missionHooks?.homePurchased?.(profile,{itemId,quantity,receiptId:id});
      }
      persist(profile);
      run('INSERT INTO home_furniture_orders VALUES(?,?,?,?)',account,requestId,hash,JSON.stringify(receipt));
      return response(receipt,receiver,wallet);
    });
  };
}
