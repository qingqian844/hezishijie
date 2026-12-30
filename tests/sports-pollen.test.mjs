import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {LIFE_RULES} from '../server/life-catalog.mjs';
import counter from './helpers/scene-counter.cjs';

const day=86400000,duration=LIFE_RULES.butterflyDurationMs;
function setup(t,{joined=true}={}){
 const x=sceneActivity(t),{db,store,actors,tick,now}=x;
 const a=x.player('小雨蝶','1'),b=x.player('风铃草','1'),{account,context}=a;
 const read=(p=a)=>store.getSports(p.account,p.context).sports;
 const week=read().wings.now.week;
 const at=ms=>tick(week+ms-now());
 const farm=(p=a,owner=p,server=20)=>{
   store.savePosition(p.account,{scene:'farm',server,visitOwner:owner.account});
   actors.set(p.account,{account:p.account,server,scene:'farm',owner:owner.account,sessionId:p.context.sessionId});
 };
 const join=()=>{
   a.visit('1');
   store.sportsAction(account,{action:'join',answers:[0,0,3],ticket:read().ticket,requestId:randomUUID()},context);
   farm();
 };
 store.respondFriend(b.account,store.requestFriend(account,b.account).request.id,'accept');
 farm();farm(b);
 const act=(action,fields={},p=a)=>store.farmAction(p.account,{action,...fields},p.context);
 const cropId='22000001';
 act('buy',{quantity:2,cropId});
 for(let plot=0;plot<2;plot++)act('sow',{plot,cropId});
 tick(180010);
 for(let plot=0;plot<2;plot++)act('harvest',{plot});
 act('sell',{cropId,quantity:15});
 if(joined)join();
 const summon=(kind='blue')=>act('summonButterfly',{kind,requestId:randomUUID()}).butterfly.id;
 const send=butterflyId=>act('butterfly',{owner:b.account,butterflyId});
 const take=(butterflyId,p=a)=>act('collectPollen',{butterflyId},p);
 const own=()=>store.getFarm(account).farm.pollen;
 const book=()=>db.prepare('SELECT * FROM sports_wings WHERE account=?').all(account);
 const bonus=(id,key)=>db.prepare('UPDATE farm_pollen_trips SET bonus=? WHERE id=?').run(key,id);
 const me=()=>read().wings.now.matches[2].me;
 return {...x,a,b,context,account,week,at,act,join,read,farm,send,summon,take,own,book,bonus,me};
}

test('花粉大采集 · 收粉才记分，实收含减速和多色，多次重放、重开、跨站和访客不重复',async t=>{
 const x=setup(t),{a,b,account,context,store,act,read,at,week,me,own,summon,send,take,farm,book,bonus,tick}=x;
 const request=await activityApi(t,x),post=(p,body)=>request(p,'farm/action',body);
 at(5*day-1);assert.equal(read().wings.current,'course');assert.equal(own().wings,undefined);
 at(5*day);assert.equal(read().wings.current,'pollen');assert.equal(read().wings.closes,week+7*day);
 assert.deepEqual(read().wings.now.matches.map(r=>r.id),['rush','course','pollen']);
 const id=summon();
 const release={action:'butterfly',owner:b.account,butterflyId:id};
 assert.equal((await post(a,{...release,wingWeek:week})).status,400);
 const before=own().stock;
 const visit=(await post(a,release)).visit;
 assert.equal(visit.id,id);assert.equal(visit.expiresAt,week+day*5+duration);
 assert.equal(me().plays,0);assert.equal(own().wings.total,0);
 assert.throws(()=>take(id),e=>e.code==='POLLEN_PENDING');
 bonus(id,'seven');
 const other=store.getFarm(b.account,account).farm;
 assert.equal(other.pollen,undefined);
 act('slowButterfly',{butterflyId:id},b);
 assert.equal(book().length,0);
 tick(duration);
 assert.throws(()=>take(id,b),e=>e.code==='POLLEN_TRIP');
 const collect={action:'collectPollen',butterflyId:id};
 for(const patch of [{amount:5},{source:id},{sports:{}},{gains:{red:1}},{requestId:randomUUID()}])
   assert.equal((await post(a,{...collect,...patch})).status,400);
 const first=await post(a,collect),{pollenHarvest:h}=first;
 assert.equal(first.status,200);assert.equal(first.replayed,false);
 assert.deepEqual(h.gains,{white:1,seven:1});assert.equal(h.reduced,true);
 assert.deepEqual(h.sports,{kind:'pollen',itemId:'60015',week,source:'pollen:'+id,amount:2,total:2,plays:1});
 assert.deepEqual(own().stock,{...before,white:1,seven:1});
 assert.deepEqual(me(),{points:2,plays:1,rank:1});assert.equal(book()[0].points,20);
 const again=take(id);assert.equal(again.replayed,true);assert.equal(again.receiptId,first.receiptId);
 assert.deepEqual(again.pollenHarvest,h);
 const red=summon('pearl');farm(a,b);send(red);bonus(red,'three');
 tick(duration);assert.throws(()=>take(red),e=>e.code==='POLLEN_OWNER');
 farm(a,a,1);
 const second=take(red).pollenHarvest;
 assert.deepEqual(second.gains,{red:2,three:1});assert.equal(second.sports.total,5);
 assert.deepEqual(own().wings,{week,total:5,plays:2});
 const current=read(),mine=current.wings.now.board.find(r=>r.id===current.team);
 assert.equal(mine.points,5);assert.equal(mine.rank,null);
 assert.ok(read().wings.now.matches.slice(0,2).every(r=>r.me.points===0));
 assert.ok([read().season,read().happy,read().unity,read().diamonds].every(s=>s.now.matches.every(r=>!r.me.points)));
 const boot=createStore({filename:x.filename,now:x.now,getLiveActor:a=>x.actors.get(a)});
 try{
   const replay=boot.farmAction(account,collect,context);
   assert.equal(replay.receiptId,first.receiptId);assert.deepEqual(replay.pollenHarvest,h);
   assert.deepEqual(replay.farm.pollen.wings,{week,total:5,plays:2});
 }finally{boot.close();}
 at(7*day-1);assert.equal(read().wings.current,'pollen');
 at(7*day);const s=read();
 assert.equal(s.wings.current,null);assert.equal(own().wings,undefined);
 assert.equal(s.wings.last.matches[2].me.points,5);
 assert.equal(s.wings.last.board[0].cups[0],1);
 assert.equal(s.cups.last.total,15);assert.equal(s.cups.last.closed,15);
 assert.equal(s.finale.eligible,true);assert.equal(s.prizes.last.entered,false);
 assert.equal(me().points,0);assert.equal(take(id).replayed,true);
 assert.equal(book().length,2);
});

test('花粉大采集 · 赛外、加入前、跨赛段和跨周仅收花粉，原有收据不追记',t=>{
 const x=setup(t,{joined:false}),{week,tick,at,own,read,join,summon,send,take,bonus,book}=x;
 const release=()=>{const id=summon('ring');send(id);bonus(id,null);return id;};
 at(5*day);const outsider=release();tick(duration);
 assert.equal(take(outsider).pollenHarvest.sports,undefined);
 const early=release();tick(1);join();tick(duration);
 assert.equal(take(early).pollenHarvest.sports,undefined);
 assert.equal(take(outsider).replayed,true);
 at(7*day-1);
 const end=release();tick(duration);assert.equal(take(end).pollenHarvest.sports,undefined);
 at(12*day-1);
 const pending=release();tick(duration);
 assert.equal(read().wings.current,'pollen');assert.equal(take(pending).pollenHarvest.sports,undefined);
 assert.equal(own().stock.purple,8);assert.equal(book().length,0);
 assert.deepEqual(own().wings,{week:week+7*day,total:0,plays:0});
});

test('花粉大采集 · 北京时间早八点恢复的是农场放飞次数，第六次同段收粉仍按实收份数入榜',t=>{
 const {act,at,tick,own,summon,send,take,bonus,me,book,read}=setup(t);
 act('sell',{cropId:'22000001',quantity:3});
 const reset=day*5+8*3600000;
 at(reset-duration-1);
 const ids=Array.from({length:5},()=>{
  const id=summon();send(id);bonus(id,null);return id;
 });
 at(reset-1);
 for(const id of ids)assert.equal(take(id).pollenHarvest.sports.amount,2);
 const extra=summon(),before=own();
 assert.equal(before.releasesLeft,0);
 assert.throws(()=>send(extra),e=>e.code==='BUTTERFLY_DAILY_LIMIT'&&/北京时间.*8 点/.test(e.message));
 assert.deepEqual(own(),before);assert.equal(me().points,10);
 tick(1);assert.equal(own().releasesLeft,5);
 send(extra);bonus(extra,null);tick(duration);
 assert.equal(take(extra).pollenHarvest.sports.total,12);
 assert.equal(own().releasesLeft,4);assert.equal(own().stock.white,12);
 assert.equal(me().plays,6);assert.equal(book().length,6);
 assert.equal(read().wings.now.matches[2].rows[0].points,12);
});

test('花粉大采集 · 限实时本人农场，记分或存收据失败整笔撤回，收粉后不吞库存',t=>{
 const x=setup(t),{account,actors,db,tick,at,book,me,summon,send,take,own,bonus}=x;
 at(5*day);
 const id=summon(),live=actors.get(account);
 actors.delete(account);assert.throws(()=>send(id),e=>e.code==='SPORTS_FARM_ROOM');
 actors.set(account,live);send(id);bonus(id,null);tick(duration);
 const before=own();
 live.server=1;
 assert.throws(()=>take(id),e=>e.code==='SPORTS_FARM_ROOM');live.server=20;
 for(const table of ['sports_wings','farm_receipts']){
   db.exec("CREATE TRIGGER refuse_score BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(ABORT,'test rollback'); END");
   assert.throws(()=>take(id),/test rollback/);
   db.exec('DROP TRIGGER refuse_score');
   assert.equal(book().length,0);assert.deepEqual(own(),before);
 }
 assert.equal(take(id).pollenHarvest.sports.amount,2);
 assert.equal(own().stock.white,2);assert.equal(me().plays,1);
});

test('花粉大采集 · 公告及农场奖杯直达同一榜，跨日只练习，不能凭跳转得分',async t=>{
 const {store,a,at,me}=setup(t);
 for(const [d,hash] of [[1,'#wings-pollen'],[5,'#farm'],[6,'#wings']]){
  at(d*day);
  const ui=counter('sports','farm',hash,{},a.profile());
  await ui.reply(store.getSports(a.account,a.context));
  assert.equal(ui.btn('花粉大采集').attrs['aria-pressed'],'true');
  assert.match(ui.byId('title').textContent,/勇气之翼分榜/);
  assert.match(ui.byId('hint').textContent,/本地重温/);
  assert.equal(ui.byId('hint').textContent.includes('不计分'),d===1);
  ui.btn('去蝴蝶之家').click();
  const msg=ui.messages.at(-1);assert.equal(msg.destination,'pollen');assert.equal(msg.rule,'sports');
  assert.equal(msg.target.account,a.account);assert.equal(ui.requests.length,1);
  assert.equal(me().points,0);
 }
});

for(const joinedFirst of [false,true])for(const gap of [0,1]){
 test('花粉大采集 · '+(joinedFirst?'先报名后放飞':'先放飞后报名')+'，'+(gap?'相差 1 毫秒':'同一毫秒')+'，跨日收粉按放飞时资格',t=>{
  const {a,week,now,tick,at,farm,read,join,summon,send,take,bonus,own,me,book}=setup(t,{joined:false});
  at(6*day-Math.floor(duration/2)); // 周二夜里放飞，周三同赛段收粉。
  const id=summon('blue'),first=now();
  if(joinedFirst){join();tick(gap);}
  const {visit}=send(id);
  if(!joinedFirst){tick(gap);join();}
  assert.equal(visit.createdAt,first+(joinedFirst?gap:0));assert.equal(now(),first+gap);
  bonus(id,'seven');
  assert.deepEqual(me(),{points:0,plays:0,rank:null});
  farm(a,a,1);tick(duration);
  const result=take(id),again=take(id),h=result.pollenHarvest;
  assert.equal(result.replayed,false);assert.equal(again.replayed,true);
  assert.equal(again.receiptId,result.receiptId);assert.deepEqual(again.pollenHarvest,h);
  assert.deepEqual(h.gains,{white:2,seven:1});
  assert.equal(own().stock.white,2);assert.equal(own().stock.seven,1);
  const points=joinedFirst?3:0,plays=joinedFirst?1:0,rank=joinedFirst?1:null;
  assert.deepEqual(me(),{points,plays,rank});
  assert.deepEqual(own().wings,{week,total:points,plays});
  assert.deepEqual(h.sports,joinedFirst?{kind:'pollen',itemId:'60015',week,source:'pollen:'+id,amount:3,total:3,plays:1}:undefined);
  const s=read(),team=s.wings.now.matches[2].rows.find(r=>r.id===s.team);
  assert.equal(team.points,points);assert.equal(team.rank,rank);
  assert.deepEqual(book().map(r=>r.points),joinedFirst?[30]:[]);
 });
}

test('花粉大采集 · 旧档迁移保留可证资格，同刻旧单只收粉，已计分记录不改写',t=>{
 const x=setup(t,{joined:false}),{db,account,context,at,join,summon,send,take,bonus,tick,book}=x;
 at(5*day+3600000);
 const release=()=>{const id=summon('blue');send(id);bonus(id,null);return id;};
 const before=release();join();const signed=release();tick(1);
 const later=release();tick(duration);
 const scored=take(signed);
 assert.equal(scored.pollenHarvest.sports.amount,2);
 // Recreate the pre-upgrade schema on this disposable fixture, keeping the receipt.
 db.exec('ALTER TABLE farm_pollen_trips DROP COLUMN wing_eligible');
 const boot=createStore({filename:x.filename,now:x.now,getLiveActor:a=>x.actors.get(a)});
 try{
  const collect=butterflyId=>boot.farmAction(account,{action:'collectPollen',butterflyId},context);
  const old=collect(before);
  assert.deepEqual(old.pollenHarvest.gains,{white:2});
  assert.equal(old.pollenHarvest.sports,undefined);
  assert.deepEqual(collect(signed).pollenHarvest,scored.pollenHarvest);
  assert.equal(collect(later).pollenHarvest.sports.amount,2);
  assert.equal(book().length,2);
  assert.equal(collect(before).replayed,true);
  assert.equal(boot.getFarm(account).farm.pollen.stock.white,6);
 }finally{boot.close();}
});
test('采粉赶赛 · 五分钟旅程要在闭幕前收取，最后一毫秒和分榜一致',t=>{
 const {week,at,summon,send,take,own,bonus,me,book}=setup(t);
 const closesAt=week+7*day,opensAt=week+5*day,sendBefore=closesAt-duration;
 at(5*day-1);
 assert.deepEqual(own().wingWindow,{week,opensAt,closesAt,sendBefore,joined:true});
 const old=summon();
 send(old);
 at(5*day);
 assert.equal(own().flights[0].wingUntil,null);
 at(7*day-duration-1);
 const onTime=summon();send(onTime);bonus(onTime,null);
 at(7*day-duration);
 const late=summon();send(late);
 const snapshot=own();
 assert.deepEqual(snapshot.flights.map(r=>[r.id,r.wingUntil]),[[old,null],[onTime,closesAt],[late,null]]);
 assert.equal(snapshot.flights[1].expiresAt,closesAt-1);
 assert.equal(snapshot.flights[2].expiresAt,closesAt);
 assert.equal(book().length,0);
 at(7*day-1);
 assert.equal(own().flights[1].wingUntil,closesAt);
 assert.equal(take(onTime).pollenHarvest.sports.amount,2);
 assert.equal(me().plays,1);
 at(7*day);
 assert.equal(own().wingWindow.week,closesAt);
 assert.equal(own().wings,undefined);
 assert.equal(take(late).pollenHarvest.sports,undefined);
 assert.equal(take(old).pollenHarvest.sports,undefined);
 assert.equal(take(onTime).replayed,true);
 assert.equal(book().length,1);
});

test('采粉赶赛 · 访友只看自己能否参赛，未入队和报名同刻的旧蝶不能补记',t=>{
 const {store,a,b,account,db,week,at,own,join,farm,summon,send,take,tick,book}=setup(t,{joined:false});
 at(5*day);
 const id=summon();
 const mine=()=>store.getFarm(account,b.account,a.context);
 farm(a,b,1);
 assert.equal(mine().viewerResources.wingWindow.joined,false);
 send(id);join();
 assert.equal(own().flights[0].wingUntil,null);
 db.prepare('UPDATE farm_pollen_trips SET wing_eligible=NULL WHERE id=?').run(id);
 assert.equal(own().flights[0].wingUntil,null);
 tick(1);
 const current=summon();farm(a,b,1);send(current);
 const visit=mine();
 assert.equal(visit.farm.pollen,undefined);
 assert.deepEqual(visit.viewerResources.wingWindow,own().wingWindow);
 assert.equal(visit.viewerResources.wingWindow.joined,true);
 const other=store.getFarm(b.account,account,b.context);
 assert.equal(other.viewerResources.wingWindow.joined,false);
 assert.equal(other.farm.pollen,undefined);
 assert.ok(!('flights' in other.viewerResources));
 db.prepare('UPDATE farm_pollen_trips SET wing_eligible=NULL WHERE id=?').run(current);
 farm();tick(duration);
 const f=own().flights.find(v=>v.id===current);
 assert.deepEqual(Object.keys(f).sort(),['expiresAt','id','kind','ready','reduced','wingUntil']);
 assert.equal(f.wingUntil,week+7*day);
 assert.equal(book().length,0);
 assert.equal(take(id).pollenHarvest.sports,undefined);
 assert.equal(take(current).pollenHarvest.sports.plays,1);
});
