import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {activityApi,sceneActivity} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {GARAGE_MODES,garageXpForLevel} from '../server/garage-catalog.mjs';
import {SPORTS_WEEK} from '../server/sports-season.mjs';
import garageClient from './helpers/garage-client-harness.cjs';
import counter from './helpers/scene-counter.cjs';

function setup(t){
 const g=sceneActivity(t),{store,player,actors,db}=g;
 const a=player('练车学徒','1'),b=player('蓝莓队友','1');
 const read=(p=a)=>store.getSports(p.account,p.context).sports;
 const join=p=>store.sportsAction(p.account,{action:'join',answers:[3,2,1],ticket:read(p).ticket,requestId:randomUUID()},p.context);
 const enter=(p,host=p)=>{
  p.visit('garage');actors.get(p.account).owner=host.account;
  store.savePosition(p.account,{scene:'garage',server:1,visitOwner:host.account});
 };
 const state=(p=a,host=p)=>store.getGarage(p.account,host.account).garage;
 const send=(body,p=a)=>store.garageAction(p.account,body,p.context);
 join(a);enter(a);enter(b);
 for(const p of [a,b])send({action:'claimStarter'},p);
 const begin=(mode='basic',p=a,extra={})=>send({action:'train',instanceId:state(p).cars[0].instanceId,mode,...extra},p).training;
 const finish=(task,quick=false)=>({action:quick?'quickFinish':'finishTraining',trainingId:task.trainingId});
 const score=()=>read().diamonds.now.matches[0].me;
 const snapshot=()=>['users','garage_state','garage_training_results','sports_diamonds'].map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
 return {...g,a,b,read,enter,state,send,begin,finish,score,snapshot};
}

test('勤学苦练 · 实领小车经验才给钻石，同单并发、重启和次周重读不再发放',async t=>{
 const g=setup(t),{a,begin,finish,tick,score,snapshot,state,read,send}=g;
 const req=await activityApi(t,g),post=body=>req(a,'garage/action',body);
 const old=read(),task=begin(),cmd=finish(task),before=snapshot();
 assert.equal(old.diamonds.current,'training');assert.equal(old.diamonds.itemId,'60014');
 for(const patch of [{sports:{}},{week:0},{xp:999},{quick:true},{source:task.trainingId}])
  assert.equal((await post({...cmd,...patch})).status,400);
 tick(59999);assert.equal((await post(cmd)).code,'GARAGE_TRAINING_NOT_READY');
 assert.deepEqual(snapshot(),before);assert.equal(score().points,0);tick(1);
 const results=await Promise.all([post(cmd),post(cmd),post(cmd)]);
 assert.ok(results.every(r=>r.status===200));assert.equal(results.filter(r=>!r.replayed).length,1);
 const {training,garage}=results[0];
 assert.equal(garage.xp,10);assert.equal(garage.cars[0].xp,20);assert.equal(garage.wrenches,15);
 assert.deepEqual(training.sports,{week:old.diamonds.now.week,itemId:'60014',kind:'training',amount:200,total:200,plays:1,source:task.trainingId});
 assert.deepEqual(training,garage.trainingResult);assert.deepEqual((await req(a,'garage')).garage.trainingResult,training);
 assert.equal((await post(finish(task,true))).code,'GARAGE_TRAINING_CONFLICT');
 assert.deepEqual(score(),{points:200,rank:1,plays:1});
 for(const key of ['happy','unity','season'])assert.deepEqual(read()[key].now,old[key].now);
 const another=begin();assert.deepEqual(send(cmd).training,training);
 assert.equal(state().training.trainingId,another.trainingId);tick(60000);
 assert.equal(send(finish(another)).training.sports.total,400);
 const reboot=createStore({filename:g.filename,now:g.now,getLiveActor:account=>g.actors.get(account)});
 try{
  const replay=reboot.garageAction(a.account,cmd,a.context);
  assert.deepEqual(replay.training,training);assert.equal(replay.garage.trainingResult.trainingId,another.trainingId);
  assert.equal(replay.garage.cars[0].xp,40);assert.equal(replay.garage.xp,20);
 }finally{reboot.close();}
 tick(SPORTS_WEEK);assert.equal(state().trainingResult,undefined);
 assert.deepEqual(send(cmd).training,training);assert.equal(score().points,0);
 assert.equal(read().diamonds.last.matches[0].me.points,400);
});

test('勤学苦练 · 六档按真实车经验计分，快速完成仅扣一次蛋晶，到时不扣',t=>{
 for(const m of GARAGE_MODES){
  const {db,a,send,begin,tick,finish,state,score}=setup(t);
  db.prepare("UPDATE garage_state SET data=json_set(data,'$.xp',?,'$.wrenches',300) WHERE account=?").run(garageXpForLevel(25),a.account);
  const task=begin(m.id);assert.equal(task.readyAt-task.startedAt,m.durationMs);
  const cmd=finish(task,true);
  assert.throws(()=>send(cmd),{code:'GARAGE_CRYSTALS_REQUIRED'});
  send({action:'buySupply',kind:'eggCrystals',quantity:1});
  const done=send(cmd);assert.equal(done.training.crystalsUsed,1);
  assert.equal(done.training.sports.amount,m.xp*10);assert.equal(send(cmd).replayed,true);
  assert.equal(state().eggCrystals,0);
  const next=begin(m.id);tick(m.durationMs);
  assert.equal(send(finish(next,true)).training.crystalsUsed,0);assert.equal(score().points,m.xp*20);
  assert.equal(state().cars[0].xp,m.xp*2);
 }
});

test('勤学苦练 · 本人实时车库与报名条件，访客看不到积分，找回自己的原单不改变其他玩家',t=>{
 const {a,b,store,actors,enter,send,begin,finish,score,state,tick,snapshot}=setup(t);
 const task=begin('basic',a,{lesson:true}),cmd=finish(task),old=actors.get(a.account);
 assert.equal(state().wrenches,30);tick(60000);const before=snapshot();
 for(const patch of [{owner:b.account},{server:2},{teamId:3},{scene:'farm'},{sessionId:'old'}]){
  actors.set(a.account,{...old,...patch});assert.throws(()=>send(cmd),{code:'GARAGE_TRAINING_ROOM'});
  assert.deepEqual(snapshot(),before);
 }
 actors.set(a.account,old);
 store.respondFriend(a.account,store.requestFriend(b.account,a.account).request.id,'accept');
 enter(a,b);assert.throws(()=>send(cmd),{code:'GARAGE_TRAINING_ROOM'});
 enter(a);assert.equal(send(cmd).training.sports.amount,200);
 enter(b,a);assert.equal(state(b,a).trainingResult,undefined);
 enter(b);assert.throws(()=>send(cmd,b),{code:'GARAGE_TRAINING_NOT_FOUND'});
 const normal=begin('basic',b);tick(60000);
 assert.equal(send(finish(normal),b).training.sports,undefined);
 assert.equal(score().points,200);
});

test('勤学苦练 · 以实际到账时间归周，旧赛段不补发，车库教学奖励不二次得钻',t=>{
 const {read,send,tick,now,score,begin,finish}=setup(t);
 const week=read().diamonds.now.week;
 const first=begin('basic',undefined,{lesson:true});
 tick(week+2*86400000-1-now());assert.equal(send(finish(first)).training.sports.amount,200);
 send({action:'claimTrainingLesson'});assert.equal(score().points,200);
 const second=begin();tick(60000);assert.equal(send(finish(second)).training.sports,undefined);
 assert.equal(score().points,200);
 const next=begin();tick(week+SPORTS_WEEK-now());assert.equal(send(finish(next)).training.sports.week,week+SPORTS_WEEK);
 assert.equal(score().points,200);assert.equal(read().diamonds.last.matches[0].me.points,200);
});

test('勤学苦练 · 收据、分榜或存档失败不扣蛋晶不加经验，恢复后可用原训练重试',t=>{
 for(const [table,op] of [['sports_diamonds','INSERT'],['garage_training_results','INSERT'],['garage_state','UPDATE']]){
  const {send,begin,finish,score,snapshot,db}=setup(t);
  send({action:'buySupply',kind:'eggCrystals',quantity:1});
  const cmd=finish(begin(),true),before=snapshot();
  db.exec("CREATE TRIGGER stop_training BEFORE "+op+" ON "+table+" BEGIN SELECT RAISE(ABORT,'test training'); END");
  assert.throws(()=>send(cmd),/test training/);assert.deepEqual(snapshot(),before);
  db.exec('DROP TRIGGER stop_training');
  assert.equal(send(cmd).training.crystalsUsed,1);assert.equal(send(cmd).replayed,true);assert.equal(score().plays,1);
 }
});

test('勤学苦练 · 车库的奖杯按服务器赛段显示训练、挑战赛或好友研发，不自动开始训练',async t=>{
 const {store,a,tick}=setup(t);
 for(const [label,button,to] of [['第四季','去车库训练','training'],['第一季','去小车挑战赛','race'],['第二季','打开唛唛选好友','research']]){
  const ui=counter('sports','garage','#garage',{},a.profile());
  await ui.reply(store.getSports(a.account,a.context));
  ui.btn(button).click();assert.equal(ui.messages.at(-1).destination,to,label);
  assert.equal(ui.requests.length,1);tick(2*86400000);
 }
});

test('勤学苦练 · 客户端只展示本人收据，丢失或不符可重读，旧车库回包不再弹出',async t=>{
 for(const mode of ['valid','source','wrongXP','late','offline']){
  const {a,store,send,now,tick,score}=setup(t);
  let alter=true;
  const e=garageClient.createGarageHarness({profile:a.profile(),now,advance:tick,
   request:(_,options)=>{
    if(!options.method)return store.getGarage(a.account);
    const r=send(options.body);
    if(alter&&options.body.action==='finishTraining'){
     alter=false;
     if(mode==='source')r.training.sports.source='wrong';
     if(mode==='wrongXP')r.training.sports.amount=100;
     if(mode==='offline')throw Error('连接中断');
    }
    return r;
   }});
  e.api.openModes();await garageClient.settle();e.button('训练').click();
  await garageClient.settle();e.advance(60000);
  if(mode==='late')e.defer(true);
  e.button('训练完成，返回车库').click();
  if(mode==='late'){e.api.sceneChanged();e.requests.at(-1).resolve();e.defer(false);}
  await garageClient.settle();
  assert.equal(score().points,200);
  if(mode==='valid')assert.match(e.get('.garage-training-receipt').textContent,/友谊之钻 \+200/);
  else{
   assert.equal(e.get('.garage-training-receipt'),null);
   if(mode==='late')assert.equal(e.api.visible,false);
   else assert.ok(e.errors.length);
  }
  e.api.open();await garageClient.settle();
  assert.match(e.get('.garage-training-receipt').textContent,/小车经验 \+20 · 友谊之钻 \+200/);
  assert.equal(score().plays,1);e.api.close();
 }
});
