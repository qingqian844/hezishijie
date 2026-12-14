import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
export const FARM_WATER_RULES=Object.freeze({unitPrice:100,currency:'coins',maxQuantity:99,capacity:99,source:{priceConfirmedByVideo:true,video:'t25/t26 35:31-35:35; w19 water10 to11'},capacityReconstructed:true});
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
export function createFarmWaterStore({db,one,run}){
  db.exec(`CREATE TABLE IF NOT EXISTS farm_water_purchases(
    id TEXT PRIMARY KEY REFERENCES farm_receipts(id),account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 99),cost INTEGER NOT NULL CHECK(cost=quantity*100),
    created_at INTEGER NOT NULL CHECK(created_at>=0),UNIQUE(account,request_id)) STRICT;`);
  const view=row=>({id:row.id,requestId:row.request_id,quantity:row.quantity,cost:row.cost,createdAt:row.created_at});
  function buy(profile,data,body,time){
    if(!Number.isSafeInteger(body.quantity)||body.quantity<1||body.quantity>99)fail(400,'INVALID_QUANTITY','购水数量必须为 1 至 99 的整数');
    if(typeof body.requestId!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(body.requestId))fail(400,'INVALID_REQUEST_ID','购水请求编号无效');
    const prior=one('SELECT * FROM farm_water_purchases WHERE account=? AND request_id=?',profile.account,body.requestId);
    if(prior){if(prior.quantity!==body.quantity)fail(409,'WATER_REQUEST_CONFLICT','这个编号已经用于另一笔购水');return {receiptId:prior.id,waterPurchase:view(prior),replayed:true,message:'这笔购水已经完成'};}
    if(profile.scene!=='farm'||profile.visitOwner&&profile.visitOwner!==profile.account)fail(403,'WATER_SCENE_REQUIRED','请回到自己的农场购买水');
    if(!Number.isSafeInteger(data.water)||data.water<0||data.water+body.quantity>FARM_WATER_RULES.capacity)fail(409,'WATER_CAPACITY','水已经充足，购买数量超出容量');
    const cost=body.quantity*FARM_WATER_RULES.unitPrice;if(profile.coins<cost)fail(409,'INSUFFICIENT_FUNDS','盒币不足');
    const id=randomUUID(),waterPurchase={id,requestId:body.requestId,quantity:body.quantity,cost,createdAt:time};profile.coins-=cost;data.water+=body.quantity;
    run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',id,profile.account,profile.account,'buyWater',0,JSON.stringify({waterPurchase}),time);
    run('INSERT INTO farm_water_purchases VALUES(?,?,?,?,?,?)',id,profile.account,body.requestId,body.quantity,cost,time);
    return {receiptId:id,waterPurchase,replayed:false,message:`购买了 ${body.quantity} 点水`};
  }
  return {buy};
}
