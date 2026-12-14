import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createStore} from '../server/store.mjs';
import {fixture} from './helpers/farm-http-client-fixture.mjs';

const cotton='22000001',apple='22000005',dayMs=86400000;
function calendar(t){
  let epoch=Date.UTC(2026,9,1,15,59,59,900);
  const dir=mkdtempSync(join(tmpdir(),'hezi-entries-')),filename=join(dir,'game.sqlite');
  const open=()=>createStore({filename,now:()=>epoch});
  let store=open();
  const db=new DatabaseSync(filename);
  t.after(()=>{db.close();store.close();rmSync(dir,{recursive:true,force:true});});
  const {account}=store.createUser({name:'日历甲',passwordHash:'scrypt$fixture'});
  const other=store.createUser({name:'日历乙',passwordHash:'scrypt$fixture'}).account;
  const get=(scene='farm')=>store.getSceneGifts(account,scene).sceneGifts;
  return {
    account,other,db,get,get store(){return store;},restart(){store.close();store=open();},
    enter:(scene='farm',visitOwner=account)=>store.savePosition(account,{scene,visitOwner}),
    advance:n=>{epoch+=n;},seeds:()=>store.getFarm(account).farm.seeds,
    claim:(requestId,scene='farm',day=get(scene).day)=>store.claimSceneGift(account,scene,{requestId,day})
  };
}

test('separate authenticated owner calendars across Shanghai midnight, missed claim, missed day and restart',t=>{
  const x=calendar(t);
  assert.equal(x.store.observeSceneEntry,undefined);
  assert.equal(x.store.grantGarageGift,undefined);
  assert.equal(x.get().streakDays,0);assert.equal(x.get().canClaim,false);
  assert.throws(()=>x.claim('not-home'),{code:'SCENE_GIFT_ENTRY'});
  x.enter('farm',x.other);
  assert.equal(x.get().streakDays,0);assert.equal(x.store.getSceneGifts(x.other,'farm').sceneGifts.streakDays,0);
  x.enter();x.enter();assert.equal(x.get().streakDays,1);
  assert.deepEqual(x.get().today,[{id:cotton,quantity:2}]);const preview=x.get().tomorrow;
  x.enter('garage');assert.equal(x.get().canClaim,false);
  assert.throws(()=>x.claim('not-home'),{code:'SCENE_GIFT_ENTRY'});
  const garage=x.claim('garage-1','garage');
  assert.deepEqual(garage.receipt.items,[{id:'energy',quantity:500},{id:'wrenches',quantity:1}]);
  assert.equal(x.store.getGarage(x.account).garage.energy,500);assert.equal(x.store.getGarage(x.account).garage.wrenches,1);
  x.advance(100);assert.equal(x.get().day,'2026-10-02');assert.equal(x.get('garage').canClaim,false);
  x.enter();assert.equal(x.get().streakDays,2);assert.deepEqual(x.get().today,preview);
  assert.equal(x.get('garage').streakDays,0);assert.equal(x.get().canClaim,true);
  const before=x.seeds(),receipt=x.claim('farm-two').receipt;
  assert.deepEqual(receipt.items,[{id:cotton,quantity:2},{id:apple,quantity:2}]);
  assert.equal(x.seeds()[cotton],(before[cotton]??0)+2);assert.equal(x.seeds()[apple],(before[apple]??0)+2);
  x.restart();
  assert.equal(x.get().claimed,true);assert.deepEqual(x.claim('farm-two').receipt,receipt);
  assert.throws(()=>x.claim('same-day'),{code:'SCENE_GIFT_CLAIMED'});
  assert.throws(()=>x.claim('garage-1'),{code:'SCENE_GIFT_CONFLICT'});
  x.advance(dayMs);x.enter();assert.equal(x.get().streakDays,3);assert.deepEqual(x.get().today,preview);
  assert.throws(()=>x.claim('farm-two'),{code:'SCENE_GIFT_CONFLICT'});
  const old=x.claim('farm-two','farm',receipt.day);
  assert.equal(old.replayed,true);assert.equal(old.sceneGifts.claimed,false);
  assert.throws(()=>x.claim('farm-new','farm',receipt.day),{code:'SCENE_GIFT_NEW_DAY'});
  assert.equal(x.seeds()[cotton],(before[cotton]??0)+2);
  x.advance(2*dayMs);x.enter();assert.equal(x.get().streakDays,1);assert.equal(x.get().today.length,1);
  x.enter('garage');assert.equal(x.get('garage').streakDays,1);
});

test('full apple slot or wrench limit rolls back entire bundle and leaves the same ticket available',t=>{
  const x=calendar(t);x.enter();x.advance(dayMs);x.enter();
  const original=x.seeds(),revision=x.store.getProfile(x.account).revision;
  const setApple=x.db.prepare(`UPDATE farms SET data=json_set(data,'$.seeds."22000005"',?) WHERE account=?`);
  setApple.run(9998,x.account);
  assert.throws(()=>x.claim('overflow-1'),{code:'SEED_CAPACITY'});
  assert.equal(x.get().canClaim,true);assert.equal(x.seeds()[cotton],original[cotton]);
  assert.equal(x.store.getProfile(x.account).revision,revision);
  setApple.run(9997,x.account);x.claim('overflow-1');assert.equal(x.seeds()[apple],9999);
  x.enter('garage');x.claim('garage-2','garage');x.advance(dayMs);x.enter('garage');
  x.db.prepare(`UPDATE garage_state SET data=json_set(data,'$.wrenches',1000000) WHERE account=?`).run(x.account);
  assert.throws(()=>x.claim('overflow-2','garage'),{code:'GARAGE_RESOURCE_LIMIT'});
  assert.equal(x.get('garage').canClaim,true);assert.equal(x.store.getGarage(x.account).garage.energy,500);
});

test('real HTTP scene gift routes enforce identities, closed fields, day and duplicate submissions',async t=>{
  const x=await fixture(t),{account,cookie}=x.a;
  const read=scene=>x.ok('/api/'+scene+'/gifts',{cookie}).then(r=>r.data.sceneGifts);
  const post=(scene,body,token=cookie)=>x.api('/api/'+scene+'/gifts/claim',{cookie:token,method:'POST',body});
  assert.equal((await x.api('/api/farm/gifts')).status,401);
  assert.equal((await x.api('/api/farm/gifts?owner='+account,{cookie})).status,400);
  const b=x.stored(x.b),before=x.stored(x.a).farm.seeds;
  for(const scene of ['farm','garage']){
    x.game.store.savePosition(account,{scene,visitOwner:account});
    const row=await read(scene),body={day:row.day,requestId:'reward-'+scene};
    assert.equal(row.canClaim,true);
    for(const extra of [{scene},{quantity:500},{account:x.b.account},{day:1},{requestId:'!'}])
      assert.equal((await post(scene,{...body,...extra})).status,400);
    assert.equal((await post(scene,body,x.b.cookie)).status,409);
    const responses=await Promise.all([post(scene,body),post(scene,body)]);
    assert.deepEqual(responses.map(r=>r.status),[200,200]);
    assert.deepEqual(responses.map(r=>r.data.replayed).sort(),[false,true]);
    assert.deepEqual(responses[0].data.receipt,responses[1].data.receipt);
    assert.equal((await post(scene,{...body,requestId:'other-ticket'})).status,409);
    assert.equal((await read(scene)).claimed,true);
  }
  const a=x.stored(x.a);
  assert.equal(a.farm.seeds[cotton],(before[cotton]??0)+2);
  assert.equal(a.farm.seeds[apple],before[apple]);
  assert.equal(x.game.store.getGarage(account).garage.energy,500);
  assert.deepEqual(x.stored(x.b),b);
});
