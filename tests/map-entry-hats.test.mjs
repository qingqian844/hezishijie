import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {CATALOG} from '../server/catalog.mjs';

async function fixture(t){
  const base=resolve('work/test-databases');mkdirSync(base,{recursive:true});
  const directory=mkdtempSync(join(base,'map-entry-hats-')),filename=join(directory,'world.sqlite');let serial=7933000,nonce=0;
  const now=()=>Date.parse('2026-10-08T02:00:00Z'),store=createStore({filename,now,legacyQuayGifts:true,accountNumber:()=>String(++serial)}),api=createApi({store,now,rateLimits:false});
  const server=createServer((req,res)=>api(req,res).then(handled=>{if(!handled){res.writeHead(404);res.end('{}');}}));
  server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
  const inspect=fn=>{const db=new DatabaseSync(filename);try{return fn(db);}finally{db.close();}};
  const user=()=>{const p=store.createUser({name:'入口盒帽隔离测试',passwordHash:'scrypt$isolated-map-hats-test'});return {account:p.account,cookie:'box_session='+store.createSession(p.account).token};};
  const seed=(who,change)=>inspect(db=>{const p=JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(who.account).profile);change(p);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),who.account);});
  const snapshot=who=>inspect(db=>({profile:db.prepare('SELECT profile FROM users WHERE account=?').get(who.account).profile,claims:db.prepare('SELECT claim FROM claims WHERE account=? ORDER BY claim').all(who.account)}));
  async function request(who,path,body,options={}){
    const method=options.method||(body===undefined?'GET':'POST'),r=await fetch(origin+path,{method,headers:{...(who?{Cookie:who.cookie}:{}),...(['GET','HEAD'].includes(method)?{}:{Origin:origin}),...(body===undefined?{}:{'Content-Type':'application/json'}),...options.headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
    return {status:r.status,body:await r.json()};
  }
  const claim=(who,name)=>request(who,'/api/claims',{claim:name});
  const visit=(who,scene)=>store.savePosition(who.account,{scene,server:1,visitOwner:''});
  function escrow(who,id){
    visit(who,'shichang01');const action=fields=>store.fleaAction(who.account,{zone:1,requestId:'map-hats-flea-'+(++nonce),expectedVersion:store.getFlea(who.account,1).flea.version,...fields});
    const stall=action({action:'rent',slot:1}).stall,listing=action({action:'list',stallId:stall.stallId,category:'caps',itemId:id,quantity:1,unitPrice:10}).listing;
    return {withdraw:()=>action({action:'removeListing',stallId:stall.stallId,listingId:listing.listingId}),release:()=>action({action:'release',stallId:stall.stallId})};
  }
  t.after(async()=>{await new Promise(done=>server.close(done));store.close();assert.ok(resolve(directory).startsWith(base+sep));rmSync(directory,{recursive:true,force:true});});
  return {store,inspect,user,seed,snapshot,request,claim,visit,escrow};
}

const hats=[{claim:'space',scene:'mall',sourceId:'10007',name:'太空头盔',autoEquip:false},{claim:'shark',scene:'matou',sourceId:'10033',name:'鲨鱼帽',autoEquip:true}];
test('source hat aliases belong to caps and can only be claimed at their scene hotspots',async t=>{
  const x=await fixture(t),a=x.user();
  for(const hat of hats){
    const item=CATALOG.find(row=>row.id===hat.claim);assert.deepEqual(item.aliases,[hat.sourceId]);assert.equal(item.category,'caps');assert.equal(item.price,0);assert.equal(item.purchasable,false);assert.equal(item.claimScene,hat.scene);
    for(const id of [hat.claim,hat.sourceId])assert.equal((await x.request(a,'/api/shop/purchase',{itemId:id})).body.code,'ITEM_PREVIEW_ONLY');
    const before=x.snapshot(a);assert.equal((await x.claim(a,hat.claim)).body.code,'CLAIM_SCENE_REQUIRED');assert.deepEqual(x.snapshot(a),before);
  }
});
test('first headgear claims use the authenticated actor, preserve wallet and auto-equip only shark',async t=>{
  const x=await fixture(t),other=x.user(),otherBefore=x.snapshot(other);
  for(const hat of hats){
    const a=x.user();x.seed(a,p=>{p.coins=1234;p.bankCoins=678;p.inventory.caps=[['10022','旧帽',7,'旧有效期']];p.outfit={hat:'10022'};});x.visit(a,hat.scene);const before=x.store.getProfile(a.account),r=await x.claim(a,hat.claim);
    assert.equal(r.status,200);assert.equal(r.body.alreadyOwned,false);assert.deepEqual(r.body.item,{id:hat.claim,name:hat.name,category:'caps',sourceId:hat.sourceId});
    assert.deepEqual(r.body.profile,{...before,revision:before.revision+1,inventory:{...before.inventory,caps:[...before.inventory.caps,[hat.claim,hat.name,0,'Infinity']]},outfit:hat.autoEquip?{hat:hat.claim}:before.outfit});
    assert.equal(r.body.profile.movementSpeed,100);assert.deepEqual((await x.request(a,'/api/session')).body.profile,r.body.profile);
    assert.equal((await x.request(a,'/api/profile',{outfit:{hat:hat.claim}},{method:'PATCH'})).status,200);
  }
  assert.deepEqual(x.snapshot(other),otherBefore);
});
test('new claim endpoints retain session, origin and fixed-body validation',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user();x.visit(a,'mall');const before=x.snapshot(a);
  assert.equal((await x.claim(null,'space')).status,401);
  assert.equal((await x.request(a,'/api/claims',{claim:'space'},{headers:{Origin:'https://other.invalid'}})).body.code,'ORIGIN_REJECTED');
  for(const extra of [{account:b.account},{scene:'mall'},{quantity:100},{coins:10},{outfit:{hat:'space'}}])assert.equal((await x.request(a,'/api/claims',{claim:'space',...extra})).status,400);
  assert.equal((await x.claim(a,'10007')).body.code,'CLAIM_NOT_FOUND');assert.equal((await x.claim(a,'10033')).body.code,'CLAIM_NOT_FOUND');assert.deepEqual(x.snapshot(a),before);
});
test('concurrent grants and repeat claims cannot duplicate or restore transferred hats',async t=>{
  const x=await fixture(t);
  for(const hat of hats){
    const a=x.user();x.visit(a,hat.scene);const replies=await Promise.all(Array.from({length:5},()=>x.claim(a,hat.claim)));
    assert.equal(replies.filter(r=>r.status===200).length,1);assert.equal(replies.filter(r=>r.body.code==='ALREADY_CLAIMED').length,4);
    assert.equal(x.store.getProfile(a.account).inventory.caps.filter(row=>row[0]===hat.claim).length,1);
    x.seed(a,p=>{p.inventory.caps=[];p.outfit={hat:'default'};});const before=x.snapshot(a);assert.equal((await x.claim(a,hat.claim)).body.code,'ALREADY_CLAIMED');assert.deepEqual(x.snapshot(a),before);
  }
});
test('legacy and source identities retain metadata without duplicates or forced re-equipping',async t=>{
  const x=await fixture(t);
  for(const hat of hats)for(const id of [hat.claim,hat.sourceId]){
    const a=x.user(),legacy=[id,'历史名称',7,'历史有效期'];x.seed(a,p=>{p.inventory.caps=[legacy,['10022','旧帽',0,'Infinity']];p.outfit={hat:'10022'};});x.visit(a,hat.scene);const before=x.store.getProfile(a.account),r=await x.claim(a,hat.claim);
    assert.equal(r.status,200);assert.equal(r.body.alreadyOwned,true);assert.equal(r.body.item.id,id);assert.deepEqual(r.body.profile,{...before,revision:before.revision+1});
    assert.equal((await x.request(a,'/api/profile',{outfit:{hat:id}},{method:'PATCH'})).status,200);
  }
});
test('either source alias in flea custody blocks free grants without consuming the receipt',async t=>{
  const x=await fixture(t);
  for(const hat of hats)for(const id of [hat.claim,hat.sourceId]){
    const a=x.user();x.seed(a,p=>{p.inventory.caps=[[id,hat.name,0,'Infinity']];});const escrow=x.escrow(a,id);x.visit(a,hat.scene);const before=x.snapshot(a);
    assert.equal((await x.claim(a,hat.claim)).body.code,'FLEA_ITEM_RESERVED');assert.deepEqual(x.snapshot(a),before);
    x.visit(a,'shichang01');escrow.withdraw();x.visit(a,hat.scene);const restored=x.store.getProfile(a.account),r=await x.claim(a,hat.claim);assert.equal(r.status,200);assert.equal(r.body.alreadyOwned,true);assert.deepEqual(r.body.profile.inventory,restored.inventory);assert.deepEqual(r.body.profile.outfit,restored.outfit);x.visit(a,'shichang01');escrow.release();
  }
});
test('failed profile commits roll back each new receipt, hat and automatic outfit together',async t=>{
  const x=await fixture(t);
  for(const hat of hats){
    const a=x.user();x.visit(a,hat.scene);x.inspect(db=>db.exec("CREATE TRIGGER reject_hat_commit BEFORE UPDATE OF profile ON users BEGIN SELECT RAISE(ABORT,'isolated hat commit failure'); END;"));
    const before=x.snapshot(a);assert.throws(()=>x.store.claimGift(a.account,hat.claim),/isolated hat commit failure/);assert.deepEqual(x.snapshot(a),before);x.inspect(db=>db.exec('DROP TRIGGER reject_hat_commit'));assert.equal((await x.claim(a,hat.claim)).status,200);
  }
});

test('station Christmas gift grants one wearable, preserves the balance, and respects flea custody',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user(),old=x.user();
  x.visit(a,'mall');const before=x.snapshot(a);
  assert.equal((await x.claim(a,'christmas')).body.code,'CLAIM_SCENE_REQUIRED');
  assert.deepEqual(x.snapshot(a),before);
  x.visit(a,'1');const initial=x.store.getProfile(a.account);
  const replies=await Promise.all([x.claim(a,'christmas'),x.claim(a,'christmas')]);
  assert.deepEqual(replies.map(r=>r.status).sort(),[200,409]);
  const result=replies.find(r=>r.status===200).body;
  assert.equal(result.alreadyOwned,false);
  assert.deepEqual(result.item,{id:'10084',sourceId:'10084',name:'圣诞帽',category:'caps'});
  const hat=['10084','圣诞帽',0,'Infinity'];
  assert.deepEqual(result.profile,{...initial,revision:initial.revision+1,
    inventory:{...initial.inventory,caps:[...initial.inventory.caps,hat]}});
  assert.equal((await x.request(a,'/api/profile',{outfit:{hat:'10084'}},{method:'PATCH'})).body.profile.outfit.hat,'10084');
  x.seed(old,p=>p.inventory.caps.push(hat));x.visit(old,'1');
  assert.equal((await x.claim(old,'christmas')).body.alreadyOwned,true);
  assert.equal(x.store.getProfile(old.account).inventory.caps.filter(r=>r[0]==='10084').length,1);
  x.seed(b,p=>p.inventory.caps.push(hat));x.escrow(b,'10084');x.visit(b,'1');
  const held=x.snapshot(b);assert.equal((await x.claim(b,'christmas')).body.code,'FLEA_ITEM_RESERVED');
  assert.deepEqual(x.snapshot(b),held);
});

test('吐哈拉沙漠领取绿色小卫士，身份互认、一次领取、不强制换装',async t=>{
  const x=await fixture(t),a=x.user();
  assert.equal((await x.claim(a,'guard')).body.code,'CLAIM_SCENE_REQUIRED');
  x.visit(a,'6');
  const initial=x.store.getProfile(a.account);
  const replies=await Promise.all([x.claim(a,'guard'),x.claim(a,'guard')]);
  assert.deepEqual(replies.map(r=>r.status).sort(),[200,409]);
  const {item,profile}=replies.find(row=>row.status===200).body;
  assert.deepEqual(item,{id:'guard',sourceId:'10024',name:'绿色小卫士',category:'caps'});
  assert.deepEqual(profile.outfit,initial.outfit);
  assert.equal(profile.coins,initial.coins);
  assert.deepEqual(profile.inventory.caps.at(-1),['guard','绿色小卫士',0,'Infinity']);
  assert.equal((await x.request(a,'/api/profile',{outfit:{hat:'guard'}},{method:'PATCH'})).body.profile.outfit.hat,'guard');
  const b=x.user();x.visit(b,'6');x.seed(b,p=>{p.inventory.caps=[['10024','原有卫士',0,'Infinity']];});
  assert.deepEqual((await x.claim(b,'guard')).body.profile.inventory.caps,[['10024','原有卫士',0,'Infinity']]);
});

test('孵化器和沉睡器：校验地点、首次变身、重复点击、摘下再穿、保留旧编号',async t=>{
  const x=await fixture(t);
  for(const [claim,scene,id,alias] of [['bee','square','bee','10112'],['avatar','dinosaur','zztest','10110']]){
    const a=x.user(),b=x.user();
    assert.equal((await x.claim(a,claim)).body.code,'CLAIM_SCENE_REQUIRED');
    x.visit(a,scene);const before=x.store.getProfile(a.account);
    const results=await Promise.all([x.claim(a,claim),x.claim(a,claim)]);
    assert.deepEqual(results.map(r=>r.status),[200,200]);
    assert.deepEqual(results.map(r=>r.body.alreadyOwned).sort(),[false,true]);
    const p=x.store.getProfile(a.account);
    assert.equal(p.outfit.hat,id);
    assert.equal(p.inventory.caps.length,before.inventory.caps.length+1);
    assert.equal(p.coins,before.coins);assert.equal(p.revision,before.revision+1);
    assert.equal((await x.request(a,'/api/profile',{outfit:{hat:'default'}},{method:'PATCH'})).status,200);
    const again=(await x.claim(a,claim)).body.profile;
    assert.deepEqual(again.inventory,p.inventory);assert.equal(again.outfit.hat,id);
    x.visit(b,scene);
    const legacy=[[alias,'保留旧编号',0,'Infinity']];
    x.seed(b,p=>{p.inventory.caps=legacy;});
    const old=(await x.claim(b,claim)).body.profile;
    assert.equal(old.outfit.hat,alias);assert.deepEqual(old.inventory.caps,legacy);
    if(id==='zztest')assert.throws(()=>x.store.purchase(b.account,id),{code:'ALREADY_OWNED'});
  }
});

test('托管的旧编号不能通过地图赠礼或变身重复拿取',async t=>{
  const x=await fixture(t);
  for(const [claim,scene,alias] of [['guard','6','10024'],['avatar','dinosaur','10110']]){
    const a=x.user();x.seed(a,p=>{p.inventory.caps=[[alias,'托管装扮',0,'Infinity']];});
    const escrow=x.escrow(a,alias);x.visit(a,scene);const before=x.snapshot(a);
    assert.equal((await x.claim(a,claim)).body.code,'FLEA_ITEM_RESERVED');
    assert.deepEqual(x.snapshot(a),before);
    x.visit(a,'shichang01');escrow.withdraw();escrow.release();
  }
});
