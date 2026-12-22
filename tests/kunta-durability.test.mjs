import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

function setup(t,{mask=1,wood=20,orders=40}={}){
 const x=sceneActivity(t),{db,store}=x,a=x.player('青竹','midao'),{account,context}=a;
 const use=body=>store.kuntaAction(account,{requestId:randomUUID(),...body},context);
 store.yinweiMissionAction(account,{action:'guard',missionId:1});
 use({action:'enroll',expectedRevision:0});a.visit('tower1F');
 const me=()=>store.getKunta(account).kunta,weapon=me().loadout.weapon.instanceId,id=randomUUID();
 db.prepare('INSERT INTO kunta_items VALUES(?,?,?,?)').run(account,id,'mask:tower-goggles','test-mask');
 db.prepare('INSERT INTO kunta_item_ranks VALUES(?,?,?)').run(account,id,3);
 db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',5850,'$.loadout.mask',?,'$.secretOrders',?) WHERE account=?")
  .run(mask?id:null,orders,account);
 for(const [key,left] of [[id,mask],[weapon,wood]])if(left<20)db.prepare('INSERT INTO kunta_item_wear VALUES(?,?,?)').run(account,key,left);
 const bench=()=>store.getTrainer(account,context);
 function repair(inst=id,extra={}){
  const m=bench(),g=m.gear.find(o=>o.instanceId===inst);
  return {action:'repair',confirmed:true,requestId:randomUUID(),instanceId:inst,scene:m.scene,server:m.server,
   expectedRevision:m.revision,expectedDurability:g.durability,expectedCoins:g.repair?.coins??10,
   expectedOrders:g.repair?.orders??1,...extra};
 }
 const equip=()=>use({action:'equip',slot:'mask',instanceId:id,expectedRevision:me().revision});
 const start=()=>use({action:'startTower',expectedRevision:me().revision,targetId:1000}).kunta.tower;
 function fight(b=start()){
  let cmd;
  for(let i=0;b.status==='active'&&i<50;i++){
   x.tick(501);
   cmd={action:'towerTurn',requestId:randomUUID(),battleId:b.id,targetId:1000,turn:b.turn,move:'attack'};
   b=use(cmd).kunta.tower;
  }
  assert.equal(b.status,'won');return {b,cmd};
 }
 return {...x,a,me,id,weapon,use,bench,repair,equip,start,fight};
}

test('塔战将两件装备的损耗记在同一场，零耐久卸下，修复保留三星且不代为穿戴',async t=>{
 const x=setup(t),{store,a,me,id,weapon,use,equip,repair,fight}=x,call=await activityApi(t,x);
 const hp=me().stamina,publicView=()=>store.getPublicKunta(a.account);
 assert.equal(publicView().stamina,hp);
 assert.doesNotMatch(JSON.stringify(publicView()),/durability|Durability|instanceId/);
 const {b,cmd}=fight(),loss=[
  {slot:'weapon',instanceId:weapon,itemId:'local:wood',before:20,after:19,removed:false},
  {slot:'mask',instanceId:id,itemId:'mask:tower-goggles',before:1,after:0,removed:true}
 ];
 assert.equal(b.playerMaxHp,hp);assert.deepEqual(b.receipt.wear,loss);assert.deepEqual(b.growth.wear,loss);
 assert.equal(use(cmd).replayed,true);assert.equal(me().loadout.weapon.durability,19);
 assert.equal(me().loadout.mask,null);assert.equal(publicView().stamina,hp-12);
 assert.equal(me().bag.find(o=>o.instanceId===id).rank,3);
 assert.throws(equip,{code:'KUNTA_REPAIR_BROKEN'});
 const before=a.profile(),old=me(),req=repair(),result=await call(a,'kunta/action',req);
 assert.equal(result.status,200);assert.equal(result.profile.coins,before.coins-200);
 assert.deepEqual(result.repair,{kind:'repair',itemId:'mask:tower-goggles',instanceId:id,before:0,after:20,
  coins:200,orders:4,envoy:false,coinsAfter:before.coins-200,ordersAfter:old.secretOrders-4});
 assert.equal(me().secretOrders,old.secretOrders-4);assert.equal(me().dojo.bands,old.dojo.bands);
 assert.equal(me().loadout.mask,null);assert.equal(me().revision,old.revision+1);
 assert.equal(me().bag.find(o=>o.instanceId===id).rank,3);
 assert.throws(()=>use(repair(id,{expectedDurability:19})),{code:'KUNTA_REPAIR_FULL'});
 equip();assert.equal(me().loadout.mask.durability,20);assert.equal(publicView().stamina,hp);
 const again=await call(a,'kunta/action',req);
 assert.equal(again.replayed,true);assert.deepEqual(again.repair,result.repair);
 assert.equal(again.trainer.gear.find(o=>o.instanceId===id).equipped,true);
 assert.equal(a.profile().coins,result.profile.coins);assert.deepEqual(me().tower.receipt.wear,loss);
 assert.throws(()=>use({...req,expectedCoins:10}),{code:'KUNTA_REQUEST_CONFLICT'});
 const repeat=fight().b;assert.equal(repeat.receipt.prize,'daily-claimed');
 assert.deepEqual(repeat.growth.wear.map(w=>[w.before,w.after]),[[19,18],[20,19]]);
});

test('更新前开打的战斗不追扣，撤离不扣，战斗中不修复',t=>{
 const {db,me,start,repair,use,fight}=setup(t);
 let b=start();
 assert.throws(()=>use(repair()),{code:'KUNTA_BUSY'});
 use({action:'abandonTower',battleId:b.id,targetId:1000});
 assert.equal(me().loadout.mask.durability,1);assert.equal(me().tower.receipt.wear,undefined);
 b=start();
 db.prepare(`UPDATE kunta_tower_battles SET data=json_remove(data,'$.ownedLoadout.weapon.maxDurability',
  '$.ownedLoadout.weapon.durability','$.ownedLoadout.mask.maxDurability','$.ownedLoadout.mask.durability') WHERE id=?`).run(b.id);
 const end=fight(b).b;
 assert.equal(end.receipt.prize,'awarded');assert.equal(end.receipt.wear,undefined);
 assert.equal(me().loadout.weapon.durability,20);assert.equal(me().loadout.mask.durability,1);
});

test('修复以确认时的密使资格核价，刚好过期须重新确认，按五点向上取整',t=>{
 const {store,a,me,weapon,repair,use,tick,now}=setup(t,{wood:15,mask:14});
 const old=repair();assert.equal(old.expectedCoins,60);assert.equal(old.expectedOrders,2);
 a.visit('4');
 const {day,slot,ticket}=store.getDreamTrial(a.account,a.context).trial;
 const {receipt}=store.dreamTrialAction(a.account,{day,slot,ticket,confirmed:true,action:'claim',requestId:randomUUID()},a.context);
 a.visit('tower1F');
 assert.throws(()=>use(old),{code:'KUNTA_REPAIR_PRICE'});
 const coins=a.profile().coins;
 const r=use(repair(weapon));
 assert.equal(r.repair.envoy,true);assert.equal(r.repair.coins,25);assert.equal(r.repair.orders,1);
 assert.equal(r.profile.coins,coins-25);assert.equal(me().loadout.weapon.durability,20);
 tick(receipt.expiresAt-now()-1);
 const discounted=repair();assert.equal(discounted.expectedCoins,30);assert.equal(discounted.expectedOrders,2);
 tick(1);assert.throws(()=>use(discounted),{code:'KUNTA_REPAIR_PRICE'});
 assert.equal(a.profile().coins,coins-25);assert.equal(me().secretOrders,39);
 const latest=repair();assert.equal(latest.expectedCoins,60);assert.equal(latest.expectedOrders,2);
 assert.equal(use(latest).repair.envoy,false);assert.equal(me().loadout.mask.durability,20);
 assert.equal(a.profile().coins,coins-85);assert.equal(me().secretOrders,37);
});

test('本人本层与原确认金额必须齐全，重发不重复修理，写入失败整笔回滚',async t=>{
 const x=setup(t),{a,db,me,use,repair,store}=x,call=await activityApi(t,x);
 const guest=x.player('橙花','midao');
 store.yinweiMissionAction(guest.account,{action:'guard',missionId:1});
 const other=store.kuntaAction(guest.account,{action:'enroll',requestId:randomUUID(),expectedRevision:0},guest.context);
 const before=me(),coins=a.profile().coins,req=repair();
 assert.equal((await call(a,'kunta/action',{...req,instanceId:other.kunta.loadout.weapon.instanceId})).status,403);
 for(const patch of [{scene:'tower2F'},{server:2},{expectedRevision:req.expectedRevision+1},{expectedCoins:1},
  {expectedOrders:1},{expectedDurability:0}])assert.equal((await call(a,'kunta/action',{...req,...patch})).status,409);
 for(const patch of [{confirmed:false},{expectedCoins:0},{expectedOrders:1.5},{expectedDurability:20},{expectedRevision:undefined},
  {after:20}])assert.equal((await call(a,'kunta/action',{...req,...patch})).status,400);
 db.exec("CREATE TRIGGER stop_repair BEFORE INSERT ON kunta_actions BEGIN SELECT RAISE(ABORT,'repair-fail'); END");
 assert.throws(()=>use(req),/repair-fail/);
 assert.equal(db.prepare("SELECT count(*) AS n FROM kunta_events WHERE source_kind='repair'").get().n,0);
 assert.deepEqual(me(),before);assert.equal(a.profile().coins,coins);
 db.exec('DROP TRIGGER stop_repair');
 const pair=await Promise.all([call(a,'kunta/action',req),call(a,'kunta/action',req)]);
 assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);assert.equal(a.profile().coins,coins-190);
 assert.equal(me().secretOrders,before.secretOrders-4);
 a.visit('towerHall');assert.throws(()=>use(req),{code:'KUNTA_TRAINER_SCENE'});
});

test('修复不能以其他材料、负余额或升星代替耐久',t=>{
 const {a,db,repair,me,use,weapon}=setup(t,{orders:3,wood:19}),coins=a.profile().coins;
 assert.throws(()=>use(repair()),{code:'KUNTA_REPAIR_FUNDS'});
 assert.equal(a.profile().coins,coins);assert.equal(me().secretOrders,3);
 db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',9) WHERE account=?").run(a.account);
 assert.throws(()=>use(repair(weapon)),{code:'KUNTA_REPAIR_FUNDS'});
 assert.equal(a.profile().coins,9);assert.equal(me().secretOrders,3);assert.equal(me().loadout.weapon.durability,19);
 db.prepare("UPDATE kunta_state SET data=json_set(data,'$.dojo.bands',3) WHERE account=?").run(a.account);
 use({action:'temper',scene:'tower1F',server:1,expectedRevision:me().revision,instanceId:weapon});
 assert.equal(me().loadout.weapon.durability,19);assert.equal(me().loadout.weapon.rank,1);
});
