import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {SPIRIT_RULES as R} from '../server/spirit-catalog.mjs';

const keys=['instanceId','id','name','element','level','xp','experienceToNextLevel','evolutionStage','temperament','stars','catalogueNumber','height','weight','hobby','description','hp','maxHp','mp','maxMp','attack','defense','speed','skills'].sort();
function fixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const dir=mkdtempSync(join(root,'public-spirit-')),filename=join(dir,'world.sqlite');
  let time=2000000000000,number=7780000,store=createStore({filename,now:()=>time,accountNumber:()=>String(++number)});
  const db=new DatabaseSync(filename,{timeout:5000});db.exec('PRAGMA foreign_keys=ON');
  const user=name=>store.createUser({name:name??'精灵名片',passwordHash:'scrypt$isolated-public-spirit-fixture-not-login'}).account;
  function patch(a,fn){const p=store.getProfile(a);fn(p);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a);}
  function hatch(a,id='dropBaby',starter=true){const egg=starter?store.chooseStarterEgg(a,id).egg:store.spiritAction(a,{action:'buyEgg',id}).egg;time+=R.hatchMs;return store.spiritAction(a,{action:'hatch',eggId:egg.eggId}).hatched;}
  function follow(a,row){store.spiritAction(a,{action:'follow',instanceId:row.instanceId});}
  const snapshot=()=>JSON.stringify(['users','spirit_state','claims'].map(table=>[table,db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]));
  const read=(viewer,owner)=>store.getPublicPlayer(viewer,owner).user.followingSpirit;
  function reopen(){store.close();store=createStore({filename,now:()=>time,accountNumber:()=>String(++number)});}
  t.after(()=>{db.close();store.close();const target=resolve(dir);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {get store(){return store;},db,user,patch,hatch,follow,read,snapshot,reopen,advance:ms=>time+=ms};
}

test('a real hatched and followed individual exposes persisted stats and only public fields',t=>{
  const f=fixture(t),viewer=f.user('读者'),owner=f.user('精灵主人'),row=f.hatch(owner);f.follow(owner,row);
  const p=f.store.getProfile(owner),owned=p.inventory.spirits[0],before=f.snapshot(),card=f.read(viewer,owner);
  assert.deepEqual(Object.keys(card).sort(),keys);assert.equal(card.instanceId,owned.instanceId);assert.equal(card.id,owned.id);assert.equal(card.name,owned.name);assert.equal(card.element,owned.element);
  for(const k of ['level','xp','experienceToNextLevel','hp','mp'])assert.equal(card[k],owned[k]);
  for(const k of ['maxHp','maxMp','attack','defense','speed'])assert.equal(card[k],owned.stats[k]);
  assert.equal(card.evolutionStage,owned.evolution);assert.deepEqual(card.skills,owned.skills.map(({id,name,mp})=>({id,name,mp})));
  for(const k of ['temperament','stars','catalogueNumber','height','weight','description'])assert.equal(card[k],null);
  assert.equal(f.snapshot(),before);assert.equal(f.store.getProfile(owner).revision,p.revision);
});

test('two owned spirits of the same species never substitute the unfollowed duplicate',t=>{
  const f=fixture(t),a=f.user(),b=f.user(),first=f.hatch(b),second=f.hatch(b,'dropBaby',false);f.follow(b,second);
  f.patch(b,p=>{p.inventory.spirits[0].hp=7;p.inventory.spirits[1].hp=83;});
  const card=f.read(a,b);assert.equal(card.instanceId,second.instanceId);assert.notEqual(card.instanceId,first.instanceId);assert.equal(card.hp,83);
  f.store.spiritAction(b,{action:'store',instanceId:first.instanceId});assert.equal(f.read(a,b).instanceId,second.instanceId);
});

test('viewer and target accounts keep their own followed individuals isolated',t=>{
  const f=fixture(t),a=f.user(),b=f.user(),ar=f.hatch(a,'seedBaby'),br=f.hatch(b,'numbMonkey');f.follow(a,ar);f.follow(b,br);
  assert.equal(f.read(a,b).instanceId,br.instanceId);assert.equal(f.read(b,a).instanceId,ar.instanceId);assert.equal(f.read(a,a).instanceId,ar.instanceId);
  const before=f.snapshot();assert.throws(()=>f.store.spiritAction(a,{action:'follow',instanceId:br.instanceId}),{code:'SPIRIT_NOT_OWNED'});assert.equal(f.snapshot(),before);
  f.patch(a,p=>{p.spirit='numbMonkey';p.spiritInstance=br.instanceId;});assert.equal(f.read(b,a),null);assert.equal(f.read(a,b).instanceId,br.instanceId);
});

test('no following spirit and unfollowed carried inventory both return null',t=>{
  const f=fixture(t),a=f.user(),b=f.user();assert.equal(f.read(a,b),null);f.hatch(b);assert.equal(f.read(a,b),null);
});

test('legacy species-only starters remain null without migrating or changing the profile',t=>{
  const f=fixture(t),a=f.user(),b=f.user();f.store.chooseStarterSpirit(b,'dropBaby');const before=f.snapshot();
  assert.equal(f.read(a,b),null);assert.equal(f.read(a,b),null);assert.equal(f.snapshot(),before);assert.equal(f.store.getProfile(b).spiritInstance,undefined);
});

test('only an exact supported species and a unique owned bag instance can be followed publicly',t=>{
  const f=fixture(t),a=f.user(),b=f.user(),row=f.hatch(b);f.follow(b,row);const original=f.store.getProfile(b);
  const cases=[p=>{p.spiritInstance='not-owned';},p=>{p.spirit='seedBaby';},p=>{p.spiritInstance=null;},p=>{p.inventory.spirits[0].location='storage';},p=>{p.inventory.spirits[0].location='released';},p=>{delete p.inventory.spirits[0].location;},p=>{p.inventory.spirits.push({...p.inventory.spirits[0]});},p=>{p.inventory.spirits.push({...p.inventory.spirits[0],id:'seedBaby'});},p=>{p.spirit='unknownSpecies';p.inventory.spirits[0].id='unknownSpecies';}];
  for(const change of cases){f.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(original),b);f.patch(b,change);const before=f.snapshot();assert.equal(f.read(a,b),null);assert.equal(f.snapshot(),before);}
});

test('missing individual attributes stay null rather than being derived from species or XP',t=>{
  const f=fixture(t),a=f.user(),b=f.user(),row=f.hatch(b,'numbMonkey');f.follow(b,row);
  f.patch(b,p=>{p.inventory.spirits=[{id:row.id,instanceId:row.instanceId,location:'bag'}];});
  const before=f.snapshot(),card=f.read(a,b);assert.equal(card.id,row.id);assert.equal(card.name,'火精灵');assert.equal(card.element,'fire');assert.deepEqual(card.skills,[]);
  for(const k of keys.filter(k=>!['id','instanceId','name','element','skills'].includes(k)))assert.equal(card[k],null,k);
  assert.equal(f.snapshot(),before);
});

test('public numeric attributes are the actual individual record, not a species growth calculation',t=>{
  const f=fixture(t),a=f.user(),b=f.user(),row=f.hatch(b);f.follow(b,row);
  f.patch(b,p=>Object.assign(p.inventory.spirits[0],{level:7,xp:321,experienceToNextLevel:79,evolution:1,hp:83,mp:17,stats:{maxHp:197,maxMp:109,attack:27,defense:24,speed:18},temperament:'谨慎',stars:3,catalogueNumber:81,height:72.5,weight:12.3,hobby:'旅行',description:'这是一只已有记录的精灵。'}));
  assert.deepEqual(f.read(a,b),{instanceId:row.instanceId,id:row.id,name:'水滴宝宝',element:'water',level:7,xp:321,experienceToNextLevel:79,evolutionStage:1,temperament:'谨慎',stars:3,catalogueNumber:81,height:72.5,weight:12.3,hobby:'旅行',description:'这是一只已有记录的精灵。',hp:83,maxHp:197,mp:17,maxMp:109,attack:27,defense:24,speed:18,skills:[{id:'element',name:'水滴冲击',mp:12},{id:'heal',name:'生命恢复',mp:15}]});
});

test('invalid or structured parameters are omitted as null and skill effects never leave the allowlist',t=>{
  const f=fixture(t),a=f.user(),b=f.user(),row=f.hatch(b,'numbMonkey');f.follow(b,row);
  f.patch(b,p=>Object.assign(p.inventory.spirits[0],{level:0,xp:-1,experienceToNextLevel:'99',evolution:-1,hp:999,mp:-1,stats:{maxHp:80,maxMp:'100',attack:-1,defense:1.5,speed:9007199254740992},temperament:{password:'private'},stars:-1,catalogueNumber:'secret',height:-2,weight:'12',hobby:{coins:3000},description:'bad\u0000text',skills:[{id:'heal',name:'生命恢复',mp:0,type:'private-effect',inventory:[12113],description:'private'},{id:'bad',name:'bad',mp:-1},{id:{password:123},name:'bad',mp:0},null]}));
  const card=f.read(a,b);assert.deepEqual(card.skills,[{id:'heal',name:'生命恢复',mp:0}]);assert.equal(card.maxHp,80);
  for(const k of keys.filter(k=>!['id','instanceId','name','element','skills','maxHp'].includes(k)))assert.equal(card[k],null,k);
});

test('private inventory, money, egg, training and combat records cannot leak through the public instance',t=>{
  const f=fixture(t),a=f.user(),b=f.user(),row=f.hatch(b);f.follow(b,row);
  f.patch(b,p=>{const r=p.inventory.spirits[0];Object.assign(r,{coins:98765,bankCoins:12345,password:'secret',training:[{secret:1}],fight:{reward:999},inventory:['private-item'],bornAt:999,owner:b});r.skills[0].secret='private';p.inventory.items.push(['private-item','private']);});
  const before=f.snapshot(),text=JSON.stringify(f.store.getPublicPlayer(a,b));for(const key of ['coins','bankCoins','password','inventory','training','fight','bornAt','owner','secret','profile','revision','location'])assert.ok(!text.includes('"'+key+'"'),key);
  const card=f.read(a,b);card.hp=0;card.skills[0].mp=999;assert.equal(f.snapshot(),before);assert.equal(f.read(a,b).skills[0].mp,12);
});

test('storing or releasing the current spirit revokes its public card without exposing another one',t=>{
  const f=fixture(t),a=f.user(),b=f.user(),row=f.hatch(b),other=f.hatch(b,'seedBaby',false);f.follow(b,row);
  f.store.spiritAction(b,{action:'store',instanceId:row.instanceId});assert.equal(f.read(a,b),null);
  f.store.spiritAction(b,{action:'carry',instanceId:row.instanceId});f.follow(b,row);f.store.spiritAction(b,{action:'release',instanceId:row.instanceId});assert.equal(f.read(a,b),null);
  f.follow(b,other);assert.equal(f.read(a,b).instanceId,other.instanceId);f.follow(b,other);assert.equal(f.read(a,b),null);
});

test('current instance attributes refresh only after real training and survive reopening',t=>{
  const f=fixture(t),a=f.user(),b=f.user(),row=f.hatch(b);f.follow(b,row);assert.equal(f.read(a,b).xp,0);
  f.store.spiritAction(b,{action:'train',instanceId:row.instanceId});f.advance(R.trainMs);const before=f.snapshot();assert.equal(f.read(a,b).xp,0);assert.equal(f.snapshot(),before);
  f.store.spiritAction(b,{action:'finishTraining',instanceId:row.instanceId});assert.equal(f.read(a,b).xp,R.trainXp);const card=f.read(a,b);f.reopen();assert.deepEqual(f.read(a,b),card);
});

test('blocked or nonexistent accounts retain the existing public-card access restrictions',t=>{
  const f=fixture(t),a=f.user(),b=f.user(),row=f.hatch(b);f.follow(b,row);f.store.blockFriend(a,b);
  assert.throws(()=>f.read(a,b),{code:'PLAYER_UNAVAILABLE'});assert.throws(()=>f.read(b,a),{code:'PLAYER_UNAVAILABLE'});assert.throws(()=>f.read(a,'9999999'),{code:'ACCOUNT_NOT_FOUND'});assert.throws(()=>f.read(a,'invalid'),{code:'INVALID_ACCOUNT'});
  assert.equal(f.read(b,b).instanceId,row.instanceId);
});

test('authenticated HTTP returns only the target following instance and refuses forged profile edits',async t=>{
  const f=fixture(t),a=f.user(),b=f.user(),row=f.hatch(b);f.follow(b,row);const token=f.store.createSession(a).token;
  const api=createApi({store:f.store,rateLimits:false}),server=createServer((req,res)=>api(req,res).then(ok=>{if(!ok){res.writeHead(404);res.end();}}));server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port,cookie='box_session='+token;
  t.after(()=>new Promise(done=>server.close(done)));
  const path='/api/players/'+b+'/public',before=f.snapshot(),res=await fetch(origin+path,{headers:{Cookie:cookie}}),body=await res.json();assert.equal(res.status,200);assert.equal(body.user.followingSpirit.instanceId,row.instanceId);assert.equal(body.profile,undefined);assert.equal(body.user.inventory,undefined);assert.equal(f.snapshot(),before);
  assert.equal((await fetch(origin+path)).status,401);assert.equal((await fetch(origin+path,{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:'{}'})).status,405);
  for(const patch of [{spiritInstance:row.instanceId},{followingSpirit:body.user.followingSpirit},{inventory:{spirits:[row]}}]){
    const rejected=await fetch(origin+'/api/profile',{method:'PATCH',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(patch)});assert.equal(rejected.status,400);
  }
  assert.equal(f.read(a,a),null);assert.equal(f.read(a,b).instanceId,row.instanceId);
});

test('E1 23:13 evolved monkey card follows its specific instance and does not copy another owner or stars',t=>{
  const f=fixture(t),a=f.user('小溪'),b=f.user('小山'),row=f.hatch(b,'numbMonkey');
  f.follow(b,row);
  assert.equal(f.read(a,b).name,'火精灵');
  f.patch(b,p=>{p.inventory.spirits[0].xp=8400;p.coins=500;});
  f.store.spiritAction(b,{action:'evolve',instanceId:row.instanceId});
  f.reopen();const before=f.snapshot(),card=f.read(a,b);
  assert.deepEqual([card.id,card.instanceId,card.name,card.level,card.height,card.weight,card.hobby,card.stars],
    ['numbMonkey',row.instanceId,'酷酷猴',21,80,18,'发呆',null]);
  assert.match(card.description,/耍酷/);
  assert.equal(f.snapshot(),before);
});
