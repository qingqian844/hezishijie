import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {createApi} from '../server/api.mjs';
import {kuntaFixture} from './helpers/kunta-fixture.mjs';

// Genuine shared store + loopback HTTP; trusted fixture presence is not a
// real WebSocket/browser or production login qualification.
async function fixture(t){
 const x=kuntaFixture(t);let draining=false,observed;
 const store={...x.world,resolveSession(cookie){const session=x.world.resolveSession(cookie);if(session&&observed?.cookie===cookie){const ready=observed.ready;observed=null;ready();}return session;}};
 const handler=createApi({store,rateLimits:false,now:x.now,isDeploymentDraining:()=>draining});
 const server=http.createServer(async(req,res)=>{if(!await handler(req,res)){res.writeHead(404);res.end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
 const session=account=>'box_session='+x.world.createSession(account).token;
 async function api(path,{cookie,method='GET',body,requestOrigin=origin}={}){
  const response=await fetch(origin+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(method!=='GET'&&requestOrigin!==null?{Origin:requestOrigin}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  return {status:response.status,data:await response.json(),allow:response.headers.get('allow'),retryAfter:response.headers.get('retry-after')};
 }
 const tables=['craft_receipts','box_crystal_shop_receipts','box_crystal_wallets','box_crystal_exchange_receipts','box_crystal_spend_receipts','kunta_state','kunta_actions','kunta_events','kunta_tower_battles','yinwei_tower_completions'];
 const snapshot=()=>({profiles:x.db.prepare('SELECT account,profile FROM users ORDER BY account').all(),...Object.fromEntries(tables.map(name=>[name,x.db.prepare('SELECT * FROM '+name+' ORDER BY rowid').all()]))});
 async function slow(path,cookie,body){
  const text=Buffer.from(JSON.stringify(body));let ready;const authenticated=new Promise(resolve=>{ready=resolve;});observed={cookie,ready};let request;
  const result=new Promise((resolve,reject)=>{request=http.request(origin+path,{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json','Content-Length':text.length}},response=>{const chunks=[];response.on('data',chunk=>chunks.push(chunk));response.on('end',()=>resolve({status:response.statusCode,data:JSON.parse(Buffer.concat(chunks).toString())}));});request.on('error',reject);request.write(text.subarray(0,1));});
  t.after(()=>request.destroy());let timer;
  try{await Promise.race([authenticated,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Initial authentication not observed')),2000);})]);}finally{clearTimeout(timer);}
  return ()=>{request.end(text.subarray(1));return result;};
 }
 return {x,session,api,snapshot,slow,drain:value=>{draining=value;}};
}
const exchange=(api,cookie,body)=>api('/api/box-crystals/exchange',{method:'POST',cookie,body});

test('authenticated wallet absence is server zero without rows or profile migration',async t=>{
 const f=await fixture(t),a=f.x.user(),b=f.x.user(),before=f.snapshot();
 for(const account of [a,b]){const r=await f.api('/api/box-crystals',{cookie:f.session(account)});assert.equal(r.status,200);assert.deepEqual(r.data.boxCrystals,{balance:0,revision:0,mallPoints:0,rules:{initialBalance:0,coinsPerCrystal:1000,towerSkipCost:2,singlePlayerOnly:true}});assert.equal(r.data.profile.account,account);}
 assert.deepEqual(f.snapshot(),before);
});

test('wallet routes enforce authentication, origin, method and no query parameters',async t=>{
 const f=await fixture(t),a=f.x.user(),cookie=f.session(a),before=f.snapshot(),body={requestId:randomUUID(),coinsPerCrystal:1000,quantity:1};
 assert.equal((await f.api('/api/box-crystals')).status,401);
 assert.equal((await exchange(f.api,undefined,body)).status,401);
 for(const requestOrigin of ['https://outside.invalid',null])assert.equal((await f.api('/api/box-crystals/exchange',{cookie,method:'POST',body,requestOrigin})).status,403);
 assert.equal((await f.api('/api/box-crystals/exchange',{cookie})).status,405);
 assert.equal((await f.api('/api/box-crystals',{cookie,method:'POST',body})).status,405);
 for(const path of ['/api/box-crystals?account='+a,'/api/box-crystals/exchange?quantity=1'])assert.equal((await f.api(path,{cookie,...(path.includes('exchange')?{method:'POST',body}:{})})).status,400);
 assert.deepEqual(f.snapshot(),before);
});

test('exchange charges fixed server price, separates accounts, and replays immutable receipt with fresh balances',async t=>{
 const f=await fixture(t),a=f.x.user(),b=f.x.user(),ca=f.session(a),cb=f.session(b),body={requestId:randomUUID(),coinsPerCrystal:1000,quantity:2};
 const first=await exchange(f.api,ca,body);assert.equal(first.status,200);assert.equal(first.data.profile.coins,1000);assert.equal(first.data.boxCrystals.balance,2);assert.equal(first.data.receipt.coinsSpent,2000);
 const next=await exchange(f.api,ca,{requestId:randomUUID(),coinsPerCrystal:1000,quantity:1});assert.equal(next.status,200);
 const replay=await exchange(f.api,ca,body);assert.equal(replay.status,200);assert.equal(replay.data.replayed,true);assert.deepEqual(replay.data.receipt,first.data.receipt);assert.equal(replay.data.profile.coins,0);assert.equal(replay.data.boxCrystals.balance,3);assert.equal(replay.data.boxCrystals.revision,2);
 const other=await f.api('/api/box-crystals',{cookie:cb});assert.equal(other.data.boxCrystals.balance,0);assert.equal(other.data.profile.coins,3000);
 const before=f.snapshot();assert.equal((await exchange(f.api,ca,{...body,quantity:3})).status,409);assert.deepEqual(f.snapshot(),before);
});

test('forged price, target account, balances, malformed UUID and invalid quantities never write',async t=>{
 const f=await fixture(t),a=f.x.user(),cookie=f.session(a),body={requestId:randomUUID(),coinsPerCrystal:1000,quantity:1},before=f.snapshot();
 for(const invalid of [{...body,price:1},{...body,account:'9999999'},{...body,balance:999},{...body,requestId:'not-a-uuid'},...[-1,0,1.1,'2',null,10000001].map(quantity=>({...body,quantity}))]){assert.equal((await exchange(f.api,cookie,invalid)).status,400);assert.deepEqual(f.snapshot(),before);}
 assert.equal((await exchange(f.api,cookie,{requestId:randomUUID(),coinsPerCrystal:1000,quantity:31})).status,409);assert.deepEqual(f.snapshot(),before);
});

test('drain rejects exchange before any payment while authoritative balance remains readable',async t=>{
 const f=await fixture(t),a=f.x.user(),cookie=f.session(a),before=f.snapshot();f.drain(true);
 const r=await exchange(f.api,cookie,{requestId:randomUUID(),coinsPerCrystal:1000,quantity:2});assert.equal(r.status,503);assert.equal(r.data.code,'DEPLOYMENT_DRAIN');assert.equal(r.retryAfter,'30');assert.deepEqual(f.snapshot(),before);
 assert.equal((await f.api('/api/box-crystals',{cookie})).status,200);
});

for(const mode of ['logout','replacement'])test('streamed exchange cannot commit after original session '+mode,async t=>{
 const f=await fixture(t),a=f.x.user(),cookie=f.session(a),body={requestId:randomUUID(),coinsPerCrystal:1000,quantity:2};
 const finish=await f.slow('/api/box-crystals/exchange',cookie,body);assert.equal((await f.api('/api/logout',{cookie,method:'POST',body:{}})).status,200);
 const replacement=mode==='replacement'?f.session(a):null,before=f.snapshot();
 const r=await finish();assert.equal(r.status,401);assert.equal(r.data.code,'AUTH_REQUIRED');assert.deepEqual(f.snapshot(),before);
 if(replacement)assert.equal((await exchange(f.api,replacement,body)).status,200);
});

test('HTTP paid tower uses actual wallet, completes during drain and permanently replays without second debit',async t=>{
 const f=await fixture(t),a=f.x.user(),cookie=f.session(a);f.x.enroll(a);f.x.scene(a,'tower1F');
 assert.equal((await f.api('/api/box-crystals',{cookie})).data.boxCrystals.balance,0);
 const start=await f.api('/api/kunta/action',{cookie,method:'POST',body:{action:'startTower',targetId:1000,requestId:randomUUID(),expectedRevision:f.x.revision(a)}});assert.equal(start.status,200);
 const battle=start.data.kunta.tower,body={action:'skipTower',requestId:randomUUID(),battleId:battle.id,targetId:1000,turn:battle.turn,expectedRevision:start.data.kunta.revision};
 const before=f.snapshot(),insufficient=await f.api('/api/kunta/action',{cookie,method:'POST',body});assert.equal(insufficient.status,409);assert.equal(insufficient.data.code,'BOX_CRYSTAL_INSUFFICIENT');assert.deepEqual(f.snapshot(),before);
 assert.equal((await exchange(f.api,cookie,{requestId:randomUUID(),coinsPerCrystal:1000,quantity:2})).status,200);f.drain(true);
 const paid=await f.api('/api/kunta/action',{cookie,method:'POST',body});assert.equal(paid.status,200);assert.equal(paid.data.kunta.tower.status,'won');assert.equal(paid.data.boxCrystals.balance,0);assert.equal(paid.data.skipPayment.receipt.amount,2);assert.equal(paid.data.kunta.tower.receipt.worldCoins,15);
 const terminal=f.snapshot(),again=await f.api('/api/kunta/action',{cookie,method:'POST',body});assert.equal(again.status,200);assert.equal(again.data.replayed,true);assert.deepEqual(again.data.skipPayment,paid.data.skipPayment);assert.deepEqual(f.snapshot(),terminal);
 assert.equal(f.x.world.getProfile(a).coins,1015);assert.equal(f.snapshot().box_crystal_spend_receipts.length,1);assert.equal(f.snapshot().yinwei_tower_completions.length,1);
});

test('legacy 100-coin quotes and missing quotes cannot silently charge the 1000-coin rate',async t=>{
 const f=await fixture(t),a=f.x.user(),cookie=f.session(a),before=f.snapshot();
 for(const price of [100,undefined]){
   const r=await exchange(f.api,cookie,{requestId:randomUUID(),coinsPerCrystal:price,quantity:1});
   assert.equal(r.status,409);assert.equal(r.data.code,'BOX_CRYSTAL_RATE_CHANGED');
   assert.deepEqual(f.snapshot(),before);
 }
});

test('craft checkout honors drain and both recipes recheck the original streamed session',async t=>{
 const f=await fixture(t),a=f.x.user(),cookie=f.session(a),make={recipeId:'10277',requestId:randomUUID()};
 const body={...make,currency:'crystals',price:39};
 f.drain(true);
 const before=f.snapshot(),blocked=await f.api('/api/craft/buy',{method:'POST',cookie,body});
 assert.equal(blocked.status,503);assert.equal(blocked.data.code,'DEPLOYMENT_DRAIN');
 f.drain(false);
 const buyAfter=await f.slow('/api/craft/buy',cookie,body),craftAfter=await f.slow('/api/craft/make',cookie,make);
 await f.api('/api/logout',{method:'POST',cookie,body:{}});f.session(a);
 for(const finish of [buyAfter,craftAfter]){
   const r=await finish();assert.equal(r.status,401);assert.equal(r.data.code,'AUTH_REQUIRED');
 }
 assert.deepEqual(f.snapshot(),before);
});

test('魔法盒晶包只结算一次，按包发单件，拒绝数量篡改和跨币种重放',async t=>{
  const f=await fixture(t),a=f.x.user(),b=f.x.user(),cookie=f.session(a),other=f.session(b);
  f.x.db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',300000) WHERE account=?").run(a);
  const buy=(body,as=cookie)=>f.api('/api/shop/purchase',{method:'POST',cookie:as,body});
  const body={itemId:'scepter',quantity:1,price:79,currency:'crystals',requestId:randomUUID()};
  const funding={requestId:randomUUID(),coinsPerCrystal:1000,quantity:250};
  assert.equal((await exchange(f.api,cookie,funding)).status,200);
  assert.equal((await buy(body,other)).data.code,'BOX_CRYSTAL_INSUFFICIENT');
  const before=f.snapshot();
  for(const fake of [{price:1},{price:'79'},{quantity:2},{quantity:20},{packSize:2},{currency:'coins'},{requestId:funding.requestId},{itemId:'16049'}])
    assert.ok((await buy({...body,...fake})).status>=400,JSON.stringify(fake));
  assert.deepEqual(f.snapshot(),before);
  const both=await Promise.all([buy(body),buy(body)]);
  assert.deepEqual(both.map(r=>r.status),[200,200]);assert.equal(both.filter(r=>r.data.replayed).length,1);
  assert.deepEqual(both[0].data.receipt,both[1].data.receipt);
  const first=both[0].data;
  assert.equal(first.receipt.kind,'shopPurchase');assert.equal(first.receipt.crystalsSpent,79);
  assert.equal(first.boxCrystals.mallPoints,8);assert.equal(first.receipt.mallPointsAwarded,8);
  assert.equal(first.receipt.units,20);assert.equal(first.receipt.quantity,1);
  assert.deepEqual(first.profile.inventory.items,[['魔法权杖','scepter',3,20]]);
  assert.equal(first.profile.coins,50000);assert.equal(first.boxCrystals.balance,171);
  const coin={...body,itemId:'waterball',price:40,currency:'coins'};
  for(const collision of [{...body,price:80},{...body,itemId:'partyBomb'},coin])
    assert.equal((await buy(collision)).status,409);
  assert.equal((await exchange(f.api,cookie,{...funding,quantity:1,requestId:body.requestId})).status,409);
  const single={...coin,requestId:randomUUID()};assert.equal((await buy(single)).status,200);
  assert.equal((await buy({...body,requestId:single.requestId})).status,409);
  const next=await buy({...body,itemId:'partyBomb',requestId:randomUUID()});
  assert.equal(next.data.receipt.units,10);assert.equal(next.data.boxCrystals.balance,92);
  const restock=await buy({...body,requestId:randomUUID()});
  assert.equal(restock.status,200);assert.equal(restock.data.boxCrystals.balance,13);
  assert.deepEqual(restock.data.profile.inventory.items,[['魔法权杖','scepter',3,40],['水球','waterball',3,1],['炸弹','partyBomb',3,10]]);
  const end=f.snapshot();const old=await buy(body);
  assert.equal(old.data.replayed,true);assert.deepEqual(old.data.receipt,first.receipt);
  assert.equal(old.data.boxCrystals.mallPoints,24);assert.equal((await f.api('/api/box-crystals',{cookie:other})).data.boxCrystals.mallPoints,0);
  assert.equal(old.data.boxCrystals.balance,13);assert.equal(old.data.profile.coins,49960);
  assert.deepEqual(f.snapshot(),end);assert.equal(end.box_crystal_shop_receipts.length,3);
  assert.deepEqual(f.x.world.getProfile(b).inventory.items,[]);
});

test('盒晶包超出背包容量时钱包、回执、存档同事务回滚',async t=>{
  const f=await fixture(t),a=f.x.user(),cookie=f.session(a);
  f.x.db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',100000,'$.inventory.items',json(?)) WHERE account=?")
    .run(JSON.stringify([['炸弹','partyBomb',3,999991]]),a);
  await exchange(f.api,cookie,{requestId:randomUUID(),coinsPerCrystal:1000,quantity:100});
  const before=f.snapshot(),body={itemId:'partyBomb',quantity:1,price:79,currency:'crystals',requestId:randomUUID()};
  const r=await f.api('/api/shop/purchase',{method:'POST',cookie,body});
  assert.equal(r.status,409);assert.equal(r.data.code,'MAGIC_CAPACITY');assert.deepEqual(f.snapshot(),before);
});

test('积分报价、双击提交和跨客户端刷新：只来自真实标星商城订单，积分图录不能当作商品下单',async t=>{
  const f=await fixture(t),a=f.x.user(),cookie=f.session(a),b=f.x.user();
  const {data:{mallPoints:book}}=await f.api('/api/catalog');
  assert.equal(book.exhibits.length,26);assert.equal(new Set(book.exhibits.map(x=>x.id)).size,26);
  assert.equal(book.exhibits[0].id,'80001');assert.equal(book.exhibits[25].name,'绝版盒子电影徽章');
  assert.deepEqual(['10358','40029','10254','10271','10252','10161','10017','40034','fireball'].map(id=>book.awards[id]||0),[20,38,38,50,20,20,0,0,0]);
  const buy=body=>f.api('/api/shop/purchase',{method:'POST',cookie,body});
  const request={itemId:'10358',requestId:randomUUID(),currency:'crystals',price:199};
  f.x.db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',600000) WHERE account=?").run(a);
  const fund={requestId:randomUUID(),coinsPerCrystal:1000,quantity:500};
  assert.equal((await exchange(f.api,cookie,fund)).data.boxCrystals.mallPoints,0);
  const before=f.snapshot();
  for(const body of [{...request,mallPoints:1},{...request,currency:'points'},{itemId:'80001'},{...request,itemId:'80001',price:10}])
    assert.ok((await buy(body)).status>=400);
  assert.deepEqual(f.snapshot(),before);
  const replies=await Promise.all([buy(request),buy(request)]);
  assert.equal(replies.filter(r=>r.data.replayed).length,1);
  for(const {status,data} of replies){
    assert.equal(status,200);assert.equal(data.receipt.mallPointsAwarded,20);
    assert.equal(data.boxCrystals.mallPoints,20);assert.equal(data.boxCrystals.balance,301);
    assert.equal(Object.hasOwn(data.profile,'mallPoints'),false);
  }
  assert.equal((await buy({...request,requestId:randomUUID()})).status,409);
  assert.equal((await buy({...request,requestId:randomUUID(),itemId:'10017'})).data.boxCrystals.mallPoints,20);
  assert.equal((await f.api('/api/box-crystals',{cookie:f.session(a)})).data.boxCrystals.mallPoints,20);
  assert.equal((await f.api('/api/box-crystals',{cookie:f.session(b)})).data.boxCrystals.mallPoints,0);
  assert.equal((await exchange(f.api,cookie,fund)).data.boxCrystals.mallPoints,20);
});
