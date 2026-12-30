import {randomInt} from 'node:crypto';
import {CASTLE_FIELDS,checkCastle,enterClock,rollCastle,beginCastle,bindCastle,finishCastle} from './kunta-ghost-castle.mjs';
import {wearsHelmet} from './cap-medal.mjs';
import {CAMPUS_FIELDS,checkCampus,campusEntry,giveTickets,rollCampus,beginCampus,finishCampus} from './kunta-campus.mjs';
import {dungeonSession} from './battle-hours.mjs';
import {snowmanTarget} from './kunta-snowman.mjs';
import {lightScenes} from './cupid-lights.mjs';
import {duoduoPasses,duoduoTarget,duoduoScenes} from './kunta-duoduo.mjs';
import {nianTarget,nianBonus,nianScenes,rollNian} from './kunta-nian.mjs';
import {ApiError} from './auth.mjs';
import {freezeCard,multiplier,settleCard} from './kunta-supplies.mjs';
import {bringOxygen,takeOxygen,enterRaid,openRaidChest,raidFor,validateRaid,winRaidStage} from './expedition-raids.mjs';
import {expeditionRules,expeditionTarget,expeditionStages} from './expedition-catalog.mjs';
import {bountyTarget,completeBounty,currentBounty} from './bounty-store.mjs';
import {awardMask,nianMaskPool,envoyMask,decemberMasks,decemberPrize} from './kunta-masks.mjs';
import {findMaterial} from './kunta-relics.mjs';
import {spendEnergy} from './kunta-dojo.mjs';
import {advanceTowerCombat} from './tower-combat-step.mjs';
import {isRental} from './quay.mjs';
import {MUSHROOM_FIELDS,checkMushroom,finishMushroom,requireMushroomRoom} from './kunta-mushroom.mjs';
import {prepareLab,settleLab} from './kunta-lab-brave.mjs';

const fail=(code,text,status=409)=>{throw new ApiError(status,'EXPEDITION_'+code,text);};
export const EXPEDITION_FIELDS=Object.freeze({
 ...CAMPUS_FIELDS,...CASTLE_FIELDS,
 ...MUSHROOM_FIELDS,
 startRaid:['action','requestId','areaId','depth','gate','scene','server','orders','energy','confirmed','expectedRevision'],
 takeOxygen:['action','requestId','expeditionId','scene','server','window'],
 openRaidChest:['action','requestId','areaId','scene','server','confirmed','expectedRevision'],
 startRabbit:['action','requestId','scene','server','envoy','confirmed','expectedRevision'],
 startSnowman:['action','requestId','scene','server','day','confirmed','expectedRevision'],
 startLight:['action','requestId','scene','server','confirmed','expectedRevision'],
 startDuoduo:['action','requestId','scene','server','confirmed','expectedRevision'],
 startNian:['action','requestId','scene','server','expectedRevision'],
 startTurban:['action','requestId','areaId','scene','server','expectedRevision','envoy','confirmed'],
 startExpedition:['action','requestId','areaId','depth','gate','expectedRevision'],
 expeditionTurn:['action','requestId','expeditionId','turn','move'],
 leaveExpedition:['action','requestId','expeditionId']
});
// 7k7k 173108 lists both rates for 5/24–6/6. The carnival overview (173488) only mentions envoys.
// This is a local encounter for beginners, independent of tower floor 9.
export function pastureRabbit(){
 return {id:0,scene:'5',name:'兔子怪怪',area:'妞妞小庄',key:'event:rabbit',art:'bunny',arena:'meadow',
  level:3,depth:0,itemId:null,xp:100,envoyXp:200,grade:null,
  combat:{maxHp:50,strength:8,attackDamage:8,agility:7,guard:1,attribute:'木'}};
}
const hats={deepSea:['鲨鱼帽','shark','10033'],blackHole:['太空头盔','space','10007']};
export function expeditionHatNeeded(profile,time){
 const needed=Object.hasOwn(hats,profile.scene)?hats[profile.scene]:null;
 if(!needed)return '';
 const worn=String(profile.outfit?.hat);
 if(!needed.slice(1).includes(worn)||!profile.inventory?.caps?.some(row=>String(row[0])===worn&&(!isRental(row)||row[3]>time)))
  return needed[0];
 return '';
}
export function validateExpedition(body,token){
 if(Object.hasOwn(MUSHROOM_FIELDS,body.action))return checkMushroom(body);
 if(Object.hasOwn(CASTLE_FIELDS,body.action))return checkCastle(body);
 if(Object.hasOwn(CAMPUS_FIELDS,body.action))return checkCampus(body);
 if(body.action==='startRaid'||body.action==='openRaidChest')return validateRaid(body);
 if(body.action==='startTurban'){
  if(!Number.isSafeInteger(body.areaId)||!Object.hasOwn(decemberMasks,body.areaId)||
     body.scene!==expeditionTarget(body.areaId,0).scene||!Number.isSafeInteger(body.server)||body.server<1||
     typeof body.envoy!=='boolean'||body.areaId!==2302&&body.envoy||body.confirmed!==true||!Number.isSafeInteger(body.expectedRevision))
   fail('TURBAN','请核对黄巾守将和面具奖励。',400);
 }else if(body.action==='startRabbit'){
  if(body.scene!=='5'||typeof body.envoy!=='boolean'||!Number.isSafeInteger(body.server)||body.server<1||body.confirmed!==true)
   fail('RABBIT','请在妞妞小庄确认挑战兔子怪怪。',400);
 }else if(body.action==='startSnowman'){
  if(body.scene!=='midao'||!Number.isSafeInteger(body.server)||body.server<1||
     !Number.isSafeInteger(body.day)||body.confirmed!==true||!Number.isSafeInteger(body.expectedRevision))
   fail('SNOWMAN','请在密道确认挑战雪人呆呆。',400);
 }else if(body.action==='startLight'){
  if(!lightScenes.includes(body.scene)||!Number.isSafeInteger(body.server)||body.server<1||
     !Number.isSafeInteger(body.expectedRevision)||body.confirmed!==true)
   fail('LIGHT','请在探险入口确认挑战兔子怪。',400);
 }else if(body.action==='startDuoduo'){
  if(!duoduoScenes.includes(body.scene)||!Number.isSafeInteger(body.server)||body.server<1||
     body.confirmed!==true||!Number.isSafeInteger(body.expectedRevision))
   fail('DUODUO','请在副本入口的扭蛋机确认挑战多多。',400);
 }else if(body.action==='startNian'){
  if(!nianScenes.includes(body.scene)||!Number.isSafeInteger(body.server)||body.server<1)
   fail('SCENE','到隐卫道场或副本入口迎战年兽吧。',400);
 }else if(body.action==='startExpedition'){
  if(!expeditionTarget(body.areaId,body.depth))fail('AREA','请选择有效的探险地点和关卡。',400);
  if(!expeditionRules(body.gate)||(!body.depth)!==(!body.gate))fail('GATE','请从四个入口选择一个。',400);
 }else{
  token(body.expeditionId);
  if(body.action==='takeOxygen'&&(body.scene!=='deepSea'||!Number.isSafeInteger(body.server)||body.server<1||
   !Number.isSafeInteger(body.window)||body.window<1))fail('AIR_REQUEST','请点击打开的蚌壳。',400);
  if(body.action==='expeditionTurn'&&(!Number.isSafeInteger(body.turn)||body.turn<0||!['attack','defend','focus'].includes(body.move)))
   fail('TURN','请选择有效的探险行动。',400);
 }
}
function scoped(b,p){
 return p.scene===b.scene&&p.server===b.server&&!p.visitOwner&&!p.visitTeamId;
}
// Keep one bounded encounter and a first-clear index on the private Kunta
// record. Do not mint tower proof, campaign progress or tradable inventory.
// All writes share the owning Kunta transaction, event and request ledgers.
export function createExpeditions({drawCastle,lightBattle,buyCastle,snowman,dragonField,talent,bountyHelp,activeTrial,yearBonus,markFortune,event,grant,items,addXp,levelNotifications,uuid,write,now}){
 function finish(account,state,status,time,present=false,fieldSession=null){
  const b=state.expedition;
  if(b.status!=='active')throw new Error('Expedition already closed');
  b.status=status;b.endedAt=time;
  const t=b.target,record={kind:'expedition',id:'expedition:'+b.id,outcome:status,
   key:t.key,areaId:t.id,depth:t.depth,scene:t.scene,xpAdded:0,itemId:null,first:false};
  if(b.oxygen&&status==='expired')record.reason='oxygen';
  const won=status==='won'&&b.enemyHp===0&&b.attacks>0;
  if(b.mushroom){
   finishMushroom(state,b,record,present);
   return saveReceipt();
  }
  const snow=t.key==='event:snowman',campus=b.campusRoll!==undefined;
  const nian=t.key==='event:nian',rabbit=t.key==='event:rabbit'||t.key==='event:light',duoduo=t.key==='event:duoduo';
  // No extra reward for a replayed collection grade. A raid win is
  // already unique. A pre-event battle has no session, even during June.
  function rewardXp(){
   const offer=b.dungeonSession&&dungeonSession(b.startedAt);
   if(b.dungeonSession!==undefined&&(!offer||nian||!t.depth||
     offer.start!==b.dungeonSession.start||offer.end!==b.dungeonSession.end))
    fail('HOURS','活动时间与副本开战记录不符，请重新读取战报。');
   const xp=addXp(state,t.xp*(offer?2:1)*multiplier(b,'xp'));
   if(offer&&xp>0)record.dungeonXp=2;
   return xp;
  }
  if(nian&&won){
   if(!present)fail('PRESENCE','请在当前房间继续挑战。');
   record.nianPoints=yearBonus(account,time);
   awardMask(nianMaskPool,items(account),state.nian,record,id=>grant(account,state,id,record.id));
  }
  if(b.castle){
   finishCastle(state,b,record,present,()=>items(account),id=>grant(account,state,id,record.id),drawCastle);
  }else if(campus){
   finishCampus(state,b,record,present,()=>items(account),id=>grant(account,state,id,record.id));
  }else if(snow){
   if(won)record.winter=snowman.finish(account,b,time,present);
  }else if(duoduo){
   if(won){
    if(!present||!duoduoScenes.includes(b.scene)||duoduoPasses(state).used!==b.summerDraw)
     fail('PRESENCE','请在扭蛋机所在的副本入口完成挑战。');
    record.summer=talent.battle(account,b.id,time);
   }
  }else if(t.key==='event:light'){
   if(won)record.lights=lightBattle.win(account,b,time,present);
  }else if(rabbit){
   const envoy=b.rabbitUntil!==null;
   record.rabbitEnvoy=envoy;
   if(won){
    if(!present||b.scene!=='5'||envoy&&!(b.rabbitUntil>b.startedAt))
     fail('PRESENCE','请在妞妞小庄完成挑战。');
    if(!state.rabbit){
     record.first=true;
     record.xpAdded=addXp(state,envoy?t.envoyXp:t.xp);
     state.rabbit={at:time,id:record.id,xpAdded:record.xpAdded,envoy};
    }
   }
  }else if(t.raid){
   record.entry=b.entry;
   if(b.lab&&settleLab(account,state,b,record,won,present&&!!fieldSession,event))return saveReceipt();
   if(won){
    if(!present)fail('PRESENCE','请在原房间继续探险。');
    record.xpAdded=rewardXp();
    if(t.prizeMask){
     record.drop={};
     awardMask([t.prizeMask],items(account),{},record.drop,id=>grant(account,state,id,record.id));
    }
    winRaidStage(state,t,record,time);
   }
  }else if(won&&!nian&&!Object.hasOwn(state.explored??{},t.key)){
   const log=state.explored??={};
   log[t.key]={at:time,itemId:t.itemId,receiptId:record.id};
   const material=findMaterial(t.key);
   if(material){
    const factor=multiplier(b,'drop');
    if(factor>1)log[t.key].dropFactor=factor;
    record.material={...material,quantity:material.quantity*factor};
   }
   record.first=true;record.itemId=t.itemId;record.xpAdded=rewardXp();
  }
  // XP is once per location. Each fresh field victory can drop stones,
  // regardless of past victories, quest progress or the active sports week.
  if(won&&b.earnsTickets)giveTickets(state,b,record,present);
  if(!b.castle)dragonField?.finish(account,b,record,time,fieldSession);
  if(won&&t.stones){
   const source=expeditionTarget(t.id,0),before=state.craterStones??0;
   if(!present||source?.scene!==b.scene||source.key!==t.key||source.stones!==t.stones||t.depth!==0)
    fail('PRESENCE','请在浮石小怪所在的场景完成挑战。');
   if(!Number.isSafeInteger(before)||before<0||!Number.isSafeInteger(before+source.stones))
    fail('STONES','砂砾石记录有误，请重新读取。');
   state.craterStones=before+source.stones;
   record.stones={before,quantity:source.stones,after:state.craterStones};
   if(state.craterDonated)record.stones.donated=state.craterDonated;
   // 趣味实验课只认新增的两地胜利战报。旧砂砾石和填坑贡献不折算。
   if((source.id===2401||source.id===2402)&&source.scene===t.scene)record.demonStone={quantity:1};
  }
  if(won&&b.bossTrial&&t.bossMask&&present){
   const result={};
   awardMask([t.bossMask],items(account),state.explored[t.key],result,id=>grant(account,state,id,record.id));
   record.bossPrize=result;
  }
  if(won&&b.december){
   if(!present||!t.maskPool||!decemberMasks[t.id])fail('PRESENCE','请回到本次挑战所在房间。');
   decemberPrize(t.id,items(account),b.envoyUntil>b.startedAt,state.explored[t.key],record,id=>grant(account,state,id,record.id));
  }else if(won&&t.maskPool){
   const log=state.explored[t.key],give=id=>grant(account,state,id,record.id);
   awardMask(t.maskPool,items(account),log,record,give);
   if(t.envoyMask===envoyMask.itemId&&b.envoyUntil>b.startedAt&&present){
    const progress=log.envoy??={};
    record.envoyPrize={};
    awardMask([envoyMask.itemId],items(account),progress,record.envoyPrize,give);
   }
  }
  if(!t.raid&&t.depth>0&&b.attacks>0&&(won||status==='lost'))record.fortune=markFortune(account,'dungeon',b.id,status,time);
  if(present&&won&&b.bounty)completeBounty(state,b,record,time);
  if(present&&won&&!t.raid&&!nian&&!rabbit&&!duoduo&&!snow&&(b.bounty||b.assist))bountyHelp?.finish(account,b,record,time);
  if(!t.raid&&present&&won&&t.depth>0)rollNian(state,record,randomInt);
  if(!b.castle&&!campus&&!rabbit&&!duoduo&&!snow)settleCard(state,b,record,record.dungeonXp?t.xp*2:0);
  return saveReceipt();
  function saveReceipt(){
   b.receipt=record;
   if(!event(account,'expedition',b.id,record,time))throw new Error('Expedition effect collision');
   state.revision++;write(account,state);
   return {...record,...levelNotifications(account,state,record.xpAdded)};
  }
 }
 function expire(profile,state){
  const b=state?.expedition;
  if(b?.status!=='active')return null;
  const time=now();
  if(time>=b.expiresAt)return finish(profile.account,state,'expired',time);
  if(!scoped(b,profile))return finish(profile.account,state,'scope-left',time);
  return null;
 }
 function act(p,state,body,derive,present,fieldSession=null){
  const account=p.account,time=now();
  const snow=body.action==='startSnowman',campus=body.action==='startCampus';
  const castle=body.action==='startCastleBook'||body.action==='startCastleKing';
  if(body.action==='enterCastleClock'){
   const castleClock=enterClock(p,state,body,time,fieldSession,uuid);
   state.revision++;write(account,state);
   return {castleClock,growth:null,message:'已进入发条星球。'};
  }
  if(body.action==='rollCastle'||body.action==='useCastleCard'){
   const receipt=rollCastle(state,body,time,addXp,drawCastle,()=>buyCastle(account,body));
   if(!event(account,'castleRoll',String(receipt.roll),receipt,time))throw Error('Castle throw collision');
   state.revision++;write(account,state);
   const growth={kind:'castle',id:'castle:'+receipt.roll,xpAdded:receipt.xpAdded,
    ...levelNotifications(account,state,receipt.xpAdded)};
   return {castleRoll:receipt,growth,message:'前进 '+receipt.die+' 格。'};
  }
  if(body.action==='rollCampus'){
   const receipt=rollCampus(state,body,time,addXp);
   if(!event(account,'campusRoll',String(receipt.roll),receipt,time))throw Error('Campus throw collision');
   state.revision++;write(account,state);
   const growth={kind:'campus',id:'campus:'+receipt.roll,xpAdded:receipt.xpAdded,
    ...levelNotifications(account,state,receipt.xpAdded)};
   return {campusRoll:receipt,growth,message:'前进 '+receipt.die+' 格'};
  }
  const light=body.action==='startLight',pasture=body.action==='startRabbit';
  const nian=body.action==='startNian',rabbit=pasture||light,duoduo=body.action==='startDuoduo';
  if(body.action==='openRaidChest'){
   const hat=expeditionHatNeeded(p,time);
   if(hat)fail('GEAR','请戴好'+hat+'再来开箱。');
   const chest=openRaidChest(state,body.areaId,time,(mask,prize)=>{
    awardMask([mask],items(account),{},prize,id=>grant(account,state,id,'raidChest:'+body.areaId));
   });
   if(!event(account,'raidChest',String(body.areaId),chest,time))throw Error('Chest receipt collision');
   state.revision++;write(account,state);
   return {chest,message:'已领取'+chest.name+' ×'+chest.quantity};
  }
  const raid=body.action==='startRaid'?raidFor(body.areaId):null;
  const december=body.action==='startTurban';
  if(body.action==='startExpedition'||nian||raid||rabbit||duoduo||snow||campus||castle||december){
   if(december){
    if(!present||body.scene!==p.scene||body.server!==p.server)fail('SCENE','请在对应的黄巾守将面前重新打开挑战。');
    if(body.areaId===2302&&body.envoy!==!!activeTrial(account,time))fail('TURBAN_CHANGED','密使状态已变化，请重新查看张角的奖励。');
   }
   if(pasture&&(!present||body.scene!==p.scene||body.server!==p.server))fail('SCENE','请回到原站台的妞妞小庄。');
   const pass=pasture&&activeTrial(account,time);
   if(pasture&&body.envoy!==!!pass)fail('RABBIT_CHANGED','密使体验状态变化，请重新核对首胜奖励。');
   if(snow&&(!present||body.scene!==p.scene||body.server!==p.server))fail('SCENE','请回到原站台的密道挑战雪人呆呆。');
   if(duoduo&&(body.scene!==p.scene||body.server!==p.server||!present))fail('SCENE','请回到挑战多多的副本入口。');
   if(nian&&(body.scene!==p.scene||body.server!==p.server||!present))fail('SCENE','房间已切换，请重新打开年兽挑战。');
   const requirements=raid?.campus?raid.campus.guards.flatMap(expeditionStages):raid?.requires?expeditionStages(raid.requires):null;
   const entry=raid?enterRaid(state,body,time,requirements,spendEnergy):null;
   const target=castle?beginCastle(p,state,body,time,fieldSession):campus?beginCampus(state,body):entry?entry.target:snow?snowmanTarget():duoduo?duoduoTarget(p.scene):light?lightBattle.open(p,body,present):pasture?pastureRabbit():nian?nianTarget(p.scene):expeditionTarget(body.areaId,december?0:body.depth);
   const gate=castle||campus||nian||rabbit||duoduo||snow||december?0:body.gate;
   const rules=expeditionRules(gate);
   if(!Number.isSafeInteger(p.server)||p.server<1||p.scene!==target.scene||p.visitOwner||p.visitTeamId)
    fail('SCENE','请先回到这处探险入口所在的公共场景。');
   const hat=castle&&p.scene==='blackHole'&&wearsHelmet(p)?'':expeditionHatNeeded(p,time);
   if(hat)fail('GEAR','请戴好'+hat+'再来探险。');
   if(!raid&&body.depth>1&&!Object.hasOwn(state.explored??{},expeditionTarget(body.areaId,body.depth-1).key))
    fail('LOCKED','先通过前一关，再向深处出发。');
   const {combat,privateLoadout}=derive();
   if(nian){
    if(!(state.nian?.tickets>0))fail('TICKET','暂未发现年兽，去副本或道场接悬赏吧。');
    state.nian.tickets--;
    combat.attackDamage+=nianBonus(privateLoadout);
    rules.energy=0;
   }else if(duoduo){
    const passes=duoduoPasses(state);
    if(!passes.remaining)fail('TICKET','还没有挑战机会。去扭蛋机转一次吧！');
    state.duoduoUsed=passes.used+1;
    rules.energy=0;
   }else if(castle||campus||rabbit||snow)rules.energy=0;
   else if(entry)rules.energy=entry.energy;
   else spendEnergy(state,time,rules.energy);
   if(body.gate===1)combat.attackDamage+=2;
   if(body.gate===2)combat.maxHp+=16;
   if(body.gate===3)rules.counterDamage=4;
   const lab=entry&&prepareLab(state,body,combat,target);
   state.expedition={id:uuid(),kind:'expedition',status:'active',server:p.server,scene:p.scene,gate,
    target,rules,combat,ownedLoadout:privateLoadout,turn:0,playerHp:combat.maxHp,playerMaxHp:combat.maxHp,
    enemyHp:target.combat.maxHp,enemyMaxHp:target.combat.maxHp,attacks:0,defends:0,focusUsed:false,lastMove:null,
    startedAt:time,nextTurnAt:time,expiresAt:time+rules.expiryMs,endedAt:null,receipt:null,log:[]};
   if(entry){
    if(raid.oxygen)bringOxygen(state.expedition,raid.oxygen);
    state.expedition.entry={orders:entry.orders,energy:entry.energy};
    if(lab)state.expedition.lab=lab;
    if(!event(account,'raidStart',state.expedition.id,{key:target.key,...state.expedition.entry},time))
     throw Error('Raid entry collision');
   }
   // The local replay locks the XP tier at entry, including during expiry.
   if(campus){
    state.expedition.campusRoll=body.rolls;
    state.campus.last.battle={id:state.expedition.id,status:'active'};
   }
   if(present&&!lab?.review&&campusEntry(target))state.expedition.earnsTickets=true;
   if(body.action==='startExpedition')dragonField?.begin(account,state.expedition,fieldSession);
   if(snow)snowman.begin(account,state.expedition,body);
   if(duoduo)state.expedition.summerDraw=state.duoduoUsed;
   if(pasture)state.expedition.rabbitUntil=pass?.expiresAt??null;
   if(december)state.expedition.december=true;
   if(present&&target.envoyMask&&(!december||body.envoy)){
    const trial=activeTrial(account,time);
    if(trial)state.expedition.envoyUntil=trial.expiresAt;
   }
   if(present&&target.bossMask)state.expedition.bossTrial=true;
   if(present&&!castle&&!campus&&!entry&&!nian&&!rabbit&&!duoduo&&!snow)bountyHelp?.bind(account,state.expedition,time);
   if(present&&!castle&&!campus&&!entry&&!rabbit&&!duoduo&&!snow&&bountyTarget(state,target,time)){
    const {day,id}=currentBounty(state,time);
    state.expedition.bounty={day,id};
   }
   if(!lab?.review&&!nian&&target.depth>0&&(raid||!Object.hasOwn(state.explored??{},target.key))){
    const session=dungeonSession(time);
    if(session)state.expedition.dungeonSession=session;
   }
   const castleBattle=castle?bindCastle(state,body):null;
   if(!lab?.review&&!castle&&!campus&&!rabbit&&!duoduo&&!snow)freezeCard(state,state.expedition);
   state.revision++;write(account,state);
   const result={growth:null,message:'开始挑战'+target.name};
   if(castle)result.castleBattle=castleBattle;
   if(campus)result.campusBattle={requestId:body.requestId,id:state.expedition.id,
    roll:body.rolls,art:target.art,server:p.server};
   return result;
  }
  const b=state.expedition;
  if(!b||b.id!==body.expeditionId)fail('NOT_FOUND','没有找到本场探险。',404);
  if(b.status!=='active'||time>=b.expiresAt||!scoped(b,p))fail('OVER','探险已结束，请重新打开。');
  if(b.mushroom)requireMushroomRoom(p,fieldSession,b.server);
  if(body.action==='leaveExpedition')
   return {growth:finish(account,state,'abandoned',time),message:'已退出探险。'};
  if(b.oxygen||b.castle){
   const hat=b.castle&&p.scene==='blackHole'&&wearsHelmet(p)?'':expeditionHatNeeded(p,time);
   if(hat)fail('GEAR','请重新戴好'+hat+'。');
  }
  if(body.action==='takeOxygen'){
   if(!present||body.scene!==b.scene||body.server!==b.server)fail('PRESENCE','请在原房间补充氧气。');
   const air=takeOxygen(b,body.window,time);
   if(!event(account,'raidAir',b.id+':'+body.window,air,time))throw Error('Oxygen receipt collision');
   state.revision++;write(account,state);
   return {air,message:'已补充 '+air.bonusMs/1000+' 秒氧气'};
  }
  if(body.turn!==b.turn)fail('TURN','回合变化，请刷新。');
  if(time<b.nextTurnAt)fail('FAST','请等待本回合结束。',429);
  if(body.move==='focus'&&b.focusUsed)fail('FOCUS','每场只能凝神一次。');
  if(body.move==='defend'&&b.lastMove==='defend')fail('DEFEND','不能连续格挡。');
  const {line,outcome}=advanceTowerCombat(b,body.move,time);
  b.lastMove=body.move;
  if(outcome)return {growth:finish(account,state,outcome,time,present,fieldSession),message:line};
  if(!b.castle&&!b.mushroom)dragonField?.verify(account,b,time,fieldSession);
  state.revision++;write(account,state);return {growth:null,message:line};
 }
 return {expire,act};
}
