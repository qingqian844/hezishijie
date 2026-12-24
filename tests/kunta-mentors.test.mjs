import {randomUUID} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {kuntaFixture} from './helpers/kunta-fixture.mjs';

function family(t){
 const x=kuntaFixture(t);
 const level=(a,xp)=>x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',?) WHERE account=?").run(xp,a);
 function enroll(name,xp=0){
  const a=x.user(name);x.enroll(a);x.scene(a,'meditationRoom');if(xp)level(a,xp);return a;
 }
 const a=enroll('青松',13875),b=enroll('竹叶'),c=enroll('朝露');
 const home=id=>x.world.getKunta(id).dojoVisitors;
 const visit=(id,target)=>x.world.getSparring(id,{target}).visit;
 function request(id,target){
  const {day,venue}=visit(id,target),other=venue.holder||venue;
  return {action:'spar',day,server:1,mode:'recruit',target,opponent:other.account,seat:venue.school.seat,
   opponentRevision:other.kunta.revision,expectedRevision:x.revision(id),requestId:x.id()};
 }
 const snapshot=id=>[x.world.getProfile(id),x.world.getKunta(id).kunta];
 function win(master,pupil){
  // Use the real sparring rolls, including defensive moves and critical hits.
  for(let i=0;i<6;i++){
   const body=request(master,pupil),r=x.act(master,body);
   if(r.sparring.titleWon)return {body,r};
   assert.deepEqual(r.sparring.school,{seat:body.seat});
   x.advance(86400000);
  }
  assert.fail('未战胜陪练');
 }
 return {x,a,b,c,home,visit,request,level,snapshot,enroll,win};
}
test('道场师徒 · 明确收徒后跨零点和重启保留，普通挑战与旧版留名不自动入门',t=>{
 const {x,a,b,c,home,visit,request,win,snapshot}=family(t);
 const legacy=request(a,b);
 delete legacy.seat;
 x.act(a,legacy);
 assert.equal(home(b).holder?.apprenticeship,undefined);
 x.advance(86400000);
 assert.equal(home(b).holder,null);
 const duel=request(a,c);delete duel.seat;
 x.act(a,{...duel,mode:'challenge'});
 assert.equal(home(c).holder,null);
 const before=snapshot(b),{r,body}=win(a,b);
 assert.deepEqual(r.sparring.school,{seat:'open',master:a,pupil:b,used:1,limit:4});
 assert.equal(r.sparring.enemy.account,b);assert.equal(r.growth.sports,undefined);
 assert.equal(r.sparring.drops,undefined);assert.equal(r.growth.fortune,undefined);
 assert.equal(home(a).students[0].apprenticeship,true);
 assert.equal(home(b).holder.account,a);assert.equal(home(b).holder.apprenticeship,true);
 assert.deepEqual(snapshot(b),before);
 assert.equal(visit(a,b).venue.canRecruit,false);
 assert.doesNotMatch(JSON.stringify(visit(c,b).venue),/start_xp|joined_at|password|inventory|requestId/);
 const paid=snapshot(a);
 x.advance(86400000);x.reopen();
 assert.equal(home(b).holder.account,a);assert.equal(visit(a,b).history.length,0);
 const replay=x.act(a,body);assert.ok(replay.replayed);assert.deepEqual(replay.sparring,r.sparring);
 assert.equal(snapshot(a)[0].coins,paid[0].coins);
 assert.throws(()=>x.act(a,{...body,seat:'held-'+r.sparring.id}),{code:'KUNTA_REQUEST_CONFLICT'});
});
test('道场师徒 · 四个席位封顶，旧窗口第五人不能结算，任一方屏蔽会释放席位',t=>{
 const {x,a,b,c,home,visit,request,win,enroll,snapshot}=family(t);
 const fifth=request(a,c);
 for(const p of [b,...['一','二','三'].map(n=>enroll('盒子'+n))]){
  if(p!==b)x.advance(86400000);
  win(a,p);
 }
 assert.equal(home(a).students.length,4);
 assert.deepEqual(visit(a,c).venue.school,{limit:4,used:4,reason:'full'});
 const old=snapshot(a);
 assert.throws(()=>x.act(a,{...fifth,day:visit(a,c).day,expectedRevision:x.revision(a)}),{code:'KUNTA_VISIT_FULL'});
 assert.deepEqual(snapshot(a),old);assert.equal(home(c).holder,null);
 x.world.blockFriend(b,a);
 assert.equal(home(b).holder,null);assert.equal(home(a).students.length,3);
 x.world.unblockFriend(b,a);assert.equal(home(b).holder,null);
 assert.equal(visit(a,c).venue.canRecruit,true);
 x.advance(86400000);win(a,c);assert.equal(home(a).students.length,4);
 x.world.blockFriend(a,c);assert.equal(home(c).holder,null);assert.equal(home(a).students.length,3);
});
test('道场师徒 · 抢徒必须战胜原师父，禁止用旧回执恢复原师门或绕过屏蔽',t=>{
 const {x,a,b,c,home,visit,request,level,win,snapshot}=family(t);
 const stale=request(a,b);
 level(a,1320);level(c,13875);
 const prior=win(a,b);
 const challenge=request(c,b);assert.equal(challenge.opponent,a);
 const before=snapshot(c);
 assert.throws(()=>x.act(c,{...challenge,seat:stale.seat}),{code:'KUNTA_VISIT_CHANGED'});
 assert.throws(()=>x.act(c,{...challenge,opponent:b,opponentRevision:x.revision(b)}),{code:'KUNTA_VISIT_CHANGED'});
 const legacy={...challenge};delete legacy.seat;
 assert.throws(()=>x.act(c,legacy),{code:'KUNTA_VISIT_CHANGED'});
 x.world.blockFriend(a,c);
 assert.equal(visit(c,b).venue.holder,null);assert.equal(visit(c,b).venue.canRecruit,false);
 assert.throws(()=>x.act(c,challenge),{code:'KUNTA_VISIT_CHANGED'});x.world.unblockFriend(a,c);
 assert.deepEqual(snapshot(c),before);
 const old=snapshot(a),other=snapshot(b);
 const {r}=win(c,b);assert.equal(r.sparring.enemy.account,a);
 assert.equal(home(b).holder.account,c);assert.equal(home(a).students.length,0);
 assert.deepEqual(home(c).students.map(s=>s.account),[b]);
 assert.equal(snapshot(a)[0].coins,old[0].coins);assert.equal(snapshot(b)[1].totalXp,other[1].totalXp);
 assert.ok(x.act(a,prior.body).replayed);
 assert.equal(home(b).holder.account,c);
});
test('道场师徒 · 师门禁止成环，识别过期的空位和越权、错误模式',t=>{
 const {x,a,b,c,home,visit,request,level,win,snapshot}=family(t);
 const open=request(a,b);
 win(a,b);x.world.blockFriend(a,b);x.world.unblockFriend(a,b);
 x.advance(86400000);
 assert.throws(()=>x.act(a,{...open,day:visit(a,b).day,expectedRevision:x.revision(a)}),{code:'KUNTA_VISIT_CHANGED'});
 win(a,b);level(b,13875);win(b,c);
 assert.equal(visit(c,a).venue.school.reason,'cycle');assert.equal(visit(c,b).venue.school.reason,'cycle');
 const old=snapshot(c),forged={...request(c,a),seat:'open'};
 assert.throws(()=>x.act(c,forged),{code:'KUNTA_VISIT_CYCLE'});
 for(const more of [{seat:1},{seat:''},{seat:'invalid'},{mode:'challenge'}]){
  assert.throws(()=>x.act(c,{...forged,...more}),{code:'KUNTA_VISIT_FIELDS'});
 }
 assert.deepEqual(snapshot(c),old);assert.equal(home(a).holder,null);
});
test('道场师徒 · 对战输掉不认师，领取记录写入失败整笔回滚',t=>{
 const {x,a,b,c,home,visit,request,win,snapshot}=family(t);
 const lost=x.act(b,request(b,a));
 assert.equal(lost.sparring.outcome,'lost');assert.deepEqual(lost.sparring.school,{seat:'open'});
 assert.equal(home(a).holder,null);
 const before=snapshot(a),body=request(a,c);
 x.db.exec("CREATE TRIGGER stop_mentor BEFORE INSERT ON kunta_actions BEGIN SELECT RAISE(ABORT,'stop'); END");
 assert.throws(()=>x.act(a,body),/stop/);
 assert.deepEqual(snapshot(a),before);assert.equal(home(c).holder,null);
 assert.deepEqual(visit(a,c).history,[]);
 x.db.exec('DROP TRIGGER stop_mentor');win(a,c);assert.equal(home(c).holder.account,a);
});

function paper(family){
 const {x,visit}=family;
 function dismiss(master,pupil){
  const {venue,day}=visit(master,master);
  const seat=venue.students.find(p=>p.account===pupil).seat;
  return {action:'dismissPupil',target:pupil,seat,day,server:1,confirmed:true,expectedRevision:x.revision(master),requestId:x.id()};
 }
 function exam(pupil){
  const {day,venue:{holder}}=visit(pupil,pupil);
  return {action:'spar',mode:'graduate',seat:holder.seat,target:holder.account,opponent:holder.account,
   opponentRevision:holder.kunta.revision,day,server:1,expectedRevision:x.revision(pupil),requestId:x.id()};
 }
 return {...family,dismiss,exam};
}
test('逐出师门 · 只许师父在本人的道场确认，检查原关系、站台与场景，重试不能逐出新收的同一人',t=>{
 const {x,a,b,c,win,dismiss,exam,visit,home,snapshot}=paper(family(t));
 win(a,b);
 const body=dismiss(a,b),other=snapshot(b),oldExam=exam(b);
 assert.equal(body.seat,oldExam.seat);
 assert.equal(visit(c,a).venue.students[0].seat,undefined);
 assert.equal(visit(c,b).venue.holder.seat,undefined);
 assert.throws(()=>x.act(a,{...body,confirmed:false}),{code:'KUNTA_VISIT_FIELDS'});
 assert.throws(()=>x.act(a,{...body,target:c}),{code:'KUNTA_VISIT_CHANGED'});
 assert.throws(()=>x.act(a,{...body,server:2}),{code:'KUNTA_VISIT_CHANGED'});
 assert.throws(()=>x.act(a,{...body,day:body.day-1}),{code:'KUNTA_VISIT_CHANGED'});
 for(const id of [b,c])assert.throws(()=>x.act(id,{...body,expectedRevision:x.revision(id)}),{code:'KUNTA_VISIT_CHANGED'});
 x.scene(a,'midao');assert.throws(()=>x.act(a,body),{code:'KUNTA_VISIT_SCENE'});
 x.scene(a,'meditationRoom');
 const me=snapshot(a),d=x.act(a,body);
 assert.deepEqual(d.dismissal,{master:a,pupil:b,day:body.day,seat:body.seat});
 assert.equal(d.kunta.dojo.energy,me[1].dojo.energy);assert.equal(d.kunta.totalXp,me[1].totalXp);
 assert.deepEqual(snapshot(a)[0],me[0]);assert.deepEqual(snapshot(b),other);
 assert.equal(home(b).holder,null);assert.equal(home(a).students.length,0);
 assert.throws(()=>x.act(b,oldExam),{code:'KUNTA_VISIT_CHANGED'});
 x.advance(86400000);win(a,b);
 assert.notEqual(dismiss(a,b).seat,body.seat);
 x.reopen();
 assert.ok(x.act(a,body).replayed);
 assert.throws(()=>x.act(a,{...dismiss(a,b),seat:body.seat}),{code:'KUNTA_VISIT_CHANGED'});
 assert.throws(()=>x.act(b,{...exam(b),seat:oldExam.seat}),{code:'KUNTA_VISIT_CHANGED'});
 assert.equal(home(b).holder.account,a);
});
test('退出师门 · 战败留在师门，考验每日一次，胜出解除关系并保留战斗回执，不结算活动或拾取',t=>{
 const {x,a,b,win,exam,visit,level,home,snapshot}=paper(family(t));
 win(a,b);const old=snapshot(a),body=exam(b);
 assert.throws(()=>x.act(b,{...body,seat:'open'}),{code:'KUNTA_VISIT_FIELDS'});
 assert.throws(()=>x.act(b,{...body,mode:'challenge'}),{code:'KUNTA_VISIT_FIELDS'});
 const fail=x.act(b,body);
 assert.equal(fail.sparring.school.graduated,false);assert.equal(fail.sparring.outcome,'lost');
 assert.equal(home(b).holder.account,a);assert.equal(fail.kunta.dojo.energy,95);
 assert.throws(()=>x.act(b,exam(b)),{code:'KUNTA_VISIT_PLAYED'});
 assert.deepEqual(snapshot(a),old);
 x.advance(86400000);
 level(a,0);level(b,13875);
 const pass=exam(b),r=x.act(b,pass);
 assert.equal(r.sparring.school.graduated,true);assert.equal(r.sparring.outcome,'won');
 assert.equal(r.sparring.drops,undefined);assert.equal(r.sparring.titleWon,false);
 assert.equal(r.growth.sports,undefined);assert.equal(r.growth.fortune,undefined);
 const after=snapshot(b);
 assert.equal(home(b).holder,null);assert.equal(home(a).students.length,0);
 assert.deepEqual(visit(b,b).history.map(v=>({...v})),[{mode:'graduate',target:a,opponent:a}]);
 x.reopen();assert.equal(home(b).holder,null);
 assert.deepEqual(x.act(b,pass).sparring,r.sparring);
 assert.deepEqual(snapshot(b),after);
});
test('逐出与出师 · 失败回滚席位、精力和钱包。师父换人后旧考验作废',t=>{
 const {x,a,b,c,level,win,exam,dismiss,snapshot,home}=paper(family(t));
 level(a,1320);win(a,b);
 const first=exam(b);
 level(c,13875);win(c,b);
 const before=snapshot(b);
 assert.throws(()=>x.act(b,first),{code:'KUNTA_VISIT_CHANGED'});
 assert.deepEqual(snapshot(b),before);assert.equal(home(b).holder.account,c);
 level(c,0);level(b,13875);const prepared=exam(b),other=dismiss(c,b);
 const current=snapshot(b);
 x.db.exec("CREATE TRIGGER deny_leave BEFORE INSERT ON kunta_actions BEGIN SELECT RAISE(ABORT,'stop'); END");
 assert.throws(()=>x.act(b,prepared),/stop/);assert.throws(()=>x.act(c,other),/stop/);
 assert.deepEqual(snapshot(b),current);assert.equal(home(b).holder.account,c);
 assert.equal(home(c).students[0].account,b);
 x.db.exec('DROP TRIGGER deny_leave');x.act(c,other);
 assert.throws(()=>x.act(b,prepared),{code:'KUNTA_VISIT_CHANGED'});
});

function support(t){
 const f=paper(family(t)),{x,a,b,visit,win,level}=f;
 level(a,2550);win(a,b);
 const peek=()=>visit(b,b).venue.holder;
 function claim(){
  const {day,venue:{holder}}=visit(b,b);
  return {action:'claimMentor',target:holder.account,masterRevision:holder.kunta.revision,seat:holder.seat,server:1,confirmed:true,day,
   expectedRevision:x.revision(b),requestId:x.id()};
 }
 const prepare=(mentorAidId,targetId=1003)=>({action:'startTower',targetId,expectedRevision:x.revision(b),requestId:x.id(),
  ...(mentorAidId!==undefined&&{mentorAidId})});
 function move(battle,move){
  x.advance(501);
  return x.act(b,{action:'towerTurn',battleId:battle.id,targetId:battle.target.targetId,turn:battle.turn,move}).kunta.tower;
 }
 return {...f,peek,claim,prepare,move};
}
test('师父驾到 · 每次确认当前战力，助战快照保持到本日结束，跨日领取随师父成长',t=>{
 const {x,a,b,c,peek,claim,level,visit,snapshot}=support(t);
 const before=claim(),low=peek(),me=snapshot(b);
 assert.equal(low.aid.status,'available');assert.equal(visit(c,b).venue.holder.aid,undefined);
 assert.throws(()=>x.act(b,{...before,confirmed:false}),{code:'KUNTA_MENTOR_FIELDS'});
 assert.throws(()=>x.act(b,{...before,power:60}),{code:'KUNTA_FIELDS'});
 assert.throws(()=>x.act(b,{...before,target:c}),{code:'KUNTA_MENTOR_AID'});
 assert.throws(()=>x.act(b,{...before,masterRevision:300}),{code:'KUNTA_MENTOR_AID'});
 assert.throws(()=>x.act(b,{...before,day:before.day-1}),{code:'KUNTA_MENTOR_AID'});
 assert.throws(()=>x.act(c,{...before,expectedRevision:x.revision(c)}),{code:'KUNTA_MENTOR_AID'});
 const grant=x.act(b,before),aid=grant.kunta.mentorAid;
 assert.ok(aid.power>0);assert.equal(aid.power,low.aid.power);assert.equal(grant.aidClaim.pupil,b);
 assert.equal(visit(a,b).venue.kunta.mentorAid,undefined);
 assert.equal(snapshot(b)[1].totalXp,me[1].totalXp);assert.equal(snapshot(b)[0].coins,me[0].coins);
 assert.equal(peek().aid.status,'ready');level(a,13875);assert.deepEqual(snapshot(b)[1].mentorAid,aid);
 assert.throws(()=>x.act(b,claim()),{code:'KUNTA_MENTOR_AID'});
 x.reopen();assert.ok(x.act(b,before).replayed);assert.deepEqual(snapshot(b)[1].mentorAid,aid);
 x.advance(visit(b,b).resetAt-x.now());
 assert.equal(snapshot(b)[1].mentorAid,undefined);assert.equal(peek().aid.status,'available');
 const next=x.act(b,claim());assert.ok(next.aidClaim.power>aid.power);assert.notEqual(next.aidClaim.id,aid.id);
 x.scene(b,'tower1F');
 assert.throws(()=>x.act(b,before),{code:'KUNTA_VISIT_SCENE'});
});
test('师父驾到 · 普通开战不消耗，选择后绑定本场，防御及凝神不触发，首次攻击只加一次',t=>{
 const {x,a,b,claim,prepare,move}=support(t);
 const {id,power}=x.act(b,claim()).aidClaim;
 x.scene(b,'tower1F');
 const free=x.act(b,prepare()).kunta;
 assert.equal(free.tower.mentorAid,undefined);assert.equal(free.mentorAid.id,id);
 x.act(b,{action:'abandonTower',targetId:1003,battleId:free.tower.id});
 const body=prepare(id),start=x.act(b,body).kunta;
 assert.equal(start.mentorAid,undefined);assert.equal(start.tower.mentorAid.used,false);
 assert.equal(x.act(b,body).kunta.tower.id,start.tower.id);
 assert.throws(()=>x.act(b,{...body,mentorAidId:body.requestId}),{code:'KUNTA_MENTOR_FIELDS'});
 const defend=move(start.tower,'defend');assert.equal(defend.mentorAid.used,false);
 const focus=move(defend,'focus');assert.equal(focus.mentorAid.used,false);
 x.reopen();
 const attack=move(focus,'attack');
 const basic=Math.max(1,attack.combat.attackDamage-(attack.target.combat.guard??0));
 assert.equal(attack.mentorAid.used,true);assert.equal(attack.mentorAid.turn,3);
 assert.equal(focus.enemyHp-attack.enemyHp,basic+power);assert.match(attack.log.at(-1),/师父驾到/);
 assert.ok(attack.enemyHp>0);
 const next=move(attack,'attack');
 assert.equal(attack.enemyHp-next.enemyHp,Math.min(attack.enemyHp,basic));assert.equal(next.mentorAid.turn,3);
 assert.doesNotMatch(next.log.at(-1),/师父驾到/);
 if(next.status==='active')x.act(b,{action:'abandonTower',targetId:1003,battleId:next.id});
 assert.throws(()=>x.act(b,prepare(id)),{code:'KUNTA_MENTOR_AID'});
 x.scene(b,'meditationRoom');assert.equal(x.world.getSparring(b).visit.venue.holder.aid.status,'used');
});
test('师父驾到 · 未开战时解除关系即失效，换师、隔日、旧请求不能再带入或补发',t=>{
 const {x,a,b,c,level,win,claim,dismiss,prepare,peek,snapshot}=support(t);
 const original=claim(),gift=x.act(b,original).aidClaim;
 x.act(a,dismiss(a,b));assert.equal(snapshot(b)[1].mentorAid,undefined);
 level(c,13875);win(c,b);assert.equal(peek().aid.status,'changed');
 assert.throws(()=>x.act(b,claim()),{code:'KUNTA_MENTOR_AID'});
 assert.equal(x.act(b,original).kunta.mentorAid,undefined);
 x.scene(b,'tower1F');const before=snapshot(b);
 assert.throws(()=>x.act(b,prepare(gift.id)),{code:'KUNTA_MENTOR_AID'});assert.deepEqual(snapshot(b),before);
 x.advance(86400000);x.scene(b,'meditationRoom');
 const another=x.act(b,claim()).aidClaim;assert.notEqual(another.id,gift.id);
 x.scene(b,'tower1F');assert.throws(()=>x.act(b,prepare(gift.id)),{code:'KUNTA_MENTOR_AID'});
 assert.equal(snapshot(b)[1].mentorAid.id,another.id);
});
test('师父驾到 · 领取和塔战写入整体回滚，跳过仍按同一场助战结算，师徒解除不改已开战记录',t=>{
 const {x,a,b,claim,dismiss,prepare,peek,snapshot}=support(t);
 const fail=()=>x.db.exec("CREATE TRIGGER stop_aid BEFORE INSERT ON kunta_actions BEGIN SELECT RAISE(ABORT,'stop'); END");
 const resume=()=>x.db.exec('DROP TRIGGER stop_aid');
 const receipt=claim();fail();assert.throws(()=>x.act(b,receipt),/stop/);
 assert.equal(peek().aid.status,'available');resume();
 const {id}=x.act(b,receipt).aidClaim;
 x.world.exchangeBoxCrystals(b,{quantity:2,coinsPerCrystal:1000,requestId:randomUUID()});
 x.scene(b,'tower1F');
 const body=prepare(id,1000),before=snapshot(b);fail();assert.throws(()=>x.act(b,body),/stop/);
 assert.deepEqual(snapshot(b),before);resume();
 const started=x.act(b,body).kunta;
 x.act(a,dismiss(a,b));
 const paid={action:'skipTower',battleId:started.tower.id,targetId:1000,turn:0,expectedRevision:started.revision,requestId:randomUUID()};
 const result=x.act(b,paid);
 assert.equal(result.kunta.tower.mentorAid.used,true);assert.equal(result.kunta.tower.turn,1);
 assert.equal(result.kunta.tower.status,'won');assert.equal(result.boxCrystals.balance,0);
 assert.equal(x.act(b,paid).replayed,true);assert.equal(x.world.getBoxCrystals(b).boxCrystals.balance,0);
});

function growth(t){
 const f=paper(family(t)),{x,a,b,visit,win,level}=f;
 level(b,43);win(a,b);
 const ledger=(id=a)=>visit(id,id).venue.rewards;
 const pay=(id=a)=>{
  const {day,venue:{rewards:s}}=visit(id,id);
  return {action:'claimMasterReward',expectedXp:s.xp,expectedPaid:s.paid,day,server:1,confirmed:true,
   expectedRevision:x.revision(id),requestId:x.id()};
 };
 function challenge(id,target){
  const {day,venue}=visit(id,target);
  return x.act(id,{action:'spar',mode:'challenge',target,opponent:target,opponentRevision:venue.kunta.revision,
   expectedRevision:x.revision(id),day,server:1});
 }
 return {...f,pay,ledger,challenge};
}
test('师父奖励 · 入门前经验不计，真实对战的增量归本人师父，领取后余数保留，重开重试不重复发钱',t=>{
 const {x,a,b,c,ledger,pay,visit,snapshot,challenge}=growth(t);
 assert.deepEqual(ledger(),{unit:10,xp:0,past:0,paid:0,available:0});
 assert.throws(()=>x.act(a,pay()),{code:'KUNTA_MENTOR_REWARD'});
 const before=snapshot(a),win=challenge(b,c),xp=win.growth.xpAdded,other=snapshot(b);
 assert.ok(xp>0);assert.equal(ledger().xp,xp);assert.equal(visit(a,a).venue.students[0].growthXp,xp);
 assert.equal(visit(c,a).venue.students[0].growthXp,undefined);assert.equal(visit(b,a).venue.rewards,undefined);
 assert.equal(ledger(c).available,0);
 const body=pay(),r=x.act(a,body);
 const coins=Math.floor(xp/10);
 assert.equal(r.mentorReward.coins,coins);assert.equal(r.profile.coins,before[0].coins+coins);
 assert.equal(snapshot(a)[1].totalXp,before[1].totalXp);assert.deepEqual(snapshot(b),other);
 assert.equal(ledger().paid,coins);assert.equal(ledger().available,0);
 x.reopen();assert.equal(x.act(a,body).replayed,true);assert.equal(snapshot(a)[0].coins,r.profile.coins);
 x.advance(86400000);const again=challenge(b,c).growth.xpAdded;
 assert.equal(ledger().xp,xp+again);assert.equal(ledger().available,Math.floor((xp+again)/10)-coins);
});
test('师父奖励 · 四席累加，旧确认不能领取新增长，逐出、屏蔽和换师后封存，不再跟踪原徒弟',t=>{
 const {x,a,b,c,enroll,level,dismiss,win,ledger,pay,visit}=growth(t);
 const d=enroll('三三'),e=enroll('四四');
 for(const member of [c,d,e]){x.advance(86400000);win(a,member);}
 level(b,52);level(c,8);level(d,37);level(e,44);
 assert.equal(ledger().xp,98);assert.equal(ledger().available,9);
 const body=pay();level(b,54);
 assert.throws(()=>x.act(a,body),{code:'KUNTA_MENTOR_REWARD'});
 x.act(a,dismiss(a,b));level(b,500);assert.equal(ledger().past,11);
 x.world.blockFriend(a,c);level(c,100);assert.equal(ledger().past,19);
 x.world.unblockFriend(a,c);assert.equal(ledger().past,19);
 const another=enroll('杏花',13875);level(a,300);
 win(another,d);assert.equal(ledger().past,56);assert.equal(ledger(another).xp,0);
 level(d,123);assert.equal(ledger().xp,100);assert.equal(ledger(another).xp,86);
 const r=x.act(a,pay());assert.equal(r.mentorReward.coins,10);
 x.advance(86400000);x.act(a,dismiss(a,e));assert.equal(ledger().past,100);assert.equal(ledger().available,0);
 assert.deepEqual(visit(a,a).venue.students,[]);
 x.reopen();assert.equal(ledger().xp,100);assert.equal(ledger().paid,10);
});
test('师父奖励 · 不能伪报金额、替别人领取、跨场景跨站台领取或突破钱包上限',t=>{
 const {x,a,b,c,pay,ledger,level,snapshot}=growth(t);
 level(b,251);const body=pay(),initial=snapshot(a);
 assert.throws(()=>x.act(a,{...body,coins:20}),{code:'KUNTA_FIELDS'});
 assert.throws(()=>x.act(a,{...body,confirmed:false}),{code:'KUNTA_MENTOR_FIELDS'});
 for(const more of [{expectedXp:209},{expectedPaid:1},{server:2},{day:body.day-1}]){
  assert.throws(()=>x.act(a,{...body,...more}),{code:more.server===2?'KUNTA_VISIT_CHANGED':'KUNTA_MENTOR_REWARD'});
 }
 assert.throws(()=>x.act(c,{...body,expectedRevision:x.revision(c)}),{code:'KUNTA_MENTOR_REWARD'});
 assert.deepEqual(snapshot(a),initial);
 x.scene(a,'tower1F');assert.throws(()=>x.act(a,body),{code:'KUNTA_VISIT_SCENE'});x.scene(a,'meditationRoom');
 x.db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',999999981) WHERE account=?").run(a);
 assert.throws(()=>x.act(a,body),{code:'KUNTA_MENTOR_REWARD'});
 assert.equal(ledger().available,20);assert.equal(snapshot(a)[0].coins,999999981);
 x.db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',999999980) WHERE account=?").run(a);
 assert.equal(x.act(a,body).profile.coins,1e9);
});
test('师父奖励 · 钱包、师门账本、战斗和收据在同一个事务中回滚',t=>{
 const {x,a,b,pay,level,ledger,snapshot,dismiss}=growth(t);
 level(b,251);const body=pay(),before=snapshot(a);
 x.db.exec("CREATE TRIGGER stop_reward BEFORE INSERT ON kunta_actions BEGIN SELECT RAISE(ABORT,'stop'); END");
 assert.throws(()=>x.act(a,body),/stop/);assert.deepEqual(snapshot(a),before);assert.equal(ledger().available,20);
 assert.throws(()=>x.act(a,dismiss(a,b)),/stop/);assert.equal(ledger().past,0);
 x.db.exec('DROP TRIGGER stop_reward');
 const r=x.act(a,body);assert.equal(r.mentorReward.coins,20);
 assert.equal(ledger().paid,20);assert.equal(ledger().available,0);
});

const allChances={recruit:1,takeover:1,graduate:1,dismiss:1};
const dailyError={code:'KUNTA_VISIT_DAILY'};
test('师门每日四项分别计次，战败也消耗本项，换目标、旧入口、换站、重开都不能再收徒',t=>{
 const {x,a,b,c,request,visit,snapshot,home}=family(t),left=()=>visit(b,b).mentorDaily;
 assert.deepEqual(left(),allChances);
 const q=request(b,a),first=x.act(b,q);
 assert.equal(first.sparring.outcome,'lost');
 assert.equal(home(a).holder,null);
 assert.deepEqual(left(),{...allChances,recruit:0});
 assert.deepEqual(visit(a,b).mentorDaily,allChances);
 assert.ok(x.act(b,q).replayed);
 x.reopen();
 const attempt=request(b,c),old=snapshot(b),legacy={...attempt};
 delete legacy.seat;
 for(const req of [attempt,legacy])assert.throws(()=>x.act(b,req),dailyError);
 assert.throws(()=>x.act(b,{...attempt,daily:allChances}),{code:'KUNTA_FIELDS'});
 assert.deepEqual(snapshot(b),old);
 x.world.savePosition(b,{scene:'meditationRoom',server:20,visitOwner:''});
 assert.throws(()=>x.act(b,{...attempt,server:20}),dailyError);
 assert.deepEqual(left(),{...allChances,recruit:0});
 const normal=x.act(b,{...legacy,server:20,mode:'challenge',requestId:x.id()});
 assert.equal(normal.sparring.mode,'challenge');
 assert.deepEqual(left(),{...allChances,recruit:0});
 assert.equal(visit(b,c).history.length,2);
});

test('同日先收徒、再向另一位师父抢徒，抢徒失败不能转战第三家，不能换关系冒充收徒',t=>{
 const {x,a,b,c,enroll,visit,request,level,win,snapshot}=family(t);
 const d=enroll('柳絮'),e=enroll('枝头',13875),f=enroll('燕子'),g=enroll('雏菊');
 win(a,b);win(e,f);
 level(c,13875);win(c,d);
 level(c,0);
 const fight=request(c,b),first=x.act(c,fight);
 assert.equal(first.sparring.outcome,'lost');
 assert.deepEqual(visit(c,c).mentorDaily,{...allChances,recruit:0,takeover:0});
 const old=snapshot(c),next=request(c,f);
 assert.throws(()=>x.act(c,{...next,opponent:f,opponentRevision:x.revision(f)}),{code:'KUNTA_VISIT_CHANGED'});
 assert.throws(()=>x.act(c,next),dailyError);
 assert.throws(()=>x.act(c,request(c,g)),dailyError);
 assert.equal(visit(c,c).history.length,2);
 assert.deepEqual(snapshot(c),old);
 assert.deepEqual(x.act(c,fight).sparring,first.sparring);
 assert.deepEqual(visit(e,e).mentorDaily,{...allChances,recruit:0});
});

test('师徒四项 · 反抗失败后换师仍须到次日，零点可再试，旧单重放不占新一天',t=>{
 const {x,a,b,c,visit,level,win,exam,home}=paper(family(t));
 level(a,2550);win(a,b);
 const body=exam(b),r=x.act(b,body);
 assert.equal(r.sparring.outcome,'lost');
 level(c,13875);win(c,b);
 assert.equal(home(b).holder.account,c);
 assert.deepEqual(visit(b,b).mentorDaily,{...allChances,graduate:0});
 const other=exam(b);assert.throws(()=>x.act(b,other),dailyError);
 x.advance(visit(b,b).resetAt-x.now()-1);
 assert.throws(()=>x.act(b,other),dailyError);
 x.advance(1);
 assert.throws(()=>x.act(b,other),{code:'KUNTA_VISIT_CHANGED'});
 assert.deepEqual(visit(b,b).mentorDaily,allChances);
 assert.ok(x.act(b,body).replayed);
 assert.deepEqual(visit(b,b).mentorDaily,allChances);
 level(c,0);level(b,13875);
 assert.equal(x.act(b,exam(b)).sparring.school.graduated,true);
 assert.equal(home(b).holder,null);
 assert.deepEqual(visit(b,b).mentorDaily,{...allChances,graduate:0});
});

test('师徒四项 · 逐出独立计次，回滚不占名额，旧存档按原收据恢复，午夜后可逐出另一人',t=>{
 const {x,a,b,c,dismiss,visit,win,home,snapshot}=paper(family(t));
 win(a,b);x.advance(86400000);win(a,c);
 const first=dismiss(a,b),left=()=>visit(a,a).mentorDaily,start={...allChances,recruit:0};
 x.db.exec("CREATE TRIGGER reject_dismiss BEFORE INSERT ON kunta_actions BEGIN SELECT RAISE(ABORT,'fail-dismiss'); END");
 assert.throws(()=>x.act(a,first),/fail-dismiss/);
 assert.deepEqual(left(),start);assert.equal(home(a).students.length,2);
 x.db.exec('DROP TRIGGER reject_dismiss');
 const done=x.act(a,first),after=snapshot(a);
 assert.equal(visit(a,a).history.length,1);
 assert.deepEqual(left(),{...start,dismiss:0});
 x.db.exec('DROP INDEX kunta_dismissed_days');x.reopen();
 assert.deepEqual(left(),{...start,dismiss:0});
 assert.deepEqual(x.act(a,first).dismissal,done.dismissal);
 assert.throws(()=>x.act(a,dismiss(a,c)),dailyError);
 assert.deepEqual(snapshot(a),after);
 assert.equal(home(a).students[0].account,c);
 x.advance(visit(a,a).resetAt-x.now());
 assert.deepEqual(left(),allChances);
 assert.ok(x.act(a,first).replayed);assert.deepEqual(left(),allChances);
 x.act(a,dismiss(a,c));assert.equal(home(a).students.length,0);
 assert.deepEqual(left(),{...allChances,dismiss:0});
 assert.deepEqual(visit(a,a).history,[]);
});

test('师徒四项 · 重温第五季时保留旧规则，2013 年 1 月 6 日更新后显示余次',t=>{
 const {x,a,b,c,visit,win,home}=family(t);
 x.advance(Date.parse('2012-08-10T08:00:00+08:00')-x.now());
 assert.equal(visit(a,b).mentorDaily,null);win(a,b);win(a,c);
 assert.equal(home(a).students.length,2);
 x.advance(Date.parse('2013-01-06T05:59:59.999+08:00')-x.now());
 assert.equal(visit(a,c).mentorDaily,null);
 x.advance(1);
 assert.deepEqual(visit(a,c).mentorDaily,allChances);
});
