import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sciencePaper} from '../server/science-paper.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const DAY=86400000,monday=Date.parse('2026-12-14T00:00:00+08:00');
const err=code=>({code:'SCIENCE_'+code});
const hats=p=>p.inventory.caps.filter(row=>String(row[0])==='10036');
function school(t,options={}){
  const x=sceneActivity(t,options),{store,tick,now,actors,db}=x;
  tick(monday-now());
  function pupil(label){
    const p=x.player(label,'1'),{account,context}=p;
    const read=week=>store.getScienceWeek(account,context,week).science;
    const send=body=>store.scienceWeekAction(account,body,context);
    const check=requestId=>send({action:'check',requestId});
    const sheet=(day,s=read())=>s.days[(day||s.weekday)-1];
    function form(action,day,extra={},s=read()){
      const n=day??(['claim','enroll'].includes(action)?0:s.weekday);
      const ticket=n?sheet(n,s).ticket:s.ticket;
      return {action,day:n,ticket,week:s.week,confirmed:true,requestId:randomUUID(),...extra};
    }
    const go=(...args)=>send(form(...args));
    const paper=day=>JSON.parse(db.prepare("SELECT paper FROM science_week_steps WHERE account=? AND week=? AND day=? AND action='open'")
      .get(account,read().week,day??read().weekday).paper);
    function answer(day,correct=true){
      const {index}=sheet(day).question,expected=paper(day)[index-1].answer;
      return form('answer',day,{index,choice:correct?expected:(expected+1)%3});
    }
    function play(points=5){
      go('open');
      for(let i=0;i<5;i++)send(answer(undefined,i<points));
      return go('submit');
    }
    function login(){
      const {scene,server}=p.profile();
      Object.assign(context,store.createSession(account));p.visit(scene,server);
    }
    return {...p,read,send,check,sheet,form,go,paper,answer,play,login};
  }
  const a=pupil('科学小盒');
  function ready(scores=[5,4,3]){
    a.go('enroll');
    scores.forEach((score,i)=>{if(i)tick(DAY);a.play(score);});
    return a.read();
  }
  return {...x,a,pupil,ready};
}

test('北京一周七份原创卷，每日五科、三项不重，换序保留正确选项和解说',()=>{
  const subjects=['生物','化学','地理','物理','历史'];
  for(const week of [20801,20808]){
    const prompts=new Set();
    for(let day=1;day<=7;day++){
      const a=sciencePaper(week,day,n=>n-1),b=sciencePaper(week,day,()=>0);
      assert.deepEqual(a.map(q=>q.subject),subjects);
      for(const [i,q] of a.entries()){
        assert.ok(q.why.length>9);assert.ok(q.prompt.length>9);
        assert.equal(q.index,i+1);assert.equal(new Set(q.options).size,3);
        assert.notDeepEqual(q.options,b[i].options);
        assert.equal(q.options[q.answer],b[i].options[b[i].answer]);
        prompts.add(q.prompt);
      }
    }
    assert.equal(prompts.size,35);
  }
});

test('中央车站本人报名与操作，拒绝越权、代签、重复开卷和代填胜负',t=>{
  const {a,actors,pupil}=school(t),peer=pupil('同队同学'),actor=actors.get(a.account);
  const s=a.read();assert.equal(s.currentWeek,'2026-12-14');assert.equal(s.previousWeek,'2026-12-07');
  assert.equal(s.weekday,1);assert.equal(s.week,s.today);assert.equal(s.host,'辅导员');
  assert.ok(!s.enrolled);assert.equal(s.days[0].status,'available');
  assert.ok(s.days.slice(1).every(d=>d.status==='future'&&!d.question&&!d.review.length));
  assert.throws(()=>a.go('open'),err('ENROLL'));
  for(const extra of [{server:2},{scene:'2'},{owner:peer.account},{teamId:3},{sessionId:'elsewhere'},{account:peer.account}]){
    actors.set(a.account,{...actor,...extra});assert.throws(()=>a.go('enroll'),err('ROOM'));
  }
  actors.set(a.account,actor);a.visit('square');assert.throws(()=>a.go('enroll'),err('ROOM'));a.visit('1');
  for(const extra of [{action:'score'},{requestId:'old'},{week:13},{confirmed:false},{answer:2},{claim:true},
    {day:1},{role:'admin'},{account:peer.account}]){
    assert.throws(()=>a.send({...a.form('enroll'),...extra}),err('FIELDS'));
  }
  const body=a.form('enroll');
  assert.throws(()=>peer.send(body),err('STALE'));assert.equal(peer.read().version,0);
  const joined=a.send(body);assert.equal(joined.science.version,1);
  assert.equal(a.send(body).replayed,true);assert.throws(()=>a.go('enroll'),err('JOINED'));
  assert.throws(()=>a.go('open',2),err('DAY'));a.go('open');
  assert.throws(()=>a.go('open'),err('DAY'));assert.throws(()=>a.go('submit'),err('SUBMIT'));
  assert.throws(()=>a.go('claim'),err('GOAL'));
  assert.throws(()=>peer.check(body.requestId),err('MISSING'));
  assert.equal(a.read().version,2);assert.equal(peer.read().version,0);
});

test('答题逐题锁定，同单重发不加分，未交卷只见当前题，交卷才显示每题正解和讲解',t=>{
  const {a}=school(t);
  a.go('enroll');const open=a.go('open'),paper=a.paper();
  let saved;
  for(let i=0;i<5;i++){
    const current=a.sheet(),order=a.answer(undefined,i!==1);
    assert.equal(current.count,i);assert.equal(current.question.index,i+1);
    assert.deepEqual(Object.keys(current.question).sort(),['index','options','prompt','subject']);
    assert.equal(current.question.prompt,paper[i].prompt);
    assert.deepEqual(current.question.options,paper[i].options);
    assert.throws(()=>a.send({...order,choice:3}),err('FIELDS'));
    assert.throws(()=>a.send({...order,index:i===0?2:1}),err('QUESTION'));
    const result=a.send(order),row=a.sheet(1,result.science);
    assert.equal(row.count,i+1);assert.equal(row.score,null);assert.deepEqual(row.review,[]);
    assert.equal(result.science.submitted,0);assert.equal(result.science.correct,0);
    assert.equal(result.receipt.choice,order.choice);
    assert.doesNotMatch(JSON.stringify(result),/"(?:paper|answer|hit|why|solution|answerIndex|key)"\s*:/);
    for(const q of paper)assert.ok(!JSON.stringify(result).includes(q.why));
    assert.equal(a.send(order).replayed,true);assert.equal(a.sheet().count,i+1);
    assert.throws(()=>a.send({...order,choice:(order.choice+1)%3}),err('CONFLICT'));
    assert.throws(()=>a.send({...order,requestId:randomUUID()}),err('STALE'));
    saved=order;
  }
  assert.equal(a.sheet().status,'ready');assert.equal(a.sheet().question,null);
  assert.equal(a.check(open.receipt.requestId).science.days[0].score,null);
  assert.equal(a.check(saved.requestId).replayed,true);
  const submit=a.form('submit'),done=a.send(submit),day=done.science.days[0];
  assert.equal(day.score,4);assert.equal(day.status,'submitted');assert.equal(day.review.length,5);
  assert.equal(done.science.correct,4);assert.equal(done.science.submitted,1);
  for(const [i,q] of day.review.entries()){
    assert.equal(q.correct,i!==1);assert.equal(q.answer,paper[i].answer);
    assert.equal(q.why,paper[i].why);assert.equal(q.correct,q.choice===q.answer);
  }
  assert.equal(a.send(submit).replayed,true);assert.throws(()=>a.go('submit'),err('SUBMIT'));
  assert.equal(a.read().version,8);assert.equal(a.read().correct,4);
});

test('同周跨日保留已开卷，过午夜、换站和重登必须重读日票，不能补开昨日',t=>{
  const {a,tick,pupil}=school(t),b=pupil('隔天报名');
  a.go('enroll');a.go('open');a.send(a.answer(1));
  const old=a.answer(1),q=a.sheet(1).question;
  tick(DAY-1);assert.equal(a.read().weekday,1);assert.equal(a.answer(1).ticket,old.ticket);
  tick(1);assert.equal(a.read().weekday,2);
  assert.throws(()=>a.send(old),err('STALE'));assert.deepEqual(a.sheet(1).question,q);
  b.go('enroll');assert.equal(b.sheet(1).status,'missed');assert.throws(()=>b.go('open',1),err('DAY'));
  a.go('open');const station=a.answer(1);a.visit('1',2);
  assert.throws(()=>a.send(station),err('STALE'));assert.deepEqual(a.sheet(1).question,q);
  const oldLogin=a.answer(1);a.login();assert.throws(()=>a.send(oldLogin),err('STALE'));
  const second=a.answer(2);assert.throws(()=>a.send({...second,day:1}),err('STALE'));
  for(let i=0;i<4;i++)a.send(a.answer(1));
  assert.equal(a.sheet(1).status,'ready');assert.equal(a.sheet(2).count,0);
  const done=a.go('submit',1);assert.equal(done.receipt.day,1);assert.equal(done.receipt.server,2);
  assert.equal(a.read().submitted,1);assert.equal(a.read().correct,5);
  for(let i=0;i<5;i++)a.send(a.answer(2));
  a.go('submit',2);assert.equal(a.read().submitted,2);assert.equal(a.read().correct,10);
});

test('同一周已交天数与累计答对数必须同时满足，三天十一题不能提前领',t=>{
  const {a,ready,tick}=school(t);
  const before=ready([5,5,1]);assert.equal(before.submitted,3);assert.equal(before.correct,11);
  assert.ok(!before.qualified);assert.throws(()=>a.go('claim'),err('GOAL'));
  tick(DAY);a.go('open');
  for(let i=0;i<5;i++)a.send(a.answer(undefined,i===0));
  assert.equal(a.read().correct,11);assert.equal(a.read().submitted,3);
  assert.throws(()=>a.go('claim'),err('GOAL'));a.go('submit');
  assert.equal(a.read().correct,12);assert.ok(a.read().canClaim);
});

test('一周七张实卷，周末仍可参赛。周一封卷、上周回看、旧窗口和隔周查单严格区分',t=>{
  const {a,ready,tick}=school(t);
  const s=ready();assert.equal(s.correct,12);assert.equal(s.submitted,3);assert.ok(s.qualified);
  for(let i=4;i<=7;i++){tick(DAY);a.play();}
  const sunday=a.read(),old=a.form('claim');
  assert.equal(sunday.weekday,7);assert.equal(sunday.submitted,7);assert.equal(sunday.correct,32);
  assert.equal(new Set(sunday.days.flatMap(d=>d.review.map(q=>q.prompt))).size,35);
  tick(DAY-1);assert.equal(a.read().week,s.week);tick(1);
  assert.equal(a.read().currentWeek,'2026-12-21');assert.equal(a.read().weekday,1);
  assert.equal(a.read().version,0);assert.equal(a.read().qualified,false);
  assert.throws(()=>a.send(old),err('STALE'));
  const previous=a.read(s.week);assert.equal(previous.submitted,7);assert.ok(previous.canClaim);
  assert.throws(()=>a.go('open',1,{},previous),err('ENDED'));
  const award=a.go('claim',0,{},previous);
  assert.equal(award.science.version,51);assert.equal(award.receipt.week,s.week);
  assert.equal(award.receipt.itemId,'10036');assert.equal(hats(award.profile).length,1);
  assert.equal(a.read().version,0);assert.equal(a.read().prize.awardWeek,s.week);
  a.go('enroll');assert.equal(a.read().week,'2026-12-21');
  assert.equal(a.check(award.receipt.requestId).science.week,s.week);
  tick(7*DAY);assert.throws(()=>a.read(s.week),err('WEEK'));
  const ack=a.check(award.receipt.requestId);assert.equal(ack.receipt.week,s.week);
  assert.equal(ack.science.week,'2026-12-28');assert.equal(hats(ack.profile).length,1);
});

test('周日未交的卷跨周封存，旧题、空票和迟交均无成绩或标准答案',t=>{
  const {a,tick}=school(t);tick(6*DAY);
  a.go('enroll');a.go('open');a.send(a.answer(7));const old=a.answer(7);
  tick(DAY);
  assert.throws(()=>a.send(old),err('ENDED'));
  const prev=a.read(old.week),closed=prev.days[6];
  assert.equal(closed.status,'closed');assert.equal(closed.count,1);assert.equal(closed.score,null);
  assert.deepEqual(closed.review,[]);assert.equal(closed.question,null);assert.equal(prev.correct,0);
  assert.throws(()=>a.go('submit',7,{},prev),err('ENDED'));
  assert.throws(()=>a.go('claim',0,{},prev),err('GOAL'));
  a.go('enroll');a.go('open');assert.equal(a.sheet().count,0);
  assert.throws(()=>a.send({...old,week:a.read().week}),err('STALE'));
});

test('帽子只入背包一次，独立穿戴、旧数字帽、普通道具、交通工具和同名帽互不混用',t=>{
  const {a,store,db,ready,tick}=school(t);ready();
  const wear=()=>store.updateProfile(a.account,{outfit:{hat:'10036'}});
  const original=a.profile(),set=p=>db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
  for(const legacy of [10036,'10036']){
    const old=structuredClone(original);old.inventory.caps.push([legacy,'旧知道达人帽',0,'Infinity']);set(old);
    assert.ok(a.read().prize.held);assert.throws(()=>a.go('claim'),err('OWNED'));
    assert.equal(wear().outfit.hat,'10036');assert.deepEqual(a.profile().inventory.caps,old.inventory.caps);
  }
  const other=structuredClone(original);
  other.inventory.caps.push(['10058','知道达人',0,'Infinity']);
  other.inventory.items.push(['知道达人','10036',3,1]);
  other.inventory.transports.push(['10036','知道达人',0,'Infinity']);set(other);
  assert.throws(wear,{code:'ITEM_NOT_OWNED'});assert.ok(a.read().canClaim);
  const before=a.profile(),body=a.form('claim'),award=a.send(body);
  assert.deepEqual(award.profile.outfit,before.outfit);
  assert.equal(award.profile.coins,before.coins);
  assert.deepEqual(award.profile.inventory.caps,[...before.inventory.caps,['10036','知道达人',0,'Infinity']]);
  assert.deepEqual(award.profile.inventory.items,before.inventory.items);
  assert.deepEqual(award.profile.inventory.transports,before.inventory.transports);
  assert.equal(wear().outfit.hat,'10036');
  assert.equal(a.send(body).replayed,true);assert.throws(()=>a.go('claim'),err('OWNED'));
  assert.equal(hats(a.profile()).length,1);
  // 模拟玩家之后已把帽子转走。另一个达标周仍不得再发第二顶。
  set(original);tick(5*DAY);a.login();ready();
  assert.ok(a.read().qualified);assert.equal(a.read().prize.held,false);
  assert.ok(a.read().prize.claimed);assert.throws(()=>a.go('claim'),err('OWNED'));
  assert.equal(hats(a.profile()).length,0);
});

test('容量、维护、错单和数据库写入中断都保留成单的机会和旧权益',t=>{
  let paused=false;
  const {a,db,ready}=school(t,{isDeploymentDraining:()=>paused});
  ready();const original=a.profile(),huge=structuredClone(original);
  huge.inventory.caps=Array.from({length:10000},()=>['test-cap','合成帽子',0,'Infinity']);
  const write=profile=>db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),a.account);
  write(huge);assert.equal(a.read().prize.full,true);assert.equal(a.read().canClaim,false);
  assert.throws(()=>a.go('claim'),err('FULL'));write(original);
  const body=a.form('claim'),before=a.read();paused=true;
  assert.throws(()=>a.send(body),err('PAUSE'));paused=false;
  db.exec("CREATE TRIGGER no_cup BEFORE INSERT ON science_week_steps WHEN NEW.action='claim' BEGIN SELECT RAISE(IGNORE); END");
  assert.throws(()=>a.send(body),err('RECORD'));assert.deepEqual(a.profile(),original);
  db.exec('DROP TRIGGER no_cup;CREATE TRIGGER no_hat BEFORE UPDATE ON users BEGIN SELECT RAISE(IGNORE); END');
  assert.throws(()=>a.send(body),err('RECORD'));assert.deepEqual(a.read(),before);
  db.exec('DROP TRIGGER no_hat');
  const result=a.send(body);assert.equal(hats(result.profile).length,1);paused=true;
  assert.equal(a.check(body.requestId).replayed,true);assert.equal(a.send(body).replayed,true);
  assert.throws(()=>a.send({...body,action:'enroll'}),err('CONFLICT'));
});

test('两份连接同时持旧票，后写者不能改答案；重开后续题、补交、回单和错周切换一致',t=>{
  const {a,now,actors,filename,db}=school(t);
  a.go('enroll');a.go('open');const first=a.answer(1);
  const other=createStore({filename,now,getLiveActor:(account,c)=>actors.get(account)?.sessionId===c?.sessionId?actors.get(account):null});
  try{
    const send=body=>other.scienceWeekAction(a.account,body,a.context);
    const read=()=>other.getScienceWeek(a.account,a.context).science;
    assert.deepEqual(read(),a.read());
    db.exec("CREATE TRIGGER no_hit BEFORE INSERT ON science_week_steps WHEN NEW.action='answer' BEGIN SELECT RAISE(IGNORE); END");
    assert.throws(()=>send(first),err('RECORD'));assert.equal(a.sheet().count,0);db.exec('DROP TRIGGER no_hit');
    a.send(first);
    assert.equal(send(first).replayed,true);
    assert.throws(()=>send({...first,requestId:randomUUID(),choice:(first.choice+1)%3}),err('STALE'));
    for(let n=2;n<=5;n++)send(a.answer(1));
    const body=a.form('submit');
    db.exec("CREATE TRIGGER no_submit BEFORE INSERT ON science_week_steps WHEN NEW.action='submit' BEGIN SELECT RAISE(IGNORE); END");
    assert.throws(()=>send(body),err('RECORD'));assert.equal(read().correct,0);assert.equal(a.sheet().status,'ready');
    db.exec('DROP TRIGGER no_submit');
    const result=send(body);assert.equal(result.science.correct,5);
    assert.deepEqual(a.send(body).receipt,result.receipt);
    assert.throws(()=>a.send({...body,requestId:randomUUID()}),err('STALE'));
    assert.equal(read().submitted,1);assert.equal(read().version,8);
  }finally{other.close();}
});

test('HTTP 登录、来源和周筛选，跨站丢包只能查本人历史，未交无泄题，领奖后拿到当前背包',async t=>{
  const x=school(t),{a,tick,pupil}=x,b=pupil('对方同学'),api=await activityApi(t,x);
  const post=(body,p=a)=>api(p,'science-week/action',body);
  assert.equal((await api(null,'science-week')).status,401);
  for(const query of ['?account='+b.account,'?week=','?week=2026-12-01','?week=2026-12-21',
    '?week=2026-12-14&week=2026-12-14','?week=2026-12-14&day=1'])
    assert.equal((await api(a,'science-week'+query)).status,400);
  const init=await api(a,'science-week?week=2026-12-14');assert.equal(init.status,200);
  const order=a.form('enroll');
  assert.equal((await api(a,'science-week/action',order,'https://invalid.test')).status,403);
  assert.equal((await api(a,'science-week/action?week=2026-12-14',order)).status,400);
  assert.equal((await post(order)).status,200);
  for(let day=1;day<=3;day++){
    if(day>1)tick(DAY);
    const opening=await post(a.form('open'));
    assert.equal(opening.status,200);assert.equal(opening.science.weekday,day);
    for(let i=0;i<5;i++){
      const body=a.answer(day),lock=await post(body);
      assert.equal(lock.status,200);assert.doesNotMatch(JSON.stringify([lock.science.days[day-1],lock.receipt]),/"(?:answer|why|hit)"\s*:/);
      if(day===1&&i===0){
        a.visit('1',2);const ack={action:'check',requestId:body.requestId};
        assert.equal((await post(ack,b)).status,404);
        const r=await post(ack);assert.equal(r.receipt.server,1);assert.equal(r.science.server,2);
        assert.deepEqual(r.receipt,lock.receipt);assert.equal(r.replayed,true);
      }
    }
    assert.equal((await post(a.form('submit'))).science.correct,5*day);
  }
  const claim=a.form('claim'),award=await post(claim);
  assert.equal(award.status,200);assert.equal(hats(award.profile).length,1);
  a.visit('square',3);tick(5*DAY);a.login();
  const again=await post({action:'check',requestId:claim.requestId});
  assert.equal(again.receipt.server,2);assert.equal(again.profile.server,3);assert.equal(again.science.scene,'square');
  assert.equal(again.science.week,'2026-12-14');assert.equal(again.science.currentWeek,'2026-12-21');
  assert.equal(hats(again.profile).length,1);assert.equal((await post(claim)).replayed,true);
  assert.equal((await api(a,'science-week?week=2026-12-14')).science.qualified,true);
  assert.equal((await api(a,'science-week')).science.version,0);
});
