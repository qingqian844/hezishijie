import {randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {spendEnergy} from './kunta-dojo.mjs';
import {huntMaskPool,awardMask} from './kunta-masks.mjs';
import {huntRules as R,threat,shotHits} from '../public/legacy/canvas/yinwei/hunt-field.mjs';

const request=['action','requestId','expectedRevision'];
export const HUNT_FIELDS=Object.freeze({
 startHunt:request,
 huntArrow:[...request,'huntId','turn','lane','x','y'],
 leaveHunt:[...request,'huntId']
});
const fail=(key,message,status=409)=>{throw new ApiError(status,'HUNT_'+key,message);};
const inside=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<max;
const inCave=(p,b)=>p.scene==='9'&&Number.isSafeInteger(p.server)&&p.server>0&&
 !p.visitOwner&&!p.visitTeamId&&(!b||p.server===b.server);
export function validateHunt(body,token){
 if(body.action!=='startHunt')token(body.huntId);
 if(body.action==='huntArrow'&&(!inside(body.turn,R.arrows)||!inside(body.x,R.width)||
    !inside(body.y,R.height)||!inside(body.lane,5)))fail('FIELDS','请在战场内移动并瞄准。',400);
}

export function createHunt({activeTrial,now,uuid,write,event,grant,items,getLiveActor}){
 function finish(account,state,status,time){
  const b=state.hunt;
  if(b.status!=='active')throw Error('Hunt already settled');
  b.endedAt=time;b.status=status;
  const receipt={id:'hunt:'+b.id,kind:'hunt',outcome:status,hits:R.hp-b.hp,shots:b.turn};
  if(b.envoyUntil>b.startedAt)receipt.envoyHeart=R.envoyHearts-R.hearts;
  if(status==='won'&&b.hp===0&&b.hearts>0&&b.turn>=R.hp){
   const log=state.huntProgress??={};
   awardMask(huntMaskPool,items(account),log,receipt,id=>grant(account,state,id,receipt.id));
  }
  if(!event(account,'hunt',b.id,receipt,time))throw Error('Hunt receipt collision');
  b.receipt=receipt;
  state.revision++;write(account,state);
  return receipt;
 }
 function expire(p,state){
  const b=state?.hunt;
  if(b?.status!=='active')return null;
  const time=now();
  if(time>=b.expiresAt)return finish(p.account,state,'expired',time);
  if(!inCave(p,b))return finish(p.account,state,'scope-left',time);
  return null;
 }
 function act(p,state,body,context){
  const account=p.account,time=now(),b=state.hunt;
  const actor=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
  if(!inCave(p)||!actor||actor.scene!==p.scene||actor.server!==p.server)
   fail('ROOM','请在昆塔山洞连接成功后再试。');
  if(body.action==='startHunt'){
   // Juxia 13054 mentions a better chance of winning. The extra
   // heart is local and only depends on the actor at the start of play.
   const trial=activeTrial(account,time);
   spendEnergy(state,time,R.energy);
   state.hunt={id:uuid(),status:'active',server:p.server,scene:p.scene,startedAt:time,
    expiresAt:time+R.expiry,nextAt:time,hp:R.hp,turn:0,lane:2,target:randomInt(5),
    ...(trial&&{envoyUntil:trial.expiresAt}),hearts:trial?R.envoyHearts:R.hearts,last:null,receipt:null};
  }else{
   if(b?.status!=='active'||b.id!==body.huntId||!inCave(p,b)||time>=b.expiresAt)fail('ENDED','这一场已经结束。');
   if(body.action==='leaveHunt'){
    finish(account,state,'abandoned',time);return;
   }
   if(body.turn!==b.turn||Math.abs(body.lane-b.lane)>1)fail('TURN','每箭只能左右移动一格。');
   if(time<b.nextAt)fail('FAST','请等上一箭落下。',429);
   const hit=shotHits(b,body.x,body.y),hurt=threat(b).includes(body.lane);
   b.last={hit,hurt};b.turn++;b.lane=body.lane;
   if(hit)b.hp--;
   if(hurt)b.hearts--;
   if(!b.hearts||!b.hp||b.turn>=R.arrows){
    finish(account,state,b.hp===0&&b.hearts>0?'won':'lost',time);return;
   }
   b.target=(b.target+1+randomInt(4))%5;b.nextAt=time+R.cooldown;
  }
  state.revision++;write(account,state);
 }
 return {expire,act};
}
