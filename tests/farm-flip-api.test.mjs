import test from 'node:test';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {resolve,join,sep} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';

async function fixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const dir=mkdtempSync(join(root,'farm-flip-api-')),filename=join(dir,'world.sqlite');
  let clock=Date.UTC(2026,9,6,3),number=7800000;const store=createStore({filename,now:()=>clock,accountNumber:()=>String(++number)}),db=new DatabaseSync(filename);
  const a=store.createUser({name:'翻牌接口甲',passwordHash:'scrypt$isolated-flip-api-not-login'}).account,b=store.createUser({name:'翻牌接口乙',passwordHash:'scrypt$isolated-flip-api-not-login'}).account;
  for(const actor of [a,b]){store.savePosition(actor,{scene:'farm',visitOwner:''});store.getFarm(actor);}
  const cookies={[a]:'box_session='+store.createSession(a).token,[b]:'box_session='+store.createSession(b).token},api=createApi({store,rateLimits:false});
  const server=createServer((req,res)=>api(req,res).then(ok=>{if(!ok){res.writeHead(404);res.end();}}));server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
  t.after(async()=>{await new Promise(done=>server.close(done));db.close();store.close();const target=resolve(dir);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  async function request(path='/api/farm/flip',{method='GET',body,actor=a,authenticated=true,requestOrigin=origin}={}){const res=await fetch(origin+path,{method,headers:{...(authenticated?{Cookie:cookies[actor]}:{}),...(method==='GET'?{}:{Origin:requestOrigin,'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});return {status:res.status,data:await res.json()};}
  const reveal=(body,options={})=>request('/api/farm/flip/reveal',{method:'POST',body,...options});
  const snapshot=()=>JSON.stringify(['users','farms','farm_flip_reveals','farm_receipts'].map(table=>[table,db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]));
  return {store,db,a,b,request,reveal,snapshot,advance:ms=>clock+=ms};
}

test('flip HTTP status requires authentication and reading does not mutate chance or inventory',async t=>{
  const f=await fixture(t),before=f.snapshot();assert.equal((await f.request('/api/farm/flip',{authenticated:false})).status,401);
  const r=await f.request();assert.equal(r.status,200);assert.equal(r.data.farmFlip.owner.account,f.a);assert.equal(r.data.farmFlip.remaining,1);assert.deepEqual(r.data.farmFlip.cards,Array(9).fill(null));assert.equal(f.snapshot(),before);
});

test('flip routes enforce method same origin strict fields and no query actor switching',async t=>{
  const f=await fixture(t),before=f.snapshot();assert.equal((await f.request('/api/farm/flip',{method:'POST',body:{}})).status,405);assert.equal((await f.request('/api/farm/flip/reveal')).status,405);
  assert.equal((await f.reveal({cardIndex:1,requestId:'origin-flip-001'},{authenticated:false})).status,401);assert.equal((await f.reveal({cardIndex:1,requestId:'origin-flip-001'},{requestOrigin:'https://foreign.example'})).status,403);
  assert.equal((await f.request('/api/farm/flip?account='+f.b)).status,400);
  for(const extra of [{account:f.b},{reward:{cropId:'22000027',quantity:9999}},{paid:true},{coins:8},{quantity:2},{day:'2099-01-01'}])assert.equal((await f.reveal({cardIndex:1,requestId:'field-flip-001',...extra})).status,400);
  assert.equal(f.snapshot(),before);
});

test('real HTTP nonce retries return exactly one receipt and a new nonce cannot regrant the day',async t=>{
  const f=await fixture(t),body={cardIndex:5,requestId:'http-concurrent-1'},responses=await Promise.all([f.reveal(body),f.reveal(body)]);assert.ok(responses.every(r=>r.status===200));assert.equal(new Set(responses.map(r=>r.data.receiptId)).size,1);assert.deepEqual(responses[0].data.result,responses[1].data.result);assert.deepEqual(responses.map(r=>r.data.replayed).sort(),[false,true]);
  const r=responses[0].data,result=r.result,stored=f.store.getFarm(f.a).farm.seeds;assert.equal(stored[result.reward.cropId],2);assert.equal(Object.values(stored).reduce((a,b)=>a+b,0),2);assert.equal(r.profile.coins,3000);assert.equal(r.farm.magicCrystals,0);assert.equal(r.farm.xp,0);
  assert.equal((await f.reveal({...body,cardIndex:4})).data.code,'FLIP_REQUEST_CONFLICT');assert.equal((await f.reveal({cardIndex:5,requestId:'http-second-flip'})).data.code,'FARM_FLIP_DAILY_LIMIT');
});

test('HTTP crossing midnight replays the previous receipt but keeps the new day available',async t=>{
  const f=await fixture(t),body={cardIndex:3,requestId:'http-crossday-01'},old=(await f.reveal(body)).data;f.advance(86400000);const replay=(await f.reveal(body)).data;
  assert.deepEqual(replay.result,old.result);assert.equal(replay.replayed,true);assert.equal(replay.farmFlip.day,'2026-10-07');assert.equal(replay.farmFlip.remaining,1);assert.equal(replay.farmFlip.lastResult,null);assert.deepEqual(replay.farmFlip.cards,Array(9).fill(null));
  assert.equal((await f.reveal({cardIndex:0,requestId:'http-newday-001'})).status,200);assert.equal(Object.values(f.store.getFarm(f.a).farm.seeds).reduce((a,b)=>a+b,0),4);
});

test('HTTP actor owns its result and scene checks refuse a friend farm without spending a chance',async t=>{
  const f=await fixture(t);f.store.savePosition(f.a,{scene:'farm',visitOwner:f.b});const before=f.snapshot();const rejected=await f.reveal({cardIndex:0,requestId:'http-owner-0001'});assert.equal(rejected.status,403);assert.equal(rejected.data.code,'FARM_FLIP_SCENE_REQUIRED');assert.equal(f.snapshot(),before);
  f.store.savePosition(f.a,{scene:'farm',visitOwner:''});const first=(await f.reveal({cardIndex:0,requestId:'both-users-flip'})).data,other=(await f.reveal({cardIndex:0,requestId:'both-users-flip'},{actor:f.b})).data;
  assert.notEqual(first.receiptId,other.receiptId);assert.equal(first.farmFlip.owner.account,f.a);assert.equal(other.farmFlip.owner.account,f.b);assert.equal(Object.values(f.store.getFarm(f.a).farm.seeds).reduce((a,b)=>a+b,0),2);assert.equal(Object.values(f.store.getFarm(f.b).farm.seeds).reduce((a,b)=>a+b,0),2);
});

test('capacity failure over HTTP leaves its nonce available and retry succeeds only after real capacity is freed',async t=>{
  const f=await fixture(t),farm=JSON.parse(f.db.prepare('SELECT data FROM farms WHERE account=?').get(f.a).data);farm.seeds['22000001']=9998;f.db.prepare('UPDATE farms SET data=? WHERE account=?').run(JSON.stringify(farm),f.a);
  const body={cardIndex:7,requestId:'http-capacity-01'},before=f.snapshot(),rejected=await f.reveal(body);assert.equal(rejected.status,409);assert.equal(rejected.data.code,'SEED_CAPACITY');assert.equal(f.snapshot(),before);assert.equal((await f.request()).data.farmFlip.remaining,1);
  farm.seeds['22000001']=9997;f.db.prepare('UPDATE farms SET data=? WHERE account=?').run(JSON.stringify(farm),f.a);assert.equal((await f.reveal(body)).status,200);assert.equal((await f.request()).data.farmFlip.remaining,0);
});

test('API failure during the final farm write rolls back profile and receipt without a fake success',async t=>{
  const f=await fixture(t),before=f.snapshot(),body={cardIndex:8,requestId:'http-rollback-01'};f.db.exec("CREATE TRIGGER fail_api_flip_save BEFORE UPDATE ON farms BEGIN SELECT RAISE(ABORT,'test farm save failure'); END;");
  const res=await f.reveal(body);assert.equal(res.status,500);assert.equal(res.data.result,undefined);assert.equal(f.snapshot(),before);f.db.exec('DROP TRIGGER fail_api_flip_save');const retry=await f.reveal(body);assert.equal(retry.status,200);assert.equal(retry.data.replayed,false);assert.equal(f.db.prepare('SELECT count(*) n FROM farm_flip_reveals').get().n,1);
});

test('extra flip has a separate authenticated quote, a durable purchase and a server-checked paid reveal',async t=>{
  const x=await fixture(t),{a,b,store,db}=x;
  const chance='/api/farm/flip/chance',buy=(body,options={})=>x.request(chance,{method:'POST',body,...options});
  db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',16000) WHERE account=?").run(a);
  store.exchangeBoxCrystals(a,{requestId:randomUUID(),quantity:16,coinsPerCrystal:1000});
  const free=(await x.reveal({cardIndex:1,requestId:randomUUID()})).data;
  const intent={requestId:randomUUID(),price:8,currency:'boxCrystals',afterId:free.receiptId};
  assert.equal((await x.request(chance)).status,405);
  assert.equal((await buy(intent,{authenticated:false})).status,401);
  assert.equal((await buy(intent,{actor:b})).status,409);
  assert.equal((await buy(intent,{requestOrigin:'https://foreign.example'})).status,403);
  assert.equal((await buy({...intent,account:b})).status,400);
  assert.equal((await buy({...intent,price:1})).status,409);
  assert.equal((await x.request()).data.boxCrystals.balance,16);
  const pair=await Promise.all([buy(intent),buy(intent)]);
  assert.deepEqual(pair.map(r=>r.status),[200,200]);assert.deepEqual(pair.map(r=>r.data.replayed).sort(),[false,true]);
  const saved=(await x.request()).data;
  assert.equal(saved.boxCrystals.balance,8);assert.equal(saved.farmFlip.remaining,1);assert.equal(saved.farmFlip.lastPurchase.requestId,intent.requestId);
  const body={cardIndex:1,requestId:randomUUID(),chanceId:saved.farmFlip.chanceId};
  assert.equal((await x.reveal(body,{actor:b})).status,409);
  assert.equal((await x.reveal({...body,qty:3})).status,400);
  assert.equal((await x.reveal({cardIndex:0,requestId:randomUUID()})).status,409);
  const hit=await x.reveal(body);assert.equal(hit.status,200);assert.equal(hit.data.result.chanceId,body.chanceId);
  assert.equal((await x.reveal(body)).data.replayed,true);assert.equal(hit.data.boxCrystals.balance,8);
  assert.equal(Object.values(store.getFarm(a).farm.seeds).reduce((a,b)=>a+b,0),4);
  assert.equal((await buy(intent)).data.farmFlip.remaining,0);
});
