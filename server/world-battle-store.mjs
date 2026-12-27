import {createHash,randomUUID,randomInt} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {advanceDenGas,myDenGas} from './world-den-gas.mjs';
import {WORLD_BATTLE_RULES as R,worldBattlePhase,worldBattleEats,ditchWindow,denRooms,inDen} from './world-battle-catalog.mjs';
import {frogRound} from './frog-story.mjs';
import {initSpoils,recordSpoil,outstanding,claimSpoil} from './island-spoils.mjs';
import {receiveMaterial} from './island-inventory.mjs';
import {initAmmoClaims,adjustWorldItems,itemCount,mapPickups,pickAmmo} from './world-ammo.mjs';

const fail=(s,c,m)=>{throw new ApiError(s,'WORLD_BATTLE_'+c,m);};
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(x);
const day=t=>new Date(t).toISOString().slice(0,10);
const actions={
 'camp-choose':['camp'],'camp-equip':[],'boss-start':['den','station','teamId'],'boss-hit':['bossId','weapon','aimPhase','auto','den','station','teamId'],'boss-supply':['weapon','den','station','teamId'],
 'boss-loot':['bossId','server','scene','item','den','station','teamId'],
 'basket-claim':['scene','server','weapon'],'ammo-pick':['scene','server','weapon','bucket','spot'],
 'saolei-join':['suit'],'saolei-leave':[],'saolei-pass':['roundId','target'],'saolei-pick':['dropId'],'saolei-fruit':['fruit','target']
};
export function createWorldBattleStore({sagaRound,pandaHunt,recordSealHit,getLiveActor,canEnterTeamDen=()=>false,db,one,run,transaction,now=Date.now,requireProfile,persist,getPresence=()=>null,isAccountAllowed=()=>true,isOtherCombatBusy=()=>false,isDeploymentDraining=()=>false,onCommitted=()=>{}}={}){
 if(!db||!one||!run||!transaction||!requireProfile||!persist)throw new TypeError('World battles require transactional account storage');
 if(typeof isDeploymentDraining!=='function'||isDeploymentDraining.constructor.name==='AsyncFunction')throw new TypeError('World battle drain state must be synchronous');
 const draining=context=>context?.draining===true||isDeploymentDraining()===true;
 const all=(sql,...args)=>db.prepare(sql).all(...args);
 db.exec(`CREATE TABLE IF NOT EXISTS world_battle_camps(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,camp TEXT NOT NULL,next_at INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS world_battle_rooms(room_key TEXT PRIMARY KEY,server INTEGER NOT NULL,kind TEXT NOT NULL,scene TEXT NOT NULL,data TEXT NOT NULL CHECK(json_valid(data))) STRICT;
 CREATE INDEX IF NOT EXISTS world_battle_map ON world_battle_rooms(server,kind,scene);
 CREATE INDEX IF NOT EXISTS world_battle_watch ON world_battle_rooms(room_key)
    WHERE kind<>'boss' OR json_extract(data,'$.state') IN ('warning','live');
 CREATE TABLE IF NOT EXISTS world_battle_requests(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,body_hash TEXT NOT NULL,result TEXT NOT NULL CHECK(json_valid(result)),created_at INTEGER NOT NULL,PRIMARY KEY(account,request_id)) STRICT;
 CREATE TABLE IF NOT EXISTS world_battle_awards(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,event_id TEXT NOT NULL,kind TEXT NOT NULL,day TEXT NOT NULL,coins INTEGER NOT NULL,PRIMARY KEY(account,event_id,kind)) STRICT;
 CREATE TABLE IF NOT EXISTS mine_team_wins(event_id TEXT PRIMARY KEY,suit TEXT NOT NULL CHECK(suit IN ('purple','red'))) STRICT;
 CREATE INDEX IF NOT EXISTS mine_survivors ON world_battle_awards(account) WHERE kind='saolei';
 CREATE TABLE IF NOT EXISTS world_battle_supply(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,day TEXT NOT NULL,packs INTEGER NOT NULL,PRIMARY KEY(account,day)) STRICT;
 CREATE TABLE IF NOT EXISTS world_battle_fruit_drops(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,day TEXT NOT NULL,drops INTEGER NOT NULL,PRIMARY KEY(account,day)) STRICT;`);
 initAmmoClaims(db);
 const clock=()=>{const t=now();if(!Number.isSafeInteger(t)||t<0)throw new TypeError('Invalid world battle clock');return t;};
 initSpoils(db);
 const camp=account=>one('SELECT * FROM world_battle_camps WHERE account=?',account)||{camp:'',next_at:0};
 function profile(account){requireAccount(account);if(!isAccountAllowed(account))fail(403,'ACCOUNT_RESTRICTED','这个账号暂时不能参加世界玩法');return requireProfile(account);}
 // 1019 的蚊子洞和公开编号洞不是一张房间表项。同一站台也要按当前堂号分隔，
 // 不能用堂主账号作永久房间键（解散以后同一人可能再次建堂）。
 const hall=p=>p.scene==='hmos';
 const bossRoom=p=>hall(p)?'hmos:'+p.visitTeamId:p.scene;
 const atHall=(p,q)=>q?.owner===p.visitOwner&&q?.teamId===p.visitTeamId&&
   canEnterTeamDen(p.account,p.visitOwner,p.visitTeamId);
 function live(p,scene=p.scene){
  const q=getPresence(p.account);
  return q?.online===true&&q.authenticated===true&&Number(q.server)===p.server&&q.scene===scene&&p.scene===scene&&
    (hall(p)?atHall(p,q):!p.visitOwner&&!p.visitTeamId);
 }
 function currentActor(p,context){
  if(!getLiveActor)return !hall(p);
  const q=context?.sessionId&&getLiveActor(p.account,context);
  return !!q&&q.scene===p.scene&&q.server===p.server&&(!hall(p)||atHall(p,q));
 }
 function hallAudience(notify,server,teamId,audience){
  if(typeof audience==='function'){
   for(const id of audience('hmos',teamId).get(server)||[])notify.add(id);
   return;
  }
  // 仅刷新已进本堂洞的成员，不把别堂的战斗通知发给整个站台。
  for(const {account} of all('SELECT account FROM team_members WHERE team_id=?',teamId)){
   const q=getPresence(account);
   if(q?.online&&q.authenticated&&q.server===server&&q.scene==='hmos'&&q.teamId===teamId)notify.add(account);
  }
 }
 function requireScope(p,scenes){if(!scenes.includes(p.scene)||!live(p))fail(409,'SCOPE','请在当前站台的实际场景内保持在线后再参加');}
 const roomKey=(server,kind,scene)=>`${server}:${kind}:${scene}`;
 function read(server,kind,scene){const row=one('SELECT data FROM world_battle_rooms WHERE room_key=?',roomKey(server,kind,scene));return row?JSON.parse(row.data):null;}
 function save(server,kind,scene,value){run('INSERT INTO world_battle_rooms VALUES(?,?,?,?,?) ON CONFLICT(room_key) DO UPDATE SET data=excluded.data',roomKey(server,kind,scene),server,kind,scene,JSON.stringify(value));}
 function inventory(p){if(!Array.isArray(p.inventory?.items)||!Array.isArray(p.inventory?.caps))fail(409,'INVENTORY','背包状态无效，请重新登录');}
 function count(p,id){inventory(p);return itemCount(p.inventory.items,id);}
 function add(p,id,qty){
  inventory(p);
  p.inventory.items=adjustWorldItems(p.inventory.items,id,qty,fail);
 }
 function pay(account,eventId,kind,coins,t,boss){
  if(one('SELECT 1 FROM world_battle_awards WHERE account=? AND event_id=? AND kind=?',account,eventId,kind))return 0;
  const p=profile(account),used=Number(one('SELECT COALESCE(SUM(coins),0) AS n FROM world_battle_awards WHERE account=? AND kind=? AND day=?',account,kind,day(t)).n),limit=R[kind].dailyRewardCap;
  const grant=Math.max(0,Math.min(coins,limit-used,1000000000-p.coins));
  run('INSERT INTO world_battle_awards VALUES(?,?,?,?,?)',account,eventId,kind,day(t),grant);
  // 每一条有效胜场只结算一次。材料与每日盒币上限独立，也不占用巨石阵的取石资格。
  const stone=!!boss&&receiveMaterial(p,'12125');
  if(boss){
    boss.stones[account]=stone;
    recordSpoil(one,run,account,eventId,camp(account).camp,t);
  }
  const spark=kind==='saolei'&&frogRound(p);
  const found=boss&&pandaHunt?.victory(p,eventId,t);
  if(grant||stone||spark||found){p.coins+=grant;persist(p);}return grant;
 }
 function campHat(p){
  const known=R.camps.find(x=>x.id===camp(p.account).camp);
  if(!known)return null;
  const equipped=p.outfit?.hat===known.cap&&p.inventory?.caps?.some(x=>x[0]===known.cap);
  return {known,equipped};
 }
 function bossCamp(p){
  const hat=campHat(p);
  if(!hat)fail(403,'CAMP','先到巨石阵头骨选择阵营');
  if(!hat.equipped)fail(403,'CAMP_HAT','打巨蚊兽必须戴上本阵营帽');
 }
 function newBoss(scene,t,arrival){
  const r=R.boss,group=r.den.groups.find(g=>g.rooms.includes(scene));
  const hp=group?.hp??r.hp,liveAt=t+r.warnMs,endsAt=liveAt+(group?r.den.liveMs:r.liveMs);
  return {id:randomUUID(),map:scene,state:'warning',hp,maxHp:hp,liveAt,endsAt,
    restUntil:endsAt+r.restMs,damage:{},lastHits:{},revision:1,...(arrival?{arrival}:{})};
 }
 function encounter(t,b){
  const {start,end,open}=ditchWindow(t),{warnMs,liveMs}=R.boss;
  const taken=!!b&&b.liveAt-warnMs>=start;
  // A prior manual encounter in this window counts too. Never replace an
  // ongoing fight or end it early at the hour boundary.
  const latest=end-warnMs-liveMs;
  return {start,end,open,taken,latest,
    available:open&&!taken&&t<=latest&&!(b&&(['warning','live'].includes(b.state)||t<b.restUntil))};
 }
 function arrive(t,context,notify){
  const audience=context?.worldBattleAudience;
  if(typeof audience!=='function'||!encounter(t,null).available||draining(context))return;
  const map=R.boss.encounters.scene;
  // Only the ticker supplies live attendance. No GET, presence packet, or
  // client action can start a timer. Check the committed profile in-lock.
  for(const [server,accounts] of audience(map)){
   if(!Number.isInteger(server)||server<1||server>120||!accounts.length)continue;
   const current=read(server,'boss',map);
   if(!encounter(t,current).available)continue;
   for(const account of accounts){
    let p;
    try{p=profile(account);}catch{continue;}
    if(p.server!==server||!live(p,map)||!campHat(p)?.equipped)continue;
    if(!(count(p,'fireball')||count(p,'icebomb'))||isOtherCombatBusy(account))continue;
    save(server,'boss',map,newBoss(map,t,'window'));
    for(const id of accounts)notify.add(id);
    break;
   }
  }
 }
 // 4 月 11 日攻略提到前三名。本机按击败时有领奖资格的玩家造成的伤害并列，
 // 只发送分档、人数和自己的名次。重登时仍读这一场已结算的名单。
 function denStanding(b,t,account){
  if(b.state!=='defeated'||t>=b.restUntil||b.awards?.[account]==null)return null;
  const counts=new Map();
  for(const a of Object.keys(b.awards)){
   const amount=b.damage?.[a];
   if(Number.isSafeInteger(amount)&&amount>0)counts.set(amount,(counts.get(amount)||0)+1);
  }
  const leaders=[];
  let place=0,players=0;
  for(const [damage,count] of [...counts].sort(([x],[y])=>y-x)){
   const rank=players+1;
   if(damage===b.damage[account])place=rank;
   if(rank<=3)leaders.push({rank,damage,count});
   players+=count;
  }
  return place?{place,players,leaders}:null;
 }
 function bossView(b,t,account){
  if(!b)return null;
  // Damage and per-player settlement maps stay inside the transaction.
  const {damage,lastHits,awards,stones,gas,...common}=b;
  return {...common,...(inDen(b.map)?{myGas:myDenGas(b,account,t),myStanding:denStanding(b,t,account)}:{}),phase:worldBattlePhase(b,t),myDamage:damage?.[account]||0,
    myReward:awards?.[account]??null,myStone:stones?.[account]??null,
    ...(b.state==='defeated'&&awards?.[account]!=null?{myLoot:outstanding(one,account,b.id)?.item??null}:{})};
 }
 function slNew(){return {id:null,phase:'waiting',members:[],holder:null,fuseAt:0,restAt:0,startedAt:0,lastPassAt:0,drops:[],fx:[],events:[],revision:0};}
 function event(s,value){s.events.push({id:randomUUID(),...value});s.events=s.events.slice(-20);s.revision++;}
 function sameServerLive(account,server,scene,teamId){try{const p=profile(account);return p.server===server&&live(p,scene)&&(scene!=='hmos'||p.visitTeamId===teamId);}catch{return false;}}
 function finishSl(s,server,t,reason){
  const teams=new Set(s.members.map(x=>x.suit));
  if(reason==='elimination'&&teams.size===1&&s.members.length){
   // A team wins once; each remaining member has their own award, including cap-zero wins.
   run('INSERT OR IGNORE INTO mine_team_wins(event_id,suit) VALUES(?,?)',s.id,s.members[0].suit);
   for(const m of s.members){
    const amount=pay(m.account,s.id,'saolei',R.saolei.rewardCoins,t);
    event(s,{kind:'reward',account:m.account,coins:amount,at:t});
   }
  }
  event(s,{kind:'end',reason,at:t});s.phase='rest';s.restAt=t+R.saolei.restMs;s.holder=null;s.fuseAt=0;s.fx=[];
 }
 function blast(s,server,t,why){
  const victim=s.members.find(x=>x.account===s.holder);if(!victim)return;
  s.members=s.members.filter(x=>x.account!==victim.account);s.fx=s.fx.filter(x=>x.account!==victim.account);
  const fruit=victim.suit==='red'?'huoluoluo':'dongdongguo';
  // Exactly one permanent server-created drop per actual blast. No client
  // victory/quantity is accepted, and later duplicate ticks cannot clone it.
  const used=Number(one('SELECT drops FROM world_battle_fruit_drops WHERE account=? AND day=?',victim.account,day(t))?.drops||0);
  if(used<R.saolei.fruitDropDailyLimit){s.drops.push({id:randomUUID(),fruit,suit:victim.suit,nx:0.42+(randomInt(26)/100),ny:0.35+randomInt(24)/100,createdAt:t});s.drops=s.drops.slice(-32);run('INSERT INTO world_battle_fruit_drops VALUES(?,?,?) ON CONFLICT(account,day) DO UPDATE SET drops=excluded.drops',victim.account,day(t),used+1);}
  const p=profile(victim.account);if(p.server===server&&p.scene==='boomzone'){frogRound(p);p.scene='volcano';p.x=512;p.y=400;delete p.visitOwner;delete p.visitTeamId;persist(p);}
  event(s,{kind:'boom',account:victim.account,name:victim.name,suit:victim.suit,to:'volcano',why,at:t});
  if(new Set(s.members.map(x=>x.suit)).size<2){finishSl(s,server,t,'elimination');return;}
  s.holder=s.members[randomInt(s.members.length)].account;s.fuseAt=t+randomInt(7000,13001);s.lastPassAt=t;
 }
 function advanceSl(s,server,t,context={}){
  let changed=false;const stale=s.members.filter(m=>!sameServerLive(m.account,server,'boomzone'));
  for(const m of stale){s.members=s.members.filter(x=>x.account!==m.account);s.fx=s.fx.filter(x=>x.account!==m.account);event(s,{kind:'departed',account:m.account,at:t});changed=true;}
  if(s.phase==='active'){
   // Leaving, station switching and losing authentication never award a win.
   if(stale.length){finishSl(s,server,t,'departure');changed=true;}
   else if(t-s.startedAt>=R.saolei.roundLimitMs){finishSl(s,server,t,'timeout');changed=true;}
   else if(t>=s.fuseAt){blast(s,server,t,'雷泡泡爆炸');changed=true;}
  }
  if(s.phase==='rest'&&t>=s.restAt){s.phase='waiting';s.id=null;s.restAt=0;changed=true;}
  if(s.phase==='waiting'&&s.members.length>=R.saolei.minPlayers&&new Set(s.members.map(x=>x.suit)).size===2&&!draining(context)){s.id=randomUUID();s.phase='active';s.startedAt=t;s.holder=s.members[randomInt(s.members.length)].account;s.lastPassAt=t;s.fuseAt=t+randomInt(7000,13001);event(s,{kind:'start',at:t});changed=true;}
  const fx=s.fx.filter(x=>x.until>t);if(fx.length!==s.fx.length){s.fx=fx;changed=true;}return changed;
 }
 function advanceBoss(b,server,scene,t){
  if(!b)return false;
  if(['warning','live'].includes(b.state)&&t>=b.endsAt){
   b.state='escaped';delete b.gas;b.finishedAt=t;b.revision++;return true;
  }
  if(b.state==='warning'&&t>=b.liveAt){b.state='live';b.revision++;return true;}
  if(b.state==='live'&&inDen(scene)&&advanceDenGas(b,server,scene,t,getLiveActor)){
   b.revision++;return true;
  }
  return false;
 }
 function settle(t,context={}){
  const notify=new Set();
  // 结束的洞不再逐帧解析。保留最后一局供玩家查看，也不让空洞创建常驻计时器。
  for(const row of all("SELECT * FROM world_battle_rooms WHERE kind<>'boss' OR json_extract(data,'$.state') IN ('warning','live')")){
   const s=JSON.parse(row.data);
   if(row.kind==='saolei'){
    const before=s.members.map(x=>x.account);
    if(!advanceSl(s,row.server,t,context))continue;
    for(const a of before)notify.add(a);
    for(const m of s.members)notify.add(m.account);
   }else if(!advanceBoss(s,row.server,row.scene,t))continue;
   save(row.server,row.kind,row.scene,s);
   // Boss transitions never need to push unrelated players' inventories.
   if(row.kind==='boss'&&row.scene.startsWith('hmos:')){
     hallAudience(notify,row.server,Number(row.scene.slice(5)),context.worldBattleAudience);
   }else if(row.kind==='boss'&&typeof context.worldBattleAudience==='function'){
    for(const account of context.worldBattleAudience(row.scene).get(row.server)||[])notify.add(account);
   }else{
    for(const q of all("SELECT account FROM users WHERE json_extract(profile,'$.server')=?",row.server))notify.add(q.account);
   }
  }
  return [...notify];
 }
 function slView(s,t){if(!s)return {phase:'waiting',id:null,members:[],holder:null,drops:[],fx:[],events:[],revision:0};return {id:s.id,phase:s.phase,members:s.members,holder:s.holder,drops:s.drops.map(({createdAt,...x})=>x),fx:s.fx.map(x=>({account:x.account,kind:x.kind,ms:Math.max(0,x.until-t)})),events:s.events,revision:s.revision};}
 // 只显示本服洞号、阶段和倒计时，不把账号、伤害表、战斗编号送进巢穴面板。
 function directory(p,t){
  const rows=new Map(all("SELECT scene,data FROM world_battle_rooms WHERE server=? AND kind='boss' AND scene GLOB 'mos[0-9][0-9]'",
    p.server).map(row=>[row.scene,JSON.parse(row.data)]));
  return denRooms.map(scene=>{
   const b=rows.get(scene);
   if(b&&['warning','live'].includes(b.state)&&t<b.endsAt){
    return t<b.liveAt?{scene,state:'warning',until:b.liveAt}:{scene,state:'live',hp:b.hp,until:b.endsAt};
   }
   return b&&b.restUntil>t?{scene,state:'rest',until:b.restUntil}:{scene,state:'open'};
  });
 }
 function view(p,t,context){
  const c=camp(p.account),online=live(p)&&(!hall(p)||currentActor(p,context));
  const b=hall(p)&&!online?null:read(p.server,'boss',bossRoom(p));
  const scope={account:p.account,server:p.server,scene:p.scene,online};
  const boss=bossView(b,t,p.account);
  if(boss&&pandaHunt&&online&&p.pandaStory?.step===7&&currentActor(p,context))
   boss.panda=pandaHunt.progress(p.account,b.id);
  if(hall(p)&&online)Object.assign(scope,{owner:p.visitOwner,teamId:p.visitTeamId});
  return {now:t,rules:R,scope,pickups:mapPickups(one,p,t),camp:{id:c.camp,nextAt:c.next_at},boss,...(p.scene==='mosNest'&&online?{dens:directory(p,t)}:{}),encounter:p.scene===R.boss.encounters.scene?encounter(t,b):null,saolei:slView(read(p.server,'saolei','boomzone'),t),ammo:{fireball:count(p,'fireball'),icebomb:count(p,'icebomb')},fruits:{huoluoluo:count(p,'huoluoluo'),dongdongguo:count(p,'dongdongguo')}};}
 const response=(account,t,context,extra={})=>{const p=profile(account);return {profile:p,worldBattles:view(p,t,context),...extra};};
 // Keep the all-time ranking out of the scene polling path. Old awards are
 // valid wins too, but have no reliable team and must not be assigned one.
 function getMineHeroes(account){
  const p=profile(account);requireScope(p,['boomzone']);
  const rows=all(`WITH totals AS (
   SELECT a.account,COUNT(*) AS wins,MAX(a.rowid) AS reached
   FROM world_battle_awards a WHERE a.kind='saolei'
    AND NOT EXISTS(SELECT 1 FROM social_blocks WHERE actor=? AND target=a.account)
    AND NOT EXISTS(SELECT 1 FROM social_blocks WHERE target=? AND actor=a.account)
   GROUP BY a.account
  ), ranked AS (
   SELECT account,wins,ROW_NUMBER() OVER(ORDER BY wins DESC,reached,account) AS rank FROM totals
  )
  SELECT rank,wins,account=? AS mine,json_extract(profile,'$.name') AS name
  FROM ranked JOIN users USING(account) WHERE rank<=10 OR account=? ORDER BY rank`,account,account,account,account);
  const slot=rows.find(row=>row.mine),teams={purple:0,red:0};
  for(const row of all('SELECT suit,COUNT(*) AS points FROM mine_team_wins GROUP BY suit'))teams[row.suit]=row.points;
  return {scope:{account,server:p.server,scene:p.scene},teams,me:{rank:slot?.rank||0,wins:slot?.wins||0},
   top:rows.slice(0,10).map(({name,wins,mine})=>({name,wins,mine:!!mine}))};
 }
 function getWorldBattles(account,context={}){return response(account,clock(),context);}
 function readPublicMosquitoEvents(){
  const serverTime=clock(),events=[];
  // Public broadcast dates use a fixed four-digit UTC+08 calendar. Invalid or
  // unrepresentable persisted times are omitted, never formatted with Date.
  const validPublicTime=t=>Number.isSafeInteger(t)&&t>=0&&t<=253402271999999;
  if(!validPublicTime(serverTime))throw new TypeError('Invalid public mosquito clock');
  // One row per station and canonical boss scene. This SELECT never advances a
  // fight, pays a reward, creates a profile or writes the persisted room state.
  const rows=all('SELECT room_key,server,scene,data FROM world_battle_rooms WHERE kind=? AND server BETWEEN 1 AND 120 AND scene IN (?,?,?) ORDER BY room_key LIMIT 360','boss',...R.boss.maps);
  for(const row of rows){
   if(!Number.isInteger(row.server)||row.server<1||row.server>120||!R.boss.maps.includes(row.scene)||row.room_key!==roomKey(row.server,'boss',row.scene))continue;
   let b;try{b=JSON.parse(row.data);}catch{continue;}
   if(!b||!uuid(b.id)||b.map!==row.scene||!['warning','live','defeated','escaped'].includes(b.state)||!validPublicTime(b.liveAt)||!validPublicTime(b.endsAt)||b.endsAt<=b.liveAt)continue;
   const ended=['defeated','escaped'].includes(b.state)||serverTime>=b.endsAt;
   const state=ended?'ended':serverTime<b.liveAt?'scheduled':'live';
   events.push({id:b.id,appearsAt:b.liveAt,endsAt:b.endsAt,state,location:{server:row.server,sceneId:row.scene}});
  }
  events.sort((a,b)=>a.appearsAt-b.appearsAt||(a.id<b.id?-1:a.id>b.id?1:0));
  return {serverTime,events};
 }
 function validate(body){if(!body||typeof body!=='object'||Array.isArray(body)||!Object.hasOwn(actions,body.action)||Object.keys(body).some(k=>!['action','requestId',...actions[body.action]].includes(k)))fail(400,'FIELDS','世界玩法请求包含不允许的字段');if(!uuid(body.requestId))fail(400,'REQUEST','请使用有效请求编号');const canonical={action:body.action};for(const k of actions[body.action])if(Object.hasOwn(body,k))canonical[k]=body[k];return hash(canonical);}
 function worldBattleAction(account,body,context={}){
  const bodyHash=validate(body);profile(account);
  const result=transaction(()=>{
   const t=clock(),old=one('SELECT * FROM world_battle_requests WHERE account=? AND request_id=?',account,body.requestId);
   if(old){if(old.body_hash!==bodyHash)fail(409,'REQUEST_CONFLICT','这个请求编号已经用于另一项操作');return response(account,t,context,{receipt:JSON.parse(old.result),replayed:true,notifyAccounts:[]});}
   const pickup=body.action==='basket-claim'||body.action==='ammo-pick';
   const notify=new Set(pickup?[]:settle(t,context));let p=profile(account),detail={action:body.action,id:randomUUID(),createdAt:t};
   // The host combines only other modules' read-only busy checks. Keep the
   // admission check under the same SQLite write lock as ammo/HP/membership;
   // recovery, cleanup and already-committed receipts must remain available.
   if(['boss-start','boss-hit','saolei-join'].includes(body.action)&&isOtherCombatBusy(account))fail(409,'BUSY','请先结束当前战斗，再参加世界对战');
   if(pickup){
    requireScope(p,['8','beach','snowMount','tribe','6','volcano']);
    if(p.scene!==body.scene||p.server!==body.server)fail(409,'SCOPE','场景已变化，请重新拾取。');
    Object.assign(detail,pickAmmo({one,run,fail,add},p,body,t),{server:p.server,requestId:body.requestId});
    persist(p);
   }else if(body.action.startsWith('camp-')){
    requireScope(p,['stonehenge']);inventory(p);const oldCamp=camp(account),selected=body.action==='camp-equip'?oldCamp.camp:body.camp,c=R.camps.find(x=>x.id===selected);if(!c)fail(400,'CAMP','请选择恐龙或土著阵营');
    if(selected!==oldCamp.camp&&t<oldCamp.next_at)fail(429,'CAMP_COOLDOWN','更换阵营需要等待24小时冷却');
    p.inventory.caps=p.inventory.caps.filter(x=>!R.camps.some(c=>c.cap===x[0]));p.inventory.caps.push([c.cap,c.capName,0,0]);p.outfit={hat:c.cap};persist(p);
    const nextAt=selected===oldCamp.camp?oldCamp.next_at:t+R.campCooldownMs;run('INSERT INTO world_battle_camps VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET camp=excluded.camp,next_at=excluded.next_at',account,selected,nextAt);detail.camp=selected;
   }else if(body.action.startsWith('boss-')){
    if(!hall(p)&&'teamId' in body)fail(409,'SCOPE','请先进入本堂的巨蚊洞。');
    if(inDen(p.scene)||hall(p)){
     requireScope(p,hall(p)?['hmos']:denRooms);
     // 明确绑定同站同洞，防止切洞时迟到的购买或召集落在新房间。重试凭原回执核对。
     if(body.den!==p.scene||body.station!==p.server||
        !currentActor(p,context)||(hall(p)&&p.visitTeamId!==body.teamId))
      fail(409,'SCOPE','洞号或站台已变化，请重新选择。');
    }else{
     requireScope(p,R.boss.maps);
     if('den' in body||'station' in body)fail(409,'SCOPE','请先回到原来的巨蚊洞。');
    }
    if(body.action!=='boss-loot')bossCamp(p);
    let b=read(p.server,'boss',bossRoom(p));
    if(body.action==='boss-loot'){
     if(!currentActor(p,context)||body.server!==p.server||body.scene!==p.scene)
       fail(409,'SCOPE','请在原站台击败巨蚊兽的地方领取。');
     if(!b||b.state!=='defeated'||!uuid(body.bossId)||b.id!==body.bossId||
        b.awards?.[account]==null||!Number.isSafeInteger(b.finishedAt)||t<b.finishedAt||t-b.finishedAt>=60000)
       fail(409,'LOOT','残骸已经消失或没有参与这场战斗，可以回巨石阵查看战利品。');
     const item=claimSpoil(one,run,p,b.id,body.item);
     Object.assign(detail,{requestId:body.requestId,bossId:b.id,server:p.server,scene:p.scene,item,quantity:1,cost:0});
     persist(p);
    }else if(body.action==='boss-supply'){
     if(!['fireball','icebomb'].includes(body.weapon))fail(400,'WEAPON','请选择火球或冰弹');const packs=Number(one('SELECT packs FROM world_battle_supply WHERE account=? AND day=?',account,day(t))?.packs||0);if(packs>=R.boss.supplyDailyLimit)fail(429,'SUPPLY_LIMIT','今天的弹药补给已用完');if(count(p,body.weapon)+R.boss.supplyQty>R.boss.maxAmmo)fail(409,'AMMO_LIMIT','这类弹药已足够');if(p.coins<R.boss.supplyPrice)fail(409,'COINS','盒币不足');p.coins-=R.boss.supplyPrice;add(p,body.weapon,R.boss.supplyQty);persist(p);run('INSERT INTO world_battle_supply VALUES(?,?,?) ON CONFLICT(account,day) DO UPDATE SET packs=excluded.packs',account,day(t),packs+1);detail.weapon=body.weapon;detail.quantity=R.boss.supplyQty;detail.cost=R.boss.supplyPrice;
    }else if(body.action==='boss-start'){
     if(draining(context))throw new ApiError(503,'DEPLOYMENT_DRAIN','服务器正在更新，请稍后加入新对战');
     if(b&&['warning','live'].includes(b.state))fail(409,'BOSS_ACTIVE','本场巨蚊兽已经出现');if(b&&t<b.restUntil)fail(429,'BOSS_REST','巨蚊兽还在休息');
     b=newBoss(p.scene,t);detail.bossId=b.id;save(p.server,'boss',bossRoom(p),b);
    }else{
     if(!['fireball','icebomb'].includes(body.weapon))fail(400,'WEAPON','请选择火球或冰弹');
     if(!b||b.id!==body.bossId||b.state!=='live')fail(409,'BOSS_NOT_LIVE','这只巨蚊兽尚未落地或本场已经结束');
     if(t>=b.endsAt)fail(409,'BOSS_EXPIRED','巨蚊兽已经离开');
     if(inDen(p.scene)&&myDenGas(b,account,t)?.state==='caught')
       fail(409,'GAS','中了毒气，暂时不能射击。这一发没有扣除。');
     // Only an explicitly aimed shot at the displayed colour can heal.
     // A delayed request at the phase boundary must not spend ammunition.
     const phase=worldBattlePhase(b,t),aimed=Object.hasOwn(body,'aimPhase');
     if(aimed&&body.aimPhase!==phase)fail(409,'PHASE','巨蚊兽变色了，重新瞄准吧。这一发没有扣除。');
     // 手选、旧客户端和自动选弹各自计费。只有选了自动的请求才能改用另一种。
     const automatic=Object.hasOwn(body,'auto');
     if(automatic&&(body.auto!==true||aimed))fail(400,'AIM','请选择一种瞄准方式。');
     const weapon=automatic&&!worldBattleEats(phase,body.weapon)?
       (phase==='fire'?'icebomb':'fireball'):body.weapon;
     const hit=worldBattleEats(phase,weapon);
     if(!aimed&&!hit)fail(409,'ELEMENT','属性不对，这一发没有扣除');
     if(t-(b.lastHits[account]??-Infinity)<R.boss.hitMs)fail(429,'HAND','射击太快，这一发没有扣除');
     add(p,weapon,-1);
     if(hit&&p.pandaStory?.step===7&&currentActor(p,context))pandaHunt?.hit(p,b.id,weapon,t);
     persist(p);
     const damage=hit?Math.min(R.boss.damage,b.hp):0;
     const healed=hit?0:Math.min(R.boss.heal,b.maxHp-b.hp);
     b.hp+=healed-damage;
     if(damage)b.damage[account]=(b.damage[account]||0)+damage;
     b.lastHits[account]=t;b.revision++;
     Object.assign(detail,{damage,bossId:b.id,weapon});
     if(automatic)Object.assign(detail,{requestId:body.requestId,auto:true,phase});
     if(aimed)Object.assign(detail,{requestId:body.requestId,aimPhase:phase,healed});
     if(damage>0&&inDen(p.scene)&&p.demonSeal?.step===21)recordSealHit?.(p,t);
     if(damage>0)sagaRound?.(account,'mosquito',p.server,p.scene,b.id);
     if(b.hp===0){
      b.state='defeated';delete b.gas;b.finishedAt=t;b.restUntil=t+R.boss.restMs;b.awards={};b.stones={};
      for(const [a,d] of Object.entries(b.damage)){
       if(d<=0||!sameServerLive(a,p.server,p.scene,p.visitTeamId))continue;
       b.awards[a]=pay(a,b.id,'boss',R.boss.rewardCoins,t,b);
       sagaRound?.(a,'mosquito',p.server,p.scene,b.id,true);
       notify.add(a);
      }
     }
     save(p.server,'boss',bossRoom(p),b);
    }
   }else{
    requireScope(p,['boomzone']);let s=read(p.server,'saolei','boomzone')||slNew(),m=s.members.find(x=>x.account===account);
    if(body.action==='saolei-join'){
     if(draining(context))throw new ApiError(503,'DEPLOYMENT_DRAIN','服务器正在更新，请稍后加入新对战');
     if(!R.saolei.suits.includes(body.suit))fail(400,'SUIT','请选择紫盔或红盔');if(m)fail(409,'ALREADY_JOINED','先脱下当前扫雷服再换队');if(s.phase==='active')fail(409,'ROUND_ACTIVE','本场已经开始，请等下一场');if(s.members.length>=R.saolei.maxPlayers)fail(409,'ROUND_FULL','这一场人数已满');s.members.push({account,name:p.name,suit:body.suit,joinedAt:t});event(s,{kind:'joined',account,suit:body.suit,at:t});advanceSl(s,p.server,t,context);
    }else if(body.action==='saolei-leave'){
     if(!m)fail(409,'NOT_JOINED','你还没有穿扫雷服');s.members=s.members.filter(x=>x.account!==account);if(s.phase==='active')finishSl(s,p.server,t,'departure');event(s,{kind:'left',account,at:t});
    }else if(body.action==='saolei-pass'){
     if(!m||s.phase!=='active'||s.id!==body.roundId)fail(409,'ROUND','这场扫雷尚未开始或已经结束');if(s.holder!==account)fail(403,'HOLDER','泡泡不在你手上');if(t-s.lastPassAt<R.saolei.passMs)fail(429,'PASS_FAST','传得太快了');const target=s.members.find(x=>x.account===body.target&&x.account!==account);if(!target||!sameServerLive(target.account,p.server,'boomzone'))fail(409,'TARGET','目标必须是同场真实在线的扫雷队员');s.holder=target.account;s.lastPassAt=t;event(s,{kind:'pass',from:account,to:target.account,at:t});
    }else if(body.action==='saolei-pick'){
     const d=s.drops.find(x=>x.id===body.dropId);if(!d)fail(409,'DROP','这个果子已经被别人捡走');add(p,d.fruit,1);persist(p);s.drops=s.drops.filter(x=>x.id!==d.id);detail.fruit=d.fruit;detail.quantity=1;event(s,{kind:'picked',account,dropId:d.id,at:t});
    }else{
     if(!['huoluoluo','dongdongguo'].includes(body.fruit))fail(400,'FRUIT','请选择扫雷果子');const target=s.members.find(x=>x.account===body.target);if(!m||!target||!sameServerLive(target.account,p.server,'boomzone'))fail(409,'TARGET','果子只能对同场在线扫雷队员使用');add(p,body.fruit,-1);persist(p);const kind=body.fruit==='huoluoluo'?'up':'down';s.fx=s.fx.filter(x=>x.account!==target.account);s.fx.push({account:target.account,kind,until:t+R.saolei.fruitMs});event(s,{kind:'fruit',account,target:target.account,fruit:body.fruit,at:t});
    }
    s.revision++;save(p.server,'saolei','boomzone',s);for(const mm of s.members)notify.add(mm.account);
   }
   notify.add(account);
   if(hall(p))hallAudience(notify,p.server,p.visitTeamId,context.worldBattleAudience);
   else if(!pickup)for(const row of all('SELECT account FROM users WHERE json_extract(profile,\'$.server\')=? AND json_extract(profile,\'$.scene\')=?',p.server,p.scene))notify.add(row.account);
   run('INSERT INTO world_battle_requests VALUES(?,?,?,?,?)',account,body.requestId,bodyHash,JSON.stringify(detail),t);
   return response(account,t,context,{receipt:detail,replayed:false,notifyAccounts:[...notify]});
  });if(!result.replayed)try{onCommitted(result.notifyAccounts);}catch{}return result;
 }
 function sweepWorldBattles(context={}){
  const notifyAccounts=transaction(()=>{
   const t=clock(),notify=new Set(settle(t,context));
   arrive(t,context,notify);
   return [...notify];
  });
  if(notifyAccounts.length)try{onCommitted(notifyAccounts);}catch{}
  return {notifyAccounts};
 }
 function getWorldBattleSpeed(account){const p=profile(account);if(p.scene!=='boomzone'||!live(p))return 1;const s=read(p.server,'saolei','boomzone'),fx=s?.fx?.find(x=>x.account===account&&x.until>clock());return fx?(R.saolei.fxSpeed[fx.kind]||1):1;}
 return {readPublicMosquitoEvents,getMineHeroes,getWorldBattles,worldBattleAction,sweepWorldBattles,getWorldBattleSpeed,worldBattlePresenceChanged(){return sweepWorldBattles();},isWorldBattleBusy(account){const p=profile(account),s=read(p.server,'saolei','boomzone'),b=read(p.server,'boss',bossRoom(p));return !!(s?.phase==='active'&&s.members.some(x=>x.account===account)||b?.state==='live'&&b.damage?.[account]>0&&clock()<b.endsAt);},worldBattleCatalog:()=>({rules:R})};
}
