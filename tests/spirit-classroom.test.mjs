import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {schoolClock} from '../server/spirit-classroom.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const hour=3600000,noon=Date.parse('2026-12-10T04:00:00Z');
const common=action=>({action,requestId:randomUUID(),confirmed:true,version:1,server:1});
const end=(lessonId,action='finish')=>({...common(action),lessonId});

function setup(t){
 const x=sceneActivity(t),{actors,store}=x;
 const a=x.player('学堂豆豆','home'),{account,context}=a;
 function enter(scene='spiritRoom',owner=account,server=1){
  actors.set(account,{account,owner,scene,server,sessionId:context.sessionId});
  store.savePosition(account,{scene,visitOwner:owner,server});
 }
 enter();
 const spirit=b=>store.spiritAction(account,b,context);
 function hatch(id,starter=false){
  const {egg}=starter?store.chooseStarterEgg(account,id):spirit({action:'buyEgg',id});
  return spirit({action:'instantHatch',eggId:egg.eggId}).hatched.instanceId;
 }
 const first=hatch('numbMonkey',true),second=hatch('dropBaby');
 const view=()=>store.getSpiritClassroom(account,context).classroom;
 const act=(b,c=context)=>store.spiritClassroomAction(account,b,c);
 const ticket=(subject='primary',instanceId=first)=>({...common('enter'),subject,instanceId,
   expectedXp:view().students.find(r=>r.instanceId===instanceId)?.xp||0,opensAt:view().opensAt});
 return {...x,a,enter,view,act,spirit,first,second,ticket};
}

test('课表用北京时间，两个时段均左闭右开，最多可在关门一刻完成',t=>{
 const x=setup(t),{view,act,ticket,tick}=x;
 assert.deepEqual(schoolClock(noon-1),{opensAt:noon,closesAt:noon+hour,open:false});
 for(const time of [noon,noon+7*hour]){
  assert.equal(schoolClock(time).open,true);assert.equal(schoolClock(time+hour-1).open,true);
  assert.equal(schoolClock(time+hour).open,false);
 }
 assert.equal(schoolClock(noon+hour).opensAt,noon+7*hour);
 assert.equal(schoolClock(noon+8*hour).opensAt,noon+24*hour);
 tick(hour-1);const day=ticket();assert.throws(()=>act(day),{code:'CLASS_CLOSED'});
 tick(1);assert.equal(view().open,true);tick(hour-30000);
 assert.throws(()=>act(ticket('middle')),{code:'CLASS_LATE'});
 const l=act(day).classroom.active;assert.equal(l.readyAt,noon+hour);
 tick(29999);assert.throws(()=>act(end(l.lessonId)),{code:'CLASS_EARLY'});
 tick(1);assert.equal(view().open,false);
 assert.throws(()=>act(end(l.lessonId,'leave')),{code:'CLASS_READY'});
 const paid=act(end(l.lessonId));
 assert.equal(paid.classroom.credits,10);assert.equal(paid.classroom.students[0].xp,10);
 tick(6*hour);assert.throws(()=>act({...ticket(),opensAt:noon}),{code:'CLASS_CLOSED'});
 assert.equal(act(ticket('college')).classroom.active.subject,'college');
});

test('三种课堂用实际精灵加经验，升级后恢复体力，学分按三种课累计',t=>{
 const {act,ticket,view,tick,a}=setup(t);tick(hour);
 const coins=a.profile().coins;
 for(const [subject,ms,xp,credits] of [['primary',30000,10,10],['middle',60000,22,20],['college',90000,36,30]]){
  const l=act(ticket(subject)).classroom.active,old=view();
  assert.equal(l.readyAt-l.startedAt,ms);tick(ms);
  const b=end(l.lessonId),done=act(b);
  assert.equal(done.receipt.xp,xp);assert.equal(done.receipt.earned,credits);assert.equal(done.replayed,false);
  assert.equal(done.classroom.credits,old.credits+credits);assert.equal(done.classroom.active,null);
  assert.deepEqual(act(b).receipt,done.receipt);assert.equal(act(b).replayed,true);
  assert.throws(()=>act(end(l.lessonId)),{code:'CLASS_LESSON'});
 }
 const r=a.profile().inventory.spirits[0];
 assert.equal(r.xp,68);assert.equal(r.level,2);assert.equal(r.hp,r.stats.maxHp);
 assert.equal(view().credits,60);assert.equal(view().completed,3);
 assert.equal(a.profile().coins,coins);assert.equal(view().students[1].xp,0);
});

test('教室锁定一只背包精灵，其他队员仍可用，退课不发放也不妨碍下一节',t=>{
 const {store,a,view,act,spirit,ticket,first,second,tick}=setup(t);
 tick(hour);const b=ticket(),l=act(b).classroom.active;
 assert.equal(store.spiritAvailable(a.account,first),false);assert.equal(store.spiritAvailable(a.account,second),true);
 assert.equal(store.getSpirits(a.account).spirits.classmate,first);
 assert.throws(()=>act(ticket('middle',second)),{code:'CLASS_ACTIVE'});
 for(const action of ['release','store','follow','rest','finishTraining','useMedicine','train','startFight'])
  assert.throws(()=>spirit({action,instanceId:first}),{code:'SPIRIT_BUSY'});
 const f=spirit({action:'startFight',instanceId:second,mode:'trial'}).fight;
 assert.equal(f.instanceId,second);
 spirit({action:'abandonFight',fightId:f.fightId});
 tick(29000);const cancel=end(l.lessonId,'leave');assert.equal(act(cancel).receipt.earned,0);
 assert.equal(store.spiritAvailable(a.account,first),true);
 const next=act(ticket('middle',second)).classroom.active;
 assert.deepEqual(act(b).classroom.active,next);assert.deepEqual(act(cancel).classroom.active,next);
 assert.throws(()=>act(end(l.lessonId)),{code:'CLASS_LESSON'});
 assert.equal(view().credits,0);assert.equal(view().completed,0);
});
test('断线重启后结课，同一操作并发只给一次，旧回执不消耗下一课',async t=>{
 const x=setup(t),{a,view,act,ticket,tick,db}=x;
 const call=await activityApi(t,x),path='spirits/classroom',post=body=>call(a,path+'/action',body);
 assert.equal((await call(null,path)).status,401);
 assert.deepEqual((await call(a,path)).classroom,view());
 tick(hour);const req=ticket('middle');
 const pair=await Promise.all([post(req),post(req)]);
 assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);assert.equal(pair[0].status,200);
 assert.deepEqual(pair[0].receipt,pair[1].receipt);
 const id=pair[0].receipt.lesson.lessonId;
 assert.throws(()=>act({...req,subject:'college'}),{code:'CLASS_CONFLICT'});
 const nextStore=createStore({filename:x.filename,now:x.now,getLiveActor:k=>x.actors.get(k)});
 const done=end(id);
 try{
  assert.deepEqual(nextStore.getSpiritClassroom(a.account,a.context).classroom,view());
  tick(2*hour);
  const after=nextStore.spiritClassroomAction(a.account,done,a.context);
  assert.equal(after.replayed,false);assert.equal(after.classroom.open,false);assert.equal(after.classroom.credits,20);
 }finally{nextStore.close();}
 assert.equal((await post(done)).replayed,true);
 tick(5*hour);const again=act(ticket('primary')).classroom.active;
 assert.equal(act(req).classroom.active.lessonId,again.lessonId);tick(30000);
 const rewards=await Promise.all([post(end(again.lessonId)),post(end(again.lessonId))]);
 assert.deepEqual(rewards.map(r=>r.status).sort(),[200,409]);
 assert.equal(view().credits,30);assert.equal(view().completed,2);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM spirit_class_orders').get().n,4);
});

test('在线场景、房主、站台、实例、报价和允许字段都由服务端校验',t=>{
 const {a,player,enter,act,view,tick,ticket,spirit,first,actors}=setup(t),b=player('幼芽','home');
 tick(hour);const before=view(),body=ticket();
 for(const patch of [{action:'credit'},{action:'constructor'},{subject:'__proto__'},{subject:['primary']},
  {confirmed:false},{instanceId:''},{version:2},{requestId:1},{xp:900},{credits:20},{expectedXp:-1},{startedAt:noon}]){
  assert.throws(()=>act({...body,...patch}),{code:'CLASS_FIELDS'});
 }
 for(const k of Object.keys(body)){const next={...body};delete next[k];assert.throws(()=>act(next),{code:'CLASS_FIELDS'});}
 for(const patch of [{instanceId:'someone-else'},{expectedXp:7}])
  assert.throws(()=>act({...body,...patch}),{code:'CLASS_STUDENT'});
 assert.throws(()=>act(body,b.context),{code:'CLASS_ROOM'});
 actors.get(a.account).spiritInteraction=true;
 assert.throws(()=>act(body),{code:'CLASS_BUSY'});
 enter('farm');assert.throws(view,{code:'CLASS_ROOM'});
 enter('spiritRoom',b.account);assert.throws(()=>act(body),{code:'CLASS_ROOM'});
 enter('spiritRoom',a.account,2);assert.throws(()=>act(body),{code:'CLASS_ROOM'});
 enter();assert.deepEqual(view(),before);
 spirit({action:'store',instanceId:first});
 assert.throws(()=>act(body),{code:'CLASS_STUDENT'});
 spirit({action:'carry',instanceId:first});
 const f=spirit({action:'startFight',mode:'trial',instanceId:first}).fight;
 assert.throws(()=>act(body),{code:'CLASS_STUDENT'});spirit({action:'abandonFight',fightId:f.fightId});
 assert.equal(act(body).classroom.active.instanceId,first);
});

test('上课和结课写入故障不遗留占位，不重复经验或学分',t=>{
 const {a,db,view,act,tick,ticket}=setup(t);tick(hour);
 function interrupt(body){
  const before=view(),p=a.profile();
  db.exec("CREATE TRIGGER lesson_fail BEFORE INSERT ON spirit_class_orders BEGIN SELECT RAISE(ABORT,'no-credit'); END");
  assert.throws(()=>act(body),/no-credit/);
  db.exec('DROP TRIGGER lesson_fail');assert.deepEqual(view(),before);assert.deepEqual(a.profile(),p);
  return act(body);
 }
 const l=interrupt(ticket('college')).classroom.active;tick(90000);
 assert.equal(interrupt(end(l.lessonId)).classroom.credits,30);
 assert.equal(view().students[0].xp,36);assert.equal(view().completed,1);
});


const drawTicket=({credits,raffle})=>({...common('draw'),cost:100,expectedCredits:credits,expectedDraws:raffle.draws});
function earn({tick,act,ticket,view}){
 for(const section of ['college','college','college','primary']){
  const {readyAt,startedAt,lessonId}=act(ticket(section)).classroom.active;
  tick(readyAt-startedAt);act(end(lessonId));
 }
 return drawTicket(view());
}
test('上完四节课，课外也能抽奖，断线并发只花一次，保留上课记录和已发奖品',async t=>{
 const x=setup(t),{a,view,tick,act,db}=x;
 const call=await activityApi(t,x),submit=body=>call(a,'spirits/classroom/action',body);
 tick(hour);
 const body=earn(x),old=view();assert.equal(old.credits,100);
 assert.deepEqual(old.raffle.prizes.map(p=>p.id),['seedBaby','numbMonkey','dropBaby','thunderMice','leaf','spring','vitality','berry']);
 assert.equal(old.raffle.cost,100);assert.equal(old.raffle.last,null);
 tick(hour+1);
 const results=await Promise.all([submit(body),submit(body)]);
 assert.deepEqual(results.map(r=>r.replayed).sort(),[false,true]);
 assert.deepEqual(results[0].receipt,results[1].receipt);
 const m=view(),r=results[0].receipt;
 assert.deepEqual(m.raffle.last,r);assert.deepEqual(m.students,old.students);assert.deepEqual(m.last,old.last);
 assert.deepEqual([m.open,m.credits,m.completed,m.raffle.draws,r.cost,r.before,r.after,r.number],[false,0,4,1,100,100,0,1]);
 assert.throws(()=>act({...body,requestId:randomUUID()}),{code:'CLASS_CHANGED'});
 assert.throws(()=>act({...body,expectedDraws:1}),{code:'CLASS_CONFLICT'});
 assert.throws(()=>act(drawTicket(m)),{code:'CLASS_CREDITS'});
 const again=createStore({filename:x.filename,now:x.now,getLiveActor:k=>x.actors.get(k)});
 try{
  const replay=again.spiritClassroomAction(a.account,body,a.context);
  assert.deepEqual(replay.receipt,r);assert.deepEqual(replay.classroom,m);
 }finally{again.close();}
 tick(6*hour);const next=earn(x);assert.equal(view().credits,100);
 assert.throws(()=>act({...body,requestId:randomUUID()}),{code:'CLASS_CHANGED'});
 act(next);
 const repeat=act(body);assert.deepEqual(repeat.receipt,r);
 assert.equal(repeat.classroom.raffle.last.number,2);assert.equal(repeat.classroom.credits,0);
 assert.equal(db.prepare("SELECT count(*) n FROM spirit_class_orders WHERE json_extract(receipt,'$.action')='draw'").get().n,2);
});
test('拒绝自选奖品、改价、访客、未结课、学分不足和过期报价',t=>{
 const x=setup(t),{act,ticket,tick,enter,view}=x;
 tick(hour);
 const first=drawTicket(view());assert.throws(()=>act(first),{code:'CLASS_CREDITS'});
 const b=earn(x);
 for(const patch of [{prize:'seedBaby'},{quantity:4},{cost:1},{expectedCredits:1.5},{expectedDraws:-1},
   {confirmed:false},{lessonId:'x'},{requestId:null},{version:2}]){
  assert.throws(()=>act({...b,...patch}),{code:'CLASS_FIELDS'});
 }
 assert.throws(()=>act(first),{code:'CLASS_CHANGED'});
 const l=act(ticket()).classroom.active;
 assert.throws(()=>act(b),{code:'CLASS_ACTIVE'});
 act(end(l.lessonId,'leave'));
 const guest=x.player('学堂木木','home');
 enter('spiritRoom',guest.account);
 assert.throws(()=>act(b),{code:'CLASS_ROOM'});enter();
 assert.equal(view().credits,100);assert.equal(view().raffle.draws,0);assert.equal(view().raffle.last,null);
});
test('精灵仓库含等待孵化的蛋，满仓和写回失败不扣学分不发奖，恢复后可原单重试',t=>{
 const x=setup(t),{view,act,tick,db,a}=x;tick(hour);
 const body=earn(x),before=view(),p=a.profile();
 const original=db.prepare('SELECT data FROM spirit_state WHERE account=?').get(a.account).data;
 const data=JSON.parse(original);
 data.eggs=Array.from({length:43},()=>({id:'dropBaby',eggId:randomUUID(),manual:true,starter:false,startedAt:null,readyAt:null}));
 const update=db.prepare('UPDATE spirit_state SET data=? WHERE account=?');
 update.run(JSON.stringify(data),a.account);
 assert.equal(view().raffle.hasSpace,false);assert.throws(()=>act(body),{code:'CLASS_SPACE'});
 assert.equal(view().credits,100);assert.equal(view().raffle.draws,0);
 update.run(original,a.account);
 db.exec("CREATE TRIGGER draw_fail BEFORE INSERT ON spirit_class_orders BEGIN SELECT RAISE(ABORT,'no-draw'); END");
 assert.throws(()=>act(body),/no-draw/);
 db.exec('DROP TRIGGER draw_fail');
 assert.deepEqual(a.profile(),p);assert.deepEqual(view(),before);
 assert.equal(db.prepare('SELECT data FROM spirit_state WHERE account=?').get(a.account).data,original);
 assert.equal(act(body).classroom.credits,0);assert.equal(act(body).replayed,true);
});
test('本地八个等概率档位分别进入手动蛋托盘或现有道具栈，发奖前后数量可核对',async t=>{
 const {createSpiritStore}=await import('../server/spirit-store.mjs');
 const x=setup(t),{a,db,actors,now,tick,view}=x;
 const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
 const requireProfile=k=>JSON.parse(one('SELECT profile FROM users WHERE account=?',k).profile);
 let index=0,samples=0;
 const drawStore=createSpiritStore({db,one,run,requireProfile,now,getLiveActor:k=>actors.get(k),persist:()=>{},
  random:(lo,hi)=>{assert.deepEqual([lo,hi],[0,8]);samples++;return index;},
  transaction:fn=>{db.exec('BEGIN IMMEDIATE');try{const out=fn();db.exec('COMMIT');return out;}
    catch(e){db.exec('ROLLBACK');throw e;}}});
 tick(hour);
 const read=()=>JSON.parse(one('SELECT data FROM spirit_state WHERE account=?',a.account).data);
 const act=b=>drawStore.spiritClassroomAction(a.account,b,a.context);
 for(const item of view().raffle.prizes){
  const body=earn(x),before=read();
  const r=act(body),p=r.receipt.prize,after=read();
  assert.deepEqual([p.id,p.name,p.quantity],[item.id,item.name,item.quantity]);
  if(p.kind==='egg'){
   assert.equal(after.eggs.length,before.eggs.length+1);
   assert.deepEqual(after.eggs.at(-1),{id:item.id,eggId:p.eggId,manual:true,starter:false,startedAt:null,readyAt:null});
   assert.equal(view().raffle.available,1);
  }else{
   const n=before.medicines?.[p.id]??0;
   assert.deepEqual([p.before,p.after,view().raffle.available,after.medicines[p.id]],[n,n+p.quantity,n+p.quantity,n+p.quantity]);
   assert.deepEqual(before.eggs,after.eggs);
  }
  assert.deepEqual(act(body).receipt,r.receipt);assert.deepEqual(read(),after);
  index++;assert.equal(samples,index);
 }
 assert.equal(view().raffle.draws,8);
});
