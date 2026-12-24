import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {roomFrame} from './helpers/spirit-room-frame.mjs';
import {growthLeague,ends} from './helpers/spirit-growth-season.mjs';

function page(g,a,options){
 const readPage=()=>g.store.getSpiritGrowthSeason(a.account,a.context);
 return roomFrame({...g,a,post:a.claim,readPage},'growth','growth-season',options);
}

test('成长季手册 · 核对成绩后才列百强和最近战斗。跨站、重复名次、虚报等级或过期成绩不接管资料',async t=>{
 const x=growthLeague(t),a=x.play();a.finish();
 assert.equal(page(x,a,{owner:false}).calls.length,0);
 const {el,press,result,reply,adopted}=page(x,a);
 for(const alter of [v=>v.start++,v=>v.server=8,v=>v.mine.stars++,v=>v.rows[0].mine=false,
  v=>v.last.stars=10,v=>v.last.kind='hidden',v=>v.summary.course.wins=0,v=>v.eggId=randomUUID(),
  v=>v.rows.push(v.rows[0]),v=>v.ready=true,v=>v.phase='finished']){
  const r=result();alter(r.growthSeason);await reply(r);
  assert.equal(el('mine').disabled,true);assert.equal(el('total').textContent,'—');press('重新读取');
 }
 await reply();assert.equal(adopted.length,0);
 assert.equal(el('total').textContent,'1');assert.match(el('hint').textContent,/试炼场.*成长星 \+1/);
 el('ranking').onclick();assert.ok(el('sheet').querySelector('.active'));
 el('rules').onclick();assert.ok(el('sheet').querySelector('.guide'));
});

test('成长季手册 · 未结算不能领，跨零点自动刷新，取消不留单，重复点击或丢响应只领一颗',async t=>{
 const x=growthLeague(t);x.at(ends-1);
 const p=x.play();p.finish();
 const {el,press,find,tick,reply,calls,adopted,messages,result}=page(x,p);
 await reply();el('mine').onclick();assert.equal(calls.length,1);
 tick(1);assert.equal(calls.length,2);await reply();assert.equal(el('mine').textContent,'领取泰迪熊熊蛋');
 el('mine').onclick();press('再想想');assert.equal(calls.length,2);
 el('mine').onclick();const yes=press('确认领取');yes.click();assert.equal(calls.length,3);
 const original=result(),id=original.receipt.eggId;
 await reply(null);press('重试原操作');assert.deepEqual(calls[2].options.body,calls[3].options.body);
 const other=result();other.receipt.eggId=randomUUID();await reply(other);
 assert.equal(adopted.length,0);assert.ok(find('重试原操作'));
 press('重试原操作');await reply();assert.equal(adopted.length,1);
 assert.equal(p.read().eggs.length,1);assert.equal(el('mine').textContent,'去孵化箱');
 el('mine').onclick();assert.equal(messages[0].destination,'egg');assert.equal(messages[0].eggId,id);
});

test('成长季手册 · 新赛季开始时撤掉旧确认，离开小屋、切场或登出后不接收迟到请求',async t=>{
 const x=growthLeague(t);x.at(ends-1);
 const p=x.play();p.finish();x.tick(10);
 const view=page(x,p);await view.reply();view.el('mine').onclick();assert.ok(view.find('确认领取'));
 view.tick(p.board().next-x.now());await view.reply();
 assert.ok(!view.find('确认领取'));assert.equal(view.el('total').textContent,'0');
 assert.equal(view.calls.length,2);assert.ok(!view.calls.some(c=>c.options.body));
 for(const leave of ['box:scenechanged','box:logout','pagehide']){
  const ui=page(x,p),data=ui.result();
  if(leave==='box:scenechanged')ui.host.BoxScenes.current='home';
  (leave==='pagehide'?ui.win:ui.host).emit(leave);
  assert.equal(ui.calls[0].options.signal.aborted,true);await ui.reply(data);ui.tick(86400000);
  assert.equal(ui.calls.length,1);assert.equal(ui.adopted.length,0);
 }
});

test('成长季手册 · 只导航至精灵情报、闯关、营救手册、拜访簿和仓库，不代打、代领或代为开门',async t=>{
 const x=growthLeague(t),a=x.play();a.finish();x.at(ends);
 for(const [label,destination] of [['精灵情报','mirror'],['去闯关','course'],['去山洞','mino'],['去拜访','friendship'],['','storage']]){
  const ui=page(x,a),data=ui.result();data.growthSeason.space=false;await ui.reply(data);
  if(label)ui.press(label);else ui.el('mine').onclick();
  assert.equal(ui.messages.length,1);assert.equal(ui.messages[0].rule,'growthSeason');
  assert.equal(ui.messages[0].destination,destination);
  assert.equal(ui.calls.length,1);assert.equal(a.board().prize,null);
 }
});
