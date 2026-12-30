import test from 'node:test';
import assert from 'node:assert/strict';
import {potionClient} from './helpers/summer-potion-client.mjs';

test('黑衣人的阴谋 · 本人同站实景才能推进，错选不写，传输中断只读原进度',t=>{
 const x=potionClient(t);assert.ok(x.valid(x.read()));
 x.render();x.click('让精灵入睡');assert.equal(x.calls.length,0);assert.ok(x.notes.at(-1).error);
 x.click('提升精灵能力');
 assert.deepEqual({...x.calls[0]},{story:'shadow',action:'louis',answer:'boost',ticket:x.page('shadow').ticket});
 assert.equal(x.shell.receiptCheck({requestId:'sample-local'}).readOnly,true);
 const {request,result}=x.play('louis','boost');
 for(const mutate of [d=>d.receipt.account='other',d=>d.receipt.server=20,d=>d.receipt.scene='4',
   d=>d.receipt.reward={n:1},d=>d.receipt.ticket=d.receipt.after,d=>d.receipt.after=request.ticket,
   d=>d.summer.books.shadow.last=null,d=>d.summer.books.shadow.marks=1,d=>d.profile.visitOwner='visitor']){
  const bad=structuredClone(result);mutate(bad);assert.equal(x.valid(bad,request),false);
 }
 x.play('follow','east');x.render();x.click('去巴拉布城东');assert.deepEqual(x.jumps.at(-1),['4','potion',true]);
});
test('黑衣人的阴谋 · 城东分别点两人，不可重复，换站只展示原站记录',t=>{
 const x=potionClient(t);x.play('louis','boost');x.play('follow','east');x.p.visit('4',20);
 x.render();x.click('米诺');assert.equal(x.calls[0].facet,1);
 x.play('ask',1);x.p.visit('4',3);x.render();assert.ok(x.find('米诺').disabled);
 assert.ok(!x.find('菠菜').disabled);assert.match(x.notes.at(-1).text,/第 20 站/);
 x.play('ask',0);x.play('decide','pier');x.render();x.click('去码头');
 assert.deepEqual(x.jumps.at(-1),['matou','potion',true]);
});
test('黑衣人的阴谋 · 码头按近处、栈桥和船边推进，结尾与回看只读',t=>{
 const x=potionClient(t);x.play('louis','boost');x.play('follow','east');x.p.visit('4');
 x.play('ask',0);x.play('ask',1);x.play('decide','pier');x.p.visit('matou');
 x.render();x.click('船边');assert.equal(x.calls.length,0);
 for(const [i,key] of [[2,'近处'],[0,'栈桥'],[1,'船边']]){
  x.render();x.click(key);assert.equal(x.calls.at(-1).facet,i);x.play('trace',i);
 }
 x.play('watch','potion');x.render();x.click('翻看线索');x.click('✓ 找脚印');assert.match(x.text(),/本页只读/);
 x.click('回到结尾');x.click('剧情任务书');assert.equal(x.count(),9);assert.equal(x.calls.length,3);
 assert.deepEqual(x.jumps.at(-1),['book','potion',true]);
});
