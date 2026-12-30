import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {createLifeStore} from '../server/life-store.mjs';
import {hashPassword} from '../server/auth.mjs';
import {CROPS,SEED_RECIPES,LIFE_RULES,lifeCatalog} from '../server/life-catalog.mjs';
import {randomUUID} from 'node:crypto';

function breed(recipeId){
  const {pricingVersion,quoteHash}=lifeCatalog().recipes.find(recipe=>recipe.id===recipeId)??{pricingVersion:1,quoteHash:'0'.repeat(64)};
  return {action:'breed',recipeId,pricingVersion,quoteHash,requestId:randomUUID()};
}

const strawberry='22000002',potato='22000003',stool='14021';
const strawberryGrowth=CROPS.find(row=>row.id===strawberry).growthMs;
let passwordHash;
async function fixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});
  const directory=mkdtempSync(join(root,'farm-advanced-')),filename=join(directory,'world.sqlite');
  let time=2000000000000,number=2300000;
  const live=new Map(),getLiveActor=(account,{sessionId})=>live.get(account)?.sessionId===sessionId?live.get(account):null;
  const stores=new Set(),open=()=>{const s=createStore({filename,now:()=>time,accountNumber:()=>String(++number),getLiveActor});stores.add(s);return s;};
  const store=open(),db=new DatabaseSync(filename);db.exec('PRAGMA foreign_keys=ON');
  const api=createApi({store,now:()=>time,rateLimits:false});
  const server=createServer((req,res)=>api(req,res).then(handled=>{if(!handled){res.writeHead(404);res.end();}}));
  server.listen(0,'127.0.0.1');await once(server,'listening');const origin=`http://127.0.0.1:${server.address().port}`;
  passwordHash??=await hashPassword('local-Farm-Advanced-12345');
  function user(name='农场盒子'){const p=store.createUser({name,passwordHash}),s=store.createSession(p.account);return {account:p.account,cookie:'box_session='+s.token,context:{sessionId:s.sessionId}};}
  async function request(user,body,path='/api/farm/action'){
    const response=await fetch(origin+path,{method:body===undefined?'GET':'POST',headers:{Cookie:user.cookie,...(body===undefined?{}:{Origin:origin,'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:response.status,body:await response.json()};
  }
  function patchFarm(user,patch){store.getFarm(user.account);const row=db.prepare('SELECT data FROM farms WHERE account=?').get(user.account),data=JSON.parse(row.data);Object.assign(data,patch);db.prepare('UPDATE farms SET data=? WHERE account=?').run(JSON.stringify(data),user.account);}
  function friends(a,b){const req=store.requestFriend(a.account,b.account).request;store.respondFriend(b.account,req.id,'accept');}
  function snapshot(){return JSON.stringify(['users','farms','farm_breeding','farm_butterflies','farm_pollen_trips','farm_receipts','homes'].map(table=>[table,db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]));}
  t.after(async()=>{await new Promise(done=>server.close(done));db.close();for(const s of stores)s.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {store,db,filename,user,request,patchFarm,friends,snapshot,live,now:()=>time,advance:ms=>time+=ms,reopen:open};
}

test('all 43 recovered farm products retain source order metadata and reconstructed economy is explicit',()=>{
  assert.equal(CROPS.length,43);assert.equal(new Set(CROPS.map(c=>c.id)).size,43);
  const ordered=[...CROPS].sort((a,b)=>a.artIndex-b.artIndex);
  assert.deepEqual(ordered.slice(0,7).map(c=>[c.id,c.name]),[['22000001','棉花'],['22000002','草莓'],['22000003','土豆'],['22000004','水稻'],['22000005','苹果'],['22000006','西红柿'],['22000007','小麦']]);
  assert.deepEqual(ordered.slice(-5).map(c=>c.id),['22000022','22000043','22000044','22000049','22000051']);
  assert.ok(ordered.every((c,i)=>c.artIndex===i&&c.source.kind==='farmProduct'&&c.source.seedSkuRecovered===false&&c.economyReconstructed===true));
  assert.equal(CROPS.find(c=>c.id==='22000044').researchOnly,true);
  assert.ok(SEED_RECIPES.every(r=>r.reconstructed&&CROPS.some(c=>c.id===r.inputId)&&CROPS.some(c=>c.id===r.resultId)));
});

test('actual care and produce sales award crystals once with server receipts; forged rewards cannot be submitted',async t=>{
  const x=await fixture(t),a=x.user();
  await x.request(a,{action:'buy',cropId:strawberry});await x.request(a,{action:'sow',plot:0,cropId:strawberry});
  let r=await x.request(a,{action:'water',plot:0});assert.equal(r.status,200);assert.equal(r.body.farm.magicCrystals,1);assert.match(r.body.receiptId,/^[0-9a-f-]{36}$/);
  const before=x.snapshot();r=await x.request(a,{action:'water',plot:0});assert.equal(r.status,409);assert.equal(r.body.code,'CARE_ALREADY_DONE');assert.equal(x.snapshot(),before);
  r=await x.request(a,{action:'sun',plot:0});assert.equal(r.body.farm.magicCrystals,2);x.advance(strawberryGrowth);
  r=await x.request(a,{action:'harvest',plot:0});assert.equal(r.body.harvest.quantity,9);assert.equal(r.body.farm.magicCrystals,2);
  r=await x.request(a,{action:'sell',cropId:strawberry,quantity:9});assert.equal(r.body.farm.magicCrystals,11);assert.equal(r.body.profile.coins,3002);
  assert.deepEqual(x.db.prepare('SELECT crystal_delta FROM farm_receipts ORDER BY rowid').all().map(row=>row.crystal_delta),[0,0,1,1,0,9]);
  for(const body of [{action:'summonButterfly',magicCrystals:900},{action:'breed',recipeId:'study-potato',receiptId:'client-award'},{action:'water',plot:0,owner:a.account}]){
    const snap=x.snapshot();assert.equal((await x.request(a,body)).status,400);assert.equal(x.snapshot(),snap);
  }
});

test('breeding consumes real stock, respects three bottles, server readiness and one collection across restart',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('另一位研究者');x.patchFarm(a,{magicCrystals:12,seeds:{[strawberry]:8}});
  const jobs=[];for(let i=0;i<3;i++){const r=await x.request(a,breed('study-potato'));assert.equal(r.status,200);jobs.push(r.body.breeding.id);assert.equal(r.body.farm.seeds[strawberry],6-i*2);assert.equal(r.body.farm.magicCrystals,9-i*3);}
  let snap=x.snapshot();assert.equal((await x.request(a,breed('study-potato'))).body.code,'BREEDING_CAPACITY');assert.equal(x.snapshot(),snap);
  assert.equal((await x.request(b,{action:'collectBreed',jobId:jobs[0]})).body.code,'BREEDING_NOT_FOUND');assert.equal(x.snapshot(),snap);
  assert.equal((await x.request(a,{action:'collectBreed',jobId:jobs[0]})).body.code,'BREEDING_NOT_READY');assert.equal(x.snapshot(),snap);
  x.advance(30000);x.patchFarm(a,{seeds:{[strawberry]:2,[potato]:9999}});snap=x.snapshot();assert.equal((await x.request(a,{action:'collectBreed',jobId:jobs[0]})).body.code,'SEED_CAPACITY');assert.equal(x.snapshot(),snap);
  x.patchFarm(a,{seeds:{[strawberry]:2,[potato]:9997}});let r=await x.request(a,{action:'collectBreed',jobId:jobs[0]});assert.equal(r.status,200);assert.equal(r.body.farm.seeds[potato],9999);assert.equal(r.body.farm.breeding.length,2);
  snap=x.snapshot();assert.equal((await x.request(a,{action:'collectBreed',jobId:jobs[0]})).body.code,'BREEDING_COLLECTED');assert.equal(x.snapshot(),snap);
  const reopened=x.reopen();assert.equal(reopened.getFarm(a.account).farm.breeding.length,2);assert.throws(()=>reopened.farmAction(a.account,{action:'collectBreed',jobId:jobs[0]}),{code:'BREEDING_COLLECTED'});
});

test('research failures leave crystals, seeds and jobs intact; researched car seeds cannot be bought',async t=>{
  const x=await fixture(t),a=x.user();x.patchFarm(a,{seeds:{[strawberry]:1},magicCrystals:10});
  for(const [body,code] of [[breed('study-potato'),'SEED_REQUIRED'],[breed('study-car'),'RESEARCH_LEVEL_REQUIRED'],[breed('unknown'),'RECIPE_NOT_FOUND'],[{action:'buy',cropId:'22000044'},'RESEARCH_ONLY']]){
    const snap=x.snapshot();assert.equal((await x.request(a,body)).body.code,code);assert.equal(x.snapshot(),snap);
  }
  x.patchFarm(a,{seeds:{[strawberry]:2},magicCrystals:2});const snap=x.snapshot();assert.equal((await x.request(a,breed('study-potato'))).body.code,'CRYSTALS_REQUIRED');assert.equal(x.snapshot(),snap);
});

test('only an owned summoned butterfly can visit an accepted friend and its real effects survive restart',async t=>{
  const x=await fixture(t),a=x.user('放飞者'),b=x.user('真实好友'),c=x.user('陌生盒子');atFarm(x,a);x.patchFarm(a,{magicCrystals:9});
  const first=(await x.request(a,{action:'summonButterfly'})).body,butterfly=first.butterfly.id;
  assert.equal(first.farm.magicCrystals,6);assert.equal(first.farm.butterflies[0].id,butterfly);
  await x.request(b,{action:'buy',cropId:strawberry});const planted=(await x.request(b,{action:'sow',plot:0,cropId:strawberry})).body.farm.plots[0];
  let snap=x.snapshot();assert.equal((await x.request(a,{action:'butterfly',owner:c.account,butterflyId:butterfly})).status,403);assert.equal(x.snapshot(),snap);
  const pending=x.store.requestFriend(a.account,b.account).request;
  snap=x.snapshot();assert.equal((await x.request(a,{action:'butterfly',owner:b.account,butterflyId:butterfly})).status,403);assert.equal(x.snapshot(),snap);
  x.store.respondFriend(b.account,pending.id,'accept');let r=await x.request(a,{action:'butterfly',owner:b.account,butterflyId:butterfly});assert.equal(r.status,200);
  assert.equal(r.body.farm.butterflies.length,0);assert.equal(r.body.targetFarm.owner.account,b.account);assert.equal(r.body.targetFarm.plots[0].readyAt,planted.readyAt-27000);
  assert.equal(r.body.targetFarm.visitors[0].sender.name,'放飞者');assert.equal(r.body.targetFarm.visitors[0].id,butterfly);
  snap=x.snapshot();assert.equal((await x.request(a,{action:'butterfly',owner:b.account,butterflyId:butterfly})).body.code,'BUTTERFLY_NOT_OWNED');assert.equal(x.snapshot(),snap);
  assert.equal((await x.request(a,undefined,'/api/farm?owner='+b.account)).body.viewerResources.butterflies.length,0);
  const reopened=x.reopen();assert.equal(reopened.getFarm(b.account).farm.visitors[0].id,butterfly);assert.equal(reopened.getFarm(b.account).farm.plots[0].readyAt,planted.readyAt-27000);
  x.advance(LIFE_RULES.butterflyDurationMs);assert.equal(reopened.getFarm(b.account).farm.visitors.length,0);
  const second=(await x.request(a,{action:'summonButterfly'})).body.butterfly.id;x.store.removeFriend(a.account,b.account);
  snap=x.snapshot();assert.equal((await x.request(a,{action:'butterfly',owner:b.account,butterflyId:second})).status,403);assert.equal(x.snapshot(),snap);assert.equal(x.store.getFarm(a.account).farm.butterflies[0].id,second);
});

test('summoning and daily butterfly release limits do not consume materials on rejection',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('蝴蝶好友');atFarm(x,a);x.friends(a,b);x.patchFarm(a,{magicCrystals:30});
  const c=x.user('第二家农场');x.friends(a,c);
  const visit=async(viewer,host)=>{
    const {status,body}=await x.request(viewer,undefined,'/api/farm?owner='+host.account);
    assert.equal(status,200);assert.equal(body.readOnly,true);
    assert.equal(body.farm.pollen,undefined);assert.equal(body.farm.releasesLeft,undefined);
    for(const key of ['pollen','stock','flights','wings'])assert.equal(body.viewerResources[key],undefined);
    return body.viewerResources;
  };
  const home=x.store.getFarm(a.account);
  assert.equal(home.farm.pollen.releasesLeft,5);assert.equal(home.viewerResources.releasesLeft,undefined);
  assert.equal((await visit(a,b)).releasesLeft,5);
  const owned=[];
  for(let i=0;i<6;i++){
    owned.push((await x.request(a,{action:'summonButterfly'})).body.butterfly.id);
    if(i<5){
      if(i===4)atFarm(x,a,b);
      const {status,body}=await x.request(a,{action:'butterfly',owner:b.account,butterflyId:owned[i]});
      assert.equal(status,200);
      assert.equal(body.viewerResources.releasesLeft,4-i);
      assert.equal(body.farm.pollen.releasesLeft,4-i);assert.equal(body.targetFarm.pollen,undefined);
      if(i===4)atFarm(x,a);
    }
  }

  let snap=x.snapshot();assert.equal((await x.request(a,{action:'butterfly',owner:b.account,butterflyId:owned[5]})).body.code,'BUTTERFLY_DAILY_LIMIT');assert.equal(x.snapshot(),snap);
  const empty=await visit(a,b);
  assert.equal(empty.releasesLeft,0);assert.equal(empty.butterflies[0].id,owned[5]);
  assert.equal((await visit(b,a)).releasesLeft,5);
  x.store.savePosition(a.account,{server:20});atFarm(x,a,c);
  assert.equal((await visit(a,c)).releasesLeft,0);
  // 这次从周三跨到周四。北京时间零点换周，放飞额度在早 8 点才更新。
  const reset=(Math.floor(x.now()/86400000)+1)*86400000;
  x.advance(reset-8*3600000-x.now());
  assert.equal((await visit(a,c)).releasesLeft,0);
  x.advance(reset-1-x.now());
  assert.equal((await visit(a,c)).releasesLeft,0);assert.equal(x.store.getFarm(a.account).farm.pollen.releasesLeft,0);
  x.advance(1);assert.equal((await visit(a,c)).releasesLeft,5);
  assert.equal(x.store.getFarm(a.account).farm.pollen.releasesLeft,5);
  atFarm(x,a);
  const next=await x.request(a,{action:'butterfly',owner:b.account,butterflyId:owned[5]});
  assert.equal(next.status,200);assert.equal(next.body.viewerResources.releasesLeft,4);
  x.patchFarm(a,{magicCrystals:2});snap=x.snapshot();assert.equal((await x.request(a,{action:'summonButterfly'})).body.code,'CRYSTALS_REQUIRED');assert.equal(x.snapshot(),snap);
  x.patchFarm(a,{magicCrystals:100,butterflies:Array.from({length:20},(_,i)=>({id:'fixture-owned-'+i,createdAt:x.now()}))});snap=x.snapshot();assert.equal((await x.request(a,{action:'summonButterfly'})).body.code,'BUTTERFLY_CAPACITY');assert.equal(x.snapshot(),snap);
});

test('leaking tap closure is persisted, rewards once per server interval and requires accepted friendship for visitors',async t=>{
  const x=await fixture(t),a=x.user('节水盒子'),b=x.user('好友主人');let r=await x.request(a,{action:'closeWater'});assert.equal(r.status,200);assert.equal(r.body.farm.tap.leaking,false);assert.equal(r.body.farm.magicCrystals,1);
  let snap=x.snapshot();assert.equal((await x.request(a,{action:'closeWater'})).body.code,'TAP_ALREADY_CLOSED');assert.equal(x.snapshot(),snap);
  x.advance(LIFE_RULES.tapLeakIntervalMs-1);snap=x.snapshot();assert.equal((await x.request(a,{action:'closeWater'})).body.code,'TAP_ALREADY_CLOSED');assert.equal(x.snapshot(),snap);
  x.advance(1);r=await x.request(a,{action:'closeWater'});assert.equal(r.body.farm.tap.totalClosed,2);assert.equal(r.body.farm.magicCrystals,2);
  snap=x.snapshot();assert.equal((await x.request(a,{action:'closeWater',owner:b.account})).status,403);assert.equal(x.snapshot(),snap);
  x.friends(a,b);r=await x.request(a,{action:'closeWater',owner:b.account});assert.equal(r.status,200);assert.equal(r.body.targetFarm.tap.leaking,false);assert.equal(r.body.targetFarm.owner.account,b.account);assert.equal(r.body.farm.magicCrystals,3);assert.equal(r.body.targetFarm.magicCrystals,0);
  assert.equal(x.reopen().getFarm(b.account).farm.tap.leaking,false);
  x.advance(LIFE_RULES.tapLeakIntervalMs);x.patchFarm(a,{magicCrystals:LIFE_RULES.maxCrystals});snap=x.snapshot();assert.equal((await x.request(a,{action:'closeWater',owner:b.account})).body.code,'CRYSTAL_CAPACITY');assert.equal(x.snapshot(),snap);assert.equal(x.store.getFarm(b.account).farm.tap.leaking,true);
});

test('mission hook receipts use the same SQLite transaction as farming and furniture purchases',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('事务好友');x.friends(a,b);x.patchFarm(a,{magicCrystals:20,seeds:{[strawberry]:6}});x.store.getFarm(b.account);
  const db=x.db,one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  db.exec('CREATE TABLE test_hook_receipts(id TEXT PRIMARY KEY,kind TEXT,payload TEXT) STRICT');
  let reject=true;
  const hook=(kind,profile,payload)=>{assert.match(payload.receiptId,/^[0-9a-f-]{36}$/);run('INSERT INTO test_hook_receipts VALUES(?,?,?)',payload.receiptId,kind,JSON.stringify(payload));profile.testHookCount=(profile.testHookCount||0)+1;if(reject)throw Error('injected mission write failure');};
  const life=createLifeStore({db,one,run,now:x.now,requireProfile:account=>JSON.parse(one('SELECT profile FROM users WHERE account=?',account).profile),
    persist:profile=>{profile.revision++;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(profile),profile.account);},
    transaction:fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}},
    resolveVisit:(...args)=>x.store.resolveVisit(...args),missionHooks:{farmAction:(...args)=>hook('farm',...args),homePurchased:(...args)=>hook('home',...args)}});
  for(const body of [breed('study-potato'),{action:'closeWater',owner:b.account}]){
    const snap=x.snapshot();assert.throws(()=>life.farmAction(a.account,body),/injected mission/);assert.equal(x.snapshot(),snap);assert.equal(one('SELECT count(*) AS n FROM test_hook_receipts').n,0);
  }
  let snap=x.snapshot();assert.throws(()=>life.homeAction(a.account,{action:'buy',itemId:stool,quantity:2}),/injected mission/);assert.equal(x.snapshot(),snap);assert.equal(one('SELECT count(*) AS n FROM test_hook_receipts').n,0);
  reject=false;const farm=life.farmAction(a.account,breed('study-potato')),home=life.homeAction(a.account,{action:'buy',itemId:stool,quantity:2});
  assert.notEqual(farm.receiptId,home.receiptId);assert.equal(one('SELECT count(*) AS n FROM test_hook_receipts').n,2);assert.equal(x.store.getProfile(a.account).testHookCount,2);assert.equal(farm.breeding.coinFee,10);assert.equal(x.store.getProfile(a.account).coins,2790);assert.equal(x.store.getFarm(a.account).farm.seeds[strawberry],4);
  const payloads=db.prepare('SELECT kind,payload FROM test_hook_receipts ORDER BY rowid').all().map(row=>[row.kind,JSON.parse(row.payload)]);
  assert.equal(payloads[0][1].action,'breed');assert.equal(payloads[0][1].cropId,potato);assert.equal(payloads[1][1].itemId,stool);assert.equal(payloads[1][1].quantity,2);
});

function atFarm(x,u,host=u){
  x.store.savePosition(u.account,{scene:'farm',x:459,y:382,visitOwner:u===host?'':host.account});
  x.live.set(u.account,{...u.context,owner:host.account,scene:'farm',server:x.store.getProfile(u.account).server});
}
test('八种蝴蝶沿用相同召唤价格，八月四种在外采粉时只减速一次，访客不见库存，收粉重试只记一次',async t=>{
  const x=await fixture(t),a=x.user('小闪'),b=x.user('小花'),c=x.user('第三家');
  for(const u of [a,b,c])atFarm(x,u);
  x.friends(a,b);x.friends(a,c);x.patchFarm(a,{magicCrystals:12});
  const catalog=lifeCatalog().pollen;
  assert.deepEqual(catalog.kinds.map(k=>k.name),['珍蝶','环蝶','斑蝶','闪蝶','灰蝶','粉蝶','绢蝶','凤蝶']);
  assert.deepEqual(catalog.colours.map(c=>c.name),['白色花粉','红色花粉','紫色花粉','三色花粉','五色花粉','七色花粉']);
  const before=x.snapshot();
  for(const kind of ['unknown',null,{},'__proto__'])assert.equal((await x.request(a,{action:'summonButterfly',kind})).status,400);
  assert.equal(x.snapshot(),before);
  const ids=[];
  for(const [i,k] of catalog.kinds.slice(0,4).entries()){
    const summon=(await x.request(a,{action:'summonButterfly',kind:k.id})).body;
    assert.equal(summon.farm.magicCrystals,12-(i+1)*3);assert.equal(summon.butterfly.kind,k.id);
    const id=summon.butterfly.id;ids.push(id);
    const result=await x.request(a,{action:'butterfly',butterflyId:id,owner:b.account});
    assert.equal(result.status,200);assert.equal(result.body.targetFarm.pollen,undefined);
    assert.equal(result.body.farm.pollen.releasesLeft,4-i);
    assert.equal(result.body.farm.pollen.flights.length,i+1);
    const trip=result.body.farm.pollen.flights.find(v=>v.id===id);
    assert.equal(trip.ready,false);assert.equal(trip.kind,k.id);
    assert.equal(trip.bonus,undefined);assert.equal(trip.recipient,undefined);
  }
  const other=await x.request(b,undefined,'/api/farm?owner='+a.account);
  assert.equal(other.body.farm.pollen,undefined);
  assert.equal(other.body.viewerResources.releasesLeft,5);
  assert.equal(x.store.getFarm(a.account,b.account).viewerResources.releasesLeft,1);
  const butterflyId=ids[0],slow={action:'slowButterfly',butterflyId},collect={action:'collectPollen',butterflyId};
  assert.equal((await x.request(a,slow)).body.code,'BUTTERFLY_LEFT');
  assert.equal((await x.request(c,slow)).body.code,'BUTTERFLY_LEFT');
  assert.equal((await x.request(a,collect)).body.code,'POLLEN_PENDING');
  assert.equal((await x.request(b,{...slow,owner:a.account})).body.code,'UNKNOWN_FIELD');
  assert.equal((await x.request(b,slow)).body.slowed.reduced,true);
  assert.equal(x.store.getFarm(a.account,b.account).viewerResources.releasesLeft,1);
  assert.equal((await x.request(b,slow)).body.code,'BUTTERFLY_SLOWED');
  const db=x.db;
  const fix=db.prepare('UPDATE farm_pollen_trips SET bonus=? WHERE id=?');
  for(const [index,id] of ids.entries())fix.run([null,'three','five','seven'][index],id);
  x.advance(LIFE_RULES.butterflyDurationMs);
  assert.equal((await x.request(b,{action:'slowButterfly',butterflyId:ids[1]})).body.code,'BUTTERFLY_LEFT');
  assert.equal((await x.request(b,collect)).body.code,'POLLEN_TRIP');
  assert.equal((await x.request(a,{...collect,gains:{red:500}})).body.code,'UNKNOWN_FIELD');
  assert.equal(x.store.getFarm(b.account).farm.visitors.length,0);
  assert.equal(x.store.getFarm(a.account).farm.pollen.flights.every(v=>v.ready),true);
  assert.equal(x.store.getFarm(a.account,b.account).viewerResources.releasesLeft,1);
  x.store.removeFriend(a.account,b.account);
  const both=await Promise.all([x.request(a,collect),x.request(a,collect)]);
  assert.ok(both.every(r=>r.status===200&&r.body.farm.pollen.stock.red===1));
  assert.equal(both[0].body.receiptId,both[1].body.receiptId);
  assert.deepEqual(both.map(r=>r.body.replayed).sort(),[false,true]);
  const next=x.reopen();
  for(const id of ids.slice(1))next.farmAction(a.account,{action:'collectPollen',butterflyId:id});
  const completed=x.store.getFarm(a.account).farm.pollen;
  assert.equal(completed.flights.length,0);
  assert.deepEqual(completed.stock,{white:0,red:3,purple:4,three:1,five:1,seven:1});
  assert.equal(next.farmAction(a.account,collect).receiptId,both[0].body.receiptId);
  assert.equal(db.prepare("SELECT count(*) AS n FROM farm_receipts WHERE action='collectPollen'").get().n,4);
});
test('旧蝴蝶可放养，旧飞行不补发，花粉瓶满不吞记录，离开自家不能收取或赶蝶',async t=>{
  const x=await fixture(t),a=x.user('小叶'),b=x.user('小草');x.friends(a,b);
  x.patchFarm(a,{butterflies:[{id:'old',createdAt:1}],pollen:{seven:9999}});
  x.db.prepare('INSERT INTO farm_butterflies VALUES(?,?,?,?,?)').run('past',a.account,b.account,x.now(),x.now()+1000);
  const r=x.store.farmAction(a.account,{action:'butterfly',owner:b.account,butterflyId:'old'});
  assert.equal(r.visit.kind,'pearl');assert.equal(r.farm.pollen.flights.length,1);
  assert.equal(r.targetFarm.visitors.length,2);
  assert.throws(()=>x.store.farmAction(b.account,{action:'slowButterfly',butterflyId:'old'}),{code:'POLLEN_OWNER'});
  x.db.prepare("UPDATE farm_pollen_trips SET bonus='seven' WHERE id='old'").run();
  x.advance(300000);const cmd={action:'collectPollen',butterflyId:'old'};
  assert.throws(()=>x.store.farmAction(a.account,cmd),{code:'POLLEN_OWNER'});
  atFarm(x,a);const old=x.snapshot();
  assert.throws(()=>x.store.farmAction(a.account,cmd),{code:'POLLEN_FULL'});assert.equal(x.snapshot(),old);
  x.patchFarm(a,{pollen:{seven:9998}});
  assert.throws(()=>x.store.farmAction(a.account,{...cmd,butterflyId:'past'}),{code:'POLLEN_TRIP'});
  const ok=x.store.farmAction(a.account,cmd);assert.equal(ok.farm.pollen.stock.seven,9999);
  assert.equal(ok.farm.pollen.stock.red,2);
});

test('五种花粉对应五种可种植的旧作物，保留原八份报价；缺花粉或种子时不消耗其他材料',async t=>{
  const x=await fixture(t),u=x.user('小布丁');atFarm(x,u);
  const {recipes,seeds,pollen}=lifeCatalog(),extra=recipes.filter(r=>r.pollen);
  assert.equal(recipes.length,13);
  assert.deepEqual(recipes.slice(0,8).map(r=>r.quoteHash.slice(0,8)),['2744faa5','70e7b975','86751957','3d0ee662','81591e59','4e046361','aa5dfa1d','54b548c1']);
  assert.deepEqual(extra.map(r=>r.pollen),['red','purple','three','five','seven']);
  assert.deepEqual(pollen.colours.map(c=>c.id),['white',...extra.map(r=>r.pollen)]);
  assert.deepEqual(extra.map(r=>seeds.find(c=>c.id===r.resultId).name),['果冻布丁','月半弯','萌萌猫','蓬蓬莲','兔耳草']);
  const {farmRecipeQuotes}=await import('../server/farm-balance-catalog.mjs');
  for(const row of extra){
    assert.equal(row.reconstructed,true);
    for(const change of [{pollen:'other'},{pollenQuantity:2}])
      assert.notEqual(farmRecipeQuotes([{...row,...change}],seeds)[0].quoteHash,row.quoteHash);
    const order={...breed(row.id),confirmPollen:row.pollen};
    const input={[row.inputId]:1},dust={[row.pollen]:1};
    x.patchFarm(u,{xp:1800,magicCrystals:1,seeds:input,pollen:{}});
    for(const [patch,code] of [[{},'POLLEN_REQUIRED'],[{pollen:dust,magicCrystals:0},'CRYSTALS_REQUIRED'],
      [{magicCrystals:1,seeds:{}},'SEED_REQUIRED'],[{seeds:{...input,[row.resultId]:9999}},'SEED_CAPACITY']]){
      x.patchFarm(u,patch);const before=x.snapshot();
      assert.equal((await x.request(u,order)).body.code,code);assert.equal(x.snapshot(),before);
    }
    x.patchFarm(u,{seeds:input});
    const snapshot=x.snapshot();
    for(const unconfirmed of [breed(row.id),{...order,confirmPollen:'wrong'}]){
      assert.equal((await x.request(u,unconfirmed)).body.code,'POLLEN_CONFIRM_REQUIRED');
      assert.equal(x.snapshot(),snapshot);
    }
    const before=x.store.getProfile(u.account).coins;
    const r=await x.request(u,order);assert.equal(r.status,200,r.body.message);
    const {breeding:job,farm,profile}=r.body;
    assert.equal(farm.pollen.stock[row.pollen],0);assert.equal(farm.magicCrystals,0);
    assert.equal(profile.coins,before-row.coinFee);assert.equal(farm.seeds[row.inputId]??0,0);
    assert.equal(job.pollen,row.pollen);assert.equal(job.pollenQuantity,1);
    const taken=x.snapshot(),again=await x.request(u,order);
    assert.equal(again.body.replayed,true);assert.deepEqual(again.body.breeding,job);assert.equal(x.snapshot(),taken);
    x.advance(row.durationMs);const collected=await x.request(u,{action:'collectBreed',jobId:job.id});
    assert.equal(collected.body.farm.seeds[row.resultId],1);
    const plant=await x.request(u,{action:'sow',plot:extra.indexOf(row)%4,cropId:row.resultId});
    assert.equal(plant.status,200,plant.body.message);assert.equal(plant.body.farm.plots[extra.indexOf(row)%4].cropId,row.resultId);
    x.advance(700000);assert.equal((await x.request(u,{action:'harvest',plot:extra.indexOf(row)%4})).status,200);
  }
});

test('好友农场到场才有友谊礼包，刷新及重入不重领，不从房主扣水晶',async t=>{
  const x=await fixture(t),a=x.user('来访'),b=x.user('房主'),c=x.user('同学');
  const day=Math.floor(x.now()/86400000),gift={action:'friendGift',owner:b.account,day};
  atFarm(x,a);atFarm(x,b);x.friends(a,b);x.friends(a,c);
  const view=async()=> (await x.request(a,undefined,'/api/farm?owner='+b.account)).body;
  x.patchFarm(a,{magicCrystals:4});x.patchFarm(b,{magicCrystals:10});
  assert.equal((await view()).farm.friendGift,undefined);
  assert.equal((await x.request(a,gift)).body.code,'FARM_VISIT_REQUIRED');
  assert.equal((await x.request(a,{...gift,owner:a.account})).body.code,'FARM_VISIT_REQUIRED');
  atFarm(x,a,b);const state=await view();
  assert.equal(state.readOnly,true);assert.equal(state.farm.friendGift.available,true);
  assert.equal(state.farm.friendGift.remaining,10);assert.equal(state.farm.friendGift.day,day);
  assert.equal((await view()).viewerResources.magicCrystals,4);
  const ownerRow=()=>x.db.prepare('SELECT * FROM farms WHERE account=?').get(b.account),before=ownerRow();
  assert.equal((await x.request(a,{...gift,owner:c.account})).body.code,'FARM_VISIT_REQUIRED');
  assert.equal((await x.request(a,{...gift,crystals:10})).status,400);
  const both=await Promise.all([x.request(a,gift),x.request(a,gift)]);
  assert.deepEqual(both.map(r=>r.status).sort(),[200,409]);
  const paid=both.find(r=>r.status===200).body;
  assert.equal(paid.targetFarm.friendGift.claimed,true);assert.equal(paid.targetFarm.friendGift.available,false);
  assert.equal(paid.targetFarm.friendGift.remaining,9);assert.equal(paid.farm.magicCrystals,4);
  const items={'free-speed':1,'free-food':1};
  assert.equal(paid.farm.xp,10);assert.equal(paid.farm.level,2);
  assert.deepEqual(paid.farm.supplies.stock,items);
  assert.deepEqual(paid.friendGift,{owner:b.account,day,xp:10,before:0,after:10,stock:items,items});
  assert.equal(paid.targetFarm.supplies.stock,undefined);
  assert.equal(paid.viewerResources.magicCrystals,4);assert.equal(paid.targetFarm.magicCrystals,10);
  assert.deepEqual(ownerRow(),before);assert.equal(paid.farm.friendGift,undefined);
  assert.equal(x.db.prepare("SELECT count(*) n FROM farm_receipts WHERE actor=? AND owner=? AND action='friendGift' AND crystal_delta=0").get(a.account,b.account).n,1);
  atFarm(x,a);atFarm(x,a,b);const other=x.reopen();
  assert.throws(()=>other.farmAction(a.account,gift,a.context),{code:'FARM_GIFT_CLAIMED'});
  x.advance(state.farm.friendGift.resetAt-x.now());
  assert.equal((await view()).farm.friendGift.available,true);
  assert.equal((await x.request(a,gift)).body.code,'FARM_GIFT_DAY');
  const next=(await x.request(a,{...gift,day:day+1})).body;
  assert.equal(next.viewerResources.magicCrystals,4);assert.equal(next.farm.xp,20);
  assert.deepEqual(next.farm.supplies.stock,{'free-speed':2,'free-food':2});
  x.store.removeFriend(a.account,b.account);
  assert.equal((await x.request(a,{...gift,day:day+1})).body.code,'VISIT_FORBIDDEN');
});
test('友谊礼包每日最多十位好友，农具任一满仓或写入失败不吞次数',async t=>{
  const x=await fixture(t),a=x.user('走街串巷'),day=Math.floor(x.now()/86400000);
  const guests=Array.from({length:11},(_,i)=>x.user('好友'+'甲乙丙丁戊己庚辛壬癸子'[i]));for(const who of guests)x.friends(a,who);
  const visit=who=>({action:'friendGift',owner:who.account,day});
  const who=guests[0];atFarm(x,a,who);
  const claim=host=>x.store.farmAction(a.account,visit(host),a.context);
  for(const id of ['free-food','free-speed']){
    x.patchFarm(a,{supplies:{stock:{[id]:9999},leases:{},selected:null,claimed:false}});
    assert.equal(x.store.getFarm(a.account,who.account).farm.friendGift.full,true);
    const full=x.snapshot();assert.throws(()=>claim(who),{code:'FARM_SUPPLY_CAPACITY'});
    assert.equal(x.snapshot(),full);
  }
  x.patchFarm(a,{supplies:{stock:{},leases:{},selected:null,claimed:true},magicCrystals:LIFE_RULES.maxCrystals,xp:999999991});
  const cap=x.snapshot();assert.throws(()=>claim(who),{code:'FARM_XP_LIMIT'});assert.equal(x.snapshot(),cap);
  x.patchFarm(a,{xp:0});
  x.db.exec("CREATE TRIGGER stop_gift BEFORE UPDATE ON farms BEGIN SELECT RAISE(ABORT,'halt gift'); END");
  const rollback=x.snapshot();assert.throws(()=>claim(who),/halt gift/);
  assert.equal(rollback,x.snapshot());x.db.exec('DROP TRIGGER stop_gift');
  for(const [i,host] of guests.entries()){
    atFarm(x,a,host);
    if(i===10){
      assert.equal(x.store.getFarm(a.account,host.account).farm.friendGift.available,false);
      assert.throws(()=>claim(host),{code:'FARM_GIFT_LIMIT'});
    }else assert.equal(claim(host).targetFarm.friendGift.remaining,9-i);
  }
  const paid=x.store.getFarm(a.account).farm;
  assert.equal(paid.magicCrystals,LIFE_RULES.maxCrystals);assert.equal(paid.xp,100);
  assert.deepEqual(paid.supplies.stock,{'free-speed':10,'free-food':10});assert.equal(paid.supplies.claimed,true);
});

test('预读、不同站台、会话或访问房间不领礼包；旧回执当日占用同一名额',async t=>{
  const x=await fixture(t),a=x.user('小农夫'),b=x.user('草莓园'),c=x.user('花园');
  x.friends(a,b);x.friends(a,c);atFarm(x,a,b);
  const day=Math.floor(x.now()/86400000),gift={action:'friendGift',owner:b.account,day},live=x.live.get(a.account);
  for(const change of [{server:2},{sessionId:'wrong'},{scene:'home'},{owner:c.account},{teamId:2},null]){
    x.live.set(a.account,change&&{...live,...change});
    const before=x.snapshot();assert.equal((await x.request(a,gift)).body.code,'FARM_VISIT_ROOM');assert.equal(x.snapshot(),before);
  }
  x.live.set(a.account,live);
  for(const extra of [{xp:100},{items:{'free-food':20}},{stock:{}},{server:1}]){
    assert.equal((await x.request(a,{...gift,...extra})).status,400);
  }
  x.patchFarm(a,{magicCrystals:1});
  x.db.prepare('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)').run(randomUUID(),a.account,b.account,'friendGift',1,
    JSON.stringify({friendGift:{owner:b.account,day,crystals:1}}),x.now());
  assert.equal((await x.request(a,gift)).body.code,'FARM_GIFT_CLAIMED');
  atFarm(x,a,c);const view=x.store.getFarm(a.account,c.account);
  assert.equal(view.farm.friendGift.remaining,9);assert.equal(x.store.getFarm(a.account).farm.xp,0);
  const paid=(await x.request(a,{...gift,owner:c.account})).body;
  assert.equal(paid.targetFarm.friendGift.remaining,8);assert.equal(paid.farm.xp,10);assert.equal(paid.farm.magicCrystals,1);
});

test('早期四种蝶从召唤到收粉，主人驱赶仅得一次经验，采集和多色奖励独立',async t=>{
  const x=await fixture(t),a=x.user('蝴蝶家'),b=x.user('果园家');
  atFarm(x,a);atFarm(x,b);x.friends(a,b);
  x.patchFarm(a,{magicCrystals:12,xp:0});x.patchFarm(b,{xp:9});
  const kinds=['blue','pieris','apollo','swallowtail'],ids=[];
  for(const kind of kinds){
    const {butterfly}=x.store.farmAction(a.account,{action:'summonButterfly',kind});
    const r=x.store.farmAction(a.account,{action:'butterfly',owner:b.account,butterflyId:butterfly.id});
    assert.equal(r.visit.kind,kind);ids.push(butterfly.id);
  }
  assert.equal(x.store.getFarm(a.account).farm.magicCrystals,0);
  const slow={action:'slowButterfly',butterflyId:ids[3]};
  const before=x.snapshot();
  assert.equal((await x.request(b,{...slow,xp:50})).status,400);assert.equal(before,x.snapshot());
  x.db.exec("CREATE TRIGGER refuse_slow BEFORE UPDATE ON farms BEGIN SELECT RAISE(ABORT,'interrupted'); END");
  assert.throws(()=>x.store.farmAction(b.account,slow),/interrupted/);assert.equal(before,x.snapshot());
  x.db.exec('DROP TRIGGER refuse_slow');
  const both=await Promise.all([x.request(b,slow),x.request(b,slow)]);
  assert.deepEqual(both.map(r=>r.status).sort(),[200,409]);
  const done=both.find(r=>r.status===200).body;
  assert.deepEqual(done.slowed,{id:ids[3],kind:'swallowtail',reduced:true,xp:1,before:9,after:10});
  assert.equal(done.farm.level,2);assert.equal(x.store.getFarm(a.account).farm.xp,0);
  for(const [i,id]of ids.entries())x.db.prepare('UPDATE farm_pollen_trips SET bonus=? WHERE id=?').run([null,'three','five','seven'][i],id);
  x.advance(LIFE_RULES.butterflyDurationMs);
  const db=x.reopen();
  for(const [i,id]of ids.entries()){
    const body={action:'collectPollen',butterflyId:id};
    const r=db.farmAction(a.account,body);assert.equal(r.pollenHarvest.kind,kinds[i]);
    assert.equal(r.pollenHarvest.gains.white,i===3?1:2);
    assert.equal(db.farmAction(a.account,body).replayed,true);
  }
  assert.deepEqual(db.getFarm(a.account).farm.pollen.stock,{white:7,red:0,purple:0,three:1,five:1,seven:1});
  assert.equal(db.getFarm(b.account).farm.xp,10);
  assert.throws(()=>db.farmAction(b.account,slow),{code:'BUTTERFLY_LEFT'});
});

function starFarm(x,u){
  atFarm(x,u);
  x.store.savePosition(u.account,{scene:'farm',server:1,visitOwner:u.account});
  x.live.get(u.account).server=1;
  x.patchFarm(u,{produce:{22000016:3},seeds:{22000016:20},xp:110,magicCrystals:4,pollen:{white:2,red:3}});
}
const starStart=()=>({action:'startStarStudy',studyVersion:1,requestId:randomUUID()});
const starClaim=(studyId,round=0)=>({action:'exchangeStarSeeds',studyId,round,studyVersion:1,requestId:randomUUID()});

test('满天星按收获物研发，真实会话与自家农场双重核对，未满 30 分钟不能领，重开可领六颗并播种',async t=>{
  const x=await fixture(t),a=x.user('星星'),b=x.user('访客'),begin=starStart();x.friends(a,b);starFarm(x,a);
  const before=x.store.getFarm(a.account);
  assert.equal(before.farm.starStudy.phase,'idle');
  assert.equal(x.store.getFarm(b.account,a.account).farm.starStudy,undefined);
  const actor=x.live.get(a.account);
  for(const changed of [{owner:b.account},{sessionId:'lost'},{server:2},{scene:'home'},{teamId:'x'}]){
    x.live.set(a.account,{...actor,...changed});
    const snap=x.snapshot();assert.equal((await x.request(a,begin)).body.code,'STAR_STUDY_ROOM');assert.equal(x.snapshot(),snap);
  }
  x.live.set(a.account,actor);
  const first=await x.request(a,begin);assert.equal(first.status,200,JSON.stringify(first.body.code));
  const {receiptId:id,starReceipt:receipt,farm,profile}=first.body,claim=starClaim(id);
  assert.equal(receipt.id,id);assert.equal(farm.starStudy.phase,'research');
  assert.equal(farm.starStudy.readyAt,x.now()+1800000);assert.equal(farm.produce[22000016],2);
  assert.equal(farm.seeds[22000016],20);assert.equal(farm.magicCrystals,3);assert.equal(profile.coins,before.profile.coins-10);
  assert.equal(farm.breeding.length,0);
  let snap=x.snapshot();assert.equal((await x.request(a,begin)).body.replayed,true);
  assert.equal((await x.request(a,starStart())).body.code,'STAR_STUDY_STARTED');
  assert.equal((await x.request(a,{...claim,requestId:begin.requestId})).body.code,'STAR_STUDY_CONFLICT');
  assert.equal(x.snapshot(),snap);
  x.advance(1799999);assert.equal((await x.request(a,claim)).body.code,'STAR_STUDY_EARLY');
  assert.equal(x.snapshot(),snap);
  const second=x.reopen();x.advance(1);
  assert.equal(second.getFarm(a.account).farm.starStudy.phase,'ready');
  const parallel=await Promise.all([x.request(a,claim),x.request(a,claim)]);
  assert.deepEqual(parallel.map(r=>r.body.replayed).sort(),[false,true]);
  assert.equal(parallel[0].body.receiptId,parallel[1].body.receiptId);
  const r=parallel[0].body;assert.equal(r.starReceipt.seeds,6);assert.equal(r.farm.seeds[22000026],6);
  assert.equal(r.farm.pollen.stock.white,1);assert.equal(r.farm.pollen.stock.red,3);
  const shot=x.snapshot();
  assert.equal((await x.request(a,starClaim(id))).body.code,'STAR_STUDY_CHANGED');
  assert.equal((await x.request(a,{...claim,round:1})).body.code,'STAR_STUDY_CONFLICT');
  assert.equal((await x.request(a,starClaim(randomUUID(),1))).body.code,'STAR_STUDY_CHANGED');
  assert.equal(x.snapshot(),shot);
  const next=second.farmAction(a.account,starClaim(id,1),a.context);
  assert.equal(next.farm.seeds[22000026],12);assert.equal(next.farm.starStudy.exchanged,2);
  assert.equal((await x.request(a,starClaim(id,2))).body.code,'POLLEN_REQUIRED');
  const sown=second.farmAction(a.account,{action:'sow',plot:0,cropId:'22000026'},a.context);
  assert.equal(sown.farm.seeds[22000026],11);
  const retry=second.farmAction(a.account,claim,a.context);
  assert.equal(retry.farm.seeds[22000026],11);assert.equal(retry.replayed,true);
  assert.equal(retry.starReceipt.total,6);assert.equal(retry.farm.pollen.stock.white,0);
});

test('满天星不收点子草种子，缺料、报价不符、满仓和落盘失败都不扣款或扣粉',async t=>{
  const x=await fixture(t),a=x.user(),start=starStart();starFarm(x,a);
  const fail=async(body,code)=>{
    const snap=x.snapshot(),r=await x.request(a,body);
    if(code)assert.equal(r.body.code,code);else assert.equal(r.status,400);
    assert.equal(x.snapshot(),snap);
  };
  for(const extra of [{coins:0},{round:0},{studyId:randomUUID()},{requestId:'fake'}])await fail({...start,...extra});
  await fail({...start,studyVersion:9},'STAR_STUDY_VERSION');
  x.patchFarm(a,{produce:{}});await fail(start,'STAR_PRODUCE_REQUIRED');
  x.patchFarm(a,{produce:{22000016:1},magicCrystals:0});await fail(start,'CRYSTALS_REQUIRED');
  x.patchFarm(a,{magicCrystals:1});
  const wallet=n=>x.db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(n,a.account);
  wallet(9);await fail(start,'INSUFFICIENT_FUNDS');wallet(10);
  function rollback(body){
    x.db.exec("CREATE TRIGGER fail_star BEFORE UPDATE ON farms BEGIN SELECT RAISE(ABORT,'save interrupted'); END");
    const snap=x.snapshot();assert.throws(()=>x.store.farmAction(a.account,body,a.context),/save interrupted/);
    assert.equal(snap,x.snapshot());x.db.exec('DROP TRIGGER fail_star');
  }
  rollback(start);
  const ok=x.store.farmAction(a.account,start,a.context);assert.equal(ok.profile.coins,0);
  const claim=starClaim(ok.receiptId);x.advance(1800000);
  x.patchFarm(a,{seeds:{22000026:LIFE_RULES.maxCropInventory-5}});
  await fail(claim,'SEED_CAPACITY');await fail({...claim,round:-1});await fail({...claim,seeds:70});
  x.patchFarm(a,{seeds:{22000026:LIFE_RULES.maxCropInventory-6}});
  rollback(claim);assert.equal((await x.request(a,claim)).body.farm.seeds[22000026],LIFE_RULES.maxCropInventory);
});

test('蝶位按农场等级逐个开放，满位拒绝召唤，重发已放飞的召唤单不生成第二只',async t=>{
  const x=await fixture(t),a=x.user('小彩蝶'),b=x.user('花田');x.friends(a,b);starFarm(x,a);
  x.patchFarm(a,{xp:0,magicCrystals:30});
  const ask=(kind='ring')=>({action:'summonButterfly',kind,requestId:randomUUID()});
  const cmd=ask();
  const check=(xp,n)=>{
    x.patchFarm(a,{xp});
    const h=x.store.getFarm(a.account).farm.pollen.house;
    assert.equal(h.capacity,n);assert.deepEqual(h.levels,[1,3,5,7]);assert.equal(h.overflow,0);
  };
  check(0,1);
  const replies=await Promise.all([x.request(a,cmd),x.request(a,cmd)]);
  assert.deepEqual(replies.map(r=>r.body.replayed).sort(),[false,true]);
  const first=replies[0].body;assert.equal(first.butterfly.id,replies[1].body.butterfly.id);
  assert.equal(first.cost,3);assert.equal(first.farm.magicCrystals,27);
  const snap=x.snapshot();
  assert.equal((await x.request(a,ask())).body.code,'BUTTERFLY_CAPACITY');
  assert.equal((await x.request(a,{...cmd,kind:'tiger'})).body.code,'BUTTERFLY_CONFLICT');
  assert.equal((await x.request(a,{...cmd,requestId:'x'})).status,400);
  assert.equal((await x.request(a,{...cmd,capacity:20})).status,400);
  assert.throws(()=>x.store.farmAction(a.account,ask(),{sessionId:'old'}),{code:'BUTTERFLY_ROOM'});
  assert.equal(x.snapshot(),snap);
  for(const [i,xp] of [30,100,240].entries()){
    check(xp-1,i+1);check(xp,i+2);
    const row=(await x.request(a,ask('apollo'))).body;
    assert.equal(row.farm.butterflies.length,i+2);assert.equal((await x.request(a,ask())).body.code,'BUTTERFLY_CAPACITY');
  }
  const db=x.reopen();
  db.farmAction(a.account,{action:'butterfly',owner:b.account,butterflyId:first.butterfly.id});
  const retry=db.farmAction(a.account,cmd,a.context);
  assert.equal(retry.replayed,true);assert.equal(retry.receiptId,first.receiptId);
  assert.equal(retry.farm.butterflies.length,3);assert.equal(retry.farm.magicCrystals,18);
  const next=db.farmAction(a.account,ask('blue'),a.context);
  assert.equal(next.farm.pollen.releasesLeft,4);assert.equal(next.farm.butterflies.length,4);
  assert.equal(db.getFarm(b.account,a.account).farm.pollen,undefined);
  atFarm(x,a,b);assert.equal((await x.request(a,ask())).body.code,'POLLEN_OWNER');
});

test('旧存档二十只超额蝴蝶不截断，未标种类的蝶可逐只放飞，返回重读只减少已放飞的一只',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('旧花园');atFarm(x,a);x.friends(a,b);
  const old=Array.from({length:20},(_,i)=>({id:'legacy-'+i,createdAt:x.now()}));
  x.patchFarm(a,{xp:0,butterflies:old,magicCrystals:24});
  const db=x.reopen(),view=()=>db.getFarm(a.account).farm;
  assert.equal(view().pollen.house.overflow,19);assert.equal(view().butterflies.length,20);
  assert.throws(()=>db.farmAction(a.account,{action:'summonButterfly'}),{code:'BUTTERFLY_CAPACITY'});
  const r=db.farmAction(a.account,{action:'butterfly',butterflyId:old[19].id,owner:b.account});
  assert.equal(r.visit.kind,'pearl');assert.equal(r.farm.magicCrystals,24);
  assert.equal(r.farm.pollen.house.overflow,18);assert.deepEqual(x.store.getFarm(a.account).farm.butterflies,old.slice(0,19));
});

const slotOrder=slot=>({action:'openButterflySlot',slot,unitPrice:1,currency:'crystals',requestId:randomUUID()});
function slotBuyer(x){
  const u=x.user('开位小蝶');starFarm(x,u);x.patchFarm(u,{xp:0});
  const pay=(n=2)=>x.store.exchangeBoxCrystals(u.account,{requestId:randomUUID(),quantity:n,coinsPerCrystal:1000});
  const wallet=()=>x.store.getBoxCrystals(u.account).boxCrystals;
  const snapshot=()=>JSON.stringify([x.snapshot(),...['box_crystal_wallets','box_crystal_shop_receipts','mall_point_awards']
    .map(t=>x.db.prepare('SELECT * FROM '+t).all())]);
  return {u,pay,wallet,snapshot};
}
test('快速开蝶位只用盒晶，双窗口并发只能买一次，与升级取较高位且不重复计数',async t=>{
  const x=await fixture(t),{u,pay,wallet,snapshot}=slotBuyer(x),cmd=slotOrder(2);
  const free=snapshot();assert.equal((await x.request(u,cmd)).body.code,'BOX_CRYSTAL_INSUFFICIENT');assert.equal(snapshot(),free);
  pay();
  const both=await Promise.all([x.request(u,cmd),x.request(u,cmd),x.request(u,slotOrder(2))]);
  assert.equal(both.filter(r=>r.body.replayed===false).length,1);
  assert.equal(both.filter(r=>r.body.code==='BUTTERFLY_SLOT_OPEN').length,1);
  const r=both.find(r=>r.body.replayed===false).body;
  assert.equal(r.farm.pollen.house.capacity,2);assert.equal(r.farm.pollen.house.fastSlot,2);
  assert.equal(r.slotUnlock.level,3);assert.equal(r.slotUnlock.walletReceipt.balanceAfter,1);
  assert.equal(r.slotUnlock.walletReceipt.balanceBefore,2);assert.equal(r.farm.magicCrystals,4);
  assert.equal(wallet().balance,1);assert.equal(wallet().mallPoints,0);
  x.patchFarm(u,{xp:30});const db=x.reopen();
  assert.equal(db.getFarm(u.account).farm.pollen.house.capacity,2);
  const retry=db.farmAction(u.account,cmd,u.context);
  assert.equal(retry.replayed,true);assert.equal(retry.receiptId,r.receiptId);
  const old=snapshot();
  assert.throws(()=>db.farmAction(u.account,{...cmd,slot:3},u.context),{code:'BUTTERFLY_SLOT_CONFLICT'});
  assert.throws(()=>db.exchangeBoxCrystals(u.account,{requestId:cmd.requestId,quantity:1,coinsPerCrystal:1000}),{code:'BOX_CRYSTAL_REQUEST_REUSED'});
  assert.equal(snapshot(),old);
  const quote=slotOrder(3);
  x.patchFarm(u,{xp:100});
  assert.equal((await x.request(u,quote)).body.code,'BUTTERFLY_SLOT_OPEN');assert.equal(wallet().balance,1);
  const last=db.farmAction(u.account,slotOrder(4),u.context);
  assert.equal(last.farm.pollen.house.capacity,4);assert.equal(wallet().balance,0);
  x.patchFarm(u,{xp:240});assert.equal(x.reopen().getFarm(u.account).farm.pollen.house.capacity,4);
  const oldReply=db.farmAction(u.account,cmd,u.context);
  assert.equal(oldReply.boxCrystals.balance,0);assert.equal(oldReply.slotUnlock.walletReceipt.balanceAfter,1);
});

test('提前开位须本人在场，拒绝跳格、越权、伪价、过期会话，付款后写入异常整笔回滚',async t=>{
  const x=await fixture(t),{u,pay,wallet,snapshot}=slotBuyer(x),b=x.user('远处的农场');
  pay();const cmd=slotOrder(2),live=x.live.get(u.account);
  const before=snapshot();
  for(const change of [{slot:1},{slot:5},{slot:'2'},{slot:2.5},{requestId:'not-a-request'},{walletReceipt:{}},{price:1},{owner:u.account}]){
    assert.equal((await x.request(u,{...cmd,...change})).status,400);
  }
  for(const change of [{unitPrice:0},{unitPrice:2},{currency:'coins'}]){
    assert.equal((await x.request(u,{...cmd,...change})).body.code,'BUTTERFLY_SLOT_PRICE');
  }
  assert.equal((await x.request(u,slotOrder(4))).body.code,'BUTTERFLY_SLOT_ORDER');
  for(const different of [{owner:b.account},{server:2},{sessionId:'retired'},{scene:'home'}]){
    x.live.set(u.account,{...live,...different});assert.equal((await x.request(u,cmd)).body.code,'BUTTERFLY_ROOM');
  }
  x.live.set(u.account,live);assert.equal(snapshot(),before);
  for(const target of ['BEFORE INSERT ON farm_receipts','BEFORE UPDATE ON farms']){
    x.db.exec("CREATE TRIGGER fail_perch "+target+" BEGIN SELECT RAISE(ABORT,'no perch'); END");
    assert.throws(()=>x.store.farmAction(u.account,cmd,u.context),/no perch/);
    assert.equal(snapshot(),before);x.db.exec('DROP TRIGGER fail_perch');
  }
  assert.equal((await x.request(u,cmd)).status,200);assert.equal(wallet().balance,1);
  assert.equal(x.store.getFarm(b.account,u.account).farm.pollen,undefined);
});

const princeDay=86400000;
function princeFarm(x,u){
  atFarm(x,u);x.store.savePosition(u.account,{scene:'farm',server:1,visitOwner:u.account});x.live.get(u.account).server=1;
  x.store.getFarm(u.account);
  const view=()=>x.store.getFarm(u.account).farm;
  return {view,command:()=>({action:'princeSeeds',day:view().prince.day})};
}

test('王子的使命 · 北京时间周五与周六只差一毫秒，斑竹和糯米同发，周日双倍，周一恢复',async t=>{
  const x=await fixture(t),a=x.user('粽香'),b=x.user('青竹'),{view,command}=princeFarm(x,a);
  x.friends(a,b);
  x.advance(Date.parse('2012-06-22T15:59:59.999Z')-x.now());
  const body=command(),first=(await x.request(a,body)).body;
  assert.equal(first.seedGift.weekend,false);assert.equal(first.farm.prince.nextAt,x.now()+1);
  assert.deepEqual(first.farm.seeds,{22000025:1,22000012:1});assert.deepEqual(first.farm.produce,{});
  assert.equal(first.profile.coins,3000);assert.equal(first.farm.magicCrystals,0);
  assert.equal(x.store.getFarm(b.account,a.account).farm.prince,undefined);
  x.advance(1);const before=x.snapshot();
  assert.equal((await x.request(a,body)).body.code,'PRINCE_DAY');assert.equal(x.snapshot(),before);
  const sat=command(),parallel=await Promise.all([x.request(a,sat),x.request(a,sat),x.request(a,sat)]);
  assert.equal(parallel.filter(r=>!r.body.replayed).length,1);
  assert.equal(new Set(parallel.map(r=>r.body.receiptId)).size,1);
  assert.deepEqual(view().seeds,{22000025:3,22000012:3});assert.equal(view().prince.weekend,true);
  const db=x.reopen();
  const plant=db.farmAction(a.account,{action:'sow',plot:0,cropId:'22000025'},a.context);
  assert.equal(plant.farm.seeds[22000025],2);
  const saved=db.farmAction(a.account,sat,a.context);assert.equal(saved.replayed,true);assert.equal(saved.farm.seeds[22000025],2);
  x.advance(princeDay);assert.equal((await x.request(a,command())).body.farm.seeds[22000025],4);
  x.advance(princeDay);const monday=(await x.request(a,command())).body;
  assert.equal(monday.seedGift.weekend,false);assert.deepEqual(monday.farm.seeds,{22000025:5,22000012:6});
});

test('王子赠种 · 领取日可间断，满 14 日后不再赠送，其他账号独立',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('隔壁农田'),{command,view}=princeFarm(x,a);
  const other=princeFarm(x,b);
  function reconnect(user){
    const session=x.store.createSession(user.account);
    user.cookie='box_session='+session.token;user.context.sessionId=session.sessionId;
    x.live.get(user.account).sessionId=session.sessionId;
  }
  let n=0,last;
  for(let i=1;i<=14;i++){
    if(i===4){
      x.advance(10*princeDay);
      assert.equal((await x.request(a,command())).status,401);
    }
    if(i===4||i===10)reconnect(a);
    const current=view().prince;assert.equal(current.canClaim,true);n+=current.quantity;last=command();
    const r=await x.request(a,last);
    assert.equal(r.body.seedGift.number,i);assert.equal(r.body.farm.prince.canClaim,false);
    assert.deepEqual(r.body.farm.seeds,{22000025:n,22000012:n});
    if(i<14)x.advance(princeDay);
  }
  assert.equal(x.reopen().farmAction(a.account,last,a.context).replayed,true);
  x.advance(princeDay);
  const full=command();assert.equal(view().prince.canClaim,false);
  const snap=x.snapshot();assert.equal((await x.request(a,full)).body.code,'PRINCE_FINISHED');assert.equal(x.snapshot(),snap);
  reconnect(b);assert.equal(other.view().prince.count,0);assert.equal((await x.request(b,other.command())).body.seedGift.number,1);
});

test('王子赠种 · 第二样满仓、写入失败或非本人农场不发第一样，不消耗名额',async t=>{
  const x=await fixture(t),a=x.user('小团子'),b=x.user('小粽子'),{command}=princeFarm(x,a);
  x.patchFarm(a,{seeds:{22000012:LIFE_RULES.maxCropInventory}});
  const cmd=command(),before=x.snapshot();
  for(const extra of [{quantity:99},{owner:b.account},{seedId:'22000001'}])assert.equal((await x.request(a,{...cmd,...extra})).status,400);
  assert.equal((await x.request(a,cmd)).body.code,'SEED_CAPACITY');assert.equal(before,x.snapshot());
  x.patchFarm(a,{seeds:{}});const saved=x.snapshot();
  assert.throws(()=>x.store.farmAction(a.account,cmd),{code:'PRINCE_ROOM'});
  x.db.exec("CREATE TRIGGER full_prince BEFORE UPDATE ON farms BEGIN SELECT RAISE(ABORT,'disk full'); END");
  assert.throws(()=>x.store.farmAction(a.account,cmd,a.context),/disk full/);assert.equal(x.snapshot(),saved);
  x.db.exec('DROP TRIGGER full_prince');atFarm(x,a,b);
  assert.equal((await x.request(a,cmd)).body.code,'PRINCE_ROOM');
  princeFarm(x,a);assert.equal((await x.request(a,cmd)).body.farm.prince.count,1);
});

const princeEgg={action:'princeEgg',speciesId:'dropBaby',offerVersion:1,confirmed:true};
test('王子换蛋 · 保留初始蛋，四种选择独立，并发、重开和孵化后都只交一次材料',async t=>{
  const x=await fixture(t);
  for(const id of ['dropBaby','numbMonkey','thunderMice','seedBaby']){
    const a=x.user(id),{view}=princeFarm(x,a);
    const cmd={...princeEgg,speciesId:id};
    x.patchFarm(a,{produce:{22000025:4,22000012:2},seeds:{22000012:1}});
    assert.equal(view().prince.egg.needsStarter,true);
    assert.equal((await x.request(a,cmd)).body.code,'PRINCE_CHOOSE_STARTER');
    const initial=x.store.chooseStarterEgg(a.account,'numbMonkey','manual').egg;
    assert.equal(view().prince.egg.needsStarter,false);
    const both=await Promise.all([x.request(a,cmd),x.request(a,cmd)]);
    assert.deepEqual(both.map(r=>r.status),[200,200]);assert.equal(both.filter(r=>r.body.replayed).length,1);
    const result=both[0].body,{eggId}=result.princeEgg;
    assert.equal(both[1].body.receiptId,result.receiptId);
    assert.notEqual(eggId,initial.eggId);assert.equal(result.princeEgg.id,id);
    assert.deepEqual(result.farm.prince.egg.claimed,result.princeEgg);assert.ok(result.farm.prince.egg.inTray);
    assert.deepEqual(result.farm.produce,{22000025:2,22000012:0});assert.equal(result.profile.coins,3000);
    assert.equal(result.farm.prince.count,0);assert.deepEqual(result.farm.seeds,{22000012:1});
    assert.equal((await x.request(a,{...cmd,speciesId:id==='dropBaby'?'seedBaby':'dropBaby'})).body.code,'PRINCE_EGG_CLAIMED');
    const db=x.reopen();
    assert.deepEqual(db.getSpirits(a.account).spirits.eggs.map(e=>[e.eggId,e.startedAt]),[[initial.eggId,null],[eggId,null]]);
    db.spiritAction(a.account,{action:'startHatch',eggId});x.advance(5001);
    db.spiritAction(a.account,{action:'hatch',eggId});const saved=db.farmAction(a.account,cmd,a.context);
    assert.ok(saved.replayed);assert.equal(saved.receiptId,result.receiptId);assert.equal(saved.farm.prince.egg.inTray,false);
    const {spirits}=db.getSpirits(a.account);
    assert.deepEqual(spirits.eggs.map(e=>e.eggId),[initial.eggId]);assert.deepEqual(spirits.owned.map(e=>e.id),[id]);
  }
});

test('王子换蛋 · 场景、材料、确认、精灵容量与写入失败均不扣料也不发蛋',async t=>{
  const x=await fixture(t),a=x.user('竹海'),b=x.user('海风'),{view}=princeFarm(x,a);
  x.store.chooseStarterEgg(a.account,'seedBaby','manual');
  const state=()=>x.db.prepare('SELECT data FROM spirit_state WHERE account=?').get(a.account).data;
  const snapshot=()=>[x.snapshot(),state()];
  x.patchFarm(a,{produce:{22000025:1,22000012:4},seeds:{22000025:200}});
  const cmd=princeEgg,first=snapshot();
  for(const patch of [{confirmed:1},{speciesId:'moneyCat'},{offerVersion:'1'},{eggId:'me'},{owner:b.account},{materials:[]},{confirmed:false}]){
    assert.equal((await x.request(a,{...cmd,...patch})).status,400);
  }
  assert.equal((await x.request(a,cmd)).body.code,'PRINCE_MATERIALS');assert.deepEqual(first,snapshot());
  x.patchFarm(a,{produce:{22000025:2,22000012:2}});
  atFarm(x,a,b);assert.equal((await x.request(a,cmd)).body.code,'PRINCE_ROOM');
  princeFarm(x,a);assert.throws(()=>x.store.farmAction(a.account,cmd),{code:'PRINCE_ROOM'});
  const before=snapshot();
  for(const target of ["UPDATE ON spirit_state","INSERT ON farm_receipts","UPDATE ON farms"]){
    x.db.exec("CREATE TRIGGER block_prince BEFORE "+target+" BEGIN SELECT RAISE(ABORT,'prince fail'); END");
    assert.throws(()=>x.store.farmAction(a.account,cmd,a.context),/prince fail/);
    assert.deepEqual(snapshot(),before);x.db.exec('DROP TRIGGER block_prince');
  }
  const full=JSON.parse(state()),{SPIRIT_RULES}=await import('../server/spirit-catalog.mjs');
  while(full.eggs.length<SPIRIT_RULES.maxOwned)full.eggs.push({...full.eggs[0],eggId:randomUUID(),starter:false});
  x.db.prepare('UPDATE spirit_state SET data=? WHERE account=?').run(JSON.stringify(full),a.account);
  assert.equal(view().prince.egg.space,false);const capped=snapshot();
  assert.equal((await x.request(a,cmd)).body.code,'SPIRIT_CAPACITY');assert.deepEqual(snapshot(),capped);
});

const princeGift={action:'princeGift',offerVersion:1,confirmed:true};
function makeDate(x,u){
  for(const [scene,action,answer] of [['nongshe','basket'],['7','pick','calamus'],['5','pick','mugwort'],
    ['nongshe','hang'],['book','tale','quyuan'],['nongshe','cone','leaf'],['nongshe','rice','rice'],['nongshe','knot','cord']]){
    x.store.savePosition(u.account,{scene,server:1,visitOwner:''});
    x.live.set(u.account,{...u.context,scene,server:1});
    const {ticket}=x.store.getSummer(u.account,u.context).summer.books.duanwu;
    x.store.summerAction(u.account,{story:'duanwu',action,ticket,requestId:randomUUID(),...(answer&&{answer})},u.context);
  }
}
test('王子礼包 · 端午手记的一颗蜜枣，交料只换一辆南瓜车，可摆放转向收回，拒绝交易',async t=>{
  const x=await fixture(t),a=x.user('蜜枣粽'),b=x.user('香糯粽'),{store}=x;
  x.friends(a,b);makeDate(x,a);const {view}=princeFarm(x,a);
  const {princeFurniture:sofa,furniture}=lifeCatalog(),{id:itemId}=sofa;
  assert.equal(sofa.souvenir,true);assert.ok(!furniture.some(item=>item.id===itemId));
  assert.equal(view().prince.gift.dates,1);assert.equal(view().prince.egg.needsStarter,true);
  assert.equal(store.getFarm(b.account,a.account).farm.prince,undefined);
  x.patchFarm(a,{produce:{22000012:2,22000025:4}});
  const claims=await Promise.all([x.request(a,princeGift),x.request(a,princeGift)]);
  assert.deepEqual(claims.map(r=>r.status),[200,200]);assert.equal(claims.filter(r=>r.body.replayed).length,1);
  const reply=claims[0].body;
  assert.equal(reply.princeGift.id,itemId);assert.equal(reply.princeGift.dates,1);
  assert.equal(reply.farm.prince.gift.dates,0);assert.equal(reply.farm.prince.egg.needsStarter,true);
  assert.deepEqual(reply.farm.produce,{22000012:0,22000025:2});assert.equal(reply.profile.coins,3000);
  assert.equal(reply.profile.summerStories.duanwu.dates,0);
  assert.deepEqual(reply.profile.inventory.furniture,[[itemId,sofa.name,0,'Infinity']]);
  const reopened=x.reopen(),again=reopened.farmAction(a.account,princeGift,a.context);
  assert.equal(again.receiptId,reply.receiptId);assert.equal(again.replayed,true);
  assert.equal(again.profile.inventory.furniture.length,1);
  const room='mushroom1',home=body=>store.homeAction(a.account,body);
  store.savePosition(a.account,{scene:room,visitOwner:a.account});
  const place={action:'place',room,itemId,x:420,y:440},placementId=home(place).placement.id;
  assert.throws(()=>home(place),{code:'FURNITURE_UNAVAILABLE'});
  home({action:'move',placementId,x:438,y:416,rotation:180});
  const visitor=reopened.getHome(b.account,a.account).home;
  assert.equal(visitor.placements.at(-1).rotation,180);assert.ok(!visitor.inventory.some(i=>i.itemId===itemId));
  assert.equal(home({action:'store',placementId}).home.inventory.find(i=>i.itemId===itemId).available,1);
  const {fleaItemDescriptor}=await import('../server/flea-catalog.mjs');
  assert.equal(fleaItemDescriptor('furniture',reply.profile.inventory.furniture[0]),null);
  assert.throws(()=>home({action:'buy',itemId}),{code:'FURNITURE_NOT_FOUND'});
  assert.throws(()=>home({action:'sellFurniture',room,itemId}),{code:'FURNITURE_NOT_FOUND'});
  assert.throws(()=>store.giftHome(a.account,{recipient:b.account,itemId,quantity:1}),{code:'FURNITURE_NOT_FOUND'});
});

test('王子礼包 · 缺枣、缺收成、家具满仓、过期确认或记账失败都保留原物，选蛋和沙发资格互不占用',async t=>{
  const x=await fixture(t),a=x.user('菖蒲'),b=x.user('粽叶'),{view}=princeFarm(x,a);
  const send=async(patch={})=>(await x.request(a,{...princeGift,...patch})).body;
  for(const patch of [{confirmed:1},{offerVersion:2},{materials:[]},{dates:1},{owner:b.account},{id:'30030001'}]){
    assert.equal((await x.request(a,{...princeGift,...patch})).status,400);
  }
  assert.equal((await send()).code,'PRINCE_DATE');makeDate(x,a);
  assert.equal((await send()).code,'PRINCE_ROOM');
  princeFarm(x,a);assert.equal((await send()).code,'PRINCE_MATERIALS');
  x.store.chooseStarterEgg(a.account,'seedBaby','manual');
  x.patchFarm(a,{produce:{22000012:4,22000025:4}});
  const setStock=items=>{
    const p=x.store.getProfile(a.account);p.inventory.furniture=items;
    x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
  };
  setStock(Array.from({length:LIFE_RULES.maxFurniture},()=>['14021','小凳',0,'Infinity']));
  assert.equal(view().prince.gift.space,false);const full=x.snapshot();
  assert.equal((await send()).code,'PRINCE_GIFT_FULL');assert.equal(x.snapshot(),full);
  setStock([['30030001','南瓜车沙发',0,'Infinity']]);assert.equal((await send()).code,'PRINCE_GIFT_OWNED');
  setStock([]);const before=x.snapshot();
  for(const target of ['INSERT ON farm_receipts','UPDATE ON users','UPDATE ON farms']){
    x.db.exec("CREATE TRIGGER gift_stop BEFORE "+target+" BEGIN SELECT RAISE(ABORT,'gift stop'); END");
    assert.throws(()=>x.store.farmAction(a.account,princeGift,a.context),/gift stop/);
    x.db.exec('DROP TRIGGER gift_stop');assert.equal(x.snapshot(),before);
  }
  const result=await Promise.all([x.request(a,princeGift),x.request(a,princeEgg)]);
  assert.deepEqual(result.map(r=>r.status),[200,200]);
  assert.ok(view().prince.egg.claimed&&view().prince.gift.claimed);
  assert.deepEqual(view().produce,{22000012:0,22000025:0});assert.equal(view().prince.gift.dates,0);
});

function ownFarmRoom(x,u){
  atFarm(x,u);
  x.store.savePosition(u.account,{scene:'farm',server:1,visitOwner:u.account});
  x.live.get(u.account).server=1;
}

test('农场动态只展示本人和当前好友，开盆、升级、互访各自记账，移除和重新添加不恢复旧互动',async t=>{
  const x=await fixture(t),a=x.user('晴天'),b=x.user('星夜'),c=x.user('白云');
  const feed=(user,path='')=>x.request(user,undefined,'/api/farm/activity'+path);
  const get=async u=>{const r=await feed(u);assert.equal(r.status,200,JSON.stringify(r.body));return r.body.events;};
  const gift=owner=>({action:'friendGift',owner:owner.account,day:Math.floor(x.now()/86400000)});
  assert.equal((await feed(a)).body.code,'FARM_ACTIVITY_ROOM');
  ownFarmRoom(x,a);ownFarmRoom(x,b);ownFarmRoom(x,c);
  assert.deepEqual(await get(a),[]);
  assert.equal((await feed(a,'?owner='+b.account)).status,400);
  assert.equal((await x.request(a,{},'/api/farm/activity')).status,405);
  x.friends(c,b);atFarm(x,b,c);
  assert.equal((await x.request(b,gift(c))).status,200);
  ownFarmRoom(x,b);x.advance(10);x.friends(a,b);
  assert.deepEqual(await get(a),[]);
  x.advance(10);atFarm(x,a,b);
  assert.equal((await x.request(a,gift(b))).status,200);
  assert.equal((await feed(a)).body.code,'FARM_ACTIVITY_ROOM');
  assert.notEqual((await x.request(a,gift(b))).status,200);
  const at=x.now();
  assert.deepEqual(await get(b).then(e=>e.slice(0,2)),[
    {kind:'level',name:'晴天',direction:'growth',at,value:2},
    {kind:'friendGift',name:'晴天',direction:'incoming',at,value:null}
  ]);
  x.advance(10);
  assert.equal((await x.request(a,{action:'closeWater',owner:b.account})).status,200);
  ownFarmRoom(x,a);x.advance(10);
  const open={action:'openPlot',plot:4,bed:12};
  assert.equal((await x.request(b,open)).status,200);
  assert.notEqual((await x.request(b,open)).status,200);
  x.advance(10);
  assert.equal((await x.request(a,open)).status,200);
  x.store.getFarm(b.account);x.store.getFarm(a.account);
  const before=x.snapshot(),entries=await get(a);
  assert.deepEqual(entries.map(e=>[e.kind,e.direction,e.value,e.name]),[
    ['openPlot','growth',5,null],['openPlot','growth',5,'星夜'],
    ['closeWater','outgoing',null,'星夜'],['level','growth',2,null],['friendGift','outgoing',null,'星夜']
  ]);
  assert.doesNotMatch(JSON.stringify(entries),new RegExp(a.account+'|'+b.account+'|白云|cost|receipt|seed|xp|profile'));
  assert.equal(x.snapshot(),before);
  assert.equal(JSON.stringify(x.reopen().getFarmActivity(a.account,a.context).events),JSON.stringify(entries));
  x.store.removeFriend(a.account,b.account);x.advance(10);
  const mine=entries.filter(e=>e.name===null);
  assert.deepEqual(await get(a),mine);
  x.friends(a,b);assert.deepEqual(await get(a),mine);
  x.advance(10);
  assert.equal((await x.request(b,{...open,plot:5,bed:13})).status,200);
  assert.equal((await get(a))[0].name,'星夜');
  x.store.blockFriend(b.account,a.account);
  assert.deepEqual(await get(a),mine);
  x.live.get(a.account).server++;
  assert.equal((await feed(a)).status,409);
  ownFarmRoom(x,a);x.live.delete(a.account);
  assert.equal((await feed(a)).status,409);
});

test('农场动态与经验共用事务，旧档不补记升级，只取最近二十条，访客展示放蝶但不展示个人花粉',async t=>{
  const x=await fixture(t),a=x.user('晴天'),b=x.user('星夜');
  const get=()=>x.store.getFarmActivity(a.account,a.context).events;
  x.friends(a,b);ownFarmRoom(x,a);ownFarmRoom(x,b);
  x.patchFarm(b,{xp:120,magicCrystals:30});x.store.getFarm(b.account);
  assert.deepEqual(get(),[]);
  const {butterfly}=x.store.farmAction(b.account,{action:'summonButterfly'});
  x.store.farmAction(b.account,{action:'butterfly',owner:a.account,butterflyId:butterfly.id});
  assert.deepEqual(get().map(row=>({...row})),[{kind:'butterfly',direction:'incoming',value:null,at:x.now(),name:'星夜'}]);
  atFarm(x,a,b);
  const gift={action:'friendGift',owner:b.account,day:Math.floor(x.now()/86400000)};
  x.db.exec("CREATE TRIGGER refuse_growth BEFORE INSERT ON farm_level_events BEGIN SELECT RAISE(ABORT,'rollback');END");
  const before=x.snapshot();
  assert.throws(()=>x.store.farmAction(a.account,gift,a.context),/rollback/);
  assert.equal(x.snapshot(),before);
  x.db.exec('DROP TRIGGER refuse_growth');
  x.store.farmAction(a.account,gift,a.context);
  ownFarmRoom(x,a);assert.equal(get().length,3);
  for(let i=0;i<24;i++){
    x.advance(86400000);
    atFarm(x,b,a);
    x.store.farmAction(b.account,{action:'friendGift',owner:a.account,day:Math.floor(x.now()/86400000)},b.context);
  }
  const events=get();assert.equal(events.length,20);
  assert.equal(events.at(0).at,x.now());assert.ok(events.at(-1).at>x.now()-20*86400000);
  assert.ok(events.every((e,i)=>e.name==='星夜'&&(!i||e.at<=events[i-1].at)));
});

test('农场邻居双方自愿、同站、各在自家，名片重新核验好友、撤牌、离线、访客、屏蔽和当前会话',async t=>{
  const x=await fixture(t),a=x.user('晴天'),b=x.user('星夜'),c=x.user('熟人');
  const path='/api/farm/neighbors',read=(u,body)=>x.request(u,body,path);
  const post=async u=>{
    const view=(await read(u)).body;
    const res=await read(u,{action:'post',sign:view.own.sign});
    assert.equal(res.status,200);return res.body;
  };
  assert.equal((await read(a)).body.code,'FARM_NEIGHBORS_ROOM');
  for(const u of [a,b,c])ownFarmRoom(x,u);
  x.friends(a,c);await post(c);const start=await post(a);
  assert.equal(start.own.until,x.now()+300000);assert.deepEqual(start.neighbors,[]);
  const first=await read(b);
  assert.equal(first.status,200);assert.equal(first.body.own.until,0);
  assert.deepEqual(first.body.neighbors,[]);
  assert.equal((await read(b,{action:'card',sign:first.body.own.sign,peer:start.own.sign})).status,409);
  assert.equal((await x.request(b,undefined,path+'?owner='+a.account)).status,400);
  assert.equal((await read(b,{action:'post',sign:first.body.own.sign,level:6})).status,400);
  const board=await post(b);
  assert.deepEqual(board.neighbors,[{sign:(await read(c)).body.own.sign,level:1,name:'熟人',until:start.own.until},
    {sign:start.own.sign,level:1,name:'晴天',until:start.own.until}]);
  const who=async()=> (await read(a)).body.neighbors;
  const list=await who();
  assert.deepEqual(list,[{name:'星夜',level:1,sign:board.own.sign,until:board.own.until}]);
  assert.doesNotMatch(JSON.stringify(list),/account|xp|profile|session|owner|pose|server/);
  const card=()=>read(a,{action:'card',sign:start.own.sign,peer:board.own.sign});
  assert.deepEqual((await card()).body.card,{account:b.account,sign:board.own.sign});
  assert.equal(x.store.getFriends(b.account).incoming.length,0);
  for(const update of [{owner:c.account},{scene:'2'},{server:2},{teamId:1},{sessionId:'changed'},null]){
    if(update)x.live.set(b.account,{...x.live.get(b.account),...update});else x.live.delete(b.account);
    assert.deepEqual(await who(),[]);assert.equal((await card()).status,409);
    ownFarmRoom(x,b);
  }
  atFarm(x,a,c);assert.equal((await card()).status,409);ownFarmRoom(x,a);
  x.store.blockFriend(b.account,a.account);assert.deepEqual(await who(),[]);assert.equal((await card()).status,409);
  x.store.unblockFriend(b.account,a.account);assert.deepEqual(await who(),list);
  x.store.blockFriend(a.account,b.account);assert.deepEqual(await who(),[]);
  x.store.unblockFriend(a.account,b.account);
  const remove=await read(b,{action:'remove',sign:board.own.sign});
  assert.equal(remove.body.own.until,0);assert.notEqual(remove.body.own.sign,board.own.sign);
  assert.deepEqual(await who(),[]);assert.equal((await card()).status,409);
  assert.equal((await read(b,{action:'post',sign:board.own.sign})).status,409);
  await post(b);assert.equal((await who()).length,1);assert.equal((await card()).status,409);
  x.friends(a,b);assert.deepEqual(await who(),[]);assert.deepEqual((await read(b)).body.neighbors.map(n=>n.name),['熟人']);
  assert.equal(x.store.resolveVisit(a.account,b.account,'farm').owner.name,'星夜');
});

test('农场邻居按等级相近优先，最多六人，重试不延长，过期、新登录与重启不展示旧牌',async t=>{
  const x=await fixture(t),a=x.user('晴天'),get=u=>x.store.getFarmNeighbors(u.account,u.context);
  const post=(u,sign=get(u).own.sign)=>x.store.farmNeighborAction(u.account,{action:'post',sign},u.context);
  ownFarmRoom(x,a);x.patchFarm(a,{xp:100});const {own}=post(a);
  const peers=[];
  for(const xp of [0,30,100,500,10,160,100,60,240]){
    x.advance(100);const u=x.user('果园'+'零一二三四五六七八'[peers.length]);ownFarmRoom(x,u);x.patchFarm(u,{xp});post(u);peers.push(u);
  }
  const before=x.snapshot(),view=post(a);
  assert.deepEqual(view.neighbors.map(n=>n.level),[5,5,4,6,7,3]);assert.equal(view.neighbors[0].name,'果园六');
  assert.equal(view.own.until,own.until);assert.equal(x.snapshot(),before);
  assert.equal(x.reopen().getFarmNeighbors(a.account,a.context).own.until,0);
  x.advance(own.until-x.now()-1);assert.equal(get(a).neighbors.length,6);
  x.advance(1);assert.equal(get(a).own.until,0);assert.deepEqual(get(a).neighbors,[]);
  assert.throws(()=>post(a,own.sign),{code:'FARM_SIGN_CHANGED'});
  const renewed=post(a);assert.notEqual(renewed.own.sign,own.sign);
  const second=x.store.createSession(a.account);
  x.live.get(a.account).sessionId=second.sessionId;
  assert.throws(()=>get(a),{code:'FARM_NEIGHBORS_ROOM'});
  assert.equal(x.store.getFarmNeighbors(a.account,{sessionId:second.sessionId}).own.until,0);
  assert.ok(get(peers[0]).neighbors.every(n=>n.name!=='晴天'));
});

async function careVisit(t){
  const x=await fixture(t),a=x.user('晴莓小院'),b=x.user('星雨农庄'),c=x.user('一片叶子');
  const cropId='22000001';
  x.friends(a,b);x.friends(c,b);
  await x.request(b,{action:'buy',cropId,quantity:4});
  for(const plot of [0,1])assert.equal((await x.request(b,{action:'sow',cropId,plot})).status,200);
  atFarm(x,a,b);atFarm(x,c,b);
  const field=x.store.getFarm(b.account).farm;
  const order=(action='friendWater',plot=0,user=a)=>({action,owner:b.account,server:x.live.get(user.account).server,
    plot,cropId,plantedAt:field.plots[plot].plantedAt,requestId:randomUUID()});
  const noWrite=async(user,body,status,code)=>{
    const before=x.snapshot(),r=await x.request(user,body);
    assert.equal(r.status,status,JSON.stringify(r.body).slice(0,120));
    if(code)assert.equal(r.body.code,code);
    assert.equal(x.snapshot(),before);
  };
  return {x,a,b,c,field,order,noWrite};
}

test('好友农场 · 两盆棉花的三次照料只扣访客水和阳光，原主照常收获，水晶可召唤灰蝶',async t=>{
  const {x,a,b,field,order,noWrite}=await careVisit(t);
  const events=()=>x.db.prepare('SELECT * FROM farm_task_events ORDER BY rowid').all();
  const tasks=events();
  x.patchFarm(b,{water:0,sun:0,magicCrystals:7});
  const view=await x.request(a,undefined,'/api/farm?owner='+b.account);
  assert.equal(view.body.readOnly,true);
  assert.equal(view.body.viewerResources.water,8);assert.equal(view.body.viewerResources.sun,8);
  let water=8,sun=8,earned=0;
  for(const body of [order(),order('friendSun'),order('friendWater',1)]){
    const {status,body:paid}=await x.request(a,body),isWater=body.action==='friendWater';
    assert.equal(status,200);
    const p=paid.targetFarm.plots[body.plot],r=paid.friendCare;
    assert.ok(p[isWater?'watered':'sunned']);assert.equal(p.readyAt,r.readyAt);
    assert.equal(r.readyBefore-r.readyAt,27000);
    if(isWater)water--;else sun--;
    assert.equal(r.before,r.after+1);assert.equal(r.crystalsBefore,earned);
    assert.equal(r.crystalsAfter,++earned);
    for(const store of [paid.viewerResources,paid.farm]){
      assert.equal(store.water,water);assert.equal(store.sun,sun);assert.equal(store.magicCrystals,earned);
    }
    assert.equal(paid.targetFarm.water,0);assert.equal(paid.targetFarm.sun,0);
    assert.equal(paid.targetFarm.magicCrystals,7);assert.equal(paid.targetFarm.xp,field.xp);
    assert.equal(paid.farm.plots[0].cropId,null);assert.equal(paid.farm.xp,0);
    assert.equal(paid.requestId,body.requestId);assert.equal(paid.replayed,false);
  }
  assert.deepEqual(events(),tasks);
  const rows=x.db.prepare("SELECT * FROM farm_receipts WHERE action IN ('friendWater','friendSun')").all();
  assert.equal(rows.length,3);assert.ok(rows.every(r=>r.actor===a.account&&r.owner===b.account&&r.crystal_delta===1));
  await noWrite(b,{action:'water',plot:0},409,'CARE_ALREADY_DONE');
  atFarm(x,a);
  const summon=await x.request(a,{action:'summonButterfly',kind:'blue'});
  assert.equal(summon.status,200);assert.equal(summon.body.farm.magicCrystals,0);
  assert.equal(summon.body.butterfly.kind,'blue');
  x.advance(126000);
  const harvest=await x.request(b,{action:'harvest',plot:0});
  assert.equal(harvest.body.harvest.quantity,13);assert.equal(harvest.body.farm.magicCrystals,7);
  assert.equal(harvest.body.farm.plots[1].ready,false);
  assert.deepEqual(x.reopen().getFarm(a.account,b.account).farm.produce,{'22000001':13});
});

test('好友农场 · 同一滴水只算一次，来客和主人共用状态，重开后可核对旧收据',async t=>{
  const {x,a,b,c,order,noWrite}=await careVisit(t),body=order();
  const res=await Promise.all([x.request(a,body),x.request(a,body)]);
  assert.deepEqual(res.map(r=>r.status),[200,200]);assert.deepEqual(res.map(r=>r.body.replayed).sort(),[false,true]);
  const receiptId=res[0].body.receiptId;assert.equal(res[1].body.receiptId,receiptId);
  await noWrite(a,order(),409,'CARE_ALREADY_DONE');
  await noWrite(c,order('friendWater',0,c),409,'CARE_ALREADY_DONE');
  const owner=await x.request(b,{action:'sun',plot:0});assert.equal(owner.status,200);
  await noWrite(a,order('friendSun'),409,'CARE_ALREADY_DONE');
  for(const changed of [{action:'friendSun'},{plot:1},{cropId:strawberry},{plantedAt:body.plantedAt+1}])
    await noWrite(a,{...body,...changed},409,'FARM_CARE_CONFLICT');
  assert.equal((await x.request(a,order('friendWater',1))).status,200);
  x.advance(180000);await x.request(b,{action:'harvest',plot:0});
  await x.request(b,{action:'sow',cropId:body.cropId,plot:0});
  const open=x.reopen(),r=open.farmAction(a.account,body,a.context);
  assert.ok(r.replayed);assert.equal(r.receiptId,receiptId);assert.equal(r.friendCare.crystalsAfter,1);
  assert.equal(r.farm.magicCrystals,2);assert.equal(r.targetFarm.magicCrystals,1);
  assert.equal(r.targetFarm.plots[0].watered,false);
  await noWrite(a,order(),409,'FARM_PLANT_CHANGED');
  await noWrite(c,order('friendSun',1,c),409,'CROP_ALREADY_READY');
  x.store.removeFriend(a.account,b.account);
  await noWrite(a,body,403,'VISIT_FORBIDDEN');
});

test('好友农场 · 只接受当前好友、本人会话、匹配房间和原株，换种同一毫秒也要重选',async t=>{
  const {x,a,b,order,noWrite}=await careVisit(t),body=order(),who=x.live.get(a.account);
  for(const bad of [{owner:a.account},{scene:'1'},{server:who.server+1},{teamId:3},{sessionId:'elsewhere'}]){
    x.live.set(a.account,{...who,...bad});
    await noWrite(a,body,409,'FARM_VISIT_ROOM');
  }
  x.live.set(a.account,who);
  atFarm(x,a);x.live.set(a.account,who);
  await noWrite(a,body,409,'FARM_VISIT_ROOM');atFarm(x,a,b);
  await noWrite(a,{...body,owner:a.account},403,'FARM_VISIT_REQUIRED');
  await noWrite(a,{...body,server:body.server+1},409,'FARM_VISIT_ROOM');
  for(const bad of [{crystals:9},{owner:undefined},{kind:'sun'},{server:String(body.server)},{plot:-1},
    {plot:0.1},{plantedAt:undefined},{requestId:'x'},{cropId:''},{quantity:3},{action:'water'}])
    await noWrite(a,{...body,...bad},400);
  for(const bad of [{plot:5},{plot:3},{cropId:strawberry},{plantedAt:body.plantedAt-1}])
    await noWrite(a,{...body,...bad},409,'FARM_PLANT_CHANGED');
  const {plot,cropId,plantedAt}=body;
  assert.equal((await x.request(b,{action:'remove',plot,cropId,plantedAt})).status,200);
  const sow=await x.request(b,{action:'sow',plot,cropId});
  assert.ok(sow.body.planting.plantedAt>plantedAt);
  await noWrite(a,body,409,'FARM_PLANT_CHANGED');
  x.store.blockFriend(b.account,a.account);
  await noWrite(a,{...body,plantedAt:sow.body.planting.plantedAt},403,'VISIT_FORBIDDEN');
});

test('好友农场 · 资源或水晶额度不足、特殊作物、另一家存档失败均不改变双方',async t=>{
  const {x,a,b,order,noWrite}=await careVisit(t);
  x.patchFarm(a,{water:0,sun:0});
  for(const body of [order(),order('friendSun')])await noWrite(a,body,409,'RESOURCE_EMPTY');
  x.patchFarm(a,{water:2,sun:2,magicCrystals:LIFE_RULES.maxCrystals});
  await noWrite(a,order(),409,'CRYSTAL_CAPACITY');
  x.patchFarm(a,{magicCrystals:0});
  x.db.exec(`CREATE TRIGGER stop_helper_test BEFORE UPDATE ON farms WHEN OLD.account='${b.account}'
    BEGIN SELECT RAISE(ABORT,'test write failed'); END`);
  const before=x.snapshot();
  assert.throws(()=>x.store.farmAction(a.account,order(),a.context),/test write failed/);
  assert.equal(x.snapshot(),before);x.db.exec('DROP TRIGGER stop_helper_test');
  const plots=JSON.parse(x.db.prepare('SELECT data FROM farms WHERE account=?').get(b.account).data).plots;
  plots[0].cropId='christmas-cabin';x.patchFarm(b,{plots});
  await noWrite(a,{...order(),cropId:plots[0].cropId},403,'FARM_CARE_SPECIAL');
});

test('农场动态 · 浇水和补光只出现在双方，列出原盆和作物，不泄露余额或第三方活动',async t=>{
  const {x,a,b,c,order}=await careVisit(t);
  const first=order(),sun=order('friendSun'),other=order('friendWater',1,c);
  await x.request(a,first);await x.request(a,first);await x.request(a,sun);await x.request(c,other);
  for(const user of [a,b,c])ownFarmRoom(x,user);
  const read=async u=>(await x.request(u,undefined,'/api/farm/activity')).body.events;
  const out=await read(a),incoming=await read(b),third=await read(c);
  assert.deepEqual(out,[
    {kind:'friendSun',name:'星雨农庄',direction:'outgoing',cropId:first.cropId,value:1,at:x.now()},
    {kind:'friendWater',name:'星雨农庄',direction:'outgoing',cropId:first.cropId,value:1,at:x.now()}]);
  assert.deepEqual(incoming.map(v=>[v.kind,v.direction,v.name,v.value,v.plantedAt]),[
    ['friendWater','incoming','一片叶子',2,other.plantedAt],
    ['friendSun','incoming','晴莓小院',1,sun.plantedAt],
    ['friendWater','incoming','晴莓小院',1,first.plantedAt]]);
  assert.equal(third.length,1);assert.equal(third[0].value,2);
  assert.doesNotMatch(JSON.stringify(incoming),/requestId|account|receipt|crystals|readyBefore|after|before|server/);
  const reopened=x.reopen().getFarmActivity(b.account,b.context).events;
  assert.deepEqual(reopened,incoming);
  x.store.removeFriend(a.account,b.account);
  assert.deepEqual(await read(a),[]);assert.deepEqual(await read(b),[incoming[0]]);
  // Removal, a new acceptance and a new help all share the same millisecond.
  x.friends(a,b);assert.deepEqual(await read(a),[]);assert.deepEqual(await read(b),[incoming[0]]);
  atFarm(x,a,b);const next=order('friendSun',1);assert.equal((await x.request(a,next)).status,200);
  ownFarmRoom(x,a);assert.deepEqual((await read(a)).map(v=>[v.kind,v.value]),[['friendSun',2]]);
  assert.deepEqual((await read(b)).map(v=>v.name),['晴莓小院','一片叶子']);
  x.store.blockFriend(a.account,b.account);
  assert.deepEqual(await read(a),[]);assert.deepEqual(await read(b),[incoming[0]]);
  assert.deepEqual(x.db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('农场动态 · 旧存档无同刻分界时保留当前互助，重新接受后只见新互动',async t=>{
  const {x,a,b,order}=await careVisit(t),first=order();
  await x.request(a,first);ownFarmRoom(x,a);ownFarmRoom(x,b);
  // Simulate a pre-560 accepted pair. Upgrading must not hide their history.
  x.db.exec('DELETE FROM farm_activity_starts');
  const migrated=x.reopen();
  assert.equal(migrated.getFarmActivity(a.account,a.context).events.length,1);
  assert.equal(migrated.getFarmActivity(b.account,b.context).events[0].kind,first.action);
  const same=x.now();x.store.removeFriend(b.account,a.account);x.friends(a,b);
  assert.equal(x.now(),same);
  assert.deepEqual(migrated.getFarmActivity(a.account,a.context).events,[]);
  assert.deepEqual(migrated.getFarmActivity(b.account,b.context).events,[]);
  atFarm(x,a,b);
  const next=order('friendSun');assert.equal((await x.request(a,next)).status,200);
  assert.deepEqual(migrated.getFarmActivity(b.account,b.context).events.map(v=>v.kind),['friendSun']);
});

async function seedVisit(t){
  const world=await fixture(t),a=world.user('芳芳'),b=world.user('晴天');
  world.friends(a,b);starFarm(world,a);
  world.patchFarm(a,{xp:400,magicCrystals:30,produce:{22000016:5,22000002:2,22000025:2,22000004:2,22000001:2},
    pollen:{white:2,red:2,purple:2,three:2,five:2,seven:2}});
  const read=()=>world.store.getFarm(a.account);
  const post=body=>world.request(a,body);
  const open=i=>read().farm.seedCenter.cards[i];
  const begin=p=>({action:'startSeedStudy',server:1,requestId:randomUUID(),recipeId:p.recipeId,
    studyVersion:1,quoteHash:p.quoteHash,confirmed:true});
  const trade=p=>({...begin(p),action:'exchangeStudiedSeeds',studyId:p.id,round:p.exchanged});
  async function deny(body,status,code){
    const before=world.snapshot(),r=await post(body);
    assert.equal(r.status,status,JSON.stringify(r.body).slice(0,94));
    if(code)assert.equal(r.body.code,code);
    assert.equal(world.snapshot(),before);
  }
  return {world,a,b,read,post,open,begin,trade,deny};
}

test('培育中心 · 满天星旧记录到时升一级，按研发解锁五个配方，兑换和种植不刷等级',async t=>{
  const {world:x,a,b,read,post,open,begin,trade,deny}=await seedVisit(t);
  const start=read(),locked=start.farm.seedCenter,first=begin(open(0));
  assert.equal(locked.level,1);assert.equal(locked.cards.length,5);
  assert.ok(locked.cards.every(p=>p.phase==='locked'));
  assert.equal(x.store.getFarm(b.account,a.account).farm.seedCenter,undefined);
  await deny(first,409,'SEED_STUDY_LEVEL');
  const star=(await post(starStart())).body.farm.starStudy;
  x.advance(1799999);await deny(first,409,'SEED_STUDY_LEVEL');
  x.advance(1);assert.equal(x.reopen().getFarm(a.account).farm.seedCenter.level,2);
  assert.equal(read().farm.starStudy.exchanged,0);
  const all=read().farm.seedCenter.cards;
  assert.deepEqual(all.map(p=>[p.seedId,p.produceId,p.coins,p.pollen,p.durationMs,p.level]),[
    ['22000033','22000002',134,'red',45000,2],['22000034','22000016',143,'purple',60000,3],
    ['22000035','22000025',153,'three',75000,4],['22000036','22000004',138,'five',90000,5],
    ['22000037','22000001',154,'seven',120000,6]]);
  for(const [i,p] of all.entries()){
    assert.equal(open(i).phase,'idle');
    if(i<4)await deny(begin(all[i+1]),409,'SEED_STUDY_LEVEL');
    const body=begin(p),before=read();
    const started=await post(body);assert.equal(started.status,200);
    const result=started.body,current=result.farm,job=current.seedCenter.cards[i];
    assert.equal(current.seedCenter.level,i+2);assert.equal(job.phase,'research');
    assert.equal(current.produce[p.produceId],before.farm.produce[p.produceId]-1);
    assert.deepEqual(current.seeds,before.farm.seeds);assert.deepEqual(current.pollen.stock,before.farm.pollen.stock);
    assert.equal(result.profile.coins,before.profile.coins-p.coins);assert.equal(current.magicCrystals,before.farm.magicCrystals-1);
    assert.equal(job.id,result.receiptId);
    const order=trade(job);
    x.advance(p.durationMs-1);
    await deny(order,409,'SEED_STUDY_EARLY');await deny(begin(p),409,'SEED_STUDY_STARTED');
    x.advance(1);assert.equal(open(i).phase,'ready');
    const swap=await post(order);
    assert.equal(swap.status,200);
    const paid=swap.body.farm;
    assert.equal(paid.seedCenter.level,i+3);assert.equal(paid.seedCenter.cards[i].exchanged,1);
    assert.equal(paid.pollen.stock[p.pollen],1);assert.equal(paid.seeds[p.seedId],1);
    assert.deepEqual(paid.produce,current.produce);assert.equal(paid.magicCrystals,current.magicCrystals);
    assert.equal(swap.body.profile.coins,result.profile.coins);
    const again=await post(trade(open(i)));
    assert.equal(again.body.farm.seeds[p.seedId],2);assert.equal(again.body.farm.pollen.stock[p.pollen],0);
    assert.equal(again.body.farm.seedCenter.level,i+3);
    assert.equal((await post({action:'sow',plot:0,cropId:p.seedId})).status,200);
    x.advance(CROPS.find(c=>c.id===p.seedId).growthMs);
    const harvest=await post({action:'harvest',plot:0});assert.equal(harvest.status,200);assert.ok(harvest.body.farm.produce[p.seedId]>0);
    const replay=(await post(order)).body;
    assert.equal(replay.replayed,true);assert.deepEqual(replay.centerReceipt,swap.body.centerReceipt);
    assert.equal(replay.farm.seeds[p.seedId],1);assert.equal(replay.farm.pollen.stock[p.pollen],0);
  }
  const old=await post(starClaim(star.id));
  assert.equal(old.body.farm.seeds[22000026],6);assert.equal(old.body.farm.seedCenter.level,7);
  const saved=x.reopen().getFarm(a.account);
  assert.equal(saved.farm.seedCenter.level,7);
  assert.ok(saved.farm.seedCenter.cards.every(p=>p.phase==='ready'&&p.exchanged===2));
  assert.equal(saved.farm.breeding.length,0);assert.equal(saved.farm.magicCrystals,24);
  assert.equal(saved.profile.coins,start.profile.coins-10-134-143-153-138-154);
});

test('培育中心 · 同配方只收一次研发费，同轮兑换不重领，旧凭据与新订单不能混用',async t=>{
  const {world:x,a,read,post,open,begin,trade,deny}=await seedVisit(t);
  await post(starStart());x.advance(1800000);
  const order=begin(open(0)),start=read();
  const outcomes=await Promise.all([post(order),post(order),post(begin(open(0)))]);
  assert.equal(outcomes.filter(r=>r.status===200&&!r.body.replayed).length,1);
  assert.equal(read().profile.coins,start.profile.coins-134);
  assert.equal(read().farm.magicCrystals,start.farm.magicCrystals-1);
  x.advance(45000);const job=open(0),swap=trade(job);
  const both=await Promise.all([post(swap),post({...swap,requestId:randomUUID()})]);
  assert.deepEqual(both.map(r=>r.status).sort(),[200,409]);
  const paid=both.find(r=>r.status===200).body,prior={...swap,requestId:paid.requestId};
  const reopened=x.reopen().farmAction(a.account,prior,a.context);
  assert.ok(reopened.replayed);assert.equal(reopened.receiptId,paid.receiptId);
  assert.equal(reopened.farm.seeds[job.seedId],1);
  await deny({...prior,round:1},409,'SEED_STUDY_CONFLICT');
  await deny({...prior,studyId:randomUUID()},409,'SEED_STUDY_CONFLICT');
  await deny({...begin(open(1)),requestId:prior.requestId},409,'SEED_STUDY_CONFLICT');
  await deny({...prior,requestId:randomUUID()},409,'SEED_STUDY_CHANGED');
  await deny({...trade(open(0)),studyId:randomUUID()},409,'SEED_STUDY_CHANGED');
  assert.equal(x.db.prepare("SELECT count(*) n FROM farm_receipts WHERE action IN ('startSeedStudy','exchangeStudiedSeeds')").get().n,2);
});

test('培育中心 · 本人、站台、配方、材料和二次确认都匹配才可开工',async t=>{
  const {world:x,a,b,read,post,open,begin,deny}=await seedVisit(t);
  await post(starStart());x.advance(1800000);
  const first=begin(open(0)),live=x.live.get(a.account);
  for(const bad of [{confirmed:false},{confirmed:undefined},{server:'1'},{owner:b.account},{recipeId:'study-potato'},
    {requestId:'oops'},{durationMs:0},{coins:0},{crystals:0},{pollen:'red'},{round:0},{produceId:'22000001'}])
    await deny({...first,...bad},400);
  for(const bad of [{quoteHash:'x'},{studyVersion:0}])await deny({...first,...bad},409,'SEED_STUDY_QUOTE');
  await deny({...first,server:2},409,'SEED_STUDY_ROOM');
  for(const change of [{owner:b.account},{server:2},{teamId:1},{scene:'home'},{sessionId:'offline'}]){
    x.live.set(a.account,{...live,...change});await deny(first,409,'SEED_STUDY_ROOM');
  }
  atFarm(x,a,b);await deny(first,409,'SEED_STUDY_ROOM');ownFarmRoom(x,a);
  x.patchFarm(a,{produce:{},seeds:{22000002:99}});
  await deny(first,409,'SEED_STUDY_PRODUCE');
  x.patchFarm(a,{produce:{22000002:1},magicCrystals:0});
  await deny(first,409,'CRYSTALS_REQUIRED');
  x.patchFarm(a,{magicCrystals:1});
  x.db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',133) WHERE account=?").run(a.account);
  await deny(first,409,'INSUFFICIENT_FUNDS');
  assert.equal(read().farm.seeds[22000002],99);
});

test('培育中心 · 花粉颜色不符、满仓、收据或种子写入失败时一并回滚',async t=>{
  const {world:x,a,read,post,open,begin,trade,deny}=await seedVisit(t);
  await post(starStart());x.advance(1800000);
  const body=begin(open(0));
  function failWrite(table,action,order){
    x.db.exec(`CREATE TRIGGER no_center_write BEFORE ${action} ON ${table} BEGIN SELECT RAISE(ABORT,'rollback study'); END`);
    const before=x.snapshot();
    assert.throws(()=>x.store.farmAction(a.account,order,a.context),/rollback study/);
    assert.equal(x.snapshot(),before);x.db.exec('DROP TRIGGER no_center_write');
  }
  failWrite('farm_receipts','INSERT',body);failWrite('farms','UPDATE',body);
  assert.equal((await post(body)).status,200);x.advance(45000);
  const order=trade(open(0));x.patchFarm(a,{pollen:{white:8,purple:3}});
  await deny(order,409,'POLLEN_REQUIRED');
  x.patchFarm(a,{pollen:{red:1},seeds:{22000033:LIFE_RULES.maxCropInventory}});
  await deny(order,409,'SEED_CAPACITY');
  x.patchFarm(a,{seeds:{}});failWrite('farms','UPDATE',order);
  assert.equal((await post(order)).status,200);
  assert.equal(read().farm.pollen.stock.red,0);
});

async function meetYam(t){
  const x=await fixture(t);
  const start=Date.parse('2033-08-23T13:00:00+08:00'),end=start+4*3600000;
  x.advance(start-1-x.now());
  const a=x.user('小房子'),b=x.user('小农庄'),c=x.user('西瓜地');
  x.friends(a,b);x.friends(a,c);
  x.patchFarm(a,{pollen:{white:5,red:1,purple:2,three:3,five:4,seven:99}});
  x.patchFarm(b,{pollen:{red:800}});
  atFarm(x,a,b);
  const visit=()=>x.store.getFarm(a.account,b.account);
  const yam=()=>visit().viewerResources.yam;
  const order=(kind='white',quantity=2)=>{
    const {server,round,quoteHash}=yam();
    return {action:'yamStone',server,owner:b.account,round,kind,quantity,quoteHash,requestId:randomUUID(),confirmed:true};
  };
  const reject=async(body,status=409,code)=>{
    const before=x.snapshot(),result=await x.request(a,body);
    assert.equal(result.status,status,JSON.stringify(result.body).slice(0,145));
    if(code)assert.equal(result.body.code,code);
    assert.equal(x.snapshot(),before);
  };
  function find(){
    x.advance(start-x.now());
    if(!yam().present)x.advance(600000);
    return order();
  }
  return {a,b,c,start,end,x,visit,yam,order,find,reject};
}

test('迷路的地瓜 · 13 点至 17 点仅七天下午，访客跨站刷新不能重抽，主人的库存不出门',async t=>{
  const {a,b,start,x,yam,visit}=await meetYam(t);
  assert.equal(yam(),undefined);
  for(let d=0;d<7;d++){
    const time=start+d*86400000;
    x.advance(time-x.now());const first=yam();
    assert.equal(first.round,time);assert.equal(first.until,time+600000);
    assert.equal(first.end,time+14400000);
    x.advance(599999);assert.deepEqual(yam(),first);
    for(const server of [20,1]){
      x.store.savePosition(a.account,{scene:'farm',visitOwner:b.account,server});
      assert.equal(yam().present,first.present);assert.equal(yam().server,server);
    }
    x.advance(1);const second=yam();
    assert.equal(second.present,!first.present);
    assert.equal((first.present?first:second).stock.red,1);
    assert.equal((first.present?second:first).stock,undefined);
    x.advance(13800000-1);assert.equal(yam().present,second.present);
    x.advance(1);assert.equal(yam(),undefined);
  }
  x.advance(start+7*86400000-x.now());assert.equal(yam(),undefined);
  x.advance(Date.parse('2034-08-24T14:00+08:00')-x.now());assert.ok(yam());
  assert.equal(visit().farm.pollen,undefined);
  assert.equal(x.store.getFarm(b.account).viewerResources.yam,undefined);
  atFarm(x,a);assert.equal(yam(),undefined);
});

test('迷路的地瓜 · 六色分开选，双页只换一次，重开原档和过期后可核对旧收据',async t=>{
  const {a,b,x,yam,find,order,reject,end}=await meetYam(t);
  const first=find(),items=x.store.getProfile(a.account).inventory.items.length;
  const host=()=>x.db.prepare('SELECT data FROM farms WHERE account=?').get(b.account).data;
  const other=host(),before=x.store.getProfile(b.account);
  const pair=await Promise.all([first,{...first,requestId:randomUUID()}].map(body=>x.request(a,body)));
  const paid=pair.find(row=>row.status===200)?.body,body=paid?.requestId===first.requestId?first:{...first,requestId:paid?.requestId};
  assert.equal(pair.find(row=>row.status===409)?.body.code,'FARM_YAM_STALE');
  assert.equal(paid.replayed,false);assert.equal(paid.targetFarm.pollen,undefined);
  assert.equal(paid.farm.pollen.stock.white,3);
  assert.deepEqual(paid.profile.inventory.items.slice(items),[['日光石','12151',3],['日光石','12151',3]]);
  assert.equal(paid.viewerResources.yam.stones,2);
  assert.equal(host(),other);
  for(const [kind,n] of Object.entries({white:3,red:1,purple:2,three:3,five:4,seven:99})){
    const res=await x.request(a,order(kind,n));
    assert.equal(res.status,200);assert.equal(res.body.yamExchange.after,0);
  }
  assert.equal(yam().stones,114);
  assert.deepEqual(x.store.getProfile(b.account),before);
  x.advance(end-x.now());
  const reopened=x.reopen(),state=x.snapshot();
  const again=reopened.farmAction(a.account,body,a.context);
  assert.ok(again.replayed);assert.equal(again.receiptId,paid.receiptId);
  assert.equal(again.viewerResources.yam,undefined);assert.equal(again.farm.pollen.stock.white,0);
  assert.equal(x.snapshot(),state);
  await reject({...body,kind:'seven'},409,'FARM_YAM_REUSED');
  await reject({...body,requestId:randomUUID()},409,'FARM_YAM_AWAY');
});

test('迷路的地瓜 · 必须当面确认、仍在同一轮，余额不够、储物满、换站或离开好友均不能扣',async t=>{
  const {x,a,c,find,order,reject}=await meetYam(t),first=find();
  for(const patch of [{kind:'gold'},{quantity:0},{quantity:100},{quantity:1.2},{quantity:'1'},{confirmed:1},{round:null},{requestId:'x'},{stones:99},{price:0}])
    await reject({...first,...patch},400);
  await reject(order('red',2),409,'FARM_YAM_STOCK');
  await reject({...first,quoteHash:'0'.repeat(64)},409,'FARM_YAM_STALE');
  await reject({...first,server:20},409,'FARM_YAM_ROOM');
  const live=x.live.get(a.account);
  for(const patch of [{owner:c.account},{teamId:1},{sessionId:'old'},{scene:'1'},{server:20}]){
    x.live.set(a.account,{...live,...patch});
    await reject(first,409,'FARM_YAM_ROOM');
  }
  x.live.set(a.account,live);
  await reject({...first,owner:c.account},409,'FARM_YAM_ROOM');
  x.advance(600000);await reject(first,409,'FARM_YAM_AWAY');
  x.advance(600000);await reject(first,409,'FARM_YAM_AWAY');
  const put=x.db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.items',json(?)) WHERE account=?");
  put.run(JSON.stringify(Array(9999).fill(['日光石','12151',3])),a.account);
  await reject(order(),409,'FARM_YAM_FULL');
  assert.equal((await x.request(a,order('seven',1))).status,200);
  await reject(order('white',1),409,'FARM_YAM_FULL');
});

test('迷路的地瓜 · 落库故障后库存与收据一起回滚，原单可以重试',async t=>{
  const {x,a,find}=await meetYam(t),first=find();
  const before=x.snapshot();
  x.db.exec("CREATE TRIGGER yam_stop BEFORE UPDATE ON farms BEGIN SELECT raise(ABORT,'yam_stop'); END");
  assert.throws(()=>x.store.farmAction(a.account,first,a.context),/yam_stop/);
  assert.equal(x.snapshot(),before);
  x.db.exec('DROP TRIGGER yam_stop');
  assert.equal(x.store.farmAction(a.account,first,a.context).yamExchange.stonesAfter,2);
});
function tapOrder(x,actor,host,round=0){
  return {action:'closeWater',owner:host.account,server:x.live.get(actor.account).server,round,requestId:randomUUID()};
}

test('访友节水 · 同一处漏水只记一滴和一颗水晶，回执重查不影响后来的漏水',async t=>{
  const x=await fixture(t),a=x.user('晴天小禾'),b=x.user('灿烂小雨');
  x.friends(a,b);atFarm(x,a,b);
  const before=x.store.getFarm(a.account,b.account);
  assert.deepEqual(before.viewerResources.waterSaving,{owner:b.account,collected:0,limit:20,claimed:false,capacity:99});
  const order=tapOrder(x,a,b);
  const both=await Promise.all([x.request(a,order),x.request(a,order)]);
  assert.deepEqual(both.map(r=>r.status),[200,200]);
  const [paid,replay]=both.map(r=>r.body).sort((p,q)=>Number(p.replayed)-Number(q.replayed));
  assert.equal(paid.replayed,false);assert.equal(replay.replayed,true);
  assert.equal(replay.receiptId,paid.receiptId);assert.deepEqual(replay.savedDrop,paid.savedDrop);
  assert.deepEqual(paid.savedDrop,{server:order.server,round:0,quantity:1,reason:'first',before:8,after:9,collected:1,limit:20});
  assert.equal(paid.farm.water,9);assert.equal(paid.viewerResources.water,9);assert.equal(paid.viewerResources.waterSaving.claimed,true);
  assert.equal(paid.farm.magicCrystals,1);assert.equal(paid.targetFarm.magicCrystals,0);
  assert.equal(paid.targetFarm.water,8);assert.equal(paid.targetFarm.tap.leaking,false);
  assert.equal((await x.request(a,tapOrder(x,a,b))).body.code,'FARM_TAP_CHANGED');
  x.advance(LIFE_RULES.tapLeakIntervalMs);
  const reloaded=await x.request(a,order);
  assert.equal(reloaded.body.receiptId,paid.receiptId);assert.equal(reloaded.body.targetFarm.tap.leaking,true);
  assert.equal(reloaded.body.farm.magicCrystals,1);
  assert.equal((await x.request(a,{...order,round:1})).body.code,'FARM_TAP_CONFLICT');
  const later=await x.request(a,tapOrder(x,a,b,1));
  assert.equal(later.status,200);assert.equal(later.body.savedDrop.reason,'claimed');assert.equal(later.body.savedDrop.quantity,0);
  assert.equal(later.body.farm.water,reloaded.body.farm.water);assert.equal(later.body.farm.magicCrystals,2);
  const again=x.reopen().getFarm(a.account,b.account);
  assert.equal(again.viewerResources.waterSaving.collected,1);
  assert.equal(again.viewerResources.waterSaving.claimed,true);assert.equal(again.farm.tap.totalClosed,2);
});

test('访友节水 · 离场、换站、换会话和错主人均不能领水或重读原单',async t=>{
  const x=await fixture(t),a=x.user('小栗'),b=x.user('花圃'),c=x.user('松林');
  x.friends(a,b);x.friends(a,c);atFarm(x,a,b);const order=tapOrder(x,a,b),live=x.live.get(a.account);
  for(const [patch,code]of [[{server:live.server+1},'FARM_TAP_VISIT'],[{owner:c.account},'FARM_TAP_VISIT'],
    [{owner:a.account},'FARM_TAP_ORDER'],[{quantity:1},'UNKNOWN_FIELD'],[{requestId:'not-an-order'},'FARM_TAP_ORDER']]){
    const snap=x.snapshot(),r=await x.request(a,{...order,...patch});
    assert.ok(r.status>=400);assert.equal(r.body.code,code);assert.equal(x.snapshot(),snap);
  }
  x.live.delete(a.account);assert.equal((await x.request(a,order)).body.code,'FARM_TAP_VISIT');
  x.live.set(a.account,{...live,sessionId:live.sessionId+'b'});assert.equal((await x.request(a,order)).body.code,'FARM_TAP_VISIT');
  x.live.set(a.account,live);assert.equal((await x.request(a,order)).status,200);
  atFarm(x,a,c);
  assert.equal((await x.request(a,order)).body.code,'FARM_TAP_VISIT');
  assert.equal((await x.request(a,{...order,owner:c.account})).body.code,'FARM_TAP_CONFLICT');
  assert.equal(x.store.getFarm(c.account).farm.tap.leaking,true);
  assert.equal(x.store.getFarm(a.account).viewerResources.waterSaving,undefined);
});

test('访友节水 · 第 20 位好友给最后一滴，第 21 位只给原水晶，过北京零点也不清零',async t=>{
  const x=await fixture(t),a=x.user('竹林访客');
  for(let i=1;i<=21;i++){
    if(i===21)x.advance(86400000);
    const b=x.user('青松'+String.fromCharCode(64+i));x.friends(a,b);atFarm(x,a,b);
    const before=x.store.getFarm(a.account,b.account);
    assert.equal(before.viewerResources.waterSaving.claimed,false);
    const {status,body}=await x.request(a,tapOrder(x,a,b));assert.equal(status,200);
    assert.equal(body.targetFarm.water,8);assert.equal(body.farm.magicCrystals,i);
    assert.equal(body.farm.water,8+Math.min(i,20));assert.equal(body.savedDrop.reason,i<=20?'first':'limit');
    assert.equal(body.viewerResources.waterSaving.claimed,i<=20);
    assert.equal(body.viewerResources.waterSaving.collected,Math.min(i,20));
    assert.equal(body.targetFarm.tap.leaking,false);
  }
  atFarm(x,a);const own=await x.request(a,{action:'closeWater'});
  assert.equal(own.status,200);assert.equal(own.body.farm.water,28);assert.equal(own.body.savedDrop,undefined);
  assert.equal(own.body.farm.magicCrystals,22);
});

test('访友节水 · 满水、满水晶和写收据中断均保留漏水和首次领水资格',async t=>{
  const x=await fixture(t),a=x.user('救火队员'),b=x.user('溪水小院');
  x.friends(a,b);atFarm(x,a,b);
  const order=tapOrder(x,a,b);
  for(const [water,magicCrystals] of [[99,0],[98,LIFE_RULES.maxCrystals]]){
    x.patchFarm(a,{water,magicCrystals});const snap=x.snapshot(),r=await x.request(a,order);
    assert.equal(r.status,409);assert.equal(x.snapshot(),snap);
    if(water===99)assert.equal(r.body.code,'FARM_TAP_FULL');
  }
  x.patchFarm(a,{water:98,magicCrystals:2});
  const snap=x.snapshot();
  x.db.exec("CREATE TRIGGER save_tap_test BEFORE INSERT ON farm_receipts WHEN NEW.action='closeWater' BEGIN SELECT RAISE(ABORT,'simulated tap receipt failure'); END");
  assert.throws(()=>x.store.farmAction(a.account,order,a.context),/simulated tap receipt/);
  x.db.exec("DROP TRIGGER save_tap_test");
  assert.equal(x.snapshot(),snap);
  const paid=await x.request(a,order);
  assert.equal(paid.status,200);assert.equal(paid.body.farm.water,99);assert.equal(paid.body.targetFarm.tap.leaking,false);
  assert.equal(paid.body.farm.magicCrystals,3);assert.equal(paid.body.viewerResources.waterSaving.collected,1);
});

test('访友节水 · 回自家用掉领到的水，再访读原单只显示当下余量',async t=>{
  const x=await fixture(t),a=x.user('玉米地'),b=x.user('棉花田'),cropId='22000001';
  atFarm(x,a);assert.equal((await x.request(a,{action:'buy',cropId,quantity:1})).status,200);
  assert.equal((await x.request(a,{action:'sow',cropId,plot:0})).status,200);
  x.patchFarm(a,{water:0});x.friends(a,b);atFarm(x,a,b);
  const order=tapOrder(x,a,b),r=await x.request(a,order);assert.equal(r.body.farm.water,1);
  atFarm(x,a);const used=await x.request(a,{action:'water',plot:0});assert.equal(used.status,200);
  assert.equal(used.body.farm.water,0);assert.equal(used.body.farm.plots[0].watered,true);
  atFarm(x,a,b);const again=await x.request(a,order);
  assert.equal(again.body.replayed,true);assert.equal(again.body.savedDrop.after,1);assert.equal(again.body.viewerResources.water,0);
  assert.equal(again.body.farm.water,0);assert.equal(again.body.receiptId,r.body.receiptId);
});
function stopAtSun(x,a,b,drop){
  x.store.savePosition(a.account,{scene:'farm',x:drop.x,y:drop.y,visitOwner:b.account});
  return {action:'collectVisitSun',owner:b.account,server:x.live.get(a.account).server,dropId:drop.id};
}
test('访友阳光 · 两名访客各见自己的球，刚到即有，刷新不叠，满一分钟再掉一份',async t=>{
  const x=await fixture(t),a=x.user('观星'),b=x.user('屋主'),c=x.user('白露');
  x.friends(a,b);x.friends(c,b);for(const u of [a,b,c])atFarm(x,u,b);
  const read=async u=>(await x.request(u,undefined,'/api/farm?owner='+b.account)).body;
  const host=(await read(b)).farm.sunDrops[0];
  const first=await read(a),visit=first.viewerResources.visitSun;
  assert.deepEqual(first.farm.sunDrops,[]);assert.equal(visit.owner,b.account);assert.equal(visit.drops.length,1);
  const drop=visit.drops[0],ownC=(await read(c)).viewerResources.visitSun.drops[0];
  assert.equal(new Set([drop.id,ownC.id,host.id]).size,3);
  assert.deepEqual((await read(a)).viewerResources.visitSun,visit);
  assert.equal(first.viewerResources.sun,8);
  const order=stopAtSun(x,a,b,drop);
  const snap=x.snapshot();
  for(const other of [ownC,host])assert.equal((await x.request(a,{...order,dropId:other.id})).body.code,'SUNLIGHT_NOT_FOUND');
  assert.equal(x.snapshot(),snap);
  const pair=await Promise.all([x.request(a,order),x.request(c,stopAtSun(x,c,b,ownC))]);
  for(const response of pair){
    assert.equal(response.status,200);const r=response.body;
    assert.equal(r.farm.sun,9);assert.equal(r.viewerResources.sun,9);assert.equal(r.targetFarm.sun,8);
    assert.equal(r.sunPickup.owner,b.account);assert.equal(r.replayed,false);
    assert.equal(r.viewerResources.visitSun.drops.length,0);
  }
  const replay=await x.request(a,order);
  assert.equal(replay.body.replayed,true);assert.equal(replay.body.receiptId,pair[0].body.receiptId);
  assert.equal(replay.body.viewerResources.sun,9);
  assert.equal((await read(b)).farm.sunDrops[0].id,host.id);
  x.advance(59999);assert.deepEqual((await read(a)).viewerResources.visitSun.drops,[]);
  x.advance(1);const next=(await read(a)).viewerResources.visitSun.drops;
  assert.equal(next.length,1);assert.notEqual(next[0].id,drop.id);assert.notEqual(next[0].x,drop.x);
  assert.equal(x.reopen().getFarm(a.account,b.account,a.context).viewerResources.visitSun.drops[0].id,next[0].id);
});

test('访友阳光 · 不到场没有球，离场重来换一份，迟到的拾取不能带去新房间',async t=>{
  const x=await fixture(t),a=x.user('朝阳'),b=x.user('月半');
  x.friends(a,b);atFarm(x,a,b);const active=x.live.get(a.account);
  const look=()=>x.store.getFarm(a.account,b.account,a.context).viewerResources.visitSun.drops;
  x.live.delete(a.account);assert.deepEqual(look(),[]);
  x.live.set(a.account,active);const first=look()[0];
  const body={action:'collectVisitSun',owner:b.account,server:active.server,dropId:first.id};
  assert.equal((await x.request(a,body)).body.code,'SUNLIGHT_TOO_FAR');
  stopAtSun(x,a,b,first);
  assert.equal((await x.request(a,{...body,server:active.server+1})).body.code,'SUNLIGHT_VISIT');
  x.live.set(a.account,{...active,sessionId:'different'});assert.equal((await x.request(a,body)).body.code,'SUNLIGHT_VISIT');
  atFarm(x,a);assert.equal((await x.request(a,body)).body.code,'SUNLIGHT_VISIT');
  assert.equal((await x.request(a,{action:'collectSun',dropId:first.id})).body.code,'SUNLIGHT_NOT_FOUND');
  atFarm(x,a,b);const fresh=look()[0];
  assert.notEqual(fresh.id,first.id);assert.equal((await x.request(a,body)).body.code,'SUNLIGHT_NOT_FOUND');
  const order=stopAtSun(x,a,b,fresh);
  x.advance(60000);assert.equal(look().length,2);
  x.advance(60000);assert.equal((await x.request(a,order)).body.code,'SUNLIGHT_EXPIRED');
  assert.equal(look().length,2);
});
test('访友阳光 · 满仓和写入失败都不消耗，回家后沿用原日限，访问记录不计入自家任务',async t=>{
  const x=await fixture(t),a=x.user('摘星'),b=x.user('海潮');
  x.friends(a,b);atFarm(x,a,b);
  const view=()=>x.store.getFarm(a.account,b.account,a.context).viewerResources.visitSun;
  const first=view().drops[0],order=stopAtSun(x,a,b,first);
  x.patchFarm(a,{sun:99});assert.equal((await x.request(a,order)).body.code,'SUNLIGHT_CAPACITY');
  assert.equal(view().drops[0].id,first.id);
  x.patchFarm(a,{sun:0});const before=x.snapshot();
  x.db.exec("CREATE TRIGGER deny_visit BEFORE UPDATE OF claimed_at ON farm_sunlight_drops BEGIN SELECT RAISE(ABORT,'pickup interrupted'); END");
  assert.throws(()=>x.store.farmAction(a.account,order,a.context),/pickup interrupted/);
  x.db.exec('DROP TRIGGER deny_visit');
  assert.equal(x.snapshot(),before);assert.equal(view().drops[0].id,first.id);
  for(let i=0;i<20;i++){
    if(i)x.advance(60000);
    const drop=view().drops[0],cmd=stopAtSun(x,a,b,drop);
    const r=await x.request(a,cmd);assert.equal(r.status,200);
    assert.equal(r.body.replayed,false);assert.equal(r.body.sunPickup.id,drop.id);
  }
  assert.equal(x.db.prepare("SELECT count(*) AS n FROM farm_receipts WHERE actor=? AND owner=? AND action='collectSun'").get(a.account,b.account).n,20);
  x.advance(60000);assert.deepEqual(view().drops,[]);
  atFarm(x,a);assert.deepEqual(x.store.getFarm(a.account).farm.sunDrops,[]);
  assert.equal(x.db.prepare("SELECT count(*) AS n FROM farm_task_events WHERE receipt_id IN(SELECT id FROM farm_receipts WHERE action='collectSun')").get().n,0);
  x.advance(86400000);assert.equal(x.store.getFarm(a.account).farm.sunDrops.length,1);
  assert.deepEqual(x.db.prepare('PRAGMA foreign_key_check').all(),[]);
});
test('访友阳光 · 老存档自己的球保留，回家 59 秒不补，60 秒可拾下一份',async t=>{
  const x=await fixture(t),a=x.user('玉兰'),b=x.user('清溪');
  x.friends(a,b);atFarm(x,a);
  const first=x.store.getFarm(a.account).farm.sunDrops[0];
  x.db.exec('DROP TABLE farm_visit_sunlight');
  const resumed=x.reopen();assert.equal(resumed.getFarm(a.account).farm.sunDrops[0].id,first.id);
  resumed.savePosition(a.account,{scene:'farm',visitOwner:'',x:first.x,y:first.y});
  const receipt=resumed.farmAction(a.account,{action:'collectSun',dropId:first.id});
  x.advance(59999);assert.equal(resumed.getFarm(a.account).farm.sunDrops.length,0);
  x.advance(1);const drops=resumed.getFarm(a.account).farm.sunDrops;
  assert.equal(drops.length,1);assert.notEqual(drops[0].id,first.id);
  assert.equal(resumed.farmAction(a.account,{action:'collectSun',dropId:first.id}).receiptId,receipt.receiptId);
  assert.equal(x.db.prepare('SELECT count(*) AS n FROM farm_visit_sunlight').get().n,0);
});
