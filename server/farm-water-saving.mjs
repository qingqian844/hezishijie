import {ApiError} from './auth.mjs';
import {FARM_WATER_RULES} from './farm-water-store.mjs';

// 7k7k 168827: one drop for each different friend's leaking tap, at most 20.
// No reset period is known. Count successful credits over the account's lifetime.
const limit=20;
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
export function createFarmWaterSaving({db,getLiveActor}){
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS farm_tap_request
    ON farm_receipts(actor,json_extract(detail,'$.requestId'))
    WHERE action='closeWater' AND json_type(detail,'$.savedDrop')='object';
    CREATE UNIQUE INDEX IF NOT EXISTS farm_tap_credit ON farm_receipts(actor,owner)
    WHERE action='closeWater' AND json_extract(detail,'$.savedDrop.quantity')=1;`);
  const prior=db.prepare(`SELECT id,owner,detail FROM farm_receipts WHERE actor=? AND action='closeWater'
    AND json_type(detail,'$.savedDrop')='object' AND json_extract(detail,'$.requestId')=?`);
  const credits=db.prepare(`SELECT count(*) AS collected,coalesce(max(owner=?),0) AS claimed
    FROM farm_receipts WHERE actor=? AND action='closeWater' AND json_extract(detail,'$.savedDrop.quantity')=1`);
  function view(account,owner){
    const {collected,claimed}=credits.get(owner,account);
    return {owner,collected,limit,claimed:!!claimed,capacity:FARM_WATER_RULES.capacity};
  }
  function check(profile,context,body,visitor,host){
    const {owner,server,round,requestId}=body;
    if(owner===profile.account||!Number.isSafeInteger(server)||!Number.isSafeInteger(round)||round<0||
       typeof requestId!=='string'||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(requestId))
      fail(400,'FARM_TAP_ORDER','请重新查看好友的水龙头。');
    const actor=context?.sessionId&&getLiveActor?.(profile.account,{sessionId:context.sessionId});
    if(profile.scene!=='farm'||profile.server!==server||profile.visitOwner!==owner||profile.visitTeamId!=null||
       actor?.scene!=='farm'||actor.server!==server||actor.owner!==owner||actor.teamId!=null)
      fail(409,'FARM_TAP_VISIT','请在好友农场等场景同步后再帮忙。');
    const old=prior.get(profile.account,requestId);
    if(old){
      const detail=JSON.parse(old.detail),drop=detail.savedDrop;
      if(old.owner!==owner||drop.server!==server||drop.round!==round)
        fail(409,'FARM_TAP_CONFLICT','这笔节水记录属于另一次帮忙。');
      return {replay:{receiptId:old.id,...detail,replayed:true,message:drop.quantity?'上次帮忙已收到一滴水。':'上次已经帮忙关好水龙头。'}};
    }
    if(!host.tap.leaking||host.tap.totalClosed!==round)
      fail(409,'FARM_TAP_CHANGED','漏水状态有变化，先看看水龙头吧。');
    const {claimed,collected}=view(profile.account,owner);
    const reason=claimed?'claimed':collected>=limit?'limit':'first';
    const quantity=Number(reason==='first'),before=visitor.water;
    if(!Number.isSafeInteger(before)||before<0||before+quantity>FARM_WATER_RULES.capacity)
      fail(409,'FARM_TAP_FULL','水已经满了，先回自己的农场用掉一滴吧。');
    visitor.water+=quantity;
    return {savedDrop:{server,round,quantity,reason,before,after:visitor.water,collected:collected+quantity,limit}};
  }
  return {view,check};
}
