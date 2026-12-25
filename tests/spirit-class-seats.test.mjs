import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const minute=60000,hour=60*minute,noon=Date.parse('2026-12-10T04:00:00Z');
const common=(action,server=1)=>({action,requestId:randomUUID(),confirmed:true,version:1,server});
const end=(l,action='finishSeat',server=1)=>({...common(action,server),lessonId:l.lessonId});
const leave=l=>end(l,'leaveSeat');
const snapshot=db=>JSON.stringify(['users','spirit_state','spirit_class_seats','spirit_class_orders']
 .map(t=>db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all()));
function setup(t){
 const x=sceneActivity(t),{actors,store,tick,now}=x;
 function pupil(name,id){
  const p=x.player(name,'home'),{account,context}=p;
  function here(server=1,owner=account){
   actors.set(account,{account,owner,scene:'spiritRoom',server,sessionId:context.sessionId});
   store.savePosition(account,{scene:'spiritRoom',visitOwner:owner,server});
  }
  here();
  const act=b=>store.spiritAction(account,b,context);
  function hatch(id,starter=false){
   const {egg}=starter?store.chooseStarterEgg(account,id):act({action:'buyEgg',id});
   return act({action:'instantHatch',eggId:egg.eggId}).hatched.instanceId;
  }
  const pet=hatch(id,true),view=()=>store.getSpiritClassroom(account,context).classroom;
  const play=b=>store.spiritClassroomAction(account,b,context);
  function seat(desk=1,instanceId=pet,subject='primary',room=1,stance='attack'){
   const m=view(),row=m.group.rows.find(r=>r.subject===subject&&r.room===room&&r.desk===desk);
   return {...common(row?'challengeSeat':'takeSeat',m.server),subject,room,desk,instanceId,opensAt:m.opensAt,stance,
    expectedXp:m.students.find(s=>s.instanceId===instanceId)?.xp??0,...(row&&{occupant:row.ticket})};
  }
  return {...p,pet,act,here,hatch,view,seat,play,group:()=>view().group};
 }
 const a=pupil('木头小豆','seedBaby'),b=pupil('小火球','numbMonkey');
 tick(noon-now());
 return {...x,a,b,pupil};
}

test('班级听课 · 头两分钟受保护，恰好两分钟可挑战，夺座从头计时，不动体力或短课',t=>{
 const {a,b,tick,store,now,db}=setup(t);
 const join=a.seat(),started=a.play(join),l=started.receipt.lesson;
 assert.equal(l.startedAt,noon);assert.equal(l.protectedUntil,noon+2*minute);
 assert.equal(l.readyAt,noon+5*minute);assert.deepEqual(a.group().mine,[l]);
 assert.equal(started.classroom.credits,0);assert.deepEqual(a.play(join).receipt,started.receipt);
 assert.equal(a.view().active,null);assert.equal(a.view().students[0].busy,true);
 assert.equal(store.spiritAvailable(a.account,a.pet),false);
 assert.deepEqual(store.getSpirits(a.account).spirits.classmates,[a.pet]);
 const publicRow=b.group().rows[0],wire=JSON.stringify(publicRow);
 assert.equal(publicRow.mine,false);assert.equal(publicRow.student.level,1);
 for(const value of [a.account,a.profile().name,a.pet,l.lessonId,join.requestId])assert.ok(!wire.includes(value));
 assert.throws(()=>a.play(a.seat()),{code:'CLASS_STUDENT'});
 const challenge=b.seat();assert.equal(challenge.action,'challengeSeat');tick(2*minute-1);
 const before=snapshot(db);
 assert.throws(()=>b.play(challenge),{code:'CLASS_PROTECTED'});assert.equal(snapshot(db),before);
 tick(1);const initial=[a,b].map(p=>p.profile().inventory.spirits);
 const result=b.play(challenge),{match,lesson}=result.receipt;
 assert.equal(match.winner,0);assert.ok(match.steps.length>1);
 assert.equal(lesson.startedAt,now());assert.equal(lesson.protectedUntil,noon+4*minute);
 assert.equal(lesson.readyAt,noon+7*minute);assert.notEqual(lesson.ticket,l.ticket);
 assert.deepEqual([a,b].map(p=>p.profile().inventory.spirits),initial);
 assert.equal(store.spiritAvailable(a.account,a.pet),true);assert.equal(a.group().mine.length,0);
 assert.equal(a.group().last.action,'displaced');assert.deepEqual(a.group().last.match,match);
 assert.equal(a.view().credits,0);assert.equal(a.view().last,null);
 assert.throws(()=>a.play(end(l)),{code:'CLASS_LESSON'});
 assert.throws(()=>a.play(a.seat()),{code:'CLASS_PROTECTED'});
 const old=a.play(join);assert.equal(old.replayed,true);assert.equal(old.classroom.group.mine.length,0);
 const replay=b.play(challenge);assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,result.receipt);
 tick(5*minute-1);assert.throws(()=>b.play(end(lesson)),{code:'CLASS_EARLY'});tick(1);
 assert.deepEqual(a.group().rows,[]);assert.equal(b.group().mine.length,1);
 const replacement=a.play(a.seat()).receipt.lesson;
 assert.throws(()=>b.play(leave(lesson)),{code:'CLASS_READY'});
 const collect=end(lesson),after=b.play(collect);
 assert.equal(after.classroom.credits,25);assert.equal(after.classroom.completed,1);
 assert.equal(after.classroom.students[0].xp,50);assert.equal(after.classroom.students[0].level,2);
 assert.equal(after.classroom.students[0].busy,false);assert.equal(b.play(collect).replayed,true);
 assert.equal(a.group().rows[0].ticket,replacement.ticket);
 assert.equal(a.play(leave(replacement)).receipt.earned,0);assert.equal(b.group().rows.length,0);
});

test('班级听课 · 守座成功不重置课表，拉黑互隐、同服座次、跨站隔离、观察过期',t=>{
 const {a,b,tick,store,pupil}=setup(t);
 const c=pupil('水珠','dropBaby');
 const l=b.play(b.seat()).receipt.lesson;
 const stale=c.seat();c.here(20);assert.equal(c.group().rows.length,0);
 assert.throws(()=>c.play(stale),{code:'CLASS_ROOM'});c.here();
 tick(2*minute);
 const q=a.seat(),r=a.play(q);
 assert.equal(r.receipt.match.winner,1);assert.equal(r.receipt.lesson,null);
 assert.deepEqual(b.group().mine,[l]);assert.deepEqual(a.group().mine,[]);
 assert.equal(b.group().last.action,'defended');assert.equal(b.group().rows[0].protectedUntil,noon+2*minute);
 assert.equal(a.play(q).replayed,true);
 store.blockFriend(b.account,a.account);
 assert.deepEqual(a.group().rows,[{subject:'primary',room:1,desk:1,hidden:true}]);
 assert.throws(()=>a.play({...q,requestId:randomUUID()}),{code:'CLASS_SEAT'});
 b.play(leave(l));const next=b.play(b.seat()).receipt.lesson;tick(2*minute);
 assert.throws(()=>c.play(stale),{code:'CLASS_SEAT'});
 assert.equal(b.group().mine[0].ticket,next.ticket);
});

test('班级听课 · 五只精灵独立上课，跨时段重开、异站收课、学分共用一次抽奖',t=>{
 const {a,b,tick,now,store,filename,actors}=setup(t);
 const ids=[a.pet,...['dropBaby','numbMonkey','thunderMice','dropBaby'].map(id=>a.hatch(id))];
 const plans=['primary','middle','college','middle','primary'];
 const lessons=ids.map((id,i)=>a.play(a.seat(i+1,id,plans[i],i%2+1,i%2?'heal':'attack')).receipt.lesson);
 assert.equal(b.group().rows.length,5);assert.deepEqual(a.group().mine,lessons);
 assert.ok(a.view().students.every(r=>r.busy&&!r.active));
 const {spirits}=store.getSpirits(a.account);assert.deepEqual(spirits.classmates,ids);
 for(const instanceId of ids){
  assert.equal(store.spiritAvailable(a.account,instanceId),false);
  assert.throws(()=>a.play(a.seat(6,instanceId)),{code:'CLASS_STUDENT'});
  assert.throws(()=>a.act({action:'train',instanceId}),{code:'SPIRIT_BUSY'});
 }
 const withdrawn=a.play(leave(lessons[4]));assert.equal(withdrawn.classroom.credits,0);
 assert.equal(withdrawn.classroom.students[4].busy,false);
 const short=a.play({...common('enter'),subject:'primary',instanceId:ids[4],expectedXp:0,opensAt:noon});
 assert.equal(short.classroom.active.instanceId,ids[4]);assert.equal(a.group().mine.length,4);
 tick(5*minute);assert.equal(a.group().rows.length,3);
 tick(20*hour);a.here(20);assert.equal(a.view().open,false);
 const other=createStore({filename,now,getLiveActor:id=>actors.get(id)});
 try{
  for(const l of lessons.slice(0,4)){
   const q=end(l,'finishSeat',20);
   const result=other.spiritClassroomAction(a.account,q,a.context);
   assert.equal(result.replayed,false);assert.equal(a.play(q).replayed,true);
  }
 }finally{other.close();}
 assert.deepEqual(a.view().students.map(s=>s.xp),[50,100,160,100,0]);assert.equal(a.view().credits,200);
 assert.equal(a.view().active.instanceId,ids[4]);
 const shortDone=a.play({...common('finish',20),lessonId:short.classroom.active.lessonId});
 assert.equal(shortDone.classroom.credits,210);
 const draw={...common('draw',20),cost:100,expectedCredits:210,expectedDraws:0};
 assert.equal(a.play(draw).classroom.credits,110);assert.equal(a.play(draw).replayed,true);
 assert.equal(a.view().completed,5);assert.equal(a.view().raffle.draws,1);
});

test('班级听课 · 真实 HTTP 同抢一座、原单恢复、重复收课与确认后的版本校验',async t=>{
 const x=setup(t),{a,b,pupil,tick,db}=x;
 const c=pupil('另一个火球','numbMonkey');
 const req=await activityApi(t,x),path='spirits/classroom',post=(p,q)=>req(p,path+'/action',q);
 assert.equal((await req(null,path)).status,401);
 const chair=a.seat(),other=b.seat();
 assert.equal((await post(a,chair)).status,200);
 assert.equal((await post(b,other)).code,'CLASS_SEAT');
 tick(2*minute);
 const q=b.seat(),r=c.seat(),responses=await Promise.all([post(b,q),post(c,r)]);
 assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
 const [winner,challenge,index]=responses[0].status===200?[b,q,0]:[c,r,1];
 assert.equal(responses[1-index].code,'CLASS_SEAT');
 assert.equal((await post(winner,challenge)).replayed,true);
 assert.equal((await post(winner,{...challenge,stance:'heal'})).code,'CLASS_CONFLICT');
 assert.equal(db.prepare('SELECT count(*) AS n FROM spirit_class_seats').get().n,1);
 assert.equal((await req(a,path)).classroom.group.last.action,'displaced');
 const l=responses[index].receipt.lesson;tick(5*minute);
 const done=end(l),results=await Promise.all([post(winner,done),post(winner,done)]);
 assert.deepEqual(results.map(r=>r.replayed).sort(),[false,true]);
 assert.deepEqual(results[0].receipt,results[1].receipt);
 assert.equal(winner.view().credits,25);assert.equal(winner.view().students[0].xp,50);
 assert.equal((await post(winner,end(l))).code,'CLASS_LESSON');
});

test('班级听课 · 严格校验课时、座号、站台和本人精灵，正好关门可下课',t=>{
 const {a,b,tick,db,actors}=setup(t),ticket=a.seat(),initial=snapshot(db);
 for(const patch of [{desk:0},{desk:7},{desk:1.1},{room:3},{room:'1'},{subject:'__proto__'},{server:0},
  {stance:'win'},{stance:true},{expectedXp:-1},{opensAt:'today'},{confirmed:false},{requestId:0},
  {action:'challengeSeat'},{occupant:a.pet},{lessonId:'1'},{xp:1},{account:b.account},{readyAt:noon},
  {protection:0},{version:2},{winner:0},{target:b.account},{credits:130}])
  assert.throws(()=>a.play({...ticket,...patch}),{code:'CLASS_FIELDS'});
 for(const field of Object.keys(ticket)){
  const q={...ticket};delete q[field];assert.throws(()=>a.play(q),{code:'CLASS_FIELDS'});
 }
 assert.throws(()=>a.play({...ticket,expectedXp:1}),{code:'CLASS_STUDENT'});
 assert.throws(()=>a.play({...ticket,server:20}),{code:'CLASS_ROOM'});
 assert.throws(()=>a.play({...ticket,instanceId:b.pet}),{code:'CLASS_STUDENT'});
 assert.throws(()=>a.play({...ticket,opensAt:noon+hour}),{code:'CLASS_CLOSED'});
 assert.equal(snapshot(db),initial);
 actors.get(a.account).spiritInteraction=true;assert.throws(()=>a.play(ticket),{code:'CLASS_BUSY'});
 a.here(1,b.account);assert.throws(()=>a.play(ticket),{code:'CLASS_ROOM'});a.here();
 tick(55*minute);
 assert.throws(()=>b.play(b.seat(2,b.pet,'middle')),{code:'CLASS_LATE'});
 const l=a.play(ticket).receipt.lesson;assert.equal(l.readyAt,noon+hour);
 tick(1);assert.throws(()=>b.play(b.seat(2)),{code:'CLASS_LATE'});
 tick(5*minute-1);assert.deepEqual(b.group().rows,[]);
 assert.throws(()=>b.play({...ticket,instanceId:b.pet}),{code:'CLASS_CLOSED'});
 assert.equal(a.play(end(l)).receipt.earned,25);
});

test('班级听课 · 换座、原同学记录、领学分与订单任一步落盘失败都完整回滚',t=>{
 const {a,b,tick,db}=setup(t);a.play(a.seat());tick(2*minute);
 function abort(table,verb,fn){
  const initial=snapshot(db);
  db.exec('CREATE TRIGGER stop_seat BEFORE '+verb+' ON '+table+" BEGIN SELECT RAISE(ABORT,'seat failed');END");
  try{assert.throws(fn,/seat failed/);}finally{db.exec('DROP TRIGGER stop_seat');}
  assert.equal(snapshot(db),initial);
 }
 const q=b.seat();
 for(const [table,verb] of [['spirit_state','UPDATE'],['spirit_class_seats','DELETE'],
  ['spirit_class_seats','INSERT'],['spirit_class_orders','INSERT']])abort(table,verb,()=>b.play(q));
 const l=b.play(q).receipt.lesson;tick(5*minute);
 abort('users','UPDATE',()=>b.play(end(l)));
 abort('spirit_class_orders','INSERT',()=>b.play(end(l)));
 assert.equal(b.play(end(l)).receipt.xp,50);
});
