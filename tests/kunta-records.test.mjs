import test from 'node:test';
import assert from 'node:assert/strict';
import {kuntaFixture} from './helpers/kunta-fixture.mjs';

function school(t){
 const x=kuntaFixture(t);
 function enroll(name){
  const a=x.user(name);x.enroll(a);x.scene(a,'meditationRoom');return a;
 }
 const a=enroll('北斗'),b=enroll('星河'),c=enroll('长风');
 const read=(who=a,options)=>x.world.getKuntaRecords(who,options).records;
 const challenge=(who,peer,mode='challenge')=>{
  const {day,venue}=x.world.getSparring(who,{target:peer}).visit;
  const body={action:'spar',mode,requestId:x.id(),day,server:1,target:peer,opponent:peer,
   expectedRevision:x.revision(who),opponentRevision:venue.kunta.revision};
  const send=()=>x.world.kuntaAction(who,body);
  return {result:send(),send};
 };
 const stats=who=>({kunta:x.world.getKunta(who).kunta,profile:x.world.getProfile(who)});
 const assertPrivate=records=>assert.doesNotMatch(JSON.stringify(records),
  /password|token|revision|instanceId|receipt|avatar|serverTime|energy|bankCoins|totalXp|bag|fighter|source|inventory/i);
 return {x,a,b,c,enroll,read,stats,challenge,assertPrivate};
}
test('道场战绩 · 仅在自己道场读取自己的记录，空页、未登记和错误参数',t=>{
 const {x,a,b,read}=school(t);
 assert.deepEqual(read(),{account:a,scene:'meditationRoom',server:1,tab:'history',direction:'all',page:1,pages:1,total:0,rows:[]});
 for(const bad of [null,[],{tab:'friends'},{viewer:b},{target:b},{direction:'mine'},{tab:'levels',direction:'all'},
  {page:0},{page:1.3},{page:'2'},{page:1000000}])assert.throws(()=>read(a,bad),{code:'KUNTA_RECORD_FIELDS'});
 x.scene(a,'midao');assert.throws(()=>read(),{code:'KUNTA_VISIT_SCENE'});
 const n=x.user('小白');x.scene(n,'meditationRoom');assert.throws(()=>read(n),{code:'KUNTA_VISIT_ENROLL'});
});
test('双方看同一场道场挑战，主动方显示实发奖励，守方不领，翻页、重试和读档无重复',t=>{
 const {x,a,b,c,challenge,read,stats,assertPrivate}=school(t);
 x.friends(a,b);
 const before=stats(b),{result,send}=challenge(a,b);
 assert.equal(send().replayed,true);
 const first=read(),sent=first.rows[0],received=read(b).rows[0];
 assertPrivate(first);assertPrivate(read(b));
 assert.equal(sent.kind,'dojo');assert.equal(sent.sent,true);assert.equal(sent.account,b);
 assert.equal(sent.name,'星河');assert.equal(sent.outcome,result.sparring.outcome);
 assert.deepEqual(sent.rewards,{xp:result.growth.xpAdded,coins:result.growth.worldCoins,orders:result.growth.ordersAdded,
  luck:result.growth.fortune.points,capsules:1,hearts:0,pieces:0});
 assert.equal(received.account,a);assert.equal(received.name,'北斗');assert.equal(received.sent,false);
 assert.equal(received.at,sent.at);assert.notEqual(received.outcome,sent.outcome);
 assert.ok(Object.values(received.rewards).every(n=>n===0));assert.deepEqual(stats(b),before);
 assert.equal(read(b,{direction:'sent'}).total,0);assert.equal(read(a,{direction:'received'}).total,0);
 assert.equal(read(c).total,0);
 const winner=sent.outcome==='won'?a:b;
 const list=read(b,{tab:'wins'});assert.equal(list.rows[0].account,winner);assert.equal(list.rows[0].wins,1);
 assert.equal(list.rows[1].wins,0);
 challenge(a,b,'recruit');assert.equal(read().total,1);assert.equal(read(b).total,1);
 x.advance(86400000);challenge(b,a);
 assert.equal(read(a,{direction:'received'}).total,1);assert.equal(read(b,{direction:'received'}).total,1);
 const after=[stats(a),stats(b)],records=read();
 assert.equal(records.total,2);assert.ok(records.rows[0].at>records.rows[1].at);
 x.reopen();assert.deepEqual(read(),records);assert.deepEqual([stats(a),stats(b)],after);
});
test('昆塔联机挑战按一对完成回执只计一场，个人奖励互不串用，取消、标准对战与练习不入榜',t=>{
 const {x,a,b,read,assertPrivate}=school(t);
 x.friends(a,b);x.fight(a);
 const gone=x.start(a,b);x.duel(a,{action:'leave',duelId:gone.id});assert.equal(read().total,0);
 function finish(mode){
  const {id}=x.start(a,b,mode);
  for(let i=0;i<120;i++){
   x.input(a,id,{horizontal:1,attack:true});x.input(b,id,{horizontal:-1});x.advance(100);
   const {current,history}=x.world.getYinweiDuels(a).yinweiDuels;
   if(!current)return history.find(row=>row.id===id);
  }
  assert.fail('Duel did not finish');
 }
 const standard=finish('standard');assert.equal(standard.status,'completed');assert.equal(read().total,0);
 // 仅接战方有体验，时间覆盖实际对战。标准局和未完成局没有生成任何扭蛋币。
 const from=x.now()-1;
 x.db.prepare('INSERT INTO dream_trials VALUES(?,?,?,?)').run(b,0,x.id(),JSON.stringify({claimedAt:from,from,expiresAt:from+90000}));
 const done=finish('kunta');assert.equal(done.winner,a);
 for(const who of [a,b]){
  const summary=read(who),row=summary.rows[0];
  assertPrivate(summary);assert.equal(summary.total,1);
  assert.equal(row.kind,'duel');assert.equal(row.sent,who===a);
  assert.equal(row.outcome,who===a?'won':'lost');assert.equal(row.rewards.luck,who===a?2:1);
  const duel=x.world.getYinweiDuels(who).yinweiDuels.history.find(d=>d.id===done.id);
  assert.equal(row.rewards.capsules,who===a?1:2);
  assert.equal(row.rewards.capsules,duel.fortune.capsules??1);
  assert.equal(row.rewards.pieces,duel.mapDrop?.amount??0);
  assert.equal(row.rewards.hearts,duel.sports?.amount??0);
  assert.equal(Object.hasOwn(row.rewards,'wingTenths'),false);
  assert.equal(row.rewards.xp,0);assert.equal(row.rewards.coins,0);
 }
 assert.equal(read(a,{tab:'wins'}).rows[0].wins,1);
 x.db.prepare('DELETE FROM yinwei_duel_completions WHERE duel_id=? AND account=?').run(done.id,b);
 assert.equal(read().total,0);assert.equal(read(b).total,0);assert.equal(read(a,{tab:'wins'}).rows[0].wins,0);
});
test('当前等级、双向屏蔽、分页和同时间排序，翻页不暴露被屏蔽者或重复入榜',t=>{
 const {x,a,b,c,challenge,read,assertPrivate,enroll}=school(t);
 const members=[b,c,...Array.from({length:6},(_,i)=>enroll('江南'+'梅兰竹菊松柏'[i]))];
 for(const peer of members)challenge(peer,a);
 const list=read(),tail=read(a,{page:100});assert.equal(list.total,8);assert.equal(list.pages,2);
 assert.equal(list.rows.length,5);assert.equal(tail.rows.length,3);assert.equal(tail.page,2);
 assert.equal(new Set([...list.rows,...tail.rows].map(r=>r.account)).size,8);
 assert.ok(list.rows.every(r=>!r.sent));assert.deepEqual(read(),list);
 x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',13875) WHERE account=?").run(c);
 const high=read(a,{tab:'levels'});
 assert.equal(high.rows[0].level,31);assert.equal(high.rows[0].account,c);
 assert.equal(high.pages,2);assert.equal(read(a,{tab:'levels',page:2}).rows[0].rank,9);
 x.world.blockFriend(a,b);x.world.blockFriend(c,a);
 assert.equal(read().total,6);assert.equal(read(b).total,0);assert.equal(read(c).total,0);
 for(const tab of ['wins','levels']){
  const ranked=read(a,{tab}),both=ranked.rows.concat(read(a,{tab,page:2}).rows);
  assertPrivate(ranked);assert.equal(both.length,9);assert.equal(ranked.rank,both.find(r=>r.account===a).rank);
  assert.equal(both.filter(r=>r.hidden).length,2);
  for(const r of both.filter(r=>r.hidden))assert.deepEqual(Object.keys(r).sort(),['hidden','rank']);
  assert.ok(!JSON.stringify(both).includes(b)&&!JSON.stringify(both).includes(c));
 }
 assert.throws(()=>x.world.getSparring(a,{target:c}),{code:'KUNTA_VISIT_UNAVAILABLE'});
});
test('等级和场次只列前一千。并列以账号稳定排序，榜外本人不返回精确名次',t=>{
 const {x,a,read,assertPrivate}=school(t);
 const user=x.db.prepare("INSERT INTO users VALUES(?,'fixture',?,1,1)");
 const state=x.db.prepare("INSERT INTO kunta_state VALUES(?,?,1)");
 x.db.exec('BEGIN');
 for(let i=0;i<1000;i++){
  const account=String(7000000+i);
  user.run(account,JSON.stringify({name:'学员'+i,coins:0,bankCoins:0}));
  state.run(account,JSON.stringify({totalXp:500}));
 }
 x.db.exec('COMMIT');
 for(const tab of ['levels','wins']){
  const first=read(a,{tab});assert.equal(first.rank,null);assert.equal(first.total,1000);
  assert.equal(first.rows[0].account,'7000000');assert.equal(first.pages,125);assertPrivate(first);
  const end=read(a,{tab,page:999999});
  assert.equal(end.page,125);assert.equal(end.rows.at(-1).rank,1000);assert.equal(end.rows.at(-1).account,'7000999');
 }
 x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',501) WHERE account=?").run(a);
 const top=read(a,{tab:'levels'});
 assert.equal(top.rank,1);assert.equal(top.rows[0].account,a);
 assert.equal(read(a,{tab:'wins'}).rank,null);
});
