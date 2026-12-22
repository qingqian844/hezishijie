import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {CATALOG} from './catalog.mjs';

// Episode 2, 11:49 / 11:53 / 12:00. The public catalog stays preview-only.
// Personal trial eligibility, permanent ownership and no resale are local.
const ids=new Set(['10075','10224','paopaotun','10196','10192','10191']);
const hats=CATALOG.filter(r=>ids.has(r.id)&&r.category==='caps'&&r.currency==='coins'&&
  r.previewReason==='membership-unavailable'&&r.purchasable===false&&Number.isSafeInteger(r.price)&&r.price>0);
export const envoyHats=Object.freeze(hats.map(({id,name,price})=>Object.freeze({id,name,price})));
const fail=(code,msg)=>{throw new ApiError(409,code,msg);};

export function createEnvoyHats({db,reserved,persist,shopPurchased}){
  db.exec(`CREATE TABLE IF NOT EXISTS envoy_hat_sales(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    item TEXT NOT NULL,request_id TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),
    PRIMARY KEY(account,item),UNIQUE(account,request_id)
  ) STRICT;`);
  const prior=db.prepare('SELECT detail FROM envoy_hat_sales WHERE account=? AND request_id=?');
  const paid=db.prepare('SELECT 1 FROM envoy_hat_sales WHERE account=? AND item=?');
  const save=db.prepare('INSERT INTO envoy_hat_sales VALUES(?,?,?,?)');

  function replay({profile},body){
    const row=prior.get(profile.account,body.requestId);
    if(!row)return null;
    const receipt=JSON.parse(row.detail);
    if(body.action!=='buyHat'||receipt.itemId!==body.itemId||receipt.price!==body.price||
      receipt.week!==body.week||receipt.ticket!==body.ticket)
      fail('ENVOY_CONFLICT','请核对原来的盒帽订单。');
    return {profile,receipt,replayed:true};
  }

  function buy({profile,envoy,serverTime},body){
    const hat=hats.find(r=>r.id===body.itemId);
    if(!hat||hat.price!==body.price||envoy.ticket!==body.ticket)
      fail('ENVOY_CHANGED','密使体验或盒帽标价有变化，请重新打开商城。');
    const {account,coins:before,inventory:{caps}}=profile;
    const same=[hat.id,...(hat.aliases||[])];
    if(caps.some(r=>same.includes(String(r[0])))||paid.get(account,hat.id))
      fail('ALREADY_OWNED','你已经拥有这顶盒帽。');
    if(same.some(id=>reserved?.(account,id)))
      fail('FLEA_ITEM_RESERVED','这顶盒帽还在跳蚤市场托管。');
    if(caps.length>=10000)fail('ENVOY_FULL','请先整理盒帽栏。');
    if(!Number.isSafeInteger(before)||before<hat.price)fail('INSUFFICIENT_FUNDS','盒币不足。');
    profile.coins-=hat.price;
    caps.push([hat.id,hat.name,0,'Infinity','envoy-shop-v1']);
    const receipt={...body,id:randomUUID(),account,name:hat.name,before,after:profile.coins,
      currency:'coins',claimedAt:serverTime,changed:true};
    save.run(account,hat.id,body.requestId,JSON.stringify(receipt));
    shopPurchased(profile,{itemId:hat.id,receiptId:receipt.id});
    persist(profile);
    return {profile,receipt,replayed:false};
  }
  return {replay,buy};
}
