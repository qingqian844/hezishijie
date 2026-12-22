import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kuntaFixture} from './helpers/kunta-fixture.mjs';
import {awardTowerWeapon,towerWeapons} from '../server/tower-gear.mjs';
import {TOWER_TARGETS} from '../server/tower-catalog.mjs';

const day=86400000;
function prepared(t){
 const x=kuntaFixture(t),a=x.user();x.enroll(a);
 const me=()=>x.world.getKunta(a).kunta;
 x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',13875,'$.secretOrders',850,'$.towerMisses',json(?)) WHERE account=?")
  .run(JSON.stringify(Object.fromEntries(towerWeapons.map(w=>[w.itemId,2]))),a);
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
 const state={},owned=[],b={target:TOWER_TARGETS[4],floor:1,status:'won',qualified:true};
 let rolls=0;
 const give=id=>{owned.push({item_id:id});return {...towerWeapons.find(row=>row.itemId===id),instanceId:'unique'};};
 const draw=(patch={},prize='awarded',result=1)=>{
  const g={prize,itemsGranted:[]};
  awardTowerWeapon(state,owned,{...b,...patch},g,give,k=>{assert.equal(k,3);rolls++;return result;});
  return g;
 };
 for(const skip of [{qualified:false},{status:'lost'},{target:{targetId:1004}}])assert.equal(draw(skip).treasure,undefined);
 assert.equal(draw({},'daily-claimed').treasure,undefined);
 assert.equal(rolls,0);assert.equal(draw().treasure,'miss');
 assert.equal(draw().treasure,'miss');assert.equal(state.towerMisses['tower:pillow'],2);
 assert.equal(draw().treasure,'won');assert.equal(rolls,2);
 assert.deepEqual(state.towerMisses,{});assert.equal(draw().treasure,'owned');assert.equal(rolls,2);
 assert.equal(draw({floor:2,target:TOWER_TARGETS[9]},'awarded',0).treasure,'won');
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
  assert.deepEqual(b.growth.itemsGranted,[reward]);owned.push(reward.instanceId);
  const item=me().bag.find(r=>r.instanceId===reward.instanceId);assert.equal(item.equippedSlot,null);
  const ledger=x.db.prepare('SELECT acquired_receipt_id AS source FROM kunta_items WHERE account=? AND instance_id=?').get(a,reward.instanceId);
  assert.equal(ledger.source,b.receipt.id);
  assert.equal(replay().replayed,true);assert.equal(me().bag.length,i+3);
 }
 assert.equal(new Set(owned).size,9);assert.equal(me().towerProgress.complete,true);
 x.reopen();assert.deepEqual(me().towerMisses,{});assert.equal(me().loadout.weapon.itemId,'local:wood');
 const {b}=finish(start(1044));assert.equal(b.receipt.prize,'daily-claimed');
 assert.equal(b.receipt.treasure,undefined);assert.deepEqual(b.receipt.itemsGranted,[]);
 x.advance(day);const next=finish(start(1044)).b;
 assert.equal(next.receipt.treasure,'owned');assert.deepEqual(next.receipt.itemsGranted,[]);assert.equal(me().bag.length,11);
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
 assert.equal(last.next.receipt.treasure,'won');assert.equal(me().bag.length,3);
 assert.equal(last.send().replayed,true);assert.equal(me().bag.length,3);
});
