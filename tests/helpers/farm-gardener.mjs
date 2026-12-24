import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './scene-activity.mjs';
import {lifeCatalog} from '../../server/life-catalog.mjs';

const seeds=lifeCatalog().talentSeeds;

export function gardener(t,server=1,started=Date.parse('2013-07-11T10:00:00+08:00')){
 let paused=false;
 const g=sceneActivity(t,{isDeploymentDraining:()=>paused}),{store,actors,tick,now}=g;
 const at=time=>tick(time-now());
 at(started);
 const p=g.player('夏日禾苗','1'),a=p.account;
 function enter(owner=a,station=server){
  p.visit('farm',station);actors.get(a).owner=owner;
  store.savePosition(a,{scene:'farm',server:station,visitOwner:owner});
 }
 enter();
 const read=()=>store.getFarm(a).farm;
 const bag=()=>store.getBackpack(a).book.stock;
 const act=b=>store.farmAction(a,b,p.context);
 const summer=()=>store.getSummerStars(a,p.context).summerStars;
 const board=()=>store.getSummerTreasure(a,p.context).summerTreasure.scores.ties;
 const order=({id,magic}=seeds[0])=>({action:'talentSeed',requestId:randomUUID(),currency:'magic',unitPrice:magic,cropId:id,
  offerVersion:1,round:read().talentGarden.round,server,confirmed:true});
 function plant(plot,cropId,care=true){
  const {planting:r}=act({action:'sow',plot,cropId});
  if(care)for(const action of ['water','sun'])act({action,...r});
  return {action:'harvest',...r};
 }
 function earn(n=1){
  const cropId='22000001';
  act({action:'buy',cropId,quantity:n});
  const crops=Array.from({length:n},(_,i)=>plant(i,cropId));
  tick(180000);
  for(const cmd of crops){
   const r=act(cmd);assert.equal(r.summer.amount,2);
   act({action:'sell',cropId,quantity:r.harvest.quantity});
  }
 }
 return {...g,read,bag,act,summer,board,order,plant,earn,enter,p,a,server,at,pause:b=>{paused=b;}};
}
