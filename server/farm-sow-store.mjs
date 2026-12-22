import {ApiError} from './auth.mjs';

const DAY_MS=86400000,SHANGHAI_OFFSET=8*3600000;
export const FARM_SOW_RULES=Object.freeze({
  dailyLimit:10,timezone:'Asia/Shanghai',reset:'localMidnight',resetReconstructed:true,
  source:Object.freeze({dailyLimitConfirmedByVideo:true,video:'episode2 20:18; 26:25 稻草人灰灰',historicalTimezoneRecovered:false})
});
export function farmSowClock(time){
  if(!Number.isSafeInteger(time)||time<0||!Number.isFinite(new Date(time+SHANGHAI_OFFSET).getTime()))throw new ApiError(409,'FARM_SOW_TIME_INVALID','服务器时间无效');
  const day=new Date(time+SHANGHAI_OFFSET).toISOString().slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw new ApiError(409,'FARM_SOW_TIME_INVALID','服务器时间无效');
  return {day,timezone:FARM_SOW_RULES.timezone,dailyLimit:FARM_SOW_RULES.dailyLimit,nextResetAt:(Math.floor((time+SHANGHAI_OFFSET)/DAY_MS)+1)*DAY_MS-SHANGHAI_OFFSET};
}

// consume() runs inside life-store's BEGIN IMMEDIATE transaction. The daily
// count, per-slot identity clock, seed debit, snapshot and profile commit together.
export function createFarmSowStore({db,run}){
  db.exec(`CREATE TABLE IF NOT EXISTS farm_sowing_days(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    plot INTEGER NOT NULL CHECK(plot BETWEEN 0 AND 11),
    day TEXT NOT NULL CHECK(length(day)=10),sown INTEGER NOT NULL CHECK(sown BETWEEN 1 AND 10),
    updated_at INTEGER NOT NULL CHECK(updated_at>=0),PRIMARY KEY(account,plot,day)) STRICT;
    INSERT OR IGNORE INTO farm_sowing_days(account,plot,day,sown,updated_at)
    SELECT actor,json_extract(detail,'$.planting.plot'),date(created_at/1000.0,'unixepoch','+8 hours'),min(count(*),10),max(created_at)
    FROM farm_receipts WHERE action='sow' AND actor=owner AND created_at>=0
      AND json_type(detail,'$.planting.plot')='integer' AND json_extract(detail,'$.planting.plot') BETWEEN 0 AND 11
      AND date(created_at/1000.0,'unixepoch','+8 hours') IS NOT NULL
    GROUP BY actor,json_extract(detail,'$.planting.plot'),date(created_at/1000.0,'unixepoch','+8 hours');
    CREATE TABLE IF NOT EXISTS farm_sow_thaws(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      plot INTEGER NOT NULL CHECK(plot BETWEEN 0 AND 11),day TEXT NOT NULL CHECK(length(day)=10),
      issued INTEGER NOT NULL CHECK(issued>=1),used INTEGER NOT NULL CHECK(used>=0 AND issued-used BETWEEN 0 AND 1),
      PRIMARY KEY(account,day,plot)) STRICT;
    CREATE TABLE IF NOT EXISTS farm_planting_clocks(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      plot INTEGER NOT NULL CHECK(plot BETWEEN 0 AND 11),
      last_planted_at INTEGER NOT NULL CHECK(last_planted_at>=0),PRIMARY KEY(account,plot)) STRICT;
    INSERT INTO farm_planting_clocks(account,plot,last_planted_at)
    SELECT account,json_extract(value,'$.id'),json_extract(value,'$.plantedAt')
      FROM farms,json_each(data,'$.plots') WHERE json_type(value,'$.id')='integer'
      AND json_extract(value,'$.id') BETWEEN 0 AND 11 AND json_type(value,'$.plantedAt')='integer'
      AND json_extract(value,'$.plantedAt')>=0
    ON CONFLICT(account,plot) DO UPDATE SET last_planted_at=max(last_planted_at,excluded.last_planted_at);
    INSERT INTO farm_planting_clocks(account,plot,last_planted_at)
    SELECT actor,json_extract(detail,'$.planting.plot'),max(coalesce(json_extract(detail,'$.planting.plantedAt'),created_at))
      FROM farm_receipts WHERE action='sow' AND actor=owner AND created_at>=0
      AND json_type(detail,'$.planting.plot')='integer' AND json_extract(detail,'$.planting.plot') BETWEEN 0 AND 11
      AND (json_type(detail,'$.planting.plantedAt') IS NULL OR (json_type(detail,'$.planting.plantedAt')='integer' AND json_extract(detail,'$.planting.plantedAt')>=0))
    GROUP BY actor,json_extract(detail,'$.planting.plot')
    ON CONFLICT(account,plot) DO UPDATE SET last_planted_at=max(last_planted_at,excluded.last_planted_at);`);
  function view(account,time){
    const sowing=farmSowClock(time),plots=new Map();
    for(const row of db.prepare(`SELECT d.plot,d.sown,coalesce(t.issued,0) AS issued,coalesce(t.used,0) AS used
      FROM farm_sowing_days d LEFT JOIN farm_sow_thaws t USING(account,day,plot)
      WHERE d.account=? AND d.day=?`).all(account,sowing.day)){
      plots.set(row.plot,{sownToday:row.sown+row.used,sowRemaining:sowing.dailyLimit-row.sown+row.issued-row.used});
    }
    return {sowing,plot:id=>plots.get(id)??{sownToday:0,sowRemaining:sowing.dailyLimit}};
  }
  // A dose restores a single use, never a stack. Keep the ten ordinary
  // sowings intact, so a restart cannot regrant or erase a restored use.
  function thaw(account,plot,day,sownToday,time){
    const current=view(account,time),status=current.plot(plot);
    if(day!==current.sowing.day||sownToday!==status.sownToday)
      throw new ApiError(409,'FARM_THAW_CHANGED','播种记录已变化，请重新选择种植盆');
    if(status.sowRemaining!==0)throw new ApiError(409,'FARM_THAW_AVAILABLE','这块田地还可以播种，请保留营养剂');
    run(`INSERT INTO farm_sow_thaws(account,plot,day,issued,used) VALUES(?,?,?,1,0)
      ON CONFLICT(account,day,plot) DO UPDATE SET issued=issued+1`,account,plot,day);
    return {plot,day,sownToday,sowRemaining:1};
  }
  function consume(account,plot,time){
    const {day}=farmSowClock(time),result=run(`INSERT INTO farm_sowing_days VALUES(?,?,?,1,?)
      ON CONFLICT(account,plot,day) DO UPDATE SET sown=sown+1,updated_at=excluded.updated_at
      WHERE sown<?`,account,plot,day,time,FARM_SOW_RULES.dailyLimit);
    if(result.changes!==1&&run(`UPDATE farm_sow_thaws SET used=used+1
        WHERE account=? AND day=? AND plot=? AND used<issued`,account,day,plot).changes!==1)
      throw new ApiError(409,'FARM_SOW_DAILY_LIMIT','种植盆已冻结，可用免费营养剂恢复一次播种，或明天再来');
    const previous=db.prepare('SELECT last_planted_at FROM farm_planting_clocks WHERE account=? AND plot=?').get(account,plot)?.last_planted_at;
    const plantedAt=previous===undefined?time:Math.max(time,previous+1);
    if(!Number.isSafeInteger(plantedAt)||plantedAt<0)throw new ApiError(409,'FARM_PLANT_CLOCK_INVALID','种植身份时间无效');
    run('INSERT INTO farm_planting_clocks VALUES(?,?,?) ON CONFLICT(account,plot) DO UPDATE SET last_planted_at=excluded.last_planted_at',account,plot,plantedAt);
    return plantedAt;
  }
  return {view,consume,thaw};
}
