import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {LIFE_RULES} from './life-catalog.mjs';
import {SPRINT_FIVE_CUP as cup} from './sprint-cups.mjs';

// 2013-04-23 盒报 244 and 246. A separate personal card with three
// sequential objectives, never part of the earlier timed sprint or podium.
const legs=['bubble','honeycomb','brush'],goal=51,total=legs.length*goal;
const fail=(code,message,status=409)=>{throw new ApiError(status,'SPRINT_FIVE_'+code,message);};
const fields=['action','ticket','confirmed','requestId'];
function check(body){
 if(!body||Array.isArray(body)||!fields.every(k=>Object.hasOwn(body,k))||Object.keys(body).length!==fields.length||
    !['enter','claim'].includes(body.action)||body.confirmed!==true||
    typeof body.ticket!=='string'||!/^[a-f0-9]{32}$/.test(body.ticket)||
    typeof body.requestId!=='string'||!/^[A-Za-z0-9_-]{12,80}$/.test(body.requestId))
  fail('FORM','请从个人任务卡确认报名或领奖。',400);
}
export function createSprintFive({db,now,requireProfile,getLiveActor,transaction,persist,isDeploymentDraining}){
 db.exec(`CREATE TABLE IF NOT EXISTS sprint_five_cards(
   account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
   entry TEXT NOT NULL CHECK(json_valid(entry)),award TEXT CHECK(award IS NULL OR json_valid(award))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS sprint_five_steps(
   account TEXT NOT NULL REFERENCES sprint_five_cards(account) ON DELETE CASCADE,
   seq INTEGER NOT NULL CHECK(seq BETWEEN 1 AND 153),task TEXT NOT NULL,source TEXT NOT NULL,at INTEGER NOT NULL,
   PRIMARY KEY(account,seq),UNIQUE(account,task,source)
  ) STRICT;`);
 const card=db.prepare('SELECT entry,award FROM sprint_five_cards WHERE account=?');
 const enter=db.prepare('INSERT INTO sprint_five_cards(account,entry) VALUES(?,?)');
 const claim=db.prepare('UPDATE sprint_five_cards SET award=? WHERE account=? AND award IS NULL');
 const recent=db.prepare('SELECT seq,task,at FROM sprint_five_steps WHERE account=? ORDER BY seq DESC LIMIT 1');
 const add=db.prepare('INSERT INTO sprint_five_steps VALUES(?,?,?,?,?) ON CONFLICT(account,task,source) DO NOTHING');
 const scene=(p,ctx)=>{
  const a=ctx?.sessionId&&getLiveActor(p.account,{sessionId:ctx.sessionId});
  return a&&a.scene===p.scene&&a.server===p.server&&(a.owner||'')===(p.visitOwner||'')&&
   a.teamId==null&&p.visitTeamId==null;
 };
 // Private hook called only after an actual pop, harvest or new brush
 // in its original transaction. A visit, an old item or a replay adds none.
 function advanceSprintFive(p,ctx,task,source,time){
  const {account}=p,run=card.get(account);
  if(!run||run.award)return;
  const seq=recent.get(account)?.seq??0;
  if(seq>=total||legs[Math.floor(seq/goal)]!==task||!scene(p,ctx))return;
  if(task==='bubble'?p.scene!=='home':p.visitOwner!==account||
     (task==='honeycomb'?p.scene!=='farm':!LIFE_RULES.homeRooms.includes(p.scene)))return;
  const step=seq+1;
  if(!add.run(account,step,task,source,time).changes)return;
  return {task,step,count:seq%goal+1,goal};
 }
 function view(p,ctx){
  if(!scene(p,ctx))fail('ROOM','等人物进入场景后再打开任务卡。');
  const {account,server,scene:room}=p,run=card.get(account);
  const entry=run?JSON.parse(run.entry):null,award=run?.award?JSON.parse(run.award):null;
  const last=run?recent.get(account)??null:null,step=last?.seq??0;
  const held=p.inventory.furniture.some(row=>row[0]===cup.id);
  const stage=!entry?'new':award?'awarded':step===total?'ready':legs[Math.floor(step/goal)];
  const station=room==='1'&&!p.visitOwner;
  const can=station?(stage==='new'?'enter':stage==='ready'&&!held?'claim':null):null;
  const ticket=can?createHash('sha256').update(JSON.stringify([
   'sprint-five',account,server,room,ctx.sessionId,entry?.id,step,can
  ])).digest('hex').slice(0,32):null;
  return {account,server,scene:room,entry,award,held,stage,step,last,can,ticket,time:now()};
 }
 function getSprintFive(account,ctx){
  const profile=requireProfile(account);
  return {profile,five:view(profile,ctx)};
 }
 function sprintFiveAction(account,body,ctx){
  check(body);
  return transaction(()=>{
   const {profile,five}=getSprintFive(account,ctx);
   if(profile.scene!=='1'||profile.visitOwner)fail('STATION','请回中央车站办理。');
   const prior=[five.entry,five.award].find(r=>r?.requestId===body.requestId);
   if(prior){
    if(prior.server!==profile.server||prior.ticket!==body.ticket||prior.action!==body.action)
     fail('CONFLICT','请回原站台核对这张任务卡。');
    return {profile,five,receipt:prior,replayed:true};
   }
   if(isDeploymentDraining?.())fail('PAUSE','请稍后再试。',503);
   if(five.can!==body.action||five.ticket!==body.ticket)fail('STALE','任务进度已更新，请重新查看。');
   const receipt={...body,id:randomUUID(),server:profile.server,scene:'1',time:five.time};
   if(body.action==='enter'){
    enter.run(account,JSON.stringify(receipt));
   }else{
    const items=profile.inventory.furniture;
    if(items.length>=LIFE_RULES.maxFurniture)fail('FULL','家具仓库已满。整理后再来领奖，成绩保留。');
    receipt.itemId=cup.id;receipt.entryId=five.entry.id;
    if(claim.run(JSON.stringify(receipt),account).changes!==1)fail('TAKEN','你已经领过这座奖杯了。');
    items.push([cup.id,cup.name,0,'Infinity']);
    persist(profile);
   }
   return {profile,five:view(profile,ctx),receipt,replayed:false};
  });
 }
 return {advanceSprintFive,getSprintFive,sprintFiveAction};
}
