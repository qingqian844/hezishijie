import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,dirname,basename} from 'node:path';
import {tmpdir} from 'node:os';
import {ApiError} from '../server/auth.mjs';
import {createGomokuStore} from '../server/gomoku-store.mjs';

const A='8765432',B='8765433';
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'box-gomoku-')),filename=join(dir,'unit.sqlite');
 let time=2000000000000,awardMode='ok',attempts=0;const handles=[];
 function open(){
  const db=new DatabaseSync(filename,{timeout:5000});handles.push(db);
  db.exec('PRAGMA foreign_keys=ON;CREATE TABLE IF NOT EXISTS users(account TEXT PRIMARY KEY,coins INTEGER NOT NULL) STRICT;');
  for(const a of [A,B])db.prepare('INSERT OR IGNORE INTO users VALUES(?,3000)').run(a);
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const out=fn();db.exec('COMMIT');return out;}catch(error){db.exec('ROLLBACK');throw error;}};
  const requireProfile=a=>{const p=one('SELECT * FROM users WHERE account=?',a);if(!p)throw new ApiError(404,'ACCOUNT_NOT_FOUND','no user');return {...p};};
  const award=(a,{coins})=>{
   attempts++;run('UPDATE users SET coins=coins+? WHERE account=?',coins,a);
   if(awardMode==='daily')throw new ApiError(429,'DAILY_REWARD_LIMIT','daily limit');
   if(awardMode==='balance')throw new ApiError(400,'BALANCE_LIMIT','balance limit');
   if(awardMode==='unexpected')throw Error('unexpected award failure');
   return {profile:requireProfile(a),reward:{coins}};
  };
  return {db,store:createGomokuStore({db,one,run,transaction,now:()=>time,requireProfile,award}),profile:requireProfile};
 }
 let current=open();
 t.after(()=>{for(const db of handles)if(db.isOpen)db.close();const target=resolve(dir);assert.equal(dirname(target),resolve(tmpdir()));assert.ok(basename(target).startsWith('box-gomoku-'));rmSync(target,{recursive:true,force:true});});
 return {get s(){return current.store;},get db(){return current.db;},get attempts(){return attempts;},profile:a=>current.profile(a),advance:n=>time+=n,now:()=>time,mode:v=>awardMode=v,fork:open,reopen(){current.db.close();current=open();}};
}
const fail=(fn,code)=>assert.throws(fn,error=>error.code===code);
const start=(f,mode='ai',human=1,a=A)=>f.s.actGomoku(a,{action:'start',mode,human}).gomoku;
const action=(f,g,name,extra={},a=A)=>f.s.actGomoku(a,{action:name,gameId:g.id,revision:g.revision,...extra}).gomoku;
const reserve=(f,g,a=A)=>f.s.reserveGomokuAi(a,{action:'think',gameId:g.id,revision:g.revision});
const complete=(f,r,x,y,source='model',a=A)=>f.s.completeGomokuAi(a,r,{x,y,source}).gomoku;
function localWin(f){let g=start(f,'local');for(const [x,y] of [[0,0],[0,1],[1,0],[1,1],[2,0],[2,1],[3,0],[3,1],[4,0]])g=action(f,g,'move',{x,y});return g;}

test('start/get resume own authoritative game, strict fields and account isolation',t=>{
 const f=fixture(t);assert.equal(f.s.getGomoku(A).gomoku,null);
 let g=start(f);assert.equal(g.board.length,15);assert.equal(g.turn,1);assert.equal(g.revision,0);
 assert.deepEqual(f.s.getGomoku(A).gomoku,g);assert.equal(f.s.getGomoku(B).gomoku,null);
 fail(()=>f.s.actGomoku(A,{action:'start',mode:'ai',human:1,winner:1}),'GOMOKU_FIELDS');
 fail(()=>f.s.actGomoku(A,{action:'start',mode:'room',human:1}),'GOMOKU_START');
 fail(()=>action(f,g,'move',{x:0,y:0,board:[]}), 'GOMOKU_FIELDS');
 fail(()=>action(f,g,'move',{x:0,y:0},B),'GOMOKU_STALE');
 g=action(f,g,'move',{x:0,y:0});assert.equal(g.board[0][0],1);assert.equal(g.turn,2);
 fail(()=>action(f,g,'move',{x:1,y:0}),'GOMOKU_TURN');
 assert.equal(f.attempts,0);
});
test('AI reserve keeps public revision; duplicate, illegal decision and stale revision cannot mutate board',t=>{
 const f=fixture(t);let g=start(f);g=action(f,g,'move',{x:7,y:7});const r=reserve(f,g);
 assert.equal(r.revision,g.revision);assert.equal(r.color,2);assert.equal(r.legalMoves.length,224);assert.equal(r.board[7][7],1);
 const during=f.s.getGomoku(A).gomoku;assert.equal(during.thinking,true);assert.equal(during.revision,g.revision);
 assert.equal('nonce' in during,false);fail(()=>reserve(f,g),'GOMOKU_THINKING');
 fail(()=>complete(f,r,7,7),'GOMOKU_ILLEGAL_DECISION');
 assert.equal(f.s.getGomoku(A).gomoku.history.length,1);
 const next=complete(f,r,8,7);assert.equal(next.ai.source,'model');assert.equal(next.revision,g.revision+1);assert.equal(next.turn,1);
 fail(()=>complete(f,r,9,7),'GOMOKU_STALE');fail(()=>action(f,g,'move',{x:9,y:7}),'GOMOKU_STALE');
});
test('undo during AI think invalidates late decision and allows user retry from prior board',t=>{
 const f=fixture(t);let g=start(f);g=action(f,g,'move',{x:7,y:7});const r=reserve(f,g);
 g=action(f,g,'undo');assert.equal(g.history.length,0);assert.equal(g.turn,1);assert.equal(g.thinking,false);
 fail(()=>complete(f,r,8,7),'GOMOKU_STALE');
 g=action(f,g,'move',{x:6,y:6});g=complete(f,reserve(f,g),7,7);
 g=action(f,g,'undo');assert.equal(g.history.length,0);assert.equal(g.turn,1);
});
test('white seat opening and both same-screen colors use server turns; no undo or resign preview award',t=>{
 const f=fixture(t);let g=start(f,'ai',2);
 fail(()=>action(f,g,'move',{x:0,y:0}),'GOMOKU_TURN');
 fail(()=>action(f,g,'resign'),'GOMOKU_NOT_STARTED');
 g=complete(f,reserve(f,g),7,7);assert.equal(g.turn,2);
 fail(()=>action(f,g,'undo'),'GOMOKU_UNDO');
 g=action(f,g,'move',{x:6,y:6});const r=reserve(f,g);g=action(f,g,'undo');
 assert.equal(g.history.length,1);assert.equal(g.turn,2);fail(()=>complete(f,r,8,7),'GOMOKU_STALE');
 let local=start(f,'local');local=action(f,local,'move',{x:0,y:0});local=action(f,local,'move',{x:1,y:0});
 assert.deepEqual(local.history.map(p=>p.color),[1,2]);assert.equal(f.attempts,0);
});
test('new game, abandon, cancellation and tampered reservation all reject old AI responses',t=>{
 const f=fixture(t);let g=start(f,'ai',2),r=reserve(f,g);const newer=start(f,'ai',1);
 fail(()=>complete(f,r,7,7),'GOMOKU_STALE');assert.equal(f.s.getGomoku(A).gomoku.id,newer.id);
 g=action(f,newer,'move',{x:0,y:0});r=reserve(f,g);f.s.cancelGomokuAi(A,r);
 assert.equal(f.s.getGomoku(A).gomoku.thinking,false);fail(()=>complete(f,r,7,7),'GOMOKU_STALE');
 r=reserve(f,g);fail(()=>complete(f,{...r,nonce:'forged'},7,7),'GOMOKU_STALE');
 g=action(f,g,'abandon');assert.equal(g.status,'abandoned');fail(()=>complete(f,r,7,7),'GOMOKU_STALE');
 assert.equal(f.attempts,0);
});
test('real SQLite reopen and concurrent handles preserve lease, CAS and timeout retry',t=>{
 const f=fixture(t);let g=start(f,'ai',2),r=reserve(f,g);f.reopen();
 assert.equal(f.s.getGomoku(A).gomoku.thinking,true);const other=f.fork();
 fail(()=>other.store.reserveGomokuAi(A,{action:'think',gameId:g.id,revision:g.revision}),'GOMOKU_THINKING');
 f.advance(30001);assert.equal(f.s.getGomoku(A).gomoku.thinking,false);
 const fresh=reserve(f,f.s.getGomoku(A).gomoku);assert.notEqual(fresh.nonce,r.nonce);
 fail(()=>complete(f,r,7,7),'GOMOKU_STALE');const result=other.store.completeGomokuAi(A,fresh,{x:7,y:7,source:'fallback',reason:'timeout'});
 assert.equal(result.gomoku.ai.source,'fallback');assert.equal(result.gomoku.ai.reason,'timeout');
 fail(()=>complete(f,fresh,8,7),'GOMOKU_STALE');
});
test('terminal before ten seconds is durable pending, GET settles once and daily total survives reopen',t=>{
 const f=fixture(t);let g=localWin(f);assert.equal(g.status,'over');assert.equal(g.winner,1);assert.equal(g.winCells.length,5);
 assert.deepEqual(g.reward,{coins:3,settled:false,pending:true,eligibleAt:g.startedAt+10000});assert.equal(f.attempts,0);
 fail(()=>action(f,g,'undo'),'GOMOKU_FINISHED');f.advance(9999);assert.equal(f.s.getGomoku(A).gomoku.reward.pending,true);
 assert.equal(f.attempts,0);f.advance(1);g=f.s.getGomoku(A).gomoku;assert.equal(g.reward.settled,true);assert.equal(g.reward.coins,3);
 assert.equal(f.profile(A).coins,3003);assert.equal(f.s.getGomokuDailyReward(A,f.now()),3);
 f.reopen();f.s.getGomoku(A);f.s.getGomoku(A);assert.equal(f.attempts,1);assert.equal(f.profile(A).coins,3003);
});
test('known award cap rolls back callback writes but preserves pending; retry awards once',t=>{
 const f=fixture(t);let g=localWin(f);f.mode('daily');f.advance(10000);g=f.s.getGomoku(A).gomoku;
 assert.equal(g.status,'over');assert.equal(g.reward.pending,true);assert.equal(g.reward.code,'daily_limit');
 assert.equal(f.profile(A).coins,3000);assert.equal(f.s.getGomokuDailyReward(A,f.now()),0);
 f.mode('ok');g=f.s.getGomoku(A).gomoku;assert.equal(g.reward.settled,true);assert.equal(f.profile(A).coins,3003);
 f.s.getGomoku(A);assert.equal(f.attempts,2);
});
test('unexpected callback failure atomically rolls back terminal move and wallet',t=>{
 const f=fixture(t);let g=start(f,'local');
 for(const [x,y] of [[0,0],[0,1],[1,0],[1,1],[2,0],[2,1],[3,0],[3,1]])g=action(f,g,'move',{x,y});
 f.advance(10000);f.mode('unexpected');assert.throws(()=>action(f,g,'move',{x:4,y:0}),/unexpected/);
 assert.equal(f.profile(A).coins,3000);assert.equal(f.s.getGomoku(A).gomoku.history.length,8);
 f.mode('ok');g=action(f,g,'move',{x:4,y:0});assert.equal(g.reward.settled,true);assert.equal(f.profile(A).coins,3003);
});
test('restart or abandon a terminal pending game never grants an old preview award',t=>{
 const f=fixture(t);localWin(f);f.advance(10000);start(f);assert.equal(f.attempts,0);assert.equal(f.profile(A).coins,3000);
 let g=localWin(f);g=action(f,g,'abandon');f.advance(10000);f.s.getGomoku(A);assert.equal(f.attempts,0);assert.equal(g.reward.coins,0);
});
test('server computes AI win/loss/resign rewards without a client winner or score',t=>{
 const f=fixture(t);let g=start(f);f.advance(10000);
 for(let y=0;y<4;y++){g=action(f,g,'move',{x:0,y});g=complete(f,reserve(f,g),14,y);}
 g=action(f,g,'move',{x:0,y:4});assert.equal(g.winner,1);assert.equal(g.reward.coins,10);assert.equal(g.reward.settled,true);
 g=start(f);f.advance(10000);g=action(f,g,'move',{x:7,y:7});const r=reserve(f,g);
 g=action(f,g,'resign');assert.equal(g.winner,2);assert.equal(g.reward.coins,1);fail(()=>complete(f,r,8,7),'GOMOKU_STALE');
 assert.equal(f.profile(A).coins,3011);
});
test('225 legal same-screen moves draw and settle only the local fixed reward',t=>{
 const f=fixture(t);let g=start(f,'local');f.advance(10000);const sides=[[],[]];
 for(let y=0;y<15;y++)for(let x=0;x<15;x++)sides[(Math.floor(x/2)+y)%2].push({x,y});
 for(let n=0;n<225;n++){const point=sides[n%2].shift();assert.ok(point);g=action(f,g,'move',point);}
 assert.equal(g.winner,0);assert.equal(g.history.length,225);assert.equal(g.reward.coins,3);assert.equal(f.attempts,1);
});
test('actual computer five-in-row is a one-coin human loss; forged client outcome is rejected',t=>{
 const f=fixture(t);let g=start(f);f.advance(10000);
 for(let y=0;y<5;y++){g=action(f,g,'move',{x:y*2,y:0});g=complete(f,reserve(f,g),14,y);}
 assert.equal(g.status,'over');assert.equal(g.winner,2);assert.equal(g.reward.coins,1);assert.equal(g.reward.settled,true);
 fail(()=>action(f,g,'resign',{winner:1,score:10}),'GOMOKU_FIELDS');
 assert.equal(f.profile(A).coins,3001);assert.equal(f.attempts,1);
});
test('reservation and returned snapshots are detached; no foreign-account or raw-reason authority',t=>{
 const f=fixture(t);let g=start(f,'ai',2);const r=reserve(f,g);
 r.board[0][0]=2;r.legalMoves.length=0;
 fail(()=>complete(f,r,7,7,'model',B),'GOMOKU_STALE');
 fail(()=>complete(f,{...r,color:2},7,7),'GOMOKU_STALE');
 g=f.s.completeGomokuAi(A,r,{x:7,y:7,source:'fallback',reason:'unsafe raw provider diagnostic'}).gomoku;
 assert.equal(g.ai.reason,'unavailable');assert.equal(g.board[0][0],0);
 g.board[7][7]=0;g.history.length=0;const saved=f.s.getGomoku(A).gomoku;
 assert.equal(saved.board[7][7],1);assert.equal(saved.history.length,1);
 assert.equal(JSON.stringify(saved).includes('unsafe raw'),false);
});
test('balance cap preserves pending with callback rollback; award day follows settlement UTC day',t=>{
 const f=fixture(t);localWin(f);f.advance(10000);f.mode('balance');
 let g=f.s.getGomoku(A).gomoku;assert.equal(g.reward.code,'balance_limit');assert.equal(f.profile(A).coins,3000);
 f.mode('ok');f.advance(86400000);g=f.s.getGomoku(A).gomoku;
 assert.equal(g.reward.settled,true);assert.equal(f.s.getGomokuDailyReward(A,f.now()),3);
 assert.equal(f.s.getGomokuDailyReward(A,f.now()-86400000),0);assert.equal(f.profile(A).coins,3003);
});
test('newest insertion remains current across backwards wall clock and idle GET never awards',t=>{
 const f=fixture(t);const old=start(f);f.advance(-500);const fresh=start(f,'local');
 assert.notEqual(old.id,fresh.id);assert.equal(f.s.getGomoku(A).gomoku.id,fresh.id);
 f.advance(86400000);assert.equal(f.s.getGomoku(A).gomoku.status,'playing');assert.equal(f.attempts,0);
});
