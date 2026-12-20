import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';

const stages=[['snowMount','digTreasure',100],['baozipu','catchbaozi',1],['gamehall','tetris',1],
  ['nongshe','jiaozi',10],['7','rainmaking',50],['pyramid','zuma',10]];
function setup(t,options){
  const x=sceneActivity(t,options),{player,store,tick}=x,p=player('飞奔的云','1');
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

function group(t){
  const x=setup(t,{getPresence:a=>{
    const actor=x.actors.get(a);return actor?{...actor,online:true,authenticated:true}:null;
  }}),{store,read,player,p:a}=x;
  const b=player('绿树','coffee2'),c=player('蓝海','5'),d=player('白云','1'),team=p=>read(p).sprint.trio;
  const command=(p,action,extra)=>({action,...extra,ticket:team(p).ticket,requestId:randomUUID()});
  const post=(p,body)=>store.sprintAction(p.account,body,p.context);
  const act=(p,action,extra)=>post(p,command(p,action,extra)).sprint.trio;
  function assemble(){
    const {code}=act(a,'create');act(b,'join',{code});act(c,'join',{code});
    const ready=[a,b,c].map(p=>command(p,'ready'));
    [b,c,a].forEach((p,i)=>post(p,ready[(i+1)%3]));
    return code;
  }
  return {...x,a,b,c,d,team,command,post,act,assemble};
}

test('三人同卡 · 队号同服、屏蔽、换人重置和本人操作，重发不占两席',async t=>{
  const x=group(t),{a,b,c,d,db,command,team,act}=x,ask=await activityApi(t,x);
  const send=(p,body)=>ask(p,'sprint/action',body),create=command(a,'create');
  const first=await send(a,create),{code}=first.sprint.trio;
  assert.match(code,/^\d{6}$/);assert.equal((await send(a,create)).replayed,true);
  assert.equal((await send(a,x.cmd())).status,409);
  const join=p=>command(p,'join',{code});
  assert.equal((await send(b,{...join(b),code:Number(code)})).status,400);
  assert.equal((await send(b,{...join(b),seat:0})).status,400);
  b.visit('1',2);assert.equal((await send(b,join(b))).status,409);
  b.visit('1');
  const enter=join(b);assert.equal((await send(b,enter)).sprint.trio.members.length,2);
  assert.equal((await send(b,enter)).replayed,true);
  assert.throws(()=>act(a,'ready'),{code:'SPRINT_READY'});
  db.prepare('INSERT INTO social_blocks VALUES(?,?,?)').run(c.account,b.account,x.now());
  assert.equal((await send(c,join(c))).status,409);
  db.exec('DELETE FROM social_blocks');act(c,'join',{code});
  assert.equal((await send(d,join(d))).status,409);
  assert.equal(team(b).members.some(m=>'account'in m),false);
  act(a,'ready');act(b,'ready');assert.throws(()=>act(b,'launch'),{code:'SPRINT_READY'});
  act(c,'leave');assert.ok(team(b).members.every(m=>!m.ready));act(d,'join',{code});
  assert.equal(team(a).members[2].name,'白云');
  assert.equal(team(c).status,'none');act(a,'leave');
  assert.equal(team(d).status,'closed');assert.equal(team(d).members.length,0);
  assert.equal(act(d,'create').members.length,1);
});

test('三人赛 · 同时准备、离线与错服不能发令，分工两站，最后完赛一笔、周成绩不泄露账号',t=>{
  const {a,b,c,actors,db,open,post,command,team,act,assemble,read}=group(t);
  const code=assemble(),pre=open(0);
  const chair=actors.get(b.account);actors.delete(b.account);
  assert.equal(team(a).members[1].online,false);
  assert.throws(()=>act(a,'launch'),{code:'SPRINT_READY'});actors.set(b.account,chair);
  c.visit('5',2);assert.equal(team(c).status,'away');assert.deepEqual(team(c).members,[]);
  assert.throws(()=>act(a,'launch'),{code:'SPRINT_READY'});c.visit('5');
  act(c,'unready');assert.throws(()=>act(a,'launch'),{code:'SPRINT_READY'});act(c,'ready');
  const launch=command(a,'launch');post(a,launch);assert.equal(post(a,launch).replayed,true);
  pre();open(1,a)();open(4,b)();open(0,a)(99);
  assert.deepEqual(team(c).members.map(m=>m.times),[[],[],[]]);
  const hit=open(1,b);b.visit('5');b.visit('baozipu');hit();
  assert.equal(team(a).members[1].times.length,0);
  open(1,b)();open(2,c)();open(0,a)();open(3,a)();open(5,c)();
  assert.deepEqual(team(c).members.map(m=>m.times.length),[2,1,2]);
  const last=open(4,b);
  db.exec("CREATE TRIGGER hold_teams BEFORE INSERT ON sprint_trio_bests BEGIN SELECT RAISE(ABORT,'hold'); END;");
  assert.throws(()=>last(),/hold/);assert.equal(team(a).status,'racing');
  assert.deepEqual(team(a).members.map(m=>m.times.length),[2,1,2]);db.exec('DROP TRIGGER hold_teams');
  last();assert.throws(()=>last(),{code:'TICKET_USED'});
  const end=team(a);assert.equal(end.status,'done');assert.equal(end.code,code);
  assert.equal(team(c).ended,end.ended);assert.equal(read(b).sprint.best,null);
  assert.equal(db.prepare('SELECT elapsed FROM sprint_trio_bests').get().elapsed,end.ended-end.started);
  assert.equal(team(a).members[1].times[1],end.ended-end.started);
  act(b,'create');assert.equal(team(c).status,'done');assert.equal(team(c).members.length,3);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM sprint_trio_bests').get().n,1);
});

test('三人赛 · 暂离后可续玩，退赛、屏蔽、集合超时和终点超时不补登',t=>{
  const {a,b,c,d,team,open,actors,act,assemble,tick,db,now}=group(t);
  act(a,'create');tick(600000);assert.equal(team(a).status,'expired');assemble();
  act(a,'launch');const hit=open(0);actors.delete(c.account);hit();c.visit('7');
  assert.equal(team(c).members[0].times.length,1);
  const future=open(2,c);act(b,'leave');future();
  assert.equal(team(a).status,'closed');assert.equal(team(b).status,'none');
  assemble();act(a,'launch');db.prepare('INSERT INTO social_blocks VALUES(?,?,?)').run(a.account,c.account,now());
  assert.equal(team(b).status,'closed');assert.deepEqual(team(a).members,[]);
  act(c,'create');assert.equal(team(a).status,'closed');db.exec('DELETE FROM social_blocks');act(c,'leave');
  assemble();act(a,'launch');const last=open(1,b);
  tick(team(a).limit-now());last();assert.equal(team(b).status,'expired');assert.equal(team(b).members[1].times.length,0);
  assert.equal(team(d).status,'none');assert.equal(db.prepare('SELECT COUNT(*) n FROM sprint_trio_bests').get().n,0);
});

test('三人赛面板 · 同步不闪烁、确认框不覆盖、同页发令和跳转、退队后迟到快照失效',async t=>{
  const {a,b,c,act,read,team,post}=group(t);let update;
  const ui=counter('sprint','1','',{setInterval:fn=>(update=fn,1),clearInterval:()=>{}},a.profile());
  const cycle=()=>{for(let i=0;i<3;i++)update();};
  const send=async()=>ui.reply(post(a,ui.requests.at(-1).body));
  await ui.reply(read());ui.btn('三人团队赛').click();ui.btn('创建队伍').click();ui.btn('确定').click();
  await send();const {code}=team(a),ready=ui.btn('准备');assert.ok(ready.disabled);
  cycle();await ui.reply(read());assert.equal(ui.btn('准备'),ready);
  act(b,'join',{code});act(c,'join',{code});cycle();await ui.reply(read());assert.ok(!ui.btn('准备').disabled);
  ui.btn('准备').click();await send();assert.ok(ui.btn('带队出发').disabled);
  act(b,'ready');act(c,'ready');cycle();await ui.reply(read());
  ui.btn('带队出发').click();cycle();assert.equal(ui.pending.length,0);
  ui.btn('确定').click();await send();
  ui.btn('去玩雪山挖宝').click();assert.equal(ui.messages[0].destination,'digTreasure');
  cycle();const old=read();ui.btn('退出队伍').click();ui.btn('确定').click();
  await ui.reply(old);await send();assert.equal(ui.btn('去玩雪山挖宝'),undefined);assert.ok(ui.btn('加入'));
});
