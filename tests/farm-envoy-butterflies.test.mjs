import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {Readable} from 'node:stream';
import {createStore,defaultProfile} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {createLifeStore} from '../server/life-store.mjs';
import {createSocialStore} from '../server/social-store.mjs';
import {butterflyHouse} from '../server/farm-pollen-store.mjs';

const day=86400000,initial=Date.parse('2026-12-21T13:30:00+08:00');
const summon=(kind='blue')=>({action:'summonButterfly',kind,requestId:randomUUID()});
const unlock=slot=>({action:'openButterflySlot',slot,unitPrice:1,currency:'crystals',requestId:randomUUID()});
const full={code:'BUTTERFLY_CAPACITY'};

function garden(t){
 let time=initial,n=7859030;
 const actors=new Map(),now=()=>time,tick=ms=>time+=ms;
 const store=createStore({filename:':memory:',now,accountNumber:()=>String(++n),
  getLiveActor:(a,c={})=>actors.get(a)?.sessionId===c.sessionId?actors.get(a):null});
 t.after(()=>store.close());
 const api=createApi({store,now,rateLimits:false});
 const user=name=>store.createUser({name,passwordHash:'scrypt$envoy-butterfly-test'}).account;
 const a=user('一片云'),b=user('小苔花'),ctx=store.createSession(a);
 store.respondFriend(b,store.requestFriend(a,b).request.id,'accept');
 function enter(scene='farm',owner=scene==='farm'?a:'',server=1){
  store.savePosition(a,{scene,server,visitOwner:owner});
  actors.set(a,{account:a,scene,server,owner,sessionId:ctx.sessionId});
 }
 const read=()=>store.getFarm(a).farm,house=()=>read().pollen.house,send=body=>store.farmAction(a,body,ctx);
 const act=(action,fields)=>send({action,...fields});
 const flight=id=>act('butterfly',{owner:b,butterflyId:id});
 const take=id=>act('collectPollen',{butterflyId:id});
 const wallet=()=>store.getBoxCrystals(a).boxCrystals;
 const exchange=quantity=>store.exchangeBoxCrystals(a,{requestId:randomUUID(),quantity,coinsPerCrystal:1000});
 function pass(){
  enter('4');
  const {day,slot,ticket}=store.getDreamTrial(a,ctx).trial;
  const r=store.dreamTrialAction(a,{action:'claim',day,slot,ticket,requestId:randomUUID(),confirmed:true},ctx);
  enter();return r.receipt.expiresAt;
 }
 function extend(){
  enter('1');
  const go=action=>{
   const {ticket,windowStart}=store.getStationTrial(a,ctx).station;
   return store.stationTrialAction(a,{action,windowStart,ticket,requestId:randomUUID(),confirmed:true},ctx);
  };
  go('start');const r=go('claim');enter();return r.receipt;
 }
 async function http(body,status=200,during){
  const bytes=Buffer.from(JSON.stringify(body));
  async function* chunks(){yield bytes.subarray(0,1);during?.();yield bytes.subarray(1);}
  const req=Object.assign(Readable.from(chunks()),{method:'POST',url:'/api/farm/action',
   socket:{remoteAddress:'127.0.0.1'},headers:{host:'local.invalid',origin:'http://local.invalid',cookie:'box_session='+ctx.token,
     'content-type':'application/json','content-length':String(bytes.length)}});
  let code,data;
  await api(req,{writeHead(n){code=n;},end(raw){data=JSON.parse(raw);this.writableEnded=true;}});
  assert.ok([status].flat().includes(code),code+' '+data.message);return data;
 }
 enter();
 const cropId='22000001';act('buy',{cropId,quantity:2});
 for(const plot of [0,1]){
  const {planting}=act('sow',{cropId,plot});act('water',planting);act('sun',planting);
 }
 tick(180010);
 for(const plot of [0,1])act('harvest',{plot});
 act('sell',{cropId,quantity:24});
 return {a,b,ctx,store,now,tick,at:t=>time=t,enter,send,pass,extend,read,house,flight,take,wallet,exchange,http};
}

const lookupOrder=({kind,requestId})=>({action:'checkSummonButterfly',kind,requestId});

test('召唤核单 · 只读查无、迟到的原请求、到期满位、换站重登和已放飞原单',async t=>{
 const x=garden(t),{a,ctx,store,send,http,read}=x,until=x.pass();
 const original=summon('ring'),q=lookupOrder(original);
 const status=(server,found)=>({...q,account:a,scene:'farm',server,found});
 const before=read(),profile=store.getProfile(a),money=x.wallet();
 assert.deepEqual(await http(q),status(1,false));
 assert.deepEqual(read(),before);assert.deepEqual(store.getProfile(a),profile);assert.deepEqual(x.wallet(),money);
 let pending;
 const paid=await http(original,200,()=>{pending=send(q);});
 assert.deepEqual(pending,status(1,false));
 const receipt=server=>({...status(server,true),butterfly:paid.butterfly,receiptId:paid.receiptId,cost:3,replayed:true});
 assert.deepEqual(await http(q),receipt(1));
 assert.equal(send(original).replayed,true);assert.equal(read().magicCrystals,before.magicCrystals-3);
 send(summon());send(summon());x.at(until);
 Object.assign(ctx,store.createSession(a));x.enter('farm',a,120);
 const fullFarm=read();assert.equal(fullFarm.pollen.house.overflow,2);
 assert.deepEqual(await http(q),receipt(120));
 assert.equal((await http(lookupOrder(summon()))).found,false);
 assert.deepEqual(read(),fullFarm);
 x.flight(paid.butterfly.id);x.tick(300001);x.take(paid.butterfly.id);
 const after=read();assert.equal(after.butterflies.length,2);
 assert.deepEqual(await http(q),receipt(120));assert.deepEqual(send(q),receipt(120));
 assert.deepEqual(read(),after);assert.equal(read().magicCrystals,before.magicCrystals-9);
});

test('召唤核单 · 蝶种和原号必填，拒绝代查、作客、错站、错会话及伪装成确认的字段',async t=>{
 const x=garden(t),{a,b,ctx,store,http,send}=x,original=summon('blue'),q=lookupOrder(original);
 const paid=send(original),before=x.read();
 for(const patch of [{kind:undefined},{requestId:undefined},{kind:null},{kind:['blue']},{kind:'unknown'},
   {requestId:'x'},{requestId:42},{account:b},{owner:b},{slot:1},{server:1},{replayed:true},
   {found:true},{check:true},{confirmed:true},{action:'summonButterfly',check:true}])
   await http({...q,...patch},400);
 assert.equal((await http({...q,kind:'tiger'},409)).code,'BUTTERFLY_CONFLICT');
 assert.deepEqual(x.read(),before);
 x.enter('farm',b);assert.equal((await http(q,409)).code,'BUTTERFLY_ROOM');
 x.enter('1');assert.equal((await http(q,409)).code,'BUTTERFLY_ROOM');
 x.enter();store.savePosition(a,{scene:'farm',visitOwner:a,server:15});
 assert.throws(()=>send(q),{code:'BUTTERFLY_ROOM'});
 const old={sessionId:ctx.sessionId};Object.assign(ctx,store.createSession(a));x.enter();
 assert.throws(()=>store.farmAction(a,q,old),{code:'BUTTERFLY_ROOM'});
 assert.equal((await http(q)).receiptId,paid.receiptId);
});

test('召唤核单 · SQLite 只读时可查，空余额不补单，忽略无关数据，损坏回执不能作为查无',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL)');
 const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
 function transaction(fn){
  db.exec('BEGIN IMMEDIATE');
  try{const r=fn();db.exec('COMMIT');return r;}
  catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
 }
 const a='7810201',b='7810202',ctx={sessionId:'lookup-only'},now=()=>initial;
 const requireProfile=id=>JSON.parse(one('SELECT profile FROM users WHERE account=?',id).profile);
 const persist=p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);
 const getLiveActor=(id,c)=>c?.sessionId===ctx.sessionId?{scene:'farm',server:1,owner:id}:null;
 const life=createLifeStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor});
 for(const id of [a,b])run('INSERT INTO users VALUES(?,?)',id,
  JSON.stringify({...defaultProfile(id,'小蝶'),scene:'farm',visitOwner:id,server:1}));
 life.getFarm(a);run("UPDATE farms SET data=json_set(data,'$.magicCrystals',3) WHERE account=?",a);
 const issue=summon('pearl'),q=lookupOrder(issue);
 const act=(body,id=a)=>life.farmAction(id,body,ctx),paid=act(issue);
 assert.equal(paid.farm.magicCrystals,0);assert.equal(paid.farm.butterflies.length,1);
 run("UPDATE farm_receipts SET detail=json_set(detail,'$.other',?, '$.butterfly.hidden',?) WHERE id=?",b,b,paid.receiptId);
 const count=()=>one('SELECT total_changes() n').n,baseline=count();
 db.exec('PRAGMA query_only=ON');
 const wanted={...q,account:a,scene:'farm',server:1,found:true,receiptId:paid.receiptId,
   butterfly:paid.butterfly,cost:3,replayed:true};
 assert.deepEqual(act(q),wanted);assert.deepEqual(act(q),wanted);
 assert.deepEqual(act(q,b),{...q,account:b,scene:'farm',server:1,found:false});
 assert.equal(act({...q,kind:'ring'},b).found,false);
 assert.equal(act(lookupOrder(summon())).found,false);
 assert.equal(count(),baseline);
 assert.equal(one('SELECT count(*) n FROM farms WHERE account=?',b).n,0);
 assert.equal(one('SELECT count(*) n FROM farm_receipts').n,1);
 db.exec('PRAGMA query_only=OFF');
 run('UPDATE farm_receipts SET crystal_delta=0 WHERE id=?',paid.receiptId);
 assert.throws(()=>act(q),{code:'BUTTERFLY_RECEIPT'});
});

test('密使蝶位 · 初始 1+2，过期边界按服务端时刻重算，库存和召唤原单跨站保留',async t=>{
 const x=garden(t),{a,b,store,send,read,house,http}=x;
 const base={levels:[1,3,5,7],capacity:1,overflow:0,fastSlot:1,price:1};
 assert.deepEqual(house(),base);assert.equal(store.lifeCatalog().pollen.envoySlots,2);
 const crystals=read().magicCrystals;
 send(summon('ring'));assert.throws(()=>send(summon()),full);
 const until=x.pass();
 assert.deepEqual(house(),{...base,capacity:3,regularCapacity:1,envoySlots:2,envoyUntil:until});
 assert.equal(store.getFarm(b,a).farm.pollen,undefined);
 x.enter('farm',b);assert.throws(()=>send(summon()),{code:'POLLEN_OWNER'});
 x.enter();await http({...summon(),envoySlots:2},400);
 const q=summon('apollo'),twins=await Promise.all([http(q),http(q)]);
 assert.deepEqual(twins.map(r=>r.replayed).sort(),[false,true]);assert.equal(twins[0].butterfly.id,twins[1].butterfly.id);
 x.at(until-1);const late=summon(),last=send(late);
 assert.equal(last.farm.butterflies.length,3);assert.throws(()=>send(summon()),full);
 assert.equal((await http(summon(),409,()=>x.tick(1))).code,full.code);
 assert.equal(x.now(),until);assert.deepEqual(house(),{...base,overflow:2});
 assert.throws(()=>send(summon()),e=>e.code===full.code&&e.message.includes('放飞 3 只'));
 assert.deepEqual(read().butterflies,last.farm.butterflies);
 assert.equal(read().magicCrystals,crystals-9);
 Object.assign(x.ctx,store.createSession(a));x.enter('farm',a,20);
 const old=send(late);
 assert.equal(old.replayed,true);assert.equal(old.receiptId,last.receiptId);
 assert.equal(old.farm.butterflies.length,3);
 assert.throws(()=>send({...late,kind:'tiger'}),{code:'BUTTERFLY_CONFLICT'});
 x.flight(last.butterfly.id);
 assert.equal(house().overflow,1);
 assert.equal(send(late).farm.butterflies.length,2);
 assert.equal(read().magicCrystals,crystals-9);
});

test('密使蝶位 · 体验拼接不叠位，永久位仍按 2、3、4 每格 1 盒晶，临时位不可购买',async t=>{
 const x=garden(t),{send,read,house,wallet,http}=x;
 x.exchange(3);assert.equal(wallet().balance,3);
 const first=x.pass(),q=unlock(2);
 assert.equal(house().capacity,3);assert.equal(house().regularCapacity,1);
 assert.throws(()=>send(unlock(3)),{code:'BUTTERFLY_SLOT_ORDER'});
 assert.throws(()=>send({...q,unitPrice:0}),{code:'BUTTERFLY_SLOT_PRICE'});
 const replies=await Promise.all([http(q),http(q)]);
 assert.deepEqual(replies.map(r=>r.replayed).sort(),[false,true]);
 assert.equal(house().capacity,4);assert.equal(house().fastSlot,2);
 assert.equal(wallet().balance,2);
 assert.throws(()=>send(unlock(2)),{code:'BUTTERFLY_SLOT_OPEN'});
 assert.throws(()=>send({...q,slot:3}),{code:'BUTTERFLY_SLOT_CONFLICT'});
 const extension=x.extend();assert.equal(extension.from,first);assert.equal(extension.expiresAt,first+3*day);
 x.at(first);assert.equal(house().envoyUntil,extension.expiresAt);assert.equal(house().capacity,4);
 for(const slot of [3,4]){
  const r=send(unlock(slot));
  assert.equal(r.slotUnlock.walletReceipt.itemId,'farm-perch:'+slot);
  assert.equal(r.slotUnlock.price,1);assert.equal(r.farm.pollen.house.capacity,slot+2);
 }
 assert.equal(wallet().balance,0);assert.equal(house().regularCapacity,4);
 assert.throws(()=>send(unlock(5)),{code:'BUTTERFLY_SLOT_INPUT'});
 const before=read().magicCrystals;
 const ids=Array.from({length:6},()=>send(summon()).butterfly.id);
 assert.equal(new Set(ids).size,6);assert.throws(()=>send(summon()),full);
 assert.equal(read().magicCrystals,before-18);assert.equal(house().overflow,0);
 x.at(extension.expiresAt);
 const retry=send(q);
 assert.equal(retry.replayed,true);assert.equal(retry.boxCrystals.balance,0);
 assert.equal(retry.slotUnlock.walletReceipt.balanceAfter,2);
 assert.deepEqual(house(),{capacity:4,levels:[1,3,5,7],fastSlot:4,price:1,overflow:2});
 for(const id of ids.slice(0,2))x.flight(id);
 assert.equal(house().overflow,0);assert.throws(()=>send(summon()),full);
 x.flight(ids[2]);assert.equal(send(summon()).farm.butterflies.length,4);
 assert.equal(wallet().balance,0);
});

test('密使蝶位 · 确认前一毫秒尚有临时位，落单时已到期，空常规位仍按原价可用',async t=>{
 const x=garden(t),until=x.pass();
 x.send(summon());const before=x.read();
 x.at(until-1);assert.equal(x.house().capacity,3);
 const q=summon();
 assert.equal((await x.http(q,409,()=>x.tick(1))).code,'BUTTERFLY_CAPACITY');
 assert.deepEqual(x.read().butterflies,before.butterflies);
 assert.equal(x.read().magicCrystals,before.magicCrystals);
 x.flight(before.butterflies[0].id);
 const paid=x.send(q);assert.equal(paid.replayed,false);
 assert.equal(paid.farm.magicCrystals,before.magicCrystals-3);
 assert.equal(x.send(q).replayed,true);
});

test('密使蝶位 · 到期前后实放、好友农场、收粉重试和第五季计分，仍每天 5 只',t=>{
 const x=garden(t),{store,a,b,ctx,enter,send,read,flight,take}=x;
 enter('1');
 const sports=()=>store.getSports(a,ctx).sports;
 store.sportsAction(a,{action:'join',answers:[0,0,3],ticket:sports().ticket,requestId:randomUUID()},ctx);
 const until=x.pass();
 const ids=['blue','ring','pearl'].map(kind=>send(summon(kind)).butterfly.id);
 x.at(until-1);assert.equal(sports().wings.current,'pollen');
 assert.equal(read().pollen.releasesLeft,5);flight(ids[1]);
 x.tick(1);assert.equal(x.house().overflow,1);
 enter('farm',b);
 const v=store.getFarm(a,b);
 assert.equal(v.viewerResources.releasesLeft,4);assert.equal(v.farm.pollen,undefined);
 flight(ids[2]);enter();flight(ids[0]);
 assert.equal(read().pollen.releasesLeft,2);assert.equal(read().pollen.wings.plays,0);
 x.tick(300000);
 let total=0;
 for(const [i,id] of ids.entries()){
  const {pollenHarvest:h,receiptId}=take(id);
  assert.equal(h.gains[['white','purple','red'][i]],2);
  const amount=Object.values(h.gains).reduce((n,v)=>n+v,0);
  total+=amount;
  assert.deepEqual([h.sports.amount,h.sports.plays,h.sports.total],[amount,i+1,total]);
  const again=take(id);
  assert.equal(again.replayed,true);assert.equal(again.receiptId,receiptId);assert.deepEqual(again.pollenHarvest,h);
 }
 assert.equal(read().pollen.wings.total,total);
 for(let i=0;i<2;i++)flight(send(summon()).butterfly.id);
 const last=send(summon()).butterfly.id;
 assert.equal(read().pollen.releasesLeft,0);assert.throws(()=>flight(last),{code:'BUTTERFLY_DAILY_LIMIT'});
 assert.equal(read().butterflies[0].id,last);
 x.at((Math.floor(x.now()/day)+1)*day-1);assert.equal(read().pollen.releasesLeft,0);
 x.tick(1);assert.equal(read().pollen.releasesLeft,5);
 flight(last);assert.equal(read().pollen.releasesLeft,4);assert.equal(read().pollen.wings.plays,3);
});

test('密使蝶位 · 等级、提前开位和过期条件互不覆盖，原先二十只未分类蝴蝶照常放飞',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL)');
 const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
 function transaction(fn){
  db.exec('BEGIN IMMEDIATE');
  try{const r=fn();db.exec('COMMIT');return r;}
  catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
 }
 const a='7810101',b='7810102',ctx={sessionId:'farm-memory'};
 let time=initial;const now=()=>time,until=time+day;
 const requireProfile=id=>JSON.parse(one('SELECT profile FROM users WHERE account=?',id).profile);
 const persist=p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);
 const getLiveActor=(id,c)=>id===a&&c?.sessionId===ctx.sessionId?
  {account:a,server:1,scene:'farm',owner:a,sessionId:ctx.sessionId}:null;
 const activeTrial=(id,t)=>id===a&&t<until?{expiresAt:until,min:5,max:10}:null;
 const options={db,one,run,transaction,now,requireProfile,persist,getLiveActor,activeTrial};
 const social=createSocialStore(options);
 const life=createLifeStore({...options,resolveVisit:social.resolveVisit});
 for(const id of [a,b])run('INSERT INTO users VALUES(?,?)',id,
  JSON.stringify({...defaultProfile(id,id===a?'小蝶':'花朵'),scene:'farm',visitOwner:id,server:1}));
 social.respondFriend(b,social.requestFriend(a,b).request.id,'accept');
 const view=()=>life.getFarm(a).farm;
 const old=Array.from({length:20},(_,i)=>({id:'legacy-'+i,createdAt:time}));
 view();
 const data=JSON.parse(one('SELECT data FROM farms WHERE account=?',a).data);
 Object.assign(data,{butterflies:old,magicCrystals:24,xp:0});
 run('UPDATE farms SET data=? WHERE account=?',JSON.stringify(data),a);
 assert.equal(view().pollen.house.overflow,17);
 time=until;
 assert.equal(view().pollen.house.overflow,19);
 assert.deepEqual(view().butterflies,old);
 const sent=life.farmAction(a,{action:'butterfly',owner:b,butterflyId:old[19].id},ctx);
 assert.equal(sent.visit.kind,'pearl');assert.deepEqual(sent.farm.butterflies,old.slice(0,19));
 const trial={expiresAt:until};
 for(const [level,fastSlot,regular] of [[1,1,1],[3,1,2],[5,2,3],[5,4,4],[7,3,4]]){
  const source={...data,fastSlot};
  const house=butterflyHouse(source,level,trial,until-1);
  assert.equal(house.regularCapacity,regular);assert.equal(house.capacity,regular+2);
  assert.deepEqual(butterflyHouse(source,level,trial,until),butterflyHouse(source,level));
 }
 assert.throws(()=>butterflyHouse({...data,fastSlot:5},7,trial,until-1),{code:'BUTTERFLY_SLOT_DATA'});
});

test('密使蝶位 · 旧式召唤也按当时容量，末位两笔新单只能成功一次，到期可继续开常规位',async t=>{
 const x=garden(t),until=x.pass();
 x.exchange(3);
 const legacy={action:'summonButterfly'};
 assert.equal(x.send(legacy).butterfly.kind,'pearl');
 x.send(legacy);
 const before=x.read().magicCrystals;
 const race=await Promise.all([x.http(summon('ring'),[200,409]),x.http(summon('tiger'),[200,409])]);
 assert.equal(race.filter(r=>r.replayed===false).length,1);
 assert.equal(race.filter(r=>r.code===full.code).length,1);
 assert.equal(x.read().magicCrystals,before-3);
 x.at(until);assert.throws(()=>x.send(legacy),full);
 for(const slot of [2,3,4]){
  const {house}=x.send(unlock(slot)).farm.pollen;
  assert.equal(house.capacity,slot);assert.equal(house.overflow,Math.max(3-slot,0));
  if(slot<4)assert.throws(()=>x.send(legacy),full);
 }
 assert.equal(x.send(legacy).farm.butterflies.length,4);
 assert.equal(x.wallet().balance,0);
});

for(const joinedFirst of [false,true])for(const gap of [0,1]){
 test('密使蝶位与放飞资格 · 到期前后召唤、放飞与入队顺序，'+(joinedFirst?'已报名':'未报名')+' / '+gap+' ms',t=>{
  const x=garden(t),{a,b,ctx,store,enter,send,read,flight,take}=x;
  const sports=()=>store.getSports(a,ctx).sports;
  const register=(action='join')=>store.sportsAction(a,{action,answers:[0,0,3],ticket:sports().ticket,requestId:randomUUID()},ctx);
  const end=x.pass(),first=summon(),second=summon('ring'),third=summon('pearl');
  const ids=[first,second,third].map(b=>send(b).butterfly.id),stock=read().magicCrystals;
  x.at(end-1);
  if(joinedFirst){register();x.tick(gap);}
  assert.equal(sports().wings.current,'pollen');flight(ids[2]);
  if(!joinedFirst){x.tick(gap);register();}
  x.at(end);
  assert.deepEqual(read().butterflies.map(b=>b.id),ids.slice(0,2));
  assert.equal(read().pollen.house.overflow,1);
  assert.throws(()=>send(summon()),full);
  assert.throws(()=>register('leave'),e=>e.status===400);assert.throws(()=>register(),e=>e.status===409);
  Object.assign(ctx,store.createSession(a));enter('farm',b,120);
  flight(ids[1]);enter('farm',a,11);flight(ids[0]);x.tick(300000);
  const valid=joinedFirst?[2,1,0]:[1,0];let total=0;
  for(const i of [2,1,0]){
    const {pollenHarvest:h}=take(ids[i]),n=Object.values(h.gains).reduce((m,v)=>m+v,0);
    assert.deepEqual(take(ids[i]).pollenHarvest,h);
    if(valid.includes(i)){total+=n;assert.equal(h.sports.total,total);}
    else assert.equal(h.sports,undefined);
  }
  assert.equal(read().pollen.stock.red,2);assert.equal(read().pollen.stock.purple,2);assert.equal(read().pollen.stock.white,2);
  assert.deepEqual(sports().wings.now.matches[2].me,{points:total,plays:valid.length,rank:1});
  assert.equal(send(third).replayed,true);assert.equal(read().magicCrystals,stock);
  assert.equal(read().butterflies.length,0);
 });
}
test('密使蝶位与放飞资格 · 已召跨周保留，周三放飞在下周同段收粉不补翼，原单不复活',t=>{
 const x=garden(t),{a,store,ctx,send,flight,take,read}=x;
 const sports=()=>store.getSports(a,ctx).sports;
 store.sportsAction(a,{action:'join',answers:[0,0,3],ticket:sports().ticket,requestId:randomUUID()},ctx);
 const end=x.pass(),week=sports().wings.now.week,orders=[summon(),summon('ring'),summon('pearl')];
 const ids=orders.map(b=>send(b).butterfly.id),crystals=read().magicCrystals;
 x.at(end-1);flight(ids[0]);x.at(end+300001);const first=take(ids[0]);
 assert.ok(first.pollenHarvest.sports.amount>=2);
 x.at(week+7*day-1);flight(ids[1]);x.at(week+12*day);
 assert.equal(sports().wings.current,'pollen');assert.equal(read().pollen.wings.plays,0);
 assert.equal(take(ids[1]).pollenHarvest.sports,undefined);
 assert.equal(take(ids[0]).pollenHarvest.sports.week,week);assert.equal(read().pollen.wings.plays,0);
 assert.equal(read().butterflies[0].id,ids[2]);flight(ids[2]);x.tick(300001);
 assert.equal(take(ids[2]).pollenHarvest.sports.week,week+7*day);
 for(const b of orders){const replay=send(b);assert.equal(replay.replayed,true);assert.equal(replay.farm.butterflies.length,0);}
 assert.equal(read().magicCrystals,crystals);assert.equal(read().pollen.wings.plays,1);
});
