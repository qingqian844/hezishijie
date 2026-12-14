import test from 'node:test';
import assert from 'node:assert/strict';
import harness from './farm-progress-harness.cjs';
import {fixture as makeFixture} from './helpers/farm-http-client-fixture.mjs';
async function fixture(t){const x=await makeFixture(t);x.setXp(x.a,60);x.setXp(x.b,60);return x;}
const {settle,label}=harness;
const potato='22000003',multi='seed-e2-potato-multi';
const plain=value=>JSON.parse(JSON.stringify(value));
const posts=e=>e.requests.filter(request=>request.options?.method==='POST');

function marketCard(e,id){
  let card=e.get('[data-crop="'+id+'"]');
  while(!card&&!label(e,'下一页市场').disabled){label(e,'下一页市场').click();card=e.get('[data-crop="'+id+'"]');}
  assert.ok(card,'actual market card '+id);return card;
}
function beginBuy(e,id=multi,quantity=1){
  assert.equal(e.api.showMarket(),true);marketCard(e,id).click();
  const input=e.get('.farm-purchase-input');assert.ok(input,'actual purchase input');
  input.value=String(quantity);input.emit('input');
  const confirm=e.get('.farm-purchase-confirm');assert.ok(confirm);return confirm;
}
async function buy(client,id,quantity){
  const before=posts(client.e).length;beginBuy(client.e,id,quantity).click();
  assert.equal(posts(client.e).length,before+1);const request=posts(client.e).at(-1);
  await client.drain();assert.equal(request.httpStatus,200);label(client.e,'去农场仓库').click();return request;
}
async function sow(client,row,plot){
  client.e.api.close();client.e.api.showDrawer('seeds',plot,row.id);
  const control=label(client.e,'播种'+row.name);assert.ok(control);assert.equal(control.disabled,false);
  const before=posts(client.e).length;control.click();assert.equal(posts(client.e).length,before+1);
  const request=posts(client.e).at(-1);await client.drain();assert.equal(request.httpStatus,200);return request;
}
function seedCount(e,id){
  e.api.close();e.api.showDrawer('seeds',null,id);
  return e.get('[data-crop="'+id+'"]')?.querySelector('.farm-seed-count').textContent??null;
}

test('actual HTTP catalog and VM market hover retain both SQLite accounts and expose distinct ordinary/multi potato evidence',async t=>{
  const x=await fixture(t),client=x.adapter(x.a),e=client.e;await client.drain();
  const catalog=e.requests.find(request=>request.url==='/api/life/catalog');assert.equal(catalog.httpStatus,200);
  assert.equal(catalog.reply.crops.length,43);assert.equal(catalog.reply.seeds.length,72);
  assert.deepEqual(catalog.reply.seeds.filter(row=>row.variant==='multi').slice(0,8).map(row=>[row.id,row.cropId,row.seedPrice,row.growthMs]),[
    [multi,potato,98,21600000],['seed-e2-pumpkin-multi','22000023',60,21600000],
    ['seed-e2-rice-multi','22000004',113,28800000],['seed-e2-apple-multi','22000005',105,18000000],
    ['seed-e2-cotton-multi','22000001',45,7200000],['seed-e2-strawberry-multi','22000002',82,14400000],['seed-e2-heartbubble-multi','22000022',400,72000000],['seed-e2-dotgrass-multi','22000016',20,10800000]
  ]);
  const before=x.snapshot();e.api.showMarket();
  const ordinary=marketCard(e,potato),variant=marketCard(e,multi);
  assert.equal(ordinary.querySelector('.farm-market-price').textContent,'21 盒币');
  assert.equal(ordinary.querySelector('.farm-market-growth').textContent,'15 分钟');
  assert.equal(variant.querySelector('.farm-market-price').textContent,'98 盒币');
  assert.equal(variant.querySelector('.farm-market-growth').textContent,'360 分钟');
  assert.notEqual(variant.querySelector('.farm-seed-jar').style.backgroundImage,ordinary.querySelector('.farm-seed-jar').style.backgroundImage);
  variant.emit('pointerenter');assert.equal(variant.querySelector('.farm-market-info').hidden,false);
  assert.match(variant.querySelector('.farm-market-info').textContent,/预计产量：38/);
  assert.match(variant.querySelector('.farm-market-info').textContent,/收获经验：6/);
  const locked=marketCard(e,'seed-e2-rice-multi');assert.equal(locked.disabled,false);assert.equal(locked.getAttribute('aria-disabled'),'true');
  locked.focus();locked.emit('focus');assert.equal(e.document.activeElement,locked);assert.equal(locked.querySelector('.farm-market-info').hidden,false);
  locked.click();assert.equal(e.get('.farm-purchase-dialog'),null);assert.equal(posts(e).length,0);
  e.api.close();const cancelled=beginBuy(e,multi,2),input=e.get('.farm-purchase-input');label(e,'返回农场市场').click();
  cancelled.click();input.emit('keydown',{key:'Enter'});assert.equal(posts(e).length,0);
  await client.drain();assert.equal(x.snapshot(),before,'view, hover, focus and cancelled confirmation do not write real state');
});

test('all four real VM multi buy/sow paths debit exact costs, persist separate stock and retain product IDs and video readyAt durations',async t=>{
  const x=await fixture(t);x.setXp(x.a,680);x.game.store.savePosition(x.a.account,{scene:'farm',x:440,y:430});
  const beforeB=x.stored(x.b),client=x.adapter(x.a),e=client.e;await client.drain();
  const catalog=e.requests[0].reply,oldMultiIds=[multi,'seed-e2-pumpkin-multi','seed-e2-rice-multi','seed-e2-apple-multi'];
  const rows=catalog.seeds.filter(row=>oldMultiIds.includes(row.id));
  assert.deepEqual(rows.map(row=>row.id),oldMultiIds,'this contract retains the original four independently stocked variants; the new four have their own real HTTP suite');
  assert.equal(e.requests.find(request=>request.url==='/api/farm').reply.farm.level,10);
  let expectedCoins=x.stored(x.a).profile.coins;
  for(let index=0;index<rows.length;index++){
    const row=rows[index],ordinary=catalog.seeds.find(seed=>seed.id===row.cropId);
    const oldBuy=await buy(client,ordinary.id,2);expectedCoins-=ordinary.seedPrice*2;
    assert.deepEqual(plain(oldBuy.options.body),{action:'buy',cropId:row.cropId,quantity:2});
    assert.deepEqual(oldBuy.reply.purchase,{cropId:row.cropId,quantity:2,cost:ordinary.seedPrice*2});
    const variantBuy=await buy(client,row.id,3);expectedCoins-=row.seedPrice*3;
    assert.deepEqual(plain(variantBuy.options.body),{action:'buy',seedId:row.id,quantity:3});
    assert.equal(variantBuy.options.adoptProfile,false);
    assert.deepEqual(variantBuy.reply.purchase,{cropId:row.cropId,seedId:row.id,quantity:3,cost:row.seedPrice*3});
    assert.equal(variantBuy.reply.profile.coins,expectedCoins);assert.equal(e.profile.coins,expectedCoins);
    assert.equal(x.stored(x.a).profile.coins,expectedCoins);assert.equal(seedCount(e,row.id),'3');assert.equal(seedCount(e,row.cropId),'2');
    const planted=await sow(client,row,index),plot=planted.reply.farm.plots[index],stored=x.stored(x.a).farm;
    assert.deepEqual(plain(planted.options.body),{action:'sow',plot:index,seedId:row.id});
    assert.deepEqual(planted.reply.planting,{plot:index,cropId:row.cropId,seedId:row.id,plantedAt:plot.plantedAt});
    assert.equal(plot.seedId,row.id);assert.equal(plot.cropId,row.cropId);assert.equal(plot.readyAt-plot.plantedAt,row.growthMs);
    assert.equal(plot.growthRules.seedId,row.id);assert.equal(plot.growthRules.cropId,row.cropId);assert.equal(plot.growthRules.variant,'multi');
    assert.equal(plot.growthRules.growthMs,row.growthMs);assert.equal(plot.growthRules.yield,row.yield);assert.equal(plot.growthRules.xp,row.xp);
    assert.equal(plot.expectedYield,row.expectedYield);assert.equal(plot.growthRules.reconstructed,true);
    assert.equal(stored.plots[index].seedId,row.id);assert.equal(stored.plots[index].cropId,row.cropId);assert.equal(stored.plots[index].readyAt,plot.readyAt);
    assert.equal(stored.seeds[row.id],2);assert.equal(stored.seeds[row.cropId],2);assert.deepEqual(stored.produce,{});
    assert.equal(seedCount(e,row.id),'2');assert.equal(seedCount(e,row.cropId),'2');
    e.api.close();e.get('[data-plot="'+index+'"]').click();assert.equal(e.get('.farm-dialog-title').textContent,row.name);
    assert.match(e.get('.farm-yield').textContent,new RegExp('本地基础收获 '+row.yield));
  }
  e.api.close();assert.equal(e.get('[data-plot="4"]'),null);e.get('[data-bed="12"]').click();
  assert.equal(e.get('.farm-expand-confirm').disabled,false);e.get('.farm-expand-confirm').click();await client.drain();
  const expansion=posts(e).at(-1);
  assert.deepEqual(plain(expansion.options.body),{action:'openPlot',plot:4,bed:12});
  assert.deepEqual(expansion.reply.expansion,{plot:4,bed:12,cost:100});expectedCoins-=100;
  assert.equal(e.profile.coins,expectedCoins);
  const ordinary=catalog.seeds.find(row=>row.id===potato),planted=await sow(client,ordinary,4),plot=planted.reply.farm.plots[4];
  assert.equal(plot.bed,12);
  assert.deepEqual(plain(planted.options.body),{action:'sow',plot:4,cropId:potato});
  assert.equal(planted.reply.planting.seedId,undefined);assert.equal(plot.seedId,undefined);assert.equal(plot.readyAt-plot.plantedAt,ordinary.growthMs);
  assert.equal(x.stored(x.a).farm.seeds[potato],1);assert.equal(x.stored(x.a).farm.seeds[multi],2);
  assert.equal(x.stored(x.a).profile.coins,expectedCoins);assert.equal(e.profile.coins,expectedCoins);
  e.api.close();e.api.showDrawer('produce');assert.equal(e.get('.farm-inventory-empty').textContent,'还没有收获物，成熟后收获到仓库');
  assert.equal(e.get('[data-crop="'+multi+'"]'),null);assert.deepEqual(x.stored(x.b),beforeB);
  assert.equal(posts(e).length,14,'eight purchases, one expansion and five plantings, each one actual HTTP POST');
});

test('two real Cookie sessions enforce friend ownership and VM read-only controls cannot reuse an old buy or sow node',async t=>{
  const x=await fixture(t);await x.friends();const ca=x.adapter(x.a),cb=x.adapter(x.b);await ca.drain();await cb.drain();
  await buy(ca,multi,2);await buy(cb,multi,1);
  ca.e.api.showDrawer('seeds',0,multi);const oldSow=label(ca.e,'播种多产土豆'),oldSlot=ca.e.get('[data-crop="'+multi+'"]');
  const oldConfirm=beginBuy(ca.e,multi,3);const before=x.snapshot(),count=posts(ca.e).length;
  ca.e.api.setOwner(x.b.account);await ca.drain();
  const visit=ca.e.requests.findLast(request=>request.url==='/api/farm?owner='+x.b.account);
  assert.equal(visit.httpStatus,200);assert.equal(visit.reply.readOnly,true);assert.equal(visit.reply.farm.owner.account,x.b.account);assert.equal(visit.reply.profile.account,x.a.account);
  assert.equal(ca.e.api.showMarket(),false);ca.e.api.showDrawer('seeds',0,multi);
  assert.equal(label(ca.e,'播种多产土豆').disabled,true);assert.equal(label(ca.e,'购买多产土豆种子').disabled,true);
  oldConfirm.click();oldSlot.click();oldSow.click();label(ca.e,'播种多产土豆').click();
  assert.equal(posts(ca.e).length,count);await ca.drain();assert.equal(x.snapshot(),before);
  const forged=await x.api('/api/farm/action',{method:'POST',cookie:x.a.cookie,body:{action:'sow',owner:x.b.account,seedId:multi,plot:0}});
  assert.equal(forged.status,400);assert.equal(forged.data.code,'UNKNOWN_FIELD');assert.equal(x.snapshot(),before);
  const bRow=cb.e.requests[0].reply.seeds.find(row=>row.id===multi);await sow(cb,bRow,0);
  assert.equal(x.stored(x.b).farm.seeds[multi],0);assert.equal(x.stored(x.b).farm.plots[0].seedId,multi);
  assert.equal(x.stored(x.a).farm.seeds[multi],2);assert.equal(x.stored(x.a).farm.plots[0].cropId,null);
});

test('a real committed purchase arriving after panel cancellation updates own stock once without reopening or allowing stale confirmation',async t=>{
  const x=await fixture(t),client=x.adapter(x.a),e=client.e;await client.drain();const beforeB=x.stored(x.b);
  const staleConfirm=beginBuy(e,multi,2),staleInput=e.get('.farm-purchase-input');staleConfirm.click();
  const held=await client.capture(posts(e).at(-1));assert.equal(held.result.status,200);
  assert.equal(x.stored(x.a).profile.coins,2804);assert.equal(x.stored(x.a).farm.seeds[multi],2);
  assert.equal(e.profile.coins,3000,'actual server commit is not optimistically adopted before delivery');
  e.api.close();staleConfirm.click();staleInput.emit('keydown',{key:'Enter'});assert.equal(posts(e).length,1);
  await held.deliver();await client.drain();assert.equal(e.profile.coins,2804);assert.equal(e.api.visible,false);
  assert.equal(e.get('.farm-purchase-dialog'),null);assert.equal(e.get('.farm-drawer'),null);assert.equal(seedCount(e,multi),'2');
  staleConfirm.click();assert.equal(posts(e).length,1);assert.equal(x.stored(x.a).farm.seeds[multi],2);assert.deepEqual(x.stored(x.b),beforeB);
});

test('an old actual HTTP GET cannot replace a newly acknowledged multi stock or wallet',async t=>{
  const x=await fixture(t),client=x.adapter(x.a),e=client.e;await client.drain();
  e.api.refresh();await settle();const oldRead=e.requests.at(-1);assert.equal(oldRead.url,'/api/farm');
  const held=await client.capture(oldRead);assert.equal(held.result.data.farm.seeds[multi],undefined);assert.equal(held.result.data.profile.coins,3000);
  await buy(client,multi,3);assert.equal(e.profile.coins,2706);assert.equal(seedCount(e,multi),'3');
  await held.deliver();await client.drain();assert.equal(e.profile.coins,2706);assert.equal(seedCount(e,multi),'3');
  assert.equal(x.stored(x.a).profile.coins,2706);assert.equal(x.stored(x.a).farm.seeds[multi],3);assert.equal(posts(e).length,1);
});

test('a late real purchase from the previous Cookie cannot adopt into a switched account and the next purchase belongs only to the new Cookie',async t=>{
  const x=await fixture(t),client=x.adapter(x.a),e=client.e;await client.drain();
  const staleConfirm=beginBuy(e,multi,1);staleConfirm.click();const request=posts(e).at(-1),held=await client.capture(request);
  assert.equal(held.result.status,200);assert.equal(request.session.account,x.a.account);
  await client.bind(x.b);assert.equal(e.profile.account,x.b.account);assert.equal(e.profile.coins,3000);assert.equal(seedCount(e,multi),null);
  const beforeB=x.stored(x.b);await held.deliver();await client.drain();staleConfirm.click();
  assert.equal(e.profile.account,x.b.account);assert.equal(e.profile.coins,3000);assert.equal(e.get('.farm-purchase-dialog'),null);assert.equal(seedCount(e,multi),null);
  assert.equal(posts(e).length,1);assert.deepEqual(x.stored(x.b),beforeB);assert.equal(x.stored(x.a).profile.coins,2902);assert.equal(x.stored(x.a).farm.seeds[multi],1);
  const second=await buy(client,multi,2);assert.equal(second.session.account,x.b.account);assert.equal(second.reply.profile.account,x.b.account);
  assert.equal(e.profile.coins,2804);assert.equal(seedCount(e,multi),'2');assert.equal(x.stored(x.b).profile.coins,2804);assert.equal(x.stored(x.b).farm.seeds[multi],2);
  assert.equal(x.stored(x.a).profile.coins,2902);assert.equal(x.stored(x.a).farm.seeds[multi],1);
});

test('late own-farm buy and sow receipts cannot reopen controls after owner or scene cancellation',async t=>{
  const x=await fixture(t);await x.friends();const client=x.adapter(x.a),e=client.e;await client.drain();
  beginBuy(e,multi,2).click();const heldBuy=await client.capture(posts(e).at(-1));
  e.api.setOwner(x.b.account);await heldBuy.deliver();await client.drain();
  assert.equal(e.api.ownerAccount,x.b.account);assert.equal(e.get('.farm-drawer'),null);assert.equal(e.get('.farm-purchase-dialog'),null);assert.equal(e.api.showMarket(),false);
  assert.match(e.get('.farm-owner').textContent,/乙/);assert.equal(e.profile.coins,2804);assert.equal(x.stored(x.a).farm.seeds[multi],2);assert.equal(x.stored(x.b).farm.seeds[multi],undefined);
  e.api.setOwner('');await client.drain();e.api.showDrawer('seeds',0,multi);
  const staleSlot=e.get('[data-crop="'+multi+'"]'),staleSow=label(e,'播种多产土豆');staleSow.click();
  const heldSow=await client.capture(posts(e).at(-1));assert.equal(heldSow.result.status,200);
  assert.equal(x.stored(x.a).farm.seeds[multi],1);assert.equal(x.stored(x.a).farm.plots[0].seedId,multi);
  e.scene('market');await heldSow.deliver();await client.drain();staleSlot.click();staleSow.click();
  assert.equal(e.api.active,false);assert.equal(e.api.visible,false);assert.equal(e.get('#farmLayer'),null);assert.equal(posts(e).length,2);
  e.scene('farm');await client.drain();assert.equal(seedCount(e,multi),'1');e.api.close();
  assert.match(e.get('[data-plot="0"]').getAttribute('aria-label'),/多产土豆/);assert.equal(x.stored(x.b).profile.coins,3000);
});
