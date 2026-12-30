import {ApiError} from './auth.mjs';

// 5068 guide 117141. A card moves once by the confirmed distance.
// The wallet is the existing local crystal ledger, never a real payment.
export const castleCardPrice=19;
const fail=(code,message,status=409)=>{throw new ApiError(status,code,message);};
const number=n=>Number.isSafeInteger(n)&&n>=0;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const compact=/^([a-f0-9]{8})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{12})$/;
export function checkCastleOrder(account,b){
 if(b.owner!==account)fail('CASTLE_OWNER','当前盒号已变化，请重读幽灵古堡。');
 if(typeof b.requestId!=='string'||!uuid.test(b.requestId)&&!compact.test(b.requestId))
  fail('CASTLE_ORDER','请重新核对随心卡单号。',400);
 if(b.action==='checkCastleCard')return;
 if(!number(b.distance)||b.distance<1||b.distance>6||b.price!==castleCardPrice||
    b.currency!=='crystals'||!number(b.balance)||!number(b.walletRevision)||!number(b.steps))
  fail('CASTLE_QUOTE','请确认前进一至六步和 19 盒晶的报价。',400);
}

// Look up a committed action by its exact ID, including after a different
// move, a restart or a station change. A miss never retries the purchase.
export function castleCardLookup(one,account,requestId){
 const row=one('SELECT result FROM kunta_actions WHERE account=? AND request_id=?',account,requestId);
 if(!row)return null;
 const r=JSON.parse(row.result).castleRoll;
 if(r?.source!=='card'||r.requestId!==requestId||r.payment?.owner!==account||r.payment.requestId!==requestId)
  fail('KUNTA_REQUEST_CONFLICT','操作编号已用于其他请求。');
 return r;
}
// Called after board validation, within the Kunta write transaction.
// No consumable enters the bag. The single use and ledger share the commit.
export function payCastleCard(account,b,wallet,pay){
 checkCastleOrder(account,b);
 if(typeof pay!=='function'||!wallet||wallet.revision!==b.walletRevision||wallet.balance!==b.balance)
  fail('CASTLE_QUOTE','盒晶余额或原报价已变，请重读后再选。');
 if(wallet.balance<castleCardPrice)fail('BOX_CRYSTAL_INSUFFICIENT','随心卡需要 19 盒晶，也可以免费收集六把钥匙。');
 const requestId=b.requestId.replace(compact,'$1-$2-$3-$4-$5');
 const item={id:'castle-card:'+b.rolls+':'+b.steps+':'+b.distance,name:'随心卡 · 前进 '+b.distance+' 步',
  price:castleCardPrice,currency:'crystals',purchasable:true,shopChannel:'kuntaCastle'};
 let applied=false;
 const paid=pay(account,{requestId,itemId:item.id,currency:item.currency,price:item.price},{
  resolveItem:id=>id===item.id?item:null,
  grantItem(){applied=true;}
 });
 const r=paid?.receipt,w=paid?.boxCrystals;
 if(!applied||paid.replayed||r?.kind!=='shopPurchase'||!uuid.test(r.id)||r.requestId!==requestId||
    r.currency!==item.currency||r.itemId!==item.id||r.crystalsSpent!==castleCardPrice||
    r.balanceBefore!==wallet.balance||r.balanceAfter!==wallet.balance-castleCardPrice||
    r.walletRevision!==wallet.revision+1||!number(r.createdAt)||
    w?.revision!==r.walletRevision||w.balance!==r.balanceAfter||w.mallPoints!==wallet.mallPoints)
  fail('CASTLE_PAYMENT','随心卡付款未能核对，请重读古堡。');
 return {owner:account,requestId:b.requestId,paymentId:r.id,currency:item.currency,price:item.price,
  balanceBefore:r.balanceBefore,balanceAfter:r.balanceAfter,walletRevisionBefore:wallet.revision,
  walletRevisionAfter:r.walletRevision,at:r.createdAt};
}
