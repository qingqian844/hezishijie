import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {spiritTrialHttpFixture} from './helpers/spirit-trial-http-fixture.mjs';

const path='spirits/treasure';
const request=()=>randomBytes(16).toString('hex');
const start=(state,instanceId=state.pets[0].instanceId)=>({action:'start',instanceId,revision:state.revision,requestId:request()});
const dig=(state,cell)=>({action:'dig',cell,revision:state.revision,requestId:request()});
function board(t){
  const x=sceneActivity(t),a=x.player('寻宝伙伴','spiritRoom'),live=x.actors.get(a.account);
  live.owner=a.account;
  x.store.chooseStarterSpirit(a.account,'dropBaby');
  const get=()=>x.store.getSpiritTreasure(a.account,a.context);
  const act=body=>x.store.spiritTreasureAction(a.account,body,a.context);
  const herbs=()=>x.store.getSpirits(a.account).spirits.medicines.find(row=>row.id==='leaf')?.count||0;
  return {...x,a,live,get,act,herbs};
}
// Solve by following visible arrows one square at a time, never inspecting the answer.
function next(s){
  assert.ok(!('target' in s.round)&&!('task' in s.round));
  const {digs}=s.round,d=digs.at(-1);
  if(!d)return 7;
  const step={'↖':-6,'↑':-5,'↗':-4,'←':-1,'→':1,'↙':4,'↓':5,'↘':6};
  assert.ok(digs.length<6&&d.distance>0);
  if(digs.length>1)assert.ok(d.distance<digs.at(-2).distance);
  return d.cell+step[d.arrow];
}
function solve(x,s){
  while(!s.round.done)s=x.act(dig(s,next(s)));
  assert.equal(s.round.digs.at(-1).distance,0);return s;
}

test('1014: Cookie、本人小屋 WS、孵化和试炼胜利后寻宝，重连能交任务并只领一次',async t=>{
  const x=await spiritTrialHttpFixture(t),a=x.a;
  x.prepare1014(a);
  const ws=await x.connect(a);await ws.join();await x.begin1014(a);
  const {row}=await x.hatch(a);
  const get=()=>x.ok(a,'/api/'+path),act=body=>x.ok(a,'/api/'+path+'/action',{method:'POST',body});
  const before=await get();
  assert.equal(before.mission,false);
  const early=await act(start(before));
  await x.win(a,await x.startFight(a,row.instanceId));
  const eligible=await get();assert.equal(eligible.mission,true);assert.equal(eligible.round.restartForMission,true);
  let state=early;
  while(!state.round.done)state=await act(dig(state,next(state)));
  assert.equal(state.round.advanced,false);assert.equal(x.missionState(a).step,2);
  assert.equal(state.round.award,true);
  state=await act(start(state));
  let last;
  while(!state.round.done){last=dig(state,next(state));state=await act(last);}
  assert.equal(state.round.advanced,true);assert.equal(state.round.award,false);assert.equal(state.mission,false);
  await x.restart();
  const fresh=await x.connect(a);await fresh.join();
  assert.deepEqual((await get()).round,state.round);
  assert.equal((await act(last)).replayed,true);
  assert.equal((await x.ok(a,'/api/missions')).missions.active.status,'ready');
  const claim=()=>x.task(a,{action:'claim',missionId:'1014'});
  const done=await claim();assert.equal(done.status,200,done.data.message);
  assert.ok(x.missionState(a).claimed.includes('1014'));
  assert.equal((await claim()).status,409);
});

test('随身精灵、旧档和本日首奖：失败回滚、重放、次日重置均不多发药品',t=>{
  const x=board(t),{a,store,db,act,get,herbs}=x;
  a.mission('1014',2);
  const initial=get(),id=initial.pets[0].instanceId,coins=a.profile().coins;
  assert.ok(id);assert.equal(initial.round,null);assert.equal(herbs(),0);
  const begin=start(initial),first=act(begin);
  assert.deepEqual(act(begin).round,first.round);
  assert.throws(()=>act({...begin,instanceId:'x'}),{code:'TREASURE_ID'});
  db.exec("CREATE TRIGGER no_treasure BEFORE INSERT ON mission_receipts WHEN NEW.kind='spiritTreasure' BEGIN SELECT RAISE(ABORT,'rollback test'); END;");
  assert.throws(()=>solve(x,first),/rollback test/);
  assert.equal(get().round.done,false);assert.equal(herbs(),0);assert.equal(a.progress().step,3);
  db.exec('DROP TRIGGER no_treasure');
  let state=solve(x,get());
  assert.equal(state.round.advanced,true);assert.equal(a.progress().status,'ready');
  assert.equal(herbs(),1);assert.equal(state.canEarn,false);
  assert.throws(()=>act(dig(state,0)),{code:'TREASURE_ENDED'});
  state=solve(x,act(start(state)));
  assert.equal(herbs(),1);assert.equal(state.round.award,false);
  x.tick(13*3600000);
  assert.equal(get().canEarn,true);
  state=solve(x,act(start(state)));assert.equal(state.round.award,true);
  assert.equal(herbs(),2);assert.equal(a.profile().coins,coins);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM spirit_treasure').get().n,1);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM mission_receipts WHERE kind='spiritTreasure'").get().n,1);
  assert.throws(()=>store.recordTrustedAction(a.account,'spiritAction',{action:'treasure',success:true,instanceId:id}),{code:'MISSION_EVIDENCE'});
});

test('冒领、跨房、收回精灵、互动或对战、重复点击和旧回合不能改变棋盘',async t=>{
  const x=board(t),{a,live,store}=x,req=await activityApi(t,x);
  const state=x.get(),id=state.pets[0].instanceId;
  const send=body=>req(a,path+'/action',body);
  assert.equal((await req(null,path)).status,401);
  assert.equal((await req(a,path+'?id=1')).status,400);
  assert.equal((await req(a,path+'/action',start(state),'https://wrong.invalid')).status,403);
  assert.equal((await send({...start(state),target:0})).status,400);
  assert.equal((await send(start(state,'别人的'))).code,'TREASURE_PET');
  const s=await send(start(state)),body=dig(s,5);
  assert.equal(s.status,200);
  for(const value of [null,-1,20,0.25,'2',false,{}])assert.equal((await send(dig(s,value))).status,400);
  assert.equal((await send({...body,won:true})).status,400);
  assert.equal((await send(dig(state,0))).code,'TREASURE_STALE');
  for(const [field,value] of [['owner','someone'],['server',2],['scene','1'],['sessionId','else'],['spiritInteraction',true]]){
    const old=live[field];live[field]=value;assert.equal((await send(body)).status,409);live[field]=old;
  }
  const pet=action=>store.spiritAction(a.account,{action,instanceId:id});
  pet('store');assert.equal((await send(body)).code,'TREASURE_PET');pet('carry');
  assert.deepEqual(x.get().round,s.round);
  const [p,q]=await Promise.all([send(body),send(body)]);
  assert.equal(p.status,200);assert.deepEqual(p.round,q.round);
  assert.equal(p.round.digs.length,1);
  assert.equal((await send(dig(p,5))).code,p.round.done?'TREASURE_ENDED':'TREASURE_DUG');
  const fresh=await send(start(p));
  store.spiritAction(a.account,{action:'startFight',mode:'trial',instanceId:id});
  assert.equal((await send(dig(fresh,5))).code,'TREASURE_PET');
  assert.equal(x.get().round.digs.length,0);
});

test('寻宝跟随所选个体的进化形态，同种伙伴、已完成地图和新地图各自取图',t=>{
  const x=board(t),{a,store,db,act,get}=x;
  const pets=['seedBaby','numbMonkey','dropBaby','thunderMice','numbMonkey'].map((id,i)=>({
    id,xp:400,instanceId:'pet-'+i,evolution:i===4?0:1,location:'bag'
  }));
  db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.spirits',json(?)) WHERE account=?").run(JSON.stringify(pets),a.account);
  const first=get(),files=['bloom.svg','cool-monkey.svg','tide.svg','bolt.svg','numbMonkey.png'];
  assert.deepEqual(first.pets.map(p=>p.image.split('/').at(-1)),files);
  const started=act(start(first,'pet-4'));
  assert.ok(started.round.image.endsWith('numbMonkey.png'));
  store.spiritAction(a.account,{action:'evolve',instanceId:'pet-4'});
  const resumed=get();
  assert.equal(resumed.round.name,'酷酷猴');assert.equal(resumed.round.id,started.round.id);
  assert.ok(resumed.round.image.endsWith('cool-monkey.svg'));
  const end=solve(x,resumed);
  assert.equal(end.round.image,resumed.round.image);assert.equal(end.round.instanceId,'pet-4');
  store.spiritAction(a.account,{action:'store',instanceId:'pet-4'});
  assert.deepEqual(get().round,end.round);
  assert.ok(act(start(get(),'pet-3')).round.image.endsWith('bolt.svg'));
  store.spiritAction(a.account,{action:'changeLook',instanceId:'pet-3',appearance:2,expectedRevision:store.getProfile(a.account).revision});
  assert.ok(get().round.image.endsWith('storm.svg'));
});

test('草地每天随青草露首次找到锻炼道具，重看和再挖无额外道具',t=>{
 const x=board(t),{a,get,store,tick}=x;
 const inventory=()=>store.getSpiritGym(a.account,a.context).gym.items;
 const search=()=>{
  let m=x.act(start(get())),req;
  while(!m.round.done){req=dig(m,next(m));m=x.act(req);}
  const after=inventory(),again=x.act(req);
  assert.ok(again.replayed);assert.deepEqual(again.round,m.round);assert.deepEqual(inventory(),after);
  return m.round;
 };
 const first=search();
 assert.ok(first.award);assert.deepEqual(inventory().lastDrop,first.gymDrop);assert.equal(first.gymDrop.id,first.id);
 assert.equal(first.gymDrop.source,'treasure');assert.equal(inventory().quantity,1);
 assert.equal(search().gymDrop,undefined);assert.equal(inventory().quantity,1);
 tick(86400000);const nextDay=search();
 assert.equal(nextDay.gymDrop.before,1);assert.equal(nextDay.gymDrop.after,2);
 assert.equal(inventory().quantity,2);
});
