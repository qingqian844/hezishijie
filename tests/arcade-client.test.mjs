import assert from 'node:assert/strict';
import test from 'node:test';
import * as ArcadeBoard from '../public/legacy/canvas/arcade/board.mjs';
import counter from './helpers/scene-counter.cjs';

async function client(reduced=false){
  const timers=[],frames=[],keys=[];
  const x=counter('arcade','gamehall','',{
    ArcadeBoard,matchMedia:()=>({matches:reduced}),
    requestAnimationFrame(fn){frames.push(fn);return frames.length;},
    setTimeout(fn){timers.push(fn);},
    addEventListener(name,fn){if(name==='keydown')keys.push(fn);}
  });
  const {account,scene,server}=x.owner,counts=Object.fromEntries(ArcadeBoard.FRUIT.map(id=>[id,0]));
  const profile=structuredClone(x.owner),round='0'.repeat(32);
  const arcade={account,scene,server,round,counts,collected:[]};
  assert.equal(x.requests[0].url,'/api/arcade');
  await x.reply({profile,arcade});
  const move=key=>keys.forEach(fn=>fn({key,preventDefault(){}}));
  const answer=()=>{
    const input=x.requests.at(-1).body,caught=ArcadeBoard.grab(input.round,input.aim);
    const receipt={...input,caught,server,changed:!!caught};
    const data=structuredClone({profile,arcade,receipt});data.arcade.round='1'.repeat(32);
    if(caught){
      data.profile.inventory.items.push([ArcadeBoard.names[caught],caught,3,1]);data.profile.revision++;
      data.arcade.counts[caught]=1;data.arcade.collected=[caught];
    }
    return data;
  };
  return {...x,frames,move,timers,answer,round};
}

test('手动微调、按空格下爪：只发看得见的位置，动画期间重复点击不多发，回执后更新库存',async()=>{
  const x=await client(true);
  assert.equal(x.frames.length,0);
  assert.ok(x.btn('自动移动'));
  for(let i=0;i<14;i++)x.move('ArrowRight');
  assert.match(x.byId('hint').textContent,/已对准葡萄/);
  x.move(' ');x.btn('下爪').click();x.move(' ');x.move('ArrowLeft');
  assert.equal(x.requests.length,1);
  assert.equal(x.timers.length,1);
  assert.ok(x.elements.some(e=>e.isConnected&&e.className==='plush lift'&&e.alt==='葡萄'));
  x.timers.shift()();
  assert.equal(x.requests.length,2);assert.equal(x.requests[1].url,'/api/arcade/action');
  const input=x.requests[1].body;
  assert.equal(input.round,x.round);assert.equal(input.aim,80);
  assert.deepEqual(Object.keys(input).sort(),['action','aim','requestId','round']);
  await x.reply(x.answer());
  assert.deepEqual(x.owner.inventory.items,[['葡萄','16008',3,1]]);
  assert.match(x.byId('hint').textContent,/葡萄.*放进/);
  x.btn('返回大棚').click();assert.equal(x.messages.at(-1).type,'box-world-close-game');
});

test('自动轨道基于时间更新；暂停、微调、继续不启动第二个循环；空爪不写入资料',async()=>{
  const x=await client();
  x.frames.shift()(1000);x.frames.shift()(1052);
  const hook=x.elements.find(e=>e.className==='hook');
  assert.equal(hook.style.left,'324px');
  x.btn('左移一格').click();assert.equal(hook.style.left,'320px');
  x.btn('自动移动').click();assert.equal(x.frames.length,1);
  x.frames.shift()(1100);assert.equal(x.frames.length,1);
  x.btn('下爪').click();x.frames.shift()(1200);
  assert.equal(x.frames.length,0);
  x.timers.shift()();
  await x.reply(x.answer());assert.equal(x.adopted.length,0);
  assert.match(x.byId('hint').textContent,/差一点/);
  x.btn('下爪').click();x.btn('返回大棚').click();x.timers.shift()();
  assert.equal(x.requests.length,2);
});

test('收据丢失只核对原抓取；错误奖品、盘号、角色、背包数量一律不采用',async()=>{
  for(const change of [o=>o.receipt.caught='16006',o=>o.receipt.round='3'.repeat(32),
    o=>o.arcade.account='other',o=>o.arcade.counts['16008']=3,o=>o.profile.inventory.items=[],
    o=>{o.profile.inventory.items=[];o.arcade.counts['16008']=0;}]){
    const x=await client(true);
    for(let i=0;i<14;i++)x.btn('右移一格').click();
    x.btn('下爪').click();x.timers.shift()();
    x.pending.shift().reject(Error('测试掉线'));await new Promise(r=>setImmediate(r));
    x.btn('核对收据').click();
    assert.equal(x.requests[1].body.requestId,x.requests[2].body.requestId);
    const wrong=x.answer();change(wrong);await x.reply(wrong);
    assert.match(x.byId('hint').textContent,/收据没有核对/);
    assert.equal(x.adopted.length,0);
  }
});
