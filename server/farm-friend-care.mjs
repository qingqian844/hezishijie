import {ApiError} from './auth.mjs';
import {CROPS,LIFE_RULES as RULES} from './life-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const ordinary=new Set(CROPS.map(row=>row.id));
const fields=['action','owner','server','plot','cropId','plantedAt','requestId'];
export const FRIEND_CARE_ACTIONS={friendWater:fields,friendSun:fields};

// Hosts and visitors resolve the very same two needs. The 2012 guides give
// one crystal per need. Who supplies the water/sun is our local convention.
export function tendPlant(data,plot,resource,time,crystals){
  const water=resource==='water',flag=water?'watered':'sunned';
  if(time>=plot.readyAt)fail(409,'CROP_ALREADY_READY','作物已经成熟，可以收获了');
  if(plot[flag])fail(409,'CARE_ALREADY_DONE',water?'这株作物已经浇过水了':'这株作物已经照料过阳光了');
  if(data[resource]<1)fail(409,'RESOURCE_EMPTY',water?'水用完了，稍后会补充':'阳光用完了，稍后会补充');
  data[resource]--;
  plot[flag]=true;
  const {growthMs,careReduction}=plot.growthRules;
  plot.readyAt=Math.max(time+1,plot.readyAt-Math.round(growthMs*careReduction));
  crystals(RULES.crystalRewards[resource]);
}

export function createFarmFriendCare({db,getLiveActor}){
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS farm_visit_care_request
    ON farm_receipts(actor,json_extract(detail,'$.requestId')) WHERE action IN ('friendWater','friendSun')`);
  const prior=db.prepare(`SELECT id,owner,action,detail FROM farm_receipts
    WHERE action IN ('friendWater','friendSun') AND actor=? AND json_extract(detail,'$.requestId')=?`);
  return function help(profile,context,body,data,host,time,crystals){
    const {owner,server,action,plot:id,cropId,plantedAt,requestId}=body;
    if(!Number.isSafeInteger(server)||!Number.isSafeInteger(id)||id<0||id>=host.plots.length||
       !Number.isSafeInteger(plantedAt)||plantedAt<0||typeof cropId!=='string'||!cropId||cropId.length>64||
       typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(requestId))
      fail(400,'FARM_CARE_INPUT','请重新选择好友的作物。');
    const actor=context?.sessionId&&getLiveActor?.(profile.account,{sessionId:context.sessionId});
    if(profile.server!==server||profile.scene!=='farm'||profile.visitOwner!==owner||profile.visitTeamId!=null||
       actor?.scene!=='farm'||actor.server!==server||actor.owner!==owner||actor.teamId!=null)
      fail(409,'FARM_VISIT_ROOM','请到这位好友的农场，等场景同步后再帮忙。');

    const old=prior.get(profile.account,requestId);
    if(old){
      const detail=JSON.parse(old.detail),care=detail.friendCare;
      if(old.action!==action||old.owner!==owner||care.server!==server||care.plot!==id||
         care.cropId!==cropId||care.plantedAt!==plantedAt)
        fail(409,'FARM_CARE_CONFLICT','这张照料收据属于另一次帮忙。');
      return {detail,id:old.id};
    }
    const plot=host.plots[id];
    if(id>=host.plotBeds.length||plot.id!==id||plot.cropId!==cropId||plot.plantedAt!==plantedAt)
      fail(409,'FARM_PLANT_CHANGED','好友的作物已变化，请重新选择。');
    // Special plantings have independent room checks and private recipes.
    if(!ordinary.has(cropId))fail(403,'FARM_CARE_SPECIAL','这种作物由农场主人照看。');
    const kind=action==='friendWater'?'water':'sun';
    const before=data[kind],crystalsBefore=data.magicCrystals,readyBefore=plot.readyAt;
    tendPlant(data,plot,kind,time,crystals);
    return {detail:{requestId,friendCare:{owner,server,plot:id,cropId,plantedAt,kind,
      before,after:data[kind],crystalsBefore,crystalsAfter:data.magicCrystals,readyBefore,readyAt:plot.readyAt}}};
  };
}
