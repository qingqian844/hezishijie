import {ApiError} from './auth.mjs';

// Box News 197 mentions coins for interacting with scene objects. Exactly one
// per new receipt, collecting at the original prop and keeping it are local.
const fail=(code,message,status=409)=>{throw new ApiError(status,'STATION_COIN_'+code,message);};
const invalid=()=>fail('FORM','请从物件面板捡起盒币。',400);
const readKeys=['action','owner','id'],writeKeys=[...readKeys,'scene','server','confirmed'];
const siteOf=t=>t.site||t.parentId||(t.id.startsWith('wetland-')?'wetland-bottle':t.id);
const idPattern=/^station-interaction:[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function validate(account,b){
  if(!b||typeof b!=='object'||Array.isArray(b))invalid();
  const keys=b.action==='check'?readKeys:writeKeys;
  if(Object.keys(b).length!==keys.length||!keys.every(k=>Object.hasOwn(b,k))||
     typeof b.owner!=='string'||typeof b.id!=='string'||!idPattern.test(b.id))invalid();
  if(b.owner!==account)fail('OWNER','请回到原来的盒号。');
  if(b.action==='check')return;
  if(b.action!=='pickup'||b.confirmed!==true||typeof b.scene!=='string'||!b.scene||
      !Number.isInteger(b.server)||b.server<1||b.server>120)invalid();
}

export function createInteractionCoins({db,targets,near,rules,getLiveActor,isDeploymentDraining,maxBalance}){
  const props=new Map(targets.map(t=>[t.id,t]));
  db.exec(`CREATE TABLE IF NOT EXISTS station_coin_drops(
    seq INTEGER PRIMARY KEY,
    id TEXT UNIQUE NOT NULL,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    scene TEXT NOT NULL,site TEXT NOT NULL,target_id TEXT NOT NULL,created_at INTEGER NOT NULL,
    receipt TEXT CHECK(receipt IS NULL OR json_valid(receipt))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS station_coin_queue ON station_coin_drops(account,scene,site,seq);
  CREATE INDEX IF NOT EXISTS station_coin_pending ON station_coin_drops(account,scene,site,seq) WHERE receipt IS NULL;`);
  const add=db.prepare('INSERT INTO station_coin_drops(id,account,scene,site,target_id,created_at) VALUES(?,?,?,?,?,?)');
  const find=db.prepare('SELECT * FROM station_coin_drops WHERE account=? AND id=?');
  const first=db.prepare('SELECT id FROM station_coin_drops WHERE account=? AND scene=? AND site=? AND receipt IS NULL ORDER BY seq LIMIT 1');
  const take=db.prepare('UPDATE station_coin_drops SET receipt=? WHERE seq=? AND receipt IS NULL');
  // Collect in order per prop. seq also disambiguates simultaneous arrivals.
  const rows=db.prepare(`WITH queues AS (
    SELECT site,count(*) FILTER (WHERE receipt IS NULL) AS remaining,
      min(seq) FILTER (WHERE receipt IS NULL) AS head,max(seq) FILTER (WHERE receipt IS NOT NULL) AS tail
    FROM station_coin_drops WHERE account=? AND scene=? GROUP BY site)
    SELECT q.site,q.remaining,n.id,n.target_id,n.created_at,l.receipt FROM queues q
    LEFT JOIN station_coin_drops n ON n.seq=q.head LEFT JOIN station_coin_drops l ON l.seq=q.tail ORDER BY q.site`);

  function drop(p,target,id,time){
    add.run(id,p.account,p.scene,siteOf(target),target.id,time);
  }
  function list(p){
    return rows.all(p.account,p.scene).map(r=>({site:r.site,count:r.remaining,
      next:r.id?{id:r.id,targetId:r.target_id,createdAt:r.created_at}:null,
      latest:r.receipt?JSON.parse(r.receipt):null}));
  }

  function collect(p,b,ctx,time){
    const {account,server,scene,coins:before}=p;
    validate(account,b);
    const row=find.get(account,b.id);
    if(!row)fail('MISSING','没有找到这枚来自物件互动的盒币。');
    if(row.receipt)return {receipt:JSON.parse(row.receipt),replayed:true};
    if(b.action==='check')fail('PENDING','这枚盒币还在原处。');
    if(isDeploymentDraining())fail('PAUSE','正在更新，盒币已保留。',503);
    const sessionId=ctx?.sessionId,actor=sessionId&&getLiveActor(account,{sessionId,feet:true});
    if(b.server!==server||b.scene!==scene||!actor||actor.scene!==scene||actor.server!==server||
       actor.account!=null&&actor.account!==account||actor.sessionId!=null&&actor.sessionId!==sessionId||
       actor.owner||actor.teamId||p.visitTeamId||p.visitOwner&&p.visitOwner!==account)
      fail('ROOM','请等站台和场景同步后再捡。');
    const target=props.get(row.target_id);
    if(scene!==row.scene||!target||siteOf(target)!==row.site)fail('PLACE','请回到掉落盒币的物件旁边。');
    if(actor.moving||!near(p,target,rules)||actor.feet&&!near({x:actor.feet.x-25,y:actor.feet.y-65},target,rules))
      fail('DISTANCE','请走到物件旁边，停稳后再捡。');
    if(first.get(account,scene,row.site)?.id!==row.id||time<row.created_at)
      fail('PENDING','请刷新物件面板，从最早的一枚开始捡取。');
    if(!Number.isSafeInteger(before)||before<0||before>=maxBalance)fail('FULL','随身盒币已满，这一枚会留在这里。');
    const receipt={id:row.id,owner:account,site:row.site,targetId:row.target_id,scene,server,
      createdAt:row.created_at,claimedAt:time,amount:1,before,after:before+1};
    if(take.run(JSON.stringify(receipt),row.seq).changes!==1)fail('PENDING','请先核对这枚盒币。');
    p.coins=receipt.after;
    return {receipt,replayed:false};
  }
  return {drop,list,collect};
}
