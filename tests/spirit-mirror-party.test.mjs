import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {defaultProfile} from '../server/store.mjs';
import {createSpiritStore} from '../server/spirit-store.mjs';
import {SPIRIT_RULES as R,xpForLevel} from '../server/spirit-catalog.mjs';
import {createSeason} from '../server/sports-season.mjs';
import {SPORTS_TEAMS} from '../server/sports-store.mjs';
import {createSummerStars} from '../server/summer-stars.mjs';
import {mirrors} from '../server/echoes.mjs';

const account='7735001',point='100001',ctx={sessionId:'mirror-session'};
const pet=(id,extra={})=>({instanceId:randomUUID(),id,level:1,location:'bag',...extra});
const turn=(f,move='attack',extra={})=>({action:'fightTurn',fightId:f.fightId,expectedTurn:f.turn,move,...extra});
const swap=(f,nextId)=>turn(f,'switch',{nextId});
const abort=f=>({action:'abandonFight',fightId:f.fightId});

function setup(t,{pets=[pet('seedBaby'),pet('numbMonkey')],roll=99,stamp='2026-08-10T08:59:59.999Z'}={}){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL) STRICT;'+
    'CREATE TABLE sports_members(account TEXT PRIMARY KEY,team TEXT NOT NULL,joined INTEGER NOT NULL) STRICT;');
  const one=(s,...args)=>db.prepare(s).get(...args),run=(s,...args)=>db.prepare(s).run(...args);
  let time=Date.parse(stamp),draws=0,store;
  const now=()=>time,live={owner:'',scene:'mirrorWetland',server:1,teamId:null};
  const requireProfile=()=>JSON.parse(one('SELECT profile FROM users WHERE account=?',account).profile);
  const persist=p=>{p.revision++;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);};
  const getLiveActor=(id,c)=>id===account&&c?.sessionId===ctx.sessionId?live:null;
  const random=(min,max)=>{if(max===100){draws++;return roll;}return min;};
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}
  }
  const season=createSeason(db,SPORTS_TEAMS,db.prepare('SELECT team,joined FROM sports_members WHERE account=?'));
  const options={db,one,run,transaction,now,getLiveActor,requireProfile,persist,season,random};
  const {talent}=createSummerStars(options);
  const open=()=>store=createSpiritStore({...options,talent});
  open();
  const p=defaultProfile(account,'镜像');
  p.inventory.spirits=pets;
  run('INSERT INTO users VALUES(?,?)',account,JSON.stringify({...p,scene:live.scene,server:live.server}));
  run('INSERT INTO sports_members VALUES(?,?,?)',account,SPORTS_TEAMS[0].id,now()-1000);
  const view=()=>store.getSpirits(account).spirits;
  const act=(body,c=ctx)=>store.spiritAction(account,body,c);
  const state=()=>JSON.parse(one('SELECT data FROM spirit_state WHERE account=?',account).data);
  const restore=d=>run('UPDATE spirit_state SET data=? WHERE account=?',JSON.stringify(d),account);
  const team=view().owned.filter(r=>r.location==='bag'&&r.hp).map(r=>r.instanceId);
  const start={action:'startFight',mode:'mirror',point,instanceId:team[0],team};
  const go=(scene,server=1)=>{Object.assign(live,{scene,server});persist({...requireProfile(),scene,server});};
  const fight=body=>act(body).spirits.fight;
  function finish(f){
    for(let i=0;i<20&&f.status==='active';i++)
      f=fight(turn(f,f.player.mp>=f.player.skills[0].mp?'element':'attack'));
    assert.equal(f.status,'won');
    return f;
  }
  const snapshot=()=>JSON.stringify(['users','spirit_state','sports_scores','sports_wings','spirit_trial_starts',
    'spirit_trial_results','spirit_growth_matches','spirit_bottle_fights','summer_marks'].map(k=>db.prepare('SELECT * FROM '+k+' ORDER BY rowid').all()));
  function reject(code,...args){
    const before=snapshot();
    assert.throws(()=>act(...args),{code});assert.equal(snapshot(),before);
  }
  return {start,view,act,fight,finish,reject,live,go,open,one,persist,requireProfile,state,restore,
    advance:ms=>time+=ms,draws:()=>draws};
}

test('六处共 33 个光点可选首胜轮换，谜题不开放。只接收全部在包且可出战的实例',t=>{
  const pets=[pet('seedBaby'),pet('dropBaby'),pet('seedBaby'),pet('numbMonkey'),pet('dropBaby'),pet('dropBaby',{location:'storage'})];
  const x=setup(t,{pets}),[a,b,c,d,e]=x.start.team;
  assert.equal(x.start.team.length,R.bagSlots);
  for(const team of [null,[],[a],[a,b,c,e],[a,b,c,d,a],[a,b,c,e,d],[a,b,c,d,pets[5].instanceId],[a,b,c,d,e,'extra']])
    x.reject('PARTY_ROSTER',{...x.start,team});
  for(const more of [{hunt:true},{xp:1},{nextId:c},{point:undefined},{mode:'course'},{mode:'tutorial'}])
    x.reject('SPIRIT_FIELDS',{...x.start,...more});
  x.reject('MIRROR_POINT',{...x.start,point:'unknown'});
  let rooms=0,count=0;
  for(const {scene,keys} of mirrors){
    x.go(scene);
    const m=x.view().mirror;
    if(keys[0].startsWith('echo')){
      assert.equal(m,undefined);x.reject('MIRROR_ROOM',{...x.start,point:keys[0]});continue;
    }
    assert.equal(m.partyVersion,1);
    rooms++;count+=keys.length;
    const team=[c,a,b,d,e];
    const f=x.fight({...x.start,point:keys[0],instanceId:c,team});
    assert.equal(f.trialOrigin,undefined);assert.equal(f.party.version,1);
    assert.deepEqual(f.party.members.map(m=>m.instanceId),team);
    assert.equal(f.party.scene,scene);assert.equal(f.mirror.key,keys[0]);
    x.fight(abort(f));
    assert.equal(x.view().mirror.won,0);
  }
  assert.equal(rooms,6);assert.equal(count,33);
  assert.equal(x.draws(),0);
});

test('原站原镜像才可轮换，换场、断线、作客、旧会话请求和过时回合均不动库存',t=>{
  const x=setup(t),[a,b]=x.start.team;
  x.reject('MIRROR_ROOM',x.start,{});
  x.reject('MIRROR_ROOM',x.start,{sessionId:'another'});
  x.live.owner='好友';x.reject('MIRROR_ROOM',x.start);x.live.owner='';
  x.persist({...x.requireProfile(),visitOwner:'好友'});x.reject('MIRROR_ROOM',x.start);
  x.persist({...x.requireProfile(),visitOwner:''});
  x.live.teamId=1;x.reject('MIRROR_ROOM',x.start);x.live.teamId=null;
  x.live.spiritInteraction=true;x.reject('SPIRIT_BUSY',x.start);x.live.spiritInteraction=false;
  const f=x.fight(x.start),cmd=swap(f,b);
  x.reject('SPIRIT_BUSY',x.start);
  for(const action of ['release','store','train'])x.reject('SPIRIT_BUSY',{action,instanceId:b});
  x.reject('MIRROR_ROOM',cmd,{sessionId:'old'});
  x.live.scene='mirrorDitch';x.reject('MIRROR_ROOM',cmd);
  x.go('mirrorDitch');x.reject('MIRROR_ROOM',turn(f));
  x.go('mirrorWetland',2);x.reject('MIRROR_ROOM',cmd);
  x.go('mirrorWetland');
  const live=x.requireProfile(),changed=structuredClone(live);
  changed.inventory.spirits[1].mp--;x.persist(changed);
  x.reject('PARTY_CHANGED',cmd);x.persist(live);
  x.reject('PARTY_SWITCH',swap(f,a));x.reject('PARTY_SWITCH',swap(f,'unknown'));
  x.reject('SPIRIT_FIELDS',{...cmd,medicineId:'leaf'});
  const g=x.fight(cmd);
  x.reject('FIGHT_TURN',cmd);x.open();
  assert.deepEqual(x.view().fight,g);
  assert.equal(g.party.activeId,b);assert.equal(g.instanceId,a);
  assert.equal(g.enemy.hp,f.enemy.hp);assert.equal(g.turn,1);
  assert.equal(g.player.hp,f.party.members[1].hp);
  assert.equal(f.mirror.advantage,false);assert.equal(g.mirror.advantage,true);
  const back=x.fight(swap(g,a));assert.equal(back.mirror.advantage,false);
  x.go('mirrorOasis');assert.equal(x.fight(abort(back)).status,'abandoned');
  x.go('mirrorWetland');
  const again=x.fight(x.start);
  x.advance(R.fightExpiryMs);
  assert.equal(x.view().fight.status,'abandoned');x.reject('FIGHT_FINISHED',turn(again));
  assert.equal(x.draws(),0);assert.equal(x.view().mirror.won,0);
});

test('17 点边界前开战，换将和重登不改双倍报价。按实伤和等级分摊，只判一次掉蛋和彩带',t=>{
  const x=setup(t,{pets:[pet('seedBaby',{xp:xpForLevel(2)-1}),pet('numbMonkey',{level:3}),pet('seedBaby')],roll:10});
  const ids=x.start.team,p=x.requireProfile(),first=x.fight(x.start);
  assert.equal(first.mirror.xp,24);assert.equal(first.mirror.bonus.eggChance,11);
  const a=x.fight(turn(first));
  assert.equal(a.enemy.hp,90);
  x.advance(1);x.open();
  const mid=x.view().mirror;
  assert.equal(mid.double,false);assert.equal(mid.entries[0].xp,24);
  const f=x.finish(x.fight(swap(a,ids[1]))),r=f.reward;
  assert.equal(f.enemy.level,1);assert.equal(f.player.level,3);
  assert.deepEqual(r.shares,[
    {instanceId:ids[0],rate:100,damage:10,xp:2,levels:1},
    {instanceId:ids[1],rate:70,damage:90,xp:15,levels:0},
    {instanceId:ids[2],rate:100,damage:0,xp:0,levels:0}
  ]);
  assert.equal(f.party.hits.reduce((sum,s)=>sum+s.amount,0),f.enemy.stats.maxHp);
  assert.equal(r.xp,17);assert.equal(r.levels,1);assert.equal(r.base,24);
  assert.equal(r.coins,undefined);assert.equal(r.limited,undefined);
  assert.equal(x.requireProfile().coins,p.coins);
  const v=x.view();
  assert.deepEqual(v.owned.map(s=>s.xp),[41,xpForLevel(3)+15,0]);
  assert.equal(v.owned[0].hp,v.owned[0].stats.maxHp);
  assert.equal(v.mirror.earnedXp,17);assert.equal(v.mirror.entries[0].earnedXp,17);
  assert.equal(r.drop.kind,'egg');assert.equal(v.eggs.length,1);
  assert.equal(v.eggs[0].eggId,r.drop.eggId);assert.equal(v.eggs[0].manual,true);
  assert.equal(r.sports.amount,6);assert.equal(r.sports.plays,1);assert.equal(r.sports.kind,'mirror');
  assert.equal(f.bottles.amount,2);assert.equal(f.bottles.level,1);
  for(const table of ['sports_wings','spirit_trial_starts','spirit_trial_results'])
    assert.equal(x.one('SELECT count(*) n FROM '+table).n,0);
  x.reject('FIGHT_FINISHED',turn({...f,turn:f.turn-1},'element'));
  x.reject('MIRROR_PARTY',x.start);
  assert.equal(x.act({action:'collectMirrorEgg',point}).replayed,true);
  x.open();assert.deepEqual(x.view().fight.reward,r);
  assert.equal(x.draws(),1);assert.equal(x.view().eggs.length,1);
});

test('阵亡者实伤保留但不得经验，不能药救或换回。全员倒下后仍是未胜光点',t=>{
  const x=setup(t,{pets:[pet('seedBaby',{hp:1}),pet('numbMonkey',{level:3})],roll:11});
  const [lead,next]=x.start.team,down=x.fight(turn(x.fight(x.start)));
  assert.equal(down.status,'active');assert.equal(down.player.hp,0);
  x.reject('PARTY_DOWN',turn(down));x.reject('PARTY_DOWN',turn(down,'medicine',{medicineId:'leaf'}));
  const active=x.fight(swap(down,next));
  x.reject('PARTY_SWITCH',swap(active,lead));
  const won=x.finish(active);
  assert.deepEqual(won.reward.shares.map(s=>[s.damage,s.rate,s.xp]),[[10,0,0],[90,70,15]]);
  assert.equal(won.reward.xp,15);assert.equal(x.view().owned[0].hp,0);
  assert.equal(won.reward.drop.kind,'medicine');assert.equal(x.draws(),1);
  assert.deepEqual(x.view().medicines.map(m=>[m.id,m.count]),[['leaf',1]]);

  const y=setup(t,{pets:[pet('seedBaby',{hp:1}),pet('seedBaby',{hp:1})]});
  const second=y.fight(swap(y.fight(turn(y.fight(y.start))),y.start.team[1]));
  const lost=y.fight(turn(second));
  assert.equal(lost.status,'lost');assert.equal(lost.reward,null);
  assert.equal(y.view().mirror.won,0);assert.equal(y.draws(),0);
  assert.deepEqual(y.view().owned.map(m=>m.hp),[0,0]);
  assert.equal(y.one('SELECT count(*) n FROM sports_scores').n,0);
});

test('六月专属时段末毫秒开局，按不同实例分配，过量伤害封顶。高等级折算不影响其他成员',t=>{
  for(const [i,rate] of [100,90,70,50,30,10,10].entries()){
    const x=setup(t,{pets:[pet('seedBaby'),pet('seedBaby',{level:i+1})],stamp:'2026-06-27T15:59:59.999Z'});
    const f=x.fight(x.start);
    assert.equal(f.mirror.xpEvent,'june');x.advance(1);
    const active=x.fight(swap(f,x.start.team[1])),done=x.finish(active),r=done.reward;
    assert.equal(r.xpEvent,'june');assert.equal(r.xpRate,2);
    assert.equal(r.base,24);assert.equal(r.xp,Math.floor(24*rate/100));
    assert.equal(done.party.members[1].damage,f.enemy.stats.maxHp);
    assert.deepEqual(r.shares.map(s=>[s.rate,s.damage,s.xp]),[[100,0,0],[rate,100,r.xp]]);
    assert.equal(x.view().mirror.entries[0].earnedXp,r.xp);
  }
});

test('仓满原光点留蛋，不把换将次数当成掉落次数，空出位置后可再取并手动孵化',t=>{
  const reserve=Array.from({length:R.maxOwned-2},()=>pet('dropBaby',{location:'storage'}));
  const x=setup(t,{pets:[pet('seedBaby'),pet('numbMonkey'),...reserve],roll:0});
  const f=x.finish(x.fight(swap(x.fight(x.start),x.start.team[1]))),pick={action:'collectMirrorEgg',point};
  assert.equal(f.reward.drop.pending,true);assert.equal(x.view().eggs.length,0);
  x.reject('SPIRIT_CAPACITY',pick);
  x.act({action:'release',instanceId:reserve[0].instanceId});
  x.open();const r=x.act(pick);
  assert.equal(r.replayed,false);assert.equal(x.act(pick).replayed,true);
  const {eggId}=r.drop;
  assert.equal(x.view().eggs[0].eggId,eggId);assert.equal(x.view().fight.reward.drop.eggId,eggId);
  x.act({action:'startHatch',eggId});x.advance(r.drop.hatchMs);
  x.act({action:'hatch',eggId});assert.equal(x.act(pick).replayed,true);
  assert.equal(x.view().eggs.length,0);assert.equal(x.view().owned.length,R.maxOwned);
  assert.equal(x.draws(),1);
});

test('整场镜像仅触发一次原成长季、瓶子和彩带，下一周期可单只复战或寻蛋，不能带队重复争首胜',t=>{
  const x=setup(t,{pets:[pet('seedBaby'),pet('numbMonkey',{level:6})],stamp:'2026-05-18T03:00:00Z'});
  const {team,...solo}=x.start;
  const f=x.finish(x.fight(swap(x.fight(x.start),team[1])));
  assert.equal(f.reward.growth.stars,1);
  assert.equal(f.reward.growth.level,1);assert.equal(f.reward.growth.opponent,1);
  assert.equal(f.bottles.amount,2);assert.equal(f.reward.sports.amount,6);
  assert.equal(f.reward.xp,1);
  x.advance(7*86400000);x.open();
  assert.equal(x.view().mirror.entries[0].rematch,true);
  x.reject('MIRROR_PARTY',x.start);
  x.reject('SPIRIT_FIELDS',{...x.start,hunt:true});
  const again=x.finish(x.fight(solo));
  assert.equal(again.party,undefined);assert.equal(again.reward.repeat,true);
  assert.equal(again.reward.xp,0);assert.equal(again.reward.sports.amount,6);
  assert.equal(x.draws(),1);
  const hunt=x.finish(x.fight({...solo,hunt:true,instanceId:team[1]}));
  assert.equal(hunt.reward.hunt,true);assert.equal(hunt.reward.xp,0);
  assert.equal(hunt.reward.sports,undefined);assert.equal(hunt.reward.growth,undefined);
  assert.equal(hunt.bottles,undefined);assert.equal(x.draws(),2);
  assert.equal(x.one('SELECT count(*) n FROM spirit_growth_matches').n,2);
  assert.equal(x.one('SELECT count(*) n FROM spirit_bottle_fights').n,2);
  assert.equal(x.one('SELECT sum(ribbons) n FROM sports_scores').n,12);
  assert.equal(x.view().mirror.earnedXp,1);
});

test('一张地图清空只发原活力瓶，周三开战跨周没有彩带，普通试炼仍按原规则结算',t=>{
  const x=setup(t,{pets:[pet('seedBaby'),pet('numbMonkey',{level:30})],stamp:'2026-08-12T15:59:59.999Z'});
  const before=x.requireProfile().coins,keys=x.view().mirror.entries.map(r=>r.key);
  for(const [i,k] of keys.entries()){
    const f=x.fight({...x.start,point:k});
    if(!i)x.advance(1);
    const w=x.finish(x.fight(swap(f,x.start.team[1])));
    assert.equal(w.reward.sports,undefined);
    assert.equal(w.reward.bottle,i===keys.length-1);
    assert.equal(w.reward.won,i+1);
  }
  assert.equal(x.draws(),keys.length);
  assert.deepEqual(x.view().medicines.map(r=>[r.id,r.count]),[['vitality',1]]);
  assert.equal(x.requireProfile().coins,before);
  const trial={action:'startFight',mode:'trial',instanceId:x.start.instanceId,team:x.start.team};
  x.reject('PARTY_ROOM',trial);
  x.go('spiritRoom');x.live.owner=account;
  x.persist({...x.requireProfile(),visitOwner:account});
  const w=x.finish(x.fight(swap(x.fight(trial),trial.team[1])));
  assert.equal(w.trialOrigin.party,1);assert.equal(w.reward.base,15);
  assert.equal(w.reward.coins,5);assert.equal(x.requireProfile().coins,before+5);
  assert.equal(x.one('SELECT count(*) n FROM spirit_trial_results').n,1);
  assert.equal(x.one('SELECT count(*) n FROM sports_scores').n,0);
  assert.equal(x.one('SELECT count(*) n FROM sports_wings').n,0);
});

test('旧档单只在途战斗没有队伍和新报价，沿用 12 点旧额，不追补掉落或换将',t=>{
  const x=setup(t,{roll:0}),{team,...solo}=x.start;
  const f=x.fight({...solo,point:'100002'}),d=x.state();
  assert.equal(f.mirror.xp,28);
  for(const key of ['xp','xpRate','xpEndsAt','bonus'])delete d.fight.mirror[key];
  x.restore(d);x.open();
  x.reject('PARTY_SWITCH',swap(f,team[1]));
  assert.equal(x.view().fight.party,undefined);
  const w=x.finish(x.view().fight);
  assert.equal(w.reward.xp,12);assert.equal(w.reward.base,undefined);
  assert.equal(w.reward.shares,undefined);assert.equal(x.draws(),0);
  assert.equal(x.view().mirror.entries[1].earnedXp,12);assert.equal(x.view().owned[1].xp,0);
});

test('培养中的同伴不计入首发名单，原队员各带自己的体力、魔力，药品占回合且不能重用旧回合',t=>{
  const x=setup(t,{pets:[pet('seedBaby',{hp:60}),pet('numbMonkey'),pet('dropBaby')]});
  const [a,b,c]=x.start.team;
  x.act({action:'train',instanceId:c});
  x.reject('PARTY_ROSTER',x.start);
  const d=x.state();d.medicines={leaf:1};x.restore(d);
  const f=x.fight({...x.start,team:[a,b]});
  const hit=x.fight(turn(f,'element'));
  const rest=x.fight(swap(hit,b));
  x.reject('PARTY_SWITCH',swap(rest,c));
  const next=x.fight(swap(rest,a));
  assert.equal(next.player.mp,hit.player.mp);
  const dose=turn(next,'medicine',{medicineId:'leaf'});
  const healed=x.fight(dose);
  assert.equal(healed.turn,next.turn+1);assert.equal(healed.enemy.hp,next.enemy.hp);
  assert.ok(healed.player.hp>hit.player.hp);
  assert.equal(healed.party.members[0].damage,hit.party.members[0].damage);
  x.reject('FIGHT_TURN',dose);x.reject('MEDICINE_EMPTY',turn(healed,'medicine',{medicineId:'leaf'}));
  const won=x.finish(x.fight(swap(healed,b)));
  assert.deepEqual(won.reward.shares.map(s=>s.instanceId),[a,b]);
  assert.equal(x.view().owned[2].xp,0);
});
