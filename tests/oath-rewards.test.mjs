import test from 'node:test';
import assert from 'node:assert/strict';
import {kuntaFixture} from './helpers/kunta-fixture.mjs';
import {KUNTA_RULES as K} from '../server/kunta-catalog.mjs';
import {kuntaGrowth} from '../server/kunta-combat.mjs';

function form(x,[a,b,c]){
  const action=(who,action,fields={})=>x.world.oathAction(who,{requestId:x.id(),action,...fields});
  for(const who of [a,b,c])x.scene(who,'ranch');
  x.friends(a,b);x.friends(a,c);x.friends(b,c);
  const lobbyId=action(a,'create').oath.lobby.id;
  for(const who of [b,c]){
    const invitationId=action(a,'invite',{lobbyId,recipient:who}).receipt.invitationId;
    action(who,'join',{invitationId});
  }
  for(const who of [a,b,c])action(who,'ready',{lobbyId});
  return action(c,'form',{lobbyId}).oath.group.id;
}

function family(t,{enrollC=true}={}){
  const x=kuntaFixture(t),a=x.user('桃花'),b=x.user('星星'),c=x.user('浅浅'),members=[a,b,c];
  x.enroll(a);x.enroll(b);if(enrollC)x.enroll(c);
  const groupId=form(x,members);
  const group=who=>x.world.getOaths(who).oath.group;
  const gifts=who=>group(who).experienceGifts;
  const claim=(who,giftId=gifts(who)[0].id,fields={})=>x.world.oathAction(who,{action:'claimExperience',groupId,giftId,requestId:x.id(),...fields});
  const rewards=()=>x.db.prepare('SELECT * FROM oath_experience_gifts ORDER BY rowid').all();
  const kunta=who=>x.world.getKunta(who).kunta;
  const play=(who=a,n=4)=>{x.scene(who);let r;for(let i=0;i<n;i++)r=x.fight(who);return r;};
  return {x,a,b,c,members,groupId,gifts,group,claim,rewards,kunta,play};
}

test('one earned guard level creates three persistent ranch gifts, not automatic XP and not profile or currency changes',t=>{
  const {x,a,b,c,group,gifts,claim,kunta,rewards,play}=family(t);
  assert.equal(x.world.creditOathExperience,undefined);assert.equal(x.world.issueOathGifts,undefined);
  assert.equal(group(a).members[0].guard.level,1);assert.deepEqual(group(b).members[1].guard.avatar,kunta(b).avatar);
  const before=x.world.getProfile(b),xp=kunta(b),revision=x.world.getOaths(b).oath.revision;
  play(a,3);assert.deepEqual(gifts(b),[]);
  const r=x.fight(a);
  assert.deepEqual(r.notifyOathMembers,[a,b,c]);assert.equal(r.kunta.level,2);assert.equal(r.kunta.totalXp,100);
  assert.equal(r.kunta.practice.growth.notifyOathMembers,undefined);
  assert.equal(x.world.recordKuntaPracticeCompletion(a,r.kunta.practice.id).replayed,true);
  assert.equal(rewards().length,3);assert.equal(x.world.getOaths(b).oath.revision,revision+1);
  assert.deepEqual(kunta(b),xp);assert.deepEqual(x.world.getProfile(b),before);
  const publicGuard=group(b).members[0].guard;
  assert.equal(publicGuard.level,2);assert.deepEqual(Object.keys(publicGuard).sort(),['agility','avatar','level','stamina','strength']);
  for(const key of ['stamina','strength','agility'])assert.equal(publicGuard[key],kunta(a)[key]);
  const ids=[a,b,c].map(who=>gifts(who)[0].id);assert.equal(new Set(ids).size,3);
  assert.equal(gifts(c)[0].earner,a);assert.equal(gifts(c)[0].level,2);assert.equal(gifts(c)[0].xp,K.practiceXp);
  x.reopen();assert.equal(gifts(b)[0].id,ids[1]);
  const requestId=x.id(),result=claim(b,ids[1],{requestId});
  assert.equal(result.receipt.xpAdded,25);assert.equal(result.receipt.giftId,ids[1]);assert.equal(result.replayed,false);
  assert.equal(kunta(b).revision,xp.revision+1);assert.equal(kunta(b).totalXp,25);
  assert.deepEqual(kunta(b).bag,xp.bag);assert.deepEqual(kunta(b).practiceProgress,xp.practiceProgress);
  assert.deepEqual(gifts(b),[]);assert.equal(gifts(c).length,1);assert.equal(gifts(a).length,1);
  assert.deepEqual(x.world.getProfile(b),before);
  const after=kunta(b);x.reopen();const replay=claim(b,ids[1],{requestId});
  assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,result.receipt);assert.deepEqual(replay.notifyAccounts,[]);
  assert.deepEqual(kunta(b),after);
  x.scene(a,'ranch');assert.equal(claim(a).receipt.xpAdded,25);assert.equal(kunta(a).totalXp,125);
  assert.equal(rewards().length,3);
});

test('a verified mission chapter shares once; a gift completing a guard level cannot generate an XP loop',t=>{
  const {x,a,b,c,members,gifts,play,claim,rewards,kunta}=family(t);
  play(b,3);x.scene(b,'ranch');x.scene(a);x.missionFight(a);
  assert.equal(rewards().length,0);
  const complete=()=>x.world.yinweiMissionAction(a,{action:'complete',missionId:1});
  assert.deepEqual(complete().kuntaUpdated.notifyOathMembers,members);assert.equal(complete().replayed,true);
  assert.equal(kunta(a).totalXp,100);assert.equal(rewards().length,3);assert.equal(gifts(c).length,1);
  assert.equal(claim(b).receipt.level,2);assert.equal(kunta(b).totalXp,100);assert.equal(rewards().length,3);
  assert.equal(gifts(a).length,1);assert.equal(gifts(c).length,1);assert.deepEqual(gifts(b),[]);
  play(a,3);assert.equal(kunta(a).totalXp,175);assert.equal(rewards().length,3);
  x.advance(86400000);play(a,2);assert.equal(kunta(a).level,3);assert.equal(rewards().length,6);
  assert.deepEqual(gifts(c).map(row=>row.level),[2,3]);
});

test('only the intended recipient can claim in the ranch; one active group and one nonce namespace',t=>{
  const {x,a,b,c,groupId,play,claim,gifts,kunta}=family(t,{enrollC:false});
  const d=x.user('旁观者');x.scene(d,'ranch');play();
  const [gift]=gifts(b),requestId=x.id(),before=kunta(b);
  const denied=(f,code)=>assert.throws(f,{code});
  denied(()=>claim(d,gift.id),'OATH_GROUP_FORBIDDEN');
  denied(()=>claim(b,gifts(a)[0].id),'OATH_GIFT_UNKNOWN');
  denied(()=>claim(b,gift.id,{xp:999}),'UNKNOWN_FIELD');
  denied(()=>claim(b,gift.id,{account:a}),'UNKNOWN_FIELD');
  denied(()=>claim(b,'not-a-gift'),'INVALID_OATH_ID');
  denied(()=>claim(a),'OATH_SCENE_REQUIRED');
  denied(()=>claim(c),'KUNTA_NOT_ENROLLED');assert.equal(kunta(c),null);assert.equal(gifts(c).length,1);
  x.scene(c);x.enroll(c);x.scene(c,'ranch');assert.equal(claim(c).receipt.xpAdded,25);
  x.scene(b,'home');denied(()=>claim(b,gift.id,{requestId}),'OATH_SCENE_REQUIRED');
  x.scene(b,'ranch');assert.deepEqual(kunta(b),before);
  const rename=id=>x.world.oathAction(b,{action:'rename',name:'三人行',groupId,requestId:id});
  const used=x.id();rename(used);denied(()=>claim(b,gift.id,{requestId:used}),'OATH_REQUEST_CONFLICT');
  const receipt=claim(b,gift.id,{requestId});assert.equal(receipt.receipt.xpAdded,25);
  denied(()=>claim(b,gift.id),'OATH_GIFT_TAKEN');
  denied(()=>claim(b,gifts(a)[0].id,{requestId}),'OATH_REQUEST_CONFLICT');
  denied(()=>rename(requestId),'OATH_REQUEST_CONFLICT');
  assert.equal(kunta(b).totalXp,25);
});

test('a dissolved group stops sharing and old pending rewards cannot be transferred to new members',t=>{
  const {x,a,b,c,groupId,play,claim,gifts,kunta,rewards}=family(t);play();
  const gift=gifts(c)[0],received=gifts(b)[0],requestId=x.id();
  claim(b,received.id,{requestId});
  x.advance(100*86400000);x.world.oathAction(c,{action:'dissolve',groupId,requestId:x.id(),useToken:false});
  assert.throws(()=>claim(c,gift.id),{code:'OATH_GROUP_FORBIDDEN'});
  assert.equal(claim(b,received.id,{requestId}).replayed,true);
  assert.equal(kunta(c).totalXp,0);play(a,5);assert.equal(kunta(a).level,3);
  assert.equal(rewards().length,3);
  const d=x.user('新朋友'),e=x.user('新伙伴'),newId=form(x,[c,d,e]);
  assert.deepEqual(gifts(c),[]);assert.throws(()=>claim(c,gift.id,{groupId:newId}),{code:'OATH_GIFT_UNKNOWN'});
});

test('one transaction covers earned level and invitations, another covers claim and XP; both roll back on failure',t=>{
  const {x,a,b,play,gifts,kunta,claim,rewards}=family(t);play(a,3);
  x.db.exec("CREATE TRIGGER fail_gift BEFORE INSERT ON oath_experience_gifts BEGIN SELECT RAISE(ABORT,'fixture issue'); END;");
  assert.throws(()=>x.fight(a),/fixture issue/);assert.equal(kunta(a).totalXp,75);assert.equal(rewards().length,0);
  const pending=kunta(a).practice;assert.equal(pending.status,'active');
  x.db.exec('DROP TRIGGER fail_gift');
  x.act(a,{action:'turn',battleId:pending.id,turn:pending.turn,move:'attack'});
  const gift=gifts(b)[0],requestId=x.id(),before=kunta(b);
  x.db.exec("CREATE TRIGGER fail_claim BEFORE UPDATE ON oath_experience_gifts BEGIN SELECT RAISE(ABORT,'fixture claim'); END;");
  assert.throws(()=>claim(b,gift.id,{requestId}),/fixture claim/);assert.deepEqual(kunta(b),before);
  assert.equal(gifts(b).length,1);
  x.db.exec('DROP TRIGGER fail_claim');assert.equal(claim(b,gift.id,{requestId}).receipt.xpAdded,25);
  assert.equal(kunta(b).totalXp,25);assert.equal(gifts(b).length,0);
});

test('a near-cap recipient gets only the remaining XP; a full guard cannot consume another gift',t=>{
  const {x,b,play,gifts,kunta,claim}=family(t);play();
  const max=Array.from({length:K.maxLevel-1},(_,i)=>K.xpBase+i*K.xpPerLevel).reduce((a,b)=>a+b,0);
  assert.equal(kuntaGrowth(max).level,K.maxLevel);
  x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',?) WHERE account=?").run(max-1,b);
  assert.equal(claim(b).receipt.xpAdded,1);assert.equal(kunta(b).totalXp,max);
  x.advance(86400000);play(undefined,5);assert.equal(gifts(b).length,1);
  assert.throws(()=>claim(b),{code:'KUNTA_MAX_LEVEL'});assert.equal(gifts(b).length,1);assert.equal(kunta(b).totalXp,max);
});
