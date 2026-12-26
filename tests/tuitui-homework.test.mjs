import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import {reviewHomework} from '../scripts/review-homework-topic.mjs';
import {homeworkPeriod} from '../server/tuitui-homework.mjs';

const day=86400000,week=day*7,start=Date.parse('2012-07-19T00:00:00+08:00'),end=start+week;
const no=(f,code)=>assert.throws(f,{code:'HOMEWORK_'+code});
function setup(t){
 let paused=false;
 const g=sceneActivity(t,{isDeploymentDraining:()=>paused}),{now,store,tick,player,filename,db}=g;
 const at=x=>tick(x-now());
 at(start-1);
 const a=player('桂花糖','7'),b=player('蜜罐','4');
 at(start);const c=player('杏叶','1');
 b.visit('4',20);
 const send=(q,p=a)=>store.homeworkTopicAction(p.account,q,p.context);
 const read=(p=a)=>store.getHomeworkTopic(p.account,p.context).homework;
 const view=(p=a,period=start,page=1)=>send({action:'read',period,page},p).homework;
 function make(action,p=a,fields={},period=start){
  const {server,ticket}=view(p,period);
  return {period,server,action,ticket,owner:p.account,requestId:randomUUID(),confirmed:true,...fields};
 }
 const post=(p=a,prompt='task',i=0,period=start)=>make('post',p,{prompt,publish:true,
   text:typeof i==='string'?i:read(p).examples[prompt][i]},period);
 const add=(p=a,prompt='task',i=0,period=start)=>send(post(p,prompt,i,period),p);
 function pair(p=a,period=start){add(p,'task',0,period);add(p,'late',0,period);}
 const check=(action,id,path)=>reviewHomework(filename,action,id,path,now);
 const tally=()=>db.prepare('SELECT count(*) AS n FROM homework_prizes').get().n;
 const pass=(p=a)=>store.getEnvoy(p.account,p.context).envoy;
 const east=()=>store.getDreamTrial(a.account,a.context);
 const station=()=>store.getStationTrial(a.account,a.context);
 function goEast(){
  a.visit('4');const {ticket,slot,day}=east().trial;
  return store.dreamTrialAction(a.account,{action:'claim',confirmed:true,slot,day,ticket,requestId:randomUUID()},a.context);
 }
 function takeStation(action){
  const {ticket,windowStart}=station().station;
  return store.stationTrialAction(a.account,{action,ticket,windowStart,confirmed:true,requestId:randomUUID()},a.context);
 }
 return {...g,a,b,c,at,send,read,view,make,post,add,pair,check,tally,pass,east,station,goEast,takeStation,pause:v=>paused=v};
}

test('布置作业 · 北京日期、两种问题、按有效篇数排名，换期不改上期成绩',t=>{
 const {a,b,c,at,send,post,add,read,view,make,pair}=setup(t);
 assert.deepEqual(homeworkPeriod(start),{start,end,annual:true,open:true});
 assert.equal(read().topic,41166);assert.equal(read().period,start);
 add(a);add(a,'task',1);add(a,'task',2);add(a,'task',3);
 assert.equal(read().rank,null);
 pair(b);pair(c);add(c,'late',3);
 assert.equal(read(c).rank,1);assert.equal(read(b).rank,2);
 assert.deepEqual(read().leaders,[{number:3,count:3},{number:2,count:2}]);
 at(end-1);const stale=post(c,'task',2);
 no(()=>send(make('claim',c),c),'OPEN');
 at(end);no(()=>send(stale,c),'STALE');
 assert.equal(read().period,end);assert.equal(read(c).rank,null);
 assert.equal(view(c).ready,true);assert.deepEqual(view(a).winners,[3]);
 no(()=>send(make('claim')),'RANK');
 no(()=>send(make('claim',b),b),'RANK');
 const got=send(make('claim',c),c);
 assert.equal(got.receipt.days,3);assert.equal(got.receipt.from,end);
 assert.equal(got.receipt.expiresAt,end+3*day);assert.equal(read(c).periods[0].paid,1);
 pair(c,end);assert.equal(read(c).tasks,1);assert.equal(view(c).tasks,1);assert.equal(view(c).replies,2);
 const next=Date.parse('2013-07-19T00:00:00+08:00');
 assert.equal(homeworkPeriod(next-1).open,false);assert.equal(homeworkPeriod(next).annual,true);
});
test('布置作业 · 并列第一各领三天，连续点击、过期表单、撤下已结算的文字都不改变领奖次数',t=>{
 const {a,b,c,view,make,send,pair,tally,at}=setup(t);
 pair();pair(b);at(end);
 const old=make('claim'),p=send(old);
 assert.deepEqual(p.homework.winners,[1,2]);assert.equal(p.homework.rank,1);assert.equal(p.homework.ready,false);
 assert.deepEqual(send(old).receipt,p.receipt);assert.ok(send(old).replayed);
 no(()=>send(make('claim')),'PAID');
 const id=view().entries[0].id;
 send(make('withdraw',a,{id}));
 assert.equal(view().entries.length,1);assert.equal(view().replies,1);
 assert.deepEqual(view(c).winners,[1,2]);assert.equal(view(c).feed.length,3);
 const second=send(make('claim',b),b);
 assert.equal(second.receipt.count,2);assert.equal(second.receipt.from,end);
 assert.equal(tally(),2);assert.equal(view(c).ready,false);
});
test('布置作业 · 一条推推只答一题，阻止跨题重复，撤回不刷篇数，翻页只显示本期编号',t=>{
 const {a,b,c,read,send,add,post,make,view}=setup(t);
 const first=post(),r=send(first);
 assert.equal(r.receipt.automatic,true);assert.ok(send(first).replayed);
 no(()=>send({...first,text:'重复提交'}),'CONFLICT');
 no(()=>send(post(a,'late',' '+first.text.replace('。','！'))),'SAME');
 const other=view(b);
 assert.equal(other.feed.length,1);assert.deepEqual(Object.keys(other.feed[0]).sort(),['number','prompt','submitted','text']);
 assert.ok(!JSON.stringify(other).includes(a.account));assert.ok(!JSON.stringify(other).includes(a.profile().name));
 no(()=>send(make('withdraw',b,{id:r.receipt.id}),b),'POST');
 send(make('withdraw',a,{id:r.receipt.id}));
 assert.equal(read().tasks,0);no(()=>send(post()),'SAME');
 for(let i=0;i<6;i++)add(a,'late',i);
 assert.equal(view(c).pages,2);assert.equal(view(c).feed.length,4);assert.equal(view(c,start,2).feed.length,2);
 assert.equal(view(c,start,1000).page,2);assert.equal(view(a).feed.length,0);
});

test('布置作业 · 手写稿在本机审核，其他人看不见待审文字，最后一篇通过后才确定获奖人数',t=>{
 const {a,b,at,pair,add,view,check,send,make,tmp}=setup(t);
 pair();pair(b);
 const text='请老师画一幅教室窗外的风景。';
 const p=add(b,'task',text).receipt;
 assert.equal(p.automatic,false);assert.equal(view(b).pending,1);
 assert.equal(JSON.stringify(view()).includes(text),false);
 const file=join(tmp,'pending.txt');
 assert.match(check('list'),new RegExp(p.id));check('preview',p.id,file);
 assert.equal(readFileSync(file,'utf8').trim(),'你想给老师布置什么作业？\n'+text);
 assert.throws(()=>check('preview',p.id,file));
 at(end);
 assert.equal(view().waiting,true);assert.deepEqual(view().winners,[]);
 const stale=make('claim');no(()=>send(stale),'WAIT');
 check('approve',p.id);
 assert.throws(()=>check('approve',p.id));
 assert.equal(check('list'),'没有待审的作业推推。');
 assert.equal(view().waiting,false);assert.deepEqual(view().winners,[2]);
 no(()=>send(stale),'STALE');assert.equal(view().rank,2);
 assert.ok(view().feed.some(v=>v.text===text));
 assert.equal(send(make('claim',b),b).receipt.count,3);
});
test('布置作业 · 违规退稿整期失去资格，待审可撤，已撤不能审核，新一期重新开始',t=>{
 const {a,b,at,pair,view,add,send,make,check,read}=setup(t);
 pair();pair(b);
 const one=add(a,'late','让老师明天补交吧。').receipt;
 const two=add(b,'task','写一篇关于明天的作文。').receipt;
 assert.equal(view(a).feed.length,2);
 at(end);
 send(make('withdraw',b,{id:two.id}),b);
 assert.throws(()=>check('approve',two.id));assert.equal(view(b).pending,0);
 check('reject',one.id);assert.equal(view(b).feed.length,0);assert.equal(view(a).blocked,true);
 assert.ok(!JSON.stringify(view(a)).includes('补交吧'));
 no(()=>send(make('claim')),'RANK');
 assert.equal(view(b).ready,true);
 pair(a,end);assert.equal(read().blocked,false);assert.equal(read().rank,1);
});
test('布置作业 · 非本人、站台变化、传入成绩和伪造时间无效，资料中断不保存文章',t=>{
 const {a,b,post,send,read,view,actors,pause,db,at}=setup(t);
 const valid=post();
 for(const patch of [{confirmed:false},{requestId:'bad'},{days:3},{prompt:'constructor'},{prompt:['task']},
   {number:1},{rank:1},{publish:false},{server:0},{period:1.2},{text:' '},{text:'hi\nabc'},
   {text:'小树'.repeat(30)},{text:'来 http://example.invalid'},{text:'联系 １２３４５６７'}]){
  assert.throws(()=>send({...valid,...patch}),{status:400});
 }
 no(()=>send(valid,b),'ROOM');no(()=>view(a,start-day),'DATE');
 no(()=>view(a,end),'DATE');assert.throws(()=>view(a,start,0),{status:400});
 a.visit('1',20);no(()=>send(valid),'ROOM');
 a.visit('7');pause(true);no(()=>send(valid),'PAUSE');pause(false);
 db.exec("CREATE TRIGGER no_entry BEFORE INSERT ON homework_actions BEGIN SELECT RAISE(ABORT,'no-entry');END");
 assert.throws(()=>send(valid),/no-entry/);assert.equal(read().entries.length,0);
 assert.equal(read().number,null);
 db.exec("DROP TRIGGER no_entry");
 send(valid);assert.equal(read().number,1);
 actors.delete(a.account);no(()=>read(),'ROOM');
 at(end);
});
test('布置作业 · 退稿或撤回不归还本期次数，最多三十篇，未审核的文章不进入其他人的墙',t=>{
 const {a,b,read,send,make,add}=setup(t);
 for(let i=0;i<30;i++){
  const p=add(a,'task','请老师画第 '+i+' 幅地图。');
  if(!i)send(make('withdraw',a,{id:p.receipt.id}));
 }
 assert.equal(read().remaining,0);assert.equal(read().pending,29);
 assert.equal(read(b).feed.length,0);no(()=>add(),'FULL');
});

test('作业三天体验 · 城东海报、车站与话题接续，过期凭条不抢占时长，旧收据不重复延长',async t=>{
 const {a,pair,at,send,make,view,pass,goEast,station,east,takeStation,store}=setup(t);
 pair();at(end);
 const stale=make('claim');
 assert.equal(goEast().receipt.expiresAt,end+day);
 no(()=>send(stale),'STALE');
 a.visit('1');takeStation('start');
 const old=station().station;
 const cmd=make('claim'),reward=send(cmd);
 assert.equal(reward.receipt.previousEnd,end+day);assert.equal(reward.receipt.from,end+day);
 assert.equal(reward.receipt.expiresAt,end+4*day);
 assert.equal(pass().expiresAt,end+4*day);assert.equal(station().station.homeworkEnd,end+4*day);
 assert.throws(()=>store.stationTrialAction(a.account,{action:'claim',ticket:old.ticket,windowStart:old.windowStart,
   requestId:randomUUID(),confirmed:true},a.context),{code:'STATION_TRIAL_STALE'});
 const window=counter('station-trial','1','',{performance:{now:()=>0},setTimeout:()=>{}},a.profile());
 await window.reply(station());window.btn('免费领取三天').click();window.btn('确定').click();
 const result=store.stationTrialAction(a.account,window.requests.at(-1).body,a.context);
 await window.reply(result);assert.ok(window.btn('密使超能力'));
 assert.equal(result.receipt.from,end+4*day);assert.equal(result.receipt.expiresAt,end+week);
 a.visit('4');const ui=counter('dream-trial','4','',{},a.profile());
 await ui.reply(east());assert.ok(ui.btn('密使最新礼包'));
 assert.equal(east().trial.homework[0].from,end+day);
 for(const alter of [v=>v.homework.pop(),v=>v.homework[0].from--,v=>v.homework[0].expiresAt++]){
  const broken=east(),check=counter('dream-trial','4','',{},a.profile());
  alter(broken.trial);await check.reply(broken);assert.equal(check.btn('密使最新礼包'),undefined);
 }
 at(end+day);assert.equal(goEast().receipt.from,end+week);
 assert.equal(pass().expiresAt,end+9*day);assert.ok(send(cmd).replayed);
 assert.equal(view().receipt.expiresAt,end+4*day);
 at(end+9*day-1);assert.equal(pass().expiresAt,end+9*day);
 at(end+9*day);assert.equal(pass().expiresAt,null);
 assert.equal(send(cmd).replayed,true);assert.equal(pass().expiresAt,null);
});
test('作业三天体验 · 两期延迟领奖，先领新再领旧，时长按实际先后接续，勋章和盒币不动',async t=>{
 const {a,at,read,send,pair,make,pass,view,east}=setup(t);
 pair();at(end);pair(a,end);at(end+week);
 a.visit('4');const before=a.profile();
 const old=make('claim'),second=send(make('claim',a,{},end));
 assert.equal(second.receipt.previousEnd,null);
 no(()=>send(old),'STALE');
 const first=send(make('claim'));
 assert.equal(first.receipt.from,second.receipt.expiresAt);
 const until=end+week+6*day;
 assert.equal(pass().expiresAt,until);assert.equal(east().trial.expiresAt,until);
 assert.equal(east().trial.claims.length,0);assert.equal(east().trial.homework.length,2);
 assert.ok(read().periods.every(b=>b.paid===1));assert.equal(view().ready,false);
 assert.deepEqual(a.profile(),before);
 const screen=counter('dream-trial','4','',{},before);await screen.reply(east());
 assert.ok(screen.btn('领取 1 天'));assert.ok(screen.btn('密使最新礼包'));
});
test('作业三天体验 · 领奖回滚不占名额，维护中可以核对，真实 HTTP 并发只增加一段体验',async t=>{
 const g=setup(t),{a,b,at,make,view,send,pass,tally,pause,db,store,post}=g;
 const req=await activityApi(t,g),route='tuitui/homework',action=route+'/action';
 assert.equal((await req(null,route)).status,401);
 assert.equal((await req(a,route)).homework.topic,41166);
 const paper=post();
 assert.equal((await req(b,action,paper)).status,409);
 const data=await Promise.all([req(a,action,paper),req(a,action,paper)]);
 assert.deepEqual(data.map(r=>r.replayed).sort(),[false,true]);
 send(post(a,'late'));at(end);
 const order=make('claim');
 assert.equal((await req(a,action,order)).status,401);
 for(const p of [a,b]){
  const {scene,server}=p.profile();Object.assign(p.context,store.createSession(p.account));p.visit(scene,server);
 }
 db.exec("CREATE TRIGGER no_pass BEFORE INSERT ON homework_actions BEGIN SELECT RAISE(ABORT,'no-pass');END");
 assert.throws(()=>send(order),/no-pass/);
 assert.ok(view().ready);assert.equal(tally(),0);assert.equal(pass().expiresAt,null);
 db.exec('DROP TRIGGER no_pass');
 pause(true);no(()=>send(order),'PAUSE');pause(false);
 assert.equal((await req(a,action,{...order,days:6})).status,400);
 const got=await Promise.all([req(a,action,order),req(a,action,order)]);
 assert.deepEqual(got.map(r=>r.status),[200,200]);assert.deepEqual(got.map(r=>r.replayed).sort(),[false,true]);
 assert.deepEqual(got[0].receipt,got[1].receipt);
 assert.equal(tally(),1);assert.equal(pass().expiresAt,end+3*day);
 pause(true);assert.equal(send(order).replayed,true);
 assert.equal(pass(b).expiresAt,null);assert.equal(view(b).receipt,null);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('作业榜公告 · 超过五本并列获奖时保留完整名单，未参赛者也可查公告',t=>{
 const {player,at,view,pair,send,make,c,tally}=setup(t);
 const people=['风铃草','海盐','青山','白露','泡芙','团子'].map(name=>player(name,'1'));
 for(const p of people)pair(p);
 at(end);const board=view(c);
 assert.equal(board.leaders.length,5);
 assert.deepEqual(board.winners,[1,2,3,4,5,6]);
 assert.equal(board.ready,false);
 assert.equal(view(people[5]).rank,1);assert.equal(send(make('claim',people[5]),people[5]).receipt.number,6);
 assert.equal(tally(),1);
});
