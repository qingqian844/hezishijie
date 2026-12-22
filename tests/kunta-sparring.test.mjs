import test from 'node:test';
import assert from 'node:assert/strict';
import {kuntaFixture} from './helpers/kunta-fixture.mjs';

function school(t){
 const x=kuntaFixture(t);
 const enroll=name=>{const a=x.user(name);x.enroll(a);return a;};
 const a=enroll('晨曦'),b=enroll('雨点'),c=enroll('浪花');
 x.scene(a,'meditationRoom');
 const visit=(target=b,options={})=>x.world.getSparring(a,{target,...options}).visit;
 function prepare(mode='challenge',target=b){
  const {day,venue}=visit(target),rival=mode==='recruit'&&venue.holder?venue.holder:venue;
  return {action:'spar',day,server:1,target,mode,opponent:rival.account,
   opponentRevision:rival.kunta.revision,expectedRevision:x.revision(a),requestId:x.id()};
 }
 const act=body=>x.act(a,body);
 const saved=id=>({k:x.world.getKunta(id).kunta,p:x.world.getProfile(id)});
 return {x,a,b,c,enroll,visit,prepare,act,saved};
}
function checkFight(x,a,b,before,r){
 const {me,enemy,outcome,rounds}=r.sparring;
 assert.equal(me.account,a);assert.equal(enemy.account,b);assert.ok(rounds.length>=1&&rounds.length<=100);
 let m=me.stamina,e=enemy.stamina;
 for(const row of rounds){
  assert.ok(e>0&&m>0);assert.ok(row.attack.damage>0);e-=row.attack.damage;
  if(e){assert.ok(row.reply.damage>0);m-=row.reply.damage;}else assert.equal(row.reply,null);
  assert.equal(e,row.enemyHp);assert.equal(m,row.playerHp);assert.ok(e>=0&&m>=0);
 }
 assert.equal(outcome,e===0?'won':'lost');assert.equal(Math.min(m,e),0);
 const [xp,coins,orders]=e===0?[119,56,10]:[56,38,3];
 assert.deepEqual([r.growth.xpAdded,r.growth.worldCoins,r.growth.ordersAdded],[xp,coins,orders]);
 assert.equal(r.kunta.totalXp,before.k.totalXp+xp);
 assert.equal(r.kunta.secretOrders,before.k.secretOrders+orders);
 assert.equal(r.kunta.dojo.energy,before.k.dojo.energy-5);
 assert.equal(r.profile.coins,before.p.coins+coins);
 assert.equal(x.world.getProfile(a).coins,before.p.coins+coins);
 assert.doesNotMatch(JSON.stringify(r.sparring),/instanceId|secretOrders|inventory|bankCoins|password|acquired_receipt_id/);
}
test('recommended and accepted friend pages contain six real public boxes; blocked and non-enrolled never appear',t=>{
 const {x,a,b,c,visit,enroll}=school(t),not=x.user('新人'),more=[];
 for(let i=0;i<6;i++)more.push(enroll('学员'+'甲乙丙丁戊己'[i]));
 x.friends(a,b);x.friends(a,not);x.friends(a,more[3]);
 x.world.blockFriend(more[2],a);
 const before=x.count('kunta_events'),one=visit(),two=visit(b,{page:99}),friends=visit(b,{tab:'friends'});
 assert.equal(one.roster.members.length,6);assert.equal(two.roster.page,2);
 assert.deepEqual(two.roster.members.map(v=>v.account),[more[5]]);
 assert.deepEqual(friends.roster.members.map(v=>v.account),[b,more[3]]);
 assert.equal(x.count('kunta_events'),before);
 assert.equal(one.venue.kunta.account,b);assert.equal(one.venue.holder,null);assert.deepEqual(one.history,[]);
 assert.doesNotMatch(JSON.stringify(one),/instanceId|secretOrders|inventory|coins|createdAt|bag|energy|\.sqlite|password|practiceId|session|server/);
 assert.throws(()=>visit(more[2]),{code:'KUNTA_VISIT_UNAVAILABLE'});
 assert.throws(()=>visit(not),{code:'KUNTA_VISIT_UNAVAILABLE'});
 assert.throws(()=>visit(c,{tab:'everyone'}),{code:'KUNTA_VISIT_FIELDS'});
 assert.throws(()=>visit(c,{page:0}),{code:'KUNTA_VISIT_FIELDS'});
 x.scene(not,'meditationRoom');assert.throws(()=>x.world.getSparring(not),{code:'KUNTA_VISIT_ENROLL'});
});
test('offline challenge and recruitment are distinct; resolve and replay once, no live duel, reward or mission on the other side',t=>{
 const {x,a,b,visit,prepare,act,saved}=school(t);
 x.friends(a,b);x.presence.delete(b);
 const before=saved(a),other=saved(b),body=prepare(),first=act(body);
 checkFight(x,a,b,before,first);
 assert.deepEqual(saved(b),other);assert.equal(x.count('yinwei_duel_completions'),0);
 assert.equal(x.count('yinwei_duel_locks'),0);
 assert.throws(()=>act(prepare()),{code:'KUNTA_VISIT_PLAYED'});
 assert.throws(()=>act({...body,mode:'recruit'}),{code:'KUNTA_REQUEST_CONFLICT'});
 const middle=saved(a),second=act(prepare('recruit'));
 checkFight(x,a,b,middle,second);
 assert.equal(second.sparring.titleWon,second.sparring.outcome==='won');
 assert.equal(visit().venue.holder?.account??null,second.sparring.titleWon?a:null);
 assert.equal(first.sparring.arena,'temple');assert.equal(second.sparring.arena,'underwater');
 assert.equal(visit().history.length,2);
 const after=saved(a);x.reopen();
 const replay=act(body);
 assert.equal(replay.replayed,true);assert.deepEqual(replay.sparring,first.sparring);
 assert.deepEqual(replay.growth,first.growth);assert.equal(replay.profile.coins,after.p.coins);
 assert.deepEqual(saved(a),after);assert.deepEqual(saved(b),other);
 assert.throws(()=>act(prepare()),{code:'KUNTA_VISIT_PLAYED'});
});
test('server recomputes both sides: stale equipment, scene, forged stats, block and self cannot consume or issue an award',t=>{
 const {x,a,b,c,prepare,act,saved}=school(t);
 const body=prepare(),before=saved(a);
 for(const extra of [{coins:500},{avatar:{}},{move:'wheel'},{outcome:'won'},{account:c},{award:true}])
  assert.throws(()=>act({...body,...extra}),{code:'KUNTA_FIELDS'});
 for(const extra of [{server:3},{day:0},{target:a},{opponent:a},{opponent:c},{opponentRevision:0}])
  assert.throws(()=>act({...body,...extra}),{code:'KUNTA_VISIT_CHANGED'});
 assert.throws(()=>act({...body,target:42}),{code:'KUNTA_VISIT_FIELDS'});
 assert.throws(()=>act({...body,mode:'duel'}),{code:'KUNTA_VISIT_FIELDS'});
 x.act(b,{action:'unequip',slot:'talisman',expectedRevision:x.revision(b)});
 assert.throws(()=>act(body),{code:'KUNTA_VISIT_CHANGED'});
 const current=prepare();x.world.blockFriend(a,b);
 assert.throws(()=>act(current),{code:'KUNTA_VISIT_UNAVAILABLE'});
 assert.deepEqual(saved(a),before);
 x.scene(a,'towerHall');assert.throws(()=>act(current),{code:'KUNTA_VISIT_SCENE'});
 x.scene(a,'meditationRoom');const other=prepare('challenge',c);
 x.act(a,{action:'startPractice',expectedRevision:other.expectedRevision});
 assert.throws(()=>act({...other,expectedRevision:x.revision(a)}),{code:'KUNTA_BUSY'});
});
test('a defended title changes the challenger; blocked owners and changed champions cannot be fought through a stale panel',t=>{
 const {x,a,b,c,visit,prepare,act,saved}=school(t);
 const old=prepare('recruit'),stamp=visit().day;
 const insert=x.db.prepare('INSERT OR REPLACE INTO kunta_dojo_titles VALUES(?,?,?,?)');
 insert.run(b,c,stamp,x.now());
 assert.throws(()=>act(old),{code:'KUNTA_VISIT_CHANGED'});
 assert.deepEqual(visit(c).venue.students.map(p=>p.account),[b]);
 assert.equal(visit().venue.holder.account,c);
 const next=prepare('recruit');assert.equal(next.opponent,c);
 x.world.blockFriend(c,a);assert.equal(visit().venue.holder,null);assert.equal(visit().venue.canRecruit,false);
 assert.throws(()=>act(next),{code:'KUNTA_VISIT_CHANGED'});
 x.world.unblockFriend(c,a);
 const before=saved(a),guard=saved(c),pupil=saved(b);
 checkFight(x,a,c,before,act(next));assert.deepEqual(saved(b),pupil);assert.deepEqual(saved(c),guard);
 assert.equal(visit().history.length,1);
 x.advance(visit().resetAt-x.now());assert.equal(visit().venue.holder,null);assert.equal(visit().history.length,0);
});
test('six settlements per local day; UTC+8 rollover, rolling energy and permanent retry key',t=>{
 const {x,a,b,c,visit,enroll,prepare,act}=school(t);
 const fresh=[b,c,...Array.from({length:5},(_,i)=>enroll('对手'+'甲乙丙丁戊'[i]))];
 const start=visit(),key=prepare();
 for(const [i,id] of fresh.slice(0,6).entries())act(i===0?key:prepare('challenge',id));
 assert.equal(visit().history.length,6);
 const seventh=prepare('challenge',fresh[6]);assert.throws(()=>act(seventh),{code:'KUNTA_VISIT_LIMIT'});
 assert.equal(x.world.getKunta(a).kunta.dojo.energy,70);
 x.advance(start.resetAt-x.now()-1);assert.equal(visit().history.length,6);
 x.advance(1);assert.equal(visit().history.length,0);assert.equal(visit().day,start.day+1);
 assert.throws(()=>act(seventh),{code:'KUNTA_VISIT_CHANGED'});
 assert.equal(act(key).replayed,true);assert.equal(visit().history.length,0);
 assert.equal(act(prepare()).replayed,false);assert.equal(visit().history.length,1);
});
test('a late SQLite failure rolls back the wallet, energy, battle and title; same nonce can settle after rollback',t=>{
 const {x,a,b,visit,prepare,act,saved}=school(t),body=prepare('recruit'),before=saved(a),other=saved(b);
 x.db.exec("CREATE TRIGGER stop_spar BEFORE INSERT ON kunta_actions BEGIN SELECT RAISE(ABORT,'late-spar-error'); END");
 assert.throws(()=>act(body),/late-spar-error/);assert.deepEqual(saved(a),before);assert.deepEqual(saved(b),other);
 assert.equal(visit().venue.holder,null);assert.deepEqual(visit().history,[]);
 x.db.exec('DROP TRIGGER stop_spar');
 const r=act(body);checkFight(x,a,b,before,r);assert.equal(act(body).replayed,true);assert.equal(visit().history.length,1);
});

test('own dojo receives only active inscriptions, honors blocking immediately and clears the display at Beijing midnight',t=>{
 const {x,a,b,c,visit}=school(t);
 const {day,resetAt}=visit();
 const write=x.db.prepare('INSERT INTO kunta_dojo_titles VALUES(?,?,?,?)');
 write.run(b,a,day,x.now());write.run(a,c,day,x.now());
 const own=()=>x.world.getKunta(a).dojoVisitors;
 assert.equal(own().resetAt,resetAt);
 assert.equal(own().holder.account,c);assert.equal(own().students[0].account,b);
 assert.doesNotMatch(JSON.stringify(own()),/instanceId|kunta|loadout|revision|secretOrders|coins|energy|inventory/);
 assert.equal(x.world.getKunta(b).dojoVisitors,undefined);
 x.world.blockFriend(a,b);x.world.blockFriend(c,a);
 assert.deepEqual(own(),{holder:null,students:[],resetAt});
 x.world.unblockFriend(a,b);x.world.unblockFriend(c,a);
 assert.equal(own().students.length,1);x.advance(resetAt-x.now());
 assert.equal(own().holder,null);assert.equal(own().students.length,0);
});

test('运气点只计主动挑战好友的一方，招募和非好友切磋不计分',t=>{
 const {x,a,b,c,prepare,act}=school(t);x.friends(a,b);
 const body=prepare(),r=act(body);
 assert.equal(r.growth.fortune.points,r.sparring.outcome==='won'?2:1);
 assert.equal(act(body).replayed,true);
 assert.equal(act(prepare('recruit')).growth.fortune,undefined);
 assert.equal(act(prepare('challenge',c)).growth.fortune,undefined);
 assert.equal(x.db.prepare('SELECT count(*) n FROM kunta_fortune_marks').get().n,1);
});

test('夏日道场 · 主动出战按受理时间翻倍，被挑战者不加经验，切磋不使用闯塔卡',t=>{
 for(const [mode,offset,rate] of [['challenge',-1,1],['challenge',0,2],['recruit',0,2],['challenge',4*3600000,1]]){
  const {x,a,b,prepare,act,saved}=school(t);
  x.advance(Date.parse('2033-05-18T13:00:00+08:00')-x.now()+offset);
  x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.cardStock',json(?),'$.activeCard','60000004') WHERE account=?").run('{"60000004":1}',a);
  const before=saved(b),cmd=prepare(mode),r=act(cmd),win=r.sparring.outcome==='won';
  assert.equal(r.growth.xpAdded,(win?119:56)*rate);
  assert.equal(r.growth.summerXp,rate===2?2:undefined);assert.equal(r.sparring.summer?.at,rate===2?x.now():undefined);
  assert.equal(r.growth.ordersAdded,win?10:3);assert.equal(r.growth.worldCoins,win?56:38);
  assert.equal(r.kunta.supplies.active.left,1);assert.deepEqual(saved(b),before);
  x.advance(1);assert.deepEqual(act(cmd).growth,r.growth);
  assert.equal(saved(a).k.totalXp,r.growth.xpAdded);
 }
});
