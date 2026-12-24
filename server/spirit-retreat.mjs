import {ApiError} from './auth.mjs';
import {SPIRIT_BY_ID} from './spirit-catalog.mjs';

// 1034.xml and box paper 249: one uninterrupted ten-minute visit,
// manual return and 100 aura per draw. The XP, aura yield, one shared
// occupant and the one-in-four firefly chance are local replay settings.
const duration=600000,version=1,xp=40,aura=100,cost=100,chances=4;
const rates={ordinary:30,envoy:60},firefly='fireflyTorch';
const earns=id=>id==='frostDrop'||id===firefly;
const count=n=>Number.isSafeInteger(n)&&n>=0;
const id=s=>typeof s==='string'&&/^[\w-]{12,80}$/.test(s);
const fail=(name,message,status=409)=>{throw new ApiError(status,'RETREAT_'+name,message);};
const choices={enter:['expectedRevision','instanceId','mode'],take:['runId'],cancel:['runId'],
 draw:['expectedRevision','expectedAura','expectedDraws','cost']};
function intent(body){
 const action=body?.action;
 if(typeof action!=='string'||!Object.hasOwn(choices,action))fail('FIELDS','请选择一项仙境操作。',400);
 const keys=['action','requestId','server','version','confirmed',...choices[action]];
 if(Array.isArray(body)||keys.length!==Object.keys(body).length||keys.some(key=>!Object.hasOwn(body,key))||
    !id(body.requestId)||!count(body.server)||body.server<1||body.confirmed!==true||body.version!==version||
    (action==='draw'||action==='enter')&&!count(body.expectedRevision)||
    (action==='cancel'||action==='take')&&!id(body.runId)||
    action==='enter'&&(typeof body.instanceId!=='string'||!body.instanceId||body.instanceId.length>100||
     typeof body.mode!=='string'||!Object.hasOwn(rates,body.mode))||
    action==='draw'&&(!count(body.expectedAura)||!count(body.expectedDraws)||body.cost!==cost))
  fail('FIELDS','请重新核对仙境确认单。',400);
 return JSON.stringify(['retreat',...keys.map(key=>body[key])]);
}

export function createRetreat({atPlace,transaction,previous,save,write,persist,uuid,activeTrial,
 locked,talent,hasEggSpace,egg,addXp,drawSpiritAura,isDeploymentDraining}){
 function room(account,context,server){
  const current=atPlace(account,context,server,'spiritRoom'),{d}=current;
  const base=d.paradise??={active:null,last:null};
  const state=base.retreat??={active:null,last:null,lastDraw:null,aura:0,draws:0};
  if(!count(state.aura)||!count(state.draws))fail('DATA','仙境记录有变化，请重新核对。');
  return {...current,state};
 }
 function available(p){
  return p.inventory.spirits.filter(row=>row.location==='bag'&&SPIRIT_BY_ID.has(row.id));
 }
 function waiting(d,state){
  const ids=new Set(d.eggs.filter(e=>e.id===firefly).map(e=>e.eggId));
  const wins=state.prizes??(state.lastDraw?.won?[state.lastDraw]:[]);
  return wins.filter(r=>ids.has(r.eggId));
 }
 function view({p,d,state,time},extra={}){
  const {account,server,revision}=p;
  const pets=available(p).map(row=>({
   id:row.id,instanceId:row.instanceId,name:row.name,level:row.level,xp:row.xp,
   evolution:row.evolution,appearance:row.appearance===2?2:1,bottles:earns(row.id),
   busy:locked(d,row.instanceId),exhausted:row.hp<1
  }));
  const prize=waiting(d,state)[0]??null;
  return {profile:p,serverTime:time,retreat:{
   account,server,revision,scene:'spiritRoom',version,duration,xp,aura,cost,chances,rates,
   active:state.active,last:state.last,lastDraw:state.lastDraw,balance:state.aura,draws:state.draws,
   until:activeTrial(account,time)?.expiresAt??null,space:hasEggSpace(p,d),prize,eggId:prize?.eggId??null,
   short:!!d.paradise.active,pets
  },...extra};
 }
 function enter({p,d,state,time},body){
  if(state.active||d.paradise.active)fail('ACTIVE','已有精灵在修炼，先接它回来吧。');
  const pet=available(p).find(row=>row.instanceId===body.instanceId);
  if(!pet||locked(d,pet.instanceId)||pet.hp<1)fail('PET','请选择精灵背包里有体力、空闲的精灵。');
  const readyAt=time+duration,mode=body.mode;
  if(mode==='envoy'&&(activeTrial(p.account,time)?.expiresAt??0)<readyAt)
   fail('ENVOY','密使仙境需要体验时间覆盖整整十分钟。');
  const run={runId:uuid(),mode,instanceId:pet.instanceId,id:pet.id,name:pet.name,startedAt:time,readyAt,
   xpBefore:pet.xp,levelBefore:pet.level,bottles:earns(pet.id)?rates[mode]*10:0};
  state.active=run;
  return {run};
 }
 function end({p,d,state,time},body){
  const run=state.active,take=body.action==='take';
  if(!run||run.runId!==body.runId)fail('RUN','这次修炼已经结束，请刷新。');
  if(take&&time<run.readyAt)fail('EARLY','请让精灵吸收满十分钟。');
  if(!take&&time>=run.readyAt)fail('READY','精灵已吸收完毕，请直接接回。');
  state.active=null;
  if(!take)return {run};
  const pet=available(p).find(row=>row.instanceId===run.instanceId);
  if(!pet||pet.id!==run.id||pet.level!==run.levelBefore||pet.xp!==run.xpBefore||
    !count(pet.xp+xp)||!count(state.aura+aura)||pet.hp<1||locked(d,run.instanceId)||
    !Object.hasOwn(rates,run.mode)||run.readyAt-run.startedAt!==duration||
    run.bottles!==(earns(run.id)?rates[run.mode]*10:0))
   fail('DATA','修炼中的精灵记录有变化，请重新核对。');
  const levels=addXp(pet,xp);
  state.aura+=aura;
  const summer=run.bottles?talent.practice(p.account,run.runId,time,run.bottles):null;
  return {run,xp,levels,levelAfter:pet.level,earned:aura,balance:state.aura,...summer&&{summer}};
 }
 function draw({p,d,state},body){
  if(body.expectedAura!==state.aura||body.expectedDraws!==state.draws)fail('CHANGED','灵气余额已变化，请重新确认。');
  if(state.aura<cost)fail('AURA','集满 100 灵气才能抽奖。');
  if(!count(state.draws+1))fail('DATA','请先核对抽奖记录。');
  if(!hasEggSpace(p,d))fail('SPACE','先为精灵蛋留出一个位置，灵气会为你保留。');
  const won=drawSpiritAura(0,chances)===0;
  const prize=won?egg(p,d,firefly,false,'manual'):null;
  state.aura-=cost;state.draws++;
  return {cost,balance:state.aura,draws:state.draws,won,...prize&&{id:firefly,eggId:prize.eggId}};
 }
 function getSpiritRetreat(account,context){
  return transaction(()=>view(room(account,context)));
 }
 function spiritRetreatAction(account,body,context){
  const key=intent(body);
  return transaction(()=>{
   const {action,requestId,server}=body;
   const current=room(account,context,server),{p,d,time,state}=current;
   const prior=previous.get(account,requestId);
   if(prior){
    if(prior.intent!==key)fail('REUSED','请使用原确认单核对结果。');
    return view(current,{receipt:JSON.parse(prior.receipt),replayed:true});
   }
   if(action==='enter'||action==='draw'){
    if(isDeploymentDraining?.())fail('DRAIN','正在维护，请稍后再试。',503);
    if(p.revision!==body.expectedRevision)fail('CHANGED','精灵资料已变化，请重新确认。');
   }
   const result=action==='draw'?draw(current,body):action==='enter'?enter(current,body):end(current,body);
   const receipt={action,requestId,version,server,at:time,...result};
   if(action==='draw'){
    // Keep links to unhatched prizes across later misses, bounded by egg capacity.
    const pending=waiting(d,state);
    state.prizes=receipt.won?[receipt,...pending]:pending;
    state.lastDraw=receipt;
   }else state.last=receipt;
   write(account,d);persist(p);save.run(account,requestId,key,JSON.stringify(receipt));
   return view(current,{receipt,replayed:false});
  });
 }
 return {getSpiritRetreat,spiritRetreatAction};
}
