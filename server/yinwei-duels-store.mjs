import {randomUUID} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {defaultMissionAvatar} from './yinwei-mission-catalog.mjs';
import {projectYinweiAppearance} from './yinwei-public-appearance.mjs';
import {KUNTA_RULES as K} from './kunta-catalog.mjs';
import {YINWEI_DUEL_RULES as R,YINWEI_DUEL_ARENAS,normalizeYinweiDuelArena,yinweiDuelCatalog} from './yinwei-duels-catalog.mjs';
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const clone=value=>structuredClone(value);
const live=new Set(['pending','active']);
const token=value=>{if(typeof value!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(value))fail(400,'DUEL_REQUEST','操作编号无效');return value;};
function fields(value,allowed){if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value))||Object.keys(value).some(key=>!allowed.includes(key))||Object.keys(value).length!==allowed.length)fail(400,'DUEL_FIELDS','请求包含不允许修改的字段');}
function inputValue(value){
 fields(value,['horizontal','jump','attack','skill']);
 if(Object.keys(value).length!==4||![-1,0,1].includes(value.horizontal)||typeof value.jump!=='boolean'||typeof value.attack!=='boolean'||![null,'spin','wheel'].includes(value.skill))fail(400,'DUEL_INPUT','请选择有效的移动、跳跃或技能输入');
 return {horizontal:value.horizontal,jump:value.jump,attack:value.attack,skill:value.skill};
}

/** Standalone, synchronous SQLite store. The HTTP actor MUST be cookie-derived.
 * getPresence/areFriends/isAccountAllowed are trusted synchronous server callbacks.
 * Presence must include authenticated:true only for a still-valid WS session.
 * areFriends means accepted AND neither direction blocked; account access covers bans.
 * onFriendChallenge runs inside this transaction and must be synchronous, use
 * this same DB, and avoid a nested BEGIN. It receives completion, never a win
 * assertion from the client. It is required; no network work or nested BEGIN.
 * The host must tick sweepYinweiDuels and immediately notify this module of
 * disconnect, scene, friend/block, ban and session changes. No assets are mutated.
 */
export function createYinweiDuelsStore({db,one,run,transaction,requireProfile,
 getPresence,areFriends,isAccountAllowed,onFriendChallenge,now=Date.now,uuid=randomUUID,
 getKuntaCombatSnapshot,onKuntaDuelCompleted,onEndurance,dropMapPiece,isKuntaBusy=()=>false,isMissionBusy=()=>false}={}){
 if(!db||![one,run,transaction,requireProfile,getPresence,areFriends,isAccountAllowed,onFriendChallenge].every(fn=>typeof fn==='function'))throw new TypeError('Duels require SQLite, profiles and trusted presence, friends, access and completion callbacks');
 if([getPresence,areFriends,isAccountAllowed,onFriendChallenge].some(fn=>fn.constructor.name==='AsyncFunction'))throw new TypeError('Duel callbacks must be synchronous');
 db.exec(`CREATE TABLE IF NOT EXISTS yinwei_duels(
  id TEXT PRIMARY KEY,challenger TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  recipient TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  server INTEGER NOT NULL,scene TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN('pending','active','completed','rejected','cancelled','expired','disconnected')),
  data TEXT NOT NULL CHECK(json_valid(data)),created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,
  CHECK(challenger<>recipient)) STRICT;
 CREATE TABLE IF NOT EXISTS yinwei_duel_locks(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,duel_id TEXT NOT NULL REFERENCES yinwei_duels(id) ON DELETE CASCADE) STRICT;
 CREATE TABLE IF NOT EXISTS yinwei_duel_actions(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,body TEXT NOT NULL,duel_id TEXT NOT NULL REFERENCES yinwei_duels(id) ON DELETE CASCADE,created_at INTEGER NOT NULL,PRIMARY KEY(account,request_id)) STRICT;
 CREATE TABLE IF NOT EXISTS yinwei_duel_completions(duel_id TEXT NOT NULL REFERENCES yinwei_duels(id) ON DELETE CASCADE,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,opponent TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,receipt_id TEXT NOT NULL UNIQUE,outcome TEXT NOT NULL,completed_at INTEGER NOT NULL,PRIMARY KEY(duel_id,account)) STRICT;
 CREATE TABLE IF NOT EXISTS yinwei_duel_versions(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,revision INTEGER NOT NULL) STRICT;
 CREATE INDEX IF NOT EXISTS yinwei_duels_history_challenger ON yinwei_duels(challenger,created_at);
 CREATE INDEX IF NOT EXISTS yinwei_duels_history_recipient ON yinwei_duels(recipient,created_at);`);
 const all=(sql,...args)=>db.prepare(sql).all(...args);
 // Older saved duels keep the historical temple presentation. Reading one is
 // read-only: never reallocate it from later history or mutate its old JSON.
 const read=id=>{const row=one('SELECT * FROM yinwei_duels WHERE id=?',id);if(!row)return null;const data=JSON.parse(row.data);return {...row,data:{...data,arena:normalizeYinweiDuelArena(data.arena)}};};
 const current=account=>{const row=one('SELECT duel_id FROM yinwei_duel_locks WHERE account=?',account);return row?read(row.duel_id):null;};
 const actor=account=>{requireAccount(account);const p=requireProfile(account);if(!p||String(p.account)!==account)fail(404,'ACCOUNT_NOT_FOUND','账号不存在');return p;};
 const people=row=>[row.challenger,row.recipient];
 const has=(row,account)=>row&&people(row).includes(account);
 function bump(accounts){for(const account of accounts)run('INSERT INTO yinwei_duel_versions VALUES(?,1) ON CONFLICT(account) DO UPDATE SET revision=revision+1',account);}
 function write(row,time){run('UPDATE yinwei_duels SET status=?,data=?,updated_at=? WHERE id=?',row.status,JSON.stringify(row.data),time,row.id);bump(people(row));}
 function finish(row,status,reason,time){
  row.status=status;row.data.endedAt=time;row.data.endReason=reason;row.data.pausedAt=null;
  row.data.missionEligible=status==='completed'&&row.data.fighters.every(f=>Number.isSafeInteger(f.participatedAt));
  for(const f of row.data.fighters)f.input={horizontal:0,jump:false,attack:false,skill:null};
  if(status==='completed'){
   const fighters=row.data.fighters;
   row.data.winner=fighters[0].hp===fighters[1].hp?null:([...fighters].sort((a,b)=>b.hp-a.hp)[0].account);
   const settledAt=now();
   if(row.data.missionEligible)for(const account of people(row)){
    const opponent=account===row.challenger?row.recipient:row.challenger;
    const outcome=row.data.winner===null?'draw':row.data.winner===account?'won':'lost';
    const receiptId='yinwei-duel:'+row.id+':'+account;
    const inserted=run('INSERT OR IGNORE INTO yinwei_duel_completions VALUES(?,?,?,?,?,?)',row.id,account,opponent,receiptId,outcome,time);
    if(Number(inserted.changes)){
     const event=Object.freeze({kind:'friendChallenge',duelId:row.id,opponentAccount:opponent,receiptId,outcome,completed:true,server:row.server,scene:row.scene,completedAt:time,reward:null});
     if(row.data.rulesVersion===2){
      const level=fighters.find(f=>f.account===account).combat.level;
      const rival=fighters.find(f=>f.account===opponent).combat.level;
      if(row.data.combatMode==='kunta'&&row.scene===R.scene&&fighters.every(f=>f.acted)){
       const sports=onEndurance?.(account,{duelId:row.id,outcome,level,rival,
        acceptedAt:row.data.startsAt-R.countdownMs,completedAt:time,settledAt});
       if(sports?.then)throw new TypeError('Endurance hook must be synchronous');
       if(sports)(row.data.sports??={})[account]=sports;
       if(dropMapPiece){
        const piece=dropMapPiece(account,'duel',row.id,time);
        if(piece?.then)throw new TypeError('Duel map hook must be synchronous');
        (row.data.mapDrops??={})[account]=piece;
       }
      }
      const result=onKuntaDuelCompleted?.(account,level,rival,event);
      if(result?.then)throw new TypeError('Kunta completion hook must be synchronous');
      if(result)(row.data.fortune??={})[account]=result;
     }
     const result=onFriendChallenge(account,event);
     if(result&&typeof result.then==='function')throw new TypeError('Duel completion hook must be synchronous');
    }
   }
  }
  run('DELETE FROM yinwei_duel_locks WHERE duel_id=?',row.id);
 }
 function scope(account){
  const p=actor(account),presence=getPresence(account),allowed=isAccountAllowed(account)===true;
  if(presence?.online!==true||presence.authenticated!==true)return {online:false,allowed,profile:p};
  // A WS room snapshot and committed profile must agree; HTTP scene JSON alone
  // cannot make an offline user present or place them in an opponent's room.
  return {online:true,allowed,valid:presence.scene===R.scene&&p.scene===R.scene&&presence.server===p.server&&Number.isInteger(p.server)&&p.server>=1&&p.server<=120,server:p.server,scene:p.scene,profile:p};
 }
 function sameScope(a,b){return a.online&&b.online&&a.allowed&&b.allowed&&a.valid&&b.valid&&a.server===b.server;}
 function permission(row){const [a,b]=people(row);return areFriends(a,b)===true;}
 function appendEvent(data,event){data.events.push(event);if(data.events.length>24)data.events.shift();}
 function simulateTick(row,time){
  const data=row.data,dt=R.tickMs/1000,damages=[0,0],before=data.fighters.map(f=>f.x);
  for(const fighter of data.fighters){
   const fresh=time>=fighter.inputAt&&time-fighter.inputAt<=R.inputHoldMs;
   if(fresh&&fighter.participatedAt===null)fighter.participatedAt=time;
   // The client sends neutral keep-alive inputs even with no keys down.
   if(fresh&&(fighter.input.horizontal||fighter.input.jump||fighter.input.attack||fighter.input.skill))fighter.acted=true;
   const horizontal=fresh?fighter.input.horizontal:0;
   if(horizontal)fighter.facing=horizontal;
   const speed=data.rulesVersion===2?fighter.combat.moveSpeed:R.moveSpeed;
   fighter.x=Math.min(R.maxX,Math.max(R.minX,fighter.x+horizontal*speed*dt));
   if(fresh&&fighter.input.jump&&!fighter.jumpLatched&&fighter.onGround){fighter.vy=-R.jumpSpeed;fighter.onGround=false;fighter.jumpLatched=true;appendEvent(data,{id:++data.eventSequence,type:'jump',account:fighter.account,at:time});}
   if(!fresh||!fighter.input.jump)fighter.jumpLatched=false;
   if(!fighter.onGround){fighter.vy+=R.gravity*dt;fighter.y+=fighter.vy*dt;if(fighter.y>=R.floorY){fighter.y=R.floorY;fighter.vy=0;fighter.onGround=true;}}
  }
  const [a,b]=data.fighters;
  if(Math.abs(a.y-b.y)<R.fighterHeight&&Math.abs(a.x-b.x)<R.fighterWidth){
   const left=before[0]<=before[1]?a:b,right=left===a?b:a,midpoint=(left.x+right.x)/2;
   left.x=Math.max(R.minX,Math.min(R.maxX-R.fighterWidth,midpoint-R.fighterWidth/2));right.x=left.x+R.fighterWidth;
  }
  for(let i=0;i<2;i++){
   const fighter=data.fighters[i],target=data.fighters[1-i];
   if(time<fighter.inputAt||time-fighter.inputAt>R.inputHoldMs)continue;
   let type=null,damage=0,reach=0;
   if(fighter.input.skill&&time>=fighter.skillReadyAt[fighter.input.skill]){
    type=fighter.input.skill;damage=data.rulesVersion===2?(type==='spin'?fighter.combat.spinDamage:fighter.combat.wheelDamage):(type==='spin'?R.spinDamage:R.wheelDamage);reach=type==='spin'?R.spinReach:R.wheelReach;
    fighter.skillReadyAt[type]=time+(type==='spin'?R.spinCooldownMs:R.wheelCooldownMs);
   }else if(fighter.input.attack&&time>=fighter.attackReadyAt){type='attack';damage=data.rulesVersion===2?fighter.combat.attackDamage:R.attackDamage;reach=R.attackReach;fighter.attackReadyAt=time+(data.rulesVersion===2?fighter.combat.attackCooldownMs:R.attackCooldownMs);}
   if(!type)continue;
   const distance=target.x-fighter.x;
   const hit=Math.abs(distance)<=reach&&Math.abs(target.y-fighter.y)<=R.attackVerticalReach&&(type==='spin'||Math.abs(distance)<1||Math.sign(distance)===fighter.facing);
   if(hit)damages[1-i]+=damage;
   appendEvent(data,{id:++data.eventSequence,type,account:fighter.account,targetAccount:target.account,hit,damage:hit?damage:0,at:time});
  }
  for(let i=0;i<2;i++)data.fighters[i].hp=Math.max(0,data.fighters[i].hp-damages[i]);
  if(data.fighters.some(f=>f.hp===0))finish(row,'completed','knockout',time);
 }
 function advance(row,time){
  if(!row||!live.has(row.status))return false;
  let changed=false;
  const scopes=people(row).map(scope);
  if(!permission(row)||scopes.some(s=>!s.allowed)){finish(row,'cancelled','friend-permission-revoked',time);write(row,time);return true;}
  if(scopes.some(s=>!s.online)||row.data.pausedAt!==null){finish(row,'disconnected','participant-offline',time);write(row,time);return true;}
  if(!sameScope(...scopes)||scopes[0].server!==row.server){finish(row,'cancelled','scope-left',time);write(row,time);return true;}
  if(row.status==='active'&&time>=row.data.startsAt){
   const ticks=Math.floor((Math.min(time,row.data.expiresAt)-row.data.simAt)/R.tickMs);
   for(let i=0;i<ticks&&row.status==='active';i++){row.data.simAt+=R.tickMs;simulateTick(row,row.data.simAt);changed=true;}
  }
  if(live.has(row.status)&&time>=row.data.expiresAt){finish(row,'expired',row.status==='pending'?'invite-timeout':'battle-timeout',time);changed=true;}
  if(changed)write(row,time);return changed;
 }
 function savedAvatar(account){
  // Ordinary papermaker uses authenticated PUT /api/saves/yinwei, whose data
  // is the full Store.state with a top-level avatar. Read only this account's
  // committed slot. Mission rows also change on guard/progression, so their
  // updated_at is not an appearance timestamp and must not override that slot.
  const tables=new Set(all("SELECT name FROM sqlite_master WHERE type='table' AND name IN('saves','yinwei_mission_state')").map(row=>row.name));
  const normal=tables.has('saves')?one("SELECT data FROM saves WHERE account=? AND slot='yinwei'",account):null;
  const mission=tables.has('yinwei_mission_state')?one('SELECT data FROM yinwei_mission_state WHERE account=?',account):null;
  return projectYinweiAppearance(normal,mission)||defaultMissionAvatar();
 }
 function allocateArena(a,b){
  // A presentation rule, not a recovered original protocol. Only a completed
  // duel with both private participation receipts advances this unordered
  // pair. Failed invitations, timeouts, disconnects and one-input KOs do not.
  // The invite transaction owns the locks, count and immutable saved choice.
  const {count}=one(`SELECT COUNT(*) AS count FROM yinwei_duels d
   JOIN yinwei_duel_completions ca ON ca.duel_id=d.id AND ca.account=d.challenger AND ca.opponent=d.recipient
   JOIN yinwei_duel_completions cb ON cb.duel_id=d.id AND cb.account=d.recipient AND cb.opponent=d.challenger
   WHERE d.status='completed' AND ((d.challenger=? AND d.recipient=?) OR (d.challenger=? AND d.recipient=?))`,a,b,b,a);
  return YINWEI_DUEL_ARENAS[count%YINWEI_DUEL_ARENAS.length];
 }
  function combatSlots(combat){
   return K.slotUnlockLevels.map((unlockLevel,index)=>({index,unlocked:combat.level>=unlockLevel,unlockLevel,item:clone(combat.equipment.auxiliary[index])}));
  }
  function preparationFighter(account,profile,avatar=savedAvatar(account)){
   let combat=null;
   if(typeof getKuntaCombatSnapshot==='function')try{combat=clone(getKuntaCombatSnapshot(account));}catch(error){
    if(!['KUNTA_NOT_ENROLLED','KUNTA_STATE_INVALID'].includes(error?.code))throw error;
   }
   // Live, public equipment projection only. Never call getKunta, settle a
   // practice, issue gear, acquire a duel lock or freeze a pending fighter.
   return {account,name:profile.name,avatar,combat,slots:combat?combatSlots(combat):[],...(combat?{attribute:'普通'}:{})};
  }
  function publicDuel(row,account){
  if(!has(row,account))return null;
  const data=row.data;
  return {id:row.id,status:row.status,phase:row.status==='active'?(data.pausedAt!==null?'paused':now()<data.startsAt?'countdown':'fighting'):row.status,
   challenger:{account:row.challenger,name:actor(row.challenger).name},recipient:{account:row.recipient,name:actor(row.recipient).name},
   server:row.server,scene:row.scene,arena:data.arena,createdAt:row.created_at,expiresAt:data.expiresAt,startsAt:data.startsAt,endedAt:data.endedAt,endReason:data.endReason,winner:data.winner,missionEligible:data.missionEligible===true,
   ...(data.rulesVersion===2?{combatMode:'kunta',rulesVersion:2}:{}),
   ...(data.mapDrops?.[account]?{mapDrop:clone(data.mapDrops[account])}:{}),
   ...(data.sports?.[account]?{sports:clone(data.sports[account])}:{}),
   ...(data.fortune?.[account]?{fortune:clone(data.fortune[account])}:{}),
    fighters:(data.fighters||[]).map(f=>({account:f.account,name:f.name,avatar:clone(f.avatar),x:f.x,y:f.y,velocityY:f.vy,onGround:f.onGround,facing:f.facing,hp:f.hp,maxHp:data.rulesVersion===2?f.combat.maxHp:R.maxHp,...(data.rulesVersion===2?{level:f.combat.level,combat:clone(f.combat),equipment:clone(f.combat.equipment),slots:combatSlots(f.combat),attribute:'普通'}:{}),attackReadyAt:f.attackReadyAt,skillReadyAt:{...f.skillReadyAt},lastInputSequence:f.account===account?f.sequence:undefined})),
   events:clone(data.events),simulationAt:data.simAt,pausedAt:data.pausedAt,receipt:one('SELECT receipt_id AS id,outcome,completed_at AS completedAt FROM yinwei_duel_completions WHERE duel_id=? AND account=?',row.id,account)||null,reward:null};
 }
  function opponents(account,own=scope(account)){
   if(!own.online||!own.allowed||!own.valid)return [];
  return all('SELECT account FROM users WHERE account<>? ORDER BY account',account).flatMap(row=>{
   if(areFriends(account,row.account)!==true)return [];
   const other=scope(row.account);if(!sameScope(own,other))return [];
    const avatar=savedAvatar(row.account);
    return [{account:row.account,name:other.profile.name,avatar,available:!current(row.account),preparation:preparationFighter(row.account,other.profile,avatar)}];
  });
 }
 function view(account,{duelId,replayed=false,notifyAccounts=[]}={}){
  const rows=all('SELECT id FROM yinwei_duels WHERE challenger=? OR recipient=? ORDER BY created_at DESC,rowid DESC LIMIT ?',account,account,R.historyLimit);
   const own=scope(account),preparation=own.online&&own.allowed&&own.valid?{version:1,kind:'live-preview',frozen:false,combatMode:'kunta',own:preparationFighter(account,own.profile)}:null;
   return {yinweiDuels:{account,revision:one('SELECT revision FROM yinwei_duel_versions WHERE account=?',account)?.revision||0,current:publicDuel(current(account),account),history:rows.map(r=>publicDuel(read(r.id),account)),opponents:opponents(account,own),preparation,rules:R,reward:null},
   ...(duelId?{duel:publicDuel(read(duelId),account)}:{}),replayed,notifyAccounts:[...new Set(notifyAccounts)],serverTime:now()};
 }
 function sweep(account,time){const row=current(account);if(row&&advance(row,time))return people(row);return [];}
 function getYinweiDuels(account){return transaction(()=>{actor(account);const notifyAccounts=sweep(account,now());return view(account,{notifyAccounts});});}
 function yinweiDuelAction(account,body){
  const allowed={invite:['action','target','requestId'],accept:['action','duelId','requestId'],reject:['action','duelId','requestId'],cancel:['action','duelId','requestId'],leave:['action','duelId','requestId'],input:['action','duelId','sequence','input','requestId']};
  if(body?.action==='invite'&&Object.hasOwn(body,'combatMode')){if(body.combatMode!=='kunta')fail(400,'DUEL_MODE','请选择有效的挑战模式');allowed.invite.push('combatMode');}
  if(!Object.hasOwn(allowed,body?.action))fail(400,'DUEL_ACTION','请选择有效的挑战操作');fields(body,allowed[body.action]);
  token(body.requestId);if(body.action==='invite')requireAccount(body.target);else token(body.duelId);
  const input=body.action==='input'?inputValue(body.input):null;
  if(body.action==='input'&&(!Number.isSafeInteger(body.sequence)||body.sequence<1))fail(400,'DUEL_SEQUENCE','输入序号无效');
  const fingerprint=JSON.stringify(Object.fromEntries(allowed[body.action].map(key=>[key,key==='input'?input:body[key]])));
  const time=now();
  // A conflicting permanent nonce must fail before lifecycle settlement.
  // Matching retries retain the existing lifecycle refresh behavior.
  transaction(()=>{actor(account);const replay=one('SELECT body FROM yinwei_duel_actions WHERE account=? AND request_id=?',account,body.requestId);if(replay&&replay.body!==fingerprint)fail(409,'DUEL_REQUEST_CONFLICT','操作编号已用于其他操作');});
  // Commit trusted lifecycle changes even when this action is subsequently
  // rejected. Completion + both private receipts + hook effects remain one
  // atomic transaction. A hook/DB exception still rolls that transaction back.
  const notifications=transaction(()=>{actor(account);const changed=sweep(account,time);if(body.action==='invite'&&one('SELECT 1 FROM users WHERE account=?',body.target))changed.push(...sweep(body.target,time));return changed;});
  return transaction(()=>{
   actor(account);
   const replay=one('SELECT * FROM yinwei_duel_actions WHERE account=? AND request_id=?',account,body.requestId);
   if(replay){if(replay.body!==fingerprint)fail(409,'DUEL_REQUEST_CONFLICT','操作编号已用于其他操作');return view(account,{duelId:replay.duel_id,replayed:true,notifyAccounts:notifications});}
   let row;
   if(body.action==='invite'){
    if(account===body.target)fail(400,'DUEL_SELF','不能向自己发起挑战');actor(body.target);notifications.push(...sweep(body.target,time));
    if(areFriends(account,body.target)!==true)fail(403,'DUEL_FRIEND_REQUIRED','只有双方已经同意且未封禁的好友可以挑战');
    const a=scope(account),b=scope(body.target);if(!a.allowed||!b.allowed)fail(403,'DUEL_ACCOUNT_RESTRICTED','账号当前不能参与挑战');if(!a.online||!b.online)fail(409,'DUEL_OFFLINE','请等双方上线再挑战');
    if(!sameScope(a,b))fail(409,'DUEL_SCOPE','请在同一服务器的隐卫道场挑战');
    if(current(account)||current(body.target)||[account,body.target].some(isKuntaBusy)||(body.combatMode==='kunta'&&[account,body.target].some(isMissionBusy)))fail(409,'DUEL_BUSY','自己或好友正在处理另一场挑战或修炼');
    if(body.combatMode==='kunta'){if(typeof getKuntaCombatSnapshot!=='function')fail(409,'DUEL_MODE_UNAVAILABLE','当前装备挑战暂未接通');getKuntaCombatSnapshot(account);getKuntaCombatSnapshot(body.target);}
    const id=token(uuid()),data={...(body.combatMode==='kunta'?{combatMode:'kunta',rulesVersion:2}:{}),arena:allocateArena(account,body.target),expiresAt:time+R.inviteMs,startsAt:null,endedAt:null,endReason:null,winner:null,pausedAt:null,simAt:time,fighters:[],events:[],eventSequence:0};
    run("INSERT INTO yinwei_duels VALUES(?,?,?,?,?,'pending',?,?,?)",id,account,body.target,a.server,R.scene,JSON.stringify(data),time,time);
    for(const who of [account,body.target])run('INSERT INTO yinwei_duel_locks VALUES(?,?)',who,id);
    row=read(id);bump(people(row));
   }else{
    row=read(body.duelId);if(!has(row,account))fail(404,'DUEL_NOT_FOUND','没有找到自己的挑战');advance(row,time);
    if(body.action==='accept'||body.action==='reject'){
     if(account!==row.recipient)fail(403,'DUEL_RECIPIENT','只有收到邀请的好友可以应答');
     if(row.status!=='pending')fail(409,'DUEL_FINISHED','邀请已经结束');
     if(body.action==='reject')finish(row,'rejected','recipient-rejected',time);
     else{
      if(!permission(row))fail(403,'DUEL_FRIEND_REQUIRED','好友关系已经变化');
      const [a,b]=people(row).map(scope);if(!sameScope(a,b)||a.server!==row.server)fail(409,'DUEL_SCOPE','双方必须同时在同服道场');
      if(people(row).some(isKuntaBusy)||(row.data.rulesVersion===2&&people(row).some(isMissionBusy)))fail(409,'DUEL_BUSY','请先结束当前修炼');
      row.status='active';row.data.startsAt=time+R.countdownMs;row.data.simAt=row.data.startsAt;row.data.expiresAt=row.data.startsAt+R.battleMs;row.data.pausedAt=null;
      row.data.fighters=people(row).map((who,index)=>{const combat=row.data.rulesVersion===2?getKuntaCombatSnapshot(who):null;return {account:who,name:actor(who).name,avatar:savedAvatar(who),...(combat?{combat}:{}),x:index?800:224,y:R.floorY,vy:0,onGround:true,facing:index?-1:1,hp:combat?.maxHp??R.maxHp,sequence:0,input:{horizontal:0,jump:false,attack:false,skill:null},inputAt:-1,participatedAt:null,jumpLatched:false,attackReadyAt:row.data.startsAt,skillReadyAt:{spin:row.data.startsAt,wheel:row.data.startsAt}};});
     }
    }else if(body.action==='cancel'){
     if(account!==row.challenger)fail(403,'DUEL_CHALLENGER','只有发起者可以撤回邀请');if(row.status!=='pending')fail(409,'DUEL_FINISHED','邀请已经结束');finish(row,'cancelled','invitation-cancelled',time);
    }else if(body.action==='leave'){
     if(!live.has(row.status))fail(409,'DUEL_FINISHED','挑战已经结束');finish(row,'cancelled','participant-left',time);
    }else{
     if(row.status!=='active')fail(409,'DUEL_FINISHED','挑战已经结束');
     if(row.data.pausedAt!==null)fail(409,'DUEL_PAUSED','好友断线，挑战已暂停');
     if(time<row.data.startsAt)fail(409,'DUEL_COUNTDOWN','请等战斗倒数结束');
     const fighter=row.data.fighters.find(f=>f.account===account);
     if(body.sequence!==fighter.sequence+1)fail(409,'DUEL_SEQUENCE','输入序号已经变化，请重新读取');
     fighter.sequence=body.sequence;fighter.input=input;fighter.inputAt=time;
    }
    write(row,time);
   }
   run('INSERT INTO yinwei_duel_actions VALUES(?,?,?,?,?)',account,body.requestId,fingerprint,row.id,time);
   notifications.push(...people(row));return view(account,{duelId:row.id,notifyAccounts:notifications});
  });
 }
 function yinweiDuelPresenceChanged(account){return transaction(()=>{actor(account);return {notifyAccounts:sweep(account,now())};});}
 function sweepYinweiDuels(){return transaction(()=>{const changed=[];for(const entry of all("SELECT id FROM yinwei_duels WHERE status IN('pending','active')")){const row=read(entry.id);if(advance(row,now()))changed.push(...people(row));}return {notifyAccounts:[...new Set(changed)]};});}
 return {getYinweiDuels,yinweiDuelAction,yinweiDuelPresenceChanged,sweepYinweiDuels,yinweiDuelCatalog};
}
