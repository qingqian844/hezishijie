import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {sceneActivity} from './scene-activity.mjs';

export function labGame(t,{guards=4,stages=3,xp=0}={}){
 const g=sceneActivity(t),{store,db,tick}=g,p=g.player('琉璃苔','midao'),{account:a,context}=p;
 const call=(body,c=context)=>store.kuntaAction(a,body,c);
 const req=(action,values={})=>({action,requestId:randomUUID(),...values});
 const packet=()=>store.getKunta(a,context),k=()=>packet().kunta;
 const act=(name,fields)=>call(req(name,fields)).kunta;
 const gear=(action,fields={})=>act(action,{expectedRevision:k().revision,slot:'talisman',...fields});
 const prog=()=>k().raids?.[5];
 const common=()=>({areaId:5,server:p.profile().server,scene:'boxSchool',confirmed:true,expectedRevision:k().revision});
 const chest=()=>req('openRaidChest',common());
 const start=(fields={})=>req('startRaid',{...common(),gate:1,orders:prog()?0:25,energy:prog()?0:15,depth:1+(prog()?.wins.length??0),...fields});
 const brave=(gate=1,fields={})=>start({depth:4,gate,braveHp:k().stamina+(gate===2?16:0),...fields});
 const turn=(b,move='attack')=>req('expeditionTurn',{expeditionId:b.id,turn:b.turn,move});
 const leave=b=>act('leaveExpedition',{expeditionId:b.id}).expedition;
 function finish(b,move='attack'){
  let last;
  while(b.status==='active'){
   assert.ok(b.turn<60);tick(413);
   last=turn(b,move);b=call(last).kunta.expedition;
  }
  return {b,last};
 }
 store.yinweiMissionAction(a,{action:'guard',missionId:1});
 act('enroll',{expectedRevision:0});p.visit('boxSchool');
 db.prepare("UPDATE kunta_state SET data=json_set(data,'$.secretOrders',25,'$.totalXp',?) WHERE account=?").run(xp,a);
 const spec=()=>store.kuntaCatalog().expeditions.raids.find(r=>r.id===5);
 for(const areaId of spec().campus.guards.slice(0,guards)){
  const b=act('startExpedition',{areaId,depth:0,gate:0,expectedRevision:k().revision}).expedition;
  assert.equal(finish(b).b.status,'won');
 }
 for(let i=0;i<stages;i++)assert.equal(finish(call(start()).kunta.expedition).b.status,'won');
 const wall=()=>store.getMedals(a,context).wall,mark=()=>wall().rows.find(r=>r.id==='trial-area-5');
 const claim=()=>store.medalsAction(a,{id:'trial-area-5',action:'claim',requestId:randomUUID(),ticket:wall().ticket},context);
 const count=s=>db.prepare('SELECT count(*) n FROM kunta_events WHERE account=? AND source_kind=?').get(a,s).n;
 return {...g,p,a,context,call,req,packet,k,act,gear,prog,start,brave,chest,turn,leave,finish,spec,mark,claim,count};
}
