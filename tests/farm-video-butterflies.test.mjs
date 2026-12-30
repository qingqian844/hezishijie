import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {LIFE_RULES} from '../server/life-catalog.mjs';

const err=code=>({code:'BUTTERFLY_'+code});
const day=86400000,duration=LIFE_RULES.butterflyDurationMs;
const prices=[['blue','灰蝶',6],['pieris','粉蝶',40],['apollo','绢蝶',10],['swallowtail','凤蝶',65],
 ['pearl','珍蝶',20],['tiger','斑蝶',120],['ring','环蝶',30],['morpho','闪蝶',150]];
const check=({requestId,kind})=>({action:'checkVideoButterfly',requestId,kind});
const old=({requestId=randomUUID(),kind='blue'}={})=>({action:'summonButterfly',kind,requestId});
function setup(t){
 let paused=false;
 const x=sceneActivity(t,{isDeploymentDraining:()=>paused}),{store,actors,db}=x;
 const a=x.player('小蓝莓','1'),b=x.player('花园豆','1'),{account}=a;
 function farm(p=a,owner=p,server=1){
  store.savePosition(p.account,{scene:'farm',server,visitOwner:owner.account});
  actors.set(p.account,{account:p.account,server,scene:'farm',owner:owner.account,sessionId:p.context.sessionId});
 }
 const read=(p=a)=>store.getFarm(p.account).farm;
 const send=(q,p=a)=>store.farmAction(p.account,q,p.context);
 const act=(action,fields={},p=a)=>send({action,...fields},p);
 const fly=butterflyId=>act('butterfly',{owner:b.account,butterflyId});
 const take=butterflyId=>act('collectPollen',{butterflyId});
 store.respondFriend(b.account,store.requestFriend(account,b.account).request.id,'accept');
 farm();farm(b);
 // Fixtures below prepare pre-existing farm levels, stocks and saved butterflies only.
 const saved=(delta,p=a)=>{
  read(p);
  const data=JSON.parse(db.prepare('SELECT data FROM farms WHERE account=?').get(p.account).data);
  db.prepare('UPDATE farms SET data=? WHERE account=?').run(JSON.stringify({...data,...delta}),p.account);
 };
 function order(kind='blue',p=a){
  const {kinds,ticket}=read(p).pollen.videoHouse;
  return {action:'summonVideoButterfly',account:p.account,server:p.profile().server,
   kind,unitPrice:kinds.find(r=>r.id===kind).cost,ticket,confirmed:true,requestId:randomUUID()};
 }
 const book=()=>db.prepare("SELECT * FROM farm_receipts WHERE actor=? AND action='summonButterfly'").all(account);
 const join=()=>{
  a.visit('1');
  const {ticket}=store.getSports(account,a.context).sports;
  store.sportsAction(account,{action:'join',answers:[0,0,3],ticket,requestId:randomUUID()},a.context);
  farm();
 };
 const atPollen=(delta=0)=>{
  const {week}=store.getSports(account,a.context).sports.wings.now;
  x.tick(week+day*5+delta-x.now());
 };
 return {...x,a,b,account,farm,read,send,act,fly,take,saved,order,book,join,atPollen,pause:v=>paused=v};
}

test('录像蝶价 · 六级 22 水晶预览八蝶，未确认不扣，实付一只并发重播、换站查单',async t=>{
 const x=setup(t),{a,account,b,read,book,order}=x;
 x.saved({xp:160,magicCrystals:22});
 const before=read(),h=before.pollen.videoHouse;
 assert.equal(before.level,6);assert.equal(before.magicCrystals,22);
 assert.equal(before.pollen.house.capacity,3);assert.equal(h.capacity,2);assert.equal(h.regularCapacity,2);
 assert.equal(h.envoyUntil,null);assert.equal(h.envoySlots,0);assert.deepEqual(h.levels,[1,3,15,25]);
 assert.equal(h.maxLevel,20);assert.deepEqual(h.kinds.map(k=>[k.id,k.name,k.cost]),prices);
 assert.equal(x.store.getFarm(b.account,a.account,b.context).farm.pollen,undefined);
 assert.equal(read().magicCrystals,22);assert.equal(book().length,0);
 const q=order('blue'),http=await activityApi(t,x),post=v=>http(a,'farm/action',v);
 assert.match(q.ticket,/^[0-9a-f]{64}$/);
 assert.equal((await post({...q,confirmed:false})).status,400);assert.equal(book().length,0);
 const no=await post(check(q));assert.equal(no.found,false);assert.equal(no.farm,undefined);
 const out=await Promise.all([post(q),post(q)]);
 assert.deepEqual(out.map(r=>r.status),[200,200]);
 assert.equal(out.filter(r=>r.replayed).length,1);assert.equal(out[0].receiptId,out[1].receiptId);
 const r=out[0];assert.equal(r.mode,'video');assert.equal(r.cost,6);
 assert.equal(r.before,22);assert.equal(r.after,16);assert.equal(r.farm.magicCrystals,16);
 assert.equal(r.viewerResources.magicCrystals,16);assert.equal(r.ticket,undefined);
 assert.deepEqual(read().butterflies,[r.butterfly]);assert.equal(book().length,1);assert.equal(book()[0].crystal_delta,-6);
 x.farm(a,a,20);
 const got=await post(check(q));
 assert.deepEqual(got,{status:200,action:'checkVideoButterfly',account,scene:'farm',server:20,
  kind:'blue',requestId:q.requestId,mode:'video',found:true,replayed:true,receiptId:r.receiptId,
  butterfly:r.butterfly,cost:6,before:22,after:16,saleServer:1});
 assert.equal(x.send(check(q),b).found,false);assert.equal(read().magicCrystals,16);
});

test('录像蝶价 · 原价逐一核实，常规路仍可按三水晶召唤，原号两版互斥',t=>{
 const {saved,read,send,order,book,fly,account,tick}=setup(t);
 const total=prices.reduce((s,r)=>s+r[2],0);saved({xp:5100,magicCrystals:total+3});
 const starter=old({kind:'morpho'}),classic=send(starter);
 assert.equal(classic.cost,3);assert.equal(classic.mode,undefined);
 assert.equal(read().pollen.house.capacity,4);assert.equal(read().pollen.videoHouse.capacity,3);
 assert.throws(()=>send({...order('morpho'),requestId:starter.requestId}),err('CONFLICT'));
 assert.throws(()=>send(check(starter)),err('CONFLICT'));
 const oldCheck=q=>({action:'checkSummonButterfly',kind:q.kind,requestId:q.requestId});
 assert.equal(send(oldCheck(starter)).cost,3);
 // With three regular places, release the earlier stock and keep all eight receipts.
 const issued=[];
 for(const [index,[kind,,cost]] of prices.entries()){
  if(index===4){
   // These two together with the earlier three reach the shared daily limit.
   const stock=read().butterflies;
   for(const b of stock)fly(b.id);
  }
  if(index===5){
   assert.equal(read().pollen.releasesLeft,0);
   assert.throws(()=>fly(issued[4][1].butterfly.id),err('DAILY_LIMIT'));
   tick(day);assert.equal(read().pollen.releasesLeft,5);
  }
  const q=order(kind),before=read().magicCrystals,paid=send(q);
  assert.equal(paid.cost,cost);assert.equal(paid.before,before);assert.equal(paid.after,before-cost);
  assert.equal(send(check(q)).butterfly.kind,kind);
  assert.throws(()=>send(old(q)),err('CONFLICT'));
  assert.throws(()=>send(oldCheck(q)),err('CONFLICT'));
  issued.push([q,paid]);
  if(index<3||index>4)fly(paid.butterfly.id);
 }
 assert.equal(read().pollen.releasesLeft,2);assert.equal(read().magicCrystals,0);
 assert.equal(book().length,9);
 assert.equal(send(issued[0][0]).replayed,true);assert.equal(send(starter).replayed,true);
 assert.equal(book().every(row=>row.owner===account),true);
});

test('录像蝶价 · 余额恰好、少一颗、错误数量、价格和确认字段，最高价不能扣成低价',t=>{
 const x=setup(t),{read,saved,send,order,book}=x;
 saved({magicCrystals:149});
 const q=order('morpho');
 assert.throws(()=>send(q),{code:'CRYSTALS_REQUIRED'});
 for(const patch of [{unitPrice:3},{unitPrice:6},{unitPrice:'150'},{kind:'pearl'},{kind:'fake'},
  {confirmed:false},{confirmed:1},{account:x.b.account},{server:0},{ticket:null},{quantity:1},{requestId:''}])
  assert.throws(()=>send({...q,...patch}),err('REQUEST'));
 for(const key of Object.keys(q).filter(k=>k!=='action')){
  const none={...q};delete none[key];assert.throws(()=>send(none),err('REQUEST'));
 }
 assert.equal(read().magicCrystals,149);assert.equal(book().length,0);
 saved({magicCrystals:150});assert.throws(()=>send(q),err('CHANGED'));
 const full=order('morpho'),paid=send(full);
 assert.equal(paid.before,150);assert.equal(paid.after,0);assert.equal(paid.cost,150);
 assert.equal(paid.butterfly.kind,'morpho');assert.equal(read().magicCrystals,0);
 assert.equal(send(full).receiptId,paid.receiptId);
 assert.throws(()=>send({...full,ticket:'d'.repeat(64)}),err('CONFLICT'));
 assert.throws(()=>send({...full,server:2}),err('CONFLICT'));
 assert.throws(()=>send({...full,kind:'tiger',unitPrice:120}),err('CONFLICT'));
 assert.equal(book().length,1);assert.equal(book()[0].crystal_delta,-150);
});

test('录像蝶价 · 两份旧存档、各级门槛、兼容位超额与提前开启已付权益',t=>{
 const x=setup(t),{a,account,send,read,order,saved,store}=x;
 const cap=()=>read().pollen.videoHouse;
 for(const [xp,level,limit] of [[0,1,1],[29,2,1],[30,3,2],[2199,14,2],[2200,15,3],[5100,20,3],[20000,20,3]]){
  saved({xp});assert.equal(read().level,level);assert.equal(cap().regularCapacity,limit);
 }
 saved({magicCrystals:100,xp:160,butterflies:[{id:'old-untyped',createdAt:x.now()-5000},
  {id:'old-pearl',kind:'pearl',createdAt:x.now()-1000},{id:'old-blue',kind:'blue',createdAt:x.now()}]});
 assert.equal(cap().overflow,1);assert.equal(read().pollen.house.overflow,0);
 assert.throws(()=>send(order('tiger')),err('CAPACITY'));
 const sent=x.fly('old-untyped');assert.equal(sent.visit.kind,'pearl');
 assert.equal(cap().overflow,0);assert.throws(()=>send(order()),err('CAPACITY'));
 x.fly('old-pearl');const paid=send(order('pieris'));
 assert.equal(paid.after,60);assert.equal(read().butterflies[0].id,'old-blue');
 x.tick(duration);assert.equal(x.take('old-untyped').pollenHarvest.kind,'pearl');
 assert.equal(x.take('old-pearl').pollenHarvest.kind,'pearl');
 assert.equal(cap().fastSlot,1);
 const before=order();
 store.exchangeBoxCrystals(account,{requestId:randomUUID(),quantity:1,coinsPerCrystal:1000});
 const unlock={action:'openButterflySlot',slot:4,unitPrice:1,currency:'crystals',requestId:randomUUID()};
 const receipt=send(unlock);assert.equal(receipt.boxCrystals.balance,0);
 assert.equal(cap().fastSlot,4);assert.equal(cap().capacity,4);
 assert.equal(read().pollen.house.capacity,4);assert.throws(()=>send(before),err('CHANGED'));
 assert.equal(send(order()).cost,6);
 assert.equal(send(unlock).replayed,true);assert.equal(store.getBoxCrystals(account).boxCrystals.balance,0);
 assert.equal(a.profile().account,account);
});

test('录像蝶价 · 新号收成挣 22 水晶，报名后在好友农场实放灰蝶，五分钟后实收一次，重登按原单核对',t=>{
 const x=setup(t),{a,b,account,act,read,order,send,fly,take,db,store}=x;
 const cropId='22000001',scores=()=>db.prepare('SELECT points FROM sports_wings WHERE account=?').all(account);
 assert.equal(read().magicCrystals,0);
 act('buy',{cropId,quantity:2});
 for(const plot of [0,1]){
  const {planting}=act('sow',{plot,cropId});
  act('water',planting);act('sun',planting);
 }
 x.tick(180010);for(const plot of [0,1])act('harvest',{plot});
 act('sell',{cropId,quantity:18});assert.equal(read().magicCrystals,22);
 x.join();x.atPollen();
 const paid=order('blue'),r=send(paid),id=r.butterfly.id;assert.equal(r.after,16);
 assert.equal(scores().length,0);assert.equal(read().pollen.wings.plays,0);
 x.farm(a,b);assert.throws(()=>send(order('blue')),{code:'POLLEN_OWNER'});
 const visit=fly(id).visit;assert.equal(visit.kind,'blue');assert.equal(visit.expiresAt,x.now()+duration);
 assert.equal(scores().length,0);assert.throws(()=>fly(id),err('NOT_OWNED'));
 act('slowButterfly',{butterflyId:id},b);
 x.farm(a,a,20);assert.deepEqual(read().butterflies,[]);
 assert.equal(send(paid).replayed,true);assert.equal(read().magicCrystals,16);
 x.tick(duration-1);assert.throws(()=>take(id),{code:'POLLEN_PENDING'});assert.equal(scores().length,0);
 x.tick(1);
 const harvested=take(id),h=harvested.pollenHarvest;
 assert.equal(h.reduced,true);assert.equal(h.kind,'blue');assert.equal(h.gains.white,1);
 const amount=Object.values(h.gains).reduce((a,b)=>a+b,0);
 assert.equal(h.sports.amount,amount);assert.equal(h.sports.source,'pollen:'+id);
 assert.equal(h.sports.plays,1);assert.equal(read().pollen.wings.total,amount);
 assert.equal(take(id).receiptId,harvested.receiptId);assert.deepEqual(read().butterflies,[]);
 assert.equal(scores().length,1);assert.equal(scores()[0].points,10*amount);
 const reopened=createStore({filename:x.filename,now:x.now,getLiveActor:(id,c)=>x.actors.get(id)?.sessionId===c?.sessionId?x.actors.get(id):null});
 try{
  const ctx=reopened.createSession(account);
  x.actors.set(account,{...x.actors.get(account),sessionId:ctx.sessionId});
  const sale=reopened.farmAction(account,check(paid),ctx);
  assert.equal(sale.receiptId,r.receiptId);assert.equal(sale.before,22);assert.equal(sale.after,16);
  assert.equal(sale.saleServer,1);assert.equal(sale.server,20);
  assert.equal(reopened.farmAction(account,paid,ctx).replayed,true);
  const prior=reopened.farmAction(account,{action:'collectPollen',butterflyId:id},ctx);
  assert.equal(prior.receiptId,harvested.receiptId);assert.deepEqual(prior.pollenHarvest,h);
  assert.equal(prior.farm.magicCrystals,16);assert.deepEqual(prior.farm.butterflies,[]);
  assert.equal(scores().length,1);
 }finally{reopened.close();}
});

test('录像蝶价 · 只认放飞当时的报名与周窗，后补报名、提前出发、跨期取回都只得花粉',t=>{
 const x=setup(t),{send,order,read,fly,take}=x;
 x.saved({xp:160,magicCrystals:80});
 x.atPollen(-1);
 const early=send(order('blue')).butterfly.id;fly(early);
 x.tick(1);
 const unjoined=send(order('blue')).butterfly.id;fly(unjoined);
 x.join();x.tick(duration);
 assert.equal(take(early).pollenHarvest.sports,undefined);
 assert.equal(take(unjoined).pollenHarvest.sports,undefined);
 const at=read().pollen.wingWindow;
 x.tick(at.sendBefore-x.now());
 const late=send(order('ring')).butterfly.id;fly(late);x.tick(duration);
 assert.equal(x.now(),at.closesAt);assert.equal(take(late).pollenHarvest.sports,undefined);
 assert.equal(read().pollen.stock.white,4);assert.equal(read().pollen.stock.purple,2);
 assert.equal(x.db.prepare('SELECT count(*) AS n FROM sports_wings WHERE account=?').get(x.account).n,0);
});

test('录像蝶价 · 密使两临时位共用，到点拒绝旧报价，在家超额和已放飞旅程都保留',t=>{
 const x=setup(t),{a,account,store,send,read,order,fly}=x;
 x.saved({xp:160,magicCrystals:200});
 const pre=order();
 a.visit('4');const {day,slot,ticket}=store.getDreamTrial(account,a.context).trial;
 const r=store.dreamTrialAction(account,{action:'claim',day,slot,ticket,requestId:randomUUID(),confirmed:true},a.context);
 const until=r.receipt.expiresAt;x.farm();
 const h=()=>read().pollen.videoHouse;
 assert.equal(h().capacity,4);assert.equal(h().regularCapacity,2);assert.equal(h().envoySlots,2);
 assert.equal(h().envoyUntil,until);assert.equal(read().pollen.house.capacity,5);
 assert.throws(()=>send(pre),err('CHANGED'));
 const originals=[send(old()).butterfly.id,send(order()).butterfly.id,send(order('apollo')).butterfly.id];
 x.tick(until-1-x.now());
 const onRoad=fly(originals.shift()).visit;
 originals.push(send(order('pearl')).butterfly.id);
 const stale=order('blue');x.tick(1);assert.throws(()=>send(stale),err('CHANGED'));
 assert.equal(h().overflow,1);assert.equal(h().capacity,2);
 assert.equal(h().envoySlots,0);assert.equal(h().envoyUntil,null);assert.deepEqual(read().butterflies.map(r=>r.id),originals);
 assert.throws(()=>send(order()),err('CAPACITY'));fly(originals.shift());assert.equal(h().overflow,0);
 assert.throws(()=>send(order()),err('CAPACITY'));fly(originals.shift());assert.equal(send(order()).cost,6);
 x.tick(duration);assert.equal(x.take(onRoad.id).pollenHarvest.id,onRoad.id);
});

test('录像蝶价 · 同一画面不同单仅一张可付，低价先召、角色、站台和会话变动均需重读',async t=>{
 const x=setup(t),{a,b,read,send,order,farm,actors}=x;
 x.saved({xp:2200,magicCrystals:200});
 const q=order('apollo'),same={...q,requestId:randomUUID()};
 const http=await activityApi(t,x),post=b=>http(a,'farm/action',b);
 const out=await Promise.all([post(q),post(same)]);
 assert.deepEqual(out.map(r=>r.status).sort(),[200,409]);
 assert.equal(read().magicCrystals,190);assert.equal(x.book().length,1);
 assert.equal(out.find(r=>r.status===409).code,'BUTTERFLY_CHANGED');
 const stale=order('blue');
 send(old());assert.throws(()=>send(stale),err('CHANGED'));
 assert.throws(()=>send(stale,b),err('REQUEST'));
 const now=order('blue');farm(a,a,20);assert.throws(()=>send(now),err('ROOM'));
 farm(a,b,20);assert.throws(()=>send(now),{code:'POLLEN_OWNER'});assert.throws(()=>send(check(now)),err('ROOM'));
 farm();actors.delete(a.account);assert.throws(()=>send(now),err('ROOM'));
 assert.equal(read().magicCrystals,187);assert.equal(x.book().length,2);
});

test('录像蝶价 · 维护、存盘失败只读核单，重试已付单与损坏回执都不重复扣',t=>{
 const x=setup(t),{send,read,db,book}=x;
 x.saved({magicCrystals:65});
 const q=x.order('swallowtail'),bill=check(q),before=read();
 x.pause(true);assert.throws(()=>send(q),err('PAUSE'));assert.equal(send(bill).found,false);
 x.pause(false);
 db.exec("CREATE TRIGGER stop_video BEFORE UPDATE ON farms BEGIN SELECT RAISE(ABORT,'test butterfly save error'); END");
 assert.throws(()=>send(q),/test butterfly save error/);
 assert.equal(send(bill).found,false);assert.equal(book().length,0);
 db.exec('DROP TRIGGER stop_video');
 assert.deepEqual(read(),before);
 const r=send(q);assert.equal(r.cost,65);assert.equal(r.after,0);
 x.pause(true);assert.equal(send(bill).found,true);assert.equal(send(q).receiptId,r.receiptId);
 const after=read();
 db.prepare("UPDATE farm_receipts SET crystal_delta=-3 WHERE id=?").run(r.receiptId);
 assert.throws(()=>send(q),err('RECEIPT'));assert.throws(()=>send(bill),err('RECEIPT'));
 db.prepare("UPDATE farm_receipts SET crystal_delta=-65,detail=json_set(detail,'$.after',1) WHERE id=?").run(r.receiptId);
 assert.throws(()=>send(bill),err('RECEIPT'));assert.deepEqual(read(),after);
});

test('录像蝶价 · 新旧两条路同号同时确认，旧客户端不传请求号仍走原价',async t=>{
 const x=setup(t),{a,b,read,order,book,send}=x;x.saved({xp:160,magicCrystals:100});
 const post=await activityApi(t,x),q=order('ring');
 const out=await Promise.all([post(a,'farm/action',q),post(a,'farm/action',old(q))]);
 assert.deepEqual(out.map(v=>v.status).sort(),[200,409]);
 assert.equal(out.find(v=>v.status===409).code,'BUTTERFLY_CONFLICT');
 const charged=out.find(v=>v.status===200);
 assert.equal(charged.cost,charged.mode==='video'?30:3);
 assert.equal(read().magicCrystals,100-charged.cost);assert.equal(book().length,1);
 assert.equal(x.store.getFarm(b.account,a.account).farm.pollen,undefined);
 const legacy=send({action:'summonButterfly'});
 assert.equal(legacy.butterfly.kind,'pearl');assert.equal(legacy.cost,undefined);
 assert.equal(read().magicCrystals,97-charged.cost);
 assert.equal(read().butterflies.length,2);assert.equal(book().length,2);
});
