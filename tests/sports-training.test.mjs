import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {activityApi,sceneActivity} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {GARAGE_INCIDENTS,trainingIncident,GARAGE_MODES,garageXpForLevel} from '../server/garage-catalog.mjs';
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
  using entry=setup(t);
  const {db,a,send,begin,tick,finish,state,score}=entry;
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
  using entry=setup(t);
  const {send,begin,finish,score,snapshot,db}=entry;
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
  using entry=setup(t);
  const {a,store,send,now,tick,score}=entry;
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

function multiple(t,count=2){
 const g=setup(t),{a,db,send}=g;
 const data=JSON.parse(db.prepare('SELECT data FROM garage_state WHERE account=?').get(a.account).data);
 for(let i=1;i<count;i++)data.cars.push({id:'41000004',name:'鸭梨车',instanceId:'pear-'+i,xp:0});
 data.xp=garageXpForLevel(6);
 db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify(data),a.account);
 return {...g,train:(instanceId,mode='basic')=>send({action:'train',instanceId,mode}).training};
}

test('多车训练 · 同时开工、刷新重进、反序领取和旧单重放，经验和分榜各归其车',async t=>{
 const g=multiple(t),{a,store,state,send,begin,finish,score,tick,train}=g;
 const req=await activityApi(t,g),post=body=>req(a,'garage/action',body);
 send({action:'buySupply',kind:'wrenches',quantity:5});
 const first=begin('corner');tick(1000);
 const results=await Promise.all([1,2].map(()=>post({action:'train',mode:'basic',instanceId:'pear-1'})));
 assert.equal(results.filter(r=>r.status===200).length,1);assert.equal(results.find(r=>r.status!==200).code,'GARAGE_TRAINING_ACTIVE');
 const last=results.find(r=>r.status===200).training;
 assert.equal(state().training.trainingId,first.trainingId);
 assert.deepEqual(state().trainingList.map(r=>r.trainingId),[first.trainingId,last.trainingId]);
 assert.equal(state().energy,4950);assert.equal(state().wrenches,0);
 assert.throws(()=>train(first.instanceId),{code:'GARAGE_TRAINING_ACTIVE'});
 assert.throws(()=>send({action:'startRace',instanceId:first.instanceId,mode:'solo'}),{code:'GARAGE_TRAINING_ACTIVE'});
 const reopened=createStore({filename:g.filename,now:g.now});
 try{assert.deepEqual(reopened.getGarage(a.account).garage.trainingList,state().trainingList);}finally{reopened.close();}
 tick(59999);assert.throws(()=>send(finish(last)),{code:'GARAGE_TRAINING_NOT_READY'});
 tick();assert.equal(send(finish(last)).training.xp,20);assert.equal(send(finish(last)).replayed,true);
 assert.deepEqual(state().cars.map(c=>c.xp),[0,20]);assert.equal(state().trainingList,undefined);
 assert.equal(state().training.trainingId,first.trainingId);assert.equal(score().points,200);
 tick(59000);assert.equal(send(finish(first)).training.xp,45);
 assert.equal(send(finish(first)).replayed,true);assert.equal(state().training,null);
 assert.deepEqual(state().cars.map(c=>c.xp),[45,20]);assert.equal(score().points,650);
 assert.equal(state().xp,garageXpForLevel(6)+20);assert.equal(score().plays,2);
});

test('多车训练 · 旧单保留，三车首车结算提升下一项，失败回滚、蛋晶不串车',t=>{
 const {a,send,state,snapshot,begin,finish,train,score,db,tick}=multiple(t,3);
 const first=begin('basic',a,{lesson:true});
 assert.equal(state().trainingList,undefined);assert.equal(state().wrenches,30);
 const middle=train('pear-1'),last=train('pear-2');
 assert.equal(state().trainingList.length,3);
 assert.throws(()=>send(finish(first,true)),{code:'GARAGE_CRYSTALS_REQUIRED'});
 send({action:'buySupply',kind:'eggCrystals',quantity:1});
 db.exec("CREATE TRIGGER stop_pair_training BEFORE INSERT ON garage_training_results BEGIN SELECT RAISE(ABORT,'test parallel'); END");
 const before=snapshot();assert.throws(()=>send(finish(first,true)),/test parallel/);assert.deepEqual(snapshot(),before);
 db.exec('DROP TRIGGER stop_pair_training');
 assert.equal(send(finish(first,true)).training.crystalsUsed,1);
 assert.equal(state().training.trainingId,middle.trainingId);
 assert.equal(state().trainingList.length,2);assert.deepEqual(state().cars.map(c=>c.xp),[20,0,0]);
 tick(60000);
 send(finish(middle));assert.equal(state().training.trainingId,last.trainingId);
 send(finish(last));assert.equal(state().training,null);assert.equal(state().trainingList,undefined);
 assert.equal(state().eggCrystals,0);assert.equal(score().points,600);
});

test('多车训练 · 参观只读、不同站台与退场，不能代训或冒领',t=>{
 const {a,b,actors,state,store,train,send,begin,finish,enter,tick}=multiple(t);
 const first=begin();
 store.respondFriend(a.account,store.requestFriend(b.account,a.account).request.id,'accept');
 enter(a,b);assert.throws(()=>train('pear-1'),{code:'GARAGE_TRAINING_ROOM'});
 enter(a);actors.get(a.account).server=2;
 assert.throws(()=>train('pear-1'),{code:'GARAGE_TRAINING_ROOM'});
 enter(a);const next=train('pear-1');enter(b,a);
 assert.equal(state(b,a).trainingList,undefined);
 assert.throws(()=>send({action:'train',mode:'basic',instanceId:state(b,a).cars[0].instanceId},b),{code:'GARAGE_CAR_NOT_OWNED'});
 tick(60000);actors.get(a.account).sessionId='expired';
 assert.throws(()=>send(finish(first)),{code:'GARAGE_TRAINING_ROOM'});
 assert.equal(state().trainingList[1].trainingId,next.trainingId);
});

test('多车训练 · 浏览车库和切换训练不消耗，左侧选车的个人倒计时与领取互不影响',async t=>{
 const {a,state,store,send,now,tick,score}=multiple(t,3);
 send({action:'buySupply',kind:'wrenches',quantity:5});
 const writes=[];
 const e=garageClient.createGarageHarness({profile:a.profile(),now,advance:tick,request:(_,options)=>{
  if(!options.method)return store.getGarage(a.account);
  writes.push(options.body);return send(options.body);
 }});
 e.context.BoxScenes={current:'garage'};
 e.api.openModes();await garageClient.settle();
 e.button('下一辆').click();assert.match(e.get('.garage-training-candidates').textContent,/2 号/);
 const modes=()=>[...e.get('.garage-growth-training-drawer').querySelectorAll('button')];
 assert.equal(writes.length,0);
 modes()[1].click();await garageClient.settle();
 assert.equal(state().training.instanceId,'pear-1');
 e.button('再训一辆').click();await garageClient.settle();
 assert.match(e.get('.garage-training-candidates').textContent,/1 号/);
 e.button('下一辆').click();assert.match(e.get('.garage-training-candidates').textContent,/3 号/);
 modes()[0].click();await garageClient.settle();
 assert.equal(writes.length,2);
 const rows=()=>[...e.get('.garage-training-list').querySelectorAll('.garage-training-row')];
 assert.equal(rows().length,2);e.advance(60000);
 assert.match(rows()[1].textContent,/可领取/);assert.match(rows()[0].textContent,/1:00/);
 rows()[0].click();assert.ok(e.button('训练完成，返回车库').disabled);
 rows()[1].click();assert.equal(e.button('训练完成，返回车库').disabled,false);
 e.button('训练完成，返回车库').click();await garageClient.settle();
 assert.equal(writes.length,3);
 assert.deepEqual(state().cars.map(c=>c.xp),[0,0,20]);
 assert.equal(score().points,200);
 e.button('继续训练').click();e.advance(60000);
 e.button('训练完成，返回车库').click();await garageClient.settle();
 assert.deepEqual(state().cars.map(c=>c.xp),[0,45,20]);
 assert.equal(score().points,650);
 e.api.close();
});

test('多车训练 · 不展示错误车辆的训练成功收据，重新读取以服务端实车为准',async t=>{
 const {a,send,store,state,now,tick}=multiple(t);
 const e=garageClient.createGarageHarness({profile:a.profile(),now,advance:tick,request:(_,options)=>{
  if(!options.method)return store.getGarage(a.account);
  const r=send(options.body);if(options.body.action==='finishTraining')r.training.instanceId='pear-1';return r;
 }});
 e.api.openModes();await garageClient.settle();e.button('训练').click();await garageClient.settle();
 e.advance(60000);e.button('训练完成，返回车库').click();await garageClient.settle();
 assert.match(e.errors.at(-1).message,/回执/);assert.equal(e.get('.garage-growth-xp-float'),null);
 e.api.open();await garageClient.settle();assert.equal(e.api.state.training,null);
 assert.deepEqual(state().cars.map(c=>c.xp),[20,0]);
});

test('突发事件 · 五个倍率和取整只作用在小车经验上',()=>{
 for(const [index,[name,tenths,xps]] of [
  ['情绪高昂',25,[50,112,175,250,325,450]],
  ['交通事故',7,[14,31,49,70,91,126]],
  ['交通管制',8,[16,36,56,80,104,144]],
  ['道路通畅',15,[30,67,105,150,195,270]],
  ['充满活力',20,[40,90,140,200,260,360]]
 ].entries()){
  for(const [i,mode] of GARAGE_MODES.entries()){
   const draw=(lo,hi)=>{assert.equal(lo,0);assert.equal(hi,5);return index;};
   const r=trainingIncident(mode.xp,draw);
   assert.deepEqual(r.incident,{name,tenths,baseXp:mode.xp,id:GARAGE_INCIDENTS[index].id});
   assert.equal(r.xp,xps[i]);
  }
 }
});

test('突发事件 · 本人实时开训，教学、伪造、代训与提前领取不消耗，三次并发只结算一次',async t=>{
 const g=setup(t),{a,b,actors,begin,enter,state,send,tick,snapshot,store,finish,score}=g;
 const req=await activityApi(t,g),post=body=>req(a,'garage/action',body);
 const start={action:'train',mode:'basic',instanceId:state().cars[0].instanceId,incident:true};
 const before=snapshot();
 for(const patch of [{incident:false},{incident:'cheer'},{incident:1},{lesson:true},{xp:250},{baseXp:80},{tenths:25}])
  assert.equal((await post({...start,...patch})).status,400);
 const live=actors.get(a.account);
 actors.set(a.account,{...live,server:2});
 assert.equal((await post(start)).code,'GARAGE_TRAINING_ROOM');assert.deepEqual(snapshot(),before);
 enter(a);const r=await post(start);assert.equal(r.training.incident,true);assert.equal(r.training.xp,20);
 assert.equal(state().training.incident,true);assert.equal(state().wrenches,15);
 assert.equal(state().lastIncident,undefined);
 assert.throws(()=>begin(),{code:'GARAGE_TRAINING_ACTIVE'});
 const cmd=finish(r.training),during=snapshot();
 assert.equal((await post({...cmd,incident:'energy'})).code,'GARAGE_FIELDS');
 tick(59999);assert.equal((await post(cmd)).code,'GARAGE_TRAINING_NOT_READY');
 assert.deepEqual(snapshot(),during);tick(1);
 const results=await Promise.all([post(cmd),post(cmd),post(cmd)]);
 assert.equal(results.filter(row=>row.replayed===false).length,1);
 const {training}=results[0];
 assert.equal(training.incident.baseXp,20);
 assert.deepEqual(GARAGE_INCIDENTS.find(e=>e.id===training.incident.id)?.name,training.incident.name);
 assert.equal(training.xp,2*training.incident.tenths);
 assert.equal(training.sports.amount,training.xp*10);
 assert.equal(state().cars[0].xp,training.xp);assert.equal(state().xp,10);
 assert.equal(score().points,training.xp*10);assert.equal(score().plays,1);
 for(const v of results)assert.deepEqual(v.training,training);
 assert.deepEqual(state().lastIncident,training);
 store.respondFriend(a.account,store.requestFriend(b.account,a.account).request.id,'accept');
 enter(b,a);assert.equal(state(b,a).lastIncident,undefined);
 assert.throws(()=>begin('basic',b,{incident:true}),{code:'GARAGE_TRAINING_ROOM'});
 enter(b);assert.throws(()=>send(cmd,b),{code:'GARAGE_TRAINING_NOT_FOUND'});
});

test('突发事件 · 非赛期双车错峰，断线和写入失败不扣蛋晶，重启保留原单，无分榜混入',t=>{
 const g=multiple(t),{a,actors,store,db,send,begin,tick,finish,state,score,snapshot,enter,train}=g;
 tick(2*86400000);
 send({action:'buySupply',kind:'wrenches',quantity:5});
 send({action:'buySupply',kind:'eggCrystals',quantity:1});
 const first=train('pear-1'),other=begin('corner',a,{incident:true});
 assert.equal(state().trainingList[1].incident,true);assert.equal(first.incident,undefined);
 tick(60000);assert.equal(send(finish(first)).training.xp,20);
 const cmd=finish(other,true),before=snapshot();
 actors.delete(a.account);assert.throws(()=>send(cmd),{code:'GARAGE_TRAINING_ROOM'});
 assert.deepEqual(snapshot(),before);enter(a);
 db.exec("CREATE TRIGGER fail_incident BEFORE INSERT ON garage_training_results BEGIN SELECT RAISE(ABORT,'incident receipt'); END");
 const again=snapshot();assert.throws(()=>send(cmd),/incident receipt/);assert.deepEqual(snapshot(),again);
 db.exec('DROP TRIGGER fail_incident');
 const {training}=send(cmd);assert.equal(training.incident.baseXp,45);
 assert.equal(training.xp,Math.floor(45*training.incident.tenths/10));
 assert.equal(training.sports,undefined);assert.equal(state().trainingResult,undefined);
 assert.equal(training.crystalsUsed,1);assert.equal(state().eggCrystals,0);
 assert.deepEqual(state().cars.map(c=>c.xp),[training.xp,20]);assert.equal(score().points,0);
 assert.throws(()=>send(finish(other)),{code:'GARAGE_TRAINING_CONFLICT'});
 tick(5*86400000);
 const reboot=createStore({filename:g.filename,now:g.now,getLiveActor:account=>actors.get(account)});
 try{
  const current=reboot.getGarage(a.account).garage;
  assert.deepEqual(current.lastIncident,training);assert.equal(current.trainingResult,undefined);
  assert.deepEqual(reboot.garageAction(a.account,cmd,a.context).training,training);
  assert.equal(reboot.getGarage(a.account).garage.xp,current.xp);assert.equal(score().points,0);
 }finally{reboot.close();}
 assert.equal(store.getGarage(a.account).garage.training,null);
});

test('突发事件 · 预览可退出，损坏倍率或断线从服务器找回原结果',async t=>{
 for(const problem of ['none','multiplier','missing','offline']){
  using entry=setup(t);
  const {a,store,send,now,tick,score,state}=entry;
  const e=garageClient.createGarageHarness({profile:a.profile(),now,advance:tick,request:(_,options)=>{
   if(!options.method)return store.getGarage(a.account);
   const r=structuredClone(send(options.body));
   if(options.body.action==='finishTraining'){
    if(problem==='multiplier')r.training.incident.tenths++;
    if(problem==='missing')delete r.garage.lastIncident;
    if(problem==='offline')throw Error('收据中途断开');
   }
   return r;
  }});
  e.api.openModes();await garageClient.settle();e.button('突发事件').click();
  assert.match(e.get('.garage-incident-options').textContent,/情绪高昂2.5 倍经验 \+50/);
  e.button('返回训练场').click();assert.equal(state().wrenches,30);
  e.button('突发事件').click();e.button('确认随机训练').click();await garageClient.settle();
  assert.ok(e.get('.garage-incident-pending'));
  e.advance(60000);e.button('训练完成，返回车库').click();await garageClient.settle();
  if(problem==='none')assert.ok(e.get('.garage-incident-result'));
  else{assert.ok(e.errors.length);assert.equal(e.get('.garage-incident-result'),null);}
  e.api.close();e.api.openModes();await garageClient.settle();
  if(problem==='none')e.button('上次事件').click();
  else assert.ok(e.get('.garage-incident-result'),'找回已完成的训练 '+problem);
  assert.ok(e.get('.garage-incident-result').textContent.includes(state().lastIncident.incident.name));
  assert.equal(score().plays,1);e.api.close();
 }
});

function paidTraining(t,quantity=3){
 const g=multiple(t),{a,store,state,db}=g;
 const exchange=n=>store.exchangeBoxCrystals(a.account,{quantity:n,coinsPerCrystal:1000,requestId:randomUUID()});
 if(quantity)exchange(quantity);
 store.respondFriend(a.account,store.requestFriend(g.b.account,a.account).request.id,'accept');
 const funds=()=>store.getBoxCrystals(a.account).boxCrystals.balance;
 const bill=(task,price=1)=>({action:'crystalFinish',trainingId:task.trainingId,requestId:randomUUID(),
  confirmed:true,currency:'crystals',walletRevision:state().trainingWallet.revision,price});
 const snapshot=()=>['users','garage_state','garage_training_results','sports_diamonds','box_crystal_wallets','box_crystal_shop_receipts']
  .map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
 return {...g,funds,exchange,bill,snapshot};
}

test('训练场 · 三分钟三盒晶，重复确认只付一次，教学蛋晶和周榜分开核对',async t=>{
 const g=paidTraining(t),{a,b,begin,bill,send,tick,state,funds,score,enter,snapshot,db,finish}=g;
 const req=await activityApi(t,g),post=body=>req(a,'garage/action',body);
 const task=begin('speed'),order=bill(task,3),before=snapshot();
 assert.deepEqual(state().trainingWallet,{revision:1,balance:3});
 for(const patch of [{confirmed:false},{price:'3'},{price:0},{requestId:''},{walletRevision:null},
     {currency:'eggs'},{xp:80},{account:b.account},{readyAt:1},{incident:true},{free:true}])
  assert.equal((await post({...order,...patch})).status,400);
 assert.equal((await post({...order,price:1})).code,'GARAGE_TRAINING_PRICE');
 assert.equal((await post({...order,walletRevision:0})).code,'GARAGE_TRAINING_WALLET');
 assert.deepEqual(snapshot(),before);tick(59999);
 const all=await Promise.all([post(order),post(order),post(order)]);
 assert.ok(all.every(r=>r.status===200));assert.equal(all.filter(r=>!r.replayed).length,1);
 const {training,garage}=all[0],{payment}=training;
 assert.equal(training.crystalsUsed,0);assert.equal(training.quick,true);
 assert.equal(training.xp,70);assert.equal(training.sports.amount,700);
 assert.equal(payment.balanceBefore,3);assert.equal(payment.price,3);
 assert.equal(payment.balanceAfter,0);assert.equal(payment.walletRevision,2);
 assert.equal(payment.requestId,order.requestId);assert.equal(payment.readyAt-payment.paidAt,120001);
 assert.equal(garage.eggCrystals,0);assert.equal(garage.training,null);
 assert.deepEqual(garage.lastPaidTraining,training);assert.deepEqual(garage.trainingResult,training);
 assert.equal(garage.trainingWallet,undefined);assert.equal(funds(),0);
 const sales=db.prepare('SELECT item_id,crystals_spent FROM box_crystal_shop_receipts').all();
 assert.equal(sales.length,1);assert.equal(sales[0].item_id,'garage-training:'+task.trainingId);assert.equal(sales[0].crystals_spent,3);
 for(const patch of [{requestId:randomUUID()},{price:2},{walletRevision:2}])
  assert.equal((await post({...order,...patch})).code,'GARAGE_TRAINING_CONFLICT');
 for(const quick of [true,false])assert.equal((await post(finish(task,quick))).code,'GARAGE_TRAINING_CONFLICT');
 assert.deepEqual(score(),{points:700,rank:1,plays:1});const after=snapshot();
 tick(7*86400000);
 assert.equal(state().trainingResult,undefined);assert.deepEqual(state().lastPaidTraining,training);
 assert.deepEqual(send(order).training,training);assert.deepEqual(snapshot(),after);
 enter(b,a);assert.equal(state(b,a).lastPaidTraining,undefined);assert.equal(state(b,a).trainingWallet,undefined);
 assert.throws(()=>send(order,b),{code:'GARAGE_TRAINING_ROOM'});
});

test('训练场 · 降价重报，余额变更、过期、跨车和换房间的确认不扣款',t=>{
 const {a,b,begin,train,bill,tick,send,funds,enter,exchange,state,snapshot,finish}=paidTraining(t,1);
 const first=begin('speed'),quote=bill(first,3);
 assert.throws(()=>send(quote),{code:'BOX_CRYSTAL_INSUFFICIENT'});
 exchange(2);assert.throws(()=>send(quote),{code:'GARAGE_TRAINING_WALLET'});
 const fresh=bill(first,3);tick(60000);assert.throws(()=>send(fresh),{code:'GARAGE_TRAINING_PRICE'});
 const cheaper=bill(first,2);
 enter(a,b);assert.throws(()=>send(cheaper),{code:'GARAGE_TRAINING_ROOM'});enter(a);
 enter(b,a);assert.equal(state(b,a).trainingWallet,undefined);
 assert.equal(send(cheaper).training.payment.price,2);assert.equal(funds(),1);
 tick(6000000);
 const second=train('pear-1'),next=bill(second),before=snapshot();
 assert.throws(()=>send({...next,requestId:cheaper.requestId}),{code:'BOX_CRYSTAL_REQUEST_REUSED'});
 tick(60000);assert.throws(()=>send(next),{code:'GARAGE_TRAINING_READY'});
 assert.deepEqual(snapshot(),before);
 assert.equal(send(finish(second)).training.xp,20);assert.equal(funds(),1);
 assert.equal(state().lastPaidTraining.instanceId,first.instanceId);
 assert.throws(()=>send(next),{code:'GARAGE_TRAINING_CONFLICT'});
});

test('训练场 · 首圈和旧存档保留原领取方式，双车加速按各车结算，写入失败整单回滚',t=>{
 const {a,begin,bill,train,send,tick,state,score,db,finish,snapshot,funds}=paidTraining(t,2);
 const lesson=begin('basic',a,{lesson:true});
 assert.equal(state().trainingWallet,undefined);
 const other=train('pear-1'),cmd=bill(other);
 assert.throws(()=>send({...cmd,trainingId:lesson.trainingId}),{code:'GARAGE_TRAINING_INELIGIBLE'});
 for(const [op,table] of [['INSERT','garage_training_results'],['UPDATE','garage_state'],['INSERT','sports_diamonds']]){
  db.exec("CREATE TRIGGER reject_payment BEFORE "+op+" ON "+table+" BEGIN SELECT RAISE(ABORT,'reject test order'); END");
  const before=snapshot();assert.throws(()=>send(cmd),/reject test order/);assert.deepEqual(snapshot(),before);
  db.exec('DROP TRIGGER reject_payment');
 }
 assert.equal(send(cmd).training.instanceId,other.instanceId);
 assert.equal(state().training.trainingId,lesson.trainingId);
 tick(60000);send(finish(lesson));assert.equal(score().points,400);
 const old=begin();db.prepare("UPDATE garage_state SET data=json_remove(data,'$.training.crystalSpeed') WHERE account=?").run(a.account);
 assert.throws(()=>send({...cmd,trainingId:old.trainingId,requestId:randomUUID(),walletRevision:2}),{code:'GARAGE_TRAINING_INELIGIBLE'});
 tick(60000);assert.equal(send(finish(old)).training.xp,20);assert.equal(funds(),1);
});

test('训练场 · 余额不足不可确认，报价到时不能继续扣款，重读后可按新价支付或免费领',async t=>{
 for(const quantity of [0,3]){
  using entry=paidTraining(t,quantity);
  const {a,store,begin,send,now,tick,funds,score}=entry;
  begin('speed');
  const e=garageClient.createGarageHarness({profile:a.profile(),now,advance:tick,request:(_,options)=>
   options.method?send(options.body):store.getGarage(a.account)});
  e.api.open();await garageClient.settle();
  e.api.openModes();await garageClient.settle();e.button('盒晶加速 · 3 盒晶').click();
  if(!quantity)assert.equal(e.button('盒晶不足').disabled,true);
  else assert.equal(e.button('确认使用 3 盒晶').disabled,false);
  e.advance(60000);assert.equal(e.button('费用已变，请重读').disabled,true);
  e.button('重读进度').click();await garageClient.settle();e.button('盒晶加速 · 2 盒晶').click();
  if(quantity){
   e.button('确认使用 2 盒晶').click();await garageClient.settle();
   assert.match(e.get('.garage-training-bill-receipt').textContent,/结算时余额 3 → 1 盒晶/);
  }else{
   e.advance(120000);assert.equal(e.button('现在可免费领取').disabled,true);
   e.button('返回训练').click();e.button('训练完成，返回车库').click();await garageClient.settle();
  }
  assert.equal(funds(),quantity?1:0);assert.equal(score().points,700);
  assert.deepEqual(e.errors,[]);e.api.close();
 }
});

test('训练场 · 丢失或错配的付款回执重读原单，保留事件和本周积分',async t=>{
 for(const problem of ['offline','payment','receipt','instance','amount']){
  using entry=paidTraining(t,2);
  const {a,store,begin,send,now,tick,funds,score,state}=entry;
  begin('basic',a,{incident:true});
  const e=garageClient.createGarageHarness({profile:a.profile(),now,advance:tick,request:(_,options)=>{
   if(!options.method)return store.getGarage(a.account);
   const result=send(options.body);
   if(problem==='offline')throw Error('付款回复丢失');
   if(problem==='payment')result.training.payment.requestId=randomUUID();
   if(problem==='receipt')delete result.garage.lastPaidTraining;
   if(problem==='instance')result.training.instanceId='pear-1';
   if(problem==='amount')result.training.payment.balanceAfter=0;
   return result;
  }});
  e.api.open();await garageClient.settle();
  e.api.openModes();await garageClient.settle();e.button('盒晶加速 · 1 盒晶').click();
  e.button('返回训练').click();assert.equal(funds(),2);
  e.button('盒晶加速 · 1 盒晶').click();e.button('确认使用 1 盒晶').click();await garageClient.settle();
  assert.equal(e.get('.garage-training-bill-receipt'),null);assert.equal(e.errors.length,1);
  e.button('重读进度').click();await garageClient.settle();
  const text=e.get('.garage-training-bill-receipt').textContent;
  assert.ok(text.includes(state().lastIncident.incident.name));
  assert.ok(text.includes('友谊之钻 +'+score().points));assert.equal(funds(),1);assert.equal(score().plays,1);
  e.api.close();
 }
});

test('退役 · 训练结算后保留友谊之钻，重开和次周重放不把经验挪给接替车辆',t=>{
 const g=multiple(t),{state,score,snapshot,a,train,send,tick,finish}=g;
 const original=state().selectedCarId,task=train('pear-1');tick(60000);
 const cmd=finish(task),earned=send(cmd).training;
 assert.equal(earned.sports.amount,200);assert.equal(score().points,200);
 const before=state(),order={action:'retireCar',instanceId:'pear-1',nextId:original,confirmed:true,
  server:1,version:before.parking.version,ticket:before.retirement.tickets[1],requestId:randomUUID()};
 const receipt=send(order).retired,after=snapshot();
 assert.equal(state().selectedCarId,original);assert.equal(state().cars[0].xp,0);
 assert.equal(state().xp,before.xp);assert.deepEqual(state().trainingResult,earned);
 assert.deepEqual(score(),{points:200,rank:1,plays:1});
 const reboot=createStore({filename:g.filename,now:g.now,getLiveActor:account=>g.actors.get(account)});
 try{
  const replay=body=>reboot.garageAction(a.account,body,a.context);
  assert.deepEqual(replay(order).retired,receipt);assert.deepEqual(replay(cmd).training,earned);
  assert.deepEqual(snapshot(),after);tick(SPORTS_WEEK);
  assert.deepEqual(replay(cmd).training,earned);assert.deepEqual(replay(order).retired,receipt);
  assert.equal(state().cars.length,1);assert.equal(state().cars[0].xp,0);assert.equal(score().points,0);
  assert.equal(g.read().diamonds.last.matches[0].me.points,200);
 }finally{reboot.close();}
});
