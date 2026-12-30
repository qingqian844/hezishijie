import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
// Video confirms a floating ground sunlight pickup gives +1 sun. The April
// 2012 guide (7k7k 168842) adds a drop on arrival at a friend's farm and
// one-minute intervals. Location, lifetime, radius and daily cap are local.
export const FARM_SUNLIGHT_RULES=Object.freeze({scene:'farm',x:805,y:465,radius:75,intervalMs:60000,lifetimeMs:120000,dailyLimit:20,quantity:1,capacity:99,reconstructed:true});
// Several landings are visible around the path, not above the planting tools.
const landings=[[805,465],[682,435],[478,436],[592,481]];
const RULES=FARM_SUNLIGHT_RULES,fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const ownFarm=profile=>profile.scene===RULES.scene&&(!profile.visitOwner||profile.visitOwner===profile.account);
export function createFarmSunlightStore({db,one,run,getLiveActor}){
  db.exec(`CREATE TABLE IF NOT EXISTS farm_sunlight_drops(
    id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    x REAL NOT NULL,y REAL NOT NULL,spawned_at INTEGER NOT NULL CHECK(spawned_at>=0),expires_at INTEGER NOT NULL CHECK(expires_at>spawned_at),
    claimed_at INTEGER,receipt_id TEXT UNIQUE REFERENCES farm_receipts(id),
    CHECK((claimed_at IS NULL AND receipt_id IS NULL) OR (claimed_at IS NOT NULL AND claimed_at>=spawned_at AND receipt_id IS NOT NULL))) STRICT;
    CREATE INDEX IF NOT EXISTS farm_sunlight_owner ON farm_sunlight_drops(account,spawned_at);
    CREATE TABLE IF NOT EXISTS farm_visit_sunlight(
      id TEXT PRIMARY KEY REFERENCES farm_sunlight_drops(id) ON DELETE CASCADE,
      visitor TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      owner TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      server INTEGER NOT NULL,active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),
      CHECK(visitor<>owner)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS farm_visit_open ON farm_visit_sunlight(visitor,owner,server) WHERE active=1;`);
  // Keep old drop ids and receipts. Drops without a visit are for home only.
  const local=`FROM farm_sunlight_drops d WHERE d.account=? AND NOT EXISTS
    (SELECT 1 FROM farm_visit_sunlight v WHERE v.id=d.id)`;
  const away=`FROM farm_sunlight_drops d JOIN farm_visit_sunlight v ON d.id=v.id
    WHERE v.visitor=? AND d.account=v.visitor AND v.owner=? AND v.server=? AND v.active=1`;
  const group=sql=>({
    list:db.prepare(`SELECT d.id,d.x,d.y,d.expires_at AS expiresAt ${sql}
      AND d.claimed_at IS NULL AND d.expires_at>? ORDER BY d.spawned_at`),
    latest:db.prepare(`SELECT d.spawned_at,d.x ${sql} ORDER BY d.spawned_at DESC LIMIT 1`),
    lookup:db.prepare(`SELECT d.* ${sql} AND d.id=?`)
  });
  const home=group(local),visit=group(away);
  const drops=(account,time)=>home.list.all(account,time);
  const visitDrops=(account,owner,server,time)=>visit.list.all(account,owner,server,time);
  function visiting(p,owner,server,ctx){
    if(!ctx?.sessionId||p.scene!=='farm'||p.visitOwner!==owner||p.visitTeamId!=null||
       owner===p.account||!Number.isSafeInteger(server)||server!==p.server)return false;
    const actor=getLiveActor?.(p.account,{sessionId:ctx.sessionId});
    return actor?.scene==='farm'&&actor.owner===owner&&actor.server===server&&actor.teamId==null;
  }
  function leave(account){
    run('UPDATE farm_visit_sunlight SET active=0 WHERE visitor=? AND active=1',account);
  }
  function atLimit(account,time){
    const dayStart=Math.floor(time/86400000)*86400000;
    return one('SELECT count(*) AS n FROM farm_sunlight_drops WHERE account=? AND claimed_at>=?',account,dayStart).n>=RULES.dailyLimit;
  }
  function ensureDrop(p,time,owner=p.account,context){
    const guest=owner!==p.account;
    if(guest?!visiting(p,owner,p.server,context):!ownFarm(p))return;
    const last=guest?visit.latest.get(p.account,owner,p.server):home.latest.get(p.account);
    if(last&&time-last.spawned_at<RULES.intervalMs||atLimit(p.account,time))return;
    const [x,y]=landings[(landings.findIndex(point=>point[0]===last?.x)+1)%landings.length];
    const id=randomUUID();
    run('INSERT INTO farm_sunlight_drops VALUES(?,?,?,?,?,?,NULL,NULL)',id,p.account,x,y,time,time+RULES.lifetimeMs);
    if(guest)run('INSERT INTO farm_visit_sunlight(id,visitor,owner,server) VALUES(?,?,?,?)',id,p.account,owner,p.server);
  }
  function collect(profile,data,dropId,time,guest,context){
    if(typeof dropId!=='string'||!/^[0-9a-f-]{36}$/.test(dropId))fail(400,'INVALID_SUNLIGHT_DROP','请选择地面上真实的阳光球');
    const {owner,server}=guest||{};
    if(guest){
      if(!visiting(profile,owner,server,context))fail(409,'SUNLIGHT_VISIT','请等好友农场同步后再拾取阳光。');
    }else if(!ownFarm(profile))fail(403,'SUNLIGHT_SCENE_REQUIRED','请回到自己的农场拾取阳光');
    const drop=guest?visit.lookup.get(profile.account,owner,server,dropId):home.lookup.get(profile.account,dropId);
    if(!drop)fail(404,'SUNLIGHT_NOT_FOUND','没有找到自己的阳光球');
    const item=createdAt=>({id:drop.id,quantity:1,createdAt,...(guest&&{owner,server})});
    if(drop.claimed_at!==null)return {receiptId:drop.receipt_id,replayed:true,sunPickup:item(drop.claimed_at),message:'这个阳光球已经拾取过了'};
    if(time>=drop.expires_at)fail(409,'SUNLIGHT_EXPIRED','这个阳光球已经消失，请等待新的阳光');
    if(!Number.isFinite(profile.x)||!Number.isFinite(profile.y)||Math.hypot(profile.x-drop.x,profile.y-drop.y)>RULES.radius)fail(409,'SUNLIGHT_TOO_FAR','请先走到阳光球附近');
    if(!Number.isSafeInteger(data.sun)||data.sun<0||data.sun>=RULES.capacity)fail(409,'SUNLIGHT_CAPACITY','阳光已经充足，请先照料作物');
    if(atLimit(profile.account,time))fail(429,'SUNLIGHT_DAILY_LIMIT','今天已经拾取了足够的阳光');
    const receiptId=randomUUID(),sunPickup=item(time);data.sun++;
    run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',receiptId,profile.account,owner||profile.account,
      'collectSun',0,JSON.stringify({sunPickup}),time);
    run('UPDATE farm_sunlight_drops SET claimed_at=?,receipt_id=? WHERE id=? AND account=? AND claimed_at IS NULL',time,receiptId,drop.id,profile.account);
    return {receiptId,replayed:false,sunPickup,message:guest?'在好友农场拾取了 1 点阳光':'拾取了 1 点阳光'};
  }
  return {drops,visitDrops,ensureDrop,collect,leave};
}
