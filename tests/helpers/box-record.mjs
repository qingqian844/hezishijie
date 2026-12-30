import {randomUUID} from 'node:crypto';
import {sceneActivity} from './scene-activity.mjs';

export function recordWorld(t,options={}){
  const x=sceneActivity(t,options),p=x.player('乐园选手','2'),{store,tick}=x;
  const {account,context}=p;
  const read=()=>store.getBoxRecord(account,context).record;
  const act=body=>store.boxRecordAction(account,body,context);
  const form=(action='enroll')=>({action,ticket:read().ticket,confirmed:true,requestId:randomUUID()});
  const enroll=()=>act(form());
  const rope=()=>store.getAguaJump(account,context).jump;
  const start=()=>store.aguaJumpAction(account,{action:'start',ticket:rope().ticket,requestId:randomUUID()},context).jump.active;
  const jump=(hits=20,round=start())=>{
    tick(round.durationMs);
    return store.aguaJumpAction(account,{action:'finish',requestId:randomUUID(),ticket:rope().ticket,
      roundId:round.roundId,offsets:round.beats.slice(0,hits)},context);
  };
  const game=()=>store.startReward(account,'zuma',context).ticket;
  const claim=(ticket,score,zumaRun)=>store.claimReward(account,ticket,score,{...context,zumaRun});
  const zuma=(score,zumaRun)=>{const ticket=game();tick(6000);return claim(ticket,score,zumaRun);};
  function firstTwo(){
    p.visit('2');enroll();p.visit('7');jump(20);p.visit('pyramid');
    const runId=randomUUID();
    for(const [i,score] of [1050,1010,1350].entries())zuma(score,{runId,level:i+1,won:true});
  }
  return {...x,p,read,act,form,enroll,start,jump,game,claim,zuma,firstTwo};
}
