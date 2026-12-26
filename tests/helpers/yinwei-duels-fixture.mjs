import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,basename} from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createStore} from '../../server/store.mjs';
import {createApi} from '../../server/api.mjs';
import {fixtureChallenge} from './fixture-challenge.mjs';
import {ApiError,hashPassword,hashToken,readSessionToken} from '../../server/auth.mjs';
import {createYinweiDuelsStore} from '../../server/yinwei-duels-store.mjs';

// Test-only HTTP adapter. It is deliberately not exported by the live server.
// Presence is a server-controlled registry, never an HTTP body or query field.
let passwordHash;
export async function duelFixture(t,{http=false}={}){
 const directory=mkdtempSync(join(tmpdir(),'box-yinwei-duels-')),filename=join(directory,'world.sqlite');
 let time=2000000000000,accountNo=8650000,nonce=0,hookFailure=null;
 const presence=new Map(),banned=new Set(),extraConnections=[];
 let world=createStore({filename,now:()=>time,accountNumber:()=>String(++accountNo)}),db,duels;
 function attach(database){
  database.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS duel_test_hook_receipts(receipt_id TEXT PRIMARY KEY,account TEXT NOT NULL,opponent TEXT NOT NULL,event TEXT NOT NULL CHECK(json_valid(event))) STRICT;');
  const one=(sql,...args)=>database.prepare(sql).get(...args),run=(sql,...args)=>database.prepare(sql).run(...args);
  const transaction=fn=>{database.exec('BEGIN IMMEDIATE');try{const result=fn();database.exec('COMMIT');return result;}catch(error){database.exec('ROLLBACK');throw error;}};
  const module=createYinweiDuelsStore({db:database,one,run,transaction,requireProfile:account=>{const row=one('SELECT profile FROM users WHERE account=?',account);if(!row)throw new ApiError(404,'ACCOUNT_NOT_FOUND','账号不存在');return JSON.parse(row.profile);},
   getPresence:account=>{const live=presence.get(account);if(!live)return {online:false};const session=one('SELECT account FROM sessions WHERE token_hash=? AND account=? AND expires_at>?',live.sessionId,account,time);return {...live,online:!!session,authenticated:!!session};},
   areFriends:(a,b)=>{const [low,high]=a<b?[a,b]:[b,a];return !!one('SELECT 1 FROM friendships WHERE account_low=? AND account_high=?',low,high)&&!one('SELECT 1 FROM social_blocks WHERE (actor=? AND target=?) OR (actor=? AND target=?)',a,b,b,a);},
   isAccountAllowed:account=>!banned.has(account),
   onFriendChallenge:(account,event)=>{run('INSERT INTO duel_test_hook_receipts VALUES(?,?,?,?)',event.receiptId,account,event.opponentAccount,JSON.stringify(event));if(hookFailure?.(account,event))throw new Error('isolated-hook-failure');},now:()=>time});
  return {database,module};
 }
 const open=()=>{db=new DatabaseSync(filename,{timeout:5000});duels=attach(db).module;};open();
 passwordHash??=await hashPassword('isolated-duel-fixture-12345');
 function connect(account,cookie){const token=readSessionToken(cookie||'');assert.ok(token);const profile=world.getProfile(account);presence.set(account,{online:true,authenticated:true,sessionId:hashToken(token),server:profile.server,scene:profile.scene});}
 function user(name='对战盒子'){const account=world.createUser({name,passwordHash}).account;world.savePosition(account,{scene:'meditationRoom',server:1});const cookie='box_session='+world.createSession(account).token;connect(account,cookie);return {account,cookie};}
 const friends=(a,b)=>{const request=world.requestFriend(a,b).request;world.respondFriend(b,request.id,'accept');};
 const id=()=>`duel-test-${++nonce}`;
 const action=(account,body)=>duels.yinweiDuelAction(account,{requestId:id(),...body});
 function start(a,b){const invited=action(a,{action:'invite',target:b}).duel;const accepted=action(b,{action:'accept',duelId:invited.id}).duel;time=accepted.startsAt;return invited.id;}
 function input(account,duelId,value={}){const state=duels.getYinweiDuels(account).yinweiDuels.current;assert.equal(state?.id,duelId);const sequence=state.fighters.find(f=>f.account===account).lastInputSequence+1;return action(account,{action:'input',duelId,sequence,input:{horizontal:0,jump:false,attack:false,skill:null,...value}});}
 function approach(a,b,duelId){for(let i=0;i<40;i++){input(a,duelId,{horizontal:1});input(b,duelId,{horizontal:-1});time+=100;const d=duels.getYinweiDuels(a).yinweiDuels.current;if(d.fighters[1].x-d.fighters[0].x<=44.01)return d;}throw new Error('approach failed');}
 function knockout(a,b,duelId,{both=false}={}){approach(a,b,duelId);for(let i=0;i<60;i++){input(a,duelId,{attack:true});input(b,duelId,{attack:both});time+=100;const result=duels.getYinweiDuels(a);if(!result.yinweiDuels.current)return result.yinweiDuels.history.find(d=>d.id===duelId);}throw new Error('KO failed');}
 let server,origin;
 const reply=(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(body));};
 async function adapter(req,res){
  const url=new URL(req.url,origin),routes={'/api/yinwei/duels':['GET'],'/api/yinwei/duels/action':['POST'],'/api/yinwei/duels/catalog':['GET']},allowed=routes[url.pathname];
  if(!allowed)return false;
  try{
   if(url.search)throw new ApiError(400,'DUEL_QUERY','对战查询不能指定账号');
   if(!allowed.includes(req.method))throw new ApiError(405,'METHOD_NOT_ALLOWED','请求方式不支持');
   const session=world.resolveSession(req.headers.cookie);if(!session)throw new ApiError(401,'AUTH_REQUIRED','请登录');
   if(req.method==='POST'){
    if(req.headers.origin!==origin||req.headers['sec-fetch-site']==='cross-site')throw new ApiError(403,'ORIGIN_REJECTED','请求来源无效');
    if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw new ApiError(415,'JSON_REQUIRED','请使用JSON');
    let bytes=0,parts=[];for await(const part of req){bytes+=part.length;if(bytes>4096)throw new ApiError(413,'BODY_TOO_LARGE','提交过大');parts.push(part);}
    let body;try{body=JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{throw new ApiError(400,'INVALID_JSON','无效JSON');}
    reply(res,200,duels.yinweiDuelAction(session.account,body));
   }else reply(res,200,url.pathname.endsWith('/catalog')?duels.yinweiDuelCatalog():duels.getYinweiDuels(session.account));
  }catch(error){reply(res,error.status||500,{code:error.code||'INTERNAL',message:error.message});}return true;
 }
 const challenge=fixtureChallenge();
 if(http){const api=createApi({captchaVerifier:challenge,store:world,rateLimits:false,now:()=>time});server=createServer((req,res)=>adapter(req,res).then(done=>done||api(req,res)).then(done=>{if(!done){res.writeHead(404);res.end();}}));server.listen(0,'127.0.0.1');await once(server,'listening');origin='http://127.0.0.1:'+server.address().port;}
 const request=async(path,{method='GET',body,cookie,headers={}}={})=>{const response=await fetch(origin+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(method!=='GET'?{Origin:origin,'Content-Type':'application/json'}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});return {status:response.status,cookie:response.headers.get('set-cookie')?.split(';')[0],data:await response.json()};};
 let closed=false;
 async function close(){
  if(closed)return;
  closed=true;
  if(server){server.closeAllConnections();await new Promise(done=>server.close(done));}
  for(const c of extraConnections)if(c.isOpen)c.close();
  if(db.isOpen)db.close();
  world.close();
  const target=resolve(directory);
  assert.equal(dirname(target),resolve(tmpdir()));assert.ok(basename(target).startsWith('box-yinwei-duels-'));
  rmSync(target,{recursive:true,force:true});
 }
 t.after(close);
 return {[Symbol.asyncDispose]:close,get world(){return world;},get db(){return db;},get duels(){return duels;},origin,request,captcha:()=>challenge.issue(time),user,friends,connect,id,action,start,input,approach,knockout,presence,banned,now:()=>time,advance:ms=>time+=ms,
  scene(account,scene='meditationRoom',server=1){world.savePosition(account,{scene,server});const p=presence.get(account);if(p)presence.set(account,{...p,scene,server});},
  disconnect(account){presence.delete(account);return duels.yinweiDuelPresenceChanged(account);},
  hookFailure(fn){hookFailure=fn;},
  count(table){assert.ok(['yinwei_duels','yinwei_duel_actions','yinwei_duel_completions','yinwei_duel_locks','duel_test_hook_receipts'].includes(table));return db.prepare('SELECT COUNT(*) AS n FROM '+table).get().n;},
  reopen(){db.close();world.close();world=createStore({filename,now:()=>time,accountNumber:()=>String(++accountNo)});open();},
  openSecond(){const c=new DatabaseSync(filename,{timeout:5000});extraConnections.push(c);return attach(c).module;}};
}
