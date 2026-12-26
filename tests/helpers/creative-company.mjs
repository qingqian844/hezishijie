import {randomUUID} from 'node:crypto';
import {sceneActivity} from './scene-activity.mjs';
import {reviewShowcase} from '../../scripts/review-creative-showcase.mjs';
import {reviewTroupe} from '../../scripts/review-creative-troupe.mjs';

export function companyPlayers(t){
 let draining=false;
 const x=sceneActivity(t,{isDeploymentDraining:()=>draining}),{player,store,actors}=x;
 const a=player('小荔枝','home'),b=player('海桐','homeEarly');
 function place(p,scene,server=1){
  p.visit(scene,server);
  actors.get(p.account).owner=p.account;
 }
 place(a,'home');place(b,'homeEarly',3);
 const read=(p=a)=>store.getCreativeCup(p.account,p.context).cup;
 const make=(action,fields={},p=a)=>{
  const {version,server,scene,yard}=read(p);
  return {action,confirmed:true,requestId:randomUUID(),owner:p.account,version,server,scene,yard,...fields};
 };
 const send=(body,p=a)=>store.creativeCupAction(p.account,body,p.context);
 const act=(action,fields,p)=>send(make(action,fields,p),p);
 const script={
  title:'第一粒雪',cast:['10223','10219','10221','10222','10220'],
  lines:read().roles.map(({id},i)=>({roleId:id,sceneId:[1022,1024,1025][i%3],text:'我的第'+(i+1)+'句。'}))
 };
 const speak=(p=a)=>{
  const {cursor:index,script:{lines}}=read(p);
  const {sceneId,roleId}=lines[index];
  return make('speak',{index,sceneId,roleId},p);
 };
 function finish(title=script.title,p=a){
  const lines=script.lines.concat({...script.lines[0],text:'雪停啦！'});
  act('start',{script:{...script,title,lines}},p);
  for(let i=0;i<lines.length;i++)send(speak(p),p);
  return act('finish',{},p).cup.version;
 }
 const friend=(p=a,q=b)=>store.respondFriend(q.account,store.requestFriend(p.account,q.account).request.id,'accept');
 const group=(p=a)=>store.getCreativeTroupe(p.account,p.context).company;
 const post=(body,p=a)=>store.creativeTroupeAction(p.account,body,p.context);
 const job=(action,fields={},p=a)=>{
  const {scene,yard,server,inbox,active}=group(p);
  const item=['accept','decline'].includes(action)?inbox[0]:active;
  const target=action==='create'?{take:read(p).version,share:true}:{id:item?.id,version:item?.version};
  return {action,owner:p.account,scene,yard,server,confirmed:true,requestId:randomUUID(),...target,...fields};
 };
 const go=(action,fields,p)=>post(job(action,fields,p),p).company;
 const open=(p=a)=>{
  finish(script.title,p);
  const {active}=go('create',{},p);
  reviewTroupe(x.filename,'approve',active.id);
  return group(p).active;
 };
 const invite=(q=b,roleId=script.lines[0].roleId,p=a)=>go('invite',{peer:q.account,roleId},p);
 function hire(q=b,roleId=script.lines[0].roleId,p=a){
  friend(p,q);invite(q,roleId,p);
  const {id,version}=group(p).active;
  return go('accept',{roleId,id,version},q);
 }
 const cue=(p=a)=>{
  const {cursor:index,script}=group(p).active;
  return job('speak',{index,roleId:script.lines[index].roleId},p);
 };
 const peer=name=>{const p=player(name,'home');place(p,'home');return p;};
 return {...x,a,b,peer,friend,read,act,send,speak,script,place,finish,group,post,job,go,open,invite,hire,cue,pause:value=>draining=value};
}

export function festival(t){
 const x=companyPlayers(t),{store,a,b,go,open,hire,cue,post,now,filename}=x;
 function perform(d=a,actor=b,extra=null){
  open(d);hire(actor,'10219',d);
  if(extra)hire(extra,'10220',d);
  go('start',{},d);
  for(const p of [actor,extra||d,d,d,d,actor])post(cue(p),p);
  go('finish',{},d);
 }
 const hall=(p=a,n=1)=>store.getCreativeShowcase(p.account,p.context,n).showcase;
 const make=(action,p=a,more={})=>{
  const {server,scene,yard,mine}=hall(p),entry=mine?.entry;
  const fields=action==='submit'?{shots:[0,2,5],cover:2,release:true}:action==='agree'?{release:true}:{};
  return {action,server,scene,yard,owner:p.account,requestId:randomUUID(),confirmed:true,
   troupe:mine?.troupe||1,version:mine?.version||1,entry:entry?.id||0,revision:entry?.revision||0,...fields,...more};
 };
 const sendShow=(q,p=a)=>store.creativeShowcaseAction(p.account,q,p.context);
 const vote=(action,p,extra)=>sendShow(make(action,p,extra),p).showcase.mine.entry;
 const audit=(cmd,id,path)=>reviewShowcase(filename,cmd,id,path,now);
 function publish(d=a,actor=b){
  perform(d,actor);vote('submit',d);
  const {id}=vote('agree',actor);audit('approve',id);return id;
 }
 return {...x,perform,hall,make,sendShow,vote,audit,publish};
}
