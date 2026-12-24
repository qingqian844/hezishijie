import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {KNOWLEDGE_QUESTIONS} from '../server/knowledge-catalog.mjs';
import {serverFixture,noon} from './video-room-fixture.mjs';
import {DADA} from '../server/dada-fleet.mjs';

const action=['acceptWisdom','takeWisdom','giveWisdom','acceptLuck','takeLuck','giveLuck'];
const order=(step,scene=step===1?'volcano':step===4?'mouth':'treeHouse')=>
  ({action:action[step],server:1,scene,step,requestId:randomUUID(),confirmed:true});
async function passenger(t,night){
  const f=await serverFixture(t);
  let current=noon+(night?13:0)*3600000;
  const advance=delta=>f.advance(current+=delta);
  advance(0);
  const a=f.create('小帆船'),c=await a.connect();
  // Game time advances between stops. The socket's scene-change budget
  // uses elapsed wall time and retains its normal five-entry burst.
  const join=c.join,first=Date.now();let count=0;
  c.join=async scene=>{
    const wait=first+(++count-5)*1040-Date.now();
    if(wait>0)await new Promise(resolve=>setTimeout(resolve,wait));
    return join(scene);
  };
  const get=async()=>(await a.request('/api/panda-eggs')).panda;
  const post=body=>a.post(body,'/api/panda-eggs/action');
  async function accept(){
    await c.join('treeHouse');assert.equal((await post(order(0))).status,200);
    for(let i=0;i<3;i++){
      advance(180000);
      const {question:q}=await a.request('/api/knowledge');
      const optionId=KNOWLEDGE_QUESTIONS.find(r=>r.prompt===q.prompt).answer;
      const r=await a.post({requestId:randomUUID(),questionId:q.id,optionId},'/api/knowledge/answer');
      assert.equal(r.profile.pandaStory.correct,i+1);
    }
    await c.join('volcano');assert.equal((await post(order(1))).panda.held,'12801');
    await c.join('treeHouse');assert.equal((await post(order(2))).panda.step,3);
    const q=order(3);assert.equal((await post(q)).panda.step,4);
    assert.ok((await post(q)).replayed);
  }
  async function board(){
    await c.join('matou');
    if(a.profile.outfit?.hat!=='swim')assert.equal((await a.post({item:'swim',days:1,requestId:randomUUID()})).status,200);
    const from=c.events.length;
    await c.join('dada');
    const {state}=await c.wait('quay',q=>q.state.phase==='boarding',from);
    assert.equal(state.monster,!night);assert.equal(state.id,current+DADA.boarding);return state;
  }
  async function jump(){
    const {ticket}=await a.post({gameId:'gotomouth'},'/api/rewards/start');
    assert.ok(ticket);
    return score=>a.post({ticket,score},'/api/rewards/claim');
  }
  return {a,c,get,post,accept,advance,board,jump};
}

test('寻找幸运蛋 · 夜航不用打章鱼，落地后变身，从真实丛林开局，达到 20000 仍要继续跳',async t=>{
  const {a,c,get,post,accept,advance,board,jump}=await passenger(t,true);
  await accept();
  const boat=await board();advance(DADA.boarding+DADA.travel);
  await c.join('beach');
  const page=await get();
  assert.equal(page.passage?.departure,boat.id);assert.equal(page.passage.landed,boat.id+DADA.travel);
  assert.equal(page.passage.score,null);assert.equal('round_id' in page.passage,false);
  await c.join('dinosaur');
  const sleeping=await a.post({claim:'avatar'},'/api/claims');
  assert.ok(sleeping.sleep);advance(61000);
  assert.equal((await a.post({action:'finish',ticket:sleeping.sleep.ticket},'/api/claims/avatar')).status,200);
  const wrong=await jump();advance(6000);await c.join('forest');await wrong(23000);
  assert.equal((await get()).passage.climbed,null);
  const edge=await jump();advance(5010);assert.equal((await edge(20000)).status,200);
  assert.equal((await get()).passage.climbed,null);
  const final=await jump(),coins=a.profile.coins;
  const early=await final(20001);assert.equal(early.status,409);
  assert.equal((await get()).passage.climbed,null);advance(5100);
  const ok=await final(20001);assert.equal(ok.status,200);
  assert.equal(ok.profile.pandaStory.passage.score,20001);assert.equal(ok.reward.coins,0);
  assert.notEqual((await final(20001)).status,200);
  assert.equal((await post(order(4))).status,409);
  await c.join('mouth');
  for(const patch of [{server:2},{score:40000},{item:'12803'},{trip:boat.id},{confirmed:false}]){
    assert.ok([400,409].includes((await post({...order(4),...patch})).status));
  }
  const take=order(4),[x,y]=await Promise.all([post(take),post(take)]);
  assert.deepEqual(x.receipt,y.receipt);assert.notEqual(x.replayed,y.replayed);
  assert.equal(x.panda.held,'12803');assert.deepEqual(x.panda.delivered,['12801']);
  c.ws.close();const resumed=await a.connect();await resumed.join('mouth');
  assert.equal((await get()).held,'12803');assert.equal((await post(order(4))).status,409);
  await resumed.join('treeHouse');const give=order(5);
  const done=await post(give);assert.equal(done.panda.held,null);
  assert.deepEqual(done.panda.delivered,['12801','12803']);
  assert.ok((await post(give)).replayed);assert.equal((await post(order(5))).status,409);
  assert.equal(a.profile.coins,coins);
});

test('寻找幸运蛋 · 提前跳船、白天沉船、直接抵达龙嘴均没有乘船凭据',async t=>{
  const {c,accept,board,advance,get,post}=await passenger(t,false);
  await accept();await board();advance(DADA.boarding+DADA.travel-1);
  await c.join('beach');assert.equal((await get()).passage,null);
  await c.join('mouth');assert.equal((await post(order(4))).status,409);
  advance(DADA.interval);await board();advance(DADA.boarding+DADA.travel);
  const lost=await c.wait('quay',p=>p.state.phase==='arrived'&&p.state.destination==='matou');
  assert.equal(lost.state.shipHp,0);
  await c.join('beach');assert.equal((await get()).passage,null);
  await c.join('mouth');assert.equal((await post(order(4))).status,409);
});

test('寻找幸运蛋 · 登船前必须先领委托，夜航提前一毫秒没有抵达，重连后在下一个航次继续',async t=>{
  const {a,c,accept,board,advance,get}=await passenger(t,true);
  await board();advance(DADA.boarding+DADA.travel);await c.join('beach');
  await accept();assert.equal((await get()).passage,null);
  advance(DADA.interval);await board();advance(DADA.boarding+DADA.travel-1);
  await c.join('beach');assert.equal((await get()).passage,null);
  advance(DADA.interval);const boat=await board();c.ws.close();
  const resumed=await a.connect();await resumed.join('dada');
  advance(DADA.boarding+DADA.travel);await resumed.join('beach');
  assert.equal((await get()).passage?.departure,boat.id);
});
