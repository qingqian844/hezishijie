import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {SPORTS_WEEK} from '../server/sports-season.mjs';
import garageClient from './helpers/garage-client-harness.cjs';
import counter from './helpers/scene-counter.cjs';

function setup(t,{joined=true,starter=true}={}){
  const g=sceneActivity(t),{store,actors,db,tick,player}=g;
  const a=player('木工','1'),b=player('车友','1');
  const read=()=>store.getSports(a.account,a.context).sports;
  const week=read().happy.now.week;
  if(joined)store.sportsAction(a.account,{action:'join',answers:[3,2,1],ticket:read().ticket,requestId:randomUUID()},a.context);
  function room(p,owner=p){
    p.visit('garage');
    actors.get(p.account).owner=owner.account;
    store.savePosition(p.account,{server:1,scene:'garage',visitOwner:owner.account});
  }
  room(a);room(b);
  const claim=p=>store.garageAction(p.account,{action:'claimStarter'}).garage.cars[0].instanceId;
  const instanceId=starter?claim(a):'no-starter',hostCarId=claim(b);
  store.respondFriend(b.account,store.requestFriend(a.account,b.account).request.id,'accept');
  room(a,b);tick(4*86400000);
  const start={action:'startFriendResearch',owner:b.account,server:1,week,hostCarId,instanceId,
    recipeId:'local-apple-car',requestId:randomUUID(),expectedVersion:0};
  const finish=jobId=>({action:'finishResearch',jobId,expectedVersion:1,requestId:randomUUID()});
  const send=(body=start,ctx=a.context)=>store.garageWorkshopAction(a.account,body,ctx);
  const garage=p=>db.prepare('SELECT * FROM garage_state WHERE account=?').get(p.account);
  const snapshot=p=>({profile:p.profile(),garage:garage(p),jobs:db.prepare('SELECT * FROM garage_workshop_jobs WHERE account=?').all(p.account),
    actions:db.prepare('SELECT request_id FROM garage_workshop_actions WHERE account=?').all(p.account)});
  const quote=()=>store.getGarage(a.account,b.account).garage.friendResearch;
  const points=()=>read().happy.now.matches.find(m=>m.id==='research').me;
  return {...g,a,b,week,read,room,start,finish,send,quote,snapshot,points};
}

test('能工巧匠 · 访客选取双方实车，只扣本人耗材，回家手动收车，收据与分榜只结算一次',async t=>{
  const g=setup(t),{a,b,read,room,start,finish,tick,store,db,snapshot,points}=g;
  const post=await activityApi(t,g),path='garage/workshop/action',host=snapshot(b),prizes=read().prizes;
  const {garage}=await post(a,'garage?owner='+b.account),quote=garage.friendResearch;
  assert.equal(garage.readOnly,true);
  assert.equal(quote.account,a.account);assert.equal(quote.owner,b.account);
  assert.equal(quote.cars[0].instanceId,start.instanceId);
  assert.equal(quote.durationMs,60000);assert.equal(quote.points,10);
  assert.equal(quote.cost.energy,500);assert.equal(quote.cost.wrenches,30);
  assert.equal((await post(a,'garage/workshop')).code,'GARAGE_WORKSHOP_READ_ONLY');
  for(const action of ['openMarket','startResearch']){
    const cmd={action,requestId:randomUUID(),expectedVersion:0,...(action==='startResearch'&&{recipeId:start.recipeId})};
    assert.equal((await post(a,path,cmd)).code,'GARAGE_WORKSHOP_READ_ONLY');
  }
  const results=await Promise.all([post(a,path,start),post(a,path,start)]);
  assert.ok(results.every(row=>row.status===200),results[0].message);
  assert.equal(results.filter(r=>r.replayed).length,1);
  const result=results[0],active=result.friendResearch.activeResearch;
  assert.ok(!result.garage&&!result.workshop);
  assert.equal(active.friend.owner,b.account);assert.equal(active.friend.hostCarId,start.hostCarId);
  assert.equal(active.friend.instanceId,start.instanceId);assert.equal(active.readyAt-active.startedAt,60000);
  assert.equal(result.friendResearch.wrenches,0);assert.equal(result.friendResearch.energy,4500);
  assert.equal(points().plays,0);assert.deepEqual(snapshot(b),host);
  assert.equal((await post(a,path,{...start,instanceId:start.hostCarId})).code,'GARAGE_WORKSHOP_REQUEST_CONFLICT');
  assert.equal((await post(a,path,{...start,requestId:randomUUID()})).code,'GARAGE_WORKSHOP_STALE');
  assert.equal((await post(a,path,{...start,expectedVersion:1,requestId:randomUUID()})).code,'GARAGE_WORKSHOP_BUSY');
  const collect=finish(active.jobId);
  assert.equal((await post(a,path,collect)).code,'GARAGE_WORKSHOP_READ_ONLY');
  room(a);tick(59999);
  assert.equal((await post(a,path,collect)).code,'GARAGE_WORKSHOP_NOT_READY');
  tick();const receipts=await Promise.all([post(a,path,collect),post(a,path,collect)]);
  assert.equal(receipts.filter(r=>r.replayed).length,1);
  const completed=receipts[0].researchCompletion;
  assert.deepEqual(receipts[1].researchCompletion,completed);
  assert.equal(completed.sports.source,active.jobId);assert.equal(completed.sports.kind,'research');
  assert.equal(completed.sports.amount,10);assert.equal(completed.sports.itemId,'60012');
  assert.deepEqual(points(),{points:10,plays:1,rank:1});
  assert.equal(receipts[0].garage.cars.length,2);assert.equal(completed.outputInstanceId,receipts[0].garage.cars[1].instanceId);
  assert.deepEqual(snapshot(b),host);assert.deepEqual(read().prizes,prizes);
  assert.equal(db.prepare('SELECT count(*) n FROM sports_scores').get().n,0);
  assert.equal(db.prepare('SELECT count(*) n FROM sports_hearts').get().n,1);
  assert.equal(store.getGarageWorkshop(a.account).workshop.activeResearch,null);
  const reopened=createStore({filename:g.filename,now:g.now});
  try{
    assert.deepEqual(reopened.getGarageWorkshop(a.account).workshop.researchHistory[0].researchCompletion,completed);
    assert.equal(reopened.garageWorkshopAction(a.account,collect,a.context).replayed,true);
  }finally{reopened.close();}
});

test('能工巧匠 · 禁止代扣、冒选车型、错房间、失效好友及其他标签页提交',async t=>{
  const g=setup(t),{a,b,store,send,actors,start,room,snapshot}=g,post=await activityApi(t,g);
  const before=snapshot(a),host=snapshot(b);
  for(const patch of [{points:999},{amount:123},{cost:{}},{owner:1234567},{account:b.account},{jobId:'fake'},
    {recipeId:'iceCream'},{week:null},{hostCarId:''},{instanceId:null},{server:1.5},{owner:{}}])
    assert.equal((await post(a,'garage/workshop/action',{...start,...patch})).status,400);
  for(const [patch,code] of [[{instanceId:start.hostCarId},'GARAGE_WORKSHOP_CAR_REQUIRED'],[{hostCarId:start.instanceId},'GARAGE_FRIEND_CAR'],
    [{owner:a.account},'GARAGE_FRIEND_ROOM'],[{owner:'7529081'},'GARAGE_FRIEND_ROOM'],[{server:2},'GARAGE_FRIEND_ROOM'],[{week:start.week-SPORTS_WEEK},'GARAGE_FRIEND_TIME']])
    assert.throws(()=>send({...start,...patch}),{code});
  assert.throws(()=>send(start,store.createSession(a.account)),{code:'GARAGE_FRIEND_ROOM'});
  const actor=actors.get(a.account);
  for(const patch of [{server:2},{owner:a.account},{scene:'home'},{teamId:2}]){
    actors.set(a.account,{...actor,...patch});
    assert.throws(()=>send(),{code:'GARAGE_FRIEND_ROOM'});
  }
  actors.delete(a.account);assert.throws(()=>send(),{code:'GARAGE_FRIEND_ROOM'});
  assert.deepEqual(snapshot(a),before);assert.deepEqual(snapshot(b),host);
  room(a);assert.throws(()=>send(),{code:'GARAGE_FRIEND_ROOM'});room(a,b);
  store.blockFriend(b.account,a.account);
  assert.throws(()=>send(),{code:'VISIT_FORBIDDEN'});assert.throws(g.quote,{code:'VISIT_FORBIDDEN'});
  assert.deepEqual(snapshot(a).garage,before.garage);assert.deepEqual(snapshot(b).garage,host.garage);
});

test('能工巧匠 · 未报名、没装备、时段外或剩余时间不足都不能开工，自家普通研发不记分',t=>{
  const guest=setup(t,{joined:false});
  assert.equal(guest.quote(),undefined);assert.throws(()=>guest.send(),{code:'GARAGE_FRIEND_TIME'});
  const empty=setup(t,{starter:false});
  assert.equal(empty.quote().starter,false);assert.throws(()=>empty.send(),{code:'GARAGE_WORKSHOP_STARTER_REQUIRED'});
  const g=setup(t),{tick,now,start,room,send,a,finish,points}=g;
  tick(start.week+SPORTS_WEEK-now()-60000);
  assert.throws(()=>send(),{code:'GARAGE_FRIEND_TIME'});
  tick(60000);assert.equal(g.quote(),undefined);
  assert.throws(()=>send(),{code:'GARAGE_FRIEND_TIME'});
  tick(4*86400000);room(a);
  const job=send({action:'startResearch',recipeId:start.recipeId,requestId:randomUUID(),expectedVersion:0}).workshop.activeResearch;
  tick(60000);assert.equal(send(finish(job.jobId)).researchCompletion.sports,undefined);
  assert.equal(points().points,0);
});

test('能工巧匠 · 结算时断线可重连，跨周或解除好友保留已付费车辆，不补发积分',t=>{
  for(const reason of ['closed','friendship']){
    const {a,b,actors,start,tick,now,store,room,send,finish,points}=setup(t);
    const job=send().friendResearch.activeResearch;room(a);
    if(reason==='closed')tick(start.week+SPORTS_WEEK-now());
    else{tick(60000);store.removeFriend(a.account,b.account);}
    const collect=finish(job.jobId);actors.delete(a.account);
    assert.throws(()=>send(collect),{code:'GARAGE_FRIEND_ROOM'});
    room(a);
    const result=send(collect);
    assert.equal(result.researchCompletion.noScore,reason);assert.equal(result.garage.cars.length,2);
    assert.equal(result.researchCompletion.sports,undefined);assert.equal(points().plays,0);
  }
});

test('能工巧匠 · 研发扣款和收取车辆、积分、任务与收据均可整笔回滚',t=>{
  const {a,b,db,tick,snapshot,room,finish,send,points}=setup(t),host=snapshot(b),before=snapshot(a);
  db.exec("CREATE TRIGGER fail_start BEFORE INSERT ON garage_workshop_jobs BEGIN SELECT RAISE(ABORT,'start failed'); END");
  assert.throws(()=>send(),/start failed/);assert.deepEqual(snapshot(a),before);
  db.exec('DROP TRIGGER fail_start');
  const collect=finish(send().friendResearch.activeResearch.jobId);room(a);tick(60000);
  const pending=snapshot(a);
  db.exec("CREATE TRIGGER fail_finish BEFORE INSERT ON garage_workshop_actions BEGIN SELECT RAISE(ABORT,'finish failed'); END");
  assert.throws(()=>send(collect),/finish failed/);assert.deepEqual(snapshot(a),pending);
  assert.equal(db.prepare('SELECT count(*) n FROM garage_workshop_completions').get().n,0);
  assert.equal(points().points,0);
  db.exec('DROP TRIGGER fail_finish');
  assert.equal(send(collect).researchCompletion.sports.amount,10);
  assert.equal(points().plays,1);assert.deepEqual(snapshot(b),host);
});

test('能工巧匠 · 分榜可以分别打开唛唛和自己的收车面板，不代替玩家开工或收车',async t=>{
  const {a,store,room}=setup(t);room(a);
  for(const [caption,destination] of [['打开唛唛选好友','research'],['回车库收车','collectResearch']]){
    const ui=counter('sports','garage','#happy',{},a.profile());
    await ui.reply(store.getSports(a.account,a.context));
    assert.ok(ui.elements.some(el=>el.isConnected&&el.textContent.includes('周四零点前收取')));
    ui.btn(caption).click();assert.equal(ui.messages.at(-1).destination,destination);assert.equal(ui.requests.length,1);
  }
});

test('能工巧匠 · 好友落地展示车辆，点击详情不扣费，丢失回执后重读自己的进度，切房取消待确认操作',async t=>{
  for(const cancel of [true,false]){
    const {a,b,store,room,send,snapshot,now,start}=setup(t),host=snapshot(b);
    let owner=b.account,posts=0,release,opened=0;
    const client=garageClient.createGarageHarness({profile:a.profile(),now,request(url,{body}){
      if(!body){
        assert.equal(url,'/api/garage?owner='+owner);
        return store.getGarage(a.account,owner);
      }
      assert.equal(url,'/api/garage/workshop/action');
      assert.equal(body.action,'startFriendResearch');
      assert.equal(body.instanceId,start.instanceId);assert.equal(body.hostCarId,start.hostCarId);
      posts++;send(body);throw Error('开工回执丢失');
    }});
    const {context,events,get,api}=client;
    context.BoxScenes={current:'garage'};
    context.BoxGarageWorkshop={openResearch:()=>opened++};
    context.BoxSocial={get owner(){return {account:owner};},ownerForScene:()=>owner,goHome:({scene,onReady})=>{
      assert.equal(scene,'garage');owner=a.account;room(a);api.setOwner(owner);onReady();
    }};
    context.BoxOnline={ensureSceneProfile:()=>new Promise(resolve=>{release=resolve;})};
    await events['box:scenechanged']({detail:{id:'garage'}});
    assert.ok(get('.garage-floor-apple'));assert.equal(get('.garage-floor-market'),null);
    get('.garage-floor-apple').click();
    assert.equal(get('.garage-car-detail-train').disabled,true);
    assert.equal(get('.garage-car-detail-research').disabled,false);
    get('.garage-car-detail-research').click();
    const choice=get('.garage-joint-choice');
    assert.equal(choice.children[0].value,start.instanceId);
    choice.value=choice.children[0].value;
    const submit=get('.garage-joint-start');
    assert.equal(posts,0);submit.click();submit.click();assert.equal(posts,0);
    if(cancel){owner=a.account;room(a);api.setOwner(owner);}
    release();await garageClient.settle();
    if(cancel){
      assert.equal(posts,0);assert.equal(api.visible,false);assert.equal(opened,0);assert.equal(snapshot(a).jobs.length,0);
    }else{
      assert.equal(posts,1);assert.equal(get('.garage-joint-start'),null);
      assert.match(get('.garage-growth-status').textContent,/丢失/);
      get('.garage-joint-refresh').click();await garageClient.settle();
      assert.equal(get('.garage-joint-start'),null);assert.match(get('.garage-joint-terms').textContent,/已开工/);
      assert.equal(api.state.readOnly,true);assert.equal(api.state.owner.account,b.account);
      assert.equal(api.state.wrenches,30);assert.equal(api.state.friendResearch.wrenches,0);
      get('.garage-joint-return').click();release();await garageClient.settle();
      assert.equal(opened,1);assert.equal(posts,1);
    }
    assert.deepEqual(snapshot(b),host);api.close();
  }
});

import {pairDraw,PAIR,pairOptions,validPairDraw,pairPoints} from '../server/garage-pair.mjs';
import {CLASSIC_CARS} from '../server/garage-models.mjs';
import {GARAGE_STARTER,garageXpForLevel,ICE_CREAM_CARS} from '../server/garage-catalog.mjs';
import {existsSync} from 'node:fs';

function pairSetup(t,opts){
 const g=setup(t,opts),{start:{week,...body},a,b,store}=g;
 return {...g,pair:{...body,action:'startPair',recipeId:PAIR.id},
  peek:()=>store.getGarage(a.account,b.account).garage.pairResearch};
}

test('双车 · 旧攻略 14 款独立车型，同款 50%，异款本地 45/45/10，产车不高于自己的车',()=>{
 const list=[GARAGE_STARTER.car,...CLASSIC_CARS];
 assert.equal(list.length,14);
 assert.equal(new Set(list.map(c=>c.id)).size,14);
 assert.equal(new Set(list.map(c=>c.name)).size,14);
 assert.equal(pairOptions([...list,...ICE_CREAM_CARS,{id:'missing'}]).length,14+ICE_CREAM_CARS.length);
 for(const row of list)assert.ok(existsSync(new URL('../public'+row.image,import.meta.url)),row.name);
 const own={id:'appleCar',xp:garageXpForLevel(9)+2};
 for(const host of [{id:'41000001'},...CLASSIC_CARS,...ICE_CREAM_CARS]){
  const counts={own:0,theirs:0,other:0};
  for(let i=0;i<100;i++){
   let roll=i;
   const pick=pairDraw(own,host,(min,max)=>max===100?roll:max-1);
   assert.equal(pick.level,9);
   assert.ok(validPairDraw(pick,own,host));
   counts[pick.id===own.id?'own':pick.id===host.id?'theirs':'other']++;
   assert.equal(validPairDraw({...pick,level:10,xp:garageXpForLevel(10)},own,host),false);
   assert.equal(validPairDraw({...pick,image:''},own,host),false);
  }
  assert.deepEqual(counts,host.id==='41000001'?{own:50,theirs:0,other:50}:{own:45,theirs:45,other:10});
 }
 for(const row of CLASSIC_CARS.concat(ICE_CREAM_CARS)){
  const pick=pairDraw({...row,xp:0},own,min=>min);
  assert.equal(pick.level,1);assert.equal(pick.id,row.id);assert.equal(pick.xp,0);
 }
});

test('双车 · 非赛期好友选车，真实 HTTP 重试、重启和最后 1 毫秒，车主可单独领取合作能量',async t=>{
 const g=pairSetup(t,{joined:false}),{a,b,peek,pair,send,room,store,tick,snapshot,finish}=g;
 const host=snapshot(b),post=await activityApi(t,g),path='garage/workshop/action';
 assert.equal(peek().week,null);assert.equal(peek().durationMs,1200000);assert.equal(g.quote(),undefined);
 const batch=await Promise.all([post(a,path,pair),post(a,path,pair)]);
 assert.ok(batch.every(r=>r.status===200),batch[0].message);
 assert.equal(batch.filter(r=>r.replayed).length,1);
 const r=batch[0],job=r.pairResearch.activeResearch;
 assert.ok(!r.garage&&!r.workshop&&!r.friendResearch);
 assert.equal(r.pairResearch.energy,4500);
 assert.deepEqual(job.output,{name:'待揭晓的新车'});assert.equal(job.pair.owner,b.account);
 assert.equal(job.readyAt-job.startedAt,1200000);
 assert.deepEqual(job,peek().activeResearch);
 assert.throws(()=>send({...pair,requestId:randomUUID(),expectedVersion:1}),{code:'GARAGE_WORKSHOP_BUSY'});
 const done=finish(job.jobId);
 assert.throws(()=>send(done),{code:'GARAGE_WORKSHOP_READ_ONLY'});
 room(a);tick(1199999);
 assert.throws(()=>send(done),{code:'GARAGE_WORKSHOP_NOT_READY'});
 tick();
 assert.deepEqual(store.getGarageWorkshop(a.account).workshop.activeResearch.output,job.output);
 const restart=createStore({filename:g.filename,now:g.now});
 try{assert.equal(restart.getGarageWorkshop(a.account).workshop.activeResearch.status,'ready');}finally{restart.close();}
 const value=send(done),out=value.researchCompletion;
 assert.equal(out.sports,undefined);assert.equal(out.noScore,undefined);
 assert.equal(value.garage.wrenches,30);assert.equal(value.garage.cars.length,2);
 assert.equal(value.garage.cars[1].level,1);assert.equal(value.garage.cars[1].image,out.output.image);
 assert.equal(out.outputInstanceId,value.garage.cars[1].instanceId);
 assert.deepEqual(send(done).researchCompletion,out);
 assert.deepEqual(snapshot(b),host);
 const share=store.getGarageWorkshop(b.account).workshop.partnerEnergy;
 assert.equal(share.pending,1);assert.equal(share.next.amount,166);
 assert.equal(store.getGarageWorkshop(a.account).workshop.researchHistory[0].researchCompletion.output.id,out.output.id);
});

test('双车 · 仅本人好友实车，未领取、能量不足、错误站台和断交不能开工',t=>{
 const empty=pairSetup(t,{starter:false});
 assert.throws(()=>empty.send(empty.pair),{code:'GARAGE_WORKSHOP_STARTER_REQUIRED'});
 const {pair,send,store,db,a,b,snapshot}=pairSetup(t),before=snapshot(a),other=snapshot(b);
 for(const extra of [{week:0},{output:{}},{level:23},{energy:0},{recipeId:'local-apple-car'},{owner:{}},{instanceId:''}])
  assert.throws(()=>send({...pair,...extra}),{status:400});
 for(const [extra,code] of [[{owner:a.account},'GARAGE_FRIEND_ROOM'],[{server:2},'GARAGE_FRIEND_ROOM'],
  [{instanceId:pair.hostCarId},'GARAGE_WORKSHOP_CAR_REQUIRED'],[{hostCarId:pair.instanceId},'GARAGE_FRIEND_CAR']])
  assert.throws(()=>send({...pair,...extra}),{code});
 assert.throws(()=>send(pair,store.createSession(a.account)),{code:'GARAGE_FRIEND_ROOM'});
 assert.deepEqual(snapshot(a),before);assert.deepEqual(snapshot(b),other);
 db.prepare("UPDATE garage_state SET data=json_set(data,'$.energy',499) WHERE account=?").run(a.account);
 assert.throws(()=>send(pair),{code:'GARAGE_ENERGY_REQUIRED'});
 store.blockFriend(b.account,a.account);
 assert.throws(()=>send(pair),{code:'VISIT_FORBIDDEN'});
 assert.equal(snapshot(a).jobs.length,0);
});

test('双车 · 不同车型按揭晓结果计一次快乐之心，跨周或解除好友仍能领车',t=>{
 for(const mode of ['on','closed','friendship']){
  const {pair,send,store,db,a,b,room,tick,finish,points,peek}=pairSetup(t);
  const save=db.prepare("UPDATE garage_state SET data=json_set(data,'$.cars[0].id',?,'$.cars[0].name',?,'$.cars[0].xp',?) WHERE account=?");
  save.run('41000004','鸭梨车',garageXpForLevel(6),a.account);
  save.run('41000023','猫咪车',garageXpForLevel(12),b.account);
  assert.equal(peek().cars[0].name,'鸭梨车');
  const job=send(pair).pairResearch.activeResearch;
  assert.equal(job.pair.hostId,'41000023');assert.equal(job.pair.ownId,'41000004');
  room(a);
  if(mode==='friendship')store.blockFriend(b.account,a.account);
  tick(mode==='closed'?SPORTS_WEEK:PAIR.durationMs);
  const body=finish(job.jobId),result=send(body),r=result.researchCompletion;
  assert.ok(result.garage.cars[1].level<=6);
  assert.equal(result.garage.cars[1].sourceCarId,'41000004');
  assert.equal(send(body).replayed,true);
  if(mode==='on'){
   assert.equal(r.sports.amount,pairPoints(r.output.id));
   assert.equal(points().plays,1);assert.equal(points().points,r.sports.amount);
  }else{assert.equal(r.noScore,mode);assert.ok(!r.sports);}
  assert.equal(!!store.getGarageWorkshop(b.account).workshop.partnerEnergy,mode!=='friendship');
 }
});

test('双车 · 新车丢弃只移除本次产物，快乐之心、车主分成和收车单保留',t=>{
 const {pair,send,store,a,b,room,tick,finish,points}=pairSetup(t);
 const job=send(pair).pairResearch.activeResearch;
 room(a);tick(PAIR.durationMs);
 const body=finish(job.jobId),result=send(body),r=result.researchCompletion;
 const g=result.garage,score=points(),share=store.getGarageWorkshop(b.account).workshop.partnerEnergy;
 const order={action:'retireCar',sourceJobId:r.jobId,instanceId:r.outputInstanceId,nextId:g.selectedCarId,
  version:g.parking.version,ticket:g.retirement.tickets[1],server:1,confirmed:true,requestId:randomUUID()};
 assert.equal(g.retirement.discardable.instanceId,r.outputInstanceId);
 assert.equal(score.plays,1);assert.ok(share);
 const kept=store.garageAction(a.account,order,a.context);
 assert.deepEqual(kept.garage.cars,g.cars.slice(0,1));assert.equal(kept.garage.energy,g.energy);
 assert.equal(send(body).replayed,true);assert.deepEqual(points(),score);
 assert.deepEqual(store.getGarageWorkshop(b.account).workshop.partnerEnergy,share);
 const history=store.getGarageWorkshop(a.account).workshop.researchHistory;
 assert.deepEqual(history[0].researchCompletion,r);assert.equal(history[0].retired.discarded,true);
 assert.equal(store.getGarage(a.account).garage.cars.length,1);
});

test('双车 · 无效研发凭证回滚整单，不提前放车、分能量或加分',t=>{
 const {send,pair,db,room,a,b,tick,finish,store,snapshot,points}=pairSetup(t);
 const {jobId}=send(pair).pairResearch.activeResearch;
 room(a);tick(1200000);
 const body=finish(jobId),before=snapshot(a);
 for(const [path,value] of [['$.pair.hostId','abc'],['$.afterCost.energy',1],['$.output.level',8],['$.output.name','假赛车']]){
  db.prepare('UPDATE garage_workshop_jobs SET detail=json_set(detail,?,?) WHERE job_id=?').run(path,value,jobId);
  assert.throws(()=>send(body),{code:'MISSION_EVIDENCE'});
  assert.deepEqual(snapshot(a).garage,before.garage);
  assert.equal(store.getGarageWorkshop(b.account).workshop.partnerEnergy,undefined);assert.equal(points().plays,0);
  db.prepare('UPDATE garage_workshop_jobs SET detail=? WHERE job_id=?').run(before.jobs[0].detail,jobId);
 }
 assert.equal(send(body).garage.cars.length,2);
});

test('双车 · 访客切换第二辆车，图鉴和左右翻车均不消耗，开工丢包重读',async t=>{
 const {a,b,db,store,start,send,now}=pairSetup(t,{joined:false});
 const second={id:'41000004',instanceId:'car-pear',name:'鸭梨车',xp:100};
 db.prepare("UPDATE garage_state SET data=json_insert(data,'$.cars[#]',json(?)) WHERE account=?").run(JSON.stringify(second),a.account);
 const owner=b.account,posts=[];
 const ui=garageClient.createGarageHarness({profile:a.profile(),now,request(url,{body}){
  if(!body)return store.getGarage(a.account,owner);
  posts.push(body);send(body);throw Error('未收到开工回执');
 }});
 const {context,events,get}=ui;
 context.BoxScenes={current:'garage'};
 context.BoxGarageWorkshop={openResearch(){}};
 context.BoxSocial={owner:{account:owner},ownerForScene:()=>owner,goHome(){}};
 await events['box:scenechanged']({detail:{id:'garage'}});
 get('.garage-floor-apple').click();
 assert.equal(get('.garage-car-detail-research').disabled,true);
 get('.garage-car-detail-pair').click();get('.garage-pair-book').click();
 assert.equal(get('.garage-pair-grid').children.length,14);
 get('.garage-pair-hide').click();get('.garage-pair-arrow').click();
 assert.match(get('.garage-pair-own').textContent,/鸭梨车/);
 assert.match(get('.garage-pair-odds').textContent,/45%/);
 assert.equal(posts.length,0);
 get('.garage-pair-start').click();await garageClient.settle();
 assert.equal(posts.length,1);assert.equal(posts[0].instanceId,second.instanceId);
 assert.equal(posts[0].hostCarId,start.hostCarId);assert.equal(posts[0].action,'startPair');
 assert.equal(get('.garage-pair-start'),null);get('.garage-pair-refresh').click();await garageClient.settle();
 assert.match(get('.garage-pair-card').textContent,/双车研发已开工/);
 assert.equal(ui.api.state.pairResearch.energy,4500);assert.equal(ui.api.state.energy,5000);
});
