import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {activityApi,sceneActivity} from './helpers/scene-activity.mjs';
import {deal,solve,evaluate,points} from '../public/legacy/canvas/24point/rules.mjs';

test('24 点：按牌的序号计算，四则运算、分数、同点数、括号和运算顺序都不丢精度',()=>{
  const cards=[3,3,8,8];
  assert.equal(evaluate(cards,[2,'/','(',0,'-',3,'/',1,')']),24);
  assert.equal(evaluate([13,13,2,1],[0,'+',1,'-',2,'*',3]),24);
  assert.equal(evaluate([1,2,3,4],[0,'+',1,'*',2,'-',3]),3);
  assert.equal(evaluate(cards,[0,'-',1,'+',2,'-',3]),0);
  for(const tokens of [null,'8/(3-8/3)',[],[2,'/','(',0,'-',2,'/',1,')'],[3,2,'-',0,'-',1],
    [2,'/','(',0,'-',1,')','*',3],[0,'+',1,'+',2,'+','3'],[0,'+',1,'+',2,'+',4],
    [2,'/','(',0,'-',3,'/',1],[0,'+',1,'+',2,'+',3,')'],[0,'**',1,'+',2,'+',3],
    [1,'+',2,'*',3,'/','(',0,')',';'],[0,'+',1,'+',2,'+',3,'-'],[1,'/',2,'*',3],
    [0,'+',1,'+',2,'+',3,...Array(1000).fill(')')]])assert.equal(evaluate(cards,tokens),null);
  assert.equal(solve([1,1,1,1]),null);
  for(const cards of [[3,3,8,8],[1,5,5,5],[1,1,1,8],[11,12,13,12]])
    assert.equal(evaluate(cards,solve(cards)),24);
  for(let i=0;i<250;i++){
    const draw=deal();
    assert.equal(draw.length,4);
    assert.ok(draw.every(n=>Number.isInteger(n)&&n>=1&&n<=13));
    assert.equal(evaluate(draw,solve(draw)),24);
  }
  assert.deepEqual([0,49999,50000,69999,70000,89999].map(points),[15,15,10,10,5,5]);
});

async function play(t){
  const x=sceneActivity(t),request=await activityApi(t,x);
  const a=x.player('算牌小熊','coffee'),b=x.player('奶茶松鼠','coffee');
  const read=(who=a)=>request(who,'point24');
  const post=(body,who=a)=>request(who,'point24/action',body);
  const start=async(who=a)=>{
    const reply=await post({action:'deal',requestId:randomUUID()},who);
    assert.equal(reply.status,200,reply.message);return reply.desk.round;
  };
  const answer=r=>({action:'answer',round:r.id,requestId:randomUUID(),tokens:solve(r.cards)});
  return {...x,request,a,b,read,post,start,answer};
}

test('24 点：咖啡馆在线发牌。换一题不会加时，冒认、迟到、离场、错误、重复得分均不多发',async t=>{
  const {a,b,request,read,start,post,answer,actors,tick,now}=await play(t);
  assert.equal((await request(null,'point24')).status,401);
  assert.equal((await request(a,'point24?server=2')).status,400);
  assert.equal((await request(a,'rewards/start',{gameId:'24point'})).status,403);
  const before=a.profile().coins,first=await start();
  assert.equal(first.endsAt-now(),90000);assert.equal((await read()).desk.round.id,first.id);
  const valid=answer(first);
  assert.equal((await post({...valid,score:1})).status,400);
  assert.equal((await post({...valid,round:null})).status,400);
  assert.equal((await post(valid,b)).status,409);
  assert.equal((await post(valid)).code,'ROUND_TOO_SHORT');
  assert.equal((await post({action:'deal',requestId:randomUUID()})).status,409);
  tick(5400);
  const swap={action:'swap',round:first.id,requestId:randomUUID()};
  const second=(await post(swap)).desk.round;
  assert.notEqual(first.id,second.id);assert.equal(first.endsAt,second.endsAt);
  assert.notDeepEqual(second.cards,first.cards);
  assert.deepEqual((await post(swap)).desk.round,second);
  assert.equal((await post(valid)).status,409);
  const ok=answer(second),wrong={...ok,tokens:[0,'+',1,'+',2,'+',2]};
  assert.equal((await post(wrong)).status,400);
  const live=actors.get(a.account);actors.delete(a.account);
  assert.equal((await post(ok)).status,409);actors.set(a.account,live);
  live.server=2;assert.equal((await read()).status,409);live.server=1;
  assert.equal(a.profile().coins,before);assert.equal((await read()).desk.rows.length,0);
  tick(44600);
  const results=await Promise.all([post(ok),post(ok)]);
  assert.equal(results.filter(r=>r.replayed).length,1);
  const r=results[0];
  assert.equal(r.status,200);assert.equal(r.receipt.coins,10);assert.equal(r.receipt.points,10);
  assert.equal(r.desk.round.endsAt-now(),90000);
  assert.equal(r.desk.solved,1);assert.equal(r.desk.score,10);
  assert.equal((await post({...ok,requestId:randomUUID()})).status,409);
  assert.equal((await post(wrong)).status,409);
  tick(90000);assert.equal((await post(answer(r.desk.round))).status,409);
  assert.equal(a.profile().coins,before+10);
  const expired=(await read()).desk;
  assert.equal(expired.round,null);assert.equal(expired.solved,1);
  const fresh=await start();assert.equal((await read()).desk.score,0);
  tick(5000);a.visit('3');assert.equal((await post(answer(fresh))).status,409);
  assert.equal((await read()).status,409);
  a.visit('coffee');assert.equal((await post(answer(fresh))).status,409);
  assert.equal(a.profile().coins,before+10);
});

test('24 点高手菠菜：真实开局和任务步骤绑定，旧牌不补进度，奖励失败后同一副牌可重试',async t=>{
  const {a,start,read,answer,post,db,tick}=await play(t),first=await start();
  a.mission('1035',2);tick(6000);
  const old=await post(answer(first));assert.ok(!old.receipt.taskAdvanced);
  assert.equal(a.progress().stepIndex,2);
  const next=answer(old.desk.round);tick(71000);
  const balance=value=>db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(value,a.account);
  balance(1000000000);const err=await post(next);assert.equal(err.code,'BALANCE_LIMIT');
  assert.equal(a.progress().stepIndex,2);
  const snapshot=(await read()).desk;
  assert.equal(snapshot.round.id,next.round);assert.equal(snapshot.score,15);assert.equal(snapshot.today,15);
  balance(571);const success=await post(next);
  assert.ok(success.receipt.taskAdvanced);assert.equal(success.desk.score,20);
  assert.equal(success.desk.solved,2);assert.equal(success.desk.best,20);
  assert.equal(a.progress().status,'ready');assert.equal(a.profile().coins,581);
  const done={action:'finish',round:success.desk.round.id,requestId:randomUUID()};
  const closed=await post(done);
  assert.equal(closed.desk.round,null);assert.equal(closed.desk.solved,2);assert.equal(closed.desk.score,20);
  assert.equal((await post(done)).replayed,true);
  assert.equal((await post(next)).status,409);assert.equal(a.profile().coins,581);
});

test('24 点榜：本服按北京时间每日累计，先达者在前，仅公开昵称分数和题数，重开仍能续题，拉黑双向过滤',async t=>{
  const {a,b,post,read,start,answer,tick,store,filename,actors,now}=await play(t);
  const first=await start(),another=await start(b);
  tick(5000);const alice=await post(answer(first));tick(3000);
  await post(answer(another),b);const byB=(await read(b)).desk;
  assert.deepEqual(byB.rows,[{name:a.profile().name,points:15,solved:1,mine:false},{name:b.profile().name,points:15,solved:1,mine:true}]);
  assert.ok(!JSON.stringify(byB).includes(a.account));
  const reopened=createStore({filename,now,getLiveActor:id=>actors.get(id)});
  try{
    const saved=reopened.getPoint24(a.account,a.context).desk;
    assert.deepEqual(saved.round,alice.desk.round);assert.equal(saved.best,15);
    assert.throws(()=>reopened.point24Action(a.account,answer(first),a.context),{code:'POINT24_STALE'});
  }finally{reopened.close();}
  tick(5100);const again=await post(answer(byB.round),b);assert.equal(again.status,200,again.message);
  assert.equal(again.desk.score,30);assert.equal((await read()).desk.rows[0].points,30);
  b.visit('coffee',2);assert.deepEqual((await read(b)).desk.rows,[]);b.visit('coffee');
  store.blockFriend(a.account,b.account);
  for(const p of [a,b]){
    const rows=(await read(p)).desk.rows;assert.equal(rows.length,1);assert.ok(rows[0].mine);
  }
  tick(13*3600000);const tomorrow=(await read(b)).desk;
  assert.equal(tomorrow.today,0);assert.equal(tomorrow.rows.length,0);assert.equal(tomorrow.best,30);
});

test('24 点：同一会话、牌局过期、旧票停用、答错、今日小游戏总额均由服务端核对',async t=>{
  const {a,b,request,read,actors,tick,start,answer,post,db,store,now}=await play(t);
  const table=await start(),body=answer(table);
  const second={...a,context:store.createSession(a.account)};
  const {newToken,hashToken}=await import('../server/auth.mjs');
  const current=a.profile();
  tick(6100);
  assert.equal((await read(second)).status,409);
  const other={...body,tokens:[0,'+',1,'+',2,'+',3]};
  if(evaluate(table.cards,other.tokens)===24)other.tokens[1]='-';
  assert.equal((await post(other)).code,'POINT24_ANSWER');
  const token=newToken();
  const insert=db.prepare('INSERT INTO reward_tickets(token_hash,account,game_id,started_at,expires_at,claimed_at,score,reward) VALUES(?,?,?,?,?,?,?,?)');
  insert.run(hashToken(token),a.account,'24point',now()-8000,now()+1000,null,null,null);
  assert.equal((await request(a,'rewards/claim',{ticket:token,score:1})).code,'SERVER_GAME_REQUIRED');
  insert.run('previous',a.account,'jiaozi',now()-8000,now()+200,now()-1000,5000,4991);
  assert.equal((await post(body)).code,'DAILY_REWARD_LIMIT');
  assert.equal((await read()).desk.round.id,table.id);assert.deepEqual(a.profile(),current);
  db.prepare("UPDATE reward_tickets SET reward=4990 WHERE token_hash='previous'").run();
  assert.equal((await post(body)).receipt.coins,10);
  assert.equal((await read()).desk.today,15);
  const peer=await start(b);tick(8000);b.visit('coffee',2);assert.equal((await post(answer(peer),b)).status,409);
  actors.delete(b.account);assert.equal((await post({action:'deal',requestId:randomUUID()},b)).status,409);
});
