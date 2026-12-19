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

test('万题寻兔 · 仅聚合本服有效答对数，不暴露其他玩家，不接受自报进度，也不启动题次',async t=>{
  const x=fixture(t),{a,b,take,tick,actors,db,store}=x,api=await activityApi(t,x),path='knowledge/moon';
  assert.equal((await api(null,path)).status,401);
  assert.equal((await api(a,path+'?scene=coffee')).status,400);
  assert.equal((await api(a,path,{total:10000})).status,405);
  const initial={account:a.account,server:1,scene:'coffee',mine:0,total:0,goal:10000};
  assert.deepEqual(await api(a,path),{status:200,...initial});
  assert.equal(db.prepare('SELECT count(*) n FROM knowledge_rounds').get().n,0);
  const aq=take(a),bq=take(b);bq.send();aq.send();aq.send();aq.send({...aq.body,requestId:randomUUID()});
  store.blockFriend(b.account,a.account);
  const mine=()=>store.getKnowledgeMoon(a.account,a.context);
  assert.deepEqual(mine(),{...initial,mine:1,total:2});
  const before=a.profile();tick(20000);take(a).miss();const late=take(b);tick(20000);late.send();
  db.prepare(`INSERT INTO knowledge_attempts(id,account,question_key,started_at,expires_at,status,answered_at)
    VALUES(?,?,'andes',0,20000,'correct',1)`).run(randomUUID(),a.account);
  assert.deepEqual(await api(a,path),{status:200,...initial,mine:1,total:2});
  assert.deepEqual(before,a.profile());
  a.visit('book',2);assert.deepEqual(mine(),{...initial,server:2,scene:'book'});
  take(a).send();assert.equal(mine().total,1);
  a.visit('coffee');actors.delete(a.account);assert.throws(mine,{code:'KNOWLEDGE_ROOM'});
});

test('万题寻兔 · 9999→10000→10001，已用完领奖次数也可点灯，重启后不丢题',t=>{
  const {a,b,store,db,take,tick,filename,now,actors}=fixture(t);
  const mine=()=>store.getKnowledgeMoon(a.account,a.context);
  for(let k=0;k<20;k++){take(a).send();tick(20000);}
  const coins=a.profile().coins,previous=now()-20*20000;
  db.prepare(`WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<9979)
    INSERT INTO knowledge_rounds(id,server,question_key,started_at,expires_at)
    SELECT 'moon-'||n,1,'andes',?-20000*n,?-20000*(n-1) FROM seq`).run(previous,previous);
  db.prepare(`INSERT INTO knowledge_attempts(id,account,round_id,question_key,started_at,expires_at,status,answered_at)
    SELECT 'l-'||id,?,id,question_key,started_at,expires_at,'correct',started_at+1000
    FROM knowledge_rounds WHERE id LIKE 'moon-%'`).run(b.account);
  assert.equal(mine().total,9999);
  const qa=take(a);assert.equal(qa.send().result.rewardCoins,0);qa.send();
  assert.equal(mine().total,10000);assert.equal(mine().mine,21);assert.equal(a.profile().coins,coins);
  take(b).send();assert.equal(mine().total,10001);
  const reopened=createStore({filename,getLiveActor:key=>actors.get(key),now});
  try{assert.deepEqual(reopened.getKnowledgeMoon(a.account,a.context),mine());}finally{reopened.close();}
});

test('万题寻兔 · 三站认路和团圆结局分开，预演不充数，刷新和过期页面不替人开题',async t=>{
  const {a,store}=fixture(t),state=store.getKnowledgeMoon(a.account,a.context);
  const show=()=>counter('bulls','coffee','#moon',{},a.profile());
  const ui=show(),visible=(u,text)=>u.elements.some(e=>e.isConnected&&e.textContent.includes(text));
  assert.equal(ui.requests[0].url,'/api/knowledge/moon');
  await ui.reply({...state,total:9999});
  assert.ok(visible(ui,'还差 1 题'));assert.equal(ui.btn('出发找玉兔'),undefined);
  const wander=u=>{
    for(let k=0;k<3;k++){
      const line=u.elements.find(e=>e.isConnected&&e.className==='puzzle').textContent;
      const right=k===2?'巴拉布城东':line.includes('啾啾')?'盒子书屋':line.includes('烦不怕')?'中央车站':
        line.includes('Panda')?'魔法树屋':line.includes('抱抱兔')?'咖啡馆':line.includes('包一笼')?'包子铺':'巴拉布城西';
      const choices=u.elements.filter(e=>e.isConnected&&e.className==='location');
      const test=el=>right===el.attrs['aria-label'];
      assert.equal(choices.length,3);assert.equal(choices.filter(test).length,1);
      const miss=choices.find(c=>!test(c));miss.click();assert.equal(miss.disabled,true);
      const correct=choices.find(test);correct.click();assert.equal(correct.isConnected,false);correct.click();
    }
  };
  const prev=ui.btn('预演寻兔');prev.click();wander(ui);
  assert.ok(visible(ui,'预演完成'));assert.ok(!visible(ui,'玉兔回家了'));assert.equal(ui.requests.length,1);
  ui.btn('刷新进度').click();ui.btn('刷新进度').click();assert.equal(ui.pending.length,1);
  await ui.reply({...state,total:10000});assert.ok(visible(ui,'玉兔回家了'));
  ui.btn('再走一次').click();prev.click();wander(ui);ui.btn('去找坏芝麻').click();
  assert.ok(ui.btn('再走一次'),'主界面未批准换图前保留可用内容');
  ui.root.BoxSceneCounter.close();assert.equal(ui.btn('再走一次'),undefined);
  assert.equal(ui.messages.at(-1).rule,'moon');assert.equal(ui.messages.at(-1).destination,'sesame');
  assert.ok(ui.requests.every(r=>!r.method&&r.adoptProfile===false));assert.equal(ui.adopted.length,0);
  for(const bad of [{account:'other'},{server:3},{scene:'book'},{goal:1},{mine:2},{mine:-1},{total:.2}]){
    const u=show();await u.reply({...state,...bad});assert.equal(u.btn('预演寻兔'),undefined);u.btn('返回').click();
  }
  const v=show();v.owner.scene='4';v.events['box:profile']();assert.ok(v.requests[0].signal.aborted);
  await v.reply({...state,total:10001});assert.ok(!visible(v,'月桥已通'));assert.equal(v.messages.length,1);
  const w=show();await w.reply({...state,total:10001});w.btn('出发找玉兔').click();wander(w);
  w.btn('中秋投稿').click();assert.equal(w.messages.at(-1).destination,'story');
  for(const [label,dest] of [['去答题','knowledge'],['牛盒榜','board']]){
    const u=show();await u.reply(state);u.btn(label).click();assert.equal(u.messages.at(-1).destination,dest);
  }
  const board=counter('bulls','coffee','',{},a.profile());await board.reply(store.getKnowledgeBoard(a.account,a.context));
  board.btn('万题寻兔').click();assert.equal(board.messages.at(-1).destination,'moon');
});
