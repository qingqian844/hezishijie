import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {Worker} from 'node:worker_threads';
import {openKnowledge} from './helpers/knowledge-fixture.mjs';
const body=(q,optionId='B',requestId=randomUUID())=>({questionId:q.question.id,optionId,requestId});
function fixture(t,{file=false}={}){
 let time=Date.UTC(2026,9,7,2),x;const dir=file?mkdtempSync(join(tmpdir(),'box-shared-knowledge-')):null,filename=dir?join(dir,'world.sqlite'):':memory:';
 x=openKnowledge(filename,{now:()=>time});t.after(()=>{x.db.close();if(dir){assert.ok(resolve(dir).startsWith(resolve(tmpdir())+sep));rmSync(dir,{recursive:true,force:true});}});
 return {get x(){return x;},filename,time:()=>time,advance:ms=>time+=ms,setTime:value=>time=value,reopen(){x.db.close();x=openKnowledge(filename,{now:()=>time});}};
}
async function race(f,jobs){
 const signal=new SharedArrayBuffer(4),workers=jobs.map(job=>new Worker(new URL('./knowledge-shared-worker.mjs',import.meta.url),{workerData:{filename:f.filename,time:f.time(),signal,...job}}));
 await Promise.all(workers.map(w=>new Promise((resolve,reject)=>{w.once('message',resolve);w.once('error',reject);})));const answers=workers.map(w=>new Promise((resolve,reject)=>{w.once('message',resolve);w.once('error',reject);}));
 Atomics.store(new Int32Array(signal),0,1);Atomics.notify(new Int32Array(signal),0,workers.length);return Promise.all(answers);
}
test('same server shares a round/deadline; early next GET and late arrival cannot rotate or extend it',t=>{
 const f=fixture(t),x=f.x,a=x.user(),b=x.user('7110002'),c=x.user('7110003'),qa=x.store.getKnowledge(a);f.advance(7000);const qb=x.store.getKnowledge(b);
 assert.equal(qa.round.id,qb.round.id);assert.notEqual(qa.question.id,qb.question.id);assert.deepEqual(qa.question.options,qb.question.options);assert.equal(qa.question.prompt,qb.question.prompt);assert.equal(qb.question.expiresAt-f.time(),13000);assert.equal(qb.result,undefined);assert.equal(qb.question.answer,undefined);
 x.store.answerKnowledge(a,body(qa,'A'));const read=x.store.getKnowledge(a);assert.equal(read.round.id,qa.round.id);assert.equal(read.question.id,qa.question.id);assert.equal(read.result.status,'incorrect');assert.equal(x.db.prepare('SELECT winner_account FROM knowledge_rounds').get().winner_account,null);
 const first=x.store.answerKnowledge(b,body(qb));assert.equal(first.profile.coins,3010);const winningTime=f.time();f.setTime(winningTime-1000);const qc=x.store.getKnowledge(c);x.store.answerKnowledge(c,body(qc));
 assert.equal(x.db.prepare('SELECT winner_account FROM knowledge_rounds').get().winner_account,b);f.setTime(qa.round.expiresAt);const next=x.store.getKnowledge(a),other=x.store.getKnowledge(c);
 assert.notEqual(next.round.id,qa.round.id);assert.equal(next.round.id,other.round.id);assert.equal(next.previousWinnerProfile.account,b);assert.equal(next.previousWinnerProfile.answeredAt,winningTime);assert.match(next.previousWinner,new RegExp(b));assert.deepEqual(next.previousWinnerProfile,other.previousWinnerProfile);
});
test('scope comes from owned profile.server; switching and rejoining cannot reclaim an answer or alter either champion',t=>{
 const f=fixture(t),x=f.x,a=x.user(),b=x.user('7110002'),c=x.user('7110003');x.patch(c,p=>p.server=2);const qa=x.store.getKnowledge(a),qb=x.store.getKnowledge(b),qc=x.store.getKnowledge(c);assert.notEqual(qa.round.id,qc.round.id);
 x.patch(a,p=>p.server=2);assert.throws(()=>x.store.answerKnowledge(a,body(qa)),{code:'KNOWLEDGE_SERVER_CHANGED'});x.store.getKnowledge(a);x.patch(a,p=>p.server=1);const back=x.store.getKnowledge(a);assert.equal(back.question.id,qa.question.id);assert.equal(back.result.status,'expired');assert.equal(x.store.answerKnowledge(a,body(qa)).result.rewardCoins,0);
 const input=body(qb),first=x.store.answerKnowledge(b,input);x.store.answerKnowledge(c,body(qc));x.patch(b,p=>p.server=2);assert.deepEqual(x.store.answerKnowledge(b,input).receipt,first.receipt);
 f.advance(20000);const s1=x.store.getKnowledge(a),s2=x.store.getKnowledge(c);assert.equal(s1.previousWinnerProfile.account,b);assert.equal(s2.previousWinnerProfile.account,c);assert.equal(x.profile(b).coins,3010);
 for(const extra of [{server:2},{account:c},{winnerAccount:c},{previousWinner:c},{rewardCoins:100}])assert.throws(()=>x.store.answerKnowledge(a,{...body(s1),...extra}),{code:'UNKNOWN_FIELD'});
});
test('wrong, expired and rolled-back answers cannot claim champion; receipt and winner failures roll back the wallet',t=>{
 const f=fixture(t),x=f.x,a=x.user(),b=x.user('7110002'),qa=x.store.getKnowledge(a),qb=x.store.getKnowledge(b),input=body(qa);let before=x.snapshot();
 x.failPersist(true);assert.throws(()=>x.store.answerKnowledge(a,input),/injected knowledge/);assert.equal(x.snapshot(),before);x.failPersist(false);
 for(const [name,sql] of [['receipt',"CREATE TRIGGER shared_receipt_failure BEFORE INSERT ON knowledge_receipts BEGIN SELECT RAISE(ABORT,'shared receipt failure');END;"],['winner',"CREATE TRIGGER shared_winner_failure BEFORE UPDATE OF winner_account ON knowledge_rounds BEGIN SELECT RAISE(ABORT,'shared winner failure');END;"]]){
  x.db.exec(sql);assert.throws(()=>x.store.answerKnowledge(a,input),new RegExp('shared '+name+' failure'));assert.equal(x.snapshot(),before);x.db.exec('DROP TRIGGER shared_'+name+'_failure');
 }
 x.store.answerKnowledge(a,body(qa,'A'));x.store.answerKnowledge(b,body(qb));assert.equal(x.db.prepare('SELECT winner_account FROM knowledge_rounds').get().winner_account,b);
 f.advance(20000);const q2=x.store.getKnowledge(a);f.advance(20000);x.store.answerKnowledge(a,body(q2));assert.equal(x.db.prepare('SELECT winner_account FROM knowledge_rounds WHERE id=?').get(q2.round.id).winner_account,null);assert.equal(x.store.getKnowledge(b).previousWinnerProfile,null);
});
test('daily reward cap does not disqualify a genuine first correct player from champion',t=>{
 const f=fixture(t),x=f.x,a=x.user(),b=x.user('7110002');for(let n=0;n<20;n++){if(n)f.advance(20000);x.store.answerKnowledge(a,body(x.store.getKnowledge(a)));}f.advance(20000);
 const qa=x.store.getKnowledge(a),qb=x.store.getKnowledge(b),answer=x.store.answerKnowledge(a,body(qa));assert.equal(answer.result.rewardCoins,0);assert.equal(answer.result.rewardLimited,true);x.store.answerKnowledge(b,body(qb));f.advance(20000);assert.equal(x.store.getKnowledge(b).previousWinnerProfile.account,a);assert.equal(x.profile(a).coins,3200);
});
test('real SQLite connections elect the first successful correct receipt once and concurrent first GET creates one head',async t=>{
 const f=fixture(t,{file:true}),x=f.x,a=x.user(),b=x.user('7110002');const gets=await race(f,[{action:'get',account:a},{action:'get',account:b}]);assert.ok(gets.every(r=>!r.error));const qa=gets[0].result,qb=gets[1].result;assert.equal(qa.round.id,qb.round.id);assert.equal(x.db.prepare('SELECT count(*) n FROM knowledge_rounds').get().n,1);
 const ia=body(qa),ib=body(qb),answers=await race(f,[{account:a,body:ia},{account:b,body:ib},{account:a,body:ia}]);assert.ok(answers.every(r=>!r.error));assert.equal(x.profile(a).coins,3010);assert.equal(x.profile(b).coins,3010);assert.equal(x.db.prepare('SELECT count(*) n FROM knowledge_receipts').get().n,2);
 const elected=x.db.prepare('SELECT * FROM knowledge_rounds WHERE id=?').get(qa.round.id),first=x.db.prepare("SELECT question_id,account FROM knowledge_receipts WHERE json_extract(detail,'$.result.status')='correct' ORDER BY rowid LIMIT 1").get();assert.equal(elected.winner_account,first.account);assert.equal(elected.winner_attempt_id,first.question_id);
 f.advance(20000);const next=x.store.getKnowledge(a);assert.equal(next.previousWinnerProfile.account,first.account);
});
test('restarts, late reads, nickname changes and successful nonce replay preserve shared winners and original deadlines',t=>{
 const f=fixture(t,{file:true}),a=f.x.user(),b=f.x.user('7110002'),qa=f.x.store.getKnowledge(a),qb=f.x.store.getKnowledge(b),name=f.x.profile(a).name,input=body(qa),first=f.x.store.answerKnowledge(a,input);
 f.advance(6000);f.reopen();assert.equal(f.x.store.getKnowledge(b).question.expiresAt,qb.question.expiresAt);assert.equal(f.x.store.getKnowledge(a).result.rewardCoins,0);f.x.patch(a,p=>p.name='之后改名');f.advance(86400000);f.reopen();const next=f.x.store.getKnowledge(b);
 assert.equal(next.previousWinnerProfile.account,a);assert.equal(next.previousWinnerProfile.name,name);assert.deepEqual(f.x.store.answerKnowledge(a,input).receipt,first.receipt);assert.equal(f.x.profile(a).coins,3010);assert.equal(f.x.store.getKnowledge(b).round.id,next.round.id);
});
test('legacy pending tickets expire on migration while successful personal receipts and balances are retained',t=>{
 const f=fixture(t,{file:true}),x=f.x,a=x.user(),pending=randomUUID(),settled=randomUUID(),requestId=randomUUID(),receiptId=randomUUID(),time=f.time(),result={status:'correct',correctOptionId:'B',explanation:'原成功回执',rewardCoins:10},receipt={id:receiptId,requestId,questionId:settled,answeredAt:time,result};
 // Simulate the old schema by removing only empty shared tables and the new
 // column before inserting actual old-layout rows, never production records.
 x.db.exec('DROP INDEX knowledge_round_participant; DROP TABLE knowledge_shared_state; DROP TABLE knowledge_rounds; ALTER TABLE knowledge_attempts DROP COLUMN round_id;');
 x.db.prepare('INSERT INTO knowledge_attempts(id,account,question_key,started_at,expires_at,status,answered_at,reward_coins,reward_day) VALUES(?,?,?,?,?,?,?,?,?)').run(settled,a,'andes',time,time+20000,'correct',time,10,'2026-10-07');
 x.db.prepare('INSERT INTO knowledge_attempts(id,account,question_key,started_at,expires_at,status) VALUES(?,?,?,?,?,?)').run(pending,a,'andes',time,time+20000,'pending');x.db.prepare('INSERT INTO knowledge_receipts VALUES(?,?,?,?,?,?,?)').run(receiptId,a,requestId,settled,(awaitHash({questionId:settled,optionId:'B'})),JSON.stringify({result,receipt}),time);x.patch(a,p=>{p.coins=3010;p.revision=1;});
 f.reopen();assert.equal(f.x.db.prepare('SELECT status FROM knowledge_attempts WHERE id=?').get(pending).status,'expired');assert.deepEqual(f.x.store.answerKnowledge(a,{questionId:settled,optionId:'B',requestId}).receipt,receipt);assert.equal(f.x.profile(a).coins,3010);assert.equal(f.x.store.answerKnowledge(a,{questionId:pending,optionId:'B',requestId:randomUUID()}).result.status,'expired');assert.equal(f.x.db.prepare('SELECT count(*) n FROM knowledge_rounds').get().n,0);assert.equal(f.x.store.getKnowledge(a).previousWinnerProfile,null);
});
function awaitHash(value){return createHash('sha256').update(JSON.stringify(value)).digest('hex');}
test('deleting a winning account never transfers its committed championship to a later answer',t=>{
 const f=fixture(t),x=f.x,a=x.user(),b=x.user('7110002'),qa=x.store.getKnowledge(a),qb=x.store.getKnowledge(b);x.store.answerKnowledge(a,body(qa));const before=x.db.prepare('SELECT winner_answered_at FROM knowledge_rounds WHERE id=?').get(qa.round.id);
 x.db.prepare('DELETE FROM users WHERE account=?').run(a);x.store.answerKnowledge(b,body(qb));const after=x.db.prepare('SELECT winner_account,winner_answered_at FROM knowledge_rounds WHERE id=?').get(qa.round.id);assert.equal(after.winner_account,null);assert.equal(after.winner_answered_at,before.winner_answered_at);f.advance(20000);assert.equal(x.store.getKnowledge(b).previousWinnerProfile,null);
});

test('same writer ticket remains valid after shared display shuffling and another read retains the accepted time',t=>{
 const f=fixture(t,{file:true}),x=f.x,a=x.user(),b=x.user('7110002');
 const first=x.store.getKnowledge(a),second=x.store.getKnowledge(b);
 assert.deepEqual(first.question.options,second.question.options);
 const correct=first.question.options.find(row=>row.text==='安第斯山脉');
 f.advance(9100);
 const answer=x.store.answerKnowledge(a,body(first,correct.id));
 assert.equal(answer.result.status,'correct');assert.equal(answer.result.answeredAt,f.time());
 assert.equal(answer.result.answeredAt,answer.receipt.answeredAt);
 const wrong=x.store.answerKnowledge(b,body(second,second.question.options.find(r=>r.id!==correct.id).id));
 assert.equal(wrong.result.correctOptionId,correct.id);
 f.advance(6000);f.reopen();
 const restored=f.x.store.getKnowledge(a);assert.equal(restored.result.answeredAt,answer.result.answeredAt);
 assert.equal(restored.result.rewardCoins,0);assert.deepEqual(restored.question.options,first.question.options);
});
