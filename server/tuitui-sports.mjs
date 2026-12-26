import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {createLondonTopics} from './tuitui-london.mjs';

// Featured Tuitui questions, July 17 and July 30, 2012. The local
// replay posts a scorecard by choice. No profile, free text or wallet.
const questions=[
  [41452,'season','results'],[41454,'season','prizes'],[41446,'happy','points'],
  [41904,'unity','points'],[41906,'unity','ranks']
];
const fail=(code,message,status=409)=>{throw new ApiError(status,'TOPIC_'+code,message);};
function preview(v,period,key,mode){
  if(!v.team)return null;
  const matches=v[key][period].matches,points=matches.map(m=>m.me.points),ranks=matches.map(m=>m.me.rank??0);
  const gifts=v.prizes[period],awards=gifts.awards.map(a=>a.claimed?a.amount:0);
  if(mode==='prizes'){
    const draw=gifts.slot===null?0:v.prizes.wheel[gifts.slot].amount;
    const marks=[...awards,draw,Number(gifts.champion.claimed)];
    return marks.some(Boolean)?{team:v.team,marks}:null;
  }
  if(!matches.some(m=>m.me.plays))return null;
  return {team:v.team,marks:mode==='results'?[...points,...ranks,...awards]:mode==='ranks'?ranks:points};
}

const fields=['action','owner','server','topic','week','version','quote','confirmed','requestId'];
function readForm(b){
  if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).length!==fields.length||
     !fields.every(k=>Object.hasOwn(b,k))||!['share','remove'].includes(b.action)||b.confirmed!==true||
     typeof b.owner!=='string'||!Number.isSafeInteger(b.server)||b.server<=0||
     !questions.some(([id])=>b.topic===id)||!Number.isSafeInteger(b.week)||
     !Number.isSafeInteger(b.version)||b.version<0||typeof b.requestId!=='string'||
     !/^(?:[a-f\d]{32}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i.test(b.requestId)||
     typeof b.quote!=='string'||(b.action==='share'?!/^[0-9a-f]{32}$/.test(b.quote):b.quote!==''))
    fail('FORM','请重新打开推推话题。',400);
  return b;
}

export function createSportsTopics({db,getSports,transaction,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS tuitui_scores(
    account TEXT NOT NULL REFERENCES sports_members(account) ON DELETE CASCADE,
    topic INTEGER NOT NULL,week INTEGER NOT NULL,version INTEGER NOT NULL CHECK(version>0),
    card TEXT CHECK(card IS NULL OR json_valid(card)),updated INTEGER NOT NULL,
    PRIMARY KEY(account,topic,week)) STRICT;
    CREATE INDEX IF NOT EXISTS tuitui_score_feed ON tuitui_scores(topic,week,updated DESC) WHERE card IS NOT NULL;
    CREATE TABLE IF NOT EXISTS tuitui_score_receipts(
      account TEXT NOT NULL,topic INTEGER NOT NULL,week INTEGER NOT NULL,request_id TEXT NOT NULL,
      receipt TEXT NOT NULL CHECK(json_valid(receipt)),PRIMARY KEY(account,request_id),
      FOREIGN KEY(account,topic,week) REFERENCES tuitui_scores(account,topic,week) ON DELETE CASCADE) STRICT;`);
  const mine=db.prepare('SELECT version,card FROM tuitui_scores WHERE account=? AND topic=? AND week=?');
  const feed=db.prepare(`SELECT card FROM tuitui_scores WHERE topic=? AND week=? AND card IS NOT NULL
    AND account<>? ORDER BY updated DESC,rowid DESC LIMIT 9`);
  const save=db.prepare(`INSERT INTO tuitui_scores(account,topic,week,version,card,updated) VALUES(?,?,?,1,?,?)
    ON CONFLICT(account,topic,week) DO UPDATE SET version=version+1,card=excluded.card,updated=excluded.updated`);
  const find=db.prepare('SELECT receipt FROM tuitui_score_receipts WHERE account=? AND request_id=?');
  const record=db.prepare('INSERT INTO tuitui_score_receipts VALUES(?,?,?,?,?)');

  function page(v,question,period){
    const [topic,key,mode]=question,{account,server}=v;
    const week=v[key][period].week,row=mine.get(account,topic,week),version=row?.version??0;
    const draft=preview(v,period,key,mode),card=row?.card?JSON.parse(row.card):null;
    const quote=draft?createHash('sha256').update(JSON.stringify(
      [account,server,topic,week,version,draft])).digest('hex').slice(0,32):null;
    return {topic,week,version,draft,card,quote};
  }
  function view(v){
    const pages=['now','last'].flatMap(period=>questions.map(q=>{
      const p=page(v,q,period);
      return {...p,others:feed.all(p.topic,p.week,v.account).map(row=>JSON.parse(row.card))};
    }));
    return {scoreTopics:{account:v.account,server:v.server,team:v.team,week:v.season.now.week,pages}};
  }
  function getScoreTopics(account,ctx){
    return view(getSports(account,ctx).sports);
  }
  function scoreTopicAction(account,body,ctx){
    const {owner,server,topic,week,version,action,quote}=readForm(body),requestId=body.requestId.toLowerCase();
    return transaction(()=>{
      const v=getSports(account,ctx).sports;
      if(owner!==account||server!==v.server)fail('STATION','请核对当前账号和站台。');
      const previous=find.get(account,requestId);
      if(previous){
        const r=JSON.parse(previous.receipt);
        if(r.action!==action||r.version!==version+1||r.topic!==topic||r.server!==server||r.week!==week||r.quote!==quote)
          fail('REUSED','收据与当前话题不符。');
        return {...view(v),receipt:r,replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','请稍后再试。',503);
      const period=['now','last'].find(k=>v.season[k].week===week);
      if(!period)fail('WEEK','请重新选择本周或上周。');
      const p=page(v,questions.find(([id])=>id===topic),period);
      if(version!==p.version)fail('CHANGED','话题里的成绩卡有变化，请重新查看。');
      if(action==='share'){
        if(!p.draft)fail('EMPTY','还没有可以分享的记录。');
        if(p.quote!==quote)fail('STALE','成绩有变化，请核对后再分享。');
        if(JSON.stringify(p.card)===JSON.stringify(p.draft))fail('SAME','这张成绩卡已经分享过了。');
      }else if(!p.card)fail('EMPTY','没有可撤回的成绩卡。');
      const at=v.season.time;
      save.run(account,topic,week,action==='share'?JSON.stringify(p.draft):null,at);
      const receipt={action,requestId,server,topic,week,version:version+1,quote,at};
      record.run(account,topic,week,requestId,JSON.stringify(receipt));
      return {...view(v),receipt,replayed:false};
    });
  }
  return {getScoreTopics,scoreTopicAction,...createLondonTopics({db,getSports,transaction,isDeploymentDraining})};
}
