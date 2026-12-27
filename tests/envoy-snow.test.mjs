import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {Readable} from 'node:stream';
import {createStore,defaultProfile} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {createEnvoy} from '../server/envoy.mjs';
import {BATTERY,remainingPower,vehiclePaint} from '../server/transport-rules.mjs';
import {CATALOG} from '../server/catalog.mjs';
import {mallAward} from '../server/mall-points.mjs';

const day=86400000,open=Date.parse('2026-12-27T00:00:00+08:00'),end=Date.parse('2027-01-17T00:00:00+08:00');
const car=['40029','雪娃娃车',0,'Infinity'],code=c=>({code:'ENVOY_'+c});
const order=({week,snow:{season,ticket}})=>({action:'snow',week,season,ticket,requestId:randomUUID(),confirmed:true});

function winter(t,initial=open+12*3600000){
  let time=initial,n=7820910,pause=false;
  const now=()=>time,actors=new Map(),events=[];
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++n),isDeploymentDraining:()=>pause,
    getLiveActor:(a,c={})=>!c.sessionId||actors.get(a)?.sessionId===c.sessionId?actors.get(a):null});
  t.after(()=>store.close());
  const api=createApi({store,now,rateLimits:false,onProfile:p=>events.push(p.account)});
  function player(name='雪花'){
    const a=store.createUser({name,passwordHash:'scrypt$envoy-snow-test'}).account,ctx=store.createSession(a);
    function enter(scene='1',server=1,owner=''){
      store.savePosition(a,{scene,server,visitOwner:owner});
      actors.set(a,{scene,server,owner,sessionId:ctx.sessionId});
    }
    function pass(){
      const submit=action=>{
        const {ticket,windowStart}=store.getStationTrial(a,ctx).station;
        return store.stationTrialAction(a,{action,ticket,windowStart,requestId:randomUUID(),confirmed:true},ctx);
      };
      submit('start');return submit('claim').receipt.expiresAt;
    }
    const read=()=>store.getEnvoy(a,ctx).envoy,quote=()=>order(read()),send=(body=quote())=>store.envoyAction(a,body,ctx);
    const profile=()=>store.getProfile(a),wallet=()=>store.getBoxCrystals(a).boxCrystals;
    const market=(action,extra)=>store.fleaAction(a,{action,zone:1,expectedVersion:store.getFlea(a,1).flea.version,
      requestId:randomUUID(),...extra});
    async function http(body,status=200,route=body?'/api/envoy/action':'/api/envoy'){
      const data=Buffer.from(body?JSON.stringify(body):'');
      const req=Object.assign(Readable.from([data]),{method:body?'POST':'GET',url:route,
        socket:{remoteAddress:'127.0.0.1'},headers:{host:'local.invalid',origin:'http://local.invalid',
          cookie:'box_session='+ctx.token,'content-type':'application/json','content-length':String(data.length)}});
      let result,actual;
      await api(req,{writeHead(n){actual=n;},end(v){this.writableEnded=true;result=JSON.parse(v);}});
      assert.equal(actual,status,actual+' '+result?.message);return result;
    }
    enter();return {a,ctx,enter,pass,read,quote,send,profile,wallet,market,http};
  }
  return {player,store,actors,events,now,at:t=>time=t,tick:ms=>time+=ms,pause:b=>pause=b};
}

test('一月礼包 · 报道首尾均含，跨年不换期，提前读到的票、旧周、过期体验和跨年旧票不能领',t=>{
  const x=winter(t,open-1),a=x.player();
  assert.equal(a.read().snow.available,false);
  assert.throws(()=>a.send(),code('EXPIRED'));
  const expiry=a.pass(),early=a.quote();
  assert.throws(()=>a.send(early),code('SEASON'));
  x.at(open);
  const {snow}=a.read();
  assert.deepEqual([snow.season,snow.startsAt,snow.endsAt,snow.available],[2027,open,end,true]);
  assert.throws(()=>a.send(early),code('CHANGED'));
  const first=a.quote();x.at(a.read().resetAt);
  assert.throws(()=>a.send(first),code('WEEK'));
  x.at(expiry-1);const valid=a.quote();x.tick(1);
  assert.equal(a.read().snow.available,false);assert.throws(()=>a.send(valid),code('EXPIRED'));
  x.at(Date.parse('2026-12-31T23:59:59.999+08:00'));
  const b=x.player();b.pass();const crossing=b.quote();x.tick(1);
  assert.equal(b.send(crossing).receipt.season,2027);
  x.at(end-1);
  const c=x.player(),d=x.player();c.pass();d.pass();
  const last=c.quote();assert.equal(d.send().receipt.claimedAt,end-1);x.tick(1);
  assert.equal(c.read().snow.season,2028);assert.equal(c.read().snow.available,false);
  assert.throws(()=>c.send(last),code('SEASON'));assert.throws(()=>c.send(),code('SEASON'));
  assert.equal(c.profile().inventory.transports.length,0);
  x.at(c.read().snow.startsAt);c.enter('4');
  const {slot,day,ticket}=x.store.getDreamTrial(c.a,c.ctx).trial;
  x.store.dreamTrialAction(c.a,{action:'claim',slot,day,ticket,requestId:randomUUID(),confirmed:true},c.ctx);
  c.enter();assert.equal(c.read().snow.available,true);assert.throws(()=>c.send(last),code('WEEK'));
  assert.equal(c.send().receipt.season,2028);
});

test('一月礼包 · 并发确认只得一辆，不带驾照、额外电量或积分，掉线后换站、过期和次年只查原单',async t=>{
  const x=winter(t),a=x.player(),{store}=x;a.pass();
  const before=a.profile(),wallet=a.wallet(),v=(await a.http()).envoy,r=order(v),lookup={...r,check:true};
  assert.equal((await a.http(lookup,409)).code,'ENVOY_MISSING');
  assert.deepEqual(a.profile(),before);assert.equal(a.read().snow.claim,null);
  const results=await Promise.all([a.http(r),a.http(r),a.http(r)]);
  const fresh=results.filter(v=>!v.replayed);
  assert.equal(fresh.length,1);assert.equal(x.events.length,1);
  const {profile,receipt,envoy}=fresh[0];
  assert.ok(results.every(v=>v.receipt.id===receipt.id));
  assert.deepEqual(envoy.snow.claim,receipt);
  assert.deepEqual(receipt,{id:receipt.id,action:'snow',requestId:r.requestId,ticket:r.ticket,season:r.season,
    week:r.week,claimedAt:x.now(),server:1,scene:'1',itemId:car[0],name:car[1],changed:true});
  assert.deepEqual(profile,{...before,revision:before.revision+1,inventory:{...before.inventory,transports:[car]}});
  assert.equal(envoy.snow.available,false);assert.equal(envoy.snow.owned,true);
  assert.deepEqual(a.wallet(),wallet);assert.equal(wallet.mallPoints,0);
  const listing=CATALOG.find(i=>i.id===car[0]);
  assert.equal(listing.price,239);assert.equal(mallAward(listing),38);
  assert.throws(()=>store.updateProfile(a.a,{outfit:{hat:car[0]}}),{code:'DRIVING_LICENSE_REQUIRED'});
  assert.throws(()=>a.send(),code('TAKEN'));
  x.pause(true);x.at(end+370*day);Object.assign(a.ctx,store.createSession(a.a));a.enter('1',120);
  const latest=a.profile(),checked=await a.http(lookup);
  assert.equal(checked.replayed,true);assert.equal(checked.envoy.server,120);assert.equal(checked.envoy.expiresAt,null);
  assert.deepEqual(checked.receipt,receipt);assert.deepEqual(checked.profile,latest);
  assert.deepEqual(a.send(r).receipt,receipt);assert.deepEqual(a.profile(),latest);assert.equal(x.events.length,1);
  for(const field of [{week:r.week+7*day},{ticket:'a'.repeat(32)},{season:r.season+1}])
    assert.throws(()=>a.send({...lookup,...field}),code('CONFLICT'));
});

test('一月礼包 · 当前本人车站、有效会话、原期确认均须相符，旧帽和周薪沿用各自的收据',async t=>{
  const x=winter(t),a=x.player(),b=x.player('雪星');a.pass();b.pass();
  const cmd=a.quote(),before=a.profile();
  for(const patch of [{confirmed:false},{confirmed:undefined},{season:undefined},{season:'2027'},{check:false},
    {check:'yes'},{server:1},{account:b.a},{itemId:car[0]},{price:0},{amount:5000},{ticket:345},{requestId:'x'}])
    assert.equal((await a.http({...cmd,...patch},400)).code,'ENVOY_FORM');
  assert.throws(()=>b.send(cmd),code('CHANGED'));
  assert.throws(()=>b.send({...cmd,check:true}),code('MISSING'));
  const live=x.actors.get(a.a);
  for(const patch of [{sessionId:'old'},{owner:b.a},{teamId:1},{server:2},{scene:'4'}]){
    x.actors.set(a.a,{...live,...patch});assert.throws(()=>a.send(cmd),code('ROOM'));
  }
  x.actors.delete(a.a);assert.throws(()=>a.send(cmd),code('ROOM'));
  assert.deepEqual(a.profile(),before);
  for(const scene of ['4','colaShip','home']){
    a.enter(scene,1,scene==='home'?b.a:'');
    assert.equal(a.read().snow.available,false);assert.throws(()=>a.send(),code('STATION'));
  }
  a.enter('1',120);assert.throws(()=>a.send(cmd),code('CHANGED'));
  a.enter();assert.throws(()=>a.send(cmd),code('CHANGED'));
  const here=a.quote();Object.assign(a.ctx,x.store.createSession(a.a));a.enter();
  assert.throws(()=>a.send(here),code('CHANGED'));
  x.pause(true);assert.throws(()=>a.send(),code('PAUSE'));x.pause(false);
  const old=action=>{
    const v=a.read();
    return {action,week:v.week,ticket:action==='wage'?v.ticket:v[action].ticket,requestId:randomUUID(),confirmed:true};
  };
  const december=old('cherub');
  assert.equal(a.send(december).receipt.itemId,'10355');
  assert.throws(()=>a.send({...a.quote(),requestId:december.requestId}),code('CONFLICT'));
  const jan=a.quote();assert.equal(a.send(jan).receipt.itemId,car[0]);
  assert.throws(()=>b.send({...jan,check:true}),code('MISSING'));
  assert.equal(a.send(december).replayed,true);
  assert.throws(()=>a.send({...old('wage'),requestId:jan.requestId}),code('CONFLICT'));
  assert.equal(a.send(old('wage')).receipt.amount,5000);
  assert.equal(a.send(old('witch')).receipt.itemId,'10271');
  a.enter('4');assert.throws(()=>a.send({...jan,check:true}),code('STATION'));
  assert.equal(a.read().snow.claim.requestId,jan.requestId);assert.equal(b.read().snow.claim,null);
});

test('一月礼包 · 真实寄售、他人购买、再次托管和收回，同型车与原领取记录分开判定',t=>{
  const x=winter(t),a=x.player(),b=x.player('冬青');a.pass();b.pass();
  const r=a.quote(),receipt=a.send(r).receipt;
  function offer(p,slot){
    p.enter('shichang01');
    const {stallId}=p.market('rent',{slot}).flea.ownStall;
    const {listing}=p.market('list',{stallId,category:'transports',itemId:car[0],quantity:1,unitPrice:100});
    p.enter();assert.equal(p.profile().inventory.transports.length,0);
    assert.equal(p.read().snow.listed,true);assert.equal(p.read().snow.available,false);
    return {stallId,listingId:listing.listingId,version:listing.version};
  }
  const {stallId,listingId,version}=offer(a,1);
  assert.equal(a.send(r).replayed,true);assert.equal(a.profile().inventory.transports.length,0);
  b.enter('shichang01');
  const {receiptId}=b.market('openShelf',{stallId}).openReceipt;
  b.market('buy',{stallId,listingId,quantity:1,quotedUnitPrice:100,expectedListingVersion:version,openReceiptId:receiptId});
  b.enter();assert.equal(b.read().snow.owned,true);assert.equal(b.read().snow.claim,null);
  assert.throws(()=>b.send(),code('TAKEN'));
  assert.equal(a.read().snow.listed,false);assert.equal(a.read().snow.owned,false);
  assert.deepEqual(a.send({...r,check:true}).receipt,receipt);assert.throws(()=>a.send(),code('TAKEN'));
  const second=offer(b,2);assert.throws(()=>b.send(),code('TRADE'));
  b.enter('shichang01');b.market('removeListing',{stallId:second.stallId,listingId:second.listingId});b.enter();
  assert.deepEqual(b.profile().inventory.transports,[car]);assert.equal(b.read().snow.listed,false);
  assert.throws(()=>b.send(),code('TAKEN'));assert.equal(a.profile().inventory.transports.length,0);
});

test('可乐飞船 · 从码头戴帽进船，换乘、换色、恢复、返海；背包原有其他地点及其他车型也能美容',async t=>{
  const x=winter(t),a=x.player(),{store}=x,{a:id,ctx}=a;
  const wear=hat=>store.updateProfile(id,{outfit:{hat}}),paint=body=>store.chargeAction(id,body,ctx);
  const request=(scene,carId,before,paint)=>({action:'paint',requestId:randomUUID(),scene,server:1,carId,before,paint});
  const ship=request('colaShip',car[0],'factory','mint');
  a.pass();
  const driving=store.startReward(id,'driving_license');x.tick(15000);store.claimReward(id,driving.ticket,5);
  store.purchase(id,'40034');wear('40034');
  const mounted=a.profile(),claim=a.quote();
  a.send(claim);
  assert.deepEqual(a.profile().outfit,mounted.outfit);
  assert.deepEqual(a.profile().inventory.transports[0],mounted.inventory.transports[0]);
  assert.deepEqual(a.profile().inventory.items,mounted.inventory.items);
  assert.throws(()=>paint(ship),{code:'CAR_PAINT_ROOM'});
  assert.equal(paint(request('1','40034','factory','violet')).receipt.paint,'violet');
  a.enter('matou');store.rentQuayGear(id,{item:'shark',days:1,requestId:randomUUID()},ctx);
  a.enter('8');a.enter('colaShip');
  assert.equal(a.profile().outfit.hat,'shark');assert.throws(()=>paint(ship),{code:'CAR_PAINT_RIDE'});
  assert.equal(wear(car[0]).movementSpeed,160);
  const live=x.actors.get(id);
  for(const invalid of [{owner:id},{teamId:1},{sessionId:'old'},{server:2},{scene:'8'}]){
    x.actors.set(id,{...live,...invalid});assert.throws(()=>paint(ship),{status:409});
  }
  x.actors.set(id,live);assert.throws(()=>paint({...ship,server:2}),{code:'CAR_PAINT_ROOM'});
  assert.throws(()=>paint({...ship,carId:'40034'}),{code:'CAR_PAINT_RIDE'});
  const post=body=>a.http(body,200,'/api/transport/action');
  const fresh=await post(ship);
  assert.equal(fresh.replayed,false);assert.equal((await post(ship)).replayed,true);
  assert.equal(vehiclePaint(fresh.profile.inventory.transports[1]),'mint');
  assert.throws(()=>paint({...ship,requestId:randomUUID()}),{code:'CAR_PAINT_CHANGED'});
  for(let i=0;i<30;i++){x.tick(20000);store.recordDrive(id,true);}
  const restore=paint(request('colaShip',car[0],'mint','factory'));
  const [tea,snow]=restore.profile.inventory.transports;
  assert.equal(remainingPower(snow),BATTERY.card-BATTERY.tick);
  assert.equal(vehiclePaint(snow),'factory');assert.equal(vehiclePaint(tea),'violet');
  assert.deepEqual(paint(ship).profile.inventory.transports[1],snow);
  wear('shark');a.enter('8');assert.equal(a.profile().outfit.hat,'shark');
  a.enter('1');assert.deepEqual(a.send({...claim,check:true}).profile.inventory.transports[1],snow);
  wear('40034');a.enter('home',1,id);
  assert.equal(paint(request('home','40034','violet','aqua')).receipt.paint,'aqua');
});

test('一月礼包 · 旧盒帽同车、满仓、写入中断和重开，临界时刻复查不多发',t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec('PRAGMA foreign_keys=ON;CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL)');
  const account='7817999',ctx={sessionId:'gift'},expiry=end;
  let time=expiry-1,interrupt=false;
  const initial={...defaultProfile(account,'星星'),scene:'1'};
  db.prepare('INSERT INTO users VALUES(?,?)').run(account,JSON.stringify(initial));
  const write=p=>db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),account);
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const v=fn();db.exec('COMMIT');return v;}
    catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
  }
  const openStore=()=>createEnvoy({db,transaction,now:()=>time,activeTrial:(a,t)=>t<expiry?{expiresAt:expiry}:null,
    requireProfile:a=>JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(a).profile),
    persist:p=>{write(p);if(interrupt)throw Error('中断');time++;},
    hasKunta:()=>false,getLiveActor:()=>({scene:'1',server:1})});
  let s=openStore();
  const read=()=>s.getEnvoy(account,ctx),send=cmd=>s.envoyAction(account,cmd,ctx);
  const cmd=order(read().envoy);
  const legacy=structuredClone(initial);delete legacy.inventory.transports;write(legacy);
  assert.equal(read().envoy.snow.owned,false);assert.deepEqual(read().profile,legacy);
  for(const category of ['caps','transports']){
    const p=structuredClone(initial);p.inventory[category].push([40029,'旧车',0,'Infinity']);write(p);
    assert.equal(read().envoy.snow.owned,true);assert.throws(()=>send(cmd),code('TAKEN'));
    assert.deepEqual(read().profile,p);
  }
  const full=structuredClone(initial);full.inventory.transports=Array(10000).fill(['legacy','旧车']);write(full);
  assert.throws(()=>send(order(read().envoy)),code('LIMIT'));
  write(initial);interrupt=true;
  assert.throws(()=>send(cmd),/中断/);assert.deepEqual(read().profile,initial);
  assert.equal(read().envoy.snow.claim,null);
  interrupt=false;const paid=send(cmd);
  assert.equal(paid.serverTime,end-1);assert.equal(paid.receipt.claimedAt,end-1);
  assert.equal(paid.envoy.snow.season,2027);assert.equal(paid.envoy.snow.owned,true);
  s=openStore();assert.equal(read().envoy.snow.season,2028);
  const changes=()=>db.prepare('SELECT total_changes() n').get().n,n=changes();
  db.exec('PRAGMA query_only=ON');
  assert.deepEqual(send({...cmd,check:true}).receipt,paid.receipt);
  assert.throws(()=>send({...cmd,requestId:randomUUID(),check:true}),code('MISSING'));
  db.exec('PRAGMA query_only=OFF');
  assert.deepEqual(send(cmd).profile.inventory.transports,[car]);assert.equal(changes(),n);
});

test('一月礼包 · 同页先领周薪、赠帽和斗篷，继续使用最新回执里的车票无需离场',t=>{
  const x=winter(t),a=x.player();a.pass();
  const old=a.quote();
  let v=a.read();
  for(const action of ['wage','cherub','cloak']){
    const ticket=action==='cherub'?v.cherub.ticket:v.ticket;
    const result=a.send({action,ticket,week:v.week,requestId:randomUUID(),confirmed:true});
    v=result.envoy;assert.deepEqual(v.snow,a.read().snow);
  }
  assert.throws(()=>a.send(old),code('CHANGED'));
  assert.equal(a.send(order(v)).receipt.itemId,car[0]);
});
