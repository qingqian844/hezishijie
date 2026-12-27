import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {createGarageStore} from '../server/garage-store.mjs';
import {garageCatalog} from '../server/garage-catalog.mjs';

const err=key=>({code:'GARAGE_'+key});
const date=Date.UTC(2026,1,2,4);
function order(owner,car,paintId,server=1){
  return {action:'sprayCar',owner,server,instanceId:car.instanceId,paintId,previousPaintId:car.paintId||'',
    version:car.paintVersion??0,requestId:randomUUID(),confirmed:true};
}

function game(t){
  let time=date,n=7632200,draining=false;
  const live=new Map(),now=()=>time,notices=[];
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++n),isDeploymentDraining:()=>draining,
    getPresence:a=>live.get(a),getLiveActor:(a,{sessionId})=>live.get(a)?.sessionId===sessionId?live.get(a):null});
  t.after(()=>store.close());
  const api=createApi({store,now,rateLimits:false,onProfile:p=>notices.push(p)});
  function player(name){
    const {account}=store.createUser({name,passwordHash:'scrypt$garage-spray-tests'});
    const ctx=store.createSession(account);
    function enter(owner=account,server=1){
      store.savePosition(account,{scene:'garage',server,visitOwner:owner});
      live.set(account,{online:true,authenticated:true,scene:'garage',owner,server,sessionId:ctx.sessionId});
    }
    enter();
    const send=body=>store.garageAction(account,body,ctx),read=()=>store.getGarage(account).garage.cars[0];
    const id=send({action:'claimStarter'}).garage.cars[0].instanceId;
    const spray=color=>order(account,read(),color,live.get(account).server);
    const pk=fields=>store.garagePkAction(account,{requestId:randomUUID(),expectedVersion:store.getGaragePk(account).garagePk.version,...fields}).pk;
    async function http(body,status=200,suffix='',during){
      const bytes=Buffer.from(JSON.stringify(body??{}));
      async function* parts(){yield bytes.subarray(0,1);during?.();yield bytes.subarray(1);}
      const req=Readable.from(parts());
      Object.assign(req,{method:body?'POST':'GET',url:'/api/garage'+(body?'/action':'')+suffix,
        socket:{remoteAddress:'127.0.0.1'},headers:{host:'local.invalid',origin:'http://local.invalid',cookie:'box_session='+ctx.token,
        'content-type':'application/json','content-length':String(bytes.length)}});
      let code,result;
      await api(req,{writeHead(n){code=n;},end(raw){result=JSON.parse(raw);this.writableEnded=true;}});
      assert.equal(code,status,result?.message);return result;
    }
    return {account,id,ctx,enter,read,send,spray,pk,http};
  }
  return {store,player,live,notices,now,tick(ms){time+=ms;},pause(value){draining=value;}};
}

test('变色喷枪 · 九色独立，原三色门槛和收藏不变，免费确认，换站重登查原单不重喷',async t=>{
  const g=game(t),a=g.player('晨曦'),before=await a.http();
  const colors=before.catalog.sprayPaints;
  assert.deepEqual(colors.map(p=>p.id),['gray','sun','leaf','orange','rose','mint','ocean','berry','grape']);
  assert.deepEqual(colors.map(p=>p.races),[0,0,0,0,0,0,1,2,3]);
  assert.deepEqual(colors.slice(6),before.catalog.paints);
  assert.equal(before.garage.completedFriendRaces,0);
  const book=()=>g.store.getBackpack(a.account).book,stock=book().stock;
  assert.equal(before.garage.cars[0].paintId,undefined);
  const body=a.spray('sun');
  assert.equal((await a.http({...body,paintId:'ocean'},409)).code,'GARAGE_PAINT_LOCKED');
  const ok=await a.http(body);
  assert.equal(ok.replayed,false);assert.deepEqual(ok.spray,{...body,at:g.now()});
  assert.equal(ok.garage.cars[0].paintVersion,1);assert.equal(book().vehicle.paintId,'sun');
  assert.deepEqual(book().stock,stock);
  for(const k of ['energy','wrenches','toolboxes','xp','eggCrystals','selectedCarId'])
    assert.deepEqual(ok.garage[k],before.garage[k]);
  for(const k of ['coins','bankCoins','inventory'])assert.deepEqual(ok.profile[k],before.profile[k]);
  const repeat=await a.http(body);assert.equal(repeat.replayed,true);assert.deepEqual(repeat.spray,ok.spray);
  assert.equal(repeat.profile.revision,ok.profile.revision);assert.equal(g.notices.length,1);
  for(const different of [{paintId:'mint'},{requestId:body.requestId.replaceAll('-','')},{version:1},{server:2}])
    assert.equal((await a.http({...body,...different},409)).code,'GARAGE_SPRAY_CONFLICT');
  a.send(a.spray('gray'));a.send(a.spray(''));assert.equal(book().vehicle.paintId,null);
  Object.assign(a.ctx,g.store.createSession(a.account));a.enter(a.account,2);
  const fresh=a.send(a.spray('mint'));
  g.pause(true);
  const old=await a.http(body);
  assert.equal(old.replayed,true);assert.deepEqual(old.spray,ok.spray);
  assert.equal(old.profile.server,2);assert.equal(old.profile.revision,fresh.profile.revision);
  assert.equal(old.garage.cars[0].paintId,'mint');assert.equal(old.garage.cars[0].paintVersion,4);
  assert.throws(()=>a.send(a.spray('sun')),err('SPRAY_PAUSED'));
});

test('变色喷枪 · 车主、站台、实例、同步状态和严格字段，旧会话不能代确认',async t=>{
  const g=game(t),a=g.player('朝阳'),b=g.player('明月'),body=a.spray('leaf');
  for(const patch of [{confirmed:false},{paintId:'gold'},{version:null},{version:-1},{requestId:'bad'},{owner:1234567},{previousPaintId:undefined}])
    assert.equal((await a.http({...body,...patch},400)).code,'GARAGE_SPRAY_FIELDS');
  assert.equal((await a.http({...body,price:0},400)).code,'GARAGE_FIELDS');
  assert.equal((await a.http(body,400,'?server=2')).code,'UNKNOWN_FIELD');
  assert.throws(()=>a.send({...body,paintId:''}),err('PAINT_SAME'));
  assert.throws(()=>a.send({...body,instanceId:b.id}),err('CAR_NOT_OWNED'));
  assert.throws(()=>b.send(body),err('SPRAY_ROOM'));
  assert.throws(()=>a.send({...body,server:2}),err('SPRAY_ROOM'));
  assert.throws(()=>a.send({...body,previousPaintId:'sun'}),err('PAINT_CHANGED'));
  assert.throws(()=>g.store.garageAction(a.account,body),err('SPRAY_ROOM'));
  const here=g.live.get(a.account);
  for(const patch of [{server:2},{scene:'home'},{owner:b.account},{teamId:12},{sessionId:'gone'}]){
    g.live.set(a.account,{...here,...patch});assert.throws(()=>a.send(body),err('SPRAY_ROOM'));
  }
  g.live.set(a.account,here);
  const expired=await a.http(body,401,'',()=>g.store.deleteSession('box_session='+a.ctx.token));
  assert.equal(expired.code,'AUTH_REQUIRED');assert.equal(a.read().paintId,undefined);
});

test('变色喷枪 · 访客只看颜色，真实 PK 快照保留喷漆，三场逐色解锁，原装饰也会更新版本',t=>{
  const g=game(t),a=g.player('晴天'),b=g.player('微风');
  g.store.respondFriend(b.account,g.store.requestFriend(a.account,b.account).request.id,'accept');
  a.send(a.spray('rose'));b.send(b.spray('leaf'));
  const stale=b.spray('gray');
  a.enter(b.account);
  const visitor=g.store.getGarage(a.account,b.account);
  assert.ok(visitor.readOnly);assert.equal(visitor.garage.cars[0].paintId,'leaf');
  assert.equal(visitor.garage.cars[0].paintVersion,undefined);
  assert.equal(visitor.garage.spray,undefined);
  assert.throws(()=>a.send(a.spray('gray')),err('SPRAY_ROOM'));
  let i=0;
  for(const color of ['ocean','berry','grape']){
    const body=b.spray(color);
    assert.throws(()=>b.send(body),err('PAINT_LOCKED'));
    const invite=a.pk({action:'invite',garageOwner:b.account,ownCarInstanceId:a.id,opponentCarInstanceId:b.id});
    assert.throws(()=>b.send(body),err('PK_BUSY'));
    const race=b.pk({action:'accept',pkId:invite.pkId});
    assert.deepEqual(race.racers.map(r=>r.car.paintId),['rose',body.previousPaintId]);
    for(const r of race.racers)assert.equal(r.car.paintVersion,undefined);
    assert.throws(()=>b.send(body),err('PK_BUSY'));
    g.tick(race.readyAt-g.now());g.store.sweepGaragePk();
    const result=b.send(body);assert.equal(result.garage.completedFriendRaces,++i);
    assert.equal(result.garage.cars[0].paintId,color);
    assert.equal(g.store.getGaragePk(b.account).garagePk.history[0].racers[1].car.paintId,body.previousPaintId);
    assert.equal(g.store.getGarage(a.account,b.account).garage.cars[0].paintId,color);
  }
  const old=paintId=>b.send({action:'paintCar',instanceId:b.id,previousPaintId:b.read().paintId||'',paintId});
  assert.throws(()=>old('sun'),err('PAINT_UNKNOWN'));
  old('');old('ocean');assert.equal(b.read().paintVersion,6);
  b.send(b.spray('leaf'));assert.throws(()=>b.send(stale),err('PAINT_CHANGED'));
  const second=b.spray('gray');old('ocean');b.send(b.spray('leaf'));
  assert.throws(()=>b.send(second),err('PAINT_CHANGED'));
  old('');assert.equal(b.read().paintId,undefined);
  b.send({action:'train',instanceId:b.id,mode:'basic'});
  assert.throws(()=>b.send(b.spray('gray')),err('TRAINING_ACTIVE'));
});

test('变色喷枪 · 十四款、两种苹果编号、同款不同车、非适用车型、回滚和退役后查单',t=>{
  // One synthetic collection with every classic model, duplicate instances
  // and two later series. The production PK and visit flows run above.
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec('PRAGMA foreign_keys=ON;CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT);CREATE TABLE claims(account TEXT,claim TEXT,claimed_at INTEGER,PRIMARY KEY(account,claim))');
  const account='7632400',ctx={sessionId:'test'},p={account,name:'模型车',revision:0,scene:'garage',server:1,visitOwner:account,coins:3000,inventory:{items:[]}};
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  run('INSERT INTO users VALUES(?,?)',account,JSON.stringify(p));
  let workshop=false;
  const deps={db,one,run,now:()=>date,getLiveActor:()=>({server:1,owner:account,scene:'garage'}),isGarageWorkshopBusy:()=>workshop,
    requireProfile:()=>JSON.parse(one('SELECT profile FROM users').profile),
    persist:q=>run('UPDATE users SET profile=?',JSON.stringify({...q,revision:q.revision+1})),
    transaction(fn){db.exec('BEGIN');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}}};
  let store=createGarageStore(deps);
  const send=body=>store.garageAction(account,body,ctx),read=()=>store.getGarage(account).garage;
  const starter=send({action:'claimStarter'}).garage.cars[0];
  const state=()=>JSON.parse(one('SELECT data FROM garage_state').data);
  const data=state(),save=d=>run('UPDATE garage_state SET data=?',JSON.stringify(d));
  const {classicCars,snowSeries,iceCream}=garageCatalog();
  assert.equal(classicCars.length,13);
  const classic=[...classicCars,{id:'41000001',name:'苹果车'},classicCars[0]];
  for(const {id,name} of [...classic,snowSeries[0],iceCream.offers[0]])
    data.cars.push({id,name,instanceId:randomUUID(),xp:0,receivedAt:date});
  data.cars[1].paintId='berry'; // An old save before per-instance colour revisions.
  save(data);
  const cars=read().cars,duplicate=cars.at(-3),sample=cars[1],spray=order(account,sample,'rose');
  assert.equal(sample.paintId,'berry');assert.equal(sample.paintVersion,undefined);
  assert.equal(duplicate.id,sample.id);assert.notEqual(duplicate.instanceId,sample.instanceId);
  for(const car of cars.slice(-2))assert.throws(()=>send(order(account,car,'mint')),err('PAINT_CAR'));
  workshop=true;assert.throws(()=>send(spray),err('WORKSHOP_BUSY'));workshop=false;
  save({...data,cars:[...data.cars,data.cars[1]]});
  assert.throws(()=>send(spray),err('PAINT_CHANGED'));
  save({...data,race:{status:'active',expiresAt:date+10000}});
  assert.throws(()=>send(spray),err('RACE_ACTIVE'));save(data);
  db.exec("CREATE TRIGGER refuse_color BEFORE UPDATE ON garage_state BEGIN SELECT RAISE(ABORT,'write stopped');END");
  assert.throws(()=>send(spray),/write stopped/);db.exec('DROP TRIGGER refuse_color');
  assert.equal(one('SELECT count(*) n FROM garage_spray_receipts').n,0);assert.deepEqual(state(),data);
  const ok=send(spray);assert.equal(ok.replayed,false);
  assert.equal(ok.garage.cars.at(-3).paintId,undefined);
  assert.equal(ok.garage.selectedCarId,starter.instanceId);
  for(const car of cars.slice(0,-2))if(car!==sample)send(order(account,car,'orange'));
  const current=read();assert.equal(current.cars[1].paintId,'rose');assert.equal(current.cars.at(-3).paintId,'orange');
  assert.equal(current.cars.filter(car=>car.paintId==='orange').length,15);
  store=createGarageStore(deps);assert.equal(read().cars[1].paintVersion,1);
  const retired=send({action:'retireCar',instanceId:sample.instanceId,nextId:starter.instanceId,confirmed:true,requestId:randomUUID(),
    ticket:current.retirement.tickets[1],server:1,version:current.parking.version});
  const again=send(spray);assert.equal(again.replayed,true);assert.deepEqual(again.spray,ok.spray);
  assert.equal(again.garage.cars.some(row=>row.instanceId===sample.instanceId),false);
  assert.deepEqual(again.garage.cars,retired.garage.cars);
  assert.throws(()=>send({...spray,requestId:randomUUID()}),err('CAR_NOT_OWNED'));
});
