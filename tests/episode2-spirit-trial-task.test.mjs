import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createStore} from '../server/store.mjs';
import {MISSIONS,CITIZEN_LEVEL_XP,citizenState} from '../server/mission-catalog.mjs';
import {SPIRIT_RULES as R,xpForLevel} from '../server/spirit-catalog.mjs';

const reject=(fn,code)=>assert.throws(fn,error=>error.code===code);
function fixture(t){
  const players=new Map(),getLiveActor=a=>players.get(a);
  function live(account,patch){players.set(account,patch&&{scene:profile(account).scene,server:1,owner:account,...patch});}
  function go(account,scene){store.savePosition(account,{scene,visitOwner:account,server:1});live(account,{});}
  const directory=mkdtempSync(join(tmpdir(),'box-spirit-trial-task-')),filename=join(directory,'world.sqlite');let time=2000000000000,store=createStore({filename,now:()=>time,getLiveActor});
  const db=new DatabaseSync(filename);db.exec('PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000');
  t.after(()=>{db.close();store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));assert.ok(directory.startsWith(join(tmpdir(),'box-spirit-trial-task-')));rmSync(directory,{recursive:true,force:true});assert.equal(existsSync(directory),false);});
  const sql=(statement,...args)=>db.prepare(statement).get(...args),run=(statement,...args)=>db.prepare(statement).run(...args);
  const profile=account=>store.getProfile(account);
  function user(){return store.createUser({name:'隔离试炼盒子',passwordHash:'scrypt$isolated-unused-test-hash'}).account;}
  // Only LV9 and already-claimed prerequisite missions are seeded, in this new
  // temporary DB. Actual 1014 accept/dialogues, hatch and every turn use stores.
  function prepare(account){
    const p=profile(account);p.server=1;p.scene='spiritRoom';p.visitOwner='';p.coins=3000;p.citizen=citizenState({xp:CITIZEN_LEVEL_XP[8]});run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),account);
    const data={version:1,activeId:null,step:0,dialogueIndex:0,points:{},claimed:MISSIONS.slice(0,MISSIONS.findIndex(m=>m.id==='1014')).map(m=>m.id),acceptedAt:null,readyAt:null,tutorial:{moved:false,changedScene:false,acknowledged:false}};
    run('INSERT INTO mission_progress VALUES(?,?,?)',account,JSON.stringify(data),time);
  }
  const active=account=>store.getMissions(account).missions.active;
  const talk=(account,index)=>store.missionAction(account,{action:'dialogue',missionId:'1014',step:1,dialogueIndex:index});
  function accept(account){store.missionAction(account,{action:'accept',missionId:'1014'});}
  function ready(account){accept(account);talk(account,0);talk(account,1);assert.equal(active(account).step,2);}
  function hatch(account,id='numbMonkey'){const egg=store.chooseStarterEgg(account,id).egg;time+=R.hatchMs;return store.spiritAction(account,{action:'hatch',eggId:egg.eggId}).hatched;}
  const action=(account,body)=>store.spiritAction(account,body);
  function rest(account,instanceId){const row=profile(account).inventory.spirits.find(row=>row.instanceId===instanceId);if(row.hp<row.stats.maxHp||row.mp<row.stats.maxMp)return action(account,{action:'rest',instanceId});}
  const start=(account,instanceId,mode='trial')=>action(account,{action:'startFight',instanceId,mode}).fight;
  const turn=(account,f,move=f.player.mp>=12?'element':'attack')=>action(account,{action:'fightTurn',fightId:f.fightId,expectedTurn:f.turn,move});
  function finish(account,f,move){let result;for(let safety=0;f.status==='active'&&safety<60;safety++){result=turn(account,f,move);f=result.spirits.fight;}assert.notEqual(f.status,'active');return result;}
  const snapshot=()=>JSON.stringify(['users','spirit_state','spirit_trial_starts','spirit_trial_results','mission_progress','mission_receipts'].map(table=>db.prepare('SELECT '+(table==='users'?'account,profile,created_at,updated_at':'*')+' FROM '+table+' ORDER BY rowid').all()));
  const count=table=>sql('SELECT COUNT(*) n FROM '+table).n;
  const proof=f=>({fightId:f.fightId,instanceId:f.instanceId,receiptId:f.trialCompletion.receiptId});
  return {db,sql,run,go,live,user,prepare,ready,accept,talk,hatch,profile,active,action,rest,start,turn,finish,snapshot,count,proof,advance(ms){time+=ms;},get store(){return store;},reopen(){store.close();store=createStore({filename,now:()=>time,getLiveActor});}};
}

test('1014 two ordered elder dialogues and a real owned trial win advance only step two, retaining existing 5 coins/15 XP',t=>{
  const x=fixture(t),a=x.user();x.prepare(a);const row=x.hatch(a);x.accept(a);reject(()=>x.talk(a,1),'MISSION_STEP');x.talk(a,0);assert.equal(x.active(a).step,1);x.talk(a,1);
  const before=x.profile(a),f=x.start(a,row.instanceId);x.store.savePosition(a,{scene:'spiritRoom',visitOwner:a});const result=x.finish(a,f),battle=result.spirits.fight,c=battle.trialCompletion;
  assert.equal(battle.status,'won');assert.ok(battle.turn>0);assert.equal(battle.enemy.hp,0);assert.ok(battle.player.hp>0);assert.equal(c.taskEligible,true);assert.equal(c.rulesVersion,'local-spirit-trial-result-v1');assert.equal(c.receiptId,'spirit-trial:'+f.fightId);
  assert.deepEqual(battle.reward,{coins:5,xp:15,levels:0,limited:false});assert.equal(result.profile.coins,before.coins+5);assert.equal(result.profile.inventory.spirits[0].xp,15);assert.deepEqual(result.profile.citizen,before.citizen);assert.deepEqual(result.profile.inventory.items,before.inventory.items);assert.equal(x.active(a).step,3);assert.equal(x.active(a).status,'active');
  assert.equal(x.count('spirit_trial_starts'),1);assert.equal(x.count('spirit_trial_results'),1);assert.deepEqual({...x.sql('SELECT event_id,kind FROM mission_receipts WHERE account=?',a)},{event_id:c.receiptId,kind:'spiritTrial'});reject(()=>x.store.missionAction(a,{action:'claim',missionId:'1014'}),'MISSION_INCOMPLETE');
});

test('tutorial win and natural trial loss create no trial completion or task progress',t=>{
  const x=fixture(t),a=x.user();x.prepare(a);x.ready(a);const row=x.hatch(a),tutorial=x.finish(a,x.start(a,row.instanceId,'tutorial'));
  assert.equal(tutorial.spirits.fight.status,'won');assert.deepEqual(tutorial.spirits.fight.reward,{coins:0,xp:20,levels:0,limited:false});assert.equal(tutorial.spirits.fight.trialCompletion,undefined);assert.equal(x.count('spirit_trial_results'),0);assert.equal(x.active(a).step,2);
  // An injured starting HP is an explicit fixture precondition, never a client
  // supplied outcome. The unchanged enemy computes the actual losing turn.
  const injured=x.profile(a);injured.inventory.spirits[0].hp=1;x.run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(injured),a);const lost=x.finish(a,x.start(a,row.instanceId),'attack');assert.equal(lost.spirits.fight.status,'lost');assert.equal(lost.spirits.fight.player.hp,0);assert.equal(lost.spirits.fight.reward,null);assert.equal(lost.spirits.fight.trialCompletion,undefined);assert.equal(x.profile(a).inventory.spirits[0].xp,20);assert.equal(x.active(a).step,2);assert.equal(x.count('mission_receipts'),0);assert.equal(x.count('spirit_trial_results'),0);
});

test('abandon and server-time expiry cannot generate reward, completion or a task point',t=>{
  const x=fixture(t),a=x.user();x.prepare(a);x.ready(a);const row=x.hatch(a),coins=x.profile(a).coins,f=x.start(a,row.instanceId);x.turn(a,f);x.action(a,{action:'abandonFight',fightId:f.fightId});
  assert.equal(x.profile(a).coins,coins);assert.equal(x.profile(a).inventory.spirits[0].xp,0);assert.equal(x.active(a).step,2);assert.equal(x.count('spirit_trial_results'),0);
  x.action(a,{action:'rest',instanceId:row.instanceId});const second=x.start(a,row.instanceId);x.advance(R.fightExpiryMs);assert.equal(x.store.getSpirits(a).spirits.fight.status,'abandoned');const expired=x.snapshot();reject(()=>x.turn(a,second),'FIGHT_FINISHED');assert.equal(x.snapshot(),expired);assert.equal(x.count('mission_receipts'),0);assert.equal(x.count('spirit_trial_results'),0);
});

test('forged successes, results, foreign accounts and another owned instance cannot substitute for a same-database win',t=>{
  const x=fixture(t),a=x.user(),b=x.user();x.prepare(a);x.prepare(b);x.ready(a);x.ready(b);const own=x.hatch(a),foreign=x.hatch(b),otherEgg=x.action(a,{action:'buyEgg',id:'dropBaby'}).egg;x.advance(R.hatchMs);const other=x.action(a,{action:'hatch',eggId:otherEgg.eggId}).hatched;
  const foreignWin=x.finish(b,x.start(b,foreign.instanceId)).spirits.fight,stable=x.snapshot();
  reject(()=>x.start(a,foreign.instanceId),'SPIRIT_NOT_OWNED');reject(()=>x.turn(a,foreignWin),'FIGHT_NOT_FOUND');
  for(const action of ['trial','treasure'])reject(()=>x.store.recordTrustedAction(a,'spiritAction',{action,instanceId:own.instanceId,receiptId:'invented-success',success:true}),'MISSION_EVIDENCE');
  for(const proof of [{fightId:'invented-fight',instanceId:own.instanceId,receiptId:'invented-win'},x.proof(foreignWin),{...x.proof(foreignWin),instanceId:other.instanceId}])reject(()=>x.store.recordTrustedAction(a,'spiritTrial',proof),'MISSION_EVIDENCE');
  reject(()=>x.action(a,{action:'startFight',instanceId:own.instanceId,mode:'trial',result:'won'}),'SPIRIT_FIELDS');assert.equal(x.snapshot(),stable);assert.equal(x.active(a).step,2);
  const ownWin=x.finish(a,x.start(a,own.instanceId)).spirits.fight,after=x.snapshot();reject(()=>x.store.recordTrustedAction(a,'spiritTrial',{...x.proof(ownWin),instanceId:other.instanceId}),'MISSION_EVIDENCE');assert.equal(x.snapshot(),after);
});

test('unread dialogue, victory before acceptance, and leaving the required room cannot later backfill the task',t=>{
  const x=fixture(t),a=x.user();x.prepare(a);const row=x.hatch(a),early=x.finish(a,x.start(a,row.instanceId)).spirits.fight;assert.equal(early.trialCompletion.taskEligible,false);x.accept(a);x.talk(a,0);x.action(a,{action:'rest',instanceId:row.instanceId});const unread=x.finish(a,x.start(a,row.instanceId)).spirits.fight;assert.equal(unread.trialCompletion.taskEligible,false);assert.equal(x.active(a).step,1);x.talk(a,1);
  let stable=x.snapshot();for(const f of [early,unread]){reject(()=>x.store.recordTrustedAction(a,'spiritTrial',x.proof(f)),'MISSION_EVIDENCE');assert.equal(x.snapshot(),stable);}assert.equal(x.active(a).step,2);
  x.action(a,{action:'rest',instanceId:row.instanceId});const f=x.start(a,row.instanceId);x.store.savePosition(a,{scene:'coffee2'});const outside=x.finish(a,f).spirits.fight;assert.equal(outside.status,'won');assert.equal(outside.reward.coins,5);assert.equal(outside.trialCompletion.taskEligible,false);assert.equal(x.active(a).step,2);x.store.savePosition(a,{scene:'spiritRoom'});stable=x.snapshot();x.store.getSpirits(a);x.store.getMissions(a);reject(()=>x.store.recordTrustedAction(a,'spiritTrial',x.proof(outside)),'MISSION_EVIDENCE');assert.equal(x.snapshot(),stable);assert.equal(x.count('mission_receipts'),0);
  x.rest(a,row.instanceId);assert.equal(x.finish(a,x.start(a,row.instanceId)).spirits.fight.trialCompletion.taskEligible,true);assert.equal(x.active(a).step,3);
});

test('a consumed real completion, finished-turn retry and reads persist through restart without repeated currency, XP or task receipts',t=>{
  const x=fixture(t),a=x.user();x.prepare(a);x.ready(a);const row=x.hatch(a),f=x.finish(a,x.start(a,row.instanceId)).spirits.fight,committed=x.snapshot();
  assert.equal(x.store.recordTrustedAction(a,'spiritTrial',x.proof(f)).changed,false);reject(()=>x.turn(a,f),'FIGHT_FINISHED');x.store.getSpirits(a);x.store.getMissions(a);assert.equal(x.snapshot(),committed);x.reopen();assert.deepEqual(x.store.getSpirits(a).spirits.fight.trialCompletion,f.trialCompletion);assert.equal(x.active(a).step,3);assert.equal(x.store.recordTrustedAction(a,'spiritTrial',x.proof(f)).changed,false);assert.equal(x.snapshot(),committed);
});

test('legacy in-progress and historical won fights keep existing rewards/state without lazy completion backfill',t=>{
  const x=fixture(t),a=x.user();x.prepare(a);x.ready(a);const row=x.hatch(a),f=x.start(a,row.instanceId),data=JSON.parse(x.sql('SELECT data FROM spirit_state WHERE account=?',a).data);delete data.fight.trialOrigin;x.run('UPDATE spirit_state SET data=? WHERE account=?',JSON.stringify(data),a);x.run('DELETE FROM spirit_trial_starts WHERE fight_id=?',f.fightId);x.reopen();
  const old=x.finish(a,data.fight).spirits.fight;assert.equal(old.status,'won');assert.equal(old.reward.coins,5);assert.equal(old.reward.xp,15);assert.equal(old.trialCompletion,undefined);assert.equal(x.active(a).step,2);assert.equal(x.count('spirit_trial_results'),0);const stable=x.snapshot();x.reopen();x.store.getSpirits(a);x.store.getMissions(a);assert.equal(x.snapshot(),stable);
});

test('daily trial economic limit still allows a real win receipt without extra coins or XP',t=>{
  const x=fixture(t),a=x.user();x.prepare(a);x.ready(a);const row=x.hatch(a);x.store.getSpirits(a);const data=JSON.parse(x.sql('SELECT data FROM spirit_state WHERE account=?',a).data);data.trialRewards={day:Math.floor(2000000005000/86400000),count:R.maxDailyTrialRewards};x.run('INSERT INTO spirit_state VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data',a,JSON.stringify(data),2000000005000);const before=x.profile(a),result=x.finish(a,x.start(a,row.instanceId));assert.deepEqual(result.spirits.fight.reward,{coins:0,xp:0,levels:0,limited:true});assert.equal(result.profile.coins,before.coins);assert.equal(result.profile.inventory.spirits[0].xp,0);assert.equal(x.active(a).step,3);assert.equal(x.count('spirit_trial_results'),1);
});

test('result insert, mission hook and profile persistence failures roll back the natural final turn and permit an ordinary retry',async t=>{
  for(const failure of ['result','hook','profile'])await t.test(failure,sub=>{
    const x=fixture(sub),a=x.user();x.prepare(a);x.ready(a);const row=x.hatch(a);let f=x.start(a,row.instanceId);
    // Approach victory using real prior turns. The next elemental hit has at
    // least 25 damage under existing level-one fire stats, for every random roll.
    while(f.enemy.hp>28)f=x.turn(a,f).spirits.fight;if(f.enemy.hp>25)f=x.turn(a,f,'attack').spirits.fight;assert.equal(f.status,'active');assert.ok(f.enemy.hp<=25);
    const trigger=failure==='result'?'BEFORE INSERT ON spirit_trial_results':failure==='hook'?"BEFORE INSERT ON mission_receipts WHEN NEW.kind='spiritTrial'":"BEFORE UPDATE ON users WHEN EXISTS(SELECT 1 FROM spirit_trial_results)";
    x.db.exec("CREATE TRIGGER injected_trial_failure "+trigger+" BEGIN SELECT RAISE(ABORT,'injected trial failure'); END");const stable=x.snapshot();assert.throws(()=>x.turn(a,f),/injected trial failure/);assert.equal(x.snapshot(),stable);assert.equal(x.count('spirit_trial_results'),0);assert.equal(x.active(a).step,2);x.db.exec('DROP TRIGGER injected_trial_failure');const result=x.turn(a,f);assert.equal(result.spirits.fight.status,'won');assert.equal(x.active(a).step,3);assert.equal(x.count('spirit_trial_results'),1);assert.equal(x.count('mission_receipts'),1);
  });
});

test('1047 本人从试炼画像开战，真实胜利也能通过 1014；寻宝仍须回小屋',t=>{
  const x=fixture(t),a=x.user();x.prepare(a);const row=x.hatch(a);x.ready(a);
  x.go(a,'spriteTrial');const f=x.start(a,row.instanceId);
  const r=x.finish(a,f);assert.equal(r.spirits.fight.trialCompletion.taskEligible,true);
  assert.equal(x.active(a).step,3);assert.equal(r.spirits.rescue.cleared.length,0);
  assert.equal(x.count('mission_receipts'),1);assert.equal(r.profile.scene,'spriteTrial');
});

test('四宫殿按本地地图出战；普通模式、逃跑、跨图、冒用房主和伪造胜利不能开封',t=>{
  const x=fixture(t),a=x.user();x.prepare(a);const row=x.hatch(a);x.ready(a);
  const save=()=>x.action(a,{action:'rescueMino'});
  reject(save,'SHRINE_LOCATION');
  x.go(a,'trialWater');
  reject(()=>x.action(a,{action:'startFight',instanceId:row.instanceId,mode:'trial',shrine:{advantage:true}}),'SPIRIT_FIELDS');
  const f=x.start(a,row.instanceId);assert.equal(f.enemy.id,'dropBaby');assert.equal(f.shrine.advantage,false);
  const after=x.action(a,{action:'abandonFight',fightId:f.fightId});assert.deepEqual(after.spirits.rescue.cleared,[]);
  x.rest(a,row.instanceId);assert.deepEqual(x.finish(a,x.start(a,row.instanceId,'tutorial')).spirits.rescue.cleared,[]);
  x.rest(a,row.instanceId);x.go(a,'trialWood');
  const battle=x.start(a,row.instanceId);assert.equal(battle.shrine.advantage,true);
  for(const mismatch of [{scene:'trialFire'},{owner:'9567231'},{server:2},null]){
    x.live(a,mismatch);const before=x.snapshot();reject(()=>x.turn(a,battle),'SHRINE_LOCATION');assert.equal(x.snapshot(),before);
  }
  x.go(a,'spriteTrial');reject(()=>x.turn(a,battle),'SHRINE_LOCATION');
  x.go(a,'trialWood');
  const result=x.finish(a,battle);
  assert.equal(result.spirits.fight.shrine.acquired,'木');assert.equal(result.spirits.fight.trialCompletion.taskEligible,false);
  assert.equal(x.active(a).step,2);assert.deepEqual(result.spirits.rescue.cleared,['trialWood']);
  x.go(a,'trialCave');reject(save,'SHRINE_SEALS');reject(()=>x.action(a,{action:'rescueMino',cleared:true}),'SPIRIT_FIELDS');
});

test('营救米诺：四印记跨重启保留，领奖和印记写入同一事务；重试、别人、重复挑战不重复发奖',t=>{
  const x=fixture(t),a=x.user(),b=x.user();x.prepare(a);x.prepare(b);const row=x.hatch(a);
  const save=()=>x.action(a,{action:'rescueMino'});
  for(const [scene,id] of [['trialFire','numbMonkey'],['trialWater','dropBaby'],['trialWood','seedBaby'],['trialThunder','thunderMice']]){
    x.go(a,scene);x.rest(a,row.instanceId);
    const f=x.start(a,row.instanceId);
    assert.equal(f.enemy.id,id);const win=x.finish(a,f);
    assert.equal(win.spirits.fight.status,'won');assert.ok(win.spirits.fight.shrine.acquired);
    reject(()=>x.turn(a,win.spirits.fight),'FIGHT_FINISHED');
    x.rest(a,row.instanceId);const more=x.finish(a,x.start(a,row.instanceId));
    assert.equal(more.spirits.fight.shrine.acquired,undefined);
    assert.deepEqual(more.spirits.rescue,win.spirits.rescue);
    if(scene==='trialWater')x.reopen();
  }
  x.go(a,'trialCave');x.go(b,'trialCave');
  reject(()=>x.action(b,{action:'rescueMino'}),'SHRINE_SEALS');
  const before=x.snapshot();
  x.db.exec("CREATE TRIGGER deny_rescue BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'模拟存档失败'); END");
  assert.throws(save,/模拟存档失败/);x.db.exec('DROP TRIGGER deny_rescue');
  assert.equal(x.snapshot(),before);
  const r=save();assert.equal(r.spirits.rescue.saved,true);assert.equal(r.medicinesGranted[0].count,1);
  const saved=x.snapshot();assert.equal(save().medicinesGranted,undefined);assert.equal(x.snapshot(),saved);
  x.reopen();assert.equal(x.store.getSpirits(a).spirits.medicines.find(row=>row.id==='vitality').count,1);
  assert.equal(x.store.getSpirits(b).spirits.rescue.saved,false);
});

test('1014 新开试炼跨到 34 级，旧 21 级封顶战斗保持开场数值并可正常核验回执',async t=>{
  for(const legacy of [false,true])await t.test(legacy?'旧上限':'新上限',sub=>{
    const x=fixture(sub),a=x.user();x.prepare(a);x.ready(a);const row=x.hatch(a),p=x.profile(a);
    p.inventory.spirits[0].xp=legacy?xpForLevel(21):xpForLevel(34)-15;
    x.run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),a);
    x.action(a,{action:'evolve',instanceId:row.instanceId});
    const first=x.start(a,row.instanceId);
    if(legacy){
      const q=x.profile(a),state=JSON.parse(x.sql('SELECT data FROM spirit_state WHERE account=?',a).data);
      const source=JSON.parse(x.sql('SELECT detail FROM spirit_trial_starts WHERE fight_id=?',first.fightId).detail);
      q.inventory.spirits[0].xp=xpForLevel(23);q.inventory.spirits[0].experienceToNextLevel=0;
      for(const origin of [state.fight.trialOrigin,source.origin,source.fight.trialOrigin])delete origin.levelCap;
      x.run('UPDATE spirit_trial_starts SET detail=? WHERE fight_id=?',JSON.stringify(source),first.fightId);
      x.run('UPDATE spirit_state SET data=? WHERE account=?',JSON.stringify(state),a);
      x.run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(q),a);
      x.reopen();assert.equal(x.store.getSpirits(a).profile.inventory.spirits[0].level,21);
    }
    const result=x.finish(a,first),f=result.spirits.fight;
    assert.equal(f.status,'won');assert.equal(f.reward.levels,legacy?0:1);assert.equal(x.active(a).step,3);
    assert.equal(x.count('mission_receipts'),1);
    assert.equal(x.store.getSpirits(a).profile.inventory.spirits[0].level,legacy?23:34);
    const after=x.snapshot();
    assert.equal(x.store.recordTrustedAction(a,'spiritTrial',x.proof(f)).changed,false);
    assert.equal(x.snapshot(),after);
  });
});

test('开赛锁定北京时间 13:00–17:00，跨边界和重启后只翻倍试炼经验，不翻币或重复交 1014',t=>{
  for(const [hour,ms,rate] of [[13,-1,1],[13,0,2],[17,-1,2],[17,0,1]]){
    const x=fixture(t),a=x.user();x.prepare(a);const row=x.hatch(a);x.ready(a);
    x.advance(Date.UTC(2033,4,18,hour-8)+ms-2000000000000-R.hatchMs);
    const before=x.store.getSpirits(a),coins=before.profile.coins;
    assert.equal(before.spirits.event.remaining,20);assert.equal(before.spirits.event.active,rate===2);
    reject(()=>x.action(a,{action:'startFight',mode:'trial',instanceId:row.instanceId,xpRate:2}),'SPIRIT_FIELDS');
    const start=x.start(a,row.instanceId);assert.equal(start.trialOrigin.xpRate,rate);
    x.advance(1000);x.reopen();const result=x.finish(a,start),f=result.spirits.fight;
    assert.equal(f.status,'won');assert.equal(f.reward.xp,rate*15);assert.equal(f.reward.coins,5);
    assert.equal(result.profile.inventory.spirits[0].xp,rate*15);assert.equal(result.profile.coins,coins+5);
    assert.equal(result.spirits.event.remaining,19);assert.equal(x.active(a).step,3);
    assert.equal(x.count('mission_receipts'),1);
    const stable=x.snapshot();reject(()=>x.turn(a,f),'FIGHT_FINISHED');x.reopen();
    assert.equal(x.store.getSpirits(a).spirits.fight.reward.xp,rate*15);assert.equal(x.snapshot(),stable);
  }
});
test('双倍时间：教学和神殿不翻倍，试炼场翻倍；旧开赛记录、额度与原来的每日刷新边界兼容',t=>{
  const x=fixture(t),a=x.user();x.prepare(a);const row=x.hatch(a);
  x.advance(3600000*2);x.ready(a);
  const tutorial=x.finish(a,x.start(a,row.instanceId,'tutorial'));
  assert.equal(tutorial.spirits.fight.reward.xp,20);assert.equal(tutorial.spirits.event.remaining,20);
  x.rest(a,row.instanceId);x.go(a,'trialWood');
  const palace=x.finish(a,x.start(a,row.instanceId));assert.equal(palace.spirits.event.normal,false);assert.equal(palace.spirits.fight.reward.xp,15);
  x.rest(a,row.instanceId);x.go(a,'spriteTrial');
  const normal=x.finish(a,x.start(a,row.instanceId));assert.equal(normal.spirits.fight.reward.xp,30);assert.equal(normal.spirits.fight.reward.levels,1);
  assert.equal(x.active(a).step,3);
  x.rest(a,row.instanceId);x.go(a,'spiritRoom');const old=x.start(a,row.instanceId);
  x.run("UPDATE spirit_state SET data=json_remove(data,'$.fight.trialOrigin.xpRate','$.fight.trialOrigin.xpEndsAt') WHERE account=?",a);
  x.run("UPDATE spirit_trial_starts SET detail=json_remove(detail,'$.origin.xpRate','$.fight.trialOrigin.xpRate','$.origin.xpEndsAt','$.fight.trialOrigin.xpEndsAt') WHERE fight_id=?",old.fightId);
  assert.equal(x.finish(a,old).spirits.fight.reward.xp,15);
  x.rest(a,row.instanceId);x.run("UPDATE spirit_state SET data=json_set(data,'$.trialRewards.count',20) WHERE account=?",a);
  const capped=x.finish(a,x.start(a,row.instanceId));
  assert.equal(capped.spirits.event.remaining,0);assert.deepEqual(capped.spirits.fight.reward,{coins:0,xp:0,levels:0,limited:true});
  x.advance(capped.spirits.event.resetAt-capped.serverTime);assert.equal(x.store.getSpirits(a).spirits.event.remaining,20);
});

function nurseryBoss(t,hour=14,offset=0,day=20){
  const x=fixture(t),a=x.user();x.prepare(a);const row=x.hatch(a);x.ready(a);x.go(a,'spiritRoom');
  x.advance(Date.UTC(2026,11,day,hour-8)+offset-2000000000000-R.hatchMs);
  const read=()=>x.store.getSpirits(a).spirits;
  return {x,a,row,read,start:()=>x.start(a,row.instanceId,'boss')};
}

test('小屋首领：开战时段、本人房间和刚好跨场，胜利只给蛋且不推进普通试炼',t=>{
  const {x,a,row,read,start}=nurseryBoss(t,12,-1);
  assert.equal(read().boss.id,'iceCone');
  reject(start,'BOSS_TIME');x.advance(1);
  x.live(a,null);reject(start,'BOSS_LOCATION');
  x.live(a,{owner:'other'});reject(start,'BOSS_LOCATION');
  x.live(a,{server:2});reject(start,'BOSS_LOCATION');
  x.live(a,{spiritInteraction:true});reject(start,'SPIRIT_BUSY');
  x.go(a,'spriteTrial');reject(start,'BOSS_LOCATION');
  x.go(a,'spiritRoom');x.advance(3*3600000-1);
  reject(()=>x.action(a,{action:'startFight',mode:'boss',id:'luckyCat',instanceId:row.instanceId}),'SPIRIT_FIELDS');
  const coins=x.profile(a).coins,f=start();
  assert.equal(f.mode,'boss');assert.equal(f.enemy.id,'iceCone');assert.equal(f.trialOrigin,undefined);
  x.live(a,{scene:'coffee2'});reject(()=>x.turn(a,f),'BOSS_LOCATION');assert.equal(read().fight.turn,0);
  x.live(a,{});x.advance(5000);x.reopen();
  const result=x.finish(a,read().fight),end=result.spirits.fight;
  assert.equal(end.status,'won');assert.equal(end.trialCompletion,undefined);assert.equal(end.reward.id,'iceCone');
  assert.equal(x.count('spirit_trial_starts'),0);assert.equal(x.count('mission_receipts'),0);assert.equal(x.active(a).step,2);
  assert.equal(result.profile.coins,coins);assert.equal(result.spirits.event.remaining,20);assert.equal(result.spirits.owned[0].xp,0);
  x.reopen();assert.equal(read().boss.claimed,true);
  const {eggId}=end.reward,after=x.snapshot();reject(()=>x.turn(a,end),'FIGHT_FINISHED');assert.equal(x.snapshot(),after);
  assert.equal(read().eggs[0].eggId,eggId);assert.equal(read().eggs[0].startedAt,null);assert.equal(read().eggs[0].starter,false);
  x.action(a,{action:'startHatch',eggId});x.advance(R.hatchMs);
  const pet=x.action(a,{action:'hatch',eggId}).hatched;
  assert.equal(pet.name,'冰冰小甜筒');assert.equal(pet.location,'storage');assert.equal(pet.height,66);assert.equal(pet.weight,43);
  const instanceId=pet.instanceId;x.action(a,{action:'carry',instanceId});x.action(a,{action:'follow',instanceId});
  assert.equal(x.profile(a).spiritInstance,instanceId);
  reject(()=>x.action(a,{action:'evolve',instanceId}),'SPIRIT_NO_EVOLUTION');
  assert.ok(read().discovered.includes(pet.id));assert.equal(read().eggs.length,0);
  const trial=x.finish(a,x.start(a,instanceId));
  assert.equal(trial.spirits.fight.status,'won');assert.equal(x.active(a).step,3);
});

test('首领每日一次、时段两端、次日换蛋，不能绕开活动购买或当新手领取',t=>{
  for(const [day,id] of [[18,'teddyBear'],[19,'luckyCat'],[20,'iceCone']]){
    const {x,a,row,read,start}=nurseryBoss(t,12,0,day);
    const b=x.user();
    reject(()=>x.store.chooseStarterEgg(b,id),'INVALID_SPIRIT');
    reject(()=>x.action(a,{action:'buyEgg',id}),'INVALID_SPIRIT');
    assert.equal(read().boss.id,id);
    const proof=x.finish(a,start()).spirits.fight;
    assert.equal(proof.status,'won');assert.equal(proof.reward.id,id);
    assert.equal(x.store.getSpirits(b).spirits.eggs.length,0);x.reopen();reject(start,'BOSS_CLAIMED');
    x.advance(24*3600000);assert.notEqual(read().boss.id,id);assert.equal(read().boss.claimed,false);
    x.rest(a,row.instanceId);const next=start();
    x.action(a,{action:'abandonFight',fightId:next.fightId});assert.equal(read().boss.claimed,false);
    x.advance(3*3600000);reject(start,'BOSS_TIME');assert.equal(read().eggs.length,1);
  }
});

test('首领战预留仓位；过期、认输或落败不扣次数，不生成蛋',t=>{
  const {x,a,row,read,start}=nurseryBoss(t);
  const first=start(),record=JSON.parse(x.sql('SELECT data FROM spirit_state WHERE account=?',a).data);
  record.eggs=Array.from({length:R.maxOwned-2},(_,i)=>({eggId:'slot-'+i,manual:true,id:'seedBaby',startedAt:null,readyAt:null}));
  x.run('UPDATE spirit_state SET data=? WHERE account=?',JSON.stringify(record),a);
  const buy=()=>x.action(a,{action:'buyEgg',id:'seedBaby',incubation:'manual'});
  const before=x.snapshot();reject(buy,'SPIRIT_CAPACITY');assert.equal(x.snapshot(),before);
  x.action(a,{action:'abandonFight',fightId:first.fightId});const second=start();
  x.advance(R.fightExpiryMs);assert.equal(read().fight.status,'abandoned');assert.equal(read().boss.claimed,false);
  reject(()=>x.turn(a,second),'FIGHT_FINISHED');
  const profile=x.profile(a);profile.inventory.spirits[0].hp=1;
  x.run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(profile),a);
  const lost=x.finish(a,start(),'attack').spirits.fight;assert.equal(lost.status,'lost');assert.equal(lost.reward,null);
  assert.equal(read().boss.claimed,false);assert.equal(read().eggs.length,R.maxOwned-2);
  x.rest(a,row.instanceId);buy();reject(start,'SPIRIT_CAPACITY');assert.equal(read().boss.claimed,false);
});

test('小屋试炼之塔：真实七层战，越层、旧开场、重复结算不掉宝，跨重启保留记录',t=>{
  const {x,a,row,read}=nurseryBoss(t);
  const req={action:'startFight',instanceId:row.instanceId,mode:'tower',week:read().tower.start};
  const start=floor=>x.action(a,{...req,floor}).fight;
  assert.equal(req.week,Date.parse('2026-12-14T00:00:00+08:00'));reject(()=>start(2),'SPIRIT_TOWER_CHANGED');
  reject(()=>x.action(a,{...req,floor:1,xp:9}),'SPIRIT_FIELDS');
  reject(()=>x.action(a,{...req,floor:1,mode:'trial'}),'SPIRIT_FIELDS');
  let xp=0;
  for(let i=1;i<=7;i++){
    x.rest(a,row.instanceId);
    const coins=x.profile(a).coins,startXp=read().owned[0].xp;
    const f=start(i);
    assert.equal(f.tower.floor,i);assert.equal(f.trialOrigin,undefined);
    assert.equal(f.boss,undefined);assert.equal(f.enemy.id,read().tower.floors[i-1].id);
    if(i===1){
      x.live(a,{owner:'someone'});const baseline=x.snapshot();
      reject(()=>x.turn(a,f),'BOSS_LOCATION');assert.equal(x.snapshot(),baseline);x.live(a,{});
    }
    if(i===3){x.turn(a,f);x.reopen();}
    const result=x.finish(a,read().fight),won=result.spirits.fight;
    assert.equal(won.status,'won');assert.equal(won.reward.floor,i);assert.equal(won.reward.top,i===7);
    assert.equal(won.reward.xp,9+i*3);assert.equal(result.profile.coins,coins);
    xp+=won.reward.xp;assert.equal(result.spirits.owned[0].xp,startXp+won.reward.xp);
    const after=x.snapshot();reject(()=>x.turn(a,won),'FIGHT_FINISHED');assert.equal(x.snapshot(),after);
    if(i<7)reject(()=>start(i),'SPIRIT_TOWER_CHANGED');
    x.reopen();assert.equal(read().tower.cleared,i);assert.equal(read().tower.record,i);
  }
  const end=read();assert.equal(end.owned[0].xp,xp);assert.equal(xp,147);
  assert.equal(end.medicines.find(m=>m.id==='vitality').count,2);
  assert.equal(end.event.remaining,20);assert.equal(end.boss.claimed,false);assert.equal(end.eggs.length,0);
  assert.equal(x.count('spirit_trial_starts'),0);assert.equal(x.active(a).step,2);
  reject(()=>start(8),'SPIRIT_TOWER_DONE');
  x.advance(10*3600000);assert.equal(read().tower.cleared,0);assert.equal(read().tower.record,7);
  reject(()=>start(1),'SPIRIT_TOWER_CHANGED');
  req.week=read().tower.start;assert.equal(start(1).tower.floor,1);
});
test('试炼之塔：周日晚开场跨周结算只入旧周，离开、失败和过期不跳层',t=>{
  const {x,a,row,read}=nurseryBoss(t,24,-1);
  const start=()=>x.action(a,{action:'startFight',instanceId:row.instanceId,mode:'tower',floor:1,week:read().tower.start}).fight;
  const f=start();x.advance(2);x.reopen();
  const win=x.finish(a,read().fight);assert.equal(win.spirits.tower.record,1);
  assert.equal(win.spirits.tower.cleared,0);assert.notEqual(win.spirits.tower.start,f.tower.start);
  x.rest(a,row.instanceId);const again=start();x.action(a,{action:'abandonFight',fightId:again.fightId});
  assert.equal(read().tower.cleared,0);start();x.advance(R.fightExpiryMs);assert.equal(read().fight.status,'abandoned');
  const user=x.profile(a);user.inventory.spirits[0].hp=1;
  x.run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(user),a);
  assert.equal(x.finish(a,start()).spirits.fight.status,'lost');assert.equal(read().tower.cleared,0);
  assert.equal(read().owned[0].xp,12);assert.equal(read().tower.record,1);
});

for(const rate of [1,2])test('魔镜六地 33 个独立光点，经验 ×'+rate+' · 整图首胜送药，跨站刷新不重复',async t=>{
  const {mirrors}=await import('../server/echoes.mjs');
  const {x,a,row,read}=nurseryBoss(t,rate===2?14:12);
  assert.equal(read().mirror,undefined);
  const start=point=>x.action(a,{action:'startFight',mode:'mirror',point,instanceId:row.instanceId}).fight;
  let won=0,bottles=0,earned=0;
  const amounts={seedBaby:12,dropBaby:14,numbMonkey:16,thunderMice:18,teddyBear:20,iceCone:22,luckyCat:24};
  const seen=new Set();
  for(const map of mirrors){
    x.go(a,map.scene);
    const {mirror}=read();
    if(map.keys[0].startsWith('echo')){
      assert.equal(mirror,undefined);reject(()=>start(map.keys[0]),'MIRROR_ROOM');continue;
    }
    assert.equal(mirror.won,won);assert.equal(mirror.total,33);
    assert.deepEqual(mirror.entries.map(e=>e.key),map.keys);
    let subtotal=0;
    assert.equal(mirror.double,rate===2);
    const total=mirror.entries.reduce((s,e)=>s+amounts[e.id]*rate,0);
    assert.equal(mirror.earnedXp,0);assert.equal(mirror.remainingXp,total);
    for(const [i,key] of map.keys.entries()){
      x.rest(a,row.instanceId);
      const coins=x.profile(a).coins;
      const f=start(key);
      assert.equal(f.mirror.number,i+1);assert.equal(f.mirror.scene,map.scene);
      assert.equal(f.trialOrigin,undefined);assert.equal(f.shrine,undefined);
      assert.equal(f.enemy.id,mirror.entries[i].id);
      if(!won){x.turn(a,f);x.reopen();assert.equal(read().fight.turn,1);}
      const {spirits,profile}=x.finish(a,read().fight);
      const end=spirits.fight;
      const amount=amounts[f.enemy.id]*rate;seen.add(f.enemy.id);
      assert.equal(f.mirror.xpRate,rate);assert.equal(end.reward.xpRate,rate);
      assert.equal(spirits.mirror.entries[i].xpRate,rate);
      assert.equal(mirror.entries[i].xp,amount);assert.equal(f.mirror.xp,amount);
      assert.equal(end.status,'won',key);assert.equal(end.reward.xp,amount);
      assert.equal(f.mirror.bonus.egg.id,f.enemy.id);
      assert.equal(f.mirror.bonus.eggChance,10+f.enemy.level);
      assert.deepEqual(spirits.mirror.entries[i].drop,end.reward.drop);
      if(end.reward.drop?.kind==='egg')assert.equal(end.reward.drop.id,f.enemy.id);
      if(end.reward.drop?.kind==='medicine')assert.ok(spirits.medicines.some(m=>m.id===end.reward.drop.id&&m.count>0));
      earned+=amount;subtotal+=amount;
      assert.equal(spirits.mirror.entries[i].xp,0);
      assert.equal(spirits.mirror.entries[i].earnedXp,amount);
      assert.equal(spirits.mirror.earnedXp,subtotal);assert.equal(spirits.mirror.remainingXp,total-subtotal);
      assert.equal(end.reward.won,++won);assert.equal(end.reward.bottle,i===map.keys.length-1);
      assert.equal(spirits.mirror.entries[i].won,true);
      assert.equal(spirits.mirror.won,won);assert.equal(spirits.owned[0].xp,earned);
      assert.equal(spirits.event.remaining,20);assert.equal(profile.coins,coins);
      const after=x.snapshot();reject(()=>x.turn(a,end),'FIGHT_FINISHED');
      reject(()=>start(key),'MIRROR_CLEARED');assert.equal(x.snapshot(),after);
    }
    assert.equal(read().medicines.find(row=>row.id==='vitality').count,++bottles);
    x.reopen();assert.equal(read().mirror.entries.every(e=>e.won),true);
  }
  const summary=x.store.getSpiritIntel(a);
  assert.equal(summary.total,33);assert.equal(summary.active,null);
  assert.deepEqual(summary.cleared,mirrors.flatMap(r=>r.keys.filter(k=>!k.startsWith('echo'))));
  assert.equal(seen.size,7);assert.equal(won,33);assert.equal(bottles,6);assert.equal(x.active(a).step,2);
  assert.equal(x.count('spirit_trial_starts'),0);assert.equal(x.count('mirror_finds'),0);
  x.store.savePosition(a,{scene:'mirrorWetland',server:2});
  x.live(a,{server:2});reject(()=>start('100001'),'MIRROR_CLEARED');
  const second=x.user('另一个精灵');x.prepare(second);x.go(second,'mirrorWetland');
  assert.equal(x.store.getSpirits(second).spirits.mirror.won,0);
});

test('镜像战绑定战场与站台，认输、过期、换场、重复回合不会点亮或改变回声簿',t=>{
  const {x,a,row,read}=nurseryBoss(t);
  const req={action:'startFight',mode:'mirror',point:'100001',instanceId:row.instanceId};
  const start=extra=>x.action(a,{...req,...extra}).fight;
  reject(()=>start(),'MIRROR_ROOM');x.go(a,'mirrorWetland');
  for(const point of [null,100001,'100001 ','100007','echo1038',{},['100001']])
    reject(()=>start({point}),'MIRROR_POINT');
  for(const extra of [{mode:'trial'},{reward:1},{xp:99},{floor:1},{scene:'mirrorWetland'}])
    reject(()=>start(extra),'SPIRIT_FIELDS');
  for(const live of [null,{scene:'mirrorBeach'},{server:2}]){x.live(a,live);reject(()=>start(),'MIRROR_ROOM');}
  x.live(a,{spiritInteraction:true});reject(()=>start(),'SPIRIT_BUSY');
  x.live(a,{});
  const first=start();assert.equal(first.mirror.advantage,true);
  const entry=x.snapshot();
  assert.deepEqual(x.store.getSpiritIntel(a),{account:a,active:{key:'100001',server:first.mirror.server},cleared:[],total:33});
  assert.equal(x.snapshot(),entry);
  x.turn(a,first);reject(()=>x.turn(a,first),'FIGHT_TURN');
  const pending=read().fight;
  x.go(a,'mirrorBeach');const other=x.snapshot();
  reject(()=>x.turn(a,pending),'MIRROR_ROOM');assert.equal(x.snapshot(),other);
  x.go(a,'mirrorWetland');x.live(a,{server:2});reject(()=>x.turn(a,pending),'MIRROR_ROOM');
  x.live(a,{});x.action(a,{action:'abandonFight',fightId:first.fightId});
  assert.equal(read().mirror.won,0);
  start();x.advance(R.fightExpiryMs);
  const timeout=x.snapshot();assert.equal(x.store.getSpiritIntel(a).active,null);assert.equal(x.snapshot(),timeout);
  assert.equal(read().fight.status,'abandoned');assert.equal(read().mirror.won,0);
  x.rest(a,row.instanceId);assert.equal(x.finish(a,start()).spirits.mirror.won,1);
  assert.equal(x.count('mirror_receipts'),0);assert.equal(x.count('spirit_trial_results'),0);
});

test('梦想礼包兑金钱猫：未领初始蛋、仓满和失败回滚，重试不多扣，孵化后仍能跟随和战斗',t=>{
  const x=fixture(t),a=x.user();x.prepare(a);x.go(a,'home');
  const before=x.profile(a),item=x.store.dreamCatalog().packs.find(r=>r.id==='dream-egg');
  const order={action:'exchange',itemId:item.id,requestId:'once-moneycat',confirmed:true,cost:item.cost};
  const exchange=(extra={})=>x.store.dreamAction(a,{...order,...extra});
  x.store.dreamAction(a,{action:'plant',text:'一只金钱猫',confirmed:true});
  const points=()=>x.store.getDream(a).dream.viewer.dreamValue;
  reject(()=>exchange(),'DREAM_POINTS_REQUIRED');
  x.run("UPDATE dream_gardens SET data=json_set(data,'$.dreamValue',?) WHERE account=?",2*item.cost,a);
  assert.equal(x.store.grantDreamEgg,undefined);
  reject(()=>exchange(),'DREAM_CHOOSE_STARTER');
  reject(()=>x.store.chooseStarterEgg(a,'moneyCat'),'INVALID_SPIRIT');
  const starter=x.store.chooseStarterEgg(a,'dropBaby','manual').egg;
  reject(()=>x.action(a,{action:'buyEgg',id:'moneyCat'}),'INVALID_SPIRIT');
  x.go(a,'1');reject(()=>exchange(),'DREAM_HOME_ONLY');x.go(a,'home');
  reject(()=>exchange({id:'moneyCat'}),'UNKNOWN_FIELD');
  reject(()=>exchange({cost:0}),'DREAM_WING_QUOTE');reject(()=>exchange({confirmed:false}),'DREAM_WING_QUOTE');
  const original=x.sql('SELECT data FROM spirit_state WHERE account=?',a).data;
  x.run('UPDATE spirit_state SET data=? WHERE account=?',JSON.stringify({...JSON.parse(original),eggs:Array(R.maxOwned).fill(starter)}),a);
  reject(()=>exchange(),'SPIRIT_CAPACITY');assert.equal(points(),item.cost*2);
  x.run('UPDATE spirit_state SET data=? WHERE account=?',original,a);
  x.db.exec("CREATE TRIGGER cancel_order BEFORE INSERT ON dream_exchanges BEGIN SELECT RAISE(ABORT,'cancel exchange');END;");
  assert.throws(()=>exchange(),/cancel exchange/);
  x.db.exec('DROP TRIGGER cancel_order');assert.equal(points(),item.cost*2);
  assert.equal(x.store.getSpirits(a).spirits.eggs.length,1);
  const r=exchange();assert.equal(r.exchange.destination,'孵化箱');assert.equal(r.replayed,false);
  assert.equal(r.profile.coins,before.coins);assert.deepEqual(r.profile.inventory.caps,before.inventory.caps);
  assert.equal(points(),item.cost);x.reopen();
  const repeated=exchange();assert.equal(repeated.replayed,true);assert.equal(repeated.receiptId,r.receiptId);
  assert.equal(repeated.exchange.destination,'孵化箱');
  reject(()=>exchange({requestId:'second-ticket'}),'DREAM_WING_OWNED');
  reject(()=>exchange({itemId:'10239',cost:12}),'DREAM_REQUEST_CONFLICT');
  const eggs=x.store.getSpirits(a).spirits.eggs;assert.equal(eggs.length,2);
  const target=eggs.find(row=>row.id==='moneyCat');assert.equal(target.manual,true);
  assert.equal(target.startedAt,null);assert.equal(target.starter,false);
  x.action(a,{action:'startHatch',eggId:target.eggId});x.advance(R.hatchMs);
  const hatch=x.action(a,{action:'hatch',eggId:target.eggId});
  const pet=hatch.hatched;assert.equal(pet.name,'金钱猫');assert.equal(pet.element,'thunder');
  assert.equal(pet.location,'storage');assert.equal(pet.evolutionLevel,null);
  assert.equal(hatch.medicinesGranted,undefined);
  const id=pet.instanceId;x.action(a,{action:'carry',instanceId:id});x.action(a,{action:'follow',instanceId:id});
  assert.equal(x.profile(a).spiritInstance,id);
  x.go(a,'spiritRoom');
  const f=x.start(a,id);assert.equal(f.player.id,'moneyCat');
  assert.equal(f.player.skills[0].name,'金币雷鸣');
  assert.equal(exchange().replayed,true);assert.equal(x.store.getSpirits(a).spirits.eggs.length,1);
  assert.equal(points(),item.cost);assert.equal(x.count('dream_exchanges'),1);
});

test('争霸赛 · 老玩家可复战，每周每点一次，不重发首胜经验和药；过期、放弃不计',t=>{
 const {x,a,row,read}=nurseryBoss(t,12,0,21);
 x.go(a,'mirrorWetland');
 const fight=key=>x.action(a,{action:'startFight',mode:'mirror',point:key,instanceId:row.instanceId}).fight;
 const beat=key=>{x.rest(a,row.instanceId);return x.finish(a,fight(key)).spirits.fight;};
 const key=read().mirror.entries[0].key,first=beat(key);
 assert.equal(first.reward.xp,12);assert.equal(first.reward.sports,undefined);
 const ctx={sessionId:'fixture'};
 const view=()=>x.store.getSports(a,ctx).sports;
 assert.equal(view().season.current,'mirror');
 x.store.sportsAction(a,{action:'join',answers:[1,0,2],ticket:view().ticket,requestId:'spirit_entry_2026'},ctx);
 assert.equal(read().mirror.entries[0].rematch,true);
 x.rest(a,row.instanceId);
 const cancel=fight(key);
 x.action(a,{action:'abandonFight',fightId:cancel.fightId});
 const points=()=>view().season.now.matches[2].me.points;
 assert.equal(points(),0);
 const retry=beat(key);
 assert.equal(retry.reward.sports.amount,retry.enemy.level+5);assert.equal(retry.reward.xp,0);
 assert.equal(retry.reward.bottle,false);assert.equal(retry.reward.won,1);
 assert.equal(retry.mirror.bonus,undefined);assert.equal(retry.reward.drop,undefined);
 assert.deepEqual(read().mirror.entries[0].drop,first.reward.drop);
 x.rest(a,row.instanceId);x.reopen();
 assert.equal(read().mirror.entries[0].rematch,false);
 assert.equal(points(),retry.reward.sports.amount);
 reject(()=>fight(key),'MIRROR_CLEARED');reject(()=>x.turn(a,retry),'FIGHT_FINISHED');
 const next=beat(read().mirror.entries[1].key);assert.equal(next.reward.xp,14);assert.ok(next.reward.sports);
 assert.equal(read().owned[0].xp,26);
 assert.equal(read().mirror.earnedXp,26);
 x.advance(7*86400000);assert.equal(points(),0);assert.equal(read().mirror.entries[0].rematch,true);
 x.advance(view().season.closes-view().season.time-500);x.rest(a,row.instanceId);
 const old=fight(key);x.advance(500);
 const last=x.finish(a,old).spirits.fight;
 assert.equal(last.reward.sports,undefined);assert.equal(last.reward.xp,0);
 assert.equal(read().mirror.won,2);assert.equal(view().season.last.matches[2].me.points,0);
 reject(()=>fight(key),'MIRROR_CLEARED');
});


test('镜像旧战斗和星章保留原来的 12 经验，更新后的预告、结算与重读采用各自数值',t=>{
 const {x,a,row,read}=nurseryBoss(t,12);
 x.go(a,'mirrorWetland');
 const start=point=>x.action(a,{action:'startFight',mode:'mirror',point,instanceId:row.instanceId}).fight;
 assert.equal(start('100003').mirror.xp,16);
 x.run("UPDATE spirit_state SET data=json_remove(data,'$.fight.mirror.xp','$.fight.mirror.xpRate','$.fight.mirror.xpEndsAt','$.fight.mirror.bonus') WHERE account=?",a);
 x.reopen();
 const before=read();assert.equal(before.mirror.entries[2].eligible,false);assert.equal(before.mirror.entries[2].xp,12);assert.equal(before.mirror.remainingXp,88);
 const end=x.finish(a,before.fight).spirits.fight;
 assert.equal(end.reward.xp,12);assert.equal(Object.hasOwn(end.reward,'drop'),false);
 x.run("UPDATE spirit_state SET data=json_remove(data,'$.mirrorRewards') WHERE account=?",a);
 x.reopen();assert.equal(read().mirror.earnedXp,12);assert.equal(read().mirror.remainingXp,76);
 x.rest(a,row.instanceId);
 assert.equal(x.finish(a,start('100005')).spirits.fight.reward.xp,18);
 x.reopen();
 const view=read();assert.equal(view.mirror.earnedXp,30);assert.equal(view.mirror.remainingXp,58);
 assert.equal(view.owned[0].xp,30);
 reject(()=>start('100003'),'MIRROR_CLEARED');
});

test('旧镜像星章可寻蛋，改站和断线读回均保留开战条件，奥运每周复战资格独立',t=>{
  const {x,a,row,read}=nurseryBoss(t,12,0,21),ctx={sessionId:'fixture'};
  x.go(a,'mirrorWetland');
  x.run("UPDATE spirit_state SET data=json_set(data,'$.mirrorWins',json_array('100001')) WHERE account=?",a);
  x.reopen();const key='100001',p=()=>read().mirror.entries[0];
  assert.equal(p().earnedXp,12);assert.equal(p().canHunt,true);
  const view=()=>x.store.getSports(a,ctx).sports;
  x.store.sportsAction(a,{action:'join',answers:[1,0,2],ticket:view().ticket,requestId:'mirror_egg_hunt_01'},ctx);
  const start=args=>x.action(a,{action:'startFight',point:key,mode:'mirror',instanceId:row.instanceId,...args}).fight;
  const points=()=>view().season.now.matches[2].me.points;
  assert.ok(p().rematch);const f=start({hunt:true});
  assert.equal(f.mirror.sportsWeek,undefined);x.turn(a,f);x.reopen();
  const current=read().fight;
  assert.equal(current.turn,1);assert.equal(current.mirror.hunt,true);
  x.live(a,{server:2});reject(()=>x.turn(a,current),'MIRROR_ROOM');
  x.live(a,{});const end=x.finish(a,current).spirits.fight;
  assert.equal(end.status,'won');assert.equal(end.reward.xp,0);assert.equal(end.reward.sports,undefined);
  x.reopen();assert.equal(points(),0);assert.equal(p().rematch,true);
  const {hunt}=p();assert.equal(hunt.wins,1);assert.equal(p().drop,undefined);
  x.rest(a,row.instanceId);
  const win=x.finish(a,start()).spirits.fight;
  assert.equal(win.reward.repeat,true);assert.equal(win.reward.hunt,undefined);
  assert.equal(points(),win.enemy.level+5);assert.equal(p().rematch,false);
  assert.deepEqual(p().hunt,hunt);assert.equal(p().earnedXp,12);assert.equal(read().mirror.won,1);
});

test('七月时段结束后 · 旧普通试炼任务凭证与旧镜像不按新时段重算，新的战斗使用 16 点截止时间',t=>{
 for(const mode of ['trial','mirror'])for(const legacy of [false,true]){
  const x=fixture(t),a=x.user();x.prepare(a);const row=x.hatch(a);x.ready(a);
  x.advance(Date.parse('2033-07-25T16:30:00+08:00')-2000000000000-R.hatchMs);
  if(mode==='mirror')x.go(a,'mirrorWetland');
  const f=mode==='trial'?x.start(a,row.instanceId):
    x.action(a,{action:'startFight',mode,instanceId:row.instanceId,point:'100001'}).fight;
  const origin=f.mirror??f.trialOrigin;
  assert.equal(origin.xpRate,1);assert.equal(origin.xpEndsAt,Date.parse('2033-07-25T16:00:00+08:00'));
  if(legacy){
   delete origin.xpEndsAt;origin.xpRate=2;
   if(mode==='trial'){
    x.run("UPDATE spirit_trial_starts SET detail=json_set(detail,'$.origin',json(?),'$.fight',json(?)) WHERE fight_id=?",
     JSON.stringify(origin),JSON.stringify(f),f.fightId);
   }else origin.xp=24;
   x.run("UPDATE spirit_state SET data=json_set(data,'$.fight',json(?)) WHERE account=?",JSON.stringify(f),a);
  }
  x.reopen();const result=x.finish(a,x.store.getSpirits(a).spirits.fight);
  const expected=(mode==='trial'?15:12)*(legacy?2:1);
  assert.equal(result.spirits.fight.reward.xp,expected);
  assert.equal(result.spirits.owned[0].xp,expected);
  if(mode==='trial'){assert.equal(x.active(a).step,3);assert.equal(x.count('mission_receipts'),1);}
  else assert.equal(result.spirits.mirror.earnedXp,expected);
 }
});


function expedition(t){
  const x=fixture(t),a=x.user();x.prepare(a);x.go(a,'trialCave');
  const read=()=>x.store.getSpirits(a).spirits.mino;
  const act=body=>x.action(a,body);
  const order=(r=read())=>({action:'startMino',day:r.day,used:r.used,previous:r.id,server:1,confirmed:true});
  const proceed=(action,id=read().id)=>act({action,id,server:1,confirmed:true});
  const challenge=(hall,row)=>{
    x.go(a,hall);x.rest(a,row.instanceId);
    const gate=read().gates.find(g=>g.scene===hall);
    return {action:'startFight',instanceId:row.instanceId,mode:'trial',mino:gate.next.ticket};
  };
  return Object.assign(x,{a,read,act,order,proceed,challenge});
}

test('营救米诺 · 预览与取消不耗次数，逃跑和超时保留进度，每日三次按北京时间重置',t=>{
  const x=expedition(t),{a,read,act,order,proceed}=x;
  assert.equal(read().remaining,3);
  const before=x.snapshot();reject(()=>act(order()),'MINO_SPIRIT');assert.equal(x.snapshot(),before);
  const row=x.hatch(a);
  const first=order();
  reject(()=>act({...first,server:2}),'MINO_CONFIRM');
  reject(()=>act({...first,confirmed:false}),'MINO_CONFIRM');
  reject(()=>act({...first,used:1}),'MINO_STALE');
  reject(()=>act({...first,marks:{}}),'SPIRIT_FIELDS');
  for(const patch of [null,{scene:'trialFire'},{owner:'9567231'},{server:2}]){
    x.live(a,patch);reject(()=>act(first),'SHRINE_LOCATION');
  }
  x.go(a,'trialCave');act(first);const started=x.snapshot();
  assert.equal(read().state,'active');assert.equal(read().used,1);
  assert.equal(act(first).replayed,true);assert.equal(x.snapshot(),started);
  reject(()=>act(order()),'MINO_BUSY');
  reject(()=>proceed('openMinoChest'),'MINO_LOCKED');
  reject(()=>proceed('escortMino'),'MINO_CHEST');
  reject(()=>act({action:'rescueMino'}),'MINO_ACTIVE');
  const body=x.challenge('trialFire',row);
  reject(()=>act({...body,mino:'made-up'}),'MINO_ORDER');
  reject(()=>x.start(a,row.instanceId),'MINO_ORDER');
  const firstFight=act(body).fight;
  assert.equal(firstFight.enemy.name,'炎王的小喽喽甲');assert.equal(firstFight.shrine.mino.index,0);
  const result=x.finish(a,firstFight);
  assert.deepEqual(result.spirits.rescue.cleared,[]);
  assert.equal(result.spirits.mino.gates[0].count,1);
  reject(()=>act(body),'MINO_ORDER');
  const fight=act(x.challenge('trialFire',row)).fight;
  act({action:'abandonFight',fightId:fight.fightId});
  assert.equal(read().state,'paused');x.go(a,'trialCave');
  act(order());assert.equal(read().remaining,1);
  const next=act(x.challenge('trialFire',row)).fight;
  assert.equal(next.enemy.name,'炎王的小喽喽乙');
  x.advance(R.fightExpiryMs);x.reopen();
  assert.equal(read().state,'paused');assert.equal(read().gates[0].count,1);
  x.go(a,'trialCave');act(order());
  const last=act(x.challenge('trialThunder',row)).fight;
  act({action:'abandonFight',fightId:last.fightId});
  x.go(a,'trialCave');const stale=order();
  assert.equal(read().remaining,0);reject(()=>act(stale),'MINO_LIMIT');
  x.advance(read().resetAt-last.startedAt-1);
  assert.equal(read().remaining,0);x.advance(1);
  assert.equal(read().remaining,3);reject(()=>act(stale),'MINO_STALE');
  const resumed=act(order());assert.equal(resumed.spirits.mino.gates[0].count,1);
});

test('营救米诺 · 升级前已开始的营救仍可自选宫殿、十二次实战、宝箱与护送各写一次，四印不重复领奖',t=>{
  const x=expedition(t),{a,read,act,order,proceed}=x;
  const row=x.hatch(a);x.go(a,'spiritRoom');x.ready(a);x.go(a,'trialCave');act(order());
  // The old version had neither a revision field nor a fourth guard.
  x.run("UPDATE spirit_state SET data=json_remove(data,'$.mino.revision') WHERE account=?",a);
  x.reopen();assert.equal(read().revision,1);
  const id=read().id;
  for(const [n,hall] of ['trialWood','trialWater','trialThunder','trialFire'].entries()){
    for(let i=0;i<3;i++){
      const body=x.challenge(hall,row);
      const fight=act(body).fight;
      assert.equal(fight.shrine.mino.index,i);assert.equal(fight.shrine.mino.leader,i===2);
      assert.equal(fight.shrine.advantage,hall==='trialWood');
      if(i===1)x.reopen();
      const result=x.finish(a,fight);
      assert.equal(result.spirits.fight.status,'won');assert.equal(result.spirits.fight.trialCompletion.taskEligible,false);
      const {mino,rescue}=result.spirits,gate=mino.gates.find(g=>g.scene===hall);
      assert.equal(mino.id,id);assert.equal(mino.cleared,n+(i===2?1:0));
      assert.equal(gate.count,i+1);assert.equal(rescue.cleared.includes(hall),i===2);
      assert.equal(result.spirits.fight.reward.sports,undefined);
      assert.equal(result.spirits.fight.enemy.name,i===2?gate.name:gate.name+'的小喽喽'+'甲乙'[i]);
      reject(()=>act(body),'MINO_ORDER');
    }
    assert.equal(x.active(a).step,2);
  }
  assert.equal(read().state,'chest');reject(()=>proceed('openMinoChest'),'SHRINE_LOCATION');
  x.go(a,'trialCave');reject(()=>proceed('openMinoChest','other'),'MINO_STALE');
  reject(()=>act({action:'rescueMino'}),'MINO_ACTIVE');
  const snapshot=x.snapshot();
  x.db.exec("CREATE TRIGGER deny_chest BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'宝箱失败'); END");
  assert.throws(()=>proceed('openMinoChest'),/宝箱失败/);
  x.db.exec('DROP TRIGGER deny_chest');assert.equal(x.snapshot(),snapshot);
  const open=proceed('openMinoChest');assert.equal(open.medicinesGranted[0].id,'vitality');
  assert.equal(open.spirits.mino.state,'escort');x.reopen();
  assert.equal(proceed('openMinoChest').replayed,true);
  const back=proceed('escortMino');assert.equal(back.spirits.mino.state,'home');
  assert.equal(back.spirits.rescue.saved,true);assert.equal(back.spirits.mino.saved,1);
  const home=x.snapshot();assert.equal(proceed('escortMino').replayed,true);
  assert.equal(act({action:'rescueMino'}).medicinesGranted,undefined);assert.equal(x.snapshot(),home);
  assert.equal(x.store.getSpirits(a).spirits.medicines.find(r=>r.id==='vitality').count,1);
  act(order());assert.equal(read().cleared,0);assert.equal(read().remaining,1);
  assert.equal(x.store.getSpirits(a).spirits.rescue.cleared.length,4);
  reject(()=>proceed('openMinoChest',id),'MINO_STALE');
  reject(()=>proceed('escortMino',id),'MINO_STALE');
});

test('营救米诺 · 已有四枚练习印记的旧档先出发再领旧礼，旧印不能绕过新战斗',t=>{
  const x=expedition(t),{a,read,order,act,proceed}=x;
  const row=x.hatch(a);
  for(const scene of ['trialWater','trialThunder','trialWood','trialFire']){
    x.go(a,scene);x.rest(a,row.instanceId);x.finish(a,x.start(a,row.instanceId));
  }
  x.go(a,'trialCave');assert.equal(read().priorReward,true);
  act(order());x.reopen();
  assert.equal(read().priorReward,true);assert.equal(read().cleared,0);
  const claim={action:'rescueMino'};
  assert.equal(act(claim).medicinesGranted[0].count,1);assert.equal(read().priorReward,false);
  assert.equal(act(claim).medicinesGranted,undefined);assert.equal(read().state,'active');
  reject(()=>proceed('openMinoChest'),'MINO_LOCKED');
  assert.equal(read().used,1);
});

test('营救米诺 · 战败不发印记，重新出发需要能出战的精灵',t=>{
  const x=expedition(t),{a,read,act,order}=x;
  const row=x.hatch(a);act(order());
  const body=x.challenge('trialFire',row),p=x.profile(a);
  p.inventory.spirits[0].hp=1;
  x.run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),a);
  const r=x.turn(a,act(body).fight,'attack');
  assert.equal(r.spirits.fight.status,'lost');assert.equal(read().state,'paused');
  assert.equal(read().gates[0].count,0);assert.equal(read().used,1);
  x.go(a,'trialCave');reject(()=>act(order()),'MINO_SPIRIT');
  x.rest(a,row.instanceId);act(order());assert.equal(read().used,2);
});
// 2012-12-05, Box News 61. Every victory below goes through the normal
// turn and settlement paths. Only the fixture's starting XP is seeded.
function veteranExpedition(t){
  const x=expedition(t),{a,act}=x;
  const row=x.hatch(a),profile=x.profile(a);
  profile.inventory.spirits[0].xp=xpForLevel(34);
  x.run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(profile),a);
  x.go(a,'spiritRoom');act({action:'evolve',instanceId:row.instanceId});
  x.ready(a);x.go(a,'trialCave');return Object.assign(x,{row});
}

test('营救米诺 · 四守卫分别计胜，二十场真打，四宫头领均为 20 级，送回只记一次',t=>{
  const x=veteranExpedition(t),{a,act,order,read,proceed,row}=x;
  const initial=read();
  assert.equal(initial.revision,2);assert.ok(initial.gates.every(g=>g.total===5));
  const first=order();act(first);assert.equal(act(first).replayed,true);
  const id=read().id;
  const used=new Set();
  for(const [n,hall] of ['trialWater','trialWood','trialFire','trialThunder'].entries()){
    for(let i=0;i<5;i++){
      const body=x.challenge(hall,row),before=read().gates.find(g=>g.scene===hall);
      assert.equal(before.count,i);
      assert.equal(before.next.leader,i===4);
      if(i!==4)reject(()=>act({...body,mino:id+'/'+hall+'/4'}),'MINO_ORDER');
      else assert.equal(before.next.level,20);
      const fight=act(body).fight;
      assert.ok(fight.player.level>20);
      assert.equal(fight.enemy.level,20);
      assert.equal(fight.shrine.mino.index,i);assert.equal(fight.shrine.mino.leader,i===4);
      assert.equal(fight.enemy.name,i===4?before.name:before.name+'的小喽喽'+'甲乙丙丁'[i]);
      if(i===2||i===4)x.reopen();
      const {spirits}=x.finish(a,fight),{mino,rescue}=spirits;
      assert.equal(spirits.fight.status,'won');assert.equal(spirits.fight.trialCompletion.taskEligible,false);
      assert.equal(spirits.fight.reward.sports,undefined);
      used.add(fight.fightId);
      const gate=mino.gates.find(g=>g.scene===hall);
      assert.equal(gate.count,i+1);assert.equal(mino.cleared,n+Number(i===4));
      assert.equal(rescue.cleared.includes(hall),i===4);assert.equal(mino.id,id);
      if(i===4)assert.equal(gate.next,null);
      if(i<4)assert.equal(gate.next.leader,i===3);
      assert.equal(mino.state,used.size===20?'chest':'active');
      assert.equal(mino.remaining,2);
      reject(()=>act(body),'MINO_ORDER');
      if(i===3){
        x.go(a,'trialCave');const old=x.snapshot();
        reject(()=>proceed('openMinoChest'),'MINO_LOCKED');assert.equal(x.snapshot(),old);
      }
    }
  }
  x.go(a,'trialCave');
  assert.equal(used.size,20);assert.equal(x.active(a).step,2);
  const opened=proceed('openMinoChest');
  assert.equal(opened.medicinesGranted[0].id,'vitality');
  assert.equal(opened.medicinesGranted[0].count,1);x.reopen();
  assert.equal(proceed('openMinoChest').replayed,true);
  assert.equal(proceed('escortMino').spirits.mino.saved,1);
  const home=x.snapshot();assert.equal(proceed('escortMino').replayed,true);
  assert.equal(x.snapshot(),home);assert.equal(read().remaining,2);
  assert.equal(x.store.getSpirits(a).spirits.medicines.find(r=>r.id==='vitality').count,1);
});
test('营救米诺 · 旧版进度在第二胜后暂歇，重开仍直接挑战原头领，战斗中掉线不追加守卫',t=>{
  const x=expedition(t),{a,act,order,read}=x;
  const row=x.hatch(a);
  x.go(a,'spiritRoom');x.ready(a);x.go(a,'trialCave');
  act(order());
  x.run("UPDATE spirit_state SET data=json_remove(data,'$.mino.revision') WHERE account=?",a);
  const hall='trialFire';
  for(let i=0;i<2;i++)x.finish(a,act(x.challenge(hall,row)).fight);
  const lead=x.challenge(hall,row);
  const battle=act(lead).fight;
  assert.equal(battle.enemy.name,'炎王');
  assert.ok(battle.enemy.level<20);
  act({action:'abandonFight',fightId:battle.fightId});
  x.reopen();
  assert.equal(read().state,'paused');
  assert.equal(read().revision,1);
  x.go(a,'trialCave');const resume=order();
  assert.equal(act(resume).spirits.mino.revision,1);
  assert.equal(act(resume).replayed,true);
  const retry=x.challenge(hall,row);
  assert.notEqual(retry.mino,lead.mino);
  reject(()=>act(lead),'MINO_ORDER');
  const fight=act(retry).fight;
  assert.equal(fight.shrine.mino.leader,true);
  assert.equal(fight.enemy.name,'炎王');
  x.reopen();
  const {spirits}=x.finish(a,fight);
  assert.equal(spirits.fight.status,'won');
  assert.equal(spirits.mino.gates[0].count,3);
  assert.equal(spirits.mino.gates[0].total,3);
  assert.equal(spirits.mino.gates[0].next,null);
  assert.equal(spirits.mino.cleared,1);
  assert.equal(spirits.mino.remaining,1);
});
