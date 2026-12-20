import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';

const stages=[['snowMount','digTreasure',100],['baozipu','catchbaozi',1],['gamehall','tetris',1],
  ['nongshe','jiaozi',10],['7','rainmaking',50],['pyramid','zuma',10]];
function setup(t){
  const x=sceneActivity(t),{player,store,tick}=x,p=player('飞奔的云','1');
  const read=(q=p)=>store.getSprint(q.account,q.context);
  const cmd=(action='start',q=p)=>({requestId:randomUUID(),action,ticket:read(q).sprint.ticket});
  const act=body=>store.sprintAction(p.account,body,p.context);
  function open(i,q=p,visit=true){
    const [room,id,score]=stages[i];if(visit)q.visit(room);
    const round=store.startReward(q.account,id,q.context);tick(round.minDurationMs);
    return (n=score,ctx=q.context)=>store.claimReward(q.account,round.ticket,n,ctx);
  }
  function finish(delay=0){
    act(cmd());tick(delay);
    for(let i=0;i<6;i++){
      open(i)();assert.equal(read().sprint.splits.length,i+1);
    }
    return read().sprint;
  }
  return {...x,p,read,cmd,act,open,finish};
}

test('急速前进 · 任务书开局、跨会话拒绝、原路重送、换服和超时，无人工补记',async t=>{
  const x=setup(t),{p,player,read,cmd,actors,tick,open}=x,other=player('灰云','1');
  const ask=await activityApi(t,x),post=b=>ask(p,'sprint/action',b),start=cmd();
  assert.equal((await ask(p,'sprint')).sprint.status,'idle');
  assert.equal((await ask(other,'sprint/action',start)).status,409);
  assert.equal((await post({...start,score:111})).status,400);
  assert.equal((await post({...start,action:'pass'})).status,400);
  const first=await post(start);assert.equal(first.sprint.status,'running');
  tick(200);assert.equal((await post(start)).sprint.started,first.sprint.started);
  assert.equal((await post(start)).replayed,true);
  assert.equal((await post(cmd())).status,409);
  const seat=actors.get(p.account);actors.delete(p.account);assert.equal((await ask(p,'sprint')).status,409);
  actors.set(p.account,seat);
  const abort=cmd('abandon');p.visit('snowMount',2);open(0,p,false)();
  assert.deepEqual(read().sprint.splits,[]);assert.equal((await post(cmd('abandon'))).status,409);
  p.visit('snowMount');assert.equal((await post(abort)).status,409);
  const cancel=cmd('abandon');assert.equal((await post(cancel)).sprint.status,'idle');
  const next=await post(cmd());assert.equal(next.sprint.status,'running');
  assert.equal((await post(cancel)).status,409);
  const end=open(0);tick(next.sprint.limit-(x.now()-next.sprint.started));end();
  assert.equal(read().sprint.status,'expired');assert.deepEqual(read().sprint.splits,[]);
  assert.equal((await post(cmd())).sprint.status,'running');
});

test('仅出发后的当前关、同场开局正分才进度，进度与奖励在同一事务',t=>{
  const {p,store,db,act,read,cmd,open,player}=setup(t);
  const before=open(0);act(cmd());before();open(1)();open(0)(99);open(0)(0);
  open(0,player('旁观者','1'))();open(0)(100,{sessionId:'different'});
  const gone=open(0);p.visit('1');p.visit('snowMount');gone();
  assert.equal(read().sprint.splits.length,0);
  const abort=cmd('abandon'),hit=open(0);
  const prev=p.profile().coins;
  db.exec("CREATE TRIGGER fail_sprint BEFORE UPDATE OF splits ON sprint_cards BEGIN SELECT RAISE(ABORT,'hold'); END;");
  assert.throws(()=>hit(),/hold/);
  assert.equal(p.profile().coins,prev);assert.deepEqual(read().sprint.splits,[]);
  db.exec('DROP TRIGGER fail_sprint');hit();assert.equal(p.profile().coins,prev+1);
  assert.throws(()=>hit(),{code:'TICKET_USED'});assert.throws(()=>act(abort),{code:'SPRINT_STALE'});
  open(0)();open(2)();open(1,p,false)();assert.equal(read().sprint.splits.length,1);
  open(1)();assert.equal(read().sprint.splits.length,2);
  assert.equal(store.getScoreboard(p.account,p.context).games.length,7);
});

test('完赛按北京时间的终点周保存各服最短用时，重复不累加',t=>{
  const {p,read,finish,tick,db,now}=setup(t);
  const v=finish(400);assert.equal(v.status,'done');assert.equal(v.best,v.splits.at(-1));
  p.visit('pyramid',2);assert.equal(read().sprint.best,null);p.visit('1');
  assert.equal(finish(500).best,v.best);assert.equal(finish().best,v.best-400);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM sprint_bests').get().n,1);
  tick(Date.parse('2026-12-13T16:00:00Z')-now()-1);
  assert.equal(read().sprint.best,v.best-400);tick();
  assert.equal(read().sprint.best,null);assert.equal(read().sprint.status,'done');
  assert.equal(finish().best,v.best-400);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM sprint_bests').get().n,2);
});

test('任务卡确认和撤销、按顺序导航到六个游戏、关卡记时与关闭',async t=>{
  const {p,act,read,open}=setup(t);
  const panel=async()=>{
    const ui=counter('sprint',p.profile().scene,'',{},p.profile());await ui.reply(read());return ui;
  };
  const ui=await panel();ui.btn('报名出发').click();ui.btn('再想想').click();
  assert.equal(ui.requests.length,1);ui.btn('报名出发').click();ui.btn('确定').click();
  await ui.reply(act(ui.requests[1].body));assert.equal(ui.adopted.length,0);
  for(const [i,title] of ['雪山挖宝','接包子','俄罗斯方块','食神饺子会','人工降雨','赛特的魔球'].entries()){
    const page=i?await panel():ui;
    page.btn('去玩'+title).click();assert.equal(page.messages[0].destination,stages[i][1]);
    assert.equal(page.messages[0].target.scene,p.profile().scene);open(i)();
  }
  const result=await panel();assert.ok(result.btn('再跑一次'));result.btn('返回').click();
  assert.equal(result.messages[0].type,'box-world-close-game');
  const changed=counter('sprint',p.profile().scene,'',{},p.profile()),data=read();
  data.sprint.splits[2]=1;await changed.reply(data);assert.equal(changed.btn('再跑一次'),undefined);
});
