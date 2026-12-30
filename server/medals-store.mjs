import {createTrafficPay} from './traffic-pay.mjs';
import {createHash} from 'node:crypto';
import {memoryCards,spendMemoryCard} from './memory-store.mjs';
import {here as dutyStation,trafficStop} from '../public/legacy/canvas/duty/stops.mjs';
import {ApiError} from './auth.mjs';
import {kuntaMedals,trialProgress,weaponProgress,maskProgress,friendChallengeCount,challengeBase,challengeSize} from './kunta-medals.mjs';
import {PROFESSION_COURSES} from './profession-catalog.mjs';
import {readChefBook,chefMedals} from './chef-book.mjs';
import {spaceMedal,hasHelmet,wearsHelmet} from './cap-medal.mjs';
import {createMinigameProgress,minigameMedals} from './minigame-medals.mjs';

// Only medals with a corresponding playable event have an unlock rule.
// These are local thresholds, not the old server's award criteria.
const catalog=[
  {id:'50005',name:'公民勋章',rule:'到议事厅读一次公民守则。',source:'rules'},
  {id:'50004',name:'爱分享勋章',rule:'和一位好友交换礼物盒。',source:'presents'},
  {id:'50006',name:'勤劳勋章',rule:'戴小蜜蜂帽，给好友的花授粉一次。',source:'pollen'},
  {id:'50008',name:'记忆勋章',rule:'集齐五地记忆，用一张勋章兑换卡来换。',source:'memory'},
  {id:'50000',name:'龙争虎斗勋章',rule:'龙队或虎队，交仓 1 份物资或为本队加油 1 次。',source:'rally'},
  {id:'50001',name:'威虎勋章',rule:'虎队交仓 1 份木头，并为本队加油 2 次。',source:'tiger'},
  {id:'50002',name:'傲龙勋章',rule:'龙队交仓 1 份冰块，并为本队加油 2 次。',source:'dragon'},
  {id:'50003',name:'轮值官勋章',rule:'在轮值板接班，为朋友指路一次，或认对三张路牌。',source:'duty'},
  {id:'red-flag',name:'红旗小卫士勋章',rule:'完成四关，在议事厅向巴拉布市长交旗。',source:'flag'},
  {id:'ring-mystery',name:'神秘擂主勋章',rule:'结榜时，神秘擂台的本周最高连胜排第一。',source:'ring'},
  {id:'ring-battle',name:'战斗擂主勋章',rule:'结榜时，战斗擂台的本周最高连胜排第一。',source:'ring'},
  {id:'ring-all',name:'群侠擂主勋章',rule:'结榜时，群侠擂台的本周最高连胜排第一。',source:'ring'},
  {id:'ring-attacks',name:'挑战先锋勋章',rule:'结榜时，本服三擂累计挑战次数排第一。',source:'ring'},
  {id:'50015',name:'小交警勋章',rule:'戴小红旗到指路台上岗，帮一位朋友指路或认对三张路牌。',source:'traffic'},
  {id:'ring-defenses',name:'迎战达人勋章',rule:'结榜时，本服三擂累计被挑战次数排第一。',source:'ring'},
  {id:'career-football',name:'追风少年勋章',rule:'足球小将 · 学完「颠球」六节课。',source:'career',course:'football-juggle'},
  {id:'career-chef',name:'爱吃饭勋章',rule:'妙手小厨师 · 学完「为何要吃饭」两颗星。',source:'career',course:'chef-food'},
  {id:'career-gamer',name:'智趣高手勋章',rule:'游戏达人 · 完成「五子连珠」的五道实习题。',source:'career',course:'gamer-grid'},
  {id:'career-angel',name:'爱心天使勋章',rule:'白衣小天使 · 完成「陪伴精灵」的五道实习题。',source:'career',course:'angel-care'},
  {id:'career-racer',name:'车库新星勋章',rule:'小赛车手 · 完成「车库报到」的五道实习题。',source:'career',course:'racer-garage'},
  ...kuntaMedals,
  ...chefMedals,
  ...minigameMedals,
  spaceMedal
];
const fail=(code,message,status=409)=>{throw new ApiError(status,'MEDAL_'+code,message);};
const seal=(...values)=>createHash('sha256').update(JSON.stringify(values)).digest('hex').slice(0,32);
const entries=p=>Array.isArray(p.inventory?.medals)?p.inventory.medals:[];
const owns=(p,id)=>entries(p).some(v=>String(Array.isArray(v)?v[0]:v)===id);
export function publicMedals(p){
  const owned=new Set(entries(p).map(v=>String(Array.isArray(v)?v[0]:v)));
  return catalog.filter(m=>owned.has(m.id)).map(({id,name})=>({id,name,worn:p.medal===id}));
}
export function wornMedal(p){
  const id=p?.medal;
  return id&&catalog.some(m=>m.id===id)&&owns(p,id)?id:'';
}
// config.xml / honors：墙纸和挂饰不属于小家家具，公开奖章页只读装扮编号。
const papers=new Set(['','56001','56002','56003','56004']);
const trims=new Set(['','53001','53002','53003','53004','53005']);
export function publicHonorWall(p){
  const look=p.honorWall;
  const paper=papers.has(look?.paper)&&(look.paper!=='56004'||owns(p,'50015'))?look.paper:'';
  const trim=trims.has(look?.trim)?look.trim:'';
  return paper||trim?{paper,trim}:null;
}
const hasFlag=p=>Array.isArray(p.inventory?.caps)&&p.inventory.caps.some(row=>Array.isArray(row)&&row[0]==='10035');
export const trafficOfficer=p=>p?.outfit?.hat==='10035'&&hasFlag(p);
function command(body){
  const {action,id,requestId,ticket,paper,trim}=body||{};
  const wage=action==='wage';
  if(wage&&(typeof body.day!=='string'||!/^\d{4}-\d\d-\d\d$/.test(body.day)))fail('FIELDS','请核对工资日期。',400);
  const dress=action==='decorate',signup=action==='signup',uniform=action==='uniform';
  const pledge=['queue','kind','guide'];
  if(signup&&(!Array.isArray(body.answers)||body.answers.length!==pledge.length||pledge.some((a,i)=>a!==body.answers[i])))
    fail('PLEDGE','再读一读车站的文明约定吧。',400);
  if(!body||Array.isArray(body)||Object.keys(body).length!==(dress||signup||wage?5:4)||
    (dress?!papers.has(paper)||!trims.has(trim):signup||uniform||wage?id!=='10035':!['claim','wear','remove'].includes(action)||!catalog.some(m=>m.id===id))||
    typeof requestId!=='string'||!/^[-a-zA-Z0-9_]{12,80}$/.test(requestId)||
    typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket))
    fail('FIELDS','请选择荣誉墙上的一枚勋章。',400);
  if(wage)return {action,id,day:body.day,requestId,ticket};
  return dress?{action,paper,trim,requestId,ticket}:{action,id,requestId,ticket};
}

export function createMedalsStore({db,one,run,transaction,persist,getLiveActor,requireProfile,now,ringAwards,activeTrial}){
  const pay=createTrafficPay({db,one,run,seal,fail,activeTrial,persist});
  const minigameProgress=createMinigameProgress(db);
  // The most recent reply is sufficient: any older form has a stale serial.
  db.exec(`CREATE TABLE IF NOT EXISTS medal_wall(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    rules INTEGER NOT NULL DEFAULT 0, serial INTEGER NOT NULL DEFAULT 0,
    receipt TEXT CHECK(receipt IS NULL OR json_valid(receipt))
  ) STRICT;`);
  // The connection owns the shift. Persist only first qualification. No
  // names, questions, schedules, administrative or vehicle privileges.
  db.exec(`CREATE TABLE IF NOT EXISTS duty_credit(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    qualified_at INTEGER NOT NULL) STRICT;`);
  db.exec(`CREATE TABLE IF NOT EXISTS traffic_credit(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    qualified_at INTEGER NOT NULL) STRICT;`);
  const hasTrafficCredit=account=>!!one('SELECT 1 FROM traffic_credit WHERE account=?',account);
  function officerOnPost(account,ctx){
    const p=current(account,ctx),time=now();
    if(p.scene!==ctx.scene||p.server!==ctx.server||!trafficOfficer(p)||!pay.eligiblePost(p,time))
      fail('SCENE','请戴着小红旗在本班指路台值班，恐龙岛岗位还须密使资格。');
    return {p,time};
  }
  const trafficIslandUntil=(account,time)=>activeTrial(account,time)?.expiresAt??0;
  function trafficShift(account,ctx){
    const {p,time}=officerOnPost(account,ctx);
    // A connection may outlive the term, even while the uniform is worn.
    const flags=p.inventory.caps.filter(row=>row?.[0]==='10035');
    const until=flags.reduce((end,row)=>row[4]==='traffic-term-v1'?Math.max(end,row[3]):Infinity,0);
    return Math.min(until,p.scene==='dinosaur'?trafficIslandUntil(account,time):Infinity);
  }
  function recordTrafficCredit(account,ctx){
    return transaction(()=>{
      const {p,time}=officerOnPost(account,ctx);
      run('INSERT INTO traffic_credit VALUES(?,?) ON CONFLICT(account) DO NOTHING',account,time);
      pay.record(p,time);
    });
  }
  const hasDutyCredit=account=>!!one('SELECT 1 FROM duty_credit WHERE account=?',account);
  function recordDutyCredit(account,ctx){
    return transaction(()=>{
      const p=current(account,ctx);
      if(!dutyStation(p.scene)||p.scene!==ctx.scene||p.server!==ctx.server||p.visitOwner||p.visitTeamId)
        fail('SCENE','请在当前轮值地点接班。');
      run('INSERT INTO duty_credit VALUES(?,?) ON CONFLICT(account) DO NOTHING',account,now());
    });
  }
  function markRulesRead(account){
    run(`INSERT INTO medal_wall(account,rules) VALUES(?,1)
      ON CONFLICT(account) DO UPDATE SET rules=1 WHERE rules=0`,account);
  }
  function current(account,ctx){
    const p=requireProfile(account),actor=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!actor||actor.scene!==p.scene||actor.server!==p.server||(actor.owner||'')!==(p.visitOwner||'')||
      (actor.teamId??null)!==(p.visitTeamId??null))fail('SCENE','请等场景同步后重新打开荣誉墙。');
    return p;
  }
  // All local stations share one collection. Count exactly what a public
  // card would show. No timestamps, worn state or pending awards enter ties.
  const collections=db.prepare(`SELECT account,json_extract(profile,'$.name') AS name,
    CASE WHEN json_type(profile,'$.inventory.medals')='array'
      THEN json_extract(profile,'$.inventory.medals') END AS medals,
    COALESCE(json_extract(profile,'$.outfit.hat'),json_extract(profile,'$.hat')) IN ('space','10007',10007) AS helmet
    FROM users u
    WHERE (json_type(profile,'$.inventory.medals')='array' OR helmet)
      AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.actor=? AND b.target=u.account)
      AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.target=? AND b.actor=u.account)
    ORDER BY u.account`);
  function getMedalRanking(account,ctx){
    const p=current(account,ctx),mine={count:publicMedals(p).length,rank:null};
    // Keep at most ten names per score, even in a tie across the cutoff.
    const buckets=new Map(),rows=[];
    for(const r of collections.iterate(account,account)){
      const stored={inventory:{medals:r.medals?JSON.parse(r.medals):[]}};
      // Only old equipped saves without a committed medal need the same
      // read-only ownership check as a player card. Never rank an outfit alone.
      const visible=r.helmet&&!owns(stored,spaceMedal.id)?requireProfile(r.account):stored;
      const count=publicMedals(visible).length;
      if(!count)continue;
      if(!buckets.has(count))buckets.set(count,{size:0,entries:[]});
      const group=buckets.get(count);
      if(++group.size<=10)group.entries.push({name:r.name,count,mine:r.account===account});
    }
    let total=0;
    for(const count of [...buckets.keys()].sort((a,b)=>b-a)){
      const {entries,size}=buckets.get(count),rank=total+1;
      if(count===mine.count)mine.rank=rank;
      for(const entry of entries){
        if(rows.length===10)break;
        rows.push({...entry,rank});
      }
      total+=size;
    }
    return {ranking:{account,server:p.server,scene:p.scene,total,mine,rows}};
  }
  const saved=account=>one('SELECT * FROM medal_wall WHERE account=?',account)||{rules:0,serial:0};
  function wall(p,state=saved(p.account),time=now()){
    const {account,server,scene}=p;
    const garden=one('SELECT presents,pollen FROM yard_flowers WHERE account=?',account);
    const rules=!!state.rules||!!one("SELECT 1 FROM mission_receipts WHERE account=? AND kind='rulesRead' LIMIT 1",account);
    const camp=one(`SELECT c.side,c.delivered,COALESCE(e.given,0) AS given FROM rally_camp c
      LEFT JOIN rally_energy e ON e.account=c.account WHERE c.account=?`,account)||{side:0,delivered:0,given:0};
    const contributed=camp.delivered>0&&camp.given>=2;
    const progress={rules,traffic:hasTrafficCredit(account),flag:owns(p,'red-flag'),duty:hasDutyCredit(account),presents:garden?.presents>0,pollen:garden?.pollen>0,memory:memoryCards(p)>0,
      rally:camp.delivered>0||camp.given>0,dragon:camp.side===1&&contributed,tiger:camp.side===2&&contributed};
    const worn=wornMedal(p),victories=ringAwards(account,now());
    const courses=new Map(db.prepare('SELECT course_id,completed FROM profession_progress WHERE account=?').all(account)
      .map(row=>[row.course_id,row.completed]));
    const trials=trialProgress(db,account),weapons=weaponProgress(db,account),faces=maskProgress(db,account);
    const {completed}=readChefBook(db,account);
    const games=minigameProgress(account);
    const friendCount=friendChallengeCount(db,account);
    const rows=catalog.map(({id,name,rule,source,course,skill,game,required:goal})=>{
      if(source==='cap'){
        const owned=owns(p,id);
        return {...spaceMedal,hasHat:hasHelmet(p),wearing:wearsHelmet(p),owned,eligible:owned};
      }
      if(source==='challenge')return {id,name,rule,source,required:goal,count:Math.min(friendCount,challengeBase(goal)+challengeSize),owned:owns(p,id),eligible:friendCount>=goal};
      if(source==='minigame')return {id,name,rule,source,game,owned:owns(p,id),eligible:games.has(game),best:games.get(game)??null};
      if(source==='chefBook')return {id,name,rule,source,skill,owned:owns(p,id),eligible:completed.includes(skill)};
      const required=course&&PROFESSION_COURSES.find(c=>c.id===course);
      if(source==='mask')return {id,name,rule,source,owned:owns(p,id),eligible:faces.has(id)};
      if(source==='weapon')return {id,name,rule,source,owned:owns(p,id),eligible:weapons.has(id)};
      if(source==='trial'){
        const count=id.startsWith('trial-area-')?trials.counts.get(id)??0:undefined;
        return {id,name,rule,source,owned:owns(p,id),eligible:trials.earned.has(id),...(count==null?{}:{count}),...(id==='trial-area-2'&&trials.mushroom?{mushroom:true}:id==='trial-area-5'&&trials.lab?{lab:true}:{})};
      }
      const eligible=source==='ring'?victories.has(id):source==='career'?
        !!required&&courses.get(course)===required.total:progress[source];
      return {id,name,rule,source,owned:owns(p,id),eligible};
    });
    const scope=seal(account,server,scene,p.visitOwner||'',p.visitTeamId??null);
    const look=publicHonorWall(p);
    // Keep legacy tickets unchanged until a new category has progress.
    const signed=rows.filter(m=>(m.source!=='cap'||m.owned)&&(m.source!=='challenge'||friendCount>challengeBase(m.required))&&(m.source!=='chefBook'||completed.length)&&(m.source!=='minigame'||games.size));
    const ticket=seal('medal-wall',scope,state.serial,worn,camp.side,hasFlag(p),p.outfit?.hat,signed.map(m=>[m.owned,m.eligible]),...(look?[look]:[]));
    return {account,server,scene,ticket,rows,worn,camp:{...camp},look,...(hasFlag(p)?{trafficPay:pay.summary(p,time)}:{})};
  }
  function getMedals(account,ctx){
    const profile=current(account,ctx);
    return {profile,wall:wall(profile)};
  }
  function medalsAction(account,body,ctx){
    const input=command(body),{action,id,ticket,requestId}=input;
    return transaction(()=>{
      const profile=current(account,ctx),state=saved(account);
      if(action==='wage'){
        if(!hasFlag(profile)||profile.visitOwner||profile.visitTeamId!=null)
          fail('SCENE','请回到自己的岗位核对工资。');
        const time=now(),paid=pay.claim(profile,input,time);
        return {profile,wall:wall(profile,state,time),...paid};
      }
      const before=wall(profile,state);
      const last=state.receipt&&JSON.parse(state.receipt);
      if(last?.requestId===requestId){
        if(last.id!==id||last.paper!==input.paper||last.trim!==input.trim||last.ticket!==ticket||last.action!==action||last.after!==before.ticket)
          fail('CONFLICT','荣誉墙有变化，请刷新。');
        return {profile,wall:before,receipt:last,replayed:true};
      }
      if(before.ticket!==ticket)fail('STALE','场景或荣誉墙已经变化，请刷新。');
      const row=before.rows.find(m=>m.id===id);
      if(action==='signup'||action==='uniform'){
        if((action==='signup'?profile.scene!=='1':!trafficStop(profile.scene))||profile.visitOwner||profile.visitTeamId)fail('SCENE','请先到中央车站。');
        const caps=profile.inventory.caps;
        if(action==='signup'){
          if(hasFlag(profile))fail('REGISTERED','已经报过名，请直接佩戴小红旗。');
          if(!Array.isArray(caps)||caps.length>=10000)fail('BAG','先整理一下盒帽背包吧。');
          caps.push(['10035','小红旗',0,'Infinity','traffic-v1']);
        }else{
          if(!hasFlag(profile)||trafficOfficer(profile))fail('UNIFORM','先报名领取，再戴小红旗。');
          profile.outfit={...profile.outfit,hat:'10035'};
          if(Object.hasOwn(profile,'hat'))profile.hat='10035';
        }
      }else if(action==='decorate'){
        const {paper,trim}=input;
        if(paper==='56004'&&!owns(profile,'50015'))fail('PAPER','领取小交警勋章后才能使用蓝色星空。',400);
        if((before.look?.paper||'')===paper&&(before.look?.trim||'')===trim)fail('SAME','与当前荣誉墙相同，不用保存。');
        if(paper||trim)profile.honorWall={paper,trim};
        else delete profile.honorWall;
      }else if(action==='claim'){
        if(!row.eligible||row.owned)fail('CLAIM',row.owned?'已经领过这枚勋章。':row.rule);
        if(profile.inventory.medals!=null&&!Array.isArray(profile.inventory.medals))fail('BAG','旧勋章资料未能读取，请先核对。');
        if(row.source==='memory')spendMemoryCard(profile);
        (profile.inventory.medals??=[]).push(id);
      }else{
        if(!row.owned||action==='wear'&&before.worn===id||action==='remove'&&before.worn!==id)
          fail('WEAR','请先领取，并确认当前佩戴的勋章。');
        profile.medal=action==='wear'?id:'';
      }
      persist(profile);
      const next=wall(profile,{...state,serial:state.serial+1});
      const receipt={...input,changed:true,after:next.ticket};
      run(`INSERT INTO medal_wall(account,serial,receipt) VALUES(?,1,?)
        ON CONFLICT(account) DO UPDATE SET serial=serial+1,receipt=excluded.receipt`,account,JSON.stringify(receipt));
      return {profile,wall:next,receipt,replayed:false};
    });
  }
  return {getMedals,getMedalRanking,medalsAction,markRulesRead,hasDutyCredit,recordDutyCredit,hasTrafficCredit,recordTrafficCredit,trafficShift,trafficIslandUntil};
}
