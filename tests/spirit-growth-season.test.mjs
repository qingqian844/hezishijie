import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {SPIRIT_RULES} from '../server/spirit-catalog.mjs';
import {growthCalendar} from '../server/spirit-growth-season.mjs';
import {growthLeague,opens,ends,day} from './helpers/spirit-growth-season.mjs';
import {activityApi} from './helpers/scene-activity.mjs';

test('精灵成长季 · 盒报日期按北京时间，零点前后与跨年，开打和获胜须在同届',t=>{
 const x=growthLeague(t),{at,play}=x;
 const next=Date.parse('2014-05-16T00:00:00+08:00');
 assert.equal(growthCalendar(opens-1).phase,'waiting');
 assert.deepEqual(growthCalendar(opens),{year:2013,start:opens,end:ends,next,phase:'active'});
 assert.equal(growthCalendar(ends-1).phase,'active');assert.equal(growthCalendar(ends).phase,'finished');
 assert.equal(growthCalendar(next-1).year,2013);assert.equal(growthCalendar(next).year,2014);
 for(const [start,stop,points] of [[opens-1,opens,0],[opens,opens+1,1],[ends-2,ends-1,1],[ends-1,ends,0],[ends,ends+1,0]]){
  at(start);const p=play(),fight=p.start();at(stop);
  const {reward}=p.finish(fight);
  assert.ok(reward.xp>0);assert.equal(reward.growth?.stars??0,points);
  assert.equal(p.board().mine?.stars??0,points);
 }
});

test('精灵成长季 · 试炼场一胜同记第一颗星和第五季勇气之翼。回合冲突、旧战斗、中止和资料注入不计入第二次',async t=>{
 const x=growthLeague(t),{play,db}=x,p=play();
 const api=await activityApi(t,x),act=q=>api(p,'spirits/action',q);
 p.join();assert.equal(p.sports().wings.current,'course');
 for(const patch of [{stars:99},{growth:{}},{growthStart:{}},{level:18},{win:true}]){
  assert.equal((await act({...p.open(),...patch})).status,400);
 }
 let f=p.start();
 const stamp=f.growthStart;assert.equal(stamp.kind,'course');
 assert.equal(p.board().mine,null);
 while(f.status==='active'){
  const cmd=p.move(f),data=await act(cmd);assert.equal(data.status,200);
  f=data.spirits.fight;
  assert.ok((await act(cmd)).status>=400);
 }
 assert.equal(f.status,'won');assert.equal(f.reward.sports.amount,20);
 assert.deepEqual(f.reward.growth,{...stamp,at:x.now(),source:f.fightId,stars:1});
 assert.equal(p.sports().wings.now.matches[1].me.points,20);
 assert.deepEqual(p.board().mine,{place:1,stars:1});assert.equal(p.board().last.source,f.fightId);
 const a=play('枫叶'),old=a.start();
 db.prepare("UPDATE spirit_state SET data=json_remove(data,'$.fight.growthStart') WHERE account=?").run(a.account);
 assert.equal(a.finish(old).reward.growth,undefined);assert.equal(a.board().mine,null);
 const b=play('春树'),retire=b.start();
 b.pet({action:'abandonFight',fightId:retire.fightId});assert.equal(b.board().last,null);
 assert.equal(db.prepare('SELECT count(*) n FROM spirit_growth_matches').get().n,1);
});

test('精灵成长季 · 镜像光点初胜和米诺手册的实战，反馈与原战利品并存，常规练习不计',t=>{
 const {play}=growthLeague(t);
 for(const kind of ['mirror','mino','tutorial','trial']){
  const p=play(),{instanceId}=p;
  let cmd={instanceId,action:'startFight',mode:kind};
  if(kind==='mirror'){
   p.visit('mirrorWetland',1,'');cmd.point='100001';
  }else if(kind==='mino'){
   p.visit('trialCave');const {day,used,id}=p.read().mino;
   p.pet({action:'startMino',day,used,previous:id,server:1,confirmed:true});
   p.visit('trialWood');
   cmd={...cmd,mode:'trial',mino:p.read().mino.gates.find(g=>g.scene==='trialWood').next.ticket};
  }
  const f=p.finish(p.start(cmd));
  if(kind==='mino'){assert.ok(f.trialCompletion);assert.equal(p.read().mino.gates.find(g=>g.scene==='trialWood').count,1);}
  p.visit();
  if(['trial','tutorial'].includes(kind)){
   assert.equal(f.reward.growth,undefined);assert.equal(p.board().mine,null);
  }else{
   assert.equal(f.reward.growth.kind,kind);assert.ok(f.reward.xp>0);
   assert.deepEqual(p.board().summary,{[kind]:{wins:1,stars:1}});
   assert.equal(p.board().last.source,f.fightId);
  }
 }
});

for(const summer of [false,true])test(summer?'精灵战斗奶瓶 · 好友切磋胜利依开场等级得一或三个，未得成长星也发放，陪练不记':
 '精灵成长季 · 好友陪练读取双方开场等级，越级得两星，挑战低等级对手有落空机会，主人不扣体力',t=>{
 for(const [raise,roll,stars] of [['host',0,2],['guest',0,1],['guest',3,0]]){
  const x=growthLeague(t),{play,store}=x;
  if(summer)x.at(Date.parse('2027-05-16T12:00:00+08:00'));
  const a=play('夏日桃子'),b=play('春日梨子',1,'seedBaby');
  const p=raise==='host'?b:a;
  x.roll(roll);
  const start=store.spiritRetreatAction(p.account,{action:'enter',confirmed:true,server:1,version:1,
   mode:'ordinary',instanceId:p.instanceId,expectedRevision:p.profile().revision,requestId:randomUUID()},p.context);
  x.tick(600000);store.spiritRetreatAction(p.account,{action:'take',server:1,version:1,confirmed:true,
   requestId:randomUUID(),runId:start.receipt.run.runId},p.context);
  store.respondFriend(b.account,store.requestFriend(a.account,b.account).request.id,'accept');
  const instanceId=b.instanceId;
  b.pet({action:'store',instanceId});b.pet({action:'train',instanceId});
  store.changeSpiritDoor(b.account,{enabled:true,revision:store.getSpiritVisits(b.account,b.context).revision},b.context);
  a.visit('spiritRoom',1,b.account);
  const {practice,training:[task]}=b.read();
  b.pet({action:'shareTraining',instanceId,startedAt:task.startedAt,enabled:true,audience:'friends',door:practice.door,
   week:practice.week,previous:null});
  const before=b.read().owned,[rival]=store.spiritDisplayFor(a.account,b.account);
  const f=a.finish(a.start({action:'startFight',mode:'friendship',owner:b.account,instanceId:a.instanceId,challenge:rival.challenge}));
  assert.equal(f.reward.xp,50);assert.equal(f.reward.growth.kind,'friendship');
  assert.equal(f.reward.growth.stars,stars);assert.equal(x.calls(),raise==='host'?0:1);
  if(raise==='host')assert.equal(f.reward.growth.level,1);
  assert.deepEqual(b.read().owned,before);assert.equal(b.board().mine,null);
  assert.throws(a.board,{code:'GROWTH_SEASON_HOME'});a.visit();
  assert.deepEqual(a.board().summary,{friendship:{wins:1,stars}});
  assert.equal(a.board().mine?.stars??0,stars);assert.equal(a.board().last.stars,stars);
  if(!summer){assert.equal(f.bottles,undefined);continue;}
  const amount=raise==='host'?3:1;
  assert.equal(f.bottles.battle,'friendship');assert.equal(f.bottles.amount,amount);
  assert.equal(f.bottles.lit,true);
  const sheet=p=>store.getSpiritParadise(p.account,p.context).paradise;
  a.visit('home');b.visit('home');
  assert.deepEqual(sheet(a).battles.tally,{friendship:{wins:1,amount}});
  assert.deepEqual(sheet(a).board.today.mine,{place:1,amount});
  assert.equal(sheet(b).board.today.mine,null);assert.deepEqual(sheet(b).battles.tally,{});
  assert.equal(store.getSummerStars(b.account,b.context).summerStars.bottles,0);
 }
});

test('精灵成长季 · 一百零一个测试角色分别闯关后同分。跨站合榜，双向屏蔽保留名次，第一百名限领一颗，榜外不发',async t=>{
 const x=growthLeague(t),{play,tick,at,store,actors,db}=x;
 at(ends-60000);
 const group=Array.from({length:101},(_,i)=>{
  const p=play('小树'+String.fromCharCode(65+Math.floor(i/26),65+i%26),i%2?20:1);
  p.finish();tick();return p;
 });
 const first=group[0],winner=group[99],out=group[100],board=winner.board();
 assert.equal(board.rows.length,100);assert.equal(board.rows[99].mine,true);
 assert.equal(board.mine.place,100);assert.equal(out.board().mine.place,101);
 assert.equal(board.ready,false);assert.throws(()=>winner.claim(winner.order()),{code:'GROWTH_SEASON_TIME'});
 store.blockFriend(first.account,winner.account);store.blockFriend(winner.account,group[1].account);
 assert.deepEqual(winner.board().rows.slice(0,2).map(r=>r.name),[null,null]);
 assert.equal(winner.board().rows[2].name,'小树AC');
 assert.ok(!JSON.stringify(winner.board()).includes(first.account));
 at(ends);assert.equal(winner.board().ready,true);assert.equal(out.board().ready,false);
 assert.throws(()=>out.claim({...out.order(),expectedPlace:100}),{code:'GROWTH_SEASON_PLACE'});
 const call=await activityApi(t,x),route='spirits/growth-season',post=q=>call(winner,route+'/action',q);
 assert.equal((await call(null,route)).status,401);
 assert.equal((await call(winner,route+'?account='+first.account)).status,400);
 assert.equal((await call(winner,route)).growthSeason.mine.place,100);
 const order=winner.order(),balance=winner.profile().coins;
 for(const patch of [{year:2012},{confirmed:false},{expectedPlace:1},{expectedStars:99},{server:1},
   {version:9},{expectedRevision:0},{id:'teddyBear'},{free:true},{price:0},{account:out.account}])
  assert.ok((await post({...order,...patch})).status>=400);
 const both=await Promise.all([post(order),post(order)]);
 assert.equal(both[0].status,200);assert.deepEqual(both[0].receipt,both[1].receipt);
 assert.equal(both.filter(r=>r.replayed).length,1);
 const {receipt}=both[0];assert.equal(receipt.place,100);assert.equal(receipt.id,'teddyBear');
 assert.equal(winner.profile().coins,balance);assert.equal(winner.read().eggs.length,1);
 assert.equal(winner.read().eggs[0].startedAt,null);
 assert.throws(()=>winner.claim({...order,expectedStars:9}),{code:'GROWTH_SEASON_REUSED'});
 assert.throws(()=>winner.claim(winner.order()),{code:'GROWTH_SEASON_CLAIMED'});
 const {account,context}=winner;
 const again=createStore({filename:x.filename,now:x.now,getLiveActor:a=>actors.get(a)});
 try{
  assert.deepEqual(again.getSpiritGrowthSeason(account,context).growthSeason.prize,receipt);
  assert.equal(again.claimSpiritGrowthSeason(account,order,context).replayed,true);
 }finally{again.close();}
 const {eggId}=receipt;winner.pet({action:'startHatch',eggId});tick(5000);winner.pet({action:'hatch',eggId});
 assert.equal(winner.board().eggId,null);assert.equal(winner.read().owned.at(-1).id,'teddyBear');
 assert.equal(winner.claim(order).replayed,true);assert.equal(winner.read().eggs.length,0);
 assert.equal(db.prepare('SELECT count(*) n FROM spirit_growth_prizes').get().n,1);
 const old=first.order();at(board.next);
 assert.equal(winner.board().year,2014);assert.equal(winner.board().prize,null);assert.equal(winner.board().mine,null);
 assert.throws(()=>first.claim(old),{code:'GROWTH_SEASON_TIME'});
 assert.equal(winner.claim(order).receipt.year,2013);
 assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});

test('精灵成长季 · 不在本人小屋或仓库已满时不领，维护、升级、并发和事务失败都不提前写入奖品',t=>{
 const g=growthLeague(t),{play,db,at,pause,actors}=g;at(ends-1000);
 const p=play(),other=play('石榴');p.finish();at(ends);
 const body=p.order(),actor=actors.get(p.account);
 for(const patch of [{owner:other.account},{server:20},{teamId:1},{spiritInteraction:true}]){
  actors.set(p.account,{...actor,...patch});
  assert.throws(p.board,{code:'GROWTH_SEASON_HOME'});
  assert.throws(()=>p.claim(body),{code:'GROWTH_SEASON_HOME'});
 }
 actors.set(p.account,actor);
 pause(true);assert.throws(()=>p.claim(body),{code:'GROWTH_SEASON_DRAIN'});pause(false);
 const boxes=Array.from({length:SPIRIT_RULES.maxOwned-1},()=>({
  eggId:randomUUID(),id:'seedBaby',manual:true,startedAt:null,readyAt:null,starter:false
 }));
 const set=db.prepare("UPDATE spirit_state SET data=json_set(data,'$.eggs',json(?)) WHERE account=?");
 set.run(JSON.stringify(boxes),p.account);assert.equal(p.board().space,false);
 assert.throws(()=>p.claim(body),{code:'GROWTH_SEASON_SPACE'});assert.equal(p.board().prize,null);
 set.run('[]',p.account);
 const before=p.profile();
 db.exec("CREATE TRIGGER block_prize BEFORE UPDATE ON spirit_state BEGIN SELECT RAISE(ABORT,'store stopped'); END");
 assert.throws(()=>p.claim(body),/store stopped/);db.exec('DROP TRIGGER block_prize');
 assert.deepEqual(p.profile(),before);assert.equal(p.board().prize,null);assert.equal(p.read().eggs.length,0);
 assert.equal(p.claim(body).receipt.id,'teddyBear');pause(true);
 assert.ok(p.claim(body).replayed);assert.equal(p.read().eggs.length,1);
});

test('精灵成长季 · 记星失败同时退回战斗回合、体力、经验、指南针和第五季积分',t=>{
 const {play,db}=growthLeague(t),p=play();p.join();
 let f=p.start();
 while(f.enemy.hp>25)f=p.pet(p.move(f)).spirits.fight;
 const before=p.read(),profile=p.profile(),wings=p.sports().wings;
 db.exec("CREATE TRIGGER block_stars BEFORE INSERT ON spirit_growth_matches BEGIN SELECT RAISE(ABORT,'stars stopped'); END");
 assert.throws(()=>p.pet(p.move(f)),/stars stopped/);
 db.exec('DROP TRIGGER block_stars');
 assert.deepEqual(p.read(),before);assert.deepEqual(p.profile(),profile);
 assert.deepEqual(p.sports().wings,wings);assert.equal(p.board().mine,null);
 assert.equal(p.finish(f).reward.growth.stars,1);assert.equal(p.board().mine.stars,1);
});
