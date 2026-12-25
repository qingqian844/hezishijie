import {createClassSeats,seatForms,seatFields} from './spirit-class-seats.mjs';
import {ApiError} from './auth.mjs';
import {medicineRows,grantMedicines} from './spirit-medicines.mjs';
import {SPIRIT_BY_ID,spiritPortrait} from './spirit-catalog.mjs';

// config.xml spriteClass_ / SpriteClass and 2012-09-21. The two hours,
// three classrooms and a credit system are documented. Lesson durations,
// subjects, rates and allowing later collection are local choices.
const hour=3600000,day=24*hour,version=1;
const sections=[
 ['primary','小学教室','背包和首选',30,10,10],
 ['middle','中学教室','体力和魔法',60,22,20],
 ['college','大学教室','换将和经验',90,36,30]
].map(([id,name,title,seconds,xp,credits])=>({id,name,title,duration:seconds*1000,xp,credits}));
const find=id=>sections.find(item=>item.id===id);
const number=n=>Number.isSafeInteger(n)&&n>=0;
const key=s=>typeof s==='string'&&s.length>0&&s.length<=100;
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(s);
const fail=(code,message,status=409)=>{throw new ApiError(status,'CLASS_'+code,message);};
const common=['action','requestId','version','server','confirmed'];
// The guide specifies 100 credits, eggs and items. The eight equally
// likely prizes and stack sizes are for this local edition.
const cost=100;
const prizes=Object.freeze([
 ...['seedBaby','numbMonkey','dropBaby','thunderMice'].map(id=>({kind:'egg',id,name:(id==='numbMonkey'?'呆呆猴':SPIRIT_BY_ID.get(id).name)+'蛋',quantity:1})),
 ...medicineRows({medicines:{leaf:3,spring:3,berry:2,vitality:1}})
  .map(({id,name,count})=>({kind:'medicine',id,name,quantity:count}))
].map(p=>Object.freeze(p)));
const forms={draw:[...common,'cost','expectedCredits','expectedDraws'],
 enter:[...common,'instanceId','subject','opensAt','expectedXp'],finish:[...common,'lessonId'],leave:[...common,'lessonId']};

for(const [action,fields] of Object.entries(seatForms))forms[action]=[...common,...fields];

export function schoolClock(time){
 const midnight=Math.floor((time+8*hour)/day)*day-8*hour;
 const opensAt=midnight+(time<midnight+13*hour?12:time<midnight+20*hour?19:36)*hour;
 return {opensAt,closesAt:opensAt+hour,open:time>=opensAt};
}
export function enrolled(data,id){return !!id&&(data.classroom?.active?.instanceId===id||!!data.classroom?.seats?.some(l=>l.instanceId===id));}

export function createClassroom({db,one,run,now,uuid:nextId,requireProfile,getLiveActor,read,write,transaction,persist,
 migrate,expired,locked,addXp,hasEggSpace,egg,random,blocked,isDeploymentDraining}){
 const seats=createClassSeats({db,nextId,requireProfile,blocked,read,write,locked,addXp,schoolClock,isDeploymentDraining});
 db.exec(`CREATE TABLE IF NOT EXISTS spirit_class_orders(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,intent TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request_id)
  ) STRICT;`);
 function here(account,ctx,server){
  const profile=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
  if(!live||profile.scene!=='spiritRoom'||profile.scene!==live.scene||profile.server!==live.server||
     (server!==undefined&&profile.server!==server)||live.owner!==account||(profile.visitOwner||account)!==account||
     profile.visitTeamId||live.teamId)fail('ROOM','请回自己的精灵小屋再打开教室。');
  if(live.spiritInteraction)fail('BUSY','请先结束正在进行的精灵互动。');
  return profile;
 }
 function state(data){
  const s=data.classroom??={credits:0,completed:0,active:null,last:null};
  s.draws??=0;s.lastDraw??=null;
  if(!number(s.credits)||!number(s.completed)||!number(s.draws))fail('DATA','请核对教室学分。');
  return s;
 }
 function readState(profile){
  const data=read(profile.account),stale=expired(data);
  if(migrate(profile,data))persist(profile);
  if(stale)write(profile.account,data);
  return data;
 }
 function students(profile,data){
  return profile.inventory.spirits.filter(r=>r.location==='bag'&&SPIRIT_BY_ID.has(r.id)).map(r=>({
   instanceId:r.instanceId,id:r.id,name:r.name,level:r.level,xp:r.xp,evolution:r.evolution,image:spiritPortrait(r),
   active:data.classroom?.active?.instanceId===r.instanceId,busy:locked(data,r.instanceId)
  }));
 }
 function view(profile,data,time,extra={}){
  const {account,scene,server}=profile,{credits,completed,active,last,draws,lastDraw}=state(data);
  const p=lastDraw?.prize;
  const available=p?.kind==='egg'?Number(data.eggs.some(row=>row.eggId===p.eggId&&row.id===p.id&&row.startedAt===null)):
    p?data.medicines?.[p.id]??0:0;
  const raffle={cost,draws,prizes,hasSpace:hasEggSpace(profile,data),last:lastDraw,available};
  return {profile,serverTime:time,classroom:{version,account,scene,server,...schoolClock(time),credits,completed,
    active,last,raffle,sections,group:seats.group(profile,state(data),time),students:students(profile,data)},...extra};
 }
 function getSpiritClassroom(account,ctx){
  return transaction(()=>{
   const p=here(account,ctx);
   return view(p,readState(p),now());
  });
 }
 function enter(profile,data,s,body,time){
  const clock=schoolClock(time),section=find(body.subject);
  if(s.active)fail('ACTIVE','请先结束上一节课。');
  if(!clock.open||body.opensAt!==clock.opensAt)fail('CLOSED','开课时间有变化，请重新查看课表。');
  if(time+section.duration>clock.closesAt)fail('LATE','本时段时间不足，请选短课或等下次开课。');
  const r=students(profile,data).find(row=>row.instanceId===body.instanceId);
  if(!r||r.busy||r.xp!==body.expectedXp)fail('STUDENT','这只精灵不在背包、正忙或经验已改变。');
  const active={lessonId:nextId(),subject:section.id,instanceId:r.instanceId,id:r.id,name:r.name,
    xpBefore:r.xp,levelBefore:r.level,startedAt:time,readyAt:time+section.duration,opensAt:clock.opensAt,
    closesAt:clock.closesAt,xp:section.xp,credits:section.credits};
  s.active=active;
  return {lesson:active,earned:0,xp:0};
 }
 function end(profile,s,body,time){
  const l=s.active;
  if(!l||l.lessonId!==body.lessonId)fail('LESSON','这节课已经结束，请重新查看记录。');
  const paid=body.action==='finish';
  if(paid&&time<l.readyAt)fail('EARLY','还没到下课时间。');
  if(!paid&&time>=l.readyAt)fail('READY','已下课，请直接领取经验和学分。');
  const row=profile.inventory.spirits.find(r=>r.instanceId===l.instanceId);
  let levels=0;
  if(paid){
   if(!row||row.location!=='bag'||row.id!==l.id||row.xp!==l.xpBefore||row.level!==l.levelBefore||
      !number(l.xp)||!number(l.credits)||!number(row.xp+l.xp)||!number(s.credits+l.credits)||!number(s.completed+1))
     fail('DATA','精灵或学分记录有变化，请重新核对。');
   levels=addXp(row,l.xp);s.credits+=l.credits;s.completed++;
  }
  s.active=null;
  return {lesson:l,earned:paid?l.credits:0,xp:paid?l.xp:0,levels,levelAfter:l.levelBefore+levels};
 }
 function draw(profile,data,s,body){
  if(s.active)fail('ACTIVE','请先结束这节课。');
  if(body.expectedCredits!==s.credits||body.expectedDraws!==s.draws)
   fail('CHANGED','学分或抽奖次数已变化，请刷新核对。');
  if(s.credits<cost)fail('CREDITS','每次抽奖需要 100 学分。');
  if(!number(s.draws+1))fail('DATA','请核对抽奖记录。');
  // Check capacity before sampling. Never reroll a blocked egg as an item.
  if(!hasEggSpace(profile,data))fail('SPACE','请先在精灵仓库空出一个位置，学分未扣除。');
  const prize={...prizes[random(0,prizes.length)]};
  if(prize.kind==='egg'){
   prize.eggId=egg(profile,data,prize.id,false,'manual').eggId;
  }else{
   grantMedicines(data,[{id:prize.id,count:prize.quantity}]);
   prize.after=data.medicines[prize.id];prize.before=prize.after-prize.quantity;
  }
  s.credits-=cost;s.draws++;
  return {cost,number:s.draws,prize};
 }
 function spiritClassroomAction(account,body,ctx){
  const group=typeof body?.action==='string'&&Object.hasOwn(seatForms,body.action);
  const form=body&&typeof body.action==='string'&&Object.hasOwn(forms,body.action)&&forms[body.action];
  if(!form||Object.keys(body).some(k=>!form.includes(k))||body.version!==version||!uuid(body.requestId)||
     body.confirmed!==true||!number(body.server)||!body.server||
     (group?!seatFields(body):body.action==='enter'?(!key(body.instanceId)||!find(body.subject)||!number(body.opensAt)||!number(body.expectedXp)):
       body.action==='draw'?(body.cost!==cost||!number(body.expectedCredits)||!number(body.expectedDraws)):!key(body.lessonId)))
   fail('FIELDS','请核对上课信息。',400);
  const {action,requestId,server}=body,intent=JSON.stringify(form.map(k=>body[k]));
  return transaction(()=>{
   const profile=here(account,ctx,server);
   const old=one('SELECT * FROM spirit_class_orders WHERE account=? AND request_id=?',account,requestId);
   if(old&&intent!==old.intent)fail('CONFLICT','此编号已用于另一笔教室操作。');
   const data=readState(profile),time=now(),s=state(data);
   if(old)return view(profile,data,time,{receipt:JSON.parse(old.receipt),replayed:true});
   const before=s.credits;
   const result=group?seats.act(profile,data,s,body,time):action==='enter'?enter(profile,data,s,body,time):
    action==='draw'?draw(profile,data,s,body):end(profile,s,body,time);
   const receipt={action,requestId,server,version,at:time,before,after:s.credits,...result};
   if(group)s.lastSeat=receipt;else if(action==='draw')s.lastDraw=receipt;else s.last=receipt;
   write(account,data);persist(profile);
   run('INSERT INTO spirit_class_orders VALUES(?,?,?,?)',account,requestId,intent,JSON.stringify(receipt));
   return view(profile,data,time,{receipt,replayed:false});
  });
 }
 return {getSpiritClassroom,spiritClassroomAction};
}
