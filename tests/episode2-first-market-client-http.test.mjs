import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import harness from './farm-progress-harness.cjs';
import {fixture} from './helpers/farm-http-client-fixture.mjs';
const {label}=harness;
const plain=v=>JSON.parse(JSON.stringify(v));
const posts=e=>e.requests.filter(r=>r.options?.method==='POST');
const facts=[
 ['cotton','22000001','多产棉花',45,120],
 ['strawberry','22000002','多产草莓',82,240],
 ['heartbubble','22000022','多产爱心泡泡',400,1200],
 ['dotgrass','22000016','多产点子草',20,180]
];
function card(e,id){let c=e.get('[data-crop="'+id+'"]');while(!c&&!label(e,'下一页市场').disabled){label(e,'下一页市场').click();c=e.get('[data-crop="'+id+'"]');}assert.ok(c,'market identity '+id);return c;}
function begin(e,id,q){e.api.showMarket();card(e,id).click();const input=e.get('.farm-purchase-input');assert.ok(input);input.value=String(q);input.emit('input');return e.get('.farm-purchase-confirm');}
const sha=b=>createHash('sha256').update(b).digest('hex');

// The shared VM harness evaluates the real local-farm.js. Its unmodified
// transport fixture registers/logs in two independent Cookie accounts on a
// real ephemeral server and passes actual HTTP/SQLite replies to the client.
// No current webpage rendering or original yield formula is asserted here.
test('HTTP catalog exposes all four new identities and market/purchase art without altering either account or inventing forecasts',async t=>{
 const x=await fixture(t);x.levelNine(x.a);const client=x.adapter(x.a),e=client.e;await client.drain();
 const catalog=e.requests.find(r=>r.url==='/api/life/catalog').reply;
 assert.equal(catalog.crops.length,43);assert.equal(catalog.seeds.length,72);assert.equal(new Set(catalog.seeds.map(r=>r.id)).size,72);assert.equal(catalog.seeds.filter(r=>r.variant==='multi').length,29);
 const before=x.snapshot();
 for(const [key,cropId,name,price,minutes]of facts){
  const id='seed-e2-'+key+'-multi',row=catalog.seeds.find(r=>r.id===id);assert.equal(row.cropId,cropId);const expected=({strawberry:[45,3],heartbubble:[50,75]})[key];assert.equal(row.expectedYield,expected?.[0]??null);assert.equal(row.source.harvestXpConfirmedByVideo,!!expected);assert.equal(row.source.requiredFarmLevel,null);assert.equal(row.source.historicalSeedSku,null);
  e.api.showMarket();const control=card(e,id),page=e.get('.farm-market-pages').textContent;
  assert.equal(control.getAttribute('aria-label'),'购买'+name+'种子');assert.equal(control.querySelector('.farm-market-price').textContent,price+' 盒币');assert.equal(control.querySelector('.farm-market-growth').textContent,minutes+' 分钟');
  assert.equal(control.querySelector('.farm-seed-jar').style.backgroundImage,'url("'+row.image+'")');control.emit('pointerenter');const info=control.querySelector('.farm-market-info');assert.equal(info.hidden,false);assert.ok(info.textContent.includes('预计产量：'+(expected?.[0]??'—')));assert.ok(info.textContent.includes('收获经验：'+(expected?.[1]??'—')));
  control.click();assert.equal(e.get('.farm-dialog-title').textContent,name+'种子');assert.equal(e.get('.farm-seed-jar').style.backgroundImage,'url("'+row.image+'")');assert.equal(e.get('.farm-purchase-cost').textContent,String(price));
  label(e,'返回农场市场').click();assert.equal(e.get('.farm-market-pages').textContent,page);e.api.close();
  const address=x.game.server.address(),response=await fetch('http://127.0.0.1:'+address.port+row.image);assert.equal(response.status,200);assert.equal(sha(Buffer.from(await response.arrayBuffer())),sha(readFileSync(new URL('../public'+row.image,import.meta.url))));
 }
 assert.equal(posts(e).length,0);assert.equal(x.snapshot(),before);e.api.showMarket();while(!label(e,'下一页市场').disabled)label(e,'下一页市场').click();assert.equal(e.get('.farm-market-pages').textContent,'◀5 / 5▶');assert.equal(e.get('.farm-market-grid').querySelectorAll('[data-crop]').length,10);assert.equal(e.get('.farm-market-grid').children.length,12);
});

test('all four actual client purchases debit once, keep ordinary stocks separate and sow/care the correct persisted multi snapshots',async t=>{
 const x=await fixture(t);x.levelNine(x.a);
 for(const [,cropId]of facts)await x.ok('/api/farm/action',{method:'POST',cookie:x.a.cookie,body:{action:'buy',cropId,quantity:2}});
 const other=x.stored(x.b),client=x.adapter(x.a),e=client.e;await client.drain();let coins=x.stored(x.a).profile.coins;
 const catalog=e.requests.find(r=>r.url==='/api/life/catalog').reply;
 for(const [index,[key,cropId,name,price,minutes]]of facts.entries()){
  const id='seed-e2-'+key+'-multi',row=catalog.seeds.find(r=>r.id===id),product=catalog.crops.find(r=>r.id===cropId),confirm=begin(e,id,2),n=posts(e).length;
  assert.equal(e.get('.farm-purchase-cost').textContent,String(price*2));confirm.click();confirm.click();assert.equal(posts(e).length,n+1);const req=posts(e).at(-1);assert.deepEqual(plain(req.options.body),{action:'buy',seedId:id,quantity:2});assert.equal(req.options.adoptProfile,false);assert.equal(e.profile.coins,coins);
  await client.drain();coins-=price*2;assert.equal(req.httpStatus,200);assert.deepEqual(req.reply.purchase,{cropId,seedId:id,quantity:2,cost:price*2});assert.equal(e.profile.coins,coins);assert.equal(x.stored(x.a).profile.coins,coins);
  label(e,'去农场仓库').click();
  const slot=e.get('[data-crop="'+id+'"]');assert.equal(slot.querySelector('.farm-seed-name').textContent,name+'种子');assert.equal(slot.querySelector('.farm-seed-count').textContent,'2');assert.equal(slot.querySelector('.farm-seed-jar').style.backgroundImage,'url("'+row.image+'")');assert.equal(x.stored(x.a).farm.seeds[cropId],2);
  e.api.close();e.api.showDrawer('seeds',index,id);label(e,'播种'+name).click();const sow=posts(e).at(-1);assert.deepEqual(plain(sow.options.body),{action:'sow',plot:index,seedId:id});await client.drain();assert.equal(sow.httpStatus,200);const plot=sow.reply.farm.plots[index];
  assert.equal(plot.seedId,id);assert.equal(plot.cropId,cropId);assert.equal(plot.readyAt-plot.plantedAt,minutes*60000);assert.equal(plot.growthRules.version,4);assert.equal(plot.growthRules.seedId,id);assert.equal(plot.growthRules.yield,row.yield);assert.equal(plot.growthRules.xp,row.xp);assert.equal(plot.growthRules.expectedYield,row.expectedYield);
  e.api.close();e.get('[data-plot="'+index+'"]').click();assert.equal(e.get('.farm-dialog-title').textContent,name);assert.match(e.get('.farm-yield').textContent,new RegExp('本地基础收获 '+plot.growthRules.yield));
  const before=posts(e).length,water=label(e,'给'+product.name+'浇水');water.click();water.click();assert.equal(posts(e).length,before+1);const care=posts(e).at(-1);assert.deepEqual(plain(care.options.body),{action:'water',plot:index});await client.drain();assert.equal(care.httpStatus,200);assert.equal(care.reply.farm.plots[index].readyAt,plot.readyAt-Math.round(minutes*60000*.15));
  const actual=x.stored(x.a);assert.equal(actual.farm.seeds[id],1);assert.equal(actual.farm.seeds[cropId],2);assert.equal(actual.farm.plots[index].seedId,id);assert.equal(actual.farm.plots[index].watered,true);assert.equal(actual.profile.coins,coins);assert.deepEqual(actual.farm.produce,{});assert.deepEqual(x.stored(x.b),other);
 }
 assert.equal(posts(e).length,12);
});

test('a committed new multi purchase delivered after account change never copies its inventory or wallet into the second account',async t=>{
 const x=await fixture(t);x.levelNine(x.a);const client=x.adapter(x.a),e=client.e;await client.drain();
 const id='seed-e2-heartbubble-multi';begin(e,id,1).click();const req=posts(e).at(-1),pending=await client.capture(req);assert.equal(pending.result.status,200);assert.equal(x.stored(x.a).farm.seeds[id],1);assert.equal(x.stored(x.a).profile.coins,2600);
 await client.bind(x.b);const second=x.stored(x.b);await pending.deliver();assert.equal(e.profile.account,x.b.account);assert.equal(e.profile.coins,3000);assert.deepEqual(x.stored(x.b),second);assert.equal(x.stored(x.b).farm.seeds[id],undefined);assert.equal(e.get('.farm-purchase-dialog'),null);assert.equal(e.get('.farm-drawer'),null);assert.equal(posts(e).length,1);assert.equal(req.session.account,x.a.account);
});
