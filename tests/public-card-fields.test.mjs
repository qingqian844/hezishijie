import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {GARAGE_RULES} from '../server/garage-catalog.mjs';
import {SPIRIT_RULES} from '../server/spirit-catalog.mjs';

const publicKeys=['account','boxAge','farm','followingSpirit','garage','home','kunta','kuntaAppearance','name','outfit','professions','progress','skin','team'].sort();
const ageRule='local-elapsed-hours-v1';
function fixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});
  const directory=mkdtempSync(join(root,'public-card-fields-')),filename=join(directory,'world.sqlite');
  let time=2000000000000,serial=7650000,store=createStore({filename,now:()=>time,accountNumber:()=>String(++serial)});
  const db=new DatabaseSync(filename);db.exec('PRAGMA foreign_keys=ON');
  const user=name=>store.createUser({name:name??'公开名片盒子',passwordHash:'scrypt$isolated-public-card-fields-not-login'}).account;
  const patch=(account,fn)=>{const profile=store.getProfile(account);fn(profile);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),account);};
  const read=(viewer,owner)=>store.getPublicPlayer(viewer,owner).user;
  const snapshot=()=>JSON.stringify(db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all().map(({name})=>[name,db.prepare('SELECT * FROM "'+name.replaceAll('"','""')+'" ORDER BY rowid').all()]));
  const createTeam=(account,name='真实名片堂')=>store.teamAction(account,{action:'create',name,announcement:'private-announcement-canary'}).team;
  const apply=(account,teamId)=>store.teamAction(account,{action:'apply',teamId}).request;
  const accept=(owner,requestId)=>store.teamAction(owner,{action:'respond',requestId,decision:'accept'});
  t.after(()=>{db.close();store.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {get store(){return store;},db,user,patch,read,snapshot,createTeam,apply,accept,advance:ms=>time+=ms,setTime:value=>time=value,
    reopen(){store.close();store=createStore({filename,now:()=>time,accountNumber:()=>String(++serial)});}};
}

test('public hall fields use current accepted membership and never a compatibility snapshot or application',t=>{
  const f=fixture(t),viewer=f.user('读者'),owner=f.user('堂主'),member=f.user('成员');
  const team=f.createTeam(owner),viewerTeam=f.createTeam(viewer,'读者自己的堂');
  f.patch(member,p=>{p.team={id:viewerTeam.id,name:'伪造快照',role:'owner'};});
  assert.equal(f.read(viewer,member).team,null);
  const request=f.apply(member,team.id);assert.equal(f.read(viewer,member).team,null);
  f.accept(owner,request.id);f.patch(member,p=>{p.team={id:viewerTeam.id,name:'仍然过时的快照'};});
  const before=f.snapshot();
  assert.deepEqual(f.read(viewer,owner).team,{id:team.id,name:'真实名片堂'});
  assert.deepEqual(f.read(viewer,member).team,{id:team.id,name:'真实名片堂'});
  assert.deepEqual(f.read(member,viewer).team,{id:viewerTeam.id,name:'读者自己的堂'});
  assert.deepEqual(Object.keys(f.read(viewer,member).team).sort(),['id','name']);
  assert.equal(f.snapshot(),before);
  f.store.teamAction(member,{action:'leave'});f.patch(member,p=>{p.team={id:team.id,name:team.name};});
  assert.equal(f.read(viewer,member).team,null);
  f.accept(owner,f.apply(member,team.id).id);f.store.teamAction(owner,{action:'kick',target:member});
  assert.equal(f.read(viewer,member).team,null);
  f.accept(owner,f.apply(member,team.id).id);f.store.teamAction(owner,{action:'buyDisbandToken'});f.store.teamAction(owner,{action:'disband',confirmed:true});
  f.patch(owner,p=>{p.team={id:team.id,name:team.name};});
  assert.equal(f.read(viewer,owner).team,null);assert.equal(f.read(viewer,member).team,null);
});

test('active team join revokes a lingering membership in an inactive hall and returns the current hall name',t=>{
  const f=fixture(t),viewer=f.user(),owner=f.user(),team=f.createTeam(owner);
  f.db.prepare('UPDATE teams SET name=?,name_key=? WHERE id=?').run('现在的堂名','现在的堂名',team.id);
  assert.deepEqual(f.read(viewer,owner).team,{id:team.id,name:'现在的堂名'});
  f.db.prepare('UPDATE teams SET active=0 WHERE id=?').run(team.id);
  assert.equal(f.db.prepare('SELECT team_id FROM team_members WHERE account=?').get(owner).team_id,team.id);
  const before=f.snapshot();assert.equal(f.read(viewer,owner).team,null);assert.equal(f.snapshot(),before);
});

test('box age counts complete elapsed server hours from account creation and ignores profile updates',t=>{
  const f=fixture(t),viewer=f.user('读者'),owner=f.user('较早注册');
  f.patch(owner,p=>{p.createdAt=0;p.boxAge={hours:99999};p.ageHours=99999;});
  assert.deepEqual(f.read(viewer,owner).boxAge,{hours:0,rule:ageRule});
  f.advance(3599999);assert.equal(f.read(viewer,owner).boxAge.hours,0);
  f.advance(1);assert.equal(f.read(viewer,owner).boxAge.hours,1);
  const recent=f.user('刚注册');assert.equal(f.read(viewer,recent).boxAge.hours,0);
  f.advance(2*3600000+12345);f.store.updateProfile(owner,{name:'刚修改的昵称'});
  const before=f.snapshot(),card=f.read(viewer,owner);assert.deepEqual(card.boxAge,{hours:3,rule:ageRule});
  assert.equal(f.read(viewer,recent).boxAge.hours,2);assert.equal(f.snapshot(),before);
  f.reopen();assert.deepEqual(f.read(viewer,owner).boxAge,card.boxAge);
  f.setTime(1999999999999);assert.equal(f.read(viewer,owner).boxAge.hours,0);
});

test('invalid recorded birth times or server clocks remain unknown rather than manufacturing age',t=>{
  const f=fixture(t),viewer=f.user(),owner=f.user();
  f.db.prepare('UPDATE users SET created_at=-1 WHERE account=?').run(owner);
  assert.deepEqual(f.read(viewer,owner).boxAge,{hours:null,rule:ageRule});
  f.db.prepare('UPDATE users SET created_at=2000000000000 WHERE account=?').run(owner);
  for(const clock of [NaN,Infinity,-1,1.5,'2000000000000']){
    f.setTime(clock);const before=f.snapshot();assert.equal(f.read(viewer,owner).boxAge.hours,null);assert.equal(f.snapshot(),before);
  }
});

test('an uninitialized garage uses its canonical initial level while home and spirit-room growth remain unknown',t=>{
  const f=fixture(t),viewer=f.user(),owner=f.user();
  f.patch(owner,p=>{p.home={level:88};p.homeLevel=88;p.garage={level:77,xp:99999};p.garageLevel=77;p.spiritRoom={level:66};});
  f.store.setSave(owner,'yinwei',{home:{level:88},garage:{level:77},spiritRoom:{level:66}});
  const before=f.snapshot(),card=f.read(viewer,owner);
  assert.deepEqual(card.garage,{level:1,xp:0,growthRules:GARAGE_RULES.provenance});
  assert.equal(card.home,null);assert.equal(card.followingSpirit,null);assert.equal(card.spiritRoom,undefined);
  assert.equal(f.db.prepare('SELECT count(*) AS count FROM garage_state WHERE account=?').get(owner).count,0);
  assert.deepEqual(f.store.getGarage(owner).garage.level,card.garage.level);assert.equal(f.snapshot(),before);
});

test('garage level reflects real completed server production while mature timers and expired races stay untouched on card GET',t=>{
  const f=fixture(t),viewer=f.user(),owner=f.user();f.store.garageAction(owner,{action:'claimStarter'});f.store.garageAction(owner,{action:'installToolbox'});
  for(let i=0;i<99;i++){f.advance(GARAGE_RULES.equipmentMs);f.store.garageAction(owner,{action:'collectEnergy'});}
  assert.deepEqual(f.read(viewer,owner).garage,{level:1,xp:99,growthRules:GARAGE_RULES.provenance});
  f.advance(GARAGE_RULES.equipmentMs);const beforeMature=f.snapshot();assert.equal(f.read(viewer,owner).garage.xp,99);assert.equal(f.snapshot(),beforeMature);
  const result=f.store.garageAction(owner,{action:'collectEnergy'});assert.equal(result.garage.level,2);
  assert.deepEqual(f.read(viewer,owner).garage,{level:2,xp:100,growthRules:GARAGE_RULES.provenance});
  const instanceId=result.garage.cars[0].instanceId;f.store.garageAction(owner,{action:'startRace',instanceId,mode:'solo'});f.advance(GARAGE_RULES.raceExpiryMs);
  const beforeExpiry=f.snapshot(),card=f.read(viewer,owner);assert.equal(card.garage.level,2);assert.equal(f.snapshot(),beforeExpiry);
  assert.equal(JSON.parse(f.db.prepare('SELECT data FROM garage_state WHERE account=?').get(owner).data).race.status,'active');
  f.reopen();assert.deepEqual(f.read(viewer,owner).garage,card.garage);
});

test('invalid persisted garage XP is unknown and private garage objects never enter the public allowlist',t=>{
  const f=fixture(t),viewer=f.user(),owner=f.user();f.store.garageAction(owner,{action:'claimStarter'});
  const row=JSON.parse(f.db.prepare('SELECT data FROM garage_state WHERE account=?').get(owner).data);
  for(const xp of [-1,1.5,'100',null,{},[],Number.MAX_SAFE_INTEGER+1]){
    f.db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify({...row,xp}),owner);
    const before=f.snapshot();assert.deepEqual(f.read(viewer,owner).garage,{level:null,xp:null,growthRules:GARAGE_RULES.provenance});assert.equal(f.snapshot(),before);
  }
  f.db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify({...row,xp:100,level:999,password:'private-garage-canary',cars:[{level:999}],training:{privateCanary:1}}),owner);
  const card=f.read(viewer,owner);assert.deepEqual(Object.keys(card).sort(),publicKeys);assert.deepEqual(Object.keys(card.boxAge).sort(),['hours','rule']);
  assert.deepEqual(Object.keys(card.garage).sort(),['growthRules','level','xp']);assert.equal(card.garage.level,2);
  const text=JSON.stringify(card);for(const field of ['created_at','updated_at','createdAt','updatedAt','password_hash','password','session','token','inventory','position','revision','announcement','joinedAt','owner','cars','equipment','training','race','privateCanary'])assert.ok(!text.includes('"'+field+'"'),field);
  assert.ok(!text.includes('private-garage-canary'));assert.ok(!text.includes('private-announcement-canary'));
});

test('following spirit level belongs to the exact carried instance and never supplies a spirit-room or home level',t=>{
  const f=fixture(t),viewer=f.user(),owner=f.user(),egg=f.store.chooseStarterEgg(owner,'dropBaby').egg;
  f.advance(SPIRIT_RULES.hatchMs);const spirit=f.store.spiritAction(owner,{action:'hatch',eggId:egg.eggId}).hatched;
  f.store.spiritAction(owner,{action:'follow',instanceId:spirit.instanceId});
  f.patch(owner,p=>{p.inventory.spirits[0].level=7;p.spiritRoom={level:42};p.homeLevel=42;});
  const before=f.snapshot(),card=f.read(viewer,owner);assert.equal(card.followingSpirit.instanceId,spirit.instanceId);assert.equal(card.followingSpirit.level,7);
  assert.equal(card.home,null);assert.equal(card.spiritRoom,undefined);assert.equal(f.snapshot(),before);
});

test('both block directions revoke all new card fields without granting hall, farm or garage visit access',t=>{
  const f=fixture(t),viewer=f.user(),owner=f.user();f.createTeam(owner);
  assert.ok(f.read(viewer,owner).team);assert.throws(()=>f.store.getGarage(viewer,owner),{code:'VISIT_FORBIDDEN'});
  for(const [actor,target] of [[viewer,owner],[owner,viewer]]){
    f.store.blockFriend(actor,target);const before=f.snapshot();
    assert.throws(()=>f.read(viewer,owner),{code:'PLAYER_UNAVAILABLE'});assert.throws(()=>f.read(owner,viewer),{code:'PLAYER_UNAVAILABLE'});
    assert.ok(f.read(owner,owner).team);assert.equal(f.snapshot(),before);f.store.unblockFriend(actor,target);
  }
  assert.throws(()=>f.read(viewer,'9999999'),{code:'ACCOUNT_NOT_FOUND'});assert.throws(()=>f.read(viewer,'invalid'),{code:'INVALID_ACCOUNT'});
});

test('actual Cookie public GET returns only the additive projection, stays read-only and rejects unauthenticated or POST access',async t=>{
  const f=fixture(t),viewer=f.user('接口读者'),owner=f.user('接口主人'),team=f.createTeam(owner);f.advance(3600000);
  const cookie='box_session='+f.store.createSession(viewer).token,api=createApi({store:f.store,rateLimits:false});
  const server=http.createServer((req,res)=>api(req,res).then(handled=>{if(!handled){res.writeHead(404);res.end();}}));
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(done=>server.close(done)));
  const origin='http://127.0.0.1:'+server.address().port,url=origin+'/api/players/'+owner+'/public';
  const before=f.snapshot();assert.equal((await fetch(url)).status,401);
  const response=await fetch(url,{headers:{Cookie:cookie}}),body=await response.json();assert.equal(response.status,200);assert.deepEqual(Object.keys(body),['user']);
  assert.deepEqual(Object.keys(body.user).sort(),publicKeys);assert.deepEqual(body.user.team,{id:team.id,name:team.name});assert.deepEqual(body.user.boxAge,{hours:1,rule:ageRule});
  assert.deepEqual(body.user.garage,{level:1,xp:0,growthRules:GARAGE_RULES.provenance});assert.equal(body.user.home,null);
  assert.equal((await fetch(url,{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:'{}'})).status,405);
  assert.equal(f.snapshot(),before);
  f.store.blockFriend(owner,viewer);const blockedBefore=f.snapshot();assert.equal((await fetch(url,{headers:{Cookie:cookie}})).status,403);assert.equal(f.snapshot(),blockedBefore);
});

test('a first-task LV2 garage displays the same level on the public card without exposing receipt details',t=>{
 const f=fixture(t),viewer=f.user(),owner=f.user();
 for(const action of ['claimStarter','installToolbox'])f.store.garageAction(owner,{action});
 f.advance(GARAGE_RULES.equipmentMs);
 f.store.garageAction(owner,{action:'collectEnergy'});
 const {garage}=f.store.garageAction(owner,{action:'claimTask',taskId:'garage-first-output'});
 const before=f.snapshot();
 assert.deepEqual(f.read(viewer,owner).garage,{level:2,xp:garage.xp,growthRules:GARAGE_RULES.provenance});
 assert.deepEqual(f.snapshot(),before);
});

test('backpack reads authenticated levels, play time and the actual parked car without opening or settling either scene',t=>{
  const f=fixture(t),a=f.user(),b=f.user();
  const fresh=f.snapshot(),read=()=>f.store.getBackpack(a).book;
  assert.deepEqual(read().citizen,{level:1,xp:0,needed:100,honor:0});
  assert.equal(read().garageLevel,0);assert.equal(read().farmLevel,0);
  assert.equal(read().vehicle,null);assert.equal(read().oath,null);
  assert.equal(f.snapshot(),fresh);
  const team=f.createTeam(a);
  f.patch(a,p=>{p.team={id:333,name:'过期'};p.yardExperience=320;p.citizen={level:77,xp:421,honor:92,title:'假的'};});
  f.store.getFarm(a);
  f.store.garageAction(a,{action:'claimStarter'});
  f.store.garageAction(a,{action:'installToolbox'});
  f.db.prepare("UPDATE garage_state SET data=json_set(data,'$.xp',105,'$.cars[0].paintId','ocean','$.cars[0].image','invalid') WHERE account=?").run(a);
  f.db.prepare("UPDATE farms SET data=json_set(data,'$.xp',120) WHERE account=?").run(a);
  f.store.recordOnlinePresence(a);
  f.db.prepare('UPDATE online_gift_days SET online_ms=? WHERE account=?').run(11*3600000+1000,a);
  f.advance(5*24*3600000);
  const before=f.snapshot(),book=read();
  assert.deepEqual(book.age,{level:1,remainingHours:8,rule:'local-play-hours-v1'});
  assert.deepEqual(book.citizen,{level:3,xp:21,needed:400,honor:92});
  assert.deepEqual(book.team,{id:team.id,name:team.name});
  assert.equal(book.homeLevel,3);assert.equal(book.farmLevel,f.read(b,a).farm.level);assert.equal(book.garageLevel,2);
  assert.equal(book.vehicle.name,'苹果车');assert.match(book.vehicle.image,/apple-car/);
  assert.equal(book.vehicle.paintId,'ocean');
  assert.equal(f.read(b,a).progress.title,null);
  assert.equal(f.read(b,a).progress.levelStartXp,400);
  assert.equal(book.oath,null);assert.equal(f.snapshot(),before);
  f.patch(a,p=>{p.citizen={xp:80000};});
  assert.equal(read().citizen.needed,null);
  f.patch(a,p=>{p.oath={groupId:'4'.repeat(36),title:'假称号',equipped:true};});
  assert.equal(read().oath,null);assert.equal(f.store.wornTitle(f.store.getProfile(a)),null);
  assert.throws(()=>f.store.setBackpackTitle(a,{groupId:'4'.repeat(36),equipped:true}),{code:'TITLE_UNAVAILABLE'});
});
