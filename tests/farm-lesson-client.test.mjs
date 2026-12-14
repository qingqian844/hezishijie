import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {fixture} from './helpers/farm-http-client-fixture.mjs';
import harness from './farm-progress-harness.cjs';

const source=readFileSync(new URL('../public/legacy/local-farm-guide.js',import.meta.url),'utf8');
const later=()=>new Promise(resolve=>setImmediate(resolve));
async function setup(t){
  const x=await fixture(t),{game,a,b}=x;
  for(const user of [a,b]){
    game.store.savePosition(user.account,{scene:'farm',server:1,x:510,y:423,visitOwner:''});
    user.profile=game.store.getProfile(user.account);
  }
  async function open(){
    const h=x.adapter(a),{e}=h;
    const local=new Map([['box-farm-guide:'+a.account,'["sow","harvest","delivery"]']]);
    e.context.localStorage={getItem:key=>local.get(key),setItem:(k,v)=>local.set(k,v)};
    e.context.document.addEventListener=()=>{};
    vm.runInNewContext(source,e.context);
    await h.drain();
    const guide=e.context.BoxFarmGuide;guide.init();
    const get=selector=>e.get('#farmGuideLayer')?.querySelector(selector);
    const pick=name=>e.get('#farmGuideLayer')?.querySelectorAll('button').find(btn=>(btn.getAttribute('aria-label')||btn.textContent)===name);
    function play(...steps){
      for(const value of steps){
        if(typeof value==='number'){for(let i=0;i<value;i++)play('继续');continue;}
        const control=pick(value);assert.ok(control&&!control.disabled,'enabled: '+value+' at '+JSON.stringify(guide.lesson));
        control.click();
      }
    }
    function deliver(){play('收购教程',2,'点击小车开始送货',1,'向小妞出售棉花',1,'出售',2,'知道了',3,'完成教程');}
    function sow(){play('播种教程',6,'仓库',2,'市场',2,'购买棉花种子','购买','知道了','关闭市场',1,'开始播种','选择棉花种子','播种到种植盆',1,'完成教程');}
    function harvest(){play('收获教程',5,'收获成熟棉花','查看升级结果',2,'知道了','仓库','收获物',1,'选择收获的棉花','出售','知道了',2,'完成教程');}
    const request=()=>e.requests.find(r=>!r.sent&&r.options?.body?.action==='lessonStep');
    const menu=harness.label(e,'农场攻略');assert.ok(menu);menu.click();
    return {...h,get,pick,guide,play,sow,harvest,deliver,local,request};
  }
  return {...x,open,read:()=>game.store.getFarm(a.account).farm};
}

test('three interactive courses use HTTP receipts, not local stamps or demo money; same rewards stay spent through trial and replay',async t=>{
  const x=await setup(t),h=await x.open(),{e,get}=h,before=x.stored(x.a),other=x.stored(x.b);
  assert.equal(get('.fg-completed'),null,'old local stamps cannot earn rewards');
  h.sow();
  assert.equal(h.request().options.body.step,'market');
  assert.equal(h.pick('完成教程').disabled,true);assert.equal(get('.fg-completed'),null);
  await h.drain();assert.equal(h.guide.lesson,null);assert.match(get('.fg-reward-status').textContent,/点子草种子 × 6.*高速生长剂 × 3/);
  h.harvest();await h.drain();assert.match(get('.fg-reward-status').textContent,/书页花种子 × 6/);
  h.deliver();await h.drain();assert.match(get('.fg-reward-status').textContent,/天然营养剂 × 1.*满天星种子 × 5/);
  assert.equal(get('.fg-courses').querySelectorAll('.fg-completed').length,3);
  const writes=e.requests.filter(r=>r.options?.method==='POST');
  assert.equal(writes.length,12);assert.ok(writes.every(r=>r.options.body.action==='lessonStep'&&r.httpStatus===200));
  const after=x.stored(x.a);assert.deepEqual(after.profile,before.profile);
  assert.deepEqual(after.farm.produce,before.farm.produce);assert.deepEqual(after.farm.plots,before.farm.plots);
  assert.deepEqual(after.farm.seeds,{...before.farm.seeds,'22000016':6,'22000017':6,'22000026':5});
  assert.deepEqual(after.farm.supplies.stock,{speed:6,food:1});assert.deepEqual(other,x.stored(x.b));
  const count=e.requests.length;h.sow();await h.drain();assert.equal(e.requests.length,count);
  h.guide.close();x.setXp(x.a,100);e.api.refresh();await h.drain();e.api.showDrawer('tools');
  const trial=harness.label(e,'领取试用农具');assert.match(trial.title,/高速生长剂 × 4/);assert.doesNotMatch(trial.title,/天然营养剂/);
  trial.click();await h.drain();assert.equal(x.read().supplies.stock.speed,10);
  assert.deepEqual(x.read().supplies.stock,{speed:10,food:1,'free-speed':1,'free-food':1});
  assert.ok(!harness.label(e,'领取试用农具'));
});

test('lost final reply: hold stamp, retry exactly the same milestone, grant once; reject an older automatic poll',async t=>{
  const x=await setup(t),h=await x.open();
  h.e.api.refresh();await later();
  const poll=await h.capture(h.e.requests.find(r=>!r.sent&&r.url==='/api/farm'));
  h.deliver();
  for(const step of ['truck','merchant','sell']){
    const packet=await h.capture(h.request());assert.equal(packet.result.data.lesson.step,step);await packet.deliver();
  }
  const finish=await h.capture(h.request());assert.equal(finish.result.data.lesson.step,'finish');
  const first=finish.result.data.receiptId;
  finish.request.reject(Error('网络未收到回执'));await later();
  assert.match(h.get('.fg-speech-status').textContent,/重试/);assert.equal(h.get('.fg-completed'),null);
  h.play('完成教程');const again=await h.capture(h.request());
  assert.equal(again.result.data.receiptId,first);assert.equal(again.result.data.replayed,true);
  await again.deliver();await poll.deliver();
  assert.match(h.get('.fg-reward-status').textContent,/不重复/);assert.equal(h.e.api.lessonStatus().delivery.completed,true);
  assert.equal(x.read().seeds['22000026'],5);assert.equal(x.read().supplies.stock.food,1);
  const other=await x.open();assert.equal(other.get('.fg-courses').querySelectorAll('.fg-completed').length,1);
});

test('skip or relog midway cannot send a queued finish; wrong owner and missing receipt cannot paint success',async t=>{
  const x=await setup(t),h=await x.open();
  h.play('收购教程',2,'点击小车开始送货',1,'向小妞出售棉花','跳过');await h.drain();
  assert.equal(x.read().lessons.delivery.next,'merchant');
  h.deliver();
  const stale=await h.capture(h.request());await h.bind(x.b);await stale.deliver();await h.drain();
  assert.equal(h.guide.visible,false);assert.equal(x.read().lessons.delivery.completed,false);
  assert.equal(x.stored(x.b).farm.seeds['22000026'],undefined);
  await h.bind(x.a);h.guide.open();h.deliver();
  for(let i=0;i<3;i++)await (await h.capture(h.request())).deliver();
  const final=await h.capture(h.request());final.result.data.farm.owner.account=x.b.account;
  await final.deliver();assert.match(h.get('.fg-speech-status').textContent,/重试/);
  h.play('完成教程');const retry=await h.capture(h.request());delete retry.result.data.receiptId;
  await retry.deliver();assert.match(h.get('.fg-speech-status').textContent,/重试/);
  h.play('完成教程');await h.drain();assert.equal(x.read().seeds['22000026'],5);
  assert.equal(h.guide.lesson,null);assert.equal(x.stored(x.b).farm.seeds['22000026'],undefined);
});
