import test from 'node:test';
import assert from 'node:assert/strict';
import counter from './helpers/scene-counter.cjs';
import {sceneActivity} from './helpers/scene-activity.mjs';

function book(t,scene='oasis'){
  const x=sceneActivity(t),a=x.player('糖果郊游',scene);
  const ui=counter('bean-story',scene,'',{},a.profile());
  const click=label=>{const b=ui.btn(label);assert.ok(b&&!b.disabled,label);b.click();};
  const cmd=()=>structuredClone(ui.requests.at(-1).body);
  const act=(body=cmd())=>x.store.beanStoryAction(a.account,body,a.context);
  const read=()=>x.store.getBeanStory(a.account,a.context);
  return {x,a,ui,click,cmd,act,read};
}
test('迷糊豆手册 · 错误豆苗和重复选取不写档，原请求可核对，翻页后旧按钮失效',async t=>{
  const {ui,click,cmd,act,read}=book(t);
  assert.equal(ui.requests[0].url,'/api/bean-story');
  await ui.reply(read());
  click('第1株胡萝卜');click('第6株旋涡豆');click('对比豆苗');
  assert.match(ui.byId('hint').textContent,/不一样/);assert.equal(ui.requests.length,1);
  click('第1株胡萝卜');assert.equal(ui.btn('对比豆苗').disabled,true);
  click('第2株旋涡豆');const stale=ui.btn('对比豆苗');stale.click();stale.click();
  assert.equal(ui.requests.length,2);assert.deepEqual(cmd().plots,[1,5]);const saved=cmd();act();
  ui.pending.shift().reject(Error('掉线'));await new Promise(r=>setImmediate(r));
  click('核对收据');assert.deepEqual(cmd(),saved);await ui.reply(act());
  assert.equal(read().bean.revision,1);stale.click();assert.equal(ui.requests.length,3);
  click('去妞妞小庄');assert.equal(ui.messages[0].target.account,ui.owner.account);
  assert.equal(ui.messages[0].destination,'5');assert.equal(ui.messages[0].rule,'bean');
  assert.equal(ui.adopted.length,0);
});
test('迷糊豆手册 · 妆匣不串笔，缺少妆点、改动站点或错误的进度都不能开下一幕',async t=>{
  const {a,act,read,ui,click,cmd}=book(t,'2');
  function step(scene,fields){
    a.visit(scene);act({ticket:read().bean.ticket,requestId:'request-for-'+scene,...fields});
  }
  step('oasis',{action:'field',plots:[1,5]});step('5',{action:'picnic',bag:'rose'});a.visit('2');
  await ui.reply(read());click('头顶');assert.equal(ui.requests.length,1);
  click('小皇冠');click('头顶');assert.equal(cmd().tool,'crown');assert.equal(cmd().spot,'head');
  await ui.reply(act());assert.equal(ui.btn('小皇冠').disabled,true);assert.equal(ui.btn('头顶'),undefined);
  for(const label of ['右脸','左脸','右眉']){click(label);await ui.reply(act());}
  click('左眉');const expected=cmd(),result=act();
  for(const corrupt of [d=>d.bean.marks.pop(),d=>d.bean.marks[0]='right',d=>d.bean.claw={caught:null},
    d=>d.receipt.spot='head',d=>d.bean.server=9,d=>d.receipt.key=1,d=>d.bean.keys=2]){
    const bad=structuredClone(result);corrupt(bad);await ui.reply(bad);
    assert.equal(ui.btn('去游戏大棚'),undefined);assert.match(ui.byId('hint').textContent,/没有核对/);
    click('核对收据');assert.deepEqual(cmd(),expected);
  }
  await ui.reply(act());click('去游戏大棚');assert.equal(ui.messages[0].destination,'gamehall');
});
test('迷糊豆手册 · 缺少本人的真实下爪、掉落类型未知、钥匙和完成状态矛盾时不显示领取',async()=>{
  for(const [step,claw,keys,claimed] of [[4,null,0,false],[4,{caught:'bad'},0,false],[5,{caught:null},1,false],
    [5,{caught:'16007'},0,false],[3,{caught:null},1,true]]){
    const u=counter('bean-story','gamehall');
    await u.reply({profile:u.owner,bean:{scene:'gamehall',server:1,account:u.owner.account,step,claw,revision:step+4,
      keys,claimed,ticket:'1'.repeat(32),marks:['left','right','sun','moon','head']}});
    assert.equal(u.btn('软手帕'),undefined);assert.equal(u.btn('去城东看羊皮卷'),undefined);
    assert.match(u.byId('hint').textContent,/没有核对/);
  }
});
