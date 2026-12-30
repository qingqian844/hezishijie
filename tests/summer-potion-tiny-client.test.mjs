import test from 'node:test';
import assert from 'node:assert/strict';
import {potionClient} from './helpers/summer-potion-client.mjs';

test('迷你小绿仙 · 前章未结只能转到自己的前章，前章完成才出现城东线索',t=>{
 const x=potionClient(t,'tiny');
 assert.ok(x.valid(x.read()));x.render();assert.match(x.text(),/前章未完成/);
 assert.equal(x.find('看看用药后'),undefined);x.click('去看黑衣人的阴谋');
 assert.deepEqual(x.jumps.at(-1),['continue','potion',true]);assert.equal(x.count(),0);
 x.shadow();x.render();x.click('去巴拉布城东');assert.deepEqual(x.jumps.at(-1),['4','potion',true]);
 x.p.visit('4');x.render();x.click('看看用药后');assert.deepEqual({...x.calls.at(-1)},
  {story:'tiny',action:'mino',ticket:x.page('tiny').ticket});
});
test('迷你小绿仙 · 量尺只在本地显影，必须选中剧情小绿仙，错误选项不提交',t=>{
 const x=potionClient(t,'tiny');x.shadow();x.p.visit('4');x.play('mino');x.render();
 assert.ok(!x.find('变小了'));x.click('用量尺比一比');
 assert.ok(x.notes.at(-1).text.includes('虚线'));assert.equal(x.calls.length,0);
 x.play('inspect','tiny');x.render();x.click('自己的精灵');assert.equal(x.calls.length,0);
 x.click('剧情小绿仙');assert.equal(x.calls[0].answer,'green');x.play('carry','green');
 x.render();x.click('去绿洲');assert.deepEqual(x.jumps.at(-1),['oasis','potion',true]);
});
test('迷你小绿仙 · 绿洲先防守再出招，真实换站重读原站记录，回看不再调用战斗',t=>{
 const x=potionClient(t,'tiny');x.shadow();x.p.visit('4');x.play('mino');x.play('inspect','tiny');x.play('carry','green');
 x.p.visit('oasis');x.render();x.click('抓紧出招');assert.equal(x.calls.length,0);
 const {request,result}=x.play('trial','guard');
 for(const mutate of [d=>d.receipt.answer='strike',d=>d.receipt.story='shadow',
   d=>d.summer.books.tiny.last.after=request.ticket,d=>d.summer.books.tiny.marks=2,
   d=>d.summer.books.tiny.locked=true,d=>d.summer.books.shadow.last=null]){
  const bad=structuredClone(result);mutate(bad);assert.equal(x.valid(bad,request),false);
 }
 x.p.visit('oasis',20);assert.ok(x.valid(x.read()));x.render();assert.match(x.text(),/第二回合/);
 x.click('举盾防守');assert.equal(x.calls.length,0);x.play('trial','strike');
 x.play('aid','potion');x.render();x.click('翻看线索');x.click('✓ 试身手');
 assert.match(x.text(),/本页只读/);assert.equal(x.count(),15);
});
