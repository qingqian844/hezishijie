// 1014.xml only preserves app_spriteTreasure_* and "带着精灵去挖宝".
// The free board, arrows and daily leaf remain separate from wetland trips.
import {randomInt,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {spiritPortrait} from './spirit-catalog.mjs';
import {createSpiritState} from './spirit-state.mjs';
import {wetlandAction,wetlandView} from './spirit-wetland.mjs';
import {awardGymItem} from './spirit-gym-items.mjs';
import {grantMedicines} from './spirit-medicines.mjs';

const cols=5,rows=4,tiles=cols*rows;
const day=ms=>Math.floor((ms+8*3600000)/86400000);
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
function digHint(cell,target){
  const dx=target%cols-cell%cols,dy=Math.floor(target/cols)-Math.floor(cell/cols);
  const distance=Math.abs(dx)+Math.abs(dy);
  const arrow=[['↖','↑','↗'],['←','★','→'],['↙','↓','↘']][Math.sign(dy)+1][Math.sign(dx)+1];
  return {cell,arrow,distance};
}
function validate(body){
  const props={start:'instanceId',dig:'cell',depart:'instanceIds',collect:'tripId',feedFruit:'instanceId'};
  const prop=typeof body?.action==='string'&&Object.hasOwn(props,body.action)&&props[body.action];
  const id=v=>typeof v==='string'&&v.length>0&&v.length<=96;
  const valid=v=>prop==='cell'?Number.isSafeInteger(v)&&v>=0&&v<tiles:
    prop==='instanceIds'?Array.isArray(v)&&v.length>=1&&v.length<=4&&v.every(id)&&new Set(v).size===v.length:id(v);
  const summer=body?.action==='depart'&&Object.hasOwn(body,'eggPool')&&body.eggPool==='summer';
  if(!body||typeof body!=='object'||Array.isArray(body)||!prop||
    Object.keys(body).some(k=>!['action','requestId','revision',prop].includes(k)&&!(summer&&k==='eggPool'))||
    !Number.isSafeInteger(body.revision)||body.revision<0||
    typeof body.requestId!=='string'||!/^[0-9a-f]{32}$/.test(body.requestId)||
    !valid(body[prop]))
    fail(400,'TREASURE_FIELDS','请选择精灵或要挖的方格。');
  // Keep the exact signature for trips which started before the summer option.
  return JSON.stringify([body.action,body.revision,body[prop],...(summer?['summer']:[])]);
}

export function createSpiritTreasureStore({wetlandTools,diamonds,db,one,run,transaction,now,getLiveActor,requireProfile,persist,spirits,sceneStepKey,recordSceneStep}){
  // One recoverable board per player, not one row per dig. Keep the answer
  // private: spirit_state is also used by the spirit UI and lesson service.
  db.exec(`CREATE TABLE IF NOT EXISTS spirit_treasure(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    data TEXT NOT NULL CHECK(json_valid(data))) STRICT;`);
  const stock=createSpiritState({db,one,run,now});
  function locate(account,context){
    const live=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId}),p=requireProfile(account);
    if(!live||live.server!==p.server||p.scene!=='spiritRoom'||live.scene!==p.scene||
       live.owner!==account||live.teamId!=null||p.visitTeamId!=null||(p.visitOwner||account)!==account)
      fail(409,'TREASURE_SCENE','请回到自己的精灵小屋，等房间连接好再寻宝。');
    // Use the normal migration for old starter pets without an instance id.
    const {profile,spirits:{owned,preferred}}=spirits.getSpirits(account);
    const pets=owned.filter(row=>row.location==='bag').map(pet=>{
      const {id,instanceId,name,level,hp}=pet;
      return {id,instanceId,name,level,image:spiritPortrait(pet),first:instanceId===(preferred||profile.spiritInstance),
        reason:hp<1?'需要恢复体力':live.spiritInteraction||!spirits.spiritAvailable(account,instanceId)?'正在互动、培养或战斗':''};
    });
    const row=one('SELECT data FROM spirit_treasure WHERE account=?',account);
    const data=row?JSON.parse(row.data):{revision:0,prizeDay:null,round:null};
    const task=sceneStepKey(profile,'spiritTreasure');
    return {profile,data,pets,task,bag:stock.read(account)};
  }
  function present({profile:p,data,pets,task,bag},extra={}){
    const r=data.round,time=now();
    const offer=diamonds?.slot(p.account,'treasure',time)!=null;
    // A pet can evolve while a map is paused. Refresh only the same
    // instance; completed digs remain a snapshot, not a mutable replay.
    const current=r&&!r.done&&pets.find(pet=>pet.instanceId===r.instanceId);
    const round=r&&{id:r.id,instanceId:r.instanceId,name:current?.name||r.name,image:current?.image||r.image,done:r.done,
      digs:r.digs.map(cell=>digHint(cell,r.target)),award:!!r.award,advanced:!!r.advanced,
      ...(r.sports&&{sports:r.sports}),...(r.gymDrop&&{gymDrop:r.gymDrop}),
      restartForMission:!!(task&&!r.done&&r.task!==task)};
    return {account:p.account,scene:p.scene,server:p.server,revision:data.revision,cols,rows,
      pets,round,wetland:wetlandView(bag,time),mission:!!task,canEarn:data.prizeDay<day(time)||data.prizeDay===null,
      ...(offer&&{sportsTreasure:true}),...extra};
  }
  function getSpiritTreasure(account,context){
    return transaction(()=>present(locate(account,context)));
  }
  function spiritTreasureAction(account,body,context){
    const signature=validate(body);
    return transaction(()=>{
      const ctx=locate(account,context),{data,pets,profile,task}=ctx;
      if(data.last===body.requestId){
        if(data.signature!==signature)fail(409,'TREASURE_ID','这次操作与之前收到的不一致，请重新读取。');
        return present(ctx,{replayed:true,...(!['start','dig'].includes(body.action)&&{profile})});
      }
      if(data.revision!==body.revision)fail(409,'TREASURE_STALE','地图已变化，请重新读取。');
      const start=body.action==='start',r=data.round,time=now();
      const save=()=>{
        data.revision++;data.last=body.requestId;data.signature=signature;
        run('INSERT INTO spirit_treasure VALUES(?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data',account,JSON.stringify(data));
      };
      if(!start&&body.action!=='dig'){
        wetlandAction(ctx,body,time,{...wetlandTools,recordSceneStep,diamonds});
        stock.write(account,ctx.bag);persist(profile);save();
        return present(locate(account,context),{profile,wetlandUpdated:body.action});
      }
      if(!start&&(!r||r.done))fail(409,'TREASURE_ENDED','请先开始一局寻宝。');
      const pet=pets.find(row=>row.instanceId===(start?body.instanceId:r.instanceId));
      if(!pet||pet.reason)fail(409,'TREASURE_PET',pet?pet.name+pet.reason+'。':'请先把这只精灵放进随身背包。');
      let updated=false;
      if(start){
        data.round={id:randomUUID(),instanceId:pet.instanceId,name:pet.name,image:pet.image,startedAt:time,task,
          target:randomInt(tiles),digs:[],done:false};
      }else{
        if(r.digs.includes(body.cell))fail(409,'TREASURE_DUG','这里已经挖过啦。');
        r.name=pet.name;r.image=pet.image;
        r.digs.push(body.cell);
        if(body.cell===r.target){
          r.done=true;
          if(data.prizeDay===null||data.prizeDay<day(time)){
            const backpack=ctx.bag;
            grantMedicines(backpack,[{id:'leaf',count:1}]);
            r.gymDrop=awardGymItem(backpack,'treasure',r.id,time);
            stock.write(account,backpack);
            data.prizeDay=day(time);r.award=true;
            // The receipt is for a medicine actually put in this player's
            // bag. Merely finishing a board (including lesson 1014) pays nothing.
            const score=diamonds?.award(account,'treasure',r.id,time,20);
            if(score)r.sports=score;
          }
          r.advanced=!!task&&r.task===task&&recordSceneStep(profile,'spiritTreasure',r.id,r.startedAt);
          if(r.advanced)ctx.task=sceneStepKey(profile,'spiritTreasure');
          updated=r.award||r.advanced;
          if(updated)persist(profile);
        }
      }
      save();
      return present(ctx,updated?{profile}:{});
    });
  }
  return {getSpiritTreasure,spiritTreasureAction};
}
