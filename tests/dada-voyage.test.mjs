import test from 'node:test';
import assert from 'node:assert/strict';
import {createDadaFleet,DADA} from '../server/dada-fleet.mjs';
import {dropExpiredRentals,wearingRing} from '../server/quay.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';

import {noon,serverFixture} from './video-room-fixture.mjs';
const passenger=(account,server=1,hat='swim')=>({account,server,previous:'matou',previousServer:server,
  profile:{scene:'matou',server,outfit:{hat},inventory:{caps:[[hat,'救生圈',0,'Infinity']]}}});
const rider=(p,trip)=>({account:p.account,server:p.server,voyageId:trip.id});
test('one departure per station, one participant per account, exact day watch and boarding cutoffs',()=>{
  const fleet=createDadaFleet(),a=passenger('a'),b=passenger('b',1,'10040');
  assert.equal(fleet.board({...a,previous:'coffee2'},noon).ok,false);
  assert.equal(fleet.board({...a,previousServer:5},noon).ok,false);
  assert.equal(fleet.board(passenger('c',1,'shark'),noon).ok,false);
  assert.equal(fleet.board({...a,profile:{...a.profile,inventory:{caps:[]}}},noon).ok,false);
  assert.equal(fleet.dock(1,noon).departure,null);
  const trip=fleet.board(a,noon),departure=noon+120000;
  assert.equal(trip.id,departure);
  assert.equal(fleet.board(b,departure-1).id,departure);
  assert.equal(fleet.board(passenger('c'),departure).ok,false);
  assert.equal(fleet.read(rider(a,trip),departure-1).phase,'boarding');
  assert.equal(fleet.read(rider(a,trip),departure).phase,'sailing');
  assert.equal(fleet.read(rider(passenger('c'),trip),departure),null);
  assert.equal(fleet.board(passenger('c',2),departure).id,departure+120000);
  const resume={...a,previous:'',profile:{...a.profile,scene:'dada',outfit:{hat:'default'}}};
  assert.deepEqual(fleet.board(resume,departure+20000),trip);
  const next=departure+600000;
  assert.equal(fleet.dock(1,next-120001).available,false);
  assert.equal(fleet.dock(1,next-120000).available,true);
  assert.equal(fleet.board(passenger('c'),next-120000).id,next);
  assert.equal(fleet.read(rider(a,trip),next),null);
  assert.equal(fleet.board(resume,next).ok,false);
  for(const [clock,monster] of [['05:59:59',false],['06:00:00',true],['23:59:59',true],['00:00:00',false]]){
    const run=createDadaFleet(),d=Date.parse('2026-06-02T'+clock+'+08:00'),seat=rider(a,run.board(a,d-120000));
    assert.equal(run.read(seat,d+60000).monster,monster);
    if(!monster){
      assert.equal(run.read(seat,d+299999).phase,'sailing');
      assert.equal(run.read(seat,d+300000).destination,'beach');
    }
  }
});
test('episode 3: warning, simultaneous horns, frozen HP on victory and normal landing',()=>{
  const f=createDadaFleet(),a=passenger('a'),b=passenger('b');
  const x=rider(a,f.board(a,noon)),y=rider(b,f.board(b,noon)),d=x.voyageId,t=d+58000;
  assert.equal(f.read(x,d+49999).phase,'sailing');
  assert.equal(f.read(x,d+50000).phase,'warning');
  assert.equal(f.horn(x,d,t-1),false);
  assert.equal(f.horn(x,d-1,t),false);
  assert.equal(f.horn({...x,account:'passerby'},d,t),false);
  for(let i=0;i<30;i++){
    const time=t+i*DADA.hornGap;
    assert.equal(f.horn(x,d,time),true);
    assert.equal(f.horn(y,d,time),true);
    assert.equal(f.horn(x,d,time+1000),false);
  }
  const won=f.read(y,t+40000);
  assert.equal(won.phase,'won');assert.equal(won.monsterHp,0);assert.equal(won.horns,60);
  assert.equal(f.horn(x,d,t+50000),false);
  assert.equal(f.read(x,d+299999).shipHp,won.shipHp);
  assert.equal(f.read(x,d+300000).phase,'arrived');
  assert.equal(f.read(y,d+300000).destination,'beach');
});
test('a missed daytime attack ends with a loss poster and the dock, even across a suspended tab',()=>{
  const f=createDadaFleet(),a=passenger('a'),seat=rider(a,f.board(a,noon)),d=seat.voyageId,t=d+58000+20*9400;
  assert.equal(f.read(seat,t-1).shipHp,5);
  assert.equal(f.read(seat,t).phase,'lost');
  assert.equal(f.horn(seat,d,t),false);
  assert.equal(f.read(seat,t+12999).phase,'lost');
  assert.equal(f.read(seat,t+13000).phase,'arrived');
  assert.equal(f.read(seat,d+300000).destination,'matou');
  assert.equal(f.dock(1,d+300000).departure,d+600000);
});
test('rental expiry never erases an imported permanent alias or a replacement outfit',()=>{
  const p=passenger('alice',1,'10040').profile;
  const ring=['swim','救生圈',0,noon,'quay-rental-v1'];
  p.inventory.caps.push(ring);
  assert.equal(fleaItemDescriptor('caps',ring),null);
  assert.equal(dropExpiredRentals(p,noon-1),false);
  assert.equal(dropExpiredRentals(p,noon),true);assert.equal(wearingRing(p),true);
  assert.equal(p.inventory.caps.length,1);
});

test('online rentals require a real quay session, charge once, respect limits and expire exactly',async t=>{
  const f=await serverFixture(t),a=f.create('海港测试');
  const body={requestId:'swim_order_0001',item:'swim',days:2};
  assert.equal((await a.post(body,undefined,false)).status,401);
  assert.equal((await a.post(body)).status,409);
  const w=await a.connect();await w.join('matou');
  for(const claim of ['swim','shark'])assert.equal((await a.post({claim},'/api/claims')).status,409);
  for(const change of [{price:0},{days:0},{days:8},{days:'1'},{item:'toString'},{requestId:'x'}]){
    assert.equal((await a.post({...body,...change})).status,400);
  }
  assert.equal(a.profile.coins,a.p.coins);
  const result=await Promise.all([a.post(body),a.post(body)]);
  assert.deepEqual(result.map(r=>r.replayed).sort(),[false,true]);
  assert.equal(a.profile.coins,a.p.coins-100);
  assert.equal(a.profile.outfit.hat,'swim');
  assert.equal(a.profile.inventory.caps.length,1);
  assert.equal((await a.post({...body,days:1})).status,409);
  assert.equal((await a.post({...body,requestId:'different_order'})).status,409);
  const shark=await a.post({...body,days:7,item:'shark',requestId:'shark_order_0001'});
  assert.equal(shark.status,200);assert.equal(shark.rental.price,350);
  assert.equal(a.profile.coins,a.p.coins-450);
  f.advance(noon+2*86400000);
  assert.deepEqual(a.profile.inventory.caps.map(r=>r[0]),['shark']);
  assert.equal(a.profile.outfit.hat,'shark');
  assert.equal((await a.post(body)).replayed,true);
  assert.deepEqual(a.profile.inventory.caps.map(r=>r[0]),['shark']);
  f.advance(noon+7*86400000);
  assert.equal(a.profile.outfit.hat,'default');
  assert.equal(a.profile.inventory.caps.length,0);
  assert.equal((await a.post(body)).status,401,'the original seven-day login has expired too');
  assert.equal(a.profile.coins,a.p.coins-450);
});
test('two independent WebSockets share a voyage and a reconnect cannot reset the monster or double-fire',async t=>{
  const f=await serverFixture(t),a=f.create('乘客甲'),b=f.create('乘客乙');
  const x=await a.connect(),y=await b.connect();
  await x.join('dada','quay-return');
  for(const [user,client] of [[a,x],[b,y]]){
    await client.join('matou');
    assert.equal((await user.post({item:'swim',days:1,requestId:'ticket_order_001'})).status,200);
    await client.join('dada');
  }
  const aboard=p=>p.scene==='dada'&&p.state.phase==='boarding';
  const {state:{id}}=await x.wait('quay',aboard);
  assert.equal((await y.wait('quay',aboard)).state.id,id);
  f.advance(id+58000);
  const horn={type:'dada-horn',id};
  x.send(horn);x.send(horn);y.send({...horn,id:id+1});y.send(horn);
  const battle=p=>p.state.phase==='battle'&&p.state.horns===2;
  await y.wait('quay',battle);
  x.ws.close();
  const reconnected=await a.connect();
  await reconnected.join('dada');await reconnected.wait('quay',battle);
  reconnected.send(horn);
  f.advance(id+246000);
  const loss=await y.wait('quay',p=>p.state.phase==='lost');
  assert.equal(loss.state.horns,2);assert.equal(loss.state.shipHp,0);
  f.advance(id+259000);
  assert.equal((await reconnected.wait('quay',p=>p.state.phase==='arrived')).state.destination,'matou');
  assert.equal(a.profile.coins,a.p.coins-50);assert.equal(b.profile.coins,b.p.coins-50);
});
