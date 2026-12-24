import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';

function setup(t){
 const x=sceneActivity(t),{store,tick}=x,p=x.player('夏日隐卫','midao'),a=p.account;
 const get=()=>store.getKunta(a).kunta,fortune=()=>store.getFortune(a,p.context).fortune;
 const stars=()=>store.getSummerStars(a,p.context).summerStars;
 const act=(body,ctx=p.context)=>store.kuntaAction(a,{requestId:randomUUID(),...body},ctx);
 const enter=()=>({action:'startDuoduo',scene:p.profile().scene,server:p.profile().server,
  confirmed:true,expectedRevision:get().revision,requestId:randomUUID()});
 const turn=b=>({action:'expeditionTurn',move:'attack',requestId:randomUUID(),turn:b.turn,expeditionId:b.id});
 function finish(b=get().expedition,check=()=>{}){
  let last;
  while(b.status==='active'){
   assert.ok(b.turn<60);tick(501);
   last=turn(b);check(last);b=act(last).kunta.expedition;
  }
  return {last,receipt:b.receipt};
 }
 function dungeon(){
  const b=act({action:'startExpedition',areaId:1,depth:1,gate:1,expectedRevision:get().revision}).kunta.expedition;
  assert.equal(finish(b).receipt.outcome,'won');
 }
 function spin(){
  for(let i=0;i<3;i++)dungeon();
  const body={action:'spin',ticket:fortune().ticket,requestId:randomUUID(),id:'capsule'};
  const reply=store.fortuneAction(a,body,p.context);
  assert.equal(reply.receipt.spent,3);assert.equal(store.fortuneAction(a,body,p.context).replayed,true);
  return reply;
 }
 store.yinweiMissionAction(a,{action:'guard',missionId:1});
 act({action:'enroll',expectedRevision:0});p.visit('boxSchool');
 return {...x,p,a,get,act,fortune,stars,enter,turn,finish,spin,dungeon};
}

test('战斗达人 · 三场教学楼得币，扭蛋后另行确认，不抢年兽或法宝，不给普通副本补发手杖',t=>{
 const {get,act,stars,fortune,enter,spin,finish,store,a}=setup(t);
 assert.throws(()=>act(enter()),{code:'EXPEDITION_TICKET'});
 const {fortune:before}=spin(),k=get();
 assert.deepEqual(before.duoduo,{draws:1,used:0,remaining:1,active:false});
 assert.equal(stars().stars,0);assert.equal(stars().canes,0);
 assert.equal(store.getPublicKunta(a).duoduo,undefined);
 const req=enter();
 for(const bad of [{confirmed:false},{scene:'meditationRoom'},{scene:'deepSea'},{server:20},{canes:16},
    {expectedRevision:k.revision-1},{gate:1},{energy:0},{id:'event:duoduo'},{duoduoUsed:0}])
  assert.throws(()=>act({...req,...bad}));
 assert.throws(()=>act(req,{}),{code:'EXPEDITION_PRESENCE'});
 assert.equal(fortune().duoduo.remaining,1);assert.equal(get().revision,k.revision);
 const b=act(req).kunta.expedition;
 assert.equal(b.target.key,'event:duoduo');assert.equal(b.summerDraw,1);assert.equal(b.rules.energy,0);
 assert.equal(act(req).replayed,true);assert.equal(fortune().duoduo.active,true);
 assert.equal(get().duoduo.remaining,0);
 assert.throws(()=>act(enter()),{code:'KUNTA_BUSY'});
 const {last,receipt:r}=finish();
 assert.equal(r.outcome,'won');assert.equal(r.first,false);assert.equal(r.xpAdded,0);
 assert.equal(r.summer.kind,'canes');assert.equal(r.summer.source,'duoduo:'+b.id);
 assert.equal(r.summer.amount,16);assert.equal(r.summer.lit,true);assert.equal(r.summer.stars,1);
 for(const key of ['mask','fortune','cardUsed','bounty','material','nianPoints','sports','bossPrize'])assert.equal(r[key],undefined);
 assert.deepEqual(act(last).kunta.expedition.receipt,r);assert.equal(act(last).replayed,true);
 assert.throws(()=>act(enter()),{code:'EXPEDITION_TICKET'});
 const after=fortune(),done=get();
 for(const key of ['today','total','capsules','nian','festival','crystals'])assert.deepEqual(after[key],before[key]);
 assert.equal(done.dojo.energy,k.dojo.energy);assert.equal(done.totalXp,k.totalXp);
 assert.deepEqual(done.explored,k.explored);assert.deepEqual(done.bag,k.bag);
 assert.equal(stars().canes,16);assert.equal(stars().stars,1);
});

test('战斗达人 · 战斗按结算日点星，同日两胜累加，隔日跨站从存档再读仍是原单',t=>{
 const {spin,stars,act,enter,tick,p,get,finish,filename,a,actors,now,db,store}=setup(t);
 spin();spin();
 for(const lit of [true,false]){
  act(enter());
  const m=finish().receipt.summer;
  assert.equal(m.lit,lit);assert.equal(m.stars,1);
 }
 assert.equal(stars().canes,32);
 tick(86400000);spin();p.visit('illusionSwamp',20);
 const rank=store.getSummerTreasure(a,p.context).summerTreasure;
 assert.deepEqual(rank.scores.canes.yesterday.mine,{place:1,amount:32});
 assert.equal(rank.scores.canes.ready,true);
 const first=act(enter()).kunta.expedition;
 assert.equal(first.scene,'illusionSwamp');assert.equal(first.server,20);
 tick(501);
 const turn=()=>({action:'expeditionTurn',move:'attack',expeditionId:first.id,turn:0});
 assert.throws(()=>act(turn(),{}),{code:'EXPEDITION_PRESENCE'});
 actors.get(a).server=1;assert.throws(()=>act(turn()),{code:'EXPEDITION_PRESENCE'});actors.get(a).server=20;
 const {last,receipt:r}=finish();assert.equal(r.summer.stars,2);assert.equal(stars().canes,48);
 assert.equal(db.prepare("SELECT count(*) n FROM summer_marks WHERE kind='canes'").get().n,3);
 const boot=createStore({filename,now,getLiveActor:(account,ctx)=>account===a&&ctx?.sessionId===p.context.sessionId?actors.get(a):null});
 try{
  assert.equal(boot.kuntaAction(a,last,p.context).replayed,true);
  assert.deepEqual(boot.getKunta(a).kunta.duoduo,get().duoduo);
  assert.equal(boot.getSummerStars(a,p.context).summerStars.canes,48);
 }finally{boot.close();}
});

test('战斗达人 · 旧存档计入扭蛋次数，过期、切站、撤退或败北都不点亮活跃星',t=>{
 for(const status of ['expired','scope-left','abandoned','lost']){
  const {get,act,enter,tick,now,finish,p,stars,db,a,dungeon,fortune}=setup(t);
  for(let i=0;i<3;i++)dungeon();
  db.prepare("UPDATE kunta_state SET data=json_set(data,'$.capsules',json(?)) WHERE account=?")
    .run(JSON.stringify({draws:1,wealth:1,blessing:0}),a);
  assert.equal(fortune().duoduo.remaining,1);
  const b=act(enter()).kunta.expedition;
  if(status==='expired')tick(b.expiresAt-now());
  if(status==='scope-left')p.visit('boxSchool',20);
  if(status==='abandoned')act({action:'leaveExpedition',expeditionId:b.id});
  if(status==='lost'){
   db.prepare("UPDATE kunta_state SET data=json_set(data,'$.expedition.playerHp',1) WHERE account=?").run(a);
   finish();
  }
  const r=get().expedition.receipt;
  assert.equal(r.outcome,status);assert.equal(r.summer,undefined);assert.equal(stars().canes,0);
  assert.equal(stars().stars,0);assert.equal(fortune().duoduo.remaining,0);
  assert.throws(()=>act(enter()),{code:'EXPEDITION_TICKET'});
 }
});

test('战斗达人 · 末回合手杖、战报或请求收据写入失败则整回合回退，原单恢复一次',t=>{
 const {db,spin,stars,get,act,enter,finish}=setup(t);
 spin();act(enter());let last;
 db.exec("CREATE TRIGGER jam BEFORE INSERT ON summer_marks BEGIN SELECT RAISE(ABORT,'duoduo-stop'); END");
 assert.throws(()=>finish(undefined,body=>{last=body;}),/duoduo-stop/);
 db.exec('DROP TRIGGER jam');
 for(const table of ['kunta_events','kunta_actions']){
  db.exec("CREATE TRIGGER jam BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(ABORT,'duoduo-stop'); END");
  assert.throws(()=>act(last),/duoduo-stop/);
  assert.equal(stars().canes,0);assert.equal(stars().stars,0);
  assert.equal(get().expedition.turn,last.turn);assert.equal(get().expedition.status,'active');db.exec('DROP TRIGGER jam');
 }
 assert.throws(()=>act({...last,summer:{amount:160}}),{code:'KUNTA_FIELDS'});
 assert.equal(act(last).kunta.expedition.receipt.summer.amount,16);assert.equal(act(last).replayed,true);
 assert.equal(stars().canes,16);assert.equal(stars().stars,1);
});

test('战斗达人 · 同号并发开战和末回合各记一次，身份、站台及更新期间的入口受限',async t=>{
 const x=setup(t),{spin,get,enter,p,turn,stars,tick}=x;
 let draining=true;
 const api=await activityApi(t,x,{isDeploymentDraining:()=>draining});
 const call=b=>api(p,'kunta/action',b);
 spin();const start=enter();
 assert.equal((await api(null,'kunta/action',start)).status,401);
 assert.equal((await call(start)).status,503);
 draining=false;
 const pair=async body=>{
  const results=await Promise.all([call(body),call(body)]);
  assert.deepEqual(results.map(r=>r.status),[200,200]);
  assert.deepEqual(results.map(r=>r.replayed).sort(),[false,true]);
  return results[0].kunta.expedition;
 };
 let b=await pair(start);
 assert.equal(get().duoduo.used,1);
 while(b.status==='active'){
  assert.ok(b.turn<30);tick(501);
  b=await pair(turn(b));
 }
 assert.equal(b.receipt.summer.amount,16);assert.equal(stars().canes,16);
});

test('战斗达人 · 北京时间零点跨日看末回合，跑完小车挑战赛当天打赢多多不重复点星',t=>{
 const {p,tick,now,store,actors,a,spin,stars,act,enter,finish}=setup(t);
 spin();spin();
 const edge=(Math.floor((now()+28800000)/86400000)+1)*86400000-28800000;
 tick(edge-now()-500);act(enter());
 const first=finish().receipt.summer;
 assert.equal(first.day,stars().today);assert.equal(first.stars,1);assert.equal(stars().lit,true);
 tick(86400000);
 p.visit('garage');actors.get(a).owner=a;
 store.savePosition(a,{scene:'garage',server:1,visitOwner:a});
 const race=data=>store.garageAction(a,data,p.context);
 const {instanceId}=race({action:'claimStarter'}).garage.cars[0];
 const run=race({action:'startChallenge',instanceId,previousRaceId:null,opponent:'fanbupa'}).race;
 tick(run.readyAt-now());
 const award=race({action:'finishRace',raceId:run.raceId}).race.summer;
 assert.equal(award.lit,true);assert.equal(award.stars,2);
 p.visit('boxSchool');act(enter());
 const next=finish().receipt.summer;
 assert.equal(next.lit,false);assert.equal(stars().stars,2);assert.equal(stars().canes,32);assert.equal(stars().goggles,award.amount);
});
