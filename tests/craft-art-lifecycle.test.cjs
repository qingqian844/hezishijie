const test=require('node:test'),assert=require('node:assert/strict');
const {setup,settle}=require('./helpers/craft-client-fixture.cjs');
const FORGE='/legacy/life/episode2/craft-forge-box-v2.png',COMPLETE='/legacy/life/episode2/craft-complete-box-v2.png';
const phase=e=>e.get('.craft-presentation')?.dataset.phase;
const probe=(e,url)=>e.images.find(image=>image.src===url&&!image.className);
const posts=e=>e.requests.filter(request=>request.options?.method==='POST');
async function load(e){
  const {craftCatalog}=await import('../server/craft-catalog.mjs'),catalog=craftCatalog(),state={owner:{account:e.profile.account},materials:Object.fromEntries(catalog.materials.map(row=>[row.id,4])),recipes:catalog.recipes.map(row=>({id:row.id,owned:false,canCraft:true}))};
  const pending=e.api.open();await settle();const catalogRequest=e.requests.find(row=>row.url==='/api/craft/catalog');if(catalogRequest&&!catalogRequest.resolved){catalogRequest.resolved=true;catalogRequest.resolve(catalog);await settle();}e.requests.at(-1).resolve({profile:e.profile,craft:state});await pending;return state;
}
async function craft(e,state){
  e.button('打造卫生纸').click();const request=e.requests.at(-1),id=request.options.body.recipeId,data={requestId:request.options.body.requestId,receiptId:'real-ack-'+posts(e).length,item:{id,quantity:1},profile:{...e.profile,revision:e.profile.revision+1,coins:e.profile.coins-100,inventory:{...e.profile.inventory,caps:[[id,'卫生纸',0,'Infinity']]}},craft:{...state,recipes:state.recipes.map(row=>row.id===id?{...row,owned:true,canCraft:false}:row)}};
  request.resolve(data);await settle();return data;
}

test('open preloads both v2 PNGs before the first GET resolves without starting a transaction or effect',async()=>{
  const e=setup({imageMode:'manual'}),opening=e.api.open();
  assert.deepEqual(e.images.map(image=>image.src),[FORGE,COMPLETE]);assert.equal(e.requests[0].url,'/api/craft/catalog');assert.equal(posts(e).length,0);assert.equal(phase(e),undefined);assert.equal(e.timerCount,0);
  e.finishImage(probe(e,FORGE),'error');e.finishImage(probe(e,COMPLETE),'error');e.api.close();e.requests[0].reject(Error('closed'));await opening;assert.equal(e.get('#craftLayer'),null);
});

test('late PNG readiness updates only the current actor without resetting stage nodes or receipt deadlines',async()=>{
  const e=setup({imageMode:'manual'}),state=await load(e);assert.ok(probe(e,FORGE));assert.ok(probe(e,COMPLETE));await craft(e,state);
  const effect=e.get('.craft-presentation'),progress=e.get('.craft-progress');assert.equal(e.get('.craft-forge-box'),null);assert.match(e.document.body.textContent,/正在打造/);assert.equal(e.profile.coins,2618);assert.equal(e.profile.inventory.caps.length,1);
  e.advance(1200);e.finishImage(probe(e,FORGE));const forge=e.get('.craft-forge-box');assert.equal(forge.src,FORGE);assert.equal(forge.hidden,true);assert.equal(forge.style.animationDelay,'-1200ms');e.advance(600);e.finishImage(forge);assert.equal(forge.style.animationDelay,'-1800ms');assert.equal(forge.hidden,false);assert.equal(e.get('.craft-presentation'),effect);assert.equal(e.get('.craft-progress'),progress);assert.equal(e.timerCount,3);
  e.advance(649);assert.equal(phase(e),'crafting');e.advance(1);assert.equal(phase(e),'complete');const completeEffect=e.get('.craft-presentation'),title=e.get('.craft-complete-title'),papers=e.document.body.querySelectorAll('.craft-paper');e.advance(1000);e.finishImage(probe(e,COMPLETE));const image=e.get('.craft-complete-box');e.finishImage(image);assert.equal(image.hidden,false);assert.equal(e.get('.craft-presentation'),completeEffect);assert.equal(e.get('.craft-complete-title'),title);assert.deepEqual(e.document.body.querySelectorAll('.craft-paper'),papers);assert.equal(e.timerCount,2);
  e.advance(1049);assert.equal(phase(e),'complete');e.advance(1);assert.equal(phase(e),'received');assert.equal(e.get('.craft-received-count').textContent,'+1');e.advance(1800);assert.equal(phase(e),undefined);assert.equal(e.timerCount,0);assert.equal(posts(e).length,1);
});

test('two failed preloads retain readable progress and completion while the same receipt finishes once',async()=>{
  const e=setup({imageMode:'manual'}),state=await load(e);assert.ok(probe(e,FORGE));e.finishImage(probe(e,FORGE),'error');e.finishImage(probe(e,COMPLETE),'error');await craft(e,state);
  assert.equal(phase(e),'crafting');assert.equal(e.get('.craft-forge-box'),null);assert.match(e.document.body.textContent,/正在打造/);assert.ok(e.get('.craft-progress'));e.advance(2450);assert.equal(phase(e),'complete');assert.equal(e.get('.craft-complete-box'),null);assert.equal(e.get('.craft-complete-title').textContent,'打造完成');e.advance(2050);assert.equal(e.get('.craft-received-count').textContent,'+1');e.advance(1800);assert.equal(e.timerCount,0);assert.equal(posts(e).length,1);assert.equal(e.profile.coins,2618);assert.equal(e.profile.inventory.caps.length,1);
});

test('actual DOM image errors after a successful preload remove broken art and do not restart or transact',async()=>{
  const e=setup({imageMode:'manual'}),state=await load(e);assert.ok(probe(e,FORGE));e.finishImage(probe(e,FORGE));e.finishImage(probe(e,COMPLETE));await craft(e,state);
  const effect=e.get('.craft-presentation'),image=e.get('.craft-forge-box');assert.equal(image.hidden,true);e.finishImage(image,'error');assert.equal(e.get('.craft-forge-box'),null);assert.equal(e.get('.craft-presentation'),effect);assert.match(e.document.body.textContent,/正在打造/);assert.equal(e.timerCount,3);e.advance(2450);const complete=e.get('.craft-complete-box');e.finishImage(complete,'error');assert.equal(e.get('.craft-complete-box'),null);assert.equal(e.get('.craft-complete-title').textContent,'打造完成');e.advance(2050);assert.equal(phase(e),'received');assert.equal(posts(e).length,1);e.advance(1800);assert.equal(e.timerCount,0);
});

test('an asset arriving after its phase never inserts a past actor into a later stage',async()=>{
  const e=setup({imageMode:'manual'}),state=await load(e);assert.ok(probe(e,FORGE));await craft(e,state);e.advance(2450);const complete=e.get('.craft-presentation');e.finishImage(probe(e,FORGE));assert.equal(e.get('.craft-forge-box'),null);assert.equal(e.get('.craft-presentation'),complete);e.advance(2050);const received=e.get('.craft-presentation');e.finishImage(probe(e,COMPLETE));assert.equal(e.get('.craft-complete-box'),null);assert.equal(e.get('.craft-presentation'),received);e.advance(1800);assert.equal(phase(e),undefined);assert.equal(posts(e).length,1);
});

test('late preload callbacks cannot remount after close, focus escape, identity, room, or document lifecycle changes',async()=>{
  for(const leave of ['close','escape','account','server','scene','logout','pagehide','hidden']){
    const e=setup({imageMode:'manual'}),state=await load(e);assert.ok(probe(e,FORGE));await craft(e,state);const forge=probe(e,FORGE),complete=probe(e,COMPLETE),count=e.requests.length;
    if(leave==='close')e.api.close();else if(leave==='escape')e.get('#craftLayer').emit('keydown',{key:'Escape'});else if(leave==='account')e.update({...e.profile,account:'7654321'});else if(leave==='server')e.update({...e.profile,server:2});else if(leave==='hidden'){e.document.hidden=true;e.emit('document:visibilitychange');}else e.emit({scene:'box:scenechanged',logout:'box:logout',pagehide:'pagehide'}[leave]);
    e.finishImage(forge);e.finishImage(complete,'error');e.advance(10000);assert.equal(e.api.visible,false,leave);assert.equal(e.get('#craftLayer'),null,leave);assert.equal(e.timerCount,0,leave);assert.equal(e.requests.length,count,leave);assert.equal(posts(e).length,1,leave);
  }
});

test('GET and newer revision invalidation discard old art callbacks without revealing a stale receipt',async()=>{
  for(const invalidate of ['GET','revision']){
    const e=setup({imageMode:'manual'}),state=await load(e);assert.ok(probe(e,FORGE));const data=await craft(e,state);e.finishImage(probe(e,FORGE));const oldImage=e.get('.craft-forge-box'),oldLoad=oldImage.onload,oldError=oldImage.onerror;
    let read;if(invalidate==='GET')read=e.api.refresh();else e.update({...e.profile,revision:e.profile.revision+1,coins:2999});await settle();assert.equal(oldImage.isConnected,false);oldLoad();oldError();e.finishImage(probe(e,COMPLETE));assert.equal(phase(e),undefined);e.requests.at(-1).resolve({profile:e.profile,craft:data.craft});if(read)await read;else await settle();assert.equal(phase(e),undefined);assert.equal(e.timerCount,0);assert.equal(posts(e).length,1);assert.equal(e.profile.coins,invalidate==='GET'?2618:2999);
  }
});

test('callbacks held by a detached old phase or closed opening cannot mutate the current opening',async()=>{
  const e=setup({imageMode:'manual'}),state=await load(e);assert.ok(probe(e,FORGE));e.finishImage(probe(e,FORGE));await craft(e,state);const old=e.get('.craft-forge-box'),onload=old.onload,onerror=old.onerror;e.advance(2450);const phaseNode=e.get('.craft-presentation');assert.equal(old.isConnected,false);onload();onerror();assert.equal(e.get('.craft-presentation'),phaseNode);assert.equal(e.get('.craft-forge-box'),null);
  const oldComplete=probe(e,COMPLETE);e.api.close();await load(e);const layer=e.get('#craftLayer'),count=e.requests.length;e.finishImage(oldComplete);onload();onerror();assert.equal(e.get('#craftLayer'),layer);assert.equal(phase(e),undefined);assert.equal(e.timerCount,0);assert.equal(e.requests.length,count);assert.equal(posts(e).length,1);
});
