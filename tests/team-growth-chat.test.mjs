import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {teamFixture} from './team-growth-fixture.mjs';
const denied=(fn,code)=>assert.throws(fn,{code});
const send=(x,a,id,text='堂里见')=>x.store.sendTeamChat(a,{teamId:id,requestId:randomUUID(),text});

test('real members in different scenes and stations share one hall channel; outsiders never read or send',t=>{
  const x=teamFixture(t),a=x.user(),b=x.user('2222222'),c=x.user('3333333'),id=x.create(a);x.join(b,id,a);x.update(a,{scene:'farm',server:2});x.update(b,{scene:'coffee',server:7});
  const result=send(x,a,id);assert.deepEqual(result.notifyAccounts,[a,b]);const view=x.store.getTeamChat(b,{teamId:id});assert.equal(view.messages.length,1);assert.equal(view.messages[0].sender.account,a);assert.equal(view.messages[0].text,'堂里见');assert.equal(view.unread,1);
  denied(()=>x.store.getTeamChat(c,{teamId:id}),'TEAM_MEMBERSHIP_REQUIRED');denied(()=>send(x,c,id),'TEAM_MEMBERSHIP_REQUIRED');assert.equal(x.profile(a).coins,100000);
});

test('send nonce is permanent, normalized text is displayed literally, conflicting reuse is rejected',t=>{
  const x=teamFixture(t,{persistent:true}),a=x.user(),id=x.create(a),body={teamId:id,requestId:randomUUID(),text:' <img src=x>\u0000 '},first=x.store.sendTeamChat(a,body),other=x.connect();assert.equal(first.message.text,'<img src=x>');
  other.rebuild();assert.equal(other.store.sendTeamChat(a,body).message.id,first.message.id);assert.equal(x.one('SELECT count(*) n FROM team_chat_messages').n,1);denied(()=>other.store.sendTeamChat(a,{...body,text:'另一个正文'}),'TEAM_CHAT_REQUEST_CONFLICT');
  denied(()=>x.store.sendTeamChat(a,{...body,account:'2222222'}),'TEAM_GROWTH_FIELDS');denied(()=>send(x,a,id,'字'.repeat(121)),'TEAM_CHAT_TEXT');
});

test('read cursors are monotone, exact hall messages only, and own sends are excluded from unread',t=>{
  const x=teamFixture(t),a=x.user(),b=x.user('2222222'),c=x.user('3333333'),id=x.create(a),other=x.create(c,'别的堂');x.join(b,id,a);const first=send(x,a,id);x.advance(1500);const second=send(x,a,id);const outside=send(x,c,other);
  assert.equal(x.store.getTeamChat(a,{teamId:id}).unread,0);assert.equal(x.store.getTeamChat(b,{teamId:id}).unread,2);x.store.markTeamChatRead(b,{teamId:id,throughId:second.message.id});assert.equal(x.store.getTeamChat(b,{teamId:id}).unread,0);assert.equal(x.store.markTeamChatRead(b,{teamId:id,throughId:first.message.id}).throughId,second.message.id);
  denied(()=>x.store.markTeamChatRead(b,{teamId:id,throughId:outside.message.id}),'TEAM_CHAT_MESSAGE');
});

test('leaving, removal and disband revoke channel access immediately; rejoin does not restore an office or old history',t=>{
  const x=teamFixture(t),a=x.user(),b=x.user('2222222'),id=x.create(a);x.join(b,id,a);send(x,a,id);x.store.teamAction(b,{action:'leave'});denied(()=>x.store.getTeamChat(b,{teamId:id}),'TEAM_MEMBERSHIP_REQUIRED');denied(()=>send(x,b,id),'TEAM_MEMBERSHIP_REQUIRED');x.advance(1);x.join(b,id,a);assert.equal(x.store.getTeamChat(b,{teamId:id}).messages.length,0);
  x.store.teamAction(a,{action:'kick',target:b});denied(()=>x.store.getTeamChat(b,{teamId:id}),'TEAM_MEMBERSHIP_REQUIRED');x.store.teamAction(a,{action:'buyDisbandToken'});x.store.teamAction(a,{action:'disband',confirmed:true});denied(()=>x.store.getTeamChat(a,{teamId:id}),'TEAM_MEMBERSHIP_REQUIRED');
});

test('moderation CAS retracts only the committed sender/text/hall and every member sees the tombstone',t=>{
  const x=teamFixture(t),a=x.user(),b=x.user('2222222'),id=x.create(a);x.join(b,id,a);const body={teamId:id,requestId:randomUUID(),text:'待审核正文'},result=x.store.sendTeamChat(a,body),job={account:a,text:body.text,context:{field:'teamChat',id:result.message.id,teamId:id}};
  assert.equal(x.store.retractTeamChat({...job,text:'错误正文'}).notifyAccounts.length,0);const changed=x.transaction(()=>x.store.retractTeamChat(job));assert.deepEqual(changed.notifyAccounts,[a,b]);assert.equal(x.store.getTeamChat(b,{teamId:id}).messages[0].text,'[内容已撤回]');assert.equal(x.store.getTeamChat(b,{teamId:id}).messages[0].retracted,true);const retry=x.store.sendTeamChat(a,body);assert.equal(retry.replayed,true);assert.equal(retry.message.text,'[内容已撤回]');
});

test('rate limits and insert failure preserve message count, revision and retry nonce',t=>{
  const x=teamFixture(t),a=x.user(),id=x.create(a);send(x,a,id);denied(()=>send(x,a,id),'TEAM_CHAT_FAST');x.advance(1500);const body={teamId:id,requestId:randomUUID(),text:'原编号重试'};
  x.db.exec("CREATE TRIGGER fail_team_chat BEFORE INSERT ON team_chat_messages BEGIN SELECT RAISE(ABORT,'isolated-chat-failure');END;");assert.throws(()=>x.store.sendTeamChat(a,body),/isolated-chat-failure/);assert.equal(x.store.getTeamChat(a,{teamId:id}).revision,1);x.db.exec('DROP TRIGGER fail_team_chat');assert.equal(x.store.sendTeamChat(a,body).replayed,false);assert.equal(x.one('SELECT count(*) n FROM team_chat_messages').n,2);
});
