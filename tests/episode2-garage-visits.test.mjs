import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {GARAGE_RULES as R} from '../server/garage-catalog.mjs';
import {VISITABLE_SCENES} from '../server/social-store.mjs';

const tables=['users','garage_state','claims','mission_progress','mission_receipts','friendships','friend_requests','social_blocks','social_versions'];
function fixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});
  const directory=mkdtempSync(join(root,'garage-visits-')),filename=join(directory,'world.sqlite');
  let serial=9100000,time=Date.UTC(2026,9,7,6),store;
  const open=()=>store=createStore({filename,now:()=>time,accountNumber:()=>String(++serial)});open();
  t.after(()=>{store.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  function inspect(fn){const db=new DatabaseSync(filename);try{return fn(db);}finally{db.close();}}
  const rows=table=>inspect(db=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
  const snapshot=()=>JSON.stringify(tables.map(table=>[table,rows(table)]));
  const raw=account=>inspect(db=>db.prepare('SELECT * FROM garage_state WHERE account=?').get(account));
  const user=name=>store.createUser({name,passwordHash:'scrypt$isolated-garage-visits-fixture'}).account;
  const a=user('车库拜访甲'),b=user('车库主人乙'),c=user('未授权车库丙');
  function friends(first=a,second=b){const request=store.requestFriend(first,second).request;store.respondFriend(second,request.id,'accept');}
  return {get store(){return store;},a,b,c,inspect,rows,snapshot,raw,friends,advance(ms){time+=ms;},reopen(){store.close();open();}};
}
const rejected=(fn,code)=>assert.throws(fn,error=>error.code===code);
const starter=(x,account=x.b)=>x.store.garageAction(account,{action:'claimStarter'});

test('only garage joins the existing friend-visit allowlist; unrelated private scenes remain denied',t=>{
  const x=fixture(t);x.friends();
  assert.deepEqual(VISITABLE_SCENES,['home','homeEarly','farm','mushroom1','garden1','bear1','strawberry1','garage']);
  assert.deepEqual(x.store.resolveVisit(x.a,x.b,'garage'),{owner:{account:x.b,name:'车库主人乙'},ownerAccount:x.b,readOnly:true});
  for(const scene of ['spiritRoom','story1act1','tang','coffee2','constructor'])rejected(()=>x.store.resolveVisit(x.a,x.b,scene),'VISIT_FORBIDDEN');
});

test('accepted visit returns actual host car/training/resources but only viewer profile, and repeated reads do not write either account',t=>{
  const x=fixture(t);x.friends();const host=starter(x),id=host.garage.cars[0].instanceId;
  x.store.garageAction(x.b,{action:'buySupply',kind:'eggCrystals',quantity:2});
  x.store.garageAction(x.b,{action:'train',instanceId:id,mode:'basic'});
  const profile=x.store.getProfile(x.a),saved=x.raw(x.b),hostState=JSON.parse(saved.data),before=x.snapshot();
  for(let i=0;i<3;i++){
    const result=x.store.getGarage(x.a,x.b);
    assert.deepEqual(result.profile,profile);assert.equal(result.profile.account,x.a);assert.equal(result.profile.coins,3000);
    assert.deepEqual(result.garage.owner,{account:x.b,name:'车库主人乙'});assert.equal(result.readOnly,true);assert.equal(result.garage.readOnly,true);assert.equal(result.garage.canClaimStarter,false);
    assert.equal(result.garage.cars[0].instanceId,id);assert.equal(result.garage.cars.length,hostState.cars.length);assert.equal(result.garage.selectedCarId,id);
    assert.deepEqual(result.garage.training,{...hostState.training,remainingMs:60000,ready:false});
    for(const key of ['energy','wrenches','toolboxes','eggCrystals','xp'])assert.equal(result.garage[key],hostState[key]);
    for(const key of ['profile','inventory','coins','bankCoins','session','token'])assert.equal(Object.hasOwn(result.garage,key),false);
    assert.equal(result.garage.tutorial.claimed,true);assert.ok(result.catalog.starter);
  }
  assert.equal(x.snapshot(),before);assert.deepEqual(x.raw(x.b),saved);assert.equal(x.raw(x.a),undefined);
});

test('visiting a host with no garage save shows an empty read-only garage and cannot create cars, claims, profile changes or state',t=>{
  const x=fixture(t);x.friends();const before=x.snapshot();
  const result=x.store.getGarage(x.a,x.b);assert.deepEqual(result.garage.cars,[]);assert.equal(result.garage.selectedCarId,null);
  assert.equal(result.garage.canClaimStarter,false);assert.equal(result.garage.tutorial.claimed,false);assert.equal(result.garage.readOnly,true);
  for(const key of ['energy','wrenches','toolboxes','eggCrystals','xp'])assert.equal(result.garage[key],0);
  assert.equal(x.raw(x.b),undefined);assert.equal(x.raw(x.a),undefined);assert.equal(x.snapshot(),before);
});

test('a visitor never expires or persists the host race; self GET preserves the prior authoritative expiry behavior',t=>{
  const x=fixture(t);x.friends();const id=starter(x).garage.cars[0].instanceId;
  const race=x.store.garageAction(x.b,{action:'startRace',instanceId:id,mode:'solo'}).race;
  x.advance(R.raceExpiryMs);const saved=x.raw(x.b),before=x.snapshot();
  const visit=x.store.getGarage(x.a,x.b);assert.equal(visit.garage.race.raceId,race.raceId);assert.equal(visit.garage.race.status,'active');
  assert.deepEqual(x.raw(x.b),saved);assert.equal(x.snapshot(),before);
  const own=x.store.getGarage(x.b);assert.equal(own.garage.race.status,'abandoned');assert.equal(own.readOnly,false);assert.equal(own.garage.readOnly,false);
  assert.equal(JSON.parse(x.raw(x.b).data).race.status,'abandoned');assert.equal(x.store.getProfile(x.b).coins,3000);assert.equal(x.rows('mission_receipts').length,0);
});

test('non-friend, pending, removed and blocked relations reject without mutating protected state; re-open keeps access decisions',t=>{
  const x=fixture(t);starter(x);
  let before=x.snapshot();rejected(()=>x.store.getGarage(x.a,x.b),'VISIT_FORBIDDEN');assert.equal(x.snapshot(),before);
  const request=x.store.requestFriend(x.a,x.b).request;before=x.snapshot();rejected(()=>x.store.getGarage(x.a,x.b),'VISIT_FORBIDDEN');assert.equal(x.snapshot(),before);
  x.store.respondFriend(x.b,request.id,'accept');assert.equal(x.store.getGarage(x.a,x.b).garage.owner.account,x.b);
  x.reopen();assert.equal(x.store.getGarage(x.a,x.b).readOnly,true);
  x.store.removeFriend(x.b,x.a);before=x.snapshot();rejected(()=>x.store.getGarage(x.a,x.b),'VISIT_FORBIDDEN');assert.equal(x.snapshot(),before);
  x.friends();x.store.blockFriend(x.a,x.b);before=x.snapshot();rejected(()=>x.store.getGarage(x.a,x.b),'VISIT_FORBIDDEN');rejected(()=>x.store.getGarage(x.b,x.a),'VISIT_FORBIDDEN');assert.equal(x.snapshot(),before);
  x.store.unblockFriend(x.a,x.b);rejected(()=>x.store.getGarage(x.a,x.b),'VISIT_FORBIDDEN');x.friends();x.store.blockFriend(x.b,x.a);x.reopen();
  before=x.snapshot();rejected(()=>x.store.getGarage(x.a,x.b),'VISIT_FORBIDDEN');assert.equal(x.snapshot(),before);
});

test('visitor cannot choose host actions or use host instance, and a later self action only grants self state',t=>{
  const x=fixture(t);x.friends();const host=starter(x),id=host.garage.cars[0].instanceId;
  const saved=x.raw(x.b);x.store.getGarage(x.a,x.b);const before=x.snapshot();
  for(const body of [{action:'claimStarter',owner:x.b},{action:'selectCar',instanceId:id,owner:x.b},{action:'startRace',instanceId:id,mode:'solo',owner:x.b},{action:'buySupply',kind:'wrenches',quantity:1,owner:x.b}])rejected(()=>x.store.garageAction(x.a,body),'GARAGE_FIELDS');
  rejected(()=>x.store.garageAction(x.a,{action:'selectCar',instanceId:id}),'GARAGE_CAR_NOT_OWNED');assert.equal(x.snapshot(),before);
  const result=starter(x,x.a);assert.equal(result.profile.account,x.a);assert.equal(result.garage.owner.account,x.a);assert.equal(result.readOnly,false);assert.equal(result.garage.readOnly,false);
  assert.notEqual(result.garage.cars[0].instanceId,id);assert.deepEqual(x.raw(x.b),saved);
});

test('self default and explicit owner retain starter/training functionality; invalid/unknown owner never falls back to a friend or writes data',t=>{
  const x=fixture(t);const initial=x.store.getGarage(x.a);assert.equal(initial.garage.owner.account,x.a);assert.equal(initial.garage.owner.name,'车库拜访甲');assert.equal(initial.garage.canClaimStarter,true);assert.equal(initial.readOnly,false);
  assert.deepEqual(x.store.getGarage(x.a,x.a),initial);
  const id=starter(x,x.a).garage.cars[0].instanceId;const action=x.store.garageAction(x.a,{action:'train',instanceId:id,mode:'basic'});
  assert.equal(action.garage.owner.account,x.a);assert.equal(action.garage.readOnly,false);assert.equal(action.readOnly,false);
  const before=x.snapshot();for(const owner of ['',1234567,'constructor','1234567890',null])rejected(()=>x.store.getGarage(x.a,owner),'INVALID_ACCOUNT');
  rejected(()=>x.store.getGarage(x.a,'9999999'),'ACCOUNT_NOT_FOUND');assert.equal(x.snapshot(),before);
});
