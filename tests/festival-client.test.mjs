import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';

async function board(t){
  const x=sceneActivity(t),p=x.player('年画','newYearPlaza');
  const c=counter('festival','newYearPlaza','',{},p.profile());
  assert.equal(c.requests[0].url,'/api/festival');
  await c.reply(x.store.getFestival(p.account,p.context));
  const result=()=>x.store.festivalAction(p.account,c.requests.at(-1).body,p.context);
  const tap=label=>{const b=c.btn(label);assert.ok(b,label+' Not Found');assert.ok(!b.disabled,label);b.click();return b;};
  const play=labels=>{for(const label of labels)tap(label);return tap('交给年年');};
  return {...c,p,tap,result,play,[Symbol.dispose]:x[Symbol.dispose]};
}

test('欢乐闹新年点选、撤回、错答、重做、翻篇和返回广场，不跳过步骤',async t=>{
  const c=await board(t);
  assert.ok(c.btn('过腊八喽'));assert.ok(c.btn('喜闹元宵'));assert.ok(c.btn('第2步 一碗腊八粥').disabled);
  c.tap('红豆');c.tap('红豆');c.tap('红枣');c.tap('重选');assert.ok(c.btn('交给年年').disabled);
  const old=c.play(['核桃','红豆','小米']);old.click();assert.equal(c.requests.length,2);
  assert.equal(c.requests[1].url,'/api/festival/action');assert.deepEqual(Object.keys(c.requests[1].body).sort(),['action','requestId','selection','ticket']);
  await c.reply(c.result());assert.match(c.byId('hint').textContent,/再试|再来/);assert.equal(c.adopted.length,0);
  c.play(['糯米','小米','红豆']);await c.reply(c.result());assert.equal(c.adopted.length,1);
  assert.match(c.byId('hint').textContent,/红枣/);assert.ok(c.btn('下一步'));
  c.tap('下一步');c.play(['挑米','淘洗','小火煮']);await c.reply(c.result());
  c.tap('下一步');c.play(['红枣']);await c.reply(c.result());
  assert.match(c.byId('hint').textContent,/红枣/);assert.equal(c.adopted.length,3);c.tap('下一章');
  assert.ok(c.btn('红灯笼'));c.tap('过腊八喽');c.tap('第1步 米缸里的香味');
  c.play(['红豆','小米','糯米']);await c.reply(c.result());assert.match(c.byId('hint').textContent,/已领|重温/);
  c.tap('回广场');assert.equal(c.messages.at(-1).type,'box-world-close-game');
});

test('欢乐闹新年重试仅核对原收据，角色切换、进度不同步、库存或材料不符不接入资料',async t=>{
  for(const patch of [r=>r.receipt.ticket=randomUUID(),r=>r.profile.inventory.items=[],
    r=>r.festival.chapters[0].steps[0].done=false,r=>r.festival.chapters[0].material.id='71000037',
    r=>r.festival.account='other',r=>r.receipt.selection=[3,3,3]]){
    using c=await board(t);c.play(['红豆','小米','糯米']);
    const first=c.result();c.pending.shift().reject(Error('本机掉线'));await new Promise(r=>setImmediate(r));
    c.tap('核对收据');assert.equal(c.requests.at(-1).body.requestId,first.receipt.requestId);
    const retry=c.result();assert.ok(retry.replayed);patch(retry);await c.reply(retry);
    assert.match(c.byId('hint').textContent,/收据没有核对/);assert.equal(c.adopted.length,0);
  }
  const c=await board(t);c.play(['红豆','小米','糯米']);
  c.owner.scene='1';c.events['box:scenechanged']();await c.reply(c.result());
  assert.equal(c.messages.at(-1).type,'box-world-close-game');assert.equal(c.adopted.length,0);
});

test('新春衣架：逐章亮灯，一键领一顶；断线核对、重复点击不会重复领取，锁定款可跳到对应章节',async t=>{
  const c=await board(t);
  c.tap('新春衣架');assert.equal(c.btn('领取小小鞭炮'),undefined);c.tap('回去点灯');
  for(const pick of [['红豆','小米','糯米'],['挑米','淘洗','小火煮'],['红枣']]){
    c.play(pick);await c.reply(c.result());if(pick.length>1)c.tap('下一步');
  }
  c.tap('新春衣架');
  const n=c.requests.length,claim=c.tap('领取小小鞭炮');claim.click();
  assert.equal(c.requests.length,n+1);const msg=c.requests.at(-1).body;
  assert.deepEqual(Object.keys(msg).sort(),['action','hatId','requestId','ticket']);
  assert.equal(msg.hatId,'10360');assert.equal(msg.action,'claimHat');
  const ok=c.result();c.pending.shift().reject(Error('断线'));await new Promise(r=>setImmediate(r));
  c.tap('核对收据');assert.equal(c.requests.at(-1).body.requestId,ok.receipt.requestId);
  const v=c.result();assert.equal(v.replayed,true);await c.reply(v);
  assert.equal(c.owner.inventory.caps.filter(row=>row[0]==='10360').length,1);
  assert.equal(c.btn('领取小小鞭炮'),undefined);assert.match(c.byId('hint').textContent,/小小鞭炮/);
  c.tap('回去点灯');c.tap('准备过大年');assert.ok(c.btn('红灯笼'));
  c.tap('新春衣架');c.tap('前往喜闹元宵');assert.ok(c.btn('满月'));
  assert.equal(c.owner.inventory.items.length,3);
});
