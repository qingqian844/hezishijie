import {randomUUID} from 'node:crypto';
import {sceneActivity} from './scene-activity.mjs';
import {initialAngle,stone} from '../../public/legacy/canvas/kung-fu/palm-drill.mjs';

export function brickTrial(t){
 let paused=false;
 const x=sceneActivity(t,{isDeploymentDraining:()=>paused}),{store,actors}=x;
 const p=x.player('石子','9'),other=x.player('松云','9'),owner=p.account;
 const create=(who=p,name='听风堂')=>store.teamAction(who.account,{action:'create',name,announcement:'昆塔练习'}).team.id;
 const join=(leader=other)=>{
  const teamId=store.getTeamGrowth(leader.account).growth.teamId;
  const request=store.teamAction(owner,{action:'apply',teamId}).request;
  store.teamAction(leader.account,{action:'respond',requestId:request.id,decision:'accept'});
 };
 const form=(action,fields)=>({owner,server:actors.get(owner).server,action,...fields});
 const send=(body,player=p)=>store.ironPalmAction(player.account,body,player.context);
 const view=(kind='brick')=>send(form(kind+'View'))[kind];
 const palm=()=>store.getIronPalm(owner,p.context).palm;
 const growth=()=>store.getTeamGrowth(owner).growth;
 const wheel=()=>{
  const {ticket}=palm();return {ticket,turns:Array(initialAngle(ticket)).fill(-1)};
 };
 const start=(kind='brick')=>{
  const {serial,day}=view(kind);
  return form(kind+'Start',{...wheel(),day,serial,requestId:randomUUID()});
 };
 const stage=()=>{
  const {runId,zone,pattern}=view().active,s=stone(pattern,zone);
  return form('brickStep',{runId,zone,point:[s.cx,s.cy],requestId:randomUUID()});
 };
 const advance=()=>send(stage());
 const finish=()=>{send(start());advance();advance();return advance();};
 const check=b=>send(form('brickCheck',{requestId:b.requestId}));
 const cancel=()=>{
  const {runId,zone}=view().active;
  return form('brickQuit',{runId,zone,confirmed:true,requestId:randomUUID()});
 };
 return {...x,p,other,owner,create,join,growth,form,send,palm,view,wheel,start,stage,advance,finish,check,cancel,
  pause:value=>{paused=value;}};
}
