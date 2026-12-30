import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {Worker} from 'node:worker_threads';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {CROPS,LIFE_RULES,lifeCatalog} from '../server/life-catalog.mjs';
import {createFarmSaleStore} from '../server/farm-sale-store.mjs';
import harness from './farm-progress-harness.cjs';
const {setup,settle}=harness;
const cotton='22000001',strawberry='22000002';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function fixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const directory=mkdtempSync(join(root,'farm-bulk-natural-')),filename=join(directory,'world.sqlite');
  const live=new Map();
  let number=8960000;const store=createStore({filename,accountNumber:()=>String(++number),
    getLiveActor:(id,ctx)=>live.get(id)?.sessionId===ctx?.sessionId?live.get(id):null}),api=createApi({store,rateLimits:false}),instances=[store];
  const server=createServer((req,res)=>api(req,res).then(handled=>{if(!handled){res.writeHead(404);res.end();}}));server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
  const user=name=>{const p=store.createUser({name,passwordHash:'scrypt$isolated-farm-bulk-not-login'}),s=store.createSession(p.account);store.savePosition(p.account,{scene:'farm',server:1,visitOwner:p.account,x:440,y:440});
    live.set(p.account,{scene:'farm',server:1,owner:p.account,sessionId:s.sessionId});return {account:p.account,cookie:'box_session='+s.token};};
  const a=user('自然生长全售甲'),b=user('自然生长全售乙');
  async function request(user,path='/api/farm',{method='GET',body,headers={}}={}){
    const reply=await fetch(origin+path,{method,headers:{...(user?{Cookie:user.cookie}:{}),...(method!=='GET'?{Origin:origin,'Content-Type':'application/json'}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
    return {status:reply.status,body:await reply.json()};
  }
  const action=(user,body)=>request(user,'/api/farm/action',{method:'POST',body});
  const ok=async(user,body)=>{const reply=body?await action(user,body):await request(user);assert.equal(reply.status,200,reply.body.message);return reply.body;};
  const inspect=fn=>{const db=new DatabaseSync(filename,{timeout:5000});try{return fn(db);}finally{db.close();}};
  const state=user=>inspect(db=>({profile:JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(user.account).profile),farm:JSON.parse(db.prepare('SELECT data FROM farms WHERE account=?').get(user.account).data),receipts:db.prepare('SELECT * FROM farm_receipts WHERE actor=? ORDER BY rowid').all(user.account),bulk:db.prepare('SELECT * FROM farm_bulk_sales WHERE account=? ORDER BY rowid').all(user.account)}));
  const reopen=()=>{const next=createStore({filename});instances.push(next);return next;};
  t.after(async()=>{server.closeAllConnections();await new Promise(done=>server.close(done));for(const instance of instances)instance.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));assert.ok(target.split(sep).at(-1).startsWith('farm-bulk-natural-'));rmSync(target,{recursive:true,force:true});});
  // Initialize both real empty warehouses through their normal authenticated
  // GET so immutable comparisons never depend on a missing farm row.
  await ok(a);await ok(b);
  return {a,b,store,filename,request,action,ok,inspect,state,reopen};
}
const bodyFor=(farm,id)=>({action:'sellAll',requestId:id,quoteHash:farm.saleAllQuote.quoteHash});

test('bulk quote validates numeric inventory/price bounds without creating or crediting stock',()=>{
  const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY); CREATE TABLE farm_receipts(id TEXT PRIMARY KEY,actor TEXT,owner TEXT,action TEXT,crystal_delta INTEGER,detail TEXT,created_at INTEGER);');
  const sale=createFarmSaleStore({db,one:(sql,...args)=>db.prepare(sql).get(...args),run:(sql,...args)=>db.prepare(sql).run(...args),crops:CROPS,rules:LIFE_RULES}),profile={account:'ONE',scene:'farm',coins:3000};
  // These are rejected pure-function boundary inputs, never an accepted user
  // farm, planted crop, maturity clock or SQLite inventory fixture.
  for(const value of [-1,.5,'1',null,10000,Number.MAX_SAFE_INTEGER])assert.throws(()=>sale.quote(profile,{produce:{[cotton]:value}}),{code:'FARM_SALE_DATA_INVALID'});
  assert.throws(()=>sale.quote(profile,{produce:{unknown:1}}),{code:'FARM_SALE_DATA_INVALID'});
  const q=sale.quote(profile,{produce:{[cotton]:0}});assert.equal(q.totalQuantity,0);assert.equal(q.coins,0);assert.equal(q.canSellAll,false);assert.match(q.quoteHash,/^[a-f0-9]{64}$/);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM farm_bulk_sales').get().n,0);assert.equal(profile.coins,3000);db.close();
});

test('empty bulk HTTP never credits and rejects unauthenticated, forged, foreign-origin and non-owner-scene writes',async t=>{
  const x=await fixture(t),state=await x.ok(x.a),body=bodyFor(state.farm,'empty-bulk-request'),before=x.state(x.a);
  assert.equal((await x.action(null,body)).status,401);
  assert.equal((await x.request(x.a,'/api/farm/action',{method:'POST',body,headers:{Origin:'https://foreign.invalid'}})).status,403);
  for(const extra of [{owner:x.b.account},{account:x.b.account},{coins:999999},{quantity:1},{items:[]}])assert.equal((await x.action(x.a,{...body,...extra})).body.code,'UNKNOWN_FIELD');
  assert.equal((await x.action(x.a,{...body,requestId:'x'})).body.code,'INVALID_REQUEST_ID');
  assert.equal((await x.action(x.a,{...body,quoteHash:'bad'})).body.code,'INVALID_SALE_QUOTE');
  assert.equal((await x.action(x.a,body)).body.code,'FARM_SALE_EMPTY');assert.deepEqual(x.state(x.a),before);
  x.store.savePosition(x.a.account,{scene:'home',x:440,y:440});const away=x.state(x.a);assert.equal((await x.action(x.a,body)).body.code,'FARM_SALE_SCENE_REQUIRED');assert.deepEqual(x.state(x.a),away);
  x.store.savePosition(x.a.account,{scene:'farm',visitOwner:x.b.account,x:440,y:440});const visiting=x.state(x.a);assert.equal((await x.action(x.a,body)).body.code,'FARM_SALE_SCENE_REQUIRED');assert.deepEqual(x.state(x.a),visiting);
  x.store.savePosition(x.a.account,{scene:'farm',visitOwner:x.a.account,x:440,y:440});const own=x.state(x.a);assert.equal((await x.action(x.a,body)).body.code,'FARM_SALE_EMPTY');assert.deepEqual(x.state(x.a),own);
  const foreignProfile={...x.store.getProfile(x.a.account),scene:'farm',visitOwner:x.b.account};
  const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE users(account TEXT PRIMARY KEY); CREATE TABLE farm_receipts(id TEXT PRIMARY KEY,actor TEXT,owner TEXT,action TEXT,crystal_delta INTEGER,detail TEXT,created_at INTEGER);');
  const module=createFarmSaleStore({db,one:(sql,...args)=>db.prepare(sql).get(...args),run:(sql,...args)=>db.prepare(sql).run(...args),crops:CROPS,rules:LIFE_RULES});
  assert.throws(()=>module.sell(foreignProfile,{produce:{},magicCrystals:0},body,Date.now()),{code:'FARM_SALE_SCENE_REQUIRED'});db.close();
});

test('natural HTTP crops, current-client confirmation, atomic rollback and independent-connection retries settle all current produce once',{timeout:1120000},async t=>{
  const x=await fixture(t);await x.ok(x.a,{action:'buy',cropId:cotton,quantity:9});
  async function plant(cropId,plot){await x.ok(x.a,{action:'sow',cropId,plot});await x.ok(x.a,{action:'water',plot});await x.ok(x.a,{action:'sun',plot});}
  async function mature(plots){
    const deadline=Date.now()+580000;
    while(true){const current=await x.ok(x.a);if(plots.every(id=>current.farm.plots[id].ready))return current;if(Date.now()>deadline)assert.fail('natural server maturity exceeded its actual expected deadline');await sleep(500);}
  }
  // Two four-plot cotton cycles provide >99 of one product through ordinary
  // purchase/sow/care/natural server time/harvest. No stock, XP, growth snapshot
  // or server clock is patched. The real harvest unlocks level 2 before we add a second low-level crop.
  for(let cycle=0;cycle<2;cycle++){for(let plot=0;plot<4;plot++)await plant(cotton,plot);await mature([0,1,2,3]);for(let plot=0;plot<4;plot++)await x.ok(x.a,{action:'harvest',plot});}
  const grown=await x.ok(x.a);assert.ok(grown.farm.produce[cotton]>99);assert.ok(grown.farm.level>=2);
  await x.ok(x.a,{action:'buy',cropId:strawberry,quantity:2});await plant(strawberry,0);await mature([0]);await x.ok(x.a,{action:'harvest',plot:0});
  const owned=await x.ok(x.a),q=owned.farm.saleAllQuote,initial=x.state(x.a);assert.equal(q.typeCount,2);assert.ok(q.items.find(item=>item.cropId===cotton).quantity>99);assert.equal(q.totalQuantity,Object.values(owned.farm.produce).reduce((a,b)=>a+b,0));assert.equal(q.coins,q.items.reduce((a,b)=>a+b.quantity*CROPS.find(crop=>crop.id===b.cropId).sellPrice,0));

  await t.test('current formal client presents the real full quote, cancels without a write and submits only nonce/hash',async()=>{
    const e=setup({catalog:lifeCatalog()});e.setProfile(owned.profile);await e.load(owned.farm);e.api.showDrawer('produce');e.get('.farm-bulk-sell').click();
    assert.match(e.get('.farm-sale-summary').textContent,new RegExp(String(q.totalQuantity)));assert.match(e.get('.farm-sale-coins').textContent,new RegExp(String(q.coins)));assert.equal(e.get('.farm-sale-items').children.length,2);e.get('.farm-bulk-cancel').click();assert.equal(e.requests.filter(r=>r.options?.method==='POST').length,0);assert.deepEqual(x.state(x.a),initial);
    e.get('.farm-bulk-sell').click();const confirm=e.get('.farm-bulk-confirm');confirm.click();confirm.click();const posts=e.requests.filter(r=>r.options?.method==='POST');assert.equal(posts.length,1);assert.deepEqual(Object.keys(posts[0].options.body).sort(),['action','quoteHash','requestId']);assert.equal(posts[0].options.body.quoteHash,q.quoteHash);assert.equal(e.profile.coins,owned.profile.coins);
    posts[0].reject(Error('isolated delivery lost before submission'));await settle();const reload=e.requests.at(-1);e.ack(reload,owned.farm,{profile:owned.profile});await settle();e.get('.farm-bulk-confirm').click();const check=e.requests.filter(r=>r.options?.method==='POST').at(-1).options.body;
    assert.equal(check.requestId,posts[0].options.body.requestId);
    assert.deepEqual({...check},{...posts[0].options.body,checkOnly:true});
    const unseen=await x.action(x.a,check);
    assert.equal(unseen.status,409);assert.equal(unseen.body.code,'FARM_SALE_NOT_FOUND');
    assert.deepEqual(x.state(x.a),initial);e.scene('home');assert.equal(e.api.active,false);
  });

  await t.test('failed receipt or profile persistence rolls back every item, wallet, crystals and receipt',async()=>{
    const before=x.state(x.a);x.inspect(db=>db.exec("CREATE TRIGGER isolated_bulk_failure BEFORE INSERT ON farm_bulk_sales BEGIN SELECT RAISE(ABORT,'isolated bulk receipt failure'); END;"));
    const reply=await x.action(x.a,bodyFor(owned.farm,'failure-bulk-request'));assert.equal(reply.status,500);assert.deepEqual(x.state(x.a),before);x.inspect(db=>db.exec('DROP TRIGGER isolated_bulk_failure'));
    x.inspect(db=>db.exec("CREATE TRIGGER isolated_bulk_profile_failure BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'isolated bulk profile failure'); END;"));
    const rejected=await x.action(x.a,bodyFor(owned.farm,'profile-failure-bulk'));assert.equal(rejected.status,500);assert.deepEqual(x.state(x.a),before);x.inspect(db=>db.exec('DROP TRIGGER isolated_bulk_profile_failure'));
  });

  await t.test('an old confirmation cannot include changed stock and a session cannot sell another account',async()=>{
    const wrong=await x.action(x.b,bodyFor(owned.farm,'wrong-account-bulk'));assert.equal(wrong.body.code,'FARM_SALE_CHANGED');assert.equal(x.state(x.b).profile.coins,3000);
    await x.ok(x.a,{action:'sell',cropId:cotton,quantity:1});const before=x.state(x.a);assert.equal((await x.action(x.a,bodyFor(owned.farm,'old-quote-bulk'))).body.code,'FARM_SALE_CHANGED');assert.deepEqual(x.state(x.a),before);
  });

  // Start a real third harvest before the sale. A replay after its natural
  // maturity must retain that later stock instead of selling it a second time.
  await x.ok(x.a,{action:'sow',cropId:cotton,plot:1});const current=await x.ok(x.a),before=x.state(x.a);
  const client=setup({catalog:lifeCatalog()});client.setProfile(current.profile);await client.load(current.farm);client.api.showDrawer('produce');client.get('.farm-bulk-sell').click();client.get('.farm-bulk-confirm').click();const submitted=client.requests.at(-1),body={...submitted.options.body};
  const workerCall=()=>new Promise((resolve,reject)=>{const worker=new Worker(new URL('./farm-sale-worker.mjs',import.meta.url),{workerData:{filename:x.filename,account:x.a.account,body}});worker.once('message',resolve);worker.once('error',reject);});
  const replies=await Promise.all([x.action(x.a,body),x.action(x.a,body),workerCall(),workerCall(),workerCall()]);
  const results=replies.map(reply=>reply.ok===true?reply.result:reply.body);assert.ok(replies.every(reply=>reply.ok===true||reply.status===200),JSON.stringify(replies.map(r=>({ok:r.ok,status:r.status,code:r.code||r.body?.code}))));assert.equal(results.filter(result=>!result.replayed).length,1);assert.equal(new Set(results.map(result=>result.receiptId)).size,1);
  const result=results[0],after=x.state(x.a);assert.equal(after.profile.coins,before.profile.coins+current.farm.saleAllQuote.coins);assert.equal(after.farm.magicCrystals,before.farm.magicCrystals+current.farm.saleAllQuote.crystals);assert.equal(after.profile.revision,before.profile.revision+1);assert.deepEqual(after.farm.seeds,before.farm.seeds);assert.deepEqual(after.farm.plots,before.farm.plots);assert.equal(after.farm.xp,before.farm.xp);assert.ok(Object.values(after.farm.produce).every(value=>value===0));assert.equal(after.bulk.length,1);assert.equal(after.receipts.filter(receipt=>receipt.action==='sellAll').length,1);
  const restarted=x.reopen().farmAction(x.a.account,body);assert.equal(restarted.replayed,true);assert.equal(restarted.receiptId,result.receiptId);assert.deepEqual(restarted.saleAll,result.saleAll);assert.equal(x.state(x.a).profile.revision,after.profile.revision);
  assert.equal((await x.action(x.a,{...body,quoteHash:'0'.repeat(64)})).body.code,'FARM_SALE_REQUEST_CONFLICT');

  await t.test('the actual client rejects another nonce and retries its lost real HTTP receipt without rewriting it',async()=>{
    const e=setup({catalog:lifeCatalog()});e.setProfile(current.profile);await e.load(current.farm);e.api.showDrawer('produce');e.get('.farm-bulk-sell').click();e.get('.farm-bulk-confirm').click();const req=e.requests.at(-1);
    const actual=await x.action(x.a,body);assert.equal(actual.status,200);assert.notEqual(req.options.body.requestId,body.requestId);
    // A mismatched real receipt is intentionally rejected, never adopted.
    e.ack(req,actual.body.farm,actual.body);await settle();assert.equal(e.profile.coins,current.profile.coins);assert.ok(e.get('.farm-bulk-confirm'));e.scene('home');
    // The formal client supplied the nonce used by the concurrent real sale.
    // Drop only delivery of that response, then feed unchanged real GET/replay
    // replies through its normal reconciliation and retry paths.
    submitted.reject(Error('isolated transport lost the committed HTTP response'));await settle();const reload=client.requests.at(-1),fresh=await x.ok(x.a);client.ack(reload,fresh.farm,fresh);await settle();assert.equal(client.profile.coins,actual.body.profile.coins);assert.ok(client.get('.farm-bulk-confirm'));client.get('.farm-bulk-confirm').click();const retry=client.requests.at(-1);assert.equal(retry.options.body.requestId,body.requestId);
    assert.deepEqual({...retry.options.body},{...body,checkOnly:true});
    const matching=await x.action(x.a,retry.options.body);assert.equal(matching.status,200);assert.equal(matching.body.checkOnly,true);assert.equal(matching.body.replayed,true);assert.equal(matching.body.receiptId,result.receiptId);client.ack(retry,matching.body.farm,matching.body);await settle();assert.equal(client.profile.coins,actual.body.profile.coins);assert.equal(client.get('.farm-bulk-confirm'),null);assert.equal(client.get('.farm-bulk-sell').disabled,true);assert.deepEqual(x.state(x.a),after);client.scene('home');
  });

  // Remaining crop is unwatered ordinary cotton: wait its actual three minutes.
  await mature([1]);const harvest=await x.ok(x.a,{action:'harvest',plot:1}),fresh=x.state(x.a),replay=await x.ok(x.a,body);assert.equal(replay.replayed,true);assert.equal(replay.receiptId,result.receiptId);assert.deepEqual(replay.saleAll,result.saleAll);assert.equal(replay.farm.produce[cotton],harvest.harvest.quantity);assert.deepEqual(x.state(x.a),fresh);
});
