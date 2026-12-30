import {createHash,randomUUID,randomBytes} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {TEAM_COMBAT_RULES as R,teamRelicDefinition,TEAM_RELIC_ART} from './team-combat-catalog.mjs';
import {createWarContribution} from './team-contribution.mjs';
import {createMarch,marchActions,isMarch,beginMarch,resetFormation,marchGold} from './team-march.mjs';
import {applyTeamRelic,simulateTeamWar} from './team-combat-engine.mjs';
const fail=(status,code,message)=>{throw new ApiError(status,code,message);},copy=v=>structuredClone(v),digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v);
const day=t=>new Date(t+28800000).toISOString().slice(0,10),hour=t=>new Date(t+28800000).getUTCHours();
const positive=v=>{if(!Number.isSafeInteger(v)||v<1)fail(400,'TEAM_COMBAT_ID','堂编号无效');return v;};
export function createTeamCombatStore({db,one,run,transaction,now=Date.now,requireProfile,persist,getKuntaCombatSnapshot,isCombatBusy=()=>false,getLiveActor=()=>null,getTeamGrowth,getTeamRank,readWallet,pay}={}){
 if(![one,run,transaction,requireProfile,persist,getKuntaCombatSnapshot,getLiveActor,getTeamGrowth,getTeamRank,isCombatBusy].every(f=>typeof f==='function'&&f.constructor.name!=='AsyncFunction'))throw new TypeError('Team combat requires synchronous authority callbacks');
 db.exec(`CREATE TABLE IF NOT EXISTS team_combat_halls(team_id INTEGER PRIMARY KEY REFERENCES teams(id),data TEXT NOT NULL CHECK(json_valid(data)),updated_at INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS team_combat_actions(account TEXT NOT NULL REFERENCES users(account),request_id TEXT NOT NULL,body_hash TEXT NOT NULL,result TEXT NOT NULL CHECK(json_valid(result)),created_at INTEGER NOT NULL,PRIMARY KEY(account,request_id)) STRICT;
 CREATE TABLE IF NOT EXISTS team_combat_relic_equipment(account TEXT PRIMARY KEY REFERENCES users(account),team_id INTEGER NOT NULL REFERENCES teams(id),joined_at INTEGER NOT NULL,kind TEXT NOT NULL,equipped INTEGER NOT NULL CHECK(equipped IN(0,1))) STRICT;
 CREATE TABLE IF NOT EXISTS team_combat_wars(id TEXT PRIMARY KEY,attacker INTEGER NOT NULL REFERENCES teams(id),defender INTEGER NOT NULL REFERENCES teams(id),status TEXT NOT NULL CHECK(status IN('waiting','registration','completed','expired')),data TEXT NOT NULL CHECK(json_valid(data)),created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS team_combat_war_halls(team_id INTEGER PRIMARY KEY REFERENCES teams(id),war_id TEXT NOT NULL REFERENCES team_combat_wars(id)) STRICT;
 CREATE TABLE IF NOT EXISTS team_combat_war_settlements(war_id TEXT PRIMARY KEY REFERENCES team_combat_wars(id),receipt_id TEXT NOT NULL UNIQUE,report_hash TEXT NOT NULL,result TEXT NOT NULL CHECK(json_valid(result)),created_at INTEGER NOT NULL) STRICT;
 CREATE INDEX IF NOT EXISTS combat_wars_attacker_done ON team_combat_wars(attacker,id) WHERE status='completed';
 CREATE INDEX IF NOT EXISTS combat_wars_defender_done ON team_combat_wars(defender,id) WHERE status='completed';
 CREATE TABLE IF NOT EXISTS team_combat_locks(account TEXT PRIMARY KEY REFERENCES users(account),kind TEXT NOT NULL,object_id TEXT NOT NULL,expires_at INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS team_combat_bosses(event_id TEXT PRIMARY KEY,team_id INTEGER NOT NULL REFERENCES teams(id),day TEXT NOT NULL,data TEXT NOT NULL CHECK(json_valid(data)),UNIQUE(team_id,day)) STRICT;
 CREATE TABLE IF NOT EXISTS team_combat_boss_rewards(account TEXT NOT NULL REFERENCES users(account),event_id TEXT NOT NULL REFERENCES team_combat_bosses(event_id),coins INTEGER NOT NULL CHECK(coins>=0),created_at INTEGER NOT NULL,PRIMARY KEY(account,event_id)) STRICT;
 CREATE TABLE IF NOT EXISTS team_combat_boss_daily_awards(account TEXT NOT NULL REFERENCES users(account),day TEXT NOT NULL,event_id TEXT NOT NULL REFERENCES team_combat_bosses(event_id),coins INTEGER NOT NULL CHECK(coins>=0),created_at INTEGER NOT NULL,PRIMARY KEY(account,day)) STRICT;
 INSERT OR IGNORE INTO team_combat_boss_daily_awards SELECT r.account,b.day,r.event_id,r.coins,r.created_at FROM team_combat_boss_rewards r JOIN team_combat_bosses b ON b.event_id=r.event_id WHERE r.coins>0 ORDER BY r.created_at;
 CREATE TABLE IF NOT EXISTS team_combat_membership_epoch(account TEXT PRIMARY KEY REFERENCES users(account),serial INTEGER NOT NULL CHECK(serial>=0)) STRICT;
 CREATE TRIGGER IF NOT EXISTS team_combat_member_deleted AFTER DELETE ON team_members BEGIN
  DELETE FROM team_combat_relic_equipment WHERE account=OLD.account; DELETE FROM team_combat_locks WHERE account=OLD.account;
  INSERT INTO team_combat_membership_epoch VALUES(OLD.account,1) ON CONFLICT(account) DO UPDATE SET serial=serial+1;
 END;`);
 const credits=createWarContribution({db,one,run});
 const all=(q,...args)=>db.prepare(q).all(...args),actor=account=>{requireAccount(account);const p=requireProfile(account);if(p?.account!==account)fail(403,'TEAM_COMBAT_ACCOUNT','只能使用本人账号');return p;};
 // Project only settled outcomes, never roster, treasury, report or mere declarations.
 // Reading the receipt instead of maintaining counters also covers old saves and retries.
 const records=db.prepare(`
   WITH finished AS (
     SELECT w.attacker,w.defender,json_extract(s.result,'$.winner') AS victor
       FROM team_combat_wars w JOIN team_combat_war_settlements s ON s.war_id=w.id
       WHERE w.status='completed' AND (w.attacker=? OR w.defender=?)
         AND json_extract(s.result,'$.reason')<>'empty-roster'
         AND json_type(s.result,'$.winner') IN ('integer','null')
   )
   SELECT count(*) FILTER (WHERE victor=?) AS wins,
          count(*) FILTER (WHERE victor<>? AND victor IN (attacker,defender)) AS losses,
          count(*) FILTER (WHERE victor IS NULL) AS draws
   FROM finished`);
 function teamBattleRecord(id){
   positive(id);
   const {wins,losses,draws}=records.get(id,id,id,id),total=wins+losses+draws;
   return {wins,losses,draws,winRate:total?Math.floor(100*wins/total):0};
 }
 function clock(){const t=now();if(!Number.isSafeInteger(t)||t<0||t>253402271999999)fail(503,'TEAM_COMBAT_CLOCK','堂战时钟不可用');return t;}
 const membership=account=>one('SELECT m.*,t.owner,t.name,t.created_at FROM team_members m JOIN teams t ON t.id=m.team_id AND t.active=1 WHERE m.account=?',account);
 function member(account,id){actor(account);const m=membership(account);if(!m||id!==undefined&&m.team_id!==positive(id))fail(403,'TEAM_MEMBERSHIP_REQUIRED','你已不是这个堂的成员');return m;}
 const team=id=>{const row=one('SELECT * FROM teams WHERE active=1 AND id=?',positive(id));if(!row)fail(404,'TEAM_NOT_FOUND','这个堂已经关闭');return row;},recipients=id=>all('SELECT account FROM team_members WHERE team_id=?',id).map(r=>r.account);
 const ownGrowth=id=>{const t=team(id),g=getTeamGrowth(t.owner)?.growth;if(!g||g.teamId!==id)fail(409,'TEAM_COMBAT_GROWTH','堂成长记录不可用');return g;},membershipEpoch=account=>one('SELECT serial FROM team_combat_membership_epoch WHERE account=?',account)?.serial||0;
 function state(id,time=clock()){const row=one('SELECT data FROM team_combat_halls WHERE team_id=?',id),s=row?JSON.parse(row.data):{version:R.version,revision:0,horns:R.hornMax,hornAt:time,day:day(time),declared:0,losses:0,truceUntil:0,lastWarId:null};const added=Math.floor(Math.max(0,time-s.hornAt)/R.hornEveryMs);if(added){s.horns=Math.min(R.hornMax,s.horns+added);s.hornAt+=added*R.hornEveryMs;}if(s.day!==day(time)){s.day=day(time);s.declared=0;s.losses=0;if(s.marches)s.marches=0;}return s;}
 // Advancing either half of an economic operation without its hall record
 // would allow a debit or combat settlement with no retrievable receipt.
 function saveOne(sql,...fields){
  const written=run(sql,...fields);
  if(written?.changes!==1)fail(503,'TEAM_COMBAT_SAVE','堂战记录未能完整保存，请重查原单。');
  return written;
 }
 function writeState(id,s,time){s.revision++;saveOne('INSERT INTO team_combat_halls VALUES(?,?,?) ON CONFLICT(team_id) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at',id,JSON.stringify(s),time);}
 const warRead=id=>{const r=one('SELECT * FROM team_combat_wars WHERE id=?',id);return r?{...r,data:JSON.parse(r.data)}:null;};
 const warWrite=(w,time)=>saveOne('UPDATE team_combat_wars SET status=?,data=?,updated_at=? WHERE id=?',w.status,JSON.stringify(w.data),time,w.id);
 const activeWar=id=>{const r=one('SELECT war_id FROM team_combat_war_halls WHERE team_id=?',id);return r?warRead(r.war_id):null;};
 function residence(account,m,context,{standing=false}={}){const p=actor(account),live=typeof context?.sessionId==='string'?getLiveActor(account,{sessionId:context.sessionId}):null;if(!live||p.scene!=='tang'||p.visitOwner!==m.owner||p.visitTeamId!==m.team_id||live.scene!=='tang'||live.server!==p.server||live.owner!==m.owner||live.teamId!==m.team_id)fail(409,'TEAM_COMBAT_RESIDENCE','请使用当前在线会话进入本堂驻地');if(standing&&(live.moving!==false||live.pose!==null))fail(409,'TEAM_BOSS_STANDING','请站定后再攻击年兽');}
 const officer=(account,elder=false)=>{if(!(elder?['owner','deputy','elder']:['owner','deputy']).includes(getTeamRank(account)))fail(403,'TEAM_OFFICER_REQUIRED','当前官职不能进行这个操作');};
 function idle(account){if(isCombatBusy(account))fail(409,'TEAM_COMBAT_BUSY','请先结束当前其他战斗');}
 function relicView(account){const m=membership(account);if(!m)return null;const g=ownGrowth(m.team_id);if(!g.relicKind)return null;const r=one('SELECT * FROM team_combat_relic_equipment WHERE account=?',account),equipped=!!r&&r.team_id===m.team_id&&r.joined_at===m.joined_at&&r.kind===g.relicKind&&r.equipped===1;return {instanceId:'team-relic:'+m.team_id+':'+m.joined_at+':'+g.relicKind,teamId:m.team_id,joinedAt:m.joined_at,...teamRelicDefinition(g.relicKind,g.relicLevel),art:null,originalArtPath:'canvas/tang_relic/images/'+TEAM_RELIC_ART[g.relicKind],equipped,source:'current-server-membership',persistedInKuntaItems:false};}
 function getTeamCombatSnapshot(account){actor(account);const base=getKuntaCombatSnapshot(account),r=relicView(account);return applyTeamRelic(base,r?.equipped?r:null);}
 function onTeamCombatMembershipChanged(account){const m=membership(account),r=one('SELECT * FROM team_combat_relic_equipment WHERE account=?',account);if(!m||r&&(r.team_id!==m.team_id||r.joined_at!==m.joined_at))run('DELETE FROM team_combat_relic_equipment WHERE account=?',account);if(!m)run('DELETE FROM team_combat_locks WHERE account=?',account);}
 function activeLock(account){const row=one('SELECT * FROM team_combat_locks WHERE account=?',account);if(!row)return null;if(row.kind==='boss')return row.expires_at>clock()?row:null;const w=warRead(row.object_id);return !w||w.status==='registration'?row:null;}
 function isTeamCombatBusy(account){return !!activeLock(account);}
 function lock(account,kind,id,until){const old=activeLock(account);if(old&&(old.kind!==kind||old.object_id!==id))fail(409,'TEAM_COMBAT_BUSY','请先结束另一场堂战');saveOne('INSERT INTO team_combat_locks VALUES(?,?,?,?) ON CONFLICT(account) DO UPDATE SET kind=excluded.kind,object_id=excluded.object_id,expires_at=excluded.expires_at',account,kind,id,until);}
 function treasury(id,amount,time){const g=ownGrowth(id),keys=['version','revision','gold','level','badgeLevel','relicLevel','relicXp','relicKind'],s=Object.fromEntries(keys.map(k=>[k,g[k]]));if(!Number.isSafeInteger(amount)||s.gold+amount<0||s.gold+amount>R.maxBalance)fail(409,'TEAM_COMBAT_TREASURY','堂金币余额不可用');s.gold+=amount;s.revision++;saveOne('INSERT INTO team_growth_state VALUES(?,?,?) ON CONFLICT(team_id) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at',id,JSON.stringify(s),time);}
 const validFighter=(f,id)=>membership(f.account)?.team_id===id&&f.membershipEpoch===membershipEpoch(f.account);
 const march=createMarch({readWallet,pay,getTeamRank,validFighter,warWrite,writeState,state,finishWar});
 function finishWar(w,time,{expired=false}={}){if(!['waiting','registration'].includes(w.status))return;if(one('SELECT 1 FROM team_combat_war_settlements WHERE war_id=?',w.id))fail(503,'TEAM_WAR_RECEIPT','堂战结算记录需要核对');const ids=[w.attacker,w.defender],states=ids.map(id=>state(id,time));if(expired&&isMarch(w)){
   w.status='expired';w.data.outcome={reason:'hall-closed',gold:0};
  }else if(expired){w.status='expired';states[0].horns=Math.min(R.hornMax,states[0].horns+1);if(states[0].day===w.data.declaredDay)states[0].declared=Math.max(0,states[0].declared-1);w.data.outcome={reason:'acceptance-expired',gold:0};}else{
   const rosters=w.data.rosters.map((r,index)=>r.filter(f=>validFighter(f,ids[index])));const report=simulateTeamWar(rosters,w.data.seed);let amount=0;
   if(report.winner!==null&&rosters.every(r=>r.length)){const loser=1-report.winner,loserGold=ownGrowth(ids[loser]).gold,winnerGold=ownGrowth(ids[report.winner]).gold;amount=isMarch(w)?marchGold(loserGold,winnerGold):Math.min(R.stakeMax,loserGold,R.maxBalance-winnerGold);if(amount){treasury(ids[loser],-amount,time);treasury(ids[report.winner],amount,time);}states[loser].losses++;}
   w.status='completed';w.data.report=report;w.data.outcome={winner:report.winner===null?null:ids[report.winner],gold:amount,reason:report.reason};
  }w.data.endedAt=time;w.data.outcome.receiptId='team-war:'+w.id;saveOne('INSERT INTO team_combat_war_settlements VALUES(?,?,?,?,?)',w.id,w.data.outcome.receiptId,digest(w.data.report||w.data.outcome),JSON.stringify(w.data.outcome),time);
  credits.settle(w,time);
  for(let i=0;i<2;i++){states[i].lastWarId=w.id;writeState(ids[i],states[i],time);}warWrite(w,time);run('DELETE FROM team_combat_war_halls WHERE war_id=?',w.id);run('DELETE FROM team_combat_locks WHERE object_id=?',w.id);}
 function advance(id,time){const w=activeWar(id);if(w&&![w.attacker,w.defender].every(tid=>one('SELECT 1 FROM teams WHERE id=? AND active=1',tid))){finishWar(w,time,{expired:true});return true;}if(w?.status==='waiting'&&time>=w.data.acceptUntil){finishWar(w,time,{expired:true});return true;}if(w?.status==='registration'){
   if(isMarch(w))march.sweep(w,Math.min(time,w.data.signupUntil));
   if(time>=w.data.signupUntil){finishWar(w,isMarch(w)?w.data.signupUntil:time);return true;}
  }return false;}
 function sweepTeamCombat(){return transaction(()=>{const time=clock(),notify=new Set(),settledWarIds=[];for(const w of all("SELECT id,attacker,defender FROM team_combat_wars WHERE status IN('waiting','registration')"))if(advance(w.attacker,time)){settledWarIds.push(w.id);[...recipients(w.attacker),...recipients(w.defender)].forEach(a=>notify.add(a));}run("DELETE FROM team_combat_locks WHERE kind='boss' AND expires_at<=?",time);return {notifyAccounts:[...notify],settledWarIds};});}
 function admission(context){if(context?.draining===true)fail(503,'DEPLOYMENT_DRAIN','服务器正在更新，请稍后再进入战斗');}
 function warView(w,account){if(!w)return null;return {id:w.id,status:w.status,attacker:w.attacker,defender:w.defender,...copy(w.data),myContribution:credits.read(account,w)};}
 function bossView(id,time){const eventId='team-boss:'+id+':'+day(time),row=one('SELECT data FROM team_combat_bosses WHERE event_id=?',eventId),g=ownGrowth(id),b=row?JSON.parse(row.data):{eventId,day:day(time),maxHp:R.bossBaseHp+g.level*R.bossHpPerLevel,hp:R.bossBaseHp+g.level*R.bossHpPerLevel,level:g.level,participants:{},defeatedAt:null};return {...b,open:hour(time)>=R.bossStartHour&&hour(time)<R.bossEndHour,participants:Object.values(b.participants),itemRulesRecovered:false};}
 function view(account,context={}){const p=actor(account),m=membership(account),time=clock();if(!m)return {profile:p,combat:null,serverTime:time};advance(m.team_id,time);const s=state(m.team_id,time),current=activeWar(m.team_id),last=!current&&s.lastWarId?warRead(s.lastWarId):null;
  return {profile:p,combat:{team:{id:m.team_id,name:m.name,owner:m.owner},...s,rules:R,march:march.book(m,s,ownGrowth(m.team_id),time,day(m.created_at)===day(time)),rank:getTeamRank(account),relic:relicView(account),war:warView(current||last,account),boss:bossView(m.team_id,time),rivals:all('SELECT id,name,owner,created_at FROM teams WHERE active=1 AND id<>? ORDER BY id LIMIT 100',m.team_id).map(t=>{
   const opponent=state(t.id,time);
   return {id:t.id,name:t.name,level:ownGrowth(t.id).level,newProtection:day(t.created_at)===day(time),
    truceUntil:opponent.truceUntil,losses:opponent.losses,revision:opponent.revision,busy:!!activeWar(t.id)};
  }),busy:isTeamCombatBusy(account)},serverTime:time};}
 function getTeamCombat(account,context={}){return transaction(()=>view(account,context));}
 function teamCombatAction(account,body,context={}){
  const extra={...marchActions,equipRelic:['equipped'],declare:['rivalTeamId'],accept:['warId'],join:['warId'],out:['warId','target'],settle:['warId'],truce:[],bossHit:['eventId']};
  if(!plain(body)||!Object.hasOwn(extra,body.action))fail(400,'TEAM_COMBAT_ACTION','请选择堂战操作');const keys=['action','version','requestId','teamId','expectedRevision',...extra[body.action]];if(Object.keys(body).length!==keys.length||Object.keys(body).some(k=>!keys.includes(k)))fail(400,'TEAM_COMBAT_FIELDS','请求包含不允许的字段');positive(body.teamId);if(body.version!==R.version||!uuid(body.requestId)||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0)fail(400,'TEAM_COMBAT_VERSION','请重新读取堂战规则');const hash=digest(Object.fromEntries(keys.map(k=>[k,body[k]])));
  return transaction(()=>{const p=copy(actor(account)),time=clock(),old=one('SELECT * FROM team_combat_actions WHERE account=? AND request_id=?',account,body.requestId);if(old){if(old.body_hash!==hash)fail(409,'TEAM_COMBAT_REQUEST_CONFLICT','编号已用于其他操作');return {...view(account,context),operation:JSON.parse(old.result),replayed:true,notifyAccounts:[]};}
   const m=member(account,body.teamId);advance(m.team_id,time);let s=state(m.team_id,time);if(s.revision!==body.expectedRevision)fail(409,'TEAM_COMBAT_REVISION','堂战资料已更新，请重读');let effect={},notify=new Set(recipients(m.team_id));
   if(body.action==='equipRelic'){idle(account);if(isTeamCombatBusy(account))fail(409,'TEAM_COMBAT_BUSY','战斗报名后不能换堂器');if(typeof body.equipped!=='boolean')fail(400,'TEAM_RELIC_EQUIP','请选择携带状态');getKuntaCombatSnapshot(account);const r=relicView(account);if(!r)fail(409,'TEAM_RELIC_EMPTY','本堂还未选定堂器');run('INSERT INTO team_combat_relic_equipment VALUES(?,?,?,?,?) ON CONFLICT(account) DO UPDATE SET team_id=excluded.team_id,joined_at=excluded.joined_at,kind=excluded.kind,equipped=excluded.equipped',account,m.team_id,m.joined_at,r.id,body.equipped?1:0);effect={equipped:body.equipped,kind:r.id};writeState(m.team_id,s,time);
   }else if(body.action==='declare'||body.action==='launchMarch'){
    const rapid=body.action==='launchMarch';
    if(rapid)march.leader(account,m,s,body);else officer(account);
    residence(account,m,context);admission(context);const rival=team(body.rivalTeamId);if(rival.id===m.team_id)fail(400,'TEAM_WAR_SELF','不能向自己的堂宣战');advance(rival.id,time);const rs=state(rival.id,time);
    if(activeWar(m.team_id)||activeWar(rival.id))fail(409,'TEAM_WAR_BUSY','其中一个堂已有战书或报名');if(rapid)march.confirmRival(body.rivalRevision,rs);
    if(s.horns<1||!rapid&&s.declared>=R.perDay)fail(409,'TEAM_WAR_DAILY','今日宣战机会或号角不足');
    if(day(m.created_at)===day(time)||day(rival.created_at)===day(time)||s.losses>=R.loseProtect||rs.losses>=R.loseProtect||s.truceUntil>time||rs.truceUntil>time)fail(409,'TEAM_WAR_PROTECTED','其中一个堂处于保护期');if(Math.abs(ownGrowth(m.team_id).level-ownGrowth(rival.id).level)>R.levelGap)fail(409,'TEAM_WAR_LEVEL','两堂等级差过大');
    const id=randomUUID(),data={version:R.version,declaredBy:account,declaredDay:day(time),declaredAt:time,acceptUntil:time+R.acceptMs,acceptedAt:null,signupUntil:null,seed:randomBytes(4).readUInt32BE(0)||1,rosters:[[],[]],report:null,outcome:null,endedAt:null};
    if(rapid)beginMarch(data,s,time);
    saveOne('INSERT INTO team_combat_wars VALUES(?,?,?,?,?,?,?)',id,m.team_id,rival.id,rapid?'registration':'waiting',JSON.stringify(data),time,time);for(const tid of [m.team_id,rival.id])saveOne('INSERT INTO team_combat_war_halls VALUES(?,?)',tid,id);s.horns--;if(!rapid)s.declared++;s.lastWarId=id;rs.lastWarId=id;writeState(m.team_id,s,time);writeState(rival.id,rs,time);recipients(rival.id).forEach(a=>notify.add(a));effect=rapid?{warId:id,rivalTeamId:rival.id,signupUntil:data.signupUntil,horns:s.horns}:{warId:id};
   }else if(['accept','join','out','settle','readyMarch'].includes(body.action)){
    if(typeof body.warId!=='string'||!uuid(body.warId))fail(400,'TEAM_WAR_ID','战书编号无效');const w=warRead(body.warId);if(!w||![w.attacker,w.defender].includes(m.team_id)||!['waiting','registration'].includes(w.status))fail(409,'TEAM_WAR_FINISHED','这场堂战已经结束');const side=m.team_id===w.attacker?0:1,ids=[w.attacker,w.defender];ids.flatMap(recipients).forEach(a=>notify.add(a));
    if(body.action==='accept'){officer(account);residence(account,m,context);if(w.status!=='waiting'||m.team_id!==w.defender)fail(403,'TEAM_WAR_ACCEPT','只有防守方可应战');admission(context);w.status='registration';w.data.acceptedAt=time;w.data.signupUntil=time+R.windowMs;warWrite(w,time);for(const tid of ids)writeState(tid,state(tid,time),time);effect={warId:w.id};}
    else if(w.status!=='registration')fail(409,'TEAM_WAR_REGISTRATION','请等待对方应战');
    else if(body.action==='readyMarch'){
      officer(account,true);residence(account,m,context);
      effect=march.rally(w,body,side,time);
    }
    else if(body.action==='join'){resetFormation(w);residence(account,m,context);idle(account);admission(context);if(w.data.rosters.flat().some(f=>f.account===account))fail(409,'TEAM_WAR_JOINED','你已经报名');if(w.data.rosters[side].length>=R.teamMax)fail(409,'TEAM_WAR_FULL','本方报名人数已满');const snapshot=getTeamCombatSnapshot(account);lock(account,'war',w.id,w.data.signupUntil);w.data.rosters[side].push({account,name:p.name,snapshot,joinedAt:time,membershipEpoch:membershipEpoch(account)});warWrite(w,time);for(const tid of ids)writeState(tid,state(tid,time),time);effect={warId:w.id,position:w.data.rosters[side].length};}
    else if(body.action==='out'){resetFormation(w);requireAccount(body.target);if(body.target!==account){officer(account,true);residence(account,m,context);}if(!w.data.rosters[side].some(f=>f.account===body.target))fail(404,'TEAM_WAR_FIGHTER','没有找到本方报名');w.data.rosters[side]=w.data.rosters[side].filter(f=>f.account!==body.target);run('DELETE FROM team_combat_locks WHERE account=? AND object_id=?',body.target,w.id);warWrite(w,time);for(const tid of ids)writeState(tid,state(tid,time),time);effect={warId:w.id,target:body.target};}
    else{if(isMarch(w))fail(409,'TEAM_MARCH_FORMAT','连战需要两堂分别确认，或等到二十分钟结束。');officer(account,true);residence(account,m,context);finishWar(w,time);effect={warId:w.id,outcome:copy(w.data.outcome)};}
   }else if(body.action==='shieldMarch'){
    march.leader(account,m,s,body);residence(account,m,context);admission(context);
    if(activeWar(m.team_id))fail(409,'TEAM_WAR_BUSY','请先结束当前战书或连战。');
    if(s.truceUntil>time)fail(409,'TEAM_WAR_TRUCE','本堂已有生效的免战牌。');
    effect=march.shield(account,m,s,body,time);
   }else if(body.action==='truce'){if(getTeamRank(account)!=='owner')fail(403,'TEAM_OWNER_REQUIRED','只有堂主可以挂免战牌');residence(account,m,context);if(activeWar(m.team_id))fail(409,'TEAM_WAR_BUSY','请先结束当前堂战');if(s.truceUntil>time)fail(409,'TEAM_WAR_TRUCE','免战牌仍有效');if(p.coins<R.truceCoins)fail(409,'INSUFFICIENT_FUNDS','免战牌需要5000盒币');p.coins-=R.truceCoins;s.truceUntil=time+86400000;writeState(m.team_id,s,time);persist(p);effect={coins:-R.truceCoins,truceUntil:s.truceUntil};
   }else{
    residence(account,m,context,{standing:true});idle(account);if(hour(time)<R.bossStartHour||hour(time)>=R.bossEndHour)fail(409,'TEAM_BOSS_CLOSED','年兽只在每天19:00至21:00出现');const eventId='team-boss:'+m.team_id+':'+day(time);if(body.eventId!==eventId)fail(409,'TEAM_BOSS_EVENT','年兽场次已改变');const prior=one('SELECT data FROM team_combat_bosses WHERE event_id=?',eventId),shown=bossView(m.team_id,time),b=prior?JSON.parse(prior.data):{eventId,day:day(time),maxHp:shown.maxHp,hp:shown.hp,level:shown.level,participants:{},defeatedAt:null};if(b.defeatedAt||b.hp<=0)fail(409,'TEAM_BOSS_DEFEATED','今天的年兽已经被打退');const part=b.participants[account]?.membershipEpoch===membershipEpoch(account)?b.participants[account]:{account,name:p.name,damage:0,lastAt:null,openingDone:false,buff:null,membershipEpoch:membershipEpoch(account)};if(context?.draining===true&&part.damage<1)admission(context);if(part.lastAt!==null&&time-part.lastAt<R.bossCooldownMs)fail(429,'TEAM_BOSS_FAST','请等待攻击间隔');lock(account,'boss',eventId,time+R.bossCooldownMs);const snapshot=getTeamCombatSnapshot(account);let damage=snapshot.attackDamage,move=null;
    if(!part.openingDone){part.openingDone=true;if(snapshot.teamRelic){const which=parseInt(digest({eventId,account}).slice(0,8),16)%2;move=snapshot.teamRelic.moves[which];if(move.type==='dmg')damage+=Math.round(snapshot.attackDamage*(move.mul+move.extraPct/100));else if(move.type==='buff')part.buff=copy(move);}}
    if(part.buff?.stat==='atk')damage=Math.round(damage*(1+part.buff.gainPct/100));else if(part.buff?.stat==='strength')damage=Math.round(damage*(1+part.buff.pts*.02));if(part.buff&&--part.buff.turns<=0)part.buff=null;damage=Math.min(b.hp,damage);b.hp-=damage;part.damage+=damage;part.lastAt=time;b.participants[account]=part;const rewards=[];
    if(b.hp===0){b.defeatedAt=time;for(const who of Object.keys(b.participants)){if(membership(who)?.team_id!==m.team_id||b.participants[who].membershipEpoch!==membershipEpoch(who))continue;const target=copy(actor(who)),daily=one('SELECT 1 FROM team_combat_boss_daily_awards WHERE account=? AND day=?',who,b.day),coins=daily?0:Math.min(R.bossRewardCoins,Math.max(0,R.maxBalance-target.coins));if(one('SELECT 1 FROM team_combat_boss_rewards WHERE account=? AND event_id=?',who,eventId))continue;target.coins+=coins;run('INSERT INTO team_combat_bosses VALUES(?,?,?,?) ON CONFLICT(event_id) DO UPDATE SET data=excluded.data',eventId,m.team_id,b.day,JSON.stringify(b));run('INSERT INTO team_combat_boss_rewards VALUES(?,?,?,?)',who,eventId,coins,time);if(!daily)run('INSERT INTO team_combat_boss_daily_awards VALUES(?,?,?,?,?)',who,b.day,eventId,coins,time);if(coins)persist(target);rewards.push({account:who,coins,...(daily?{reason:'daily-limit'}:{})});}run('DELETE FROM team_combat_locks WHERE object_id=?',eventId);}
    run('INSERT INTO team_combat_bosses VALUES(?,?,?,?) ON CONFLICT(event_id) DO UPDATE SET data=excluded.data',eventId,m.team_id,b.day,JSON.stringify(b));writeState(m.team_id,s,time);effect={eventId,damage,hp:b.hp,move:move?copy(move):null,rewards};
   }
   const operation={id:randomUUID(),requestId:body.requestId,action:body.action,teamId:m.team_id,effect,createdAt:time};saveOne('INSERT INTO team_combat_actions VALUES(?,?,?,?,?)',account,body.requestId,hash,JSON.stringify(operation),time);return {...view(account,context),operation,replayed:false,notifyAccounts:[...notify]};
  });
 }
 return {teamBattleRecord,getTeamCombat,teamCombatAction,getTeamCombatSnapshot,isTeamCombatBusy,onTeamCombatMembershipChanged,sweepTeamCombat};
}
