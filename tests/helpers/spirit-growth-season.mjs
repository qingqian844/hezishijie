import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './scene-activity.mjs';

export const opens=Date.parse('2013-05-16T00:00:00+08:00'),day=86400000,ends=opens+14*day;
export function growthLeague(t){
 let paused=false,value=0,rolls=0;
 const g=sceneActivity(t,{isDeploymentDraining:()=>paused,drawGrowthStar:(a,b)=>{
  assert.deepEqual([a,b],[0,4]);rolls++;return value;
 }});
 const {store,actors,now,tick}=g,at=time=>tick(time-now());
 at(opens+3*day+10*3600000);
 function play(name='玉兰',station=1,id='numbMonkey'){
  const a=g.player(name,'spiritRoom'),{account,context}=a;
  const visit=(scene='spiritRoom',server=station,owner=account)=>{
   a.visit(scene,server);actors.get(account).owner=owner;
   store.savePosition(account,{scene,server,visitOwner:owner});
  };
  visit();store.chooseStarterSpirit(account,id);
  const pet=body=>store.spiritAction(account,body,context);
  const read=()=>store.getSpirits(account).spirits;
  const instanceId=read().owned[0].instanceId;
  const board=()=>store.getSpiritGrowthSeason(account,context).growthSeason;
  const claim=b=>store.claimSpiritGrowthSeason(account,b,context);
  function order(){
   const {server,year,version,mine,revision}=board();
   return {action:'prize',requestId:randomUUID(),server,year,version,expectedPlace:mine?.place??1,
    expectedStars:mine?.stars??1,expectedRevision:revision,confirmed:true};
  }
  function open(){
   const {day,entries,cleared}=read().course;
   return {action:'startFight',mode:'course',instanceId,day,entries,stage:cleared+1};
  }
  const start=(body=open())=>pet(body).fight;
  const move=f=>({action:'fightTurn',fightId:f.fightId,expectedTurn:f.turn,move:f.player.mp>=12?'element':'attack'});
  function finish(f=start()){
   for(let i=0;i<25&&f.status==='active';i++)f=pet(move(f)).spirits.fight;
   assert.equal(f.status,'won');return f;
  }
  const sports=()=>store.getSports(account,context).sports;
  function join(){
   a.visit('1');store.sportsAction(account,{action:'join',answers:[3,2,1],ticket:sports().ticket,requestId:randomUUID()},context);
   visit();
  }
  return {...a,pet,read,instanceId,board,order,claim,open,start,finish,move,visit,join,sports};
 }
 return {...g,at,play,pause:v=>paused=v,roll:n=>value=n,calls:()=>rolls};
}
