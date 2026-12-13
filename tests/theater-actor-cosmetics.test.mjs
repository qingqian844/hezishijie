import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createSharedTheaterStore} from '../server/theater-shared-store.mjs';
import {defaultProfile} from '../server/store.mjs';
import {ApiError} from '../server/auth.mjs';

// Each case owns an in-memory database, synthetic accounts and a fixed clock.
function fixture(t){
  const db=new DatabaseSync(':memory:');
  db.exec("PRAGMA foreign_keys=ON;CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL CHECK(json_valid(profile))) STRICT;CREATE TABLE trusted_visits(actor TEXT NOT NULL,owner TEXT NOT NULL,PRIMARY KEY(actor,owner)) STRICT");
  t.after(()=>db.close());
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  let serial=6900000;
  const reads=[];
  const requireProfile=account=>{
    const row=one('SELECT profile FROM users WHERE account=?',account);
    if(!row)throw new ApiError(404,'ACCOUNT_NOT_FOUND','账号不存在');
    const access={account,fields:[]};reads.push(access);
    return new Proxy(JSON.parse(row.profile),{get(profile,key){if(key==='name'||key==='skin')access.fields.push(key);return profile[key];}});
  };
  const store=createSharedTheaterStore({db,one,run,now:()=>2000000000000,requireProfile,
    transaction:fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}},
    persist:profile=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(profile),profile.account),
    resolveVisit:(actor,owner)=>{requireProfile(owner);if(actor!==owner&&!one('SELECT actor FROM trusted_visits WHERE actor=? AND owner=?',actor,owner))throw new ApiError(403,'VISIT_FORBIDDEN','没有访问许可');return {ownerAccount:owner};},
  });
  const profile=account=>JSON.parse(one('SELECT profile FROM users WHERE account=?',account).profile);
  const patch=(account,fields)=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify({...profile(account),...fields}),account);
  return {store,reads,profile,patch,
    user(name,skin){const p=defaultProfile(String(++serial),name);p.scene='home';p.skin=skin;run('INSERT INTO users VALUES(?,?)',p.account,JSON.stringify(p));return p.account;},
    visit(actor,owner){run('INSERT INTO trusted_visits VALUES(?,?)',actor,owner);patch(actor,{visitOwner:owner});},
    snapshot:()=>JSON.stringify(['users','trusted_visits','theater_rooms','theater_room_members','theater_room_participations'].map(table=>[table,db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()])),
  };
}
const joinRole=(x,account,roleId='10223')=>x.store.action(account,{action:'roomJoin',storyId:'red-riding-hood',roleId}).room;
function cast(t,ownerSkin='lightblue',peerSkin='#ef7da1'){
  const x=fixture(t),owner=x.user('当前树演员',ownerSkin),peer=x.user('当前狼演员',peerSkin);
  const room=joinRole(x,owner);x.visit(peer,owner);joinRole(x,peer,'10220');
  return {...x,owner,peer,room};
}
const actorFor=(room,account)=>room.actors.find(actor=>actor.account===account);

test('each real actor projects their own current name and skin from one profile read for both viewers',t=>{
  const x=cast(t,'#719fdc','rgba(239,125,161,0.6)');
  for(const viewer of [x.owner,x.peer]){
    x.reads.length=0;
    const room=x.store.read(viewer).room;
    assert.equal(room.id,x.room.id);
    assert.deepEqual(room.actors.map(actor=>[actor.account,actor.name,actor.skin]),[
      [x.owner,'当前树演员','#719fdc'],[x.peer,'当前狼演员','rgba(239,125,161,0.6)'],
    ]);
    const projected=x.reads.filter(read=>read.fields.includes('skin'));
    assert.equal(projected.length,2);
    assert.deepEqual(projected.map(read=>read.account),[x.owner,x.peer]);
    for(const read of projected)assert.deepEqual(read.fields,['name','skin']);
    assert.equal(room.mine.account,viewer);
  }
});

test('a current profile change appears in the next snapshot without rewriting cast, movement, cues or the old snapshot',t=>{
  const x=cast(t),started=x.store.action(x.owner,{action:'roomStart',roomId:x.room.id}).room;
  x.store.action(x.peer,{action:'roomMove',roomId:x.room.id,x:760,y:370});
  const before=x.store.read(x.owner).room;
  x.patch(x.peer,{name:'真实变色后的狼',skin:'#52b982'});
  const updated=x.store.read(x.owner).room;
  assert.equal(actorFor(before,x.peer).skin,'#ef7da1');
  assert.equal(actorFor(updated,x.peer).skin,'#52b982');
  assert.equal(actorFor(updated,x.peer).name,'真实变色后的狼');
  assert.equal(actorFor(updated,x.owner).skin,'lightblue');
  const withoutCosmetics=room=>({...room,actors:room.actors.map(({name,skin,...actor})=>actor)});
  assert.deepEqual(withoutCosmetics(updated),withoutCosmetics(before));
  assert.equal(updated.startedAt,started.startedAt);
  assert.equal(actorFor(x.store.read(x.peer).room,x.peer).skin,'#52b982');
  x.patch(x.owner,{skin:'rgba(102,170,224,0.4)'});
  assert.equal(actorFor(x.store.read(x.peer).room,x.owner).skin,'rgba(102,170,224,0.4)');
});

test('the original strict schema rejects skin and account extras for every shared command before mutation',t=>{
  const x=cast(t),room=x.store.action(x.owner,{action:'roomStart',roomId:x.room.id}).room;
  const commands=[
    {action:'roomJoin',storyId:'red-riding-hood',roleId:'10220'},
    {action:'roomReady',roomId:room.id,ready:true},
    {action:'roomStart',roomId:room.id},
    {action:'roomMove',roomId:room.id,x:780,y:380},
    {action:'roomSpeak',roomId:room.id,text:'真实台词'},
    {action:'roomPose',roomId:room.id,pose:'dance'},
    {action:'roomAct',roomId:room.id,cueId:room.cue.id},
    {action:'roomLeave',roomId:room.id},
  ];
  const extras=[{skin:'#000000'},{account:x.owner},{account:{account:x.owner,extra:{skin:'#000000'}}},{'account.extra':'spoof'},{appearance:{skin:'#000000'}}];
  const before=x.snapshot();
  for(const command of commands)for(const extra of extras){
    assert.throws(()=>x.store.action(x.peer,{...command,...extra}),{code:'UNKNOWN_FIELD'});
    assert.equal(x.snapshot(),before);
  }
  const read=x.store.read(x.owner).room;
  assert.equal(actorFor(read,x.owner).skin,'lightblue');
  assert.equal(actorFor(read,x.peer).skin,'#ef7da1');
});

test('actor projection exposes only actor fields and skin, without profile, wallet, inventory or equipment',t=>{
  const x=cast(t);
  for(const account of [x.owner,x.peer])x.patch(account,{
    coins:43210,bankCoins:98765,inventory:{caps:[{id:'private-cap',quantity:17}]},
    outfit:{hat:'private-equipped-hat'},privateNote:'isolated-private-canary',
  });
  const expected=['account','name','skin','followingSpirit','roleId','ready','position','path','pose','text','speechAt'].sort();
  for(const viewer of [x.owner,x.peer]){
    const room=x.store.read(viewer).room;
    for(const actor of room.actors){
      assert.deepEqual(Object.keys(actor).sort(),expected);
      for(const field of ['profile','appearance','wallet','coins','bankCoins','inventory','outfit','privateNote','revision','scene','server','visitOwner'])assert.equal(Object.hasOwn(actor,field),false);
    }
    const wire=JSON.stringify(room);
    for(const marker of ['private-cap','private-equipped-hat','isolated-private-canary','43210','98765'])assert.equal(wire.includes(marker),false);
    assert.deepEqual(Object.keys(room.owner).sort(),['account','name']);
    assert.deepEqual(Object.keys(room.mine).sort(),['account','membershipId','ready','roleId']);
    assert.match(room.mine.membershipId,/^[a-f0-9-]{36}$/);
    assert.ok(room.npcs.every(npc=>!Object.hasOwn(npc,'account')&&!Object.hasOwn(npc,'skin')));
  }
});

test('a legacy fixture without skin keeps undefined and omits the field on the JSON wire instead of inventing a color',t=>{
  const x=cast(t);x.patch(x.owner,{skin:undefined});
  const room=x.store.read(x.peer).room;
  assert.equal(actorFor(room,x.owner).skin,undefined);
  const wire=JSON.parse(JSON.stringify(room));
  assert.equal(Object.hasOwn(actorFor(wire,x.owner),'skin'),false);
  assert.equal(actorFor(wire,x.peer).skin,'#ef7da1');
});
