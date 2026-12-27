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
function fixture(t){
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
    starterNeeded:()=>false,grantChampion:()=>{grants++;return {eggId:randomUUID(),copyId:randomUUID()};},
    readWallet:()=>({...wallet}),credit:(_,amount)=>{
      const balanceBefore=wallet.balance;
      wallet.balance+=amount;wallet.revision++;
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
