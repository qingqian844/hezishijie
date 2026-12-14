import test from 'node:test';
import assert from 'node:assert/strict';
import {kuntaFixture} from './helpers/kunta-fixture.mjs';

function first(t){
 const x=kuntaFixture(t),a=x.user(),b=x.user('旁观隐卫');
 const read=()=>x.world.getKunta(a).kunta,missions=()=>x.world.getYinweiMissions(a).yinweiMissions;
 const claim=()=>x.world.yinweiMissionAction(a,{action:'complete',missionId:1});
 assert.equal(missions().enrolled,false);x.enroll(a);assert.equal(missions().enrolled,true);
 return {x,a,b,read,missions,claim};
}

test('first chapter grants once, unlike practice; receipt stays fixed after equipping and reopening',t=>{
 const {x,a,b,read,missions,claim}=first(t);
 const before=x.world.getProfile(a),preview=missions().sectionRewards;
 assert.equal(read().secretOrders,0);
 assert.deepEqual(preview[1],{xp:100,orders:20,coins:0,item:{name:'女巫扫把',itemId:'local:witch-broom'}});
 preview[1].item.name='假的';preview[1].xp=400;
 assert.throws(claim,{code:'YINWEI_NOT_READY'});
 x.missionFight(a);assert.equal(missions().ready,true);
 assert.equal(x.count('kunta_items'),2);assert.equal(read().secretOrders,0);
 for(const data of [{reward:preview[1]},{itemId:preview[2].item.itemId},{secretOrders:400},{coinsAdded:2}]){
  assert.throws(()=>x.world.yinweiMissionAction(a,{action:'complete',missionId:1,...data}),{status:400});
 }
 const receipt=claim().yinweiMissions.completed[0];
 assert.deepEqual(receipt.reward,{xpAdded:100,ordersAdded:20,coinsAdded:0,itemsGranted:[{itemId:'local:witch-broom',name:'女巫扫把'}]});
 const instance=read().bag.find(item=>item.itemId==='local:witch-broom');
 assert.equal(instance.equippedSlot,null);
 assert.equal(x.db.prepare('SELECT acquired_receipt_id AS id FROM kunta_items WHERE instance_id=?').get(instance.instanceId).id,receipt.receiptId);
 assert.equal(read().loadout.weapon.itemId,'local:wood');
 assert.equal(read().secretOrders,20);
 const equip=(slot)=>x.act(a,{action:'equip',slot,instanceId:instance.instanceId,expectedRevision:x.revision(a)});
 assert.throws(()=>equip(0));
 const agility=read().agility;
 assert.equal(equip('weapon').kunta.agility,agility+1);
 const other=x.world.getPublicPlayer(b,a).user.kunta;
 assert.equal(other.secretOrders,undefined);assert.equal(other.bag,undefined);
 assert.equal(other.loadout.weapon.instanceId,undefined);
 assert.equal(other.loadout.weapon.name,'女巫扫把');
 assert.equal(x.world.getProfile(a).coins,before.coins);
 x.reopen();assert.equal(claim().replayed,true);
 assert.deepEqual(missions().completed[0],receipt);
 assert.equal(x.world.recordKuntaChapterCompletion(a,receipt.receiptId).recorded,false);
 assert.equal(x.world.recordKuntaChapterCompletion(b,receipt.receiptId).recorded,false);
 assert.equal(read().secretOrders,20);assert.equal(read().bag.length,3);
 assert.equal(read().loadout.weapon.instanceId,instance.instanceId);
});

test('old guards default to zero orders; a cap changes actual XP, not the preview or other awards',t=>{
 const {x,a,read,missions,claim}=first(t);
 x.db.prepare("UPDATE kunta_state SET data=json_set(json_remove(data,'$.secretOrders'),'$.totalXp',13865) WHERE account=?").run(a);
 x.reopen();assert.equal(read().secretOrders,0);x.missionFight(a);
 const receipt=claim().yinweiMissions.completed[0].reward;
 assert.equal(receipt.xpAdded,10);assert.equal(read().level,31);
 assert.equal(receipt.ordersAdded,20);assert.equal(read().secretOrders,20);
 assert.equal(missions().sectionRewards[1].xp,100);assert.equal(read().bag.length,3);
});

test('late mission write failure rolls back item, XP, secret orders and event without stranding the guard',t=>{
 const {x,a,read,missions,claim}=first(t);x.missionFight(a);
 const before=read();x.db.exec("CREATE TRIGGER fail_commit BEFORE UPDATE ON yinwei_mission_state BEGIN SELECT RAISE(ABORT,'lesson-failure'); END;");
 assert.throws(claim,/lesson-failure/);x.db.exec('DROP TRIGGER fail_commit');
 x.reopen();assert.deepEqual(read(),before);assert.equal(missions().ready,true);
 assert.equal(x.count('yinwei_chapter_completions'),0);
 assert.equal(x.db.prepare("SELECT COUNT(*) AS n FROM kunta_events WHERE source_kind='chapter'").get().n,0);
 assert.equal(claim().replayed,false);assert.equal(claim().replayed,true);assert.equal(read().secretOrders,20);
});
