import {randomInt,randomUUID,createHash} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {KNOWLEDGE_RULES as R,KNOWLEDGE_QUESTIONS as QUESTIONS,knowledgeDay,knowledgeCatalog} from './knowledge-catalog.mjs';
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
function uuid(value,code){if(typeof value!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value))fail(400,code,'答题记录编号无效，请重新载入');return value.toLowerCase();}
function normalize(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['questionId','optionId','requestId'].includes(k)))fail(400,'UNKNOWN_FIELD','答题请求包含不允许修改的字段');
 const questionId=uuid(body.questionId,'KNOWLEDGE_QUESTION_ID'),requestId=uuid(body.requestId,'KNOWLEDGE_REQUEST_ID');
 if(typeof body.optionId!=='string'||!/^[A-Z]$/.test(body.optionId))fail(400,'KNOWLEDGE_OPTION','请选择有效答案');
 const optionId=body.optionId,hash=createHash('sha256').update(JSON.stringify({questionId,optionId})).digest('hex');return {questionId,optionId,requestId,hash};
}

/** Shared rounds, individual tickets, actual coins and receipts commit together.
 * The winner is the first committed correct answer, including a capped answer.
 */
export function createKnowledgeStore({onAnswer,db,one,run,transaction,now=Date.now,requireProfile,persist,blocked=()=>false,pickIndex=()=>randomInt(QUESTIONS.length)}){
 db.exec(`CREATE TABLE IF NOT EXISTS knowledge_attempts(
 id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,question_key TEXT NOT NULL,
 started_at INTEGER NOT NULL CHECK(started_at>=0),expires_at INTEGER NOT NULL CHECK(expires_at=started_at+20000),
 status TEXT NOT NULL CHECK(status IN ('pending','correct','incorrect','expired')),option_id TEXT,
 answered_at INTEGER CHECK(answered_at IS NULL OR answered_at>=started_at),reward_coins INTEGER NOT NULL DEFAULT 0 CHECK(reward_coins IN (0,10)),
 reward_day TEXT CHECK(reward_day IS NULL OR length(reward_day)=10),CHECK(status='correct' OR reward_coins=0)) STRICT;
 CREATE UNIQUE INDEX IF NOT EXISTS knowledge_one_pending ON knowledge_attempts(account) WHERE status='pending';
 CREATE INDEX IF NOT EXISTS knowledge_owner_history ON knowledge_attempts(account,started_at);
 CREATE INDEX IF NOT EXISTS knowledge_daily_rewards ON knowledge_attempts(account,reward_day) WHERE reward_coins>0;
 CREATE TABLE IF NOT EXISTS knowledge_receipts(
 id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
 question_id TEXT NOT NULL REFERENCES knowledge_attempts(id) ON DELETE CASCADE,request_hash TEXT NOT NULL CHECK(length(request_hash)=64),
 detail TEXT NOT NULL CHECK(json_valid(detail)),created_at INTEGER NOT NULL CHECK(created_at>=0),UNIQUE(account,request_id)) STRICT;
 CREATE TABLE IF NOT EXISTS knowledge_rounds(
 id TEXT PRIMARY KEY,server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 120),question_key TEXT NOT NULL,
 started_at INTEGER NOT NULL CHECK(started_at>=0),expires_at INTEGER NOT NULL CHECK(expires_at=started_at+20000),
 previous_id TEXT REFERENCES knowledge_rounds(id),winner_account TEXT REFERENCES users(account) ON DELETE SET NULL,
 winner_name TEXT,winner_answered_at INTEGER CHECK(winner_answered_at IS NULL OR (winner_answered_at>=started_at AND winner_answered_at<expires_at)),
 winner_attempt_id TEXT REFERENCES knowledge_attempts(id) ON DELETE SET NULL) STRICT;
 CREATE INDEX IF NOT EXISTS knowledge_round_history ON knowledge_rounds(server,started_at);
 CREATE TABLE IF NOT EXISTS knowledge_shared_state(
 server INTEGER PRIMARY KEY CHECK(server BETWEEN 1 AND 120),round_id TEXT NOT NULL UNIQUE REFERENCES knowledge_rounds(id)) STRICT;`);
 // Initialization can happen from several server connections at once.
 transaction(()=>{
  if(!db.prepare('PRAGMA table_info(knowledge_attempts)').all().some(row=>row.name==='round_id'))db.exec('ALTER TABLE knowledge_attempts ADD COLUMN round_id TEXT REFERENCES knowledge_rounds(id)');
  run("UPDATE knowledge_attempts SET status='expired',answered_at=expires_at WHERE round_id IS NULL AND status='pending'");
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS knowledge_round_participant ON knowledge_attempts(account,round_id) WHERE round_id IS NOT NULL');
 });
 const definition=row=>QUESTIONS.find(q=>q.id===row.question_key)||fail(409,'KNOWLEDGE_QUESTION_UNAVAILABLE','这道题已更新，请重新载入');
 function clock(){const time=now();try{knowledgeDay(time);}catch{fail(409,'KNOWLEDGE_TIME','服务器时间无效');}if(!Number.isSafeInteger(time+R.durationMs))fail(409,'KNOWLEDGE_TIME','服务器时间无效');return time;}
 const actor=account=>requireProfile(requireAccount(account));
 function station(profile){if(!Number.isInteger(profile.server)||profile.server<1||profile.server>120)fail(409,'KNOWLEDGE_SERVER','服务区资料无效，请重新选择服务器');return profile.server;}
 function stats(account,time){const day=knowledgeDay(time),daily=one('SELECT count(*) AS rewarded,sum(reward_coins) AS coins FROM knowledge_attempts WHERE account=? AND reward_day=? AND reward_coins>0',account,day);return {correct:one("SELECT count(*) AS n FROM knowledge_attempts WHERE account=? AND status='correct'",account).n,dailyRewarded:daily.rewarded,dailyCoins:daily.coins??0,remainingRewards:Math.max(0,R.dailyRewardLimit-daily.rewarded),day};}
 function publicQuestion(row){
  const q=definition(row),options=q.options.map(o=>({...o}));
  // 01 30:42 and 02 05:18 show the same question in different orders.
  // One permutation per station round, never keyed by an individual ticket.
  // Keep the authored option IDs stable for scoring and idempotent retries.
  if(row.round_id){
   const order=createHash('sha256').update('quiz:order:'+row.round_id).digest();
   for(let i=options.length-1;i>0;i--){
    const j=order[i]%(i+1);
    [options[i],options[j]]=[options[j],options[i]];
   }
  }
  return {id:row.id,prompt:q.prompt,options,expiresAt:row.expires_at};
 }
 function resultFor(row,{already=false,read=false}={}){const q=definition(row);return {status:already?'already_answered':row.status,correctOptionId:q.answer,answeredAt:row.answered_at,explanation:q.explanation,rewardCoins:already||read?0:row.reward_coins,...(row.status==='correct'&&!row.reward_coins?{rewardLimited:true}:{})};}
 function winner(round,account){
  if(!round?.previous_id)return null;const previous=one('SELECT * FROM knowledge_rounds WHERE id=? AND server=?',round.previous_id,round.server);
  if(!previous?.winner_account||blocked(account,previous.winner_account)||!one('SELECT account FROM users WHERE account=?',previous.winner_account))return null;
  return {account:previous.winner_account,name:previous.winner_name,answeredAt:previous.winner_answered_at,roundId:previous.id};
 }
 function response(profile,time,row,extra={}){
  const round=row.round_id?one('SELECT * FROM knowledge_rounds WHERE id=?',row.round_id):null,previousWinnerProfile=winner(round,profile.account);
  return {profile,question:publicQuestion(row),stats:stats(profile.account,time),serverTime:time,
   previousWinner:previousWinnerProfile?previousWinnerProfile.name+'（'+previousWinnerProfile.account+'）':'',previousWinnerProfile,
   ...(round?{round:{id:round.id,server:round.server,startedAt:round.started_at,expiresAt:round.expires_at,previousId:round.previous_id,scope:R.sharedScope}}:{}),rules:R,...extra};
 }
 function sharedRound(server,time){
  const head=one('SELECT round_id FROM knowledge_shared_state WHERE server=?',server);let round=head?one('SELECT * FROM knowledge_rounds WHERE id=? AND server=?',head.round_id,server):null;
  if(head&&!round)fail(409,'KNOWLEDGE_ROUND','共享题次尚未完整载入');
  if(round&&time<round.started_at)fail(409,'KNOWLEDGE_TIME','服务器时间无效');
  if(round&&time<round.expires_at)return round;
  const index=pickIndex();if(!Number.isInteger(index)||index<0||index>=QUESTIONS.length)throw new TypeError('knowledge picker returned an invalid index');
  const id=randomUUID();run('INSERT INTO knowledge_rounds(id,server,question_key,started_at,expires_at,previous_id) VALUES(?,?,?,?,?,?)',id,server,QUESTIONS[index].id,time,time+R.durationMs,round?.id??null);
  run('INSERT INTO knowledge_shared_state(server,round_id) VALUES(?,?) ON CONFLICT(server) DO UPDATE SET round_id=excluded.round_id',server,id);
  return one('SELECT * FROM knowledge_rounds WHERE id=?',id);
 }
 function getKnowledge(account){return transaction(()=>{
  const profile=actor(account),time=clock(),server=station(profile),round=sharedRound(server,time);
  // Switching expires only this player's pending ticket, never shared winners.
  run("UPDATE knowledge_attempts SET status='expired',answered_at=max(started_at,?) WHERE account=? AND status='pending' AND (expires_at<=? OR round_id<>?)",time,profile.account,time,round.id);
  let row=one('SELECT * FROM knowledge_attempts WHERE account=? AND round_id=?',profile.account,round.id);
  if(!row){const id=randomUUID();run('INSERT INTO knowledge_attempts(id,account,question_key,started_at,expires_at,status,round_id) VALUES(?,?,?,?,?,?,?)',id,profile.account,round.question_key,round.started_at,round.expires_at,'pending',round.id);row=one('SELECT * FROM knowledge_attempts WHERE id=?',id);}
  return response(profile,time,row,row.status==='pending'?{}:{result:resultFor(row,{read:true})});
 });}
 function answerKnowledge(account,body,context){const input=normalize(body);return transaction(()=>{
  const profile=actor(account),time=clock(),prior=one('SELECT * FROM knowledge_receipts WHERE account=? AND request_id=?',profile.account,input.requestId);
  if(prior){if(prior.request_hash!==input.hash)fail(409,'KNOWLEDGE_REQUEST_REUSED','同一操作编号不能改选答案');const row=one('SELECT * FROM knowledge_attempts WHERE id=? AND account=?',prior.question_id,profile.account);return response(profile,time,row,{...JSON.parse(prior.detail),replayed:true});}
  const row=one('SELECT * FROM knowledge_attempts WHERE id=? AND account=?',input.questionId,profile.account);if(!row)fail(404,'KNOWLEDGE_QUESTION_NOT_FOUND','没有找到自己的题目，请重新载入');
  if(time<row.started_at)fail(409,'KNOWLEDGE_TIME','服务器时间无效');
  const round=row.round_id?one('SELECT * FROM knowledge_rounds WHERE id=?',row.round_id):null;
  if(round&&round.server!==station(profile))fail(409,'KNOWLEDGE_SERVER_CHANGED','服务区已改变，请重新载入题目');
  const q=definition(row);if(!q.options.some(o=>o.id===input.optionId))fail(400,'KNOWLEDGE_OPTION','请选择题目中的答案');
  let result,correct=false;
  if(row.status!=='pending')result=resultFor(row,{already:row.status!=='expired'});
  else{
   const status=!round||time>=row.expires_at?'expired':input.optionId===q.answer?'correct':'incorrect',day=knowledgeDay(time),reward=status==='correct'&&stats(profile.account,time).remainingRewards>0?R.rewardCoins:0;
   if(reward){if(!Number.isSafeInteger(profile.coins)||profile.coins<0||profile.coins>R.maxBalance-reward)fail(409,'BALANCE_LIMIT','余额超出允许范围');profile.coins+=reward;}
   run('UPDATE knowledge_attempts SET status=?,option_id=?,answered_at=?,reward_coins=?,reward_day=? WHERE id=?',status,input.optionId,time,reward,reward?day:null,row.id);
   const changed=onAnswer?.(profile,context,row,status,time);
   if(reward||changed)persist(profile);
   correct=status==='correct';result=resultFor(one('SELECT * FROM knowledge_attempts WHERE id=?',row.id));
  }
  const receipt={id:randomUUID(),requestId:input.requestId,questionId:row.id,answeredAt:time,result:{...result}},detail={result,receipt};
  run('INSERT INTO knowledge_receipts VALUES(?,?,?,?,?,?,?)',receipt.id,profile.account,input.requestId,row.id,input.hash,JSON.stringify(detail),time);
  if(correct){
   const name=typeof profile.name==='string'&&profile.name.trim()?profile.name.trim().slice(0,40):profile.account;
   run('UPDATE knowledge_rounds SET winner_account=?,winner_name=?,winner_answered_at=?,winner_attempt_id=? WHERE id=? AND winner_answered_at IS NULL',profile.account,name,time,row.id,round.id);
  }
  return response(profile,time,one('SELECT * FROM knowledge_attempts WHERE id=?',row.id),detail);
 });}
 return {knowledgeCatalog,getKnowledge,answerKnowledge};
}
