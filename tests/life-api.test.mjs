import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {hashPassword} from '../server/auth.mjs';
import {CROPS,FURNITURE,LIFE_RULES} from '../server/life-catalog.mjs';

const strawberry='22000002',cotton='22000001',rice='22000004',bed='14017',stool='14021';
const strawberryGrowth=CROPS.find(row=>row.id===strawberry).growthMs;
let passwordHash;
async function fixture(t) {
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const directory=mkdtempSync(join(root,'life-')),filename=join(directory,'world.sqlite');let time=2000000000000,accountNo=1234566;
  const store=createStore({filename,now:()=>time,accountNumber:()=>String(++accountNo)}),notifications=[];
  const openStores=[store];
  const api=createApi({store,now:()=>time,rateLimits:false,onProfile:profile=>notifications.push(profile)});
  const server=createServer((req,res)=>api(req,res).then(handled=>{if(!handled){res.writeHead(404);res.end();}}));server.listen(0,'127.0.0.1');await once(server,'listening');const origin=`http://127.0.0.1:${server.address().port}`;
  passwordHash??=await hashPassword('local-Life-Test-12345');
  function user(name='农场盒子'){const profile=store.createUser({name,passwordHash}),session=store.createSession(profile.account);return {account:profile.account,profile,cookie:`box_session=${session.token}`};}
  async function request(path,{method='GET',body,cookie,headers={}}={}) {const response=await fetch(origin+path,{method,headers:{...(method==='GET'?{}:{Origin:origin}),...(body===undefined?{}:{'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});return {status:response.status,body:await response.json()};}
  t.after(async()=>{await new Promise(done=>server.close(done));for(const instance of openStores)instance.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {store,filename,user,request,notifications,db:()=>{const db=new DatabaseSync(filename);openStores.push(db);return db;},now:()=>time,advance:ms=>time+=ms,reopen:()=>{const instance=createStore({filename,now:()=>time});openStores.push(instance);return instance;}};
}

test('life catalog uses recovered IDs/prices and identifies reconstructed rules',()=>{
  assert.deepEqual(CROPS.slice(0,4).map(row=>row.id),['22000002','22000001','22000004','22000005']);assert.equal(CROPS.length,43);assert.equal(new Set(CROPS.map(row=>row.id)).size,43);
  assert.equal(FURNITURE.find(row=>row.id===bed).price,800);assert.equal(LIFE_RULES.reconstructed,true);assert.equal(LIFE_RULES.plotLevels.length,12);
});
test('profile revisions order delayed snapshots, migrate older JSON and cannot be submitted by clients',async t=>{
  const x=await fixture(t),a=x.user();assert.equal(a.profile.revision,0);assert.equal(x.store.getProfile(a.account).revision,0);
  const db=new DatabaseSync(x.filename),legacy=x.store.getProfile(a.account);delete legacy.revision;db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(legacy),a.account);db.close();assert.equal(x.store.getProfile(a.account).revision,0);
  const stale=x.store.getProfile(a.account),replies=await Promise.all(Array.from({length:3},()=>x.request('/api/farm/action',{method:'POST',cookie:a.cookie,body:{action:'buy',cropId:strawberry}})));
  assert.equal(replies.every(reply=>reply.status===200),true);assert.deepEqual(replies.map(reply=>reply.body.profile.revision).sort((a,b)=>a-b),[1,2,3]);assert.equal(x.store.getProfile(a.account).revision,3);assert.equal(stale.coins,3000);assert.equal(stale.revision,0);assert.equal(x.store.getProfile(a.account).coins,2952);
  const rejected=await x.request('/api/profile',{method:'PATCH',cookie:a.cookie,body:{revision:999}});assert.equal(rejected.status,400);assert.equal(x.store.getProfile(a.account).revision,3);
  const position=x.store.savePosition(a.account,{scene:'farm',x:450,y:410});assert.equal(position.revision,4);assert.equal(x.store.getFarm(a.account).profile.revision,4);
});
test('farm starts with four plots, empty inventory and real owner; purchases debit only the authenticated wallet',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('另一位盒子');let r=await x.request('/api/farm',{cookie:a.cookie});
  assert.equal(r.status,200);assert.equal(r.body.farm.owner.account,a.account);assert.equal(r.body.farm.level,1);assert.equal(r.body.farm.plots.filter(row=>row.unlocked).length,4);assert.deepEqual(r.body.farm.seeds,{});assert.deepEqual(r.body.farm.produce,{});
  r=await x.request('/api/farm/action',{method:'POST',cookie:a.cookie,body:{action:'buy',cropId:strawberry,quantity:3}});assert.equal(r.status,200);assert.equal(r.body.profile.coins,2952);assert.equal(r.body.farm.seeds[strawberry],3);assert.equal(x.store.getProfile(b.account).coins,3000);
  assert.equal((await x.request('/api/farm',{cookie:a.cookie,method:'POST',body:{}})).status,405);
});
test('farm care advances server growth, consumes resources once and preserves the new strawberry harvest rule',async t=>{
  const x=await fixture(t),a=x.user();x.store.farmAction(a.account,{action:'buy',cropId:strawberry});let r=x.store.farmAction(a.account,{action:'sow',plot:0,cropId:strawberry});const base=r.farm.plots[0].readyAt;
  r=x.store.farmAction(a.account,{action:'water',plot:0});assert.equal(r.farm.water,7);assert.equal(r.farm.plots[0].readyAt,base-21600);
  assert.throws(()=>x.store.farmAction(a.account,{action:'water',plot:0}),{code:'CARE_ALREADY_DONE'});assert.equal(x.store.getFarm(a.account).farm.water,7);
  r=x.store.farmAction(a.account,{action:'sun',plot:0});assert.equal(r.farm.sun,7);assert.equal(r.farm.plots[0].readyAt,base-43200);
  assert.throws(()=>x.store.farmAction(a.account,{action:'harvest',plot:0}),{code:'CROP_NOT_READY'});x.advance(496799);assert.equal(x.store.getFarm(a.account).farm.plots[0].ready,false);x.advance(1);r=x.store.getFarm(a.account);assert.equal(r.farm.plots[0].ready,true);assert.equal(r.farm.plots[0].stage,2);
  r=x.store.farmAction(a.account,{action:'harvest',plot:0});assert.equal(r.harvest.quantity,9);assert.equal(r.farm.produce[strawberry],9);assert.equal(r.farm.xp,3);assert.equal(r.farm.plots[0].cropId,null);
  r=x.store.farmAction(a.account,{action:'sell',cropId:strawberry,quantity:9});assert.equal(r.sale.coins,18);assert.equal(r.profile.coins,3002);assert.equal(r.farm.produce[strawberry],0);
});
test('farm progression unlocks crops and offers new plots without automatic payment, duplicate harvest cannot mint produce or XP',async t=>{
  const x=await fixture(t),a=x.user();assert.throws(()=>x.store.farmAction(a.account,{action:'buy',cropId:rice}),{code:'CROP_LEVEL_REQUIRED'});assert.throws(()=>x.store.farmAction(a.account,{action:'sow',plot:4,cropId:strawberry}),{code:'PLOT_LOCKED'});
  x.store.farmAction(a.account,{action:'buy',cropId:strawberry,quantity:4});for(const plot of [0,1,2,3])x.store.farmAction(a.account,{action:'sow',plot,cropId:strawberry});x.advance(strawberryGrowth);
  const results=await Promise.all(Array.from({length:8},()=>x.request('/api/farm/action',{method:'POST',cookie:a.cookie,body:{action:'harvest',plot:0}})));assert.equal(results.filter(row=>row.status===200).length,1);assert.equal(x.store.getFarm(a.account).farm.produce[strawberry],9);assert.equal(x.store.getFarm(a.account).farm.xp,3);
  for(const plot of [1,2,3])x.store.farmAction(a.account,{action:'harvest',plot});const r=x.store.getFarm(a.account);assert.equal(r.farm.level,2);assert.equal(r.farm.plots.filter(row=>row.unlocked).length,4);assert.deepEqual(r.farm.nextPlot,{plot:4,level:2,cost:100});assert.equal(r.farm.nextLevelXp,30);assert.equal(x.store.farmAction(a.account,{action:'buy',seedId:'seed-e2-cotton-multi'}).farm.seeds['seed-e2-cotton-multi'],1);
});
test('farm inventory, level, resource and fake client fields cannot bypass validation',async t=>{
  const x=await fixture(t),a=x.user();
  for(const body of [{action:'buy',cropId:strawberry,price:0},{action:'buy',cropId:strawberry,quantity:-1},{action:'buy',cropId:strawberry,quantity:1.5},{action:'buy',cropId:strawberry,quantity:100},{action:'buy',cropId:'__proto__'},{action:'buy',cropId:strawberry,owner:'7654321'},{action:'sow',plot:-1,cropId:strawberry},{action:'sow',plot:0,cropId:strawberry},{action:'harvest',plot:0,readyAt:0},{action:'sell',cropId:strawberry,quantity:1}])assert.ok([400,404,409].includes((await x.request('/api/farm/action',{method:'POST',cookie:a.cookie,body})).status));
  assert.equal(x.store.getProfile(a.account).coins,3000);assert.deepEqual(x.store.getFarm(a.account).farm.seeds,{});
  x.store.farmAction(a.account,{action:'buy',cropId:cotton,quantity:4});for(let cycle=0;cycle<2;cycle++){for(const plot of [0,1,2,3]){if(cycle===1)x.store.farmAction(a.account,{action:'buy',cropId:cotton});x.store.farmAction(a.account,{action:'sow',plot,cropId:cotton});x.store.farmAction(a.account,{action:'water',plot});}x.advance(CROPS.find(row=>row.id===cotton).growthMs);for(const plot of [0,1,2,3])x.store.farmAction(a.account,{action:'harvest',plot});}
  const water=x.store.getFarm(a.account).farm.water;assert.ok(water>=0&&water<=12);x.advance(180000*30);assert.equal(x.store.getFarm(a.account).farm.water,12);assert.equal(x.store.getFarm(a.account).farm.sun,12);
});
test('farm resource exhaustion cannot become negative and regenerated resources follow server time',async t=>{
  const x=await fixture(t),a=x.user();x.store.farmAction(a.account,{action:'buy',cropId:strawberry,quantity:2});for(const plot of [0,1])x.store.farmAction(a.account,{action:'sow',plot,cropId:strawberry});
  const db=new DatabaseSync(x.filename),data=JSON.parse(db.prepare('SELECT data FROM farms WHERE account=?').get(a.account).data);Object.assign(data,{water:1,sun:8,resourceAt:x.now()});db.prepare('UPDATE farms SET data=? WHERE account=?').run(JSON.stringify(data),a.account);db.close();
  x.store.farmAction(a.account,{action:'water',plot:0});assert.equal(x.store.getFarm(a.account).farm.water,0);assert.throws(()=>x.store.farmAction(a.account,{action:'water',plot:1}),{code:'RESOURCE_EMPTY'});assert.equal(x.store.getFarm(a.account).farm.water,0);
  x.advance(179999);assert.equal(x.store.getFarm(a.account).farm.water,0);x.advance(1);assert.equal(x.store.getFarm(a.account).farm.water,1);assert.equal(x.store.getFarm(a.account).farm.sun,9);
});
test('farm/home visit is real-owner read-only and cannot write the visited account through actions',async t=>{
  const x=await fixture(t),a=x.user('访客盒子'),b=x.user('主人盒子');x.store.farmAction(b.account,{action:'buy',cropId:strawberry});x.store.homeAction(b.account,{action:'buy',itemId:stool});
  const friendRequest=x.store.requestFriend(a.account,b.account);x.store.respondFriend(b.account,friendRequest.request.id,'accept');
  let r=await x.request(`/api/farm?owner=${b.account}`,{cookie:a.cookie});assert.equal(r.status,200);assert.equal(r.body.farm.owner.account,b.account);assert.equal(r.body.farm.seeds[strawberry],1);assert.equal(r.body.profile.account,a.account);assert.equal(r.body.readOnly,true);
  r=await x.request(`/api/home?owner=${b.account}`,{cookie:a.cookie});assert.equal(r.body.home.owner.name,'主人盒子');assert.equal(r.body.home.inventory.find(row=>row.itemId===stool).owned,1);assert.equal(r.body.readOnly,true);
  r=await x.request('/api/farm/action',{method:'POST',cookie:a.cookie,body:{action:'sow',plot:0,cropId:strawberry,owner:b.account}});assert.equal(r.status,400);assert.equal(x.store.getFarm(b.account).farm.seeds[strawberry],1);
  const lookup=await x.request(`/api/life/users?account=${b.account}`,{cookie:a.cookie});assert.deepEqual(lookup.body,{user:{account:b.account,name:'主人盒子'}});assert.equal((await x.request(`/api/life/users?account=${b.account}`)).status,401);
});
test('home placements reserve actual owned quantities and enforce room, position, rotation and owner',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('其他屋主');assert.equal(x.store.getHome(a.account).home.inventory.every(row=>row.owned===0),true);
  assert.throws(()=>x.store.homeAction(a.account,{action:'place',itemId:stool,x:450,y:430}),{code:'FURNITURE_UNAVAILABLE'});
  x.store.homeAction(a.account,{action:'buy',itemId:stool,quantity:2});let r=x.store.homeAction(a.account,{action:'place',itemId:stool,x:450,y:430,room:'garden1'});const id=r.placement.id;assert.equal(r.home.inventory.find(row=>row.itemId===stool).available,1);assert.equal(r.placement.room,'garden1');
  for(const position of [{x:0,y:430},{x:450,y:600},{x:450,y:430,rotation:90},{x:450,y:430,room:'station'}])assert.throws(()=>x.store.homeAction(a.account,{action:'move',placementId:id,...position}));assert.throws(()=>x.store.homeAction(b.account,{action:'move',placementId:id,x:450,y:430}),{code:'PLACEMENT_NOT_FOUND'});
  r=x.store.homeAction(a.account,{action:'move',placementId:id,x:660,y:510,rotation:180});assert.equal(r.placement.room,'garden1');assert.equal(r.placement.x,660);assert.equal(r.placement.rotation,180);
  x.store.homeAction(a.account,{action:'store',placementId:id});assert.equal(x.store.getHome(a.account).home.inventory.find(row=>row.itemId===stool).available,2);assert.throws(()=>x.store.homeAction(a.account,{action:'store',placementId:id}),{code:'PLACEMENT_NOT_FOUND'});
});
test('home gifting transfers only available items atomically and keeps wallet, ownership and private data safe',async t=>{
  const x=await fixture(t),a=x.user('送礼盒子'),b=x.user('收礼盒子');x.store.homeAction(a.account,{action:'buy',itemId:stool,quantity:2});let placed=x.store.homeAction(a.account,{action:'place',itemId:stool,x:450,y:430});
  const senderVersion=x.store.getProfile(a.account).revision,recipientVersion=x.store.getProfile(b.account).revision;
  assert.throws(()=>x.store.giftHome(a.account,{recipient:b.account,itemId:stool,quantity:2}),{code:'FURNITURE_UNAVAILABLE'});assert.throws(()=>x.store.giftHome(a.account,{recipient:a.account,itemId:stool}),{code:'GIFT_SELF'});assert.throws(()=>x.store.giftHome(a.account,{recipient:'7654321',itemId:stool}),{code:'ACCOUNT_NOT_FOUND'});
  const send=()=>x.request('/api/home/gift',{method:'POST',cookie:a.cookie,body:{recipient:b.account,itemId:stool,quantity:1,message:'送给你的礼物'}});const results=await Promise.all(Array.from({length:8},send));assert.equal(results.filter(row=>row.status===200).length,1);
  const success=results.find(row=>row.status===200);assert.equal(success.body.recipientProfile,undefined);assert.equal(success.body.gift.recipient.account,b.account);assert.equal(x.store.getHome(a.account).home.inventory.find(row=>row.itemId===stool).owned,1);assert.equal(x.store.getHome(b.account).home.inventory.find(row=>row.itemId===stool).owned,1);assert.equal(x.store.getProfile(a.account).coins,2800);assert.equal(x.store.getProfile(b.account).coins,3000);assert.ok(x.notifications.some(profile=>profile.account===b.account));
  assert.equal(x.store.getProfile(a.account).revision,senderVersion+1);assert.equal(x.store.getProfile(b.account).revision,recipientVersion+1);
  assert.equal(x.store.homeInbox(b.account).gifts.length,1);assert.equal(x.store.homeInbox(a.account).gifts.length,0);assert.throws(()=>x.store.readHomeGift(a.account,success.body.gift.id),{code:'GIFT_NOT_FOUND'});
  const read=x.store.readHomeGift(b.account,success.body.gift.id);x.advance(1000);assert.equal(x.store.readHomeGift(b.account,read.gift.id).gift.readAt,read.gift.readAt);assert.equal(x.store.homeInbox(b.account).gifts[0].message,'送给你的礼物');
  assert.equal(placed.home.placements.length,1);assert.equal(x.store.getHome(a.account).home.placements.length,1);
});
test('a failed recipient write rolls back the sender revision and inventory without a partial notification',async t=>{
  const x=await fixture(t),a=x.user('回滚送礼'),b=x.user('回滚收礼');x.store.homeAction(a.account,{action:'buy',itemId:stool});const db=new DatabaseSync(x.filename),receiver=x.store.getProfile(b.account);receiver.revision=Number.MAX_SAFE_INTEGER;db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(receiver),b.account);db.close();
  const before=x.store.getProfile(a.account),r=await x.request('/api/home/gift',{method:'POST',cookie:a.cookie,body:{recipient:b.account,itemId:stool}});assert.equal(r.status,409);assert.equal(r.body.code,'REVISION_LIMIT');assert.deepEqual(x.store.getProfile(a.account),before);assert.equal(x.store.getHome(b.account).home.inventory.find(row=>row.itemId===stool).owned,0);assert.equal(x.store.homeInbox(b.account).gifts.length,0);assert.equal(x.notifications.length,0);
});
test('life API auth, origin, price and balance checks preserve server-authoritative state',async t=>{
  const x=await fixture(t),a=x.user();assert.equal((await x.request('/api/life/catalog')).status,200);assert.equal((await x.request('/api/farm')).status,401);assert.equal((await x.request('/api/home')).status,401);
  for(const body of [{action:'buy',itemId:bed,price:0},{action:'buy',itemId:bed,quantity:-1},{action:'buy',itemId:bed,quantity:10},{action:'buy',itemId:'constructor'},{action:'buy',itemId:stool,coins:99999}])assert.ok([400,404,409].includes((await x.request('/api/home/action',{method:'POST',cookie:a.cookie,body})).status));
  assert.equal((await x.request('/api/home/action',{method:'POST',cookie:a.cookie,body:{action:'buy',itemId:stool},headers:{Origin:'https://other.invalid'}})).status,403);assert.equal(x.store.getProfile(a.account).coins,3000);assert.equal(x.store.getProfile(a.account).inventory.furniture.length,0);
  assert.equal((await x.request('/api/home/inbox/read',{method:'POST',cookie:a.cookie,body:{id:'fake',recipient:'7654321'}})).status,400);
});
test('inventory and wallet capacity failures roll back gift transfers and farm sale without losing items',async t=>{
  const x=await fixture(t),a=x.user('原子送礼'),b=x.user('满仓朋友'),db=new DatabaseSync(x.filename);
  const receiver=x.store.getProfile(b.account);receiver.inventory.furniture=Array.from({length:200},()=>['14001','花盆',0,'Infinity']);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(receiver),b.account);
  x.store.homeAction(a.account,{action:'buy',itemId:stool});const giverRevision=x.store.getProfile(a.account).revision,receiverRevision=x.store.getProfile(b.account).revision;assert.throws(()=>x.store.giftHome(a.account,{recipient:b.account,itemId:stool}),{code:'RECIPIENT_CAPACITY'});assert.equal(x.store.getHome(a.account).home.inventory.find(row=>row.itemId===stool).owned,1);assert.equal(x.store.homeInbox(b.account).gifts.length,0);assert.equal(x.store.getProfile(a.account).revision,giverRevision);assert.equal(x.store.getProfile(b.account).revision,receiverRevision);
  x.store.farmAction(a.account,{action:'buy',cropId:strawberry});x.store.farmAction(a.account,{action:'sow',cropId:strawberry,plot:0});x.advance(strawberryGrowth);x.store.farmAction(a.account,{action:'harvest',plot:0});const sender=x.store.getProfile(a.account);sender.coins=999999999;db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(sender),a.account);db.close();
  assert.throws(()=>x.store.farmAction(a.account,{action:'sell',cropId:strawberry,quantity:2}),{code:'BALANCE_LIMIT'});assert.equal(x.store.getProfile(a.account).coins,999999999);assert.equal(x.store.getFarm(a.account).farm.produce[strawberry],9);
});
test('SQLite restart preserves planted time, mature crop, warehouse placements and recipient inbox',async t=>{
  const x=await fixture(t),a=x.user('持久盒子'),b=x.user('持久朋友');x.store.farmAction(a.account,{action:'buy',cropId:strawberry});x.store.farmAction(a.account,{action:'sow',plot:0,cropId:strawberry});x.store.homeAction(a.account,{action:'buy',itemId:stool,quantity:2});const placement=x.store.homeAction(a.account,{action:'place',itemId:stool,x:300,y:420,room:'strawberry1'}).placement;
  x.store.giftHome(a.account,{recipient:b.account,itemId:stool,message:'重启后也还在'});x.store.close();x.advance(strawberryGrowth);const reopened=x.reopen();assert.equal(reopened.getFarm(a.account).farm.plots[0].ready,true);assert.equal(reopened.farmAction(a.account,{action:'harvest',plot:0}).farm.produce[strawberry],9);assert.equal(reopened.getHome(a.account).home.placements[0].id,placement.id);assert.equal(reopened.getHome(a.account).home.placements[0].room,'strawberry1');assert.equal(reopened.homeInbox(b.account).gifts[0].message,'重启后也还在');assert.equal(reopened.getProfile(a.account).coins,2784);
});

test('episode 2: expanding the farm picks a free bed and debits just one concurrent confirmation',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('拜访农场');
  const open={action:'openPlot',plot:4,bed:18},post=body=>x.request('/api/farm/action',{method:'POST',cookie:a.cookie,body});
  const farm=()=>x.store.getFarm(a.account).farm;
  const sql=x.db();
  const coins=()=>x.store.getProfile(a.account).coins;
  const freeze=(xp,money)=>{
    sql.prepare("UPDATE farms SET data=json_set(data,'$.xp',?) WHERE account=?").run(xp,a.account);
    sql.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(money,a.account);
  };
  const position=(scene,owner='')=>x.store.savePosition(a.account,{scene,x:440,y:440,visitOwner:owner});
  position('farm');
  assert.deepEqual(farm().plots.filter(p=>p.unlocked).map(p=>p.bed),[0,1,2,3]);
  assert.equal((await post(open)).body.code,'PLOT_LOCKED');
  freeze(100,63);
  assert.equal(farm().level,5);assert.deepEqual(farm().nextPlot,{plot:4,level:2,cost:100});
  assert.equal((await post(open)).body.code,'INSUFFICIENT_FUNDS');
  assert.equal(coins(),63);
  freeze(100,1000);
  position('farm',b.account);assert.equal((await post(open)).status,403);
  position('home');assert.equal((await post(open)).status,403);
  position('farm');
  for(const body of [{cost:1},{price:0},{owner:b.account},{plot:'4'},{bed:-1},{bed:20},{bed:null},{bed:1.5}]){
    assert.equal((await post({...open,...body})).status,400);
  }
  for(const body of [{bed:0},{plot:5}]){
    assert.equal((await post({...open,...body})).body.code,'FARM_PLOT_CHANGED');
  }
  assert.equal(coins(),1000);
  assert.throws(()=>x.store.farmAction(a.account,{action:'sow',plot:4,cropId:strawberry}),{code:'PLOT_LOCKED'});
  const results=await Promise.all([post(open),post(open),post({...open,bed:9})]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409,409]);
  const winner=results.find(r=>r.status===200).body;
  const {bed}=winner.expansion;assert.ok([18,9].includes(bed));
  assert.equal(winner.farm.plots[4].bed,bed);assert.equal(winner.farm.plots[4].unlocked,true);
  assert.equal(winner.profile.coins,900);assert.equal(coins(),900);
  const receipts=sql.prepare("SELECT id,detail FROM farm_receipts WHERE action='openPlot'").all();
  assert.equal(receipts.length,1);assert.equal(receipts[0].id,winner.receiptId);
  assert.deepEqual(JSON.parse(receipts[0].detail).expansion,{plot:4,bed,cost:100});
  assert.equal((await post({...open,plot:5,bed})).body.code,'FARM_PLOT_CHANGED');
  assert.equal(coins(),900);
  const visitor=x.store.getFarm(b.account,a.account);
  assert.equal(visitor.farm.plots[4].bed,bed);assert.equal(visitor.farm.nextPlot,null);
  assert.equal(visitor.readOnly,true);
  await post({action:'buy',cropId:strawberry,quantity:1});
  const planted=(await post({action:'sow',plot:4,cropId:strawberry})).body.farm.plots[4];
  assert.equal(planted.bed,bed);assert.equal(planted.cropId,strawberry);assert.equal(planted.sownToday,1);
  assert.deepEqual(x.reopen().getFarm(a.account).farm.plots[4],planted);
  x.advance(strawberryGrowth);
  const after=(await post({action:'harvest',plot:4})).body.farm.plots[4];
  assert.equal(after.bed,bed);assert.equal(after.cropId,null);assert.equal(after.unlocked,true);
  const before=coins();
  for(let plot=5;plot<12;plot++)assert.equal((await post({action:'openPlot',plot,bed:plot===bed?12:plot})).status,200);
  assert.equal(coins(),before-700);assert.equal(farm().nextPlot,null);
  assert.equal((await post({action:'openPlot',plot:12,bed:17})).status,409);
  assert.equal(coins(),before-700);
});

test('legacy ground is grandfathered at the old level; receipt failure cannot spend or unlock a bed',async t=>{
  const x=await fixture(t),a=x.user();
  x.store.savePosition(a.account,{scene:'farm',x:500,y:430});
  x.store.getFarm(a.account);
  const db=x.db();
  db.prepare("UPDATE farms SET data=json_set(json_remove(data,'$.plotBeds'),'$.xp',30) WHERE account=?").run(a.account);
  const state=()=>x.store.getFarm(a.account);
  const prior=state();
  assert.equal(prior.farm.plots.filter(p=>p.unlocked).length,8);assert.equal(prior.farm.nextPlot.plot,8);
  assert.equal(prior.profile.coins,a.profile.coins);
  db.prepare("UPDATE farms SET data=json_set(data,'$.xp',100) WHERE account=?").run(a.account);
  assert.equal(state().farm.plots.filter(p=>p.unlocked).length,8);
  db.exec("CREATE TRIGGER reject_bed BEFORE INSERT ON farm_receipts WHEN NEW.action='openPlot' BEGIN SELECT raise(ABORT,'reject bed'); END");
  assert.throws(()=>x.store.farmAction(a.account,{action:'openPlot',plot:8,bed:17}),/reject bed/);
  assert.equal(state().profile.coins,a.profile.coins);assert.equal(state().farm.nextPlot.plot,8);
  assert.equal(db.prepare("SELECT count(*) n FROM farm_receipts WHERE action='openPlot'").get().n,0);
});

test('item sales: two matching HTTP requests debit one crop batch once, return one immutable receipt and keep subsequent harvests',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('邻居草地');
  const post=(body,who=a)=>x.request('/api/farm/action',{method:'POST',body,cookie:who.cookie});
  const go=(user,owner='')=>x.store.savePosition(user.account,{scene:'farm',visitOwner:owner,x:480,y:408});
  const snapshot=()=>x.store.getFarm(a.account);
  go(a);go(b);
  x.store.farmAction(a.account,{action:'buy',cropId:cotton,quantity:2});
  for(const plot of [0,1])x.store.farmAction(a.account,{action:'sow',cropId:cotton,plot});
  x.advance(180001);const before=x.store.farmAction(a.account,{action:'harvest',plot:0});
  const price=CROPS.find(item=>item.id===cotton).sellPrice;
  const body={action:'sell',cropId:cotton,quantity:4,requestId:'same-item-123',quoteHash:before.farm.saleAllQuote.quoteHash};
  for(const extra of [{quoteHash:'00'},{requestId:'x'},{owner:b.account},{coins:100},{unitPrice:0},{quantity:0},{quantity:1.1},{quantity:100},{requestId:undefined},{quoteHash:undefined},{quantity:undefined}]){
    const bad=await post({...body,...extra});assert.equal(bad.status,400);assert.equal(snapshot().profile.coins,before.profile.coins);
  }
  assert.equal((await post(body,b)).body.code,'FARM_SALE_CHANGED');
  go(a,b.account);assert.equal((await post(body)).body.code,'FARM_SALE_SCENE_REQUIRED');go(a);
  const replies=await Promise.all([post(body),post(body)]);
  for(const reply of replies)assert.equal(reply.status,200);
  const fresh=replies.find(row=>!row.body.replayed).body,copy=replies.find(row=>row.body.replayed).body;
  assert.deepEqual(fresh.sale,{cropId:cotton,quantity:4,coins:4*price});
  assert.deepEqual(copy.sale,fresh.sale);assert.equal(fresh.receiptId,copy.receiptId);assert.equal(fresh.quoteHash,body.quoteHash);
  assert.equal(fresh.requestId,body.requestId);assert.equal(fresh.profile.coins,before.profile.coins+4*price);
  assert.equal(copy.farm.magicCrystals,before.farm.magicCrystals+4);
  assert.equal(copy.farm.produce[cotton],before.farm.produce[cotton]-4);
  const later=x.store.farmAction(a.account,{action:'harvest',plot:1});
  const replay=x.reopen().farmAction(a.account,body);
  assert.equal(replay.replayed,true);assert.equal(replay.receiptId,fresh.receiptId);
  assert.equal(replay.farm.produce[cotton],later.farm.produce[cotton]);assert.equal(replay.profile.coins,later.profile.coins);
  assert.equal((await post({...body,requestId:'stale-new-id'})).body.code,'FARM_SALE_CHANGED');
  for(const extra of [{quantity:2},{cropId:strawberry},{quoteHash:later.farm.saleAllQuote.quoteHash}]){
    assert.equal((await post({...body,...extra})).body.code,'FARM_SALE_REQUEST_CONFLICT');
  }
  assert.equal(x.db().prepare("SELECT count(*) n FROM farm_receipts WHERE action='sell' AND actor=?").get(a.account).n,1);
  assert.equal(snapshot().profile.coins,later.profile.coins);assert.equal(snapshot().farm.produce[cotton],later.farm.produce[cotton]);
  // A quoted write must still run through the original receipt + wallet transaction.
  const db=x.db();
  db.exec("CREATE TRIGGER reject_farm_item BEFORE INSERT ON farm_receipts WHEN NEW.action='sell' BEGIN SELECT RAISE(ABORT,'item rejected'); END");
  assert.throws(()=>x.store.farmAction(a.account,{...body,requestId:'reject-next-1',quoteHash:later.farm.saleAllQuote.quoteHash}),/item rejected/);
  assert.equal(snapshot().farm.magicCrystals,later.farm.magicCrystals);
  assert.equal(snapshot().farm.produce[cotton],later.farm.produce[cotton]);assert.equal(snapshot().profile.coins,later.profile.coins);
});
