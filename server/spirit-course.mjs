// July 2012 guide: five daily entries, advancing on victory, one special
// chest for a regular player. Route, stats and contents are local choices.
import {ApiError} from './auth.mjs';
import {SPIRIT_BY_ID,spiritStats} from './spirit-catalog.mjs';
import {isTrainingRoom} from './spirit-sanctuary.mjs';
import {grantMedicines} from './spirit-medicines.mjs';

const dayMs=86400000,zone=8*3600000,limit=5;
const counter={wood:'fire',fire:'water',water:'thunder',thunder:'wood'};
const choices=Object.freeze([
  Object.freeze({id:'spring',name:'蓝泉水',count:1}),
  Object.freeze({id:'lemon',name:'柠檬味胶囊',count:1})
]);
const stages=Object.freeze(['seedBaby','dropBaby','numbMonkey','thunderMice','teddyBear'].map((id,index)=>{
  const {name,element}=SPIRIT_BY_ID.get(id);
  return Object.freeze({stage:index+1,id,name,element,weak:counter[element],xp:10+index*2,chest:index===2||index===4});
}));
const fail=(code,message)=>{throw new ApiError(409,'SPIRIT_COURSE_'+code,message);};
const balance=data=>data.compasses??0;

export function courseView(data,time){
  const day=Math.floor((time+zone)/dayMs);
  const book=data.course?.day===day?data.course:{entries:0,cleared:0};
  const {entries,cleared}=book;
  return {day,resetAt:(day+1)*dayMs-zone,limit,entries,cleared,stages,
    compass:{itemId:'16011',count:balance(data)},
    ...(data.courseChest&&{chest:{...data.courseChest,choices}}),
    ...(data.courseOpened&&{opened:data.courseOpened})};
}
export function requireCourse(profile,live,site=profile){
  if(!live||!isTrainingRoom(site.scene)||live.scene!==site.scene||profile.scene!==site.scene||
     live.server!==site.server||profile.server!==site.server||live.owner!==profile.account||
     (profile.visitOwner||profile.account)!==profile.account||live.teamId!=null||profile.visitTeamId!=null)
    fail('ROOM','请回原站台自己的精灵小屋或试炼场，等房间连好后再操作。');
  if(live.spiritInteraction)fail('BUSY','请先结束精灵互动。');
}
export function openCourse(profile,data,row,time,body){
  const {day,entries,cleared,chest}=courseView(data,time),gate=stages[cleared];
  if(chest)fail('CHEST','请先选择一个通关宝箱。');
  if(!gate||entries>=limit)fail('DONE','今天的闯关已结束，明天再来吧！');
  if(body.day!==day||body.entries!==entries||body.stage!==gate.stage)
    fail('CHANGED','试炼场进度已变化，请刷新后再出战。');
  const stats=spiritStats(gate.id,row.level);
  stats.maxHp=Math.round(stats.maxHp*(.8+.06*cleared));
  stats.attack=Math.round(stats.attack*(.75+.06*cleared));
  data.course={day,entries:entries+1,cleared};
  return {
    course:{day,stage:gate.stage,entry:entries+1,server:profile.server,scene:profile.scene,
      advantage:SPIRIT_BY_ID.get(row.id).element===gate.weak},
    enemy:{id:gate.id,name:gate.name,level:row.level,stats,hp:stats.maxHp,mp:stats.maxMp}
  };
}
export function winCourse(data,f,earn){
  // An ongoing encounter retains the original day's entry through midnight.
  const {course:book}=data,gate=stages[book?.cleared],start=f.course;
  if(f.status!=='won'||!gate||gate.id!==f.enemy.id||gate.stage!==start?.stage||
     start.day!==book.day||start.entry!==book.entries||data.courseChest)
    fail('CHANGED','关卡已变化，请重新读取。');
  if(!Number.isSafeInteger(balance(data))||balance(data)<0||!Number.isSafeInteger(balance(data)+1))
    fail('LIMIT','指南针数量异常，请重新读取。');
  data.compasses=balance(data)+1;
  book.cleared=gate.stage;
  if(gate.chest)data.courseChest={stage:gate.stage,fightId:f.fightId};
  f.reward={stage:gate.stage,xp:gate.xp,levels:earn(gate.xp),chest:gate.chest,
    compass:{itemId:'16011',count:1,total:data.compasses,source:f.fightId}};
}
export function openCourseChest(data,{fightId,choice}){
  const item=choices.find(row=>row.id===choice);
  if(!item||typeof fightId!=='string'||!fightId)throw new ApiError(400,'SPIRIT_COURSE_CHOICE','请选择一个宝箱。');
  const prior=data.courseOpened;
  if(prior?.fightId===fightId&&prior.id===choice)return {opened:prior,replayed:true};
  const chest=data.courseChest;
  if(!chest||chest.fightId!==fightId)fail('CHANGED','宝箱已变化，请重新读取。');
  grantMedicines(data,[item]);
  data.courseOpened={...chest,...item};delete data.courseChest;
  return {opened:data.courseOpened,replayed:false};
}
