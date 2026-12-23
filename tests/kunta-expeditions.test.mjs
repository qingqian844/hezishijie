import test from 'node:test';
import assert from 'node:assert/strict';
import {kuntaFixture} from './helpers/kunta-fixture.mjs';
import {expeditionCatalog,expeditionTarget} from '../server/expedition-catalog.mjs';

function adventurer(t,scene='boxSchool'){
 const x=kuntaFixture(t),a=x.user();x.enroll(a);x.scene(a,scene);
 const get=()=>x.world.getKunta(a).kunta;
 const begin=(areaId=1,depth=1,gate=1)=>({action:'startExpedition',areaId,depth,gate,expectedRevision:x.revision(a),requestId:x.id()});
 const start=(...args)=>x.act(a,begin(...args)).kunta.expedition;
 const move=(b,move='attack')=>({action:'expeditionTurn',expeditionId:b.id,turn:b.turn,move,requestId:x.id()});
 const leave=b=>x.act(a,{action:'leaveExpedition',expeditionId:b.id}).kunta.expedition;
 function finish(b,choose=()=>undefined){
  let result,body;
  while(b.status==='active'){
   assert.ok(b.turn<60);x.advance(401);body=move(b,choose(b));result=x.act(a,body);b=result.kunta.expedition;
  }
  return {result,body,b};
 }
 return {x,a,get,begin,start,move,leave,finish};
}
const fails=(run,code)=>assert.throws(run,e=>e.code===code);
const gear=(x,a,hat,rows=[[hat,'装备',0]])=>{
 const p=x.world.getProfile(a);p.inventory.caps=rows;p.outfit.hat=hat;
 x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a);
};

test('six public stops and three event locations, 14 dungeons, 84 finds, 12 sentries, three Yellow Turbans and two pumice encounters',t=>{
 const {x}=adventurer(t),catalog=x.world.kuntaCatalog().expeditions;
 assert.deepEqual(catalog,expeditionCatalog());assert.equal(Object.keys(catalog.habitats).length,9);
 const routes=catalog.areas.filter(v=>!v.field),field=catalog.areas.filter(v=>v.field);
 assert.deepEqual(routes.map(v=>v.id),[1,5,2,3,11,4,7,12,6,13,10,8,14,9]);
 assert.equal(new Set(routes.map(v=>v.sourceId)).size,14);
 assert.deepEqual(routes.find(v=>v.id===6).stages.map(t=>t.itemId),[62072047,62072048,62072049,62072010,62072050,62072051]);
 const keys=new Set();assert.equal(field.filter(v=>!v.maskPool).length,14);
 assert.deepEqual(field.filter(v=>v.maskPool).map(v=>[v.id,v.scene,v.name]),[
  [2301,'6','张梁'],[2302,'pyramid','张角'],[2303,'termitarium','张宝']
 ]);
 for(const area of catalog.areas){
  assert.ok(catalog.habitats[area.scene]);assert.equal(area.stages.length,area.field?1:6);
  for(const [i,v] of area.stages.entries()){
   assert.deepEqual(expeditionTarget(area.id,area.field?0:i+1),v);assert.ok(!keys.has(v.key));keys.add(v.key);
   if(area.field)assert.equal(v.itemId,null);else assert.ok(v.itemId>=62072003&&v.itemId<=62072091);
  }
 }
 assert.equal(keys.size,101);
 catalog.areas[0].stages[0].combat.guard=999;catalog.gates[0].name='copy';
 assert.equal(expeditionTarget(1,1).combat.guard,0);assert.equal(expeditionCatalog().gates[0].name,'突击');
});

test('entry validates ownership, scene, depth, gate, input shape and revision before spending energy',t=>{
 const {x,a,begin,start,get}=adventurer(t),before=get(),body=begin(),other=x.user('访客');
 fails(()=>x.act(other,{...body,expectedRevision:0}),'KUNTA_NOT_ENROLLED');
 for(const pair of [[0,0],[9,0],[1,7],['1',1],[1,'1'],[1.5,1],[1073,1]])
  fails(()=>start(...pair),'EXPEDITION_AREA');
 for(const args of [[1,1,0],[1,1,5],[1,1,'3'],[1072,0,1]])
  fails(()=>start(...args),'EXPEDITION_GATE');
 fails(()=>start(6),'EXPEDITION_SCENE');
 fails(()=>start(1,2),'EXPEDITION_LOCKED');
 fails(()=>x.act(a,{...body,expectedRevision:0}),'KUNTA_REVISION');
 fails(()=>x.act(a,{...body,action:[body.action]}),'KUNTA_ACTION');
 for(const key of ['xp','itemId','combat','first','damage','target','account','scene','receipt'])
  fails(()=>x.act(a,{...body,[key]:10}),'KUNTA_FIELDS');
 assert.deepEqual(before,get());x.world.savePosition(a,{visitOwner:other});
 fails(()=>start(),'EXPEDITION_SCENE');
});

test('same-account retries, actor isolation and real turn gates; abandonment keeps the cost and awards nothing',t=>{
 const {x,a,begin,start,get,move,leave}=adventurer(t),other=x.user('同行');
 x.enroll(other);x.scene(other,'boxSchool');
 const body=begin(),b=x.act(a,body).kunta.expedition;
 assert.equal(get().busy,true);assert.equal(get().dojo.energy,95);
 assert.deepEqual(x.act(a,body).kunta.expedition,b);assert.equal(get().dojo.energy,95);
 fails(()=>x.act(a,{...body,gate:2}),'KUNTA_REQUEST_CONFLICT');fails(()=>start(),'KUNTA_BUSY');
 fails(()=>x.act(a,{action:'unequip',slot:'weapon',expectedRevision:x.revision(a)}),'KUNTA_BUSY');
 fails(()=>x.act(other,move(b)),'EXPEDITION_NOT_FOUND');
 fails(()=>x.act(a,{...move(b),turn:1}),'EXPEDITION_TURN');
 fails(()=>x.act(a,{...move(b),move:'skip'}),'EXPEDITION_TURN');
 const first=move(b,'defend'),c=x.act(a,first).kunta.expedition;
 assert.equal(c.turn,1);assert.equal(x.act(a,first).kunta.expedition.turn,1);
 fails(()=>x.act(a,move(b)),'EXPEDITION_TURN');fails(()=>x.act(a,move(c)),'EXPEDITION_FAST');
 x.advance(400);fails(()=>x.act(a,move(c,'defend')),'EXPEDITION_DEFEND');
 const d=x.act(a,move(c,'focus')).kunta.expedition;x.advance(400);
 fails(()=>x.act(a,move(d,'focus')),'EXPEDITION_FOCUS');
 assert.equal(leave(d).status,'abandoned');assert.equal(get().busy,false);assert.equal(get().dojo.energy,95);
 fails(()=>x.act(a,move(d)),'EXPEDITION_OVER');assert.equal(get().totalXp,0);assert.deepEqual(get().explored,{});
});

test('gear comes from worn owned equipment, not expedition parameters; expired rentals are not valid',t=>{
 for(const [scene,id,hat,code] of [['deepSea',6,'shark','10033'],['blackHole',9,'space','10007']]){
  const {x,a,start,leave}=adventurer(t,scene);
  fails(()=>start(id),'EXPEDITION_GEAR');
  gear(x,a,hat,[]);fails(()=>start(id),'EXPEDITION_GEAR');
  if(hat==='shark'){
   gear(x,a,hat,[[hat,'租借',0,x.now()-1,'quay-rental-v1']]);fails(()=>start(id),'EXPEDITION_GEAR');
   gear(x,a,hat,[[hat,'租借',0,x.now()+60000,'quay-rental-v1']]);leave(start(id));
  }else{gear(x,a,hat);leave(start(id));}
  gear(x,a,code);leave(start(id));
 }
});

test('frozen gate effects apply in the same deterministic combat as previewed, never to the base profile',t=>{
 const {x,a,get,start,move,leave}=adventurer(t),base=get().combat;
 const attack=start();assert.equal(attack.combat.attackDamage,base.attackDamage+2);
 assert.equal(x.act(a,move(attack)).kunta.expedition.enemyHp,attack.enemyHp-base.attackDamage-2);leave(attack);
 const guard=start(1,1,2);assert.equal(guard.playerHp,base.maxHp+16);leave(guard);
 const counter=start(1,1,3),b=x.act(a,move(counter,'defend')).kunta.expedition;
 assert.equal(b.playerHp,base.maxHp);assert.equal(b.enemyHp,counter.enemyHp-4);leave(b);
 const focus=start(1,1,4);assert.equal(focus.rules.focusHeal,38);leave(focus);
 assert.equal(get().combat.maxHp,base.maxHp);assert.equal(get().combat.attackDamage,base.attackDamage);
});

test('first clears survive reopen and final-turn replay; no wallet, tower, campaign, bag or public profile leakage',t=>{
 const {x,a,get,start,finish}=adventurer(t),before=x.world.getProfile(a),bag=get().bag;
 const started=start();x.reopen();assert.deepEqual(get().expedition,started);
 const {body,b,result}=finish(started);
 assert.equal(b.status,'won');assert.equal(result.growth.first,true);assert.equal(b.receipt.xpAdded,15);
 assert.equal(b.receipt.itemId,62072022);assert.equal(get().totalXp,15);
 assert.equal(get().explored['item:62072022'].receiptId,b.receipt.id);
 x.reopen();assert.equal(x.act(a,body).replayed,true);assert.equal(get().totalXp,15);
 assert.equal(finish(start()).b.receipt.first,false);assert.equal(get().totalXp,15);
 fails(()=>start(5,2),'EXPEDITION_LOCKED');assert.equal(finish(start(1,2)).b.receipt.itemId,62072003);
 assert.equal(get().totalXp,35);assert.deepEqual(get().bag,bag);assert.deepEqual(x.world.getProfile(a),before);
 const pub=x.world.getPublicKunta(a);assert.ok(pub);assert.ok(!('expedition'in pub)&&!('explored'in pub));
 assert.equal(get().chapterCount,0);assert.equal(x.count('kunta_practices'),0);
 assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM yinwei_tower_completions').get().n,0);
});

test('all six stages unlock in order, encounters are bounded and energy recharges on the server clock',t=>{
 const {x,a,get,start,finish,leave}=adventurer(t);
 for(let d=1;d<=6;d++){
  const {b}=finish(start(1,d,1),b=>b.turn===4?'focus':'attack');
  assert.equal(b.status,'won');assert.equal(b.receipt.first,true);assert.equal(b.log.length<=6,true);
 }
 assert.equal(Object.keys(get().explored).length,6);
 const f=finish(start(1073,0,0)).b;assert.equal(f.receipt.first,true);
 assert.equal(f.receipt.itemId,null);assert.equal(get().explored['sentry:1073'].itemId,null);
 while(get().dojo.energy>=5)leave(start());
 assert.throws(()=>start(),/精力不足/);x.advance(900000);assert.equal(start().scene,'boxSchool');
 assert.equal(x.world.getKunta(a).kunta.dojo.energy,0);
});

test('scope and expiry are final even across scene return, server return, reopen and replay',t=>{
 const {x,a,get,start,move}=adventurer(t);
 for(const reason of ['scene','server','expiry']){
  const b=start();
  if(reason==='scene'){x.scene(a,'midao');x.scene(a,'boxSchool');}
  if(reason==='server'){x.world.savePosition(a,{server:2});x.world.savePosition(a,{server:1});}
  if(reason==='expiry')x.advance(b.rules.expiryMs);
  x.reopen();assert.equal(get().expedition.status,reason==='expiry'?'expired':'scope-left');
  fails(()=>x.act(a,move(b)),'EXPEDITION_OVER');assert.equal(get().totalXp,0);assert.equal(get().busy,false);
 }
 assert.equal(x.db.prepare("SELECT COUNT(*) AS n FROM kunta_events WHERE source_kind='expedition'").get().n,3);
});

test('a failed receipt write rolls back HP, unlock and XP as a unit, allowing the same final request',t=>{
 const {x,a,get,start,move}=adventurer(t);
 let b=start();
 while(b.enemyHp>b.combat.attackDamage){x.advance(401);b=x.act(a,move(b)).kunta.expedition;}
 x.advance(401);const last=move(b),before=get();
 x.db.exec("CREATE TRIGGER deny_receipt BEFORE INSERT ON kunta_events WHEN NEW.source_kind='expedition' BEGIN SELECT RAISE(ABORT,'interrupted'); END;");
 assert.throws(()=>x.act(a,last),/interrupted/);assert.deepEqual(get(),before);
 x.db.exec('DROP TRIGGER deny_receipt');
 assert.equal(x.act(a,last).kunta.expedition.status,'won');assert.equal(get().totalXp,15);
});

test('every destination is playable; the private log holds all 84 finds, not duplicates or merchant stock',t=>{
 const {x,a,get,start,finish}=adventurer(t);
 for(const route of expeditionCatalog().areas.filter(v=>!v.field)){
  x.scene(a,route.scene);x.advance(5400000);
  if(route.scene==='blackHole')gear(x,a,'space');if(route.scene==='deepSea')gear(x,a,'shark');
  for(const stage of route.stages){
   const {b}=finish(start(stage.id,stage.depth,1),b=>b.turn===4?'focus':'attack');
   assert.equal(b.status,'won',stage.area+':'+stage.depth);assert.equal(b.receipt.itemId,stage.itemId);
  }
 }
 x.reopen();assert.equal(Object.keys(get().explored).length,84);
 assert.equal(x.count('kunta_items'),2);assert.equal(get().chapterCount,0);
});

test('a defeat closes the encounter without unlocking the next stage or minting the find',t=>{
 const {x,a,get,start,finish}=adventurer(t,'deepSea');gear(x,a,'shark');
 for(let depth=1;depth<6;depth++)assert.equal(finish(start(6,depth,1)).b.status,'won');
 const before=get(),{b}=finish(start(6,6,4));
 assert.equal(b.status,'lost');assert.equal(b.playerHp,0);assert.equal(b.receipt.first,false);
 assert.equal(get().totalXp,before.totalXp);assert.deepEqual(get().explored,before.explored);assert.equal(get().busy,false);
});

test('同一藏品的六个品级按普通物品的编号查阅简介，不能串用 XML 行号',()=>{
 const observations=new Map([
  [62072022,'装满一瓶就能照亮整间屋子。'],
  [62072027,'小心对待美丽的蘑菇。'],
  [62072037,'针一样蝎尾剧毒无比。'],
  [62072042,'上了年纪的仙人掌。'],
  [62072032,'臭氧层的头号杀手。'],
  [62072047,'横行霸道的海底将军。'],
  [62072057,'据说能吃下一头恐龙的大胃王。'],
  [62072052,'对恐龙岛了如指掌的酋长。'],
  [62072062,'太空里没有他不知道的事情。'],
  [62072067,'嘴大吃四方啊吃四方。'],
  [62072072,'有着啥都能咽下去的好胃口。'],
  [62072077,'沙漠环境提升了狼的野性。'],
  [62072082,'头顶大锤无人能挡。'],
  [62072087,'能掀起千金重物的大角。']
 ]);
 for(const row of expeditionCatalog().areas){
  if(row.field)assert.equal(row.observation,undefined);
  else assert.equal(row.observation,observations.get(row.stages[0].itemId));
 }
});
