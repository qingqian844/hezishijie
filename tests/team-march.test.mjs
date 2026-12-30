import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {marchFixture,H,DAY,LIMIT} from './helpers/team-march.mjs';
const denied=(f,code)=>assert.throws(f,{code});
const settlement='team_combat_war_settlements',purchases='box_crystal_shop_receipts';

test('堂战三月版 · 新堂双方都受保护，零点过后须重新核对，仅堂主可发',t=>{
  const {a,b,c,x,red,blue,read,send,launch,ctx}=marchFixture(t,{fresh:true});
  const q=launch();
  denied(()=>send(a,q),'TEAM_WAR_PROTECTED');
  denied(()=>send(b,launch(b,red)),'TEAM_WAR_PROTECTED');
  x.act(a,'setRank',{rank:'deputy',target:c});
  x.setTime(Date.UTC(2026,9,19,15,59,59,999));
  denied(()=>send(a,launch()),'TEAM_WAR_PROTECTED');
  x.advance(1);denied(()=>send(a,q),'TEAM_MARCH_DAY');
  denied(()=>send(c,launch(c)),'TEAM_MARCH_OWNER');
  denied(()=>send(a,{...launch(),confirmed:false}),'TEAM_MARCH_CONFIRM');
  denied(()=>send(a,{...launch(),rivalRevision:5}),'TEAM_MARCH_RIVAL');
  denied(()=>send(a,launch(),{...ctx(a),draining:true}),'DEPLOYMENT_DRAIN');
  x.live.set(a,null);denied(()=>send(a,launch()),'TEAM_COMBAT_RESIDENCE');x.live.delete(a);
  const start=launch(),r=send(a,start);
  assert.equal(r.combat.war.defender,blue);assert.equal(r.combat.war.status,'registration');
  assert.equal(r.combat.war.acceptUntil,null);assert.equal(r.combat.war.signupUntil,x.now()+LIMIT);
  assert.equal(r.combat.march.declared,1);assert.equal(r.combat.declared,0);
  assert.equal(r.combat.horns,23);assert.equal(read(b).horns,24);
  assert.equal(send(a,start).replayed,true);assert.equal(read(a).horns,23);
  denied(()=>send(a,{...start,confirmed:false}),'TEAM_COMBAT_REQUEST_CONFLICT');
});

test('堂战三月版 · 等级差 40 可战、41 禁战，号角每小时回一个，满 24 停计',t=>{
  const {a,x,red,blue,read,launch,send,setGrowth,setHall}=marchFixture(t);
  const base=read(a).march.level;
  setGrowth(blue,{level:base+41});denied(()=>send(a,launch()),'TEAM_WAR_LEVEL');
  setGrowth(blue,{level:base+40});setHall(red,{horns:0});
  denied(()=>send(a,launch()),'TEAM_WAR_DAILY');
  const when=read(a).march.nextHornAt;
  x.advance(H-1);assert.equal(read(a).horns,0);assert.equal(read(a).march.nextHornAt,when);
  x.advance(1);assert.equal(read(a).horns,1);
  assert.equal(send(a,launch()).combat.horns,0);x.advance(26*H);assert.equal(read(a).horns,24);
  assert.equal(read(a).march.nextHornAt,null);
});

test('堂战三月版 · 旧战书与连战共用两堂占位，两次真实交手可立即再战，不冲掉旧日额',t=>{
  const {a,b,blue,read,send,play,launch,start,enter,ready,count,game}=marchFixture(t);
  const old=play(a,'declare',{rivalTeamId:blue}).operation.effect.warId;
  denied(()=>send(a,launch()),'TEAM_WAR_BUSY');
  play(b,'accept',{warId:old});denied(()=>ready(a,old),'TEAM_MARCH_FORMAT');
  enter(a,old);enter(b,old);play(b,'settle',{warId:old});
  for(let i=1;i<=2;i++){
    const id=start();assert.notEqual(id,old);
    denied(()=>play(a,'declare',{rivalTeamId:blue}),'TEAM_WAR_BUSY');
    denied(()=>play(b,'accept',{warId:id}),'TEAM_WAR_ACCEPT');
    denied(()=>play(a,'settle',{warId:id}),'TEAM_MARCH_FORMAT');
    enter(a,id);denied(()=>ready(a,id),'TEAM_MARCH_EMPTY');enter(b,id);
    ready(b,id);assert.deepEqual(read(a).war.ready,[false,true]);
    const done=ready(a,id).combat;
    assert.equal(done.war.status,'completed');assert.equal(done.declared,1);
    assert.equal(done.march.declared,i);assert.equal(done.horns,23-i);
    assert.ok(done.war.report.events.some(e=>e.type==='attack'));
    assert.equal(read(b).war.outcome.receiptId,done.war.outcome.receiptId);
  }
  assert.equal(count(settlement),3);assert.equal(count('team_combat_contributions'),6);
  assert.equal(game.teamBattleRecord(read(a).team.id).wins+game.teamBattleRecord(blue).wins,3);
  denied(()=>play(a,'declare',{rivalTeamId:blue}),'TEAM_WAR_DAILY');
});

test('堂战三月版 · 四名真实成员，改阵作废原确认，报名与交手分别核贡献，换进程或掉回复不重发',t=>{
  const {x,a,b,c,d,game,connect,start,enter,ready,read,send,body,play,ctx,count}=marchFixture(t);
  const id=start();enter(c,id);enter(d,id);ready(a,id);
  denied(()=>ready(a,id),'TEAM_MARCH_READY');
  const stale=body(b,'readyMarch',{warId:id,confirmed:true});
  enter(a,id);denied(()=>send(b,stale),'TEAM_COMBAT_REVISION');
  assert.deepEqual(read(a).war.ready,[false,false]);
  enter(b,id);ready(b,id);play(a,'out',{warId:id,target:a});enter(a,id);
  assert.deepEqual(read(a).war.ready,[false,false]);
  assert.ok(game.isTeamCombatBusy(a));assert.ok(game.isTeamCombatBusy(c));
  x.live.set(c,null);assert.equal(connect().getTeamCombat(c).combat.war.rosters[0].length,2);
  ready(b,id);const end=body(a,'readyMarch',{warId:id,confirmed:true});
  const reply=send(a,end),retry=connect().teamCombatAction(a,end,ctx(a));
  assert.deepEqual(reply.operation,retry.operation);assert.ok(retry.replayed);
  assert.equal(count(settlement),1);assert.equal(count('team_combat_locks'),0);
  const active=new Set(reply.combat.war.report.events.filter(e=>e.damage>0).flatMap(e=>[e.account,e.target]));
  for(const guy of [a,b,c,d])assert.equal(!!read(guy).war.myContribution,active.has(guy));
  assert.equal(count('team_combat_contributions'),active.size);assert.equal(game.sweepTeamCombat().settledWarIds.length,0);
});

test('堂战三月版 · 单边停到 20 分钟零转账，双方名单齐时在截止时刻交手，迟到不追加',t=>{
  const {a,b,x,game,start,enter,totals,read,count}=marchFixture(t);
  for(const who of [a,b])x.act(who,'donate',{amount:7800});
  const id=start();enter(a,id);x.advance(LIMIT-1);
  assert.equal(read(a).war.status,'registration');x.advance(1);
  assert.deepEqual(game.sweepTeamCombat().settledWarIds,[id]);
  assert.deepEqual(totals(),[78,78]);assert.equal(read(b).war.outcome.reason,'empty-roster');
  assert.equal(read(b).war.outcome.gold,0);assert.equal(read(a).horns,23);
  assert.equal(count('team_combat_contributions'),0);
  assert.equal(game.teamBattleRecord(read(a).team.id).draws,0);
  const next=start(),deadline=x.now()+LIMIT;enter(a,next);enter(b,next);x.advance(LIMIT+4000);
  const report=read(a).war;assert.equal(report.endedAt,deadline);
  assert.equal(report.outcome.gold,8);assert.deepEqual(totals().sort((a,b)=>a-b),[70,86]);
  denied(()=>enter(a,next),'TEAM_WAR_FINISHED');
  assert.equal(count(settlement),2);assert.equal(count('team_combat_contributions'),2);
});

test('堂战三月版 · 单场四万只是上限，两边金库守恒，余额过满和原战书都遵循各自边界',t=>{
  const {a,b,red,blue,setGrowth,read,play,totals,start,enter,ready}=marchFixture(t);
  for(const [gold,expected] of [[0,0],[1,1],[200,20],[400001,40000],[999999997,3]]){
    setGrowth(red,{gold});setGrowth(blue,{gold});
    const id=start();enter(a,id);enter(b,id);ready(b,id);ready(a,id);
    assert.equal(read(a).war.outcome.gold,expected);
    assert.deepEqual(totals().sort((a,b)=>a-b),[gold-expected,gold+expected]);
  }
  for(const id of [red,blue])setGrowth(id,{gold:700000});
  const old=play(a,'declare',{rivalTeamId:blue}).operation.effect.warId;
  play(b,'accept',{warId:old});enter(a,old);enter(b,old);play(a,'settle',{warId:old});
  assert.equal(read(a).war.outcome.gold,400);
});

test('堂战三月版 · 同日九败能开，十败阻断正反方向和旧战书，跨日保护解除',t=>{
  const {a,b,x,red,blue,setHall,start,enter,ready,read,launch,send,play}=marchFixture(t);
  x.setTime(Date.UTC(2026,9,20,15,59,59,999));
  setHall(red,{losses:9});setHall(blue,{losses:9});
  const id=start();enter(a,id);enter(b,id);ready(a,id);ready(b,id);
  assert.deepEqual([read(a).losses,read(b).losses].sort((a,b)=>a-b),[9,10]);
  denied(()=>send(a,launch()),'TEAM_WAR_PROTECTED');
  denied(()=>send(b,launch(b,red)),'TEAM_WAR_PROTECTED');
  denied(()=>play(a,'declare',{rivalTeamId:blue}),'TEAM_WAR_PROTECTED');
  x.advance(1);assert.equal(read(a).losses+read(b).losses,0);
  assert.equal(read(a).march.declared,0);
  assert.equal(send(b,launch(b,red)).combat.war.status,'registration');
});

test('堂战三月版 · 跨北京时间零点时按截止日计损失，旧跨日战书退款互不混淆',t=>{
  const {a,b,x,read,start,enter,blue,game,play}=marchFixture(t);
  x.setTime(Date.UTC(2026,9,20,15,39,59,999));
  const id=start();enter(a,id);enter(b,id);x.advance(LIMIT+1);
  assert.equal(read(a).war.endedAt,x.now()-1);
  assert.equal(read(a).losses+read(b).losses,0);
  assert.equal(read(a).war.myContribution.day,'2026-10-20');
  assert.equal(read(a).day,'2026-10-21');assert.equal(read(a).march.declared,0);
  play(a,'declare',{rivalTeamId:blue});
  assert.equal(read(a).declared,1);x.advance(4*H);
  game.sweepTeamCombat();assert.equal(read(a).declared,0);
  assert.equal(read(a).war.status,'expired');assert.equal(read(a).horns,24);
  const next=start();enter(a,next);enter(b,next);
  x.advance(LIMIT);assert.equal(read(b).war.myContribution.day,'2026-10-21');
});

test('堂战三月版 · 成员离堂后同刻再入不能冒用旧阵，解散堂不转账、不退作废的连战号角',t=>{
  const {a,b,c,d,x,red,read,start,enter,ready,play,count}=marchFixture(t);
  const id=start();enter(c,id);enter(b,id);ready(a,id);
  x.store.teamAction(c,{action:'leave'});x.join(c,red,a);x.residence(c,red);
  const roster=read(a).war;
  assert.deepEqual(roster.ready,[false,false]);assert.equal(roster.rosters[0].length,0);
  denied(()=>ready(b,id),'TEAM_MARCH_EMPTY');
  assert.equal(count('team_combat_locks'),1);enter(c,id);
  x.store.teamAction(d,{action:'leave'});
  x.store.teamAction(b,{action:'buyDisbandToken'});x.store.teamAction(b,{action:'disband',confirmed:true});
  const closed=read(a);
  assert.equal(closed.war.status,'expired');assert.equal(closed.war.outcome.reason,'hall-closed');
  assert.equal(closed.war.outcome.gold,0);assert.equal(closed.horns,23);
  assert.equal(count('team_combat_locks'),0);assert.equal(count('team_combat_contributions'),0);
  denied(()=>play(c,'settle',{warId:id}),'TEAM_WAR_FINISHED');
});

test('堂战三月版 · 免战按本人虚拟盒晶扣 50，拒绝旧报价和余额不足，不动随身与他人钱包',t=>{
  const {a,b,c,x,protect,send,wallet,exchange,read,count}=marchFixture(t);
  assert.equal(read(c).march.wallet,null);denied(()=>send(c,protect(c)),'TEAM_MARCH_OWNER');
  denied(()=>send(a,protect(a)),'TEAM_MARCH_FUNDS');
  exchange(a,49);const before=protect(a);denied(()=>send(a,before),'TEAM_MARCH_FUNDS');
  exchange(a,1);denied(()=>send(a,before),'TEAM_MARCH_QUOTE');
  const q=protect(a);
  for(const patch of [{price:0},{currency:'coins'},{walletRevision:'2'}])
    denied(()=>send(a,{...q,...patch}),'TEAM_MARCH_QUOTE');
  denied(()=>send(a,{...q,confirmed:false}),'TEAM_MARCH_CONFIRM');
  denied(()=>send(a,{...q,owner:b}),'TEAM_COMBAT_FIELDS');
  const p=x.profile(a),other=x.profile(b),r=send(a,q);
  assert.equal(r.combat.truceUntil,x.now()+DAY);assert.equal(r.operation.effect.price,50);
  assert.equal(r.operation.effect.balanceBefore,50);assert.equal(r.operation.effect.balanceAfter,0);
  assert.equal(r.combat.march.wallet.revision,q.walletRevision+1);assert.equal(wallet(a).balance,0);
  assert.deepEqual(x.profile(a),p);assert.deepEqual(x.profile(b),other);assert.equal(wallet(b).balance,0);
  assert.equal(wallet(a).mallPoints,0);assert.equal(count(purchases),1);
});

test('堂战三月版 · 免战写入失败整笔回滚，相同原单断线恢复不再扣，旧免战和新免战不能叠加',t=>{
  const {a,b,x,read,protect,send,play,launch,exchange,wallet,connect,ctx,red,blue,count}=marchFixture(t);
  exchange(a,70);const order=protect(a),stamp=x.now()+DAY;
  x.db.exec("CREATE TRIGGER test_stop BEFORE INSERT ON team_combat_actions BEGIN SELECT RAISE(ABORT,'fail action'); END");
  assert.throws(()=>send(a,order),/fail action/);x.db.exec('DROP TRIGGER test_stop');
  assert.equal(wallet(a).balance,70);assert.equal(read(a).truceUntil,0);assert.equal(count(purchases),0);
  denied(()=>send(a,order,{...ctx(a),draining:true}),'DEPLOYMENT_DRAIN');
  const result=send(a,order);
  assert.equal(result.combat.truceUntil,stamp);assert.equal(wallet(a).balance,20);
  denied(()=>play(a,'truce'),'TEAM_WAR_TRUCE');
  denied(()=>send(a,protect(a)),'TEAM_WAR_TRUCE');
  denied(()=>send(b,launch(b,red)),'TEAM_WAR_PROTECTED');
  denied(()=>play(a,'declare',{rivalTeamId:blue}),'TEAM_WAR_PROTECTED');
  x.advance(DAY-1);denied(()=>send(a,launch()),'TEAM_WAR_PROTECTED');
  const prior=connect().teamCombatAction(a,order,{...ctx(a),draining:true});
  assert.ok(prior.replayed);assert.deepEqual(prior.operation,result.operation);assert.equal(wallet(a).balance,20);
  x.advance(1);const old=play(b,'truce');assert.equal(old.operation.effect.coins,-5000);
  denied(()=>send(b,protect(b)),'TEAM_WAR_TRUCE');denied(()=>send(a,launch()),'TEAM_WAR_PROTECTED');
  assert.equal(count(purchases),1);x.advance(DAY);
  send(a,launch());denied(()=>send(b,protect(b)),'TEAM_WAR_BUSY');
});

test('堂战三月版 · 对战与钱包各自的原单都不能套用其他操作，两次扣款确认只接受首次',t=>{
  const {a,b,x,wallet,protect,exchange,send,count,play,read,launch}=marchFixture(t);
  const saved=exchange(a,100).receipt;
  denied(()=>send(a,{...protect(a),requestId:saved.requestId}),'BOX_CRYSTAL_REQUEST_REUSED');
  const q=protect(a);send(a,q);
  denied(()=>send(a,{...q,requestId:randomUUID()}),'TEAM_COMBAT_REVISION');
  assert.equal(count(purchases),1);assert.equal(wallet(a).balance,50);
  x.advance(DAY);const now=send(a,launch());
  assert.equal(now.combat.horns,23);assert.ok(send(a,q).replayed);
  assert.equal(read(a).war.id,now.combat.war.id);assert.equal(wallet(a).balance,50);
  denied(()=>play(b,'truce'),'TEAM_WAR_BUSY');
});

test('堂战三月版 · 漏记一张入账单必须整场回滚，保留报名后重试原单',t=>{
 const {a,b,x,read,start,enter,ready,send,body,totals,count}=marchFixture(t);
 for(const account of [a,b])x.act(account,'donate',{amount:10000});
 const id=start();enter(a,id);enter(b,id);ready(a,id);
 const order=body(b,'readyMarch',{warId:id,confirmed:true});
 for(const table of ['team_growth_state','team_combat_war_settlements','team_combat_actions']){
  x.db.exec('CREATE TRIGGER test_missing BEFORE INSERT ON '+table+' BEGIN SELECT RAISE(IGNORE); END');
  denied(()=>send(b,order),'TEAM_COMBAT_SAVE');x.db.exec('DROP TRIGGER test_missing');
  assert.deepEqual(totals(),[100,100]);assert.equal(read(a).war.status,'registration');
  assert.deepEqual(read(a).war.ready,[true,false]);assert.equal(count(settlement),0);
  assert.equal(count('team_combat_contributions'),0);assert.equal(count('team_combat_locks'),2);
 }
 const r=send(b,order);assert.equal(r.combat.war.status,'completed');assert.equal(count(settlement),1);
 assert.deepEqual(totals().sort((a,b)=>a-b),[90,110]);
});

test('堂战三月版 · 账本保存了扣款但堂记录写入失效也必须回滚',t=>{
 const {a,x,read,protect,send,wallet,exchange,count}=marchFixture(t);
 exchange(a,80);const q=protect(a);
 x.db.exec('CREATE TRIGGER test_missing BEFORE INSERT ON team_combat_halls BEGIN SELECT RAISE(IGNORE); END');
 denied(()=>send(a,q),'TEAM_COMBAT_SAVE');x.db.exec('DROP TRIGGER test_missing');
 assert.equal(wallet(a).balance,80);assert.equal(read(a).truceUntil,0);assert.equal(count(purchases),0);
 assert.equal(send(a,q).operation.effect.balanceAfter,30);assert.equal(count(purchases),1);
});
