import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {customers} from './helpers/raft-pair.mjs';
import {activityApi} from './helpers/scene-activity.mjs';
import {exchange} from '../public/legacy/canvas/rafts/shells.mjs';

const err=key=>({code:'RAFT_SWAP_'+key});
const check=q=>({...q,original:q.action,action:'checkSwap'});
function unchanged(x){
  assert.deepEqual(x.a.pocket(),[1,0]);assert.deepEqual(x.c.pocket(),[1,0]);assert.equal(x.receipts(),0);
}
function empty(x){
  assert.equal(x.active(),0);assert.equal(x.pending(),0);
  assert.deepEqual(x.db.prepare('PRAGMA foreign_key_check').all(),[]);
}
test('海滩换物 · 两场轮流战开出海星、海葵，双方同意后真正互换，各回巨石阵交付一次',t=>{
  const x=customers(t),{a,c}=x;
  a.accept();c.accept();
  const coins=[a.profile().coins,c.profile().coins];
  for(const [side,p] of [[0,a],[1,c]]){
    x.win(side);p.collect();x.clear();
    assert.equal(p.loot().latest.item,p.track.material);
  }
  const ad=a.announce().exchange.current;unchanged(x);
  assert.equal(ad.give,'12096');assert.equal(ad.want,'12094');assert.equal(ad.pair,null);
  const [offer]=c.market().offers;
  assert.equal(offer.swapId,ad.swapId);assert.equal(offer.peer,a.profile().name);
  const ask=c.invite(offer);unchanged(x);
  assert.equal(ask.exchange.current.peer,a.profile().name);
  const link=a.market().current;
  assert.equal(link.peer,c.profile().name);assert.equal(link.pair,ask.receipt.pair);
  const reply=a.seal(link);assert.equal(reply.replayed,false);
  assert.deepEqual(reply.receipt.settlement,reply.exchange.last);
  assert.equal(c.market().last.swapId,link.swapId);
  assert.equal(c.market().last.give,'12094');assert.equal(c.market().last.want,'12096');
  assert.equal(c.market().last.pair,reply.receipt.settlement.pair);
  assert.deepEqual(a.pocket(),[0,1]);assert.deepEqual(c.pocket(),[0,1]);
  assert.deepEqual(coins,[a.profile().coins,c.profile().coins]);assert.equal(x.receipts(),2);
  empty(x);
  for(const p of [a,c]){
    p.trip('light');const result=p.awaken();
    assert.equal(result.times,1);assert.equal(result.piece,p.track.piece);
    assert.deepEqual(p.pocket(),[0,0]);
  }
});
test('海滩换物 · 旧赶海的实物也可交换，任意一方先挂牌，无替别人接单或偷偷多换',t=>{
  const x=customers(t),{a,b,c}=x;
  for(const p of [a,c]){p.accept();p.trip('tide');assert.deepEqual(p.pocket(),[1,1]);}
  const ad=c.announce().exchange.current;
  assert.equal(ad.give,'12094');assert.equal(ad.want,'12096');
  assert.deepEqual(b.market().offers,[]);
  const ask=a.invite(ad),card=c.market().current;
  assert.throws(()=>a.seal(ask.exchange.current),err('HOST'));
  assert.throws(()=>b.post(c.finishCard(card)),err('OWNER'));
  assert.throws(()=>b.bill(card),err('NO_ORDER'));
  assert.throws(()=>c.post({...c.finishCard(card),quantity:2}),err('FORM'));
  assert.throws(()=>c.post({...c.finishCard(card),pair:randomUUID()}),err('STALE'));
  assert.throws(()=>c.post({...c.finishCard(card),give:'12080'}),err('FORM'));
  assert.throws(()=>c.post({...c.finishCard(card),before:2}),err('PAIR'));
  c.seal(card);
  for(const p of [a,c])assert.deepEqual(p.pocket(),[0,2]);
  assert.equal(a.bill(card).receipt.settlement.received,2);
  empty(x);
});
test('海滩换物 · 两个人都看见同一张牌，同时提交也只能先到的一人接下',async t=>{
  const x=customers(t),{a,c,d}=x;
  x.offer();d.ready();
  const [left,right]=[c.market().offers[0],d.market().offers[0]];
  assert.deepEqual(left,right);
  const trials=await Promise.allSettled([c,d].map((p,i)=>Promise.resolve().then(()=>p.invite(i?right:left))));
  assert.equal(trials.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(trials.find(r=>r.status==='rejected').reason.code,'RAFT_SWAP_GONE');
  assert.equal(x.active(),2);assert.equal(x.pending(),1);
  assert.deepEqual(d.market().offers,[]);assert.equal(d.market().current,null);
  assert.throws(()=>d.bill(left),err('NO_ORDER'));
  a.seal(a.market().current);
  assert.deepEqual(d.pocket(),[1,0]);assert.deepEqual(c.pocket(),[0,1]);empty(x);
});
test('海滩换物 · 发布不送出，任何一边能拒绝，旧撤单不能移除后来的人选，挂着不能上筏',t=>{
  const x=customers(t),{a,c}=x;
  const ad=x.offer();const stale=a.finishCard(ad,'cancelSwap');
  assert.throws(()=>a.doIt('create'),{code:'RAFT_DUEL_TRADE'});
  assert.throws(()=>x.store.raftAction(a.account,{action:'create',solo:true,requestId:randomUUID()},a.context),{code:'RAFT_MEMBER'});
  c.invite(ad);
  const card=c.market().current;
  assert.throws(()=>a.post(stale),err('STALE'));unchanged(x);
  c.cancelCard(card);assert.equal(a.market().closed.reason,'cancel');
  const next=a.announce().exchange.current;c.invite(next);
  assert.throws(()=>a.seal(card),err('STALE'));
  a.cancelCard(a.market().current);empty(x);unchanged(x);
  assert.equal(c.market().closed.reason,'cancel');
  const solo=a.announce().exchange.current;
  a.cancelCard(solo);empty(x);unchanged(x);
  a.doIt('create');assert.equal(a.market(),null);
  assert.throws(()=>a.announce(),err('CLOSED'));a.doIt('leave');
});
test('海滩换物 · 撤销屏蔽也不会复活原来的同意，跨站、断开、原地重连和再次上岸都撤牌',t=>{
  const x=customers(t),{a,c}=x;
  const card=x.match();
  x.store.blockFriend(a.account,c.account);x.store.unblockFriend(a.account,c.account);
  assert.equal(c.market().closed.reason,'cancel');assert.equal(a.market().closed.reason,'cancel');
  assert.throws(()=>a.seal(card),err('CLOSED'));empty(x);unchanged(x);
  const ad=a.announce().exchange.current;
  x.store.blockFriend(c.account,a.account);
  assert.deepEqual(c.market().offers,[]);
  assert.throws(()=>c.invite(ad),err('GONE'));
  x.store.unblockFriend(c.account,a.account);c.invite(ad);
  const switched=a.market().current;
  c.go('beach',2);
  assert.throws(()=>a.seal(switched),err('CLOSED'));empty(x);unchanged(x);
  c.go('beach',1);
  for(const leave of [()=>c.live(),()=>x.actors.delete(c.account),()=>c.go('stonehenge')]){
    c.invite(a.announce().exchange.current);
    const saved=a.market().current;
    leave();
    assert.throws(()=>a.seal(saved),err('CLOSED'));empty(x);unchanged(x);
    c.go('beach',1);
  }
});
test('海滩换物 · 挂牌和同意各有时限，截止毫秒不得成交，原任务与库存均不受损',t=>{
  const x=customers(t),{a,c}=x;
  const ad=x.offer();
  x.tick(exchange.notice);
  assert.throws(()=>c.invite(ad),err('CLOSED'));empty(x);unchanged(x);
  const fresh=a.announce().exchange.current;
  x.tick(exchange.notice-1);c.invite(fresh);
  const card=a.market().current;
  assert.equal(card.expires-x.now(),exchange.consent);
  x.tick(exchange.consent);
  assert.throws(()=>a.seal(card),err('CLOSED'));
  empty(x);unchanged(x);
  assert.equal(a.market().closed.reason,'time');assert.equal(c.market().closed.reason,'time');
});
test('海滩换物 · 最后确认前原任务已交、换票或库存下降，不能再按旧条件换',t=>{
  const x=customers(t),{a,c}=x;
  const first=x.match();
  const close=x.db.prepare('UPDATE island_fossil_tasks SET ticket=NULL,accepted_at=NULL,times=times+1,finished_at=? WHERE account=?');
  close.run(x.now(),c.account);
  assert.throws(()=>a.seal(first),err('CLOSED'));
  empty(x);unchanged(x);assert.equal(c.market().closed.reason,'quest');
  c.accept();
  c.invite(a.announce().exchange.current);
  const next=a.market().current;
  x.db.prepare('UPDATE island_fossil_tasks SET ticket=? WHERE account=?').run(randomUUID(),a.account);
  assert.throws(()=>a.seal(next),err('CLOSED'));empty(x);unchanged(x);
  for(const n of [1,2]){
    if(n===2)c.equip('12094');
    c.invite(a.announce().exchange.current);const q=a.finishCard(a.market().current);
    c.equip('12094',true);
    assert.throws(()=>a.post(q),err('CLOSED'));empty(x);assert.equal(x.receipts(),0);
    assert.equal(a.market().closed.reason,'stock');
    assert.deepEqual(c.pocket(),[n-1,0]);assert.deepEqual(a.pocket(),[1,0]);
    if(n===1)c.equip('12094');
  }
});
test('海滩换物 · 全满但能腾一格时可换，原堆叠仍占位或对方数量到顶都不能单边扣',t=>{
  const x=customers(t),{a,c}=x;
  const set=p=>x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),p.account);
  const card=x.match(),full=c.profile();
  while(full.inventory.items.length<10000)full.inventory.items.push(['替身','fixture',3,1]);
  set(full);a.seal(card);
  assert.equal(c.profile().inventory.items.length,10000);assert.deepEqual(c.pocket(),[0,1]);
  assert.equal(x.receipts(),2);
  const x2=customers(t),a2=x2.a,c2=x2.c;
  const ad=x2.offer();c2.equip('12094');
  c2.invite(ad);const q=a2.finishCard(a2.market().current);
  const cap=c2.profile(),tmp=structuredClone(cap);
  while(tmp.inventory.items.length<10000)tmp.inventory.items.push(['填充','fixture',3,1]);
  const save=p=>x2.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),p.account);
  save(tmp);
  assert.throws(()=>a2.post(q),err('CLOSED'));empty(x2);
  assert.deepEqual(a2.pocket(),[1,0]);assert.deepEqual(c2.pocket(),[2,0]);
  cap.inventory.items.push(['海星',12096,3,1000000]);save(cap);
  assert.equal(c2.market().can,'stock');
  assert.throws(()=>c2.announce(),err('CLOSED'));
  assert.equal(x2.receipts(),0);
});
test('海滩换物 · 双方档案和回执同一事务，后写入的背包或回执失败则保持原牌',t=>{
  const x=customers(t),{a,c}=x;
  const card=x.match(),q=a.finishCard(card),pa=a.profile(),pc=c.profile();
  for(const trigger of [
    "BEFORE UPDATE ON users WHEN NEW.account='"+c.account+"'",
    "BEFORE INSERT ON raft_shell_goods WHEN NEW.account='"+c.account+"'",
    'BEFORE INSERT ON raft_shell_receipts'
  ]){
    x.db.exec("CREATE TRIGGER bad_swap "+trigger+" BEGIN SELECT raise(ABORT,'interrupted'); END;");
    assert.throws(()=>a.post(q),/interrupted/);x.db.exec('DROP TRIGGER bad_swap');
    assert.throws(()=>a.post(check(q)),err('NO_ORDER'));unchanged(x);
    assert.deepEqual(a.market().current,card);
    assert.deepEqual(a.profile(),pa);assert.deepEqual(c.profile(),pc);
  }
  a.post(q);assert.deepEqual(a.pocket(),[0,1]);assert.deepEqual(c.pocket(),[0,1]);empty(x);
});
test('海滩换物 · 四步查单不重复操作，成交后可跨站读各自原单，重启、库存再变与旁观者',t=>{
  const x=customers(t),{a,b,c}=x;
  a.ready();c.ready();
  function retry(p,action){
    assert.throws(()=>p.post(check(action)),err('NO_ORDER'));
    const first=p.post(action);
    for(const cmd of [check(action),action]){
      const again=p.post(cmd);
      assert.ok(again.replayed);assert.deepEqual(again.receipt,first.receipt);
    }
    return first;
  }
  let q=a.pairCmd('postSwap'),r=retry(a,q);
  retry(a,a.finishCard(r.exchange.current,'cancelSwap'));
  const ad=retry(a,a.pairCmd('postSwap')).exchange.current;
  const order=c.pairCmd('askSwap',{swapId:ad.swapId});retry(c,order);
  const card=a.market().current,seal=a.finishCard(card),receipt=retry(a,seal).receipt;
  assert.throws(()=>a.post({...seal,requestId:randomUUID()}),err('CLOSED'));
  assert.throws(()=>a.post({...seal,owned:2}),err('REUSE'));
  assert.throws(()=>a.post({...a.ask('create'),requestId:q.requestId}),{code:'RAFT_DUEL_REUSE'});
  c.go('beach',2);a.go('beach',2);a.equip('12094');x.restart();
  const old=a.post(check(seal));
  assert.equal(old.profile.server,2);assert.deepEqual(old.receipt,receipt);
  assert.equal(old.receipt.settlement.station,1);assert.equal(old.spoils.stock['12094'],2);
  assert.equal(a.bill(card).receipt.settlement.received,1);
  assert.equal(c.bill(card).receipt.settlement.received,1);
  assert.throws(()=>b.bill(card),err('NO_ORDER'));
  assert.equal(c.post(check(order)).exchange.last.give,'12094');
  empty(x);assert.equal(x.receipts(),2);
});
test('海滩换物 HTTP 并发 · 两人同抢一牌只一人接下，两份相同的最后确认只结算一笔',async t=>{
  const x=customers(t),{a,c,d}=x;
  const ad=x.offer();d.ready();
  const req=await activityApi(t,x);
  const hit=(actor,body)=>req(actor,'raft-duel/action',body);
  const attempts=await Promise.all([c,d].map(p=>hit(p,p.pairCmd('askSwap',{swapId:ad.swapId}))));
  assert.deepEqual(attempts.map(q=>q.status).sort(),[200,409]);
  const index=attempts.findIndex(q=>q.status===200),winner=[c,d][index],other=[d,c][index];
  const card=a.market().current;
  assert.equal(card.peer,winner.profile().name);
  assert.equal(card.pair,attempts[index].receipt.pair);
  const body=a.finishCard(card);
  assert.equal((await hit(other,body)).status,409);
  const sealed=await Promise.all([hit(a,body),hit(a,body)]);
  assert.ok(sealed.every(q=>q.status===200));
  assert.notEqual(sealed[0].replayed,sealed[1].replayed);
  assert.deepEqual(sealed[0].receipt,sealed[1].receipt);
  assert.deepEqual(a.pocket(),[0,1]);assert.deepEqual(winner.pocket(),[0,1]);assert.deepEqual(other.pocket(),[1,0]);
  assert.deepEqual((await hit(a,check(body))).receipt,sealed[0].receipt);
  assert.equal((await hit(other,other.pairCmd('readSwap',{swapId:ad.swapId}))).status,409);
  empty(x);assert.equal(x.receipts(),2);
});
