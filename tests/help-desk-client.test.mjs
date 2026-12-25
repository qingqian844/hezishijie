import test from 'node:test';
import assert from 'node:assert/strict';
import counter from './helpers/scene-counter.cjs';
import {sceneActivity} from './helpers/scene-activity.mjs';

function classroom(t){
 const x=sceneActivity(t),a=x.player('小橡果','6'),timers=[];
 const read=()=>x.store.getSchoolStory(a.account,'help-desk',a.context);
 async function open(scene){
  a.visit(scene);
  const c=counter('help-desk',scene,'',{setTimeout(fn,ms){timers.push({fn,ms});}},a.profile());
  await c.reply(read());
  const press=key=>{const b=c.btn(key);assert.ok(b&&!b.disabled,key);b.click();};
  const send=()=>x.store.schoolStoryAction(a.account,'help-desk',c.requests.at(-1).body,a.context);
  async function save(key){press(key);await c.reply(send());}
  function go(key,id){
   press(key);const m=c.messages.at(-1);
   assert.equal(m.rule,'help-desk');assert.equal(m.destination,id);
   assert.deepEqual(structuredClone(m.target),{account:a.account,server:a.profile().server,scene});
   assert.deepEqual(c.adopted,[]);
  }
  return {c,press,go,save,send};
 }
 return {...x,a,timers,read,open};
}
test('问答练习 · 错误选项留在当前页，保留回信时钟，阅读线索簿不再提交',async t=>{
 const {timers,open,read,tick}=classroom(t);
 let p=await open('6');assert.equal(p.c.requests[0].url,'/api/help-desk');
 await p.save('问号小姐');assert.ok(p.c.btn('问号小姐').disabled);
 await p.save('知道先生');p.go('去盒子广场','square');
 p=await open('square');await p.save('陪豆豆去提问');p.go('去议事厅','townHall');
 p=await open('townHall');
 p.press('进不了游戏');assert.equal(p.c.requests.length,1);await p.save('物品丢失');
 p.press('请快帮忙');assert.equal(p.c.requests.length,2);await p.save('星星红帽不见了');
 p.press('肯定是兔子拿的');assert.equal(p.c.requests.length,3);await p.save('早上在广场发现');
 assert.ok(p.c.btn('直接提交'));await p.save('附图提交');
 assert.equal(timers[0].ms,5240);assert.ok(!p.c.btn('查看答复'));
 tick(5000);p.press('重读进度');await p.c.reply(read());
 const n=p.c.requests.length;timers[0].fn();assert.equal(p.c.requests.length,n);
 assert.equal(timers[1].ms,240);tick(240);
 timers[1].fn();await p.c.reply(read());assert.ok(!p.c.btn('附图提交'));
 await p.save('查看答复');p.go('去盒子广场','square');
 p=await open('square');p.press('蓝月亮');assert.equal(p.c.requests.length,1);
 await p.save('黄星星');p.go('去中央车站','1');
 p=await open('1');await p.save('记下站长的线索');p.go('去巴拉布城东','4');
 p=await open('4');await p.save('盒号线索卡');await p.save('对话画面卡');
 p.press('翻看线索');
 const entries=p.c.elements.find(e=>e.className==='clues').children.map(e=>e.children[1].textContent);
 assert.equal(entries.length,12);assert.equal(entries[0],'请教问号小姐');assert.equal(entries[6],'附练习图提交');
 assert.equal(entries.at(-1),'保留对话画面');p.press('回到结局');assert.equal(p.c.requests.length,3);
 assert.ok(read().story.done);
});

test('初次提交的答复必须对应原卡片。跨册回复和场景切换不能推进',async t=>{
 const {open,read}=classroom(t),p=await open('6');
 p.press('知道先生');const saved=p.send(),before=p.c.requests.at(-1).body;
 await p.c.reply({...saved,receipt:{...saved.receipt,choice:'miss'}});
 p.press('核对收据');assert.deepEqual(p.c.requests.at(-1).body,before);
 await p.c.reply(p.send());assert.ok(p.c.btn('知道先生').disabled);
 p.press('重读进度');const reply=read();
 await p.c.reply({...reply,story:{...reply.story,book:'teachers-day'}});
 assert.ok(!p.c.btn('问号小姐'));p.press('刷新');await p.c.reply(read());
 p.press('问号小姐');p.c.owner.server=20;p.c.events['box:profile']();
 await p.c.reply(p.send());assert.ok(!p.c.btn('去盒子广场'));
 assert.deepEqual(p.c.adopted,[]);
});
