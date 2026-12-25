import {ApiError} from './auth.mjs';
import {battleHours} from './battle-hours.mjs';
import {advanceTowerCombat} from './tower-combat-step.mjs';
import {campMasks} from './kunta-masks.mjs';

// 5068 109835 and 110237 document the hours, a chance to earn a mask
// and exclusion from double XP. The drills and daily limit are local.
// A drill is not a tower, raid, sparring, dojo course or Olympic match.
const lineup=Object.freeze([
 {key:'stamina',name:'体力陪练',maxHp:52,power:8,period:3},
 {key:'strength',name:'力量陪练',maxHp:47,power:12,period:3},
 {key:'agility',name:'敏捷陪练',maxHp:48,power:10,period:2}
].map((r,i)=>Object.freeze({...r,mask:campMasks[i]})));
const rules=Object.freeze({maxTurns:18,minTurnMs:400,focusHeal:22,defendDamage:2,defendedDamage:1});
const base=['action','requestId','server','expectedRevision'];
export const CAMP_FIELDS=Object.freeze({
 startCamp:[...base,'day','drill','mode','confirmed'],
 campTurn:[...base,'campId','turn','move'],
 leaveCamp:[...base,'campId','turn','confirmed']
});
const fail=(key,message,status=409)=>{throw new ApiError(status,'CAMP_'+key,message);};
const field=()=>fail('REQUEST','请从训练营面板重新选择。',400);
const option=key=>lineup.find(row=>row.key===key);
export function validateCamp(body,token){
 if(!Number.isSafeInteger(body.server)||body.server<=0)field();
 if(body.action==='startCamp'){
  if(!Number.isSafeInteger(body.day)||body.confirmed!==true||!option(body.drill)||!['practice','challenge'].includes(body.mode))field();
 }else{
  token(body.campId);
  if(!Number.isSafeInteger(body.turn)||body.turn<0||body.turn>=rules.maxTurns)field();
  if(body.action==='leaveCamp'?body.confirmed!==true:!['attack','defend','focus'].includes(body.move))field();
 }
}
const cave=(p,server)=>p.scene==='9'&&p.server===server&&!p.visitOwner&&!p.visitTeamId;

export function createCamp({one,now,day,uuid,grant,event,write,items,getLiveActor}){
 function check(p,body,context){
  const actor=context?.sessionId&&getLiveActor(p.account,{sessionId:context.sessionId});
  if(!actor||!cave(p,body.server)||actor.scene!==p.scene||actor.server!==p.server||actor.owner||actor.teamId!=null)
   fail('ROOM','请在原站台昆塔山洞连接后重试。');
 }
 function schedule(account,clock){
  const {start}=battleHours(clock),end=start+3*3600000,today=day(clock);
  const row=one("SELECT payload FROM kunta_events WHERE account=? AND source_kind='campMask' AND source_id=?",account,String(today));
  return {day:today,start,end,open:clock>=start&&clock<end,earned:row?JSON.parse(row.payload).mask:null};
 }
 function view(account,state,clock){
  return {...schedule(account,clock),options:structuredClone(lineup),battle:structuredClone(state.camp??null)};
 }
 function finish(account,state,status,time){
  const b=state.camp;
  if(b.status!=='active')throw Error('Camp already settled');
  const r={id:'camp:'+b.id,day:b.day,kind:'camp',outcome:status,drill:b.target.key,mode:b.mode,turns:b.turn};
  if(status==='won'&&b.mode==='challenge'){
   const mask=option(b.target.key).mask;
   if(b.enemyHp!==0||b.playerHp<=0||!b.attacks||b.startedAt>=b.end||b.startedAt<b.start||
      items(account).some(row=>row.item_id===mask.itemId))throw Error('Invalid camp prize');
   const {itemId,name,instanceId}=grant(account,state,mask.itemId,r.id);
   r.mask={itemId,name,instanceId};
   if(!event(account,'campMask',String(b.day),r,time))throw Error('Duplicate camp prize');
  }
  if(!event(account,'camp',b.id,r,time))throw Error('Duplicate camp result');
  b.status=status;b.endedAt=time;b.receipt=r;
  state.revision++;write(account,state);
  return r;
 }
 function expire(p,state){
  const b=state?.camp;
  if(b?.status!=='active')return null;
  const time=now();
  if(time>=b.expiresAt)return finish(p.account,state,'expired',time);
  if(!cave(p,b.server))return finish(p.account,state,'scope-left',time);
  return null;
 }
 function act(profile,state,body,combat){
  const {account}=profile,time=now();
  if(body.action==='startCamp'){
   const slot=schedule(account,time),row=option(body.drill);
   const owned=items(account).some(i=>i.item_id===row.mask.itemId);
   const mode=slot.open&&!slot.earned&&!owned?'challenge':'practice';
   if(body.day!==slot.day||body.mode!==mode)fail('SCHEDULE','开放时间或面具收藏已变化，请重新确认。');
   state.camp={id:uuid(),status:'active',scene:'9',server:profile.server,day:slot.day,start:slot.start,end:slot.end,
    mode,startedAt:time,nextTurnAt:time,expiresAt:time+600000,turn:0,attacks:0,defends:0,focusUsed:false,
    target:{key:row.key,name:row.name,combat:{maxHp:row.maxHp,attackDamage:row.power},period:row.period,power:row.power},
    combat:{attackDamage:combat.attackDamage,...(combat.capMask&&{capMask:combat.capMask})},playerMaxHp:combat.maxHp,playerHp:combat.maxHp,enemyHp:row.maxHp,
    rules,log:[],receipt:null};
  }else{
   const b=state.camp;
   if(b?.status!=='active'||b.id!==body.campId||!cave(profile,b.server)||time>=b.expiresAt)fail('ENDED','这一场已经结束。');
   if(b.turn!==body.turn)fail('TURN','回合已经改变，请重新读取。');
   if(body.action==='leaveCamp')return {campReceipt:finish(account,state,'abandoned',time)};
   if(time<b.nextTurnAt)fail('FAST','请等上一个动作完成。',429);
   if(body.move==='focus'&&b.focusUsed)fail('FOCUS','一场只能凝神一次。');
   const heavy=(b.turn+1)%b.target.period===0;
   b.target.combat.attackDamage=b.target.power*(heavy?3:1);
   const step=advanceTowerCombat(b,body.move,time);
   b.last={move:body.move,heavy};
   if(step.outcome)return {campReceipt:finish(account,state,step.outcome,time)};
  }
  state.revision++;write(account,state);
  return {};
 }
 return {act,check,view,expire};
}
