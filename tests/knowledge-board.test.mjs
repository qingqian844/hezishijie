import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {KNOWLEDGE_QUESTIONS} from '../server/knowledge-catalog.mjs';
import counter from './helpers/scene-counter.cjs';

function fixture(t){
  const world=sceneActivity(t),{store,db}=world;
  const a=world.player('大眼镜','coffee'),b=world.player('阿春','ranch');
  const read=(p=a)=>store.getKnowledgeBoard(p.account,p.context);
  const take=p=>{
    const q=store.getKnowledge(p.account);
    const key=db.prepare('SELECT question_key FROM knowledge_attempts WHERE id=?').get(q.question.id).question_key;
    const row=KNOWLEDGE_QUESTIONS.find(v=>v.id===key);
    const body={questionId:q.question.id,optionId:row.answer,requestId:randomUUID()};
    const send=(payload=body)=>store.answerKnowledge(p.account,payload);
    return {body,send,q,miss:()=>send({...body,optionId:row.options.find(o=>o.id!==row.answer).id})};
  };
  return {...world,a,b,take,read};
}

test('牛盒榜 · 只读、不发题、不收自报名次，当前会话在本服才能看',async t=>{
  const x=fixture(t),api=await activityApi(t,x),{a,b,db,actors,read,take}=x;
  const path='knowledge/board';
  assert.equal((await api(null,path)).status,401);
  for(const suffix of ['?account='+b.account,'?server=2','?score=9'])assert.equal((await api(a,path+suffix)).status,400);
  assert.equal((await api(a,path,{score:10})).status,405);
  const before=a.profile(),reply=await api(a,path);
  assert.equal(reply.status,200);assert.equal(reply.correct.best,null);assert.deepEqual(reply.first.rows,[]);
  assert.deepEqual(before,a.profile());
  for(const table of ['knowledge_attempts','knowledge_rounds','knowledge_shared_state','knowledge_receipts'])
    assert.equal(db.prepare('SELECT count(*) n FROM '+table).get().n,0);
  const bq=take(b);bq.send();
  const next=await api(a,path);
  assert.deepEqual(next.correct.rows,[{name:'阿春',mine:false,place:1,score:1}]);
  assert.deepEqual(next.correct,next.first);
  for(const k of [b.account,b.context.sessionId,bq.body.requestId,bq.q.round.id,bq.body.questionId,'optionId','answer','coins','inventory'])
    assert.ok(!JSON.stringify(next).includes(k));
  const live=actors.get(a.account);
  for(const change of [{server:2},{scene:'ranch'},{sessionId:'old'}]){
    actors.set(a.account,{...live,...change});
    assert.throws(()=>read(),{code:'KNOWLEDGE_ROOM'});
  }
  actors.delete(a.account);assert.equal((await api(a,path)).status,409);
});

test('牛盒榜 · 每轮多人答对但只有一个抢答冠军，错题、超时、原回执重试、换服及个人旧题不混入',t=>{
  const {a,b,take,read,tick,store,db,actors,filename,now}=fixture(t);
  const aq=take(a),bq=take(b);bq.send();tick(3);aq.send();aq.send();
  aq.send({...aq.body,requestId:randomUUID()});
  assert.deepEqual(read().correct.rows.map(r=>r.name),['阿春','大眼镜']);
  assert.equal(read().first.best,null);assert.equal(read().correct.best.place,2);
  tick(20000);take(a).miss();const late=take(b);tick(20000);late.send();
  assert.deepEqual(read(b).correct.best,{place:1,score:1});
  take(a).send();
  assert.deepEqual(read().correct.best,{place:1,score:2});assert.deepEqual(read().first.best,{place:2,score:1});
  a.visit('book',2);assert.equal(read().correct.best,null);take(a).send();
  assert.deepEqual(read().correct.best,{score:1,place:1});
  assert.equal(read(b).correct.rows[0].score,2);
  a.visit('coffee');store.updateProfile(a.account,{name:'别名'});
  db.prepare(`INSERT INTO knowledge_attempts(id,account,question_key,started_at,expires_at,status,answered_at)
    VALUES(?,?,'andes',?,?,'correct',?)`).run(randomUUID(),a.account,now(),now()+20000,now());
  const saved=read(b);assert.equal(saved.correct.rows[0].name,'别名');assert.equal(saved.correct.rows[0].score,2);
  const reopened=createStore({filename,getLiveActor:key=>actors.get(key),now});
  try{assert.deepEqual(reopened.getKnowledgeBoard(b.account,b.context),saved);}finally{reopened.close();}
  store.blockFriend(b.account,a.account);
  assert.equal(read().correct.rows.length,1);assert.equal(read(b).first.rows.length,1);
  assert.equal(read().first.best.place,1);tick(20000);assert.equal(take(b).q.previousWinnerProfile,null);
  store.unblockFriend(b.account,a.account);assert.deepEqual(read(b),saved);
});

test('牛盒榜 · 每日前二十次有奖励，之后仍计成绩；前十以外返回本人实际名次，删号不让后来者补冠军',t=>{
  const {a,b,take,read,tick,db,player}=fixture(t);
  const other=[b,...Array.from('一二三四五六七八九十',n=>player('小牛'+n,'book'))];
  const coins=b.profile().coins;
  for(let i=0;i<21;i++){
    const entry=take(b),answer=entry.send();assert.equal(answer.result.rewardCoins,i<20?10:0);tick(20000);
  }
  assert.equal(b.profile().coins,coins+200);assert.equal(read(b).first.best.score,21);
  for(const p of other){take(p).send();tick(1);}
  take(a).send();
  assert.equal(read().correct.rows.length,10);assert.equal(read().correct.best.place,12);
  assert.equal(read().first.best,null);assert.equal(read(b).first.best.score,22);
  db.prepare('DELETE FROM users WHERE account=?').run(b.account);
  assert.equal(read().correct.best.place,11);assert.deepEqual(read().first.rows,[]);
});

test('牛盒榜 · 触屏和键盘切换，刷新不发题；旧页与迟到成绩不能泄漏到新服或继续操作',async t=>{
  const {a,b,take,read,store}=fixture(t);
  take(a).send();take(b).send();
  const start=()=>counter('bulls','coffee','',{},a.profile());
  const ui=start();assert.equal(ui.requests[0].url,'/api/knowledge/board');
  const state=read();await ui.reply(state);
  const summary=()=>ui.elements.find(e=>e.isConnected&&e.className==='summary').textContent;
  assert.match(summary(),/1 名/);assert.equal(ui.btn('答对榜').attrs['aria-pressed'],'true');
  ui.events.keydown({key:'ArrowRight',target:ui.btn('答对榜'),preventDefault(){}});
  assert.equal(ui.btn('抢答榜').attrs['aria-pressed'],'true');assert.match(summary(),/1 次/);
  ui.btn('刷新榜单').click();ui.btn('刷新榜单').click();assert.equal(ui.pending.length,1);
  store.blockFriend(b.account,a.account);ui.events['box:social']({detail:{type:'social-changed'}});
  assert.ok(ui.requests[1].signal.aborted);await ui.reply(state);
  assert.ok(!ui.elements.some(n=>n.isConnected&&n.textContent==='阿春'));await ui.reply(read());
  assert.equal(ui.btn('抢答榜').attrs['aria-pressed'],'true');ui.btn('去答题').click();
  assert.equal(ui.messages.at(-1).destination,'knowledge');assert.equal(ui.messages.at(-1).target.server,1);
  assert.ok(ui.requests.every(r=>!r.method&&r.adoptProfile===false));assert.equal(ui.adopted.length,0);
  for(const bad of [{account:b.account},{server:2},{scene:'4'},{first:state.correct},
    {correct:{...state.correct,best:null}},{first:{best:null,rows:[null]}}]){
    const u=start();await u.reply({...read(),...bad});assert.equal(u.btn('抢答榜').disabled,true);
    assert.ok(!u.elements.some(n=>n.isConnected&&n.textContent==='阿春'));u.btn('返回').click();
  }
  const v=start();v.owner.server++;v.events['box:profile']();
  assert.ok(v.requests[0].signal.aborted);await v.reply(state);assert.equal(v.btn('去答题'),undefined);
  assert.equal(v.messages.at(-1).type,'box-world-close-game');
});
