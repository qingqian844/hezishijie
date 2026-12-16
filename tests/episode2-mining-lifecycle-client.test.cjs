'use strict';

// Observable DOM/request lifecycle with the real BoxAPI and controlled fetch.
// No HTTP socket, browser, rendering, SQLite, or production receipt is involved.
const test=require('node:test'),assert=require('node:assert/strict');
const {setup}=require('./helpers/mining-bank-client-harness.cjs');
const copy=value=>JSON.parse(JSON.stringify(value));
const LOOP_MS=1500;

async function fixture(t){const {miningCatalog}=await import('../server/mining-catalog.mjs');return setup(t,miningCatalog(),{scene:'dinosaur',stock:{}});}
function session(dig,overrides={}){return {id:'isolated-vm-mining-round',status:'active',sessionMode:'timed-round',targetMode:'free-point',startedAt:90000,expiresAt:300000,energy:100,position:{x:250,y:260,fromX:250,fromY:260,movedAt:90000,arrivalAt:90000},probe:{id:'isolated-vm-mineral-point',x:320,y:200},holes:[],dig,...overrides};}
const dig=(id='isolated-vm-dig',startedAt=97500,readyAt=120000)=>({id,startedAt,readyAt});
const posts=x=>x.requests.filter(request=>request.options.method==='POST');
const activeSprite=x=>{const node=x.get('.mining-robot-sprite');assert.ok(node,'current mine must expose its robot sprite');return node;};
const phase=ms=>((ms%LOOP_MS)+LOOP_MS)%LOOP_MS;
function delayMs(node){const match=/^(-?\d+(?:\.\d+)?)(ms|s)$/.exec(node.style.animationDelay);assert.ok(match,'an active sprite exposes its CSS animation phase offset');return Number(match[1])*(match[2]==='s'?1000:1);}
function hasPhase(node,elapsedFromDig,nodeAge=0){assert.equal(node.dataset.digging,'true');const delay=delayMs(node);assert.ok(delay<=0,'a resumed animation never waits for a positive delay');assert.ok(Math.abs(phase(-delay+nodeAge)-phase(elapsedFromDig))<0.00001,'the current sprite follows the server dig phase');}
function standing(x){const node=activeSprite(x);assert.equal(node.dataset.digging,'false');assert.equal(node.style.animationDelay,'');return node;}
function noAward(x){assert.equal(x.current.inventory.gems.length,0);assert.equal(x.get('.mining-cart'),null);}
function packet(x,s,stock={},profile=x.current,extra={}){return x.response(stock,profile,{mining:x.state(stock,s,profile.account),...extra});}
async function openMine(x,s,stock={},profile=x.current){const opening=x.api.openMine();await x.flush();const catalog=x.pending('/api/mining/catalog');if(catalog){const {miningCatalog}=await import('../server/mining-catalog.mjs');catalog.resolve(miningCatalog());await x.flush();}const read=x.pending('/api/mining');assert.ok(read,'opening uses a real BoxAPI mining GET');read.resolve(packet(x,s,stock,profile));await opening;await x.flush();}

test('a mid-dig server read resumes the source loop phase without another start or invented mineral',async t=>{
  const x=await fixture(t);await openMine(x,session(dig()));hasPhase(activeSprite(x),2500);assert.equal(posts(x).length,0);noAward(x);
  assert.ok(x.requests.every(request=>request.options.credentials==='same-origin'));assert.ok(x.requests.every(request=>request.url.startsWith('/api/')));
});

test('ordinary ticks keep the sprite and delay stable while profile and busy redraws preserve elapsed phase',async t=>{
  const x=await fixture(t);await openMine(x,session(dig()));const first=activeSprite(x);let delay=first.style.animationDelay,writes=0;
  Object.defineProperty(first.style,'animationDelay',{configurable:true,get(){return delay;},set(value){writes++;delay=value;}});
  x.tick(200);x.tick(100);await x.flush();assert.equal(activeSprite(x),first);assert.equal(writes,0);hasPhase(first,2800,300);
  x.context.BoxAPI.adopt(x.profile({},{revision:1,coins:3001}));const profiled=activeSprite(x);assert.notEqual(profiled,first);hasPhase(profiled,2800);
  x.label('停止并关闭采矿').click();const stop=x.pending('/api/mining/action');assert.equal(stop.body.action,'stop');const busy=activeSprite(x);assert.notEqual(busy,profiled);hasPhase(busy,2800);
  x.tick(230);x.context.BoxAPI.adopt(x.profile({},{revision:2,coins:3002}));hasPhase(activeSprite(x),3030);stop.resolve({code:'MINING_DIG_PENDING',message:'请先收取当前开采结果'},409);await x.flush();hasPhase(activeSprite(x),3030);noAward(x);assert.equal(posts(x).length,1);
});

test('readyAt stops animation before finish, and delayed or rejected settlement keeps the original retry without awarding stock',async t=>{
  const x=await fixture(t),d=dig('isolated-vm-ready-dig',99500,100500),s=session(d);await openMine(x,s);hasPhase(activeSprite(x),500);
  x.tick(499);await x.flush();assert.equal(activeSprite(x).dataset.digging,'true');assert.equal(posts(x).length,0);x.tick(1);await x.flush();standing(x);noAward(x);assert.equal(posts(x).length,0);
  x.tick(40);await x.flush();const finish=x.pending('/api/mining/action');assert.deepEqual(finish.body,{action:'finish',sessionId:s.id,digId:d.id});standing(x);noAward(x);
  x.tick(2300);await x.flush();assert.equal(posts(x).length,1);standing(x);noAward(x);finish.resolve({code:'INVENTORY_FULL',message:'矿石背包已满'},409);await x.flush();standing(x);noAward(x);assert.match(x.get('.mining-notice').textContent,/矿石背包已满/);
  x.tick(20000);await x.flush();assert.equal(posts(x).length,1);x.label('重试采矿操作').click();const retry=x.pending('/api/mining/action');assert.deepEqual(retry.body,finish.body);standing(x);noAward(x);
  const stock={'12038':1},profile=x.profile(stock,{revision:1});retry.resolve(packet(x,{...s,dig:null},stock,profile,{outcome:{item:{id:'12038',name:'花生石',quantity:1},receiptId:'isolated-vm-confirmed-finish'}}));await x.flush();standing(x);assert.equal(x.current.inventory.gems.length,1);assert.match(x.get('.mining-cart-copy').textContent,/花生石/);assert.equal(posts(x).length,2);
});

test('rereading the same dig retains its loop phase rather than treating the GET as a new dig',async t=>{
  const x=await fixture(t),s=session(dig('isolated-vm-same-dig',98234));await openMine(x,s);const first=activeSprite(x);hasPhase(first,1766);x.tick(275);await x.flush();
  const reading=x.api.refresh();await x.flush();x.pending('/api/mining').resolve(packet(x,s));await reading;await x.flush();const next=activeSprite(x);hasPhase(next,2041,next===first?275:0);assert.equal(posts(x).length,0);noAward(x);
});

test('after an acknowledged result the next real move and dig start an independent loop at zero',async t=>{
  const x=await fixture(t),first=session(dig('isolated-vm-first-dig',97500,100500));await openMine(x,first);x.tick(540);await x.flush();const finish=x.pending('/api/mining/action'),stock={'12038':1},profile=x.profile(stock,{revision:1});
  finish.resolve(packet(x,{...first,dig:null},stock,profile,{outcome:{item:{id:'12038',name:'花生石',quantity:1},receiptId:'isolated-vm-first-result'}}));await x.flush();standing(x);x.label('继续工作').click();assert.equal(x.get('.mining-cart'),null);
  x.get('.mining-ground').emit('click',{clientX:570,clientY:330});await x.flush();const move=x.pending('/api/mining/action');assert.deepEqual(move.body,{action:'move',sessionId:first.id,x:300,y:175});
  const moved={...first,dig:null,position:{x:300,y:175,fromX:250,fromY:260,movedAt:100540,arrivalAt:101040},probe:{id:'isolated-vm-next-point',x:300,y:175}};move.resolve(packet(x,moved,stock));await x.flush();x.tick(540);await x.flush();const start=x.pending('/api/mining/action');assert.deepEqual(start.body,{action:'dig',sessionId:first.id,probeId:moved.probe.id});
  start.resolve(packet(x,{...moved,dig:dig('isolated-vm-second-dig',101080,105580)},stock));await x.flush();hasPhase(activeSprite(x),0);assert.equal(x.current.inventory.gems.length,1);assert.equal(posts(x).length,3);assert.equal(x.get('.mining-cart'),null);
});

test('a future startedAt stays standing until its server time and then begins without an early result',async t=>{
  const x=await fixture(t);await openMine(x,session(dig('isolated-vm-future-dig',100600,105100)));standing(x);x.tick(599);await x.flush();standing(x);assert.equal(posts(x).length,0);x.tick(1);await x.flush();const started=activeSprite(x);hasPhase(started,0);x.tick(200);await x.flush();assert.equal(activeSprite(x),started);hasPhase(started,200,200);assert.equal(posts(x).length,0);noAward(x);
});

function leave(x,kind){if(kind==='scene')x.moveScope(1,'coffee2',{},1);else if(kind==='account')x.context.BoxAPI.adopt(x.profile({},{account:'9511002',revision:0}));else x.emit(kind==='logout'?'box:logout':'pagehide');}

test('scene, account, logout and pagehide discard a late active-dig GET without resurrecting animation or inventory',async t=>{
  for(const kind of ['scene','account','logout','pagehide']){
    const x=await fixture(t),s=session(dig());await openMine(x,s);const reading=x.api.refresh();await x.flush();const old=x.pending('/api/mining'),previous=copy(x.current);leave(x,kind);assert.equal(x.api.visible,false);assert.equal(x.get('.mining-robot-sprite'),null);const current=copy(x.current);
    old.resolve(packet(x,s,{'12038':99},{...previous,revision:100,coins:9999,inventory:{...previous.inventory,gems:Array.from({length:99},()=>['12038','花生石'])}}));await reading;await x.flush();assert.deepEqual(copy(x.current),current);assert.equal(x.api.visible,false);assert.equal(x.get('.mining-robot-sprite'),null);assert.equal(x.get('.mining-cart'),null);assert.equal(posts(x).length,0);
  }
});

test('late old finish receipts cannot replace a reopened mine after scene, account, logout or pagehide transitions',async t=>{
  for(const kind of ['scene','account','logout','pagehide']){
    const x=await fixture(t),s=session(dig('isolated-vm-old-finish',97500,100010));await openMine(x,s);x.tick(50);await x.flush();const old=x.pending('/api/mining/action'),previous=copy(x.current);assert.equal(old.body.action,'finish');leave(x,kind);assert.equal(x.get('.mining-robot-sprite'),null);
    if(kind==='scene')x.moveScope(1,'dinosaur',{},2);const fresh=session(dig('isolated-vm-new-window',100050,120000),{id:'isolated-vm-new-round'});await openMine(x,fresh);const before=copy(x.current),node=activeSprite(x);hasPhase(node,0);
    old.resolve(packet(x,{...s,dig:null},{'12038':1},{...previous,revision:100,coins:9999,inventory:{...previous.inventory,gems:[['12038','花生石']]}},{outcome:{item:{id:'12038',name:'花生石',quantity:1},receiptId:'isolated-vm-old-window-receipt'}}));await x.flush();assert.deepEqual(copy(x.current),before);assert.equal(activeSprite(x),node);hasPhase(node,0);assert.equal(x.get('.mining-cart'),null);assert.equal(x.get('.mining-notice'),null);assert.equal(posts(x).length,1);
  }
});

test('过期的银河七号有珍珠才显示续挖选择；先确认再补充，取消或双点不会多发请求',async t=>{
 const x=await fixture(t),p=x.profile({},{revision:x.current.revision+1});
 p.inventory.items=[['白珍珠','16013',3,2],['黑珍珠','16014',3,1]];
 const s=session(null,{status:'expired',startedAt:1,expiresAt:99999});
 await openMine(x,s,{},p);
 const white='白珍珠 × 2　+100 秒';
 assert.ok(x.label(white));x.label(white).click();x.label('再想想').click();assert.equal(posts(x).length,0);
 x.label('黑珍珠 × 1　+200 秒').click();const b=x.label('确定补充');b.click();b.click();await x.flush();
 const r=x.pending('/api/mining/action');assert.equal(posts(x).length,1);assert.deepEqual(r.body,{action:'pearl',sessionId:s.id,itemId:'16014'});
 const after=copy(p);after.inventory.items.pop();after.revision++;
 r.resolve(packet(x,session(null,{startedAt:100000,pearlUsed:true}),{},after,{pearl:{sessionId:s.id,itemId:'16014',ms:200000}}));await x.flush();
 assert.equal(x.current.inventory.items.length,1);assert.equal(x.get('.mining-cart'),null);assert.equal(x.label(white),undefined);
});
