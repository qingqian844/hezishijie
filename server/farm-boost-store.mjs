import {createHash,randomInt,randomUUID} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {FARM_BOOST_RULES as R} from './farm-boost-catalog.mjs';
import {farmBalanceForPlot} from './farm-balance-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
/** All methods execute inside life-store's existing transaction. Farm JSON,
 * receipt, attempt and profile persistence must commit or roll back together.
 * RNG injection is a server test dependency, never a client field.
 */
export function createFarmBoostStore({db,one,run,isUnlocked,randomIndex=randomInt}){
  if(typeof isUnlocked!=='function'||typeof randomIndex!=='function')throw new TypeError('Farm boost requires server eligibility and RNG');
  db.exec(`CREATE TABLE IF NOT EXISTS farm_boost_attempts(
    id TEXT PRIMARY KEY REFERENCES farm_receipts(id),account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL CHECK(length(request_id) BETWEEN 8 AND 80),request_hash TEXT NOT NULL CHECK(length(request_hash)=64),
    plot INTEGER NOT NULL CHECK(plot BETWEEN 0 AND 11),crop_id TEXT NOT NULL,planted_at INTEGER NOT NULL CHECK(planted_at>=0),
    success INTEGER NOT NULL CHECK(success IN (0,1)),rolled_bonus INTEGER NOT NULL CHECK(rolled_bonus IN (0,1,2,3,5)),
    added_bonus INTEGER NOT NULL CHECK(added_bonus BETWEEN 0 AND 5),total_bonus INTEGER NOT NULL CHECK(total_bonus BETWEEN 0 AND 10),
    attempt INTEGER NOT NULL CHECK(attempt BETWEEN 1 AND 5),crystal_cost INTEGER NOT NULL CHECK(crystal_cost=1),
    created_at INTEGER NOT NULL CHECK(created_at>=planted_at),
    CHECK((success=0 AND rolled_bonus=0 AND added_bonus=0) OR (success=1 AND rolled_bonus>0 AND added_bonus>0 AND added_bonus<=rolled_bonus)),
    CHECK(total_bonus>=added_bonus),UNIQUE(account,request_id),UNIQUE(account,plot,planted_at,attempt)) STRICT;
    CREATE TRIGGER IF NOT EXISTS farm_boost_receipt_guard BEFORE INSERT ON farm_boost_attempts
    WHEN NOT EXISTS(SELECT 1 FROM farm_receipts r WHERE r.id=NEW.id AND r.actor=NEW.account AND r.owner=NEW.account
      AND r.action='boost' AND r.crystal_delta=-1 AND r.created_at=NEW.created_at
      AND json_extract(r.detail,'$.requestId')=NEW.request_id
      AND json_extract(r.detail,'$.boost.plot')=NEW.plot AND json_extract(r.detail,'$.boost.cropId')=NEW.crop_id
      AND json_extract(r.detail,'$.boost.plantedAt')=NEW.planted_at AND json_extract(r.detail,'$.boost.success')=NEW.success
      AND json_extract(r.detail,'$.boost.rolledBonus')=NEW.rolled_bonus AND json_extract(r.detail,'$.boost.addedBonus')=NEW.added_bonus
      AND json_extract(r.detail,'$.boost.totalBonus')=NEW.total_bonus AND json_extract(r.detail,'$.boost.attempts')=NEW.attempt
      AND json_extract(r.detail,'$.boost.crystalCost')=NEW.crystal_cost AND json_extract(r.detail,'$.boost.crystalDelta')=-1)
    BEGIN SELECT RAISE(ABORT,'farm boost receipt mismatch'); END;`);
  function normalizePlot(plot){
    if(plot.boostBonus===undefined)plot.boostBonus=0;if(plot.boostAttempts===undefined)plot.boostAttempts=0;
    const policy=policyFor(plot);
    if(!Number.isSafeInteger(plot.boostBonus)||plot.boostBonus<0||plot.boostBonus>policy.maxBonus||!Number.isSafeInteger(plot.boostAttempts)||plot.boostAttempts<0||plot.boostAttempts>policy.maxAttempts||plot.boostBonus>0&&!plot.boostAttempts||!plot.cropId&&(plot.boostBonus||plot.boostAttempts))fail(409,'FARM_BOOST_DATA_INVALID','农场增产状态无效');
    return plot;
  }
  function policyFor(plot){try{return farmBalanceForPlot(plot)?.boost||R;}catch{fail(409,'FARM_BOOST_DATA_INVALID','农场增产规则无效');}}
  const ownScene=p=>p.scene===R.scene&&(!p.visitOwner||p.visitOwner===p.account);
  const growing=(plot,time)=>Number.isSafeInteger(plot.plantedAt)&&plot.plantedAt>=0&&plot.plantedAt<=time&&
    Number.isSafeInteger(plot.readyAt)&&time<plot.readyAt;
  function plotView(profile,data,plot,viewerAccount,time){normalizePlot(plot);const policy=policyFor(plot);return {boostBonus:plot.boostBonus,boostAttempts:plot.boostAttempts,boostMaxAttempts:policy.maxAttempts,boostMaxBonus:policy.maxBonus,boostRemainingAttempts:policy.maxAttempts-plot.boostAttempts,
    canBoost:viewerAccount===profile.account&&!!plot.cropId&&growing(plot,time)&&ownScene(profile)&&isUnlocked(data,plot)&&data.magicCrystals>=R.crystalCost&&plot.boostAttempts<policy.maxAttempts&&plot.boostBonus<policy.maxBonus};}
  function result(row){return {plot:row.plot,cropId:row.crop_id,plantedAt:row.planted_at,success:!!row.success,rolledBonus:row.rolled_bonus,addedBonus:row.added_bonus,totalBonus:row.total_bonus,attempts:row.attempt,crystalCost:row.crystal_cost,crystalDelta:-row.crystal_cost};}
  function random(limit){const value=randomIndex(limit);if(!Number.isSafeInteger(value)||value<0||value>=limit)fail(409,'FARM_BOOST_RANDOM_INVALID','增产操作暂时无法完成，请重试');return value;}
  const readOnly=body=>Object.hasOwn(body,'check')||!Object.hasOwn(body,'cropId')||!Object.hasOwn(body,'plantedAt');
  function boost(profile,data,body,time){
    requireAccount(profile.account);
    if(!body||typeof body!=='object'||Array.isArray(body)||body.action!=='boost'||Object.keys(body).some(key=>!['action','plot','requestId','cropId','plantedAt','check'].includes(key)))fail(400,'UNKNOWN_FIELD','增产请求包含不允许修改的字段');
    if(!Number.isSafeInteger(body.plot)||body.plot<0||body.plot>=data.plots.length||body.plot>11)fail(400,'INVALID_PLOT','请选择有效的田块');
    if(typeof body.requestId!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(body.requestId))fail(400,'INVALID_BOOST_REQUEST','增产请求编号无效');
    if(!Number.isSafeInteger(time)||time<0||!Number.isFinite(new Date(time).getTime()))fail(409,'FARM_BOOST_TIME_INVALID','服务器时间无效');
    const check=Object.hasOwn(body,'check');
    if(check&&body.check!==true)fail(400,'INVALID_BOOST_REQUEST','请明确核对原增产记录。');
    const bound=check||Object.hasOwn(body,'cropId')||Object.hasOwn(body,'plantedAt');
    if(bound&&(!Object.hasOwn(body,'cropId')||!Object.hasOwn(body,'plantedAt')||
        typeof body.cropId!=='string'||!body.cropId.length||body.cropId.length>64||
        !Number.isSafeInteger(body.plantedAt)||body.plantedAt<0))
      fail(400,'INVALID_PLANT_IDENTITY','请携带确认时的作物和播种时间');
    // Keep the old request hash. The immutable receipt already includes the
    // crop and planting clock. Compare those to the original, never a replant.
    const hash=createHash('sha256').update(JSON.stringify({action:'boost',plot:body.plot})).digest('hex'),prior=one('SELECT * FROM farm_boost_attempts WHERE account=? AND request_id=?',profile.account,body.requestId);
    if(prior){
      if(prior.request_hash!==hash||bound&&(prior.crop_id!==body.cropId||prior.planted_at!==body.plantedAt))
        fail(409,'BOOST_REQUEST_CONFLICT','这个编号已经用于另一株作物的增产');
      return {receiptId:prior.id,requestId:prior.request_id,replayed:true,boost:result(prior),message:'已返回原增产结果'};
    }
    if(readOnly(body))fail(409,'FARM_BOOST_REFRESH','未查到这次增产记录，请刷新农场再确认。');
    if(!ownScene(profile))fail(403,'FARM_BOOST_SCENE_REQUIRED','请回到自己的农场使用魔法水晶');
    const plot=normalizePlot(data.plots[body.plot]);if(plot.id!==body.plot)fail(409,'FARM_BOOST_DATA_INVALID','田块资料无效');
    if(!isUnlocked(data,plot))fail(409,'PLOT_LOCKED','这块田还没有解锁');
    if(!plot.cropId||plot.cropId!==body.cropId||plot.plantedAt!==body.plantedAt)
      fail(409,'FARM_PLANT_CHANGED','这块田的作物已经变化，请重新选择。');
    if(!Number.isSafeInteger(plot.readyAt)||time<plot.plantedAt||plot.readyAt<=plot.plantedAt)
      fail(409,'FARM_BOOST_DATA_INVALID','作物种植时间无效');
    if(!growing(plot,time))fail(409,'FARM_BOOST_MATURE','作物已经成熟，请直接收获。');
    const policy=policyFor(plot);
    if(plot.boostAttempts>=policy.maxAttempts)fail(409,'FARM_BOOST_ATTEMPT_LIMIT','这株作物已经用完了增产次数');if(plot.boostBonus>=policy.maxBonus)fail(409,'FARM_BOOST_BONUS_LIMIT','这株作物已经达到增产上限');
    if(!Number.isSafeInteger(data.magicCrystals)||data.magicCrystals<R.crystalCost)fail(409,'CRYSTALS_REQUIRED','魔法水晶不足，可以浇水、播撒阳光或出售农产品获得');
    const success=random(2)===1,rolledBonus=success?policy.successBonusValues[random(policy.successBonusValues.length)]:0,addedBonus=Math.min(rolledBonus,policy.maxBonus-plot.boostBonus),id=randomUUID();
    data.magicCrystals-=R.crystalCost;plot.boostAttempts++;plot.boostBonus+=addedBonus;
    const detail={boost:{plot:plot.id,cropId:plot.cropId,plantedAt:plot.plantedAt,success,rolledBonus,addedBonus,totalBonus:plot.boostBonus,attempts:plot.boostAttempts,crystalCost:R.crystalCost,crystalDelta:-R.crystalCost},requestId:body.requestId};
    run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',id,profile.account,profile.account,'boost',-R.crystalCost,JSON.stringify(detail),time);
    run('INSERT INTO farm_boost_attempts VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',id,profile.account,body.requestId,hash,plot.id,plot.cropId,plot.plantedAt,Number(success),rolledBonus,addedBonus,plot.boostBonus,plot.boostAttempts,R.crystalCost,time);
    return {receiptId:id,requestId:body.requestId,replayed:false,...detail,message:success?`增产成功！这株作物增产 ${addedBonus} 份`:'增产失败，消耗了1个魔法水晶'};
  }
  return {normalizePlot,plotView,boost,readOnly};
}
