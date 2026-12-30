import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import counter from './helpers/scene-counter.cjs';

// Exercise the actual ledger and frame without a server, saved user or browser.
function yard(t) {
  let time=Date.UTC(2026,6,1,6),live;
  const store=createStore({filename:':memory:',now:()=>time,accountNumber:()=> '7413713',
    getLiveActor:(a,c)=>a===live?.account&&c?.sessionId===live?.sessionId?live:null,drawDreamFlight:()=>0});
  t.after(()=>store.close());
  const {account}=store.createUser({name:'扭蛋云朵',passwordHash:'scrypt$memory-test'}),ctx=store.createSession(account);
  function enter(scene){
    const owner=scene==='home'?account:'';
    store.savePosition(account,{scene,server:3,visitOwner:owner});live={account,owner,scene,server:3,sessionId:ctx.sessionId};
  }
  function earn(){
    enter('home');
    const read=()=>store.getDream(account,account,ctx).dream,act=b=>store.dreamAction(account,b,ctx);
    act({action:'plant',text:'去道场',confirmed:true});
    for(let i=0;i<1000&&read().viewer.dreamValue<300;i++){
      const d=read();
      if(d.bubble)act({action:'pop',bubbleId:d.bubble.id});
      else{assert.ok(d.nextBubbleAt>time);time=d.nextBubbleAt;}
    }
    const {day,chance}=read().viewer.flight;
    assert.equal(act({action:'fly',confirmed:true,id:'capsule',cost:300,chance,day,requestId:randomUUID()}).flight.capsuleCoins,3);
    enter('meditationRoom');
  }
  function enroll(){
    enter('midao');store.yinweiMissionAction(account,{action:'guard',missionId:1});
    store.kuntaAction(account,{action:'enroll',expectedRevision:0,requestId:randomUUID()},ctx);
    enter('meditationRoom');
  }
  const read=()=>store.getFortune(account,ctx);
  const page=(hash='#dream')=>counter('fortune','meditationRoom',hash,{},store.getProfile(account));
  return {account,page,earn,enroll,read,send:b=>store.fortuneAction(account,{...b},ctx)};
}

test('梦想放飞 · 实际放飞后未登记可查余额，登记后按原价手动消费，丢单重读不再扣，同窗可回院子',async t=>{
  const a=yard(t);a.earn();
  const visitor=a.page();await visitor.reply(a.read());
  assert.match(visitor.byId('hint').textContent,/余额 3 枚.*放飞累计 3 枚.*保留/);
  assert.ok(!visitor.btn('扭一次 · 3 枚'));visitor.btn('前往密道').click();
  assert.equal(visitor.messages[0].destination,'guard');assert.equal(visitor.requests.length,1);
  a.enroll();
  const ui=a.page();assert.equal(ui.requests[0].url,'/api/fortune');await ui.reply(a.read());
  assert.equal(ui.byId('title').textContent,'隐卫扭蛋机');
  assert.match(ui.byId('hint').textContent,/战斗收入.*今天获得 0 枚.*放飞累计 3 枚/);
  ui.btn('扭一次 · 3 枚').click();ui.btn('再想想').click();assert.equal(ui.requests.length,1);
  ui.btn('扭一次 · 3 枚').click();const yes=ui.btn('确定');yes.click();yes.click();
  assert.equal(ui.requests.length,2);
  const b=ui.requests[1].body;assert.equal(b.action,'spin');assert.equal(b.id,'capsule');
  assert.equal(a.send(b).receipt.balance,0);
  ui.pending.shift().reject(Error('未收到'));await new Promise(r=>setImmediate(r));
  ui.btn('核对收据').click();assert.deepEqual(ui.requests[2].body,b);
  const result=a.send(ui.requests[2].body);assert.equal(result.replayed,true);await ui.reply(result);
  assert.match(ui.byId('hint').textContent,/上次收据.*余 0 枚/);
  assert.equal(ui.btn('还差 3 枚').disabled,true);
  assert.equal(a.read().fortune.capsules.dreamEarned,3);
  assert.equal(a.read().fortune.capsules.draws,1);
  ui.btn('刷新').click();await ui.reply(a.read());
  assert.match(ui.byId('hint').textContent,/放飞累计 3 枚/);
  ui.btn('回梦想之藤').click();const m=ui.messages[0];
  assert.deepEqual([m.type,m.rule,m.destination],['box-world:journey-go','fortune','dream']);
  assert.deepEqual({...m.target},{scene:'meditationRoom',account:a.account,server:3});
});

test('梦想放飞 · 旧收入、旧页和夏日扭蛋原样可用，异常累计、换站迟到拒收',async t=>{
  const a=yard(t);a.enroll();const empty=a.read();assert.equal(empty.fortune.capsules.dreamEarned,undefined);
  for(const hash of ['','#summer','#dream']){
    const ui=a.page(hash);await ui.reply(empty);
    if(!hash)ui.btn('扭蛋机 · 0 币').click();
    assert.equal(ui.btn('还差 3 枚').disabled,true);
    assert.equal(!!ui.btn('回梦想之藤'),hash==='#dream');
  }
  for(const n of [0,-1,1.5,'3',1,3]){
    const data=a.read();data.fortune.capsules.dreamEarned=n;
    const ui=a.page();await ui.reply(data);
    assert.match(ui.byId('hint').textContent,/未核对|没有核对/);assert.equal(ui.btn('还差 3 枚'),undefined);
  }
  const late=a.page();late.owner.server=4;late.events['box:profile']();await late.reply(empty);
  assert.equal(late.btn('回梦想之藤'),undefined);assert.equal(late.adopted.length,0);
});
