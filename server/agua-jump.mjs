import {createHash,randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {beatsFor,judge,WINDOW} from '../public/legacy/canvas/agua-jump/beats.mjs';

// 2012-06-15 盒子吉尼斯只给出湿地、游戏名和 1000 分门槛。
// 本机节拍单独记分。原有 12004 借还和 frogjump 奖励票均不在这里读写。
const scene='7',life=120000;
const fields={check:[],start:['ticket'],finish:['ticket','roundId','offsets'],cancel:['ticket','roundId']};
const validId=v=>typeof v==='string'&&/^[-_a-zA-Z0-9]{12,80}$/.test(v);
const digest=(...args)=>createHash('sha256').update(JSON.stringify(args)).digest('hex').slice(0,32);
function fail(code,message,status=409){throw new ApiError(status,'AGUA_'+code,message);}
function validate(body){
  const {action,requestId,ticket,roundId,offsets}=body||{};
  const allowed=typeof action==='string'&&Object.hasOwn(fields,action)&&fields[action];
  if(!allowed||Array.isArray(body)||!validId(requestId)||!allowed.every(k=>Object.hasOwn(body,k))||
    Object.keys(body).length!==allowed.length+2||action!=='check'&&(typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket))||
    allowed?.includes('roundId')&&!validId(roundId)||action==='finish'&&(!Array.isArray(offsets)||offsets.length>64||
      offsets.some(v=>!Number.isSafeInteger(v))))fail('FIELDS','请按跳绳节拍操作，不能直接填写分数。',400);
}
function round(row){
  const beats=beatsFor(row.seed);
  return {roundId:row.round_id,server:row.station,scene,seed:row.seed,beats,durationMs:beats.at(-1)+WINDOW,
    startedAt:row.at,expiresAt:row.at+life};
}
function receipt(row){
  return {account:row.account,scene,server:row.station,action:row.action,requestId:row.request_id,
    roundId:row.round_id,version:row.version,at:row.at,
    result:row.action==='finish'?judge(beatsFor(row.seed),JSON.parse(row.offsets)):null};
}

export function createAguaJump({db,transaction,requireProfile,now,getLiveActor,isDeploymentDraining,recordJump}){
  db.exec(`CREATE TABLE IF NOT EXISTS agua_jumps(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,round_id TEXT NOT NULL,action TEXT NOT NULL CHECK(action IN ('start','cancel','finish')),
    station INTEGER NOT NULL,version INTEGER NOT NULL CHECK(version>=1),at INTEGER NOT NULL,
    ticket TEXT NOT NULL,seed INTEGER NOT NULL CHECK(seed BETWEEN 0 AND 7),
    offsets TEXT, score INTEGER, PRIMARY KEY(account,request_id), UNIQUE(account,version),
    CHECK((action='start')=(request_id=round_id)),
    CHECK((action='finish' AND offsets IS NOT NULL AND json_valid(offsets) AND score IS NOT NULL
      AND score BETWEEN 0 AND 1200 AND score%50=0) OR (action!='finish' AND offsets IS NULL AND score IS NULL))) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS agua_jump_end ON agua_jumps(account,round_id) WHERE action!='start';
    CREATE INDEX IF NOT EXISTS agua_jump_bests ON agua_jumps(account,score) WHERE action='finish'`);
  const latest=db.prepare('SELECT * FROM agua_jumps WHERE account=? ORDER BY version DESC LIMIT 1');
  const prior=db.prepare('SELECT * FROM agua_jumps WHERE account=? AND request_id=?');
  const totals=db.prepare("SELECT count(*) rounds,coalesce(max(score),0) best FROM agua_jumps WHERE account=? AND action='finish'");
  const save=db.prepare(`INSERT INTO agua_jumps(account,request_id,round_id,action,station,version,at,ticket,seed,offsets,score)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`);
  function view(account,ctx,time){
    const {server,scene:location}=requireProfile(account),row=latest.get(account),version=row?.version??0;
    const ticket=digest('agua',account,ctx?.sessionId,server,location,version);
    const active=row?.action==='start'&&time<row.at+life?round(row):null;
    return {serverTime:time,jump:{account,scene:location,server,version,ticket,...totals.get(account),active,
      last:row?receipt(row):null}};
  }
  function wetland(account,ctx,server){
    const profile=requireProfile(account),sessionId=ctx?.sessionId;
    const live=sessionId&&getLiveActor(account,{sessionId});
    if(!live||live.scene!==scene||profile.scene!==scene||live.server!==server||profile.server!==server||
      live.owner||live.teamId||profile.visitOwner||profile.visitTeamId||live.account!=null&&live.account!==account||
      live.sessionId!=null&&live.sessionId!==sessionId)fail('ROOM','请回到干巴巴湿地，等场景连好后再跳绳。');
  }
  function aguaJumpAction(account,body,ctx){
    validate(body);
    const {requestId,action,ticket,offsets}=body;
    const roundId=action==='start'?requestId:body.roundId;
    const trace=action==='finish'?JSON.stringify(offsets):null;
    return transaction(()=>{
      const time=now(),packet=view(account,ctx,time),old=prior.get(account,requestId);
      const {server,version,active}=packet.jump;
      if(old){
        if(action!=='check'&&(old.action!==action||old.ticket!==ticket||old.round_id!==roundId||trace!==old.offsets))
          fail('CONFLICT','这张单已经用于另一局或另一组节拍。');
        return {...packet,replayed:true,receipt:receipt(old)};
      }
      if(action==='check')fail('MISSING','还没查到这张跳绳单。',404);
      if(isDeploymentDraining?.())fail('PAUSE','更新中，请稍后再和阿瓜比试。',503);
      wetland(account,ctx,server);
      if(ticket!==packet.jump.ticket)fail('STALE','跳绳轮次或所在站已改变，请重读成绩。');
      let seed,score=null;
      if(action==='start'){
        if(active)fail('BUSY','已有未结束的跳绳局，请先结束或放弃。');
        seed=randomInt(8);
      }else{
        if(!active||active.roundId!==roundId)fail('ROUND','这局跳绳已结束或过期，请重新开始。');
        seed=active.seed;
        if(action==='finish'){
          if(active.server!==server)fail('STATION','请回开局时的站台结算，或放弃重开。');
          if(time<active.startedAt+active.durationMs)fail('EARLY','请等最后一拍结束再结算。');
          const result=judge(active.beats,offsets);
          if(!result)fail('TIMING','起跳节拍不符合本局要求，请核对。',400);
          score=result.score;
        }
      }
      if(save.run(account,requestId,roundId,action,server,version+1,time,ticket,seed,trace,score).changes!==1)
        fail('WRITE','跳绳单没有保存，请重读记录。');
      const next=view(account,ctx,time);
      if(next.jump.last?.requestId!==requestId||next.jump.version!==version+1||
        action==='finish'&&next.jump.last.result?.score!==score)fail('WRITE','跳绳结果不一致，请核对。');
      recordJump?.(next.jump.last,ctx);
      return {...next,replayed:false,receipt:next.jump.last};
    });
  }
  return {getAguaJump:(account,ctx)=>transaction(()=>view(account,ctx,now())),aguaJumpAction};
}
