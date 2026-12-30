import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {revival,claim} from './helpers/raft-revival.mjs';
import {count} from '../server/island-inventory.mjs';

const bag=(p,id)=>count(p.profile().inventory.items,id);
const noFind=p=>{assert.equal(p.loot().pending,0);assert.equal(p.loot().match,null);};
const error=key=>({code:'RAFT_SPOILS_'+key});

for(const first of [0,1])test('木筏战利品 · '+['恐龙族','土著族'][first]+'双方确实出手，按本人接单发放，赶海、灯塔和原任务交付',t=>{
  const x=revival(t),[a,b,c,d]=first===0?x.sailors:[...x.sailors.slice(2),...x.sailors.slice(0,2)];
  const [item,token,piece,need,lamp]=first===0?['12096','12080','12086','12094','12083']:['12094','12079','12087','12096','12097'];
  a.accept();c.accept();
  const before=a.profile(),ticket=a.ticket;
  x.start(first);
  assert.equal(a.loot().active,'material');assert.equal(b.loot().active,'token');
  assert.equal(JSON.stringify(b.read()).includes(a.ticket),false);
  assert.equal(JSON.stringify(a.read()).includes(c.ticket),false);
  assert.equal(JSON.stringify(a.read()).includes(a.ticket),false);
  const r=x.fire(first);
  assert.deepEqual(a.loot().match,{kind:'material',issued:true,claimed:false});
  assert.equal(a.loot().offer.item,item);
  assert.equal(b.loot().offer.item,token);
  assert.equal(a.loot().offer.roomId,r.id);
  assert.deepEqual(a.profile(),before);
  noFind(c);noFind(d);
  const rec=a.collect();
  assert.equal(rec.receipt.item,item);assert.equal(rec.receipt.after,1);assert.equal(rec.receipt.before,0);
  assert.equal(rec.profile.coins,before.coins);assert.equal(bag(a,item),1);assert.equal(bag(a,need),0);
  assert.equal(a.loot().match.claimed,true);
  assert.equal(b.collect().receipt.item,token);
  assert.equal(bag(b,token),1);assert.equal(bag(b,item),0);
  x.clear();assert.equal(a.ticket,ticket);
  a.trip('tide');a.trip('light');
  assert.equal(bag(a,item),2);assert.equal(bag(a,lamp),1);assert.equal(bag(a,need),1);
  assert.equal(a.awaken().times,1);assert.equal(bag(a,piece),1);
  assert.equal(bag(a,item),2);assert.equal(bag(a,lamp),0);assert.equal(bag(a,need),0);
});
test('木筏战利品 · 沪时零点、前一日票、对局中途换票或刚接均不能补资格，旧任务仍能交',t=>{
  const x=revival(t),[a,b]=x.sailors;
  a.accept();
  x.tick(Date.UTC(2026,11,30,15,59,51)-x.now());
  assert.equal(a.loot().task,'today');
  x.win();
  assert.equal(a.loot().day,'2026-12-31');assert.equal(a.loot().task,'past');
  assert.equal(a.loot().offer.item,'12080');assert.equal(b.loot().offer.item,'12080');
  x.clear();x.win();
  assert.equal(a.loot().match.issued,false);
  assert.equal(a.loot().pending,1);
  x.clear();a.cancel();a.accept();x.start();
  const q=x.db.prepare('UPDATE island_fossil_tasks SET ticket=? WHERE account=?');
  const saved=a.ticket;q.run(randomUUID(),a.account);
  x.db.prepare("INSERT INTO island_fossil_tasks(account,piece,ticket,accepted_at) VALUES(?,'12086',?,?)")
    .run(b.account,randomUUID(),x.now());
  x.fire();
  assert.equal(a.loot().material,false);assert.equal(b.loot().material,false);
  q.run(saved,a.account);x.clear();x.win();
  assert.equal(a.loot().pending,2);assert.equal(a.loot().material,true);
  assert.equal(a.collect().receipt.item,'12096');
  assert.equal(a.loot().offer.item,'12080');
  x.clear();x.tick(86400000);a.trip('light');a.trip('tide');
  assert.equal(a.awaken().times,1);
});
test('木筏战利品 · 认输、停战、对阵双方走散、老局和齐发无资格',t=>{
  const x=revival(t),[a,b,c,d]=x.sailors;
  a.accept();b.accept();c.accept();d.accept();
  x.start();a.doIt('resign');
  x.sailors.forEach(noFind);x.clear();
  x.start();x.tick(151000);x.sailors.forEach(noFind);x.clear();
  x.start();d.doIt('leave');x.sailors.forEach(noFind);for(const p of [a,b,c])p.doIt('leave');
  const id=x.start();
  const row=x.db.prepare('SELECT state FROM raft_duel_rooms WHERE id=?').get(id);
  const r=JSON.parse(row.state);delete r.spoils;
  x.db.prepare('UPDATE raft_duel_rooms SET state=? WHERE id=?').run(JSON.stringify(r),id);
  x.fire();x.sailors.forEach(noFind);x.clear();
  x.start(0,false);
  for(let k=0;k<2;k++){
    for(const p of x.sailors){
      const i=x.sailors.indexOf(p);
      if((i%2)===k)p.doIt('row',{step:0},false);
      else p.doIt('aim',{item:'12098',angle:i<2?26:10},false);
    }
    x.sail();
  }
  assert.equal(a.room().winner,0);x.sailors.forEach(noFind);
});
test('木筏战利品 · 胜场按日按类留一份，跨日补领，跨站只查原单，撤下战报及重启仍在',t=>{
  const x=revival(t),[a,b]=x.sailors;
  a.accept();x.win();
  const first=claim(a);
  x.clear();x.win();
  assert.deepEqual(a.loot().match,{kind:'material',issued:false,claimed:false});
  assert.equal(a.loot().pending,1);
  x.clear();x.tick(86400000);a.cancel();a.accept();
  x.win();x.clear();x.restart();
  assert.equal(a.loot().pending,2);
  assert.throws(()=>a.post({...first,action:'checkSpoils'}),error('NOT_FOUND'));
  assert.equal(bag(a,'12096'),0);
  const rec=a.post(first);assert.equal(rec.replayed,false);
  assert.equal(a.loot().pending,1);
  const next=a.collect();
  assert.equal(next.receipt.after,2);assert.equal(next.receipt.before,1);
  assert.deepEqual(a.loot().latest,next.receipt);
  a.go('beach',2);x.restart();
  for(const action of ['checkSpoils','claimSpoils']){
    const old=a.post({...first,action});
    assert.ok(old.replayed);assert.deepEqual(old.receipt,rec.receipt);
    assert.equal(old.spoils.station,2);assert.equal(old.receipt.station,1);assert.equal(old.profile.server,2);
    assert.equal(old.spoils.stock['12096'],2);assert.equal(old.receipt.after,1);
  }
  assert.throws(()=>a.post({...first,station:2,requestId:randomUUID()}),error('CLAIMED'));
  b.go('beach',2);assert.equal(b.collect().receipt.port,1);
  assert.equal(b.loot().latest.station,2);
  assert.equal(bag(b,'12080'),1);
  assert.deepEqual(x.db.prepare('PRAGMA foreign_key_check').all(),[]);
});
test('木筏战利品 · 不能代领、改物、先取、二领、复用出手单或拿别站新单领取',t=>{
  const x=revival(t),[a,b,c]=x.sailors;
  a.accept();x.start();
  const old=x.db.prepare('SELECT request_id FROM raft_duel_receipts WHERE account=? LIMIT 1').get(a.account);
  const fake=claim(a,{roomId:a.room().id,at:x.now(),item:'12096'});
  assert.throws(()=>a.post(fake),error('BUSY'));
  x.fire();const q=claim(a);
  assert.throws(()=>c.post(q),error('OWNER'));
  assert.throws(()=>c.post({...q,owner:c.account}),error('ORDER'));
  assert.throws(()=>b.post({...q,owner:b.account}),error('ORDER'));
  assert.throws(()=>a.post({...q,item:'12094'}),error('ORDER'));
  assert.throws(()=>a.post({...q,at:q.at-1}),error('ORDER'));
  for(const extra of [{qty:2},{roomId:1},{requestId:'bad'},{station:true},{item:12096},{kind:'token'}])
    assert.throws(()=>a.post({...q,...extra}),error('FORM'));
  assert.throws(()=>a.post({...q,station:2}),error('STATION'));
  assert.throws(()=>a.post({...q,requestId:old.request_id}),{code:'RAFT_DUEL_REUSE'});
  x.actors.delete(a.account);assert.throws(()=>a.post(q),{code:'RAFT_DUEL_HERE'});a.live();
  assert.equal(bag(a,q.item),0);
  a.post(q);
  assert.throws(()=>a.post({...q,item:'12080'}),error('REUSE'));
  assert.throws(()=>a.post({...q,action:'checkSpoils',roomId:randomUUID()}),error('REUSE'));
  assert.throws(()=>a.post({...a.ask('leave'),requestId:q.requestId}),{code:'RAFT_DUEL_REUSE'});
  assert.equal(bag(a,q.item),1);
});
test('木筏战利品 · 一席背包满或落账失败不吃单，也不撤销另一席的胜利和领取',t=>{
  const x=revival(t),[a,b]=x.sailors;
  a.accept();b.accept();
  const saved=a.profile(),full=structuredClone(saved);
  full.inventory.items.push(['海星',12096,3,1000000]);
  const write=p=>x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
  write(full);x.win();const q=claim(a);
  assert.throws(()=>a.post(q),{code:'ISLAND_FULL'});
  assert.equal(b.collect().receipt.after,1);assert.equal(a.loot().pending,1);
  write(saved);
  x.db.exec(`CREATE TRIGGER raft_full BEFORE UPDATE ON raft_duel_spoils
    BEGIN SELECT raise(ABORT,'write interrupted'); END;`);
  assert.throws(()=>a.post(q),/write interrupted/);
  assert.equal(a.loot().pending,1);assert.equal(a.profile().revision,saved.revision);
  assert.equal(bag(a,q.item),0);
  x.db.exec('DROP TRIGGER raft_full');
  assert.equal(a.post(q).receipt.after,1);assert.equal(a.loot().pending,0);
  assert.equal(bag(b,q.item),1);assert.equal(a.room().reason,'empty');
});
