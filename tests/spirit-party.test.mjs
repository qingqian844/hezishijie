import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../server/store.mjs';
import {partyReward,verifyPartyResult} from '../server/spirit-party.mjs';
import {SPIRIT_RULES as R,trialXp,xpForLevel} from '../server/spirit-catalog.mjs';
import {activityApi,sceneActivity} from './helpers/scene-activity.mjs';

function setup(t,ids=['numbMonkey','dropBaby','thunderMice']){
 const x=sceneActivity(t),{actors,db,store}=x;
 const a=x.player('月色轻轻','home'),{account,context}=a;
 const enter=(scene='spiritRoom',owner=account,server=1)=>{
  actors.set(account,{account,scene,owner,server,sessionId:context.sessionId});
  store.savePosition(account,{scene,server,visitOwner:owner});
 };
 enter();
 const act=body=>store.spiritAction(account,body,context);
 const team=ids.map((id,i)=>{
  const {egg}=i?act({action:'buyEgg',id}):store.chooseStarterEgg(account,id);
  return act({action:'instantHatch',eggId:egg.eggId}).hatched.instanceId;
 });
 const view=()=>store.getSpirits(account).spirits;
 const begin={action:'startFight',mode:'trial',instanceId:team[0],team};
 const start=()=>act(begin).fight;
 const command=(f,move='element',patch={})=>({action:'fightTurn',fightId:f.fightId,expectedTurn:f.turn,move,...patch});
 const turn=(f,move,patch)=>act(command(f,move,patch)).spirits.fight;
 const swap=(f,i)=>turn(f,'switch',{nextId:team[i]});
 const finish=f=>{
  for(let i=0;i<40&&f.status==='active';i++){
   if(!f.player.hp)f=swap(f,f.party.members.findIndex(m=>m.hp>0));
   else f=turn(f,f.player.mp>=12?'element':'attack');
  }
  return f;
 };
 function adjust(fn){
  const p=a.profile();fn(p.inventory.spirits,p);
  db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),account);view();
 }
 return {...x,a,enter,act,team,view,begin,start,command,turn,swap,finish,adjust};
}

test('主动轮换可再上场，保留各自血蓝，按实际伤害分经验，一场仅推进一次 1014',t=>{
 const {a,db,team,view,start,turn,swap,finish}=setup(t);
 a.mission('1014',1);assert.equal(a.progress().step,2);
 const coins=a.profile().coins;
 let f=turn(start());
 const hp=f.player.hp,mp=f.player.mp,enemy=f.enemy.hp;
 f=swap(f,1);assert.equal(f.player.id,'dropBaby');assert.equal(f.enemy.hp,enemy);
 assert.equal(f.player.hp,f.player.stats.maxHp);assert.equal(f.party.activeId,team[1]);
 f=turn(f);f=swap(f,0);assert.equal(f.player.hp,hp);assert.equal(f.player.mp,mp);
 f=finish(f);
 assert.equal(f.status,'won');assert.equal(f.reward.base,15);assert.equal(f.reward.xp,15);
 const shares=f.reward.shares;
 assert.equal(shares.reduce((s,r)=>s+r.damage,0),f.enemy.stats.maxHp);
 assert.ok(shares[0].xp>0&&shares[1].xp>0&&shares[2].xp===0);
 assert.deepEqual(view().owned.map(r=>r.xp),shares.map(s=>s.xp));
 assert.equal(a.profile().coins,coins+5);assert.equal(a.progress().step,3);
 assert.equal(f.trialCompletion.taskEligible,true);
 assert.throws(()=>turn(f),{code:'FIGHT_FINISHED'});
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM spirit_trial_results').get().n,1);
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM mission_receipts WHERE kind='spiritTrial'").get().n,1);
});

test('首选倒下后只能换将或认输，幸存者只拿自己的份额，最后一击仍有试炼凭据',t=>{
 const {a,start,turn,swap,finish,adjust,view}=setup(t);
 adjust(rows=>rows[0].hp=1);a.mission('1014',1);
 let f=turn(start());assert.equal(f.status,'active');assert.equal(f.player.hp,0);
 for(const move of ['heal','attack','element','medicine'])assert.throws(()=>turn(f,move),{code:'PARTY_DOWN'});
 f=swap(f,1);assert.throws(()=>swap(f,0),{code:'PARTY_SWITCH'});
 f=finish(f);assert.equal(f.status,'won');assert.equal(a.progress().step,3);
 const [first,second]=f.reward.shares;
 assert.ok(first.damage>0);assert.equal(first.xp,0);assert.equal(first.rate,0);
 assert.equal(second.xp,Math.floor(second.damage*15/f.enemy.stats.maxHp));assert.ok(second.xp<15);
 assert.equal(view().owned[0].hp,0);
});

test('同名队员各有技能与库存，切换不反击不消耗，旧回合重发丢弃',async t=>{
 const x=setup(t,['dropBaby','dropBaby']),{a,team,begin,command,act,view}=x;
 act({action:'changeSkill',instanceId:team[1],skillId:'quick',expectedRevision:a.profile().revision});
 const call=await activityApi(t,x);
 const post=b=>call(a,'spirits/action',b);
 const {fight:first,status}=await post(begin);assert.equal(status,200);
 const ticket=command(first,'switch',{nextId:team[1]});
 const both=await Promise.all([post(ticket),post(ticket)]);
 assert.deepEqual(both.map(r=>r.status).sort(),[200,409]);
 const second=view().fight;
 assert.equal(second.turn,1);assert.equal(second.player.skills[0].mp,3);
 assert.equal(second.player.hp,first.player.hp);assert.equal(second.expiresAt,first.expiresAt);
 assert.equal(second.party.activeId,team[1]);
 const hit=(await post(command(second))).spirits.fight;
 assert.equal(hit.player.mp,first.player.mp-3);
 assert.equal((await post(ticket)).status,409);
 const old=x.swap(hit,0);
 assert.equal(old.player.hp,first.player.hp);assert.equal(old.player.mp,first.player.mp);
 assert.equal(old.player.skills[0].mp,12);assert.deepEqual(old.party.hits,hit.party.hits);
 const used=x.turn(x.swap(old,1),'medicine',{medicineId:'lemon'});
 assert.equal(used.player.mp,hit.player.mp);assert.equal(used.party.members[0].hp,first.player.hp);
 assert.equal(view().medicines.some(m=>m.id==='lemon'),false);
 assert.throws(()=>x.turn(used,'medicine',{medicineId:'lemon'}),{code:'MEDICINE_EMPTY'});
});

test('只接受本人可出战背包和原站台，不能用别人的精灵、仓库或培养中的队员',t=>{
 const {a,team,begin,act,view,start,swap,actors,enter,player,store}=setup(t);
 const other=player('小小远方','home');
 for(const ids of [null,1,[],[team[0]],[team[0],team[0]],team.slice(0,2),team.slice().reverse(),
    [...team,'extra'],[team[0],'not-mine',team[2]]]){
  assert.throws(()=>act({...begin,team:ids}),{code:'PARTY_ROSTER'});
 }
 for(const mode of ['tutorial','boss','tower','course','mirror','friendship'])
  assert.throws(()=>act({...begin,mode}),{code:'SPIRIT_FIELDS'});
 enter('spiritRoom',other.account);assert.throws(start,{code:'PARTY_ROOM'});
 enter('home');assert.throws(start,{code:'PARTY_ROOM'});
 enter();actors.get(a.account).spiritInteraction=true;assert.throws(start,{code:'PARTY_ROOM'});
 enter();
 act({action:'store',instanceId:team[2]});assert.throws(start,{code:'PARTY_ROSTER'});
 act({action:'train',instanceId:team[2]});assert.throws(start,{code:'PARTY_ROSTER'});
 const f=act({...begin,team:team.slice(0,2)}).fight;
 for(const i of [0,2,3])assert.throws(()=>swap(f,i),{code:'PARTY_SWITCH'});
 for(const id of team.slice(0,2)){
  assert.equal(store.spiritAvailable(a.account,id),false);
  for(const action of ['rest','release','train','store','follow','useMedicine','changeSkill','evolve'])
   assert.throws(()=>act({action,instanceId:id}),{code:'SPIRIT_BUSY'});
 }
 const bad={action:'fightTurn',fightId:f.fightId,expectedTurn:0,move:'switch',nextId:team[1]};
 for(const patch of [{move:'element'},{medicineId:'berry'},{damage:99},{hp:100},{xp:90}])
  assert.throws(()=>act({...bad,...patch}),{code:'SPIRIT_FIELDS'});
 enter('spiritRoom',a.account,2);assert.throws(()=>swap(f,1),{code:'PARTY_ROOM'});
 enter('spriteTrial');assert.throws(()=>swap(f,1),{code:'PARTY_ROOM'});
 enter();assert.deepEqual(view().fight,f);assert.equal(swap(f,1).turn,1);
});

test('重启后保持换将和伤害，逃跑、过期、全队倒下均释放锁且不发奖',t=>{
 const x=setup(t),{a,start,swap,turn,team,view,tick,store,adjust,act}=x;
 const coins=a.profile().coins;
 const f=swap(turn(start()),1);
 const fresh=createStore({filename:x.filename,now:x.now,getLiveActor:k=>x.actors.get(k)});
 try{
  assert.deepEqual(fresh.getSpirits(a.account).spirits.fight,f);
  assert.equal(fresh.spiritAvailable(a.account,team[2]),false);
  fresh.spiritAction(a.account,{action:'abandonFight',fightId:f.fightId},a.context);
 }finally{fresh.close();}
 assert.ok(team.every(id=>store.spiritAvailable(a.account,id)));
 const g=start();tick(R.fightExpiryMs);assert.equal(view().fight.status,'abandoned');
 assert.throws(()=>swap(g,1),{code:'FIGHT_FINISHED'});
 adjust(rows=>{for(const r of rows)r.hp=1;});
 let low=start();for(let i=0;i<team.length;i++){if(i)low=swap(low,i);low=turn(low,'attack');}
 assert.equal(low.status,'lost');assert.equal(low.reward,null);assert.ok(team.every(id=>store.spiritAvailable(a.account,id)));
 assert.equal(view().event.remaining,R.maxDailyTrialRewards);assert.equal(a.profile().coins,coins);
 assert.ok(view().owned.every(r=>r.hp===0&&r.xp===0));
 act({action:'rest',instanceId:team[1]});assert.ok(view().owned[1].hp>0);
});

test('开战固定双倍，级差按 90/70/50/30/10%，用完次数后不发币也不发经验',t=>{
 const {a,db,team,start,swap,finish,tick,adjust,view,enter}=setup(t);
 enter('spriteTrial');adjust(rows=>{rows[1].xp=xpForLevel(3);rows[1].hp=160;});
 tick(6*3600000-5000);
 const f=start();assert.equal(f.trialOrigin.xpRate,2);tick(10000);
 const win=finish(swap(f,1));
 assert.equal(win.reward.base,30);assert.equal(win.reward.shares[1].rate,70);
 assert.equal(win.reward.xp,21);assert.equal(view().event.active,false);
 const fighters=[1,2,3,4,5,6,7].map(level=>({instanceId:'s'+level,level,xp:xpForLevel(level),hp:1,damage:10}));
 const fake={enemy:{level:1,stats:{maxHp:70}},party:{members:fighters}};
 const split=partyReward(fake,15,R.maxLevel);
 assert.deepEqual(split.shares.map(s=>s.rate),[100,90,70,50,30,10,10]);
 assert.equal(split.xp,7);assert.equal(split.shares.reduce((s,r)=>s+r.xp,0),7);
 db.prepare("UPDATE spirit_state SET data=json_set(data,'$.trialRewards.count',?) WHERE account=?").run(R.maxDailyTrialRewards,a.account);
 const before=view().owned.map(r=>r.xp),coins=a.profile().coins;
 const limited=finish(start());assert.equal(limited.status,'won');assert.equal(limited.reward.limited,true);
 assert.deepEqual(view().owned.map(r=>r.xp),before);assert.equal(a.profile().coins,coins);
 assert.ok(team.every((id,i)=>limited.reward.shares[i].instanceId===id));
});

test('每只独立升级，长轮换日志截断后仍按完整伤害验证，防止篡改结算',t=>{
 const {a,start,swap,finish,turn,adjust,db,view}=setup(t);
 adjust(rows=>{for(const r of rows)r.xp=xpForLevel(2)-1;});
 let f=turn(start());
 for(let i=0;i<45;i++)f=swap(f,(i+1)%2);
 f=finish(f);
 assert.equal(f.reward.levels,2);assert.equal(f.log.length,40);
 assert.deepEqual(view().owned.map(r=>r.level),[2,2,1]);
 for(const r of view().owned.slice(0,2)){assert.equal(r.hp,r.stats.maxHp);assert.equal(r.mp,r.stats.maxMp);}
 const initial=JSON.parse(db.prepare('SELECT detail FROM spirit_trial_starts WHERE fight_id=?').get(f.fightId).detail).fight;
 const detail=JSON.parse(db.prepare('SELECT detail FROM spirit_trial_results WHERE fight_id=?').get(f.fightId).detail);
 const proof={initial,f:detail.fight,input:detail.before,output:detail.after,cap:R.maxLevel,
  expectedXp:trialXp(f.trialOrigin,f.startedAt),saved:null,profile:a.profile()};
 assert.equal(verifyPartyResult(proof),true);
 for(const patch of [p=>p.f.reward.shares[0].xp++,p=>p.f.party.hits[0].instanceId=p.f.party.activeId,
   p=>p.initial.party.members[0].level++,p=>p.input.members[1].hp--,p=>p.output.members[1].xp++,
   p=>p.output.members[2].instanceId=p.input.members[1].instanceId,p=>p.f.reward.coins=55]){
  const bad=structuredClone(proof);patch(bad);assert.equal(verifyPartyResult(bad),false);
 }
});

test('1014 最后一击的任务写入失败，全部队员、次数、伤害与盒币同一事务回滚',t=>{
 const {a,start,turn,swap,db,view}=setup(t);a.mission('1014',1);
 let f=swap(turn(start()),2);
 while(f.enemy.hp>25)f=turn(f,f.enemy.hp<=34?'attack':'element');
 const profile=a.profile(),before=view();
 db.exec("CREATE TRIGGER no_party BEFORE INSERT ON mission_receipts WHEN NEW.kind='spiritTrial' BEGIN SELECT RAISE(ABORT,'failed-party'); END");
 assert.throws(()=>turn(f),/failed-party/);db.exec('DROP TRIGGER no_party');
 assert.deepEqual(view(),before);assert.deepEqual(a.profile(),profile);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM spirit_trial_results').get().n,0);
 assert.equal(turn(f).status,'won');assert.equal(a.progress().step,3);
});
