import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const room='meditationRoom';
function fixture(t,options={}){
 const x=sceneActivity(t,options),{store,db,tick}=x;
 const player=name=>{
  const p=x.player(name,'midao');
  store.yinweiMissionAction(p.account,{action:'guard',missionId:1});
  store.kuntaAction(p.account,{action:'enroll',requestId:randomUUID(),expectedRevision:0},p.context);
  p.visit(room);
  return p;
 };
 const p=player('青禾'),a=p.account;
 const view=(who=p)=>store.getDojoTasks(who.account,who.context);
 const self=()=>store.getKunta(a).kunta;
 const command=(stage,claim=false)=>({action:claim?'claimDojoTask':'startDojoTask',stage,owner:a,requestId:randomUUID(),
  confirmed:true,server:p.profile().server,scene:room,expectedRevision:self().revision});
 const post=b=>store.kuntaAction(a,b,p.context);
 const act=b=>post({requestId:randomUUID(),...b});
 const current=(action,more={})=>act({action,...more,expectedRevision:self().revision});
 const take=n=>post(command(n)),grant=n=>post(command(n,true));
 const list=()=>view().steps.map(s=>s.status);
 const count=kind=>db.prepare('SELECT count(*) n FROM kunta_events WHERE account=? AND source_kind=?').get(a,'dojo-task-'+kind).n;
 function fight(tower=false){
  if(tower)p.visit('tower1F',p.profile().server);
  const key=tower?'tower':'practice',extra=tower?{targetId:1000}:{};
  let b=current(tower?'startTower':'startPractice',extra).kunta[key],cmd;
  for(let i=0;i<60&&b.status==='active';i++){
   tick(550);
   cmd={action:tower?'towerTurn':'turn',requestId:randomUUID(),turn:b.turn,battleId:b.id,move:'attack',...extra};
   b=post(cmd).kunta[key];
  }
  assert.equal(b.status,'won');
  if(tower)p.visit(room,p.profile().server);
  return cmd;
 }
 return {...x,unregistered:x.player,player,p,a,view,self,command,post,act,current,take,grant,list,count,fight};
}
test('道场卷轴 · 一次修炼、一场塔战和一次收取各核对自己的原记录，离开与旧回放无效',t=>{
 const {store,a,p,view,self,post,act,current,take,grant,list,count,fight,tick,command}=fixture(t);
 const missions=()=>store.getYinweiMissions(a).yinweiMissions.activeId;
 const base=missions(),early=fight(),oldTower=fight(true);
 assert.deepEqual(list(),['available','locked','locked']);
 assert.throws(()=>take(2),{code:'DOJO_TASK_LOCKED'});
 assert.throws(()=>grant(1),{code:'DOJO_TASK_GOAL'});
 const start=command(1),r=post(start);assert.equal(r.taskReceipt.added,0);
 assert.equal(r.taskReceipt.before,r.taskReceipt.after);assert.equal(r.taskReceipt.at,view().steps[0].started);
 assert.equal(post(start).replayed,true);assert.equal(count('start'),1);
 assert.throws(()=>take(1),{code:'DOJO_TASK_TAKEN'});
 assert.equal(post(early).replayed,true);assert.equal(count('goal'),0);
 const b=current('startPractice').kunta.practice;
 assert.throws(()=>grant(1),{code:'KUNTA_BUSY'});act({action:'abandon',battleId:b.id});
 assert.equal(list()[0],'active');
 fight(true);assert.equal(list()[0],'active');
 const win=fight();assert.equal(list()[0],'ready');
 assert.throws(()=>take(2),{code:'DOJO_TASK_LOCKED'});
 const first=command(1,true),before=self().secretOrders,paid=post(first);
 assert.equal(paid.taskReceipt.added,1);assert.equal(view().orders,before+1);
 assert.throws(()=>grant(1),{code:'DOJO_TASK_PAID'});
 take(2);assert.equal(post(oldTower).replayed,true);
 assert.equal(post(win).replayed,true);fight();assert.equal(count('goal'),1);
 p.visit(room,20);
 const latest=fight(true);
 assert.deepEqual(list(),['claimed','ready','locked']);
 assert.equal(post(latest).replayed,true);assert.equal(count('goal'),2);
 assert.equal(grant(2).taskReceipt.added,2);take(3);
 const id=current('startTraining',{courseId:1}).kunta.dojo.active.id;
 assert.equal(list()[2],'active');tick(3599999);
 assert.throws(()=>current('claimTraining',{trainingId:id}),{code:'KUNTA_TRAINING_EARLY'});
 assert.throws(()=>grant(3),{code:'DOJO_TASK_GOAL'});
 tick(1);const collect={action:'claimTraining',trainingId:id,requestId:randomUUID(),expectedRevision:self().revision};
 const wallet=p.profile().coins;
 post(collect);assert.equal(post(collect).replayed,true);assert.equal(list()[2],'ready');
 assert.equal(p.profile().coins,wallet+120);
 const prev=self();assert.equal(grant(3).taskReceipt.added,3);
 assert.equal(self().secretOrders,prev.secretOrders+3);assert.equal(self().totalXp,prev.totalXp);
 assert.deepEqual(list(),['claimed','claimed','claimed']);
 for(const k of ['start','goal','claim'])assert.equal(count(k),3);
 assert.equal(missions(),base);
 assert.throws(()=>post(first),{code:'DOJO_TASK_ROOM'});
 p.visit(room);const after=view(),again=post(first);
 assert.equal(again.replayed,true);assert.deepEqual(again.tasks,after);assert.deepEqual(again.taskReceipt,paid.taskReceipt);
 assert.equal(count('claim'),3);assert.equal(p.profile().coins,wallet+120);
});
test('道场卷轴 · 错房间、失去在线身份、拜访和错误关卡不能读写，冲突不消耗收据',t=>{
 const {view,self,player,a,store,p,actors,post,command,count,take}=fixture(t),other=player('溪石');
 const before=view(),body=command(1),live=actors.get(a);
 for(const patch of [{owner:other.account},{server:20}])assert.throws(()=>post({...body,...patch}),{code:'DOJO_TASK_ROOM'});
 for(const patch of [{stage:0},{stage:4},{stage:'1'},{stage:1.5},{scene:'1'},{confirmed:1},{confirmed:false}]){
  assert.throws(()=>post({...body,...patch}),{code:'DOJO_TASK_INPUT'});
 }
 for(const patch of [{orders:100},{goal:1},{xp:10},{status:'claimed'}])assert.throws(()=>post({...body,...patch}),{code:'KUNTA_FIELDS'});
 assert.throws(()=>store.getDojoTasks(a,other.context),{code:'DOJO_TASK_ROOM'});
 for(const patch of [{owner:other.account},{teamId:20},{scene:'1'},{server:20},{sessionId:'ended'}]){
  actors.set(a,{...live,...patch});
  assert.throws(()=>view(),{code:'DOJO_TASK_ROOM'});assert.throws(()=>post(body),{code:'DOJO_TASK_ROOM'});
 }
 actors.set(a,live);assert.deepEqual(view(),before);
 p.visit('1');assert.throws(()=>view(),{code:'DOJO_TASK_ROOM'});
 p.visit(room);post(body);const rev=self().revision;
 assert.throws(()=>post({...body,stage:2}),{code:'KUNTA_REQUEST_CONFLICT'});
 assert.throws(()=>post({...body,requestId:randomUUID()}),{code:'KUNTA_REVISION'});
 assert.equal(count('start'),1);assert.equal(view(other).steps[0].status,'available');
 assert.equal(self().revision,rev);assert.throws(()=>take(3),{code:'DOJO_TASK_LOCKED'});
});
test('道场卷轴 · 写入失败同时退回过关、密令和收据，暂停写入仍能核对原单',t=>{
 let pause=false;
 const {take,db,post,view,command,fight,tick,count,self}=fixture(t,{isDeploymentDraining:()=>pause});
 const fail=k=>db.exec(`CREATE TRIGGER blocked BEFORE INSERT ON kunta_events
   WHEN NEW.source_kind='dojo-task-${k}' BEGIN SELECT RAISE(ABORT,'test stop'); END;`);
 const allow=()=>db.exec('DROP TRIGGER blocked');
 fail('start');assert.throws(()=>take(1),/test stop/);assert.equal(view().steps[0].status,'available');
 allow();const first=command(1);post(first);
 fail('goal');assert.throws(()=>fight(),/test stop/);
 assert.equal(view().steps[0].status,'active');assert.equal(count('goal'),0);
 allow();const b=self().practice;assert.equal(b.status,'active');tick(500);
 post({action:'turn',requestId:randomUUID(),turn:b.turn,battleId:b.id,move:'attack'});
 const claim=command(1,true),orig=view();
 db.exec("CREATE TRIGGER blocked BEFORE INSERT ON kunta_actions BEGIN SELECT RAISE(ABORT,'test stop'); END;");
 assert.throws(()=>post(claim),/test stop/);assert.deepEqual(view(),orig);assert.equal(count('claim'),0);
 allow();pause=true;assert.throws(()=>post(claim),{code:'DOJO_TASK_WAIT'});
 assert.ok(post(first).replayed);assert.deepEqual(view(),orig);
 pause=false;const paid=post(claim);assert.equal(paid.tasks.orders,orig.orders+1);
 pause=true;assert.ok(post(claim).replayed);assert.equal(count('claim'),1);
});
test('道场卷轴 HTTP · 未入门只能看，两个窗口同时领奖也只有一次到账',async t=>{
 const x=fixture(t),{p,player,command,fight,view,count}=x,req=await activityApi(t,x);
 const visitor=x.unregistered('米朵',room);
 const path='kunta/tasks',act=(body,q=p)=>req(q,'kunta/action',body);
 assert.equal((await req(null,path)).status,401);
 assert.equal((await req(p,path+'?stage=2')).status,400);
 const locked=await req(visitor,path);assert.equal(locked.enrolled,false);assert.ok(locked.steps.every(s=>s.status==='locked'));
 assert.equal((await act({...command(1),owner:visitor.account,expectedRevision:0},visitor)).status,409);
 const other=player('杏核'),cmd=command(1);
 assert.equal((await act(cmd,other)).status,409);assert.equal((await act(cmd)).status,200);
 fight();const claim=command(1,true),orders=view().orders,results=await Promise.all([act(claim),act(claim),act(command(1,true))]);
 assert.equal(results.filter(r=>r.status===200&&!r.replayed).length,1);
 assert.equal(count('claim'),1);assert.equal(view().orders,orders+1);
 const after=await req(p,path);assert.equal(after.steps[0].status,'claimed');assert.ok(!('profile'in after));
 assert.ok(!JSON.stringify(await req(other,path)).includes(p.account));
});
