import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './scene-activity.mjs';

export const hauntedSites=[['illusionSwamp',1057],['gravelDesert',1060],['deepSea',1063],
  ['boxSchool',1053],['jurassicForest',1066],['blackHole',1068]];
export const hauntedMask='mask:ghost-king';
export function haunted(t){
  let paused=false;
  const random={die:5,chance:0,draws:[]};
  const drawCastle=(min,max)=>{random.draws.push([min,max]);return max===7?random.die:random.chance;};
  const x=sceneActivity(t,{drawCastle,isDeploymentDraining:()=>paused}),{store,db,tick}=x;
  const p=x.player('城堡小骑士','midao'),a=p.account;
  const read=()=>store.getKunta(a),k=()=>read().kunta,c=()=>k().castle;
  const act=(input,ctx=p.context)=>store.kuntaAction(a,{requestId:randomUUID(),...input},ctx);
  const order=(action,extra={})=>({action,requestId:randomUUID(),server:p.profile().server,scene:p.profile().scene,
    confirmed:true,expectedRevision:k().revision,...extra});
  const roll=()=>order('rollCastle',{rolls:c().rolls,steps:c().steps,cost:6});
  const king=()=>order('startCastleKing',{rolls:c().rolls});
  const clock=()=>order('enterCastleClock',{areaId:9,sourceId:1068});
  const book=(sourceId,extra={})=>order('startCastleBook',{sourceId,...extra});
  const turn=(b,move='attack')=>({action:'expeditionTurn',requestId:randomUUID(),turn:b.turn,expeditionId:b.id,move});
  const leave=b=>({action:'leaveExpedition',requestId:randomUUID(),expeditionId:b.id});
  const saved=()=>JSON.parse(db.prepare('SELECT data FROM kunta_state WHERE account=?').get(a).data);
  const set=change=>{
    const state=saved();change(state);
    db.prepare('UPDATE kunta_state SET data=? WHERE account=?').run(JSON.stringify(state),a);
  };
  const seed=(earned=12,misses=0,king=0)=>set(s=>{s.castle={earned,wins:earned+misses,misses,
    king:{misses:king},steps:0,rolls:0,last:null,lastBook:null};});
  const count=kind=>db.prepare('SELECT COUNT(*) n FROM kunta_events WHERE account=? AND source_kind=?').get(a,kind).n;
  function finish(b=k().expedition,notify=()=>{}){
    let last;
    while(b.status==='active'){
      assert.ok(b.turn<60);tick(501);last=turn(b);notify(last);b=act(last).kunta.expedition;
    }
    return {b,last,receipt:b.receipt};
  }
  store.yinweiMissionAction(a,{action:'guard',missionId:1});
  act({action:'enroll',expectedRevision:0});p.visit('1');
  return {...x,p,a,read,k,c,act,order,book,clock,turn,roll,king,leave,finish,saved,set,seed,count,
    random,drawCastle,pause:value=>paused=value};
}
