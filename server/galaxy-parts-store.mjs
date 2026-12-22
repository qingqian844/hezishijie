import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {GALAXY_TRAIL,GALAXY_PARTS,GALAXY_RULES as RULES,galaxyCatalog} from './galaxy-parts-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const partById=id=>GALAXY_PARTS.find(part=>part.id===id)||fail(404,'GALAXY_PART_NOT_FOUND','银河七号部件不存在');
const hasCap=profile=>profile.inventory.caps.some(row=>Array.isArray(row)&&['no7','10020'].includes(String(row[0])));
const itemIndex=(profile,id)=>profile.inventory.items.findIndex(row=>Array.isArray(row)&&String(row[1])===id);
function fields(body,allowed) {if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!allowed.includes(key)))fail(400,'UNKNOWN_FIELD','请求包含不允许修改的字段');}
function nonce(value) {if(typeof value!=='string'||! /^[A-Za-z0-9_-]{8,80}$/.test(value))fail(400,'INVALID_GALAXY_REQUEST_ID','拾取请求编号无效');return value;}
function atPoint(profile,point,kind) {
  if(String(profile.scene)!==point.scene)fail(403,'GALAXY_SCENE_REQUIRED',kind==='assembly'?'请到花生星球的银河七号组装机旁操作':'请到梦乡寻找这件部件');
  if(profile.visitOwner&&profile.visitOwner!==profile.account)fail(403,'GALAXY_SCENE_REQUIRED','请先回到公共场景');
  if(!Number.isFinite(profile.x)||!Number.isFinite(profile.y)||Math.hypot(profile.x-point.x,profile.y-point.y)>point.radius)fail(409,'GALAXY_TOO_FAR',kind==='assembly'?'请先走到银河七号组装机旁':'请先让角色到达部件附近');
}

function atTrail(profile,site,live){
  if(live?.scene!==site.scene||live.server!==profile.server||live.owner||live.teamId!=null||profile.visitOwner||profile.visitTeamId!=null)
    fail(403,'GALAXY_SCENE_REQUIRED','请在自己的站台走到部件旁。');
  const nearby=point=>Number.isFinite(point?.x)&&Number.isFinite(point?.y)&&Math.hypot(point.x-site.x,point.y-site.y)<=site.radius;
  // The spring animation can play out after arrival. Check the confirmed
  // foot position and the server's current feet, independently of the sprite.
  if(!nearby(live.feet)||!nearby({x:profile.x+25,y:profile.y+65}))
    fail(409,'GALAXY_TOO_FAR','请先走到这件零件旁再拾取。');
  const space=site.scene==='spaceStation';
  if(space||site.scene==='inn'||site.scene==='colaShip'){
    const hats=space?['space','10007']:['shark','10033'];
    if(!hats.includes(String(profile.outfit?.hat))||!profile.inventory.caps.some(row=>hats.includes(String(row?.[0]))))
      fail(403,'GALAXY_GEAR',space?'请戴好太空头盔。':'请先戴好鲨鱼帽。');
  }
}

export function createGalaxyPartsStore({db,one,run,transaction,now=Date.now,requireProfile,persist,getLiveActor}) {
  db.exec(`CREATE TABLE IF NOT EXISTS galaxy_assemblies(
    id TEXT PRIMARY KEY,account TEXT NOT NULL UNIQUE REFERENCES users(account) ON DELETE CASCADE,
    ticket_hash TEXT NOT NULL UNIQUE CHECK(length(ticket_hash)=64),completed_at INTEGER NOT NULL CHECK(completed_at>=0),
    cap_id TEXT NOT NULL CHECK(cap_id='no7'),parts TEXT NOT NULL CHECK(json_valid(parts))) STRICT;
    CREATE TABLE IF NOT EXISTS galaxy_part_claims(
    id TEXT NOT NULL UNIQUE,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    part_id TEXT NOT NULL CHECK(part_id IN ('12021','12022','12023','12024','12025','12026')),
    origin TEXT NOT NULL CHECK(origin IN ('pickup','legacy')),acquired_at INTEGER,
    consumed_at INTEGER,assembly_id TEXT REFERENCES galaxy_assemblies(id) ON DELETE SET NULL,
    PRIMARY KEY(account,part_id),UNIQUE(id,account,part_id),CHECK((origin='pickup' AND acquired_at IS NOT NULL AND acquired_at>=0) OR (origin='legacy' AND acquired_at IS NULL)),
    CHECK(consumed_at IS NULL OR consumed_at>=0)) STRICT;
    CREATE TABLE IF NOT EXISTS galaxy_part_requests(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
    part_id TEXT NOT NULL,receipt_id TEXT NOT NULL REFERENCES galaxy_part_claims(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL CHECK(created_at>=0),PRIMARY KEY(account,request_id),
    FOREIGN KEY(account,part_id) REFERENCES galaxy_part_claims(account,part_id) ON DELETE CASCADE,
    FOREIGN KEY(receipt_id,account,part_id) REFERENCES galaxy_part_claims(id,account,part_id) ON DELETE CASCADE) STRICT;`);
  // Existing server-owned parts are recognized without manufacturing a pickup
  // time or rewriting old inventory. No source-less part is granted by migration.
  function legacy(profile) {
    for(const part of GALAXY_PARTS)if(itemIndex(profile,part.id)>=0&&!one('SELECT 1 FROM galaxy_part_claims WHERE account=? AND part_id=?',profile.account,part.id))run('INSERT INTO galaxy_part_claims VALUES(?,?,?,\'legacy\',NULL,NULL,NULL)',randomUUID(),profile.account,part.id);
  }
  function view(profile) {
    const rows=db.prepare('SELECT * FROM galaxy_part_claims WHERE account=?').all(profile.account),assembled=hasCap(profile)||!!one('SELECT 1 FROM galaxy_assemblies WHERE account=?',profile.account);
    const parts=GALAXY_PARTS.map(part=>{
      const row=rows.find(record=>record.part_id===part.id),consumed=row?.consumed_at!==null&&row?.consumed_at!==undefined;
      return {id:part.id,name:part.name,owned:!consumed&&itemIndex(profile,part.id)>=0?1:0,claimed:!!row,consumed,receiptId:row?.id??null,origin:row?.origin??null,acquiredAt:row?.acquired_at??null,consumedAt:row?.consumed_at??null};
    });
    return {parts,assembled,complete:parts.every(part=>part.owned===1),canAssemble:!assembled&&parts.every(part=>part.owned===1)};
  }
  function getGalaxyParts(account) {return transaction(()=>{const profile=requireProfile(account);legacy(profile);return {profile,galaxy:view(profile),trail:GALAXY_TRAIL,serverTime:now()};});}
  function pickupView(row) {return {id:row.id,partId:row.part_id,name:partById(row.part_id).name,origin:row.origin,acquiredAt:row.acquired_at,consumedAt:row.consumed_at};}
  function pickGalaxyPart(account,body,ctx) {
    fields(body,['partId','requestId']);const part=partById(body.partId),key=nonce(body.requestId);
    return transaction(()=>{
      const profile=requireProfile(account),time=now();legacy(profile);
      const previous=one('SELECT * FROM galaxy_part_requests WHERE account=? AND request_id=?',account,key);
      if(previous) {
        if(previous.part_id!==part.id)fail(409,'GALAXY_REQUEST_CONFLICT','这个拾取编号已经用于另一件部件');
        const row=one('SELECT * FROM galaxy_part_claims WHERE id=?',previous.receipt_id);
        return {profile,galaxy:view(profile),pickup:pickupView(row),receiptId:row.id,replayed:true,serverTime:time,message:'这次拾取已经处理'};
      }
      const site=GALAXY_TRAIL.find(row=>row.id===part.id&&row.scene===profile.scene);
      if(site)atTrail(profile,site,ctx?.sessionId&&getLiveActor?.(account,{sessionId:ctx.sessionId,feet:true}));
      else atPoint(profile,part,'pickup');
      if(hasCap(profile)||one('SELECT 1 FROM galaxy_assemblies WHERE account=?',account))fail(409,'GALAXY_ALREADY_ASSEMBLED','你已经拥有银河七号，不需要再收集部件');
      let row=one('SELECT * FROM galaxy_part_claims WHERE account=? AND part_id=?',account,part.id),replayed=!!row;
      if(row?.consumed_at!==null&&row?.consumed_at!==undefined)fail(409,'GALAXY_PART_CONSUMED','这件部件已经用于组装');
      if(!Number.isSafeInteger(time)||time<0)fail(409,'GALAXY_TIME_INVALID','服务器时间无效');
      if(!row) {
        if(profile.inventory.items.length>=10000)fail(409,'GALAXY_FULL','背包满了，先整理一下吧。');
        const id=randomUUID();run('INSERT INTO galaxy_part_claims VALUES(?,?,?,\'pickup\',?,NULL,NULL)',id,account,part.id,time);
        profile.inventory.items.push([part.name,part.id]);persist(profile);row=one('SELECT * FROM galaxy_part_claims WHERE id=?',id);
      }
      run('INSERT INTO galaxy_part_requests VALUES(?,?,?,?,?)',account,key,part.id,row.id,time);
      return {profile,galaxy:view(profile),pickup:pickupView(row),receiptId:row.id,replayed,serverTime:time,message:replayed?`你已经拥有${part.name}`:`获得${part.name}，已放入背包中。`};
    });
  }
  // Both helpers run inside startReward/claimReward's existing transaction.
  // They are not exported as public createStore methods or wired to HTTP.
  function assertGalaxyAssemblyStart(profile) {
    atPoint(profile,RULES.assembly,'assembly');legacy(profile);
    if(hasCap(profile))return {alreadyOwned:true};
    if(one('SELECT 1 FROM galaxy_assemblies WHERE account=?',profile.account))fail(409,'GALAXY_ALREADY_ASSEMBLED','银河七号已经组装过了');
    const missing=view(profile).parts.filter(part=>part.owned!==1);
    if(missing.length)fail(409,'GALAXY_PARTS_REQUIRED','请先在梦乡收集六件银河七号部件：'+missing.map(part=>part.name).join('、'));
    return {alreadyOwned:false};
  }
  function consumeGalaxyParts(profile,{ticketHash,time}) {
    assertGalaxyAssemblyStart(profile);
    if(hasCap(profile))return {alreadyOwned:true,consumedParts:[],assemblyReceiptId:null};
    const ticket=one('SELECT * FROM reward_tickets WHERE token_hash=? AND account=?',ticketHash,profile.account);
    if(!ticket||ticket.game_id!=='assemble_no7'||ticket.claimed_at!==null||ticket.expires_at<=time)fail(409,'GALAXY_TICKET_INVALID','请使用当前银河七号组装游戏的有效结算票据');
    const id=randomUUID(),consumedParts=GALAXY_PARTS.map(part=>{
      const row=one('SELECT * FROM galaxy_part_claims WHERE account=? AND part_id=? AND consumed_at IS NULL',profile.account,part.id);
      if(!row||itemIndex(profile,part.id)<0)fail(409,'GALAXY_PARTS_REQUIRED','组装需要六件实际拥有的部件');
      return {partId:part.id,name:part.name,receiptId:row.id,origin:row.origin};
    });
    run('INSERT INTO galaxy_assemblies VALUES(?,?,?,?,?,?)',id,profile.account,ticketHash,time,'no7',JSON.stringify(consumedParts));
    for(const part of consumedParts){profile.inventory.items.splice(itemIndex(profile,part.partId),1);run('UPDATE galaxy_part_claims SET consumed_at=?,assembly_id=? WHERE account=? AND part_id=? AND consumed_at IS NULL',time,id,profile.account,part.partId);}
    return {alreadyOwned:false,consumedParts,assemblyReceiptId:id};
  }
  return {galaxyCatalog,getGalaxyParts,pickGalaxyPart,assertGalaxyAssemblyStart,consumeGalaxyParts};
}
