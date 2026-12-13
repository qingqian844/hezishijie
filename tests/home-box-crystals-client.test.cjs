// Shop-to-shared-wallet contracts only. No browser, real exchange or server
// acceptance is implied; the wallet module is independently covered elsewhere.
const test=require('node:test'),assert=require('node:assert/strict');
const {setup,button,settle,shopCard}=require('./helpers/home-client-fixture.cjs');
const RULES={initialBalance:0,coinsPerCrystal:100,towerSkipCost:2,singlePlayerOnly:true};
const writes=e=>e.requests.filter(req=>req.options?.method==='POST');
function attachWallet(e,{balance=null,status=balance===null?'unknown':'ready'}={}){
 let snapshot=balance===null?null:{balance,revision:1,rules:{...RULES}},currentStatus=status,refreshes=0,opens=0;
 const service={get snapshot(){return snapshot&&{...snapshot,rules:{...snapshot.rules}};},get status(){return currentStatus;},refresh(){refreshes++;return Promise.resolve(service.snapshot);},open(){opens++;}};
 e.context.BoxCrystals=service;
 return {get refreshes(){return refreshes;},get opens(){return opens;},publish(value,nextStatus=value===null?'unavailable':'ready'){
  snapshot=value===null?null:{balance:value,revision:(snapshot?.revision||0)+1,rules:{...RULES}};currentStatus=nextStatus;
  e.context.dispatchEvent(new e.context.CustomEvent('box:crystals',{detail:{status:currentStatus,boxCrystals:service.snapshot}}));
 }};
}

test('shop distinguishes an authoritative zero from unknown or missing wallet authority and refreshes the shared service',async()=>{
 for(const mode of ['zero','unknown','missing']){
  const e=setup(),wallet=mode==='missing'?null:attachWallet(e,{balance:mode==='zero'?0:null});await e.open('shop');await settle();
  assert.equal(e.get('.home-shop-coins').textContent,'3000');assert.equal(e.get('.home-shop-crystals').textContent,mode==='zero'?'0':'—',mode);assert.equal(e.profile.coins,3000);assert.equal(writes(e).length,0);
  if(wallet)assert.ok(wallet.refreshes>=1,'opening the shop must refresh the shared wallet asynchronously');
  else{assert.equal(e.get('.home-shop-exchange').disabled,true);assert.match(e.get('.home-shop-exchange').title,/暂不可用/);e.get('.home-shop-exchange').click();assert.equal(writes(e).length,0);}
 }
});

test('box:crystals updates the visible shop from the service snapshot and cannot confuse an unavailable balance with zero',async()=>{
 const e=setup(),wallet=attachWallet(e);await e.open('shop');await settle();const before=e.requests.length;assert.equal(e.get('.home-shop-crystals').textContent,'—');
 wallet.publish(7);await settle();assert.equal(e.get('.home-shop-crystals').textContent,'7');wallet.publish(0);await settle();assert.equal(e.get('.home-shop-crystals').textContent,'0');
 // An event signals a change; the shared service remains the balance authority.
 e.context.dispatchEvent(new e.context.CustomEvent('box:crystals',{detail:{status:'ready',boxCrystals:{balance:999999,revision:999}}}));await settle();assert.equal(e.get('.home-shop-crystals').textContent,'0');
 wallet.publish(null);await settle();assert.equal(e.get('.home-shop-crystals').textContent,'—');assert.equal(e.requests.length,before);assert.equal(writes(e).length,0);assert.equal(e.profile.coins,3000);
});

test('exchange opens the shared wallet while crystal furniture remains a protected preview without a home purchase request',async()=>{
 const e=setup(),wallet=attachWallet(e,{balance:0});await e.open('shop');await settle();const before=e.requests.length,profile=JSON.stringify(e.profile),card=shopCard(e,'14398');assert.ok(card,'observed crystal-priced light is still in the shop');card.click();assert.equal(e.get('.home-purchase-buy').disabled,true);e.get('.home-purchase-panel').fire('submit');assert.equal(e.requests.length,before);button(e,'取消','#homePurchaseLayer').click();
 const exchange=e.get('.home-shop-exchange');assert.equal(exchange.disabled,false,'a mounted shared wallet exposes exchange even when its known balance is zero');exchange.click();await settle();assert.equal(wallet.opens,1);assert.equal(e.requests.length,before);assert.equal(writes(e).length,0);assert.equal(e.requests.some(req=>req.url==='/api/home/action'),false);assert.equal(JSON.stringify(e.profile),profile);
});
