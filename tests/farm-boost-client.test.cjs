const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {setup,makeFarm,settle,label}=require('./farm-progress-harness.cjs');
const copy=value=>JSON.parse(JSON.stringify(value));
const POSTS=e=>e.requests.filter(row=>row.options?.method==='POST');
function garden(overrides={}){
 const farm={...makeFarm(),magicCrystals:2,boostRules:{maxAttempts:5,maxBonus:10,crystalCost:1,requiresPlantIdentity:true,allowedOnMature:false}};
 farm.plots[0]={...farm.plots[0],cropId:'22000002',plantedAt:10000,readyAt:150000,stage:1,ready:false,canBoost:true,boostBonus:0,boostAttempts:0,boostRemainingAttempts:5,growthRules:{yield:9,careWaterYieldBonus:0,careSunYieldBonus:0},...overrides};return farm;
}
async function opened(farm=garden()){const e=setup();await e.load(farm);e.get('[data-plot="0"]').click();return e;}
function ack(e,req,farm,patch={}){
 const b={plot:0,cropId:'22000002',plantedAt:10000,success:false,rolledBonus:0,addedBonus:0,totalBonus:0,attempts:1,crystalCost:1,crystalDelta:-1};
 e.ack(req,farm,{receiptId:randomUUID(),requestId:req.options.body.requestId,replayed:false,boost:b,message:'增产未成功，消耗1颗水晶',...patch});
}

test('成熟后保留增产和收获入口，禁用新的射线',async()=>{
 const e=await opened(garden({ready:true,boostBonus:2,growthRules:{yield:2,careWaterYieldBonus:0,careSunYieldBonus:0}}));
 assert.match(e.get('.farm-yield').textContent,/基础收获 2/);assert.match(e.get('.farm-yield').textContent,/缩短成长时间/);assert.doesNotMatch(e.get('.farm-yield').textContent,/可以增产/);
 assert.ok(label(e,'收获草莓'));assert.ok(e.get('.farm-boost').disabled);assert.match(e.get('.farm-boost-hint').textContent,/成熟后不能照射/);
 assert.match(e.get('.farm-boost-summary').textContent,/加产 \+2/);assert.equal(POSTS(e).length,0);
});
test('one boost waits for a real nonce receipt; failure consumes a crystal only after acknowledgement',async()=>{
 const farm=garden(),e=await opened(farm);e.get('.farm-boost').click();e.get('.farm-boost').click();const req=POSTS(e)[0];
 assert.deepEqual(copy({...req.options.body,requestId:'NONCE'}),{action:'boost',plot:0,requestId:'NONCE',cropId:'22000002',plantedAt:10000});assert.match(req.options.body.requestId,/^[a-f0-9-]{36}$/);assert.equal(req.options.adoptProfile,false);assert.equal(POSTS(e).length,1);assert.equal(e.profile.coins,3000);assert.equal(e.get('.farm-crystals').textContent,'2');
 const next=copy(farm);next.magicCrystals=1;next.plots[0].boostAttempts=1;next.plots[0].boostRemainingAttempts=4;ack(e,req,next);await settle();
 assert.equal(e.get('.farm-crystals').textContent,'1');assert.match(e.get('.farm-boost-summary').textContent,/加产 \+0/);assert.match(e.get('.farm-boost-summary').textContent,/1 \/ 5/);assert.equal(e.profile.coins,3000);assert.equal(e.get('.farm-boost').disabled,false);
});
test('空盆打开种子抽屉并收起射线。关抽屉点成熟株不耗晶',async()=>{
 const e=setup(),farm=garden({ready:true});await e.load(farm);
 e.get('.farm-crystals').click();assert.equal(e.get('#farmLayer').dataset.tool,'boost');
 e.get('[data-plot="1"]').click();assert.equal(e.get('#farmLayer').dataset.tool,'');
 e.api.closeDrawer();e.get('[data-plot="0"]').click();assert.ok(label(e,'收获草莓'));
 assert.equal(POSTS(e).length,0);
});
test('a successful boost updates only the acknowledged plant; producing inventory still requires harvest',async()=>{
 const farm=garden(),e=await opened(farm);e.get('.farm-boost').click();const req=POSTS(e)[0],next=copy(farm);next.magicCrystals=1;next.plots[0].boostBonus=3;next.plots[0].boostAttempts=1;
 ack(e,req,next,{boost:{plot:0,cropId:'22000002',plantedAt:10000,success:true,rolledBonus:3,addedBonus:3,totalBonus:3,attempts:1,crystalCost:1,crystalDelta:-1},message:'增产成功，增加3份产量'});await settle();
 assert.match(e.get('.farm-boost-summary').textContent,/加产 \+3/);assert.equal(POSTS(e).length,1);assert.deepEqual(farm.produce,{});assert.equal(e.profile.coins,3000);assert.match(e.get('.farm-notice').textContent,/增加3份/);
});
test('malformed or foreign plant receipts never adopt wallet and retry keeps the original nonce',async()=>{
 for(const change of [b=>b.plantedAt++,b=>b.cropId='22000005',b=>b.plot=1,b=>b.crystalDelta=0,b=>b.success=true,b=>b.totalBonus=99]){
  const farm=garden(),e=await opened(farm);e.get('.farm-boost').click();const req=POSTS(e)[0],b={plot:0,cropId:'22000002',plantedAt:10000,success:false,rolledBonus:0,addedBonus:0,totalBonus:0,attempts:1,crystalCost:1,crystalDelta:-1};change(b);
  ack(e,req,{...farm,magicCrystals:99},{boost:b,profile:{...e.profile,coins:9999,revision:9}});await settle();assert.equal(e.profile.coins,3000);assert.equal(e.get('.farm-crystals').textContent,'2');assert.equal(e.requests.at(-1).url,'/api/farm');
  e.ack(e.requests.at(-1),farm);await settle();e.get('.farm-boost').click();assert.deepEqual(copy(POSTS(e).at(-1).options.body),{...copy(req.options.body),check:true});
 }
});
test('ambiguous committed boost can be confirmed with zero crystals and a server-disabled next attempt',async()=>{
 const farm=garden({boostAttempts:4,boostRemainingAttempts:1}),e=await opened(farm);e.get('.farm-boost').click();const req=POSTS(e)[0];req.reject(Error('连接中断'));await settle();
 const next=copy(farm);next.magicCrystals=0;next.plots[0].boostAttempts=5;next.plots[0].canBoost=false;next.plots[0].boostRemainingAttempts=0;e.ack(e.requests.at(-1),next);await settle();assert.equal(e.get('.farm-boost').disabled,false);
 label(e,'关闭').click();e.get('[data-plot="0"]').click();e.get('.farm-boost').click();const retry=POSTS(e).at(-1);assert.deepEqual(copy(retry.options.body),{...copy(req.options.body),check:true});
 ack(e,retry,next,{replayed:true,boost:{plot:0,cropId:'22000002',plantedAt:10000,success:false,rolledBonus:0,addedBonus:0,totalBonus:0,attempts:5,crystalCost:1,crystalDelta:-1}});await settle();assert.equal(e.get('.farm-boost').disabled,true);assert.equal(e.profile.coins,3000);
});
test('visitor, balance and server cap guards prevent requests; scene changes ignore late boost receipts',async()=>{
 for(const patch of [{canBoost:false},{canBoost:false,boostBonus:10},{canBoost:false,boostAttempts:5}]){const e=await opened(garden(patch));assert.equal(e.get('.farm-boost').disabled,true);e.get('.farm-boost').click();assert.equal(POSTS(e).length,0);}
 const farm=garden(),visitor=setup();await visitor.load(garden());visitor.api.setOwner('FRIEND');await settle();farm.owner={account:'FRIEND',name:'好友'};assert.equal(visitor.requests.at(-1).url,'/api/farm?owner=FRIEND');visitor.ack(visitor.requests.at(-1),farm);await settle();visitor.get('[data-plot="0"]').click();assert.equal(visitor.get('.farm-boost'),null);assert.equal(POSTS(visitor).length,0);
 const original=garden(),e=await opened(original);e.get('.farm-boost').click();const req=POSTS(e)[0];e.scene('home');ack(e,req,{...original,magicCrystals:1},{profile:{...e.profile,coins:9999,revision:8}});await settle();assert.equal(e.profile.coins,3000);assert.equal(e.api.active,false);
});
