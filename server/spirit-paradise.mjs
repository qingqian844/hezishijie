import {createRetreat} from './spirit-retreat.mjs';
import {createBottleBoard} from './spirit-bottle-board.mjs';
import {ApiError} from './auth.mjs';

// "吉祥仙境" at home. Rule sheet, July 2013: frostDrop or the firefly
// earns 30 / 60 per minute. No documented access price for the third room.
// Local replay: one pet, one full minute per visit, no charge or extra XP.
const room='home',minute=60000,version=1,rates=Object.freeze({ordinary:30,envoy:60});
const fail=(name,message,status=409)=>{throw new ApiError(status,'PARADISE_'+name,message);};
const valid=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{12,80}$/.test(v);
export const meditatingId=data=>data.paradise?.active?.instanceId??data.paradise?.retreat?.active?.instanceId;
export const meditating=(data,instanceId)=>!!instanceId&&meditatingId(data)===instanceId;
function intent(body){
 const action=body?.action,start=action==='start',prize=action==='prize';
 const revision=n=>Number.isSafeInteger(n)&&n>=0;
 const keys=['action','version','server','requestId','confirmed',
  ...start?['instanceId','mode','expectedRevision']:prize?['day','expectedRevision']:['runId']];
 if(!body||Array.isArray(body)||!['start','collect','cancel','prize'].includes(action)||
    Object.keys(body).length!==keys.length||keys.some(k=>!Object.hasOwn(body,k))||
    body.version!==version||body.confirmed!==true||!Number.isSafeInteger(body.server)||body.server<1||
    !valid(body.requestId)||(start||prize)&&!revision(body.expectedRevision)||
    start&&(typeof body.mode!=='string'||!Object.hasOwn(rates,body.mode)||
     typeof body.instanceId!=='string'||!body.instanceId.length||body.instanceId.length>100)||
    prize&&!revision(body.day)||!start&&!prize&&!valid(body.runId))
   fail('FIELDS','请重新确认这次仙境操作。',400);
 return JSON.stringify(keys.map(k=>body[k]));
}

export function createParadise({db,now,transaction,requireProfile,persist,read,write,expired,migrate,
 locked,getLiveActor,uuid,talent,activeTrial,isDeploymentDraining,hasEggSpace,egg,addXp,drawSpiritAura}){
 db.exec(`CREATE TABLE IF NOT EXISTS spirit_paradise_orders(
  account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
  intent TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),PRIMARY KEY(account,request_id)
 ) STRICT;`);
 const rank=createBottleBoard({db,hasEggSpace,egg,isDeploymentDraining});
 const previous=db.prepare('SELECT intent,receipt FROM spirit_paradise_orders WHERE account=? AND request_id=?');
 const save=db.prepare('INSERT INTO spirit_paradise_orders VALUES(?,?,?,?)');
 function atPlace(account,context,server,place=room){
  const p=requireProfile(account),a=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
  if(!a||p.scene!==place||a.scene!==place||p.server!==a.server||server!==undefined&&p.server!==server||
     a.owner!==account||p.visitOwner!==account||a.teamId||p.visitTeamId)
    fail('HOME',place===room?'请回自己小家的院子，等站台连好再打开仙境。':'请回自己的精灵小屋，等站台连好再吸收灵气。');
  if(a.spiritInteraction)fail('BUSY','请先结束精灵互动。');
  const d=read(account);
  if(expired(d))write(account,d);
  if(migrate(p,d))persist(p);
  return {p,d,time:now()};
 }
 function candidates(p,d){
  return p.inventory.spirits.filter(s=>s.id==='frostDrop'||s.id==='fireflyTorch').map(s=>({
   id:s.id,instanceId:s.instanceId,name:s.name,level:s.level,location:s.location,
   busy:locked(d,s.instanceId),exhausted:s.hp<1
  }));
 }
 function sheet({p,d,time},extra={}){
  const {account,server,revision}=p,until=activeTrial(account,time)?.expiresAt??null;
  return {profile:p,serverTime:time,paradise:{
   account,server,scene:room,revision,version,minute,rates,until,
   battles:talent?.duelRecord?.(account,time),
   retreat:!!d.paradise?.retreat?.active,board:rank.board({p,d,time}),active:d.paradise?.active??null,last:d.paradise?.last??null,pets:candidates(p,d),
   egg:d.eggs.some(e=>e.id==='frostDrop'),claimed:!!d.summerEgg,
   released:d.released.some(e=>e.id==='frostDrop')
  },...extra};
 }
 function getSpiritParadise(account,context){
  return transaction(()=>sheet(atPlace(account,context)));
 }
 function start({p,d,time},body){
  if(isDeploymentDraining?.())fail('DRAIN','正在维护，请稍后再进入仙境。',503);
  if(d.paradise.retreat?.active)fail('ACTIVE','先去精灵小屋的吉祥仙境接回正在吸收灵气的精灵。');
  if(d.paradise.active)fail('ACTIVE','已经有一只精灵在仙境修炼。');
  if(p.revision!==body.expectedRevision)fail('CHANGED','精灵状态有变化，请重新选择。');
  const pet=candidates(p,d).find(s=>s.instanceId===body.instanceId);
  if(!pet||pet.busy||pet.exhausted)fail('PET','请选择自己有体力且空闲的冰冰小不点或萤火虫手电。');
  const readyAt=time+minute,mode=body.mode;
  if(mode==='envoy'&&(activeTrial(p.account,time)?.expiresAt??0)<readyAt)
   fail('ENVOY','请确认密使体验还剩至少一分钟。');
  const run={runId:uuid(),instanceId:pet.instanceId,id:pet.id,mode,startedAt:time,readyAt,rate:rates[mode]};
  d.paradise.active=run;return {run};
 }
 function end({p,d,time},body){
  const run=d.paradise.active;
  if(!run||run.runId!==body.runId)fail('RUN','这次修炼已结束或已经更换精灵，请重新查看。');
  d.paradise.active=null;
  if(body.action==='cancel')return {run};
  if(time<run.readyAt)fail('EARLY','请等精灵修炼满一分钟。');
  const pet=candidates(p,d).find(s=>s.instanceId===run.instanceId);
  if(!pet||pet.busy||pet.exhausted||pet.id!==run.id||run.readyAt-run.startedAt!==minute||
     rates[run.mode]!==run.rate)fail('PET','请核对修炼中的精灵。');
  const summer=talent.practice(p.account,run.runId,time,run.rate);
  return {run,summer};
 }
 function spiritParadiseAction(account,body,context){
  const key=intent(body);
  return transaction(()=>{
   const current=atPlace(account,context,body.server),{p,d,time}=current;
   const row=previous.get(account,body.requestId);
   if(row){
    if(row.intent!==key)fail('REUSED','这份确认已经用过，请核对原记录。');
    return sheet(current,{receipt:JSON.parse(row.receipt),replayed:true});
   }
   d.paradise??={active:null,last:null};
   const {action,requestId,server}=body;
   const result=action==='prize'?rank.claim(current,body):action==='start'?start(current,body):end(current,body);
   const receipt={action,requestId,version,server,at:time,...result};
   if(action!=='prize')d.paradise.last=receipt;
   write(account,d);persist(p);save.run(account,requestId,key,JSON.stringify(receipt));
   return sheet(current,{receipt,replayed:false});
  });
 }
 const retreat=createRetreat({atPlace,transaction,previous,save,write,persist,uuid,activeTrial,
  locked,talent,hasEggSpace,egg,addXp,drawSpiritAura,isDeploymentDraining});
 return {getSpiritParadise,spiritParadiseAction,...retreat};
}
