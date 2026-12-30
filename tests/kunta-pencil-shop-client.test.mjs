import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createStore} from '../server/store.mjs';
import fixture from './helpers/auth-kunta-fixture.cjs';
const {setup,settle,clone}=fixture;
const id='relic:61020013';
const posts=e=>e.requests.filter(row=>row.options.method==='POST');
const body=e=>clone(posts(e).at(-1).options.body);
const copies=k=>k.bag.filter(row=>row.itemId===id);
function click(e,label){
  const b=e.button(label);
  assert.ok(b,'没有按钮 '+label+'。'+e.app.textContent.slice(-260));
  assert.equal(b.disabled,false,label+' 未激活。'+e.app.textContent.slice(-260));
  b.click();return b;
}
async function reply(e,data,request=e.requests.at(-1)){e.ack(request,data);await settle();}
async function send(e,p){
  const req=posts(e).at(-1);assert.equal(req.url,'/api/kunta/action');assert.equal(req.options.adoptProfile,false);
  const sent=p.act(body(e));await reply(e,sent,req);return sent;
}
function shop(e){click(e,'补给站');click(e,'2B铅笔');}
function order(e){click(e,'购买 2B 铅笔');return click(e,'确认付 2 密令');}

// Each test owns an in-memory character, session and station. Issue equipment
// only through the original training, forge and shop actions.
function fixtureShop(t,trained=true){
  const memory=new Map(),storage={getItem:key=>memory.get(key)??null,setItem:(key,v)=>memory.set(key,v)};
  let time=Date.UTC(2026,8,10,3),live;
  const store=createStore({filename:':memory:',accountNumber:()=> '7736101',now:()=>time,
    getLiveActor:(a,c)=>live?.account===a&&live.sessionId===c?.sessionId?live:null});
  t.after(()=>store.close());
  const {account}=store.createUser({name:'文具盒',passwordHash:'scrypt$isolated'}),ctx=store.createSession(account);
  const read=()=>store.getKunta(account),act=b=>store.kuntaAction(account,b,ctx);
  const action=(action,extra={})=>act({action,requestId:randomUUID(),expectedRevision:read().kunta?.revision??0,...extra});
  function enter(scene='meditationRoom',server=1){
    store.savePosition(account,{scene,server,visitOwner:''});live={account,server,scene,owner:'',sessionId:ctx.sessionId};
  }
  function train(){
    const trainingId=action('startTraining',{courseId:1}).kunta.dojo.active.id;
    time+=3600000;action('claimTraining',{trainingId});
  }
  enter('midao');store.yinweiMissionAction(account,{action:'guard',missionId:1});action('enroll');enter();
  if(trained)train();
  async function open(snapshot=read(),opts={}){
    const {scene,server}=live;
    const e=setup({account,scene,server,search:'?view=bag',secureRandomOnly:true,...opts});
    e.context.sessionStorage=storage;
    e.host.BoxOnline={ready:true,room:{server,scene,owner:''},sceneEpoch:'home'};
    await e.boot(snapshot,{catalog:store.kuntaCatalog()});return e;
  }
  return {account,read,act,action,open,train,enter,memory};
}

test('手动直购 · 预览可取消、迟到确认与双按不重复，另点辅助位才改变敏捷',async t=>{
  const p=fixtureShop(t),e=await p.open(),before=p.read();
  assert.equal(before.kunta.secretOrders,2);shop(e);
  assert.match(e.get('.ak-pencil-card').textContent,/2B铅笔.*Lv1.*敏捷 \+1.*橡皮筋 5 \/ 2/);
  click(e,'购买 2B 铅笔');const stale=e.button('确认付 2 密令');
  assert.match(e.get('.ak-pencil-sheet').textContent,/本机支付 2 密令.*2 → 0.*不.*盒晶.*盒币/);
  click(e,'取消');stale.click();click(e,'购买 2B 铅笔');e.context.emit('keydown',{key:'Escape'});
  assert.equal(posts(e).length,0);assert.equal(e.get('.ak-pencil-sheet'),null);
  const go=order(e);go.click();
  assert.equal(posts(e).length,1);
  const b=body(e);
  assert.deepEqual(b,{action:'buyPencil',owner:p.account,scene:'meditationRoom',server:1,requestId:b.requestId,
    expectedRevision:before.kunta.revision,itemId:id,currency:'secretOrders',price:2,balance:2,confirmed:true});
  assert.match(b.requestId,/^[a-f0-9]{32}$/);assert.equal(copies(e.api.state).length,0);
  const hit=await send(e,p);
  assert.match(e.get('.ak-pencil-sheet').textContent,/2B 铅笔已入包.*原单密令.*2 → 0.*当前密令 0.*持有 1 支/);
  assert.equal(e.api.state.agility,before.kunta.agility);assert.deepEqual(e.api.state.relicStock,before.kunta.relicStock);
  assert.deepEqual(p.read().boxCrystals,before.boxCrystals);assert.deepEqual(e.api.state.forgedWeapons,before.kunta.forgedWeapons);
  click(e,'去装备');assert.match(e.get('.ak-detail').textContent,/2B铅笔.*敏捷 \+1/);
  assert.equal(posts(e).length,1);click(e,'辅助位 1');
  assert.equal(body(e).instanceId,hit.pencilPurchase.instanceId);assert.equal(body(e).slot,0);
  await send(e,p);assert.equal(e.api.state.agility,before.kunta.agility+1);
  assert.equal(copies(e.api.state)[0].equippedSlot,0);
  click(e,'×');shop(e);assert.match(e.get('.ak-pencil-card').textContent,/已装辅助位 1/);
  assert.equal(e.button('购买 2B 铅笔'),undefined);assert.equal(e.saveAccess,0);
});

test('文具盒配方与补给站双向可达，正常合成只扣两根，已有同款不能买',async t=>{
  const p=fixtureShop(t),e=await p.open();shop(e);click(e,'去合成');
  assert.equal(e.button('配方：2B铅笔').getAttribute('aria-pressed'),'true');
  click(e,'密令直购');assert.ok(e.get('.ak-pencil-card'));click(e,'去合成');
  click(e,'合成法宝');assert.equal(e.button('密令直购'),undefined);
  click(e,'确认扣料合成');assert.equal(body(e).action,'craftRelic');assert.equal(body(e).itemId,id);
  await send(e,p);
  assert.equal(e.api.state.secretOrders,2);assert.equal(e.api.state.dojo.bands,3);
  assert.equal(e.button('密令直购'),undefined);
  click(e,'×');shop(e);assert.equal(e.button('购买 2B 铅笔'),undefined);
  click(e,'查看装备');assert.match(e.get('.ak-detail').textContent,/2B铅笔/);
  assert.equal(posts(e).length,1);
});

test('不支持直购的旧包保留合成和补给，缺密令、仓满、忙碌、作客、站台未连好均不扣',async t=>{
  const p=fixtureShop(t,false),old=p.read();delete old.pencilShop;
  const e=await p.open(old);click(e,'补给站');assert.equal(e.button('2B铅笔'),undefined);
  click(e,'精力补给');assert.ok(e.get('.ak-supply-row'));
  click(e,'×');click(e,'法宝合成');click(e,'文具盒');click(e,'配方：2B铅笔');
  assert.equal(e.button('密令直购'),undefined);assert.match(e.get('.ak-recipe').textContent,/橡皮筋/);
  const poor=await p.open();shop(poor);assert.equal(poor.button('购买 2B 铅笔').disabled,true);
  assert.match(poor.get('.ak-pencil-side').textContent,/密令不足/);assert.equal(posts(poor).length,0);
  p.train();
  const full=p.read(),base=full.kunta.bag[0];
  while(full.kunta.bag.length<10000)full.kunta.bag.push({...base,instanceId:randomUUID(),equippedSlot:null});
  const crowded=await p.open(full);shop(crowded);assert.match(crowded.get('.ak-pencil-side').textContent,/已满/);
  assert.equal(crowded.button('购买 2B 铅笔').disabled,true);
  const active=p.read();active.kunta.busy=true;
  const busy=await p.open(active);shop(busy);assert.equal(busy.button('购买 2B 铅笔').disabled,true);
  const guest=await p.open();guest.update({visitOwner:'7777777'});guest.host.BoxOnline.room.owner='7777777';
  shop(guest);assert.equal(guest.button('购买 2B 铅笔').disabled,true);
  const offline=await p.open();offline.host.BoxOnline.ready=false;shop(offline);
  assert.equal(offline.button('购买 2B 铅笔').disabled,true);
  assert.equal(p.read().kunta.secretOrders,2);assert.equal(copies(p.read().kunta).length,0);
});

test('同页掉线，核到旧单仅显示当时余额，换站和重开仍能查，已有多支逐个保留',async t=>{
  const p=fixtureShop(t),e=await p.open();
  shop(e);order(e);
  const b=body(e),sold=p.act(b),uid=sold.pencilPurchase.instanceId;
  posts(e)[0].reject(Error('lost'));await settle();
  assert.equal(e.button('重试刚才的操作'),undefined);assert.match(e.get('.ak-pencil-sheet').textContent,/不扣密令/);
  assert.equal(posts(e).length,1);
  click(e,'返回商店');assert.equal(e.button('购买 2B 铅笔'),undefined);
  click(e,'核对购买原单');
  assert.deepEqual(body(e),{action:'checkPencil',owner:p.account,requestId:b.requestId});
  posts(e)[1].reject(Error('still offline'));await settle();
  e.context.emit('pagehide');
  p.train();p.enter('midao',4);
  const fresh=await p.open();
  assert.equal(posts(fresh).length,0);click(fresh,'补给站');assert.ok(fresh.get('.ak-pencil-side'));
  click(fresh,'核对购买原单');assert.deepEqual(body(fresh),body(e));
  await send(fresh,p);
  assert.match(fresh.get('.ak-pencil-sheet').textContent,/第 1 站.*2 → 0.*当前密令 2.*核单没有再次扣款/);
  assert.equal(copies(fresh.api.state)[0].instanceId,uid);
  assert.equal(fresh.api.state.secretOrders,2);
  assert.equal(posts(fresh).length,1);
  const many=p.read(),second=randomUUID();
  many.kunta.bag.unshift({...copies(many.kunta)[0],instanceId:second});
  many.kunta.revision++;
  const re=await p.open(many);shop(re);
  assert.match(re.get('.ak-pencil-card').textContent,/已持有 2 支/);assert.equal(re.button('购买 2B 铅笔'),undefined);
  click(re,'查看购买原单');
  const hit=p.act(body(re));hit.kunta=many.kunta;await reply(re,hit);
  click(re,'去装备');
  const selected=re.all('.ak-bag-item').filter(b=>b.getAttribute('aria-pressed')==='true');
  assert.equal(selected.length,1);assert.equal(selected[0].dataset.instanceId,uid);
  assert.equal(copies(re.api.state).length,2);assert.equal(posts(re).length,1);
});

test('查无单时只读，必须重读并手动重新确认；回报错单或错余额仍保留原号',async t=>{
  const p=fixtureShop(t),e=await p.open();shop(e);order(e);
  const old=body(e);
  posts(e)[0].reject(Error('未发出'));await settle();
  click(e,'核对购买原单');await send(e,p);
  assert.equal(body(e).requestId,old.requestId);assert.match(e.get('.ak-pencil-sheet').textContent,/未查到这笔购买/);
  assert.equal(posts(e).length,2);
  click(e,'返回商店');assert.equal(e.button('购买 2B 铅笔'),undefined);
  click(e,'重读背包');assert.equal(e.requests.at(-1).url,'/api/kunta');await reply(e,p.read());
  assert.equal(posts(e).length,2);order(e);
  const b=body(e),result=p.act(b);assert.notEqual(b.requestId,old.requestId);
  await reply(e,{...result,pencilPurchase:{...result.pencilPurchase,after:12}});
  assert.equal(e.api.state.secretOrders,2);
  click(e,'核对购买原单');assert.equal(body(e).requestId,b.requestId);
  const bad=p.act(body(e));bad.pencilPurchase.requestId=old.requestId;
  await reply(e,bad);
  assert.equal(e.api.state.secretOrders,2);assert.equal(copies(e.api.state).length,0);
  click(e,'核对购买原单');await send(e,p);
  assert.equal(e.api.state.secretOrders,0);assert.equal(copies(e.api.state).length,1);
  assert.deepEqual(posts(e).map(q=>q.options.body.action),['buyPencil','checkPencil','buyPencil','checkPencil','checkPencil']);
});

test('原站确认前房间变化、他处合成或更新余额，旧页面不可跳过确认',async t=>{
  const p=fixtureShop(t),e=await p.open();shop(e);click(e,'购买 2B 铅笔');
  e.host.BoxOnline.sceneEpoch='reconnected';
  click(e,'确认付 2 密令');assert.equal(posts(e).length,0);assert.ok(e.button('重读背包'));
  click(e,'重读背包');await reply(e,p.read());click(e,'购买 2B 铅笔');
  const stale=e.button('确认付 2 密令');p.train();
  e.emit('box:kunta-updated',{account:p.account,revision:p.read().kunta.revision});
  await reply(e,p.read());stale.click();
  assert.equal(posts(e).length,0);assert.match(e.get('.ak-pencil-sheet').textContent,/已更新/);
  click(e,'返回商店');click(e,'购买 2B 铅笔');
  assert.match(e.get('.ak-pencil-sheet').textContent,/4 → 2/);
  p.action('craftRelic',{itemId:id,scene:'meditationRoom',server:1});click(e,'确认付 2 密令');
  let refused;
  try{p.act(body(e));}catch(err){refused=err;}
  assert.equal(refused.code,'KUNTA_REVISION');
  posts(e)[0].reject(refused);await settle();
  assert.ok(e.button('重读背包'));click(e,'重读背包');await reply(e,p.read());
  assert.equal(e.button('购买 2B 铅笔'),undefined);assert.equal(e.api.state.secretOrders,4);
  assert.equal(copies(e.api.state).length,1);assert.equal(posts(e).length,1);
});

test('迟到回执不占用其他角色的商店，原号核单允许离开原场景和结算后再操作',async t=>{
  const p=fixtureShop(t),e=await p.open();shop(e);order(e);
  const b=body(e),r=p.act(b);
  e.update({account:'7755111'});await reply(e,r,posts(e)[0]);
  assert.equal(e.app.children.length,0);assert.equal(e.api.state,null);
  const other=await p.open({...p.read(),kunta:{...p.read().kunta,account:'7755111'}},{account:'7755111'});
  click(other,'补给站');assert.equal(other.get('.ak-pencil-card'),null);
  click(other,'2B铅笔');assert.equal(other.button('查看购买原单'),undefined);assert.equal(other.button('核对购买原单'),undefined);
  p.enter('midao',3);
  const back=await p.open();click(back,'补给站');click(back,'核对购买原单');
  assert.deepEqual(body(back),{action:'checkPencil',owner:p.account,requestId:b.requestId});
  await send(back,p);assert.match(back.get('.ak-pencil-sheet').textContent,/已核对铅笔原单/);
  assert.equal(copies(back.api.state).length,1);
});

test('报价需要可信币种与安全单号；原图和入口仅在隐卫背包按需加载',async t=>{
  const read=file=>readFileSync(new URL('../public/legacy/canvas/yinwei/'+file,import.meta.url),'utf8');
  assert.match(read('assets/relics/61020013.svg'),/<svg/);
  assert.match(read('kunta.html'),/defer src="pencil-shop\.js[^"]*"[\s\S]*defer src="kunta\.js/);
  assert.match(read('kunta.css'),/\.ak-pencil-side button[^}]*min-height:42px[^}]*touch-action:manipulation/);
  const p=fixtureShop(t),snapshot=clone(p.read());snapshot.pencilShop.currency='crystals';
  const wrong=await p.open(snapshot);click(wrong,'补给站');assert.equal(wrong.button('2B铅笔'),undefined);
  const e=await p.open(p.read(),{nonceUnavailable:true});shop(e);order(e);
  assert.match(e.get('.ak-pencil-sheet').textContent,/无法生成购买单号/);assert.equal(posts(e).length,0);
});

test('比原单更新的昆塔通知先到，只重读现况，不回滚密令，不抢戴装备',async t=>{
  const p=fixtureShop(t),e=await p.open();shop(e);order(e);
  const b=body(e),hit=p.act(b);p.train();const next=p.read();
  e.emit('box:kunta-updated',{account:p.account,revision:next.kunta.revision});
  await reply(e,hit,posts(e)[0]);
  assert.equal(e.requests.at(-1).url,'/api/kunta');
  assert.equal(posts(e).length,1);await reply(e,next);
  assert.match(e.get('.ak-pencil-sheet').textContent,/2 → 0.*当前密令 2.*持有 1 支/);
  assert.equal(e.api.state.revision,next.kunta.revision);
  assert.equal(copies(e.api.state)[0].equippedSlot,null);
  assert.deepEqual(copies(p.read().kunta),copies(next.kunta));
  click(e,'返回商店');assert.equal(e.button('购买 2B 铅笔'),undefined);
});
