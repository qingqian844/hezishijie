import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {rollCampus,campusView} from '../server/kunta-campus.mjs';

function setup(t){
 let paused=false;
 const x=sceneActivity(t,{isDeploymentDraining:()=>paused}),{store,db,tick,now}=x;
 const p=x.player('晨读','midao'),a=p.account;
 const get=()=>store.getKunta(a).kunta;
 const act=(body,ctx=p.context)=>store.kuntaAction(a,{requestId:randomUUID(),...body},ctx);
 const turn=b=>({action:'expeditionTurn',move:'attack',requestId:randomUUID(),turn:b.turn,expeditionId:b.id});
 const school=(areaId=1072,depth=0)=>act({action:'startExpedition',areaId,depth,gate:depth?1:0,expectedRevision:get().revision}).kunta.expedition;
 function finish(b=get().expedition,watch=()=>{}){
  let last;
  while(b.status==='active'){
   assert.ok(b.turn<60);tick(501);
   last=turn(b);watch(last);b=act(last).kunta.expedition;
  }
  return {last,b,receipt:b.receipt};
 }
 const order=(action,extra)=>{
  const {revision,campus}=get();
  return {action,requestId:randomUUID(),expectedRevision:revision,server:p.profile().server,scene:'4',confirmed:true,rolls:campus.rolls,...extra};
 };
 const roll=()=>order('rollCampus',{steps:get().campus.steps,cost:6});
 const fight=()=>order('startCampus',{art:get().campus.last?.square});
 const seed=(earned=12,die=0,miss=0)=>{
  const state={campus:{earned,steps:0,rolls:0,last:null,finds:{}}};
  if(die){
   const {square}=rollCampus(state,{...roll(),rolls:0,steps:0},now(),(_,n)=>n,()=>die);
   if(typeof square==='string')state.campus.finds[square]={misses:miss};
  }
  db.prepare("UPDATE kunta_state SET data=json_set(data,'$.campus',json(?)) WHERE account=?")
   .run(JSON.stringify(state.campus),a);
 };
 const count=kind=>db.prepare('SELECT COUNT(*) n FROM kunta_events WHERE account=? AND source_kind=?').get(a,kind).n;
 store.yinweiMissionAction(a,{action:'guard',missionId:1});
 act({action:'enroll',expectedRevision:0});p.visit('boxSchool');
 return {...x,p,a,get,act,turn,finish,school,roll,fight,seed,count,pause:v=>paused=v};
}

test('疯狂校园 · 操场四人和两栋楼逐场发券，重打没有首胜经验也能再得券',t=>{
 const {get,act,school,finish,p,store,a}=setup(t);
 const before=p.profile();let tickets=0;
 for(const id of [1072,1073,1512,1513,1072,1,5]){
  const b=school(id,id<=5?1:0);
  assert.equal(b.earnsTickets,true);
  const {last,receipt:r}=finish(b);
  assert.equal(r.outcome,'won');assert.ok(r.tickets.quantity>=1&&r.tickets.quantity<=10);
  assert.equal(r.tickets.before,tickets);
  if(tickets&&id===1072)assert.equal(r.xpAdded,0);
  tickets+=r.tickets.quantity;
  assert.equal(r.tickets.after,tickets);assert.equal(r.tickets.earned,tickets);
  assert.equal(act(last).replayed,true);assert.equal(get().campus.available,tickets);
 }
 assert.equal(get().campus.rolls,0);assert.equal(get().campus.position,0);
 assert.equal(store.getFortune(a,p.context).fortune.capsules.earnedToday,2);
 assert.deepEqual(p.profile(),before);
 p.visit('illusionSwamp');assert.equal(finish(school(1106)).receipt.tickets,undefined);
 assert.equal(get().campus.available,tickets);
});

test('疯狂校园 · 隔离房间、退场、过期和战败不计券，发券跟末回合同步回滚',t=>{
 for(const reason of ['lost','scope-left','expired','abandoned','save']){
  const {act,p,a,db,actors,school,turn,tick,now,get,finish}=setup(t);
  const b=school();tick(501);
  assert.throws(()=>act(turn(b),{}),{code:'EXPEDITION_PRESENCE'});
  actors.get(a).server=20;assert.throws(()=>act(turn(b)),{code:'EXPEDITION_PRESENCE'});actors.get(a).server=1;
  if(reason==='scope-left')p.visit('boxSchool',20);
  if(reason==='expired')tick(b.expiresAt-now());
  if(reason==='abandoned')act({action:'leaveExpedition',expeditionId:b.id});
  if(reason==='lost'){
   db.prepare("UPDATE kunta_state SET data=json_set(data,'$.expedition.playerHp',1) WHERE account=?").run(a);
   finish();
  }
  if(reason==='save'){
   db.exec("CREATE TRIGGER stuck BEFORE INSERT ON kunta_events BEGIN SELECT RAISE(ABORT,'no-ticket');END");
   let last;
   assert.throws(()=>finish(b,q=>{last=q;}),/no-ticket/);
   assert.equal(get().campus.earned,0);assert.equal(get().expedition.turn,last.turn);
   db.exec('DROP TRIGGER stuck');
   const r=act(last).kunta.expedition.receipt;
   assert.equal(r.outcome,'won');assert.equal(act(last).kunta.campus.earned,r.tickets.quantity);
  }else{
   const r=get().expedition.receipt;
   assert.equal(r.outcome,reason);assert.equal(r.tickets,undefined);assert.equal(get().campus.earned,0);
  }
 }
});

test('疯狂校园 · 本机环形棋盘的空位、经验、遇怪和绕回起点都以真实点数结算',()=>{
 const board={campus:{earned:36,steps:0,rolls:0,last:null,finds:{}}};
 let xp=0;
 for(const [die,steps,square]of [[2,2,10],[1,3,0],[2,5,20],[5,10,20],[5,15,20],[5,20,0]]){
  const before=campusView(board);
  const r=rollCampus(board,{requestId:randomUUID(),server:1,...before},0,(_,n)=>{xp+=n;return n;},(low,high)=>{
   assert.equal(low,1);assert.equal(high,7);return die;
  });
  assert.equal(r.square,square);assert.equal(r.xpAdded,square);
  assert.equal(r.steps,steps);assert.equal(r.previous,steps-die);
  assert.equal(r.before,before.available);assert.equal(r.after,r.before-6);
 }
 assert.equal(xp,70);assert.equal(campusView(board).position,0);assert.equal(campusView(board).available,0);
});

test('疯狂校园 · 掷骰只在城东，当面核对站台、余额、棋位、次数和六券价格',t=>{
 const {get,p,act,roll,seed,pause,db,count}=setup(t);
 assert.throws(()=>act(roll()),{code:'EXPEDITION_PRESENCE'});
 p.visit('4');seed(5);assert.throws(()=>act(roll()),{code:'CAMPUS_EMPTY'});
 seed();const q=roll(),before=get();
 for(const patch of [{cost:1},{die:6},{steps:-1},{rolls:-1},{confirmed:false},{xpAdded:100},{scene:'1'}])
  assert.throws(()=>act({...q,...patch}),{status:400});
 assert.throws(()=>act(q,{}),{code:'EXPEDITION_PRESENCE'});
 for(const patch of [{steps:1},{rolls:1}])assert.throws(()=>act({...q,...patch}),{code:'CAMPUS_CHANGED'});
 pause(true);assert.throws(()=>act(q),{status:503});pause(false);
 for(const table of ['kunta_events','kunta_actions']){
  db.exec("CREATE TRIGGER jam BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(ABORT,'no-roll');END");
  assert.throws(()=>act(q),/no-roll/);assert.deepEqual(get(),before);assert.equal(count('campusRoll'),0);
  db.exec('DROP TRIGGER jam');
 }
 const data=act(q),r=data.campusRoll;
 assert.equal(r.after,6);assert.deepEqual(data.kunta.campus.last,r);assert.equal(data.kunta.totalXp,before.totalXp+r.xpAdded);
 assert.equal(data.kunta.dojo.energy,before.dojo.energy);assert.equal(count('campusRoll'),1);
 pause(true);assert.deepEqual(act(q).campusRoll,r);
 assert.throws(()=>act({...q,steps:1}),{code:'KUNTA_REQUEST_CONFLICT'});pause(false);
 assert.throws(()=>act({...q,requestId:randomUUID()}),{code:'KUNTA_REVISION'});
 assert.equal(get().campus.available,6);
});

test('疯狂校园 · 落在怪物格先备战，胜利只发对应面具，不串副本、卡片、扭蛋币和首胜经验',t=>{
 for(const [die,art]of [[1,'pulse'],[4,'cicada']]){
  const {get,p,a,store,act,finish,fight,seed,roll,db}=setup(t);
  p.visit('4');seed(12,die,2);
  assert.throws(()=>act(roll()),{code:'CAMPUS_PENDING'});
  const q=fight(),old=get();assert.equal(q.art,art);
  assert.throws(()=>act({...q,art:art==='pulse'?'cicada':'pulse'}),{code:'CAMPUS_TURN'});
  assert.throws(()=>act({...q,rolls:2}),{code:'CAMPUS_TURN'});
  const result=act(q),b=result.kunta.expedition;
  assert.deepEqual(result.campusBattle,{requestId:q.requestId,id:b.id,art,roll:1,server:q.server});
  assert.equal(b.target.key,'campus:'+art);assert.equal(b.campusRoll,1);
  assert.equal(b.rules.energy,0);assert.equal(b.card,undefined);
  assert.equal(act(q).replayed,true);
  assert.throws(()=>act(roll()));assert.throws(()=>act(fight()));
  const {last,receipt:r}=finish(b);
  assert.equal(r.outcome,'won');assert.equal(r.campus.roll,1);
  assert.equal(r.campus.maskResult,'won');assert.equal(r.campus.mask.itemId,'mask:'+art);
  assert.equal(act(last).replayed,true);
  for(const key of ['bounty','tickets','cardUsed','mask','material','dungeonXp','fortune','nianPoints'])assert.equal(r[key],undefined);
  const now=get();
  assert.equal(now.campus.available,6);assert.equal(now.campus.last.battle.id,b.id);
  assert.equal(now.campus.last.battle.maskResult,'won');assert.equal(now.totalXp,old.totalXp);
  assert.deepEqual(now.explored,old.explored);assert.equal(now.dojo.energy,old.dojo.energy);
  assert.equal(now.bag.filter(i=>i.itemId==='mask:'+art).length,1);
  assert.equal(db.prepare('SELECT count(*) n FROM kunta_fortune_marks WHERE account=?').get(a).n,0);
  assert.throws(()=>act(fight()),{code:'CAMPUS_TURN'});
  assert.equal(act(roll()).campusRoll.after,0);
  assert.equal(act(last).kunta.campus.rolls,2);
  assert.deepEqual(act(q).campusBattle,result.campusBattle);
  assert.equal(store.getKunta(a).kunta.campus.available,0);
 }
});

test('疯狂校园 · 同一格过期、切站、主动退出或败北均不再发券或发面具，棋盘可继续走',t=>{
 for(const outcome of ['expired','scope-left','abandoned','lost']){
  const {get,p,a,tick,now,act,finish,fight,seed,turn,roll,db}=setup(t);
  p.visit('4');seed(12,1,2);const before=get();
  const b=act(fight()).kunta.expedition;
  assert.throws(()=>act(turn(b),{}),{code:'EXPEDITION_PRESENCE'});
  if(outcome==='expired')tick(b.expiresAt-now());
  if(outcome==='scope-left')p.visit('4',20);
  if(outcome==='abandoned')act({action:'leaveExpedition',expeditionId:b.id});
  if(outcome==='lost'){
   db.prepare("UPDATE kunta_state SET data=json_set(data,'$.expedition.playerHp',1) WHERE account=?").run(a);
   finish();
  }
  const v=get();assert.equal(v.campus.last.battle.status,outcome);
  assert.equal(v.expedition.receipt.campus.maskResult,undefined);
  assert.deepEqual(v.bag,before.bag);
  assert.equal(act(roll()).kunta.campus.available,0);
 }
});

test('疯狂校园 · 面具与末回合同一事务，已有同款不重复给，重开存档能核对棋子与余额',t=>{
 const {get,p,a,act,seed,fight,finish,filename,actors,now,db,roll}=setup(t);
 p.visit('4');seed(12,4,2);act(fight());
 db.exec("CREATE TRIGGER stop BEFORE INSERT ON kunta_actions WHEN json_extract(NEW.result,'$.growth.campus.maskResult')='won' BEGIN SELECT RAISE(ABORT,'lost-mask');END");
 let q;assert.throws(()=>finish(undefined,v=>{q=v;}),/lost-mask/);
 assert.equal(get().campus.last.battle.status,'active');
 assert.equal(get().bag.some(i=>i.itemId==='mask:cicada'),false);
 db.exec('DROP TRIGGER stop');assert.equal(act(q).growth.campus.maskResult,'won');
 seed(24,4);act(fight());
 assert.equal(finish().receipt.campus.maskResult,'complete');
 const body=roll(),r=act(body);
 assert.equal(get().bag.filter(i=>i.itemId==='mask:cicada').length,1);
 const boot=createStore({filename,now,getLiveActor:(id,ctx)=>id===a&&ctx?.sessionId===p.context.sessionId?actors.get(a):null});
 try{
  const fresh=boot.kuntaAction(a,body,p.context);
  assert.equal(fresh.replayed,true);
  assert.deepEqual(fresh.campusRoll,r.campusRoll);assert.deepEqual(fresh.kunta.campus,r.kunta.campus);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{boot.close();}
});

test('疯狂校园 HTTP · 并发重试只掷一次，旧请求可查原收据但不会让棋盘倒走',async t=>{
 const g=setup(t),{p,get,seed,fight,act,finish,roll,count,pause}=g;
 const call=await activityApi(t,g),post=b=>call(p,'kunta/action',b);
 p.visit('4');seed(24);const q=roll();
 assert.equal((await call(null,'kunta/action',q)).status,401);
 assert.equal((await post({...q,die:3})).status,400);
 pause(true);assert.equal((await post(q)).status,503);pause(false);
 const [a,b]=await Promise.all([post(q),post(q)]);
 assert.equal(a.status,200);assert.equal(b.status,200);
 assert.deepEqual([a.replayed,b.replayed].sort(),[false,true]);
 assert.deepEqual(a.campusRoll,b.campusRoll);assert.equal(count('campusRoll'),1);
 if(get().campus.target){act(fight());finish();}
 const second=await post(roll());assert.equal(second.kunta.campus.available,12);
 const replay=await post(q);
 assert.deepEqual(replay.campusRoll,a.campusRoll);
 assert.deepEqual(replay.kunta.campus,second.kunta.campus);assert.equal(count('campusRoll'),2);
});

test('疯狂校园 · 两栋楼的副本胜利与扭蛋挑战、开宝箱分开结算',t=>{
 const {get,act,a,db,store,school,finish}=setup(t);
 db.prepare("UPDATE kunta_state SET data=json_set(data,'$.secretOrders',50,'$.totalXp',220,'$.capsules',json(?)) WHERE account=?")
  .run(JSON.stringify({draws:1,wealth:1,blessing:0}),a);
 const enter=(action,fields={})=>act({action,scene:'boxSchool',server:1,expectedRevision:get().revision,confirmed:true,...fields}).kunta;
 const extra=enter('startDuoduo').expedition;
 assert.equal(extra.earnsTickets,undefined);
 const other=finish(extra).receipt;assert.equal(other.outcome,'won');
 assert.equal(other.tickets,undefined);assert.equal(get().campus.available,0);
 for(const id of [1072,1073,1512,1513])assert.equal(finish(school(id)).receipt.outcome,'won');
 let earned=get().campus.earned;
 for(const spec of store.kuntaCatalog().expeditions.raids.filter(r=>[1,5].includes(r.id))){
  for(const {depth} of spec.stages){
   const b=enter('startRaid',{areaId:spec.id,gate:1,depth,orders:depth===1?spec.orders:0,energy:depth===1?spec.energy:0}).expedition;
   assert.equal(b.earnsTickets,true);
   const {receipt:r,last}=finish(b);
   assert.equal(r.outcome,'won');assert.equal(r.tickets.before,earned);
   assert.ok(r.tickets.quantity>=1&&r.tickets.quantity<=10);
   earned+=r.tickets.quantity;
   assert.equal(act(last).kunta.campus.available,earned);
  }
  assert.equal(enter('openRaidChest',{areaId:spec.id}).campus.earned,earned);
 }
 assert.equal(get().raids[1].wins.length,3);assert.equal(get().raids[5].wins.length,4);
 assert.equal(get().secretOrders,0);
});

test('疯狂校园 · 第一场中途离校后仍能查看空券记录，旧战斗保留当时的发放资格',t=>{
 const {get,p,act,finish,school}=setup(t);
 school();p.visit('illusionSwamp');
 assert.equal(get().expedition.status,'scope-left');assert.equal(get().campus.available,0);
 p.visit('boxSchool');
 const b=act({action:'startExpedition',areaId:1072,depth:0,gate:0,expectedRevision:get().revision},{}).kunta.expedition;
 assert.equal(b.earnsTickets,undefined);
 assert.equal(finish(b).receipt.tickets,undefined);
 assert.equal(get().campus.available,0);
});
