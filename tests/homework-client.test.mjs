import test from 'node:test';
import assert from 'node:assert/strict';
import counter from './helpers/scene-counter.cjs';
import {sceneActivity} from './helpers/scene-activity.mjs';

function fixture(t,scene='5'){
 const x=sceneActivity(t),a=x.player('紫苏同学',scene);
 const timers=[];
 function open(){
  const ui=counter('homework',a.profile().scene,'',{setTimeout(fn,ms){timers.push({fn,ms});}},a.profile());
  function click(label){const b=ui.btn(label);assert.ok(b&&!b.disabled,label);b.click();}
  function cmd(){return structuredClone(ui.requests.at(-1).body);}
  function issue(){return x.store.schoolStoryAction(a.account,'homework',cmd(),a.context);}
  async function act(label){click(label);await ui.reply(issue());}
  return {ui,click,cmd,issue,act};
 }
 const read=()=>x.store.getSchoolStory(a.account,'homework',a.context);
 return {...x,a,timers,open,read};
}
test('从城东转小庄，携带位置、角色与服号，离开后不能靠旧卡片发出请求',async t=>{
 const {read,open,a}=fixture(t,'4'),{ui,click}=open();
 assert.equal(ui.requests[0].url,'/api/homework');
 await ui.reply(read());click('去妞妞小庄');
 assert.deepEqual(structuredClone(ui.messages),[{type:'box-world:journey-go',rule:'homework',
  destination:'5',target:{account:a.account,scene:'4',server:a.profile().server}}]);
 click('重读进度');assert.equal(ui.requests.length,1);
});
test('错人、没印的纸和没长耳朵的西瓜只提示，断线核对原单，关页后旧计时器不能续写',async t=>{
 const {open,a,read,timers,tick}=fixture(t);
 let panel=open();const {click,ui,cmd,issue}=panel;
 await ui.reply(read());click('菠菜');click('米诺');assert.equal(ui.requests.length,1);
 const old=ui.btn('奶泡');old.click();old.click();const lost=issue(),body=cmd();
 assert.equal(ui.requests.length,2);
 ui.pending.shift().reject(Error('断线'));await new Promise(r=>setImmediate(r));
 click('核对收据');assert.deepEqual(cmd(),body);const replay=issue();
 assert.ok(replay.replayed);assert.deepEqual(replay.receipt,lost.receipt);
 await ui.reply(replay);old.click();assert.equal(ui.requests.length,3);
 click('去农舍找奶泡');assert.equal(ui.messages.at(-1).destination,'nongshe');
 a.visit('nongshe');panel=open();await panel.ui.reply(read());
 panel.click('算术原稿');assert.equal(panel.ui.requests.length,1);
 for(const name of ['语文','算术','画画']){
  await panel.act(name+'兔印');
  if(name!=='画画')assert.equal(panel.ui.btn(name+'兔印').disabled,true);
 }
 panel.click('回妞妞小庄');assert.equal(panel.ui.messages.at(-1).destination,'5');
 a.visit('5');panel=open();await panel.ui.reply(read());
 panel.click('看看西瓜');panel.click('翻开书本');assert.equal(panel.ui.requests.length,1);
 await panel.act('拨开草垛');await panel.act('接过魔法教鞭');await panel.act('放下作业本');
 assert.equal(timers[0].ms,3500);assert.ok(!panel.ui.btn('去农舍看看'));
 tick(2400);panel.click('重读进度');await panel.ui.reply(read());timers[0].fn();
 assert.equal(timers[1].ms,1100);assert.ok(!panel.ui.btn('去农舍看看'));
 tick(1100);timers[1].fn();panel.click('去农舍看看');assert.equal(panel.ui.messages.at(-1).destination,'nongshe');
 a.visit('nongshe');panel=open();await panel.ui.reply(read());
 for(const name of ['摆小笼包','摆鲜菇汤','摆甜西瓜'])await panel.act(name);
 panel.click('翻看线索');
 const entries=panel.ui.elements.find(e=>e.className==='clues').children.map(li=>li.children[1].textContent);
 assert.deepEqual(entries.slice(1,4),['分出语文兔印','分出算术兔印','分出画画兔印']);
 assert.deepEqual(entries.slice(7),['摆小笼包','摆鲜菇汤','摆甜西瓜']);
 panel.click('回到结局');panel.click('重看魔法教鞭');panel.click('回到结局');panel.click('重看魔法教鞭');
 assert.deepEqual(panel.ui.adopted,[]);assert.equal(panel.ui.requests.length,4);
 assert.equal(read().story.revision,10);
});
test('作业本拒绝别册、错顺序、伪完成、缺等待和不符的回执，切换角色也不会接旧回复',async t=>{
 const {open,read}=fixture(t),{click,ui,issue}=open();
 const base=read();await ui.reply(base);click('奶泡');const reply=issue();
 await ui.reply({...reply,receipt:{...reply.receipt,choice:'mino'}});
 assert.ok(ui.btn('核对收据')&&!ui.btn('去农舍找奶泡'));
 const row=reply.story.journal[0];
 for(const corrupt of [{book:'teacher'},{scene:'1'},{done:true},{readyAt:row.at+3500},
   {journal:[row,row]},{journal:[{...row,choice:'art-copy'}]},{journal:[{...row,at:row.at+1}]},
   {ticket:'x'},{revision:-1}]){
  click('刷新');await ui.reply({...read(),story:{...reply.story,...corrupt}});
  assert.ok(ui.btn('刷新')&&!ui.btn('去农舍找奶泡'));
 }
 click('刷新');ui.owner.account='someone-else';await ui.reply(read());
 assert.deepEqual(ui.adopted,[]);assert.ok(!ui.btn('去农舍找奶泡'));
});
