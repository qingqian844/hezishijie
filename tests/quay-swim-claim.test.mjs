import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';

async function fixture(t){
  const root=resolve(import.meta.dirname,'../work/test-databases');mkdirSync(root,{recursive:true});
  const directory=mkdtempSync(join(root,'quay-swim-')),filename=join(directory,'world.sqlite');
  let serial=7928000,nonce=0;
  const now=()=>Date.parse('2026-10-08T02:00:00Z');
  // Archived standalone NW gift compatibility. The game server uses rentals.
  const store=createStore({filename,now,legacyQuayGifts:true,accountNumber:()=>String(++serial)});
  const api=createApi({store,now,rateLimits:false});
  const server=createServer((req,res)=>api(req,res).then(handled=>{if(!handled){res.writeHead(404);res.end('{}');}}));
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const inspect=fn=>{const db=new DatabaseSync(filename);try{return fn(db);}finally{db.close();}};
  function user(){const p=store.createUser({name:'码头救生圈隔离测试',passwordHash:'scrypt$isolated-quay-swim-test'});return {account:p.account,cookie:'box_session='+store.createSession(p.account).token};}
  // Historical rows are seeded only in this disposable database, never through
  // the product API or a running player's inventory.
  function seed(who,change){inspect(db=>{const p=JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(who.account).profile);change(p);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),who.account);});}
  function snapshot(who){return inspect(db=>({profile:db.prepare('SELECT profile FROM users WHERE account=?').get(who.account).profile,claims:db.prepare('SELECT claim,claimed_at FROM claims WHERE account=? ORDER BY claim').all(who.account)}));}
  async function request(who,path,body,{method=body===undefined?'GET':'POST',headers={}}={}){
    const r=await fetch(origin+path,{method,headers:{...(who?{Cookie:who.cookie}:{}),...(!['GET','HEAD'].includes(method)?{Origin:origin}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
    return {status:r.status,body:await r.json()};
  }
  const claim=who=>request(who,'/api/claims',{claim:'swim'});
  function escrow(who,id){
    store.savePosition(who.account,{scene:'shichang01',server:1,visitOwner:who.account});
    const action=fields=>store.fleaAction(who.account,{zone:1,requestId:'quay-swim-flea-'+(++nonce),expectedVersion:store.getFlea(who.account,1).flea.version,...fields});
    const stall=action({action:'rent',slot:1}).stall;
    const listing=action({action:'list',stallId:stall.stallId,category:'caps',itemId:id,quantity:1,unitPrice:10}).listing;
    return {stall,listing,remove:()=>action({action:'removeListing',stallId:stall.stallId,listingId:listing.listingId})};
  }
  t.after(async()=>{await new Promise(done=>server.close(done));store.close();assert.ok(resolve(directory).startsWith(root+sep));rmSync(directory,{recursive:true,force:true});});
  return {store,inspect,user,seed,snapshot,request,claim,escrow};
}

test('authenticated first swim claim grants one permanent cap and atomically wears it without a license or charge',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user();
  x.seed(a,p=>{p.coins=1234;p.bankCoins=678;p.inventory.caps=[['10022','原帽子',0,'Infinity']];p.inventory.transports=[['snailcar','原车',0,'Infinity']];p.inventory.items=[['水球','waterball']];p.inventory.gems=[['12','炫彩石']];p.outfit={hat:'10022'};});
  const before=x.store.getProfile(a.account),other=x.snapshot(b);
  assert.equal((await x.request(a,'/api/profile',{outfit:{hat:'swim'}},{method:'PATCH'})).body.code,'ITEM_NOT_OWNED');
  const result=await x.claim(a);
  assert.equal(result.status,200);assert.equal(result.body.alreadyOwned,false);
  assert.deepEqual(result.body.item,{id:'swim',name:'救生圈',category:'caps',sourceId:'10040'});
  assert.deepEqual(result.body.profile,{...before,revision:before.revision+1,inventory:{...before.inventory,caps:[...before.inventory.caps,['swim','救生圈',0,'Infinity']]},outfit:{hat:'swim'}});
  assert.equal(result.body.profile.movementSpeed,100);
  assert.equal(result.body.profile.inventory.items.some(row=>row[1]==='drivingLicense'),false);
  assert.deepEqual(x.snapshot(b),other);
  const reloaded=await x.request(a,'/api/session');
  assert.deepEqual(reloaded.body.profile,result.body.profile);
  assert.equal((await x.request(a,'/api/profile',{outfit:{hat:'default'}},{method:'PATCH'})).status,200);
  assert.equal((await x.request(a,'/api/profile',{outfit:{hat:'swim'}},{method:'PATCH'})).status,200);
});

test('swim claims require a real session, same origin, POST and a fixed claim-only body',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user(),before=x.snapshot(a);
  assert.equal((await x.claim(null)).status,401);
  assert.equal((await x.claim({cookie:'box_session=invalid'})).status,401);
  assert.equal((await x.request(a,'/api/claims')).status,405);
  assert.equal((await x.request(a,'/api/claims',{claim:'swim'},{headers:{Origin:'https://foreign.invalid'}})).body.code,'ORIGIN_REJECTED');
  for(const extra of [{account:b.account},{itemId:'40034'},{quantity:100},{coins:999999},{outfit:{hat:'40034'}},{scene:'matou'}]){
    const r=await x.request(a,'/api/claims',{claim:'swim',...extra});assert.equal(r.status,400);
  }
  for(const claim of ['10040','getSwimCap',{},null])assert.equal((await x.request(a,'/api/claims',{claim})).body.code,'CLAIM_NOT_FOUND');
  assert.deepEqual(x.snapshot(a),before);assert.equal(x.store.getProfile(b.account).inventory.caps.length,0);
});

test('concurrent and later duplicate swim claims preserve one receipt, one cap and the current outfit',async t=>{
  const x=await fixture(t),a=x.user();
  const replies=await Promise.all(Array.from({length:5},()=>x.claim(a)));
  assert.equal(replies.filter(r=>r.status===200).length,1);
  assert.equal(replies.filter(r=>r.status===409&&r.body.code==='ALREADY_CLAIMED').length,4);
  assert.equal(x.store.getProfile(a.account).inventory.caps.filter(row=>row[0]==='swim').length,1);
  assert.equal(x.snapshot(a).claims.filter(row=>row.claim==='swim').length,1);
  await x.request(a,'/api/profile',{outfit:{hat:'default'}},{method:'PATCH'});
  const before=x.snapshot(a);assert.equal((await x.claim(a)).body.code,'ALREADY_CLAIMED');assert.deepEqual(x.snapshot(a),before);
  // A committed receipt must also stop re-granting after custody or ownership
  // transfer removes the wearable from the player's inventory.
  x.seed(a,p=>{p.inventory.caps=p.inventory.caps.filter(row=>row[0]!=='swim');});
  const withoutCap=x.snapshot(a);assert.equal((await x.claim(a)).body.code,'ALREADY_CLAIMED');assert.deepEqual(x.snapshot(a),withoutCap);
});

test('native 10040 and legacy swim rows keep their identity and metadata without duplicates or re-equipping',async t=>{
  const x=await fixture(t);
  for(const id of ['swim','10040']){
    const a=x.user(),legacy=[id,'历史救生圈名称',7,'历史有效期'];
    x.seed(a,p=>{p.inventory.caps=[legacy,['10022','当前帽子',0,'Infinity']];p.outfit={hat:'10022'};});
    const before=x.store.getProfile(a.account),first=await x.claim(a);
    assert.equal(first.status,200);assert.equal(first.body.alreadyOwned,true);assert.equal(first.body.item.id,id);assert.equal(first.body.item.sourceId,'10040');
    assert.deepEqual(first.body.profile,{...before,revision:before.revision+1});
    assert.deepEqual(first.body.profile.inventory.caps[0],legacy);
    const saved=x.snapshot(a);assert.equal((await x.claim(a)).body.code,'ALREADY_CLAIMED');assert.deepEqual(x.snapshot(a),saved);
    assert.equal((await x.request(a,'/api/profile',{outfit:{hat:id}},{method:'PATCH'})).status,200);
  }
});

test('both swim identities in flea custody block grants and leave the claim retryable after withdrawal',async t=>{
  const x=await fixture(t);
  for(const id of ['swim','10040']){
    const a=x.user();x.seed(a,p=>{p.inventory.caps=[[id,'救生圈',0,'Infinity']];});
    const escrow=x.escrow(a,id),before=x.snapshot(a);
    assert.equal(x.store.getProfile(a.account).inventory.caps.length,0);
    const denied=await x.claim(a);assert.equal(denied.status,409);assert.equal(denied.body.code,'FLEA_ITEM_RESERVED');assert.deepEqual(x.snapshot(a),before);
    escrow.remove();const restored=x.store.getProfile(a.account),claimed=await x.claim(a);
    assert.equal(claimed.status,200);assert.equal(claimed.body.alreadyOwned,true);assert.deepEqual(claimed.body.profile.inventory,restored.inventory);assert.deepEqual(claimed.body.profile.outfit,restored.outfit);
    // Free the globally unique market slot before testing the other alias.
    x.store.fleaAction(a.account,{action:'release',zone:1,stallId:escrow.stall.stallId,requestId:'quay-swim-release-'+id,expectedVersion:x.store.getFlea(a.account,1).flea.version});
  }
});

test('a failed profile commit rolls back the swim receipt, grant and auto-equip together',async t=>{
  const x=await fixture(t),a=x.user();
  x.inspect(db=>db.exec("CREATE TRIGGER reject_swim_commit BEFORE UPDATE OF profile ON users WHEN json_extract(NEW.profile,'$.outfit.hat')='swim' BEGIN SELECT RAISE(ABORT,'isolated swim commit failure'); END;"));
  const before=x.snapshot(a);
  assert.throws(()=>x.store.claimGift(a.account,'swim'),/isolated swim commit failure/);
  assert.deepEqual(x.snapshot(a),before);
  x.inspect(db=>db.exec('DROP TRIGGER reject_swim_commit'));
  assert.equal((await x.claim(a)).status,200);
});

test('existing baozi and police gifts keep their original response, outfit and repeat contract',async t=>{
  const x=await fixture(t);
  for(const claim of ['baozi','police']){
    const a=x.user(),first=await x.request(a,'/api/claims',{claim});
    assert.equal(first.status,200);assert.equal(Object.hasOwn(first.body,'alreadyOwned'),false);assert.deepEqual(first.body.profile.outfit,{hat:'default'});
    assert.deepEqual(first.body.item,claim==='baozi'?{id:'baozi',name:'包子帽',category:'caps',sourceId:'10180'}:{id:'10318',name:'警察帽',category:'caps'});
    const saved=x.snapshot(a);assert.equal((await x.request(a,'/api/claims',{claim})).body.code,'ALREADY_CLAIMED');assert.deepEqual(x.snapshot(a),saved);
  }
});
