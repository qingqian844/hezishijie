import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../server/store.mjs';
import counter from './helpers/scene-counter.cjs';

const start=Date.parse('2026-12-24T07:00:00Z'),route='/api/auction/christmas';
const turn=()=>new Promise(resolve=>setImmediate(resolve));
const text=ui=>ui.elements.filter(n=>n.isConnected).map(n=>n.textContent).join(' ');
function setup(t,time=start){
  let server=1;
  const actor={scene:'pyramid',server};
  const store=createStore({filename:':memory:',now:()=>time,accountNumber:()=> '7627400',
    getLiveActor:(id,ctx)=>actor.account===id&&actor.sessionId===ctx?.sessionId?actor:null});
  t.after(()=>store.close());
  const {account}=store.createUser({name:'小树叶',passwordHash:'scrypt$isolated-auction'});
  const ctx=store.createSession(account);Object.assign(actor,{account,sessionId:ctx.sessionId});
  const regular=()=>store.getAuction(account,ctx),summer=()=>store.getAugustAuction(account,ctx);
  const read=()=>store.getChristmasAuction(account,ctx);
  const bid=body=>store.bidChristmasAuction(account,body,ctx);
  const claim=body=>store.claimChristmasAuctionHat(account,body,ctx);
  function open(next=server){
    actor.server=server=next;
    const owner=store.savePosition(account,{scene:'pyramid',server,visitOwner:''});
    let pulse,stops=0;
    const ui=counter('auction','pyramid','',{
      performance:{now:()=>time},setInterval(f){pulse=f;return 1;},clearInterval(){stops++;}
    },owner);
    return {...ui,stops:()=>stops,advance(delta){time+=delta;pulse();}};
  }
  return {open,regular,summer,read,bid,claim};
}
async function winter(g,server=1){
  const ui=g.open(server);await ui.reply(g.regular());
  ui.btn('圣诞专场').click();assert.equal(ui.requests.at(-1).url,route);
  await ui.reply(g.read());return ui;
}

test('金字塔圣诞 · 1 与 20 站可切三场，21 站仅开放图卡场，北京时间两天各限首两分钟',async t=>{
  const g=setup(t,start-1),s=g.open(20),{btn,reply,advance,requests,pending,byId}=s;
  await reply(g.regular());btn('八月专场').click();
  const old=pending.shift(),signal=requests.at(-1).signal;
  btn('圣诞专场').click();assert.ok(signal.aborted);assert.equal(requests.at(-1).url,route);
  await reply(g.read());old.resolve(g.summer());await turn();
  assert.match(byId('hint').textContent,/本机重温.*北京时间 15:00/);
  assert.match(byId('rules').textContent,/本机规则.*2 分钟.*30 枚免费筹码.*原站手动/);
  assert.deepEqual(s.elements.filter(n=>n.isConnected&&n.tag==='img').map(n=>n.src),
    ['../../assets/wear/video/10086.svg','../../assets/wear/video/10031.svg']);
  for(const [delta,expected] of [[1,true],[119999,true],[1,false],[86400000-120000,true],[120000,false],[86400000-120000,false]]){
    advance(delta);await reply(g.read());assert.equal(byId('hint').textContent.includes('圣诞纪念场'),expected);
  }
  btn('拍卖须知').click();assert.match(text(s),/12 月 24、25 日.*本机重温规则.*静态图标/);
  btn('八月专场').click();assert.equal(requests.at(-1).url,'/api/auction/august');await reply(g.summer());
  assert.ok(btn('举牌 面包移动城堡 加 1 枚'));assert.equal(btn('举牌 急速滑板 加 1 枚'),undefined);
  btn('返回图卡场').click();await reply(g.regular());btn('我的图册 0 / 9').click();
  assert.equal(byId('list').children.length,9);s.root.BoxSceneCounter.close();
  const out=g.open(21);await out.reply(g.regular());
  for(const label of ['八月专场','圣诞专场']){assert.ok(out.btn(label).disabled);out.btn(label).click();}
  assert.equal(out.requests.length,1);assert.match(text(out),/限 1 至 20 号站台/);
});

test('金字塔圣诞 · 同款图卡和帽分开，双按只发一单，断线原价重试和原单领帽，背包仍手动佩戴',async t=>{
  const g=setup(t),s=await winter(g),{btn,reply,owner,requests,pending,events,advance,adopted,byId}=s;
  const before=structuredClone(owner);
  btn('举牌 雪糕飞行器 加 5 枚').click();btn('再想想').click();assert.equal(requests.length,2);
  btn('举牌 雪糕飞行器 加 5 枚').click();assert.match(text(s),/雪糕飞行器 · 圣诞专场/);
  assert.equal(btn('八月专场'),undefined);
  const ok=btn('确定举牌');ok.click();ok.click();assert.equal(pending.length,1);
  const slip=requests.at(-1);assert.equal(slip.url,route+'/bid');assert.equal(slip.body.item,'10031');
  g.bid(slip.body);pending.shift().reject(Error('断线'));await turn();
  events['box:social']({detail:{type:'social-changed'}});advance(3000);assert.equal(pending.length,0);
  btn('重试同一笔').click();assert.deepEqual(requests.at(-1).body,slip.body);await reply(g.bid(slip.body));
  assert.match(byId('counts').textContent,/25 \/ 30/);
  btn('举牌 急速滑板 加 3 枚').click();btn('确定举牌').click();
  await reply(g.bid(requests.at(-1).body));assert.match(byId('counts').textContent,/22 \/ 30/);
  assert.equal(g.summer().free,30);assert.equal(g.regular().free,30);
  advance(117000);await reply(g.read());assert.deepEqual(g.regular().album,[]);
  btn('返回图卡场').click();await reply(g.regular());assert.ok(btn('举牌 雪糕飞行器 加 5 枚'));
  assert.equal(btn('领取雪糕飞行器'),undefined);btn('圣诞专场').click();await reply(g.read());
  btn('上场结果').click();btn('领取雪糕飞行器').click();btn('再想想').click();
  btn('我的拍品 · 待领').click();btn('领取雪糕飞行器').click();
  const take=btn('确认领取');take.click();take.click();assert.equal(pending.length,1);
  const order=requests.at(-1);assert.equal(order.url,route+'/claim');assert.equal(order.body.price,5);
  g.claim(order.body);pending.shift().reject(Object.assign(Error('迟到'),{status:503}));await turn();
  advance(120000);assert.equal(pending.length,0);assert.equal(adopted.length,0);
  btn('重试同一笔').click();assert.deepEqual(requests.at(-1).body,order.body);await reply(g.claim(order.body));
  assert.equal(adopted.length,1);assert.deepEqual(owner.inventory.caps.filter(r=>r[0]==='10031'),
    [['10031','雪糕飞行器',0,'Infinity','auction-christmas-v1']]);
  assert.deepEqual(owner.outfit,before.outfit);assert.equal(owner.coins,before.coins);
  assert.equal(btn('领取雪糕飞行器'),undefined);btn('去背包查看雪糕飞行器').click();
  assert.equal(s.messages.at(-1).destination,'10031');assert.equal(s.messages.at(-1).rule,'auction');
  assert.ok(requests.every(r=>r.adoptProfile===false));
});

test('金字塔圣诞 · 原站落槌后重进可手动领，异站只指路，错场、错回执和迟到资料不替换背包',async t=>{
  const g=setup(t),a=await winter(g,20);
  a.btn('举牌 急速滑板 加 3 枚').click();a.btn('确定举牌').click();await a.reply(g.bid(a.requests.at(-1).body));
  a.advance(120000);await a.reply(g.read());a.root.BoxSceneCounter.close();
  const b=await winter(g,1);b.btn('我的拍品').click();
  assert.match(text(b),/去 20 号站台/);assert.equal(b.btn('领取急速滑板'),undefined);b.root.BoxSceneCounter.close();
  const s=await winter(g,20),{btn,reply,requests,adopted}=s;
  for(const damage of [p=>p.series='august',p=>p.prizes.reverse(),p=>p.lots.reverse(),p=>p.anniversary=true,p=>p.server=2]){
    btn('刷新').click();const answer=g.read();damage(answer);await reply(answer);
    assert.equal(btn('本场竞拍'),undefined);assert.match(text(s),/没有核对上/);
  }
  btn('刷新').click();await reply(g.read());btn('我的拍品 · 待领').click();
  btn('领取急速滑板').click();btn('确认领取').click();
  const order=requests.at(-1).body,bad=g.claim(order);
  bad.profile.inventory.caps.find(r=>r[0]==='10086')[4]='auction-august-v1';
  await reply(bad);assert.equal(adopted.length,0);
  btn('重试同一笔').click();const wrong=g.claim(order);wrong.claim.requestId='wrong-receipt';
  await reply(wrong);assert.equal(adopted.length,0);
  btn('只查结果').click();assert.equal(requests.at(-1).url,route);assert.equal(requests.at(-1).body,undefined);
  await reply(g.read());btn('去背包查看急速滑板').click();assert.equal(requests.at(-1).url,'/api/session');
  btn('八月专场').click();await reply({profile:g.claim(order).profile});await reply(g.summer());
  assert.equal(adopted.length,0);assert.equal(s.messages.length,0);
  btn('圣诞专场').click();s.owner.server=3;s.events['box:profile']();assert.equal(s.stops(),1);
  assert.ok(requests.at(-1).signal.aborted);await reply(g.read());assert.equal(btn('去背包查看急速滑板'),undefined);
});

test('金字塔圣诞 · 换轮不自动出价，已领后不在包里的原单仍可核对',async t=>{
  const g=setup(t),s=await winter(g),{btn,reply,requests,advance,pending}=s;
  btn('举牌 急速滑板 加 1 枚').click();advance(120000);await reply(g.read());
  assert.equal(requests.filter(r=>r.body).length,0);assert.equal(btn('确定举牌'),undefined);
  btn('举牌 急速滑板 加 1 枚').click();btn('确定举牌').click();await reply(g.bid(requests.at(-1).body));
  advance(120000);await reply(g.read());btn('我的拍品 · 待领').click();btn('领取急速滑板').click();btn('确认领取').click();
  const original=requests.at(-1).body;g.claim(original);pending.shift().reject(Error('断线'));await turn();
  btn('重试同一笔').click();const copy=g.claim(original);
  // Simulate the latest profile after a later transfer. Do not rewrite the historical claim.
  copy.profile.inventory.caps=copy.profile.inventory.caps.filter(r=>r[0]!=='10086');
  copy.prizes[0].inBag=false;await reply(copy);
  assert.match(text(s),/已领过，当前不在背包/);
  assert.equal(btn('去背包查看急速滑板'),undefined);assert.equal(btn('领取急速滑板'),undefined);
});

test('金字塔圣诞 · 雪糕飞行器同轮两种用途，错回执只查本场，已确认原单跨轮可核',async t=>{
  const g=setup(t,start+120000),s=g.open(1),{btn,requests,reply,pending,advance,byId}=s;
  await reply(g.regular());btn('举牌 雪糕飞行器 加 1 枚').click();
  assert.match(text(s),/雪糕飞行器 · 纪念图卡/);btn('再想想').click();
  btn('圣诞专场').click();await reply(g.read());
  btn('举牌 雪糕飞行器 加 3 枚').click();btn('确定举牌').click();
  const first=requests.at(-1),wrong=g.bid(first.body);
  wrong.lots[1].mine=false;wrong.free=30;await reply(wrong);
  assert.equal(btn('八月专场'),undefined);btn('只查结果').click();
  assert.equal(requests.at(-1).url,route);await reply(g.read());assert.match(byId('counts').textContent,/27 \/ 30/);
  btn('返回图卡场').click();await reply(g.regular());assert.match(byId('counts').textContent,/30 \/ 30/);
  btn('圣诞专场').click();await reply(g.read());btn('举牌 急速滑板 加 1 枚').click();btn('确定举牌').click();
  const second=requests.at(-1);g.bid(second.body);s.events['box:social']({detail:{type:'social-changed'}});
  assert.equal(pending.length,1);pending.shift().reject(Error('丢单'));await turn();advance(120000);
  btn('重试同一笔').click();assert.deepEqual(requests.at(-1).body,second.body);await reply(g.bid(second.body));
  assert.match(byId('hint').textContent,/上次举牌已收到.*本场已结束/);
  assert.equal(g.regular().album.length,0);assert.ok(btn('我的拍品 · 待领'));
});
