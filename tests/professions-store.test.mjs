import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {resolve,join,sep} from 'node:path';
import {createProfessionStore} from '../server/profession-store.mjs';
import {professionCatalog} from '../server/profession-catalog.mjs';
import {defaultProfile} from '../server/store.mjs';
import {ApiError} from '../server/auth.mjs';

function fixture(t,{file=false}={}){
  let time=2000000000000,serial=2400000,rejectPersist=false;const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const directory=file?mkdtempSync(join(root,'professions-')):null,filename=directory?join(directory,'world.sqlite'):':memory:';let db,store;
  function open(){db=new DatabaseSync(filename);db.exec("PRAGMA foreign_keys=ON;CREATE TABLE IF NOT EXISTS users(account TEXT PRIMARY KEY,profile TEXT NOT NULL CHECK(json_valid(profile))) STRICT");
    const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args),requireProfile=account=>{const row=one('SELECT profile FROM users WHERE account=?',account);if(!row)throw new ApiError(404,'ACCOUNT_NOT_FOUND','账号不存在');return JSON.parse(row.profile);};
    store=createProfessionStore({db,one,run,now:()=>time,requireProfile,persist:profile=>{if(rejectPersist)throw Error('injected persist failure');if(!Number.isSafeInteger(profile.coins)||profile.coins<0||profile.coins>999999999)throw new ApiError(400,'BALANCE_LIMIT','余额超过上限');profile.revision=JSON.parse(one('SELECT profile FROM users WHERE account=?',profile.account).profile).revision+1;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(profile),profile.account);},transaction:fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(error){db.exec('ROLLBACK');throw error;}}});return store;
  }
  open();t.after(()=>{db.close();if(directory){const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});}});
  return {get db(){return db;},get store(){return store;},user(name='学习盒子'){const p=defaultProfile(String(++serial),name);db.prepare('INSERT INTO users VALUES(?,?)').run(p.account,JSON.stringify(p));return p.account;},advance:ms=>time+=ms,restart(){db.close();return open();},reject(value){rejectPersist=value;},profile(account){return JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(account).profile);},patch(account,patch){const p=this.profile(account);Object.assign(p,patch);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),account);},snapshot(){return JSON.stringify(['users','profession_progress','profession_settings','profession_sessions'].map(table=>[table,db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]));}};
}
function learn(x,account,courseId='chef-food'){const r=x.store.professionAction(account,{action:'start',courseId});x.advance(8000);return x.store.professionAction(account,{action:'finish',sessionId:r.session.id});}

test('profession catalog distinguishes sourced titles/materials from reconstructed timing, economics and identifiers',()=>{
  const c=professionCatalog();assert.deepEqual(c.professions.map(row=>row.name),['足球小将','妙手小厨师','游戏达人','白衣小天使']);assert.equal(c.courses.length,5);assert.equal(c.rules.reconstructed,true);assert.ok(c.courses.every(row=>row.source.courseIdRecovered===false&&row.reconstructed.economy&&row.lessons.length===5));assert.equal(c.courses.find(row=>row.id==='chef-food').materials[0].id,'71000030');assert.equal(c.professions.find(row=>row.id==='gamer').courses.length,0);
});

test('free learning enrolls without a debit, duplicate start resumes the same server session and early completion cannot advance progress',t=>{
  const x=fixture(t),a=x.user();const first=x.store.professionAction(a,{action:'start',courseId:'chef-food',continuous:true});assert.equal(first.profile.coins,3000);assert.equal(first.professions.active.lesson,0);assert.equal(first.professions.continuous,true);assert.match(first.session.id,/^[0-9a-f-]{36}$/);
  const snap=x.snapshot(),replay=x.store.professionAction(a,{action:'start',courseId:'chef-food'});assert.equal(replay.session.id,first.session.id);assert.equal(replay.replayed,true);assert.equal(x.snapshot(),snap);
  assert.throws(()=>x.store.professionAction(a,{action:'finish',sessionId:first.session.id}),{code:'LESSON_NOT_READY'});assert.equal(x.snapshot(),snap);x.advance(7999);assert.throws(()=>x.store.professionAction(a,{action:'finish',sessionId:first.session.id}),{code:'LESSON_NOT_READY'});x.advance(1);
  const done=x.store.professionAction(a,{action:'finish',sessionId:first.session.id});assert.equal(done.outcome.completed,1);assert.equal(done.outcome.rewards.coins,0);assert.equal(done.profile.coins,3000);assert.equal(done.professions.active,null);
});

test('five real lessons grant one course reward, preserve source material IDs, level up and unlock the next skill',t=>{
  const x=fixture(t),a=x.user(),b=x.user('其他盒子');let r;for(let lesson=0;lesson<5;lesson++){r=learn(x,a,'football-juggle');assert.equal(r.outcome.completed,lesson+1);assert.equal(r.outcome.courseCompleted,lesson===4);}
  assert.equal(r.profile.coins,3027);assert.deepEqual(r.profile.inventory.items,[['丝线','71000023',3],['布料','71000024',3]]);assert.equal(r.professions.careers[0].level,2);assert.equal(r.professions.careers[0].courses[1].unlocked,true);assert.equal(x.profile(b).coins,3000);
  const last=x.db.prepare("SELECT id FROM profession_sessions WHERE account=? ORDER BY rowid DESC LIMIT 1").get(a).id,snap=x.snapshot();const duplicate=x.store.professionAction(a,{action:'finish',sessionId:last});assert.equal(duplicate.replayed,true);assert.equal(duplicate.receiptId,r.receiptId);assert.equal(x.snapshot(),snap);
  assert.throws(()=>x.store.professionAction(a,{action:'start',courseId:'football-juggle'}),{code:'COURSE_COMPLETED'});assert.equal(x.snapshot(),snap);
});

test('stopping preserves completed lessons and resumes the unfinished part without an entry charge',t=>{
  const x=fixture(t),a=x.user();learn(x,a);const second=x.store.professionAction(a,{action:'start',courseId:'chef-food'});assert.equal(second.session.lesson,1);x.advance(4000);x.store.professionAction(a,{action:'stop',sessionId:second.session.id});
  const snap=x.snapshot();assert.equal(x.store.professionAction(a,{action:'stop',sessionId:second.session.id}).replayed,true);assert.equal(x.snapshot(),snap);assert.throws(()=>x.store.professionAction(a,{action:'finish',sessionId:second.session.id}),{code:'LEARNING_CANCELLED'});
  const resume=x.store.professionAction(a,{action:'start',courseId:'chef-food'});assert.equal(resume.session.lesson,1);assert.equal(resume.profile.coins,3000);assert.notEqual(resume.session.id,second.session.id);assert.equal(resume.session.readyAt-resume.session.startedAt,8000);
});

test('only one lesson is active, unknown courses and prerequisites stay locked, and clients cannot forge owner/rewards/time',t=>{
  const x=fixture(t),a=x.user();let snap=x.snapshot();assert.throws(()=>x.store.professionAction(a,{action:'start',courseId:'football-stop'}),{code:'COURSE_LOCKED'});assert.equal(x.snapshot(),snap);assert.throws(()=>x.store.professionAction(a,{action:'start',courseId:'gamer-fake'}),{code:'COURSE_NOT_FOUND'});
  x.store.professionAction(a,{action:'start',courseId:'chef-food'});snap=x.snapshot();assert.throws(()=>x.store.professionAction(a,{action:'start',courseId:'football-juggle'}),{code:'LEARNING_BUSY'});assert.equal(x.snapshot(),snap);
  for(const body of [{action:'start',courseId:'chef-food',owner:a},{action:'finish',sessionId:'bad',coins:27},{action:'finish',sessionId:'bad',readyAt:0},{action:'continuous',enabled:1},{action:'start',courseId:'chef-food',continuous:'yes'}]){snap=x.snapshot();assert.throws(()=>x.store.professionAction(a,body));assert.equal(x.snapshot(),snap);}
  x.store.professionAction(a,{action:'continuous',enabled:true});assert.equal(x.store.getProfessions(a).professions.continuous,true);x.store.professionAction(a,{action:'continuous',enabled:false});assert.equal(x.store.getProfessions(a).professions.continuous,false);
});

test('another account cannot finish or stop a learning session and cannot read another owner through actions',t=>{
  const x=fixture(t),a=x.user(),b=x.user('别的账号'),r=x.store.professionAction(a,{action:'start',courseId:'chef-food'});x.advance(8000);for(const action of ['finish','stop']){const snap=x.snapshot();assert.throws(()=>x.store.professionAction(b,{action,sessionId:r.session.id}),{code:'LEARNING_NOT_FOUND'});assert.equal(x.snapshot(),snap);}assert.equal(x.store.getProfessions(b).professions.active,null);
});

test('full reward inventory and balance limits roll back every progress/session change',t=>{
  const x=fixture(t),a=x.user();let snap;for(let i=0;i<4;i++)learn(x,a);
  const session=x.store.professionAction(a,{action:'start',courseId:'chef-food'}).session;x.advance(8000);const p=x.profile(a);p.inventory.items=Array.from({length:500},()=>['真实库存测试','fixture',3]);x.patch(a,{inventory:p.inventory});snap=x.snapshot();assert.throws(()=>x.store.professionAction(a,{action:'finish',sessionId:session.id}),{code:'PROFESSION_INVENTORY_FULL'});assert.equal(x.snapshot(),snap);assert.equal(x.store.getProfessions(a).professions.active.id,session.id);
  p.inventory.items=[];x.patch(a,{inventory:p.inventory,coins:999999999});snap=x.snapshot();assert.throws(()=>x.store.professionAction(a,{action:'finish',sessionId:session.id}),{code:'BALANCE_LIMIT'});assert.equal(x.snapshot(),snap);x.patch(a,{coins:3000});const done=x.store.professionAction(a,{action:'finish',sessionId:session.id});assert.equal(done.profile.coins,3027);assert.deepEqual(done.profile.inventory.items,[['面团','71000030',3]]);
});

test('course state, minimum time, continuous setting and one-time receipt survive an actual SQLite reopen',t=>{
  const x=fixture(t,{file:true}),a=x.user();for(let i=0;i<4;i++)learn(x,a);x.store.professionAction(a,{action:'continuous',enabled:true});const session=x.store.professionAction(a,{action:'start',courseId:'chef-food'}).session;x.restart();assert.equal(x.store.getProfessions(a).professions.active.id,session.id);assert.equal(x.store.getProfessions(a).professions.continuous,true);assert.throws(()=>x.store.professionAction(a,{action:'finish',sessionId:session.id}),{code:'LESSON_NOT_READY'});x.advance(8000);const final=x.store.professionAction(a,{action:'finish',sessionId:session.id});x.restart();assert.equal(x.store.getProfessions(a).professions.careers[1].level,2);assert.equal(x.profile(a).coins,3027);assert.equal(x.store.professionAction(a,{action:'finish',sessionId:session.id}).receiptId,final.receiptId);assert.equal(x.profile(a).inventory.items.length,1);
});

test('a failed profile persist atomically rolls back enrollment and the final reward receipt',t=>{
  const x=fixture(t),a=x.user();x.reject(true);let snap=x.snapshot();assert.throws(()=>x.store.professionAction(a,{action:'start',courseId:'chef-food'}),/injected persist/);assert.equal(x.snapshot(),snap);x.reject(false);for(let i=0;i<4;i++)learn(x,a);const session=x.store.professionAction(a,{action:'start',courseId:'chef-food'}).session;x.advance(8000);x.reject(true);snap=x.snapshot();assert.throws(()=>x.store.professionAction(a,{action:'finish',sessionId:session.id}),/injected persist/);assert.equal(x.snapshot(),snap);x.reject(false);assert.equal(x.store.professionAction(a,{action:'finish',sessionId:session.id}).outcome.courseCompleted,true);
});

test('zero balance users can enroll and complete free learning without receiving early or duplicate rewards',t=>{
  const x=fixture(t),a=x.user();x.patch(a,{coins:0});const catalog=professionCatalog();assert.ok(catalog.courses.every(row=>row.entryCost===0));assert.equal(catalog.rules.entryFeeOncePerCourse,false);assert.equal(catalog.rules.freeLearning,true);assert.equal(catalog.rules.replayGrantsReward,false);
  const before=x.store.getProfessions(a).professions.careers[1].courses[0];assert.equal(before.enrolled,false);assert.equal(before.paid,false);
  const first=x.store.professionAction(a,{action:'start',courseId:'chef-food'});assert.equal(first.profile.coins,0);assert.equal(first.professions.careers[1].courses[0].enrolled,true);assert.equal(first.professions.careers[1].courses[0].paid,false);x.advance(8000);x.store.professionAction(a,{action:'finish',sessionId:first.session.id});
  for(let i=0;i<3;i++)assert.equal(learn(x,a).profile.coins,0);const last=learn(x,a);assert.equal(last.profile.coins,27);const snapshot=x.snapshot();assert.equal(x.store.professionAction(a,{action:'finish',sessionId:last.professions.active?.id||x.db.prepare('SELECT id FROM profession_sessions WHERE account=? ORDER BY rowid DESC LIMIT 1').get(a).id}).replayed,true);assert.equal(x.snapshot(),snapshot);
});

test('existing paid enrollment and an in-flight lesson migrate without a refund reset or changed deadline',t=>{
  const x=fixture(t,{file:true}),a=x.user(),paidAt=1999999990000,startAt=2000000000000,readyAt=startAt+8000;x.patch(a,{coins:2982});
  x.db.prepare('INSERT INTO profession_progress VALUES(?,?,2,?,NULL)').run(a,'chef-food',paidAt);x.db.prepare("INSERT INTO profession_sessions VALUES(?,?,?,?,?,?,'learning',NULL,NULL,NULL)").run('legacy-learning-1',a,'chef-food',2,startAt,readyAt);
  const before=x.snapshot();x.restart();assert.equal(x.snapshot(),before);const state=x.store.getProfessions(a);assert.equal(state.profile.coins,2982);assert.equal(state.professions.active.readyAt,readyAt);assert.equal(state.professions.careers[1].courses[0].completed,2);assert.equal(state.professions.careers[1].courses[0].enrolled,true);assert.equal(state.professions.careers[1].courses[0].paid,false);
  assert.equal(x.store.professionAction(a,{action:'start',courseId:'chef-food'}).profile.coins,2982);assert.equal(x.snapshot(),before);x.advance(8000);assert.equal(x.store.professionAction(a,{action:'finish',sessionId:'legacy-learning-1'}).outcome.completed,3);assert.equal(learn(x,a).profile.coins,2982);assert.equal(learn(x,a).profile.coins,3009);assert.equal(x.db.prepare('SELECT paid_at FROM profession_progress WHERE account=?').get(a).paid_at,paidAt);
});

test('previously settled course wallets receipts and materials stay unchanged and are never backfilled again',t=>{
  const x=fixture(t,{file:true}),a=x.user(),paidAt=1999999900000,finishedAt=1999999999999,receipt='legacy-course-receipt';x.patch(a,{coins:3009,inventory:{...x.profile(a).inventory,items:[['面团','71000030',3]]}});
  const outcome={courseId:'chef-food',lesson:4,completed:5,courseCompleted:true,rewards:{coins:27,items:[{id:'71000030',name:'面团',quantity:1}]},receiptId:receipt};
  x.db.prepare('INSERT INTO profession_progress VALUES(?,?,5,?,?)').run(a,'chef-food',paidAt,finishedAt);x.db.prepare("INSERT INTO profession_sessions VALUES(?,?,?,?,?,?,'completed',?,?,?)").run('legacy-finished-1',a,'chef-food',4,finishedAt-8000,finishedAt,finishedAt,receipt,JSON.stringify(outcome));
  const before=x.snapshot();x.restart();assert.equal(x.snapshot(),before);assert.equal(x.store.getProfessions(a).profile.coins,3009);assert.throws(()=>x.store.professionAction(a,{action:'start',courseId:'chef-food'}),{code:'COURSE_COMPLETED'});
  const replay=x.store.professionAction(a,{action:'finish',sessionId:'legacy-finished-1'});assert.equal(replay.replayed,true);assert.deepEqual(replay.outcome,outcome);assert.equal(replay.profile.coins,3009);assert.equal(replay.profile.inventory.items.length,1);assert.equal(x.snapshot(),before);
});
