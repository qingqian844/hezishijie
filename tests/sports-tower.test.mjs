import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {TOWER_TARGETS,TOWER_RULES} from '../server/tower-catalog.mjs';
import {createStore} from '../server/store.mjs';
import {SPORTS_WEEK} from '../server/sports-season.mjs';
import counter from './helpers/scene-counter.cjs';

const day=86400000;
function setup(t,{joined=true,days=4,orders=0}={}){
  const g=sceneActivity(t),{store,actors,player,tick,db}=g;
  const a=player('松叶隐卫','1'),{account,context}=a;
  const read=()=>store.getSports(account,context).sports;
  const join=()=>store.sportsAction(account,{action:'join',ticket:read().ticket,answers:[3,2,1],requestId:randomUUID()},context);
  if(joined)join();
  const state=()=>store.getKunta(account).kunta;
  const send=body=>store.kuntaAction(account,body,context);
  a.visit('midao');
  store.yinweiMissionAction(account,{action:'guard',missionId:1});
  send({action:'enroll',expectedRevision:0,requestId:randomUUID()});
  if(orders)db.prepare("UPDATE kunta_state SET data=json_set(data,'$.secretOrders',?) WHERE account=?").run(orders,account);
  a.visit('tower1F');tick(days*day);
  const start=(targetId=1000)=>({action:'startTower',targetId,requestId:randomUUID(),expectedRevision:state().revision});
  const step=(b,action='towerTurn')=>({action,targetId:b.target.targetId,battleId:b.id,requestId:randomUUID(),
    ...(action==='towerTurn'?{move:'attack',turn:b.turn}:action==='skipTower'?{turn:b.turn,expectedRevision:state().revision}:{})});
  function play(b=send(start()).kunta.tower){
    let last,result;
    for(let i=0;i<60&&b.status==='active';i++){
      tick(401);last=step(b);result=send(last);b=result.kunta.tower;
    }
    assert.notEqual(b.status,'active');
    return {b,last,result};
  }
  const score=()=>read().unity.now.matches[2].me;
  const snapshot=()=>['users','kunta_state','kunta_items','kunta_tower_battles','kunta_events','kunta_actions','sports_rings',
    'yinwei_tower_completions','yinwei_upper_tower_completions','yinwei_mission_state'].map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
  return {...g,a,account,actors,read,join,send,state,start,step,play,score,snapshot};
}

test('隐卫的使命 · 按开战等级越级取胜，复战不重发日奖，回执重读、重启、跨周均保留原分',async t=>{
  const g=setup(t),{a,account,read,start,step,tick,state,score,db,play,send}=g;
  const request=await activityApi(t,g),post=body=>request(a,'kunta/action',body);
  const prior=read(),cmd=start();
  assert.equal(prior.unity.current,'tower');assert.equal(prior.unity.now.matches.length,3);
  for(const patch of [{sports:{}},{level:10},{sportsWeek:0},{won:true},{amount:1800},{source:'old'}])
    assert.equal((await post({...cmd,...patch})).status,400);
  const open=await post(cmd);assert.equal(open.status,200,open.message);
  let b=open.kunta.tower,last,r;
  assert.equal(b.combat.level,1);assert.equal(b.target.level,2);assert.equal(b.sportsWeek,undefined);
  for(let i=0;i<20&&b.status==='active';i++){
    tick(401);last=step(b);r=await post(last);assert.equal(r.status,200,r.message);b=r.kunta.tower;
  }
  assert.equal(b.status,'won');assert.equal(state().level,2);assert.equal(b.receipt.prize,'awarded');
  assert.equal(a.profile().coins,3015);
  const points={itemId:'60013',kind:'tower',week:prior.unity.now.week,source:b.id,amount:40,total:40,plays:1};
  assert.deepEqual(r.growth.sports,points);assert.deepEqual(b.receipt.sports,points);assert.deepEqual(b.growth.sports,points);
  assert.deepEqual((await post(last)).growth.sports,points);assert.equal(score().points,40);
  const second=play().b;
  assert.equal(second.combat.level,2);assert.equal(second.receipt.prize,'daily-claimed');
  assert.equal(second.receipt.sports.amount,20);assert.equal(second.receipt.sports.total,60);
  assert.equal(a.profile().coins,3015);assert.equal(state().totalXp,104);
  assert.deepEqual(send(last).growth.sports,points);assert.equal(state().tower.id,second.id);
  assert.deepEqual(score(),{points:60,plays:2,rank:1});
  assert.deepEqual(read().happy.now,prior.happy.now);assert.deepEqual(read().season.now,prior.season.now);
  assert.deepEqual(read().prizes,prior.prizes);
  assert.equal(db.prepare('SELECT count(*) n FROM sports_rings').get().n,2);
  const reboot=createStore({filename:g.filename,now:g.now,getLiveActor:x=>g.actors.get(x)});
  try{
    assert.deepEqual(reboot.getKunta(account).kunta.tower.receipt,second.receipt);
    assert.deepEqual(reboot.getSports(account,a.context).sports.unity,read().unity);
  }finally{reboot.close();}
  tick(SPORTS_WEEK);assert.equal(score().points,0);
  const previous=read().unity.last;assert.equal(previous.matches[2].me.points,60);
  assert.deepEqual(previous.winners,[prior.team]);assert.deepEqual(send(last).growth.sports,points);
  assert.equal(score().points,0);
});

test('隐卫的使命 · 九层 45 个怪物和守卫均以服务器目标等级计分，塔外经验不参与',t=>{
  const {a,db,account,tick,state,play,send,start,score}=setup(t,{orders:540});
  db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',13875) WHERE account=?").run(account);
  assert.equal(state().level,31);
  let sum=0;
  for(const row of TOWER_TARGETS){
    tick(row.fee.energy*180000);a.visit(row.scene);
    const {b}=play(send(start(row.targetId)).kunta.tower);
    assert.equal(b.status,'won',row.name);
    const amount=row.level<31?10:20*(1+row.level-31);
    assert.equal(b.receipt.sports.amount,amount);assert.equal(b.receipt.sports.total,sum+=amount);
  }
  assert.deepEqual(score(),{points:sum,plays:45,rank:1});
  assert.equal(db.prepare('SELECT count(*) n FROM yinwei_tower_completions').get().n,5);
  assert.equal(db.prepare('SELECT count(*) n FROM yinwei_upper_tower_completions').get().n,40);
});

test('隐卫的使命 · 只有真胜才给分，普通败北、放弃、超时和离层不发圈圈',t=>{
  for(const reason of ['lost','abandoned','expired','scope-left']){
    const {a,send,start,step,play,state,tick,score,db}=setup(t,{orders:20});
    const opened=send(start(1004)).kunta.tower;
    if(reason==='lost')play(opened);
    if(reason==='abandoned')send(step(opened,'abandonTower'));
    if(reason==='expired')tick(TOWER_RULES.expiryMs+1);
    if(reason==='scope-left')a.visit('towerHall');
    const current=state().tower;
    assert.equal(current.status,reason);
    assert.equal(current.receipt.sports,undefined);assert.equal(current.growth.sports,undefined);
    assert.equal(score().points,0);assert.equal(db.prepare('SELECT count(*) n FROM sports_rings').get().n,0);
  }
});

test('隐卫的使命 · 付费跳过仍按普通战果结算，输掉无分、获胜无加成、重试不重扣',t=>{
  for(const targetId of [1000,1004]){
    const {account,store,score,state,send,start,step}=setup(t,{orders:20});
    store.exchangeBoxCrystals(account,{requestId:randomUUID(),quantity:2,coinsPerCrystal:1000});
    const b=send(start(targetId)).kunta.tower,cmd=step(b,'skipTower'),r=send(cmd);
    assert.equal(r.skipPayment.receipt.amount,2);
    assert.equal(r.kunta.tower.status,targetId===1000?'won':'lost');
    assert.equal(score().points,targetId===1000?40:0);
    assert.deepEqual(send(cmd).kunta.tower.receipt,r.kunta.tower.receipt);
    assert.equal(send({...cmd,requestId:randomUUID()}).replayed,true);
    assert.equal(store.getBoxCrystals(account).boxCrystals.balance,0);
    assert.equal(state().tower.receipt.sports?.amount,targetId===1000?40:undefined);
    assert.equal(score().plays,targetId===1000?1:0);
  }
});

test('隐卫的使命 · 仅同步中的同站公共塔层可以开局或出招，原场次可放弃',t=>{
  const {store,account,actors,send,start,step,snapshot,score}=setup(t);
  const actor=actors.get(account),cmd=start(),before=snapshot();
  assert.throws(()=>store.kuntaAction(account,cmd),{code:'SPORTS_TOWER_ROOM'});
  actors.set(account,{...actor,server:2});assert.throws(()=>send(cmd),{code:'SPORTS_TOWER_ROOM'});
  assert.deepEqual(snapshot(),before);
  actors.set(account,actor);
  const b=send(cmd).kunta.tower,turn=step(b),inPlay=snapshot();
  for(const patch of [{server:2},{scene:'tower2F'},{owner:account},{teamId:9},{sessionId:'stale'}]){
    actors.set(account,{...actor,...patch});
    assert.throws(()=>send(turn),{code:'SPORTS_TOWER_ROOM'});
    assert.deepEqual(snapshot(),inPlay);
  }
  assert.equal(send(step(b,'abandonTower')).kunta.tower.status,'abandoned');
  actors.set(account,actor);assert.equal(score().points,0);
});

test('隐卫的使命 · 未报名、跨入或跨出赛段、上版旧存档开局均只结算正常塔战',t=>{
  for(const mode of ['unjoined','early','late','old']){
    const {read,send,play,start,score,tick,now,db}=setup(t,{joined:mode!=='unjoined',days:0});
    const week=read().unity.now.week;
    tick(week+(mode==='late'?7:4)*day+(mode==='early'||mode==='late'?-100:0)-now());
    const b=send(start()).kunta.tower;
    if(mode==='old')db.prepare("UPDATE kunta_tower_battles SET data=json_remove(data,'$.sportsWeek') WHERE id=?").run(b.id);
    const {b:end}=play(b);
    assert.equal(end.status,'won');assert.equal(end.receipt.worldCoins,15);
    assert.equal(end.receipt.sports,undefined);assert.equal(score().points,0);
    assert.equal(read().unity.last.matches[2].me.points,0);
  }
});

test('隐卫的使命 · 记分、塔战或奖励流水任一步失败均可安全重试最后一招',t=>{
  for(const table of ['sports_rings','yinwei_tower_completions','kunta_events']){
    const {send,start,step,tick,snapshot,db,score}=setup(t);
    let b=send(start()).kunta.tower,cmd,before;
    db.exec("CREATE TRIGGER stop_win BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(ABORT,'stop win'); END");
    assert.throws(()=>{
      for(let i=0;i<10&&b.status==='active';i++){
        tick(401);cmd=step(b);before=snapshot();b=send(cmd).kunta.tower;
      }
    },/stop win/);
    assert.deepEqual(snapshot(),before);assert.equal(score().points,0);
    db.exec('DROP TRIGGER stop_win');
    assert.equal(send(cmd).kunta.tower.receipt.sports.amount,40);
    assert.equal(send(cmd).replayed,true);assert.deepEqual(score(),{points:40,plays:1,rank:1});
  }
});

test('隐卫的使命 · 分榜只导航至选层大厅或守卫，不会替玩家开战或付费',async t=>{
  const {a,store}=setup(t);
  for(const [caption,to] of [['去使命之塔选层','tower'],['去密道找守卫','towerGuard']]){
    const ui=counter('sports','tower1F','#unity',{},a.profile());
    await ui.reply(store.getSports(a.account,a.context));ui.btn(caption).click();
    assert.equal(ui.messages.at(-1).destination,to);assert.equal(ui.requests.length,1);
  }
});
