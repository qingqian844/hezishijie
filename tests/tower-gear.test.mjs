import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kuntaFixture} from './helpers/kunta-fixture.mjs';
import {awardTowerGear,towerMasks,towerWeapons} from '../server/tower-gear.mjs';
import {maskProgress} from '../server/kunta-medals.mjs';
import {TOWER_TARGETS} from '../server/tower-catalog.mjs';

const day=86400000;
function prepared(t){
 const x=kuntaFixture(t),a=x.user();x.enroll(a);
 const me=()=>x.world.getKunta(a).kunta;
 x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',13875,'$.secretOrders',1800,'$.towerMisses',json(?)) WHERE account=?")
  .run(JSON.stringify(Object.fromEntries([...towerWeapons,...towerMasks].map(w=>[w.itemId,2]))),a);
 const start=targetId=>x.act(a,{action:'startTower',targetId,expectedRevision:me().revision}).kunta.tower;
 const step=(b,move='attack')=>{
  x.advance(401);
  const body={action:'towerTurn',turn:b.turn,targetId:b.target.targetId,battleId:b.id,requestId:x.id(),move};
  const send=()=>x.world.kuntaAction(a,body);
  return {send,get next(){return send().kunta.tower;}};
 };
 function finish(b,move){
  let last;
  while(b.status==='active'){last=step(b,move);b=last.next;}
  return {b,replay:last.send};
 }
 return {x,a,me,start,step,finish};
}

test('keeper directory supplies nine distinct original names and only local permanent equipment IDs',()=>{
 const names='绵羊枕头 哎呦狼牙棒 朵朵梨花枪 闪电柳叶刀 力量之刃 印水二胡 叮当铃鼓 咚咚腰鼓 女巫天琴'.split(' ');
 assert.deepEqual(towerWeapons.map(w=>w.name),names);
 assert.equal(new Set(towerWeapons.map(w=>w.itemId)).size,9);
 for(const row of TOWER_TARGETS){
  if(row.targetId!==999+5*row.floor){assert.equal(row.treasure,undefined);continue;}
  const w=towerWeapons[row.floor-1];assert.equal(row.treasure,w);
  assert.equal(w.originalItemId,null);assert.equal(w.type,'weapon');assert.match(w.itemId,/^tower:/);
  const svg=readFileSync(new URL('../public/legacy/canvas/yinwei/assets/kunta-equipment-v1/'+w.artKey+'.svg',import.meta.url),'utf8');
  assert.match(svg,/viewBox="0 0 80 80"/);assert.doesNotMatch(svg,/script|data:|<image\b/);
 }
});
test('collection odds, pity counter, ownership and old snapshots never depend on client input',()=>{
 const oldTarget=i=>({targetId:TOWER_TARGETS[i].targetId,treasure:TOWER_TARGETS[i].treasure});
 const state={},owned=[],b={target:oldTarget(4),floor:1,status:'won',qualified:true};
 let rolls=0;
 const give=id=>{owned.push({item_id:id});return {...towerWeapons.find(row=>row.itemId===id),instanceId:'unique'};};
 const draw=(patch={},prize='awarded',result=1)=>{
  const g={prize,itemsGranted:[]};
  awardTowerGear(state,owned,{...b,...patch},g,give,k=>{assert.equal(k,3);rolls++;return result;});
  return g;
 };
 for(const skip of [{qualified:false},{status:'lost'},{target:{targetId:1004}}])assert.equal(draw(skip).treasure,undefined);
 assert.equal(draw({},'daily-claimed').treasure,undefined);
 assert.equal(rolls,0);assert.equal(draw().treasure,'miss');
 assert.equal(draw().treasure,'miss');assert.equal(state.towerMisses['tower:pillow'],2);
 assert.equal(draw().treasure,'won');assert.equal(rolls,2);
 assert.deepEqual(state.towerMisses,{});assert.equal(draw().treasure,'owned');assert.equal(rolls,2);
 assert.equal(draw({floor:2,target:oldTarget(9)},'awarded',0).treasure,'won');
 assert.equal(rolls,3);assert.equal(owned.length,2);
});
test('nine consecutive wins grant each keeper item once, never auto-equip it or leak a private instance',t=>{
 const {x,a,me,start,finish}=prepared(t);
 const owned=[];
 for(const [i,w] of towerWeapons.entries()){
  x.scene(a,'tower'+(i+1)+'F');
  const {b,replay}=finish(start(1004+5*i));
  assert.equal(b.status,'won');assert.equal(b.receipt.treasure,'won');assert.equal(b.growth.treasure,'won');
  const [reward]=b.receipt.itemsGranted;assert.equal(reward.itemId,w.itemId);assert.equal(reward.name,w.name);
  assert.deepEqual(b.growth.itemsGranted,b.receipt.itemsGranted);owned.push(reward.instanceId);
  assert.equal(b.receipt.towerMask,'won');
  const medals=maskProgress(x.db,a);
  assert.equal(medals.size,i+1);assert.ok(medals.has('mask-tower-'+(i+1)));
  assert.equal(b.receipt.itemsGranted.length,2);
  assert.equal(b.receipt.itemsGranted[1].itemId,towerMasks[i].itemId);
  const item=me().bag.find(r=>r.instanceId===reward.instanceId);assert.equal(item.equippedSlot,null);
  const ledger=x.db.prepare('SELECT acquired_receipt_id AS source FROM kunta_items WHERE account=? AND instance_id=?').get(a,reward.instanceId);
  assert.equal(ledger.source,b.receipt.id);
  assert.equal(replay().replayed,true);assert.equal(me().bag.length,2+(i+1)*2);
 }
 assert.equal(new Set(owned).size,9);assert.equal(me().towerProgress.complete,true);
 x.reopen();assert.deepEqual(me().towerMisses,{});assert.equal(me().loadout.weapon.itemId,'local:wood');
 const {b}=finish(start(1044));assert.equal(b.receipt.prize,'daily-claimed');
 assert.equal(b.receipt.treasure,undefined);assert.deepEqual(b.receipt.itemsGranted,[]);
 x.advance(day);const next=finish(start(1044)).b;
 assert.equal(next.receipt.treasure,'owned');assert.deepEqual(next.receipt.itemsGranted,[]);assert.equal(next.receipt.towerMask,'owned');assert.equal(me().bag.length,20);
 const initial=me(),w=towerWeapons[8];
 const result=x.act(a,{action:'equip',instanceId:owned[8],slot:'weapon',expectedRevision:initial.revision}).kunta;
 for(const key of ['stamina','strength','agility'])assert.equal(result[key],initial[key]+w.bonuses[key]);
 const pub=x.world.getPublicKunta(a);
 assert.equal(pub.loadout.weapon.itemId,w.itemId);assert.equal(pub.loadout.weapon.instanceId,undefined);
 assert.equal(pub.towerMisses,undefined);assert.equal(pub.towerProgress,undefined);assert.equal(pub.bag,undefined);
 assert.equal(start(1044).combat.attackDamage,result.combat.attackDamage);
});
test('abandon and a defense-only win leave odds intact; failed effect storage rolls back the final hit and the new weapon',t=>{
 const {x,a,me,start,step,finish}=prepared(t);
 x.scene(a,'tower1F');
 const first=start(1004);x.act(a,{action:'abandonTower',battleId:first.id,targetId:1004});
 const defend=finish(start(1004),'defend').b;assert.equal(defend.qualified,false);
 assert.equal(me().towerMisses['tower:pillow'],2);assert.equal(me().bag.length,2);
 let b=start(1004);
 while(b.enemyHp>b.combat.attackDamage)b=step(b).next;
 const last=step(b),prior=me();
 x.db.exec("CREATE TRIGGER stop_keeper_ledger BEFORE INSERT ON kunta_events WHEN NEW.source_kind='tower' BEGIN SELECT RAISE(ABORT,'keeper rollback'); END");
 assert.throws(last.send,/keeper rollback/);assert.deepEqual(me(),prior);
 x.db.exec('DROP TRIGGER stop_keeper_ledger');
 assert.equal(last.next.receipt.treasure,'won');assert.equal(me().bag.length,4);
 assert.equal(last.send().replayed,true);assert.equal(me().bag.length,4);
});

test('九层面具与武器分别计次，旧战斗没有面具奖励，面具不能跨层发放',()=>{
 assert.deepEqual(towerMasks.map(m=>[m.name,m.levelReq,m.attribute]),[['护目金刚面具',10,'木'],['钢甲螺蛳面具',20,'水'],
  ['炽焰罗刹面具',25,'火'],['大眼呆熊面具',28,'土'],['黄金鹰眼面具',31,'金'],
  ['百变小丑面具',31,'水'],['利刃将军面具',31,'土'],['黑龙骑士面具',31,'火'],['白面赤狐面具',31,'木']]);
 assert.equal(new Set(towerMasks.map(m=>m.itemId)).size,9);
 assert.ok(towerMasks.slice(5).every(m=>m.provenance==='guide-179530-mask-local-stats'));
 assert.ok(towerMasks.slice(2,5).every(m=>m.provenance==='guide-528968-mask-local-stats'));
 for(const t of TOWER_TARGETS)assert.equal(t.towerMask,t.targetId===999+t.floor*5?towerMasks[t.floor-1]:undefined);
 for(const m of towerMasks){
  assert.equal(m.originalItemId,null);
  const svg=readFileSync(new URL('../public/legacy/canvas/yinwei/assets/kunta-equipment-v1/'+m.artKey+'.svg',import.meta.url),'utf8');
  assert.match(svg,/viewBox="0 0 170 176"/);assert.doesNotMatch(svg,/script|data:|<image\b/);
 }
 const target=TOWER_TARGETS[4],b={target,floor:1,status:'won',qualified:true};
 const state={},owned=[],give=itemId=>{
  owned.push({item_id:itemId});return {itemId,instanceId:'test-'+itemId,name:[...towerWeapons,...towerMasks].find(v=>v.itemId===itemId).name};
 };
 const draw=(terms,...rolls)=>{
  const g={prize:'awarded',itemsGranted:[]};
  awardTowerGear(state,owned,{...b,target:terms},g,give,n=>{assert.equal(n,3);assert.ok(rolls.length);return rolls.shift();});
  assert.deepEqual(rolls,[]);return g;
 };
 const first=draw(target,1,0);
 assert.equal(first.treasure,'miss');assert.equal(first.towerMask,'won');
 assert.deepEqual(first.itemsGranted.map(m=>m.itemId),[towerMasks[0].itemId]);
 assert.deepEqual(state.towerMisses,{'tower:pillow':1});
 const old=draw({...target,towerMask:undefined},2);
 assert.equal(old.towerMask,undefined);assert.equal(old.treasure,'miss');
 const next=draw(target);
 assert.equal(next.treasure,'won');assert.equal(next.towerMask,'owned');
 assert.deepEqual(state.towerMisses,{});assert.equal(draw(target).itemsGranted.length,0);
 assert.throws(()=>draw({...target,towerMask:towerMasks[1]}),/Invalid keeper treasure/);
});
test('低级可领不可戴，升至五种佩戴等级立即可戴，属性随装备切换，战斗保留开战面具',t=>{
 const {x,a,me,start,finish}=prepared(t);
 const xp=n=>x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',?) WHERE account=?").run(n,a);
 const wear=instanceId=>x.act(a,{action:'equip',slot:'mask',instanceId,expectedRevision:me().revision}).kunta;
 const ids=[],base=me().stats.bonus;
 for(const [i,m] of towerMasks.entries()){
  x.scene(a,'tower'+(i+1)+'F');
  const {b,replay}=finish(start(1004+i*5));
  const [,grant]=b.receipt.itemsGranted;
  ids.push(grant.instanceId);
  assert.equal(grant.itemId,m.itemId);assert.equal(b.receipt.towerMask,'won');assert.equal(replay().replayed,true);
  const item=me().bag.find(v=>v.itemId===grant.itemId);
  assert.equal(item.equippedSlot,null);assert.equal(item.levelReq,m.levelReq);
  const source=x.db.prepare('SELECT acquired_receipt_id AS id FROM kunta_items WHERE instance_id=?').get(item.instanceId);
  assert.equal(source.id,b.receiptId);
 }
 for(const [i,id] of ids.entries()){
  const m=towerMasks[i],gate=[1800,6175,9300,11475,13875,13875,13875,13875,13875][i];
  // The last five masks all unlock at the local cap. Remove a previous
  // Lv31 mask before moving this fixture below the cap to test the gate.
  if(i>4)x.act(a,{action:'unequip',slot:'mask',expectedRevision:me().revision});
  xp(gate-1);const before=me();
  assert.equal(before.level,m.levelReq-1);assert.throws(()=>wear(id),{code:'KUNTA_ITEM_LEVEL'});
  assert.deepEqual(me(),before);xp(gate);
  const k=wear(id);
  assert.equal(k.attribute,m.attribute);assert.equal(k.level,m.levelReq);
  for(const key of Object.keys(base))assert.equal(k.stats.bonus[key],base[key]+m.bonuses[key]);
  x.reopen();
  const pub=x.world.getPublicKunta(a);assert.equal(pub.attribute,m.attribute);
  assert.equal(pub.loadout.mask.itemId,m.itemId);assert.equal(pub.loadout.mask.instanceId,undefined);
  assert.equal(me().loadout.mask.instanceId,id);
 }
 x.scene(a,'tower2F');
 const b=start(1009);assert.equal(b.combat.equipment.mask.attribute,'木');
 assert.equal(finish(b).b.receipt.towerMask,undefined);
 const off=x.act(a,{action:'unequip',slot:'mask',expectedRevision:me().revision}).kunta;
 assert.equal(off.attribute,'普通');assert.equal(off.tower.combat.equipment.mask.attribute,'木');
 assert.deepEqual(off.stats.bonus,base);
});
test('二件同获时第二件入袋失败会一并撤销武器、计数和本轮结算',t=>{
 const {x,a,me,start,step}=prepared(t);x.scene(a,'tower1F');
 let b=start(1004);
 while(b.enemyHp>b.combat.attackDamage)b=step(b).next;
 const last=step(b),initial=me();
 x.db.exec("CREATE TRIGGER hold_mask BEFORE INSERT ON kunta_items WHEN NEW.item_id='mask:tower-goggles' BEGIN SELECT RAISE(ABORT,'stop mask'); END");
 assert.throws(last.send,/stop mask/);assert.deepEqual(me(),initial);
 x.db.exec('DROP TRIGGER hold_mask');
 const result=last.next;
 assert.deepEqual(result.receipt.itemsGranted.map(v=>v.itemId),['tower:pillow','mask:tower-goggles']);
 assert.equal(last.send().replayed,true);assert.equal(me().bag.length,4);
});


test('三至九层沿用开战快照，旧存档不补发面具，隔天换新战斗后才结算',t=>{
 const {x,a,me,start,finish}=prepared(t);
 for(let floor=1;floor<=9;floor++){
  x.scene(a,'tower'+floor+'F');
  const id=999+5*floor,b=start(id);
  if(floor<=2){finish(b);continue;}
  const m=towerMasks[floor-1],w=towerWeapons[floor-1];
  assert.equal(b.target.towerMask.itemId,m.itemId);
  const copy=x.db.prepare("UPDATE kunta_tower_battles SET data=json_remove(data,'$.target.towerMask') WHERE account=? AND id=?");
  assert.equal(copy.run(a,b.id).changes,1);x.reopen();
  const old=me().tower;assert.equal(old.target.towerMask,undefined);
  const {b:done,replay}=finish(old);
  assert.deepEqual(done.receipt.itemsGranted.map(v=>v.itemId),[w.itemId]);assert.equal(done.receipt.towerMask,undefined);
  assert.equal(replay().replayed,true);assert.equal(me().towerMisses[m.itemId],2);
  assert.equal(finish(start(id)).b.receipt.prize,'daily-claimed');
  assert.equal(me().bag.some(item=>item.itemId===m.itemId),false);
  x.advance(day);
  const next=finish(start(id)).b.receipt;
  assert.equal(next.treasure,'owned');assert.equal(next.towerMask,'won');
  assert.deepEqual(next.itemsGranted.map(v=>v.itemId),[m.itemId]);
  assert.equal(me().towerMisses[m.itemId],undefined);
 }
});

test('夏日惊喜 · 活动时段按每只塔怪当天首胜计数，三次可跨天，满级不再涨经验也能获得',t=>{
 const {x,a,me,start,finish}=prepared(t);x.scene(a,'tower1F');
 const key='relic:61020023',cases=()=>me().bag.filter(row=>row.itemId===key);
 const begin=Date.parse('2012-08-10T05:00:00Z');x.advance(begin-x.now()-1000);
 assert.deepEqual(me().summerCase,{wins:0,goal:3,owned:false});
 const early=start(1000);assert.equal(early.summer?.caseStart,undefined);
 x.advance(1002);assert.equal(finish(early).b.receipt.summerCase,undefined);
 assert.equal(finish(start(1000)).b.receipt.prize,'daily-claimed');
 assert.equal(me().summerCase.wins,0);
 const one=finish(start(1001)).b;
 assert.deepEqual(one.growth.summerCase,{before:0,after:1});assert.deepEqual(one.receipt.summerCase,one.growth.summerCase);
 assert.equal(one.growth.xpAdded,0);
 assert.equal(finish(start(1001)).b.receipt.summerCase,undefined);
 x.advance(begin+4*3600000-x.now()-1);
 const late=start(1002);assert.equal(late.summer.caseStart,1);x.advance(10);
 assert.deepEqual(finish(late).b.receipt.summerCase,{before:1,after:2});
 assert.equal(finish(start(1003)).b.receipt.summerCase,undefined);
 assert.equal(cases().length,0);x.reopen();
 x.advance(begin+day-x.now());assert.equal(me().summerCase.wins,2);
 const {b,replay}=finish(start(1004));
 assert.deepEqual(b.receipt.summerCase,{before:2,after:3});
 assert.deepEqual(b.receipt.itemsGranted.map(item=>item.itemId),['tower:pillow','mask:tower-goggles',key]);
 assert.deepEqual(b.growth.itemsGranted,b.receipt.itemsGranted);
 assert.equal(b.receipt.itemsGranted.at(-1).instanceId,cases()[0].instanceId);
 assert.deepEqual(me().summerCase,{wins:3,goal:3,owned:true});assert.equal(cases()[0].equippedSlot,null);
 assert.equal(replay().replayed,true);x.reopen();assert.deepEqual(me().tower.receipt,b.receipt);
 const after=finish(start(1000)).b;assert.equal(after.summer.caseStart,undefined);assert.equal(after.receipt.summerCase,undefined);
 assert.equal(cases().length,1);assert.equal(me().summerCase.wins,3);
});

test('夏日惊喜 · 退场、旧战斗和仅防守不推进，第三次发放失败会回滚整场胜利',t=>{
 const {x,a,me,start,step,finish}=prepared(t);x.scene(a,'tower1F');
 x.advance(Date.parse('2012-08-11T06:00:00Z')-x.now());
 const empty=start(1000);
 x.act(a,{action:'abandonTower',battleId:empty.id,targetId:1000});
 assert.equal(me().summerCase.wins,0);
 const old=start(1001);
 x.db.prepare("UPDATE kunta_tower_battles SET data=json_remove(data,'$.summer.caseStart') WHERE id=?").run(old.id);
 assert.equal(finish(old).b.receipt.summerCase,undefined);assert.equal(me().summerCase.wins,0);
 assert.equal(finish(start(1000),'defend').b.receipt.prize,'needs-attack');
 finish(start(1000));finish(start(1002));assert.equal(me().summerCase.wins,2);
 let b=start(1003);
 while(b.enemyHp>b.combat.attackDamage)b=step(b).next;
 const last=step(b),prior=me(),coins=x.world.getProfile(a).coins;
 x.db.exec("CREATE TRIGGER no_case BEFORE INSERT ON kunta_items WHEN NEW.item_id='relic:61020023' BEGIN SELECT RAISE(ABORT,'no case');END");
 assert.throws(last.send,/no case/);assert.deepEqual(me().tower,prior.tower);
 assert.equal(x.world.getProfile(a).coins,coins);assert.deepEqual(me().summerCase,prior.summerCase);
 x.db.exec('DROP TRIGGER no_case');
 assert.equal(last.next.receipt.summerCase.after,3);assert.equal(me().summerCase.owned,true);
});

test('夏日惊喜 · 已合成的旧档不再计次或发第二只，不改变佩戴位置',t=>{
 const {x,a,me,start,finish}=prepared(t);x.scene(a,'tower1F');
 x.db.prepare('INSERT INTO kunta_items VALUES(?,?,?,?)').run(a,x.id(),'relic:61020023','earlier-recipe');
 x.advance(Date.parse('2012-08-12T05:33:00Z')-x.now());
 for(const id of [1000,1001,1002])assert.equal(finish(start(id)).b.receipt.summerCase,undefined);
 assert.deepEqual(me().summerCase,{wins:0,goal:3,owned:true});
 assert.equal(me().bag.filter(item=>item.itemId==='relic:61020023').length,1);
 assert.equal(me().loadout.talisman.itemId,'local:training-seal');
});
