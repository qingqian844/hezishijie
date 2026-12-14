const test=require('node:test');
const assert=require('node:assert/strict');
const {setup,makeFarm,settle}=require('./farm-progress-harness.cjs');
const make=()=>({...makeFarm(),level:5,xp:100,nextPlot:{plot:4,cost:100,level:2}});
const confirm=e=>e.get('.farm-expand-confirm');
const open=e=>e.get('[data-bed="19"]').click();
const plots=e=>e.get('.farm-field').querySelectorAll('.farm-plot');
const posts=e=>e.requests.filter(x=>x.options?.method==='POST');
const result=(farm,bed=19)=>{
  const updated=structuredClone(farm);
  Object.assign(updated.plots[4],{bed,unlocked:true});
  updated.nextPlot.plot++;
  return updated;
};

test('a free patch previews the fifth bed, live balance and level before any charge',async()=>{
  const e=setup(),farm=make();e.setProfile({...e.profile,coins:63});await e.load(farm);
  assert.equal(plots(e).length,4);
  assert.equal(e.get('.farm-field').querySelectorAll('.farm-free-bed').length,16);
  open(e);assert.equal(e.get('.farm-expand-price').textContent,'开启第5个需要花费100盒币');
  assert.ok(confirm(e).disabled);assert.equal(e.get('.farm-expand-notice').textContent,'盒币不足，无法开启');
  confirm(e).click();assert.equal(posts(e).length,0);
  e.setProfile({...e.profile,coins:100});assert.equal(confirm(e).disabled,false);
  const stale=confirm(e);e.get('.farm-close').click();stale.click();assert.equal(posts(e).length,0);
  const novice=setup();await novice.load({...make(),level:1});open(novice);assert.ok(confirm(novice).disabled);
  assert.match(novice.get('.farm-expand-notice').textContent,/2 级/);assert.equal(posts(novice).length,0);
});
test('one click pays for one selected patch, renders the right patch and cannot reuse disconnected controls',async()=>{
  const e=setup(),farm=make();await e.load(farm);open(e);
  const button=confirm(e);button.click();button.click();
  assert.equal(posts(e).length,1);
  const request=posts(e)[0];assert.equal(request.url,'/api/farm/action');
  assert.deepEqual({...request.options.body},{action:'openPlot',plot:4,bed:19});
  assert.equal(plots(e).length,4);
  e.ack(request,result(farm),{profile:{...e.profile,coins:2900},receiptId:'plot-5',expansion:{plot:4,bed:19,cost:100}});
  await settle();assert.equal(e.profile.coins,2900);assert.equal(confirm(e),null);
  assert.equal(e.get('[data-bed="19"]'),null);assert.ok(e.get('[data-bed="4"]'));
  assert.equal(plots(e).length,5);assert.equal(e.get('[data-plot="4"]').style.left,'374px');
  button.click();assert.equal(posts(e).length,1);
});
test('a wrong bed in a receipt forces a refresh and cannot authorize a stale expansion',async()=>{
  const e=setup(),farm=make();await e.load(farm);open(e);confirm(e).click();
  e.ack(posts(e)[0],result(farm,9),{profile:{...e.profile,coins:20},receiptId:'other',expansion:{plot:4,bed:9,cost:100}});
  await settle();assert.equal(e.profile.coins,3000);assert.equal(plots(e).length,4);
  const check=e.requests.at(-1);assert.equal(check.url,'/api/farm');e.ack(check,result(farm));await settle();
  assert.equal(plots(e).length,5);assert.ok(confirm(e).disabled);
  assert.match(e.get('.farm-expand-notice').textContent,/变化/);
  confirm(e).click();assert.equal(posts(e).length,1);
});
