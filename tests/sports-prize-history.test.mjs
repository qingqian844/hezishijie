import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {createSportsStore} from '../server/sports-store.mjs';
import {SPORTS_WEEK as week} from '../server/sports-season.mjs';
import counter from './helpers/scene-counter.cjs';

const start=Date.parse('2012-08-09T00:00:00+08:00'),day=86400000;
const hint=ui=>ui.byId('hint').textContent;
const visible=ui=>ui.elements.filter(el=>el.isConnected).map(el=>el.textContent).join(' ');
function tap(ui,...labels){
  for(const label of labels){
    assert.ok(ui.btn(label),label+' / '+hint(ui));ui.btn(label).click();
  }
}
// The real standings and sports_claims ledger live only in memory.
// Profile, grant and wallet callbacks stand in for the surrounding stores.
function fixture(t,afterChampion=()=>{},afterCredit=()=>{}){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const account='7330001',ctx={sessionId:randomUUID()};
  db.exec('CREATE TABLE users(account TEXT PRIMARY KEY)');
  db.prepare('INSERT INTO users VALUES(?)').run(account);
  let time=start,grants=0,profile={account,scene:'1',server:1,coins:2000,revision:2,
    inventory:{items:[],caps:[],furniture:[]}};
  const wallet={balance:20,revision:3};
  const store=createSportsStore({
    db,now:()=>time,transaction:fn=>fn(),getLiveActor:()=>({scene:'1',server:1}),
    requireProfile:()=>structuredClone(profile),persist:p=>{p.revision++;profile=structuredClone(p);},
    starterNeeded:()=>false,grantChampion:()=>{grants++;afterChampion();return {eggId:randomUUID(),copyId:randomUUID()};},
    readWallet:()=>({...wallet}),credit:(_,amount)=>{
      const balanceBefore=wallet.balance;
      wallet.balance+=amount;wallet.revision++;afterCredit();
      return {balanceBefore,balanceAfter:wallet.balance,walletRevision:wallet.revision,boxCrystals:{...wallet}};
    }
  });
  const read=()=>store.getSports(account,ctx),send=body=>store.sportsAction(account,body,ctx);
  send({action:'join',ticket:read().sports.ticket,answers:[0,0,0],requestId:randomUUID()});
  async function open(hash='#wheel',extra={}){
    const updates=[];
    const ui=counter('sports','1',hash,{...extra,BoxCrystals:{
      capture:()=>({}),accept:value=>!!updates.push(value.boxCrystals)
    }},structuredClone(profile));
    await ui.reply(read());
    return Object.assign(ui,{updates});
  }
  return {read,send,open,wallet,at:ms=>time=ms,grants:()=>grants,
    count:()=>db.prepare('SELECT COUNT(*) AS n FROM sports_claims').get().n,
    first:(from=start,kind='craft')=>{
      const when=from+{craft:0,race:2,mirror:4}[kind]*day;
      assert.ok(store.season.award(account,kind,when,when,from,10));
    },
    // This exercises the local weekly replay, not the historical scoring rate.
    fifth:(from=start)=>assert.ok(store.season.wings.pollen(account,String(from),from+6*day,from+6*day,{red:2}))
  };
}

async function loseReply(f,ui){
  const body=ui.requests.at(-1).body,paid=f.send(body);
  assert.equal(paid.replayed,false);
  ui.pending.shift().reject(Error('断线'));await new Promise(resolve=>setImmediate(resolve));
  return {body,paid,retry(){
    tap(ui,'核对收据');assert.deepEqual(ui.requests.at(-1).body,body);
    const result=f.send(body);
    assert.equal(result.replayed,true);assert.deepEqual(result.receipt,paid.receipt);
    return result;
  }};
}

test('仅第五季有成绩 · 一份上周总冠军礼，第一季转盘和单场奖都不新增',async t=>{
  const f=fixture(t);f.fifth();f.at(start+week);
  const ui=await f.open('');
  tap(ui,'领奖台 (1)','总冠军礼 · 可领','回到领奖台','看上周 · 有奖');
  assert.match(hint(ui),/上周第一季.*不能补转/);
  assert.ok(!ui.btn('免费转一次')&&!ui.btn('领 3 盒晶'));
  tap(ui,'总冠军礼 · 可领','回到领奖台','看本周','总冠军礼 · 可领','领取总冠军礼');
  const body=ui.requests.at(-1).body;
  assert.equal(body.week,start);assert.equal(body.kind,'finale');
  for(const [kind,code] of [['wheel','SPORTS_PLAY'],['craft','SPORTS_RANK'],['champion','SPORTS_WINNER']])
    assert.throws(()=>f.send({...body,kind,requestId:randomUUID()}),{code});
  await ui.reply(f.send(body));assert.ok(ui.btn('去孵化箱'));
  tap(ui,'回到领奖台','看上周','上周总冠军礼');
  assert.ok(!ui.btn('领取总冠军礼'));assert.equal(f.count(),1);assert.equal(f.grants(),1);
  assert.ok((await f.open('')).btn('领奖台'));
});

test('两榜同队夺冠 · 转盘、单项和共享冠军礼共三项，已领后总榜不能再发',async t=>{
  const f=fixture(t);f.first();f.fifth();f.at(start+week);
  const ui=await f.open('');
  tap(ui,'领奖台 (3)','冠军礼 · 可领','领取冠军礼');
  const body=ui.requests.at(-1).body;
  await ui.reply(f.send(body));
  assert.throws(()=>f.send({...body,kind:'finale',requestId:randomUUID()}),{code:'SPORTS_CLAIMED'});
  assert.ok((await f.open('')).btn('领奖台 (2)'));
  const cups=await f.open('#wings');
  tap(cups,'五季总榜','上周总冠军礼');assert.match(hint(cups),/已从第一季领取/);
  tap(cups,'回到五季总榜');assert.ok(cups.btn('看上周'));
  assert.equal(f.count(),1);assert.equal(f.grants(),1);
});

test('转盘从本周移到上周 · 仍然按原周显示已转，不播放第二次抽奖',async t=>{
  const f=fixture(t);f.first();const ui=await f.open();
  tap(ui,'免费转一次');const order=await loseReply(f,ui);
  f.at(start+week);await ui.reply(order.retry());
  assert.ok(ui.btn('看本周')&&!ui.btn('免费转一次'));
  assert.match(hint(ui),/上周.*未重复/);
  assert.ok(!ui.elements.some(el=>el.isConnected&&el.className.includes('turning')));
  assert.equal(ui.updates.length,1);assert.equal(f.count(),1);
});

for(const [kind,entry,title] of [
  ['wheel','免费转一次','奥运大转盘'],['craft','疯狂打造领取 3 盒晶','疯狂打造 · 第 1 名'],
  ['race','勇往直前领取 3 盒晶','勇往直前 · 第 1 名'],['mirror','精灵大作战领取 3 盒晶','精灵大作战 · 第 1 名']
])test('超出两周的盒晶收据 · '+title+' 核对旧资格和当前钱包，原周不再开奖',async t=>{
  const f=fixture(t),score=kind==='wheel'?'craft':kind;
  f.first(start,score);f.at(kind==='wheel'?start+day:start+week);
  const ui=await f.open(kind==='wheel'?'#wheel':'#wheel-last');
  tap(ui,entry);const order=await loseReply(f,ui);
  f.first(start+week,score);f.at(start+2*week);
  assert.throws(()=>f.send({...order.body,requestId:randomUUID()}),{code:'SPORTS_EXPIRED'});
  for(const corrupt of [
    d=>d.replayed=false,d=>d.receipt.createdAt=start+2*week,
    d=>d.boxCrystals.balance++,d=>d.boxCrystals.revision--,
    d=>{d.boxCrystals.revision++;d.boxCrystals.balance=1e9+1;},
    d=>kind==='wheel'?d.receipt.slot=(d.receipt.slot+1)%8:d.receipt.rank++
  ]){
    const bad=order.retry();corrupt(bad);await ui.reply(bad);
    assert.ok(ui.btn('核对收据'));assert.equal(ui.updates.length,0);assert.equal(ui.adopted.length,0);
  }
  f.wallet.revision++;f.wallet.balance--;
  await ui.reply(order.retry());
  assert.equal(ui.byId('title').textContent,'往期领奖收据');
  assert.ok(visible(ui).includes(title));assert.match(visible(ui),/2012年8月9日 至 8月15日/);
  assert.ok(visible(ui).includes(order.paid.receipt.amount+' 盒晶'));
  assert.match(hint(ui),/未重复/);assert.ok(!ui.btn(entry));
  assert.deepEqual(ui.updates,[f.wallet]);assert.equal(ui.adopted.length,0);
  tap(ui,'看上周领奖台');assert.ok(ui.btn(entry));assert.match(visible(ui),/8月16日 至 8月22日/);
  assert.equal(f.count(),1);assert.equal(ui.updates.length,1);
});

for(const [kind,button,title] of [
  ['champion','冠军礼','第一季冠军礼'],['finale','总冠军礼','五季总冠军礼']
])test('往期'+title+' · 与新一周可领的另一种冠军礼分开，查原单不二发',async t=>{
  const f=fixture(t),overall=kind==='finale';
  if(overall)f.fifth();else f.first();
  f.at(start+week);
  const ui=await f.open(overall?'#wings':'#wheel');
  if(overall)tap(ui,'五季总榜');
  tap(ui,button+' · 可领','领取'+button);const order=await loseReply(f,ui);
  if(overall)f.first(start+week);else f.fifth(start+week);
  f.at(start+2*week);
  for(const corrupt of [d=>d.replayed=false,d=>d.receipt.coinsAfter++,d=>d.receipt.createdAt=start]){
    const bad=order.retry();corrupt(bad);await ui.reply(bad);
    assert.ok(ui.btn('核对收据'));assert.equal(ui.adopted.length,0);
  }
  await ui.reply(order.retry());
  assert.equal(ui.byId('title').textContent,'往期领奖收据');
  assert.ok(visible(ui).includes(title));assert.match(visible(ui),/2012年8月9日 至 8月15日/);
  assert.match(hint(ui),/未重复/);assert.ok(!ui.btn('领取冠军礼')&&!ui.btn('领取总冠军礼'));
  assert.equal(ui.adopted.length,1);assert.equal(ui.updates.length,0);
  tap(ui,'看本周领奖台');assert.match(visible(ui),/8月23日 至 8月29日/);
  tap(ui,'看上周 · 有奖',overall?'冠军礼 · 可领':'总冠军礼 · 可领');
  assert.match(visible(ui),/8月16日 至 8月22日/);assert.ok(ui.btn(overall?'领取冠军礼':'领取总冠军礼'));
  assert.equal(f.count(),1);assert.equal(f.grants(),1);
});

test('领奖台停到周四 · 新点击先重新读赛期，不用旧按钮提交',async t=>{
  const f=fixture(t);f.fifth();f.at(start+week);
  let now=0;
  const ui=await f.open('#wheel-last',{Date:class extends Date {static now(){return now;}}});
  tap(ui,'总冠军礼 · 可领');now=week;f.at(start+2*week);
  tap(ui,'领取总冠军礼');assert.equal(ui.requests.at(-1).method,'GET');
  await ui.reply(f.read());assert.ok(!ui.btn('领取总冠军礼'));
  assert.equal(f.count(),0);assert.equal(f.grants(),0);
});

// Drive server snapshots and the browser clock separately. A suspended tab
// can run a click before the pending timer, or a cancelled callback later.
async function podium(f,hash,when){
  let serial=0,elapsed=0;
  const timers=new Map();
  f.at(when);
  const ui=await f.open(hash,{
    Date:class extends Date {static now(){return 900000+elapsed;}},
    setTimeout(fn,ms){timers.set(++serial,{fn,ms});return serial;},
    clearTimeout(id){timers.delete(id);}
  });
  return {ui,timers,move(ms){elapsed+=ms;f.at(when+elapsed);},
    alarm(){assert.equal(timers.size,1);return [...timers.values()][0];},
    async update(){
      const n=ui.requests.length;
      this.alarm().fn();
      assert.equal(ui.requests.length,n+1);assert.equal(ui.requests.at(-1).method,'GET');
      await ui.reply(f.read());
    }};
}

test('第五季领奖台 · 只赛花粉，周四自动出现总冠军礼，不发转盘或单项奖',async t=>{
  for(const hash of ['','#wheel','#wheel-last']){
    const f=fixture(t);f.fifth();
    const c=await podium(f,hash,start+week-800),{ui}=c;
    assert.equal(ui.btn('总冠军礼 · 可领'),undefined);
    assert.ok(c.alarm().ms>=800&&c.alarm().ms<1000);
    c.move(811);await c.update();
    if(!hash)tap(ui,'领奖台 (1)');
    assert.match(visible(ui),hash==='#wheel-last'?/上周　8月9日 至 8月15日/:/本周　8月16日 至 8月22日/);
    assert.equal(ui.btn('领 3 盒晶'),undefined);
    assert.equal(ui.btn('免费转一次'),undefined);
    tap(ui,'总冠军礼 · 可领');assert.ok(ui.btn('领取总冠军礼'));
    assert.equal(f.count(),0);assert.equal(f.grants(),0);
    assert.ok(ui.requests.every(req=>req.method==='GET'));
    ui.events.pagehide();assert.equal(c.timers.size,0);
  }
});

test('第五季领奖台 · 冠军礼停留一周再换期，保留原页并撤回过时资格',async t=>{
  for(const overall of [true,false]){
    const f=fixture(t);if(overall)f.fifth();else f.first();
    const c=await podium(f,'#wheel-last',start+week),{ui}=c;
    const gift=overall?'总冠军礼':'冠军礼';
    tap(ui,gift+' · 可领');
    const old=ui.btn('领取'+gift);assert.ok(old);
    assert.ok(c.alarm().ms>=week&&c.alarm().ms<week+100);
    c.move(week+20);await c.update();
    old.click();assert.equal(ui.btn('领取'+gift),undefined);
    assert.match(visible(ui),/上周 · 8月16日 至 8月22日/);
    assert.ok(ui.btn('回到领奖台'));assert.equal(ui.requests.length,2);
    assert.equal(f.count(),0);assert.equal(f.grants(),0);
  }
});

test('本周领奖台 · 单场结束自动显示已结算奖，切到上周只等下一个周四',async t=>{
  const f=fixture(t);f.first();
  const due=f.read().sports.season.closes;
  const c=await podium(f,'#wheel',due-600),{ui}=c;
  const old=c.alarm();
  assert.ok(old.ms>=600&&old.ms<800);
  tap(ui,'看上周');assert.ok(c.alarm().ms>day);
  old.fn();assert.equal(ui.requests.length,1);
  tap(ui,'看本周 · 有奖');assert.equal(ui.btn('领 3 盒晶'),undefined);
  c.move(650);await c.update();
  assert.ok(ui.btn('领 3 盒晶'));assert.equal(f.count(),0);
  const manual=c.alarm();tap(ui,'刷新领奖台');
  manual.fn();assert.equal(c.timers.size,0);
  ui.pending.shift().reject(Error('断线'));await new Promise(resolve=>setImmediate(resolve));
  manual.fn();assert.equal(ui.requests.length,3);
  tap(ui,'刷新');await ui.reply(f.read());assert.ok(ui.btn('领 3 盒晶'));
  assert.equal(c.timers.size,1);
});

test('第五季领奖台 · 领取时停表，断线跨周不覆盖待核收据，读往期原单后手动回本周',async t=>{
  const f=fixture(t);f.fifth();
  const c=await podium(f,'#wheel-last',start+2*week-400),{ui}=c;
  tap(ui,'总冠军礼 · 可领');
  const old=c.alarm();
  tap(ui,'领取总冠军礼');assert.equal(c.timers.size,0);
  const order=await loseReply(f,ui);
  c.move(500);old.fn();
  assert.equal(ui.requests.length,2);assert.ok(ui.btn('核对收据'));
  await ui.reply(order.retry());
  assert.equal(c.timers.size,0);assert.match(hint(ui),/已核对收据/);
  assert.equal(ui.byId('title').textContent,'往期领奖收据');
  tap(ui,'看本周领奖台');assert.equal(c.timers.size,1);
  assert.equal(f.count(),1);assert.equal(f.grants(),1);
  assert.equal(ui.requests.length,3);
});

test('第五季领奖台 · 周四已过，旧按钮先读新资格，不能替玩家领取另一周冠军礼',async t=>{
  const f=fixture(t);f.fifth();f.fifth(start+week);
  const c=await podium(f,'#wheel-last',start+2*week-300),{ui}=c;
  tap(ui,'总冠军礼 · 可领');
  const old=c.alarm(),claim=ui.btn('领取总冠军礼');c.move(320);
  claim.click();old.fn();await ui.reply(f.read());claim.click();
  assert.equal(ui.requests.length,2);assert.ok(ui.requests.every(r=>r.method==='GET'));
  assert.equal(f.count(),0);
  tap(ui,'领取总冠军礼');
  const body=ui.requests.at(-1).body;
  assert.equal(body.week,start+week);await ui.reply(f.send(body));
  assert.equal(f.grants(),1);assert.ok(ui.btn('去孵化箱'));
  assert.equal(c.timers.size,1);
});

test('领奖台 · 读本周时只剩半秒，旧回复迟到后先重读，不消耗已成为上周的转盘',async t=>{
  const f=fixture(t);f.first();
  const c=await podium(f,'#wheel',start+week-500),{ui}=c;
  tap(ui,'刷新领奖台');
  const before=f.read();c.move(700);await ui.reply(before);
  // The user may get a click before the timer runs.
  ui.btn('免费转一次')?.click();
  assert.deepEqual(ui.requests.map(r=>r.method),['GET','GET','GET']);
  await ui.reply(f.read());assert.ok(!ui.btn('免费转一次'));assert.equal(f.count(),0);
  tap(ui,'看上周 · 有奖','免费转一次');
  const body=ui.requests.at(-1).body;assert.equal(body.week,start);
  await ui.reply(f.send(body));assert.equal(f.count(),1);
});

test('领奖台 · 家具变动触发重读后断线，旧闹钟不能抹掉错误提示',async t=>{
  const f=fixture(t);f.fifth();
  const c=await podium(f,'#wheel',start+week-500),{ui}=c,old=c.alarm();
  ui.owner.revision++;ui.owner.inventory.furniture.push(['30020001','五彩环圆桌',0,'Infinity']);
  ui.events['box:profile']();assert.equal(ui.requests.length,2);
  ui.pending.shift().reject(Error('断线'));await new Promise(resolve=>setImmediate(resolve));
  c.move(501);old.fn();
  assert.equal(ui.requests.length,2);assert.equal(c.timers.size,0);
  assert.equal(hint(ui),'断线');assert.ok(ui.btn('刷新'));
});

test('第五季总榜 · 最后一毫秒领礼，发奖与回读之间跨周，首单也能核对',async t=>{
  const f=fixture(t,()=>c.move(2));f.fifth();
  const c=await podium(f,'#wings',start+2*week-1),{ui}=c;
  tap(ui,'五季总榜','总冠军礼 · 可领','领取总冠军礼');
  const answer=f.send(ui.requests.at(-1).body);
  assert.equal(answer.replayed,false);assert.equal(answer.receipt.createdAt,start+2*week-1);
  await ui.reply(answer);
  assert.equal(f.count(),1);assert.equal(f.grants(),1);
  assert.equal(ui.adopted.length,1,hint(ui));assert.ok(!ui.btn('核对收据'));
  assert.equal(answer.sports.season.time,answer.receipt.createdAt);
  assert.match(hint(ui),/奖励已到账/);assert.equal(c.timers.size,0);
  tap(ui,'看本周领奖台');assert.equal(ui.requests.at(-1).method,'GET');
  await ui.reply(f.read());assert.equal(c.timers.size,1);
  assert.match(visible(ui),/本周　8月23日 至 8月29日/);assert.equal(f.grants(),1);
});

for(const kind of ['wheel','craft'])test('跨周到账 · '+kind+' 保留转盘和名次奖的原单，点击后才换期',async t=>{
  const f=fixture(t,()=>{},()=>c.move(20));f.first();
  const c=await podium(f,'#wheel-last',start+2*week-1),{ui}=c;
  tap(ui,kind==='wheel'?'免费转一次':'领 3 盒晶');
  const body=ui.requests.at(-1).body;
  const answer=f.send(body);
  assert.equal(answer.receipt.kind,kind);assert.equal(answer.sports.season.time,answer.receipt.createdAt);
  assert.equal(answer.sports.prizes.last.week,start);
  await ui.reply(answer);
  assert.equal(c.timers.size,0);assert.match(hint(ui),/奖励已到账/);
  assert.equal(ui.byId('title').textContent,'领奖收据');
  assert.equal(ui.updates.length,1);assert.equal(ui.updates[0].balance,20+answer.receipt.amount);
  tap(ui,'看上周领奖台');assert.equal(ui.requests.at(-1).method,'GET');
  await ui.reply(f.read());assert.equal(c.timers.size,1);
  assert.match(visible(ui),/上周　8月16日 至 8月22日/);assert.equal(ui.btn('免费转一次'),undefined);
  assert.equal(f.count(),1);assert.equal(ui.updates.length,1);
  const repeated=f.send(body);
  assert.ok(repeated.replayed);assert.equal(repeated.sports.prizes.last.week,start+week);
  assert.deepEqual(repeated.receipt,answer.receipt);assert.equal(f.wallet.balance,20+answer.receipt.amount);
});
