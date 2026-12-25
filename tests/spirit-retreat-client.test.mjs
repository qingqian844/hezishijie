import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {roomFrame} from './helpers/spirit-room-frame.mjs';
import {school} from './helpers/spirit-retreat.mjs';

const duration=600000;
function page(s,options){
 const readPage=()=>s.store.getSpiritRetreat(s.account,s.context);
 return roomFrame({...s,readPage},'retreat','retreat',options);
}

test('小屋仙境 · 普通和密使两种仙境分别按整分钟计奶瓶，取消确认到点会变成手动接回，断线重查原单',async t=>{
 for(const premium of [false,true]){
  const s=school(t),ice=s.ice();
  if(premium)s.trial();
  const {el,press,calls,reply,result,tick,find,adopted}=page(s);
  await reply();
  if(!el('name').textContent.includes('冰冰小不点'))el('next').onclick();
  if(premium)el('envoy').onclick();
  const n=premium?600:300;
  assert.ok(el('earn').textContent.includes(String(n)));
  press('开始吸收');press('再想想');assert.equal(calls.length,1);
  press('开始吸收');const yes=press('确认进入');yes.click();assert.equal(calls.length,2);
  assert.equal(calls.at(-1).options.body.instanceId,ice);
  await reply();assert.equal(el('takePet').disabled,true);assert.equal(el('next').hidden,true);
  tick(duration-1);press('中途退出');assert.ok(find('确认退出'));
  tick(1);assert.ok(!find('确认退出'));assert.equal(el('takePet').disabled,false);
  assert.equal(calls.length,2);el('takePet').onclick();
  const receipt=result().receipt;assert.equal(receipt.summer.amount,n);await reply(null);
  press('重试原操作');assert.deepEqual(calls[2].options.body,calls[3].options.body);
  await reply();assert.equal(s.stars().bottles,n);assert.equal(s.receipts(),2);
  assert.match(el('name').textContent,/冰冰小不点 · Lv2/);
  assert.ok(el('earn').textContent.startsWith('下轮可得')&&el('earn').textContent.endsWith('+'+n));
  assert.equal(adopted.length,2);assert.equal(el('balance').textContent,'灵气 100');
  assert.equal(el('draw').disabled,false);
 }
});

test('小屋仙境 · 中奖和未中都核对最新回执，重查不重复扣费，取蛋后不再显示可领取',async t=>{
 const s=school(t);
 for(let i=0;i<2;i++){s.post(s.request());s.tick(duration);s.post(s.request('take'));}
 const {el,press,reply,result,calls,adopted,find,messages}=page(s);
 await reply();el('draw').onclick();press('再想想');assert.equal(calls.length,1);
 el('draw').onclick();press('确认抽奖');
 const winner=result(),eggId=winner.receipt.eggId;
 winner.receipt.eggId=randomUUID();
 await reply(winner);assert.equal(adopted.length,0);assert.ok(!find('去孵化箱'));
 press('重试原操作');await reply();assert.ok(find('去孵化箱'));assert.equal(el('balance').textContent,'灵气 100');
 s.roll(1);el('draw').onclick();press('确认抽奖');
 const miss=result();miss.retreat.prize.eggId=randomUUID();
 await reply(miss);assert.equal(adopted.length,1);press('重试原操作');await reply();
 assert.equal(s.calls(),2);assert.equal(s.read().balance,0);assert.match(el('hint').textContent,/没有抽中/);
 press('去孵化箱');assert.equal(messages[0].eggId,eggId);assert.equal(messages[0].destination,'egg');
 s.pet({action:'startHatch',eggId});s.tick(5000);s.pet({action:'hatch',eggId});
 const again=page(s);await again.reply();assert.equal(again.find('去孵化箱'),undefined);
});

test('小屋仙境 · 拒绝其他访客、错误时长和跨精灵回执，关闭或切换场景后迟到的资料不接管页面',async t=>{
 const s=school(t),foreign=page(s,{owner:false});
 assert.equal(foreign.calls.length,0);assert.match(foreign.el('hint').textContent,/自己/);
 const {press,result,reply,el,adopted}=page(s);
 for(const invalidate of [v=>v.duration--,v=>v.pets[0].bottles=true,v=>v.pets.push(v.pets[0]),
  v=>v.pets[0].id='unknown',v=>v.server=8,v=>v.cost=1,v=>v.chances=1]){
  const data=result();invalidate(data.retreat);await reply(data);assert.equal(el('draw').disabled,true);press('重新读取');
 }
 await reply();press('开始吸收');press('确认进入');
 const x=structuredClone(result());x.retreat.last.run.mode='envoy';
 await reply(x);assert.equal(adopted.length,0);
 press('重试原操作');await reply();assert.equal(adopted.length,1);
 const active=page(s);await active.reply();active.tick(duration);active.press('接回精灵');
 const data=active.result();active.host.BoxScenes.current='home';active.host.emit('box:scenechanged');
 assert.equal(active.calls.at(-1).options.signal.aborted,true);
 await active.reply(data);assert.equal(active.adopted.length,0);
 assert.equal(active.messages[0].type,'box-world-close-game');
 const closed=page(s);closed.win.emit('pagehide');assert.ok(closed.calls[0].options.signal.aborted);
 await closed.reply();assert.equal(closed.messages.length,0);
});

test('小屋仙境 · 体验时间不足十分钟须重新选择，院子和仓库只发导航',async t=>{
 const s=school(t),end=s.trial(),x=page(s);
 await x.reply();x.tick(end-s.now()-duration);x.el('envoy').onclick();
 assert.equal(x.el('envoy').getAttribute('aria-pressed'),'true');
 x.press('开始吸收');x.tick(1);
 assert.equal(x.el('envoy').disabled,true);assert.ok(!x.find('确认进入'));
 x.el('yard').onclick();assert.equal(x.messages[0].destination,'yard');
 assert.equal(x.calls.length,1);assert.equal(s.receipts(),0);
 s.pet({action:'store',instanceId:s.starter});
 const y=page(s);await y.reply();y.press('去精灵仓库');assert.equal(y.messages[0].destination,'storage');
 assert.equal(y.calls.length,1);assert.equal(s.receipts(),0);
});

test('小屋仙境 · 新精灵随队仍可修炼，小绿芽两副形象和小书虫各用自己的图，不额外得奶瓶',async t=>{
 const s=school(t),{store,account,context,pet}=s;
 const {eggId}=store.spiritShopAction(account,{
  action:'sproutEgg',version:1,requestId:randomUUID(),confirmed:true,server:1,until:s.trial()
 },context).receipt;
 pet({action:'startHatch',eggId});s.tick(5000);
 const {instanceId}=pet({action:'hatch',eggId}).hatched;
 pet({action:'carry',instanceId});
 const {reply,el,press,calls,tick,result}=page(s);await reply();
 if(!el('name').textContent.includes('小绿芽'))el('next').onclick();
 assert.equal(el('pet').src,'../../UI/companions/evolution/sprout.svg');
 el('envoy').onclick();press('开始吸收');press('确认进入');
 assert.equal(calls.at(-1).options.body.instanceId,instanceId);
 await reply();tick(duration);press('接回精灵');
 assert.equal(result().receipt.summer,undefined);await reply();
 assert.equal(el('balance').textContent,'灵气 100');assert.equal(s.stars().bottles,0);
 assert.equal(s.read().pets.find(p=>p.instanceId===instanceId).xp,40);

 async function picture(name,path){
  const ui=page(s);await ui.reply();
  for(let n=0;n<2&&!ui.el('name').textContent.includes(name);n++)ui.el('next').onclick();
  assert.ok(ui.el('name').textContent.includes(name));
  assert.equal(ui.el('pet').src,'../../UI/companions/'+path+'.svg');
  assert.doesNotMatch(ui.el('earn').textContent,/奶瓶/);
 }
 for(let i=0;i<18;i++){
  pet({action:'train',instanceId});s.tick(10000);pet({action:'finishTraining',instanceId});
 }
 pet({action:'evolve',instanceId,expectedRevision:s.a.profile().revision});
 await picture('小绿芽','evolution/canopy');
 pet({action:'changeLook',instanceId,appearance:2,expectedRevision:s.a.profile().revision});
 s.db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',6000) WHERE account=?").run(account);
 store.exchangeBoxCrystals(account,{requestId:randomUUID(),quantity:4,coinsPerCrystal:1000});
 const {bookworm:b,version,server}=store.getSpiritShop(account,context).shop;
 const book=store.spiritShopAction(account,{
  action:'bookwormEgg',version,server,requestId:randomUUID(),confirmed:true,currency:b.currency,price:b.price,
  expectedBalance:b.boxCrystals.balance,walletRevision:b.boxCrystals.revision
 },context).receipt;
 pet({action:'startHatch',eggId:book.eggId});s.tick(5000);
 pet({action:'carry',instanceId:pet({action:'hatch',eggId:book.eggId}).hatched.instanceId});
 await picture('小书虫','classic/bookworm');
 await picture('小绿芽','evolution/lotus');
});
