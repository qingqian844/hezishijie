import test from 'node:test';
import assert from 'node:assert/strict';
import {duelFixture} from './helpers/yinwei-duels-fixture.mjs';
import {YINWEI_DUEL_RULES as R,yinweiDuelCatalog} from '../server/yinwei-duels-catalog.mjs';
import {defaultMissionAvatar} from '../server/yinwei-mission-catalog.mjs';
const denied=(fn,code)=>assert.throws(fn,{code});

test('ordinary authenticated yinwei slot wins over mission fallback without importing combat stats',async t=>{
 const x=await duelFixture(t),a=x.user('自定义甲'),b=x.user('自定义乙');x.friends(a.account,b.account);
 const mission={...defaultMissionAvatar(),eye:2,boxColor:'#123456'},own={...defaultMissionAvatar(),hair:28,eye:10,brow:5,blush:8,mouth:13,deco:7,boxColor:'#A1B2C3'},peer={...defaultMissionAvatar(),hair:3,eye:4,boxColor:'#445566'};
 x.world.yinweiMissionAction(a.account,{action:'appearance',avatar:mission});
 x.world.setSave(a.account,'yinwei',{avatar:own,hp:99999,hpMax:99999,strength:99999,agility:99999,level:99,wins:999,damage:999,score:999,reward:999,combatStats:{attack:999},loadout:{weapon:{atk:999}}});x.world.setSave(b.account,'yinwei',{avatar:peer});
 // A later non-appearance mission write must not supersede the normal avatar.
 x.advance(100);x.scene(a.account,'midao');x.world.yinweiMissionAction(a.account,{action:'guard',missionId:1});x.scene(a.account);
 const listed=x.duels.getYinweiDuels(b.account).yinweiDuels.opponents.find(p=>p.account===a.account);assert.deepEqual(listed.avatar,{...own,boxColor:'#a1b2c3'});assert.deepEqual(x.duels.getYinweiDuels(a.account).yinweiDuels.opponents[0].avatar,peer);
 const before=economicSnapshot(x,a.account),id=x.start(a.account,b.account),fighters=x.duels.getYinweiDuels(a.account).yinweiDuels.current.fighters;
 assert.deepEqual(fighters[0].avatar,listed.avatar);assert.deepEqual(fighters[1].avatar,peer);assert.ok(fighters.every(f=>f.hp===R.maxHp&&f.maxHp===R.maxHp));assert.equal(fighters[0].strength,undefined);assert.equal(fighters[0].loadout,undefined);
 x.approach(a.account,b.account,id);x.input(a.account,id,{attack:true});x.input(b.account,id);x.advance(20);assert.equal(x.duels.getYinweiDuels(a.account).yinweiDuels.current.fighters[1].hp,R.maxHp-R.attackDamage);assert.deepEqual(economicSnapshot(x,a.account),before);
});
const economicSnapshot=(x,account)=>{const p=x.world.getProfile(account);return {coins:p.coins,bankCoins:p.bankCoins,inventory:p.inventory};};

test('stored visual validation ignores malformed fields and safely falls back per field',async t=>{
 const x=await duelFixture(t),a=x.user('安全形象甲'),b=x.user('安全形象乙');x.friends(a.account,b.account);const fallback={...defaultMissionAvatar(),eye:2,boxColor:'#123456',blushColor:'#112233'};x.world.yinweiMissionAction(a.account,{action:'appearance',avatar:fallback});
 const malicious={hair:-1,brow:6,eye:'5',mouth:3.5,blush:null,deco:99,hairColor:['#abcdef'],skinColor:{color:'#abcdef'},boxColor:'url(javascript:bad)',blushColor:'#AABBCC',damage:999,remoteAvatar:{eye:5},winner:b.account,hp:999,unknown:'x'};
 x.world.setSave(a.account,'yinwei',{avatar:malicious});let listed=x.duels.getYinweiDuels(b.account).yinweiDuels.opponents[0].avatar;assert.deepEqual(listed,{...fallback,blushColor:'#aabbcc'});assert.deepEqual(Object.keys(listed).sort(),Object.keys(defaultMissionAvatar()).sort());
 for(const color of ['#abcdef\n','#abcdef\r','#abcd','#ff000000','red']){x.world.setSave(a.account,'yinwei',{avatar:{boxColor:color}});assert.equal(x.duels.getYinweiDuels(b.account).yinweiDuels.opponents[0].avatar.boxColor,fallback.boxColor);}
 for(const value of [null,[],42,'avatar',{}, {avatar:[]},{avatar:null}]){x.world.setSave(a.account,'yinwei',value);assert.deepEqual(x.duels.getYinweiDuels(b.account).yinweiDuels.opponents[0].avatar,fallback);}
 // A different slot/another account can never supply this player's visuals.
 x.db.prepare("INSERT INTO saves VALUES(?,'moodnote',?,?)").run(a.account,JSON.stringify({avatar:{...defaultMissionAvatar(),eye:5}}),x.now());x.world.setSave(b.account,'yinwei',{avatar:{...defaultMissionAvatar(),eye:4}});assert.deepEqual(x.duels.getYinweiDuels(b.account).yinweiDuels.opponents[0].avatar,fallback);
 assert.equal(x.count('yinwei_duel_completions'),0);
});

test('only accepted authenticated online same-server dojo friends are listed or invited',async t=>{
 const x=await duelFixture(t),a=x.user('邀请者'),b=x.user('受邀者');
 denied(()=>x.action(a.account,{action:'invite',target:b.account}),'DUEL_FRIEND_REQUIRED');
 const req=x.world.requestFriend(a.account,b.account).request;denied(()=>x.action(a.account,{action:'invite',target:b.account}),'DUEL_FRIEND_REQUIRED');
 x.world.respondFriend(b.account,req.id,'accept');assert.equal(x.duels.getYinweiDuels(a.account).yinweiDuels.opponents[0].account,b.account);
 x.scene(b.account,'meditationRoom',2);denied(()=>x.action(a.account,{action:'invite',target:b.account}),'DUEL_SCOPE');
 x.scene(b.account,'farm');denied(()=>x.action(a.account,{action:'invite',target:b.account}),'DUEL_SCOPE');
 x.scene(b.account);x.world.savePosition(b.account,{scene:'farm'});denied(()=>x.action(a.account,{action:'invite',target:b.account}),'DUEL_SCOPE');
 x.scene(b.account);x.disconnect(b.account);denied(()=>x.action(a.account,{action:'invite',target:b.account}),'DUEL_OFFLINE');
 x.connect(b.account,b.cookie);x.banned.add(b.account);denied(()=>x.action(a.account,{action:'invite',target:b.account}),'DUEL_ACCOUNT_RESTRICTED');
 x.banned.delete(b.account);x.world.blockFriend(b.account,a.account);denied(()=>x.action(a.account,{action:'invite',target:b.account}),'DUEL_FRIEND_REQUIRED');assert.equal(x.count('yinwei_duels'),0);
});
test('invitation rights, request replay, busy locks, cancellation, rejection and expiry',async t=>{
 const x=await duelFixture(t),a=x.user('挑战甲'),b=x.user('挑战乙'),c=x.user('挑战丙');x.friends(a.account,b.account);x.friends(a.account,c.account);
 const body={action:'invite',target:b.account,requestId:x.id()},first=x.duels.yinweiDuelAction(a.account,body).duel;
 assert.equal(x.openSecond().yinweiDuelAction(a.account,body).replayed,true);assert.equal(x.count('yinwei_duels'),1);
 denied(()=>x.duels.yinweiDuelAction(a.account,{...body,target:c.account}),'DUEL_REQUEST_CONFLICT');
 denied(()=>x.action(c.account,{action:'invite',target:a.account}),'DUEL_BUSY');
 denied(()=>x.action(c.account,{action:'accept',duelId:first.id}),'DUEL_NOT_FOUND');denied(()=>x.action(a.account,{action:'accept',duelId:first.id}),'DUEL_RECIPIENT');denied(()=>x.action(b.account,{action:'cancel',duelId:first.id}),'DUEL_CHALLENGER');
 assert.equal(x.action(b.account,{action:'reject',duelId:first.id}).duel.status,'rejected');assert.equal(x.count('yinwei_duel_locks'),0);
 const second=x.action(a.account,{action:'invite',target:b.account}).duel;assert.equal(x.action(a.account,{action:'cancel',duelId:second.id}).duel.status,'cancelled');
 const third=x.action(a.account,{action:'invite',target:b.account}).duel;x.advance(R.inviteMs);denied(()=>x.action(b.account,{action:'accept',duelId:third.id}),'DUEL_FINISHED');assert.equal(x.duels.getYinweiDuels(b.account).yinweiDuels.history[0].status,'expired');assert.equal(x.count('yinwei_duel_completions'),0);
});
test('actor, winner, damage, score, reward, scene, state and avatar declarations are rejected',async t=>{
 const x=await duelFixture(t),a=x.user(),b=x.user('真实好友');x.friends(a.account,b.account);
 for(const extra of [{account:b.account},{actor:b.account},{server:1},{scene:'meditationRoom'},{online:true},{remoteAvatar:{}},{winner:a.account},{damage:99},{score:99},{reward:99},{complete:true},{state:{}},{avatar:{}}])denied(()=>x.action(a.account,{action:'invite',target:b.account,...extra}),'DUEL_FIELDS');
 const id=x.start(a.account,b.account);for(const extra of [{winner:a.account},{damage:99},{x:500},{hp:1}])denied(()=>x.action(a.account,{action:'input',duelId:id,sequence:1,input:{horizontal:0,jump:false,attack:false,skill:null,...extra}}),'DUEL_FIELDS');
 assert.equal(x.count('yinwei_duel_completions'),0);
});
test('countdown, strict sequence, cross-connection replay and freshness cannot be bypassed',async t=>{
 const x=await duelFixture(t),a=x.user(),b=x.user('输入好友');x.friends(a.account,b.account);
 const id=x.action(a.account,{action:'invite',target:b.account}).duel.id;x.action(b.account,{action:'accept',duelId:id});
 const body={action:'input',duelId:id,sequence:1,input:{horizontal:1,jump:false,attack:false,skill:null},requestId:x.id()};denied(()=>x.duels.yinweiDuelAction(a.account,body),'DUEL_COUNTDOWN');x.advance(R.countdownMs);
 x.duels.yinweiDuelAction(a.account,body);x.advance(100);const p=x.duels.getYinweiDuels(a.account).yinweiDuels.current.fighters[0].x;assert.ok(p>224);
 assert.equal(x.openSecond().yinweiDuelAction(a.account,body).replayed,true);
 denied(()=>x.duels.yinweiDuelAction(a.account,{...body,input:{...body.input,horizontal:-1}}),'DUEL_REQUEST_CONFLICT');
 for(const sequence of [1,3])denied(()=>x.action(a.account,{...body,requestId:x.id(),sequence}),'DUEL_SEQUENCE');
 x.advance(1000);const stopped=x.duels.getYinweiDuels(a.account).yinweiDuels.current.fighters[0].x;assert.ok(stopped<=224+R.moveSpeed*.26);x.duels.yinweiDuelAction(a.account,body);x.advance(1000);assert.equal(x.duels.getYinweiDuels(a.account).yinweiDuels.current.fighters[0].x,stopped);
});
test('server ticks provide solid-body collision, movement bounds, jump and landing',async t=>{
 const x=await duelFixture(t),a=x.user(),b=x.user('碰撞好友');x.friends(a.account,b.account);const id=x.start(a.account,b.account),d=x.approach(a.account,b.account,id);
 assert.ok(d.fighters[0].x<d.fighters[1].x);assert.equal(d.fighters[1].x-d.fighters[0].x,R.fighterWidth);
 for(let i=0;i<4;i++){x.input(a.account,id,{horizontal:1});x.input(b.account,id,{horizontal:-1});x.advance(100);}
 const blocked=x.duels.getYinweiDuels(a.account).yinweiDuels.current;assert.equal(blocked.fighters[1].x-blocked.fighters[0].x,R.fighterWidth);
 x.input(a.account,id,{horizontal:0,jump:true});x.input(b.account,id);x.advance(200);assert.ok(x.duels.getYinweiDuels(a.account).yinweiDuels.current.fighters[0].y<R.floorY);
 x.advance(1000);assert.equal(x.duels.getYinweiDuels(a.account).yinweiDuels.current.fighters[0].y,R.floorY);
 for(let i=0;i<55;i++){x.input(a.account,id,{horizontal:-1});x.input(b.account,id,{horizontal:1});x.advance(100);}const edge=x.duels.getYinweiDuels(a.account).yinweiDuels.current;assert.equal(edge.fighters[0].x,R.minX);assert.equal(edge.fighters[1].x,R.maxX);
});
test('attack hitboxes, facing, jump evasion and independent skill cooldowns are server-owned',async t=>{
 const x=await duelFixture(t),a=x.user(),b=x.user('技能好友');x.friends(a.account,b.account);const id=x.start(a.account,b.account);x.approach(a.account,b.account,id);
 x.input(a.account,id,{horizontal:-1,attack:true});x.input(b.account,id);x.advance(20);assert.equal(x.duels.getYinweiDuels(a.account).yinweiDuels.current.fighters[1].hp,R.maxHp);
 x.input(a.account,id,{horizontal:1,skill:'spin'});x.input(b.account,id);x.advance(20);let d=x.duels.getYinweiDuels(a.account).yinweiDuels.current;assert.equal(d.fighters[1].hp,R.maxHp-R.spinDamage);const ready=d.fighters[0].skillReadyAt.spin;
 x.input(a.account,id,{skill:'spin'});x.advance(100);d=x.duels.getYinweiDuels(a.account).yinweiDuels.current;assert.equal(d.fighters[0].skillReadyAt.spin,ready);assert.equal(d.fighters[1].hp,R.maxHp-R.spinDamage);
 x.input(a.account,id,{skill:'wheel'});x.advance(20);d=x.duels.getYinweiDuels(a.account).yinweiDuels.current;assert.equal(d.fighters[1].hp,R.maxHp-R.spinDamage-R.wheelDamage);
 x.input(b.account,id,{jump:true});x.input(a.account,id);x.advance(200);x.input(a.account,id,{attack:true});x.advance(20);d=x.duels.getYinweiDuels(a.account).yinweiDuels.current;assert.ok(Math.abs(d.fighters[0].y-d.fighters[1].y)>R.attackVerticalReach);assert.equal(d.fighters[1].hp,R.maxHp-R.spinDamage-R.wheelDamage);
});
test('natural KO creates only two private participant receipts once and no economic assets',async t=>{
 const x=await duelFixture(t),a=x.user(),b=x.user('结算好友'),c=x.user('局外盒子');x.friends(a.account,b.account);const beforeA=x.world.getProfile(a.account),beforeB=x.world.getProfile(b.account),id=x.start(a.account,b.account);
 const done=x.knockout(a.account,b.account,id);assert.equal(done.status,'completed');assert.equal(done.winner,a.account);assert.equal(done.missionEligible,true);assert.equal(done.receipt.outcome,'won');assert.equal(done.reward,null);
 const other=x.duels.getYinweiDuels(b.account).yinweiDuels.history[0];assert.equal(other.receipt.outcome,'lost');assert.notEqual(other.receipt.id,done.receipt.id);
 assert.equal(x.duels.getYinweiDuels(c.account).yinweiDuels.history.length,0);denied(()=>x.action(c.account,{action:'leave',duelId:id}),'DUEL_NOT_FOUND');
 x.openSecond().sweepYinweiDuels();x.duels.getYinweiDuels(a.account);x.reopen();x.duels.sweepYinweiDuels();assert.equal(x.count('yinwei_duel_completions'),2);assert.equal(x.count('duel_test_hook_receipts'),2);assert.equal(x.count('yinwei_duel_locks'),0);
 assert.deepEqual(x.world.getProfile(a.account),beforeA);assert.deepEqual(x.world.getProfile(b.account),beforeB);assert.equal(x.duels.getYinweiDuels(a.account).yinweiDuels.history[0].receipt.id,done.receipt.id);
});
test('simultaneous KO yields server draw and private receipts for both',async t=>{
 const x=await duelFixture(t),a=x.user(),b=x.user('同时好友');x.friends(a.account,b.account);const id=x.start(a.account,b.account),done=x.knockout(a.account,b.account,id,{both:true});assert.equal(done.winner,null);assert.ok(done.fighters.every(f=>f.hp===0));assert.equal(done.receipt.outcome,'draw');assert.equal(x.count('yinwei_duel_completions'),2);
});
test('an accepted peer with no server-consumed input cannot generate mission receipts',async t=>{
 const x=await duelFixture(t),a=x.user(),b=x.user('未操作好友');x.friends(a.account,b.account);const id=x.start(a.account,b.account);
 let done;for(let i=0;i<90;i++){x.input(a.account,id,{horizontal:1,attack:i>35});x.advance(100);const state=x.duels.getYinweiDuels(a.account);if(!state.yinweiDuels.current){done=state.yinweiDuels.history[0];break;}}
 assert.equal(done?.status,'completed');assert.equal(done.missionEligible,false);assert.equal(done.receipt,null);assert.equal(x.count('yinwei_duel_completions'),0);assert.equal(x.count('duel_test_hook_receipts'),0);
});
test('disconnect, session expiry, friend removal, block, ban, leave and scope change never settle',async t=>{
 for(const mode of ['offline','session','remove','block','ban','scene','server','leave']){
  await using x=await duelFixture(t);
  const a=x.user(),b=x.user('权限好友');x.friends(a.account,b.account);const id=x.start(a.account,b.account);x.approach(a.account,b.account,id);x.input(a.account,id,{attack:true});x.input(b.account,id);
  if(mode==='offline')x.presence.delete(b.account);if(mode==='session')x.world.deleteSession(b.cookie);if(mode==='remove')x.world.removeFriend(a.account,b.account);if(mode==='block')x.world.blockFriend(b.account,a.account);if(mode==='ban')x.banned.add(b.account);if(mode==='scene')x.scene(b.account,'farm');if(mode==='server')x.scene(b.account,'meditationRoom',2);if(mode==='leave')x.action(b.account,{action:'leave',duelId:id});
  x.advance(20);denied(()=>x.action(a.account,{action:'input',duelId:id,sequence:99,input:{horizontal:0,jump:false,attack:true,skill:null}}),'DUEL_FINISHED');const done=x.duels.getYinweiDuels(a.account).yinweiDuels.history[0];assert.ok(['cancelled','disconnected'].includes(done.status),mode);assert.equal(done.receipt,null);assert.equal(x.count('yinwei_duel_completions'),0);assert.equal(x.count('duel_test_hook_receipts'),0);
  x.connect(b.account,b.cookie);x.advance(10001);x.duels.sweepYinweiDuels();assert.equal(x.count('yinwei_duel_completions'),0);
 }
});
test('a final input that observes natural KO can fail while the completion remains committed',async t=>{
 const x=await duelFixture(t),a=x.user(),b=x.user('最终输入');x.friends(a.account,b.account);const id=x.start(a.account,b.account);x.approach(a.account,b.account,id);
 for(let hit=0;hit<5;hit++){x.input(a.account,id,{attack:true});x.input(b.account,id);x.advance(20);x.duels.getYinweiDuels(a.account);x.advance(R.attackCooldownMs);}
 const sent=x.input(a.account,id,{attack:true}),sequence=sent.duel.fighters.find(f=>f.account===a.account).lastInputSequence+1;x.input(b.account,id);x.advance(20);
 denied(()=>x.action(a.account,{action:'input',duelId:id,sequence,input:{horizontal:0,jump:false,attack:false,skill:null}}),'DUEL_FINISHED');
 assert.equal(x.db.prepare('SELECT status FROM yinwei_duels WHERE id=?').get(id).status,'completed');assert.equal(x.count('yinwei_duel_completions'),2);assert.equal(x.count('duel_test_hook_receipts'),2);assert.equal(x.count('yinwei_duel_locks'),0);
});
test('pending and active state survive reopen; a restart without live sessions cancels them',async t=>{
 const x=await duelFixture(t),a=x.user(),b=x.user('续存好友');x.friends(a.account,b.account);const pending=x.action(a.account,{action:'invite',target:b.account}).duel;x.reopen();assert.equal(x.duels.getYinweiDuels(b.account).yinweiDuels.current.id,pending.id);
 const accepted=x.action(b.account,{action:'accept',duelId:pending.id}).duel;x.advance(R.countdownMs);x.input(a.account,pending.id);x.input(b.account,pending.id);x.advance(20);x.duels.sweepYinweiDuels();x.reopen();assert.equal(x.duels.getYinweiDuels(a.account).yinweiDuels.current.startsAt,accepted.startsAt);
 x.presence.clear();x.reopen();x.duels.sweepYinweiDuels();assert.equal(x.duels.getYinweiDuels(a.account).yinweiDuels.history[0].status,'disconnected');assert.equal(x.count('yinwei_duel_completions'),0);
});
test('a rejected action retains the committed lifecycle cancellation and frees locks',async t=>{
 const x=await duelFixture(t),a=x.user(),b=x.user('离场好友');x.friends(a.account,b.account);const id=x.start(a.account,b.account);x.scene(b.account,'farm');
 denied(()=>x.action(a.account,{action:'input',duelId:id,sequence:1,input:{horizontal:0,jump:false,attack:true,skill:null}}),'DUEL_FINISHED');
 assert.equal(x.db.prepare('SELECT status FROM yinwei_duels WHERE id=?').get(id).status,'cancelled');assert.equal(x.count('yinwei_duel_locks'),0);assert.equal(x.count('yinwei_duel_completions'),0);
});
test('hook failure rolls back both receipts, hook effects, HP and locks; reopen retry persists once',async t=>{
 const x=await duelFixture(t),a=x.user(),b=x.user('回滚好友');x.friends(a.account,b.account);const id=x.start(a.account,b.account);x.approach(a.account,b.account,id);
 for(let hit=0;hit<5;hit++){x.input(a.account,id,{attack:true});x.input(b.account,id);x.advance(20);x.duels.getYinweiDuels(a.account);x.advance(R.attackCooldownMs);}
 assert.equal(x.duels.getYinweiDuels(a.account).yinweiDuels.current.fighters[1].hp,6);x.input(a.account,id,{attack:true});x.input(b.account,id);x.advance(20);x.hookFailure(account=>account===b.account);
 assert.throws(()=>x.duels.sweepYinweiDuels(),/isolated-hook-failure/);assert.equal(x.count('yinwei_duel_completions'),0);assert.equal(x.count('duel_test_hook_receipts'),0);assert.equal(x.count('yinwei_duel_locks'),2);
 assert.equal(JSON.parse(x.db.prepare('SELECT data FROM yinwei_duels WHERE id=?').get(id).data).fighters[1].hp,6);x.hookFailure(null);x.reopen();x.duels.sweepYinweiDuels();assert.equal(x.count('yinwei_duel_completions'),2);assert.equal(x.count('duel_test_hook_receipts'),2);x.duels.sweepYinweiDuels();assert.equal(x.count('duel_test_hook_receipts'),2);
});
test('late sweep completes a pre-expiry KO, while battle timeout alone cannot settle',async t=>{
 const x=await duelFixture(t),a=x.user(),b=x.user('截止好友');x.friends(a.account,b.account);const id=x.start(a.account,b.account);x.approach(a.account,b.account,id);
 for(let hit=0;hit<5;hit++){x.input(a.account,id,{attack:true});x.input(b.account,id);x.advance(20);x.duels.getYinweiDuels(a.account);x.advance(R.attackCooldownMs);}
 x.input(a.account,id,{attack:true});x.input(b.account,id);x.advance(R.battleMs+1);const done=x.duels.getYinweiDuels(a.account).yinweiDuels.history[0];assert.equal(done.status,'completed');assert.ok(done.endedAt<done.expiresAt);assert.equal(x.count('yinwei_duel_completions'),2);
 const next=x.start(a.account,b.account);x.advance(R.battleMs);const timed=x.duels.getYinweiDuels(a.account).yinweiDuels.history.find(d=>d.id===next);assert.equal(timed.status,'expired');assert.equal(timed.receipt,null);assert.equal(x.count('yinwei_duel_completions'),2);
});

test('same real pair alternates saved temple and underwater only after two-participant completion, independent of inviter and names',async t=>{
 const x=await duelFixture(t),a=x.user('随意同名'),b=x.user('随意同名'),c=x.user('另一真实好友');x.friends(a.account,b.account);x.friends(a.account,c.account);
 assert.deepEqual(yinweiDuelCatalog().arenas.allowed,['temple','underwater']);assert.equal(yinweiDuelCatalog().arenas.legacyFallback,'temple');assert.match(yinweiDuelCatalog().arenas.allocation,/local.*two-receipt.*unordered-pair/);
 const profiles=[a,b].map(v=>x.world.getProfile(v.account)),firstBody={action:'invite',target:b.account,requestId:x.id()},first=x.duels.yinweiDuelAction(a.account,firstBody).duel;
 assert.equal(first.arena,'temple');assert.equal(x.duels.getYinweiDuels(b.account).yinweiDuels.current.arena,'temple');
 x.action(b.account,{action:'accept',duelId:first.id});x.advance(R.countdownMs);const firstDone=x.knockout(a.account,b.account,first.id);assert.equal(firstDone.arena,'temple');
 const replay=x.duels.yinweiDuelAction(a.account,firstBody);assert.equal(replay.replayed,true);assert.equal(replay.duel.id,first.id);assert.equal(replay.duel.arena,'temple');
 const secondBody={action:'invite',target:a.account,requestId:x.id()},second=x.duels.yinweiDuelAction(b.account,secondBody).duel;assert.equal(second.arena,'underwater');
 x.reopen();assert.equal(x.duels.getYinweiDuels(a.account).yinweiDuels.current.arena,'underwater');assert.equal(x.openSecond().yinweiDuelAction(b.account,secondBody).duel.arena,'underwater');
 const accepted=x.action(a.account,{action:'accept',duelId:second.id}).duel;assert.equal(accepted.arena,'underwater');x.advance(R.countdownMs);const secondDone=x.knockout(b.account,a.account,second.id);assert.equal(secondDone.arena,'underwater');
 for(const who of [a,b]){const history=x.duels.getYinweiDuels(who.account).yinweiDuels.history;assert.equal(history.find(v=>v.id===first.id).arena,'temple');assert.equal(history.find(v=>v.id===second.id).arena,'underwater');assert.deepEqual(x.world.getProfile(who.account),profiles[who===a?0:1]);}
 assert.equal(x.count('yinwei_duel_completions'),4);assert.equal(x.count('duel_test_hook_receipts'),4);
 assert.equal(JSON.parse(x.db.prepare('SELECT data FROM yinwei_duels WHERE id=?').get(second.id).data).arena,'underwater');
 const third=x.action(a.account,{action:'invite',target:b.account}).duel;assert.equal(third.arena,'temple');x.action(a.account,{action:'cancel',duelId:third.id});
 assert.equal(x.action(a.account,{action:'invite',target:c.account}).duel.arena,'temple','another pair starts from its own history');
});

test('rejection, cancellation, both timeouts, disconnect, scope exit and a no-peer-input KO never advance arena allocation',async t=>{
 const x=await duelFixture(t),a=x.user(),b=x.user('场地终态好友');x.friends(a.account,b.account);
 for(const mode of ['reject','cancel','invite-timeout','battle-timeout','disconnect','scope']){
  const invited=x.action(a.account,{action:'invite',target:b.account}).duel;assert.equal(invited.arena,'temple',mode);
  if(mode==='reject')x.action(b.account,{action:'reject',duelId:invited.id});
  else if(mode==='cancel')x.action(a.account,{action:'cancel',duelId:invited.id});
  else if(mode==='invite-timeout')x.advance(R.inviteMs);
  else{ x.action(b.account,{action:'accept',duelId:invited.id});if(mode==='battle-timeout')x.advance(R.countdownMs+R.battleMs);if(mode==='disconnect')x.disconnect(b.account);if(mode==='scope')x.scene(b.account,'farm'); }
  const history=x.duels.getYinweiDuels(a.account).yinweiDuels.history;assert.equal(history.find(v=>v.id===invited.id).arena,'temple');assert.equal(x.count('yinwei_duel_completions'),0);
  x.scene(b.account);x.connect(b.account,b.cookie);
 }
 const id=x.start(a.account,b.account);let unqualified;
 for(let i=0;i<90;i++){x.input(a.account,id,{horizontal:1,attack:i>35});x.advance(100);const state=x.duels.getYinweiDuels(a.account);if(!state.yinweiDuels.current){unqualified=state.yinweiDuels.history.find(v=>v.id===id);break;}}
 assert.equal(unqualified.status,'completed');assert.equal(unqualified.missionEligible,false);assert.equal(unqualified.receipt,null);assert.equal(x.count('yinwei_duel_completions'),0);
 assert.equal(x.action(b.account,{action:'invite',target:a.account}).duel.arena,'temple');
});

test('legacy or malformed arena reads fall back temple without modifying saved JSON or reallocating from later history',async t=>{
 const x=await duelFixture(t),a=x.user(),b=x.user('旧场地好友');x.friends(a.account,b.account);
 const body={action:'invite',target:b.account,requestId:x.id()},invited=x.duels.yinweiDuelAction(a.account,body).duel,base=JSON.parse(x.db.prepare('SELECT data FROM yinwei_duels WHERE id=?').get(invited.id).data);
 for(const arena of [undefined,null,[],{},true,2,'classroom','underwater\n','__proto__']){
  const data={...base};if(arena===undefined)delete data.arena;else data.arena=arena;const saved=JSON.stringify(data);x.db.prepare('UPDATE yinwei_duels SET data=? WHERE id=?').run(saved,invited.id);
  for(const who of [a,b])assert.equal(x.duels.getYinweiDuels(who.account).yinweiDuels.current.arena,'temple');
  assert.equal(x.duels.yinweiDuelAction(a.account,body).duel.arena,'temple');assert.equal(x.db.prepare('SELECT data FROM yinwei_duels WHERE id=?').get(invited.id).data,saved);
  x.reopen();assert.equal(x.duels.getYinweiDuels(b.account).yinweiDuels.current.arena,'temple');assert.equal(x.db.prepare('SELECT data FROM yinwei_duels WHERE id=?').get(invited.id).data,saved);
 }
 const accepted=x.action(b.account,{action:'accept',duelId:invited.id}).duel;assert.equal(accepted.arena,'temple');assert.equal(JSON.parse(x.db.prepare('SELECT data FROM yinwei_duels WHERE id=?').get(invited.id).data).arena,'temple');
 x.advance(R.countdownMs);x.knockout(a.account,b.account,invited.id);const next=x.start(a.account,b.account),done=x.knockout(a.account,b.account,next);assert.equal(done.arena,'underwater');
 const old=JSON.parse(x.db.prepare('SELECT data FROM yinwei_duels WHERE id=?').get(next).data);delete old.arena;const saved=JSON.stringify(old);x.db.prepare('UPDATE yinwei_duels SET data=? WHERE id=?').run(saved,next);
 for(const who of [a,b])assert.equal(x.duels.getYinweiDuels(who.account).yinweiDuels.history.find(v=>v.id===next).arena,'temple');assert.equal(x.db.prepare('SELECT data FROM yinwei_duels WHERE id=?').get(next).data,saved);
 assert.equal(x.count('yinwei_duel_completions'),4);
});

test('clients cannot assign or change arena on any action or nested input, including matching nonce retries',async t=>{
 const x=await duelFixture(t),a=x.user(),b=x.user('篡改场地好友');x.friends(a.account,b.account);
 for(const arena of ['temple','underwater',{},null])denied(()=>x.action(a.account,{action:'invite',target:b.account,arena}),'DUEL_FIELDS');
 const body={action:'invite',target:b.account,requestId:x.id()},invited=x.duels.yinweiDuelAction(a.account,body).duel;
 denied(()=>x.duels.yinweiDuelAction(a.account,{...body,arena:'underwater'}),'DUEL_FIELDS');
 for(const [action,who] of [['accept',b],['reject',b],['cancel',a],['leave',a]])denied(()=>x.action(who.account,{action,duelId:invited.id,arena:'underwater'}),'DUEL_FIELDS');
 x.action(b.account,{action:'accept',duelId:invited.id});x.advance(R.countdownMs);
 const input={horizontal:0,jump:false,attack:false,skill:null};denied(()=>x.action(a.account,{action:'input',duelId:invited.id,sequence:1,input,arena:'underwater'}),'DUEL_FIELDS');denied(()=>x.action(a.account,{action:'input',duelId:invited.id,sequence:1,input:{...input,arena:'underwater'}}),'DUEL_FIELDS');
 assert.equal(x.duels.getYinweiDuels(a.account).yinweiDuels.current.arena,'temple');assert.equal(x.count('yinwei_duels'),1);assert.equal(x.count('yinwei_duel_completions'),0);
});
