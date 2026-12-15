import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './updated-site-http-integration-fixture.mjs';
import {ANTGUARD_RULES as R,createAntguardGame,settle} from '../server/antguard-engine.mjs';
test('actual HTTP antguard accepts controls on server time and settles a terminal replay once without trusting score or rewards',async t=>{
 const x=await fixture(t),actor=await x.user('灭蚁真实输入');await x.connect(actor,R.scene);const before=x.profile(actor),start={action:'start',version:R.version,requestId:x.id()},begun=await x.action(actor,'antguard',start);assert.equal(begun.status,200,JSON.stringify(begun.data));const runId=begun.data.operation.runId,snapshot=begun.data.antguard.current.snapshot,game=createAntguardGame(snapshot.seed,snapshot);
 assert.equal((await x.action(actor,'antguard',start)).data.operation.runId,runId);assert.equal(x.profile(actor).coins,before.coins);
 for(const extra of [{score:999},{coins:999},{account:'9999999'},{state:{mode:'win'}}])assert.equal((await x.action(actor,'antguard',{action:'input',version:R.version,runId,fromFrame:0,inputs:[0],...extra})).status,400);
 const early=await x.action(actor,'antguard',{action:'input',version:R.version,runId,fromFrame:0,inputs:Array(180).fill(0)});assert.equal(early.status,409);assert.equal(early.data.code,'ANTGUARD_TIME');assert.equal((await x.read(actor,'antguard')).data.antguard.current.frame,0);
 let frame=0,lastBody,last;
 while(['play','clear'].includes(game.state().mode)){
  const inputs=[];for(let i=0;i<R.maxBatch;i++){const mask=frame+i<180&&(frame+i)%30<10?12:0;if(!game.step(mask))break;inputs.push(mask);}assert.ok(inputs.length,'terminal input batch is nonempty');
  x.advance(inputs.length*17);lastBody={action:'input',version:R.version,requestId:x.id(),runId,fromFrame:frame,inputs};last=await x.action(actor,'antguard',lastBody);assert.equal(last.status,200,JSON.stringify(last.data));frame=last.data.operation.frame;assert.equal(frame,game.state().frame);assert.equal(last.data.operation.score,game.state().score);assert.ok(frame<22000,'ordinary controls eventually reach a terminal game');
 }
 assert.ok(['over','win'].includes(last.data.operation.mode));assert.equal((await x.action(actor,'antguard',lastBody)).data.replayed,true);
 const claim={action:'settle',version:R.version,requestId:x.id(),runId},done=await x.action(actor,'antguard',claim);assert.equal(done.status,200,JSON.stringify(done.data));assert.equal(done.data.operation.coins,settle(game.state().score).coin);assert.equal(x.profile(actor).coins,before.coins+done.data.operation.coins);const profile=x.profile(actor),repeat=await x.action(actor,'antguard',claim);assert.equal(repeat.status,200);assert.equal(repeat.data.replayed,true);assert.equal(repeat.data.operation.receiptId,done.data.operation.receiptId);assert.deepEqual(x.profile(actor),profile);assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM antguard_runs WHERE account=? AND status=?').get(actor.account,'settled').n,1);
});
