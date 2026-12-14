import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {hashPassword} from '../server/auth.mjs';
const cotton='22000001',orderId='local-niuniu-cotton';let passwordHash;
async function fixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const dir=mkdtempSync(join(root,'farm-delivery-api-')),filename=join(dir,'world.sqlite');let time=2000000000000,number=7530000;
  const store=createStore({filename,now:()=>time,accountNumber:()=>String(++number)}),db=new DatabaseSync(filename),notifications=[];db.exec('PRAGMA foreign_keys=ON');
  const api=createApi({store,now:()=>time,rateLimits:false,onProfile:profile=>notifications.push(profile)}),server=createServer((req,res)=>api(req,res).then(handled=>{if(!handled){res.writeHead(404);res.end();}}));server.listen(0,'127.0.0.1');await once(server,'listening');const origin=`http://127.0.0.1:${server.address().port}`;
  passwordHash??=await hashPassword('farm-delivery-http-fixture-12345');
  function user(name='HTTP农场盒子'){const account=store.createUser({name,passwordHash}).account;store.savePosition(account,{scene:'farm',x:512,y:420,visitOwner:''});store.getFarm(account);const session=store.createSession(account);return {account,cookie:'box_session='+session.token};}
  async function request(user,path='/api/farm/deliveries',{method='GET',body,headers={}}={}){const reply=await fetch(origin+path,{method,headers:{...(user?{Cookie:user.cookie}:{}),...(method==='GET'?{}:{Origin:origin}),...(body?{'Content-Type':'application/json'}:{}),...headers},body:body?JSON.stringify(body):undefined});return {status:reply.status,body:await reply.json()};}
  function patchFarm(user,fn){const data=JSON.parse(db.prepare('SELECT data FROM farms WHERE account=?').get(user.account).data);fn(data);db.prepare('UPDATE farms SET data=? WHERE account=?').run(JSON.stringify(data),user.account);}
  const sale=(user,body={orderId,batches:1,requestId:'http-delivery-request'})=>request(user,'/api/farm/deliveries',{method:'POST',body});
  t.after(async()=>{await new Promise(done=>server.close(done));db.close();store.close();const target=resolve(dir);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {store,db,user,request,patchFarm,sale,notifications,advance:ms=>time+=ms};
}

test('delivery HTTP routes require a session, supported method and same-origin write',async t=>{
  const x=await fixture(t),a=x.user();x.patchFarm(a,f=>{f.produce[cotton]=50;});assert.equal((await x.request(null)).status,401);assert.equal((await x.sale(null)).status,401);
  assert.equal((await x.request(a,'/api/farm/deliveries',{method:'PUT'})).status,405);
  const before=x.store.getProfile(a.account),reply=await x.request(a,'/api/farm/deliveries',{method:'POST',body:{orderId,batches:1,requestId:'foreign-origin-delivery'},headers:{Origin:'https://foreign.invalid'}});assert.equal(reply.status,403);assert.deepEqual(x.store.getProfile(a.account),before);assert.equal(x.store.getFarm(a.account).farm.produce[cotton],50);assert.equal(x.notifications.length,0);
});

test('delivery HTTP actor comes from session, never GET owner or forged body fields',async t=>{
  const x=await fixture(t),a=x.user('账号甲'),b=x.user('账号乙');x.patchFarm(a,f=>{f.produce[cotton]=50;});x.patchFarm(b,f=>{f.produce[cotton]=7;});
  let reply=await x.request(a,'/api/farm/deliveries?owner='+b.account);assert.equal(reply.status,200);assert.equal(reply.body.delivery.owner.account,a.account);assert.equal(reply.body.farm.produce[cotton],50);
  for(const extra of [{account:b.account},{owner:b.account},{unitPrice:999},{coins:9999},{quantity:500}])assert.equal((await x.sale(a,{orderId,batches:1,requestId:'forged-http-delivery',...extra})).status,400);
  assert.equal(x.store.getProfile(a.account).coins,3000);assert.equal(x.store.getProfile(b.account).coins,3000);assert.equal(x.store.getFarm(b.account).farm.produce[cotton],7);
});

test('simultaneous delivery HTTP nonce retries settle once and all return the same real receipt',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user();x.patchFarm(a,f=>{f.produce[cotton]=54;});const before=x.store.getProfile(a.account),replies=await Promise.all(Array.from({length:8},()=>x.sale(a)));
  assert.ok(replies.every(r=>r.status===200));assert.equal(replies.filter(r=>!r.body.replayed).length,1);assert.equal(new Set(replies.map(r=>r.body.receiptId)).size,1);assert.equal(x.store.getProfile(a.account).coins,3100);assert.equal(x.store.getProfile(a.account).revision,before.revision+1);
  const state=(await x.request(a)).body;assert.equal(state.farm.produce[cotton],4);assert.equal(state.delivery.orders[0].shortfall,46);assert.equal(state.delivery.merchants[0].favor,1);assert.equal(state.delivery.history.length,1);assert.equal(x.store.getProfile(b.account).coins,3000);assert.ok(x.notifications.every(p=>p.account===a.account&&p.coins===3100));
  const conflict=await x.sale(a,{orderId,batches:2,requestId:'http-delivery-request'});assert.equal(conflict.status,409);assert.equal(conflict.body.code,'DELIVERY_REQUEST_CONFLICT');
});

test('farm task HTTP cannot accept tutorial events or fake counters and a real ready task pays once',async t=>{
  const x=await fixture(t),a=x.user(),path='/api/farm/action',claim={action:'claimTask',taskId:'local-farm-first-cotton'};
  assert.equal((await x.request(a,path,{method:'POST',body:claim})).body.code,'FARM_TASK_INCOMPLETE');assert.equal((await x.request(a,path,{method:'POST',body:{...claim,current:4}})).status,400);
  x.store.farmAction(a.account,{action:'buy',cropId:cotton,quantity:4});for(let plot=0;plot<4;plot++)x.store.farmAction(a.account,{action:'sow',cropId:cotton,plot});
  const before=x.store.getProfile(a.account),reply=await x.request(a,path,{method:'POST',body:claim});assert.equal(reply.status,200);assert.equal(reply.body.profile.coins,before.coins+20);assert.equal(reply.body.farm.xp,4);assert.equal(reply.body.farm.tasks[0].status,'claimed');
  assert.equal((await x.request(a,path,{method:'POST',body:claim})).body.code,'FARM_TASK_ALREADY_CLAIMED');
});

test('sunlight HTTP accepts only the own server drop at the actual avatar location',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user(),drop=(await x.request(a,'/api/farm')).body.farm.sunDrops[0],body={action:'collectSun',dropId:drop.id},path='/api/farm/action';
  assert.equal((await x.request(a,path,{method:'POST',body})).body.code,'SUNLIGHT_TOO_FAR');assert.equal((await x.request(b,path,{method:'POST',body})).body.code,'SUNLIGHT_NOT_FOUND');
  x.store.savePosition(a.account,{scene:'farm',x:drop.x,y:drop.y});const first=await x.request(a,path,{method:'POST',body});assert.equal(first.status,200);assert.equal(first.body.farm.sun,9);assert.equal(first.body.profile.coins,3000);
  const replay=await x.request(a,path,{method:'POST',body});assert.equal(replay.body.replayed,true);assert.equal(replay.body.farm.sun,9);assert.equal(replay.body.receiptId,first.body.receiptId);
});

test('paid water HTTP uses the true price and request identity without crediting a future locked task',async t=>{
  const x=await fixture(t),a=x.user();x.patchFarm(a,f=>{f.water=0;});const path='/api/farm/action',body={action:'buyWater',quantity:10,requestId:'http-water-request'};
  assert.equal((await x.request(a,path,{method:'POST',body:{...body,cost:0}})).status,400);
  const first=await x.request(a,path,{method:'POST',body});assert.equal(first.status,200);assert.equal(first.body.profile.coins,2000);assert.equal(first.body.farm.water,10);assert.equal(first.body.waterPurchase.cost,1000);assert.equal(first.body.farm.tasks[4].current,0);
  const replay=await x.request(a,path,{method:'POST',body});assert.equal(replay.body.replayed,true);assert.equal(replay.body.profile.coins,2000);assert.equal(replay.body.farm.water,10);assert.equal(replay.body.receiptId,first.body.receiptId);
});

test('parallel farm board is linked to the authenticated farm and its real pickups, not client-supplied progress',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('旁观者'),path='/api/farm/action';
  x.patchFarm(a,f=>{f.xp=360;});
  const get=user=>x.request(user,'/api/farm'),post=(user,body)=>x.request(user,path,{method:'POST',body});
  const [{id:taskId},harvest]=(await get(a)).body.farm.challengeTasks;
  const claim={action:'claimTask',taskId};
  assert.equal((await post(a,{...claim,current:10})).status,400);
  assert.equal((await post(a,claim)).body.code,'FARM_TASK_INCOMPLETE');
  const visits=[];
  for(let i=1;i<=10;i++){
    const drop=(await get(a)).body.farm.sunDrops[0];
    x.store.savePosition(a.account,{scene:'farm',x:drop.x,y:drop.y});
    const body={action:'collectSun',dropId:drop.id};
    if(i===1)assert.equal((await post(b,body)).body.code,'SUNLIGHT_NOT_FOUND');
    const ack=await post(a,body);assert.equal(ack.status,200);assert.equal(ack.body.farm.challengeTasks[0].current,i);
    assert.equal(ack.body.farm.tasks[0].status,'active');visits.push(ack.body.receiptId);
    x.advance(45000);
  }
  assert.equal(new Set(visits).size,10);
  const replay=await post(a,claim);assert.equal(replay.status,200);
  assert.equal(replay.body.profile.coins,3050);assert.equal(replay.body.farm.xp,380);
  assert.equal(replay.body.farm.challengeTasks[1].id,harvest.id);
  assert.equal(replay.body.farm.challengeTasks[1].status,'active');
  assert.equal((await post(a,claim)).body.code,'FARM_TASK_ALREADY_CLAIMED');
  assert.equal((await post(b,claim)).body.code,'FARM_TASK_INCOMPLETE');
});
