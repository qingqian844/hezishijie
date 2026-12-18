import test from 'node:test';
import assert from 'node:assert/strict';
import {createAntguardClient} from '../public/legacy/canvas/antguard/antguard-client.mjs';
import {fixture} from './antguard-fixture.mjs';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function clientFixture(t){
  const x=fixture(t),a=x.user(),c=x.session(a),adopted=[],calls=[],statuses=[];let lose='',gate=null;
  const adapter=createAntguardClient({getScope:()=>x.profile(a),onProfile:p=>adopted.push(p),onStatus:s=>statuses.push(s),async request(path,options={}){
    if(path==='/api/antguard')return x.store.getAntguard(a,c);
    calls.push(structuredClone(options.body));const value=x.store.antguardAction(a,options.body,c);
    if(gate)await gate.promise;
    if(lose===options.body.action){lose='';throw Error('isolated lost reply');}return value;
  }});
  return {...x,a,c,adapter,adopted,calls,statuses,lose(action){lose=action;},gate(){let done;gate={promise:new Promise(r=>done=r)};return ()=>{gate=null;done();};}};
}

test('client and server complete ordinary control replay, then display only actual payout',async t=>{
  const x=clientFixture(t);assert.equal(await x.adapter.load(),true);assert.equal(await x.adapter.start(),true);
  for(let frame=0;frame<10000&&x.adapter.state().phase!=='settled';frame++){
    if(x.adapter.state().phase==='play'){x.advance(17);x.adapter.advance(frame%30<10?12:0);}
    if(frame%60===0||x.adapter.state().phase!=='play')await tick();
  }
  await tick();assert.equal(x.adapter.state().phase,'settled');assert.equal(x.adapter.state().settled.coins,3);assert.equal(x.adapter.state().game.plan.pending,false);assert.equal(x.profile(x.a).coins,3003);
  assert.ok(x.calls.every(b=>!Object.hasOwn(b,'score')&&!Object.hasOwn(b,'coins')));assert.equal(x.calls.filter(b=>b.action==='settle').length,1);
  assert.equal(x.adapter.intro(),true);assert.equal(x.adapter.state().phase,'intro');x.adapter.close();
});

test('lost start and input replies retry the identical permanent nonce and stop simulation',async t=>{
  const x=clientFixture(t);await x.adapter.load();x.lose('start');assert.equal(await x.adapter.start(),false);assert.equal(x.adapter.state().pauseReason,'error');const first=x.calls[0];assert.equal(await x.adapter.retry(),true);assert.deepEqual(x.calls[1],first);
  x.lose('input');for(let n=0;n<120;n++){x.advance(17);x.adapter.advance(4);}await tick();assert.equal(x.adapter.state().phase,'paused');assert.equal(x.adapter.state().pauseReason,'error');assert.equal(x.adapter.advance(15),false);
  const input=x.calls.at(-1);await x.adapter.retry();assert.deepEqual(x.calls.at(-1),input);assert.equal(x.one('SELECT frame FROM antguard_runs').frame,120);assert.equal(x.adapter.resume(),true);x.adapter.close();await tick();assert.equal(x.profile(x.a).coins,3000);
});

test('manual blur pause advances no frames and a new controller resumes only confirmed snapshot',async t=>{
  const x=clientFixture(t);await x.adapter.load();await x.adapter.start();for(let n=0;n<40;n++){x.advance(17);x.adapter.advance(4);}x.adapter.pause('blur');assert.equal(x.adapter.state().pauseReason,'blur');assert.equal(x.adapter.advance(12),false);await x.adapter.flush();
  const restored=createAntguardClient({getScope:()=>x.profile(x.a),request:async()=>x.store.getAntguard(x.a,x.c)});await restored.load();assert.equal(restored.state().phase,'paused');assert.equal(restored.state().game.frame,40);assert.equal(restored.resume(),true);restored.invalidate();x.adapter.close();
});

test('late response from old scene is discarded without profile adoption or automatic next action',async t=>{
  const x=clientFixture(t);await x.adapter.load();const count=x.adopted.length,release=x.gate(),promise=x.adapter.start();await tick();x.update(x.a,{scene:'home'});release();assert.equal(await promise,false);assert.equal(x.adopted.length,count);assert.equal(x.calls.length,1);assert.equal(x.profile(x.a).coins,3000);x.adapter.close();await tick();
});

test('closing a pending input stops all new frames and never claims a partial reward',async t=>{
  const x=clientFixture(t);await x.adapter.load();await x.adapter.start();for(let n=0;n<60;n++){x.advance(17);x.adapter.advance(12);}x.adapter.close();assert.equal(x.adapter.state().phase,'closed');assert.equal(x.adapter.advance(15),false);await tick();assert.equal(x.calls.at(-1).action,'abandon');assert.equal(x.calls.filter(b=>b.action==='settle').length,0);assert.equal(x.profile(x.a).coins,3000);
});

test('lost settlement reply never displays an unconfirmed award and its retry cannot pay twice',async t=>{
  const x=clientFixture(t);await x.adapter.load();await x.adapter.start();x.lose('settle');
  for(let frame=0;frame<10000&&x.adapter.state().pauseReason!=='error';frame++){
    if(x.adapter.state().phase==='play'){x.advance(17);x.adapter.advance(frame%30<10?12:0);}
    if(frame%60===0||x.adapter.state().phase!=='play')await tick();
  }
  await tick();assert.equal(x.adapter.state().pauseReason,'error');assert.equal(x.adapter.state().settled,null);assert.equal(x.adapter.state().game.plan.pending,true);assert.equal(x.profile(x.a).coins,3003);
  const lost=x.calls.at(-1);assert.equal(lost.action,'settle');await x.adapter.retry();assert.deepEqual(x.calls.at(-1),lost);assert.equal(x.adapter.state().settled.coins,3);assert.equal(x.profile(x.a).coins,3003);x.adapter.close();
});

test('灭蚁 · 回包途中产生一两帧时仍按批保存，末尾不足一批也按序结算',async t=>{
  const x=clientFixture(t),c=x.adapter;
  await c.load();await c.start();
  for(let i=0;i<5000&&c.state().phase==='play';i++){
    x.advance(17);c.advance(i%30<10?12:0);
    // 模拟 WebView 收到上一个回包前已画了下一帧。不能因队列非空就立即再发一次。
    if(i%2===0)await tick();
  }
  await tick();await tick();
  assert.equal(c.state().phase,'settled');assert.equal(c.state().settled.coins,3);
  const packets=x.calls.filter(r=>r.action==='input');
  assert.equal(packets.length,Math.ceil(2263/120));
  let at=0;
  for(const p of packets){
    assert.equal(p.fromFrame,at);
    assert.equal(p.inputs.length,Math.min(120,2263-at));at+=p.inputs.length;
  }
  assert.equal(at,2263);assert.equal(x.calls.filter(r=>r.action==='settle').length,1);
  c.close();
});

test('灭蚁 · 慢网积满自动暂停，按序排空后恢复，不丢暂停前的输入',async t=>{
  const x=clientFixture(t),c=x.adapter;
  await c.load();await c.start();const release=x.gate();
  for(let i=0;i<480;i++){x.advance(17);c.advance(0);}
  assert.equal(c.state().pauseReason,'network');assert.equal(c.state().buffered,360);
  assert.equal(c.advance(0),false);release();await tick();
  assert.equal(c.state().phase,'play');assert.equal(c.state().buffered,0);
  assert.deepEqual(x.calls.filter(r=>r.action==='input').map(r=>[r.fromFrame,r.inputs.length]),
    [[0,120],[120,180],[300,180]]);
  assert.equal(x.one('SELECT frame FROM antguard_runs').frame,480);c.close();
});
