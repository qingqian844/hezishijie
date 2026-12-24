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

function gardener(t){
 const x=prepare(t),{a,store,actors,account}=x;
 function visit(){
  a.visit('farm',20);actors.get(account).owner=account;
  store.savePosition(account,{scene:'farm',server:20,visitOwner:account});
 }
 const farm=body=>store.farmAction(account,body,a.context);
 const read=()=>store.getFarm(account).farm;
 function plant(plot=0,cropId='22000002'){
  farm({action:'buy',cropId});
  return {action:'harvest',...farm({action:'sow',plot,cropId}).planting};
 }
 visit();
 return {...x,visit,farm,read,plant};
}

test('种植达人 · 草莓收九份得两根头绳，原单在重种、重开和次日仍只读旧结果',async t=>{
 const x=gardener(t),{a,b,db,plant,farm,actors,store,tick,now,see,read,rows,filename}=x;
 const api=await activityApi(t,x),cmd=plant();
 assert.equal(see().ties,0);assert.equal(see().stars,0);
 assert.throws(()=>farm(cmd),{code:'CROP_NOT_READY'});
 tick(540001);
 for(const patch of [{summer:{}},{amount:50},{ties:100},{day:0},{stars:30},{owner:b.account}])
  assert.equal((await api(a,'farm/action',{...cmd,...patch})).status,400);
 const [first,second]=await Promise.all([api(a,'farm/action',cmd),api(a,'farm/action',cmd)]);
 assert.equal(first.status,200);assert.equal(second.status,200);
 assert.equal(Number(!!first.replayed)+Number(!!second.replayed),1);
 const receipt=first.receiptId;
 assert.equal(receipt,second.receiptId);assert.equal(first.sports,undefined);
 assert.deepEqual(first.summer,{kind:'ties',source:receipt,amount:2,plot:0,plantedAt:cmd.plantedAt,day:stamp(now()),lit:true,stars:1});
 assert.equal(first.harvest.quantity,9);assert.equal(read().produce[cmd.cropId],9);
 assert.equal((await api(a,'summer-stars')).summerStars.ties,2);
 assert.equal(see(b).ties,0);
 const next=plant();
 tick(day);
 const young=read().plots[0];
 const again=farm(cmd);assert.equal(again.replayed,true);
 assert.deepEqual(again.summer,first.summer);assert.deepEqual(read().plots[0],young);
 assert.equal(see().lit,false);assert.equal(see().ties,2);
 const boot=createStore({filename,now,getLiveActor:(id,ctx)=>actors.get(id)?.sessionId===ctx?.sessionId?actors.get(id):null});
 try{
  const replay=boot.farmAction(a.account,cmd,a.context);
  assert.equal(replay.replayed,true);assert.deepEqual(replay.summer,first.summer);
  assert.equal(replay.farm.plots[0].plantedAt,next.plantedAt);
 }finally{boot.close();}
 const newRow=farm(next);
 assert.equal(newRow.summer.stars,2);assert.equal(newRow.summer.amount,2);
 assert.equal(see().ties,4);assert.equal(rows().length,2);
 assert.equal(db.prepare("SELECT count(*) n FROM farm_receipts WHERE action='harvest'").get().n,2);
 store.respondFriend(b.account,store.requestFriend(a.account,b.account).request.id,'accept');
 const guest=store.getFarm(b.account,a.account);
 assert.equal(guest.readOnly,true);assert.doesNotMatch(JSON.stringify(guest),/summer|goggles|"ties"/i);
});

test('种植达人 · 一株棉花照料后十三份，农场与奥运按产量、达人按株数，失败时三项一起撤回',t=>{
 const {a,store,account,plant,farm,read,see,tick,db,rows}=gardener(t);
 const board=()=>store.getSports(account,a.context).sports;
 store.sportsAction(account,{action:'join',ticket:board().ticket,answers:[1,0,2],requestId:'summer-farm-2026'},a.context);
 assert.equal(board().happy.current,'harvest');
 const cmd=plant(0,'22000001');
 for(const action of ['water','sun'])farm({action,plot:0});
 tick(300000);
 const old=read(),score=()=>board().happy.now.matches[0].me.points;
 assert.equal(score(),0);
 for(const table of ['summer_marks','farm_receipts']){
  db.exec("CREATE TRIGGER stop_pick BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(ABORT,'test late failure'); END");
  assert.throws(()=>farm(cmd),/test late failure/);db.exec('DROP TRIGGER stop_pick');
  assert.equal(rows().length,0);assert.equal(score(),0);assert.equal(read().xp,old.xp);
  assert.deepEqual(read().produce,old.produce);assert.deepEqual(read().plots[0],old.plots[0]);
 }
 const picked=farm(cmd);
 assert.equal(picked.harvest.quantity,13);assert.equal(picked.sports.amount,130);assert.equal(picked.summer.amount,2);
 assert.equal(picked.summer.source,picked.sports.source);assert.equal(score(),130);
 const again=farm(cmd);assert.deepEqual(again.summer,picked.summer);assert.equal(again.replayed,true);
 assert.equal(rows().length,1);assert.equal(read().produce[cmd.cropId],13);assert.equal(see().ties,2);
});

test('种植达人 · 采收、挑战和同日第二块田共用一颗星，次日回到农场再点亮',t=>{
 const {plant,farm,read,see,visit,home,cross,start,tick}=gardener(t);
 const first=plant(0),second=plant(1);
 tick(540001);
 assert.equal(farm(first).summer.lit,true);
 home();const race=cross(start()).summer;
 assert.equal(race.lit,false);assert.equal(race.stars,1);
 visit();const next=farm(second);
 assert.equal(next.summer.lit,false);assert.equal(see().ties,4);assert.equal(see().goggles,race.amount);
 assert.equal(see().stars,1);assert.equal(read().produce[first.cropId],18);
 const third=plant(1);tick(day);
 assert.equal(farm(third).summer.stars,2);assert.equal(see().ties,6);
});

test('种植达人 · 铲除和未在本人房间的旧操作不计头绳，场景切换不追发',t=>{
 const {a,account,actors,visit,plant,see,read,farm,tick,rows}=gardener(t);
 const removed=plant(0);farm({...removed,action:'remove'});
 const first=plant(0);tick(540001);
 a.visit('1');const outside=farm(first);
 assert.equal(outside.summer,undefined);assert.equal(see().ties,0);
 visit();assert.throws(()=>farm(first),{code:'FARM_PLANT_CHANGED'});
 const next=plant(0);tick(540001);
 actors.get(account).server=1;
 assert.equal(farm(next).summer,undefined);assert.equal(rows().length,0);
 visit();assert.equal(see().stars,0);assert.equal(read().produce[next.cropId],18);
});

test('种植达人 · 连续三十个收获日也能领套装，次日保留前 30 颗星，头绳继续增加',t=>{
 const {plant,farm,tick,see,earn,rows}=gardener(t);
 for(let n=1;n<=30;n++){
  const pick=plant(0,'22000001');
  tick(180000);
  const prize=farm(pick).summer;
  assert.equal(prize.stars,n);assert.equal(prize.lit,true);
  assert.equal(see().ties,n*2);assert.equal(see().ready,n===30);
  if(n<30)tick(day-180000);
 }
 const {history}=see(),receipt=earn().receipt;
 assert.equal(receipt.hat,'10371');assert.equal(receipt.scene,'farm');
 tick(day);
 const pick=plant(0,'22000001');tick(180000);assert.equal(farm(pick).summer.lit,false);
 const v=see();
 assert.deepEqual(v.history,history);assert.deepEqual(v.receipt,receipt);
 assert.equal(v.goggles,0);assert.equal(v.ties,62);assert.equal(v.stars,30);
 assert.equal(rows().length,31);
});
