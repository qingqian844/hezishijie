import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,body,finishByControls,version} from './antguard-fixture.mjs';
const denied=(fn,code)=>assert.throws(fn,{code});
const begin=(x,a,c)=>x.store.antguardAction(a,body('start'),c).operation.runId;

test('real session table, current scene/server and body identity are checked before any start',t=>{
  const x=fixture(t),a=x.user(),c=x.session(a),b=x.user('2222222'),other=x.session(b),before=x.snapshot();
  denied(()=>x.store.antguardAction(a,body('start')),'ANTGUARD_SESSION');
  denied(()=>x.store.antguardAction(a,body('start'),other),'ANTGUARD_SESSION');
  denied(()=>x.store.antguardAction(a,{...body('start'),account:b},c),'ANTGUARD_FIELDS');
  for(const patch of [{scene:'1'},{server:0},{server:'1'},{visitOwner:b},{visitTeamId:7}]){x.update(a,{scene:'termitarium',server:1,visitOwner:'',visitTeamId:null,...patch});denied(()=>begin(x,a,c),'ANTGUARD_SCENE');}
  x.update(a,{scene:'termitarium',server:1,visitOwner:'',visitTeamId:null});
  x.run('UPDATE sessions SET expires_at=? WHERE token_hash=?',x.now(),c.sessionId);denied(()=>begin(x,a,c),'ANTGUARD_SESSION');
  assert.equal(x.one('SELECT count(*) n FROM antguard_runs').n,0);assert.equal(x.profile(a).coins,3000);assert.ok(before);
});

test('start is free, one active run, permanent nonce after reconstruction and body conflicts',t=>{
  const x=fixture(t),a=x.user(),c=x.session(a),request=body('start'),before=x.snapshot();
  const first=x.store.antguardAction(a,request,c),runId=first.operation.runId;assert.equal(first.antguard.current.resumable,true);assert.equal(first.antguard.current.snapshot.seed,42);assert.equal(x.snapshot(),before);
  denied(()=>begin(x,a,c),'ANTGUARD_BUSY');x.rebuild();assert.equal(x.store.antguardAction(a,request,c).operation.runId,runId);
  denied(()=>x.store.antguardAction(a,{...body('abandon',{runId}),requestId:request.requestId},c),'ANTGUARD_REQUEST_CONFLICT');
  assert.equal(x.one('SELECT count(*) n FROM antguard_runs').n,1);assert.equal(first.profile.coins,3000);
});

test('forged score/coins/state, malformed input, fast frames and skipped frame are rejected atomically',t=>{
  const x=fixture(t),a=x.user(),c=x.session(a),runId=begin(x,a,c),before=x.snapshot();
  const input=()=>body('input',{runId,fromFrame:0,inputs:[0]});
  for(const key of ['score','coins','reward','state','seed','sessionId','server','scene'])denied(()=>x.store.antguardAction(a,{...input(),[key]:999999},c),'ANTGUARD_FIELDS');
  for(const inputs of [[],[16],[-1],[1.1],['4'],Array(181).fill(0)])denied(()=>x.store.antguardAction(a,{...input(),inputs},c),'ANTGUARD_INPUT');
  denied(()=>x.store.antguardAction(a,{...input(),inputs:Array(7).fill(0)},c),'ANTGUARD_TIME');
  denied(()=>x.store.antguardAction(a,{...input(),fromFrame:1},c),'ANTGUARD_FRAME');
  denied(()=>x.store.antguardAction(a,body('settle',{runId}),c),'ANTGUARD_NOT_OVER');
  assert.equal(x.snapshot(),before);assert.equal(x.one('SELECT frame FROM antguard_runs').frame,0);
});

test('server replays an ordinary natural game, credits exactly once and preserves all other assets',t=>{
  const x=fixture(t),a=x.user(),c=x.session(a),runId=begin(x,a,c),before=x.profile(a);
  const end=finishByControls(x,a,c,runId);assert.equal(end.operation.mode,'over');assert.equal(end.operation.frame,2263);assert.equal(end.operation.score,400);
  const request=body('settle',{runId}),paid=x.store.antguardAction(a,request,c);assert.equal(paid.operation.coins,3);assert.equal(paid.profile.coins,3003);assert.deepEqual(paid.profile.inventory,before.inventory);assert.equal(paid.profile.bankCoins,before.bankCoins);
  x.rebuild();x.update(a,{scene:'home',server:2});const replay=x.store.antguardAction(a,request,c);assert.equal(replay.replayed,true);assert.equal(replay.operation.receiptId,paid.operation.receiptId);assert.equal(replay.profile.coins,3003);
  denied(()=>x.store.antguardAction(a,body('settle',{runId}),c),'ANTGUARD_FINISHED');assert.equal(x.one("SELECT count(*) n FROM antguard_requests WHERE action='settle'").n,1);
});

test('terminal ledger, wallet and nonce roll back together on persist failure',t=>{
  const x=fixture(t),a=x.user(),c=x.session(a),runId=begin(x,a,c);finishByControls(x,a,c,runId);const request=body('settle',{runId}),before=x.snapshot();x.setBroken(true);
  assert.throws(()=>x.store.antguardAction(a,request,c),/isolated persist failure/);assert.equal(x.snapshot(),before);assert.equal(x.one('SELECT status FROM antguard_runs').status,'over');assert.equal(x.one('SELECT count(*) n FROM antguard_requests WHERE request_id=?',request.requestId).n,0);
  x.setBroken(false);assert.equal(x.store.antguardAction(a,request,c).operation.coins,3);assert.equal(x.profile(a).coins,3003);
});

test('scope/session changes cannot submit inputs or collect rewards, another account never owns the run',t=>{
  const x=fixture(t),a=x.user(),c=x.session(a),b=x.user('2222222'),d=x.session(b),runId=begin(x,a,c);x.advance(1000);
  const input=body('input',{runId,fromFrame:0,inputs:[0]});
  denied(()=>x.store.antguardAction(b,input,d),'ANTGUARD_RUN');
  for(const patch of [{scene:'home'},{server:2}]){x.update(a,{scene:'termitarium',server:1,...patch});denied(()=>x.store.antguardAction(a,input,c),'ANTGUARD_SCOPE');}
  x.update(a,{scene:'termitarium',server:1});const fresh=x.session(a);denied(()=>x.store.antguardAction(a,input,fresh),'ANTGUARD_RUN_SESSION');
  const next=begin(x,a,fresh);assert.notEqual(next,runId);assert.equal(x.one('SELECT status FROM antguard_runs WHERE id=?',runId).status,'scope-left');assert.equal(x.profile(a).coins,3000);
});

test('lost input reply is permanently deduped, including a second SQLite connection and a reopened factory',t=>{
  const x=fixture(t,{persistent:true}),a=x.user(),c=x.session(a),runId=begin(x,a,c);x.advance(3000);
  const request=body('input',{runId,fromFrame:0,inputs:Array(120).fill(4)}),first=x.store.antguardAction(a,request,c),other=x.connect();
  assert.equal(other.store.antguardAction(a,request,c).replayed,true);assert.equal(other.store.getAntguard(a,c).antguard.current.frame,120);other.rebuild();assert.deepEqual(other.store.antguardAction(a,request,c).operation,first.operation);
  denied(()=>other.store.antguardAction(a,{...request,inputs:Array(120).fill(0)},c),'ANTGUARD_REQUEST_CONFLICT');assert.equal(x.one('SELECT frame FROM antguard_runs WHERE id=?',runId).frame,120);
});

test('abandon and expiry never grant coins; balance cap cannot partially settle',t=>{
  const x=fixture(t),a=x.user(),c=x.session(a),runId=begin(x,a,c),before=x.snapshot();const request=body('abandon',{runId});x.store.antguardAction(a,request,c);assert.equal(x.snapshot(),before);assert.equal(x.store.antguardAction(a,request,c).operation.coins,0);
  const next=begin(x,a,c);x.advance(2*60*60*1000);denied(()=>x.store.antguardAction(a,body('input',{runId:next,fromFrame:0,inputs:[0]}),c),'ANTGUARD_EXPIRED');assert.equal(x.profile(a).coins,3000);
  const last=begin(x,a,c);finishByControls(x,a,c,last);x.update(a,{coins:1_000_000_000});denied(()=>x.store.antguardAction(a,body('settle',{runId:last}),c),'ANTGUARD_BALANCE');assert.equal(x.profile(a).coins,1_000_000_000);assert.equal(x.one('SELECT status FROM antguard_runs WHERE id=?',last).status,'over');
});

test('trusted profile hook records the first departure and a later return cannot revive that run',t=>{
  const x=fixture(t),a=x.user(),c=x.session(a),runId=begin(x,a,c);x.update(a,{scene:'home'});assert.equal(x.store.onAntguardScopeChanged(x.profile(a)),true);x.update(a,{scene:'termitarium'});
  denied(()=>x.store.antguardAction(a,body('input',{runId,fromFrame:0,inputs:[0]}),c),'ANTGUARD_FINISHED');assert.equal(x.profile(a).coins,3000);assert.equal(x.store.onAntguardScopeChanged(x.profile(a)),false);
});
