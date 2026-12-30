import test from 'node:test';
import assert from 'node:assert/strict';
import {campaign} from './helpers/dream-fronts.mjs';
const error=key=>({code:'DREAM_WAR_'+key});
const fields=['6','8','4','5','3','beach'];
const op=field=>({field});

test('盗梦六地 · 原队依次实战，拒绝、提议过期或原站掉线不翻旗，双方同意后换主',t=>{
  const {a,b,fill,fight,actors,tick}=campaign(t);
  const starting=fill();assert.equal(starting.status,'proposal');
  assert.deepEqual(starting.history.map(h=>h.scene),fields);
  assert.deepEqual(starting.flags.map(f=>f.version),[1,1,1,1,1,1]);
  assert.deepEqual(starting.score,{red:3,blue:3});assert.equal(a.read().quota.used,6);
  assert.throws(()=>a.act('offer',op('10')),error('FIELDS'));
  const offer=()=>a.act('offer',op('6'));
  offer();
  assert.throws(()=>a.act('accept',op('6')),error('SELF'));
  assert.throws(()=>b.act('accept',op('8')),error('OFFER'));
  b.act('decline',op('6'));assert.equal(a.room().reason,'decline');
  offer();const old=b.make('accept',op('6'));tick(120000);
  assert.equal(b.room().reason,'timeout');assert.throws(()=>b.send(old),error('STALE'));
  offer();actors.get(a.account).warVisit='new';
  assert.equal(b.room().reason,'offline');assert.equal(b.room().offer,null);
  offer();b.visit('beach',2);assert.throws(()=>b.act('accept',op('6')),error('STATION'));
  b.visit('beach');b.act('accept',op('6'));
  assert.equal(b.room().scene,'6');b.act('cancel');
  assert.equal(a.room().status,'proposal');assert.deepEqual(a.room().flags,starting.flags);
  const proposed=offer(),agreement=b.act('accept',op('6'));
  const tie=fight(null);assert.equal(tie.kind,'counter');assert.equal(tie.status,'travel');
  assert.deepEqual(tie.flags,starting.flags);assert.equal(b.read().quota.used,6);
  const won=fight('blue');
  assert.equal(won.winner,'blue');assert.equal(won.status,'won');
  assert.deepEqual(won.score,{red:2,blue:4});assert.deepEqual(won.wins,{red:3,blue:4});
  assert.equal(won.history.at(-1).before,'red');assert.equal(won.history.at(-1).after,'blue');
  assert.deepEqual(won.flags[0],{scene:'6',side:'blue',version:2});
  assert.ok(b.room().qualified);assert.equal(a.room().qualified,false);
  assert.deepEqual(a.check(proposed.receipt.requestId).receipt,proposed.receipt);
  assert.deepEqual(b.check(agreement.receipt.requestId).receipt,agreement.receipt);
  assert.equal(a.read().quota.used,7);
  assert.throws(offer,error('STAGE'));
  a.act('leave');assert.equal(a.room(),null);assert.equal(b.room().qualified,true);
  b.act('leave');assert.equal(b.read().last.qualified,false);
  assert.deepEqual(b.read().last.flags,won.flags);
});

test('盗梦六地 · 原主守住后平旗，双方再战决胜，决胜不改旗也不重复反抢',t=>{
  const {a,b,fill,agree,fight}=campaign(t);
  fill();agree();
  const held=fight('red');
  assert.equal(held.flags[0].version,2);assert.equal(held.flags[0].side,'red');
  assert.equal(held.kind,'decider');assert.equal(held.winner,null);assert.equal(held.status,'travel');
  assert.deepEqual(held.score,{red:3,blue:3});
  assert.throws(()=>a.act('offer',op('4')),error('STAGE'));
  fight(null);
  const actual=fight('blue');
  assert.deepEqual(actual.flags,held.flags);assert.equal(actual.winner,'blue');
  assert.equal(actual.history.at(-1).kind,'decider');
  assert.equal(actual.history.at(-1).before,'red');assert.equal(actual.history.at(-1).after,'red');
  assert.deepEqual(actual.wins,{red:4,blue:4});
  assert.equal(a.read().quota.used,8);assert.equal(b.read().quota.used,8);
  assert.throws(()=>b.act('ready'),error('READY'));
  assert.equal(b.room().qualified,true);
});

test('盗梦六地 · 一般骑行不算魅影，鲨鱼帽走海路；有效密使只翻次数，跨日按开战时算',t=>{
  const {a,b,db,match,prepare,step,envoy,now,tick}=campaign(t);
  const dress=(id,name)=>{
    const p=a.profile();
    p.inventory.caps.push([id,name,0,'Infinity']);p.outfit={hat:id};
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
  };
  dress('10033','鲨鱼帽');assert.deepEqual(a.read().route,{shark:true,phantom:false});
  dress('10181','魅影');assert.deepEqual(a.read().route,{shark:false,phantom:true});
  dress('10190','普通同名装扮');assert.deepEqual(a.read().route,{shark:false,phantom:false});
  envoy();assert.equal(a.read().quota.limit,36);assert.equal(b.read().quota.limit,18);
  match();const before=a.read().quota;
  tick(before.resetAt-now()-1000);
  prepare();step('strike','charge');tick(1001);
  const result=step('strike','charge').war;
  assert.deepEqual(result.room.score,{red:1,blue:0});assert.equal(a.read().quota.used,0);
  assert.equal(result.quota.day,before.resetAt);
  assert.deepEqual(db.prepare('SELECT day FROM dream_war_uses').all().map(u=>u.day),[before.day,before.day]);
  tick(86400000);assert.equal(a.read().quota.limit,18);assert.equal(a.read().quota.envoy,false);
});

test('盗梦六地 · 普通角色能完整参与两届，日额不足不耗对手次数，跨日可接续',t=>{
  const {a,b,win,match,arrive,fight,now,tick,envoy}=campaign(t);
  envoy(b);
  for(const side of ['red','blue']){
    const r=win(side);
    assert.equal(r.winner,side);a.act('leave');b.act('leave');
  }
  assert.equal(a.read().quota.remaining,4);assert.equal(b.read().quota.remaining,22);
  match();
  for(let i=0;i<4;i++)fight('red');
  assert.equal(a.read().quota.remaining,0);
  arrive();
  assert.throws(()=>a.act('ready'),error('QUOTA'));
  assert.throws(()=>b.act('ready'),error('QUOTA'));
  assert.equal(b.read().quota.remaining,18);
  tick(a.read().quota.resetAt-now());
  assert.equal(a.read().quota.remaining,18);assert.equal(a.room().scene,'3');
  assert.equal(fight('blue').scene,'beach');
  assert.equal(a.read().quota.used,1);
});

test('盗梦六地 · 未离局的旧首战接第二地，旧旗不重复扣次，双份写入失败一起回滚',t=>{
  const {a,b,db,match,fight,prepare,step}=campaign(t);
  match();fight('red');
  const row=db.prepare('SELECT id,state FROM dream_war_rooms').get(),old=JSON.parse(row.state);
  old.flags=old.flags.slice(0,1);old.scene='6';old.status='complete';old.winner='red';
  delete old.offer;delete old.quotaDay;
  db.prepare('UPDATE dream_war_rooms SET status=?,state=? WHERE id=?').run(old.status,JSON.stringify(old),row.id);
  db.exec('DELETE FROM dream_war_uses');
  const expanded=a.room();assert.equal(expanded.status,'travel');assert.equal(expanded.scene,'8');
  assert.deepEqual(expanded.flags[0],old.flags[0]);assert.equal(expanded.winner,null);
  assert.equal(a.read().quota.used,0);
  prepare();step('guard','strike');a.move('guard');
  const last=b.make('move',{round:2,move:'strike'});
  db.exec('CREATE TRIGGER second_use BEFORE INSERT ON dream_war_uses WHEN (SELECT COUNT(*) FROM dream_war_uses)=1 BEGIN SELECT RAISE(IGNORE); END');
  assert.throws(()=>b.send(last),error('WRITE'));
  assert.equal(a.read().quota.used,0);assert.equal(b.read().quota.used,0);
  assert.equal(a.room().flags[1].side,null);assert.equal(a.room().battle.round,2);
  db.exec('DROP TRIGGER second_use');
  assert.equal(b.send(last).war.room.scene,'4');
  assert.equal(a.read().quota.used,1);assert.equal(b.read().quota.used,1);
  assert.equal(b.send(last).replayed,true);
  assert.equal(a.read().quota.used,1);
});
