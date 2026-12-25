import test from 'node:test';
import assert from 'node:assert/strict';
import counter from './helpers/scene-counter.cjs';
import {sceneActivity} from './helpers/scene-activity.mjs';

function classroom(t){
 const x=sceneActivity(t),a=x.player('小橡果','2'),timers=[];
 const read=()=>x.store.getSchoolStory(a.account,'teachers-day',a.context);
 async function open(scene){
  a.visit(scene);
  const c=counter('teachers-day',scene,'',{setTimeout(fn,ms){timers.push({fn,ms});}},a.profile());
  await c.reply(read());
  const press=key=>{const b=c.btn(key);assert.ok(b&&!b.disabled,key);b.click();};
  const send=()=>x.store.schoolStoryAction(a.account,'teachers-day',c.requests.at(-1).body,a.context);
  async function save(key){press(key);await c.reply(send());}
  function go(key,id){
   press(key);const m=c.messages.at(-1);
   assert.equal(m.rule,'teachers-day');assert.equal(m.destination,id);
   assert.deepEqual(structuredClone(m.target),{account:a.account,server:a.profile().server,scene});
   assert.deepEqual(c.adopted,[]);
  }
  return {c,press,go,save,send};
 }
 return {...x,a,timers,read,open};
}
test('两件礼物交给松鼠，转场、舞步、追逐、班会与十二条线索都按原单进度显示',async t=>{
 const {timers,open,read,tick}=classroom(t);
 let p=await open('2');assert.equal(p.c.requests[0].url,'/api/teachers-day');
 p.press('交给小松鼠');p.press('松果');p.press('交给小松鼠');assert.equal(p.c.requests.length,1);
 const old=p.c.btn('交给小松鼠');
 p.press('鲜花');assert.equal(p.c.btn('鲜花').attrs['aria-pressed'],'true');
 p.press('贺卡');assert.equal(p.c.btn('鲜花').attrs['aria-pressed'],'false');
 await p.save('交给小松鼠');old.click();assert.equal(p.c.requests.length,2);
 assert.ok(!p.c.btn('贺卡'));p.press('鲜花');await p.save('交给小松鼠');
 p.go('去火焰山','volcano');
 p=await open('volcano');await p.save('展开画卷');p.press('语文老师');assert.equal(p.c.requests.length,2);
 await p.save('兔子怪怪');p.go('去妞妞小庄','5');
 p=await open('5');p.press('跳起');p.press('向右');assert.equal(p.c.requests.length,1);
 await p.save('向左');assert.ok(p.c.btn('向左').disabled);await p.save('跳起');await p.save('向右');
 p.go('去赛车场','raceTrack');
 p=await open('raceTrack');p.press('菠菜');p.press('米诺');await p.save('小松鼠');
 p.press('兔子画像');p.press('爱心贺卡');assert.equal(p.c.requests.length,2);await p.save('老师画像');
 assert.equal(timers[0].ms,4200);assert.ok(!p.c.btn('回乐园开班会'));
 tick(4000);p.press('重读进度');await p.c.reply(read());timers[0].fn();
 assert.equal(timers[1].ms,200);assert.ok(!p.c.btn('回乐园开班会'));
 tick(200);timers[1].fn();p.go('回乐园开班会','2');
 p=await open('2');for(const key of ['送贺卡','献花','挂画像'])await p.save(key);
 p.press('重看松鼠取画');p.press('回到结局');p.press('翻看线索');
 const entries=p.c.elements.find(e=>e.className==='clues').children.map(e=>e.children[1].textContent);
 assert.equal(entries.length,12);assert.equal(entries[0],'练习拿贺卡');assert.equal(entries[11],'挂起画像');
 assert.equal(p.c.requests.length,4);assert.ok(read().story.done);
});
test('迟到、跨册和同页不符的请求回复不推进',async t=>{
 const {open,read}=classroom(t),p=await open('2');
 p.press('鲜花');p.press('交给小松鼠');const saved=p.send();
 const before=p.c.requests.at(-1).body;
 await p.c.reply({...saved,receipt:{...saved.receipt,choice:'card'}});
 p.press('核对收据');assert.deepEqual(p.c.requests.at(-1).body,before);
 await p.c.reply(p.send());assert.ok(!p.c.btn('鲜花'));
 p.press('重读进度');const reply=read();
 await p.c.reply({...reply,story:{...reply.story,book:'homework'}});
 assert.ok(!p.c.btn('贺卡'));p.press('刷新');await p.c.reply(read());
 p.press('贺卡');p.press('交给小松鼠');p.c.owner.server=20;p.c.events['box:profile']();
 await p.c.reply(p.send());assert.ok(!p.c.btn('去火焰山'));
 assert.deepEqual(p.c.adopted,[]);
});
