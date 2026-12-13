import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {KNOWLEDGE_QUESTIONS} from '../server/knowledge-catalog.mjs';
async function fixture(t){
 const scratch=resolve('work/test-databases');mkdirSync(scratch,{recursive:true});const directory=mkdtempSync(join(scratch,'knowledge-shared-http-')),filename=join(directory,'world.sqlite');let time=Date.UTC(2026,9,7,2),serial=7880000,store,api;
 function reopen(){store?.close();store=createStore({filename,now:()=>time,accountNumber:()=>String(++serial)});api=createApi({store,now:()=>time,rateLimits:false});}reopen();
 const server=createServer((req,res)=>api(req,res).then(ok=>{if(!ok){res.writeHead(404);res.end('{}');}}));server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
 function inspect(fn){const db=new DatabaseSync(filename);try{return fn(db);}finally{db.close();}}
 function user(name){const p=store.createUser({name,passwordHash:'scrypt$isolated-shared-knowledge'}),session=store.createSession(p.account);return {account:p.account,cookie:'box_session='+session.token};}
 async function request(who,path,{method='GET',body,headers={}}={}){const response=await fetch(origin+path,{method,headers:{...(who?{Cookie:who.cookie}:{}),...(method==='POST'?{Origin:origin,'Content-Type':'application/json'}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});return {status:response.status,body:await response.json()};}
 function answer(q){const key=inspect(db=>db.prepare('SELECT question_key FROM knowledge_attempts WHERE id=?').get(q.question.id).question_key);return KNOWLEDGE_QUESTIONS.find(row=>row.id===key).answer;}
 t.after(async()=>{await new Promise(done=>server.close(done));store.close();assert.ok(resolve(directory).startsWith(scratch+sep));rmSync(directory,{recursive:true,force:true});});
 return {get store(){return store;},user,request,inspect,answer,reopen,advance:ms=>time+=ms};
}
test('real Cookie users share only their selected server and POST cannot forge champion/owner/reward fields',async t=>{
 const x=await fixture(t),a=x.user('真实答题甲'),b=x.user('真实答题乙'),c=x.user('另一服务区');x.store.savePosition(c.account,{server:2});
 assert.equal((await x.request(null,'/api/knowledge')).status,401);assert.equal((await x.request({cookie:'box_session=invalid'},'/api/knowledge')).status,401);
 const qa=(await x.request(a,'/api/knowledge')).body,qb=(await x.request(b,'/api/knowledge')).body,qc=(await x.request(c,'/api/knowledge')).body;assert.equal(qa.round.id,qb.round.id);assert.equal(qa.question.expiresAt,qb.question.expiresAt);assert.notEqual(qa.round.id,qc.round.id);
 const body={questionId:qa.question.id,optionId:x.answer(qa),requestId:randomUUID()},before=x.store.getProfile(a.account).coins;
 for(const extra of [{account:b.account},{server:2},{winnerAccount:b.account},{winner:'录屏昵称'},{rewardCoins:100},{correct:true}]){const r=await x.request(a,'/api/knowledge/answer',{method:'POST',body:{...body,...extra}});assert.equal(r.status,400);assert.equal(r.body.code,'UNKNOWN_FIELD');}
 assert.equal((await x.request(b,'/api/knowledge/answer',{method:'POST',body})).status,404);assert.equal((await x.request(a,'/api/knowledge/answer',{method:'POST',body,headers:{Origin:'https://foreign.invalid'}})).status,403);
 const first=await x.request(a,'/api/knowledge/answer',{method:'POST',body});assert.equal(first.status,200);assert.equal(first.body.profile.coins,before+10);x.advance(20000);const next=(await x.request(b,'/api/knowledge')).body;assert.equal(next.previousWinnerProfile.account,a.account);assert.equal(next.previousWinnerProfile.name,'真实答题甲');assert.match(next.previousWinner,new RegExp(a.account));
});
test('concurrent HTTP answers reward each participant once and champion survives restart/next GET/disconnect replay',async t=>{
 const x=await fixture(t),a=x.user('共享题次甲'),b=x.user('共享题次乙'),qa=(await x.request(a,'/api/knowledge')).body,qb=(await x.request(b,'/api/knowledge')).body;
 const ia={questionId:qa.question.id,optionId:x.answer(qa),requestId:randomUUID()},ib={questionId:qb.question.id,optionId:x.answer(qb),requestId:randomUUID()},replies=await Promise.all([x.request(a,'/api/knowledge/answer',{method:'POST',body:ia}),x.request(b,'/api/knowledge/answer',{method:'POST',body:ib}),x.request(a,'/api/knowledge/answer',{method:'POST',body:ia})]);assert.ok(replies.every(r=>r.status===200));assert.equal(x.store.getProfile(a.account).coins,3010);assert.equal(x.store.getProfile(b.account).coins,3010);
 const elected=x.inspect(db=>db.prepare('SELECT winner_account FROM knowledge_rounds WHERE id=?').get(qa.round.id).winner_account),first=x.inspect(db=>db.prepare("SELECT account FROM knowledge_receipts WHERE json_extract(detail,'$.result.status')='correct' ORDER BY rowid LIMIT 1").get().account);assert.equal(elected,first);assert.equal(x.inspect(db=>db.prepare('SELECT count(*) n FROM knowledge_receipts').get().n),2);
 const early=(await x.request(a,'/api/knowledge')).body;assert.equal(early.round.id,qa.round.id);assert.equal(early.result.rewardCoins,0);x.advance(6000);x.reopen();assert.equal((await x.request(b,'/api/knowledge')).body.question.expiresAt,qb.question.expiresAt);x.advance(20000);x.reopen();const next=(await x.request(b,'/api/knowledge')).body;assert.equal(next.previousWinnerProfile.account,first);const replay=await x.request(a,'/api/knowledge/answer',{method:'POST',body:ia});assert.equal(replay.body.replayed,true);assert.deepEqual(replay.body.receipt,replies[0].body.receipt);assert.equal(x.store.getProfile(a.account).coins,3010);assert.equal((await x.request(a,'/api/knowledge')).body.round.id,next.round.id);
});
