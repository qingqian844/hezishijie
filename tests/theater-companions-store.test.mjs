import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {SPIRIT_RULES} from '../server/spirit-catalog.mjs';
import {THEATER_SHARED_RULES} from '../server/theater-shared-store.mjs';

// Real application stores, synthetic accounts and one disposable SQLite file
// per case. The fixture never reads a production database or starts a server.
function fixture(t){
  const root=resolve('work/test-databases');
  mkdirSync(root,{recursive:true});
  const directory=mkdtempSync(join(root,'theater-companions-'));
  const filename=join(directory,'world.sqlite');
  let time=2000000000000,serial=7910000;
  const store=createStore({filename,now:()=>time,accountNumber:()=>String(++serial)});
  const db=new DatabaseSync(filename,{timeout:5000});
  db.exec('PRAGMA foreign_keys=ON');
  t.after(()=>{
    db.close();store.close();
    const target=resolve(directory);
    assert.ok(target.startsWith(root+sep));
    rmSync(target,{recursive:true,force:true});
  });
  const profile=account=>JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(account).profile);
  const patch=(account,change)=>{
    const value=profile(account);change(value);
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(value),account);
  };
  const persisted=()=>JSON.stringify(['users','spirit_state','claims'].map(table=>[
    table,db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all(),
  ]));
  const user=(name='隔离剧场演员')=>store.createUser({name,passwordHash:'scrypt$isolated-theater-companions-not-login'}).account;
  const yard=(account,owner=account,server=1,scene='home')=>store.savePosition(account,{scene,x:286,y:334,direction:5,server,visitOwner:owner});
  const friends=(a,b)=>{
    const request=store.requestFriend(a,b).request;
    store.respondFriend(b,request.id,'accept');
  };
  const hatch=(account,id='dropBaby',starter=true)=>{
    const egg=starter?store.chooseStarterEgg(account,id).egg:store.spiritAction(account,{action:'buyEgg',id}).egg;
    time+=SPIRIT_RULES.hatchMs;
    return store.spiritAction(account,{action:'hatch',eggId:egg.eggId}).hatched;
  };
  const follow=(account,row)=>store.spiritAction(account,{action:'follow',instanceId:row.instanceId});
  const room=account=>store.getTheater(account).theater.room;
  const joinRole=(account,roleId='10223')=>store.theaterAction(account,{action:'roomJoin',storyId:'red-riding-hood',roleId}).theater.room;
  const command=(account,current,action,extra={})=>store.theaterAction(account,{action,roomId:current.id,...extra}).theater.room;
  return {store,db,profile,patch,persisted,user,yard,friends,hatch,follow,room,joinRole,command,
    get time(){return time;},advance:ms=>time+=ms};
}
const actorFor=(room,account)=>room?.actors.find(actor=>actor.account===account);
const companion=row=>({instanceId:row.instanceId,id:row.id,name:row.name});
const withoutCompanions=room=>({...room,actors:room.actors.map(({followingSpirit,...actor})=>actor)});
function cast(t,{ownerSpecies='dropBaby',peerSpecies='numbMonkey'}={}){
  const x=fixture(t),owner=x.user('当前院主树演员'),peer=x.user('当前访客狼演员');
  const ownerSpirit=x.hatch(owner,ownerSpecies),peerSpirit=x.hatch(peer,peerSpecies);
  x.follow(owner,ownerSpirit);x.follow(peer,peerSpirit);
  x.patch(owner,p=>{p.skin='#719fdc';});x.patch(peer,p=>{p.skin='rgba(239,125,161,0.6)';});
  x.friends(owner,peer);x.yard(owner);x.yard(peer,owner);
  const initial=x.joinRole(owner);x.joinRole(peer,'10220');
  return {...x,owner,peer,ownerSpirit,peerSpirit,initial,get time(){return x.time;}};
}

test('real current actors expose only their exact followed carried instance to both viewers',t=>{
  const x=cast(t);
  for(const account of [x.owner,x.peer])x.patch(account,p=>{
    const row=p.inventory.spirits[0];
    Object.assign(row,{owner:account,password:'private-spirit-canary',training:[{secret:'private-training'}],inventory:['private-spirit-item'],bornAt:12345});
    p.privateNote='private-profile-canary';
  });
  const before=x.persisted();
  for(const viewer of [x.owner,x.peer]){
    const room=x.room(viewer);
    assert.equal(room.id,x.initial.id);
    assert.deepEqual(room.actors.map(actor=>actor.account),[x.owner,x.peer]);
    assert.deepEqual(actorFor(room,x.owner).followingSpirit,companion(x.ownerSpirit));
    assert.deepEqual(actorFor(room,x.peer).followingSpirit,companion(x.peerSpirit));
    for(const actor of room.actors){
      assert.deepEqual(Object.keys(actor.followingSpirit).sort(),['id','instanceId','name']);
      for(const field of ['profile','wallet','coins','bankCoins','inventory','revision','spiritInstance'])assert.equal(Object.hasOwn(actor,field),false);
    }
    assert.ok(room.npcs.every(npc=>!Object.hasOwn(npc,'followingSpirit')));
    const wire=JSON.stringify(room);
    for(const marker of ['private-spirit-canary','private-training','private-spirit-item','private-profile-canary'])assert.equal(wire.includes(marker),false);
  }
  assert.equal(x.persisted(),before);
});

test('carried but unfollowed spirits stay absent and identical species never substitute distinct individuals',t=>{
  const x=fixture(t),owner=x.user('同型精灵院主'),peer=x.user('同型精灵访客');
  const ownerSpirit=x.hatch(owner),first=x.hatch(peer),second=x.hatch(peer,'dropBaby',false);
  x.follow(owner,ownerSpirit);
  x.friends(owner,peer);x.yard(owner);x.yard(peer,owner);
  x.joinRole(owner);x.joinRole(peer,'10220');
  assert.equal(actorFor(x.room(owner),peer).followingSpirit,null);
  x.follow(peer,second);
  let seen=x.room(owner);
  assert.deepEqual(actorFor(seen,peer).followingSpirit,companion(second));
  assert.notEqual(actorFor(seen,peer).followingSpirit.instanceId,first.instanceId);
  assert.notEqual(actorFor(seen,peer).followingSpirit.instanceId,ownerSpirit.instanceId);
  x.store.spiritAction(peer,{action:'store',instanceId:first.instanceId});
  seen=x.room(owner);
  assert.deepEqual(actorFor(seen,peer).followingSpirit,companion(second));
  const before=x.persisted();
  x.room(owner);x.room(peer);
  assert.equal(x.persisted(),before);
});

test('real unfollow, storage and release revoke the companion immediately without inventing another one',t=>{
  const x=fixture(t),owner=x.user(),peer=x.user();
  const selected=x.hatch(peer),other=x.hatch(peer,'seedBaby',false);
  x.follow(peer,selected);x.friends(owner,peer);x.yard(owner);x.yard(peer,owner);
  x.joinRole(owner);x.joinRole(peer,'10220');
  const read=()=>actorFor(x.room(owner),peer).followingSpirit;
  assert.deepEqual(read(),companion(selected));
  x.follow(peer,selected);assert.equal(read(),null);
  x.follow(peer,selected);assert.deepEqual(read(),companion(selected));
  x.store.spiritAction(peer,{action:'store',instanceId:selected.instanceId});assert.equal(read(),null);
  x.store.spiritAction(peer,{action:'carry',instanceId:selected.instanceId});assert.equal(read(),null);
  x.follow(peer,selected);assert.deepEqual(read(),companion(selected));
  x.store.spiritAction(peer,{action:'release',instanceId:selected.instanceId});assert.equal(read(),null);
  assert.equal(x.profile(peer).inventory.spirits.some(row=>row.instanceId===other.instanceId),true);
  const before=x.persisted();x.room(owner);x.room(peer);assert.equal(x.persisted(),before);
});

test('foreign, mismatched, duplicate and invalid persisted instance references fail closed without migration',t=>{
  const x=cast(t),original=x.profile(x.peer);
  const invalid=[
    ['foreign instance',p=>{p.spiritInstance=x.ownerSpirit.instanceId;}],
    ['missing owned instance',p=>{p.spiritInstance='not-owned';}],
    ['species mismatch',p=>{p.spirit='seedBaby';}],
    ['null instance',p=>{p.spiritInstance=null;}],
    ['overlong instance',p=>{p.spiritInstance='x'.repeat(81);p.inventory.spirits[0].instanceId=p.spiritInstance;}],
    ['control character instance',p=>{p.spiritInstance='bad\u0000instance';p.inventory.spirits[0].instanceId=p.spiritInstance;}],
    ['stored instance',p=>{p.inventory.spirits[0].location='storage';}],
    ['released instance',p=>{p.inventory.spirits[0].location='released';}],
    ['unknown location',p=>{p.inventory.spirits[0].location='stage';}],
    ['missing location',p=>{delete p.inventory.spirits[0].location;}],
    ['duplicate instance',p=>{p.inventory.spirits.push({...p.inventory.spirits[0]});}],
    ['duplicate instance in another species',p=>{p.inventory.spirits.push({...p.inventory.spirits[0],id:'seedBaby'});}],
    ['unknown species',p=>{p.spirit='unknownSpecies';p.inventory.spirits[0].id='unknownSpecies';}],
    ['missing inventory array',p=>{delete p.inventory.spirits;}],
  ];
  for(const [label,change] of invalid){
    x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(original),x.peer);
    x.patch(x.peer,change);
    const before=x.persisted(),seen=x.room(x.owner);
    assert.equal(actorFor(seen,x.peer).followingSpirit,null,label);
    assert.deepEqual(actorFor(seen,x.owner).followingSpirit,companion(x.ownerSpirit),label);
    assert.deepEqual(seen.actors.map(actor=>actor.account),[x.owner,x.peer],label);
    assert.equal(x.persisted(),before,label);
  }
});

test('legacy species-only starters remain absent on the stage without receiving a made-up instance',t=>{
  const x=fixture(t),owner=x.user(),peer=x.user();
  x.store.chooseStarterSpirit(peer,'dropBaby');
  x.friends(owner,peer);x.yard(owner);x.yard(peer,owner);
  x.joinRole(owner);x.joinRole(peer,'10220');
  const before=x.persisted();
  assert.equal(actorFor(x.room(owner),peer).followingSpirit,null);
  assert.equal(actorFor(x.room(peer),peer).followingSpirit,null);
  assert.equal(x.persisted(),before);
  assert.equal(x.profile(peer).spiritInstance,undefined);
});

test('switching one real followed instance changes only its companion and stage reads preserve all profile state',t=>{
  const x=fixture(t),owner=x.user('固定树演员'),peer=x.user('固定狼演员');
  const ownerSpirit=x.hatch(owner),first=x.hatch(peer),second=x.hatch(peer,'seedBaby',false);
  x.follow(owner,ownerSpirit);x.follow(peer,first);
  x.patch(owner,p=>{p.skin='#719fdc';});x.patch(peer,p=>{p.skin='rgba(239,125,161,0.6)';});
  x.friends(owner,peer);x.yard(owner);x.yard(peer,owner);
  const room=x.joinRole(owner);x.joinRole(peer,'10220');x.command(owner,room,'roomStart');
  x.command(peer,room,'roomMove',{x:870,y:350});
  x.command(owner,room,'roomSpeak',{text:'固定舞台台词'});
  const before=x.room(owner),beforePeer=x.room(peer),wallet={coins:x.profile(peer).coins,bankCoins:x.profile(peer).bankCoins};
  x.follow(peer,second);
  const afterFollow=x.persisted(),revision=x.profile(peer).revision;
  for(const viewer of [owner,peer]){
    const current=x.room(viewer);
    // mine and receiptId depend on the viewer; compare each viewer with its own
    // snapshot so the actor projection cannot alter unrelated room state.
    const expected=viewer===owner?before:beforePeer;
    assert.deepEqual(withoutCompanions(current),withoutCompanions(expected));
    assert.deepEqual(actorFor(current,owner).followingSpirit,companion(ownerSpirit));
    assert.deepEqual(actorFor(current,peer).followingSpirit,companion(second));
  }
  assert.deepEqual({coins:x.profile(peer).coins,bankCoins:x.profile(peer).bankCoins},wallet);
  assert.equal(x.profile(peer).revision,revision);
  assert.equal(x.persisted(),afterFollow);
});

test('two authorized visitors keep their actor identities and paths while either-direction blocks hide only companions',t=>{
  const x=fixture(t),owner=x.user('公共院主'),first=x.user('合法访客甲'),second=x.user('合法访客乙');
  const firstSpirit=x.hatch(first),secondSpirit=x.hatch(second,'numbMonkey');
  x.follow(first,firstSpirit);x.follow(second,secondSpirit);
  x.friends(owner,first);x.friends(owner,second);
  x.yard(owner);x.yard(first,owner);x.yard(second,owner);
  const room=x.joinRole(owner);x.joinRole(first,'10220');x.joinRole(second,'10219');
  x.command(owner,room,'roomStart');x.command(first,room,'roomMove',{x:780,y:350});
  const beforeFirst=x.room(first),beforeSecond=x.room(second);
  assert.deepEqual(actorFor(beforeFirst,second).followingSpirit,companion(secondSpirit));
  assert.deepEqual(actorFor(beforeSecond,first).followingSpirit,companion(firstSpirit));
  for(const [blocker,target] of [[first,second],[second,first]]){
    x.store.blockFriend(blocker,target);
    assert.equal(x.store.resolveVisit(first,owner,'home').ownerAccount,owner);
    assert.equal(x.store.resolveVisit(second,owner,'home').ownerAccount,owner);
    const before=x.persisted();
    const firstView=x.room(first),secondView=x.room(second),ownerView=x.room(owner);
    assert.deepEqual(withoutCompanions(firstView),withoutCompanions(beforeFirst));
    assert.deepEqual(withoutCompanions(secondView),withoutCompanions(beforeSecond));
    assert.equal(actorFor(firstView,second).followingSpirit,null);
    assert.equal(actorFor(secondView,first).followingSpirit,null);
    assert.deepEqual(actorFor(firstView,first).followingSpirit,companion(firstSpirit));
    assert.deepEqual(actorFor(secondView,second).followingSpirit,companion(secondSpirit));
    assert.deepEqual(actorFor(ownerView,first).followingSpirit,companion(firstSpirit));
    assert.deepEqual(actorFor(ownerView,second).followingSpirit,companion(secondSpirit));
    assert.equal(x.persisted(),before);
    x.store.unblockFriend(blocker,target);
    assert.deepEqual(actorFor(x.room(first),second).followingSpirit,companion(secondSpirit));
    assert.deepEqual(actorFor(x.room(second),first).followingSpirit,companion(firstSpirit));
  }
});

test('an unrelated account cannot inherit an actor identity or read companions from another yard or server',t=>{
  const x=cast(t),stranger=x.user('无院子许可的第三方');
  const strangerSpirit=x.hatch(stranger,'seedBaby');x.follow(stranger,strangerSpirit);x.yard(stranger);
  const before=x.persisted();
  assert.equal(x.room(stranger),null);
  assert.throws(()=>x.store.getTheater('9999999'),{code:'ACCOUNT_NOT_FOUND'});
  assert.throws(()=>x.store.theaterAction(stranger,{action:'roomReady',roomId:x.initial.id,ready:true}),{code:'THEATER_ROOM_NOT_FOUND'});
  assert.equal(x.persisted(),before);
  x.friends(x.owner,stranger);x.yard(stranger,x.owner,2);
  assert.equal(x.room(stranger),null);
  const ownServer=x.joinRole(stranger);
  assert.notEqual(ownServer.id,x.initial.id);
  assert.equal(ownServer.server,2);
  assert.deepEqual(ownServer.actors.map(actor=>actor.account),[stranger]);
  assert.deepEqual(actorFor(ownServer,stranger).followingSpirit,companion(strangerSpirit));
  assert.deepEqual(x.room(x.owner).actors.map(actor=>actor.account),[x.owner,x.peer]);
});

for(const [label,revoke] of [
  ['scene change',x=>x.yard(x.peer,x.owner,1,'coffee2')],
  ['server change',x=>x.yard(x.peer,x.owner,2)],
  ['yard owner change',x=>x.yard(x.peer)],
  ['friend permission removal',x=>x.store.removeFriend(x.owner,x.peer)],
  ['yard owner block',x=>x.store.blockFriend(x.owner,x.peer)],
])test(`${label} removes the actor and its companion before the next public stage snapshot`,t=>{
  const x=cast(t);
  assert.deepEqual(actorFor(x.room(x.owner),x.peer).followingSpirit,companion(x.peerSpirit));
  revoke(x);
  const before=x.persisted(),current=x.room(x.owner);
  assert.equal(actorFor(current,x.peer),undefined);
  assert.deepEqual(current.actors.map(actor=>actor.account),[x.owner]);
  assert.deepEqual(actorFor(current,x.owner).followingSpirit,companion(x.ownerSpirit));
  assert.equal(current.npcs.some(npc=>npc.roleId==='10220'),true);
  assert.equal(actorFor(x.room(x.peer),x.peer),undefined);
  assert.equal(x.persisted(),before);
});

test('the exact lease boundary drops only the stale actor and audience reads cannot reconnect it',t=>{
  const x=cast(t);
  x.advance(THEATER_SHARED_RULES.leaseMs-1);
  const beforeExpiry=x.room(x.owner);
  assert.deepEqual(actorFor(beforeExpiry,x.peer).followingSpirit,companion(x.peerSpirit));
  x.advance(1);
  const before=x.persisted(),expired=x.room(x.owner);
  assert.equal(actorFor(expired,x.peer),undefined);
  assert.deepEqual(actorFor(expired,x.owner).followingSpirit,companion(x.ownerSpirit));
  const spectator=x.room(x.peer);
  assert.equal(spectator.id,x.initial.id);
  assert.equal(actorFor(spectator,x.peer),undefined);
  assert.equal(spectator.mine,null);
  assert.equal(x.db.prepare('SELECT left_at FROM theater_room_members WHERE room_id=? AND account=?').get(x.initial.id,x.peer).left_at,x.time);
  assert.equal(x.persisted(),before);
  x.advance(THEATER_SHARED_RULES.leaseMs);
  assert.equal(x.room(x.peer),null);
  assert.equal(x.db.prepare('SELECT phase FROM theater_rooms WHERE id=?').get(x.initial.id).phase,'cancelled');
});

test('client-supplied companion authority is rejected and cannot replace the stored actor instance',t=>{
  const x=cast(t),before=x.persisted();
  for(const extra of [
    {followingSpirit:companion(x.ownerSpirit)},
    {spiritInstance:x.ownerSpirit.instanceId},
    {inventory:{spirits:[x.ownerSpirit]}},
  ])assert.throws(()=>x.store.theaterAction(x.peer,{action:'roomReady',roomId:x.initial.id,ready:true,...extra}),{code:'UNKNOWN_FIELD'});
  assert.deepEqual(actorFor(x.room(x.owner),x.peer).followingSpirit,companion(x.peerSpirit));
  assert.equal(x.persisted(),before);
});

test('舞台只给已进化的真实跟随附加形象阶段，不透露其余字段',t=>{
  const x=cast(t);
  x.patch(x.owner,p=>Object.assign(p.inventory.spirits[0],{evolution:1,xp:500,trait:'private'}));
  const pet=actorFor(x.room(x.peer),x.owner).followingSpirit;
  assert.deepEqual(Object.keys(pet).sort(),['evolutionStage','id','instanceId','name']);
  assert.equal(pet.evolutionStage,1);
  x.patch(x.owner,p=>{p.inventory.spirits[0].appearance=2;});
  assert.deepEqual(actorFor(x.room(x.peer),x.owner).followingSpirit,{...pet,appearance:2});
  assert.equal(actorFor(x.room(x.owner),x.peer).followingSpirit.evolutionStage,undefined);
});
