import {createMentorRewards} from './kunta-mentor-rewards.mjs';
import {createMentorAid} from './kunta-mentor-aid.mjs';
import {createMentors} from './kunta-mentors.mjs';
import {summerBattle,doubleOrdersUntil} from './battle-hours.mjs';
import {randomInt} from 'node:crypto';
import {readKuntaRecords} from './kunta-records.mjs';
import {ApiError} from './auth.mjs';
import {KUNTA_RULES} from './kunta-catalog.mjs';
import {awardDojoMaterials,spendEnergy} from './kunta-dojo.mjs';

// Episode 2 02:35–03:33, 05:38–06:28, 07:04–07:15.
// A solo fight against a public equipment snapshot, NOT a pending/accepted
// realtime duel. It never writes the other player's profile or mission state.
const pageSize=6,limit=6;
// January 6, 2013 dojo update (official announcement 112). Keep the older
// rules when replaying earlier events, including the 2012 summer season.
const mentorUpdate=Date.parse('2013-01-06T06:00:00+08:00');
function mentorAction({mode,target,opponent}){
 if(mode==='recruit')return target===opponent?'recruit':'takeover';
 if(mode==='graduate')return 'graduate';
 return null;
}
const terms={
 won:{xp:119,coins:56,orders:10},
 lost:{xp:56,coins:38,orders:3}
};
const modes=['challenge','recruit','graduate'];
const invalid=()=>{throw new ApiError(400,'KUNTA_VISIT_FIELDS','道场访问参数无效');};
const fail=(suffix,message)=>{throw new ApiError(409,'KUNTA_VISIT_'+suffix,message);};
const changed=()=>fail('CHANGED','道场资料已变化，请重新选择对手。');
const validId=value=>typeof value==='string'&&/^[1-9]\d{6}$/.test(value);
const openHere=p=>p.scene==='meditationRoom'&&(!p.visitOwner||p.visitOwner===p.account)&&!p.visitTeamId;
const requireHere=p=>{if(!openHere(p))fail('SCENE','请回到自己的隐卫道场，再去其它道场。');};
const startOf=day=>day*86400000-KUNTA_RULES.dayOffsetMinutes*60000;
const display=(p,k)=>({account:p.account,name:p.name,skin:p.skin,outfit:{hat:p.outfit?.hat||p.hat||'default'},level:k.level});
const fighter=(p,k)=>({account:p.account,name:p.name,level:k.level,avatar:k.avatar,
 stamina:k.stamina,strength:k.strength,agility:k.agility,loadout:k.loadout,...(k.capMask&&{capMask:k.capMask})});
const movePool=['punch','kick','spin','wheel'];
const movePower={punch:0,kick:1,spin:2,wheel:3};

// Local combat rules. Bound the damage/guard rolls and persist the exact
// overkill-clipped HP changes so a replay never rolls or settles twice.
function strike(attacker,defender,hp){
 const move=movePool[randomInt(movePool.length)];
 const blocked=randomInt(100)<Math.min(27,defender.agility);
 const critical=!blocked&&randomInt(100)<Math.min(25,attacker.agility);
 const force=Math.max(2,attacker.strength-2+movePower[move]+randomInt(3));
 const raw=blocked?Math.max(2,Math.floor(force/3)):critical?2*force:force;
 return {move,damage:Math.min(hp,raw),blocked,critical};
}
export function playSparring(me,rival){
 let playerHp=me.stamina,enemyHp=rival.stamina;
 const rounds=[];
 while(playerHp>0&&enemyHp>0){
  const attack=strike(me,rival,enemyHp);enemyHp-=attack.damage;
  const reply=enemyHp?strike(rival,me,playerHp):null;
  playerHp-=reply?.damage??0;
  rounds.push({attack,reply,playerHp,enemyHp});
 }
 return {rounds,outcome:enemyHp===0?'won':'lost'};
}
// A contact has exactly one prize, including retaliation and the last
// blow. Its type and quantity are local rules. Store the plan with the
// settlement so a balance change never re-prices an earlier film.
function planFor(rounds){
 const count=rounds.reduce((n,r)=>n+(r.reply?2:1),0);
 return Array.from({length:count},(_,i)=>i%5===1?'order':'coin');
}
export const COLLECT_FIELDS=['action','requestId','battleId','server','hits'];
export function validateCollection(body,token){
 token(body.battleId);
 if(!Number.isSafeInteger(body.server)||body.server<=0||!Array.isArray(body.hits)||body.hits.length>240)invalid();
 let prior=0;
 for(const n of body.hits){
  if(!Number.isSafeInteger(n)||n<=prior||n>240)invalid();
  prior=n;
 }
}
export const DISMISS_FIELDS=['action','requestId','expectedRevision','day','server','target','seat','confirmed'];
const held=seat=>typeof seat==='string'&&/^held-[a-f0-9-]{36}$/.test(seat);
export function validateDismissal(body){
 if(!validId(body.target)||!held(body.seat)||body.confirmed!==true||
   !Number.isSafeInteger(body.server)||body.server<1||!Number.isSafeInteger(body.day))invalid();
}
export const SPARRING_FIELDS=['action','requestId','expectedRevision','server','day','mode','target','opponent','opponentRevision'];
export function validateSparring(body){
 if(body.mode==='graduate'){
  if(!held(body.seat)||body.opponent!==body.target)invalid();
 }else if(Object.hasOwn(body,'seat')&&(body.mode!=='recruit'||typeof body.seat!=='string'||
    !/^(open|(?:held|left)-[a-f0-9-]{36})$/.test(body.seat)))invalid();
 if(!validId(body.target)||!validId(body.opponent)||!modes.includes(body.mode)||
    !Number.isSafeInteger(body.day)||!Number.isSafeInteger(body.server)||
    !Number.isSafeInteger(body.opponentRevision)||body.opponentRevision<0)invalid();
}

export function createSparring({db,one,run,all,actor,read,project,day,now,uuid,persist,addXp,event}){
 // Daily inscriptions remain readable for old saves and outstanding
 // challenges. Only the explicit new recruitment confirmation creates a bond.
 db.exec(`CREATE TABLE IF NOT EXISTS kunta_dojo_titles(
  dojo TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
  champion TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  earned_day INTEGER NOT NULL, earned_at INTEGER NOT NULL,CHECK(dojo<>champion)
 ) STRICT;
 CREATE INDEX IF NOT EXISTS kunta_spar_recent ON kunta_events(account,created_at) WHERE source_kind='sparring';
 CREATE INDEX IF NOT EXISTS kunta_dismissed_days ON kunta_actions(account,json_extract(result,'$.dismissal.day'))
  WHERE json_extract(result,'$.dismissal.day') IS NOT NULL;
 CREATE INDEX IF NOT EXISTS kunta_dojo_supporters ON kunta_dojo_titles(champion,earned_day,earned_at);`);
 const mentors=createMentors({db,one,all,run,read});
 const blocked=(a,b)=>!!one('SELECT 1 FROM social_blocks WHERE (actor=? AND target=?) OR (actor=? AND target=?)',a,b,b,a);
 const rewards=createMentorRewards({db,one,all,run,day,now,requireHere,persist});
 const aid=createMentorAid({db,one,run,now,day,project,requireHere,mentors,blocked});
 const played=(account,today)=>{
  const start=startOf(today);
  return all(`SELECT json_extract(payload,'$.mode') AS mode,json_extract(payload,'$.target') AS target,json_extract(payload,'$.opponent') AS opponent
   FROM kunta_events WHERE account=? AND source_kind='sparring' AND created_at>=? AND created_at<?`,account,start,start+86400000);
 };
 // Read the actual settled fights and dismissals. These receipts survive
 // station changes and retain the opponent even when a pupil changes schools.
 function dismissed(account,today){
  return !!one("SELECT 1 FROM kunta_actions WHERE account=? AND json_extract(result,'$.dismissal.day')=? LIMIT 1",account,today);
 }
 function allowances(viewer,time,today,history){
  if(time<mentorUpdate)return null;
  const left={recruit:1,takeover:1,graduate:1,dismiss:dismissed(viewer,today)?0:1};
  for(const fight of history){
   const type=mentorAction(fight);
   if(type)left[type]=0;
  }
  return left;
 }
 function master(account,today){
  const row=one('SELECT champion FROM kunta_dojo_titles WHERE dojo=? AND earned_day=?',account,today);
  return row&&!blocked(account,row.champion)?row.champion:null;
 }
 function card(viewer,id){
  if(blocked(viewer,id))return null;
  const k=project(id);if(!k)return null;
  const p=actor(id);
  return {...display(p,k),avatar:k.avatar};
 }
 function lineage(viewer,id,today){
  const link=mentors.row(id),champion=link?.master||master(id,today);
  const holder=champion&&!blocked(id,champion)?card(viewer,champion):null;
  if(holder&&link?.master)holder.apprenticeship=true;
  const students=[];
  for(const {pupil} of mentors.pupils(id)){
   const student=!blocked(id,pupil)&&card(viewer,pupil);
   if(student)students.push({...student,apprenticeship:true});
  }
  for(const {dojo} of all(`SELECT dojo FROM kunta_dojo_titles t WHERE champion=? AND earned_day=?
   AND NOT EXISTS(SELECT 1 FROM kunta_mentors m WHERE m.pupil=t.dojo AND m.master IS NOT NULL)
   ORDER BY earned_at DESC,dojo LIMIT ?`,id,today,limit-students.length)){
   const student=!blocked(id,dojo)&&card(viewer,dojo);
   if(student)students.push(student);
  }
  const available=viewer!==id&&viewer!==champion&&(!champion||!!holder);
  const school=mentors.offer(viewer,id,link,available);
  return {students,holder,school,canRecruit:!school.reason};
 }
 function ownTitles(account){
  const today=day(now());
  const {holder,students}=lineage(account,account,today);
  return {holder,students,resetAt:startOf(today+1)};
 }
 function owner(viewer,id,today){
  const k=project(id);
  if(!k||blocked(viewer,id))fail('UNAVAILABLE','这间道场暂时无法访问，请换一家吧。');
  const p=actor(id),{holder,students,school,canRecruit}=lineage(viewer,id,today);
  if(viewer===id){
   if(holder?.apprenticeship){
    holder.seat=mentors.held(holder.account,id);
    holder.aid=aid.offer(id,today,holder.seat,project(holder.account));
   }
   for(const pupil of students)if(pupil.apprenticeship)pupil.seat=mentors.held(id,pupil.account);
  }
  const popularity=read(id)?.dojo?.popularity;
  return {...display(p,k),kunta:k,...(viewer===id&&{rewards:rewards.tally(id,students)}),popularity:Number.isSafeInteger(popularity)?popularity:0,students,school,
   holder:holder?{...holder,kunta:project(holder.account)}:null,canRecruit};
 }
 function list(viewer,tab,page,xp,history){
  const friends=tab==='friends';
  // Use scalar XP only for proximity. Read six public profiles, never return
  // the profiles/gear bags of everyone on the server or accept a SQL sort key.
  const scope=`FROM kunta_state k WHERE k.account<>?
   AND NOT EXISTS(SELECT 1 FROM social_blocks WHERE (actor=? AND target=k.account) OR (target=? AND actor=k.account))
   ${friends?'AND EXISTS(SELECT 1 FROM friendships WHERE account_low=min(k.account,?) AND account_high=max(k.account,?))':''}`;
  const args=friends?[viewer,viewer,viewer,viewer,viewer]:[viewer,viewer,viewer];
  const count=one('SELECT COUNT(*) AS n '+scope,...args).n;
  const pages=Math.max(1,Math.ceil(count/pageSize));
  page=Math.min(page,pages);
  const exclude=[...new Set(history.flatMap(r=>[r.target,r.opponent]))];
  const demote=exclude.length?'k.account IN ('+exclude.map(()=>'?').join(',')+'),':'';
  const rows=all(`SELECT k.account ${scope} ORDER BY ${demote}abs(json_extract(k.data,'$.totalXp')-?),k.account LIMIT ? OFFSET ?`,
   ...args,...exclude,xp,pageSize,(page-1)*pageSize);
  const members=rows.map(r=>card(viewer,r.account)).filter(Boolean);
  return {tab,page,pages,members};
 }
 function get(profile,options={}){
  if(!options||typeof options!=='object'||Array.isArray(options)||Object.keys(options).some(k=>!['tab','page','target'].includes(k)))invalid();
  const {tab='recommended',page=1,target=profile.account}=options;
  if(!['recommended','friends'].includes(tab)||!Number.isSafeInteger(page)||page<1||page>1e6||!validId(target))invalid();
  requireHere(profile);
  const viewer=profile.account,self=read(viewer);
  if(!self)fail('ENROLL','先在密道登记成为隐卫吧！');
  const time=now(),today=day(time),history=played(viewer,today);
  return {day:today,resetAt:startOf(today+1),limit,history,cost:KUNTA_RULES.combatEnergy,
   mentorDaily:allowances(viewer,time,today,history),
   venue:owner(viewer,target,today),roster:list(viewer,tab,page,self.totalXp,history)};
 }
 function dismiss(profile,body){
  requireHere(profile);
  const {account:master}=profile,{target:pupil,seat}=body,time=now();
  if(body.server!==profile.server||body.day!==day(time)||pupil===master||blocked(master,pupil)||
     mentors.held(master,pupil)!==seat)changed();
  if(time>=mentorUpdate&&dismissed(master,body.day))fail('DAILY','今天已逐出过一名徒弟，明天再来吧！');
  if(!mentors.leave(master,pupil,seat))changed();
  return {dismissal:{master,pupil,seat,day:body.day},message:'已将徒弟逐出师门。'};
 }
 function settle(profile,state,body,scoreChallenge){
  requireHere(profile);
  const account=profile.account,time=now(),today=day(time),target=body.target;
  if(body.server!==profile.server||body.day!==today||target===account||body.opponent===account)changed();
  const history=played(account,today);
  if(history.length>=limit)fail('LIMIT','今天已经切磋了六次，明天再来吧！');
  const venue=owner(account,target,today),recruit=body.mode==='recruit';
  const graduate=body.mode==='graduate',challenge=body.mode==='challenge';
  if(graduate&&mentors.held(target,account)!==body.seat)changed();
  if(recruit){
   if(venue.school.reason==='full')fail('FULL','已收满四名徒弟。');
   if(venue.school.reason==='cycle')fail('CYCLE','不能收自己师门中的长辈为徒。');
   if(!venue.canRecruit||(body.seat?body.seat!==venue.school.seat:venue.holder?.apprenticeship))changed();
  }
  const rival=recruit&&venue.holder?venue.holder:venue;
  if(rival.account!==body.opponent||rival.kunta.revision!==body.opponentRevision)changed();
  if(history.some(r=>r.mode===body.mode&&(r.target===target||r.opponent===rival.account)))
   fail('PLAYED',graduate?'今天已经向这位师父请教过了。':recruit?'你今天已经收过他了，明天再来吧！':'哈哈，今天已经挑战过他啦，去其它道场看看吧！');
  const type=mentorAction({mode:body.mode,target,opponent:rival.account});
  if(time>=mentorUpdate&&type&&history.some(fight=>mentorAction(fight)===type)){
   const name={recruit:'收徒',takeover:'抢徒弟',graduate:'反抗师父'}[type];
   fail('DAILY','今天的「'+name+'」机会已用完，明天再来吧！');
  }
  const me=fighter(profile,project(account)),enemy=fighter(rival,rival.kunta);
  spendEnergy(state,time,KUNTA_RULES.combatEnergy);
  const {rounds,outcome}=playSparring(me,enemy);
  const result=terms[outcome],id=uuid();
  const summer=summerBattle(time);
  const xpAdded=addXp(state,result.xp*(summer?2:1));
  awardDojoMaterials(state,time,{bands:0,orders:result.orders});
  profile.coins+=result.coins;persist(profile);
  const titleWon=recruit&&outcome==='won';
  const graduated=graduate&&outcome==='won';
  if(graduated&&!mentors.leave(target,account,body.seat))changed();
  const school=graduate?{seat:body.seat,master:target,pupil:account,graduated}:
   body.seat?{seat:body.seat,...(titleWon&&mentors.recruit(account,target,time))}:null;
  if(titleWon&&!school)run(`INSERT INTO kunta_dojo_titles VALUES(?,?,?,?) ON CONFLICT(dojo) DO UPDATE SET
   champion=excluded.champion,earned_day=excluded.earned_day,earned_at=excluded.earned_at`,target,account,today,time);
  const growth={prize:'awarded',outcome,xpAdded,ordersAdded:result.orders,worldCoins:result.coins,day:today};
  if(summer&&xpAdded>0)growth.summerXp=2;
  const sports=challenge&&xpAdded>0&&scoreChallenge?.(id,time,xpAdded);
  if(sports)growth.sports=sports;
  const plan=challenge?{drops:planFor(rounds)}:{};
  // Only the order drops that the player picks up are doubled. The fixed
  // result and the separate recruitment reward are not field drops.
  const ordersEnd=challenge&&doubleOrdersUntil(time);
  if(ordersEnd)plan.ordersEnd=ordersEnd;
  // 在原战报里只记本次结算时的好友事实，领章时不按后来的好友名单倒推。
  const friend=challenge&&one('SELECT 1 FROM friendships WHERE account_low=min(?,?) AND account_high=max(?,?)',
   account,target,account,target);
  if(!event(account,'sparring',today+':'+body.mode+':'+target,{...growth,target,opponent:rival.account,mode:body.mode,id,titleWon,...(friend&&{friendChallenge:true}),...(school&&{school}),server:profile.server,...plan},time))
   fail('PLAYED','今天已经来过这家道场了。');
  return {message:outcome==='won'?'战斗胜利':'战斗失败',growth,
   sparring:{id,day:today,mode:body.mode,target,titleWon,...(school&&{school}),me,enemy,outcome,rounds,...(summer&&{summer}),...plan,arena:history.length%2?'underwater':'temple'}};
 }
 function checkCollection(profile,body){
  requireHere(profile);
  if(body.server!==profile.server)changed();
 }
 function collect(profile,state,body){
  const {account}=profile,time=now(),{battleId,hits,server}=body;
  // Only the latest film can be open, including when a recruit supersedes
  // it in the same millisecond. Pre-restoration receipts have no plan.
  const row=one(`SELECT payload,created_at FROM kunta_events
    WHERE account=? AND source_kind='sparring' ORDER BY created_at DESC,rowid DESC LIMIT 1`,account);
  const fight=row&&JSON.parse(row.payload);
  if(!fight||fight.id!==battleId||fight.mode!=='challenge'||fight.server!==server||fight.prize!=='awarded'||
     !Array.isArray(fight.drops)||time-row.created_at>=300000)
   fail('DROPS_CLOSED','这场拾取已结束，原有战斗奖励仍保留。');
  if(blocked(account,fight.opponent))changed();
  const last=hits.at(-1)??0;
  if(last>fight.drops.length)invalid();
  // The shortest reduced-motion animation takes 260 ms per contact.
  // Allow for frame scheduling without accepting future hits at t=0.
  if(time-row.created_at<last*200)fail('DROPS_EARLY','请等物品掉落后再拾取。');
  const pickup={battleId,server,hits:[...hits],worldCoins:0,ordersAdded:0};
  if(fight.ordersEnd!==undefined){
   if(fight.ordersEnd!==doubleOrdersUntil(row.created_at))
    fail('DROPS_CLOSED','密令活动记录需要重新核对。');
   pickup.orderFactor=2;
  }
  for(const n of hits){
   if(fight.drops[n-1]==='coin')pickup.worldCoins++;
   else if(fight.drops[n-1]==='order')pickup.ordersAdded+=pickup.orderFactor??1;
   else invalid();
  }
  if(!event(account,'sparCollect',battleId,pickup,time))
   fail('DROPS_TAKEN','这场拾取已经结算，请到战绩查看。');
  if(pickup.ordersAdded)awardDojoMaterials(state,time,{bands:0,orders:pickup.ordersAdded});
  if(pickup.worldCoins){profile.coins+=pickup.worldCoins;persist(profile);}
  return {pickup,message:hits.length?'战斗拾取已入账':'没有拾取物品'};
 }
 function records(profile,options){
  requireHere(profile);
  if(!read(profile.account))fail('ENROLL','先在密道登记成为隐卫吧！');
  return readKuntaRecords({all,one},profile,options);
 }
 return {get,settle,dismiss,aid,rewards,ownTitles,records,checkCollection,collect};
}
