const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {setup,makeFarm,settle,label,catalogue}=require('./farm-progress-harness.cjs');
const TASKS=[
  {id:'first-cotton',name:'初来乍到',action:'sow',cropId:'22000001',target:4,reward:{xp:4,coins:20}},
  {id:'first-sunlight',name:'阳光灿烂',action:'collectSun',target:1,reward:null},
  {id:'buy-water',name:'宝贵的水',action:'buyWater',target:1,reward:{xp:8,coins:50}},
  {id:'sun-missing',name:'晒晒太阳',action:'sun',target:1,reward:null}
];
const CATALOG={...catalogue,farmTasks:TASKS,rules:{...catalogue.rules,waterPurchase:{unitPrice:100,currency:'coins',maxQuantity:99,capacity:12},sunlight:{x:805,y:465,radius:75,quantity:1}}};
const dataFarm=()=>({...makeFarm(),tasks:TASKS.map((task,index)=>({...task,current:0,status:index?'locked':'active',canClaim:false})),sunDrops:[]});
const posts=e=>e.requests.filter(row=>row.options?.method==='POST');
const plain=value=>JSON.parse(JSON.stringify(value));
const error=(message,code)=>Object.assign(Error(message),{code});
async function loaded(farm=dataFarm()){const e=setup({catalog:CATALOG});await e.load(farm);return e;}
function waterAck(e,req,farm,extra={}){const id=randomUUID(),quantity=req.options.body.quantity;e.ack(req,farm,{receiptId:id,waterPurchase:{id,requestId:req.options.body.requestId,quantity,cost:quantity*100,createdAt:e.now},...extra});}
function groundSun(farm){farm.sunDrops=[{id:randomUUID(),x:805,y:465,expiresAt:220000}];return farm.sunDrops[0];}

test('task drawer uses server progress, cannot claim active/locked tasks, and preserves unknown reward types',async()=>{
  const farm=dataFarm();farm.tasks[0].current=3;const e=await loaded(farm);e.api.showTasks();assert.equal(e.get('.farm-task-name').textContent,'初来乍到');assert.equal(e.get('.farm-task-progress').textContent,'3 / 4');assert.equal(e.get('.farm-task-claim').disabled,true);e.get('.farm-task-claim').click();assert.equal(posts(e).length,0);
  label(e,'下一个农场任务').click();assert.equal(e.get('.farm-task-name').textContent,'阳光灿烂');assert.equal(e.get('.farm-task-reward-unknown').textContent,'奖励尚未确认');assert.equal(e.get('.farm-task-claim').disabled,true);assert.equal(e.get('.farm-task-status').textContent,'完成前一个任务后开启');assert.equal(posts(e).length,0);
  label(e,'下一个农场任务').click();label(e,'下一个农场任务').click();assert.equal(e.get('.farm-task-name').textContent,'晒晒太阳');assert.equal(e.get('.farm-task-reward-unknown').textContent,'奖励尚未确认');assert.equal(label(e,'下一个农场任务').disabled,true);
});

test('a real task claim waits for matching acknowledgement and cannot double-submit',async()=>{
  const farm=dataFarm();farm.tasks[0]={...farm.tasks[0],current:4,status:'ready',canClaim:true};const e=await loaded(farm);e.api.showTasks();e.get('.farm-task-claim').click();e.get('.farm-task-claim').click();const req=posts(e)[0];assert.deepEqual(plain(req.options.body),{action:'claimTask',taskId:'first-cotton'});assert.equal(req.options.adoptProfile,false);assert.equal(e.profile.coins,3000);assert.equal(e.get('.farm-task-progress').textContent,'4 / 4');assert.equal(posts(e).length,1);
  const next={...farm,xp:4,tasks:farm.tasks.map((task,index)=>index===0?{...task,status:'claimed',canClaim:false}:index===1?{...task,status:'active'}:task)};e.ack(req,next,{profile:{...e.profile,coins:3020,revision:2},receiptId:randomUUID(),taskId:'first-cotton',reward:{xp:4,coins:20}});await settle();assert.equal(e.profile.coins,3020);assert.equal(e.get('.farm-task-dialog'),null);
  assert.match(e.get('.farm-task-payout').textContent,/农场经验\+4.*盒币\+20/);
  e.runTimeout(1880);assert.equal(e.get('.farm-task-payout'),null);
  label(e,'任务').click();assert.equal(e.get('.farm-task-name').textContent,'阳光灿烂');
  label(e,'上一个农场任务').click();assert.equal(e.get('.farm-task-claim').textContent,'已领取');assert.equal(e.get('.farm-task-claim').disabled,true);assert.equal(e.get('.farm-xp-value').textContent,'4');
});

test('an ambiguous task claim rereads actual state without a second automatic reward request',async()=>{
  const farm=dataFarm();farm.tasks[0]={...farm.tasks[0],current:4,status:'ready',canClaim:true};const e=await loaded(farm);e.api.showTasks();e.get('.farm-task-claim').click();posts(e)[0].reject(Error('回执中断'));await settle();const reading=e.requests.at(-1);assert.equal(reading.url,'/api/farm');assert.equal(posts(e).length,1);assert.equal(e.profile.coins,3000);
  e.ack(reading,{...farm,tasks:farm.tasks.map((task,index)=>index===0?{...task,status:'claimed',canClaim:false}:task)},{profile:{...e.profile,coins:3020,revision:2}});await settle();assert.equal(e.get('.farm-task-claim').disabled,true);assert.equal(e.get('.farm-task-status').textContent,'奖励已领取');assert.equal(posts(e).length,1);
});

test('a mismatched task receipt does not adopt wallet or rewards, and reconciles from GET',async()=>{
  const farm=dataFarm();farm.tasks[0]={...farm.tasks[0],current:4,status:'ready',canClaim:true};const e=await loaded(farm);e.api.showTasks();e.get('.farm-task-claim').click();e.ack(posts(e)[0],farm,{profile:{...e.profile,coins:9000,revision:9},receiptId:randomUUID(),taskId:'wrong-task',reward:{xp:4,coins:20}});await settle();assert.equal(e.profile.coins,3000);assert.match(e.get('.farm-notice').textContent,/回执/);assert.equal(e.requests.at(-1).url,'/api/farm');
});

test('water quantity validates integers, actual capacity and funds before any purchase',async()=>{
  const farm=dataFarm();farm.water=10;const e=await loaded(farm);e.api.showWater();assert.equal(e.get('.farm-water-input').value,'1');assert.equal(e.get('.farm-water-cost').textContent,'需要花费 100 盒币');label(e,'增加购水数量').click();assert.equal(e.get('.farm-water-input').value,'2');assert.equal(label(e,'增加购水数量').disabled,true);
  for(const value of ['3','100','1.5','-1','0','','NaN','2e0']){const input=e.get('.farm-water-input');input.value=value;input.emit('input');assert.equal(e.get('.farm-water-buy').disabled,true,value);input.emit('keydown',{key:'Enter'});assert.equal(posts(e).length,0,value);}
  e.get('.farm-water-input').value='1';e.get('.farm-water-input').emit('input');e.setProfile({...e.profile,coins:99,revision:2});assert.equal(e.get('.farm-water-buy').disabled,true);assert.equal(e.get('.farm-water-warning').textContent,'盒币不足');assert.equal(posts(e).length,0);
});

test('buying water uses a stable UUID and changes resource and coins only after canonical server receipt',async()=>{
  const farm=dataFarm(),e=await loaded(farm);e.api.showWater();label(e,'增加购水数量').click();e.get('.farm-water-buy').click();const req=posts(e)[0];assert.match(req.options.body.requestId,/^[a-f0-9-]{36}$/);assert.deepEqual(plain({...req.options.body,requestId:'ID'}),{action:'buyWater',quantity:2,requestId:'ID'});assert.equal(req.options.adoptProfile,false);assert.equal(e.profile.coins,3000);assert.equal(e.get('.farm-water').textContent,'8');assert.equal(e.get('.farm-water-buy').disabled,true);e.get('.farm-water-buy').click();assert.equal(posts(e).length,1);
  waterAck(e,req,{...farm,water:10},{profile:{...e.profile,coins:2800,revision:2}});await settle();assert.equal(e.profile.coins,2800);assert.equal(e.get('.farm-water').textContent,'10');assert.equal(e.api.visible,false);
  e.api.showWater();e.get('.farm-water-buy').click();assert.notEqual(posts(e).at(-1).options.body.requestId,req.options.body.requestId);
});

test('failed water retries preserve quantity nonce across closing while different quantity receives a new nonce',async()=>{
  const e=await loaded();e.api.showWater();label(e,'增加购水数量').click();e.get('.farm-water-buy').click();const first=posts(e)[0];first.reject(Error('连接中断'));await settle();assert.equal(e.profile.coins,3000);label(e,'关闭').click();e.api.showWater();assert.equal(e.get('.farm-water-input').value,'2');e.get('.farm-water-buy').click();const retry=posts(e).at(-1);assert.equal(retry.options.body.requestId,first.options.body.requestId);retry.reject(Error('仍未确认'));await settle();label(e,'增加购水数量').click();e.get('.farm-water-buy').click();assert.equal(posts(e).at(-1).options.body.quantity,3);assert.notEqual(posts(e).at(-1).options.body.requestId,first.options.body.requestId);
});

test('an ambiguous committed water purchase can be confirmed with the same nonce even when wallet is now empty',async()=>{
  const farm=dataFarm();farm.water=11;const e=await loaded(farm);e.setProfile({...e.profile,coins:100,revision:2});e.api.showWater();e.get('.farm-water-buy').click();const first=posts(e)[0];e.setProfile({...e.profile,coins:0,revision:3});first.reject(Error('响应丢失'));await settle();e.api.refresh();await settle();e.ack(e.requests.at(-1),{...farm,water:12});await settle();assert.equal(e.get('.farm-water-buy').disabled,false);assert.equal(e.get('.farm-water-buy').textContent,'重试确认');e.get('.farm-water-buy').click();const retry=posts(e).at(-1);assert.equal(retry.options.body.requestId,first.options.body.requestId);waterAck(e,retry,{...farm,water:12});await settle();assert.equal(e.profile.coins,0);assert.equal(e.get('.farm-water').textContent,'12');assert.equal(e.api.visible,false);
});

test('malformed water receipt cannot adopt unrelated profile or close the quantity dialog',async()=>{
  const farm=dataFarm(),e=await loaded(farm);e.api.showWater();e.get('.farm-water-buy').click();const req=posts(e)[0];waterAck(e,req,{...farm,water:9},{profile:{...e.profile,coins:2900,revision:2},waterPurchase:{id:randomUUID(),requestId:randomUUID(),quantity:1,cost:100}});await settle();assert.equal(e.profile.coins,3000);assert.equal(e.get('.farm-water').textContent,'8');assert.ok(e.get('.farm-water-dialog'));assert.match(e.get('.farm-notice').textContent,/购水回执/);e.get('.farm-water-buy').click();assert.equal(posts(e).at(-1).options.body.requestId,req.options.body.requestId);
});

test('sunlight pickup first walks actual avatar and then waits server movement-saved acknowledgement',async()=>{
  const farm=dataFarm(),drop=groundSun(farm),e=await loaded(farm);label(e,'拾取地上的阳光').click();assert.deepEqual(plain({x:e.moves[0].x,y:e.moves[0].y,instant:e.moves[0].instant}),{x:780,y:400,instant:false});assert.equal(posts(e).length,0);assert.equal(e.saves.length,0);assert.ok(e.get('.farm-sun-walking'));e.arrive();await settle();assert.deepEqual(plain(e.saves[0].options),{wait:true});assert.equal(posts(e).length,0);assert.equal(e.get('.farm-sun').textContent,'8');e.saves[0].resolve(true);await settle();assert.equal(posts(e).length,1);const req=posts(e)[0];assert.deepEqual(plain(req.options.body),{action:'collectSun',dropId:drop.id});assert.equal(e.get('.farm-sun').textContent,'8');assert.ok(e.get('.farm-sun-drop'));e.ack(req,{...farm,sun:9,sunDrops:[]},{receiptId:randomUUID(),sunPickup:{id:drop.id,quantity:1,createdAt:e.now}});await settle();assert.equal(e.get('.farm-sun').textContent,'9');assert.equal(e.get('.farm-sun-drop'),null);
});

test('failed, rejected or legacy send-only movement confirmation never requests sunlight rewards',async()=>{
  for(const kind of ['false','reject','legacy']){const farm=dataFarm();groundSun(farm);const e=await loaded(farm);if(kind==='legacy')e.context.BoxOnline.flushMovement=()=>true;label(e,'拾取地上的阳光').click();e.arrive();await settle();if(kind==='false')e.saves[0].resolve(false);if(kind==='reject')e.saves[0].reject(Error('断线'));await settle();assert.equal(posts(e).length,0,kind);assert.equal(e.get('.farm-sun').textContent,'8',kind);assert.equal(e.get('.farm-sun-walking'),null,kind);assert.equal(label(e,'拾取地上的阳光').disabled,false,kind);}
});

test('cancel, opening another farm window and walking timeout invalidate the pending arrival',async()=>{
  for(const kind of ['cancel','water','timeout']){const farm=dataFarm();groundSun(farm);const e=await loaded(farm);label(e,'拾取地上的阳光').click();const arrival=e.moves[0].options.onArrival;if(kind==='cancel')label(e,'取消拾取阳光').click();if(kind==='water')e.api.showWater();if(kind==='timeout')e.runTimeout(20000);await arrival();await settle();assert.equal(posts(e).length,0,kind);assert.equal(e.saves.length,0,kind);assert.equal(e.get('.farm-sun-walking'),null,kind);assert.ok(e.ui.stops>=2,kind);}
});

test('sunlight expiry and capacity cannot be converted into local resource grants',async()=>{
  const farm=dataFarm();groundSun(farm);farm.sun=12;const e=await loaded(farm);label(e,'拾取地上的阳光').click();assert.equal(e.moves.length,0);assert.equal(posts(e).length,0);assert.equal(e.get('.farm-sun').textContent,'12');e.tick(121000);assert.equal(e.get('.farm-sun-drop'),null);assert.equal(posts(e).length,0);
  const other=dataFarm(),drop=groundSun(other),a=await loaded(other);label(a,'拾取地上的阳光').click();a.tick(121000);await a.arrive();await settle();assert.equal(a.saves.length,0);assert.equal(posts(a).length,0);assert.match(a.get('.farm-notice').textContent,/消失/);assert.equal(drop.id.length,36);
});

test('leaving or changing farm owner during awaited movement cancels pickup without reviving old UI',async()=>{
  for(const kind of ['leave','owner']){const farm=dataFarm();groundSun(farm);const e=await loaded(farm);label(e,'拾取地上的阳光').click();e.arrive();await settle();if(kind==='leave')e.scene('home');else e.api.setOwner('TEST-2');e.saves[0].resolve(true);await settle();assert.equal(posts(e).length,0,kind);assert.equal(e.get('.farm-sun-walking'),null,kind);assert.equal(e.get('.farm-sun-drop'),null,kind);if(kind==='leave')assert.equal(e.get('#farmLayer'),null);}
});

test('former account reads, writes and sunlight confirmations cannot adopt or reward a new account',async()=>{
  for(const operation of ['read','water','sun']){const farm=dataFarm();if(operation==='sun')groundSun(farm);const e=await loaded(farm);let req;if(operation==='read'){e.api.refresh();await settle();req=e.requests.at(-1);}if(operation==='water'){e.api.showWater();e.get('.farm-water-buy').click();req=posts(e)[0];}if(operation==='sun'){label(e,'拾取地上的阳光').click();e.arrive();await settle();}
    const oldProfile=e.profile;e.setProfile({...oldProfile,account:'TEST-2',name:'新账号',coins:40,revision:1});if(operation==='sun')e.saves[0].resolve(true);else if(operation==='read')e.ack(req,{...farm,water:12},{profile:{...oldProfile,coins:9000,revision:99}});else waterAck(e,req,{...farm,water:9},{profile:{...oldProfile,coins:2900,revision:2}});await settle();assert.equal(e.profile.account,'TEST-2',operation);assert.equal(e.profile.coins,40,operation);assert.equal(e.get('#farmModal'),null,operation);assert.equal(e.get('.farm-sun-drop'),null,operation);assert.equal(e.get('.farm-owner').textContent,'新账号的农场',operation);if(operation==='sun')assert.equal(posts(e).length,0);}
});

test('a late water acknowledgement after owner switch cannot turn the visited farm into your own',async()=>{
  const farm=dataFarm(),e=await loaded(farm);e.api.showWater();e.get('.farm-water-buy').click();const req=posts(e)[0];e.api.setOwner('TEST-2');waterAck(e,req,{...farm,water:9},{profile:{...e.profile,coins:2900,revision:2}});await settle();assert.equal(e.profile.coins,3000);assert.equal(e.requests.at(-1).url,'/api/farm?owner=TEST-2');const visited={...dataFarm(),owner:{account:'TEST-2',name:'真实好友'},water:4};groundSun(visited);e.ack(e.requests.at(-1),visited,{readOnly:true});await settle();assert.equal(e.get('.farm-owner').textContent,'真实好友的农场');assert.equal(e.get('.farm-water').textContent,'4');assert.equal(e.api.showWater(),false);assert.equal(e.get('.farm-sun-drop'),null);e.api.showTasks();assert.equal(e.get('.farm-task-claim').disabled,true);
});

test('a pre-water GET cannot restore consumed wallet, resource or task progress',async()=>{
  const farm=dataFarm(),e=await loaded(farm);e.api.refresh();await settle();const old=e.requests.at(-1);e.api.showWater();e.get('.farm-water-buy').click();waterAck(e,posts(e)[0],{...farm,water:9},{profile:{...e.profile,coins:2900,revision:2}});await settle();e.ack(old,farm,{profile:{...e.profile,coins:3000,revision:1}});await settle();assert.equal(e.profile.coins,2900);assert.equal(e.get('.farm-water').textContent,'9');
});

test('task and water windows stop avatar motion, close tutorials/orders, and Escape never writes',async()=>{
  const e=await loaded();e.api.showTasks();assert.ok(e.ui.stops>0);assert.ok(e.ui.guideClose>0);assert.ok(e.ui.deliveryClose>0);e.api.showWater();assert.equal(e.get('.farm-task-dialog'),null);assert.ok(e.get('.farm-water-dialog'));e.get('#farmModal').emit('keydown',{key:'Escape'});assert.equal(e.api.visible,false);assert.equal(posts(e).length,0);assert.equal(e.profile.coins,3000);
});

test('original truck and guide art has actual entry buttons, with visitor requests denied',async()=>{
  const e=await loaded();label(e,'农场攻略').click();label(e,'农场送货').click();assert.equal(e.ui.guide,1);assert.equal(e.ui.delivery,1);assert.equal(posts(e).length,0);e.api.setOwner('TEST-2');await settle();e.ack(e.requests.at(-1),{...dataFarm(),owner:{account:'TEST-2',name:'朋友'}});await settle();label(e,'农场攻略').click();label(e,'农场送货').click();assert.equal(e.ui.guide,1);assert.equal(e.ui.delivery,1);assert.match(e.get('.farm-notice').textContent,/自己的农场/);assert.equal(posts(e).length,0);
});

test('source task text uses DOM text and needs-water/sun visuals reflect acknowledged plot metadata',async()=>{
  const farm=dataFarm();farm.tasks[0].name='<img onerror=bad>';farm.plots[0]={...farm.plots[0],cropId:'22000002',needsWater:true,needsSun:true,plantedAt:100000,readyAt:200000};const e=await loaded(farm);e.api.showTasks();assert.equal(e.get('.farm-task-name').textContent,'<img onerror=bad>');assert.equal(e.get('.farm-task-dialog').querySelectorAll('img').length,0);label(e,'关闭').click();assert.equal(e.get('.farm-needs-care').children.length,2);e.get('[data-plot="0"]').click();assert.match(e.get('.farm-plant-needs').textContent,/需要水.*需要阳光/);assert.equal(posts(e).length,0);
});

test('newly confirmed server reward replaces a cached unknown task without hardcoded reward inference',async()=>{
  const farm=dataFarm();farm.tasks[0]={...farm.tasks[0],status:'claimed'};farm.tasks[1]={...farm.tasks[1],status:'complete',current:1};farm.tasks[2]={...farm.tasks[2],status:'claimed'};farm.tasks[3]={...farm.tasks[3],status:'active'};const e=await loaded(farm);e.api.showTasks();assert.equal(e.get('.farm-task-name').textContent,'晒晒太阳');assert.equal(e.get('.farm-task-reward-unknown').textContent,'奖励尚未确认');
  e.api.refresh();await settle();const next={...farm,tasks:farm.tasks.map(task=>task.id==='sun-missing'?{...task,reward:{xp:12,coins:50},current:1,status:'ready',canClaim:true}:task)};e.ack(e.requests.at(-1),next);await settle();assert.equal(e.get('.farm-task-reward-unknown'),null);assert.equal(e.get('.farm-task-claim').disabled,false);assert.match(e.get('.farm-task-rewards').textContent,/12.*50/);e.get('.farm-task-claim').click();const req=posts(e)[0];assert.deepEqual(plain(req.options.body),{action:'claimTask',taskId:'sun-missing'});e.ack(req,{...next,tasks:next.tasks.map(t=>t.id==='sun-missing'?{...t,status:'claimed',canClaim:false}:t)},{receiptId:randomUUID(),taskId:'sun-missing',reward:{xp:12,coins:50}});await settle();assert.equal(e.profile.coins,3000); // test ACK contains the actual unchanged wallet; no client +50.
});

test('an unexpected farm owner is rejected before its profile or sunlight controls are adopted',async()=>{
  const farm=dataFarm(),e=await loaded(farm);e.api.refresh();await settle();const wrong={...farm,owner:{account:'UNKNOWN-OWNER',name:'错误主人'},water:12};groundSun(wrong);e.ack(e.requests.at(-1),wrong,{profile:{...e.profile,coins:9999,revision:99}});await settle();assert.equal(e.profile.coins,3000);assert.equal(e.get('.farm-owner').textContent,'种田小盒子的农场');assert.equal(e.get('.farm-water').textContent,'8');assert.equal(e.get('.farm-sun-drop'),null);assert.match(e.get('.farm-notice').textContent,/归属/);
});

test('crystal task counts real stage events rather than copying an existing crystal wallet',async()=>{
  const farm=dataFarm();farm.magicCrystals=99;farm.tasks.push({id:'collect-crystal',name:'魔法水晶',action:'collectCrystal',target:5,current:3,reward:{xp:20,coins:70},status:'active',canClaim:false});farm.tasks=farm.tasks.map(task=>task.id==='collect-crystal'?task:{...task,status:'claimed'});const e=await loaded(farm);e.api.showTasks();assert.equal(e.get('.farm-task-name').textContent,'魔法水晶');assert.equal(e.get('.farm-task-progress').textContent,'3 / 5');assert.ok(e.get('.farm-crystal-icon'));assert.equal(e.get('.farm-task-claim').disabled,true);assert.match(e.get('.farm-task-description').textContent,/照料.*5.*魔法水晶/);assert.equal(posts(e).length,0);
});

test('plain HTTP origins can create secure UUID purchase nonces without crypto.randomUUID',async()=>{
  const e=await loaded();e.context.crypto={getRandomValues(bytes){for(let i=0;i<bytes.length;i++)bytes[i]=i;return bytes;}};e.api.showWater();e.get('.farm-water-buy').click();const id=posts(e)[0].options.body.requestId;assert.equal(id,'00010203-0405-4607-8809-0a0b0c0d0e0f');assert.equal(posts(e).length,1);
});

test('shared close hook removes the farm modal or pending pickup without removing actual farm state',async()=>{
  const farm=dataFarm();groundSun(farm);const e=await loaded(farm);e.api.showTasks();e.api.close();assert.equal(e.get('#farmModal'),null);assert.equal(e.api.active,true);label(e,'拾取地上的阳光').click();const arrival=e.moves[0].options.onArrival;e.api.close();await arrival();assert.equal(e.get('.farm-sun-walking'),null);assert.equal(e.saves.length,0);assert.equal(posts(e).length,0);assert.equal(e.get('.farm-water').textContent,'8');
});

test('episode 2 task picture finds the multi-yield potato page, never buys automatically and cannot pay early',async()=>{
  const catalog={...CATALOG,seeds:[...Array.from({length:12},(_,i)=>({...catalogue.crops[0],id:String(i)})),{id:'seed-e2-potato-multi',variant:'multi',level:1,name:'多产土豆',image:'/legacy/life/episode2/seed-potato-v1.png',cropId:'22000003',seedPrice:98,growthMs:21600000}]};
  const farm=dataFarm(),e=setup({catalog});
  const task={id:'local-farm-new-potato',action:'buy',name:'新品上架',cropId:'22000003',seedId:catalog.seeds.at(-1).id,status:'active',canClaim:false,quantity:2,current:1,target:2,reward:{xp:30,coins:100}};
  farm.tasks=[...farm.tasks.map(item=>({...item,status:'claimed'})),task];await e.load(farm);
  e.api.showTasks();assert.equal(e.get('.farm-task-name').textContent,'新品上架');
  assert.match(e.get('.farm-task-description').textContent,/多产土豆.*2 瓶/);
  assert.equal(e.get('.farm-task-target').textContent,'购买多产土豆种子');assert.equal(e.get('.farm-task-progress').textContent,'1 / 2');
  assert.equal(e.get('.farm-task-claim').disabled,true);
  const picture=e.get('.farm-task-seed');assert.equal(picture.children.length,2);picture.click();
  assert.equal(e.get('.farm-task-dialog'),null);assert.ok(e.get('.farm-market-target'));
  assert.equal(e.get('.farm-market-target').getAttribute('aria-label'),'购买多产土豆种子');assert.equal(posts(e).length,0);
  e.api.close();picture.click();assert.equal(e.get('.farm-market-grid'),null);
  e.api.refresh();await settle();e.ack(e.requests.at(-1),{...farm,tasks:[{...task,status:'ready',current:2,canClaim:true}]});await settle();
  e.api.showTasks();assert.equal(e.get('.farm-task-claim').disabled,false);assert.equal(e.get('.farm-task-seed').disabled,true);
  e.get('.farm-task-claim').click();assert.deepEqual(plain(posts(e)[0].options.body),{action:'claimTask',taskId:task.id});
});

const bothBoards=()=>({...dataFarm(),level:8,xp:175,sun:42,water:34,challengeTasks:[
  {id:'sunshine',name:'阳光普照（一）',action:'collectSun',current:10,target:10,status:'ready',canClaim:true,reward:{xp:20,coins:50}},
  {id:'harvest',name:'大丰收（一）',action:'harvest',current:0,target:8,status:'locked',canClaim:false,reward:{xp:30,coins:100},
    goals:['22000004','22000002'].map(cropId=>({cropId,current:0,target:4}))}
]});

test('parallel badges select their own tasks and show independent ready, unread and done states',async()=>{
  const farm=bothBoards(),e=await loaded(farm),other=label(e,'进阶农场任务');
  assert.equal(label(e,'任务').dataset.mark,'new');assert.equal(other.dataset.mark,'ready');assert.equal(other.hidden,false);
  other.click();assert.equal(e.get('.farm-task-name').textContent,'阳光普照（一）');
  assert.equal(e.get('.farm-task-progress').dataset.done,'true');
  assert.match(e.get('.farm-task-description').textContent,/拾取10个阳光/);
  assert.match(e.get('.farm-task-picture').style.backgroundImage,/farm-sun\.svg/);
  const stale=e.get('.farm-task-claim');label(e,'下一个农场任务').click();stale.click();
  assert.equal(posts(e).length,0);assert.equal(e.get('.farm-task-claim').disabled,true);
  label(e,'关闭').click();label(e,'任务').click();assert.equal(e.get('.farm-task-name').textContent,'初来乍到');
  label(e,'关闭').click();assert.equal(label(e,'任务').dataset.mark,'');assert.equal(other.dataset.mark,'ready');
  other.click();e.get('.farm-task-claim').click();const req=posts(e)[0];
  assert.deepEqual(plain(req.options.body),{action:'claimTask',taskId:'sunshine'});
  const [first,last]=farm.challengeTasks;
  e.ack(req,{...farm,xp:195,challengeTasks:[{...first,status:'claimed',canClaim:false},
    {...last,status:'active',current:5,goals:last.goals.map((g,i)=>({...g,current:i?1:4}))}]},
    {receiptId:randomUUID(),taskId:first.id,reward:first.reward,profile:{...e.profile,coins:3050,revision:2}});
  await settle();assert.equal(e.get('.farm-task-dialog'),null);assert.equal(e.profile.coins,3050);
  assert.match(e.get('.farm-task-payout').textContent,/\+20.*\+50/);
  assert.equal(other.dataset.mark,'new');other.click();assert.equal(other.dataset.mark,'');
  assert.equal(e.get('.farm-task-name').textContent,'大丰收（一）');
  assert.match(e.get('.farm-task-description').textContent,/4棵.*水稻.*4棵.*草莓/);
  const papers=e.get('.farm-task-dialog').querySelectorAll('.farm-task-paper');
  assert.equal(papers.length,2);
  assert.deepEqual(papers.map(row=>row.querySelector('.farm-task-target').textContent),['收获水稻','收获草莓']);
  assert.deepEqual(papers.map(row=>row.querySelector('.farm-task-progress').textContent),['4 / 4','1 / 4']);
  assert.deepEqual(papers.map(row=>row.querySelector('.farm-task-progress').dataset.done),['true','false']);
  assert.equal(e.get('.farm-task-claim').disabled,true);assert.equal(posts(e).length,1);
});

test('no payout on a missing claimed state, late owner switch or visitor click',async()=>{
  const locked=await loaded();assert.equal(label(locked,'进阶农场任务').hidden,true);
  for(const switched of [true,false]){
    const farm=bothBoards(),e=await loaded(farm),button=label(e,'进阶农场任务');
    button.click();e.get('.farm-task-claim').click();const req=posts(e)[0];
    if(switched){e.api.setOwner('friend');await settle();}
    e.ack(req,farm,{receiptId:randomUUID(),taskId:'sunshine',reward:farm.challengeTasks[0].reward,profile:{...e.profile,coins:3050,revision:2}});
    await settle();assert.equal(e.get('.farm-task-payout'),null);
    assert.equal(e.profile.coins,3000);assert.equal(posts(e).length,1);
    if(switched){
      e.ack(e.requests.at(-1),{...farm,owner:{account:'friend',name:'朋友'}},{readOnly:true});await settle();
      assert.equal(button.hidden,true);button.click();assert.equal(e.get('.farm-task-dialog'),null);
      assert.equal(label(e,'任务').dataset.mark,'');
    }else assert.match(e.get('.farm-notice').textContent,/回执/);
  }
});

test('sun above the free ceiling can be picked at the actual landing and is animated only once',async()=>{
  const farm=bothBoards(),drop=groundSun(farm);drop.x=478;drop.y=436;
  const e=setup({catalog:{...CATALOG,rules:{...CATALOG.rules,farm:{maxSun:99}}}});await e.load(farm);
  assert.ok(e.get('.farm-sun-arriving'));label(e,'拾取地上的阳光').click();
  assert.equal(e.get('.farm-sun-arriving'),null);assert.deepEqual([e.moves[0].x,e.moves[0].y],[453,371]);
  e.arrive();await settle();e.saves[0].resolve(true);await settle();
  assert.deepEqual(plain(posts(e)[0].options.body),{action:'collectSun',dropId:drop.id});
  e.ack(posts(e)[0],{...farm,sun:43,sunDrops:[]},{receiptId:randomUUID(),sunPickup:{id:drop.id,quantity:1}});
  await settle();assert.equal(e.get('.farm-sun-drop'),null);assert.match(e.get('.farm-sun').textContent,/43/);
  assert.equal(e.get('.farm-pick-number').textContent,'阳光 +1');
  assert.equal(e.get('.farm-pick-burst').style.left,'478px');
});

test('unread task marks survive a tab reload by player, without writing rewards or progression',async()=>{
  const saved=new Map(),storage={getItem:key=>saved.get(key),setItem:(k,v)=>saved.set(k,v)};
  const farm=bothBoards(),first=setup({catalog:CATALOG});
  first.context.sessionStorage=storage;await first.load(farm);
  label(first,'任务').click();assert.equal(saved.size,1);assert.deepEqual([...saved.values()],['1']);
  const second=setup({catalog:CATALOG});second.context.sessionStorage=storage;
  await second.load(farm);assert.equal(label(second,'任务').dataset.mark,'');
  assert.equal(label(second,'进阶农场任务').dataset.mark,'ready');assert.equal(posts(second).length,0);
  assert.equal(second.profile.coins,3000);
});
