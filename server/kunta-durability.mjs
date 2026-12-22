import {ApiError} from './auth.mjs';

// Original references establish permanent weapons, masks and repair by
// Xiao Qiang. Capacity, wear rate and prices are local restoration rules.
export const capacity=20;
const fail=(code,message,status=409)=>{throw new ApiError(status,'KUNTA_REPAIR_'+code,message);};
export const repairFields=['action','requestId','expectedRevision','instanceId','scene','server',
 'confirmed','expectedDurability','expectedCoins','expectedOrders'];
export function validateRepair(body){
 if(body.confirmed!==true||!Number.isSafeInteger(body.server)||body.server<=0||
    !Number.isSafeInteger(body.expectedDurability)||body.expectedDurability<0||body.expectedDurability>=capacity||
    ![body.expectedCoins,body.expectedOrders].every(n=>Number.isSafeInteger(n)&&n>0))
  fail('FIELDS','请确认小强列出的修复费用。',400);
}
export function repairPrice(left,envoy){
 const lost=capacity-left;
 return lost>0?{coins:lost*(envoy?5:10),orders:Math.ceil(lost/5),envoy,regular:lost*10}:null;
}
export function createDurability({db,one,run,event,persist,write,activeTrial,now}){
 // No row means pristine, including all equipment from older saves.
 db.exec(`CREATE TABLE IF NOT EXISTS kunta_item_wear(
  account TEXT NOT NULL,instance_id TEXT NOT NULL,remaining INTEGER NOT NULL CHECK(remaining BETWEEN 0 AND ${capacity-1}),
  PRIMARY KEY(account,instance_id),
  FOREIGN KEY(account,instance_id) REFERENCES kunta_items(account,instance_id) ON DELETE CASCADE
 ) STRICT;`);
 const remaining=(account,id)=>one('SELECT remaining FROM kunta_item_wear WHERE account=? AND instance_id=?',account,id)?.remaining??capacity;
 function requireUsable(account,id){
  if(!remaining(account,id))fail('BROKEN','耐久已耗尽，请找使命之塔的小强训练师修复。');
 }
 function wear(account,state,loadout){
  const effects=[];
  for(const slot of ['weapon','mask']){
   const gear=loadout?.[slot];
   if(!gear||gear.maxDurability===undefined)continue; // An older, frozen battle.
   const id=gear.instanceId,before=remaining(account,id);
   if(!before||state.loadout[slot]!==id||gear.type!==slot||gear.durability!==before||gear.maxDurability!==capacity)
    fail('CHANGED','开战时的装备与当前记录不一致，请刷新。');
   const after=before-1;
   run(`INSERT INTO kunta_item_wear VALUES(?,?,?) ON CONFLICT(account,instance_id)
    DO UPDATE SET remaining=excluded.remaining`,account,id,after);
   if(!after)state.loadout[slot]=null;
   effects.push({slot,instanceId:id,itemId:gear.itemId,before,after,removed:after===0});
  }
  return effects;
 }
 function repair(profile,state,body,gear){
  const {account}=profile,time=now();
  if(!gear)fail('OWNERSHIP','请选择自己背包里的武器或面具。',403);
  const {itemId,instanceId}=gear,before=remaining(account,instanceId);
  const quote=repairPrice(before,!!activeTrial(account,time));
  if(!quote)fail('FULL','这件装备耐久已满，不必修复。');
  if(before!==body.expectedDurability||quote.coins!==body.expectedCoins||quote.orders!==body.expectedOrders)
   fail('PRICE','费用或耐久已经变化，请重新确认。');
  const {coins,orders,envoy}=quote;
  if(profile.coins<coins||(state.secretOrders??0)<orders)fail('FUNDS','盒币或密令不足，尚未修复。');
  const receipt={kind:'repair',itemId,instanceId,before,after:capacity,coins,orders,envoy,
   coinsAfter:profile.coins-coins,ordersAfter:state.secretOrders-orders};
  if(!event(account,'repair',body.requestId,receipt,time))throw Error('Duplicate repair effect');
  if(Number(run('DELETE FROM kunta_item_wear WHERE account=? AND instance_id=? AND remaining=?',account,instanceId,before).changes)!==1)
   fail('CHANGED','装备已变化，请重新查看。');
  profile.coins-=coins;state.secretOrders-=orders;state.revision++;
  persist(profile);write(account,state);
  return {repair:receipt};
 }
 return {wear,repair,requireUsable};
}
