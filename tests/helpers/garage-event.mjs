import {randomUUID} from 'node:crypto';
import {sceneActivity} from './scene-activity.mjs';

export function drivers(t,time){
 let drain=false;
 const g=sceneActivity(t,{getPresence:id=>g.actors.get(id),isDeploymentDraining:()=>drain});
 const {actors,tick,store,now,db}=g;
 tick(time-now());
 function go(p,server=1,host=p){
  p.visit('garage',server);store.savePosition(p.account,{scene:'garage',server,visitOwner:host.account});
  Object.assign(actors.get(p.account),{owner:host.account,online:true,authenticated:true});
 }
 function add(name){
  const p=g.player(name,'garage');go(p);
  const act=body=>store.garageAction(p.account,body,p.context);
  const car=act({action:'claimStarter'}).garage.cars[0].instanceId;
  const read=()=>store.getGarageRanks(p.account,p.context);
  const flowers=()=>read().flowers;
  const publish=(visible,book=flowers())=>({action:'flowerVisibility',visible,start:book.start,rankServer:book.server,version:book.version});
  const pk=()=>store.getGaragePk(p.account).garagePk;
  return Object.assign(p,{act,car,read,flowers,publish,pk});
 }
 function friends(a,b){store.respondFriend(b.account,store.requestFriend(a.account,b.account).request.id,'accept');}
 const a=add('五月小车手'),b=add('花圃车手');friends(a,b);
 function race(server=1,contest=false,x=a,y=b){
  go(x,server,y);go(y,server);
  const play=(p,body)=>store.garagePkAction(p.account,{requestId:randomUUID(),expectedVersion:p.pk().version,...body,...(contest&&{contest:true})});
  const {pk}=play(x,{action:'invite',garageOwner:y.account,ownCarInstanceId:x.car,opponentCarInstanceId:y.car});
  return play(y,{action:'accept',pkId:pk.pkId}).pk;
 }
 function finish(pk,later=0){
  tick(pk.readyAt-now()+later);store.sweepGaragePk();
 }
 function run(server=1,contest=false,x=a,y=b){
  const pk=race(server,contest,x,y);finish(pk);go(x,server);
  return pk;
 }
 return {...g,go,add,friends,a,b,race,finish,run,pause:v=>drain=v};
}
