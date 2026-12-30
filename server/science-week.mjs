import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {sciencePaper} from './science-paper.mjs';

// 2010-12-24 闭幕报道给出一周每天一场、五个科目、辅导员和知道达人帽。
// 本地每周重温，按北京日期开卷，周内可续。奖帽只发一次，不关联旧论坛身份。
const scene='1',itemId='10036',name='知道达人',minDays=3,minCorrect=12;
const DAY=86400000,offset=8*3600000;
const date=day=>new Date(day*DAY).toISOString().slice(0,10);
function calendar(time){
  const day=Math.floor((time+offset)/DAY);
  const weekday=((day+3)%7+7)%7+1,monday=day-weekday+1;
  return {weekday,today:date(day),currentWeek:date(monday),previousWeek:date(monday-7),monday};
}
const ticket=(...fields)=>createHash('sha256').update(JSON.stringify(fields)).digest('hex').slice(0,32);
const id=v=>typeof v==='string'&&/^[-a-zA-Z0-9_]{12,80}$/.test(v);
const between=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
const fail=(code,message,status=409)=>{throw new ApiError(status,'SCIENCE_'+code,message);};
const broken=()=>fail('RECORD','本周卷面与答题记录不符，请重新核对。');
function validate(body){
  const {action,requestId,week,day,ticket,index,choice,confirmed}=body||{};
  const check=action==='check',answer=action==='answer';
  if(!body||Array.isArray(body)||!id(requestId)||!['check','enroll','open','answer','submit','claim'].includes(action)||
    Object.keys(body).length!==(check?2:answer?8:6)||!check&&(
      typeof week!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(week)||confirmed!==true||
      typeof ticket!=='string'||!/^[0-9a-f]{32}$/.test(ticket)||
      (action==='enroll'||action==='claim'?day!==0:!between(day,1,7))||
      answer&&(!between(index,1,5)||!between(choice,0,2))))
    fail('FIELDS','请使用当前试卷和选项，不要代填成绩。',400);
}
function receipt(row){
  return {account:row.account,scene,server:row.station,requestId:row.request_id,action:row.action,
    week:row.week,day:row.day,index:row.idx||null,choice:row.choice,itemId:row.action==='claim'?itemId:null,
    version:row.version,at:row.at};
}
function visible(q){
  return {index:q.index,subject:q.subject,prompt:q.prompt,options:[...q.options]};
}
function readPapers(rows){
  const drafts=new Map();
  for(const [i,r] of rows.entries()){
    if(r.version!==i+1||(i===0)!==(r.action==='enroll'))broken();
    if(!r.day)continue;
    if(r.action==='open'){
      const paper=JSON.parse(r.paper);
      if(drafts.has(r.day)||!Array.isArray(paper)||paper.length!==5)broken();
      drafts.set(r.day,{paper,choices:[],done:false});
      continue;
    }
    const sheet=drafts.get(r.day);
    if(!sheet||sheet.done)broken();
    if(r.action==='answer'){
      if(r.idx!==sheet.choices.length+1||r.hit!==Number(sheet.paper[r.idx-1].answer===r.choice))broken();
      sheet.choices.push(r.choice);
    }else{
      if(sheet.choices.length!==5)broken();
      sheet.done=true;
    }
  }
  return drafts;
}

export function createScienceWeek({db,transaction,now,requireProfile,persist,getLiveActor,reserved,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS science_week_steps(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,week TEXT NOT NULL,day INTEGER NOT NULL,
    action TEXT NOT NULL CHECK(action IN ('enroll','open','answer','submit','claim')),
    idx INTEGER NOT NULL,choice INTEGER CHECK(choice BETWEEN 0 AND 2),hit INTEGER CHECK(hit IN (0,1)),
    paper TEXT,station INTEGER NOT NULL,ticket TEXT NOT NULL,version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 51),
    at INTEGER NOT NULL,PRIMARY KEY(account,request_id),UNIQUE(account,week,version),
    UNIQUE(account,week,day,action,idx),
    CHECK((action IN ('enroll','claim') AND day=0) OR (action IN ('open','answer','submit') AND day BETWEEN 1 AND 7)),
    CHECK((action='answer' AND idx BETWEEN 1 AND 5 AND choice IS NOT NULL AND hit IS NOT NULL)
      OR (action!='answer' AND idx=0 AND choice IS NULL AND hit IS NULL)),
    CHECK((action='open' AND paper IS NOT NULL AND json_valid(paper)) OR (action!='open' AND paper IS NULL))) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS science_one_hat ON science_week_steps(account) WHERE action='claim'`);
  const list=db.prepare('SELECT * FROM science_week_steps WHERE account=? AND week=? ORDER BY version');
  const award=db.prepare("SELECT week FROM science_week_steps WHERE account=? AND action='claim'");
  const old=db.prepare('SELECT * FROM science_week_steps WHERE account=? AND request_id=?');
  const add=db.prepare(`INSERT INTO science_week_steps
    (account,request_id,week,day,action,idx,choice,hit,paper,station,ticket,version,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`);

  function inspect(account,ctx,time,selected){
    const {currentWeek,previousWeek,today,weekday,monday}=calendar(time);
    const week=selected===undefined?currentWeek:selected;
    if(week!==currentWeek&&week!==previousWeek)fail('WEEK','请选择本周或上周，过期页面需要重新打开。',400);
    const profile=requireProfile(account),{scene:place,server}=profile;
    const rows=list.all(account,week),drafts=readPapers(rows),version=rows.length;
    const caps=profile.inventory.caps,awardWeek=award.get(account)?.week??null;
    const held=caps.some(row=>Array.isArray(row)&&(row[0]===itemId||row[0]===Number(itemId)))||
      !!reserved?.(account,'caps',itemId);
    const prize={itemId,name,held,full:caps.length>=10000,claimed:awardWeek!==null,awardWeek};
    const stamp=day=>ticket('science-week',account,ctx?.sessionId,place,server,week,today,version,day,
      day===0?[prize.held,prize.full,awardWeek]:null);
    let correct=0,submitted=0;
    const days=Array.from({length:7},(_,i)=>{
      const day=i+1,sheet=drafts.get(day),count=sheet?.choices.length??0;
      const label=date(monday+(week===currentWeek?0:-7)+i);
      const status=sheet?.done?'submitted':!sheet?(label>today?'future':label===today?'available':'missed'):
        week!==currentWeek?'closed':count===5?'ready':'playing';
      // 即使已锁定部分答案，未交卷之前也不返回命中数、标准选项、解说或尚未轮到的题目。
      const question=status==='playing'?visible(sheet.paper[count]):null;
      const review=sheet?.done?sheet.paper.map((q,j)=>({...visible(q),choice:sheet.choices[j],answer:q.answer,
        correct:sheet.choices[j]===q.answer,why:q.why})):[];
      const score=sheet?.done?review.filter(q=>q.correct).length:null;
      if(sheet?.done){submitted++;correct+=score;}
      return {day,date:label,status,count,score,question,review,ticket:stamp(day)};
    });
    const qualified=submitted>=minDays&&correct>=minCorrect;
    const science={account,scene:place,server,week,currentWeek,previousWeek,today,weekday,host:'辅导员',version,
      ticket:stamp(0),enrolled:version>0,minDays,minCorrect,submitted,correct,qualified,
      canClaim:qualified&&!prize.full&&!prize.held&&!prize.claimed,prize,days,history:rows.map(receipt)};
    return {profile,drafts,packet:{serverTime:time,science}};
  }

  function atStation(profile,ctx){
    const {account,server}=profile,sessionId=ctx?.sessionId,actor=sessionId&&getLiveActor(account,{sessionId});
    if(profile.scene!==scene||profile.visitOwner||profile.visitTeamId||!actor||actor.scene!==scene||
      actor.server!==server||actor.owner||actor.teamId||actor.account!=null&&actor.account!==account||
      actor.sessionId!=null&&actor.sessionId!==sessionId)fail('ROOM','请回本人所在站的中央车站找辅导员。');
  }
  function scienceWeekAction(account,body,ctx){
    validate(body);
    const {action,requestId,week,day,ticket:stamp,index=0,choice=null}=body;
    return transaction(()=>{
      const time=now(),period=calendar(time),prior=old.get(account,requestId);
      if(prior){
        if(action!=='check'&&(action!==prior.action||stamp!==prior.ticket||week!==prior.week||day!==prior.day||
          index!==prior.idx||choice!==prior.choice))fail('CONFLICT','这张单已经用于别的赛日或选项。');
        const selected=prior.week===period.previousWeek?prior.week:period.currentWeek;
        const {profile,packet}=inspect(account,ctx,time,selected);
        return {...packet,replayed:true,receipt:receipt(prior),...(prior.action==='claim'?{profile}:{})};
      }
      if(action==='check')fail('MISSING','尚未查到这张科普周回单。',404);
      if(isDeploymentDraining?.())fail('PAUSE','更新中，请稍后再参加。',503);
      const {profile,drafts,packet:{science:s}}=inspect(account,ctx,time,week);
      atStation(profile,ctx);
      if(action!=='claim'&&week!==s.currentWeek)fail('ENDED','上周已收卷，请切换到本周再参加。');
      const row=day===0?s:s.days[day-1];
      if(stamp!==row.ticket)fail('STALE','场次、日期、站台或进度已经变化，请重读本周赛程。');
      if(action!=='enroll'&&!s.enrolled)fail('ENROLL','请先向辅导员报名。');
      let paper=null,hit=null;
      if(action==='enroll'){
        if(s.enrolled)fail('JOINED','本周已经报名，请打开今天的试卷。');
      }else if(action==='open'){
        if(day!==s.weekday||row.status!=='available')fail('DAY','只可新开今天的一场，已开卷可以继续答题。');
        paper=JSON.stringify(sciencePaper(period.monday,day));
      }else if(action==='answer'){
        if(row.status!=='playing'||index!==row.question.index)fail('QUESTION','请回答当前尚未作答的这一题。');
        hit=Number(drafts.get(day).paper[index-1].answer===choice);
      }else if(action==='submit'){
        if(row.status!=='ready')fail('SUBMIT','五科全部答完才能交卷，交过的试卷可以回看。');
      }else{
        if(s.prize.claimed||s.prize.held)fail('OWNED','你已经有这顶知道达人帽了。');
        if(!s.qualified)fail('GOAL','同一周完整交卷至少三天，并累计答对十二题后再来领奖。');
        if(s.prize.full)fail('FULL','请先在盒帽栏留一个空位，成绩会保留。');
        profile.inventory.caps.push([itemId,name,0,'Infinity']);
        persist(profile);
      }
      if(add.run(account,requestId,week,day,action,index,choice,hit,paper,s.server,stamp,s.version+1,time).changes!==1)
        broken();
      const {packet,profile:saved}=inspect(account,ctx,time,week),last=packet.science.history.at(-1);
      if(last?.requestId!==requestId||last.version!==s.version+1||action==='claim'&&(
        !packet.science.prize.held||packet.science.prize.awardWeek!==week||
        JSON.stringify(saved.inventory.caps)!==JSON.stringify(profile.inventory.caps)))broken();
      return {...packet,replayed:false,receipt:last,...(action==='claim'?{profile:saved}:{})};
    });
  }
  return {getScienceWeek:(account,ctx,week)=>transaction(()=>inspect(account,ctx,now(),week).packet),scienceWeekAction};
}
