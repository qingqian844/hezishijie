// 5068 117141 and 117151. Board, odds, XP, counters, cosmetic mask ID
// and year-round play are local replay rules.
import {createHash,randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {awardMask} from './kunta-masks.mjs';
import {wearsHelmet} from './cap-medal.mjs';
import {castleCardPrice} from './kunta-castle-card.mjs';

const sites=new Map([
 [1057,['illusionSwamp','迷幻沼泽','temple']],[1060,['gravelDesert','砂砾荒漠','fortress']],
 [1063,['deepSea','深蓝海底','underwater']],[1053,['boxSchool','盒子校园','classroom']],
 [1066,['jurassicForest','侏罗森林','temple']],[1068,['blackHole','发条星球','fortress']]
]);
const route=['empty','prize','empty','prize','prize','king','empty','prize','prize',
 'empty','king','prize','empty','prize','empty','prize','king','prize'];
const keyCost=6,mask='mask:ghost-king',valid=n=>Number.isSafeInteger(n)&&n>=0;
const fail=(code,message,status=409)=>{throw new ApiError(status,'CASTLE_'+code,message);};
const common=['action','requestId','scene','server','confirmed','expectedRevision'];
export const CASTLE_FIELDS={
 enterCastleClock:[...common,'areaId','sourceId'],
 startCastleBook:[...common,'sourceId'],
 rollCastle:[...common,'rolls','steps','cost'],
 useCastleCard:[...common,'owner','rolls','steps','distance','currency','price','balance','walletRevision'],
 startCastleKing:[...common,'rolls']
};
export function checkCastle(b){
 const fields=()=>fail('FORM','请重新核对古堡的地点和本次操作。',400);
 if(!valid(b.server)||!b.server||b.server>120||b.confirmed!==true||!valid(b.expectedRevision))fields();
 if(b.action==='enterCastleClock'){
  if(b.scene!=='blackHole'||b.sourceId!==1068||b.areaId!==9)fields();
 }else if(b.action==='startCastleBook'){
  if(!sites.has(b.sourceId)||b.scene!==sites.get(b.sourceId)[0])fields();
  if(b.sourceId===1068&&(b.areaId!==9||typeof b.clockId!=='string'||!/^[\w-]{8,80}$/.test(b.clockId)))fields();
 }else{
  if(b.scene!=='1'||!valid(b.rolls))fields();
  if(b.action==='startCastleKing'&&!b.rolls)fields();
  if(b.action==='rollCastle'&&(b.cost!==keyCost||!valid(b.steps)))fields();
 }
}
function target(sourceId){
 const king=sourceId===null;
 const [scene,area,arena]=king?['1','幽灵古堡','fortress']:sites.get(sourceId);
 return {id:0,scene,area,arena,sourceId,depth:0,itemId:null,grade:null,xp:0,
  name:king?'幽灵王':'利齿书怪',art:king?'ghost-king':'book',level:king?4:2,
  key:king?'castle:king':'castle:book:'+sourceId,
  combat:king?{maxHp:56,strength:7,attackDamage:7,agility:7,guard:1,attribute:'普通'}:
   {maxHp:28,strength:5,attackDamage:5,agility:6,guard:0,attribute:'水'}};
}
const pending=c=>c.last?.square==='king'&&!['won','lost','abandoned'].includes(c.last.battle?.status);
function progress(state){
 const c=state.castle??{earned:0,wins:0,misses:0,king:{misses:0},rolls:0,steps:0,last:null,lastBook:null};
 if(![c.earned,c.wins,c.misses,c.king?.misses,c.rolls,c.steps].every(valid)||
   c.earned>c.wins||c.misses>2||c.king.misses>2||available(c)<0||
   !valid(c.cards??0)||(c.cards??0)>c.rolls||
   (c.cards>0&&(c.cardLast?.source!=='card'||c.cardLast.roll>c.rolls||c.cardLast.payment?.price!==castleCardPrice))||
   c.steps<c.rolls||c.steps>c.rolls*6||
   (c.rolls===0?c.last!==null:c.last?.roll!==c.rolls||c.last.steps!==c.steps||
    c.last.position!==c.steps%route.length||c.last.square!==route[c.last.position]))
  fail('STATE','古堡钥匙或棋盘进度需要核对。');
 return c;
}
const available=c=>c.earned-(c.rolls-(c.cards??0))*keyCost;
export function castleView(state,p,rows,time){
 const c=progress(state),{earned,wins,misses,rolls,steps,last,lastBook}=c;
 const site=[...sites].find(([,data])=>data[0]===p.scene);
 const clock=c.clock?.proof;
 return {earned,available:available(c),wins,misses,kingMisses:c.king.misses,
  rolls,steps,position:steps%route.length,route:[...route],pending:pending(c),
  cards:c.cards??0,cardPrice:castleCardPrice,cardLast:structuredClone(c.cardLast??null),
  maskOwned:rows.some(row=>row.item_id===mask),last:structuredClone(last),lastBook:structuredClone(lastBook),
  bookTarget:site?target(site[0]):null,kingTarget:target(null),
  clock:clock&&p.server===clock.server&&p.scene===clock.scene&&time<clock.expiresAt&&
    state.revision===c.clock.revision&&p.revision===c.clock.profileRevision?{...clock}:null};
}
const bind=(p,session,id)=>createHash('sha256').update(JSON.stringify([p.account,session,id])).digest('hex');
// The 1068 page lives in expedition 9. A plain blackHole scene, an old
// page, a borrowed ID or a second use cannot enter this encounter.
export function enterClock(p,state,b,time,session,uuid){
 if(!wearsHelmet(p))fail('GEAR','请戴好太空头盔再进入发条星球。');
 const c=progress(state),{requestId,server,scene,areaId,sourceId}=b;
 const proof={requestId,id:uuid(),areaId,sourceId,scene,server,at:time,expiresAt:time+120000};
 c.clock={proof,profileRevision:p.revision,revision:state.revision+1,binding:bind(p,session,proof.id)};
 state.castle=c;
 return {...proof};
}
export function beginCastle(p,state,b,time,session){
 const c=progress(state);
 if(b.action==='startCastleKing'){
  if(b.rolls!==c.rolls||!pending(c)||c.last.battle?.status==='active')
   fail('KING','这个落点没有等待挑战的幽灵王。');
  return target(null);
 }
 if(b.sourceId===1068){
  const v=c.clock,proof=v?.proof;
  if(!proof||proof.id!==b.clockId||proof.server!==p.server||proof.scene!==p.scene||
     time<proof.at||time>=proof.expiresAt||v.revision!==state.revision||
     v.profileRevision!==p.revision||v.binding!==bind(p,session,proof.id)||!wearsHelmet(p))
   fail('CLOCK','请戴好太空头盔，重新进入发条星球内页。');
  delete c.clock;
 }
 return target(b.sourceId);
}
export function bindCastle(state,body){
 const b=state.expedition,c=progress(state),sourceId=b.target.sourceId,king=sourceId===null;
 b.castle={kind:king?'king':'book',sourceId,roll:king?c.rolls:0};
 if(king)c.last.battle={id:b.id,status:'active',maskResult:null};
 state.castle=c;
 return {requestId:body.requestId,id:b.id,scene:b.scene,server:b.server,...b.castle};
}
export function rollCastle(state,b,time,addXp,draw=randomInt,buy){
 const c=progress(state),before=available(c);
 if(b.rolls!==c.rolls||b.steps!==c.steps)fail('CHANGED','棋子已经移动，请查看最新落点。');
 if(pending(c))fail('PENDING','请先处理面具格的幽灵王挑战。');
 const card=b.action==='useCastleCard',cost=card?0:keyCost;
 if(before<cost)fail('KEYS','古堡钥匙不足六把，先去挑战利齿书怪吧。');
 const die=card?b.distance:draw(1,7),steps=c.steps+die,position=steps%route.length;
 if(!valid(die)||!die||die>6||!valid(steps))fail('STATE','骰子点数或步数异常。');
 // Only a fresh, payable, valid landing can reach the wallet.
 const payment=card?buy():null;
 const square=route[position],xpAdded=square!=='empty'&&draw(0,2)===0?addXp(state,10):0;
 const row={requestId:b.requestId,scene:b.scene,server:b.server,at:time,roll:c.rolls+1,
  previous:c.steps,steps,position,die,square,source:card?'card':'keys',cost,before,after:before-cost,
  xpAdded,battle:null,...(card?{payment}:{})};
 if(card){c.cards=(c.cards??0)+1;c.cardLast=structuredClone(row);}
 c.last=row;c.steps=steps;c.rolls=row.roll;state.castle=c;
 return structuredClone(row);
}
export function finishCastle(state,b,record,present,rows,give,draw=randomInt){
 const c=progress(state),{kind,sourceId,roll}=b.castle,{id,status,scene,server}=b;
 const win=status==='won';
 if(win&&(!present||b.enemyHp!==0||b.attacks<1))fail('ROOM','请在原场景亲自完成挑战。');
 if(kind==='book'){
  if(!sites.has(sourceId)||scene!==sites.get(sourceId)[0]||b.target.key!=='castle:book:'+sourceId)
   fail('BOOK','这次战斗与书怪地点不一致。');
  const before=available(c);
  if(win){
   if(!valid(c.wins+1))fail('FULL','书怪战绩已达上限。');
   c.wins++;
   if(c.misses===2||draw(0,2)===0){c.earned++;c.misses=0;}
   else c.misses++;
  }
  const after=available(c);
  c.lastBook={kind,id,status,scene,server,sourceId,before,quantity:after-before,after,misses:c.misses};
  record.castle={...c.lastBook};
  return;
 }
 const battle=c.last?.battle;
 if(kind!=='king'||scene!=='1'||sourceId!==null||b.target.key!=='castle:king'||roll!==c.rolls||
    !pending(c)||battle?.id!==id||battle.status!=='active')
  fail('TURN','本场挑战与当前幽灵王落点不符。');
 battle.status=status;
 if(win)awardMask([mask],rows(),c.king,battle,give);
 record.castle={kind,roll,...structuredClone(battle)};
}
