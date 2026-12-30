import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {createSummit} from './summit-store.mjs';
import {createBrickPractice} from './brick-store.mjs';
import {complete,validTicket,bookId} from '../public/legacy/canvas/kung-fu/palm-drill.mjs';

const error=(code,text,status=409)=>{throw new ApiError(status,'PALM_'+code,text);};
const uuid=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(s);
const lookup=['action','owner','requestId','check'];
const practice=['action','owner','requestId','confirmed','server','ticket','turns','hits'];

function validate(body,account){
  if(!body||typeof body!=='object'||body.action!=='record'||!uuid(body.requestId)||Array.isArray(body))
    error('FORM','请重新打开昆塔转盘。',400);
  const keys=body.check===true?lookup:practice;
  if(Object.keys(body).length!==keys.length||keys.some(k=>!Object.hasOwn(body,k)))
    error('FORM','请核对练习记录。',400);
  if(body.owner!==account)error('OWNER','请用自己的练功册。');
  if(keys===practice&&(body.confirmed!==true||!Number.isSafeInteger(body.server)||
      !validTicket(body.ticket)||!complete(body.ticket,body.turns,body.hits)))
    error('AIM','请先转到图示位置，再击中三块石头。',400);
}

export function createIronPalm({db,now,transaction,requireProfile,getLiveActor,isDeploymentDraining}){
  // 与木人桩的三门日课分开。没有可核的账户 IQ/EQ，独立记录演练；不发能力或装备。
  db.exec('CREATE TABLE IF NOT EXISTS iron_palm_practice('+
    'account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,'+
    'request_id TEXT NOT NULL, server INTEGER NOT NULL, stamp INTEGER NOT NULL,'+
    'ticket TEXT NOT NULL, turns TEXT NOT NULL CHECK(json_valid(turns)), hits TEXT NOT NULL CHECK(json_valid(hits))) STRICT');
  const found=db.prepare('SELECT * FROM iron_palm_practice WHERE account=?');
  const save=db.prepare('INSERT INTO iron_palm_practice(account,request_id,server,stamp,ticket,turns,hits) VALUES(?,?,?,?,?,?,?)');
  function here(account,ctx){
    const profile=requireProfile(account),sessionId=ctx?.sessionId;
    const live=sessionId&&getLiveActor(account,{sessionId});
    if(!live||live.scene!=='9'||profile.scene!=='9'||live.server!==profile.server||profile.visitOwner||
      live.owner||live.teamId!=null||profile.visitTeamId!=null||live.account!=null&&live.account!==account||
      live.sessionId!=null&&live.sessionId!==sessionId)error('ROOM','回到昆塔山洞，在转盘前站稳再练。');
    return profile;
  }
  function sheet(profile,ctx){
    const {account,server,scene}=profile,row=found.get(account);
    const ticket=createHash('sha256').update(JSON.stringify([bookId,account,server,ctx.sessionId])).digest('hex').slice(0,32);
    const record=row?{server:row.server,recordedAt:row.stamp,requestId:row.request_id}:null;
    return {profile,palm:{book:bookId,account,server,scene,record,ticket}};
  }
  const getIronPalm=(account,ctx)=>sheet(here(account,ctx),ctx);
  const manual={db,now,transaction,getIronPalm,isDeploymentDraining};
  const summit=createSummit(manual),brick=createBrickPractice(manual);
  function ironPalmAction(account,body,ctx){
    if(typeof body?.action==='string'&&body.action.startsWith('brick'))return brick(account,body,ctx);
    if(typeof body?.action==='string'&&body.action.startsWith('summit'))return summit(account,body,ctx);
    validate(body,account);
    return transaction(()=>{
      const profile=here(account,ctx),{server}=profile,prior=found.get(account);
      const turns=JSON.stringify(body.turns),hits=JSON.stringify(body.hits);
      if(body.check&&!prior)error('MISSING','还没记上这次练习，重新读册再试。');
      if(prior){
        if(prior.request_id!==body.requestId)error('RECORDED','练功册已有铁砂掌，请重新查看。');
        if(!body.check&&(prior.ticket!==body.ticket||prior.server!==body.server||prior.hits!==hits||prior.turns!==turns))
          error('CHANGED','这次练习的招式有变动，请核对原记录。');
      }else{
        if(isDeploymentDraining())error('PAUSED','练功册暂时不能写入，请稍后再试。',503);
        if(body.server!==server||sheet(profile,ctx).palm.ticket!==body.ticket)
          error('STALE','站台或转盘记录已变，请重新开始。');
        save.run(account,body.requestId,server,now(),body.ticket,turns,hits);
      }
      const result=sheet(profile,ctx),receipt={action:'record',owner:account,changed:false,...result.palm.record};
      return {...result,receipt,replayed:!!prior};
    });
  }
  return {getIronPalm,ironPalmAction};
}
