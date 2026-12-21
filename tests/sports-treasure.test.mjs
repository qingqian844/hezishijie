import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {SPORTS_WEEK} from '../server/sports-season.mjs';
import counter from './helpers/scene-counter.cjs';

const day=86400000;
const action=(s,fields)=>({revision:s.revision,requestId:randomBytes(16).toString('hex'),...fields});
function step(s){
  assert.equal(s.round.target,undefined);
  const clue=s.round.digs.at(-1);
  const cell=clue?clue.cell+({'↖':-6,'↑':-5,'↗':-4,'←':-1,'→':1,'↙':4,'↓':5,'↘':6})[clue.arrow]:7;
  return action(s,{action:'dig',cell});
}
function setup(t){
 const g=sceneActivity(t),{store,actors,player,db,now,tick}=g;
 const a=player('小屋向导','1'),b=player('小小访客','1');
 const read=(p=a)=>store.getSports(p.account,p.context).sports;
 const join=p=>store.sportsAction(p.account,{action:'join',ticket:read(p).ticket,answers:[3,2,1],requestId:randomUUID()},p.context);
 const enter=p=>{
  p.visit('spiritRoom');actors.get(p.account).owner=p.account;
  store.savePosition(p.account,{server:1,scene:'spiritRoom',visitOwner:p.account});
 };
 join(a);
 for(const p of [a,b]){
  enter(p);store.chooseStarterSpirit(p.account,'dropBaby');
 }
 const week=read().diamonds.now.week;
 const at=when=>tick(week+when-now());
 at(day*2);
 const get=(p=a)=>store.getSpiritTreasure(p.account,p.context);
 const act=(body,p=a)=>store.spiritTreasureAction(p.account,body,p.context);
 const start=(p=a)=>{
   const state=get(p);
   return act(action(state,{action:'start',instanceId:state.pets[0].instanceId}),p);
 };
 const solve=(s,p=a)=>{
   while(!s.round.done)s=act(step(s),p);
   return s;
 };
 const count=(p=a)=>store.getSpirits(p.account).spirits.medicines.find(m=>m.id==='leaf')?.count??0;
 const score=()=>read().diamonds.now.matches.find(m=>m.id==='treasure').me;
 const rows=()=>db.prepare('SELECT * FROM sports_diamonds').all();
 return {...g,a,b,enter,read,join,week,at,get,act,start,solve,count,score,rows};
}

test('寻宝之旅 · 实得第一瓶青草露才记 20 颗，逐格并发、重新读档、重玩和下周重试均不重复',async t=>{
 const g=setup(t),{a,week,read,act,get,score,count,rows,tick,solve,start}=g;
 const before=read(),req=await activityApi(t,g),post=body=>req(a,'spirits/treasure/action',body);
 assert.equal(before.diamonds.current,'treasure');assert.ok(get().sportsTreasure);
 let s=start(),cmd;
 assert.equal(count(),0);assert.equal(score().points,0);
 for(const bogus of [{sports:{amount:200}},{prize:'egg'},{award:true},{target:0},{week}])
  assert.equal((await post({...step(s),...bogus})).status,400);
 while(!s.round.done){
   assert.equal(rows().length,0);assert.equal(count(),0);
   cmd=step(s);
   const res=await Promise.all([post(cmd),post(cmd),post(cmd)]);
   assert.ok(res.every(x=>x.status===200));
   assert.equal(res.filter(x=>!x.replayed).length,1);
   for(const x of res)assert.deepEqual(x.round,res[0].round);
   s=res[0];
 }
 const expected={itemId:'60014',kind:'treasure',week,source:s.round.id,amount:20,total:20,plays:1};
 assert.deepEqual(s.round.sports,expected);assert.deepEqual(score(),{points:20,rank:1,plays:1});
 assert.equal(rows().length,1);assert.equal(count(),1);
 assert.deepEqual(get().round,s.round);
 assert.throws(()=>act({...cmd,cell:(cmd.cell+1)%20}),{code:'TREASURE_ID'});
 for(const key of ['season','happy','unity','prizes'])assert.deepEqual(read()[key],before[key]);
 const reload=createStore({filename:g.filename,now:g.now,getLiveActor:k=>g.actors.get(k)});
 try{
  assert.deepEqual(reload.getSpiritTreasure(a.account,a.context).round,s.round);
  assert.deepEqual(reload.spiritTreasureAction(a.account,cmd,a.context).round,s.round);
 }finally{reload.close();}
 tick(SPORTS_WEEK);
 assert.deepEqual(act(cmd).round,s.round);assert.equal(score().points,0);
 assert.equal(read().diamonds.last.matches.find(m=>m.id==='treasure').me.points,20);
 assert.equal(solve(start()).round.sports.total,20);
 assert.equal(solve(start()).round.sports,undefined);assert.equal(count(),2);
});

test('寻宝之旅 · 以入包时间判定北京时间周末、每日首奖和跨期，未报名旧单不补发',t=>{
 const {a,b,get,read,at,join,enter,act,score,rows,count,solve,start}=setup(t);
 assert.ok(!get(b).sportsTreasure);
 assert.equal(solve(start(b),b).round.sports,undefined);assert.equal(count(b),1);
 b.visit('1');join(b);enter(b);
 assert.ok(get(b).sportsTreasure);assert.ok(!get(b).canEarn);
 assert.equal(solve(start(b),b).round.sports,undefined);assert.equal(rows().length,0);
 at(3*day-1);
 const win=solve(start());
 assert.equal(win.round.sports.amount,20);assert.equal(count(),1);
 a.mission('1014',2);
 const again=solve(start());
 assert.ok(again.round.advanced);assert.ok(!again.round.sports);assert.equal(count(),1);
 assert.equal(a.progress().status,'ready');
 const paused=start();at(3*day);
 assert.equal(solve(paused).round.sports.total,40);assert.equal(count(),2);
 assert.deepEqual(score(),{points:40,rank:1,plays:2});
 const sunday=start();at(4*day);
 assert.ok(!get().sportsTreasure);
 const monday=solve(sunday);
 assert.ok(monday.round.award);assert.ok(!monday.round.sports);assert.equal(count(),3);
 assert.equal(score().points,40);assert.equal(read(b).diamonds.now.matches[1].me.points,0);
});

test('寻宝之旅 · 无效会话、跨站、访客或精灵忙碌无法移动，药品、任务、地图与分数原子写入',t=>{
 const {store,a,b,db,actors,get,act,start,solve,count,rows}=setup(t);
 a.mission('1014',2);
 const original=start(),command=step(original),live=actors.get(a.account);
 for(const patch of [{scene:'home'},{owner:b.account},{teamId:7},{sessionId:'old'},{server:2},{spiritInteraction:true}]){
   actors.set(a.account,{...live,...patch});
   assert.throws(()=>act(command),e=>e.status===409);
 }
 actors.set(a.account,live);
 assert.deepEqual(get().round,original.round);assert.equal(get(b).round,null);
 assert.throws(()=>store.getSpiritTreasure(a.account,b.context),{code:'TREASURE_SCENE'});
 for(const table of ['sports_diamonds','mission_receipts','spirit_treasure']){
  db.exec("CREATE TRIGGER no_score BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(ABORT,'no reward'); END;");
  // For the final table, reach the winning square with the last good revision.
  assert.throws(()=>solve(get()),/no reward/);
  assert.ok(!get().round.done);assert.equal(count(),0);assert.equal(rows().length,0);
  assert.equal(a.progress().step,3);db.exec('DROP TRIGGER no_score');
 }
 const r=solve(get()).round;assert.ok(r.advanced&&r.sports&&r.award);
 assert.equal(count(),1);assert.equal(rows().length,1);assert.equal(get(b).round,null);
});

test('寻宝之旅 · 精灵小屋奖杯按服务器日期进入分榜，只打开地图不代挖',async t=>{
 const {a,store,at}=setup(t);
 for(const [when,label,to] of [[day*2,'去精灵寻宝','treasure'],[SPORTS_WEEK,'去小屋拜访好友','friendship']]){
   at(when);
   const ui=counter('sports','spiritRoom','#spiritRoom',{},a.profile());
   await ui.reply(store.getSports(a.account,a.context));
   ui.btn(label).click();assert.equal(ui.messages.at(-1).destination,to);assert.equal(ui.requests.length,1);
 }
});
