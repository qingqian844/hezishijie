import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './helpers/farm-http-client-fixture.mjs';
import harness from './farm-progress-harness.cjs';

const cotton='22000001';
async function setup(t,count=4){
  const x=await fixture(t),{a,game}=x,{store}=game;
  store.savePosition(a.account,{scene:'farm',server:1,x:510,y:423,visitOwner:''});
  x.setXp(a,100);
  store.farmAction(a.account,{action:'buy',cropId:cotton,quantity:count});
  a.profile=store.getProfile(a.account);
  const h=x.adapter(a),{e}=h;
  await h.drain();
  e.api.showDrawer('seeds');
  return {e,h,x,jar:n=>harness.label(e,'棉花种子，数量 '+n),bed:n=>e.get('[data-plot="'+n+'"]'),
    posts:()=>e.requests.filter(r=>r.options?.method==='POST'),
    read:()=>store.getFarm(a.account).farm,carrying:()=>e.get('.farm-carried-seed')?.dataset.seed};
}

test('35:58 — carry the jar across four beds, debit stock only on each confirmed planting',async t=>{
  const {e,h,jar,bed,posts,read,carrying}=await setup(t);
  const card=jar(4).querySelector('.farm-jar-info');
  assert.equal(card.hidden,true);jar(4).emit('pointerenter');
  assert.equal(card.hidden,false);assert.match(card.textContent,/成长时间：3分钟预计产量：13收获经验：2/);
  jar(4).emit('pointerleave');assert.equal(card.hidden,true);
  jar(4).click();
  assert.equal(carrying(),cotton);assert.equal(posts().length,0);
  const grass=e.get('.farm-free-bed');
  assert.ok(grass);grass.click();assert.equal(e.get('#farmModal'),null);
  for(const [i,plot] of [3,1,0,2].entries()){
    const before=bed(plot);before.click();before.click();
    assert.ok(e.get('.farm-sow-meter'));assert.ok(e.get('.farm-sow-glass'));
    assert.equal(carrying(),cotton);assert.ok(jar(4-i));
    assert.equal(posts().length,i+1);assert.equal(posts().at(-1).options.body.plot,plot);
    await h.drain();assert.ok(jar(3-i));assert.equal(read().seeds[cotton],3-i);
    assert.equal(read().plots[plot].cropId,cotton);assert.ok(bed(plot).querySelector('.farm-plant'));
    assert.equal(carrying(),i===3?undefined:cotton);
    e.runTimeout(820);assert.equal(e.get('.farm-sow-meter'),null);
    if(i<3){bed(plot).click();assert.equal(posts().length,i+1);assert.equal(carrying(),cotton);}
  }
  assert.equal(jar(0).disabled,true);
  e.api.closeDrawer();e.api.showDrawer('seeds');assert.equal(jar(0),undefined);
});

test('empty jar and full farm both stop series without speculative sow, even with unlocked expansion spots',async t=>{
  const {e,h,jar,bed,posts,read,carrying}=await setup(t,5);
  jar(5).click();
  for(let i=0;i<4;i++){bed(i).click();await h.drain();}
  assert.equal(read().seeds[cotton],1);assert.equal(carrying(),undefined);
  assert.ok(jar(1));assert.equal(posts().length,4);
  harness.label(e,'背景').click();
  const scene=harness.label(e,'使用永久农场原景');
  assert.ok(scene.disabled);assert.equal(scene.getAttribute('aria-pressed'),'true');
  assert.match(scene.textContent,/永久/);assert.equal(e.get('.farm-seed-grid').children.length,6);
  assert.equal(e.get('.farm-inventory-empty'),null);
});

test('cancel with Escape, close, blur or scene change during a write: never revive the jar',async t=>{
  const {e,h,jar,bed,posts,read,carrying}=await setup(t,6);
  const cancel=[
    ()=>e.api.handleKeydown({key:'Escape',preventDefault(){},stopPropagation(){}}),
    ()=>e.emit('blur'),
    ()=>e.api.closeDrawer(),
    ()=>e.scene('station')
  ];
  for(const [i,interrupt] of cancel.entries()){
    if(i===3)e.api.showDrawer('seeds');
    jar(6-i).click();bed(i).click();
    const held=await h.capture(posts().at(-1));
    assert.equal(carrying(),cotton);interrupt();assert.equal(carrying(),undefined);
    await held.deliver();assert.equal(carrying(),undefined);
    if(i<2)assert.ok(jar(5-i));else assert.equal(e.get('.farm-drawer'),null);
  }
  assert.equal(read().seeds[cotton],2);
});

test('mismatched receipt stops carrying and refreshes without resending a planting',async t=>{
  const {e,h,jar,bed,posts,read,carrying}=await setup(t,2);
  jar(2).click();bed(1).click();const held=await h.capture(posts()[0]);
  held.result.data.planting.plot=3;await held.deliver();
  assert.equal(carrying(),undefined);assert.ok(jar(2));assert.equal(e.get('.farm-sow-meter'),null);
  assert.equal(e.requests.at(-1).url,'/api/farm');
  await h.drain();assert.ok(jar(1));assert.equal(posts().length,1);
  assert.equal(read().plots[1].cropId,cotton);assert.equal(read().seeds[cotton],1);
  jar(1).click();bed(3).click();await h.drain();
  assert.equal(carrying(),undefined);assert.ok(jar(0).disabled);assert.equal(posts().length,2);
});

test('choosing a bed and pressing its explicit Sow action remains single-use',async t=>{
  const {e,h,jar,bed,posts,carrying}=await setup(t);
  e.api.closeDrawer();bed(0).click();jar(4).click();harness.label(e,'播种棉花').click();
  await h.drain();assert.equal(carrying(),undefined);
  assert.equal(e.get('.farm-drawer'),null);assert.equal(posts().length,1);
});

test('direct jar mode keeps multi potato inventory separate from ordinary potato',async t=>{
  const {x,e,h,bed,posts,read,carrying}=await setup(t);
  const seedId='seed-e2-potato-multi',cropId='22000003';
  x.game.store.farmAction(x.a.account,{action:'buy',seedId,quantity:2});
  x.game.store.farmAction(x.a.account,{action:'buy',cropId,quantity:1});
  e.api.refresh();await h.drain();
  harness.label(e,'多产土豆种子，数量 2').click();bed(1).click();await h.drain();
  assert.equal(carrying(),seedId);assert.equal(read().seeds[seedId],1);
  bed(2).click();await h.drain();
  assert.equal(read().seeds[seedId],0);assert.equal(carrying(),undefined);
  assert.equal(read().seeds[cropId],1);assert.equal(posts().length,2);
  assert.equal(read().plots[2].cropId,cropId);assert.equal(read().plots[1].seedId,seedId);
});
