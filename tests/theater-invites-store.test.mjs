import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {resolve,join,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {THEATER_INVITE_RULES} from '../server/theater-invite-store.mjs';
import {hashPassword} from '../server/auth.mjs';

const passwordHash=await hashPassword('Theater-Invite-Isolated-Fixture-2026');

function fixture(t){
  let time=2000000000000,serial=7600000,nonce=0,store,db;
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const directory=mkdtempSync(join(root,'theater-invites-')),filename=join(directory,'world.sqlite');
  function open(){store=createStore({filename,now:()=>time,accountNumber:()=>String(++serial)});db=new DatabaseSync(filename);db.exec('PRAGMA foreign_keys=ON');}
  let closed=false;
  function close(){
    if(closed)return;
    closed=true;
    if(db?.isOpen)db.close();
    store?.close();
    const target=resolve(directory);
    assert.ok(target.startsWith(root+sep));
    rmSync(target,{recursive:true,force:true});
  }
  t.after(close);open();
  return {[Symbol.dispose]:close,get store(){return store;},get db(){return db;},get time(){return time;},advance:ms=>time+=ms,request:()=>`invite_request_${++nonce}`,restart(){db.close();store.close();open();},user(name='真实邀请盒子'){return store.createUser({name,passwordHash}).account;},friend(a,b){const request=store.requestFriend(a,b).request;store.respondFriend(b,request.id,'accept');},yard(a,owner=a){store.savePosition(a,{scene:'home',server:1,visitOwner:owner===a?'':owner,x:286,y:334,direction:5});},profile:a=>store.getProfile(a),patch(a,extra){const p=store.getProfile(a);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify({...p,...extra}),a);},snapshot(){return JSON.stringify(['users','theater_sessions','theater_rooms','theater_room_members','theater_room_participations','theater_invitations','theater_invitation_actions','theater_invitation_versions','mission_progress'].map(table=>[table,db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]));}};
}
function setup(x){const a=x.user('邀请演员'),b=x.user('受邀演员');x.friend(a,b);x.yard(a);return {a,b,room:x.store.theaterAction(a,{action:'roomJoin',storyId:'red-riding-hood',roleId:'10223'}).theater.room};}
const send=(x,a,b,room,extra={})=>x.store.theaterInvitationAction(a,{action:'invite',roomId:room.id,roleId:'10220',target:b,requestId:x.request(),...extra});
const answer=(x,b,invitation,action='accept',extra={})=>x.store.theaterInvitationAction(b,{action,invitationId:invitation.id,requestId:x.request(),...extra});
const wallets=p=>({coins:p.coins,bankCoins:p.bankCoins,xp:p.citizen?.xp,honor:p.citizen?.honor,inventory:p.inventory});

test('real accepted friendships deliver private invitations without reserving roles, changing profiles or awarding assets',t=>{
  const x=fixture(t),{a,b,room}=setup(x),c=x.user('无关盒子'),beforeA=x.profile(a),beforeB=x.profile(b),result=send(x,a,b,room);
  assert.equal(result.invitations.owner.account,a);assert.equal(result.profile.account,a);assert.match(result.invitation.id,/^theater-invite:[a-f0-9-]{36}$/);assert.equal(result.invitation.status,'pending');assert.equal(result.invitation.roleName,'大灰狼');assert.equal(result.invitation.storyTitle,'小红帽');assert.equal(result.invitation.expiresAt-x.time,60000);assert.deepEqual(result.notifyAccounts,[a,b]);
  assert.equal(x.db.prepare('SELECT COUNT(*) n FROM theater_room_members WHERE room_id=? AND left_at IS NULL').get(room.id).n,1);
  assert.deepEqual(x.profile(a),beforeA);assert.deepEqual(x.profile(b),beforeB);
  const inbox=x.store.getTheaterInvitations(b),other=x.store.getTheaterInvitations(c);assert.equal(inbox.invitations.owner.account,b);assert.equal(inbox.invitations.incoming[0].id,result.invitation.id);assert.deepEqual(inbox.invitations.incoming[0].sender,{account:a,name:'邀请演员'});assert.deepEqual(other.invitations.incoming,[]);assert.deepEqual(other.invitations.outgoing,[]);assert.equal('notifyAccounts'in inbox,false);assert.equal('inventory'in inbox.invitations.incoming[0].sender,false);
  assert.throws(()=>answer(x,c,result.invitation),{code:'THEATER_INVITE_NOT_FOUND'});assert.deepEqual(wallets(x.profile(a)),wallets(beforeA));
});

test('accept commits real yard position and exact existing room membership together; requester and yard owners remain distinct',t=>{
  const x=fixture(t),{a,b,room}=setup(x),before=x.profile(b),invitation=send(x,a,b,room).invitation,result=answer(x,b,invitation);
  assert.equal(result.invitation.status,'accepted');assert.equal(result.profile.account,b);assert.equal(result.profile.server,1);assert.equal(result.profile.scene,'home');assert.equal(result.profile.visitOwner,a);assert.equal(result.profile.x,790);assert.equal(result.profile.y,425);assert.equal(result.theater.owner.account,b);assert.equal(result.theater.room.owner.account,a);assert.equal(result.theater.room.id,room.id);assert.equal(result.theater.room.mine.roleId,'10220');assert.equal(result.theater.room.actors.length,2);assert.equal(result.theater.room.phase,'lobby');assert.ok(result.profile.revision>before.revision);assert.deepEqual(wallets(result.profile),wallets(before));assert.equal(x.db.prepare('SELECT COUNT(*) n FROM theater_room_participations').get().n,0);
});

test('accepting an invitation to own yard normalizes visitOwner to empty string and never switches server',t=>{
  const x=fixture(t),a=x.user(),b=x.user();x.friend(a,b);x.yard(a,b);x.yard(b);const room=x.store.theaterAction(a,{action:'roomJoin',storyId:'red-riding-hood',roleId:'10223'}).theater.room;
  const result=answer(x,b,send(x,a,b,room).invitation);assert.equal(result.profile.visitOwner,'');assert.equal(result.theater.room.owner.account,b);assert.equal(result.profile.server,1);
});

test('nonce replay is permanent and body-bound, with fresh profile/current theater rather than reteleporting departed actors',t=>{
  const x=fixture(t),{a,b,room}=setup(x),requestId=x.request(),sent=send(x,a,b,room,{requestId}),same=send(x,a,b,room,{requestId});assert.equal(same.replayed,true);assert.equal(same.receiptId,sent.receiptId);assert.equal(same.invitation.id,sent.invitation.id);
  assert.throws(()=>send(x,a,b,room,{requestId,roleId:'10219'}),{code:'THEATER_INVITE_REQUEST_CONFLICT'});
  const acceptId=x.request(),first=answer(x,b,sent.invitation,'accept',{requestId:acceptId}),sameAccept=answer(x,b,sent.invitation,'accept',{requestId:acceptId});assert.equal(sameAccept.replayed,true);assert.equal(sameAccept.receiptId,first.receiptId);assert.equal(sameAccept.profile.revision,first.profile.revision);
  x.store.theaterAction(b,{action:'roomLeave',roomId:room.id,membershipId:first.theater.room.mine.membershipId});x.store.savePosition(b,{scene:'book',visitOwner:'',x:310,y:401});const departed=x.profile(b),replay=answer(x,b,sent.invitation,'accept',{requestId:acceptId});assert.deepEqual(replay.profile,departed);assert.equal(replay.theater.room,null);assert.equal(replay.invitation.status,'accepted');
  const anotherNonce=answer(x,b,sent.invitation);assert.equal(anotherNonce.replayed,true);assert.deepEqual(anotherNonce.profile,departed);assert.deepEqual(anotherNonce.notifyAccounts,[]);assert.equal(x.db.prepare('SELECT COUNT(*) n FROM theater_room_members WHERE account=? AND left_at IS NULL').get(b).n,0);
  assert.throws(()=>answer(x,b,sent.invitation,'reject',{requestId:acceptId}),{code:'THEATER_INVITE_REQUEST_CONFLICT'});
});

test('only the recipient can reject or accept and only sender can cancel, with no profile or seat side effects',t=>{
  const x=fixture(t),{a,b,room}=setup(x),sent=send(x,a,b,room),before=x.profile(b);
  assert.throws(()=>answer(x,a,sent.invitation),{code:'THEATER_INVITE_NOT_FOUND'});assert.throws(()=>answer(x,b,sent.invitation,'cancel'),{code:'THEATER_INVITE_NOT_FOUND'});
  const rejected=answer(x,b,sent.invitation,'reject');assert.equal(rejected.invitation.status,'rejected');assert.deepEqual(x.profile(b),before);assert.equal('theater'in rejected,false);assert.throws(()=>answer(x,b,sent.invitation),{code:'THEATER_INVITE_HANDLED'});
  const next=send(x,a,b,room).invitation,cancelled=answer(x,a,next,'cancel');assert.equal(cancelled.invitation.status,'cancelled');assert.deepEqual(x.profile(b),before);assert.throws(()=>answer(x,b,next),{code:'THEATER_INVITE_HANDLED'});
});

test('friendship withdrawal and either-direction blocking invalidate pending invitations; no accepted friendship row means no send',t=>{
  for(const revoke of ['remove','senderBlock','recipientBlock']){
    using x=fixture(t);
    const {a,b,room}=setup(x),sent=send(x,a,b,room),before=x.profile(b);
    if(revoke==='remove')x.store.removeFriend(a,b);else x.store.blockFriend(revoke==='senderBlock'?a:b,revoke==='senderBlock'?b:a);
    assert.equal(x.store.getTheaterInvitations(b).invitations.incoming[0].status,'invalidated');assert.throws(()=>answer(x,b,sent.invitation),{code:'THEATER_INVITE_HANDLED'});assert.deepEqual(x.profile(b),before);assert.throws(()=>send(x,a,b,room),{code:'THEATER_INVITE_FRIEND'});
  }
});

test('inviting a friend into a third owner yard requires both sender and recipient real owner access',t=>{
  const x=fixture(t),owner=x.user('院主'),a=x.user('访客演员'),b=x.user('受邀好友');x.friend(owner,a);x.friend(a,b);x.yard(a,owner);const room=x.store.theaterAction(a,{action:'roomJoin',storyId:'red-riding-hood',roleId:'10223'}).theater.room;
  assert.throws(()=>send(x,a,b,room),{code:'THEATER_INVITE_FRIEND'});x.friend(owner,b);const sent=send(x,a,b,room);x.store.removeFriend(owner,b);assert.equal(x.store.getTheaterInvitations(b).invitations.incoming[0].status,'invalidated');const before=x.profile(b);assert.throws(()=>answer(x,b,sent.invitation),{code:'THEATER_INVITE_HANDLED'});assert.deepEqual(x.profile(b),before);
});

test('expiration at the exact 60-second boundary is persisted, and reads or later accepted nonces cannot revive it',t=>{
  const x=fixture(t),{a,b,room}=setup(x),sent=send(x,a,b,room),before=x.profile(b);x.advance(59999);x.store.getTheater(a);assert.equal(x.store.getTheaterInvitations(b).invitations.incoming[0].status,'pending');x.advance(1);assert.equal(x.store.getTheaterInvitations(b).invitations.incoming[0].status,'expired');assert.throws(()=>answer(x,b,sent.invitation),{code:'THEATER_INVITE_HANDLED'});assert.deepEqual(x.profile(b),before);x.restart();assert.equal(x.store.getTheaterInvitations(b).invitations.incoming[0].status,'expired');
});

test('started shows, sender departures and disconnected sender leases invalidate invitations without moving recipients',t=>{
  for(const change of ['start','leave','scene']){
    using x=fixture(t);
    const {a,b,room}=setup(x),sent=send(x,a,b,room),before=x.profile(b);
    if(change==='start')x.store.theaterAction(a,{action:'roomStart',roomId:room.id});else if(change==='leave')x.store.theaterAction(a,{action:'roomLeave',roomId:room.id,membershipId:room.mine.membershipId});else x.store.savePosition(a,{scene:'book',visitOwner:''});
    const status=x.store.getTheaterInvitations(b).invitations.incoming.find(i=>i.id===sent.invitation.id).status;assert.equal(status,'invalidated');assert.deepEqual(x.profile(b),before);assert.throws(()=>answer(x,b,sent.invitation),{code:'THEATER_INVITE_HANDLED'});
  }
  const x=fixture(t),{a,b,room}=setup(x);x.advance(30000);const sent=send(x,a,b,room),before=x.profile(b);x.advance(30000);assert.ok(x.time<sent.invitation.expiresAt);assert.equal(x.store.getTheaterInvitations(b).invitations.incoming[0].status,'invalidated');assert.deepEqual(x.profile(b),before);
});

test('server switching is never implicit; target and sender scope changes invalidate instead of carrying users across stations',t=>{
  for(const changed of ['sender','target']){
    using x=fixture(t);
    const {a,b,room}=setup(x),sent=send(x,a,b,room);x.store.savePosition(changed==='sender'?a:b,{server:2});const before=x.profile(b);assert.equal(x.store.getTheaterInvitations(b).invitations.incoming[0].status,'invalidated');assert.throws(()=>answer(x,b,sent.invitation),{code:'THEATER_INVITE_HANDLED'});assert.deepEqual(x.profile(b),before);}
  const x=fixture(t),{a,b,room}=setup(x);x.store.savePosition(b,{server:2});assert.throws(()=>send(x,a,b,room),{code:'THEATER_INVITE_SERVER'});
});

test('two pending invitations do not reserve a role; first acceptance wins and later acceptance leaves its target position untouched',t=>{
  const x=fixture(t),{a,b,room}=setup(x),c=x.user('第二好友');x.friend(a,c);const first=send(x,a,b,room),second=send(x,a,c,room),before=x.profile(c);answer(x,b,first.invitation);assert.throws(()=>answer(x,c,second.invitation),{code:'THEATER_INVITE_HANDLED'});assert.deepEqual(x.profile(c),before);assert.equal(x.store.getTheaterInvitations(c).invitations.incoming[0].status,'invalidated');assert.equal(x.store.getTheater(a).theater.room.actors.filter(actor=>actor.roleId==='10220').length,1);
});

test('an invitation cannot preempt an active solo or shared role, including roles entered after the invitation was sent',t=>{
  for(const mode of ['solo','shared']){
    using x=fixture(t);
    const {a,b,room}=setup(x),sent=send(x,a,b,room);x.yard(b);x.store.theaterAction(b,mode==='solo'?{action:'start',storyId:'red-riding-hood',roleId:'10219'}:{action:'roomJoin',storyId:'red-riding-hood',roleId:'10219'});const before=x.profile(b),state=x.store.getTheater(b).theater;
    assert.throws(()=>answer(x,b,sent.invitation),{code:'THEATER_INVITE_HANDLED'});assert.deepEqual(x.profile(b),before);const after=x.store.getTheater(b).theater;assert.equal(mode==='solo'?after.active.id:after.room.id,mode==='solo'?state.active.id:state.room.id);assert.throws(()=>send(x,a,b,room),{code:'THEATER_BUSY'});
  }
});

test('membership insert failure rolls position, invitation state, receipt, revision and all existing theater rows back atomically',t=>{
  const x=fixture(t),{a,b,room}=setup(x),sent=send(x,a,b,room);x.db.exec(`CREATE TRIGGER reject_invited_actor BEFORE INSERT ON theater_room_members WHEN NEW.account='${b}' BEGIN SELECT RAISE(ABORT,'injected member failure');END;`);const before=x.snapshot(),requestId=x.request();assert.throws(()=>answer(x,b,sent.invitation,'accept',{requestId}),/injected member failure/);assert.equal(x.snapshot(),before);x.db.exec('DROP TRIGGER reject_invited_actor');assert.equal(answer(x,b,sent.invitation,'accept',{requestId}).invitation.status,'accepted');
});

test('pending invitations, revisions and action receipts survive a real database restart without duplicate relocation',t=>{
  const x=fixture(t),{a,b,room}=setup(x),requestId=x.request(),sent=send(x,a,b,room,{requestId}),revision=sent.invitations.revision;x.restart();assert.equal(x.store.getTheaterInvitations(a).invitations.revision,revision);assert.equal(send(x,a,b,room,{requestId}).invitation.id,sent.invitation.id);const acceptedId=x.request(),accepted=answer(x,b,sent.invitation,'accept',{requestId:acceptedId});x.restart();const replay=answer(x,b,sent.invitation,'accept',{requestId:acceptedId});assert.equal(replay.replayed,true);assert.equal(replay.profile.revision,accepted.profile.revision);assert.equal(replay.theater.room.id,room.id);assert.equal(x.db.prepare('SELECT COUNT(*) n FROM theater_room_members WHERE account=? AND left_at IS NULL').get(b).n,1);
});

test('sender must actually occupy the requested lobby; strict fields and forged authority cannot create invitations',t=>{
  const x=fixture(t),{a,b,room}=setup(x),c=x.user();x.friend(a,c);const before=x.snapshot();assert.throws(()=>send(x,b,c,room),{code:'THEATER_INVITE_UNAVAILABLE'});
  for(const extra of [{owner:a},{server:2},{account:b},{profile:{}},{status:'accepted'},{coins:500},{requestId:'short'},{roleId:'missing'},{target:a},JSON.parse('{"__proto__":{"owner":"fake"}}')])assert.throws(()=>send(x,a,b,room,extra));
  assert.equal(x.snapshot(),before);assert.throws(()=>x.store.theaterInvitationAction(a,{action:'__proto__',requestId:x.request()}),{code:'THEATER_INVITE_ACTION'});
});

test('versioned local spam limits count new invitations, not replays; duplicate pending targets cannot be spammed',t=>{
  const x=fixture(t),{a,b,room}=setup(x),requestId=x.request(),sent=send(x,a,b,room,{requestId});for(let i=0;i<8;i++)assert.equal(send(x,a,b,room,{requestId}).replayed,true);assert.throws(()=>send(x,a,b,room),{code:'THEATER_INVITE_PENDING'});answer(x,a,sent.invitation,'cancel');
  for(let i=1;i<5;i++){const invite=send(x,a,b,room);answer(x,a,invite.invitation,'cancel');}assert.throws(()=>send(x,a,b,room),{code:'THEATER_INVITE_RATE'});assert.equal(x.db.prepare('SELECT COUNT(*) n FROM theater_invitations').get().n,5);assert.equal(THEATER_INVITE_RULES.source,'local-theater-invite-v1');x.advance(60000);const renewed=x.store.theaterAction(a,{action:'roomJoin',storyId:'red-riding-hood',roleId:'10223'}).theater.room;assert.equal(send(x,a,b,renewed).invitation.status,'pending');
});
