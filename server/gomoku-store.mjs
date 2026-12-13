import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {emptyBoard,gomokuLegalMoves,applyGomokuMove} from './gomoku-rules.mjs';

export const GOMOKU_AI_LEASE_MS=30000;
export const GOMOKU_REWARD_DELAY_MS=10000;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_REASONS=new Set(['timeout','unavailable','invalid_response','invalid_decision','rate_limited','budget_exceeded','cancelled','provider_error','disabled','reservation_expired']);
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const copy=value=>structuredClone(value);
function fields(body,keys){
 if(!body||typeof body!=='object'||Array.isArray(body)||![Object.prototype,null].includes(Object.getPrototypeOf(body))||Object.keys(body).length!==keys.length||Object.keys(body).some(key=>!keys.includes(key)))fail(400,'GOMOKU_FIELDS','请求包含无效字段');
}
function request(body,thinking=false){
 const shapes=thinking?{think:['action','gameId','revision']}:{start:['action','mode','human'],move:['action','gameId','revision','x','y'],undo:['action','gameId','revision'],resign:['action','gameId','revision'],abandon:['action','gameId','revision']};
 const keys=body&&Object.hasOwn(shapes,body.action)?shapes[body.action]:null;
 if(!keys)fail(400,'GOMOKU_ACTION','请选择有效的五子棋操作');fields(body,keys);
 if(body.action==='start'){
  if(!['ai','local'].includes(body.mode)||![1,2].includes(body.human))fail(400,'GOMOKU_START','请选择电脑或同屏模式以及黑白棋');
 }else{
  if(typeof body.gameId!=='string'||!UUID.test(body.gameId)||!Number.isSafeInteger(body.revision)||body.revision<0)fail(400,'GOMOKU_REQUEST','对局编号或版本无效');
  if(body.action==='move'&&(!Number.isInteger(body.x)||!Number.isInteger(body.y)||body.x<0||body.x>14||body.y<0||body.y>14))fail(400,'GOMOKU_MOVE','请选择棋盘内的空交叉点');
 }
 return body;
}

/* No await or provider access here. ROOT rechecks the original HTTP session
 * before reserve and after await. Private nonce + revision then gate commit.
 * The award callback is synchronous and shares the caller's SQLite transaction. */
export function createGomokuStore({db,one,run,transaction,now=Date.now,requireProfile,award}={}){
 if(!db||[one,run,transaction,now,requireProfile,award].some(fn=>typeof fn!=='function'))throw new TypeError('Gomoku requires SQLite, profile and synchronous award callbacks');
 db.exec('CREATE TABLE IF NOT EXISTS gomoku_games(id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,revision INTEGER NOT NULL CHECK(revision>=0),state TEXT NOT NULL CHECK(json_valid(state)),nonce TEXT,nonce_expires_at INTEGER,reward_coins INTEGER NOT NULL DEFAULT 0 CHECK(reward_coins>=0),settled_at INTEGER,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,CHECK((nonce IS NULL)=(nonce_expires_at IS NULL))) STRICT;CREATE INDEX IF NOT EXISTS gomoku_games_account ON gomoku_games(account,created_at);CREATE INDEX IF NOT EXISTS gomoku_games_awards ON gomoku_games(account,settled_at);');
 function clock(){const value=now();if(!Number.isSafeInteger(value)||value<0)throw new TypeError('Invalid Gomoku clock');return value;}
 function actor(account){
  if(typeof account!=='string'||!/^[1-9]\d{6}$/.test(account))fail(404,'ACCOUNT_NOT_FOUND','账号不存在');
  const profile=requireProfile(account);if(!profile||profile.account!==account)fail(404,'ACCOUNT_NOT_FOUND','账号不存在');return profile;
 }
 function latest(account){
  const row=one('SELECT rowid,* FROM gomoku_games WHERE account=? ORDER BY rowid DESC LIMIT 1',account);
  return row?{...row,data:JSON.parse(row.state)}:null;
 }
 function save(row,oldRevision=row.revision,oldNonce=row.nonce){
  const changed=run('UPDATE gomoku_games SET revision=?,state=?,nonce=?,nonce_expires_at=?,reward_coins=?,settled_at=?,updated_at=? WHERE id=? AND account=? AND revision=? AND nonce IS ?',row.revision,JSON.stringify(row.data),row.nonce,row.nonce_expires_at,row.reward_coins,row.settled_at,clock(),row.id,row.account,oldRevision,oldNonce);
  if(Number(changed.changes)!==1)fail(409,'GOMOKU_STALE','对局已经变化，请重新读取');
 }
 function clearNonce(row){row.nonce=null;row.nonce_expires_at=null;}
 function recover(row,time){
  if(row?.nonce&&row.nonce_expires_at<=time){const old=row.nonce;clearNonce(row);save(row,row.revision,old);}
  return row;
 }
 function snapshot(row,time=clock()){
  if(!row)return null;const s=row.data,terminal=s.status==='over',settled=row.settled_at!==null;
  const reward={coins:settled?row.reward_coins:terminal?s.expectedCoins:0,settled,pending:terminal&&!settled};
  if(reward.pending){reward.eligibleAt=s.startedAt+GOMOKU_REWARD_DELAY_MS;if(s.rewardCode)reward.code=s.rewardCode;}
  return {id:row.id,revision:row.revision,mode:s.mode,human:s.human,board:copy(s.board),history:copy(s.history),turn:s.turn,status:s.status,winner:s.winner,winCells:copy(s.winCells),startedAt:s.startedAt,thinking:!!row.nonce&&row.nonce_expires_at>time&&s.status==='playing',ai:copy(s.ai),reward};
 }
 function response(row,profile){return {gomoku:snapshot(row),...(profile?{profile}:{} )};}
 function current(account,body){
  const row=recover(latest(account),clock());
  if(!row||row.id!==body.gameId||row.revision!==body.revision)fail(409,'GOMOKU_STALE','对局已经变化，请重新读取');
  return row;
 }
 function markOver(row,winner,winCells=null){
  const s=row.data;s.status='over';s.winner=winner;s.winCells=winCells;
  s.expectedCoins=s.mode==='local'?3:winner===0?3:winner===s.human?10:1;delete s.rewardCode;clearNonce(row);
 }
 function abandon(row){
  const rev=row.revision,nonce=row.nonce;row.data.status='abandoned';row.data.winner=null;row.data.winCells=null;row.data.expectedCoins=0;delete row.data.rewardCode;
  clearNonce(row);row.revision++;save(row,rev,nonce);
 }
 function settle(row){
  if(row.data.status!=='over'||row.settled_at!==null||clock()<row.data.startedAt+GOMOKU_REWARD_DELAY_MS)return null;
  const coins=row.data.expectedCoins,rev=row.revision,nonce=row.nonce;let result;
  // Known cap errors retain a terminal pending match, but even a callback which
  // wrote its wallet/hook before throwing must leave no partial economic effect.
  db.exec('SAVEPOINT gomoku_award');
  try{
   result=award(row.account,{gameId:row.id,coins,score:coins,startedAt:row.data.startedAt});
   if(!result||typeof result.then==='function'||!result.profile||result.profile.account!==row.account||result.reward?.coins!==coins)throw new TypeError('Invalid synchronous Gomoku award result');
   db.exec('RELEASE gomoku_award');
  }catch(error){
   db.exec('ROLLBACK TO gomoku_award;RELEASE gomoku_award');
   const code=error instanceof ApiError?({DAILY_REWARD_LIMIT:'daily_limit',BALANCE_LIMIT:'balance_limit'})[error.code]:null;
   if(!code)throw error;
   if(row.data.rewardCode!==code){row.data.rewardCode=code;row.revision++;save(row,rev,nonce);}return null;
  }
  row.reward_coins=coins;row.settled_at=clock();delete row.data.rewardCode;row.revision++;save(row,rev,nonce);return result.profile;
 }
 function apply(row,x,y){
  const s=row.data,result=applyGomokuMove(s.board,x,y,s.turn);
  s.history.push({x,y,color:s.turn});s.board=result.board;s.turn=result.turn;
  if(result.winner!==null)markOver(row,result.winner,result.winCells);
 }
 function getGomoku(account){
  return transaction(()=>{actor(account);const row=recover(latest(account),clock());const profile=row?settle(row):null;return response(row,profile);});
 }
 function actGomoku(account,input){
  const body=request(input);
  return transaction(()=>{
   actor(account);
   if(body.action==='start'){
    const previous=latest(account);if(previous&&previous.settled_at===null&&previous.data.status!=='abandoned')abandon(previous);
    const time=clock(),id=randomUUID(),data={mode:body.mode,human:body.human,board:emptyBoard(),history:[],turn:1,status:'playing',winner:null,winCells:null,startedAt:time,ai:{source:'none'},expectedCoins:0};
    run('INSERT INTO gomoku_games(id,account,revision,state,nonce,nonce_expires_at,reward_coins,settled_at,created_at,updated_at) VALUES(?,?,0,?,NULL,NULL,0,NULL,?,?)',id,account,JSON.stringify(data),time,time);
    return response(latest(account));
   }
   const row=current(account,body),s=row.data;
   if(body.action==='abandon'){
    if(s.status!=='abandoned'&&row.settled_at===null)abandon(row);
    return response(row);
   }
   if(s.status!=='playing')fail(409,'GOMOKU_FINISHED','对局已经结束');
   const rev=row.revision,nonce=row.nonce;
   if(body.action==='move'){
    if(s.mode==='ai'&&s.turn!==s.human)fail(409,'GOMOKU_TURN','请等待电脑落子');
    if(s.board[body.y][body.x]!==0)fail(409,'GOMOKU_MOVE','这里已经有棋子');
    clearNonce(row);s.ai={source:'none'};apply(row,body.x,body.y);
   }else if(body.action==='undo'){
    let remove=1;
    if(!s.history.length)fail(409,'GOMOKU_UNDO','还没有可悔的棋');
    if(s.mode==='ai'&&s.turn===s.human){remove=2;if(s.history.length<2)fail(409,'GOMOKU_UNDO','电脑的开局不能单独悔棋');}
    clearNonce(row);
    while(remove--){const last=s.history.pop();s.board[last.y][last.x]=0;s.turn=last.color;}
    s.ai={source:'none'};
   }else{
    if(!s.history.length)fail(409,'GOMOKU_NOT_STARTED','请先实际落子再认输');
    markOver(row,s.mode==='ai'?3-s.human:3-s.turn);
   }
   row.revision++;save(row,rev,nonce);return response(row,settle(row));
  });
 }
 function reserveGomokuAi(account,input){
  const body=request(input,true);
  return transaction(()=>{
   actor(account);const row=current(account,body),s=row.data;
   if(s.status!=='playing')fail(409,'GOMOKU_FINISHED','对局已经结束');
   if(s.mode!=='ai'||s.turn===s.human)fail(409,'GOMOKU_TURN','当前不是电脑回合');
   if(row.nonce)fail(409,'GOMOKU_THINKING','电脑正在思考，请稍候');
   const oldNonce=row.nonce;row.nonce=randomUUID();row.nonce_expires_at=clock()+GOMOKU_AI_LEASE_MS;
   // Reservation does not change board revision: undo/abandon may use the
   // client's last confirmed revision while its think HTTP request is pending.
   save(row,row.revision,oldNonce);
   return {id:row.id,revision:row.revision,nonce:row.nonce,board:copy(s.board),color:s.turn,legalMoves:gomokuLegalMoves(s.board)};
  });
 }
 function reservationMatches(row,reservation,time){
  return !!row&&!!reservation&&row.id===reservation.id&&row.revision===reservation.revision&&row.nonce===reservation.nonce&&row.nonce!==null&&row.nonce_expires_at>time&&row.data.status==='playing'&&row.data.mode==='ai'&&row.data.turn!==row.data.human&&row.data.turn===reservation.color;
 }
 function completeGomokuAi(account,reservation,decision){
  return transaction(()=>{
   actor(account);const row=latest(account);
   if(!reservationMatches(row,reservation,clock()))fail(409,'GOMOKU_STALE','电脑回复已过期，请重新读取');
   if(!decision||!['model','fallback'].includes(decision.source)||!Number.isInteger(decision.x)||!Number.isInteger(decision.y)||decision.x<0||decision.y<0||decision.x>14||decision.y>14||row.data.board[decision.y][decision.x]!==0)fail(400,'GOMOKU_ILLEGAL_DECISION','电脑没有返回合法落点');
   const rev=row.revision,nonce=row.nonce;clearNonce(row);
   row.data.ai={source:decision.source,...(decision.reason?{reason:SAFE_REASONS.has(decision.reason)?decision.reason:'unavailable'}:{})};
   apply(row,decision.x,decision.y);row.revision++;save(row,rev,nonce);return response(row,settle(row));
  });
 }
 function cancelGomokuAi(account,reservation){
  return transaction(()=>{
   actor(account);const row=recover(latest(account),clock());
   if(reservationMatches(row,reservation,clock())){const nonce=row.nonce;clearNonce(row);save(row,row.revision,nonce);}
   return response(row);
  });
 }
 function getGomokuDailyReward(account,time=clock()){
  actor(account);if(!Number.isSafeInteger(time)||time<0)throw new TypeError('Invalid Gomoku day');
  const day=Math.floor(time/86400000)*86400000;
  return Number(one('SELECT COALESCE(SUM(reward_coins),0) AS total FROM gomoku_games WHERE account=? AND settled_at>=? AND settled_at<?',account,day,day+86400000).total);
 }
 return {getGomoku,actGomoku,reserveGomokuAi,completeGomokuAi,cancelGomokuAi,getGomokuDailyReward};
}
