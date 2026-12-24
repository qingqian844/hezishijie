import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';

const day=86400000,stamp=t=>Math.floor((t+28800000)/day);
function prepare(t){
 let paused=false;
 const x=sceneActivity(t,{isDeploymentDraining:()=>paused});
 const {store,actors,db,now,tick}=x,a=x.player('星星赛车手','garage'),b=x.player('蓝天小车','1');
 const {account}=a;
 const home=()=>{a.visit('garage');actors.get(account).owner=account;store.savePosition(account,{scene:'garage',server:1,visitOwner:account});};
 home();
 const act=o=>store.garageAction(account,o,a.context);
 const id=act({action:'claimStarter'}).garage.cars[0].instanceId;
 const garage=()=>store.getGarage(account).garage;
 const route=(course=false)=>({instanceId:id,previousRaceId:garage().race?.raceId??null,
   ...course?{action:'startCourse',round:1}:{action:'startChallenge',opponent:'fanbupa'}});
 const start=(course=false)=>act(route(course)).race;
 const cross=race=>{tick(race.readyAt-now());return act({action:'finishRace',raceId:race.raceId}).race;};
 const see=(p=a)=>store.getSummerStars(p.account,p.context).summerStars;
 const earn=()=>store.summerStarsAction(account,body(),a.context);
 const body=(v=see())=>({action:'collect',scene:v.scene,server:v.server,requestId:'summer-030-2026',confirmed:true,ticket:v.ticket??'0'.repeat(32)});
 const rows=()=>db.prepare('SELECT * FROM summer_marks ORDER BY day,source').all();
 const enter=n=>{for(let i=1;i<=n;i++){if(i>1)tick(day);cross(start(i<=10));}};
 return {...x,a,b,account,act,id,route,start,garage,cross,see,body,earn,rows,enter,home,pause:v=>paused=v};
}
test('赛车达人 · 只在实际冲线时发防风镜，每个北京时间自然日只点一颗，同日换赛程仍能积累',t=>{
 const {store,account,rows,b,see,act,start,cross,garage,tick,now}=prepare(t);
 assert.equal(see().stars,0);assert.equal(see().goggles,0);
 const first=start();
 assert.equal(see().stars,0);assert.equal(first.summer,undefined);
 const podium=cross(first);
 assert.equal(podium.summer.kind,'goggles');
 assert.equal(podium.summer.lit,true);assert.equal(podium.summer.stars,1);
 const amount=podium.summer.amount;
 assert.ok(podium.place===1?amount>=5&&amount<=10:amount===3);
 assert.throws(()=>act({action:'finishRace',raceId:first.raceId}),{code:'GARAGE_RACE_FINISHED'});
 assert.deepEqual(garage().race.summer,podium.summer);
 const second=cross(start(true));
 assert.equal(second.summer.lit,false);assert.equal(second.summer.stars,1);
 assert.equal(see().goggles,amount+second.summer.amount);
 assert.deepEqual(see().history,[stamp(now())]);assert.equal(see().lit,true);
 store.respondFriend(b.account,store.requestFriend(account,b.account).request.id,'accept');
 assert.equal(store.getGarage(b.account,account).garage.race.summer,undefined);
 assert.equal(see(b).goggles,0);
 tick((stamp(now())+1)*day-28800000-now()-1);
 const race=start();
 tick();assert.equal(see().lit,false);
 const next=cross(race);
 assert.equal(next.summer.lit,true);assert.equal(next.summer.stars,2);
 assert.equal(next.summer.day,stamp(now()));assert.equal(rows().length,3);
 assert.deepEqual(see().history,[stamp(now()),stamp(now())-1]);
});

test('暑期活跃星 · 跳过、练习、拉力赛、未完赛或回滚没有入账，提交不能代填分数',t=>{
 const {db,see,act,start,cross,garage,tick,now,id,rows,route}=prepare(t);
 for(const mode of ['tutorial','solo']){
  const r=cross(act({action:'startRace',instanceId:id,mode}).race);
  assert.equal(r.summer,undefined);
 }
 const relay=act({action:'startRally',instanceId:id,previousRaceId:garage().race.raceId}).race;
 assert.equal(cross(relay).summer,undefined);
 const skip={action:'skipTrack',raceId:start(true).raceId};
 assert.equal(act(skip).race.summer,undefined);assert.equal(act(skip).replayed,true);
 assert.throws(()=>act({...route(),summer:{amount:99}}),{code:'GARAGE_FIELDS'});
 const current=start();tick(current.readyAt-now());
 const commit=()=>act({action:'finishRace',raceId:current.raceId});
 db.exec("CREATE TRIGGER closed BEFORE UPDATE ON garage_state BEGIN SELECT RAISE(ABORT,'test rollback'); END");
 assert.throws(commit,/test rollback/);
 assert.equal(rows().length,0);assert.equal(see().stars,0);assert.equal(garage().race.status,'active');
 db.exec('DROP TRIGGER closed');assert.equal(commit().race.summer.stars,1);
});

test('暑期活跃星 · 未满三十天、不同场景或会话、外来字段、伪造奖品都不能领取',async t=>{
 const x=prepare(t),{a,b,see,body,store,actors,account}=x;
 const api=await activityApi(t,x),path='summer-stars';
 assert.equal((await api(null,path)).status,401);
 const state=await api(a,path);assert.equal(state.status,200);assert.equal(state.summerStars.ticket,undefined);
 assert.equal((await api(a,path+'?account='+b.account)).status,400);
 const send=cmd=>store.summerStarsAction(account,cmd,a.context);
 const cmd=body();
 assert.throws(()=>send(cmd),{code:'SUMMER_STARS_STARS'});
 for(const bad of [{confirmed:false},{server:'1'},{hat:'10371'},{stars:30},{account:b.account},{amount:999}]){
  assert.throws(()=>send({...cmd,...bad}),{code:'SUMMER_STARS_FORM'});
 }
 assert.throws(()=>send({...cmd,scene:'1'}),{code:'SUMMER_STARS_PLACE'});
 assert.throws(()=>store.getSummerStars(account,b.context),{code:'SUMMER_STARS_ROOM'});
 const actor=actors.get(account);
 for(const override of [{server:20},{scene:'1'},{owner:''},{owner:b.account},{teamId:'team'}]){
  actors.set(account,{...actor,...override});assert.throws(()=>see(),{code:'SUMMER_STARS_ROOM'});
 }
});

test('暑期活跃星 · 用初始苹果车跑足三十个日期，双击与重开复用同一永久套装，绑定不可寄售',async t=>{
 const x=prepare(t),{a,b,account,see,body,enter,tick,now,db,store,actors,filename,pause,cross,start,earn}=x;
 enter(29);assert.equal(see().stars,29);assert.equal(see().ready,false);
 assert.throws(earn,{code:'SUMMER_STARS_STARS'});
 tick(day);cross(start());
 a.context=store.createSession(account);actors.get(account).sessionId=a.context.sessionId;
 const state=see(),cmd=body();
 assert.equal(state.ready,true);assert.equal(state.goal,30);assert.equal(state.prize,'10371');
 assert.equal(new Set(state.history).size,30);assert.equal(state.history[0],stamp(now()));
 const hit=data=>store.summerStarsAction(account,data,a.context);
 assert.throws(()=>hit({...cmd,ticket:'0'.repeat(32)}),{code:'SUMMER_STARS_STARS'});
 assert.throws(()=>store.summerStarsAction(b.account,{...cmd,scene:'1'},b.context),{code:'SUMMER_STARS_STARS'});
 pause(true);assert.throws(()=>hit(cmd),{code:'SUMMER_STARS_PAUSED'});pause(false);
 const old=a.profile();
 db.exec("CREATE TRIGGER paused BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'test late failure'); END");
 assert.throws(()=>hit(cmd),/test late failure/);
 db.exec('DROP TRIGGER paused');assert.equal(see().receipt,null);
 assert.deepEqual(a.profile().inventory.caps,old.inventory.caps);
 const api=await activityApi(t,x);
 const results=await Promise.all([api(a,'summer-stars/action',cmd),api(a,'summer-stars/action',cmd)]);
 assert.deepEqual(results.map(r=>r.status),[200,200]);
 assert.equal(results.filter(r=>r.replayed===false).length,1);assert.equal(results.filter(r=>r.replayed===true).length,1);
 assert.equal(see().ready,false);assert.deepEqual(see().receipt,results[0].receipt);
 assert.throws(()=>hit({...cmd,requestId:'summer-replaced'}),{code:'SUMMER_STARS_CLAIMED'});
 const rows=a.profile().inventory.caps.filter(c=>c[0]==='10371');
 assert.deepEqual(rows,[['10371','活跃星套装',0,'Infinity','summer-stars-v1']]);
 assert.equal(fleaItemDescriptor('caps',rows[0]),null);assert.equal(a.profile().coins,old.coins);
 tick(day);
 const next=cross(start()).summer;
 assert.equal(next.lit,false);assert.equal(next.stars,30);assert.deepEqual(see().history,state.history);
 assert.equal(see(b).stars,0);
 const boot=createStore({filename,now,getLiveActor:(id,ctx)=>actors.get(id)?.sessionId===ctx?.sessionId?actors.get(id):null});
 try{
  const again=boot.summerStarsAction(account,cmd,a.context);assert.equal(again.replayed,true);
  assert.deepEqual(again.receipt,results[0].receipt);assert.equal(again.summerStars.stars,30);
  assert.equal(db.prepare('SELECT count(*) AS n FROM summer_rewards').get().n,1);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{boot.close();}
});
