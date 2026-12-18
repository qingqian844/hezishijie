import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './helpers/scene-activity.mjs';
import {expeditionCatalog} from '../server/expedition-catalog.mjs';

function game(t){
 const x=sceneActivity(t),{store,db}=x,p=x.player('沙洲隐卫','midao'),a=p.account;
 const read=()=>store.getKunta(a).kunta;
 const send=(b,context=p.context)=>store.kuntaAction(a,b,context);
 const cmd=(action,data={})=>({action,requestId:randomUUID(),
  ...(['expeditionTurn','leaveExpedition'].includes(action)?{}:{expectedRevision:read()?.revision??0}),...data});
 const act=(...args)=>send(cmd(...args)),begin=(areaId=2301)=>cmd('startExpedition',{areaId,depth:0,gate:0});
 const move=(move='attack')=>{const {turn,id}=read().expedition;return cmd('expeditionTurn',{move,turn,expeditionId:id});};
 function win(areaId=2301){
  const start=begin(areaId);send(start);
  let last,result;
  for(let n=0;n<12&&read().expedition.status==='active';n++){
   x.tick(401);last=move();result=send(last);
  }
  assert.equal(result.kunta.expedition.status,'won');
  return {start,last,receipt:result.kunta.expedition.receipt};
 }
 store.yinweiMissionAction(a,{action:'guard',missionId:1});act('enroll');p.visit('6');
 return {x,db,store,p,a,send,act,cmd,read,win,begin,move};
}

test('勇斗黄巾怪 · 核对公开场景和在线角色，开打前校验，离场和放弃不抽奖',t=>{
 const {x,db,store,p,a,send,act,read,begin,move}=game(t),before=read(),other=x.player('旁观者','6');
 assert.throws(()=>send(begin(),other.context),{code:'EXPEDITION_PRESENCE'});
 assert.throws(()=>send(begin(2303)),{code:'EXPEDITION_SCENE'});
 for(const bad of [{mask:'mask:zhangfei'},{result:'won'},{vip:true},{dropFactor:9},{maskPool:[]}])
  assert.throws(()=>send({...begin(),...bad}),{code:'KUNTA_FIELDS'});
 assert.deepEqual(read(),before);
 const open=begin(),b=send(open).kunta.expedition;
 assert.equal(b.target.name,'张梁');assert.equal(read().dojo.energy,95);
 assert.ok(send(open).replayed);assert.equal(read().dojo.energy,95);
 const first=move();assert.throws(()=>send(first,other.context),{code:'EXPEDITION_PRESENCE'});
 assert.equal(read().expedition.turn,0);send(first);
 assert.throws(()=>act('unequip',{slot:'weapon'}),{code:'KUNTA_BUSY'});
 act('leaveExpedition',{expeditionId:b.id});assert.deepEqual(read().explored,{});
 send(begin());p.visit('termitarium');assert.equal(read().expedition.status,'scope-left');
 send(begin(2303));x.tick(1200001);assert.equal(read().expedition.status,'expired');
 assert.deepEqual(read().explored,{});assert.equal(read().totalXp,0);
 assert.equal(store.getPublicKunta(a).loadout.mask,null);
 assert.equal(db.prepare("select count(*) n from kunta_items where item_id like 'mask:%'").get().n,0);
});

test('勇斗黄巾怪 · 获胜独立掉落，连胜最迟第三次取得未有面具，满套后不再发；不写入盒帽或钱包',t=>{
 const {p,read,win,send,db,a,store}=game(t),start=p.profile();
 const bag=()=>read().bag.filter(i=>i.type==='mask');
 for(const [scene,id,name] of [['6',2301,'张梁'],['pyramid',2302,'张角'],['termitarium',2303,'张宝']]){
  p.visit(scene);
  const before=bag().length;
  for(let i=0;bag().length===before&&i<3;i++){
   const {receipt,last}=win(id);
   assert.equal(read().expedition.target.name,name);
   assert.equal(receipt.first,i===0);assert.equal(receipt.xpAdded,i===0?10:0);
   const replay=send(last);assert.ok(replay.replayed);assert.deepEqual(replay.kunta.expedition.receipt,receipt);
   if(receipt.mask)assert.equal(receipt.mask.itemId,bag().at(-1).itemId);
   else assert.equal(receipt.maskResult,'miss');
  }
  assert.equal(bag().length,before+1);
 }
 assert.deepEqual(bag().map(i=>i.name).sort(),['程志远面具','管亥面具','张燕面具'].sort());
 assert.equal(win(2303).receipt.maskResult,'complete');
 assert.equal(read().totalXp,30);
 const end=p.profile();assert.deepEqual(end.inventory,start.inventory);assert.equal(end.coins,start.coins);
 assert.equal(db.prepare("select count(distinct acquired_receipt_id) n from kunta_items where item_id like 'mask:%'").get().n,3);
 assert.equal(read().practiceProgress.qualifiedWins,0);assert.equal(read().tower,null);
 const publicData=store.getPublicKunta(a);
 assert.equal(publicData.loadout.mask,null);assert.ok(!('explored' in publicData));
 assert.ok(!('bag'in publicData));assert.ok(!('expedition'in publicData));
 assert.equal(expeditionCatalog().areas.filter(x=>x.maskPool).length,3);
});

test('勇斗黄巾怪 · 面具独立槽切换、属性只算一次、旧形象保留、战斗快照不公开物品实例',t=>{
 const {a,x,read,send,win,act,store}=game(t),other=x.player('访客隐卫','midao');
 const initial=read();store.yinweiMissionAction(other.account,{action:'guard',missionId:1});
 store.kuntaAction(other.account,{action:'enroll',requestId:randomUUID(),expectedRevision:0},other.context);
 const masks=()=>read().bag.filter(it=>it.type==='mask');
 for(let n=0;n<6&&masks().length<2;n++)win();
 const [one,two]=masks(),wear=(item,slot='mask')=>act('equip',{instanceId:item.instanceId,slot});
 assert.ok(one&&two);
 assert.throws(()=>store.kuntaAction(other.account,{action:'equip',slot:'mask',instanceId:one.instanceId,expectedRevision:1,requestId:randomUUID()},other.context),{code:'KUNTA_ITEM_NOT_OWNED'});
 assert.throws(()=>wear(one,'talisman'),{code:'KUNTA_ITEM_TYPE'});
 assert.throws(()=>wear(two,0),{code:'KUNTA_ITEM_TYPE'});
 assert.throws(()=>wear(initial.loadout.weapon),{code:'KUNTA_ITEM_TYPE'});
 for(const v of [one,one,two]){
  const equipped=wear(v).kunta,pub=store.getPublicKunta(a);
  assert.equal(equipped.loadout.mask.instanceId,v.instanceId);
  assert.equal(equipped.bag.filter(i=>i.equippedSlot==='mask').length,1);
  assert.deepEqual(equipped.avatar,initial.avatar);
  assert.deepEqual(equipped.loadout.talisman,initial.loadout.talisman);
  for(const stat of ['stamina','strength','agility'])assert.equal(equipped[stat],initial[stat]+v.bonuses[stat]);
  assert.equal(pub.loadout.mask.name,v.name);assert.equal(pub.loadout.mask.instanceId,undefined);
  assert.equal(JSON.stringify(pub).includes(v.instanceId),false);
 }
 win();const b=read().expedition;
 assert.equal(b.combat.equipment.mask.name,two.name);assert.equal(b.combat.equipment.mask.instanceId,undefined);
 assert.equal(b.ownedLoadout.mask.instanceId,two.instanceId);
 assert.deepEqual(b.combat.stats,read().stats);
 const off=act('unequip',{slot:'mask'}).kunta;
 assert.deepEqual(off.stats,initial.stats);assert.equal(off.loadout.mask,null);
 assert.equal(off.expedition.ownedLoadout.mask.instanceId,two.instanceId);
});

test('勇斗黄巾怪 · 发放失败回滚整个末回合，重试同一动作不重发',t=>{
 const {db,read,send,begin,move,win,x}=game(t);
 win();
 // Force the guaranteed drop so the database failure is deterministic.
 db.prepare(`UPDATE kunta_state SET data=json_set(data,'$.explored."sentry:2301".misses',2)`).run();
 send(begin());
 while(read().expedition.enemyHp>read().combat.attackDamage){x.tick(500);send(move());}
 x.tick(500);const last=move(),before=read();
 db.exec("CREATE TRIGGER no_mask BEFORE INSERT ON kunta_items WHEN NEW.item_id LIKE 'mask:%' BEGIN SELECT raise(ABORT,'mask unavailable'); END");
 assert.throws(()=>send(last),/mask unavailable/);assert.deepEqual(read(),before);
 db.exec('DROP TRIGGER no_mask');
 const after=send(last).kunta;
 assert.equal(after.bag.length,before.bag.length+1);
 assert.equal(send(last).kunta.bag.length,after.bag.length);
});
