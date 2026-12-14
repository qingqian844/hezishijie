import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {teamFixture} from './team-growth-fixture.mjs';
const denied=(fn,code)=>assert.throws(fn,{code});

test('growth is explicit local policy and reads create no fake hall, members or resources',t=>{
  const x=teamFixture(t),a=x.user();assert.equal(x.store.getTeamGrowth(a).growth,null);const id=x.create(a),g=x.store.getTeamGrowth(a).growth;
  assert.equal(g.teamId,id);assert.equal(g.level,1);assert.equal(g.gold,0);assert.equal(g.relicKind,'');assert.equal(g.rank,'owner');assert.equal(g.permissions.inResidence,false);assert.ok(g.rules.reconstructed.length>=4);assert.equal(g.combatRelicIntegrated,false);assert.equal(x.one('SELECT count(*) n FROM team_growth_state').n,0);assert.equal(x.profile(a).coins,100000);
});

test('donation, contribution caps, gold upgrades and relic levels change only authorized real resources',t=>{
  const x=teamFixture(t),a=x.user(),id=x.create(a),before=x.profile(a);x.residence(a,id);
  const donated=x.act(a,'donate',{amount:10000});assert.equal(donated.profile.coins,90000);assert.equal(donated.growth.gold,100);assert.equal(donated.growth.contribution,10);assert.equal(donated.growth.relicXp,100);
  const second=x.act(a,'donate',{amount:1000});assert.equal(second.growth.contribution,10);assert.equal(second.growth.gold,110);
  assert.equal(x.act(a,'upLevel').growth.level,2);assert.equal(x.store.getTeam(a,id).team.level,2);x.act(a,'setRelic',{kind:'wuxing'});const upgraded=x.act(a,'upRelic');assert.equal(upgraded.growth.relicLevel,2);assert.equal(upgraded.growth.gold,90);assert.equal(upgraded.growth.relicXp,10);
  for(const record of [x.store.getTeam(a,id).team,x.store.getTeams(a).teams[0]]){
    assert.equal(record.maxMembers,322);assert.equal(record.relicName,'五行金轮');assert.equal(record.relicKind,'wuxing');
    assert.equal(record.relicLevel,2);assert.equal(record.experience,10);assert.equal(record.experienceRequired,200);
    assert.equal(record.relicMaxed,false);assert.equal(record.gold,undefined);
  }
  denied(()=>x.act(a,'setRelic',{kind:'fan'}),'TEAM_RELIC_SET');assert.deepEqual(x.profile(a).inventory,before.inventory);assert.equal(x.profile(a).bankCoins,before.bankCoins);x.advance(86400000);assert.equal(x.act(a,'donate',{amount:1000}).growth.contribution,11);
});

test('forged economics/roles, unknown fields, offsite and foreign hall writes cannot commit',t=>{
  const x=teamFixture(t),a=x.user(),b=x.user('2222222'),id=x.create(a),other=x.create(b,'另一堂');
  denied(()=>x.act(a,'donate',{amount:100}),'TEAM_RESIDENCE_REQUIRED');x.residence(a,id);
  for(const amount of [0,99,101,10001,1.1,'100'])denied(()=>x.act(a,'donate',{amount}),'TEAM_DONATION');
  denied(()=>x.act(a,'donate',{amount:100,coins:0}),'TEAM_GROWTH_FIELDS');denied(()=>x.act(a,'upLevel',{teamId:other}),'TEAM_MEMBERSHIP_REQUIRED');denied(()=>x.act(a,'setRank',{target:b,rank:'deputy'}),'TEAM_MEMBERSHIP_REQUIRED');
  assert.equal(x.profile(a).coins,100000);assert.equal(x.store.getTeamGrowth(a).growth.gold,0);assert.equal(x.one('SELECT count(*) n FROM team_growth_receipts').n,0);
});

test('permanent nonce survives second connection, changed revision and restart without double donation',t=>{
  const x=teamFixture(t,{persistent:true}),a=x.user(),id=x.create(a);x.residence(a,id);const g=x.store.getTeamGrowth(a).growth,body={action:'donate',version:g.rules.version,requestId:randomUUID(),teamId:id,expectedRevision:0,amount:1000},first=x.store.teamGrowthAction(a,body),other=x.connect();
  x.act(a,'donate',{amount:100});other.rebuild();const again=other.store.teamGrowthAction(a,body);assert.equal(again.replayed,true);assert.equal(again.operation.id,first.operation.id);assert.equal(x.profile(a).coins,98900);
  denied(()=>other.store.teamGrowthAction(a,{...body,amount:2000}),'TEAM_GROWTH_REQUEST_CONFLICT');assert.equal(x.one('SELECT count(*) n FROM team_growth_receipts WHERE request_id=?',body.requestId).n,1);
});

test('daily salary is real once per China day across halls and cannot double award with another nonce',t=>{
  const x=teamFixture(t),a=x.user(),b=x.user('2222222'),c=x.user('3333333'),one=x.create(a),two=x.create(c,'另一个堂');x.join(b,one,a);x.residence(b,one);
  const first=x.act(b,'salary');assert.equal(first.operation.effect.coins,2);assert.equal(x.profile(b).coins,100002);denied(()=>x.act(b,'salary'),'TEAM_SALARY_CLAIMED');
  x.store.teamAction(b,{action:'leave'});x.advance(1);x.join(b,two,c);x.residence(b,two);denied(()=>x.act(b,'salary'),'TEAM_SALARY_CLAIMED');x.setTime(Date.UTC(2026,9,19,16));assert.equal(x.act(b,'salary').operation.effect.coins,2);assert.equal(x.profile(b).coins,100004);
});

test('owner grants deputy authority; ordinary members and deputies cannot self promote or steal another hall requests',t=>{
  const x=teamFixture(t),a=x.user(),b=x.user('2222222'),c=x.user('3333333'),d=x.user('4444444'),id=x.create(a);x.join(b,id,a);x.residence(a,id);x.residence(b,id);
  denied(()=>x.store.teamAction(b,{action:'announcement',text:'未授权'}),'TEAM_OWNER_REQUIRED');x.act(a,'setRank',{target:b,rank:'deputy'});assert.equal(x.store.getTeamGrowth(b).growth.rank,'deputy');
  const req=x.store.teamAction(c,{action:'apply',teamId:id}).request;x.store.teamAction(b,{action:'respond',requestId:req.id,decision:'accept'});assert.equal(x.store.getTeams(c).membership.id,id);assert.equal(x.store.teamAction(b,{action:'announcement',text:'副堂主公告'}).team.announcement,'副堂主公告');
  denied(()=>x.act(b,'setRank',{target:c,rank:'deputy'}),'TEAM_OWNER_REQUIRED');denied(()=>x.act(a,'setRank',{target:a,rank:'member'}),'TEAM_OWNER_RANK');const other=x.create(d,'外堂');assert.equal(x.store.getTeam(b,other).team.applications,undefined);
  x.store.teamAction(b,{action:'leave'});x.join(b,id,a);assert.equal(x.store.getTeamGrowth(b).growth.rank,'member');denied(()=>x.store.teamAction(b,{action:'announcement',text:'旧官职复活'}),'TEAM_OWNER_REQUIRED');
});

test('badge upgrades use personal coins, and persistence failure rolls back treasury, salary and nonce together',t=>{
  const x=teamFixture(t),a=x.user(),id=x.create(a);x.residence(a,id);const before=x.profile(a);assert.equal(x.act(a,'upBadge').growth.badgeLevel,2);assert.equal(x.profile(a).coins,80000);assert.deepEqual(x.profile(a).inventory,before.inventory);
  x.setBroken(true);assert.throws(()=>x.act(a,'donate',{amount:1000}),/isolated persist failure/);assert.equal(x.store.getTeamGrowth(a).growth.gold,0);assert.equal(x.profile(a).coins,80000);assert.throws(()=>x.act(a,'salary'),/isolated persist failure/);assert.equal(x.one('SELECT count(*) n FROM team_growth_salary').n,0);x.setBroken(false);assert.equal(x.act(a,'salary').operation.effect.coins,40);
});

test('revision conflicts and balance cap reject without consuming a request or a daily salary',t=>{
  const x=teamFixture(t),a=x.user(),id=x.create(a);x.residence(a,id);x.act(a,'donate',{amount:100});denied(()=>x.act(a,'upLevel',{expectedRevision:0}),'TEAM_GROWTH_REVISION');
  x.update(a,{coins:1_000_000_000});denied(()=>x.act(a,'salary'),'TEAM_GROWTH_BALANCE');assert.equal(x.one('SELECT count(*) n FROM team_growth_salary').n,0);assert.equal(x.profile(a).coins,1_000_000_000);
});
