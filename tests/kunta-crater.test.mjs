import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './helpers/scene-activity.mjs';
import {expeditionCatalog} from '../server/expedition-catalog.mjs';

function island(t){
 const x=sceneActivity(t),{store}=x;
 x.tick(Date.parse('2012-11-03T04:00:00Z')-x.now());
 const p=x.player('地瓜小队','midao'),a=p.account;
 const send=(body,context=p.context)=>store.kuntaAction(a,body,context);
 store.yinweiMissionAction(a,{action:'guard',missionId:1});
 send({action:'enroll',requestId:randomUUID(),expectedRevision:0});
 p.visit('gravelDesert');
 const k=()=>store.getKunta(a).kunta;
 const start=(id=2401)=>({action:'startExpedition',requestId:randomUUID(),areaId:id,gate:0,depth:0,expectedRevision:k().revision});
 const turn=(b,move='attack')=>({action:'expeditionTurn',requestId:randomUUID(),expeditionId:b.id,turn:b.turn,move});
 const leave=b=>send({action:'leaveExpedition',requestId:randomUUID(),expeditionId:b.id});
 function win(id){
  let b=send(start(id)).kunta.expedition,body;
  while(b.status==='active'){
   x.tick(401);body=turn(b);b=send(body).kunta.expedition;
  }
  assert.equal(b.status,'won');return {r:b.receipt,body};
 }
 return {...x,p,a,k,send,start,turn,leave,win};
}

test('救岛 · 两地两次首胜，五战收集 25 颗，重发战斗不重记，个人卡不带材料',t=>{
 const {p,a,k,win,send,store}=island(t);
 assert.deepEqual(expeditionCatalog().areas.flatMap(r=>r.stages).filter(s=>s.stones).map(s=>[s.scene,s.stones]),
  [['gravelDesert',5],['illusionSwamp',5]]);
 assert.equal(k().craterStones,0);
 const profile=store.getProfile(a),bag=k().bag;
 for(let i=0;i<5;i++){
  if(i===3)p.visit('illusionSwamp',20);
  const {r,body}=win(i<3?2401:2402),snapshot=k();
  assert.equal(r.first,i===0||i===3);
  assert.equal(r.xpAdded,r.first?10:0);
  assert.deepEqual(r.stones,{quantity:5,before:i*5,after:(i+1)*5});
  assert.equal(r.itemId,null);assert.equal(r.bossPrize,undefined);
  assert.equal(send(body).replayed,true);assert.deepEqual(k(),snapshot);
  assert.equal(k().craterStones,r.stones.after);
 }
 assert.equal(k().totalXp,20);assert.equal(k().dojo.energy,75);
 assert.equal(k().secretOrders,0);assert.deepEqual(k().bag,bag);
 assert.equal(store.getProfile(a).coins,profile.coins);
 assert.equal('craterStones' in store.getPublicKunta(a),false);
 assert.deepEqual(Object.keys(k().explored),['sentry:2401','sentry:2402']);
});

test('救岛 · 普通小怪不掉石，拒绝客户端指定掉落、错场景、离线、跨站或访客场景',t=>{
 const {actors,p,a,k,send,start,turn,leave,win}=island(t);
 const before=k(),live=actors.get(a);
 assert.throws(()=>send({...start(),stones:25}));
 assert.throws(()=>send(start(2402)),{code:'EXPEDITION_SCENE'});
 assert.throws(()=>send(start(),{}),{code:'EXPEDITION_PRESENCE'});
 for(const bad of [{server:2},{scene:'illusionSwamp'},{owner:a},{teamId:'team'}]){
  actors.set(a,{...live,...bad});
  assert.throws(()=>send(start()),{code:'EXPEDITION_PRESENCE'});
 }
 actors.set(a,live);assert.deepEqual(k(),before);
 const b=send(start()).kunta.expedition;
 actors.delete(a);
 assert.throws(()=>send(turn(b)),{code:'EXPEDITION_PRESENCE'});
 assert.equal(k().expedition.turn,0);
 actors.set(a,live);leave(b);
 assert.equal(k().expedition.status,'abandoned');
 assert.equal(k().craterStones,0);assert.equal(k().totalXp,0);
 assert.equal(win(1176).r.stones,undefined);assert.equal(k().craterStones,0);
});

test('救岛 · 已开战后到期、换站或走离场景都不会掉石',t=>{
 for(const why of ['time','server','leave']){
  const {p,k,start,send,tick,turn}=island(t);
  const b=send(start()).kunta.expedition;
  send(turn(b));
  if(why==='time')tick(1200000);
  else if(why==='server')p.visit('gravelDesert',2);
  else p.visit('illusionSwamp');
  assert.equal(k().expedition.status,why==='time'?'expired':'scope-left');
  assert.equal(k().craterStones,0);assert.equal(k().totalXp,0);
  assert.equal(k().expedition.receipt.stones,undefined);
 }
});

test('救岛 · 最后一击写战报失败时，战况、石头和经验同时回滚，同一请求可重试',t=>{
 const {send,start,turn,k,tick,db}=island(t);
 let b=send(start()).kunta.expedition;
 while(b.enemyHp>b.combat.attackDamage){tick(401);b=send(turn(b)).kunta.expedition;}
 tick(401);const last=turn(b),before=k();
 db.exec("CREATE TRIGGER deny_stones BEFORE INSERT ON kunta_events WHEN NEW.source_kind='expedition' BEGIN SELECT RAISE(ABORT,'save interrupted'); END");
 assert.throws(()=>send(last),/save interrupted/);assert.deepEqual(k(),before);
 db.exec('DROP TRIGGER deny_stones');
 assert.deepEqual(send(last).kunta.expedition.receipt.stones,{before:0,quantity:5,after:5});
 assert.equal(send(last).replayed,true);
 assert.equal(k().craterStones,5);assert.equal(k().totalXp,10);
});
