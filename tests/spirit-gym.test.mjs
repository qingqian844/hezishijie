import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const minute=60000;
const common=(action,server=1)=>({action,server,requestId:randomUUID(),confirmed:true,version:1});
const end=({workoutId},action='finish',server=1)=>({...common(action,server),workoutId});

function setup(t,n=3){
 let pause=false;
 const x=sceneActivity(t,{isDeploymentDraining:()=>pause}),{actors,store}=x;
 const a=x.player('锻炼小豆','home'),{account,context}=a;
 function enter(server=1,owner=account){
  actors.set(account,{account,owner,scene:'spiritRoom',server,sessionId:context.sessionId});
  store.savePosition(account,{scene:'spiritRoom',visitOwner:owner,server});
 }
 enter();
 const pet=b=>store.spiritAction(account,b,context);
 const ids=['seedBaby','dropBaby','numbMonkey','thunderMice','seedBaby'].slice(0,n).map((id,i)=>{
  const {egg}=i?pet({action:'buyEgg',id}):store.chooseStarterEgg(account,id);
  return pet({action:'instantHatch',eggId:egg.eggId}).hatched.instanceId;
 });
 const view=()=>store.getSpiritGym(account,context).gym;
 const act=(b,c=context)=>store.spiritGymAction(account,b,c);
 const ticket=(i=0,slot=1,minutes=10)=>{
  const m=view(),{instanceId,xp,location,following,preferred}=m.pets[i];
  return {...common('start',m.server),slot,minutes,instanceId,expectedXp:xp,location,following,preferred};
 };
 const envoy=()=>{
  a.visit('4');const {trial:{day,slot,ticket}}=store.getDreamTrial(account,context);
  const out=store.dreamTrialAction(account,{action:'claim',day,slot,ticket,requestId:randomUUID(),confirmed:true},context);
  enter();return out.receipt.expiresAt;
 };
 return {...x,a,enter,act,view,ticket,envoy,pet,ids,pause:v=>pause=v};
}

test('哑铃和坐垫共用两个名额，锻炼单与快速培养隔离，提前收回零经验',t=>{
 const {a,ticket,view,act,tick,ids,pet,store}=setup(t);
 const [first,second,third]=ids,before=a.profile().coins;
 assert.equal(view().limit,2);
 assert.deepEqual(view().plans.map(p=>[p.minutes,p.xp]),[[10,50],[60,300],[240,1200]]);
 pet({action:'store',instanceId:second});
 const w=act(ticket(0,1,60)).receipt.workout;
 assert.throws(()=>act(ticket(0,2)),{code:'GYM_BUSY'});
 assert.throws(()=>act(ticket(1,1)),{code:'GYM_TAKEN'});
 assert.throws(()=>act(ticket(1,3)),{code:'GYM_LIMIT'});
 const short=act(ticket(1,2)).receipt.workout;
 assert.throws(()=>act(ticket(2,1)),{code:'GYM_LIMIT'});
 for(const action of ['train','release','carry','rest','store'])
  assert.throws(()=>pet({action,instanceId:first}),{code:'SPIRIT_BUSY'});
 assert.throws(()=>pet({action:'startFight',mode:'trial',instanceId:first}),{code:'SPIRIT_BUSY'});
 assert.throws(()=>pet({action:'finishTraining',instanceId:first}),{code:'GYM_ORDER'});
 assert.equal(a.profile().coins,before);
 assert.equal(store.getSpirits(a.account).spirits.training.length,2);
 pet({action:'train',instanceId:third});tick(10000);
 pet({action:'finishTraining',instanceId:third});
 tick(10*minute-10001);
 assert.throws(()=>act(end(short)),{code:'GYM_EARLY'});
 const recall=end(w,'recall'),old=act(recall);
 assert.equal(old.receipt.earned,0);assert.equal(old.gym.pets[0].busy,false);
 assert.equal(old.gym.pets[0].location,'storage');assert.equal(act(recall).replayed,true);
 tick(1);assert.throws(()=>act(end(short,'recall')),{code:'GYM_READY'});
 assert.throws(()=>pet({action:'finishTraining',instanceId:second}),{code:'GYM_ORDER'});
 const done=act(end(short));
 assert.equal(done.receipt.earned,50);assert.equal(done.receipt.level,2);
 assert.deepEqual(done.gym.pets.map(r=>r.xp),[0,50,20]);
 assert.equal(a.profile().coins,before-10);assert.equal(done.gym.active.length,0);
 pet({action:'carry',instanceId:first});pet({action:'carry',instanceId:second});
 assert.deepEqual(view().pets.map(r=>r.location),['bag','bag','bag']);
});

test('只解除被选中实例的跟随和首选，同种另一只保留，变更后的旧报价不接受',t=>{
 const {a,pet,ids,view,ticket,act}=setup(t,5);
 const instanceId=ids[4];
 if(a.profile().spiritInstance!==instanceId)pet({action:'follow',instanceId});
 const req=ticket(4);
 pet({action:'prefer',instanceId,expectedRevision:a.profile().revision,preferred:true});
 assert.throws(()=>act(req),{code:'GYM_CHANGED'});
 act(ticket(0,2));assert.equal(a.profile().spiritInstance,instanceId);
 assert.ok(view().pets[4].preferred&&view().pets[4].following);
 const result=act(ticket(4,1,240));
 assert.equal(result.profile.spiritInstance,null);assert.equal(result.profile.spirit,null);
 assert.ok(result.gym.pets.every(p=>!p.following&&!p.preferred));
 assert.equal(result.gym.pets[4].location,'storage');
 assert.throws(()=>act({...req,slot:2}),{code:'GYM_LIMIT'});
});

test('密使通过体验获得四个坐垫，到期后仍可收回原单，不能超出普通上限',t=>{
 const {a,view,ticket,act,tick,envoy,now}=setup(t,5);
 const expires=envoy();tick(expires-now()-100);
 assert.equal(view().limit,4);
 const tasks=[1,2,3,4].map((slot,i)=>act(ticket(i,slot,60)).receipt.workout);
 assert.throws(()=>act(ticket(4,4)),{code:'GYM_LIMIT'});
 tick(100);assert.equal(view().limit,2);assert.equal(view().active.length,4);
 act(end(tasks[0],'recall'));act(end(tasks[1],'recall'));
 assert.throws(()=>act(ticket(4,1)),{code:'GYM_LIMIT'});
 act(end(tasks[2],'recall'));act(ticket(4,1,10));
 tick(60*minute);
 assert.equal(act(end(tasks[3])).receipt.earned,300);
 assert.deepEqual(a.profile().inventory.spirits.map(p=>p.xp),[0,0,0,300,0]);
});

test('四小时离线跨站领取，回包丢失、双击和旧单重放不重复加经验',async t=>{
 const x=setup(t),{a,ticket,act,view,db,enter,tick,now,actors}=x;
 const call=await activityApi(t,x),path='spirits/gym',post=b=>call(a,path+'/action',b);
 assert.equal((await call(null,path)).status,401);
 assert.deepEqual((await call(a,path)).gym,view());
 const req=ticket(0,1,240),pair=await Promise.all([post(req),post(req)]);
 assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);assert.deepEqual(pair[0].receipt,pair[1].receipt);
 const w=pair[0].receipt.workout;assert.equal(w.readyAt-w.startedAt,240*minute);
 assert.throws(()=>act({...req,minutes:60}),{code:'GYM_CONFLICT'});
 actors.delete(a.account);tick(240*minute-1);enter(20);
 const done=end(w,'finish',20);
 const next=createStore({filename:x.filename,now,getLiveActor:k=>actors.get(k)});
 try{
  assert.deepEqual(next.getSpiritGym(a.account,a.context).gym,view());
  assert.throws(()=>next.spiritGymAction(a.account,done,a.context),{code:'GYM_EARLY'});
 }finally{next.close();}
 tick(1);
 const paid=await Promise.all([post(done),post(done)]);
 assert.deepEqual(paid.map(r=>r.replayed).sort(),[false,true]);assert.deepEqual(paid[0].receipt,paid[1].receipt);
 assert.equal(paid[0].receipt.earned,1200);assert.equal(view().pets[0].level,8);
 assert.throws(()=>act(end(w,'finish',20)),{code:'GYM_CHANGED'});
 const last=act(ticket()).receipt;
 assert.deepEqual(act(done).gym.last,last);assert.equal(view().pets[0].xp,1200);
 assert.equal(db.prepare('SELECT count(*) n FROM spirit_gym_orders').get().n,3);
});

test('本人房间、站台和会话都要对应，拒绝客户端时长、经验和他人精灵，整理期间只收不发',async t=>{
 const x=setup(t),{a,view,act,ticket,pause,actors,enter}=x;
 const req=ticket(),initial=view(),b=x.player('访客小叶','home');
 const call=await activityApi(t,x),path='spirits/gym';
 assert.equal((await call(a,path+'?xp=10')).status,400);
 assert.equal((await call(a,path+'/action')).status,405);
 for(const patch of [{xp:999},{minutes:1},{minutes:'10'},{slot:0},{slot:5},{slot:1.5},{requestId:'a'},
  {confirmed:false},{location:'expedition'},{expectedXp:-1},{preferred:null},{following:1},{version:2},
  {readyAt:1},{action:'finish'},{action:'claim'}])
  assert.throws(()=>act({...req,...patch}),{code:'GYM_FIELDS'});
 assert.throws(()=>act({...req,instanceId:'other'}),{code:'GYM_CHANGED'});
 assert.throws(()=>act(req,b.context),{code:'BOSS_LOCATION'});
 actors.get(a.account).spiritInteraction=true;assert.throws(view,{code:'SPIRIT_BUSY'});
 enter(1,b.account);assert.throws(()=>act(req),{code:'BOSS_LOCATION'});
 enter(20);assert.throws(()=>act(req),{code:'BOSS_LOCATION'});
 enter();pause(true);assert.throws(()=>act(req),{code:'GYM_PAUSE'});
 assert.deepEqual(view(),initial);pause(false);const w=act(req).receipt.workout;
 pause(true);assert.equal(act(req).replayed,true);act(end(w,'recall'));
 assert.equal(view().active.length,0);
});

test('提交收据失败一起回滚，锁定中的短训、上课和试炼不能入垫',t=>{
 const {a,db,view,act,ticket,pet,tick,ids,store}=setup(t);
 function interrupt(b){
  const initial=view(),p=a.profile();
  db.exec("CREATE TRIGGER gym_fail BEFORE INSERT ON spirit_gym_orders BEGIN SELECT RAISE(ABORT,'no-workout'); END");
  assert.throws(()=>act(b),/no-workout/);db.exec('DROP TRIGGER gym_fail');
  assert.deepEqual(view(),initial);assert.deepEqual(a.profile(),p);
  return act(b);
 }
 const w=interrupt(ticket()).receipt.workout;
 tick(10*minute);assert.equal(interrupt(end(w)).receipt.earned,50);
 pet({action:'train',instanceId:ids[1]});
 assert.throws(()=>act(ticket(1)),{code:'GYM_BUSY'});
 const f=pet({action:'startFight',mode:'trial',instanceId:ids[2]}).fight;
 assert.throws(()=>act(ticket(2)),{code:'GYM_BUSY'});
 pet({action:'abandonFight',fightId:f.fightId});tick(50*minute);
 const info=store.getSpiritClassroom(a.account,a.context).classroom;
 store.spiritClassroomAction(a.account,{...common('enter'),instanceId:ids[2],subject:'primary',opensAt:info.opensAt,expectedXp:0},a.context);
 assert.throws(()=>act(ticket(2)),{code:'GYM_BUSY'});
});

function climb(x,index=1){
 const p=x.a.profile(),r=p.inventory.spirits[index],instanceId=r.instanceId;
 if(r.hp<r.stats.maxHp||r.mp<r.stats.maxMp)x.pet({action:'rest',instanceId});
 const tower=x.store.getSpirits(x.a.account).spirits.tower;
 let f=x.pet({action:'startFight',instanceId,mode:'tower',week:tower.start,floor:tower.cleared+1}).fight;
 const turn=()=>x.pet({action:'fightTurn',fightId:f.fightId,expectedTurn:f.turn,move:f.player.mp>=12?'element':'attack'});
 for(let i=0;i<60&&f.status==='active';i++)f=turn().spirits.fight;
 assert.equal(f.status,'won');assert.throws(turn,{code:'FIGHT_FINISHED'});
 assert.deepEqual(f.reward.gymDrop,x.view().items.lastDrop);assert.equal(f.reward.gymDrop.id,f.fightId);
 assert.equal(f.reward.gymDrop.floor,tower.cleared+1);return f;
}
function boost(m,index=0){
 const {workoutId,readyAt,uses=0}=m.active[index];
 return {...common('boost',m.server),workoutId,quantity:m.items.quantity,readyAt,uses};
}

test('塔胜得道具，两个坐垫各计次数，五次才抵完原时长。重复、改参和第六次不扣库存',async t=>{
 const x=setup(t),{a,view,act,ticket}=x;
 const call=await activityApi(t,x),post=b=>call(a,'spirits/gym/action',b);
 const first=act(ticket(0,1,240)).receipt.workout,second=act(ticket(2,2,10)).receipt.workout;
 assert.throws(()=>act(boost(view())),{code:'GYM_EMPTY'});
 for(let i=1;i<=6;i++){
  climb(x);assert.equal(view().items.quantity,i);
 }
 const old=boost(view()),finish=end(first);
 for(const patch of [{quantity:-1},{readyAt:'now'},{uses:1.5},{xp:100},{saved:900000},{minutes:1}])
  assert.throws(()=>act({...old,...patch}),{code:'GYM_FIELDS'});
 const both=await Promise.all([post(old),post(old)]);
 assert.deepEqual(both.map(r=>r.replayed).sort(),[false,true]);
 assert.deepEqual(both[0].receipt,both[1].receipt);assert.equal(both[0].receipt.item.saved,48*minute);
 assert.equal(view().items.quantity,5);assert.equal(view().active[1].readyAt,second.readyAt);
 assert.throws(()=>act({...old,uses:1}),{code:'GYM_CONFLICT'});
 assert.throws(()=>act({...old,requestId:randomUUID()}),{code:'GYM_STALE'});
 for(let i=2;i<=5;i++){
  assert.throws(()=>act(finish),{code:'GYM_EARLY'});
  const r=act(boost(view()));
  assert.equal(r.receipt.workout.uses,i);assert.equal(r.gym.items.quantity,6-i);
  assert.equal(r.gym.active[0].readyAt,first.readyAt-i*48*minute);
 }
 assert.throws(()=>act(boost(view())),{code:'GYM_LIMIT'});
 assert.equal(act(finish).receipt.earned,1200);
 assert.equal(act(old).gym.items.quantity,1);
 assert.throws(()=>act({...old,requestId:randomUUID()}),{code:'GYM_CHANGED'});
 const last=act(boost(view()));
 assert.equal(last.receipt.item.saved,2*minute);assert.equal(last.receipt.workout.uses,1);
 assert.equal(act(end(second,'recall')).gym.items.quantity,0);assert.equal(view().pets[2].xp,0);
});

test('接近到点只扣一次且不越过当前时刻，已结束不扣，写收据失败不漏道具',t=>{
 const x=setup(t),{act,ticket,db,tick,view,now}=x;
 climb(x);climb(x);
 const w=act(ticket()).receipt.workout;
 tick(10*minute-1);const b=boost(view()),before=view();
 db.exec("CREATE TRIGGER gym_item_fail BEFORE INSERT ON spirit_gym_orders BEGIN SELECT RAISE(ABORT,'no-item'); END");
 assert.throws(()=>act(b),/no-item/);db.exec('DROP TRIGGER gym_item_fail');
 assert.deepEqual(view(),before);const r=act(b);
 assert.equal(r.receipt.item.saved,1);assert.equal(r.gym.active[0].readyAt,now());
 assert.throws(()=>act(boost(view())),{code:'GYM_READY'});
 assert.throws(()=>act(end(w,'recall')),{code:'GYM_READY'});
 assert.equal(act(end(w)).gym.items.quantity,1);
 const next=act(ticket()).receipt.workout;
 tick(10*minute);assert.throws(()=>act(boost(view())),{code:'GYM_READY'});
 assert.equal(act(end(next)).gym.items.quantity,1);assert.equal(view().pets[0].xp,100);
});
