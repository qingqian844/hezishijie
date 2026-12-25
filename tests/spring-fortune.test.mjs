import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import counter from './helpers/scene-counter.cjs';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const day=86400000,plaza='newYearPlaza',path='spring-fortune';
function setup(t){
 let paused=false;
 const x=sceneActivity(t,{getPresence:k=>x.actors.get(k),isDeploymentDraining:()=>paused});
 const {now,tick,store}=x;
 tick(Date.parse('2013-01-25T19:28:05+08:00')-now());
 function player(name){
  const a=x.player(name,plaza),read=()=>store.getSpringFortune(a.account,a.context).fortune;
  const act=body=>store.springFortuneAction(a.account,body,a.context);
  const order=(action,args)=>({action,requestId:randomUUID(),server:a.profile().server,version:1,confirmed:true,...args});
  const seat=(spot='plum')=>order('occupy',{spot,round:read().round});
  function claim(track='place'){
   const f=read(),{rank,points}=f.boards.find(r=>r.track===track).yesterday;
   return order('claimRank',{day:f.day-1,track,rank,points});
  }
  const draw=()=>order('spin',{ticketId:read().next});
  return {...a,read,act,seat,claim,draw};
 }
 return {...x,player,p:player('迎春花'),q:player('小春笋'),pause:v=>paused=v};
}
function race(x){
 const {actors,store,p,q,tick,now}=x;
 function enter(a,owner=a){
  a.visit('garage');store.savePosition(a.account,{scene:'garage',server:1,visitOwner:owner.account});
  Object.assign(actors.get(a.account),{owner:owner.account,online:true,authenticated:true});
 }
 const car=a=>{enter(a);return store.garageAction(a.account,{action:'claimStarter'},a.context).garage.cars[0].instanceId;};
 const ownCarInstanceId=car(p),opponentCarInstanceId=car(q);
 store.respondFriend(q.account,store.requestFriend(p.account,q.account).request.id,'accept');
 enter(p,q);
 const play=(a,body)=>store.garagePkAction(a.account,{requestId:randomUUID(),
  expectedVersion:store.getGaragePk(a.account).garagePk.version,...body}).pk;
 const invite=play(p,{action:'invite',garageOwner:q.account,ownCarInstanceId,opponentCarInstanceId});
 const pk=play(q,{action:'accept',pkId:invite.pkId});
 tick(pk.readyAt-now());store.sweepGaragePk();store.sweepGaragePk();
 p.visit(plaza);q.visit(plaza);
}
function battles({store,p,tick}){
 p.visit('midao');
 const act=body=>store.kuntaAction(p.account,{requestId:randomUUID(),...body},p.context).kunta;
 const revision=()=>store.getKunta(p.account).kunta.revision;
 store.yinweiMissionAction(p.account,{action:'guard',missionId:1});
 act({action:'enroll',expectedRevision:0});p.visit('boxSchool');
 function play(command){
  let b=act({...command,expectedRevision:revision()}).expedition;
  while(b.status==='active'){
   assert.ok(b.turn<60);tick(501);
   b=act({action:'expeditionTurn',move:'attack',expeditionId:b.id,turn:b.turn}).expedition;
  }
  assert.equal(b.receipt.outcome,'won');return b.receipt;
 }
 for(let i=0;i<3;i++)play({action:'startExpedition',areaId:1,depth:1,gate:1});
 p.visit('meditationRoom');
 assert.equal(play({action:'startNian',scene:'meditationRoom',server:1}).nianPoints,3);
 p.visit(plaza);
}
test('四项各记各的，战斗含年兽，小车完赛双方各一分，播种不用等到收获',t=>{
 const x=setup(t),{store,p,q,tick}=x;
 const scores=a=>a.read().boards.map(b=>b.today.points);
 assert.deepEqual(scores(p),[0,0,0,0]);battles(x);assert.deepEqual(scores(p),[9,0,0,0]);
 race(x);assert.deepEqual(scores(q),[0,1,0,0]);assert.deepEqual(scores(p),[9,1,0,0]);
 p.visit('farm');const farm=b=>store.farmAction(p.account,b,p.context),cropId='22000002';
 farm({action:'buy',cropId,quantity:4});
 for(const plot of [0,1])farm({action:'sow',plot,cropId});
 assert.throws(()=>farm({action:'sow',plot:0,cropId}));
 tick(540001);farm({action:'harvest',plot:1});p.visit(plaza);
 p.act(p.seat());assert.deepEqual(scores(p),[9,1,1,2]);
 const before=p.profile().coins;tick(day);
 assert.deepEqual(scores(p),[0,0,0,0]);assert.deepEqual(p.read().boards.map(b=>b.yesterday.points),[9,1,1,2]);
 let amount=0;
 for(const b of p.read().boards){
  const cmd=p.claim(b.track),out=p.act(cmd);amount+=cmd.rank===1?30:20;
  assert.ok(out.fortune.boards.find(v=>v.track===b.track).yesterday.claimed);
  assert.deepEqual(p.act(cmd).receipt,out.receipt);
 }
 assert.equal(p.profile().coins,before+amount);assert.equal(p.read().tickets,4);
 assert.equal(q.read().tickets,0);
 tick(day*2);assert.equal(p.read().tickets,4);
 for(let i=4;i;i--){
  const cmd=p.draw(),draw=p.act(cmd);assert.equal(draw.fortune.tickets,i-1);
  assert.deepEqual(draw.fortune.last,draw.receipt);assert.ok(draw.fortune.collection[draw.receipt.prize]);
  assert.equal(p.act(cmd).replayed,true);
 }
 assert.equal(Object.values(p.read().collection).reduce((a,b)=>a+b),4);
 assert.equal(p.read().next,null);assert.equal(p.profile().coins,before+amount);
});

test('同服占位互斥，换站不多记。双向屏蔽后名次保留且双方只见匿名占位',async t=>{
 const x=setup(t),{p,q,store,tick,now}=x,send=await activityApi(t,x);
 const post=(a,b)=>send(a,path+'/action',b);
 const race=await Promise.all([post(p,p.seat()),post(q,q.seat())]);
 assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
 const [a,b]=race[0].status===200?[p,q]:[q,p];
 const cmd=a.seat('bamboo');assert.throws(()=>a.act(cmd),{code:'SPRING_FORTUNE_SITTING'});
 a.visit(plaza,20);assert.throws(()=>a.act(a.seat('bamboo')),{code:'SPRING_FORTUNE_SITTING'});a.visit(plaza);
 b.visit(plaza,20);b.act(b.seat());b.visit(plaza);
 assert.ok(b.read().occupied);assert.equal(b.read().seats[0].holder.name,a.profile().name);
 store.blockFriend(a.account,b.account);
 assert.deepEqual(b.read().seats[0].holder,{hidden:true});
 for(const s of [a,b])assert.deepEqual(s.read().boards[2].today.top.find(r=>r.hidden),{rank:s.read().boards[2].today.rank===1?2:1,hidden:true});
 tick(60000-now()%60000);
 assert.throws(()=>a.act(cmd),{code:'SPRING_FORTUNE_ROUND'});
 assert.equal(a.read().seats[0].holder,null);
 assert.throws(()=>a.act(a.seat()),{code:'SPRING_FORTUNE_VISITED'});
 a.act(a.seat('bamboo'));assert.equal(a.read().boards[2].today.points,2);
 tick(Date.parse('2013-01-26T00:00:00+08:00')-now()-1);
 assert.equal(a.read().boards[2].today.points,2);tick(1);
 assert.equal(a.read().boards[2].today.points,0);
 assert.deepEqual([a.claim().rank,b.claim().rank],[1,2]);
 assert.equal(a.act(a.claim()).receipt.coins,30);
 assert.equal(b.act(b.claim()).receipt.coins,20);
});

test('日榜显示前五和本人，昨日首笔成功领奖才固定名次，迟到的结算不改已发奖励',t=>{
 const x=setup(t),{p,q,db,player,tick}=x;
 const people=[p,q,...['夏天','秋水','冬雪','东风','南风'].map(player)];
 for(const a of people){a.act(a.seat());tick(60000);}
 const last=people.at(-1);assert.equal(last.read().boards[2].today.rank,7);
 assert.equal(last.read().boards[2].today.top.length,5);
 tick(day);
 const bd=()=>db.prepare('SELECT count(*) n FROM spring_day_places').get().n;
 const old=p.claim();
 assert.throws(()=>p.act({...old,rank:7}),{code:'SPRING_FORTUNE_RANK'});assert.equal(bd(),0);
 assert.equal(last.act(last.claim()).receipt.coins,10);assert.equal(bd(),7);
 // Simulate a late completion assigned to a prior day by its source.
 tick(-day);q.act(q.seat('orchid'));tick(day);
 assert.deepEqual([q.claim().points,q.claim().rank],[1,2]);
 assert.equal(p.act(old).receipt.coins,30);
 const stale=q.claim();tick(day);
 assert.throws(()=>q.act(stale),{code:'SPRING_FORTUNE_DAY'});
 assert.equal(p.act(old).replayed,true);
});

test('只用当前站台和现场，拒绝带奖品的请求，重复、丢包、重启与余额上限',async t=>{
 const x=setup(t),{p,q,db,tick,store,pause}=x,call=await activityApi(t,x);
 const post=b=>call(p,path+'/action',b);
 assert.equal((await call(null,path)).status,401);
 assert.equal((await call(p,path+'?day=0')).status,400);
 const seat=p.seat();
 for(const patch of [{action:'score'},{points:100},{server:'1'},{requestId:'abc'},{confirmed:0},
    {round:-1},{spot:'other'},{version:2},{actFor:q.account},{prize:'pin'}]){
  assert.equal((await post({...seat,...patch})).status,400);
 }
 assert.throws(()=>store.springFortuneAction(p.account,seat,{sessionId:'old'}),{code:'FESTIVAL_ROOM'});
 p.visit('1');assert.equal((await post(seat)).status,409);assert.equal((await call(p,path)).status,409);
 p.visit(plaza,20);assert.equal((await post(seat)).status,409);
 p.visit(plaza);pause(true);assert.equal((await post(seat)).status,503);pause(false);
 const double=async b=>{
  const both=await Promise.all([post(b),post({...b})]);
  assert.deepEqual(both.map(r=>r.status),[200,200]);assert.deepEqual(both.map(r=>r.replayed).sort(),[false,true]);
  assert.deepEqual(both[0].receipt,both[1].receipt);return both[0].receipt;
 };
 await double(seat);
 assert.throws(()=>p.act({...seat,spot:'orchid'}),{code:'SPRING_FORTUNE_CONFLICT'});
 tick(day);
 const claim=p.claim(),set=n=>db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(n,p.account);
 set(999999999);assert.throws(()=>p.act(claim),{code:'SPRING_FORTUNE_BALANCE'});
 assert.equal(p.read().tickets,0);set(3000);
 const r=await double(claim);
 assert.equal(p.profile().coins,3030);assert.equal(r.ticketId,p.read().next);
 assert.throws(()=>p.act({...claim,requestId:randomUUID()}),{code:'SPRING_FORTUNE_TAKEN'});
 const spin=p.draw();assert.throws(()=>q.act(spin),{code:'SPRING_FORTUNE_TICKET'});
 assert.throws(()=>p.act({...spin,prize:'doll'}),{code:'SPRING_FORTUNE_INPUT'});
 const prize=await double(spin);
 assert.throws(()=>p.act({...spin,requestId:randomUUID()}),{code:'SPRING_FORTUNE_TICKET'});
 assert.equal(p.read().tickets,0);assert.equal(p.read().collection[prize.prize],1);
 const fresh=createStore({filename:x.filename,now:x.now,getLiveActor:k=>x.actors.get(k)});
 try{
  const query=b=>fresh.springFortuneAction(p.account,b,p.context);
  assert.equal(query(seat).replayed,true);assert.deepEqual(query(claim).receipt,r);
  assert.deepEqual(query(spin).receipt,prize);assert.deepEqual(query(spin).fortune,p.read());
  assert.equal(query(spin).profile.coins,3030);
 }finally{fresh.close();}
});

test('占位、排名、盒币、券与纪念册随收据一起提交，任何一笔回执写失败都能重新确认',t=>{
 const {p,db,tick}=setup(t);
 function failAndRetry(b){
  const start=p.read(),profile=p.profile();
  db.exec("CREATE TRIGGER fail_spring BEFORE INSERT ON spring_fortune_orders BEGIN SELECT RAISE(ABORT,'stop spring'); END");
  assert.throws(()=>p.act(b),/stop spring/);db.exec('DROP TRIGGER fail_spring');
  assert.deepEqual(p.read(),start);assert.deepEqual(p.profile(),profile);
  if(b.action==='claimRank')assert.equal(db.prepare('SELECT count(*) n FROM spring_day_places').get().n,0);
  assert.equal(p.act(b).replayed,false);assert.equal(p.act(b).replayed,true);
 }
 failAndRetry(p.seat());tick(day);failAndRetry(p.claim());failAndRetry(p.draw());
 assert.equal(p.read().tickets,0);assert.equal(p.profile().coins,3030);
});

test('特辑进宝地，核对位置和余额，补查原单后只消耗一张券，离开回到特辑',async t=>{
 const x=setup(t),{p,tick,store}=x;
 const panel=(name='spring-fortune',hash='')=>counter(name,plaza,hash,{},p.profile());
 const hub=panel('festival','#special');await hub.reply(store.getFestival(p.account,p.context));
 hub.btn('蛇年运势').click();assert.equal(hub.messages[0].destination,'fortune');assert.equal(hub.messages[0].target.account,p.account);
 const ui=panel();
 const read=()=>store.getSpringFortune(p.account,p.context),send=()=>p.act(ui.requests.at(-1).body);
 const tap=name=>{const b=ui.btn(name);assert.ok(b&&!b.disabled,name);b.click();};
 const hint=()=>ui.byId('hint').textContent;
 await ui.reply(read());tap('去占位');tap('占兰位');tap('再想想');assert.equal(ui.requests.length,1);
 tap('占兰位');const yes=ui.btn('确定');yes.click();yes.click();
 assert.equal(ui.requests.length,2);const seat=send();seat.receipt.spot='plum';await ui.reply(seat);
 tap('核对收据');await ui.reply(send());assert.ok(ui.btn('占兰位').disabled);assert.match(hint(),/已查到原收据/);
 tick(day);tap('刷新');await ui.reply(read());tap('四项日榜');tap('昨日');
 tap('领奖 · 30 盒币');tap('确定');const claim=send();claim.profile.coins++;await ui.reply(claim);
 assert.equal(ui.adopted.length,0);tap('核对收据');await ui.reply(send());
 assert.equal(ui.adopted.length,1);assert.equal(ui.adopted[0].coins,3030);assert.ok(ui.btn('已领取').disabled);
 tap('幸运大转盘');tap('用一张券抽奖');tap('确定');const body=ui.requests.at(-1).body;
 const bad=send();bad.receipt.prize='unknown';await ui.reply(bad);
 tap('核对收据');assert.deepEqual(ui.requests.at(-1).body,body);await ui.reply(send());
 assert.equal(ui.btn('用一张券抽奖'),undefined);assert.equal(ui.adopted.length,1);assert.equal(p.read().tickets,0);
 tap('新年特辑');assert.equal(ui.messages.at(-1).destination,'festival');
});
test('上榜记录和花位须来自同一广场，同一人的数据对不上时不开放领奖或抽奖',async t=>{
 const {p,q,store,tick}=setup(t);
 p.act(p.seat('plum'));tick(day);
 const read=()=>store.getSpringFortune(p.account,p.context);
 for(const edit of [f=>f.day++,f=>f.account=q.account,f=>f.server++,f=>f.seats[0].visited=true,
  f=>f.boards[2].yesterday.coins=300,f=>f.boards[2].yesterday.top[0].points++,f=>f.tickets=2,
  f=>f.collection.mask=-1,f=>f.next=randomUUID(),f=>f.boards[1].track='luck']){
  const ui=counter('spring-fortune',plaza,'',{},p.profile()),bad=read();edit(bad.fortune);
  await ui.reply(bad);assert.ok(ui.btn('刷新'));assert.equal(ui.btn('四项日榜'),undefined);
  assert.equal(ui.btn('领奖 · 30 盒币'),undefined);assert.equal(ui.btn('幸运大转盘'),undefined);
  ui.btn('刷新').click();await ui.reply(read());assert.ok(ui.btn('领奖 · 30 盒币'));
 }
});
test('今日榜指路只从新春广场前往对应活动，不提交占位、比赛、战斗或播种',async t=>{
 const {p,store}=setup(t);
 for(const [name,label,target] of [['福气点','去跑跑车库','garage'],['财气点','去我的农场','farm'],['运气点','去隐卫道场','meditationRoom']]){
  const ui=counter('spring-fortune',plaza,'',{},p.profile());await ui.reply(store.getSpringFortune(p.account,p.context));
  ui.btn('查看'+name+'榜').click();ui.btn(label).click();
  assert.equal(ui.messages.at(-1).destination,target);assert.equal(ui.messages.at(-1).target.scene,plaza);
  assert.equal(ui.requests.length,1);
 }
});
