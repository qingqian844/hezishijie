import {randomUUID} from 'node:crypto';
import {sceneActivity} from './scene-activity.mjs';

const day=86400000;
export function league(t){
 let paused=false;
 const context=sceneActivity(t,{isDeploymentDraining:()=>paused});
 const {store,actors,player,tick,now}=context;
 function contestant(name='夏日小荷',server=1,starter=true){
  const p=player(name,'1'),{account:a,context:ctx}=p;
  function visit(scene='1',station=server,owner=''){
   p.visit(scene,station);
   if(owner){
    actors.get(a).owner=owner;
    store.savePosition(a,{scene,server:station,visitOwner:owner});
   }
  }
  visit();if(starter)store.chooseStarterSpirit(a,'seedBaby');
  const get=()=>store.getSummerTreasure(a,ctx);
  const view=()=>get().summerTreasure;
  const act=body=>store.summerTreasureAction(a,body,ctx);
  const request=(action,fields)=>({action,requestId:randomUUID(),server:p.profile().server,scene:p.profile().scene,confirmed:true,...fields});
  const key=(kind='ties')=>request('claimKey',{kind,day:view().day-1});
  const chest=()=>{
   const {day,balance,spent}=view();
   return request('openGold',{day,expectedBalance:balance,expectedSpent:spent});
  };
  const stars=()=>store.getSummerStars(a,ctx).summerStars;
  const eggs=()=>store.getSpirits(a).spirits.eggs;
  function harvest(){
   visit('farm',server,a);
   const farm=b=>store.farmAction(a,b,ctx),cropId='22000001';
   farm({action:'buy',cropId});
   const {planting}=farm({action:'sow',plot:0,cropId});tick(180001);
   return farm({action:'harvest',...planting}).summer;
  }
  function race(){
   visit('garage',server,a);
   const car=b=>store.garageAction(a,b,ctx);
   const {instanceId}=car({action:'claimStarter'}).garage.cars[0];
   const {race}=car({action:'startChallenge',instanceId,previousRaceId:null,opponent:'fanbupa'});
   tick(race.readyAt-now());return car({action:'finishRace',raceId:race.raceId}).race.summer;
  }
  return {p,a,ctx,get,view,act,key,chest,visit,stars,eggs,harvest,race};
 }
 return {...context,contestant,pause:flag=>paused=flag,midnight:()=>tick(day-(now()+28800000)%day)};
}
