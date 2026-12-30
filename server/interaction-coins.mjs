import {ApiError} from './auth.mjs';
import {citizenState} from './mission-catalog.mjs';

// Box News 197 includes coins and honor among scene rewards.
// Only new qualifying receipts are eligible. Rates and pickup rules are local.
const coinId='station-interaction:',honorId='station-honor:';
const readKeys=['action','owner','id'],writeKeys=[...readKeys,'scene','server','confirmed'];
const siteOf=t=>t.site||t.parentId||(t.id.startsWith('wetland-')?'wetland-bottle':t.id);
const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function validate(account,b,prefix,label,fail){
  const invalid=()=>fail('FORM','请从物件面板捡起'+label+'。',400);
  if(!b||typeof b!=='object'||Array.isArray(b))invalid();
  const keys=b.action==='check'?readKeys:writeKeys;
  if(Object.keys(b).length!==keys.length||!keys.every(k=>Object.hasOwn(b,k))||
     typeof b.owner!=='string'||typeof b.id!=='string'||!b.id.startsWith(prefix)||!idPattern.test(b.id.slice(prefix.length)))invalid();
  if(b.owner!==account)fail('OWNER','请回到原来的盒号。');
  if(b.action==='check')return;
  if(b.action!=='pickup'||b.confirmed!==true||typeof b.scene!=='string'||!b.scene||
      !Number.isInteger(b.server)||b.server<1||b.server>120)invalid();
}

export function createInteractionCoins(options){return pickupQueue(options,false);}
export function createInteractionHonor(options){return pickupQueue(options,true);}

function pickupQueue({db,targets,near,rules,getLiveActor,isDeploymentDraining,maxBalance},honor){
  // Fixed table names. Existing coin rows and indexes are never rewritten.
  const base=honor?'station_honor':'station_coin',table=base+'_drops';
  const prefix=honor?honorId:coinId,label=honor?'荣誉奖章':'盒币';
  const fail=(code,message,status=409)=>{throw new ApiError(status,(honor?'STATION_HONOR_':'STATION_COIN_')+code,message);};
  const props=new Map(targets.map(t=>[t.id,t]));
  db.exec(`CREATE TABLE IF NOT EXISTS ${table}(
    seq INTEGER PRIMARY KEY,
    id TEXT UNIQUE NOT NULL,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    scene TEXT NOT NULL,site TEXT NOT NULL,target_id TEXT NOT NULL,created_at INTEGER NOT NULL,
    receipt TEXT CHECK(receipt IS NULL OR json_valid(receipt))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS ${base}_queue ON ${table}(account,scene,site,seq);
  CREATE INDEX IF NOT EXISTS ${base}_pending ON ${table}(account,scene,site,seq) WHERE receipt IS NULL;`);
  const add=db.prepare(`INSERT INTO ${table}(id,account,scene,site,target_id,created_at) VALUES(?,?,?,?,?,?)`);
  const find=db.prepare(`SELECT * FROM ${table} WHERE account=? AND id=?`);
  const first=db.prepare(`SELECT id FROM ${table} WHERE account=? AND scene=? AND site=? AND receipt IS NULL ORDER BY seq LIMIT 1`);
  const take=db.prepare(`UPDATE ${table} SET receipt=? WHERE seq=? AND receipt IS NULL`);
  // Collect in order per prop. seq also disambiguates simultaneous arrivals.
  const rows=db.prepare(`WITH queues AS (
    SELECT site,count(*) FILTER (WHERE receipt IS NULL) AS remaining,
      min(seq) FILTER (WHERE receipt IS NULL) AS head,max(seq) FILTER (WHERE receipt IS NOT NULL) AS tail
    FROM ${table} WHERE account=? AND scene=? GROUP BY site)
    SELECT q.site,q.remaining,n.id,n.target_id,n.created_at,l.receipt FROM queues q
    LEFT JOIN ${table} n ON n.seq=q.head LEFT JOIN ${table} l ON l.seq=q.tail ORDER BY q.site`);

  function drop(p,target,id,time){
    const key=honor?honorId+id.slice(coinId.length):id;
    add.run(key,p.account,p.scene,siteOf(target),target.id,time);
  }
  function list(p){
    return rows.all(p.account,p.scene).map(r=>({site:r.site,count:r.remaining,
      next:r.id?{id:r.id,targetId:r.target_id,createdAt:r.created_at}:null,
      latest:r.receipt?JSON.parse(r.receipt):null}));
  }

  function collect(p,b,ctx,time){
    const {account,server,scene}=p;
    validate(account,b,prefix,label,fail);
    const row=find.get(account,b.id);
    if(!row)fail('MISSING','没有找到这枚来自物件互动的'+label+'。');
    if(row.receipt)return {receipt:JSON.parse(row.receipt),replayed:true};
    if(b.action==='check')fail('PENDING','这枚'+label+'还在原处。');
    if(isDeploymentDraining())fail('PAUSE','正在更新，'+label+'已保留。',503);
    const sessionId=ctx?.sessionId,actor=sessionId&&getLiveActor(account,{sessionId,feet:true});
    if(b.server!==server||b.scene!==scene||!actor||actor.scene!==scene||actor.server!==server||
       actor.account!=null&&actor.account!==account||actor.sessionId!=null&&actor.sessionId!==sessionId||
       actor.owner||actor.teamId||p.visitTeamId||p.visitOwner&&p.visitOwner!==account)
      fail('ROOM','请等站台和场景同步后再捡。');
    const target=props.get(row.target_id);
    if(scene!==row.scene||!target||siteOf(target)!==row.site)fail('PLACE','请回到掉落'+label+'的物件旁边。');
    if(actor.moving||!near(p,target,rules)||actor.feet&&!near({x:actor.feet.x-25,y:actor.feet.y-65},target,rules))
      fail('DISTANCE','请走到物件旁边，停稳后再捡。');
    if(first.get(account,scene,row.site)?.id!==row.id||time<row.created_at)
      fail('PENDING','请刷新物件面板，从最早的一枚开始捡取。');
    // Like a music-stage medal, one honor also adds one citizen XP.
    const c=honor?citizenState(p.citizen):null,before=honor?c.honor:p.coins;
    if(honor){
      if(c.honor>=1e9||c.xp>=1e9)fail('FULL','荣誉或公民经验已满，奖章已保留。');
    }else if(!Number.isSafeInteger(before)||before<0||before>=maxBalance)fail('FULL','随身盒币已满，这一枚会留在这里。');
    const receipt={id:row.id,owner:account,site:row.site,targetId:row.target_id,scene,server,
      createdAt:row.created_at,claimedAt:time,amount:1,before,after:before+1,
      ...(honor?{xp:1,xpBefore:c.xp,xpAfter:c.xp+1}:{})};
    if(take.run(JSON.stringify(receipt),row.seq).changes!==1)fail('PENDING','请先核对这枚'+label+'。');
    if(honor)p.citizen={...p.citizen,...citizenState({...c,honor:receipt.after,xp:receipt.xpAfter})};
    else p.coins=receipt.after;
    return {receipt,replayed:false};
  }
  return {drop,list,collect};
}
