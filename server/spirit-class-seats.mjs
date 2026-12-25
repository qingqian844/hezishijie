import {ApiError} from './auth.mjs';
import {SPIRIT_BY_ID,spiritPortrait,spiritStats} from './spirit-catalog.mjs';

// Forum 399734: pick a class, take an empty seat, two protected minutes,
// then another pupil may win the seat. Class sizes and rates are local.
const minute=60000,protection=2*minute;
const courses=[
 ['primary','小学',5,50,25],['middle','中学',8,100,50],['college','大学',12,160,75]
].map(([id,name,minutes,xp,credits])=>Object.freeze({id,name,duration:minutes*minute,xp,credits}));
const rooms=2,desks=6;
const subject=id=>courses.find(c=>c.id===id);
const positive=n=>Number.isSafeInteger(n)&&n>0;
const fail=(code,message,status=409)=>{throw new ApiError(status,'CLASS_'+code,message);};
const pick=['subject','room','desk','instanceId','expectedXp','opensAt','stance'];
export const seatForms={takeSeat:pick,challengeSeat:[...pick,'occupant'],leaveSeat:['lessonId'],finishSeat:['lessonId']};
export function seatFields(body){
  if(body.action==='finishSeat'||body.action==='leaveSeat')return !!body.lessonId&&typeof body.lessonId==='string'&&body.lessonId.length<=100;
  const {room,desk,stance,expectedXp,opensAt,instanceId,occupant}=body;
  return !!subject(body.subject)&&positive(room)&&room<=rooms&&positive(desk)&&desk<=desks&&
    positive(opensAt)&&Number.isSafeInteger(expectedXp)&&expectedXp>=0&&['attack','heal'].includes(stance)&&
    typeof instanceId==='string'&&instanceId.length>0&&instanceId.length<=100&&
    (body.action!=='challengeSeat'||typeof occupant==='string'&&occupant.length>0&&occupant.length<=100);
}
function portrait(row){
  const {id,level}=row,species=SPIRIT_BY_ID.get(id);
  return {id,name:row.name,image:spiritPortrait(row),level,skill:species.skills[0].name};
}
function fighter(row,stance){
  const stats=spiritStats(row.id,row.level,row.evolution,row.trait);
  return {...portrait(row),...stats,stance,hp:stats.maxHp,mp:stats.maxMp};
}

// Automatic practice uses the existing pair-duel damage, recovery, MP
// costs and thirty-action draw. Both copies start full. Inventory HP and
// quest counters never participate, even when the defender is offline.
function battle(visitor,owner){
  const pair=[visitor,owner],steps=[];
  let actor=visitor.speed>owner.speed?0:1,winner=null;
  while(steps.length<30){
    const f=pair[actor],other=pair[1-actor];
    const recover=f.stance==='heal'&&f.mp>=15&&f.hp*2<=f.maxHp;
    const move=recover?'heal':f.mp>=12?'element':'attack';
    const cost=move==='heal'?15:move==='element'?12:0;
    const amount=recover?Math.min(f.maxHp-f.hp,Math.max(1,Math.floor(f.maxHp*.3))):
      Math.min(other.hp,Math.max(1,Math.floor(f.attack*(cost?1.5:1))-Math.floor(other.defense/2)));
    if(recover)f.hp+=amount;else other.hp-=amount;
    f.mp-=cost;steps.push({actor,move,amount});
    if(!other.hp){winner=actor;break;}
    actor=1-actor;
  }
  return {winner,steps,pair:pair.map(({id,name,image,level,skill,maxHp,maxMp,stance})=>
    ({id,name,image,level,skill,maxHp,maxMp,stance}))};
}

export function createClassSeats({db,nextId,requireProfile,blocked=()=>false,read,write,locked,addXp,schoolClock,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS spirit_class_seats(
    server INTEGER NOT NULL,subject TEXT NOT NULL,room INTEGER NOT NULL,desk INTEGER NOT NULL,
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    ticket TEXT NOT NULL UNIQUE,opens INTEGER NOT NULL,ready INTEGER NOT NULL,
    display TEXT NOT NULL CHECK(json_valid(display)),PRIMARY KEY(server,subject,room,desk)
  ) STRICT;`);
  // Keep at most one current occupant per desk. Finished lessons continue
  // to belong to their pupils and are claimable independent of this index.
  const list=db.prepare('SELECT * FROM spirit_class_seats WHERE server=? AND opens=? AND ready>? ORDER BY subject,room,desk');
  const put=db.prepare('INSERT INTO spirit_class_seats VALUES(?,?,?,?,?,?,?,?,?)');
  const vacant=db.prepare('DELETE FROM spirit_class_seats WHERE server=? AND subject=? AND room=? AND desk=? AND ready<=?');
  const release=db.prepare('DELETE FROM spirit_class_seats WHERE ticket=? AND account=?');
  const chair=db.prepare('SELECT * FROM spirit_class_seats WHERE server=? AND subject=? AND room=? AND desk=?');
  function group({account,server},s,time){
    const {open,opensAt}=schoolClock(time);
    const rows=open?list.all(server,opensAt,time).map(row=>{
      const {subject,room,desk,ticket,ready}=row,mine=row.account===account;
      if(!mine&&blocked(account,row.account))return {subject,room,desk,hidden:true};
      return {subject,room,desk,ticket,mine,readyAt:ready,...JSON.parse(row.display)};
    }):[];
    return {courses,rooms,desks,protection,rows,mine:s.seats??[],last:s.lastSeat??null};
  }
  function own(profile,l){
    const row=profile.inventory.spirits.find(r=>r.instanceId===l.instanceId);
    if(!row||row.location!=='bag'||row.id!==l.id||row.xp!==l.xpBefore||row.level!==l.levelBefore)
      fail('DATA','精灵状态已变化，请重读教室。');
    return row;
  }
  function end(profile,s,body,time){
    const index=s.seats?.findIndex(l=>l.lessonId===body.lessonId)??-1;
    if(index<0)fail('LESSON','座位已有变化，请重读课表。');
    const lesson=s.seats[index],paid=body.action==='finishSeat',course=subject(lesson.subject);
    if(paid&&time<lesson.readyAt)fail('EARLY','这只精灵还没下课。');
    if(!paid&&time>=lesson.readyAt)fail('READY','已下课，直接领取即可。');
    let levels=0;
    if(paid){
      const row=own(profile,lesson);
      if(!course||lesson.xp!==course.xp||lesson.credits!==course.credits||
         lesson.readyAt!==lesson.startedAt+course.duration||!positive(row.xp+course.xp)||
         !positive(s.credits+course.credits)||!positive(s.completed+1))fail('DATA','请核对听课记录。');
      levels=addXp(row,course.xp);s.credits+=course.credits;s.completed++;
    }
    release.run(lesson.ticket,profile.account);s.seats.splice(index,1);
    return {lesson,earned:paid?lesson.credits:0,xp:paid?lesson.xp:0,levels,levelAfter:lesson.levelBefore+levels};
  }
  function join(profile,data,s,body,time){
    const {account,server}=profile,{instanceId,room,desk,stance,expectedXp}=body,course=subject(body.subject);
    const clock=schoolClock(time);
    if(!clock.open||clock.opensAt!==body.opensAt)fail('CLOSED','班级已经换课，请重读课表。');
    if(time+course.duration>clock.closesAt)fail('LATE','离关门太近，请换短课或等下次开门。');
    const pet=profile.inventory.spirits.find(r=>r.instanceId===instanceId);
    if(!pet||pet.location!=='bag'||pet.xp!==expectedXp||!SPIRIT_BY_ID.has(pet.id)||locked(data,instanceId))
      fail('STUDENT','请重新选择一只空闲的背包精灵。');
    const pos=[server,course.id,room,desk],row=chair.get(...pos);
    let match=null;
    if(body.action==='challengeSeat'){
      if(!row||row.ticket!==body.occupant||row.opens!==clock.opensAt||time>=row.ready||
         row.account===account||blocked(account,row.account))fail('SEAT','座位已变化或无法挑战，请刷新。');
      const other=read(row.account),os=other.classroom;
      const index=os?.seats?.findIndex(l=>l.ticket===row.ticket)??-1;
      const l=os?.seats?.[index];
      if(!l||l.server!==server||l.subject!==course.id||l.room!==room||l.desk!==desk||l.readyAt!==row.ready||
         l.startedAt+course.duration!==row.ready||l.protectedUntil!==l.startedAt+protection)
        fail('SEAT','座位记录有变化，请重读。');
      if(time<l.protectedUntil)fail('PROTECTED','前两分钟受保护，暂时不能挑战。');
      const keeper=own(requireProfile(row.account),l);
      match=battle(fighter(pet,stance),fighter(keeper,l.stance));
      // A draw always leaves the original lesson and protection times intact.
      const taken=match.winner===0;
      if(taken){
        if(!release.run(l.ticket,row.account).changes)fail('SEAT','座位已变化。');
        os.seats.splice(index,1);
      }
      os.lastSeat={action:taken?'displaced':'defended',at:time,lesson:l,match,earned:0,xp:0};
      write(row.account,other);
      if(!taken)return {match,lesson:null,subject:course.id,room,desk,instanceId,earned:0,xp:0};
    }else{
      if(row&&row.ready>time)fail('SEAT','这里已有同学，换个座位或刷新查看。');
      vacant.run(...pos,time);
    }
    const lesson={lessonId:nextId(),ticket:nextId(),subject:course.id,room,desk,server,stance,
      instanceId,id:pet.id,name:pet.name,xpBefore:pet.xp,levelBefore:pet.level,startedAt:time,
      readyAt:time+course.duration,protectedUntil:time+protection,opensAt:clock.opensAt,
      closesAt:clock.closesAt,xp:course.xp,credits:course.credits};
    (s.seats??=[]).push(lesson);
    put.run(...pos,account,lesson.ticket,clock.opensAt,lesson.readyAt,
      JSON.stringify({student:portrait(pet),protectedUntil:lesson.protectedUntil}));
    return {lesson,...(match&&{match}),earned:0,xp:0};
  }
  function act(profile,data,s,body,time){
    if(isDeploymentDraining?.())fail('PAUSE','正在维护，稍后再来。',503);
    return body.action==='finishSeat'||body.action==='leaveSeat'?end(profile,s,body,time):join(profile,data,s,body,time);
  }
  return {group,act};
}
