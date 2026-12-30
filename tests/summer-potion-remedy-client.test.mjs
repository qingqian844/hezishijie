import test from 'node:test';
import assert from 'node:assert/strict';
import {potionClient} from './helpers/summer-potion-client.mjs';

test('特别的交易 · 两章都要完成，广场只商议，到码头才能按任意顺序贴四角',t=>{
 const x=potionClient(t,'remedy');x.shadow();x.render();assert.match(x.text(),/前章未完成/);
 x.click('去看迷你小绿仙');assert.deepEqual(x.jumps.at(-1),['continue','potion',true]);
 x.tiny();x.render();x.click('去盒子广场');assert.deepEqual(x.jumps.at(-1),['square','potion',true]);
 x.p.visit('square');x.play('plan','poster');x.render();assert.ok(!x.find('左上'));
 x.p.visit('matou');let mask=0;
 for(const i of [3,0,2,1]){
  const label=['左上','右上','左下','右下'][i];
  x.render();x.click(label);assert.equal(x.calls.at(-1).facet,i);
  x.play('poster',i);mask|=1<<i;x.render();
  if(mask!==15){assert.ok(x.find(label).disabled);assert.equal(x.page('remedy').marks,mask);}
 }
 x.click('去巴拉布城西');assert.deepEqual(x.jumps.at(-1),['3','potion',true]);assert.equal(x.count(),20);
});
function market(t){
 const x=potionClient(t,'remedy');x.shadow();x.tiny();x.p.visit('square');
 x.play('plan','poster');x.p.visit('matou');
 for(const i of [1,0,3,2])x.play('poster',i);
 x.p.visit('3');x.play('sale','hero');x.p.visit('matou');x.play('float','air');return x;
}
test('特别的交易 · 先递超人解药，再换精灵解药。拒绝混淆方向、伪造扣款或旧身份',t=>{
 const x=market(t);x.render();x.click('精灵解药');assert.equal(x.calls.length,0);
 x.click('超人解药');assert.equal(x.calls.at(-1).answer,'hero');
 const {request,result}=x.play('offer','hero');
 for(const mutate of [d=>d.receipt.action='receive',d=>d.receipt.answer='spirit',d=>d.receipt.cost={coins:1},
    d=>d.summer.books.remedy.last.ticket=d.receipt.after,d=>d.summer.books.remedy.previous='shadow',
    d=>d.receipt.account='other',d=>d.summer.books.remedy.last.scene='3']){
  const bad=structuredClone(result);mutate(bad);assert.equal(x.valid(bad,request),false);
 }
 x.p.visit('matou',20);assert.ok(x.valid(x.read()));x.render();x.click('超人解药');assert.equal(x.calls.length,1);
 x.click('精灵解药');assert.equal(x.calls.at(-1).answer,'spirit');x.play('receive','spirit');
});
test('特别的交易 · 只救剧情小绿仙，回看七步和自愿返回绿洲都不写任务',t=>{
 const x=market(t);x.play('offer','hero');x.play('receive','spirit');x.render();
 x.click('自己的精灵');assert.equal(x.calls.length,0);x.play('rescue','green');x.render();
 assert.equal(x.count(),25);x.click('翻看线索');
 for(const label of ['商议','贴海报','买药','升空','给解药','换解药','救助']){
  x.click('✓ '+label);assert.match(x.text(),/本页只读/);
 }
 x.click('回到结尾');x.click('回绿洲');assert.deepEqual(x.jumps.at(-1),['backOasis','potion',true]);
 assert.equal(x.calls.length,0);assert.equal(x.count(),25);
});
