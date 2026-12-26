// 5068 113135 / 113935. Six tickets per throw, 1–10 per school win.
// The route, XP, opponents and mask pool below are local replay rules.
import {randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {awardMask} from './kunta-masks.mjs';

const route=[0,'pulse',10,0,'cicada',20,'pulse',0,10,'cicada',20,'pulse',0,10,'cicada',20,'pulse',0,10,'cicada'];
const cost=6,valid=v=>Number.isSafeInteger(v)&&v>=0;
const fail=(code,message,status=409)=>{throw new ApiError(status,'CAMPUS_'+code,message);};
export function campusOpponent(art){
 if(art!=='pulse'&&art!=='cicada')return null;
 const pulse=art==='pulse';
 return {id:0,scene:'4',key:'campus:'+art,area:'疯狂校园',art,arena:'classroom',
  name:pulse?'脑电波怪':'知了了',level:4,depth:0,itemId:null,xp:0,grade:null,
  combat:{maxHp:pulse?43:38,strength:6,attackDamage:pulse?6:7,agility:6,guard:1,attribute:'普通'}};
}
export function campusEntry(t){
 if(t?.scene!=='boxSchool')return false;
 if(t.depth===0)return [1072,1073,1512,1513].includes(t.id)&&t.key==='sentry:'+t.id;
 return [1,5].includes(t.id)&&t.depth>0&&
  (t.raid?t.key==='raid:'+t.id+':'+t.depth:t.key==='item:'+t.itemId);
}
export const CAMPUS_FIELDS={
 rollCampus:['action','requestId','scene','server','confirmed','expectedRevision','cost','steps','rolls'],
 startCampus:['action','requestId','scene','server','confirmed','expectedRevision','rolls','art']
};
export function checkCampus(b){
 if(b.scene!=='4'||!valid(b.server)||!b.server||!valid(b.expectedRevision)||!valid(b.rolls)||b.confirmed!==true||
   (b.action==='rollCampus'?b.cost!==cost||!valid(b.steps):!b.rolls||!campusOpponent(b.art)))
  fail('FORM','请核对城东的体验券和挑战。',400);
}
function progress(state){
 const c=state.campus??{earned:0,steps:0,rolls:0,last:null,finds:{}};
 if(![c.earned,c.steps,c.rolls].every(valid)||c.rolls*cost>c.earned||c.steps<c.rolls||c.steps>c.rolls*6||
   (c.rolls===0?c.last!==null:c.last?.roll!==c.rolls||c.last.steps!==c.steps||c.last.square!==route[c.steps%route.length]))
  fail('STATE','体验券或棋盘记录需要重新核对。');
 return c;
}
export function campusView(state){
 const {earned,steps,rolls,last}=progress(state);
 return {earned,steps,rolls,available:earned-rolls*cost,last:structuredClone(last),
   position:steps%route.length,target:campusOpponent(last?.square)};
}
export function giveTickets(state,b,receipt,present){
 if(!present||!campusEntry(b.target)||b.scene!=='boxSchool')
  fail('ROOM','请回到原来的盒子校园完成这场挑战。');
 const c=progress(state),quantity=randomInt(1,11),before=c.earned-c.rolls*cost;
 if(!valid(c.earned+quantity))fail('FULL','体验券已达到上限。');
 c.earned+=quantity;
 state.campus=c;
 receipt.tickets={before,quantity,after:before+quantity,earned:c.earned};
}
export function rollCampus(state,body,at,addXp,draw=randomInt){
 const c=progress(state);
 if(body.steps!==c.steps||body.rolls!==c.rolls)fail('CHANGED','棋子已经移动，请查看最新的落点。');
 if(campusOpponent(c.last?.square)&&!c.last.battle)fail('PENDING','先完成这一格的挑战吧。');
 const before=c.earned-c.rolls*cost;
 if(before<cost)fail('EMPTY','体验券不足六张，请先去盒子校园。');
 const die=draw(1,7),steps=c.steps+die;
 if(!valid(die)||die<1||die>6||!valid(steps))fail('STATE','骰子点数异常。');
 const square=route[steps%route.length],xpAdded=Number.isInteger(square)&&square?addXp(state,square):0;
 const row={requestId:body.requestId,server:body.server,at,roll:c.rolls+1,previous:c.steps,steps,die,
  square,before,after:before-cost,xpAdded};
 c.rolls++;c.steps=steps;c.last=row;state.campus=c;
 return structuredClone(row);
}
export function beginCampus(state,body){
 const {last,rolls}=progress(state);
 if(!last||body.rolls!==rolls||body.art!==last.square||last.battle)
  fail('TURN','这一格没有新的对手，请重新打开棋盘。');
 return campusOpponent(last.square);
}
export function finishCampus(state,b,record,present,bag,give){
 const {last,finds}=progress(state),t=b.target;
 if(!last||last.roll!==b.campusRoll||last.square!==t.art||last.battle?.id!==b.id||
   last.battle.status!=='active'||b.scene!=='4'||campusOpponent(t.art)?.key!==t.key)
  fail('TURN','没有找到本次棋盘挑战。');
 const battle=last.battle;
 battle.status=b.status;
 if(b.status==='won'){
  if(!present||b.enemyHp!==0||b.attacks<=0)fail('ROOM','请在城东完成这场挑战。');
  awardMask(['mask:'+t.art],bag(),finds[t.art]??={},battle,give);
 }
 record.campus={roll:last.roll,...structuredClone(battle)};
}
