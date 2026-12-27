import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createGameServer} from '../server/index.mjs';
import {hashPassword,sessionCookie} from '../server/auth.mjs';
import {hashToken,newToken} from '../server/auth.mjs';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const fixturePasswordHash=await hashPassword('Unit-only-Password7!');

async function fixture(options={}){
  let time=1800000000000;
  const game=await createGameServer({dataFile:options.filename||':memory:',moderation:false,now:()=>time,gameAi:{provider:async()=>({x:7,y:7}),...options},apiOptions:{rateLimits:false}});
  const address=await game.listen(0),origin='http://127.0.0.1:'+address.port;
  let a,b,session;
  try{a=game.store.createUser({name:'AI验收甲',passwordHash:fixturePasswordHash});b=game.store.createUser({name:'AI验收乙',passwordHash:fixturePasswordHash});session=game.store.createSession(a.account);}catch(error){await game.close();throw error;}
  const authCookie=sessionCookie(session.token,{secure:false}).split(';')[0];
  async function request(path,body,extra={}){
    const response=await fetch(origin+path,{method:body===undefined?'GET':'POST',headers:{Cookie:authCookie,Origin:origin,...(body===undefined?{}:{'Content-Type':'application/json'}),...extra},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:response.status,body:await response.json()};
  }
  return {game,a,b,origin,session,cookie:authCookie,request,advance:ms=>{time+=ms;},close:()=>game.close()};
}
const action=(s,action,extra={})=>({action,gameId:s.id,revision:s.revision,...extra});
async function localWin(f){
  let response=await f.request('/api/gomoku/action',{action:'start',mode:'local',human:1}),s=response.body.gomoku;
  f.advance(10001);
  for(const [x,y]of [[0,0],[0,1],[1,0],[1,1],[2,0],[2,1],[3,0],[3,1],[4,0]]){
    response=await f.request('/api/gomoku/action',action(s,'move',{x,y}));assert.equal(response.status,200);s=response.body.gomoku;
  }
  return response;
}

test('new API requires same-origin authentication and only exposes existing kinds in their scene',async()=>{
  const f=await fixture();try{
    assert.equal((await f.request('/api/gomoku',undefined,{Cookie:''})).status,401);
    assert.equal((await f.request('/api/gomoku/action',{action:'start',mode:'ai',human:1},{Origin:'https://bad.invalid'})).status,403);
    assert.equal((await f.request('/api/gomoku?account='+f.b.account)).status,400);
    assert.equal((await f.request('/api/game-ai/decision',{kind:'gomoku',input:{}})).status,400);
    assert.equal((await f.request('/api/game-ai/decision',{kind:'soccer',input:{}})).status,403);
    assert.equal((await f.request('/api/game-ai/decision',{kind:'draw-guess',input:{word:'hidden'}})).status,400);
  }finally{await f.close();}
});
test('real service chooses a legal server computer move; client board/winner cannot enter state',async()=>{
  let seen;const f=await fixture({provider:async(kind,input)=>{seen={kind,input};return {x:7,y:7};}});try{
    let r=await f.request('/api/gomoku/action',{action:'start',mode:'ai',human:2}),s=r.body.gomoku;
    assert.equal((await f.request('/api/gomoku/action',action(s,'move',{x:1,y:1}))).status,409);
    assert.equal((await f.request('/api/gomoku/action',{...action(s,'think'),winner:2,board:[]})).status,400);
    r=await f.request('/api/gomoku/action',action(s,'think'));assert.equal(r.status,200);
    assert.equal(seen.kind,'gomoku');assert.equal(seen.input.color,1);assert.equal(r.body.gomoku.board[7][7],1);assert.equal(r.body.gomoku.ai.source,'model');
    assert.equal(f.game.store.getProfile(f.a.account).coins,3000);
    assert.equal((await f.request('/api/rewards/start',{gameId:'gomoku'})).body.code,'SERVER_GAME_REQUIRED');
  }finally{await f.close();}
});
test('invalid model output falls back on the server and is explicitly marked without adding rewards',async()=>{
  const f=await fixture({provider:async()=>({x:900,y:2,coins:999})});try{
    const s=(await f.request('/api/gomoku/action',{action:'start',mode:'ai',human:2})).body.gomoku;
    const r=await f.request('/api/gomoku/action',action(s,'think'));assert.equal(r.status,200);assert.equal(r.body.gomoku.history.length,1);assert.equal(r.body.gomoku.ai.source,'fallback');assert.equal(r.body.gomoku.ai.reason,'invalid_response');
    assert.equal(f.game.store.getProfile(f.a.account).coins,3000);
  }finally{await f.close();}
});
test('new game invalidates an actual pending model request; the late result cannot touch the replacement',async()=>{
  let release,startedResolve;const started=new Promise(r=>{startedResolve=r;});
  const f=await fixture({provider:()=>new Promise(resolve=>{release=resolve;startedResolve();})});try{
    const s=(await f.request('/api/gomoku/action',{action:'start',mode:'ai',human:2})).body.gomoku;
    const held=f.request('/api/gomoku/action',action(s,'think'));await started;
    const next=(await f.request('/api/gomoku/action',{action:'start',mode:'local',human:1})).body.gomoku;
    release({x:7,y:7});assert.equal((await held).status,409);
    const after=(await f.request('/api/gomoku')).body.gomoku;assert.equal(after.id,next.id);assert.equal(after.history.length,0);
  }finally{await f.close();}
});
test('revoked original session is rechecked after model await even when the same account logs in again',async()=>{
  let release,startedResolve;const started=new Promise(r=>{startedResolve=r;});
  const f=await fixture({provider:()=>new Promise(resolve=>{release=resolve;startedResolve();})});try{
    const s=(await f.request('/api/gomoku/action',{action:'start',mode:'ai',human:2})).body.gomoku;
    const held=f.request('/api/gomoku/action',action(s,'think'));await started;
    f.game.store.deleteSession(f.cookie);f.game.store.createSession(f.a.account);release({x:7,y:7});
    assert.equal((await held).status,401);const after=f.game.store.getGomoku(f.a.account).gomoku;assert.equal(after.history.length,0);assert.equal(after.thinking,false);
  }finally{await f.close();}
});
test('moving to a new scene while AI is thinking prevents its old scoped result',async()=>{
  let release,startedResolve;const started=new Promise(r=>{startedResolve=r;});
  const f=await fixture({provider:()=>new Promise(resolve=>{release=resolve;startedResolve();})});try{
    const s=(await f.request('/api/gomoku/action',{action:'start',mode:'ai',human:2})).body.gomoku;
    const held=f.request('/api/gomoku/action',action(s,'think'));await started;f.game.store.savePosition(f.a.account,{scene:'1'});release({x:7,y:7});
    assert.equal((await held).body.code,'GAME_SCOPE_CHANGED');assert.equal(f.game.store.getGomoku(f.a.account).gomoku.history.length,0);
  }finally{await f.close();}
});
test('streamed start body cannot reuse a revoked session accepted before readJson finishes',async()=>{
  const f=await fixture();try{
    let request;const held=new Promise((resolve,reject)=>{
      request=http.request(f.origin+'/api/gomoku/action',{method:'POST',headers:{Cookie:f.cookie,Origin:f.origin,'Content-Type':'application/json','Transfer-Encoding':'chunked'}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(Buffer.concat(chunks))}));});request.on('error',reject);
    });
    request.write('{"action":"start",');await new Promise(resolve=>setImmediate(resolve));f.game.store.deleteSession(f.cookie);request.end('"mode":"ai","human":1}');
    assert.equal((await held).status,401);assert.equal(f.game.store.getGomoku(f.a.account).gomoku,null);
  }finally{await f.close();}
});
test('server-derived once-only rewards count together with retained ticket games toward daily5000',async()=>{
  const f=await fixture();try{
    const otherBefore=f.game.store.getProfile(f.b.account),won=await localWin(f);
    assert.equal(won.body.gomoku.winner,1);assert.equal(won.body.gomoku.reward.coins,3);assert.equal(won.body.gomoku.reward.settled,true);
    const paid=f.game.store.getProfile(f.a.account).coins;for(let i=0;i<3;i++)await f.request('/api/gomoku');assert.equal(f.game.store.getProfile(f.a.account).coins,paid);
    for(let i=0;i<25;i++){
      f.advance(1001);const ticket=f.game.store.startReward(f.a.account,'tetris').ticket;f.advance(5001);f.game.store.claimReward(f.a.account,ticket,i===24?98:100);
    }
    assert.equal(f.game.store.getProfile(f.a.account).coins,7999);
    f.advance(1001);const refused=f.game.store.startReward(f.a.account,'tetris').ticket;f.advance(5001);assert.throws(()=>f.game.store.claimReward(f.a.account,refused,1),e=>e.code==='DAILY_REWARD_LIMIT');
    const blocked=await localWin(f);assert.equal(blocked.body.gomoku.status,'over');assert.equal(blocked.body.gomoku.reward.pending,true);assert.equal(blocked.body.gomoku.reward.code,'daily_limit');assert.equal(f.game.store.getProfile(f.a.account).coins,7999);
    assert.deepEqual(f.game.store.getProfile(f.b.account),otherBefore);
  }finally{await f.close();}
});
test('a retained pre-upgrade Gomoku score ticket cannot bypass the new server-board settlement',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'box-ai-legacy-ticket-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const filename=join(directory,'world.sqlite');
  const f=await fixture({filename}),db=new DatabaseSync(filename);try{
    // Migration fixture only: represents an unclaimed ticket issued by the old server.
    const token=newToken();db.prepare('INSERT INTO reward_tickets(token_hash,account,game_id,started_at,expires_at) VALUES(?,?,?,?,?)').run(hashToken(token),f.a.account,'gomoku',1799999980000,1800003600000);
    const before=f.game.store.getProfile(f.a.account);const response=await f.request('/api/rewards/claim',{ticket:token,score:10});
    assert.equal(response.status,403);assert.equal(response.body.code,'SERVER_GAME_REQUIRED');assert.equal(db.prepare('SELECT claimed_at FROM reward_tickets WHERE token_hash=?').get(hashToken(token)).claimed_at,null);assert.deepEqual(f.game.store.getProfile(f.a.account),before);
  }finally{db.close();await f.close();}
});
test('actual authenticated companion routes deliver bounded soccer/paint/visible-only guesses with zero coin changes',async()=>{
  const seen=[];const f=await fixture({provider:async(kind,input)=>{
    seen.push({kind,input});return kind==='soccer'?{tactic:'spread'}:kind==='draw-guess'?{guesses:['雨伞']}:{strokes:[{color:'#FF0000',width:3,points:[[.1,.2],[.4,.6]]}]};
  }});try{
    const coins=f.game.store.getProfile(f.a.account).coins;
    const guess={strokes:[{color:'#000000',width:3,points:[[0,0],[1,1]]}],width:478,height:356,wordLength:2};
    const g=await f.request('/api/game-ai/decision',{kind:'draw-guess',input:guess});assert.equal(g.status,200);assert.equal(g.body.source,'model');assert.deepEqual(seen[0],{kind:'draw-guess',input:guess});
    const p=await f.request('/api/game-ai/decision',{kind:'draw-paint',input:{word:'苹果',width:478,height:356}});assert.equal(p.status,200);assert.equal(p.body.decision.strokes.length,1);
    f.game.store.savePosition(f.a.account,{scene:'7'});
    const s=await f.request('/api/game-ai/decision',{kind:'soccer',input:{players:[{id:'bot-10',team:0,x:.2,y:.3,hasBall:false}],ball:{x:.4,y:.3},score:[0,0],remaining:180}});assert.equal(s.status,200);assert.deepEqual(s.body.decision,{tactic:'spread'});
    assert.equal(f.game.store.getProfile(f.a.account).coins,coins);
  }finally{await f.close();}
});
