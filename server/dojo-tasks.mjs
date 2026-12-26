import {ApiError} from './auth.mjs';

// The August 2 article confirms a sequential task button on the left of
// the dojo, separate from the mission book on the right in episode 2.
// The three objectives and small secret-order awards are local rules.
const room='meditationRoom',rewards=[1,2,3];
const keys=['action','owner','scene','server','stage','requestId','expectedRevision','confirmed'];
export const TASK_FIELDS=Object.freeze({startDojoTask:keys,claimDojoTask:keys});
const die=(tag,message,status=409)=>{throw new ApiError(status,'DOJO_TASK_'+tag,message);};
const valid=n=>Number.isSafeInteger(n)&&n>=0;
const opened='dojo-task-start',done='dojo-task-goal',paid='dojo-task-claim';

export function createDojoTasks({one,all,getLiveActor,now,idle,event,write,isDeploymentDraining}){
 function check(p,ctx,b){
  if(b&&(!Number.isSafeInteger(b.stage)||b.stage<1||b.stage>rewards.length||
    typeof b.owner!=='string'||b.confirmed!==true||!valid(b.server)||b.scene!==room||
    !valid(b.expectedRevision)))die('INPUT','请核对关卡并亲自确认。',400);
  const actor=ctx?.sessionId&&getLiveActor(p.account,{sessionId:ctx.sessionId});
  if(!actor||actor.scene!==room||p.scene!==room||p.server!==actor.server||
     actor.owner&&actor.owner!==p.account||actor.teamId!=null||
     p.visitOwner&&p.visitOwner!==p.account||p.visitTeamId!=null||
     b&&(p.account!==b.owner||p.server!==b.server))
   die('ROOM','请回到自己的隐卫道场并连上当前站台。');
 }
 function view(p,state){
  const {account,server,scene}=p;
  const rows=all(`SELECT source_kind,source_id,created_at FROM kunta_events
    WHERE account=? AND source_kind IN (?,?,?)`,account,opened,done,paid);
  const when=(kind,id)=>rows.find(r=>r.source_kind===kind&&r.source_id===String(id))?.created_at??null;
  const steps=rewards.map((orders,i)=>{
   const id=i+1,started=when(opened,id),finished=when(done,id),claimed=when(paid,id);
   const status=claimed!=null?'claimed':finished!=null?'ready':started!=null?'active':
    !state||i>0&&when(paid,i)==null?'locked':'available';
   return {id,orders,status,started,finished,claimed};
  });
  return {account,server,scene,revision:state?.revision??0,enrolled:!!state,orders:state?.secretOrders??0,steps};
 }
 // Called only as a normal settlement is first recorded. Reopening the
 // board, playing a replay and reading an old receipt cannot advance it.
 function observe(account,stage,id,result){
  if(stage===3?result.kind!=='claimTraining':!result.qualified||result.outcome!=='won')return;
  const key=String(stage);
  if(!one('SELECT 1 FROM kunta_events WHERE account=? AND source_kind=? AND source_id=?',account,opened,key))return;
  if(one('SELECT 1 FROM kunta_events WHERE account=? AND source_kind=? AND source_id=?',account,done,key))return;
  if(!event(account,done,key,{stage,source:id}))throw Error('Duplicate dojo task goal');
 }
 function act(p,state,b){
  if(isDeploymentDraining?.())die('WAIT','请稍后再接任务或领奖。',503);
  idle(p.account);
  const {stage,action,requestId,expectedRevision,server}=b;
  const step=view(p,state).steps[stage-1],claim=action==='claimDojoTask';
  if(step.status==='locked')die('LOCKED','请先完成上一关并领取奖励。');
  if(step.status==='claimed')die('PAID','这关的密令已经领过了。');
  if(claim&&step.status!=='ready')die('GOAL','请先接取任务并完成这关的目标。');
  if(!claim&&step.status!=='available')die('TAKEN','这一关已经开始了。');
  const before=state.secretOrders??0,added=claim?step.orders:0,after=before+added;
  if(!valid(before)||!valid(after))die('BALANCE','请先核对密令余额。');
  const taskReceipt={stage,action,requestId,server,at:now(),before,added,after,revision:expectedRevision+1};
  if(!event(p.account,claim?paid:opened,String(stage),taskReceipt,taskReceipt.at))die('SAVED','请刷新任务进度。');
  state.secretOrders=after;state.revision++;
  write(p.account,state);
  return {taskReceipt};
 }
 return {check,view,observe,act};
}
