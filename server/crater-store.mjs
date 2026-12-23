import {createHash,randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {tonics} from './kunta-supplies.mjs';
import {ONLINE_GIFT_RULES} from './online-gift-catalog.mjs';

// 5068 117145 confirms the 25:1 exchange. The three equally likely
// recovery items and the personal history are local replay choices.
const cost=25;
const gifts=tonics.filter(item=>['60040004','60040003','60040005'].includes(item.itemId));
const count=n=>Number.isSafeInteger(n)&&n>=0;
const error=(code,message,status=409)=>{throw new ApiError(status,'CRATER_'+code,message);};

export function createCraterRescue({now,transaction,actor,read,write,persist,one,run,getLiveActor,event,idle,isDeploymentDraining}){
 function inspect(account,context){
  const profile=actor(account),{scene,server,visitOwner,visitTeamId}=profile;
  const sessionId=context?.sessionId,live=sessionId&&getLiveActor(account,{sessionId});
  if(!live||live.scene!==scene||live.server!==server||(live.owner||'')!==(visitOwner||'')||
     (live.teamId??null)!==(visitTeamId??null))error('ROOM','请等房间连接好再找地瓜。');
  const state=read(account),stones=state?.craterStones??0,donated=state?.craterDonated??0;
  const draws=state?.craterDraws??0,chances=donated/cost-draws,last=state?.craterLast??null;
  if(![stones,donated,draws,chances,stones+donated].every(count)||
     (draws===0?last!==null:last?.number!==draws||!gifts.some(g=>g.itemId===last.itemId)))
   error('RECORD','救岛记录不完整，请核对存档。');
  const here=!visitOwner&&!visitTeamId&&!['dada','divingroom'].includes(scene);
  const ticket=createHash('sha256').update(JSON.stringify(['crater:1',account,sessionId,scene,server,
   visitOwner,visitTeamId,state?.revision,stones,donated,draws])).digest('hex').slice(0,32);
  const full=profile.inventory.items.length>=ONLINE_GIFT_RULES.maxItems;
  return {profile,state,rescue:{account,scene,server,ticket,here,enrolled:!!state,full,cost,stones,donated,draws,chances,
   last,gifts:gifts.map(item=>({...item}))}};
 }
 function getCraterRescue(account,ctx){
  const {profile,rescue}=inspect(account,ctx);
  return {profile,rescue};
 }
 function craterRescueAction(account,body,ctx){
  const {action,ticket,requestId}=body??{};
  if(!['donate','draw'].includes(action)||Array.isArray(body)||Object.keys(body).length!==3||
     typeof ticket!=='string'||!/^[0-9a-f]{32}$/.test(ticket)||
     typeof requestId!=='string'||!/^[-a-zA-Z0-9_]{12,80}$/.test(requestId))
    error('FIELDS','请从地瓜的救援手册确认这次操作。',400);
  return transaction(()=>{
   const {profile,rescue:v,state}=inspect(account,ctx),{scene,server}=v;
   if(!v.here)error('PLACE','请回到公共场景再交石或抽奖。');
   const fingerprint=JSON.stringify(['crater-rescue',action,ticket,scene,server]);
   const prior=one('SELECT result,fingerprint FROM kunta_actions WHERE account=? AND request_id=?',account,requestId);
   if(prior){
    if(prior.fingerprint!==fingerprint)error('CONFLICT','请核对上次的救岛收据。');
    return {profile,rescue:v,receipt:JSON.parse(prior.result).receipt,replayed:true};
   }
   if(!state)error('ENROLL','先到密道找铁甲守卫，成为隐卫。');
   if(v.ticket!==ticket)error('STALE','救岛记录已经变化，请刷新。');
   if(isDeploymentDraining?.())error('PAUSE','服务器正在更新，请稍后再试。',503);
   idle(account);
   if(!count(state.revision+1))error('VERSION','请核对隐卫档案。');
   const time=now(),{stones,donated,draws,chances}=v;
   const receipt={action,requestId,ticket,server,scene,before:{stones,donated,draws,chances}};
   if(action==='donate'){
    if(stones<cost)error('STONES','再收集 '+(cost-stones)+' 颗砂砾石就够了。');
    state.craterStones=stones-cost;
    state.craterDonated=donated+cost;
    receipt.after={stones:stones-cost,donated:donated+cost,draws,chances:chances+1};
   }else{
    if(!chances)error('CHANCE','先贡献 25 颗砂砾石，拿到抽奖机会。');
    if(v.full)error('FULL','请先在背包里留一个空位。抽奖机会还在。');
    const item=gifts[randomInt(gifts.length)];
    profile.inventory.items.push([item.name,item.itemId,3]);
    persist(profile);
    state.craterDraws=draws+1;
    state.craterLast={number:draws+1,itemId:item.itemId};
    receipt.after={stones,donated,draws:draws+1,chances:chances-1};
    receipt.gift={...item,held:profile.inventory.items.filter(row=>row[1]===item.itemId).length};
   }
   if(!event(account,'crater-rescue',requestId,receipt,time))error('CONFLICT','这次操作已保存。');
   state.revision++;write(account,state);
   run('INSERT INTO kunta_actions VALUES(?,?,?,?,?)',account,requestId,fingerprint,JSON.stringify({receipt}),time);
   return {...getCraterRescue(account,ctx),receipt,kuntaUpdated:{revision:state.revision},replayed:false};
  });
 }
 return {getCraterRescue,craterRescueAction};
}
