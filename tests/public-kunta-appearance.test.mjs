import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {defaultMissionAvatar} from '../server/yinwei-mission-catalog.mjs';
import {projectYinweiAppearance} from '../server/yinwei-public-appearance.mjs';

const keys=Object.keys(defaultMissionAvatar()).sort();
const row=avatar=>({data:JSON.stringify({avatar})});
const json=value=>JSON.parse(JSON.stringify(value));
function fixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});
  const directory=mkdtempSync(join(root,'public-kunta-')),filename=join(directory,'world.sqlite');
  let serial=7300000,time=2000000000000,store=createStore({filename,now:()=>time,accountNumber:()=>String(++serial)});
  const inspect=fn=>{const db=new DatabaseSync(filename);try{return fn(db);}finally{db.close();}};
  const snapshot=()=>inspect(db=>JSON.stringify(['users','saves','yinwei_mission_state','yinwei_mission_duel_receipts','claims','spirit_state'].map(table=>[table,db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()])));
  const user=name=>store.createUser({name,passwordHash:'scrypt$isolated-public-kunta-not-login'}).account;
  const mission=(account,avatar)=>{
    store.savePosition(account,{scene:'midao',server:1,x:512,y:400,direction:5});
    store.yinweiMissionAction(account,{action:'appearance',avatar});
  };
  t.after(()=>{store.close();assert.ok(resolve(directory).startsWith(root+sep));rmSync(directory,{recursive:true,force:true});});
  return {get store(){return store;},inspect,snapshot,user,mission,advance:ms=>time+=ms,
    reopen(){store.close();store=createStore({filename,now:()=>time,accountNumber:()=>String(++serial)});}};
}

test('public reads of an uncreated Kunta stay null and never create a save, mission row or profile revision',t=>{
  const x=fixture(t),viewer=x.user('读取者'),owner=x.user('空形象');
  const before=x.snapshot();
  for(let i=0;i<3;i++){
    const card=x.store.getPublicPlayer(viewer,owner).user;
    assert.equal(card.kunta,null);assert.equal(card.kuntaAppearance,null);assert.equal(card.followingSpirit,null);
  }
  assert.equal(x.snapshot(),before);
});

test('only the target saved cosmetics are projected; newer mission progress cannot override the ordinary avatar',t=>{
  const x=fixture(t),viewer=x.user('读取者'),owner=x.user('形象甲'),other=x.user('形象乙');
  const mission={...defaultMissionAvatar(),eye:2,boxColor:'#123456'},ordinary={...defaultMissionAvatar(),hair:7,eye:4,deco:5,boxColor:'#A1B2C3'};
  x.mission(owner,mission);
  x.store.setSave(owner,'yinwei',{avatar:ordinary,level:999,hp:99999,hpMax:99999,strength:99999,agility:99999,wins:999,
    equip:[{id:'untrusted-item',uid:'private-uid',atk:999}],loadout:{weapon:{atk:999}},trainingPoints:99999,diamond:99999,privateCanary:'not-public'});
  x.store.setSave(other,'yinwei',{avatar:{...defaultMissionAvatar(),eye:5,boxColor:'#abcdef'}});
  x.advance(100);x.store.yinweiMissionAction(owner,{action:'guard',missionId:1});
  const before=x.snapshot(),card=x.store.getPublicPlayer(viewer,owner).user;
  assert.deepEqual(card.kuntaAppearance,{...ordinary,boxColor:'#a1b2c3'});assert.deepEqual(Object.keys(card.kuntaAppearance).sort(),keys);
  assert.equal(card.kunta,null);assert.equal(card.kuntaAppearance.strength,undefined);assert.equal(card.kuntaAppearance.equip,undefined);
  assert.equal(card.kuntaAppearance.hp,undefined);assert.equal(card.kuntaAppearance.level,undefined);
  const text=JSON.stringify(card);for(const secret of ['not-public','private-uid','trainingPoints','diamond','loadout','99999'])assert.ok(!text.includes(secret));
  assert.equal(x.snapshot(),before);assert.equal(x.store.getPublicPlayer(viewer,other).user.kuntaAppearance.eye,5);
  x.reopen();assert.deepEqual(x.store.getPublicPlayer(viewer,owner).user.kuntaAppearance,card.kuntaAppearance);
});

test('invalid ordinary fields fall back per field to this target mission appearance and never import another slot',t=>{
  const x=fixture(t),viewer=x.user('读取者'),owner=x.user('保存者');
  const mission={...defaultMissionAvatar(),hair:3,brow:4,eye:2,mouth:4,blush:3,deco:5,skinColor:'#112233',boxColor:'#456789'};
  x.mission(owner,mission);
  // Old mood notes may remain in saves, but active writes use the shared wall.
  const unrelated={avatar:{...defaultMissionAvatar(),boxColor:'#fedcba'}};
  assert.throws(()=>x.store.setSave(owner,'moodnote',unrelated),{code:'MOOD_BREAD_SHARED'});
  x.inspect(db=>db.prepare("INSERT INTO saves VALUES(?,'moodnote',?,?)").run(owner,JSON.stringify(unrelated),2000000000000));
  x.store.setSave(owner,'yinwei',{avatar:{hair:29,brow:'4',eye:5,mouth:1.5,blush:null,deco:-1,hairColor:'#abcdef\n',skinColor:'red',boxColor:'#AABBCC',blushColor:['#112233'],remoteAvatar:{eye:4}}});
  const before=x.snapshot(),card=x.store.getPublicPlayer(viewer,owner).user;
  assert.deepEqual(card.kuntaAppearance,{...mission,eye:5,boxColor:'#aabbcc'});assert.equal(x.snapshot(),before);
  x.store.setSave(owner,'yinwei',{avatar:null});assert.deepEqual(x.store.getPublicPlayer(viewer,owner).user.kuntaAppearance,mission);
});

test('missing, malformed and all-invalid visual records stay null rather than manufacturing a default avatar',()=>{
  for(const value of [null,undefined,{data:'bad-json'},{data:'null'},{data:'[]'},{data:'17'},row(null),row([]),row({}),row({level:7,hp:46}),
    row({hair:29,brow:6,eye:11,mouth:14,blush:9,deco:8,hairColor:'red',skinColor:'url(bad)',boxColor:'#abcdef\r',blushColor:'#ff000000'})]){
    assert.equal(projectYinweiAppearance(value,null),null);assert.equal(projectYinweiAppearance(null,value),null);
  }
  assert.deepEqual(projectYinweiAppearance(row({eye:3}),null),{...defaultMissionAvatar(),eye:3},'saved partial cosmetics use the established visual defaults only for missing fields');
});

test('both existing public-card block directions revoke the appearance without mutating saved cosmetics',t=>{
  const x=fixture(t),viewer=x.user('读取者'),owner=x.user('保存者');x.store.setSave(owner,'yinwei',{avatar:defaultMissionAvatar()});
  assert.ok(x.store.getPublicPlayer(viewer,owner).user.kuntaAppearance);
  for(const [actor,target] of [[viewer,owner],[owner,viewer]]){
    x.store.blockFriend(actor,target);const before=x.snapshot();
    assert.throws(()=>x.store.getPublicPlayer(viewer,owner),{code:'PLAYER_UNAVAILABLE'});
    assert.throws(()=>x.store.getPublicPlayer(owner,viewer),{code:'PLAYER_UNAVAILABLE'});
    assert.equal(x.snapshot(),before);assert.ok(x.store.getPublicPlayer(owner,owner).user.kuntaAppearance);
    x.store.unblockFriend(actor,target);
  }
  assert.throws(()=>x.store.getPublicPlayer(viewer,'9999999'),{code:'ACCOUNT_NOT_FOUND'});
});

test('actual Cookie public endpoint exposes ten cosmetics without private state, side effects or unauthenticated access',async t=>{
  const x=fixture(t),viewer=x.user('接口读取者'),owner=x.user('接口形象');
  const avatar={...defaultMissionAvatar(),hair:4,eye:5,boxColor:'#00aabb'};x.store.setSave(owner,'yinwei',{avatar,privateCanary:'secret-save',hp:99999});
  const cookie='box_session='+x.store.createSession(viewer).token,api=createApi({store:x.store,rateLimits:false});
  const server=http.createServer((req,res)=>api(req,res).then(handled=>{if(!handled){res.writeHead(404);res.end();}}));server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>new Promise(done=>server.close(done)));
  const url='http://127.0.0.1:'+server.address().port+'/api/players/'+owner+'/public';
  assert.equal((await fetch(url)).status,401);
  const before=x.snapshot(),response=await fetch(url,{headers:{Cookie:cookie}}),body=await response.json();
  assert.equal(response.status,200);assert.deepEqual(body.user.kuntaAppearance,avatar);assert.equal(body.user.kunta,null);
  assert.deepEqual(Object.keys(body.user.kuntaAppearance).sort(),keys);assert.equal(body.profile,undefined);
  assert.equal(body.user.inventory,undefined);assert.equal(body.user.coins,undefined);assert.ok(!JSON.stringify(body).includes('secret-save'));
  assert.equal(x.snapshot(),before);assert.deepEqual(json(x.store.getProfile(viewer)).name,'接口读取者');
});
