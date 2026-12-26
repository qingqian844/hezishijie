import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {teacherPeriod,createTeacherTopic} from '../server/tuitui-teacher.mjs';

const day=86400000,week=day*7,start=Date.parse('2012-09-06T00:00:00+08:00'),end=start+week;
const no=(fn,code)=>assert.throws(fn,{code:'TEACHER_'+code});
function setup(t){
 let paused=false;
 const g=sceneActivity(t,{isDeploymentDraining:()=>paused}),{now,store,tick,player,db}=g;
 const at=x=>tick(x-now());at(start);
 const a=player('红苹果','7'),b=player('米糕','4'),c=player('山楂','1');
 b.visit('4',20);
 const send=(q,p=a)=>store.teacherTopicAction(p.account,q,p.context);
 const read=(p=a)=>store.getTeacherTopic(p.account,p.context).teacher;
 const view=(p=a,period=start,page=1)=>send({action:'read',period,page},p).teacher;
 function make(action,p=a,fields={},period=start){
  const {server,ticket}=view(p,period);
  return {period,server,action,ticket,owner:p.account,requestId:randomUUID(),confirmed:true,...fields};
 }
 const post=(p=a,choice='bird',period=start)=>make('guess',p,{choice,day:view(p,period).today,publish:true},period);
 const add=(p=a,choice='bird',period=start)=>send(post(p,choice,period),p);
 const claims=()=>db.prepare('SELECT count(*) n FROM teacher_prizes').get().n;
 return {...g,at,a,b,c,send,read,view,make,post,add,claims,pause:v=>paused=v};
}

test('教师节竞猜 · 北京时间九月六日开题，隔天换题签，每期七天，跨年或闰年不挤占下一期',t=>{
 const {read,view,at,add,send,post}=setup(t);
 assert.deepEqual(teacherPeriod(start),{start,end,annual:true});
 at(start-1);assert.equal(read().open,false);no(()=>view(),'DATE');
 at(start);assert.equal(read().today,1);
 const stale=post();at(start+day-1);assert.equal(read().today,1);
 at(start+day);assert.equal(read().today,2);no(()=>send(stale),'STALE');
 const fresh=post();no(()=>send({...fresh,day:1}),'DAY');
 at(end-1);assert.equal(read().today,7);add();
 at(end);assert.equal(read().period,end);assert.equal(read().previous,start);
 assert.equal(view().today,null);assert.equal(view().open,false);
 assert.deepEqual(structuredClone(read().periods),[{period:start,paid:0}]);
 no(()=>send({...post(undefined,'bird',end),period:start}),'STALE');
 for(const y of [2013,2016,2024,2026,2027,2028]){
  const anchor=Date.UTC(y,8,6)-28800000;
  at(anchor-1);assert.equal(read().open,false);
  const prior=read();at(anchor);assert.equal(read().annual,true);
  assert.equal(read().previous,prior.period);assert.ok(prior.end<=anchor);
 }
});

test('教师节竞猜 · 每天一次，公开后可收起，次日和开奖都不靠客户端指定候选人或奖品',t=>{
 const {a,b,at,view,send,add,post,make,db}=setup(t);
 const q=post(),r=send(q);
 assert.equal(r.teacher.number,1);assert.equal(r.teacher.answer,null);assert.equal(r.teacher.winners,null);
 assert.deepEqual(send(q).receipt,r.receipt);
 no(()=>send({...q,choice:'rabbit'}),'CONFLICT');
 no(()=>add(),'SENT');
 assert.deepEqual(structuredClone(view(b).feed),[{number:1,day:1,choice:'bird'}]);
 const lot=db.prepare('SELECT lot FROM teacher_guesses').get().lot;
 for(const item of [a.account,a.profile().name,lot])assert.ok(!JSON.stringify(view(b)).includes(item));
 const hide=make('hide',a,{day:1});
 no(()=>send(make('hide',b,{day:1}),b),'GUESS');
 send(hide);assert.deepEqual(structuredClone(view(b).feed),[]);no(()=>add(),'SENT');
 send(make('show',a,{day:1}));assert.equal(send(hide).replayed,true);
 assert.equal(view(b).feed.length,1);assert.equal(view().guesses[0].version,3);
 no(()=>send(make('claim')),'PRIZE');
 for(let d=2;d<=7;d++){at(start+(d-1)*day);add(a,d===7?'yambean':'mayor');}
 assert.equal(view().guesses.length,7);assert.equal(view().pages,1);
 assert.equal(view(b).pages,2);assert.deepEqual(view(b,start,2).feed.map(g=>g.day),[3,2,1]);
 at(end);const board=view();assert.equal(board.answer,'bird');
 assert.deepEqual(board.winners,[1,null,null,null,null,null,null]);
 send(make('hide',a,{day:1}));assert.deepEqual(view(b).winners,board.winners);
 assert.equal(view().reward,'10108');assert.equal(view(b).reward,null);
});

test('教师节竞猜 · 同一天同一批正确推推只有一顶帽，其他参赛者各领一次三百盒币',t=>{
 const {a,b,c,at,add,view,send,make,claims,db}=setup(t);
 const players=[a,b,c],profiles=players.map(p=>p.profile());
 add(a);add(b);add(c,'rabbit');
 assert.equal(view().winners,null);at(end);
 const v=view(),w=v.winners[0];assert.ok([1,2].includes(w));
 assert.equal(v.winners.filter(Boolean).length,1);
 const rows=db.prepare(`SELECT b.number FROM teacher_guesses g JOIN teacher_books b USING(period,account)
   WHERE g.choice='bird' ORDER BY g.lot,b.number`).all();
 assert.equal(w,rows[0].number);
 for(const [i,p]of players.entries()){
  const u=view(p),won=u.number===w,before=profiles[i];
  assert.deepEqual(u.winners,v.winners);assert.equal(u.ready,true);
  assert.equal(u.reward,won?'10108':'coins');
  const q=make('claim',p),r=send(q,p);
  assert.equal(r.teacher.ready,false);assert.equal(r.receipt.kept,false);
  assert.deepEqual(r.teacher.receipt,r.receipt);assert.equal(send(q,p).replayed,true);
  assert.equal(p.profile().coins,before.coins+(won?0:300));
  assert.deepEqual(p.profile().inventory.caps,won?[['10108','草莓帽',0,'Infinity']]:[]);
  assert.equal(p.profile().bankCoins,before.bankCoins);
  assert.equal(p.profile().revision,before.revision+1);
  assert.equal(p.profile().revision,r.receipt.revision);
  no(()=>send(make('claim',p),p),'PRIZE');
 }
 assert.equal(claims(),3);
 for(const p of players)assert.deepEqual(view(p).winners,v.winners);
});

test('教师节竞猜 · 连中七天仍只有一顶草莓帽，换期换站领奖不改首期公告',t=>{
 const {a,b,at,add,view,read,send,make,claims,store,filename,actors,now}=setup(t);
 const coins=a.profile().coins;
 for(let i=0;i<7;i++){at(start+i*day);add();add(b,'rabbit');}
 at(end);add(a,'bird',end);add(b,'mayor',end);
 const q=make('claim');a.visit('4',20);no(()=>send(q),'ROOM');
 assert.equal(send(make('claim')).receipt.reward,'10108');
 assert.equal(read().guesses.length,1);assert.equal(read().receipt,null);
 at(end+week);assert.equal(send(make('claim',a,{},end)).receipt.kept,true);
 assert.equal(a.profile().coins,coins);assert.equal(a.profile().inventory.caps.length,1);
 assert.equal(claims(),2);assert.deepEqual(view().winners,Array(7).fill(1));
 store.close();
 const reopened=createStore({now,filename,getLiveActor:id=>actors.get(id)});
 try{
  const v=reopened.teacherTopicAction(a.account,{action:'read',period:start,page:1},a.context).teacher;
  assert.deepEqual(v.winners,Array(7).fill(1));assert.equal(v.receipt.kept,false);
  assert.equal(reopened.getProfile(a.account).inventory.caps.length,1);
 }finally{reopened.close();}
});

test('教师节竞猜 · 原编号、旧背包名称、寄售中的同款都会保留，余额上限和领奖预览同步',t=>{
 const {a,b,at,add,view,make,send,db,now,actors}=setup(t);
 add();add(b,'rabbit');at(end);
 const set=(p,caps,sum)=>db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?,'$.inventory.caps',json(?)) WHERE account=?")
  .run(sum,JSON.stringify(caps),p.account);
 const old=make('claim');
 for(const id of ['10108','caomei']){
  set(a,[[id,'草莓帽',0,'Infinity']],3140);assert.equal(view().kept,true);
  no(()=>send(old),'STALE');
 }
 set(a,[],3140);
 const reserved=createTeacherTopic({db,now,requireProfile:()=>a.profile(),getLiveActor:id=>actors.get(id),
  reserved:(id,k)=>id===a.account&&k==='caomei'});
 assert.equal(reserved.teacherTopicAction(a.account,{action:'read',period:start,page:1},a.context).teacher.kept,true);
 set(a,[['caomei','草莓帽',0,'Infinity']],3140);
 const was=a.profile(),got=send(make('claim'));assert.equal(got.receipt.kept,true);
 assert.deepEqual(a.profile(),was);
 const coins=make('claim',b);
 set(b,[],999999701);no(()=>send(coins,b),'STALE');no(()=>send(make('claim',b),b),'FULL');
 assert.equal(view(b).ready,true);
 set(b,[],999999700);const r=send(make('claim',b),b);
 assert.equal(r.receipt.after,1e9);assert.equal(b.profile().coins,1e9);
});

test('教师节竞猜 · 严格核对场景、站台、答题日、参数、请求与开关',t=>{
 const {a,b,send,view,make,post,store,actors,pause,db}=setup(t);
 const q=post();
 for(const fields of [{day:0},{day:8},{day:'1'},{choice:'teacher'},{choice:'toString'},{choice:[]},
   {lot:0},{winner:true},{title:'啾啾'},{reward:'10108'},{coins:300},{owner:null},{confirmed:false},
   {publish:false},{requestId:'repeat'},{ticket:'000'},{server:0},{period:1.25}])no(()=>send({...q,...fields}),'FORM');
 no(()=>send({...q,server:20}),'ROOM');no(()=>send({...q,owner:b.account}),'ROOM');
 no(()=>send({...q,ticket:'1'.repeat(64)}),'STALE');
 no(()=>send({action:'read',period:start,page:1,answers:[]}), 'FORM');
 no(()=>view(a,start-1),'DATE');no(()=>view(a,start,0),'FORM');
 no(()=>store.teacherTopicAction(a.account,q,{}),'ROOM');
 actors.get(a.account).scene='4';no(()=>send(q),'ROOM');actors.get(a.account).scene='7';
 pause(true);no(()=>send(q),'PAUSE');pause(false);
 db.exec("CREATE TRIGGER stop_guess BEFORE INSERT ON teacher_actions BEGIN SELECT RAISE(ABORT,'停下');END");
 assert.throws(()=>send(q),/停下/);assert.equal(view().number,null);
 db.exec('DROP TRIGGER stop_guess');const good=send(q);assert.equal(good.teacher.number,1);
 pause(true);assert.deepEqual(send(q).receipt,good.receipt);
 no(()=>send({...q,requestId:q.requestId.replaceAll('-','')}),'CONFLICT');
 no(()=>send(make('hide',a,{day:1})),'PAUSE');
});

test('教师节竞猜 HTTP · 并发投稿、期末领奖失败回滚和断线重放都沿用原收据',async t=>{
 const g=setup(t),{a,b,at,make,view,send,claims,pause,db,store,post}=g;
 const req=await activityApi(t,g),route='tuitui/teacher',act=route+'/action';
 assert.equal((await req(null,route)).status,401);
 assert.equal((await req(a,route)).teacher.today,1);
 const guess=post();
 assert.equal((await req(b,act,guess)).status,409);
 assert.equal((await req(a,act,guess,'https://example.org')).status,403);
 const picked=await Promise.all([req(a,act,guess),req(a,act,guess)]);
 assert.deepEqual(picked.map(r=>r.replayed).sort(),[false,true]);
 const wrong=post(b,'mayor');assert.equal((await req(b,act,wrong)).status,200);
 at(end);const hat=make('claim'),coins=make('claim',b);
 assert.equal((await req(a,act,hat)).status,401);
 for(const p of [a,b]){
  const {scene,server}=p.profile();Object.assign(p.context,store.createSession(p.account));p.visit(scene,server);
 }
 const before=[a.profile(),b.profile()];
 db.exec("CREATE TRIGGER stop_teacher BEFORE INSERT ON teacher_actions BEGIN SELECT RAISE(ABORT,'中断');END");
 assert.throws(()=>send(hat),/中断/);assert.throws(()=>send(coins,b),/中断/);
 assert.equal(claims(),0);assert.deepEqual([a.profile(),b.profile()],before);
 db.exec('DROP TRIGGER stop_teacher');
 assert.equal((await req(a,act,{...hat,reward:'10108'})).status,400);
 for(const [p,q]of [[a,hat],[b,coins]]){
  const results=await Promise.all([req(p,act,q),req(p,act,q)]);
  assert.deepEqual(results.map(r=>r.status),[200,200]);assert.deepEqual(results.map(r=>r.replayed).sort(),[false,true]);
  assert.deepEqual(results[0].receipt,results[1].receipt);
  assert.equal(view(p).ready,false);assert.deepEqual(view(p).receipt,results[0].receipt);
 }
 assert.equal(claims(),2);assert.equal(a.profile().coins,before[0].coins);
 assert.equal(b.profile().coins,before[1].coins+300);
 assert.deepEqual(a.profile().inventory.caps,[['10108','草莓帽',0,'Infinity']]);assert.equal(b.profile().inventory.caps.length,0);
 pause(true);assert.equal(send(hat).replayed,true);assert.equal(send(coins,b).replayed,true);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
