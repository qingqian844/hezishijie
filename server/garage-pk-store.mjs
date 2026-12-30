import {heroFlowers} from './garage-hero-meet.mjs';
import {sunWeek,sunRaceDrop,stoneRow} from './sun-stones.mjs';
import {drawRaceFlowers} from './garage-flowers.mjs';
import {CONTEST,canContest,settleContest} from './garage-pk-contest.mjs';
import {drawFriendCharm,readCharmCase,FRIEND_CHARMS} from './garage-charms.mjs';
import {randomUUID} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {GARAGE_PK_RULES as R,garagePkDuration,garagePkCatalog} from './garage-pk-catalog.mjs';
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const live=new Set(['pending','active']);
const token=value=>{if(typeof value!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(value))fail(400,'GARAGE_PK_TOKEN','操作或赛车编号无效');return value;};
const fields=(body,keys)=>{if(!body||typeof body!=='object'||Array.isArray(body)||![Object.prototype,null].includes(Object.getPrototypeOf(body))||Object.keys(body).length!==keys.length||Object.keys(body).some(key=>!keys.includes(key)))fail(400,'GARAGE_PK_FIELDS','赛车PK请求包含不允许修改的字段');};

/** Identity, presence, friendship and car snapshots are trusted server callbacks.
 * Completion, two receipts, both mission hooks and profile writes share one SQLite
 * transaction. No client result/finish input exists. Public methods notify only
 * after COMMIT; onCommitted must never mutate this database transaction.
 */
export function createGaragePkStore({talent,garage,db,one,run,transaction,requireProfile,persist,getPresence,areFriends,isAccountAllowed,getGarageCarSnapshot,requireGaragePkIdle,onCarPk,onCommitted,now=Date.now,uuid=randomUUID}={}){
 const callbacks=[one,run,transaction,requireProfile,persist,getPresence,areFriends,isAccountAllowed,getGarageCarSnapshot,requireGaragePkIdle,onCarPk];
 if(!db||!callbacks.every(fn=>typeof fn==='function')||callbacks.some(fn=>fn.constructor.name==='AsyncFunction'))throw new TypeError('Garage PK requires synchronous trusted SQLite, presence, car and completion callbacks');
 db.exec(`CREATE TABLE IF NOT EXISTS garage_pk_sessions(pk_id TEXT PRIMARY KEY,challenger TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,recipient TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,garage_owner TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,server INTEGER NOT NULL,status TEXT NOT NULL CHECK(status IN('pending','active','completed','rejected','cancelled','expired','disconnected')),data TEXT NOT NULL CHECK(json_valid(data)),created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,CHECK(challenger<>recipient),CHECK(garage_owner=recipient)) STRICT;
 CREATE TABLE IF NOT EXISTS garage_pk_locks(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,pk_id TEXT NOT NULL REFERENCES garage_pk_sessions(pk_id) ON DELETE CASCADE) STRICT;
 CREATE TABLE IF NOT EXISTS garage_pk_actions(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,body TEXT NOT NULL,pk_id TEXT NOT NULL REFERENCES garage_pk_sessions(pk_id) ON DELETE CASCADE,created_at INTEGER NOT NULL,PRIMARY KEY(account,request_id)) STRICT;
 CREATE TABLE IF NOT EXISTS garage_pk_completions(pk_id TEXT NOT NULL REFERENCES garage_pk_sessions(pk_id) ON DELETE CASCADE,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,opponent TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,receipt_id TEXT NOT NULL UNIQUE,detail TEXT NOT NULL CHECK(json_valid(detail)),completed_at INTEGER NOT NULL,PRIMARY KEY(pk_id,account),CHECK(account<>opponent)) STRICT;
 CREATE TABLE IF NOT EXISTS garage_pk_versions(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,version INTEGER NOT NULL CHECK(version>=0)) STRICT;
 CREATE INDEX IF NOT EXISTS garage_pk_hero_round ON garage_pk_completions(json_extract(detail,'$.heroFlowers.start'),completed_at);
 CREATE INDEX IF NOT EXISTS garage_pk_paints ON garage_pk_completions(account);
 CREATE INDEX IF NOT EXISTS garage_pk_challenger_history ON garage_pk_sessions(challenger,created_at);
 CREATE INDEX IF NOT EXISTS garage_pk_recipient_history ON garage_pk_sessions(recipient,created_at);`);
 const all=(sql,...args)=>db.prepare(sql).all(...args);
 const actor=account=>{requireAccount(account);const p=requireProfile(account);if(p.account!==account)fail(404,'ACCOUNT_NOT_FOUND','账号不存在');return p;};
 const read=id=>{const row=one('SELECT * FROM garage_pk_sessions WHERE pk_id=?',id);return row?{...row,data:JSON.parse(row.data)}:null;};
 const current=account=>{const row=one('SELECT pk_id FROM garage_pk_locks WHERE account=?',account);return row?read(row.pk_id):null;};
 const people=row=>[row.challenger,row.recipient];
 const has=(row,account)=>row&&people(row).includes(account);
 const version=account=>one('SELECT version FROM garage_pk_versions WHERE account=?',account)?.version||0;
 function bump(row){row.data.version++;for(const account of people(row))run('INSERT INTO garage_pk_versions VALUES(?,1) ON CONFLICT(account) DO UPDATE SET version=version+1',account);}
 function write(row,time){run('UPDATE garage_pk_sessions SET status=?,data=?,updated_at=? WHERE pk_id=?',row.status,JSON.stringify(row.data),time,row.pk_id);}
 function scope(account){const profile=actor(account),presence=getPresence(account);return {profile,presence,allowed:isAccountAllowed(account)===true,online:presence?.online===true&&presence.authenticated===true};}
 function sameRoom(a,b,owner,server){return [a,b].every(s=>s.allowed&&s.online&&s.presence.scene===R.scene&&s.profile.scene===R.scene&&s.presence.server===server&&s.profile.server===server&&s.presence.owner===owner&&(s.profile.visitOwner||s.profile.account)===owner)&&Number.isInteger(server)&&server>=1&&server<=120;}
 function permission(row){return areFriends(row.challenger,row.recipient)===true;}
 function terminal(row,status,reason,time){row.status=status;row.data.endedAt=time;row.data.endReason=reason;run('DELETE FROM garage_pk_locks WHERE pk_id=?',row.pk_id);bump(row);write(row,time);}
 function complete(row){
  const time=row.data.readyAt;row.status='completed';row.data.endedAt=time;row.data.endReason='automatic-finish';
  const racers=row.data.racers,[a,b]=racers,draw=a.durationMs===b.durationMs,winner=draw?null:a.durationMs<b.durationMs?a.account:b.account;
  row.data.result={winner,draw,placements:racers.map(r=>({account:r.account,place:draw||r.account===winner?1:2,outcome:draw?'draw':r.account===winner?'won':'lost',durationMs:r.durationMs}))};
  // Being accepted into this automatic server race constitutes participation
  // once its server countdown ends. Aborted races never write completions.
  for(const racer of racers)racer.participatedAt=row.data.startsAt;
  bump(row);write(row,time);
  for(const account of people(row)){
   const own=racers.find(r=>r.account===account),opponent=racers.find(r=>r.account!==account),outcome=row.data.result.placements.find(p=>p.account===account).outcome;
   const receipt={id:'garage-pk:'+row.pk_id+':'+account,pkId:row.pk_id,account,opponent:opponent.account,garageOwner:row.garage_owner,ownCarInstanceId:own.car.instanceId,ownTier:own.car.tuneTier??0,opponentCarInstanceId:opponent.car.instanceId,rulesVersion:row.data.rulesVersion,sourceKind:'friend-pk',acceptedAt:row.data.acceptedAt,startedAt:row.data.startsAt,participatedAt:own.participatedAt,completedAt:time,outcome,endReason:row.data.endReason,fee:{...R.fee},reward:null};
   if(row.data.rulesVersion===CONTEST.version)
    Object.assign(receipt,settleContest(garage,account,row.challenger,outcome));
   // The private draw is committed atomically with both racers' receipts.
   receipt.charm=drawFriendCharm(friendCharmCase(account));
   if(garage?.finishGuns)receipt.gun=garage.finishGuns(receipt);
   const meet=heroFlowers(time,receipt.reward);
   if(meet)receipt.heroFlowers=meet;
   const flowers=drawRaceFlowers(time);
   if(flowers)receipt.flowers=flowers;
   if(sunWeek(time))receipt.sunStone=sunRaceDrop(time,row.pk_id,account,actor(account).inventory.items);
   if(talent)receipt.summer=talent.race(account,row.pk_id,time,outcome!=='lost',true);
   run('INSERT INTO garage_pk_completions VALUES(?,?,?,?,?,?)',row.pk_id,account,opponent.account,receipt.id,JSON.stringify(receipt),time);
  }
  // Both completions must exist before either hook validates the same DB.
  for(const account of people(row)){
   const profile=actor(account),receipt=JSON.parse(one('SELECT detail FROM garage_pk_completions WHERE pk_id=? AND account=?',row.pk_id,account).detail);
   if(receipt.sunStone?.amount)profile.inventory.items.push(stoneRow());
   const result=onCarPk(profile,{pkId:row.pk_id,receiptId:receipt.id,opponentAccount:receipt.opponent});
   if(result&&typeof result.then==='function')throw new TypeError('Garage PK completion hook must be synchronous');
   persist(profile);
  }
  run('DELETE FROM garage_pk_locks WHERE pk_id=?',row.pk_id);
 }
 function advance(row,time){
  if(!row||!live.has(row.status))return false;
  const scopes=people(row).map(scope);
  if(!permission(row)||scopes.some(s=>!s.allowed)){terminal(row,'cancelled','friend-permission-revoked',time);return true;}
  if(scopes.some(s=>!s.online)){terminal(row,'disconnected','participant-offline',time);return true;}
  if(!sameRoom(...scopes,row.garage_owner,row.server)){terminal(row,'cancelled','scope-left',time);return true;}
  try{getGarageCarSnapshot(row.challenger,row.data.cars.challengerInstanceId);getGarageCarSnapshot(row.recipient,row.data.cars.recipientInstanceId);}catch(error){if(error instanceof ApiError&&error.code==='GARAGE_CAR_NOT_OWNED'){terminal(row,'cancelled','car-unavailable',time);return true;}throw error;}
  if(row.status==='pending'&&time>=row.data.expiresAt){terminal(row,'expired','invite-timeout',time);return true;}
  if(row.status==='active'&&time>=row.data.readyAt){
   // Pending and live race locks already prevent training and racing.
   // A cancellation, a lost presence or missing stock never spends a wrench.
   if(row.data.rulesVersion===CONTEST.version&&!canContest(garage,row.challenger))
    terminal(row,'cancelled','supplies-changed',time);
   else complete(row);
   return true;
  }
  return false;
 }
 function publicPk(row,account){
  if(!has(row,account))return null;
  const d=row.data,receipt=one('SELECT detail FROM garage_pk_completions WHERE pk_id=? AND account=?',row.pk_id,account);
  const contest=d.rulesVersion===CONTEST.version;
  const detail=receipt?JSON.parse(receipt.detail):null;
  return {...(contest&&{contest:true}),pkId:row.pk_id,version:d.version,status:row.status,phase:row.status==='active'?(now()<d.startsAt?'countdown':'racing'):row.status,challenger:{account:row.challenger,name:actor(row.challenger).name},recipient:{account:row.recipient,name:actor(row.recipient).name},garageOwner:row.garage_owner,server:row.server,scene:R.scene,createdAt:row.created_at,expiresAt:d.expiresAt,acceptedAt:d.acceptedAt,startsAt:d.startsAt,readyAt:d.readyAt,endedAt:d.endedAt,endReason:d.endReason,rulesVersion:d.rulesVersion,sourceKind:'friend-pk',cars:{...d.cars},racers:d.racers.map(r=>({...structuredClone(r),progress:row.status==='completed'?1:Math.max(0,Math.min(1,(now()-d.startsAt)/r.durationMs))})),result:structuredClone(d.result),receipt:detail,fee:detail?.fee??{...R.fee},reward:detail?.reward??null};
 }
 function view(account,{pkId,replayed=false,notifyAccounts=[]}={}){const rows=all('SELECT pk_id FROM garage_pk_sessions WHERE challenger=? OR recipient=? ORDER BY created_at DESC,rowid DESC LIMIT ?',account,account,R.historyLimit);return {profile:actor(account),garagePk:{account,version:version(account),...(garage&&{contest:CONTEST}),current:publicPk(current(account),account),history:rows.map(r=>publicPk(read(r.pk_id),account)),rules:{...R,fee:{...R.fee}},fee:{...R.fee},reward:null},...(pkId?{pk:publicPk(read(pkId),account)}:{}),replayed,serverTime:now(),notifyAccounts:[...new Set(notifyAccounts)]};}
 function notify(accounts){if(!accounts.length||!onCommitted)return;try{const result=onCommitted([...new Set(accounts)]);if(result?.catch)result.catch(error=>console.error('Garage PK notification failed:',error.message));}catch(error){console.error('Garage PK notification failed:',error.message);}}
 function sweepAccounts(accounts,time){const changed=[];for(const account of new Set(accounts)){const row=current(account);if(advance(row,time))changed.push(...people(row));}return [...new Set(changed)];}
 function getGaragePk(account){const value=transaction(()=>{actor(account);const changed=sweepAccounts([account],now());return view(account,{notifyAccounts:changed});});notify(value.notifyAccounts);return value;}
 function garagePkAction(account,body){
  const allowed={invite:['action','garageOwner','ownCarInstanceId','opponentCarInstanceId','requestId','expectedVersion'],accept:['action','pkId','requestId','expectedVersion'],reject:['action','pkId','requestId','expectedVersion'],cancel:['action','pkId','requestId','expectedVersion']};
  if(body?.contest===true&&(body.action==='invite'||body.action==='accept'))
   allowed[body.action].push('contest');
  if(!Object.hasOwn(allowed,body?.action))fail(400,'GARAGE_PK_ACTION','请选择有效的赛车PK操作');fields(body,allowed[body.action]);token(body.requestId);
  if(!Number.isSafeInteger(body.expectedVersion)||body.expectedVersion<0)fail(400,'GARAGE_PK_VERSION','赛车PK版本无效');
  if(body.action==='invite'){requireAccount(body.garageOwner);token(body.ownCarInstanceId);token(body.opponentCarInstanceId);}else token(body.pkId);
  const fingerprint=JSON.stringify(Object.fromEntries(allowed[body.action].map(key=>[key,body[key]]))),time=now();
  // Lifecycle updates commit even when a stale control request is rejected.
  const changed=transaction(()=>{actor(account);return sweepAccounts([account,...(body.action==='invite'&&one('SELECT 1 FROM users WHERE account=?',body.garageOwner)?[body.garageOwner]:[])],time);});notify(changed);
  const value=transaction(()=>{
   actor(account);const replay=one('SELECT * FROM garage_pk_actions WHERE account=? AND request_id=?',account,body.requestId);
   if(replay){if(replay.body!==fingerprint)fail(409,'GARAGE_PK_REQUEST_CONFLICT','操作编号已经用于其他请求');return view(account,{pkId:replay.pk_id,replayed:true,notifyAccounts:changed});}
   if(body.expectedVersion!==version(account))fail(409,'GARAGE_PK_STALE','赛车PK已经变化，请刷新后再操作');
   let row;
   if(body.action==='invite'){
    const target=body.garageOwner;if(target===account)fail(400,'GARAGE_PK_SELF','不能向自己发起赛车PK');actor(target);
    if(areFriends(account,target)!==true)fail(403,'GARAGE_PK_FRIEND_REQUIRED','只有双方同意且未屏蔽的好友可以赛车PK');
    const a=scope(account),b=scope(target);if(!a.allowed||!b.allowed)fail(403,'GARAGE_PK_ACCOUNT_RESTRICTED','账号当前不能参加赛车PK');if(!a.online||!b.online)fail(409,'GARAGE_PK_OFFLINE','请等双方在线后再邀请');
    if(!sameRoom(a,b,target,a.profile.server))fail(409,'GARAGE_PK_SCOPE','请在同一服务器的好友车库赛车PK');
    if(current(account)||current(target))fail(409,'GARAGE_PK_BUSY','自己或好友正在处理另一场赛车PK');
    getGarageCarSnapshot(account,body.ownCarInstanceId);getGarageCarSnapshot(target,body.opponentCarInstanceId);requireGaragePkIdle(account);requireGaragePkIdle(target);
    if(body.contest&&!canContest(garage,account))fail(409,'GARAGE_PK_WRENCHES','发起声望赛需要 2 把扳手');
    const id=token(uuid()),data={version:0,rulesVersion:body.contest?CONTEST.version:R.version,cars:{challengerInstanceId:body.ownCarInstanceId,recipientInstanceId:body.opponentCarInstanceId},expiresAt:time+R.inviteMs,acceptedAt:null,startsAt:null,readyAt:null,endedAt:null,endReason:null,racers:[],result:null};
    run("INSERT INTO garage_pk_sessions VALUES(?,?,?,?,?,'pending',?,?,?)",id,account,target,target,a.profile.server,JSON.stringify(data),time,time);
    for(const who of [account,target])run('INSERT INTO garage_pk_locks VALUES(?,?)',who,id);
    row=read(id);bump(row);write(row,time);
   }else{
    row=read(body.pkId);if(!has(row,account))fail(404,'GARAGE_PK_NOT_FOUND','没有找到自己的赛车PK');
    if(!live.has(row.status))fail(409,'GARAGE_PK_FINISHED','这场赛车PK已经结束');
    if(body.action==='accept'||body.action==='reject'){
     if(account!==row.recipient)fail(403,'GARAGE_PK_RECIPIENT','只有受邀好友可以应答');if(row.status!=='pending')fail(409,'GARAGE_PK_FINISHED','邀请已经结束');
     if(body.action==='reject')terminal(row,'rejected','recipient-rejected',time);
     else{
      const [a,b]=people(row).map(scope);if(!permission(row))fail(403,'GARAGE_PK_FRIEND_REQUIRED','好友关系已经变化');if(!sameRoom(a,b,row.garage_owner,row.server))fail(409,'GARAGE_PK_SCOPE','双方必须同时在同服好友车库');
      requireGaragePkIdle(row.challenger,{pkId:row.pk_id});requireGaragePkIdle(row.recipient,{pkId:row.pk_id});
      const contest=row.data.rulesVersion===CONTEST.version;
      if(contest!==!!body.contest)fail(409,'GARAGE_PK_TERMS','请核对比赛规则后再应战');
      if(contest&&!canContest(garage,row.challenger))fail(409,'GARAGE_PK_WRENCHES','发起方扳手不足');
      row.data.racers=people(row).map((who,index)=>{const car=getGarageCarSnapshot(who,index?row.data.cars.recipientInstanceId:row.data.cars.challengerInstanceId);return {account:who,name:actor(who).name,car,durationMs:garagePkDuration(car.stats),participatedAt:null};});
      row.status='active';row.data.acceptedAt=time;row.data.startsAt=time+R.countdownMs;row.data.readyAt=row.data.startsAt+Math.max(...row.data.racers.map(r=>r.durationMs));row.data.expiresAt=row.data.readyAt;bump(row);write(row,time);
     }
    }else terminal(row,'cancelled','participant-cancelled',time);
   }
   run('INSERT INTO garage_pk_actions VALUES(?,?,?,?,?)',account,body.requestId,fingerprint,row.pk_id,time);return view(account,{pkId:row.pk_id,notifyAccounts:[...changed,...people(row)]});
  });notify(value.notifyAccounts);return value;
 }
 function garagePkPresenceChanged(account){const result=transaction(()=>{actor(account);return {notifyAccounts:sweepAccounts([account],now())};});notify(result.notifyAccounts);return result;}
 function sweepGaragePk(){const result=transaction(()=>{const changed=[];for(const r of all("SELECT pk_id FROM garage_pk_sessions WHERE status IN('pending','active')")){const row=read(r.pk_id);if(advance(row,now()))changed.push(...people(row));}return {notifyAccounts:[...new Set(changed)]};});notify(result.notifyAccounts);return result;}
 // Only terminal, valid races write a single per-player completion. Do not
 // use the limited UI history, invites or mission progress as entitlement.
 // First race and the race after every miss succeed, so the first 2n-1
 // receipts always determine the complete collection, even for old saves.
 const friendCharmCase=account=>readCharmCase(all(`SELECT json_extract(detail,'$.charm.id') AS id,
   json_type(detail,'$.charm') IS NULL AS legacy FROM garage_pk_completions
   WHERE account=? ORDER BY rowid LIMIT ?`,account,2*FRIEND_CHARMS.length-1));
 const completedFriendRaces=account=>one('SELECT count(*) AS n FROM garage_pk_completions WHERE account=?',account).n;
 // Pre-tuning receipts were all earned on entry-grade cars.
 const partRuns=account=>all(`SELECT json_extract(detail,'$.ownCarInstanceId') AS instanceId,
   coalesce(json_extract(detail,'$.ownTier'),0) AS tier,count(*) AS runs
   FROM garage_pk_completions WHERE account=? GROUP BY 1,2`,account);
 return {garagePkCatalog,getGaragePk,completedFriendRaces,friendCharmCase,partRuns,garagePkAction,garagePkPresenceChanged,sweepGaragePk,isGaragePkBusy(account,exceptPkId){const row=current(account);return !!row&&live.has(row.status)&&row.pk_id!==exceptPkId;}};
}
