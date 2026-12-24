import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {flowerRound} from '../server/garage-flowers.mjs';
import client from './helpers/garage-client-harness.cjs';

const may=Date.parse('2027-05-09T00:00:00+08:00'),summer=Date.parse('2027-07-04T00:00:00+08:00'),day=86400000;
function drivers(t,time=may){
 let drain=false;
 const g=sceneActivity(t,{getPresence:id=>g.actors.get(id),isDeploymentDraining:()=>drain});
 const {actors,tick,store,now,db}=g;
 tick(time-now());
 function go(p,server=1,host=p){
  p.visit('garage',server);store.savePosition(p.account,{scene:'garage',server,visitOwner:host.account});
  Object.assign(actors.get(p.account),{owner:host.account,online:true,authenticated:true});
 }
 function add(name){
  const p=g.player(name,'garage');go(p);
  const act=body=>store.garageAction(p.account,body,p.context);
  const car=act({action:'claimStarter'}).garage.cars[0].instanceId;
  const read=()=>store.getGarageRanks(p.account,p.context);
  const flowers=()=>read().flowers;
  const publish=(visible,book=flowers())=>({action:'flowerVisibility',visible,start:book.start,rankServer:book.server,version:book.version});
  const pk=()=>store.getGaragePk(p.account).garagePk;
  return Object.assign(p,{act,car,read,flowers,publish,pk});
 }
 function friends(a,b){store.respondFriend(b.account,store.requestFriend(a.account,b.account).request.id,'accept');}
 const a=add('五月小车手'),b=add('花圃车手');friends(a,b);
 function race(server=1,contest=false,x=a,y=b){
  go(x,server,y);go(y,server);
  const play=(p,body)=>store.garagePkAction(p.account,{requestId:randomUUID(),expectedVersion:p.pk().version,...body,...(contest&&{contest:true})});
  const {pk}=play(x,{action:'invite',garageOwner:y.account,ownCarInstanceId:x.car,opponentCarInstanceId:y.car});
  return play(y,{action:'accept',pkId:pk.pkId}).pk;
 }
 function finish(pk,later=0){
  tick(pk.readyAt-now()+later);store.sweepGaragePk();
 }
 function run(server=1,contest=false,x=a,y=b){
  const pk=race(server,contest,x,y);finish(pk);go(x,server);
  return pk;
 }
 return {...g,go,add,friends,a,b,race,finish,run,pause:v=>drain=v};
}

test('小红花 · 北京时间五月车展和暑期二次开幕，两个活动各自统计',t=>{
 assert.equal(flowerRound(Date.parse('2012-07-06T00:00:00Z')),null);
 for(const [start,season,days] of [[may,'may',14],[summer,'summer',42]]){
  const end=start+days*day;
  assert.equal(flowerRound(start-1),null);
  for(const at of [start,end-1])assert.deepEqual(flowerRound(at),{start,end,season,year:2027});
  assert.equal(flowerRound(end),null);
 }
 const {a,b,go,run,tick,now}=drivers(t);
 run();a.act(a.publish(true));const first=a.flowers();
 assert.ok(first.active);assert.equal(b.flowers().rows.length,1);
 tick(may+14*day-now());
 assert.deepEqual(a.flowers(),{...first,active:false});
 const later=b.publish(true);
 assert.throws(()=>b.act(later),{code:'GARAGE_FLOWER_SCORE'});
 const off=a.publish(false);a.act(off);assert.equal(b.flowers().rows.length,0);
 tick(summer-now());assert.equal(a.flowers().personal.points,0);
 assert.throws(()=>a.act(off),{code:'GARAGE_FLOWER_ROUND'});
 run(1,true);
 assert.equal(a.flowers().personal.draws,1);assert.equal(a.flowers().season,'summer');
 assert.equal(a.flowers().visible,false);assert.equal(a.flowers().version,0);
 assert.equal(a.read().personal.draws,1);go(a,20);assert.equal(a.flowers().personal.points,0);
});

test('小红花 · 胜负双方各抽一至十朵，防风镜另记，重开重读不补发',t=>{
 const g=drivers(t,summer),{a,b,run,tick,filename,now,actors}=g;
 for(let n=0;n<5;n++){
  a.act({action:'buySupply',kind:'wrenches',quantity:15});
  const {trainingId}=a.act({action:'train',instanceId:a.car,mode:'basic'}).training;
  tick(60000);a.act({action:'finishTraining',trainingId});
 }
 const first=run();
 assert.ok(first.racers[0].durationMs<first.racers[1].durationMs);
 run(1,true);
 const other=createStore({filename,now,getLiveActor:id=>actors.get(id)});
 try{
  for(const p of [a,b]){
   const won=p===a,history=p.pk().history.filter(row=>row.status==='completed');
   assert.equal(history.length,2);
   let points=0;
   for(const row of history){
    const {flowers:f,summer:s,outcome}=row.receipt;
    assert.equal(outcome,won?'won':'lost');
    assert.equal(f.itemId,'60024');assert.equal(f.start,summer);assert.equal(f.season,'summer');
    assert.ok(Number.isSafeInteger(f.amount)&&f.amount>=1&&f.amount<=10);
    assert.ok(won?s.amount>=5&&s.amount<=10:s.amount===3);
    points+=f.amount;
   }
   const book=p.flowers();
   assert.deepEqual(book.personal,{points,rank:null,wins:won?2:0,draws:0,losses:won?0:2});
   assert.equal(p.read().personal.points,won?3:1);
   assert.deepEqual(other.getGarageRanks(p.account,p.context).flowers,book);
   assert.deepEqual(p.flowers(),book);
   assert.deepEqual(p.pk().history.map(r=>r.receipt.flowers),history.map(r=>r.receipt.flowers));
  }
 }finally{other.close();}
});

test('小红花 · 按真正冲线时刻，压线前完赛延迟结算仍有效，晚一毫秒和旧账都不重抽',t=>{
 for(const at of [may-1,may,may+14*day-1,may+14*day,summer,summer+42*day]){
  const {a,b,race,now,tick,finish,go}=drivers(t,at-120000);
  const pk=race(),duration=pk.readyAt-now();
  // Both cars are the stock gift. Move the *next* invitation to hit the boundary exactly.
  finish(pk);
  tick(at-duration-now());
  const next=race();assert.equal(next.readyAt,at);
  finish(next,5000);go(a);
  for(const p of [a,b]){
   const receipts=p.pk().history.map(row=>row.receipt);
   const r=receipts.find(row=>row.pkId===next.pkId);
   assert.equal(Boolean(r.flowers),!!flowerRound(at));
   if(r.flowers)assert.equal(r.flowers.start,flowerRound(at).start);
   assert.equal(r.completedAt,at);
  }
 }
});

test('小红花 · 未完赛、好友断线和第二人落库失败不留单边奖励',t=>{
 const {a,b,race,store,db,actors,go,finish,tick,now}=drivers(t);
 const first=race();
 assert.throws(()=>a.flowers(),{code:'GARAGE_RANK_ROOM'});
 assert.equal(b.flowers().personal.points,0);
 actors.get(a.account).online=false;store.sweepGaragePk();go(a);
 assert.equal(a.flowers().personal.points,0);assert.equal(b.flowers().personal.points,0);
 assert.ok(!a.pk().history.find(r=>r.pkId===first.pkId).receipt);
 const next=race(1,true);
 db.exec("CREATE TRIGGER no_second_flower BEFORE INSERT ON garage_pk_completions "+
  "WHEN (SELECT count(*) FROM garage_pk_completions)>0 BEGIN SELECT RAISE(ABORT,'second flower');END");
 assert.throws(()=>finish(next),/second flower/);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM garage_pk_completions').get().n,0);
 assert.equal(b.flowers().personal.points,0);
 db.exec('DROP TRIGGER no_second_flower');
 tick(Math.max(0,next.readyAt-now()));store.sweepGaragePk();go(a);
 for(const p of [a,b]){
  assert.equal(p.flowers().personal.draws,1);
  assert.ok(p.flowers().personal.points>0);
 }
});

test('小红花 · HTTP 只允许本人公开或撤下本服当期成绩，声望榜另行确认',async t=>{
 const x=drivers(t),{a,b,go,run,pause}=x,req=await activityApi(t,x);
 const get=p=>req(p,'garage/ranks'),post=q=>req(a,'garage/action',q);
 assert.equal((await post(a.publish(true))).code,'GARAGE_FLOWER_SCORE');
 run(1,true);
 assert.deepEqual((await get(b)).flowers.rows,[]);
 const q=a.publish(true);
 for(const extra of [{flowers:10},{points:300},{pkId:'one'},{account:b.account},{reward:100}])
  assert.equal((await post({...q,...extra})).code,'GARAGE_FIELDS');
 for(const change of [{server:20},{start:summer},{version:3},{visible:'false'},{start:null}]){
  const result=await post({...q,...change});
  assert.ok(result.status===400||result.status===409);
 }
 pause(true);assert.equal((await post(q)).code,'GARAGE_FLOWER_PAUSE');pause(false);
 go(a,1,b);assert.equal((await post(q)).code,'GARAGE_RANK_ROOM');
 go(a,20);assert.equal((await post(q)).code,'GARAGE_FLOWER_ROUND');
 go(a);
 const responses=await Promise.all([post(q),post(q)]);
 assert.deepEqual(responses.map(r=>r.status),[200,200]);
 assert.equal(responses.filter(r=>r.replayed).length,1);
 const book=(await get(a)).flowers;
 assert.equal(book.personal.rank,1);
 assert.deepEqual((await get(b)).flowers.rows,[{rank:1,name:a.profile().name,points:book.personal.points,wins:0,mine:false}]);
 assert.deepEqual((await get(b)).rows,[]);
 const published=await post({action:'rankVisibility',visible:true,version:0,rankServer:1});
 assert.equal(published.ranks.visible,true);
 assert.deepEqual(published.ranks.flowers,book);
 const off=await post(a.publish(false));
 assert.equal(off.ranks.flowers.visible,false);
 assert.equal(off.ranks.visible,true);
 assert.equal((await post(q)).code,'GARAGE_FLOWER_CHANGED');
 assert.equal((await get(b)).flowers.rows.length,0);
 assert.equal((await get(b)).rows.length,1);
});

test('小红花 · 同分先达成者在前，拉黑后双方互隐，访客不能获取另一人的收据',t=>{
 const {run,store,db,a,b,go,add,friends}=drivers(t);
 const c=add('后来的车手');friends(a,c);
 run();run(1,false,a,c);
 // Equalise the random draws of two real, completed races in this isolated database.
 db.exec("UPDATE garage_pk_completions SET detail=json_set(detail,'$.flowers.amount',5)");
 for(const p of [a,b,c])p.act(p.publish(true));
 const data=a.flowers(),names=[a,b,c].map(p=>p.profile().name);
 assert.deepEqual(data.rows.map(row=>row.name),names);
 assert.deepEqual(data.rows.map(row=>row.points),[10,5,5]);
 assert.deepEqual(a.read().rows,[]);
 store.blockFriend(c.account,b.account);
 assert.deepEqual(c.flowers().rows[1],{rank:2,hidden:true});
 assert.deepEqual(b.flowers().rows[2],{rank:3,hidden:true});
 assert.equal(a.flowers().rows[1].name,names[1]);
 go(b,1,a);
 const target=store.getGarage(b.account,a.account);
 assert.equal(target.garage.readOnly,true);
 assert.ok(!JSON.stringify(target).includes('60024'));
 assert.throws(()=>b.read(),{code:'GARAGE_RANK_ROOM'});
});

test('小红花 · 本人车库排行榜切换、取消、显示和退出，旧按钮和错账都不能代点',async t=>{
 const x=drivers(t),{a,store,run}=x;run();
 let corrupt=false;
 const ui=client.createGarageHarness({profile:a.profile(),now:x.now,advance:x.tick,
  request:(path,options)=>{
   if(options.method)return a.act(options.body);
   if(path==='/api/garage/ranks'){
    const result=a.read();
    if(corrupt)result.flowers.personal.points=99;
    return result;
   }
   return store.getGarage(a.account);
  }});
 ui.context.BoxScenes={current:'garage'};
 ui.api.open();await client.settle();ui.api.close();
 assert.equal(ui.get('.garage-floor-flower').textContent,'小红花');
 ui.get('.garage-floor-flower').click();await client.settle();
 assert.match(ui.get('.garage-rank-score').textContent,/小红花 · 未公开上榜/);
 ui.api.close();ui.get('.garage-floor-ranks').click();await client.settle();
 assert.match(ui.get('.garage-rank-score').textContent,/0 声望/);
 ui.button('小红花榜').click();
 assert.match(ui.get('.garage-rank-score').textContent,/5 月 9 至 22 日.*小红花 · 未公开上榜/);
 ui.button('申请上榜').click();const old=ui.button('确认公开');
 assert.equal(ui.button('声望榜').disabled,true);
 ui.button('取消').click();old.click();await client.settle();
 assert.equal(ui.requests.filter(r=>r.options.method).length,0);
 ui.button('申请上榜').click();ui.button('确认公开').click();await client.settle();
 const q=ui.requests.find(r=>r.options.method).options.body;
 assert.equal(q.action,'flowerVisibility');assert.equal(q.start,may);
 assert.equal(a.read().visible,false);assert.equal(a.flowers().visible,true);
 assert.match(ui.get('.garage-rank-score').textContent,/小红花 · 第 1 名/);
 ui.button('声望榜').click();assert.match(ui.get('.garage-rank-score').textContent,/声望 · 未公开上榜/);
 ui.button('小红花榜').click();ui.button('刷新榜单').click();await client.settle();
 assert.match(ui.get('.garage-rank-score').textContent,/小红花 · 第 1 名/);
 ui.button('退出排行榜').click();ui.button('确认退出').click();await client.settle();
 assert.equal(a.flowers().visible,false);assert.ok(a.flowers().personal.points>0);
 corrupt=true;ui.button('刷新榜单').click();await client.settle();
 assert.ok(ui.button('重试'));assert.equal(ui.get('.garage-rank-board'),null);
});
