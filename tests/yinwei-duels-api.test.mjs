import test from 'node:test';
import assert from 'node:assert/strict';
import {duelFixture} from './helpers/yinwei-duels-fixture.mjs';
import {YINWEI_DUEL_RULES as R} from '../server/yinwei-duels-catalog.mjs';

async function registered(x,name){
 const password='isolated-http-duels-54321',signup=await x.request('/api/register',{method:'POST',body:{name,password,confirmPassword:password,captcha:x.captcha()}});assert.equal(signup.status,201);
 const account=signup.data.profile.account;assert.match(signup.cookie,/^box_session=[A-Za-z0-9_-]{43}$/);await x.request('/api/logout',{method:'POST',cookie:signup.cookie,body:{}});
 const login=await x.request('/api/login',{method:'POST',body:{account,password,captcha:x.captcha()}});assert.equal(login.status,200);assert.notEqual(login.cookie,signup.cookie);
 x.scene(account);x.connect(account,login.cookie);return {account,cookie:login.cookie,oldCookie:signup.cookie};
}
const act=(x,user,body,headers={})=>x.request('/api/yinwei/duels/action',{method:'POST',cookie:user.cookie,body:{requestId:x.id(),...body},headers});
async function friends(x,a,b){const pending=await x.request('/api/friends/request',{method:'POST',cookie:a.cookie,body:{target:b.account}});assert.equal(pending.status,200);const accepted=await x.request('/api/friends/respond',{method:'POST',cookie:b.cookie,body:{requestId:pending.data.request.id,decision:'accept'}});assert.equal(accepted.status,200);}

test('isolated HTTP uses real registration/login cookies and private account-derived duel routes',async t=>{
 const x=await duelFixture(t,{http:true}),a=await registered(x,'注册挑战甲'),b=await registered(x,'注册挑战乙'),c=await registered(x,'注册局外人');
 assert.notEqual(a.account,b.account);assert.equal((await x.request('/api/yinwei/duels')).status,401);assert.equal((await x.request('/api/yinwei/duels',{cookie:a.oldCookie})).status,401);
 assert.equal((await x.request('/api/yinwei/duels?account='+b.account,{cookie:a.cookie})).status,400);assert.equal((await x.request('/api/yinwei/duels',{method:'DELETE',cookie:a.cookie,body:{}})).status,405);
 assert.equal((await act(x,a,{action:'invite',target:b.account},{Origin:'https://foreign.invalid'})).status,403);assert.equal((await act(x,a,{action:'invite',target:b.account})).status,403);
 await friends(x,a,b);const own=await x.request('/api/yinwei/duels',{cookie:a.cookie});assert.equal(own.data.yinweiDuels.account,a.account);assert.equal(own.data.yinweiDuels.opponents[0].account,b.account);
 const invited=await act(x,a,{action:'invite',target:b.account});assert.equal(invited.status,200);const id=invited.data.duel.id;
 assert.equal((await act(x,c,{action:'accept',duelId:id})).status,404);assert.equal((await act(x,a,{action:'accept',duelId:id})).status,403);assert.equal((await act(x,b,{action:'cancel',duelId:id})).status,403);
 const absent=await x.request('/api/yinwei/duels',{cookie:c.cookie});assert.equal(absent.data.yinweiDuels.current,null);assert.equal(absent.data.yinweiDuels.history.length,0);
 const accepted=await act(x,b,{action:'accept',duelId:id});assert.equal(accepted.status,200);assert.equal(accepted.data.duel.phase,'countdown');assert.deepEqual(accepted.data.duel.fighters.map(f=>f.account),[a.account,b.account]);
 assert.equal(accepted.data.duel.fighters[0].lastInputSequence,undefined);assert.equal(accepted.data.duel.fighters[1].lastInputSequence,0);assert.equal(x.count('yinwei_duel_completions'),0);
});
test('two real HTTP cookies reject spoofed actors/results and serialize concurrent inputs',async t=>{
 const x=await duelFixture(t,{http:true}),a=await registered(x,'并发挑战甲'),b=await registered(x,'并发挑战乙');await friends(x,a,b);
 for(const extra of [{account:b.account},{actor:b.account},{online:true},{server:1},{scene:'meditationRoom'},{arena:'underwater'},{winner:a.account},{damage:999},{score:999},{reward:999},{complete:true},{state:{}},{remoteAvatar:{}}])assert.equal((await act(x,a,{action:'invite',target:b.account,...extra})).status,400);
 const [first,second]=await Promise.all([act(x,a,{action:'invite',target:b.account}),act(x,b,{action:'invite',target:a.account})]);assert.deepEqual([first.status,second.status].sort(),[200,409]);assert.equal(x.count('yinwei_duels'),1);
 const invited=first.status===200?first.data.duel:second.data.duel,recipient=invited.recipient.account===b.account?b:a,challenger=recipient===b?a:b;
 const accepted=await act(x,recipient,{action:'accept',duelId:invited.id});x.advance(R.countdownMs);
 const input={action:'input',duelId:invited.id,sequence:1,input:{horizontal:1,jump:true,attack:false,skill:null}};
 const concurrent=await Promise.all([act(x,challenger,input),act(x,challenger,input)]);assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,409]);
 const body={...input,sequence:2,requestId:x.id()},same=await Promise.all([act(x,challenger,body),act(x,challenger,body)]);assert.ok(same.every(r=>r.status===200));assert.equal(same.filter(r=>r.data.replayed).length,1);
 assert.equal((await act(x,challenger,{...body,input:{...input.input,horizontal:-1}})).status,409);assert.equal((await act(x,challenger,{...input,sequence:4})).status,409);
 const read=await x.request('/api/yinwei/duels',{cookie:recipient.cookie});assert.equal(read.data.yinweiDuels.account,recipient.account);assert.equal(read.data.yinweiDuels.current.fighters.find(f=>f.account===challenger.account).lastInputSequence,undefined);assert.equal(accepted.data.duel.receipt,null);
});
test('same-IP two-cookie HTTP controls run a full natural duel with private receipts and no assets',async t=>{
 const x=await duelFixture(t,{http:true}),a=await registered(x,'完整挑战甲'),b=await registered(x,'完整挑战乙');await friends(x,a,b);
 const beforeA=x.world.getProfile(a.account),beforeB=x.world.getProfile(b.account),invited=await act(x,a,{action:'invite',target:b.account}),id=invited.data.duel.id;assert.equal((await act(x,b,{action:'accept',duelId:id})).status,200);x.advance(R.countdownMs);
 let seqA=0,seqB=0,done;
 for(let i=0;i<100;i++){
  const results=await Promise.all([act(x,a,{action:'input',duelId:id,sequence:++seqA,input:{horizontal:1,jump:false,attack:i>=20,skill:null}}),act(x,b,{action:'input',duelId:id,sequence:++seqB,input:{horizontal:-1,jump:false,attack:false,skill:null}})]);assert.ok(results.every(r=>r.status===200));
  x.advance(100);const read=await x.request('/api/yinwei/duels',{cookie:a.cookie});assert.equal(read.status,200);if(!read.data.yinweiDuels.current){done=read.data.yinweiDuels.history[0];break;}
 }
 assert.equal(done?.status,'completed');assert.equal(done.winner,a.account);assert.equal(done.receipt.outcome,'won');const other=await x.request('/api/yinwei/duels',{cookie:b.cookie});assert.equal(other.data.yinweiDuels.history[0].receipt.outcome,'lost');assert.notEqual(other.data.yinweiDuels.history[0].receipt.id,done.receipt.id);
 assert.equal(x.count('yinwei_duel_completions'),2);assert.equal(x.count('duel_test_hook_receipts'),2);assert.deepEqual(x.world.getProfile(a.account),beforeA);assert.deepEqual(x.world.getProfile(b.account),beforeB);
 assert.equal((await act(x,a,{action:'input',duelId:id,sequence:++seqA,input:{horizontal:0,jump:false,attack:false,skill:null}})).status,409);assert.equal(x.count('yinwei_duel_completions'),2);
});
test('logout/revoked Cookie immediately disconnects pending HTTP duel without task receipt',async t=>{
 const x=await duelFixture(t,{http:true}),a=await registered(x,'断线挑战甲'),b=await registered(x,'断线挑战乙');await friends(x,a,b);const invited=await act(x,a,{action:'invite',target:b.account});
 assert.equal((await x.request('/api/logout',{method:'POST',cookie:b.cookie,body:{}})).status,200);assert.equal((await act(x,b,{action:'accept',duelId:invited.data.duel.id})).status,401);
 const read=await x.request('/api/yinwei/duels',{cookie:a.cookie});assert.equal(read.data.yinweiDuels.current,null);assert.equal(read.data.yinweiDuels.history[0].status,'disconnected');assert.equal(x.count('yinwei_duel_completions'),0);
});
