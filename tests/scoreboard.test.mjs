import test from 'node:test';
import counter from './helpers/scene-counter.cjs';
import assert from 'node:assert/strict';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {body,finishByControls} from './antguard-fixture.mjs';

const rooms={catchbaozi:'baozipu',digTreasure:'snowMount',mailhelper:'mail',zuma:'pyramid',
  antguard:'termitarium',supperzzle:'coffee2',jiaozi:'nongshe'};
function setup(t){
  const x=sceneActivity(t),a=x.player('南瓜','pyramid'),b=x.player('西瓜','pyramid');
  const read=(p=a)=>x.store.getScoreboard(p.account,p.context);
  const game=(p=a,id='zuma')=>read(p).games.find(g=>g.id===id);
  function play(p,score,id='zuma',move=()=>{}){
    const r=x.store.startReward(p.account,id,p.context);x.tick(r.minDurationMs);move();
    return x.store.claimReward(p.account,r.ticket,score,p.context);
  }
  return {...x,a,b,read,game,play};
}

test('风云榜 · 只读接口，游戏各自结算，不暴露他人的盒号和票据',async t=>{
  const x=setup(t),{a,b,read}=x,api=await activityApi(t,x);
  assert.equal((await api(null,'scoreboard')).status,401);
  assert.equal((await api(a,'scoreboard?server=1')).status,400);
  assert.equal((await api(a,'scoreboard',{score:1})).status,405);
  const before=a.profile(),board=await api(a,'scoreboard');
  assert.equal(board.status,200);assert.deepEqual(board.games.map(g=>g.id),Object.keys(rooms));
  assert.deepEqual(a.profile(),before);
  for(const [id,to] of Object.entries(rooms)){
    if(id==='antguard')continue;
    a.visit(to);
    const r=await api(a,'rewards/start',{gameId:id});assert.equal(r.status,200);
    const claim={ticket:r.ticket,score:id==='mailhelper'?5:100};
    assert.equal((await api(a,'rewards/claim',claim)).code,'ROUND_TOO_SHORT');
    x.tick(r.minDurationMs+1);
    assert.equal((await api(b,'rewards/claim',claim)).code,'TICKET_NOT_FOUND');
    assert.equal((await api(a,'rewards/claim',{...claim,score:100001})).code,'SCORE_LIMIT');
    assert.equal(x.game(a,id).best,null);
    const paid=await api(a,'rewards/claim',claim);assert.equal(paid.status,200);
    if(id==='mailhelper')assert.equal(paid.reward.coins,0);
    if(id==='digTreasure')assert.equal(paid.reward.items[0].id,'12099');
    assert.equal((await api(a,'rewards/claim',claim)).code,'TICKET_USED');
    const fresh=await api(b,'scoreboard'),g=fresh.games.find(item=>item.id===id);
    assert.equal(g.best,null);assert.deepEqual(g.rows,[{name:'南瓜',score:claim.score,place:1,mine:false}]);
    for(const value of [a.account,a.context.sessionId,r.ticket])assert.ok(!JSON.stringify(fresh).includes(value));
    assert.deepEqual(x.game(a,id).best,{score:claim.score,place:1});
  }
  assert.equal(read().games.filter(g=>g.best).length,6);
  assert.equal(x.db.prepare('SELECT COUNT(*) n FROM score_starts').get().n,0);
});

test('风云榜 · 一人一项只留最好，同分先到，昵称随资料，换服隔离，双向屏蔽不占名次',t=>{
  const {a,b,db,store,play,game}=setup(t);
  play(a,0);assert.equal(game().rows.length,0);
  play(b,150);play(a,150);play(b,100);play(b,150);
  assert.deepEqual(game().rows.map(r=>[r.name,r.mine,r.score]),[['西瓜',false,150],['南瓜',true,150]]);
  play(a,240);store.updateProfile(a.account,{name:'甜南瓜'});
  assert.deepEqual(game(b).rows[0],{name:'甜南瓜',score:240,mine:false,place:1});
  a.visit('pyramid',2);assert.equal(game().best,null);
  play(a,330);assert.equal(game().rows.length,1);assert.equal(game(b).rows[0].score,240);
  a.visit('coffee');assert.equal(game().best.score,240);
  db.prepare('INSERT INTO social_blocks VALUES(?,?,1)').run(a.account,b.account);
  for(const p of [a,b]){
    assert.equal(game(p).rows.length,1);assert.equal(game(p).best.place,1);
    assert.ok(game(p).rows[0].mine);
  }
});

test('风云榜 · 榜上十人外仍有自己的准确名次，票据过期清理与重启不清除成绩',t=>{
  const {a,b,play,player,game,tick,filename,actors}=setup(t);
  play(a,10);play(b,20);
  for(const name of '甲乙丙丁戊己庚辛壬癸')play(player('选手'+name,'pyramid'),80);
  assert.equal(game().rows.length,10);assert.equal(game().best.place,12);
  assert.ok(game().rows.every(r=>!r.mine));assert.equal(game(b).best.place,11);
  tick(48*3600000);play(a,5);
  const later=createStore({filename,getLiveActor:key=>actors.get(key)});
  try{assert.deepEqual(later.getScoreboard(a.account,a.context).games.find(g=>g.id==='zuma'),game());}
  finally{later.close();}
});

test('风云榜 · 离开再回、跨服、断线、非比赛场景、换登录不补登；同场移动不影响排名',t=>{
  const {a,store,game,play,actors,tick}=setup(t);
  const live=actors.get(a.account),reset=()=>a.visit('pyramid');
  a.visit('baozipu');play(a,60,'zuma',reset);assert.equal(game().best,null);
  play(a,80,'zuma',()=>{a.visit('mail');reset();});
  play(a,80,'zuma',()=>{a.visit('pyramid',2);reset();});
  play(a,80,'zuma',()=>actors.delete(a.account));
  assert.throws(()=>game(),{code:'SCOREBOARD_ROOM'});
  play(a,80,'zuma',reset);assert.equal(game().best,null);
  const other=store.createSession(a.account),start=store.startReward(a.account,'zuma',a.context);
  actors.set(a.account,{...live,sessionId:other.sessionId});
  tick(6000);store.claimReward(a.account,start.ticket,80,other);
  assert.throws(()=>game(),{code:'SCOREBOARD_ROOM'});reset();
  const ticket=store.startReward(a.account,'zuma').ticket;
  tick(6000);store.claimReward(a.account,ticket,80,a.context);
  assert.equal(game().best,null);assert.equal(a.profile().coins,3027);
  play(a,20,'zuma',()=>store.savePosition(a.account,{x:777}));
  assert.deepEqual(game().best,{score:20,place:1});
});

test('风云榜 · 结算失败不留成绩，重试只结一次，不混入另一版接包子或本机记录',t=>{
  const {a,game,play,db,store,tick}=setup(t),r=store.startReward(a.account,'zuma',a.context);
  const claim=()=>store.claimReward(a.account,r.ticket,200,a.context);
  db.exec("CREATE TRIGGER fail_wallet BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'test rollback'); END");
  tick(6000);assert.throws(claim,/test rollback/);assert.equal(game().rows.length,0);
  db.exec('DROP TRIGGER fail_wallet');assert.equal(claim().reward.coins,10);
  assert.throws(claim,{code:'TICKET_USED'});assert.equal(game().rows.length,1);
  a.visit('baozipu');play(a,120,'dumplings');assert.equal(game(a,'catchbaozi').best,null);
  a.visit('nongshe');store.setSave(a.account,'jiaozi',{score:1000});assert.equal(game(a,'jiaozi').best,null);
});

test('风云榜 · 灭蚁由引擎回放结算，输入阶段不上榜，重放收据不再记分',t=>{
  const {a,game,store,tick,db}=setup(t);a.visit('termitarium');
  const action=cmd=>store.antguardAction(a.account,cmd,a.context);
  const {runId}=action(body('start')).operation;
  const terminal=finishByControls({one:(sql,...values)=>db.prepare(sql).get(...values),advance:tick,store},a.account,a.context,runId,()=>0);
  assert.equal(game(a,'antguard').best,null);
  const cmd=body('settle',{runId}),first=action(cmd).operation;
  assert.equal(first.score,terminal.operation.score);
  assert.ok(first.score>0);assert.deepEqual(game(a,'antguard').best,{score:first.score,place:1});
  const before=game(a,'antguard');assert.equal(action(cmd).replayed,true);
  assert.deepEqual(game(a,'antguard'),before);
});

test('风云榜 · 游戏选择、刷新、我的名次和出发，对局只能由玩家主动打开',async t=>{
  const x=setup(t),{a,b,read,play}=x;
  play(b,300);play(a,150);
  const ui=counter('scoreboard','pyramid','',{},a.profile());
  const button=label=>ui.btn(label);
  const painted=()=>ui.elements.filter(e=>e.isConnected).map(e=>e.textContent).join('|');
  await ui.reply(read());assert.equal(ui.requests[0].url,'/api/scoreboard');
  assert.equal(ui.requests[0].adoptProfile,false);
  assert.ok(button('接包子，未上榜'));assert.equal(ui.adopted.length,0);
  button('赛特的魔球，150 分').click();
  assert.match(painted(),/我的星星 1 \/ 7/);assert.match(painted(),/第 2 名/);
  assert.match(painted(),/西瓜/);assert.equal(ui.messages.length,0);
  const stale=button('开始挑战');button('刷新').click();stale.click();
  play(a,600);await ui.reply(read());stale.click();
  assert.match(painted(),/第 1 名/);assert.equal(ui.messages.length,0);
  button('邮局小帮手，未上榜').click();
  button('去邮局挑战').click();
  assert.equal(ui.messages[0].destination,'mailhelper');assert.equal(ui.messages[0].rule,'scoreboard');
  assert.deepEqual({...ui.messages[0].target},{account:a.account,scene:'pyramid',server:1});
  ui.root.BoxSceneCounter.close();assert.equal(ui.byId('leagueMain').children.length,0);
});

test('风云榜 · 拒绝其他场景及不一致的榜单，离开或退出后旧响应失效',async t=>{
  const {a,read,play}=setup(t);play(a,80);
  const ui=counter('scoreboard','pyramid','',{},a.profile());
  await ui.reply({...read(),scene:'coffee2'});assert.equal(ui.btn('接包子，未上榜'),undefined);
  ui.btn('刷新').click();const invalid=read();invalid.games[3].rows[0].mine=false;
  await ui.reply(invalid);assert.equal(ui.btn('接包子，未上榜'),undefined);
  ui.btn('刷新').click();ui.owner.server=5;ui.events['box:profile']();
  await ui.reply(read());assert.equal(ui.byId('leagueMain').children.length,0);
  assert.equal(ui.messages[0].type,'box-world-close-game');assert.ok(ui.requests.at(-1).signal.aborted);
});

test('饺子会 · 实际得分可超过千分，按实际分排，发币仍受原有单局及每日上限约束',t=>{
  const {a,game,play}=setup(t);a.visit('nongshe');
  const balance=a.profile().coins;
  const round=points=>play(a,points,'jiaozi'),best=()=>game(a,'jiaozi').best;
  assert.throws(()=>round(3901),{code:'SCORE_LIMIT'});
  assert.equal(best(),null);assert.equal(a.profile().coins,balance);
  for(const points of [1200,3900,1150,3000,3800])assert.equal(round(points).reward.coins,1000);
  assert.deepEqual(best(),{place:1,score:3900});
  assert.throws(()=>round(1900),{code:'DAILY_REWARD_LIMIT'});
  assert.equal(a.profile().coins,balance+5000);assert.equal(game(a,'jiaozi').rows.length,1);
});

test('嵌入榜单 · 只读、返回与取消只关内层，快速重开时忽略旧响应和迟到的关闭事件',async t=>{
  const {a,read,play}=setup(t);a.visit('nongshe');play(a,1290,'jiaozi');
  const ui=counter('scoreboard','nongshe','',{},a.profile());
  await ui.reply(read());ui.root.BoxSceneCounter.close();
  const panel=Object.assign(ui.byId('leagueMain'),{
    showModal(){this.open=true;},close(){this.open=false;}
  });
  const open=()=>ui.root.BoxScoreboard.show(panel,'jiaozi');
  const first=open();
  assert.ok(panel.open);assert.equal(open(),undefined);
  first.close();assert.ok(ui.requests[1].signal.aborted);
  const second=open();first.close();panel.onclose();
  await ui.reply(read());assert.equal(ui.btn('食神饺子会，1290 分'),undefined);
  await ui.reply(read());
  assert.equal(ui.btn('食神饺子会，1290 分').attrs['aria-pressed'],'true');
  assert.equal(ui.btn('开始挑战'),undefined);assert.equal(ui.btn('去农舍挑战'),undefined);
  ui.btn('赛特的魔球，未上榜').click();assert.equal(ui.btn('去金字塔挑战'),undefined);
  let stopped=false,prevented=false;
  panel.onkeydown({key:'Escape',preventDefault(){prevented=true;},stopPropagation(){stopped=true;}});
  assert.ok(stopped&&prevented&&!panel.open);assert.equal(panel.children.length,0);
  open();second.close();await ui.reply(read());ui.btn('返回').click();assert.ok(!panel.open);
  open();panel.oncancel({preventDefault(){}});await ui.reply(read());assert.equal(panel.children.length,0);
  assert.equal(ui.messages.length,0);assert.equal(ui.adopted.length,0);
  assert.ok(ui.requests.every(r=>r.url==='/api/scoreboard'&&r.adoptProfile===false&&!r.method));
});
