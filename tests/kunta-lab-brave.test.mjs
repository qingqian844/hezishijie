import test from 'node:test';
import assert from 'node:assert/strict';
import {labGame} from './helpers/lab-brave.mjs';

const tally=k=>({xp:k.totalXp,energy:k.dojo.energy,orders:k.secretOrders,stock:k.relicStock,bag:k.bag,
 school:k.campus,explored:k.explored,wins:k.raids[5].wins,chest:k.raids[5].chest});
const stop=(fn,code)=>assert.throws(fn,code?{code}:e=>e?.status>=400&&e.status<500);
const swap=(g,instanceId)=>g.gear('equip',{instanceId});
const battle=(g,gate=1)=>g.call(g.brave(gate)).kunta.expedition;

test('实验楼勇者 · 只在操场全胜且前三场已结算后挑战，不能报数、跨楼或跳关',t=>{
 const a=labGame(t,{guards:3,stages:0});
 stop(()=>a.call(a.start()),'EXPEDITION_RAID_LOCKED');
 stop(()=>a.call(a.brave()),'LAB_BRAVE_TERMS');
 stop(()=>a.call(a.brave(1,{orders:0,energy:0})),'LAB_BRAVE_PROOF');
 assert.equal(a.prog(),undefined);
 const b=labGame(t,{stages:2});stop(()=>b.call(b.brave()),'LAB_BRAVE_PROOF');
 const g=labGame(t),before=g.k();
 for(const patch of [{braveHp:1},{braveHp:'64'},{braveHp:-1},{braveHp:64.5},{braveHp:0},{braveHp:null},
  {hp:1},{damage:900},{review:true},{won:true},{areaId:1},{areaId:3},{depth:1},{gate:0},
  {scene:'midao'},{server:20},{confirmed:false},{orders:25},{energy:15},{airMs:5000}])
  stop(()=>g.call(g.brave(1,patch)));
 stop(()=>g.call({...g.chest(),braveHp:64}));
 stop(()=>g.call(g.chest()),'EXPEDITION_RAID_INCOMPLETE');
 assert.deepEqual(g.k(),before);
 const {db,a:id}=g;
 db.prepare("DELETE FROM kunta_events WHERE account=? AND source_kind='expedition' AND source_id=?")
  .run(id,g.prog().wins[1].receiptId.slice(11));
 stop(()=>battle(g),'LAB_BRAVE_PROOF');
 assert.equal(g.count('labBrave'),0);
});

test('实验楼勇者 · 真实修炼符与坚韧入口计入两边的体力，攻击、护甲和旧目录不动',t=>{
 const g=labGame(t),original=g.spec().stages.at(-1),base=g.k(),seal=base.loadout.talisman.instanceId;
 const cmd=g.brave(2);
 assert.equal(cmd.braveHp,base.stamina+16);
 const bare=g.gear('unequip');
 assert.equal(base.stamina-bare.stamina,4);
 stop(()=>g.call(cmd),'KUNTA_REVISION');
 stop(()=>g.call({...cmd,expectedRevision:bare.revision}),'LAB_BRAVE_HEALTH');
 const b=battle(g,2);
 assert.equal(b.lab.hp,bare.stamina+16);
 assert.equal(b.ownedLoadout.talisman,null);
 assert.equal(b.playerHp,b.enemyHp);assert.equal(b.enemyHp,b.lab.hp);
 assert.deepEqual(b.target.combat,{...original.combat,maxHp:b.lab.hp});
 assert.equal(b.combat.attackDamage,base.combat.attackDamage);
 stop(()=>swap(g,seal));
 const first=g.call(g.turn(b)).kunta.expedition;
 assert.equal(first.playerHp,b.playerHp-b.target.combat.attackDamage);
 assert.equal(first.enemyHp,b.enemyHp-(b.combat.attackDamage-original.combat.guard));
 assert.notEqual(first.playerHp,first.enemyHp);
 g.leave(first);swap(g,seal);
 const retried=battle(g);
 assert.equal(retried.lab.hp,base.stamina);
 assert.equal(retried.combat.attackDamage,base.combat.attackDamage+2);
 assert.equal(retried.ownedLoadout.talisman.instanceId,seal);
 assert.deepEqual(retried.target.combat,{...original.combat,maxHp:base.stamina});
 g.leave(retried);assert.deepEqual(g.spec().stages.at(-1),original);
 const prior=g.call(g.start()).kunta.expedition;
 assert.equal(prior.lab,undefined);assert.equal(prior.enemyMaxHp,58);
});

test('实验楼勇者 · 胜利结算原第四场、原体验券、原礼包和同一枚勋章，丢单不二发',t=>{
 const g=labGame(t),before=g.k(),cmd=g.brave(),b=g.call(cmd).kunta.expedition;
 assert.equal(g.call(cmd).replayed,true);
 assert.equal(g.k().expedition.id,b.id);
 assert.equal(b.entry.orders,0);assert.equal(b.entry.energy,0);
 assert.equal(b.lab.review,false);assert.equal(g.mark().eligible,false);
 const {b:end,last}=g.finish(b),r=end.receipt;
 assert.equal(end.status,'won');assert.equal(r.xpAdded,30);assert.deepEqual(r.lab,b.lab);
 assert.deepEqual(r.raid,{depth:4,total:4,complete:true});
 assert.equal(g.call(last).replayed,true);
 assert.equal(g.count('labBrave'),1);assert.equal(g.prog().wins.length,4);
 assert.equal(g.k().totalXp,before.totalXp+30);assert.equal(g.k().dojo.energy,before.dojo.energy);
 assert.ok(r.tickets.quantity>0);assert.equal(g.k().secretOrders,0);
 assert.deepEqual(g.k().explored,before.explored);assert.equal(g.k().raids[1],undefined);
 assert.equal(g.prog().lab.receiptId,r.id);assert.equal(g.prog().chest,null);
 assert.equal(g.mark().lab,true);assert.equal(g.mark().count,0);assert.equal(g.mark().eligible,true);
 const school=()=>g.store.getAchievements(g.a,g.context).achievements.groups.find(r=>r.id==='school');
 assert.deepEqual(school().needs.map(n=>[n.id,n.eligible,n.count]),[['trial-area-1',false,0],['trial-area-5',true,0]]);
 assert.equal(school().needs[1].lab,true);assert.equal(school().ready,false);
 assert.equal(g.mark().owned,false);g.claim();assert.equal(g.mark().owned,true);
 assert.equal(school().needs[1].owned,true);assert.equal(school().ready,false);
 stop(g.claim);
 const box=g.chest(),one=g.call(box);
 assert.deepEqual(g.call(box).chest,one.chest);
 assert.equal(g.k().relicStock['64000008'],3);
 stop(()=>g.call(g.chest()),'EXPEDITION_RAID_TAKEN');
 stop(()=>g.call(g.brave()),'LAB_BRAVE_PROOF');
 assert.equal(g.count('raidChest'),1);
 assert.equal(g.p.profile().inventory.medals.filter(id=>id==='trial-area-5').length,1);
});

test('实验楼勇者 · 已通关旧档补挑战不消耗、不覆盖胜场、开箱状态、补给与体验券',t=>{
 for(const opened of [true,false]){
  const g=labGame(t,{stages:4});
  if(opened)g.call(g.chest());
  assert.equal(g.mark().eligible,false);
  g.db.prepare(`UPDATE kunta_state SET data=json_set(data,'$.cardStock',json('{"60000001":1}'),'$.activeCard','60000001') WHERE account=?`).run(g.a);
  const before=g.k();
  assert.equal(before.supplies.active.itemId,'60000001');
  stop(()=>g.call(g.start({depth:4})),'EXPEDITION_RAID_COMPLETE');
  const retry=battle(g);g.leave(retry);assert.equal(g.mark().eligible,false);
  const b=battle(g);assert.equal(b.lab.review,true);assert.equal(b.earnsTickets,undefined);
  assert.equal(b.card,undefined);assert.equal(b.dungeonSession,undefined);
  const {b:end,last}=g.finish(b);assert.equal(end.status,'won');
  assert.equal(end.receipt.xpAdded,0);assert.equal(end.receipt.tickets,undefined);
  assert.equal(end.receipt.raid,undefined);assert.equal(g.call(last).replayed,true);
  assert.deepEqual(tally(g.k()),tally(before));assert.deepEqual(g.k().supplies,before.supplies);
  assert.equal(g.mark().eligible,true);assert.equal(g.mark().count,0);
  assert.equal(g.count('raidChest'),+opened);assert.equal(g.count('labBrave'),1);
  if(!opened)g.call(g.chest());
  assert.equal(g.count('raidChest'),1);assert.equal(g.k().relicStock['64000008'],3);
  stop(()=>battle(g),'LAB_BRAVE_PROOF');
 }
});

test('实验楼勇者 · 本人同场续战不再扣款，换站、中断和落败保留原有三张胜单',t=>{
 const g=labGame(t),before=tally(g.k()),cmd=g.brave(),b=g.call(cmd).kunta.expedition;
 const who=g.actors.get(g.a);
 g.actors.delete(g.a);
 stop(()=>g.call(g.turn(b)),'EXPEDITION_PRESENCE');
 g.actors.set(g.a,{...who,account:'other'});
 stop(()=>g.call(g.turn(b)),'LAB_BRAVE_ROOM');
 g.actors.set(g.a,who);
 assert.deepEqual(g.k().expedition,b);
 const first=g.call(g.turn(b)).kunta.expedition;
 assert.equal(first.turn,1);assert.equal(g.k().expedition.id,b.id);
 assert.equal(g.call(cmd).replayed,true);assert.equal(g.k().expedition.turn,1);
 g.p.visit('boxSchool',20);assert.equal(g.k().expedition.status,'scope-left');
 stop(()=>g.call(cmd),'EXPEDITION_PRESENCE');
 assert.equal(g.k().expedition.lab.server,1);
 assert.equal(g.leave(battle(g)).status,'abandoned');
 const restored=battle(g);assert.equal(restored.lab.server,20);
 g.tick(1200000);assert.equal(g.k().expedition.status,'expired');
 const after=tally(g.k());assert.equal(after.orders,before.orders);
 assert.deepEqual(after.wins,before.wins);assert.deepEqual(after.stock,before.stock);
 const loss=g.finish(battle(g,2)).b;
 assert.equal(loss.status,'lost');assert.equal(loss.receipt.xpAdded,0);
 assert.equal(g.mark().eligible,false);assert.equal(g.count('labBrave'),0);
 const again=g.finish(battle(g)).b;
 assert.equal(again.status,'won');assert.equal(g.mark().eligible,true);
 assert.equal(g.prog().lab.server,20);
});

test('实验楼勇者 · 结算事务回滚和战报缺失不会产生凭空资格',t=>{
 const g=labGame(t);let b=battle(g);
 while(b.enemyHp>b.combat.attackDamage-b.target.combat.guard){
  g.tick(410);b=g.call(g.turn(b)).kunta.expedition;
 }
 const before=g.k(),cmd=g.turn(b);g.tick(410);
 g.db.exec("CREATE TRIGGER lab_abort BEFORE INSERT ON kunta_events WHEN NEW.source_kind='expedition' BEGIN SELECT RAISE(ABORT,'stop lab'); END;");
 assert.throws(()=>g.call(cmd),/stop lab/);
 g.db.exec('DROP TRIGGER lab_abort');
 assert.equal(g.count('labBrave'),0);assert.equal(g.mark().eligible,false);
 assert.deepEqual(g.k().expedition,before.expedition);assert.deepEqual(g.prog().wins,before.raids[5].wins);
 assert.equal(g.call(cmd).kunta.expedition.status,'won');
 assert.equal(g.mark().eligible,true);
 const row=g.prog().wins[2];
 g.db.prepare("DELETE FROM kunta_events WHERE account=? AND source_kind='expedition' AND source_id=?")
  .run(g.a,row.receiptId.slice(11));
 assert.equal(g.mark().eligible,false);stop(g.claim);
});

test('实验楼勇者 · 已领六关勋章者保留全部旧档，补胜只显示同一资格',t=>{
 const g=labGame(t);
 for(let depth=1;depth<=6;depth++){
  const b=g.act('startExpedition',{areaId:5,depth,gate:1,expectedRevision:g.k().revision}).expedition;
  assert.equal(g.finish(b).b.status,'won');
 }
 const old=g.k().explored;
 assert.equal(g.mark().count,6);assert.equal(g.mark().lab,undefined);g.claim();
 const b=g.finish(battle(g)).b;assert.equal(b.status,'won');
 assert.equal(g.mark().owned,true);assert.equal(g.mark().lab,true);assert.equal(g.mark().count,6);
 assert.deepEqual(g.k().explored,old);stop(g.claim);
 assert.equal(g.p.profile().inventory.medals.filter(id=>id==='trial-area-5').length,1);
});
