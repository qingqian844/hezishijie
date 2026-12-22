import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {SPORTS_WEEK} from '../server/sports-season.mjs';
import {SPIRIT_RULES} from '../server/spirit-catalog.mjs';
import {createStore} from '../server/store.mjs';
import counter from './helpers/scene-counter.cjs';

function setup(t){
  const g=sceneActivity(t),{store,player,actors,db,tick}=g;
  const a=player('山竹','1'),b=player('青苹果','1'),c=player('葡萄','1');
  const read=(p=a)=>store.getSports(p.account,p.context).sports;
  const join=p=>store.sportsAction(p.account,{action:'join',answers:[3,2,1],ticket:read(p).ticket,requestId:randomUUID()},p.context);
  const room=(p,owner=p)=>{
    p.visit('spiritRoom');
    actors.get(p.account).owner=owner.account;
    store.savePosition(p.account,{server:1,scene:'spiritRoom',visitOwner:owner.account});
  };
  const send=(p,body)=>store.spiritAction(p.account,body,p.context);
  const state=p=>store.getSpirits(p.account).spirits;
  for(const guest of [a,c])store.respondFriend(b.account,store.requestFriend(guest.account,b.account).request.id,'accept');
  join(a);room(a);room(b);room(c);
  const hatch=(p,id)=>{
    const {egg}=store.chooseStarterEgg(p.account,id);
    tick(SPIRIT_RULES.hatchMs);
    return send(p,{action:'hatch',eggId:egg.eggId}).hatched;
  };
  const challenger=hatch(a,'numbMonkey'),host=hatch(b,'seedBaby');
  const door=enabled=>store.changeSpiritDoor(b.account,{enabled,revision:store.getSpiritVisits(b.account,b.context).revision},b.context);
  const view=(p=a)=>store.spiritDisplayFor(p.account,b.account);
  const enrol=()=>{
    send(b,{action:'store',instanceId:host.instanceId});
    send(b,{action:'train',instanceId:host.instanceId});
    door(true);room(a,b);room(c,b);
  };
  const invite=(enabled=true)=>{
    const {practice,training}=state(b),[task]=training;
    const previous=task.practice?.door===practice.door&&task.practice?.week===practice.week?task.practice.id:null;
    return {action:'shareTraining',instanceId:host.instanceId,startedAt:task.startedAt,enabled,door:practice.door,week:practice.week,previous};
  };
  const share=()=>{send(b,invite());return view()[0].challenge;};
  const start=challenge=>({action:'startFight',mode:'friendship',owner:b.account,challenge,instanceId:challenger.instanceId});
  const turn=fight=>({action:'fightTurn',fightId:fight.fightId,expectedTurn:fight.turn,move:fight.player.mp>=12?'element':'attack'});
  const hostData=()=>({profile:b.profile(),data:db.prepare('SELECT * FROM spirit_state WHERE account=?').get(b.account)});
  const score=()=>read().unity.now.matches.find(m=>m.id==='friendship').me;
  return {...g,a,b,c,read,room,send,state,join,door,view,enrol,invite,share,start,turn,hostData,score,host,challenger};
}

test('友谊PK赛 · 主人授权后只展示陪练标记，访客自主出招，胜利升一级且只计第三季，重读及重启不重复给分',async t=>{
  const g=setup(t),{a,b,c,enrol,share,view,hostData,read,score,db,turn,start,state,store}=g;
  const request=await activityApi(t,g),post=cmd=>request(a,'spirits/action',cmd);
  enrol();
  const before=read(),original=view()[0];
  assert.equal(before.unity.season,3);assert.equal(before.unity.itemId,'60013');assert.equal(before.unity.current,'friendship');
  assert.equal(original.challenge,undefined);
  const key=share(),snapshot=hostData();
  assert.equal(typeof key,'string');
  assert.deepEqual(view(),[{...original,challenge:key,remaining:2}]);
  assert.deepEqual(view(c),[original]);
  assert.ok(!JSON.stringify(view()).includes(g.host.instanceId));
  const cmd=start(key);
  for(const patch of [{reward:10},{enemy:{}},{week:1},{won:true},{server:2},{level:99}])
    assert.equal((await post({...cmd,...patch})).status,400);
  const opened=await post(cmd);assert.equal(opened.status,200,opened.message);
  let f=opened.fight,last;
  assert.equal(f.enemy.id,original.id);assert.equal(f.enemy.level,original.level);
  assert.ok(!JSON.stringify(f).includes(g.host.instanceId));
  assert.equal(score().points,0);
  for(let i=0;i<20&&f.status==='active';i++){
    last=turn(f);
    const result=await post(last);
    assert.equal(result.status,200,result.message);f=result.spirits.fight;
  }
  assert.equal(f.status,'won');assert.ok(f.turn>1);
  assert.equal(f.reward.sports.amount,10);assert.equal(f.reward.sports.source,f.fightId);
  assert.deepEqual(score(),{points:10,plays:1,rank:1});
  assert.deepEqual(read().happy,before.happy);assert.deepEqual(read().season,before.season);assert.deepEqual(read().prizes,before.prizes);
  assert.equal((await post(last)).code,'FIGHT_FINISHED');assert.deepEqual(state(a).fight.reward,f.reward);
  assert.deepEqual(snapshot,hostData());assert.equal(db.prepare('SELECT count(*) n FROM sports_rings').get().n,1);
  assert.equal(db.prepare('SELECT count(*) n FROM spirit_trial_results').get().n,0);
  assert.equal(a.profile().inventory.spirits[0].xp,50);assert.equal(a.profile().coins,3000);
  assert.equal(f.reward.xp,50);assert.equal(f.reward.levels,1);
  const pet=a.profile().inventory.spirits[0];
  assert.equal(pet.level,2);assert.equal(pet.mp,pet.stats.maxMp); // normal level-up recovery
  assert.equal(view()[0].remaining,1);
  assert.deepEqual(read(b).unity.now.matches[0].me,{points:0,plays:0,rank:null});
  const reboot=createStore({filename:g.filename,now:g.now,getLiveActor:x=>g.actors.get(x)});
  try{
    assert.deepEqual(reboot.getSpirits(a.account).spirits.fight.reward,f.reward);
    assert.deepEqual(reboot.getSports(a.account,a.context).sports.unity,read().unity);
  }finally{reboot.close();}
  g.tick(SPORTS_WEEK);assert.equal(score().points,0);
  assert.equal(read().unity.last.matches[0].me.points,10);assert.equal(view()[0].challenge,undefined);
});

test('友谊PK赛 · 培养、开门与分享分别生效，重开门不恢复旧邀请，主人收取经验就停止陪练',t=>{
  const {a,b,send,state,view,host,enrol,invite,start,door,tick}=setup(t);enrol();
  const cmd=invite();assert.throws(()=>send(b,{...cmd,startedAt:0}),{code:'PRACTICE_CHANGED'});
  assert.throws(()=>send(b,{...cmd,enabled:1}),{code:'PRACTICE_FIELDS'});
  send(b,cmd);const key=view()[0].challenge;
  assert.throws(()=>send(b,cmd),{code:'PRACTICE_CHANGED'});
  send(b,invite(false));assert.equal(view()[0].challenge,undefined);
  assert.throws(()=>send(a,start(key)),{code:'PRACTICE_CLOSED'});
  send(b,invite());const next=view()[0].challenge;assert.notEqual(key,next);
  door(false);assert.throws(()=>view(),{code:'VISIT_FORBIDDEN'});
  door(true);assert.equal(view()[0].challenge,undefined);
  assert.throws(()=>send(a,start(next)),{code:'PRACTICE_CLOSED'});
  send(b,invite());tick(SPIRIT_RULES.trainMs);
  assert.ok(view()[0].challenge);
  send(b,{action:'finishTraining',instanceId:host.instanceId});
  assert.equal(view()[0].challenge,undefined);assert.equal(state(b).training.length,0);
  assert.equal(b.profile().inventory.spirits[0].xp,SPIRIT_RULES.trainXp);
});

test('友谊PK赛 · 背包精灵和第七只存放精灵都不可在好友展台发布',t=>{
  const {a,b,send,host,invite,door,view,db,state}=setup(t);
  const id=host.instanceId;
  send(b,{action:'train',instanceId:id});door(true);
  assert.deepEqual(view(),[]);assert.throws(()=>send(b,invite()),{code:'PRACTICE_CHANGED'});
  const p=b.profile();
  p.inventory.spirits=Array.from({length:7},(_,i)=>({...host,instanceId:i===6?id:randomUUID(),location:'storage'}));
  db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),b.account);
  assert.equal(state(b).practice.slots.length,6);
  assert.throws(()=>send(b,invite()),{code:'PRACTICE_CHANGED'});
  assert.equal(view(a).length,6);assert.ok(view().every(row=>!row.challenge));
});

test('友谊PK赛 · 未入队、房间未同步、非好友、身处原房间的其他标签页均不能出战',t=>{
  const {a,b,c,send,start,actors,store,enrol,share,host,room,challenger}=setup(t);enrol();
  const cmd=start(share()),live=actors.get(a.account);
  const outsider=store.chooseStarterEgg(c.account,'dropBaby').egg;
  const {hatched}=send(c,{action:'instantHatch',eggId:outsider.eggId});
  assert.throws(()=>send(c,{...cmd,instanceId:hatched.instanceId}),{code:'PRACTICE_TIME'});
  assert.throws(()=>send(a,{...cmd,challenge:host.instanceId}),{code:'PRACTICE_CLOSED'});
  for(const patch of [{owner:a.account},{scene:'home'},{server:2},{teamId:3}]){
    actors.set(a.account,{...live,...patch});
    assert.throws(()=>send(a,cmd),{code:'PRACTICE_ROOM'});
  }
  actors.set(a.account,{...live,spiritInteraction:true});assert.throws(()=>send(a,cmd),{code:'SPIRIT_BUSY'});
  actors.set(a.account,live);
  assert.throws(()=>store.spiritAction(a.account,cmd,store.createSession(a.account)),{code:'PRACTICE_ROOM'});
  room(a);assert.throws(()=>send(a,cmd),{code:'PRACTICE_ROOM'});room(a,b);
  send(a,{action:'store',instanceId:challenger.instanceId});
  assert.throws(()=>send(a,cmd),{code:'SPIRIT_NOT_IN_BAG'});
  send(a,{action:'carry',instanceId:challenger.instanceId});
  store.removeFriend(b.account,a.account);
  assert.throws(()=>send(a,cmd),{code:'VISIT_FORBIDDEN'});
});

test('友谊PK赛 · 开战后换站、收回授权、关门或跨段都不再扣血，允许放弃原场次',t=>{
  for(const cause of ['station','withdraw','door','time']){
    const {a,b,actors,enrol,send,share,start,door,invite,tick,turn,state,db}=setup(t);enrol();
    if(cause==='time')tick(37*3600000-2*SPIRIT_RULES.hatchMs-500);
    const f=send(a,start(share())).fight,previous=a.profile();
    if(cause==='station')actors.get(a.account).server=2;
    if(cause==='withdraw')send(b,invite(false));
    if(cause==='door')door(false);
    if(cause==='time')tick(500);
    assert.throws(()=>send(a,turn(f)),{code:{station:'PRACTICE_ROOM',withdraw:'PRACTICE_CLOSED',door:'VISIT_FORBIDDEN',time:'PRACTICE_TIME'}[cause]});
    assert.deepEqual(a.profile(),previous);assert.equal(state(a).fight.turn,0);
    send(a,{action:'abandonFight',fightId:f.fightId});
    assert.equal(state(a).fight.status,'abandoned');assert.equal(db.prepare('SELECT count(*) n FROM sports_rings').get().n,0);
  }
});

test('友谊PK赛 · 挑战失败只消耗出战精灵的体力和魔法，不发分或更改主人数据',t=>{
  const {a,db,enrol,send,start,turn,share,hostData,score}=setup(t);enrol();
  const p=a.profile(),key=share(),owner=hostData();
  p.inventory.spirits[0].hp=1;
  db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
  const first=send(a,start(key)).fight;
  const fight=send(a,turn(first)).spirits.fight;
  assert.equal(fight.status,'lost');assert.equal(fight.reward,null);
  assert.equal(a.profile().inventory.spirits[0].hp,0);
  assert.throws(()=>send(a,start(key)),{code:'SPIRIT_EXHAUSTED'});
  assert.deepEqual(score(),{points:0,plays:0,rank:null});assert.deepEqual(hostData(),owner);
});

test('友谊PK赛 · 过期分享请求区分关门、培养结束与赛程已过',t=>{
  const {b,host,enrol,invite,send,door,tick}=setup(t);enrol();
  const cmd=invite();
  door(false);assert.throws(()=>send(b,cmd),{code:'PRACTICE_DOOR'});
  tick(SPIRIT_RULES.trainMs);send(b,{action:'finishTraining',instanceId:host.instanceId});
  assert.throws(()=>send(b,cmd),{code:'PRACTICE_CHANGED'});
  tick(2*86400000);assert.throws(()=>send(b,cmd),{code:'PRACTICE_TIME'});
});

test('友谊PK赛 · 写入失败回滚最后一招，重试原回合只结算一次',t=>{
  const {a,enrol,send,share,start,turn,state,score,db}=setup(t);enrol();
  let f=send(a,start(share())).fight,last;
  db.exec("CREATE TRIGGER stop_score BEFORE INSERT ON sports_rings BEGIN SELECT RAISE(ABORT,'test score'); END");
  assert.throws(()=>{
    for(let i=0;i<15&&f.status==='active';i++){last=turn(f);f=send(a,last).spirits.fight;}
  },/test score/);
  assert.deepEqual(state(a).fight,f);assert.equal(score().points,0);
  db.exec('DROP TRIGGER stop_score');
  // The discarded strike never landed. Retrying it rolls damage anew.
  const retry=send(a,last).spirits.fight;
  assert.equal(retry.turn,f.turn+1);
  f=retry;
  if(f.status==='active'){
    assert.equal(score().points,0);
    assert.throws(()=>send(a,last),{code:'FIGHT_TURN'});
    last=turn(f);f=send(a,last).spirits.fight;
  }
  assert.equal(f.status,'won');assert.equal(score().points,10);
  assert.throws(()=>send(a,last),{code:'FIGHT_FINISHED'});
});

test('团结圈圈 · 第三季只显示独立赛程与拜访入口，不触发第一季兑奖或替玩家出战',async t=>{
  const {a,store}=setup(t),ui=counter('sports','spiritRoom','#unity',{},a.profile());
  await ui.reply(store.getSports(a.account,a.context));
  assert.ok(ui.elements.some(el=>el.isConnected&&el.textContent==='团结圈圈分榜'));
  assert.ok(!ui.elements.some(el=>el.isConnected&&el.textContent.includes('领奖台')));
  ui.btn('第一季').click();ui.btn('第二季').click();ui.btn('第三季').click();
  ui.btn('去小屋拜访好友').click();
  assert.equal(ui.messages.at(-1).destination,'friendship');assert.equal(ui.requests.length,1);
});

test('训练中的精灵 · 同一只每天最多被挑战两次，两名好友同时抢同一席只落一次，首场和末场均能出招',async t=>{
 const g=setup(t),{a,b,c,store,send,state,enrol,join,share,start,turn,view,db}=g;
 const {egg}=store.chooseStarterEgg(c.account,'numbMonkey');
 const {hatched}=send(c,{action:'instantHatch',eggId:egg.eggId});
 join(c);enrol();const initial=share(),changes=[];
 const http=await activityApi(t,g,{onSpiritRoomChanged:owner=>changes.push(owner)});
 const command=(p,challenge)=>({...start(challenge),instanceId:p===a?g.challenger.instanceId:hatched.instanceId});
 const post=(p,key)=>http(p,'spirits/action',command(p,key));
 const attempts=await Promise.all([post(a,initial),post(c,initial)]);
 assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);assert.deepEqual(changes,[b.account]);
 const first=attempts[0].status===200?a:c,second=first===a?c:a;
 const f1=state(first).fight;
 assert.equal(f1.friendship.attempt,1);
 assert.equal(view(first)[0].remaining,1);assert.equal(view(second)[0].remaining,1);
 const next=view(second)[0].challenge;
 assert.notEqual(next,initial);const f2=(await post(second,next)).fight;
 assert.equal(f2.friendship.attempt,2);assert.equal(view()[0].remaining,0);
 assert.deepEqual(changes,[b.account,b.account]);
 for(const [p,f] of [[first,f1],[second,f2]]){
  assert.equal(send(p,turn(f)).spirits.fight.turn,1);
  send(p,{action:'abandonFight',fightId:f.fightId});
  assert.equal((await post(p,view(p)[0].challenge)).code,'PRACTICE_LIMIT');
  assert.equal(state(p).practiceRivals[0].remaining,0);
 }
 assert.equal(db.prepare('SELECT entries FROM spirit_practice_days').get().entries,2);
 assert.equal(state(b).practice.remaining[g.host.instanceId],0);
 assert.equal(g.score().points,0);
});

test('训练中的精灵 · 重开门、重练、重启不重置，跨北京时间零点才恢复，旧票不能消耗新一天',t=>{
 const g=setup(t),{a,b,host,state,send,enrol,share,start,view,door,tick}=g;
 enrol();const first=share();
 const abandon=key=>{const f=send(a,start(key)).fight;send(a,{action:'abandonFight',fightId:f.fightId});};
 abandon(first);door(false);door(true);
 const second=share();assert.equal(view()[0].remaining,1);
 abandon(second);assert.equal(view()[0].remaining,0);
 tick(SPIRIT_RULES.trainMs);
 send(b,{action:'finishTraining',instanceId:host.instanceId});send(b,{action:'train',instanceId:host.instanceId});
 const exhausted=share();assert.equal(view()[0].remaining,0);
 const restart=createStore({filename:g.filename,now:g.now});
 try{assert.equal(restart.spiritDisplayFor(a.account,b.account)[0].remaining,0);}finally{restart.close();}
 tick(Date.parse('2026-12-10T15:59:59.999Z')-g.now());assert.equal(view()[0].remaining,0);
 tick();assert.equal(view()[0].remaining,2);assert.notEqual(view()[0].challenge,exhausted);
 assert.throws(()=>send(a,start(exhausted)),{code:'PRACTICE_CLOSED'});
 assert.equal(state(b).practice.remaining[host.instanceId],2);
 abandon(view()[0].challenge);assert.equal(view()[0].remaining,1);
});

test('训练中的精灵 · 保存首回合失败不扣次数，开战旧包不能重复占第二次',t=>{
 const g=setup(t),{enrol,share,start,db,send,view,a}=g;
 enrol();const cmd=start(share());
 db.exec("CREATE TRIGGER fail_practice BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'stop practice'); END");
 assert.throws(()=>send(a,cmd),/stop practice/);
 db.exec('DROP TRIGGER fail_practice');
 assert.equal(view()[0].remaining,2);assert.equal(db.prepare('SELECT COUNT(*) n FROM spirit_practice_days').get().n,0);
 const f=send(a,cmd).fight;
 assert.throws(()=>send(a,cmd),{code:'SPIRIT_BUSY'});
 send(a,{action:'abandonFight',fightId:f.fightId});
 assert.throws(()=>send(a,cmd),{code:'PRACTICE_CLOSED'});
 assert.equal(view()[0].remaining,1);
});

test('训练中的精灵 · 旧版本已开战且没有扣次凭据的场次保留原结算',t=>{
 const g=setup(t),{enrol,share,start,send,db,a,turn,score}=g;
 enrol();let f=send(a,start(share())).fight;
 const row=JSON.parse(db.prepare('SELECT data FROM spirit_state WHERE account=?').get(a.account).data);
 const old=row.fight.friendship;
 old.challenge=old.approval;delete old.approval;delete old.attempt;delete old.day;
 db.prepare('UPDATE spirit_state SET data=? WHERE account=?').run(JSON.stringify(row),a.account);
 db.prepare('DELETE FROM spirit_practice_days WHERE owner=?').run(g.b.account);
 for(let i=0;i<18&&f.status==='active';i++)f=send(a,turn(f)).spirits.fight;
 assert.equal(f.status,'won');assert.equal(f.reward.xp,undefined);assert.equal(a.profile().inventory.spirits[0].xp,0);
 assert.equal(score().points,10);assert.equal(g.view()[0].remaining,2);
});

function openPK(g){
 g.send(g.b,{...g.invite(),audience:'friends'});
}
function guestPet(g){
 const {egg}=g.store.chooseStarterEgg(g.c.account,'numbMonkey');
 return g.send(g.c,{action:'instantHatch',eggId:egg.eggId}).hatched;
}
function playPK(g,p,f){
 for(let i=0;i<20&&f.status==='active';i++)f=g.send(p,g.turn(f)).spirits.fight;
 assert.equal(f.status,'won');return f;
}

test('精灵 PK · 比赛日须房主另行同意，普通访客未入队也能挑战，报名后才开的场次计团结圈圈',t=>{
 const g=setup(t),{a,b,c,enrol,send,view,share,invite,start,join}=g;
 const pet=guestPet(g);enrol();const old=share();
 assert.equal(view(c)[0].challenge,undefined);
 const cmd=key=>({...start(key),instanceId:pet.instanceId});
 assert.throws(()=>send(c,cmd(old)),{code:'PRACTICE_TIME'});
 assert.throws(()=>send(b,{...invite(false),audience:'friends'}),{code:'PRACTICE_FIELDS'});
 send(b,invite(false));openPK(g);
 const token=view(c)[0].challenge,season=view(a)[0].challenge,snapshot=g.hostData();
 assert.equal(view(c)[0].ordinary,true);assert.equal(view(a)[0].ordinary,undefined);
 assert.notEqual(token,season);
 assert.throws(()=>send(c,cmd(season)),{code:'PRACTICE_TIME'});
 assert.throws(()=>send(a,start(token)),{code:'PRACTICE_CLOSED'});
 const first=send(c,cmd(token)).fight;assert.equal(first.friendship.ordinary,true);
 join(c);
 const end=playPK(g,c,first);
 assert.deepEqual(end.reward,{xp:50,levels:1});assert.equal(c.profile().inventory.spirits[0].xp,50);
 assert.equal(view(c)[0].ordinary,undefined);assert.equal(view(c)[0].remaining,1);
 assert.equal(g.read(c).unity.now.matches[0].me.points,0);
 const next=playPK(g,c,send(c,cmd(view(c)[0].challenge)).fight);
 assert.equal(next.reward.sports.amount,10);assert.equal(g.read(c).unity.now.matches[0].me.points,10);
 assert.equal(view(a)[0].remaining,0);assert.deepEqual(g.hostData(),snapshot);
});

test('精灵 PK · 非赛日对全部好友开放，拒绝旧报名凭据、撤回、关门和跨周的授权',t=>{
 const g=setup(t),{a,b,c,enrol,send,state,view,invite,start,tick,door}=g;
 enrol();const old=g.share();tick(2*86400000);
 assert.equal(state(b).practice.contest,false);assert.equal(view(a)[0].challenge,undefined);
 assert.throws(()=>send(a,start(old)),{code:'PRACTICE_TIME'});
 const command={...invite(),previous:null};
 for(const audience of ['all','team',false,{},null])
  assert.throws(()=>send(b,{...command,audience}),{code:'PRACTICE_FIELDS'});
 send(b,{...command,audience:'friends'});
 assert.equal(view(c)[0].ordinary,true);
 const token=view(a)[0].challenge;
 assert.throws(()=>send(a,{...start(token),ordinary:true}),e=>e.status===400);
 const f=send(a,start(token)).fight;assert.equal(f.friendship.ordinary,true);
 send(b,invite(false));assert.throws(()=>send(a,g.turn(f)),{code:'PRACTICE_CLOSED'});
 send(a,{action:'abandonFight',fightId:f.fightId});
 openPK(g);assert.equal(view(a)[0].remaining,1);
 door(false);door(true);assert.equal(view(c)[0].challenge,undefined);
 openPK(g);
 tick(Date.parse('2026-12-16T15:59:59.500Z')-g.now());
 const current=send(a,start(view(a)[0].challenge)).fight;
 tick(500);assert.equal(view(c)[0].challenge,undefined);
 assert.throws(()=>send(a,g.turn(current)),{code:'PRACTICE_TIME'});
});

test('精灵 PK · 赛期结束后只有全部好友授权延续，普通胜场不加任一赛季积分',t=>{
 const g=setup(t);g.enrol();openPK(g);
 const seasonal=g.view()[0].challenge;
 g.tick(2*86400000);
 const pet=g.view()[0];assert.equal(pet.ordinary,true);assert.notEqual(pet.challenge,seasonal);
 const before=g.read(),host=g.hostData();
 const f=playPK(g,g.a,g.send(g.a,g.start(pet.challenge)).fight);
 assert.deepEqual(f.reward,{xp:50,levels:1});
 assert.deepEqual(g.read(),before);assert.deepEqual(g.hostData(),host);
 assert.equal(g.db.prepare('SELECT count(*) n FROM sports_rings').get().n,0);
});
