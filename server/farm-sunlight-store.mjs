import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
// Video confirms a floating ground sunlight pickup gives +1 sun. Its spawning
// interval, position, lifetime, daily limit and proximity are local rules.
export const FARM_SUNLIGHT_RULES=Object.freeze({scene:'farm',x:805,y:465,radius:75,intervalMs:45000,lifetimeMs:120000,dailyLimit:20,quantity:1,capacity:99,reconstructed:true});
// Several landings are visible around the path, not above the planting tools.
const landings=[[805,465],[682,435],[478,436],[592,481]];
const RULES=FARM_SUNLIGHT_RULES,fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const ownFarm=profile=>profile.scene===RULES.scene&&(!profile.visitOwner||profile.visitOwner===profile.account);
export function createFarmSunlightStore({db,one,run}){
  db.exec(`CREATE TABLE IF NOT EXISTS farm_sunlight_drops(
    id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    x REAL NOT NULL,y REAL NOT NULL,spawned_at INTEGER NOT NULL CHECK(spawned_at>=0),expires_at INTEGER NOT NULL CHECK(expires_at>spawned_at),
    claimed_at INTEGER,receipt_id TEXT UNIQUE REFERENCES farm_receipts(id),
    CHECK((claimed_at IS NULL AND receipt_id IS NULL) OR (claimed_at IS NOT NULL AND claimed_at>=spawned_at AND receipt_id IS NOT NULL))) STRICT;
    CREATE INDEX IF NOT EXISTS farm_sunlight_owner ON farm_sunlight_drops(account,spawned_at);`);
  function drops(account,time){return db.prepare('SELECT id,x,y,expires_at AS expiresAt FROM farm_sunlight_drops WHERE account=? AND claimed_at IS NULL AND expires_at>? ORDER BY spawned_at').all(account,time);}
  function ensureDrop(profile,time){
    if(!ownFarm(profile)||drops(profile.account,time).length)return;
    const last=one('SELECT spawned_at,x FROM farm_sunlight_drops WHERE account=? ORDER BY spawned_at DESC LIMIT 1',profile.account);
    if(last&&time-last.spawned_at<RULES.intervalMs)return;
    const dayStart=Math.floor(time/86400000)*86400000;
    if(one('SELECT count(*) AS count FROM farm_sunlight_drops WHERE account=? AND claimed_at>=?',profile.account,dayStart).count>=RULES.dailyLimit)return;
    const [x,y]=landings[(landings.findIndex(point=>point[0]===last?.x)+1)%landings.length];
    run('INSERT INTO farm_sunlight_drops VALUES(?,?,?,?,?,?,NULL,NULL)',randomUUID(),profile.account,x,y,time,time+RULES.lifetimeMs);
  }
  function collect(profile,data,dropId,time){
    if(typeof dropId!=='string'||!/^[0-9a-f-]{36}$/.test(dropId))fail(400,'INVALID_SUNLIGHT_DROP','请选择地面上真实的阳光球');
    if(!ownFarm(profile))fail(403,'SUNLIGHT_SCENE_REQUIRED','请回到自己的农场拾取阳光');
    const drop=one('SELECT * FROM farm_sunlight_drops WHERE id=? AND account=?',dropId,profile.account);
    if(!drop)fail(404,'SUNLIGHT_NOT_FOUND','没有找到自己的阳光球');
    if(drop.claimed_at!==null)return {receiptId:drop.receipt_id,replayed:true,sunPickup:{id:drop.id,quantity:1,createdAt:drop.claimed_at},message:'这个阳光球已经拾取过了'};
    if(time>=drop.expires_at)fail(409,'SUNLIGHT_EXPIRED','这个阳光球已经消失，请等待新的阳光');
    if(!Number.isFinite(profile.x)||!Number.isFinite(profile.y)||Math.hypot(profile.x-drop.x,profile.y-drop.y)>RULES.radius)fail(409,'SUNLIGHT_TOO_FAR','请先走到阳光球附近');
    if(!Number.isSafeInteger(data.sun)||data.sun<0||data.sun>=RULES.capacity)fail(409,'SUNLIGHT_CAPACITY','阳光已经充足，请先照料作物');
    const dayStart=Math.floor(time/86400000)*86400000;
    if(one('SELECT count(*) AS count FROM farm_sunlight_drops WHERE account=? AND claimed_at>=?',profile.account,dayStart).count>=RULES.dailyLimit)fail(429,'SUNLIGHT_DAILY_LIMIT','今天已经拾取了足够的阳光');
    const receiptId=randomUUID(),sunPickup={id:drop.id,quantity:1,createdAt:time};data.sun++;
    run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',receiptId,profile.account,profile.account,'collectSun',0,JSON.stringify({sunPickup}),time);
    run('UPDATE farm_sunlight_drops SET claimed_at=?,receipt_id=? WHERE id=? AND account=? AND claimed_at IS NULL',time,receiptId,drop.id,profile.account);
    return {receiptId,replayed:false,sunPickup,message:'拾取了 1 点阳光'};
  }
  return {drops,ensureDrop,collect};
}
