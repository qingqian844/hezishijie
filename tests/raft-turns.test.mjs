import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {activityApi} from './helpers/scene-activity.mjs';
import {flotilla} from './helpers/raft-turns.mjs';
import {ITEMS,RACE} from '../public/legacy/canvas/rafts/course.mjs';
const [crab,ice,powder]=ITEMS;
const err=k=>({code:'RAFT_DUEL_'+k});

test('木筏轮流进攻 · 本人同站开房，明确选玩法，旧房仍按原格式四人齐发',async t=>{
  const x=flotilla(t),[a,b,c,d]=x.sailors,request=await activityApi(t,x);
  const body=a.ask('create'),post=(p,b)=>request(p,'raft-duel/action',b);
  const first=await post(a,body);
  assert.equal(first.status,200);assert.equal(first.duel.room.first,0);
  assert.deepEqual((await post(a,body)).receipt,first.receipt);
  const id=first.receipt.roomId;
  assert.equal((await request(c,'raft-duel')).duel.waiting[0].mode,'turns');
  assert.throws(()=>b.doIt('join',{roomId:id},false),err('MODE'));
  assert.throws(()=>b.doIt('join',{roomId:id,mode:'auto'}),err('FORM'));
  for(const p of [b,c])p.doIt('join',{roomId:id});
  assert.throws(()=>a.doIt('ready'),err('LINEUP'));
  d.equip(crab,true);assert.throws(()=>d.doIt('join',{roomId:id}),err('CRAB'));
  d.equip(crab);d.doIt('join',{roomId:id});
  for(const p of x.sailors)p.doIt('ready');
  assert.throws(()=>a.doIt('row',{step:0},false),err('MODE'));
  assert.throws(()=>c.aim(),err('WAIT'));
  assert.equal((await post(a,{...body,station:2})).code,'RAFT_DUEL_OWNER');
  for(const p of x.sailors)p.doIt('leave');
  x.start(1,false);
  assert.equal(a.room().mode,undefined);assert.equal(a.room().first,undefined);
  assert.throws(()=>b.aim(),err('MODE'));
  for(const p of [a,c])p.doIt('row',{step:0},false);
  b.doIt('aim',{item:crab,angle:26},false);assert.equal(b.room().phase,'orders');
  d.doIt('aim',{item:crab,angle:26},false);
  assert.deepEqual(x.sail().hp,[2,2]);
});

test('木筏轮流进攻 · 土著开房先攻，只有攻方两席能下单，投手确认后只出一枚',t=>{
  const x=flotilla(t),[a,b,c,d]=x.sailors;x.start(1);
  assert.throws(()=>a.row(1),err('WAIT'));assert.throws(()=>b.aim(),err('WAIT'));
  assert.throws(()=>c.aim(21),err('ROLE'));assert.throws(()=>d.row(1),err('ROLE'));
  const order=d.ask('aim',{angle:21,item:crab});
  const sent=d.post(order);
  assert.equal(sent.duel.room.phase,'orders');
  assert.equal(c.room().orders[3].angle,21);assert.deepEqual(a.room().orders,[null,null,null,null]);
  assert.equal(b.room().crew[3].locked,true);
  x.tick(800);c.row(1);
  const r=c.room();assert.equal(r.due,x.now()+RACE.countdown);assert.equal(r.phase,'countdown');
  x.tick(RACE.countdown-1);assert.equal(a.room().last,null);assert.deepEqual(c.room().hp,[4,4]);
  x.tick(1);
  assert.deepEqual(d.room().hp,[2,4]);assert.equal(d.room().last.shots[0],null);
  assert.equal(d.room().last.shots[1].item,crab);
  assert.equal(d.post(order).replayed,true);
  assert.throws(()=>d.post({...order,requestId:randomUUID()}),err('TURN'));
  a.row();b.aim(10);x.sail();
  assert.equal(a.room().round,3);
  assert.throws(()=>c.row(),err('ROLE'));d.row();c.aim(21);
  const end=x.sail();assert.equal(end.reason,'empty');assert.equal(end.winner,1);
  assert.deepEqual(end.hp,[0,4]);
});

test('木筏轮流进攻 · 被冻只能停船，膨胀跨过一次本方进攻，再被投时相邻命中',t=>{
  const x=flotilla(t),[a,b,c,d]=x.sailors;
  b.equip(ice);d.equip(powder);x.start();
  const before=x.sailors.map(p=>p.profile());
  a.row();b.aim(26,ice);
  let r=x.sail();assert.deepEqual(r.hp,[4,3]);assert.deepEqual(r.ice,[false,true]);
  assert.throws(()=>c.row(1),err('WATER'));assert.throws(()=>c.row(-1),err('WATER'));
  c.row(0);d.aim(26,powder);r=x.sail();
  assert.deepEqual(r.hp,[3,3]);assert.deepEqual(r.ice,[false,false]);assert.deepEqual(r.large,[true,false]);
  assert.throws(()=>a.row(1),err('ROLE'));b.row(1);a.aim(10);
  r=x.sail();assert.equal(r.last.shots[0].hit,false);assert.deepEqual(r.large,[true,false]);
  d.row(-1);c.aim(21);r=x.sail();
  assert.deepEqual(r.hp,[1,3]);assert.deepEqual(r.last.expanded,[true,false]);assert.deepEqual(r.large,[false,false]);
  a.row();b.aim(10);x.sail();c.row();d.aim(21);
  r=x.sail();assert.equal(r.last.shots[1].hit,false);assert.equal(r.round,7);assert.equal(r.phase,'orders');
  b.row();a.aim(26);x.sail();d.row();c.aim(26);r=x.sail();
  assert.equal(r.round,8);assert.deepEqual(r.hp,[0,1]);assert.equal(r.winner,1);
  assert.equal(r.reason,'empty');assert.deepEqual(x.sailors.map(p=>p.profile()),before);
});

test('木筏轮流进攻 · 七次落空还能打，轮换名单与射程没有回退，血空才停',t=>{
  const x=flotilla(t),[a,b,c,d]=x.sailors;x.start();
  const jobs=[[a,b],[c,d],[b,a],[d,c]];
  for(let i=0;i<11;i++){
    const [row,aim]=jobs[i%4];
    assert.equal(aim.room().round,i+1);
    assert.throws(()=>aim.row(1),err('ROLE'));row.row();
    aim.aim(i===8||i===10?26:10);
    const r=x.sail();
    if(i<10)assert.equal(r.phase,'orders');else{assert.equal(r.winner,0);assert.equal(r.round,11);}
  }
  assert.deepEqual(a.room().hp,[4,0]);
});

test('木筏轮流进攻 · 背包分别在投手锁定和发射时核对，不借同队物品',t=>{
  const x=flotilla(t),[a,b,c,d]=x.sailors;
  a.equip(ice);c.equip(powder);x.start();
  const ask=b.ask('aim',{angle:21,item:ice});
  assert.throws(()=>b.post(ask),err('ITEM'));
  assert.throws(()=>b.post({...ask,stock:1}),err('FORM'));
  assert.throws(()=>a.post(ask),err('OWNER'));
  assert.throws(()=>b.aim(26,powder),err('ITEM'));
  b.equip(ice);b.post(ask);a.row(1);b.equip(ice,true);
  const r=x.sail();assert.equal(r.reason,'kit');assert.equal(r.last,null);assert.deepEqual(r.hp,[4,4]);
  for(const p of x.sailors)p.doIt('leave');
  x.start();a.row();b.aim();d.equip(crab,true);
  assert.equal(x.sail().reason,'kit');assert.equal(b.room().winner,null);
  assert.equal(x.db.prepare('SELECT count(*) n FROM raft_duel_receipts WHERE account=? AND request_id=?').get(b.account,ask.requestId).n,1);
});

test('木筏轮流进攻 · 最后锁定前断线，守方再断，回到海滩不足以启动倒数',t=>{
  const x=flotilla(t),[a,b,c,d]=x.sailors;x.start();
  const old=a.ask('row',{step:0});a.post(old);
  x.actors.delete(a.account);b.aim();assert.ok(c.room().paused);
  x.actors.delete(d.account);x.tick(350);assert.ok(b.room().paused);
  a.live();d.live();
  x.tick(RACE.countdown+1);assert.equal(c.room().last,null);assert.ok(c.room().paused);
  assert.equal(a.post(old).replayed,true);assert.ok(b.room().paused);
  x.restart();x.tick(200);assert.ok(c.room().paused);
  const r=d.room();assert.equal(r.paused,false);assert.equal(r.due,x.now()+RACE.countdown);
  x.tick(RACE.countdown-1);assert.equal(b.room().last,null);
  x.tick(1);assert.deepEqual(c.room().hp,[4,2]);assert.equal(c.room().round,2);
  assert.equal(a.post(old).replayed,true);assert.deepEqual(c.room().hp,[4,2]);
  assert.throws(()=>a.post({...old,step:-1}),err('REUSE'));
});

test('木筏轮流进攻 · 认输只接本人、当局和当前攻次，同一回单不重复判胜',t=>{
  const x=flotilla(t),[a,b,c,d]=x.sailors;x.start();
  const fold=d.ask('resign');
  assert.throws(()=>c.post(fold),err('OWNER'));assert.throws(()=>a.doIt('resign',{},false),err('FORM'));
  assert.throws(()=>d.post({...fold,winner:1}),err('FORM'));
  a.row();b.aim(10);
  assert.throws(()=>d.post(fold),err('TURN'));x.sail();
  assert.throws(()=>d.post(fold),err('TURN'));
  const fresh=a.ask('resign'),away=a.post(fresh);
  assert.equal(away.duel.room.reason,'resign');assert.equal(away.duel.room.winner,1);assert.equal(away.duel.room.resigned,0);
  assert.equal(a.post(fresh).replayed,true);
  assert.deepEqual(b.room().hp,[4,4]);
  assert.throws(()=>d.doIt('resign'),err('OVER'));
  for(const p of x.sailors)p.doIt('leave');
  x.start(1);
  const again=a.post(fresh);assert.ok(again.replayed);assert.equal(again.duel.room.phase,'orders');
  assert.notEqual(again.duel.room.id,fresh.roomId);
  assert.throws(()=>a.post({...fresh,requestId:randomUUID()}),err('ROOM'));
  c.doIt('leave');assert.equal(b.room().reason,'left');assert.equal(b.room().winner,null);
});

test('木筏轮流进攻 · 暂离超时中止，待确认时离开海滩也不判负',t=>{
  const x=flotilla(t),[a,b,c,d]=x.sailors;x.start();
  a.row();b.aim();x.actors.delete(d.account);assert.ok(c.room().paused);
  x.tick(RACE.grace);assert.equal(c.room().reason,'timeout');assert.equal(b.room().winner,null);
  d.live();for(const p of x.sailors)p.doIt('leave');
  x.start();c.go('stonehenge');assert.equal(a.room().reason,'left');assert.equal(b.room().winner,null);
  assert.deepEqual(x.db.prepare('PRAGMA foreign_key_check').all(),[]);
});
test('木筏轮流进攻 · 数字编号的旧物品有效，数量为零的行不能当作库存',t=>{
  const x=flotilla(t),[a,b]=x.sailors;
  function oldLine(count){
    const p=b.profile();
    p.inventory.items=p.inventory.items.filter(r=>String(r[1])!==ice);
    p.inventory.items.push(['冰西瓜',Number(ice),3,...(count===undefined?[]:[count])]);
    x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),b.account);
  }
  oldLine(0);x.start();assert.throws(()=>b.aim(26,ice),err('ITEM'));
  oldLine();
  const before=b.profile();a.row();b.aim(26,ice);const shot=x.sail();
  assert.equal(shot.ice[1],true);assert.deepEqual(b.profile(),before);
});

test('木筏轮流进攻 · 确认中库存不借位，出手前换阵营也会中止，原席和原单未改',t=>{
  const x=flotilla(t),[a,b,c,d]=x.sailors;x.start();
  b.equip(powder);const order=b.ask('aim',{angle:26,item:powder});b.post(order);a.row();
  x.db.prepare('UPDATE world_battle_camps SET camp=? WHERE account=?').run('konglong',d.account);
  const r=x.sail();assert.equal(r.reason,'kit');assert.equal(r.winner,null);assert.equal(r.last,null);
  assert.ok(b.post(order).replayed);assert.equal(c.room().round,1);
});
