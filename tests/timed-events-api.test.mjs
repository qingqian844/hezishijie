import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join,sep} from 'node:path';
import WebSocket from 'ws';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {attachRealtime} from '../server/realtime.mjs';
import {DatabaseSync} from 'node:sqlite';

const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function fixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const dir=mkdtempSync(join(root,'timed-http-'));
  let time=Date.UTC(2026,9,6,7),nextAccount=7640000,seq=0,realtime;const profiles=[],sockets=[];
  const store=createStore({filename:join(dir,'world.sqlite'),now:()=>time,accountNumber:()=>String(++nextAccount)}),api=createApi({store,now:()=>time,rateLimits:false,onProfile:p=>{profiles.push(p.account);realtime.updateProfile(p);}});
  const server=createServer((req,res)=>api(req,res).then(handled=>{if(!handled){res.writeHead(404,{'Content-Type':'application/json'});res.end('{}');}}));
  realtime=attachRealtime({server,store,sceneIds:['6','coffee2']});server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
  const user=(name='计时甲')=>{const p=store.createUser({name,passwordHash:'scrypt$isolated-api-fixture-not-a-login-hash'}),session=store.createSession(p.account);store.savePosition(p.account,{scene:'6',server:1});return {account:p.account,cookie:'box_session='+session.token};};
  async function request(path,actor,{body,method=body?'POST':'GET',headers={}}={}){
    const r=await fetch(origin+path,{method,headers:{...(actor?{Cookie:actor.cookie}:{}),...(body?{Origin:origin,'Content-Type':'application/json'}:{}),...headers},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json()};
  }
  const claim=(actor,requestId='timed-api-ice-'+(++seq))=>request('/api/timed-events/claim',actor,{body:{eventId:'local-desert-ice-daily',requestId}});
  async function until(predicate){const deadline=Date.now()+2000;while(Date.now()<deadline){if(predicate())return;await pause(10);}assert.fail('Expected authenticated timed-event state');}
  async function connect(actor){const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{headers:{Cookie:actor.cookie,Origin:origin}}),packets=[];sockets.push(ws);ws.on('message',bytes=>packets.push(JSON.parse(bytes.toString())));ws.on('error',()=>{});await until(()=>packets.some(p=>p.type==='ready'));return {ws,packets};}
  t.after(async()=>{for(const ws of sockets)ws.terminate();await realtime.close();await new Promise(resolve=>server.close(resolve));store.close();assert.ok(resolve(dir).startsWith(root+sep));rmSync(dir,{recursive:true,force:true});});
  return {store,user,request,claim,connect,until,profiles,origin,filename:join(dir,'world.sqlite'),now:()=>time,advance:ms=>time+=ms,setTime:value=>time=value};
}

test('timed HTTP enforces actor sessions, same origin, method and fields before a true grant',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('计时乙');assert.equal((await x.request('/api/online-gifts')).status,401);assert.equal((await x.request('/api/timed-events')).status,401);
  const body={eventId:'local-desert-ice-daily',requestId:'timed-api-security'};assert.equal((await x.request('/api/timed-events/claim',a,{body,headers:{Origin:'https://foreign.invalid'}})).status,403);
  for(const extra of [{account:b.account},{scene:'6'},{quantity:999},{coins:200},{at:x.now()},{day:'2026-10-07'}])assert.equal((await x.request('/api/timed-events/claim',a,{body:{...body,...extra}})).status,400);
  assert.equal((await x.request('/api/timed-events/claim',a)).status,405);assert.equal((await x.request('/api/online-gifts/claim',a)).status,405);assert.equal(x.store.getProfile(a.account).inventory.items.length,0);
  const r=await x.claim(a);assert.equal(r.status,200);assert.equal(r.body.profile.account,a.account);assert.equal(r.body.profile.inventory.items.length,200);assert.equal(x.store.getProfile(b.account).inventory.items.length,0);
});
test('real HTTP nonce concurrency returns one receipt while independent nonce cannot regrant that day',async t=>{
  const x=await fixture(t),a=x.user(),before=x.store.getProfile(a.account),results=await Promise.all([x.claim(a,'timed-api-repeat'),x.claim(a,'timed-api-repeat')]);assert.ok(results.every(r=>r.status===200));assert.equal(results[0].body.receipt.id,results[1].body.receipt.id);assert.equal(results.filter(r=>r.body.replayed).length,1);
  assert.equal(x.store.getProfile(a.account).revision,before.revision+1);assert.equal(x.store.getProfile(a.account).coins,before.coins);assert.equal(x.store.getProfile(a.account).inventory.items.length,200);assert.equal((await x.claim(a)).status,409);
});
test('HTTP cross-day replay exposes its original receipt with today free, and query parameters never switch actor',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('计时乙'),first=await x.claim(a,'timed-api-yesterday');x.advance(86400000);const replay=await x.claim(a,'timed-api-yesterday');assert.equal(replay.status,200);assert.equal(replay.body.receipt.id,first.body.receipt.id);assert.equal(replay.body.receipt.day,'2026-10-06');assert.equal(replay.body.timedEvents.day,'2026-10-07');assert.equal(replay.body.timedEvents.events[0].canClaim,true);assert.equal(replay.body.profile.inventory.items.length,200);
  const forgedView=await x.request('/api/timed-events?account='+b.account,a);assert.equal(forgedView.status,400);assert.equal(forgedView.body.code,'UNKNOWN_FIELD');const view=await x.request('/api/timed-events',a);assert.equal(view.body.profile.account,a.account);assert.equal(view.body.timedEvents.events[0].owned,200);assert.equal((await x.claim(a)).body.profile.inventory.items.length,400);assert.equal((await x.request('/api/timed-events',b)).body.timedEvents.events[0].owned,0);
});
test('HTTP clock and true stored scene reject grants without changing the wallet or occupying a nonce',async t=>{
  const x=await fixture(t),a=x.user();x.store.savePosition(a.account,{scene:'coffee2'});let r=await x.claim(a,'timed-api-guard');assert.equal(r.status,403);assert.equal(r.body.code,'TIMED_EVENT_SCENE_REQUIRED');x.store.savePosition(a.account,{scene:'6'});
  x.setTime(Date.UTC(2026,9,6,8));r=await x.claim(a,'timed-api-guard');assert.equal(r.status,409);assert.equal(r.body.code,'TIMED_EVENT_CLOSED');assert.equal(x.store.getProfile(a.account).inventory.items.length,0);
  x.setTime(Date.UTC(2026,9,7,7));assert.equal((await x.claim(a,'timed-api-guard')).status,200);assert.equal(x.store.getProfile(a.account).coins,3000);
});
test('HTTP GET never earns online time and a premature gift never mutates the wallet',async t=>{
  const x=await fixture(t),a=x.user(),before=x.store.getProfile(a.account);let view=await x.request('/api/online-gifts',a);assert.equal(view.status,200);assert.equal(view.body.onlineGifts.onlineMs,0);assert.equal(view.body.onlineGifts.streakDays,0);x.advance(3600000);view=await x.request('/api/online-gifts',a);assert.equal(view.body.onlineGifts.onlineMs,0);
  const body={tierId:'local-online-gift-1',requestId:'timed-api-premature'};
  assert.equal((await x.request('/api/online-gifts/claim',a,{body})).body.code,'INVALID_ONLINE_GIFT_DAY');
  const r=await x.request('/api/online-gifts/claim',a,{body:{...body,day:view.body.onlineGifts.day}});assert.equal(r.status,409);
  assert.equal(r.body.code,'ONLINE_GIFT_NOT_READY');assert.deepEqual(x.store.getProfile(a.account),before);
});
test('WS sign-in grants the filmed two ordinary heart bubble seeds and medium potion, never a premium or multi variant',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('计时乙'),url='/api/online-gifts/claim';
  await x.connect(a);
  const body={day:'2026-10-06',tierId:'local-daily-login',requestId:'a-first-login'};
  const claim=(actor=a,change={})=>x.request(url,actor,{body:{...body,...change}});
  assert.equal((await claim(b)).body.code,'ONLINE_GIFT_NOT_READY');
  assert.equal((await claim(a,{day:'2026-10-05'})).body.code,'ONLINE_GIFT_NEW_DAY');
  for(const forged of [{coins:2000},{account:b.account},{quantity:200},{reward:{item:'70000'}}])assert.equal((await claim(a,forged)).status,400);
  const results=await Promise.all([claim(),claim()]);for(const r of results)assert.equal(r.status,200);
  assert.deepEqual(results.map(r=>r.body.replayed).sort(),[false,true]);const {receipt,onlineGifts,profile}=results[0].body;
  assert.equal(onlineGifts.daily.claimId,receipt.id);assert.equal(onlineGifts.daily.canClaim,false);
  assert.equal(receipt.day,body.day);assert.deepEqual(profile.inventory.items,[['中瓶药水','60040001',3]]);assert.equal(profile.coins,3000);
  assert.equal((await claim(a,{requestId:'double-click'})).body.code,'ONLINE_GIFT_CLAIMED');
  const stock=()=>x.store.getFarm(a.account).farm.seeds;
  assert.deepEqual(stock(),{'22000022':2});assert.deepEqual(x.store.getFarm(b.account).farm.seeds,{});
  x.advance(86400000);x.store.recordOnlinePresence(a.account,true);
  assert.equal((await claim()).body.replayed,true);assert.equal(stock()['22000022'],2);
  const next=await claim(a,{day:'2026-10-07',requestId:'second-day'});
  assert.equal(next.status,200);assert.equal(next.body.onlineGifts.streakDays,2);assert.equal(stock()['22000022'],4);
  assert.equal(next.body.profile.inventory.items.length,2);
});
test('full warehouse and profile persistence failure both roll back the entire sign-in pack',async t=>{
  const x=await fixture(t),a=x.user(),key=a.account,body={day:'2026-10-06',tierId:'local-daily-login',requestId:'stock-full'};
  x.store.recordOnlinePresence(key,true);x.store.getFarm(key);
  const db=new DatabaseSync(x.filename);try{
  const setStock=n=>db.prepare("UPDATE farms SET data=json_set(data,'$.seeds.22000022',?) WHERE account=?").run(n,key);
  const claim=()=>x.store.claimOnlineGift(key,body);
  setStock(9998);assert.throws(claim,{code:'SEED_CAPACITY'});assert.deepEqual(x.store.getProfile(key).inventory.items,[]);
  setStock(9997);
  db.exec("CREATE TRIGGER fail_gift BEFORE UPDATE OF profile ON users BEGIN SELECT RAISE(ABORT,'test write refused'); END");
  assert.throws(claim,/test write refused/);db.exec("DROP TRIGGER fail_gift");
  assert.equal(x.store.getFarm(key).farm.seeds['22000022'],9997);assert.equal(x.store.getOnlineGifts(key).onlineGifts.daily.canClaim,true);
  assert.equal(claim().profile.inventory.items.length,1);assert.equal(x.store.getFarm(key).farm.seeds['22000022'],9999);
  }finally{db.close();}
});
test('real authenticated WebSocket connect, pong and disconnect drive progress while offline HTTP reads do not',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('计时乙'),socket=await x.connect(a);assert.equal(x.store.getOnlineGifts(a.account).onlineGifts.streakDays,1);assert.equal(x.store.getOnlineGifts(b.account).onlineGifts.streakDays,0);
  x.advance(15000);socket.ws.pong();await x.until(()=>x.store.getOnlineGifts(a.account).onlineGifts.onlineMs===15000);x.advance(5000);socket.ws.terminate();await x.until(()=>x.store.getOnlineGifts(a.account).onlineGifts.onlineMs===20000);
  x.advance(3600000);assert.equal((await x.request('/api/online-gifts',a)).body.onlineGifts.onlineMs,20000);assert.equal((await x.request('/api/online-gifts',b)).body.onlineGifts.onlineMs,0);
});
test('replacing the same account socket keeps one timed lease and shared store close preserves only verified totals',async t=>{
  const x=await fixture(t),a=x.user(),first=await x.connect(a);x.advance(15000);const second=await x.connect(a);await x.until(()=>first.ws.readyState===WebSocket.CLOSED);assert.equal(x.store.getOnlineGifts(a.account).onlineGifts.onlineMs,15000);
  x.advance(15000);second.ws.pong();await x.until(()=>x.store.getOnlineGifts(a.account).onlineGifts.onlineMs===30000);second.ws.pong();await pause(30);assert.equal(x.store.getOnlineGifts(a.account).onlineGifts.onlineMs,30000);assert.equal(x.store.getProfile(a.account).coins,3000);assert.equal(x.store.getProfile(a.account).inventory.items.length,0);
});
