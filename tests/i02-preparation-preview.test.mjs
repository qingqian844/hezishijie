import test from 'node:test';
import assert from 'node:assert/strict';
import {kuntaFixture} from './helpers/kunta-fixture.mjs';
import {duelFixture} from './helpers/yinwei-duels-fixture.mjs';
import {KUNTA_RULES as K} from '../server/kunta-catalog.mjs';
import {YINWEI_DUEL_RULES as R} from '../server/yinwei-duels-catalog.mjs';

// Full isolated SQLite rows, including profiles, wallets, owned instances,
// mission state and all receipts. A view must not silently repair or settle
// anything beyond the duel lifecycle that was already part of the old GET.
function rows(x,{withoutDuels=false}={}){
 const tables=x.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
 return Object.fromEntries(tables.filter(({name})=>!withoutDuels||!name.startsWith('yinwei_duel')).map(({name})=>[name,x.db.prepare('SELECT * FROM "'+name.replaceAll('"','""')+'" ORDER BY rowid').all()]));
}
const read=(x,account)=>x.world.getYinweiDuels(account).yinweiDuels;
function pair(t,{enroll=true}={}){
 const x=kuntaFixture(t),a=x.user('预览甲'),b=x.user('预览乙');
 if(enroll){x.enroll(a);x.enroll(b);}x.friends(a,b);x.scene(a,R.scene);x.scene(b,R.scene);
 return {x,a,b};
}
function assertPublic(value,x){
 const forbidden=new Set(['instanceId','instance_id','acquiredReceiptId','acquired_receipt_id','bag','privateLoadout','practice','practiceProgress','totalXp']);
 const walk=node=>{if(!node||typeof node!=='object')return;for(const [key,child]of Object.entries(node)){assert.equal(forbidden.has(key),false,'private field '+key);walk(child);}};
 walk(value);const text=JSON.stringify(value);
 for(const row of x.db.prepare('SELECT instance_id,acquired_receipt_id FROM kunta_items').all()){
  assert.equal(text.includes(row.instance_id),false,'private owned instance');
  assert.equal(text.includes(row.acquired_receipt_id),false,'private acquisition receipt');
 }
}
function assertSlots(fighter){
 assert.equal(fighter.slots.length,12);
 assert.deepEqual(fighter.slots,K.slotUnlockLevels.map((unlockLevel,index)=>({index,unlockLevel,unlocked:fighter.combat.level>=unlockLevel,item:fighter.combat.equipment.auxiliary[index]})));
}

test('idle preview uses each real owned loadout and saved appearance, contains no private UUID, and leaves every table unchanged',t=>{
 const {x,a,b}=pair(t);x.scene(a,'midao');x.fight(a);const growth=x.fight(a),bamboo=growth.kunta.bag.find(v=>v.itemId==='local:bamboo');
 x.act(a,{action:'equip',instanceId:bamboo.instanceId,slot:'weapon',expectedRevision:growth.kunta.revision});x.scene(a,R.scene);
 assert.throws(()=>x.world.setSave(a,'yinwei',{coins:999999}),{code:'FORBIDDEN_SAVE_FIELD'});
 x.world.setSave(a,'yinwei',{avatar:{eye:5,boxColor:'#a1b2c3'},hp:99999,level:99,equipment:{weapon:{instanceId:'client-fake-uuid'}}});
 x.world.setSave(b,'yinwei',{avatar:{eye:2,boxColor:'#ccddee'},hp:99999,level:99});
 const before=rows(x),view=read(x,a),own=view.preparation.own,peer=view.opponents.find(f=>f.account===b).preparation;
 assert.deepEqual(Object.keys(view.preparation).sort(),['combatMode','frozen','kind','own','version']);
 assert.equal(view.preparation.version,1);assert.equal(view.preparation.kind,'live-preview');assert.equal(view.preparation.frozen,false);assert.equal(view.preparation.combatMode,'kunta');
 assert.equal(own.account,a);assert.equal(own.name,'预览甲');assert.equal(own.avatar.eye,5);assert.equal(own.avatar.boxColor,'#a1b2c3');
 assert.equal(peer.account,b);assert.equal(peer.name,'预览乙');assert.equal(peer.avatar.eye,2);assert.equal(peer.avatar.boxColor,'#ccddee');
 assert.deepEqual(own.combat,x.world.getKuntaCombatSnapshot(a));assert.deepEqual(peer.combat,x.world.getKuntaCombatSnapshot(b));
 assert.equal(own.combat.equipment.weapon.itemId,'local:bamboo');assert.equal(own.combat.attackDamage,12);assert.equal(peer.combat.attackDamage,10);
 assert.equal(own.combat.level,1);assert.equal(peer.combat.level,1);assert.equal(own.attribute,'普通');assert.equal(peer.attribute,'普通');assertSlots(own);assertSlots(peer);
 assertPublic(view.preparation,x);assertPublic(view.opponents,x);assert.equal(JSON.stringify(view).includes('client-fake-uuid'),false);
 assert.equal(view.current,null);assert.deepEqual(view.history,[]);assert.deepEqual(rows(x),before);
 read(x,b);read(x,a);assert.deepEqual(rows(x),before,'repeated previews must not enroll, grow, equip, reward or issue locks/receipts');
});

test('live preview updates after a legitimate equipment action before invite without freezing or performing that action itself',t=>{
 const {x,a,b}=pair(t),old=read(x,a).preparation.own;assert.equal(old.combat.maxHp,60);
 const state=x.world.getKunta(a).kunta;x.act(a,{action:'unequip',slot:'talisman',expectedRevision:state.revision});
 const before=rows(x),next=read(x,a).preparation.own;assert.equal(next.combat.maxHp,56);assert.equal(next.combat.equipment.talisman,null);
 assert.ok(next.combat.kuntaRevision>old.combat.kuntaRevision);assert.equal(old.combat.maxHp,60);assert.equal(read(x,b).opponents.find(f=>f.account===a).preparation.combat.maxHp,56);
 assert.deepEqual(rows(x),before);assert.equal(x.count('yinwei_duel_locks'),0);
});

test('pending GET and POST views retain both previews despite busy locks and keep fighters empty until recipient accepts',t=>{
 const {x,a,b}=pair(t),body={action:'invite',target:b,combatMode:'kunta',requestId:x.id()},invited=x.world.yinweiDuelAction(a,body);
 assert.equal(invited.duel.status,'pending');assert.deepEqual(invited.duel.fighters,[]);assert.equal(invited.duel.startsAt,null);assert.equal(invited.yinweiDuels.preparation.frozen,false);
 const before=rows(x);for(const who of[a,b]){
  const view=read(x,who),peer=view.opponents.find(f=>f.account!==who);assert.equal(peer.available,false);assert.ok(peer.preparation.combat);assert.ok(view.preparation.own.combat);
  assert.equal(view.current.id,invited.duel.id);assert.equal(view.current.status,'pending');assert.deepEqual(view.current.fighters,[]);assertSlots(peer.preparation);assertPublic(peer.preparation,x);
 }
 x.advance(R.inviteMs-1);read(x,a);read(x,b);assert.deepEqual(rows(x),before,'pending preview does not advance mission or touch canonical gear');
 const replay=x.world.yinweiDuelAction(a,body);assert.equal(replay.replayed,true);assert.ok(replay.yinweiDuels.preparation.own.combat);assert.deepEqual(rows(x),before);
 assert.equal(x.count('yinwei_duel_locks'),2);assert.equal(x.count('yinwei_duel_completions'),0);
});

test('preview preserves accepted-friend, authenticated live presence, same canonical server/scene and block permissions',t=>{
 const {x,a,b}=pair(t),c=x.user('尚未接受');x.scene(c,R.scene);
 x.world.requestFriend(a,c);assert.equal(read(x,a).opponents.some(v=>v.account===c),false);
 const original=x.presence.get(b);
 for(const patch of[{online:false},{authenticated:false},{server:2},{scene:'farm'}]){x.presence.set(b,{...original,...patch});assert.equal(read(x,a).opponents.some(v=>v.account===b),false);}
 x.presence.set(b,original);x.world.savePosition(b,{scene:'farm',server:1});assert.equal(read(x,a).opponents.some(v=>v.account===b),false);x.scene(b,R.scene);
 x.world.savePosition(a,{scene:R.scene,server:1,visitOwner:a});x.world.savePosition(b,{scene:R.scene,server:1,visitOwner:b});assert.ok(read(x,a).opponents.find(v=>v.account===b),'different dojo owners do not change the existing same-scene contract');
 x.world.blockFriend(b,a);assert.equal(read(x,a).opponents.some(v=>v.account===b),false);x.world.unblockFriend(b,a);x.friends(a,b);
 x.world.blockFriend(a,b);assert.equal(read(x,b).opponents.some(v=>v.account===a),false);
 const own=x.presence.get(a);x.presence.set(a,{...own,authenticated:false});const absent=read(x,a);assert.equal(absent.preparation,null);assert.deepEqual(absent.opponents,[]);
 x.presence.set(a,own);x.world.savePosition(a,{scene:'farm',server:1});assert.equal(read(x,a).preparation,null);
});

test('trusted account restriction hides own or peer preview, and an unavailable Kunta callback stays null without writes',async t=>{
 const x=await duelFixture(t),a=x.user('受限甲'),b=x.user('受限乙');x.friends(a.account,b.account);
 const before=rows(x),first=x.duels.getYinweiDuels(a.account).yinweiDuels;
 assert.equal(first.preparation.own.combat,null);assert.deepEqual(first.preparation.own.slots,[]);assert.equal(first.opponents[0].preparation.combat,null);
 x.banned.add(b.account);assert.deepEqual(x.duels.getYinweiDuels(a.account).yinweiDuels.opponents,[]);
 x.banned.delete(b.account);x.banned.add(a.account);const own=x.duels.getYinweiDuels(a.account).yinweiDuels;
 assert.equal(own.preparation,null);assert.deepEqual(own.opponents,[]);assert.deepEqual(rows(x),before);
});

test('unenrolled or invalid owned loadouts fail closed without enrolling, repairing, leaking gear or hiding frozen fighters',t=>{
 const {x,a,b}=pair(t,{enroll:false}),before=rows(x),empty=read(x,a);
 for(const fighter of[empty.preparation.own,empty.opponents[0].preparation]){assert.equal(fighter.combat,null);assert.deepEqual(fighter.slots,[]);assert.equal(fighter.attribute,undefined);}
 assert.deepEqual(rows(x),before);assert.equal(x.count('kunta_state'),0);assert.equal(x.count('kunta_items'),0);
 x.scene(a,'midao');x.enroll(a);x.scene(a,R.scene);x.scene(b,'midao');x.enroll(b);x.scene(b,R.scene);
 const pending=x.duel(a,{action:'invite',target:b,combatMode:'kunta'}).duel,accepted=x.duel(b,{action:'accept',duelId:pending.id}).duel,frozen=read(x,a).current.fighters;
 const state=JSON.parse(x.db.prepare('SELECT data FROM kunta_state WHERE account=?').get(a).data),otherItem=x.db.prepare('SELECT instance_id FROM kunta_items WHERE account=? LIMIT 1').get(b);
 state.loadout.weapon=otherItem.instance_id;x.db.prepare('UPDATE kunta_state SET data=? WHERE account=?').run(JSON.stringify(state),a);
 const invalidBefore=rows(x),view=read(x,a),peerView=read(x,b);
 assert.equal(view.preparation.own.combat,null);assert.deepEqual(view.preparation.own.slots,[]);assert.equal(view.preparation.own.attribute,undefined);
 assert.equal(peerView.opponents.find(v=>v.account===a).preparation.combat,null);assert.deepEqual(view.current.fighters,frozen);assert.deepEqual(peerView.current.fighters,accepted.fighters);assert.deepEqual(rows(x),invalidBefore);
 assertPublic(view.current.fighters,x);assertPublic(peerView.opponents,x);
});

test('accept freezes public combat and twelve slot metadata once; later live level does not change the countdown fighters or saved duel bytes',t=>{
 const {x,a,b}=pair(t),pending=x.duel(a,{action:'invite',target:b,combatMode:'kunta'}).duel;
 const accepted=x.duel(b,{action:'accept',duelId:pending.id}).duel;assert.equal(accepted.phase,'countdown');assert.equal(accepted.startsAt,x.now()+R.countdownMs);
 for(const fighter of accepted.fighters){assert.equal(fighter.attribute,'普通');assertSlots(fighter);assert.equal(fighter.slots.filter(v=>v.unlocked).length,2);}assertPublic(accepted.fighters,x);
 const frozen=read(x,a).current.fighters,saved=x.db.prepare('SELECT data FROM yinwei_duels WHERE id=?').get(pending.id).data,state=JSON.parse(x.db.prepare('SELECT data FROM kunta_state WHERE account=?').get(a).data);
 // Model an independent trusted state change to prove projection uses the
 // accepted snapshot; ordinary equip/growth are already blocked by duel locks.
 state.totalXp=1225;state.revision++;x.db.prepare('UPDATE kunta_state SET data=? WHERE account=?').run(JSON.stringify(state),a);
 const before=rows(x),current=read(x,a);assert.equal(current.preparation.own.combat.level,8);assert.equal(current.preparation.own.slots[2].unlocked,true);
 assert.deepEqual(current.current.fighters,frozen);assert.equal(current.current.fighters[0].slots[2].unlocked,false);assert.equal(current.current.startsAt,accepted.startsAt);
 assert.equal(x.db.prepare('SELECT data FROM yinwei_duels WHERE id=?').get(pending.id).data,saved);assert.deepEqual(rows(x),before);
});

test('standard mode retains fixed stats and omits Kunta combat, attribute and slot metadata despite an available live Kunta preview',t=>{
 const {x,a,b}=pair(t);x.scene(a,'midao');x.fight(a);const won=x.fight(a),bamboo=won.kunta.bag.find(v=>v.itemId==='local:bamboo');
 x.act(a,{action:'equip',instanceId:bamboo.instanceId,slot:'weapon',expectedRevision:won.kunta.revision});x.scene(a,R.scene);
 const pending=x.duel(a,{action:'invite',target:b}).duel,active=x.duel(b,{action:'accept',duelId:pending.id});
 assert.equal(active.yinweiDuels.preparation.combatMode,'kunta');assert.equal(active.yinweiDuels.preparation.own.combat.maxHp,60);
 assert.equal(active.duel.combatMode,undefined);assert.equal(active.duel.rulesVersion,undefined);
 for(const fighter of active.duel.fighters){assert.equal(fighter.hp,R.maxHp);assert.equal(fighter.maxHp,R.maxHp);for(const key of['level','combat','equipment','slots','attribute'])assert.equal(fighter[key],undefined);}
 const before=rows(x);read(x,a);read(x,b);assert.deepEqual(rows(x),before);
});

test('preview grants no accept/ready authority: only the recipient may accept and original strict fields/actions and reject/cancel remain',t=>{
 const {x,a,b}=pair(t),c=x.user('局外人'),pending=x.duel(a,{action:'invite',target:b,combatMode:'kunta'}).duel,before=rows(x);
 assert.throws(()=>x.duel(a,{action:'accept',duelId:pending.id}),{code:'DUEL_RECIPIENT'});
 assert.throws(()=>x.duel(c,{action:'accept',duelId:pending.id}),{code:'DUEL_NOT_FOUND'});
 assert.throws(()=>x.duel(b,{action:'cancel',duelId:pending.id}),{code:'DUEL_CHALLENGER'});
 for(const action of['ready','acceptReady'])assert.throws(()=>x.duel(a,{action,duelId:pending.id}),{code:'DUEL_ACTION'});
 for(const extra of[{ready:true},{actor:a},{server:1},{scene:R.scene},{combat:{maxHp:999}},{fighters:[]},{instanceId:'fake-private'}])assert.throws(()=>x.duel(b,{action:'accept',duelId:pending.id,...extra}),{code:'DUEL_FIELDS'});
 assert.deepEqual(rows(x),before);assert.equal(x.duel(b,{action:'reject',duelId:pending.id}).duel.status,'rejected');
 const next=x.duel(a,{action:'invite',target:b,combatMode:'kunta'}).duel;assert.equal(x.duel(a,{action:'cancel',duelId:next.id}).duel.status,'cancelled');
 assert.equal(x.count('yinwei_duel_locks'),0);assert.equal(x.count('yinwei_duel_completions'),0);
});

test('new preview does not stop original server countdown, natural HP progression or private two-participant completion',t=>{
 const {x,a,b}=pair(t),pending=x.duel(a,{action:'invite',target:b,combatMode:'kunta'}).duel,accepted=x.duel(b,{action:'accept',duelId:pending.id}).duel;
 const before=rows(x,{withoutDuels:true}),initialHp=accepted.fighters[1].hp;
 assert.throws(()=>x.input(a,pending.id,{attack:true}),{code:'DUEL_COUNTDOWN'});x.advance(R.countdownMs);assert.equal(read(x,a).current.phase,'fighting');
 let done,damaged=false;for(let n=0;n<100;n++){
  x.input(a,pending.id,{horizontal:1,attack:true});x.input(b,pending.id,{horizontal:-1});x.advance(100);const view=read(x,a);
  if(view.current){damaged ||= view.current.fighters[1].hp<initialHp;assert.ok(view.preparation.own.combat);}else{done=view.history.find(v=>v.id===pending.id);break;}
 }
 assert.equal(damaged,true);assert.equal(done.status,'completed');assert.equal(done.receipt.outcome,'won');assert.equal(done.reward,null);assert.equal(done.missionEligible,true);
 assert.equal(read(x,b).history.find(v=>v.id===pending.id).receipt.outcome,'lost');assert.equal(x.count('yinwei_duel_completions'),2);assert.equal(x.count('yinwei_duel_locks'),0);
 // A finished two-player Kunta match now writes exactly one separate map entry
 // per participant. Still compare every non-duel row, including the inventories.
 const drop={source:'duel',sourceId:pending.id,attempt:1,amount:1,pieces:1,time:done.endedAt};
 const data={revision:1,pieces:1,attempts:1,crafted:0,beanStep:0,keys:0,map:null,lastOpen:null,lastDrop:drop};
 const row=columns=>Object.assign(Object.create(null),columns);
 assert.deepEqual(before.dream_maps,[]);assert.deepEqual(before.dream_map_drops,[]);
 assert.deepEqual(before.kunta_fortune_marks,[]);assert.deepEqual(before.kunta_fortune_weeks,[]);
 const day=Math.floor((done.endedAt+8*3600000)/86400000),period=day-(day+3)%7;
 for(const [account,opponent,points] of [[a,b,2],[b,a,1]]){
  const match=read(x,account).history.find(v=>v.id===pending.id);
  assert.deepEqual(match.fortune,{points});
  before.kunta_fortune_marks.push(row({account,opponent,kind:'duel',source:pending.id,day,at:done.endedAt,points}));
  before.kunta_fortune_weeks.push(row({account,period,points,updated:done.endedAt}));
  assert.equal(match.reward,null);assert.deepEqual(match.mapDrop,drop);
  before.dream_map_drops.push(row({account,source:'duel',source_id:pending.id,attempt:1,detail:JSON.stringify(drop)}));
  before.dream_maps.push(row({account,data:JSON.stringify(data)}));
 }
 assert.deepEqual(rows(x,{withoutDuels:true}),before,'the existing typed duel receipts do not award gear, XP or money');
});
