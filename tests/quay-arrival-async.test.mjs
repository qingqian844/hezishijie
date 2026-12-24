import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read=name=>fs.readFileSync(new URL(name,import.meta.url),'utf8');
const tick=()=>new Promise(setImmediate);
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
const loaderSource=read('../public/legacy/local-scene-loading.js');
const fixture=read('./scene-loading.test.mjs');
const start=fixture.indexOf('function harness('),end=fixture.indexOf("\ntest('",start);
assert.ok(start>=0&&end>start);
const clockAnchor='return { context, api, profile,';
const fixtureBody=fixture.slice(start,end);
assert.equal(fixtureBody.split(clockAnchor).length,2,'reuse the existing loader DOM/timer/image adapter and expose only its clock');
const createHarness=vm.runInNewContext(fixtureBody.replace(clockAnchor,'return { get now(){return now;}, context, api, profile,')+'\nharness;',{vm,loaderSource,tick,deferred});

function voyage(){
  const h=createHarness();
  h.context.performance={now:()=>h.now};
  Object.assign(h.profile,{outfit:{hat:'10040'},coins:120,inventory:{caps:[['10040','救生圈',0,'Infinity']]}});
  vm.runInContext(read('../public/legacy/local-scenes.js'),h.context,{filename:'local-scenes.js'});
  assert.equal(h.context.BoxScenes.load('dada',{immediate:true}),true);
  vm.runInContext(read('../public/legacy/local-quay.js'),h.context,{filename:'local-quay.js'});
  h.emit('box:scenechanged',{id:'dada'});
  assert.equal(h.context.BoxQuay.remainingMs,120000);
  return h;
}
const buttons=h=>h.layer?.querySelectorAll('button')||[];
// 岸边的镜子、任务角色、漩涡和救援点也要完成预载。保留海滩背景未返回来模拟断线。
async function prepareBeach(h){
  await h.advance(120000);
  for(const src of ['/legacy/UI/mirror-portal-v1.png','/legacy/canvas/island/youyou.svg','/legacy/canvas/island/whirlpool.svg','/legacy/canvas/crater-rescue/shore.svg']){
    const image=h.images.find(img=>img.src===src);
    assert.ok(image,'missing beach asset: '+src);await h.finish(image);
  }
}
const beaches=h=>h.images.filter(img=>img.src==='/map/beach.jpg');
async function arrive(h,image){
  await h.finish(image);
  await h.advance(32);
  h.finalDecode.resolve();await tick();await tick();
}

test('expired voyage survives a real scene-loader image failure and its existing retry commits the source beach',async()=>{
  const h=voyage(),before=JSON.stringify(h.profile);
  await prepareBeach(h);
  assert.equal(h.context.BoxScenes.current,'dada');
  assert.equal(h.context.document.getElementById('dadaMin').textContent,'0');
  assert.equal(h.images[0].src,'/map/beach.jpg','use the actual registered destination, not a replacement scene');
  h.images[0].fail();await tick();
  assert.equal(h.layer.dataset.state,'error');
  assert.equal(h.context.BoxQuay.active,true,'arrival is not complete merely because async loading was accepted');
  buttons(h).find(b=>b.textContent==='重试').click();await tick();
  assert.equal(beaches(h)[1].src,'/map/beach.jpg');
  await arrive(h,beaches(h)[1]);
  assert.equal(h.context.BoxScenes.current,'beach');
  assert.equal(h.context.BoxScenes.scenes.beach.doors.dinosaur,'dinosaur');
  assert.equal(h.context.document.getElementById('isleYouyou').dataset.stage,'start');
  assert.equal(h.context.document.getElementById('isleVortex').title,'海底漩涡 · 已填 0 / 9');
  assert.equal(h.context.BoxQuay.active,false);
  assert.equal(JSON.stringify(h.profile),before,'a scene journey does not create inventory or currency');
});

test('cancelling a failed arrival exposes a user retry without another two-minute voyage',async()=>{
  const h=voyage();await prepareBeach(h);
  h.images[0].fail();await tick();buttons(h).find(b=>b.textContent==='取消').click();await tick();await tick();
  assert.equal(h.context.BoxScenes.current,'dada');
  assert.equal(h.context.BoxQuay.active,true,'cancelled loading must not discard the expired voyage');
  const retry=h.context.document.getElementById('quayArrivalRetry');
  assert.ok(retry,'the user has a visible recovery action after cancelling the loading layer');
  assert.equal(retry.textContent,'重新靠岸');assert.equal(h.context.BoxQuay.remainingMs,0);
  retry.click();retry.click();await tick();
  assert.equal(beaches(h).length,2,'repeated activation keeps one arrival attempt');
  await arrive(h,beaches(h)[1]);
  assert.equal(h.context.BoxScenes.current,'beach');assert.equal(h.context.BoxQuay.active,false);
  assert.equal(h.context.document.getElementById('quayArrivalRetry'),null);
});

test('leaving during a pending arrival cancels it and a late decoded beach cannot replace the chosen scene',async()=>{
  const h=voyage();await prepareBeach(h);
  assert.equal(h.images[0].src,'/map/beach.jpg');
  h.context.BoxScenes.load('matou',{immediate:true});
  assert.equal(h.context.BoxQuay.active,false);
  await arrive(h,h.images[0]);
  assert.equal(h.context.BoxScenes.current,'matou');
  assert.equal(h.context.document.getElementById('quayArrivalRetry'),null);
});

test('account, server, logout and page departure during failed arrival suppress late recovery controls',async()=>{
  for(const leave of [
    h=>{h.profile.account='another';h.emit('box:profile');},
    h=>{h.profile.server=4;h.emit('box:profile');},
    h=>h.emit('box:logout'),
    h=>h.emit('pagehide')
  ]){
    const h=voyage();await prepareBeach(h);h.images[0].fail();await tick();
    assert.equal(h.layer.dataset.state,'error');
    leave(h);await tick();await tick();
    assert.equal(h.context.BoxQuay.active,false);
    assert.equal(h.context.BoxScenes.loading,false);
    assert.equal(h.context.document.getElementById('quayArrivalRetry'),null);
    await h.advance(120000);
    assert.equal(h.context.BoxScenes.current,'dada','an invalidated owner cannot make a late beach jump');
  }
});
