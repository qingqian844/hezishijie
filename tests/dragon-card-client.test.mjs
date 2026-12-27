import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {clone,dom,settle} from './helpers/tower-client-fixture.cjs';
import * as cards from '../public/legacy/canvas/yinwei/dragon-card.js';
import * as summon from '../public/legacy/canvas/yinwei/dragon-summon.js';

const dir='public/legacy/',base=dir+'canvas/yinwei/';
const walletSource=readFileSync(dir+'local-box-crystals.js','utf8');
const source=readFileSync(base+'dragon-contest.js','utf8')
 .replace(/import\('\.\/dragon-summon\.js\?v=video-\d+'\)/,'root.fetchSummon()')
 .replace(/import\('\.\/dragon-card\.js\?v=video-\d+'\)/,'root.fetchCard()');
const day='2012-10-01',zero=Date.parse(day+'T00:00:00+08:00'),now=zero+72000000;
const actor={account:'1234567',server:1,scene:'1'},path='/api/dragon-card';
const ticket='b'.repeat(64),fresh='f'.repeat(64);
function offer(s={},w={}){
 const dragonCard={...actor,day,now,enrolled:true,busy:false,stock:1,full:false,tickets:4,version:0,
  held:null,price:79,currency:'crystals',ticket,history:[],...s};
 dragonCard.expiresAt=Math.min(dragonCard.now+300000,Date.parse(dragonCard.day+'T00:00:00+08:00')+86400000);
 const boxCrystals={balance:100,revision:4,mallPoints:12,rules:{initialBalance:0,coinsPerCrystal:1000,towerSkipCost:2,
  singlePlayerOnly:true},...w};
 return {dragonCard,boxCrystals};
}
function command({dragonCard:s,boxCrystals:w}){
 return {action:s.held?'use':'buy',day:s.day,server:s.server,scene:s.scene,version:s.version,ticket:s.ticket,
  requestId:randomUUID(),confirmed:true,quotedAt:s.now,cardId:s.held,currency:'crystals',price:s.held?0:79,
  balance:w.balance,walletRevision:w.revision};
}
function profile(v){
 return {account:actor.account,server:v.server,scene:v.scene,coins:223,revision:10+Math.floor(v.version/2),
  inventory:{items:[['旧道具',60040002,3],...Array.from({length:v.stock},()=>['小瓶药水','60040002',3])]}};
}
function settleCard(before,b=command(before)){
 const {dragonCard:s,boxCrystals:w}=clone(before);
 const {action,day,server,scene,version,requestId,currency,price}=b;
 const use=action==='use';
 const receipt={action,day,server,scene,version,requestId,at:s.now,cardId:s.held??randomUUID(),currency,price,
  before:w.balance,after:w.balance-price,walletRevision:w.revision+Number(!use),tickets:s.tickets,
  dragon:use?'gold':null,reward:use?{itemId:'60040002',name:'小瓶药水',quantity:1,energy:3,before:s.stock,after:s.stock+1}:null};
 const next=offer({...s,stock:s.stock+Number(use),held:use?null:receipt.cardId,ticket:fresh,
  version:version+1,history:[clone(receipt),...s.history].slice(0,10)},
  {...w,revision:receipt.walletRevision,balance:receipt.after});
 return {...next,receipt,replayed:false,profile:profile(next.dragonCard)};
}
const quote=d=>offer(d.dragonCard,d.boxCrystals);
const purchased=()=>quote(settleCard(offer()));
async function screen({scene='1',load,old=false}={}){
 const {Events,document}=dom(),host=new Events(),root=new Events(),requests=[],adopted=[],travel=[],timers=new Map();
 const app=document.createElement('main');app.id='dragon-app';document.body.append(app);
 let clock=0,serial=0,player={...actor,scene,revision:10,coins:223},opens=0;
 const api={getProfile:()=>player,
  request(url,options){return new Promise((ok,no)=>requests.push({url,options,ok,no}));},
  adopt(p){adopted.push(p);player=p;host.emit('box:profile');}};
 Object.assign(host,{parent:host,document,BoxAPI:api,postMessage:data=>travel.push(clone(data)),
  BoxOnline:{ready:true,room:{server:1,scene}}});
 if(!old)vm.runInNewContext(walletSource,{window:host,document});
 Object.assign(root,{parent:host,location:{hash:'#summon',origin:'http://localhost:3210'},performance:{now:()=>clock},crypto:{randomUUID},
  setTimeout:(fn,ms)=>{timers.set(++serial,{fn,at:clock+ms});return serial;},clearTimeout:n=>timers.delete(n),
  fetchSummon:()=>Promise.resolve(summon),fetchCard(){opens++;return load?load():Promise.resolve(cards);}});
 vm.runInNewContext(source,{window:root,document});
 const btn=str=>app.querySelectorAll('button').find(b=>b.textContent===str||b.getAttribute('aria-label')===str);
 const text=()=>app.textContent;
 const press=str=>{const b=btn(str);assert.ok(b&&!b.disabled,str+' 无法点击。'+text());b.click();return b;};
 const last=()=>requests.at(-1),post=()=>requests.filter(r=>r.options.body);
 const body=()=>clone(last().options.body);
 const reply=async data=>{last().ok(clone(data));await settle();};
 const fail=async(status,code)=>{last().no(Object.assign(Error('未接收'),{status,code}));await settle();};
 const preview=async d=>{press(d.dragonCard.held?'预览用卡':'预览购卡');assert.equal(last().url,path);await reply(d);};
 const submit=async d=>{await preview(d);return press(d.dragonCard.held?'确认用卡 · 0 盒晶':'确认购卡 · 扣 79 盒晶');};
 await settle();assert.equal(last().url,'/api/dragon-summon');
 const ordinary={dragonSummon:{...actor,scene,day,now,enrolled:true,busy:false,team:null,morale:0,cost:7,tickets:4,
  fieldEarned:4,contestEarned:0,spent:0,version:4,ticket,stock:1,full:false,history:[]}};
 await reply(ordinary);assert.equal(opens,0);press('龙王卡');await settle();assert.equal(opens,1);
 return {root,host,app,requests,ordinary,adopted,travel,text,press,btn,last,body,reply,fail,preview,submit,
  post,wallet:host.BoxCrystals,set:p=>{player={...player,...p};host.emit('box:profile');},
  tick(ms){clock+=ms;for(const [i,t]of [...timers])if(t.at<=clock){timers.delete(i);t.fn();}}};
}
async function open(d=offer(),options={}){
 const x=await screen({scene:d.dragonCard.scene,...options});assert.equal(x.last().url,path);await x.reply(d);return x;
}

test('龙王卡 · 两个入口共用本机盒晶，购卡单独确认扣 79，用卡再确认，零余额也能召来金龙',async()=>{
 for(const scene of ['1','4']){
  const first=offer({scene},{balance:79}),x=await open(first);
  assert.match(x.text(),/本机盒晶 79/);assert.match(x.text(),/79 盒晶 · 一张龙王卡/);
  assert.equal(x.wallet.snapshot.balance,79);
  await x.preview(first);assert.match(x.text(),/本机盒晶　79 → 0/);
  x.press('取消');assert.equal(x.post().length,0);
  const next=offer({...first.dragonCard,now:now+666,ticket:fresh},first.boxCrystals);
  const pay=await x.submit(next);pay.click();assert.equal(x.post().length,1);
  assert.equal(x.last().url,path+'/action');assert.equal(x.last().options.method,'POST');
  const b=x.body();assert.deepEqual(b,{...command(next),requestId:b.requestId});
  assert.equal(x.wallet.state.pending,true);assert.equal(x.wallet.snapshot.balance,79);
  const paid=settleCard(next,b);await x.reply(paid);
  assert.equal(x.wallet.state.pending,false);assert.equal(x.wallet.snapshot.balance,0);
  assert.match(x.text(),/已购入一张龙王卡/);assert.ok(x.btn('预览用卡'));assert.equal(x.adopted[0].revision,10);
  const held=quote(paid);
  await x.preview(held);assert.match(x.text(),/不再扣盒晶/);
  x.root.emit('keydown',{key:'Escape'});assert.equal(x.post().length,1);
  const use=await x.submit(held);use.click();assert.equal(x.post().length,2);
  const c=x.body();assert.deepEqual(c,{...command(held),requestId:c.requestId});assert.notEqual(b.requestId,c.requestId);
  assert.equal(c.cardId,paid.receipt.cardId);
  const done=settleCard(held,c);await x.reply(done);assert.match(x.text(),/已用龙王卡召来金龙/);
  assert.match(x.text(),/原单小瓶药水　1 → 2 瓶/);assert.equal(x.wallet.snapshot.balance,0);
  assert.equal(x.wallet.snapshot.revision,5);assert.equal(x.wallet.snapshot.mallPoints,12);
  assert.deepEqual(x.adopted,[paid.profile,done.profile]);assert.equal(x.wallet.state.pending,false);
  x.press('查看记录');await x.reply(quote(done));
  for(const i of [1,2]){
   x.press('回看龙王卡第 '+i+' 笔');assert.match(x.text(),/只读原回单/);x.root.emit('keydown',{key:'Escape'});
  }
  x.press('用券召唤');await settle();assert.equal(x.last().url,'/api/dragon-summon');await x.reply(x.ordinary);
  assert.equal(x.post().length,2);assert.ok(x.btn('去得券'));
  assert.ok(x.requests.every(r=>r.options.adoptProfile===false&&
   [path,path+'/action','/api/dragon-summon'].includes(r.url)));
 }
});
test('龙王卡 · 盒晶不足、忙碌、背包满、未登记和旧版钱包只允许查看或返回',async()=>{
 for(const [s,w,old] of [[{},{balance:0}],[{},{balance:78}],[{busy:true}],[{full:true}],[{enrolled:false}],[{},{},true]]){
  const d=offer(s,w),x=await open(d,{old});
  if(s.enrolled===false){x.press('去找铁甲守卫');assert.equal(x.travel.at(-1).destination,'guard');}
  else assert.ok(x.btn('预览购卡')?.disabled,x.text());
  if(w?.balance===78)assert.match(x.text(),/还差 1 盒晶/);
  x.press('卡片记录');await x.reply(d);assert.match(x.text(),/还没有龙王卡记录/);assert.equal(x.post().length,0);
 }
 for(const patch of [{full:true},{busy:true}]){
  const d=purchased();Object.assign(d.dragonCard,patch);const x=await open(d);
  assert.ok(!x.btn('预览购卡'));assert.ok(x.btn('预览用卡').disabled);
 }
});
test('龙王卡 · 预览时余额、卡、背包或日期变化，原先的选择不能直接成交',async()=>{
 for(const d of [purchased(),offer({stock:2}),offer({tickets:8}),offer({day:'2012-10-02',now:now+86400000}),
  offer({},{balance:200,revision:5}),offer({busy:true}),offer({full:true})]){
  const x=await open();x.press('预览购卡');await x.reply(d);
  assert.match(x.text(),/重新预览/);assert.ok(!x.btn('确认购卡 · 扣 79 盒晶'));assert.equal(x.post().length,0);
 }
 const x=await open();await x.preview(offer());const lock=x.wallet.reserveOperation(randomUUID(),x.wallet.capture());
 x.press('确认购卡 · 扣 79 盒晶');assert.equal(x.post().length,0);lock();
 const y=await open();await y.preview(offer());
 y.wallet.accept({boxCrystals:offer({},{revision:5,balance:101}).boxCrystals});
 y.press('确认购卡 · 扣 79 盒晶');assert.equal(y.post().length,0);
});

test('龙王卡 · 北京零点或满五分钟撤销确认，跨日卡仍可用，慢响应不能让旧报价续时',async()=>{
 for(const d of [offer(),purchased()]){
  for(const span of [300000,5000]){
   const q=offer({...d.dragonCard,now:zero+86400000-span},d.boxCrystals),x=await open(q);
   await x.preview(q);const old=x.btn(q.dragonCard.held?'确认用卡 · 0 盒晶':'确认购卡 · 扣 79 盒晶');
   assert.ok(old);x.tick(span);old.click();assert.equal(x.post().length,0);assert.match(x.text(),/报价已过期/);
   const tomorrow=offer({...q.dragonCard,now:now+86400000,day:'2012-10-02'},q.boxCrystals);
   x.press('刷新');await x.reply(tomorrow);await x.submit(tomorrow);assert.equal(x.body().day,'2012-10-02');
   await x.reply(settleCard(tomorrow,x.body()));assert.equal(x.adopted.length,1);
  }
 }
 const x=await open();x.press('预览购卡');x.tick(300001);await x.reply(offer());
 assert.match(x.text(),/报价已过期/);assert.ok(!x.btn('确认购卡 · 扣 79 盒晶'));
});
test('龙王卡 · 更新或丢包只按同一请求号核单，核对跨日旧购卡时不覆盖已用卡及新余额',async()=>{
 for(const code of ['', 'DRAGON_CARD_PAUSE']){
  const x=await open();await x.submit(offer());const b=x.body(),paid=settleCard(offer(),b);
  await x.fail(code?503:undefined,code);assert.equal(x.wallet.state.pending,false);
  assert.match(x.text(),/原单/);x.tick(86400000);x.press('核对原单');assert.deepEqual(x.body(),b);
  const latest=settleCard(quote(paid));
  const d=offer({...latest.dragonCard,now:now+86400000,day:'2012-10-02',stock:0,tickets:3},{balance:26,revision:6});
  await x.reply({...d,replayed:true,receipt:paid.receipt,profile:profile(d.dragonCard)});
  assert.match(x.text(),/已核对原单/);assert.match(x.text(),/原单盒晶　100 → 21/);
  assert.match(x.text(),/当前无待用卡/);assert.equal(x.wallet.snapshot.balance,26);
  assert.equal(x.adopted.length,1);assert.ok(!x.btn('预览用卡'));assert.equal(x.wallet.state.pending,false);
 }
});
test('龙王卡 · 丢失用卡回单后只读历史，旧用卡没挤占当前待用卡',async()=>{
 const held=purchased(),x=await open(held);await x.submit(held);
 const used=settleCard(held,x.body());await x.fail();x.press('只查记录');assert.equal(x.last().url,path);
 const additional=offer(used.dragonCard,{balance:179,revision:6}),third=quote(settleCard(additional));
 await x.reply(third);x.press('回看龙王卡第 2 笔');
 assert.match(x.text(),/已用龙王卡召来金龙/);assert.match(x.text(),/当前持卡/);
 assert.equal(x.post().length,1);assert.equal(x.adopted.length,0);assert.equal(x.wallet.snapshot.balance,100);
});
test('龙王卡 · 原单超过十条时以原回单核对，历史记录只取最近十条',async()=>{
 const original=offer({},{balance:790}),x=await open(original);await x.submit(original);
 const first=settleCard(original,x.body());await x.fail();x.press('核对原单');
 let next=first;for(let n=1;n<13;n++)next=settleCard(quote(next));
 await x.reply({...next,receipt:first.receipt,replayed:true});assert.match(x.text(),/已核对原单/);
 assert.equal(x.wallet.snapshot.balance,237);assert.equal(x.adopted.length,1);
 x.press('查看记录');await x.reply(quote(next));assert.ok(x.btn('回看龙王卡第 10 笔'));
 assert.equal(x.btn('回看龙王卡第 11 笔'),undefined);
});

test('龙王卡 · 不接受错价、错币种、错账户、错药水、伪登账或复用其他请求的回执',async()=>{
 for(const state of [offer(),purchased()]){
  const extra=state.dragonCard.held?[d=>d.receipt.reward.itemId='60040003',d=>d.receipt.reward.energy=4,
   d=>d.receipt.reward.quantity++,d=>d.receipt.dragon='green',d=>d.profile.inventory.items.pop()]:
   [d=>d.receipt.dragon='gold',d=>d.receipt.reward={},d=>d.dragonCard.held=null];
  for(const change of [d=>d.profile.account='2222222',d=>d.profile.server=2,d=>d.profile.scene='4',
   d=>d.profile.revision=1,d=>d.profile.coins=-1,d=>d.boxCrystals.balance++,d=>d.boxCrystals.mallPoints++,
   d=>d.boxCrystals.revision++,d=>d.receipt.currency='coins',d=>d.receipt.requestId=randomUUID(),
   d=>d.receipt.cardId=randomUUID(),d=>d.receipt.at+=300000,d=>d.receipt.before++,d=>d.receipt.price++,
   d=>d.receipt.tickets++,d=>d.dragonCard.tickets++,d=>d.dragonCard.history=[],d=>d.dragonCard.history[0].scene='4',
   ...extra]){
    const x=await open(state);await x.submit(state);const d=settleCard(state,x.body());change(d);await x.reply(d);
    assert.equal(x.adopted.length,0);assert.ok(x.btn('核对原单'),x.text());
    assert.equal(x.wallet.snapshot.balance,state.boxCrystals.balance);assert.equal(x.wallet.state.pending,false);
  }
 }
});
test('龙王卡 · 读报价拒绝旧规则、错票、错卡、超期、虚假回单与混入资料',async()=>{
 for(const change of [d=>d.dragonCard.held=null,d=>d.dragonCard.price=0,d=>d.dragonCard.currency='coins',
  d=>d.dragonCard.ticket='a',d=>d.dragonCard.account='2233445',d=>d.dragonCard.expiresAt++,d=>d.dragonCard.history[0].version++,
  d=>d.boxCrystals.rules.coinsPerCrystal=100,d=>d.boxCrystals.balance=1e9+1,d=>d.boxCrystals.revision=0,
  d=>d.profile=profile(d.dragonCard),d=>d.receipt=d.dragonCard.history[0]]){
  const d=purchased();change(d);const x=await open(d);
  assert.ok(x.btn('重读卡片'));assert.equal(x.post().length,0);assert.equal(x.wallet.snapshot,null);
 }
});
test('龙王卡 · 明确拒单后不能原单再扣，过期、满包、已持有等均可回查',async()=>{
 for(const code of ['FIELDS','STALE','BALANCE','BUSY','CONFLICT','HELD','EMPTY','EXPIRED','ENROLL','FULL']){
  const x=await open();await x.submit(offer());await x.fail(code==='FIELDS'?400:409,'DRAGON_CARD_'+code);
  assert.ok(!x.btn('核对原单'));assert.equal(x.wallet.state.pending,false);x.press('只查记录');await x.reply(offer());
  assert.equal(x.post().length,1);assert.equal(x.adopted.length,0);
 }
});

test('龙王卡 · 换人、切场、断线和销毁不接收旧回执，钱包只解除自己的锁',async()=>{
 for(const leave of [x=>x.set({account:'2233445'}),x=>x.set({scene:'4'}),x=>x.set({server:3}),
  x=>x.host.BoxOnline.ready=false,x=>x.host.BoxOnline=null,x=>x.root.BoxDragonContest.close(),x=>x.host.emit('box:logout')]){
  const x=await open();await x.submit(offer());const d=settleCard(offer(),x.body());
  leave(x);await x.reply(d);assert.equal(x.adopted.length,0);
  assert.equal(x.wallet.state.pending,false);assert.doesNotMatch(x.text(),/购卡成功/);
 }
 const x=await open();await x.preview(offer());x.host.BoxOnline.room.scene='4';
 x.press('确认购卡 · 扣 79 盒晶');assert.equal(x.post().length,0);
 const y=await open();await y.submit(offer());const response=settleCard(offer(),y.body());
 y.wallet.accept({boxCrystals:{...response.boxCrystals,balance:300,revision:9}});
 await y.reply(response);assert.equal(y.wallet.snapshot.balance,300);
 assert.equal(y.wallet.state.pending,false);assert.equal(y.adopted.length,0);
});
test('龙王卡 · 延迟模块不抢回已关闭的盛典，旧缓存可重新载入',async()=>{
 let resolve;const x=await screen({load:()=>new Promise(r=>resolve=r)});
 x.root.BoxDragonContest.close();resolve(cards);await settle();assert.equal(x.requests.length,1);
 let first=true;const y=await screen({load:()=>first?{...cards,batch:1}:cards});
 assert.ok(y.btn('重新载入'));first=false;y.press('重新载入');await settle();assert.equal(y.last().url,path);
 await y.reply(offer());assert.ok(y.btn('预览购卡'));assert.equal(y.post().length,0);
});

test('龙王卡 · 没有有效的在场信息或操作号不能确认，错误页可以直接退出',async()=>{
 for(const interrupt of [x=>x.host.BoxOnline=null,x=>x.root.crypto=null,x=>x.root.crypto.randomUUID=()=>ticket]){
  const x=await open();await x.preview(offer());interrupt(x);x.press('确认购卡 · 扣 79 盒晶');
  assert.equal(x.post().length,0);assert.equal(x.wallet.state.pending,false);x.press('返回场景');
  assert.deepEqual(x.travel,[{type:'box-world-close-game'}]);
 }
});
