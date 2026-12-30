import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {MISSIONS,CITIZEN_LEVEL_XP} from '../server/mission-catalog.mjs';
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
    x.advance(59999);
    assert.deepEqual((await get(a)).body.farm.sunDrops,[]);
    x.advance(1);
    assert.equal((await get(a)).body.farm.sunDrops.length,1);
  }
  assert.equal(new Set(visits).size,10);
  const replay=await post(a,claim);assert.equal(replay.status,200);
  assert.equal(replay.body.profile.coins,3050);assert.equal(replay.body.farm.xp,380);
  assert.equal(replay.body.farm.challengeTasks[1].id,harvest.id);
  assert.equal(replay.body.farm.challengeTasks[1].status,'active');
  assert.equal((await post(a,claim)).body.code,'FARM_TASK_ALREADY_CLAIMED');
  assert.equal((await post(b,claim)).body.code,'FARM_TASK_INCOMPLETE');
});

function readyForDelivery(x,a,{stock=100,dotgrass=0,fullBag=false}={}){
  const mission=MISSIONS.find(row=>row.id==='1006'),now=2000000000000;
  const state={version:1,activeId:mission.id,step:4,dialogueIndex:0,points:{},claimed:MISSIONS.slice(0,MISSIONS.indexOf(mission)).map(row=>row.id),
    acceptedAt:now,readyAt:null,tutorial:{moved:true,changedScene:true,acknowledged:true}};
  x.db.prepare('INSERT OR REPLACE INTO mission_progress VALUES(?,?,?)').run(a.account,JSON.stringify(state),now);
  const profile=x.store.getProfile(a.account);
  profile.citizen={xp:CITIZEN_LEVEL_XP[mission.level-1],honor:800};
  if(fullBag)profile.inventory.items=Array.from({length:9999},()=>['材料','71000011',3]);
  x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),a.account);
  x.patchFarm(a,f=>{f.produce[cotton]=stock;f.produce['22000016']=dotgrass;f.magicCrystals=15;});
}

test('第二集送货：并发重试只弹一次七色花完成卡，交易和四项奖励均只到账一次',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('隔壁农场');
  readyForDelivery(x,a);readyForDelivery(x,b);
  const before=x.store.getProfile(a.account);
  const replies=await Promise.all([x.sale(a),x.sale(a),x.sale(a)]);
  assert.ok(replies.every(r=>r.status===200));
  const awarded=replies.filter(r=>r.body.missionReward);assert.equal(awarded.length,1);
  const {body:r}=awarded[0];assert.equal(r.replayed,false);assert.equal(r.sale.coins,100);
  assert.equal(r.farm.magicCrystals,19);assert.equal(r.sale.crystals,4);assert.equal(r.delivery.merchants[0].favor,1);
  assert.deepEqual(r.missionReward,{id:'1006',coins:50,honor:600,xp:600,produce:[{id:'22000016',name:'点子草',quantity:40}],items:[{id:'71000015',name:'嫩树叶',quantity:3}]});
  assert.ok(r.missions.claimed.includes('1006'));assert.equal(r.missions.available.id,'1007');
  for(const {body} of replies){
    assert.equal(body.profile.coins,before.coins+150);assert.equal(body.profile.citizen.honor,1400);
    assert.equal(body.profile.citizen.xp,before.citizen.xp+600);
    assert.equal(body.profile.inventory.items.filter(row=>row[1]==='71000015').length,3);
    assert.equal(body.farm.produce[cotton],50);assert.equal(body.farm.produce['22000016'],40);
    assert.equal(body.delivery.history.length,1);assert.deepEqual(body.sale,r.sale);
    assert.equal(body.profile.revision,r.profile.revision);
  }
  assert.deepEqual(x.store.getProfile(a.account),r.profile);
  assert.equal(x.store.getMissions(b.account).missions.active.status,'active');
  assert.equal((await x.request(a,'/api/missions/action',{method:'POST',body:{action:'claim',missionId:'1006'}})).body.code,'MISSION_ALREADY_CLAIMED');
  const second=await x.sale(a,{orderId,batches:1,requestId:'second-later-order'});
  assert.equal(second.status,200);assert.equal(second.body.missionReward,undefined);
  assert.equal(second.body.profile.coins,r.profile.coins+100);assert.equal(second.body.farm.magicCrystals,23);
  assert.equal(second.body.farm.produce['22000016'],40);assert.equal(second.body.profile.citizen.honor,1400);
});

test('满仓或满背包时送货仍有效，不留下部分奖励，清理后可在任务书补领一次',async t=>{
  const x=await fixture(t);
  for(const fullBag of [false,true]){
    const a=x.user();readyForDelivery(x,a,{stock:50,dotgrass:fullBag?0:9970,fullBag});
    const before=x.store.getProfile(a.account),{body:r,status}=await x.sale(a);
    assert.equal(status,200);assert.equal(r.missionReward,undefined);assert.match(r.missionPending,/已满/);
    assert.equal(r.missions.active.status,'ready');assert.equal(r.profile.coins,before.coins+100);
    assert.equal(r.profile.citizen.honor,800);assert.equal(r.farm.magicCrystals,19);assert.equal(r.farm.produce[cotton],0);
    assert.equal(r.farm.produce['22000016'],fullBag?0:9970);assert.equal(r.profile.inventory.items.length,before.inventory.items.length);
    assert.equal((await x.sale(a)).body.replayed,true);
    x.patchFarm(a,f=>{f.produce['22000016']=0;});
    if(fullBag)x.db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.items',json('[]')) WHERE account=?").run(a.account);
    const claim=()=>x.request(a,'/api/missions/action',{method:'POST',body:{action:'claim',missionId:'1006'}});
    const retry=await claim();assert.equal(retry.status,200);assert.equal(retry.body.profile.coins,before.coins+150);
    assert.equal(x.store.getFarm(a.account).farm.produce['22000016'],40);
    assert.equal((await claim()).body.code,'MISSION_ALREADY_CLAIMED');
  }
});

test('送货后奖励写入异常时整笔撤销，修复后可用原单号重试',async t=>{
  const x=await fixture(t),a=x.user();readyForDelivery(x,a);
  x.db.exec("CREATE TRIGGER stop_prize BEFORE UPDATE OF data ON farms WHEN json_extract(NEW.data,'$.produce.22000016')>0 BEGIN SELECT RAISE(ABORT,'prize failure'); END");
  const before=x.store.getProfile(a.account);assert.throws(()=>x.store.farmDeliveryAction(a.account,{orderId,batches:1,requestId:'http-delivery-request'}),/prize failure/);
  assert.deepEqual(x.store.getProfile(a.account),before);assert.equal(x.store.getMissions(a.account).missions.active.status,'active');
  const after=x.store.getFarmDeliveries(a.account);
  assert.equal(after.delivery.history.length,0);assert.equal(after.farm.produce[cotton],100);assert.equal(after.farm.magicCrystals,15);
  x.db.exec('DROP TRIGGER stop_prize');assert.equal((await x.sale(a)).body.missionReward.id,'1006');
});

test('好感跨单累计、解锁和多人并发重试均由送货接口结算',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('乙的农田');
  for(const user of [a,b])x.patchFarm(user,f=>{f.produce[cotton]=350;f.produce['22000024']=48;});
  const args={orderId:'route-agua-24',batches:1,requestId:'wetland-route-01'};
  assert.equal((await x.sale(a,args)).body.code,'DELIVERY_MERCHANT_LOCKED');
  const unlock=await x.sale(a,{orderId,batches:7,requestId:'suburb-unlock-01'});
  assert.equal(unlock.body.delivery.totalFavor,7);
  assert.equal(unlock.body.delivery.merchants.find(m=>m.id==='agua').unlocked,true);
  const receipts=await Promise.all([x.sale(a,args),x.sale(a,args),x.sale(b,args)]);
  assert.deepEqual(receipts.map(r=>r.status),[200,200,409]);
  assert.equal(receipts.filter(r=>r.body.replayed===false).length,1);
  const state=(await x.request(a)).body;assert.equal(state.delivery.totalFavor,8);
  assert.equal(state.farm.produce['22000024'],0);assert.equal(state.delivery.history.length,2);
  assert.equal(state.profile.coins,unlock.body.profile.coins+192);
  const other=(await x.request(b)).body;
  assert.equal(other.delivery.totalFavor,0);assert.equal(other.farm.produce['22000024'],48);
});

test('城郊 Panda 神收购满天星收获物，种子不抵货，好友和重发请求各自结算',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('小熊花圃'),id='22000026';
  const args={orderId:'guide-panda-26',batches:1,requestId:'panda-garden-sale'};
  for(const user of [a,b])x.patchFarm(user,f=>{f.seeds[id]=99;f.produce[id]=11;});
  const data=(await x.request(a)).body.delivery,person=data.merchants.find(m=>m.id==='panda');
  assert.equal(person.pageId,'suburb');assert.equal(person.favor,0);
  const order=data.orders.find(o=>o.id===args.orderId);
  assert.equal(order.shortfall,1);assert.equal(order.canSell,false);
  assert.equal((await x.sale(a,args)).body.code,'DELIVERY_PRODUCE_REQUIRED');
  x.patchFarm(a,f=>{f.produce[id]=12;});
  const replies=await Promise.all([x.sale(a,args),x.sale(a,args),x.sale(b,args)]);
  assert.deepEqual(replies.map(r=>r.status),[200,200,409]);
  assert.equal(replies.filter(r=>r.body.replayed===false).length,1);
  const body=replies[0].body;
  assert.equal(body.sale.merchantId,'panda');assert.equal(body.sale.quantity,12);
  assert.equal(body.sale.coins,36);assert.equal(body.sale.crystals,2);
  assert.equal(body.delivery.merchants.find(m=>m.id==='panda').favor,1);
  assert.equal(body.farm.produce[id],0);assert.equal(body.farm.seeds[id],99);
  const state=(await x.request(a)).body,other=(await x.request(b)).body;
  assert.deepEqual(state.delivery.history,[body.sale]);
  assert.equal(state.profile.coins,3036);assert.equal(other.profile.coins,3000);
  assert.equal(other.farm.produce[id],11);assert.equal(other.delivery.totalFavor,0);
  const guest=page=>page.delivery.merchants.find(m=>m.id==='panda-guest');
  assert.equal(guest(state).introducerFavor,1);assert.equal(guest(state).unlocked,true);
  assert.equal(guest(other).introducerFavor,0);assert.equal(guest(other).unlocked,false);
  assert.equal(state.delivery.orders.filter(o=>o.merchantId==='panda-guest'&&o.unlocked&&!o.canSell).length,2);
});
