import {ApiError} from './auth.mjs';
import {puzzles} from './station-buzz-cards.mjs';

// The January 2013 report describes a live Sunday quiz. The local clock,
// station lanes, question rotation and result slips belong to this replay.
const cycle=30000,answerTime=24000;
const fields=['owner','scene','server','slot','choice','requestId'];
const id=/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
const count=n=>Number.isSafeInteger(n)&&n>=0;
function fail(code,message,status=409){
  throw new ApiError(status,'BUZZ_'+code,message);
}
function parse(b){
  if(!b||typeof b!=='object'||Array.isArray(b)||fields.length!==Object.keys(b).length||
     !fields.every(k=>Object.hasOwn(b,k))||!count(b.slot)||!count(b.server)||!b.server||
     b.scene!=='1'||typeof b.owner!=='string'||!b.owner||!count(b.choice)||b.choice>2||
     typeof b.requestId!=='string'||!id.test(b.requestId))
    fail('FORM','请核对当前题目和所选答案。',400);
  return b;
}
function solution(card){
  const [text,options,answer,why]=puzzles[card]||[];
  if(!text)fail('CARD','这一题暂时无法读取。');
  return {text,options,answer,why};
}
function slip({server,slot,at,choice,requestId}){return {server,slot,at,choice,requestId};}

export function createStationBuzz({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS station_buzz_answers(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    slot INTEGER NOT NULL CHECK(slot>=0),server INTEGER NOT NULL CHECK(server>0),
    at INTEGER NOT NULL,card INTEGER NOT NULL CHECK(card>=0),
    choice INTEGER NOT NULL CHECK(choice BETWEEN 0 AND 2),
    place INTEGER NOT NULL CHECK(place>=0),request_id TEXT NOT NULL,
    PRIMARY KEY(account,slot)
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS station_buzz_order ON station_buzz_answers(account,replace(request_id,'-',''));
  CREATE INDEX IF NOT EXISTS station_buzz_room ON station_buzz_answers(server,slot,place);
  CREATE UNIQUE INDEX IF NOT EXISTS station_buzz_places ON station_buzz_answers(server,slot,place) WHERE place>0;`);
  const columns='slot,server,at,card,choice,place,request_id AS requestId';
  const one=db.prepare(`SELECT ${columns} FROM station_buzz_answers WHERE account=? AND slot=?`);
  const past=db.prepare(`SELECT ${columns} FROM station_buzz_answers WHERE account=? AND slot<=? ORDER BY slot DESC LIMIT 6`);
  const old=db.prepare(`SELECT ${columns} FROM station_buzz_answers WHERE account=? AND replace(request_id,'-','')=?`);
  const rank=db.prepare('SELECT coalesce(max(place),0)+1 AS n FROM station_buzz_answers WHERE server=? AND slot=?');
  const score=db.prepare(`SELECT count(*) AS played,count(*) FILTER(WHERE place>0) AS right,
    count(*) FILTER(WHERE place=1) AS first FROM station_buzz_answers WHERE account=? AND slot<=?`);
  const room=db.prepare(`SELECT count(*) AS players,count(*) FILTER(WHERE place>0) AS right
    FROM station_buzz_answers WHERE server=? AND slot=?`);
  const insert=db.prepare('INSERT INTO station_buzz_answers(account,slot,server,at,card,choice,place,request_id) VALUES(?,?,?,?,?,?,?,?)');

  function locate(account,context){
    const profile=requireProfile(account),live=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
    if(!live||live.scene!=='1'||profile.scene!=='1'||profile.server!==live.server||
       profile.visitOwner||live.owner||profile.visitTeamId!=null||live.teamId!=null)
      fail('ROOM','请到中央车站，等场景连好再来抢答。');
    const time=now(),slot=Math.floor(time/cycle);
    if(!count(time)||!count(slot*cycle+cycle))fail('CLOCK','站钟还没对好，请稍后再试。');
    return {account,scene:'1',server:profile.server,time,slot};
  }
  function result(r){
    const {answer,why,text,options}=solution(r.card);
    if((r.choice===answer)!==(r.place>0)||r.at<r.slot*cycle||r.at>=r.slot*cycle+answerTime)
      fail('DATA','请核对车站答题记录。');
    return {...slip(r),text,options,answer,why,place:r.place};
  }
  function view({account,server,scene,time,slot}){
    const start=slot*cycle,closes=start+answerTime,ends=start+cycle;
    const open=time<closes,last=open?slot-1:slot;
    const card=slot%puzzles.length,{text,options,answer,why}=solution(card);
    const row=one.get(account,slot),elsewhere=!!row&&row.server!==server;
    const mine=row&&!elsewhere?slip(row):null;
    const revealed=open?null:{answer,why,place:mine?row.place:null,...room.get(server,slot)};
    return {account,server,scene,time,slot,closes,ends,text,options,open,elsewhere,mine,revealed,
      score:score.get(account,last),recent:past.all(account,last).map(result)};
  }
  function answerBuzz(account,raw,context){
    const b=parse(raw);
    return transaction(()=>{
      const p=locate(account,context);
      if(account!==b.owner||b.server!==p.server)fail('ROOM','站台或角色有变化，请重新打开。');
      const cached=old.get(account,b.requestId.replaceAll('-',''));
      if(cached){
        if(cached.requestId!==b.requestId||cached.server!==b.server||cached.slot!==b.slot||cached.choice!==b.choice)
          fail('CONFLICT','原来的抢答记录和本次选择不一致。');
        return {buzz:view(p),receipt:slip(cached),replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再来。',503);
      if(b.slot!==p.slot||p.time>=p.slot*cycle+answerTime)fail('TIME','这一题已经截止，看看新题吧。');
      if(one.get(account,p.slot))fail('SENT','这一轮已经交过答案。');
      const card=p.slot%puzzles.length;
      const place=solution(card).answer===b.choice?rank.get(p.server,p.slot).n:0;
      insert.run(account,p.slot,p.server,p.time,card,b.choice,place,b.requestId);
      const buzz=view(p);
      return {buzz,receipt:buzz.mine,replayed:false};
    });
  }
  return {getStationBuzz:(account,context)=>transaction(()=>({buzz:view(locate(account,context))})),answerBuzz};
}
