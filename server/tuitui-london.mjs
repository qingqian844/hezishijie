import {ApiError} from './auth.mjs';
import {SPORTS_WEEK} from './sports-season.mjs';

// London 2012 Tuitui prompts, independent of the scorecard wall and the
// prize-bearing forum contest. The local replay uses the same Thu–Wed clock
// as the five seasons, including for visitors who never joined a team.
const tally=41894,favourite=41896;
const validChoice=(topic,n)=>Number.isSafeInteger(n)&&(topic===tally?n>=0&&n<=302:n>=1&&n<=36);
const fail=(code,message,status=409)=>{throw new ApiError(status,'LONDON_'+code,message);};
function readForm(b){
  const fields=['action','confirmed','owner','server','requestId','topic','week','version'];
  if(b?.action==='share')fields.push('choice');
  if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).length!==fields.length||
     !fields.every(k=>Object.hasOwn(b,k))||!['share','remove'].includes(b.action)||b.confirmed!==true||
     typeof b.owner!=='string'||!Number.isSafeInteger(b.server)||b.server<1||
     ![tally,favourite].includes(b.topic)||!Number.isSafeInteger(b.week)||
     !Number.isSafeInteger(b.version)||b.version<0||typeof b.requestId!=='string'||
     !/^(?:[a-f\d]{32}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i.test(b.requestId)||
     b.action==='share'&&!validChoice(b.topic,b.choice))
    fail('FORM','请重新选择推推里的伦敦奥运话题。',400);
  return b;
}

export function createLondonTopics({db,getSports,transaction,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS london_choices(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    topic INTEGER NOT NULL CHECK(topic IN (41894,41896)),week INTEGER NOT NULL,
    version INTEGER NOT NULL CHECK(version>0),
    choice INTEGER CHECK(choice IS NULL OR CASE topic WHEN 41894 THEN choice BETWEEN 0 AND 302 ELSE choice BETWEEN 1 AND 36 END),
    PRIMARY KEY(account,topic,week)) STRICT;
  CREATE INDEX IF NOT EXISTS london_totals ON london_choices(topic,week,choice) WHERE choice IS NOT NULL;
  CREATE TABLE IF NOT EXISTS london_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request_id)) STRICT;`);
  const mine=db.prepare('SELECT choice,version FROM london_choices WHERE account=? AND topic=? AND week=?');
  const totals=db.prepare(`SELECT choice,count(*) AS count FROM london_choices
    WHERE topic=? AND week=? AND choice IS NOT NULL GROUP BY choice ORDER BY count DESC,choice`);
  const save=db.prepare(`INSERT INTO london_choices(account,topic,week,version,choice) VALUES(?,?,?,1,?)
    ON CONFLICT(account,topic,week) DO UPDATE SET version=version+1,choice=excluded.choice`);
  const find=db.prepare('SELECT receipt FROM london_receipts WHERE account=? AND request_id=?');
  const record=db.prepare('INSERT INTO london_receipts VALUES(?,?,?)');
  function view({account,server,season}){
    const week=season.now.week;
    const pages=[week,week-SPORTS_WEEK].flatMap(start=>[tally,favourite].map(topic=>{
      const own=mine.get(account,topic,start);
      return {topic,week:start,version:own?.version??0,choice:own?.choice??null,totals:totals.all(topic,start),
        ...(topic===tally&&start<week?{answer:38}:{})};
    }));
    return {london:{account,server,week,pages}};
  }
  function getLondonTopics(account,ctx){
    return view(getSports(account,ctx).sports);
  }
  function londonTopicAction(account,input,ctx){
    const {action,owner,server,requestId,topic,week,version,choice=null}=readForm(input);
    const key=requestId.toLowerCase().replaceAll('-','');
    return transaction(()=>{
      const v=getSports(account,ctx).sports;
      if(owner!==account||v.server!==server)fail('ROOM','站台或账号有变化，请重开话题。');
      const previous=find.get(account,key);
      if(previous){
        const r=JSON.parse(previous.receipt);
        if(r.requestId!==requestId||r.action!==action||r.server!==server||r.topic!==topic||
           r.week!==week||r.version!==version+1||r.choice!==choice)
          fail('REUSED','这张收据与当前选择不一致。');
        return {...view(v),receipt:r,replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','请稍后再试。',503);
      const current=v.season.now.week;
      if(week!==current&&(action!=='remove'||week!==current-SPORTS_WEEK))
        fail('WEEK','本期已经结束，旧选择不会带到新一周。');
      const old=mine.get(account,topic,week);
      if((old?.version??0)!==version)fail('CHANGED','这次选择有变化，请刷新话题。');
      if((old?.choice??null)===choice)fail('SAME',choice===null?'没有可以撤回的选择。':'你已经分享过这个选择。');
      save.run(account,topic,week,choice);
      const receipt={requestId,action,server,topic,week,choice,version:version+1,at:v.season.time};
      record.run(account,key,JSON.stringify(receipt));
      return {...view(v),receipt,replayed:false};
    });
  }
  return {getLondonTopics,londonTopicAction};
}
