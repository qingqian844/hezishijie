const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {setup,settle}=require('./helpers/craft-client-fixture.cjs');
const walletCode=fs.readFileSync(path.join(__dirname,'../public/legacy/local-box-crystals.js'),'utf8');
const crystals=(balance,revision=1)=>({balance,revision,rules:{initialBalance:0,coinsPerCrystal:1000,towerSkipCost:2,singlePlayerOnly:true}});

async function ready(balance=150){
  const e=setup(),ctx=e.context;
  ctx.parent=ctx;
  ctx.CustomEvent=class{constructor(type,options){this.type=type;this.detail=options.detail;}};
  ctx.dispatchEvent=event=>e.emit(event.type,event.detail);
  vm.runInNewContext(walletCode,ctx);
  const {craftCatalog}=await import('../server/craft-catalog.mjs'),catalog=craftCatalog();
  const craft={owner:{account:e.profile.account},materials:{},recipes:catalog.recipes.map(r=>({id:r.id,owned:false,canCraft:false}))};
  const opening=e.api.open();await settle();e.requests[0].resolve(catalog);await settle();
  e.requests[1].resolve({profile:e.profile,craft,boxCrystals:crystals(balance)});await opening;
  const reply=(req,extra={})=>{
    const {recipeId:id,price,requestId}=req.options.body,name=catalog.recipes.find(r=>r.id===id).name;
    return {
      item:{id,name,price,source:'citizenCraft',quantity:1},boxCrystals:crystals(balance-price,2),
      receipt:{kind:'shopPurchase',requestId,id:'receipt',currency:'crystals',itemId:id,
        crystalsSpent:price,balanceBefore:balance,balanceAfter:balance-price,walletRevision:2},
      profile:{...e.profile,revision:5,inventory:{caps:[[id,name,0,'Infinity']],items:[]}},
      craft:{...craft,recipes:craft.recipes.map(r=>r.id===id?{...r,owned:true}:r)},...extra
    };
  };
  return {e,craft,reply,wallet:ctx.BoxCrystals};
}
const ink='购买黑墨水需39盒晶',rabbit='购买红兔兔需69盒晶';
const buy=(e,id=ink)=>{e.button(id).click();e.button('确认购买').click();return e.requests.at(-1);};
test('craft shows the real wallet; preview, cancel, low funds and exchange entry never submit a purchase',async()=>{
  const {e}=await ready(65);
  assert.equal(e.get('.craft-crystals').textContent,'65');assert.equal(e.button('打造红兔兔').disabled,true);
  e.button(ink).click();assert.match(e.get('.craft-confirm').textContent,/剩余 26 盒晶/);
  e.button('取消购买').click();assert.equal(e.get('.craft-confirm'),null);
  e.button(rabbit).click();assert.match(e.get('.craft-confirm').textContent,/还差 4 盒晶/);
  assert.equal(e.button('确认购买'),undefined);e.button('去兑换').click();
  assert.ok(e.get('.bc-quantity'));assert.ok(e.api.visible);
  assert.equal(e.requests.at(-1).url,'/api/box-crystals');
  assert.ok(e.requests.every(row=>row.options.method!=='POST'));
  e.api.close();assert.equal(e.get('.bc-mask'),null);
});
test('one click, one verified 39 crystal receipt and an immediate inventory update, with no forge or mission event',async()=>{
  const {e,reply,wallet}=await ready();
  e.button(ink).click();const pay=e.button('确认购买');pay.click();pay.click();
  assert.equal(e.requests.length,3);const r=e.requests[2];assert.equal(r.url,'/api/craft/buy');
  assert.equal(r.options.adoptProfile,false);assert.deepEqual(Object.keys(r.options.body).sort(),['currency','price','recipeId','requestId']);
  assert.equal(r.options.body.price,39);assert.equal(r.options.body.currency,'crystals');
  assert.equal(wallet.state.pending,true);assert.equal(e.button(rabbit).disabled,true);
  assert.deepEqual(e.profile.inventory.caps,[]);r.resolve(reply(r));await settle();
  assert.equal(e.button(ink),undefined);assert.ok(e.button('购买防毒面具需69盒晶'));
  assert.equal(e.get('.craft-crystals').textContent,'111');assert.equal(wallet.state.pending,false);
  assert.equal(e.profile.inventory.caps[0][0],'10276');assert.equal(e.profile.coins,2718);
  assert.match(e.get('.craft-message').textContent,/收入背包/);
  e.update({...e.profile}); // the same WebSocket revision must not clear this notice
  assert.match(e.get('.craft-message').textContent,/收入背包/);
  assert.equal(e.get('.craft-presentation'),null);assert.equal(e.requests.length,3);
});
test('incorrect proof, stale wallet and network failure never fabricate a cap, matching retries reuse the same nonce',async()=>{
  for(const fail of ['price','wallet','network','owner','item']){
    const {e,reply,wallet}=await ready(),r=buy(e,rabbit),bad=reply(r);
    if(fail==='owner')bad.profile.account='7654321';
    if(fail==='price')bad.receipt.crystalsSpent=39;
    if(fail==='wallet')bad.boxCrystals.balance++;
    if(fail==='item')bad.item.id='10311';
    if(fail==='network')r.reject(Error('网络中断'));else r.resolve(bad);
    await settle();assert.equal(e.profile.inventory.caps.length,0);assert.equal(wallet.state.pending,false);
    assert.equal(wallet.snapshot.balance,150);assert.ok(e.button(rabbit));
    const again=buy(e,rabbit);assert.deepEqual(again.options.body,r.options.body);
    again.resolve(reply(again,{replayed:true}));await settle();assert.equal(wallet.snapshot.balance,81);
    assert.match(e.get('.craft-message').textContent,/没有重复扣费/);
  }
});
test('travel, closing the panel or changing players rejects late cap results and releases only the originating reservation',async()=>{
  for(const mode of ['close','travel','player']){
    const {e,reply,wallet}=await ready(),r=buy(e),late=reply(r),old=e.profile;
    if(mode==='close')e.api.close();else e.update({...old,...(mode==='travel'?{scene:'8'}:{account:'7788665'})});
    assert.equal(e.api.visible,false);r.resolve(late);await settle();
    assert.equal(e.profile.inventory.caps.length,0);
    e.update(old);assert.equal(wallet.state.pending,false);
    assert.equal(e.get('.craft-layer'),null);
  }
});
test('a wallet change caused by another screen blocks confirmation; unrelated exchange dialog survives workshop close',async()=>{
  const {e,wallet}=await ready();
  e.button(ink).click();const previous=e.button('确认购买'),id=wallet.uuid(),scope=wallet.capture();
  wallet.setOperationPending(id,scope,true);previous.click();
  assert.equal(e.button('确认购买').disabled,true);
  assert.equal(e.requests.length,2);wallet.setOperationPending(id,scope,false);
  e.button('取消购买').click();wallet.open({owner:{}});e.api.close();
  assert.ok(e.get('.bc-mask'));
});
