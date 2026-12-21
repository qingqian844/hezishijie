import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {resolve,join,sep} from 'node:path';
import {createProfessionStore} from '../server/profession-store.mjs';
import {professionCatalog} from '../server/profession-catalog.mjs';
import {defaultProfile} from '../server/store.mjs';
import {ApiError} from '../server/auth.mjs';

function fixture(t,{file=false,isItemReserved,hasLegacyGift}={}){
  let time=2000000000000,serial=2400000,rejectPersist=false;const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const directory=file?mkdtempSync(join(root,'professions-')):null,filename=directory?join(directory,'world.sqlite'):':memory:';let db,store;
  function open(){db=new DatabaseSync(filename);db.exec("PRAGMA foreign_keys=ON;CREATE TABLE IF NOT EXISTS users(account TEXT PRIMARY KEY,profile TEXT NOT NULL CHECK(json_valid(profile))) STRICT");
    const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args),requireProfile=account=>{const row=one('SELECT profile FROM users WHERE account=?',account);if(!row)throw new ApiError(404,'ACCOUNT_NOT_FOUND','账号不存在');return JSON.parse(row.profile);};
    store=createProfessionStore({db,one,run,now:()=>time,requireProfile,isItemReserved,hasLegacyGift,persist:profile=>{if(rejectPersist)throw Error('injected persist failure');if(!Number.isSafeInteger(profile.coins)||profile.coins<0||profile.coins>999999999)throw new ApiError(400,'BALANCE_LIMIT','余额超过上限');profile.revision=JSON.parse(one('SELECT profile FROM users WHERE account=?',profile.account).profile).revision+1;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(profile),profile.account);},transaction:fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(error){db.exec('ROLLBACK');throw error;}}});return store;
  }
  open();t.after(()=>{db.close();if(directory){const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});}});
  return {get db(){return db;},get store(){return store;},user(name='学习盒子'){const p=defaultProfile(String(++serial),name);db.prepare('INSERT INTO users VALUES(?,?)').run(p.account,JSON.stringify(p));return p.account;},advance:ms=>time+=ms,restart(){db.close();return open();},reject(value){rejectPersist=value;},profile(account){return JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(account).profile);},patch(account,patch){const p=this.profile(account);Object.assign(p,patch);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),account);},snapshot(){return JSON.stringify(['users','profession_progress','profession_settings','profession_sessions','profession_hat_receipts','profession_vitality'].map(table=>[table,db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]));}};
}
function useOldTables(x){
  // Rebuild the two empty test tables with the r28 bounds and original index definitions.
  for(const [table,oldRange,newRange] of [['profession_progress','0 AND 10','0 AND 5'],['profession_sessions','0 AND 9','0 AND 4']]){
    const ddl=x.db.prepare('SELECT sql FROM sqlite_master WHERE tbl_name=? AND sql IS NOT NULL ORDER BY type DESC').all(table);
    assert.ok(ddl[0].sql.includes(oldRange));
    x.db.exec('DROP TABLE '+table);
    for(const {sql} of ddl)x.db.exec(sql.replace(oldRange,newRange));
  }
}
function learn(x,account,courseId='chef-food'){const r=x.store.professionAction(account,{action:'start',courseId});x.advance(8000);return x.store.professionAction(account,{action:'finish',sessionId:r.session.id});}

test('profession catalog distinguishes sourced titles/materials from reconstructed timing, economics and identifiers',()=>{
  const c=professionCatalog();assert.deepEqual(c.professions.map(row=>row.name),['足球小将','妙手小厨师','游戏达人','白衣小天使','小赛车手']);assert.equal(c.courses.filter(row=>!row.practice).length,17);assert.equal(c.courses.length,26);assert.equal(c.rules.reconstructed,true);assert.ok(c.courses.every(row=>row.source.courseIdRecovered===false&&row.reconstructed.economy&&row.total===row.stars*row.lessons.length));assert.equal(c.courses.find(row=>row.id==='chef-food').materials[0].id,'71000030');assert.deepEqual(c.professions.slice(2).map(row=>row.courses.length),[3,3,3]);
});

test('free learning enrolls without a debit, duplicate start resumes the same server session and early completion cannot advance progress',t=>{
  const x=fixture(t),a=x.user();const first=x.store.professionAction(a,{action:'start',courseId:'chef-food',continuous:true});assert.equal(first.profile.coins,3000);assert.equal(first.professions.active.lesson,0);assert.equal(first.professions.continuous,true);assert.match(first.session.id,/^[0-9a-f-]{36}$/);
  const snap=x.snapshot(),replay=x.store.professionAction(a,{action:'start',courseId:'chef-food'});assert.equal(replay.session.id,first.session.id);assert.equal(replay.replayed,true);assert.equal(x.snapshot(),snap);
  assert.throws(()=>x.store.professionAction(a,{action:'finish',sessionId:first.session.id}),{code:'LESSON_NOT_READY'});assert.equal(x.snapshot(),snap);x.advance(7999);assert.throws(()=>x.store.professionAction(a,{action:'finish',sessionId:first.session.id}),{code:'LESSON_NOT_READY'});x.advance(1);
  const done=x.store.professionAction(a,{action:'finish',sessionId:first.session.id});assert.equal(done.outcome.completed,1);assert.equal(done.outcome.rewards.coins,27);assert.equal(done.profile.coins,3027);assert.equal(done.profile.citizen.honor,15);assert.equal(done.professions.active,null);
});

test('the recorded six divisions unlock stop only after six single payments and the title card catches up',t=>{
  const x=fixture(t),a=x.user(),b=x.user('其他盒子');let r;
  for(let i=0;i<6;i++){
    r=learn(x,a,'football-juggle');
    assert.equal(r.outcome.completed,i+1);
    assert.equal(r.outcome.courseCompleted,i===5);
    assert.equal(r.outcome.rewards.honor,[7,9,9,5,6,7][i]);
    assert.equal(r.profile.coins,3000+(i+1)*27);
    assert.equal(r.professions.careers[0].courses[1].unlocked,i===5);
    assert.equal(r.professions.careers[0].level,i===5?2:1);
    if(i===4)assert.throws(()=>x.store.professionAction(a,{action:'start',courseId:'football-stop'}),{code:'COURSE_LOCKED'});
  }
  assert.equal(r.profile.citizen.xp,43);assert.equal(r.profile.citizen.honor,43);assert.equal(r.profile.citizen.happiness,1);
  assert.deepEqual(r.profile.inventory.items,[['幼毛虫','71000014',3],['布料','71000024',3],['丫丫棍','71000017',3],['丝线','71000023',3]]);
  assert.equal(x.profile(b).coins,3000);
  const last=x.db.prepare("SELECT id FROM profession_sessions WHERE account=? ORDER BY rowid DESC LIMIT 1").get(a).id,snap=x.snapshot();const duplicate=x.store.professionAction(a,{action:'finish',sessionId:last});assert.equal(duplicate.replayed,true);assert.equal(duplicate.receiptId,r.receiptId);assert.equal(x.snapshot(),snap);
  assert.throws(()=>x.store.professionAction(a,{action:'start',courseId:'football-juggle'}),{code:'COURSE_COMPLETED'});assert.equal(x.snapshot(),snap);
});

test('stopping preserves completed lessons and resumes the unfinished part without an entry charge',t=>{
  const x=fixture(t),a=x.user();learn(x,a);const second=x.store.professionAction(a,{action:'start',courseId:'chef-food'});assert.equal(second.session.lesson,1);x.advance(4000);x.store.professionAction(a,{action:'stop',sessionId:second.session.id});
  const snap=x.snapshot();assert.equal(x.store.professionAction(a,{action:'stop',sessionId:second.session.id}).replayed,true);assert.equal(x.snapshot(),snap);assert.throws(()=>x.store.professionAction(a,{action:'finish',sessionId:second.session.id}),{code:'LEARNING_CANCELLED'});
  const resume=x.store.professionAction(a,{action:'start',courseId:'chef-food'});assert.equal(resume.session.lesson,1);assert.equal(resume.profile.coins,3027);assert.notEqual(resume.session.id,second.session.id);assert.equal(resume.session.readyAt-resume.session.startedAt,8000);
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
  const x=fixture(t,{file:true}),a=x.user();for(let i=0;i<4;i++)learn(x,a);
  x.store.professionAction(a,{action:'continuous',enabled:true});
  const session=x.store.professionAction(a,{action:'start',courseId:'chef-food'}).session;
  x.restart();assert.equal(x.store.getProfessions(a).professions.active.id,session.id);
  assert.equal(x.store.getProfessions(a).professions.continuous,true);
  assert.throws(()=>x.store.professionAction(a,{action:'finish',sessionId:session.id}),{code:'LESSON_NOT_READY'});
  x.advance(8000);const first=x.store.professionAction(a,{action:'finish',sessionId:session.id});x.restart();
  assert.equal(first.outcome.earnedStar,1);assert.equal(first.outcome.courseCompleted,false);
  assert.equal(x.store.getProfessions(a).professions.careers[1].level,1);
  assert.equal(x.store.getProfessions(a).professions.careers[1].courses[0].stars,1);
  assert.equal(x.profile(a).coins,3135);assert.equal(x.profile(a).citizen.honor,75);
  assert.equal(x.store.professionAction(a,{action:'finish',sessionId:session.id}).receiptId,first.receiptId);
  assert.equal(x.profile(a).inventory.items.length,4);
  let last;for(let i=5;i<10;i++)last=learn(x,a);
  assert.equal(last.outcome.earnedStar,2);assert.equal(last.outcome.courseCompleted,true);
  assert.equal(last.professions.careers[1].level,2);assert.equal(last.profile.coins,3270);
  assert.equal(last.profile.citizen.honor,150);assert.equal(last.profile.citizen.xp,150);
  x.restart();assert.equal(x.store.getProfessions(a).professions.careers[1].courses[0].total,10);
  assert.equal(x.store.professionAction(a,{action:'finish',sessionId:session.id}).receiptId,first.receiptId);
  assert.equal(x.profile(a).coins,3270);assert.equal(x.profile(a).inventory.items.length,8);
  assert.throws(()=>x.store.professionAction(a,{action:'start',courseId:'chef-food'}),{code:'COURSE_COMPLETED'});
});

test('a failed profile persist atomically rolls back enrollment and the final reward receipt',t=>{
  const x=fixture(t),a=x.user();x.reject(true);let snap=x.snapshot();assert.throws(()=>x.store.professionAction(a,{action:'start',courseId:'chef-food'}),/injected persist/);assert.equal(x.snapshot(),snap);x.reject(false);for(let i=0;i<9;i++)learn(x,a);const session=x.store.professionAction(a,{action:'start',courseId:'chef-food'}).session;x.advance(8000);x.reject(true);snap=x.snapshot();assert.throws(()=>x.store.professionAction(a,{action:'finish',sessionId:session.id}),/injected persist/);assert.equal(x.snapshot(),snap);x.reject(false);assert.equal(x.store.professionAction(a,{action:'finish',sessionId:session.id}).outcome.courseCompleted,true);
});

test('zero balance users can enroll and complete free learning without receiving early or duplicate rewards',t=>{
  const x=fixture(t),a=x.user();x.patch(a,{coins:0});const catalog=professionCatalog();assert.ok(catalog.courses.every(row=>row.entryCost===0));assert.equal(catalog.rules.entryFeeOncePerCourse,false);assert.equal(catalog.rules.freeLearning,true);assert.equal(catalog.rules.replayGrantsReward,false);
  const before=x.store.getProfessions(a).professions.careers[1].courses[0];assert.equal(before.enrolled,false);assert.equal(before.paid,false);
  const first=x.store.professionAction(a,{action:'start',courseId:'chef-food'});assert.equal(first.profile.coins,0);assert.equal(first.professions.careers[1].courses[0].enrolled,true);assert.equal(first.professions.careers[1].courses[0].paid,false);x.advance(8000);x.store.professionAction(a,{action:'finish',sessionId:first.session.id});
  for(let i=1;i<9;i++)assert.equal(learn(x,a).profile.coins,(i+1)*27);
  const last=learn(x,a);assert.equal(last.profile.coins,270);const snapshot=x.snapshot();
  const sessionId=x.db.prepare('SELECT id FROM profession_sessions WHERE account=? ORDER BY rowid DESC LIMIT 1').get(a).id;
  assert.equal(x.store.professionAction(a,{action:'finish',sessionId}).replayed,true);assert.equal(x.snapshot(),snapshot);
});

test('existing paid enrollment and an in-flight lesson migrate without a refund reset or changed deadline',t=>{
  const x=fixture(t,{file:true}),a=x.user(),paidAt=1999999990000,startAt=2000000000000,readyAt=startAt+8000;x.patch(a,{coins:2982});
  useOldTables(x);x.db.prepare('INSERT INTO profession_progress VALUES(?,?,2,?,NULL)').run(a,'chef-food',paidAt);x.db.prepare("INSERT INTO profession_sessions VALUES(?,?,?,?,?,?,'learning',NULL,NULL,NULL)").run('legacy-learning-1',a,'chef-food',2,startAt,readyAt);
  const before=x.snapshot();x.restart();assert.equal(x.snapshot(),before);const state=x.store.getProfessions(a);assert.equal(state.profile.coins,2982);assert.equal(state.professions.active.readyAt,readyAt);assert.equal(state.professions.careers[1].courses[0].completed,2);assert.equal(state.professions.careers[1].courses[0].enrolled,true);assert.equal(state.professions.careers[1].courses[0].paid,false);
  assert.equal(x.store.professionAction(a,{action:'start',courseId:'chef-food'}).profile.coins,2982);
  assert.equal(x.snapshot(),before);x.advance(8000);
  assert.equal(x.store.professionAction(a,{action:'finish',sessionId:'legacy-learning-1'}).outcome.completed,3);
  assert.equal(learn(x,a).profile.coins,3036);assert.equal(learn(x,a).profile.coins,3063);
  assert.equal(x.db.prepare('SELECT paid_at FROM profession_progress WHERE account=?').get(a).paid_at,paidAt);
});

test('previously settled course wallets receipts and materials stay unchanged and are never backfilled again',t=>{
  const x=fixture(t,{file:true}),a=x.user(),paidAt=1999999900000,finishedAt=1999999999999,receipt='legacy-course-receipt';x.patch(a,{coins:3009,inventory:{...x.profile(a).inventory,items:[['面团','71000030',3]]}});
  const outcome={courseId:'chef-food',lesson:4,completed:5,courseCompleted:true,rewards:{coins:27,items:[{id:'71000030',name:'面团',quantity:1}]},receiptId:receipt};
  useOldTables(x);x.db.prepare('INSERT INTO profession_progress VALUES(?,?,5,?,?)').run(a,'football-juggle',paidAt,finishedAt);
  x.db.prepare('INSERT INTO profession_progress VALUES(?,?,5,?,?)').run(a,'chef-food',paidAt,finishedAt);x.db.prepare("INSERT INTO profession_sessions VALUES(?,?,?,?,?,?,'completed',?,?,?)").run('legacy-finished-1',a,'chef-food',4,finishedAt-8000,finishedAt,finishedAt,receipt,JSON.stringify(outcome));
  const before=x.profile(a),sessions=x.db.prepare('SELECT * FROM profession_sessions').all();x.restart();
  assert.equal(x.store.getProfessions(a).profile.coins,3009);
  assert.equal(x.store.getProfessions(a).professions.careers[1].courses[0].completed,10);
  assert.equal(x.store.getProfessions(a).professions.careers[0].courses[1].unlocked,true);
  assert.throws(()=>x.store.professionAction(a,{action:'start',courseId:'chef-food'}),{code:'COURSE_COMPLETED'});
  const replay=x.store.professionAction(a,{action:'finish',sessionId:'legacy-finished-1'});
  assert.equal(replay.replayed,true);assert.deepEqual(replay.outcome,outcome);
  assert.equal(replay.profile.coins,3009);assert.equal(replay.profile.inventory.items.length,1);
  assert.deepEqual(x.profile(a),before);assert.deepEqual(x.db.prepare('SELECT * FROM profession_sessions').all(),sessions);
  const migrated=x.snapshot();x.restart();assert.equal(x.snapshot(),migrated);
  assert.deepEqual(x.db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('a citizen limit leaves the same ticket intact; unrecorded later skills still pay once at graduation',t=>{
  const x=fixture(t),a=x.user();
  const s=x.store.professionAction(a,{action:'start',courseId:'football-juggle'}).session;
  x.advance(8000);x.patch(a,{citizen:{honor:999999999,xp:0}});
  const before=x.snapshot();
  assert.throws(()=>x.store.professionAction(a,{action:'finish',sessionId:s.id}),{code:'CITIZEN_LIMIT'});
  assert.equal(x.snapshot(),before);
  x.patch(a,{citizen:{honor:87,xp:87,love:4,happiness:2}});
  const done=x.store.professionAction(a,{action:'finish',sessionId:s.id});
  assert.equal(done.profile.citizen.love,4);assert.equal(done.profile.citizen.honor,94);
  for(let i=1;i<6;i++)learn(x,a,'football-juggle');
  const prior=x.profile(a);
  for(let i=0;i<5;i++){
    const result=learn(x,a,'football-stop');
    assert.equal(result.profile.coins,prior.coins+(i===4?27:0));
    assert.deepEqual(result.profile.citizen,prior.citizen);
    assert.equal(result.outcome.courseCompleted,i===4);
  }
});

test('颠球后的十五课逐一解锁，各课有独立动作，学完停球、传球、任意球才结算材料',t=>{
  const x=fixture(t,{file:true}),a=x.user(),b=x.user('队友'),seen=new Set();
  const ids=['football-stop','football-pass','football-free-kick'];
  const expected=[['丝线','布料','喇叭','联票'],['联票'],['海报','哨子']];
  for(let i=0;i<6;i++)learn(x,a,'football-juggle');
  const catalog=professionCatalog();
  for(const [n,id] of ids.entries()){
    const row=catalog.courses.find(o=>o.id===id);
    assert.equal(row.source.title,'itemList');assert.equal(row.source.video,null);
    assert.equal(row.reconstructed.drills,true);
    assert.equal(row.total,5);assert.equal(row.perLesson,false);
    for(const [i,lesson] of row.lessons.entries()){
      assert.ok(lesson.drill&&!seen.has(lesson.drill));seen.add(lesson.drill);
      assert.ok(lesson.caption.length>16);assert.doesNotMatch(lesson.caption,/第 \d+ 课/);
      assert.equal(lesson.clip,undefined,'没有原片的技能不应索取录像');
      if(n<2)assert.throws(()=>x.store.professionAction(a,{action:'start',courseId:ids[n+1]}),{code:'COURSE_LOCKED'});
      if(n===1&&i===2)x.restart();
      x.advance(180000);
      const r=learn(x,a,id),last=i===4;
      assert.equal(r.profile.coins,3000+(6+n+Number(last))*27);
      assert.equal(r.outcome.courseCompleted,last);
      assert.deepEqual(r.outcome.rewards.items.map(o=>o.name),last?expected[n]:[]);
      assert.equal(r.professions.careers[0].level,2+n+Number(last));
      const sid=x.db.prepare("SELECT id FROM profession_sessions WHERE account=? ORDER BY rowid DESC LIMIT 1").get(a).id;
      const snap=x.snapshot(),again=x.store.professionAction(a,{action:'finish',sessionId:sid});
      assert.equal(again.replayed,true);assert.equal(r.receiptId,again.receiptId);assert.equal(x.snapshot(),snap);
    }
  }
  assert.equal(seen.size,15);assert.equal(x.profile(a).citizen.honor,43);
  assert.equal(x.profile(b).coins,3000);assert.deepEqual(x.profile(b).inventory.items,[]);
  assert.deepEqual(x.profile(a).inventory.items.slice(4).map(r=>r[1]),['71000023','71000024','71000025','71000026','71000026','71000027','71000028']);
});
test('停球尾课背包只余三格时不吞进度，腾出第四格用同一学习记录领取',t=>{
  const x=fixture(t),a=x.user();
  for(let i=0;i<6;i++)learn(x,a,'football-juggle');
  for(let i=0;i<4;i++)learn(x,a,'football-stop');
  const p=x.profile(a);p.inventory.items=Array.from({length:497},()=>['占用','other',3]);x.patch(a,p);
  const session=x.store.professionAction(a,{action:'start',courseId:'football-stop'}).session;x.advance(8000);
  const snap=x.snapshot(),finish=()=>x.store.professionAction(a,{action:'finish',sessionId:session.id});
  assert.throws(finish,{code:'PROFESSION_INVENTORY_FULL'});assert.equal(x.snapshot(),snap);
  p.inventory.items.pop();x.patch(a,p);
  assert.equal(finish().profile.inventory.items.length,500);
  assert.equal(finish().replayed,true);assert.equal(x.profile(a).inventory.items.length,500);
});

test('妙手小厨师：第 2–9 步顺次解锁，练习题可复习，原物品表没有第 5 步的材料',t=>{
  const rows=professionCatalog().courses.filter(c=>c.professionId==='chef');
  const x=fixture(t,{file:true}),a=x.user();
  assert.deepEqual(rows.map(r=>r.total),[10,5,5,5,5,5,5,5,5]);
  assert.equal(rows[1].title,'营养从哪里来');
  const items=['面团','盐','盐',null,'香油','香油','鲫鱼','鲫鱼'],prompts=new Set();
  const before=x.snapshot();
  for(const row of rows.slice(1)){
    assert.throws(()=>learn(x,a,row.id),{code:'COURSE_LOCKED'});
  }
  assert.equal(x.snapshot(),before);
  for(let i=0;i<10;i++)learn(x,a);
  for(const [i,row] of rows.slice(1).entries()){
    assert.equal(row.prerequisite,rows[i].id);
    assert.equal(row.source.title,i===0?'video':'local');
    assert.equal(row.source.rewardFrequencyRecovered,false);
    assert.equal(row.reconstructed.choices,true);assert.equal(row.perLesson,false);
    for(const [k,lesson] of row.lessons.entries()){
      assert.ok(lesson.title&&lesson.caption&&!lesson.clip);
      assert.equal(new Set(lesson.choices).size,3);
      assert.ok(lesson.choices.includes(lesson.answer));
      prompts.add(lesson.title);
      x.advance(180000);
      const {outcome:{rewards:r},profile:p}=learn(x,a,row.id);
      assert.deepEqual(r.items.map(o=>o.name),k===4&&items[i]?[items[i]]:[]);
      assert.equal(r.coins,k===4?27:0);
      assert.equal(p.citizen.honor,150);
      if(k===3&&i===5)x.restart();
    }
    assert.throws(()=>learn(x,a,row.id),{code:'COURSE_COMPLETED'});
  }
  x.restart();
  assert.equal(prompts.size,40);
  const p=x.profile(a);
  assert.equal(x.store.getProfessions(a).professions.careers.find(r=>r.id==='chef').level,10);
  assert.equal(p.coins,3486);
  assert.deepEqual(p.inventory.items.slice(-7).map(r=>r[1]),[30,31,31,32,32,33,33].map(n=>'710000'+n));
});

test('职业盒帽：不能越级、读取不自动发放、满包或写入失败不损失资格，领取有唯一回执',t=>{
  const x=fixture(t,{file:true}),a=x.user(),b=x.user(),cat=professionCatalog();
  assert.deepEqual(cat.hats.map(h=>[h.id,h.name,h.courseId]),[
    ['10315','探戈12','football-juggle'],['10316','巴萨队服','football-pass'],['10317','飞火流星','football-free-kick'],
    ['10318','小帮工','chef-food'],['10319','小小厨师帽','chef-menu']
  ]);
  const claim=(hatId,account=a)=>x.store.professionAction(account,{action:'claimHat',hatId});
  const states=()=>x.store.getProfessions(a).professions.hats;
  const locked=x.snapshot();assert.ok(states().every(h=>h.status==='locked'));
  assert.throws(()=>claim('10316'),{code:'PROFESSION_HAT_LOCKED'});
  assert.throws(()=>claim('10314'),{code:'PROFESSION_HAT_UNKNOWN'});
  assert.throws(()=>claim(10315),{code:'PROFESSION_HAT_UNKNOWN'});
  assert.throws(()=>x.store.professionAction(a,{action:'claimHat',hatId:'10315',account:b}),{code:'UNKNOWN_FIELD'});
  assert.equal(x.snapshot(),locked);
  for(let i=0;i<5;i++)learn(x,a,'football-juggle');
  assert.throws(()=>claim('10315'),{code:'PROFESSION_HAT_LOCKED'});
  learn(x,a,'football-juggle');const ready=x.snapshot(),unspent=x.profile(a);
  assert.equal(states()[0].status,'ready');assert.equal(x.snapshot(),ready);
  assert.throws(()=>claim('10315',b),{code:'PROFESSION_HAT_LOCKED'});
  x.reject(true);assert.throws(()=>claim('10315'),/injected persist/);x.reject(false);
  assert.equal(x.snapshot(),ready);
  x.patch(a,{inventory:{...unspent.inventory,caps:Array(10000).fill(['x','旧帽'])}});
  const full=x.snapshot();assert.throws(()=>claim('10315'),{code:'BAG_FULL'});assert.equal(x.snapshot(),full);
  x.patch(a,{inventory:unspent.inventory});
  const first=claim('10315');assert.equal(first.hat.id,'10315');assert.ok(first.receiptId);
  assert.deepEqual(first.profile.outfit,unspent.outfit);assert.equal(first.profile.coins,unspent.coins);
  assert.deepEqual(first.profile.inventory.items,unspent.inventory.items);
  assert.deepEqual(first.profile.inventory.caps,[['10315','探戈12',0,'Infinity','career-v1']]);
  x.restart();const read=x.snapshot();assert.equal(states()[0].status,'owned');
  const again=claim('10315');assert.equal(again.receiptId,first.receiptId);assert.equal(again.replayed,true);
  assert.equal(x.snapshot(),read);
  x.patch(a,{inventory:unspent.inventory});assert.equal(states()[0].status,'claimed');
  assert.equal(claim('10315').replayed,true);assert.equal(x.profile(a).inventory.caps.length,0);
});
test('职业盒帽：小帮工旧记录与寄售占用不能重复入库，第一颗星不算两星毕业',t=>{
  let reserved=true;
  const x=fixture(t,{isItemReserved:(_,id)=>reserved&&id==='10318'}),a=x.user();
  const status=()=>x.store.getProfessions(a).professions.hats.find(h=>h.id==='10318').status;
  const claim=()=>x.store.professionAction(a,{action:'claimHat',hatId:'10318'});
  for(let i=0;i<5;i++)learn(x,a);
  assert.throws(()=>claim(),{code:'PROFESSION_HAT_LOCKED'});
  for(let i=0;i<5;i++)learn(x,a);
  assert.equal(status(),'reserved');assert.throws(()=>claim(),{code:'FLEA_ITEM_RESERVED'});
  reserved=false;
  const p=x.profile(a);x.patch(a,{inventory:{...p.inventory,caps:[['10318','警察帽',0,'Infinity']]}});
  const snap=x.snapshot();assert.equal(status(),'owned');assert.equal(claim().alreadyOwned,true);
  assert.equal(x.snapshot(),snap);
  assert.equal(x.store.getProfessions(a).professions.hats.at(-1).status,'locked');
});

test('已经领取过旧赠礼且后来转出的账号不补发第二顶小帮工',t=>{
  const x=fixture(t,{hasLegacyGift:()=>true}),a=x.user();
  for(let i=0;i<10;i++)learn(x,a);
  const before=x.snapshot(),r=x.store.professionAction(a,{action:'claimHat',hatId:'10318'});
  assert.equal(r.alreadyOwned,true);assert.equal(r.professions.hats[3].status,'claimed');
  assert.equal(x.snapshot(),before);
});

test('三门实习逐题裁定，计时、连看和重试不推进，结业解锁本人解法与一次奖励',async t=>{
  const {practiceSolution}=await import('../server/profession-practice.mjs');
  const x=fixture(t,{file:true}),a=x.user(),b=x.user(),initial=x.profile(a);
  const courses=professionCatalog().courses.filter(row=>row.practice),action=body=>x.store.professionAction(a,body);
  assert.equal(courses.length,9);
  assert.doesNotMatch(JSON.stringify(courses),/"(?:answer|choice|why|review)":/);
  action({action:'continuous',enabled:true});
  for(const {id:courseId,professionId,total,source} of courses){
    assert.equal(total,5);assert.equal(source.title,'local');
    const before=x.profile(a);
    const get=()=>x.store.getProfessions(a).professions.careers.find(c=>c.id===professionId).courses.find(c=>c.id===courseId);
    for(let i=0;i<total;i++){
      const key=practiceSolution(courseId,i);
      assert.ok(key.why&&Number.isInteger(key.choice));
      assert.equal(get().review,undefined);
      const {session}=action({action:'start',courseId});
      assert.equal(session.lesson,i);assert.equal(session.readyAt,session.startedAt);
      const finish={action:'finish',sessionId:session.id,choice:key.choice},wrong={...finish,choice:(key.choice+1)%3};
      x.advance(3600000);if(i===2)x.restart();
      const snap=x.snapshot();
      for(const choice of [undefined,null,'1',true,-1,3,1.2,[],{}])
        assert.throws(()=>action({...finish,choice}),{code:'PRACTICE_CHOICE'});
      assert.throws(()=>x.store.professionAction(b,finish),{code:'LEARNING_NOT_FOUND'});
      const missed=action(wrong);assert.equal(missed.practiceCorrect,false);assert.equal(missed.outcome,undefined);
      assert.equal(missed.professions.active.id,session.id);assert.equal(missed.receiptId,undefined);
      assert.equal(x.snapshot(),snap);
      if(i===4){
        x.reject(true);try{assert.throws(()=>action(finish),/persist failure/);}finally{x.reject(false);}
        assert.equal(x.snapshot(),snap);
      }
      const result=action(finish);assert.equal(result.outcome.completed,i+1);
      assert.equal(result.outcome.why,key.why);assert.equal(result.outcome.choice,key.choice);
      assert.equal(result.outcome.rewards.coins,i===4?27:0);
      assert.equal(result.professions.active,null);assert.ok(result.professions.continuous);
      const done=x.snapshot();assert.throws(()=>action(wrong),{code:'LESSON_COMPLETED'});
      const retry=action(finish);assert.ok(retry.replayed);assert.equal(retry.receiptId,result.receiptId);
      assert.deepEqual(retry.outcome,result.outcome);assert.equal(x.snapshot(),done);
    }
    assert.equal(get().review.length,5);assert.equal(get().review[0].why,practiceSolution(courseId,0).why);
    assert.equal(x.profile(a).coins,before.coins+27);
    assert.throws(()=>action({action:'start',courseId}),{code:'COURSE_COMPLETED'});
    assert.doesNotMatch(JSON.stringify(x.store.getProfessions(b).professions),/"review"/);
  }
  const final=x.store.getProfessions(a);
  assert.equal(final.profile.coins,initial.coins+243);assert.deepEqual(final.profile.inventory,initial.inventory);
  assert.deepEqual(final.professions.careers.map(c=>c.level),[1,1,4,4,4]);
  assert.equal(x.db.prepare("SELECT count(*) AS n FROM profession_sessions WHERE status='completed'").get().n,45);
});

test('实习的关卡顺序、暂停再进与录像课互斥，录像课不能附带答题选项',t=>{
  const x=fixture(t),a=x.user(),use=body=>x.store.professionAction(a,body),start=courseId=>use({action:'start',courseId});
  for(const id of ['gamer-box','gamer-count','angel-kit','angel-shrine','racer-training','racer-rally'])assert.throws(()=>start(id),{code:'COURSE_LOCKED'});
  const step=start('gamer-grid').session;
  assert.equal(start('gamer-grid').session.id,step.id);assert.throws(()=>start('football-juggle'),{code:'LEARNING_BUSY'});
  use({action:'stop',sessionId:step.id});assert.throws(()=>use({action:'finish',sessionId:step.id,choice:1}),{code:'LEARNING_CANCELLED'});
  const film=start('chef-food').session;x.advance(8000);
  assert.throws(()=>use({action:'finish',sessionId:film.id,choice:0}),{code:'UNKNOWN_FIELD'});
  assert.ok(use({action:'finish',sessionId:film.id}).receiptId);
  const next=start('gamer-grid').session;assert.notEqual(step.id,next.id);assert.equal(next.lesson,0);
});

test('推演棋局、推箱路线与四则运算，十五道游戏题各有唯一解',async()=>{
  const {PRACTICE_COURSES,practiceSolution}=await import('../server/profession-practice.mjs');
  function win(grid,stone,key){
    const board=grid.map(line=>line.replace(key,stone));
    return board.some((line,y)=>[...line].some((_,x)=>[[1,0],[0,1],[1,1],[-1,1]].some(([dx,dy])=>
      [0,1,2,3,4].every(i=>board[y+i*dy]?.[x+i*dx]===stone))));
  }
  function solve(grid,path){
    const map=grid.join('');let p=map.indexOf('@'),box=map.indexOf('$');
    for(const move of path){
      const step={'↑':-7,'↓':7,'←':-1,'→':1}[move];
      assert.ok(step);p+=step;if(map[p]==='#')return false;
      if(p===box){box+=step;if(map[box]==='#')return false;}
    }
    return box===map.indexOf('*');
  }
  function number(text){
    const tokens=[...text];let i=0;
    function term(){
      if(tokens[i]!=='(')return Number(tokens[i++]);
      i++;const value=sum();assert.equal(tokens[i++],')');return value;
    }
    function product(){let value=term();while(['×','÷'].includes(tokens[i]))value=tokens[i++]==='×'?value*term():value/term();return value;}
    function sum(){let value=product();while(['＋','－'].includes(tokens[i]))value=tokens[i++]==='＋'?value+product():value-product();return value;}
    const result=sum();assert.equal(i,tokens.length);return result;
  }
  for(const {id,lessons} of PRACTICE_COURSES.filter(c=>c.professionId==='gamer')){
    for(const [i,q] of lessons.entries()){
      const keys=q.choices.flatMap((option,index)=>{
        if(q.cards)assert.deepEqual(option.match(/\d/g).sort(),q.cards.match(/\d/g));
        else{assert.equal(q.board.length,7);assert.ok(q.board.every(line=>line.length===7));}
        const correct=q.cards?Math.abs(number(option)-24)<1e-7:
          id==='gamer-grid'?win(q.board,i<3?'X':'O',option):solve(q.board,option);
        return correct?[index]:[];
      });
      assert.deepEqual(keys,[practiceSolution(id,i).choice],id+':'+i);
    }
  }
});

test('职业活力：只在新课入账，暂停后同日回课、错答与重放不再扣，重启保留恢复零头',t=>{
  const x=fixture(t,{file:true}),a=x.user(),b=x.user('同学');
  const read=()=>x.store.getProfessions(a),v=()=>read().professions.vitality;
  const act=body=>x.store.professionAction(a,body),start=courseId=>act({action:'start',courseId});
  const before=x.snapshot(),now=read().serverTime;
  assert.equal(v().value,20);assert.equal(v().nextAt,null);assert.equal(before,x.snapshot());
  const lesson=start('football-juggle').session;
  assert.equal(v().value,19);assert.equal(v().nextAt,now+180000);
  assert.equal(start('football-juggle').replayed,true);
  assert.equal(v().value,19);x.advance(44000);
  act({action:'stop',sessionId:lesson.id});
  const second=start('gamer-grid').session;
  assert.equal(v().value,18);
  x.advance(8000);
  const incorrect=act({action:'finish',sessionId:second.id,choice:2});
  assert.equal(incorrect.practiceCorrect,false);assert.equal(v().value,18);
  act({action:'stop',sessionId:second.id});
  x.restart();assert.equal(read().professions.careers[0].courses[0].prepaid,true);
  x.advance(127999);assert.equal(v().value,18);learn(x,a,'football-juggle');
  assert.equal(v().value,19);assert.equal(v().nextAt,now+360000);
  assert.equal(read().professions.careers[0].courses[0].prepaid,false);
  assert.equal(x.store.getProfessions(b).professions.vitality.value,20);
  x.advance(172001);assert.equal(v().value,20);assert.equal(v().nextAt,null);
  x.advance(111111);start('chef-food');assert.equal(v().nextAt,read().serverTime+180000);
});
test('连续学习消耗到零即停；回执、余额和课程不受拒绝影响，恢复 1 点可以接着学',t=>{
  const x=fixture(t),a=x.user(),read=()=>x.store.getProfessions(a);
  for(const [id,n] of [['chef-food',10],['football-juggle',6],['football-stop',4]])
    for(let i=0;i<n;i++)learn(x,a,id);
  const {vitality}=read().professions,snap=x.snapshot();
  assert.equal(vitality.value,0);
  const start=extras=>x.store.professionAction(a,{action:'start',courseId:'football-stop',...extras});
  for(const extras of [{vitality:20},{prepaid:true},{resetAt:1}])assert.throws(()=>start(extras),{code:'UNKNOWN_FIELD'});
  assert.throws(()=>start({continuous:true}),{code:'VITALITY_LOW'});
  x.advance(19999);assert.throws(()=>start(),{code:'VITALITY_LOW'});assert.equal(snap,x.snapshot());
  x.advance(1);assert.equal(read().professions.vitality.value,1);
  assert.equal(start().professions.vitality.value,0);
});
test('活力在北京时间零点补满，离线和跨日续学不追扣，新开一天不能沿用昨日的取消记录',t=>{
  const x=fixture(t),a=x.user(),read=()=>x.store.getProfessions(a);
  const start=courseId=>x.store.professionAction(a,{action:'start',courseId});
  x.advance(Date.parse('2033-05-21T23:59:43+08:00')-read().serverTime);
  const {session}=start('chef-food');
  x.store.professionAction(a,{action:'stop',sessionId:session.id});
  const active=start('football-juggle').session;
  const v=read().professions.vitality;
  assert.equal(v.value,18);assert.equal(v.nextAt,v.resetAt);assert.equal(v.resetAt-read().serverTime,17000);
  x.advance(16999);assert.equal(read().professions.vitality.value,18);
  x.advance(1);assert.equal(start('football-juggle').replayed,true);assert.equal(read().professions.vitality.value,20);
  x.store.professionAction(a,{action:'finish',sessionId:active.id});
  assert.equal(start('chef-food').professions.vitality.value,19);
});

test('公民状态只按本人当天已完成的课程分项，每项最多五格，取消和重复回执不计入',t=>{
  const x=fixture(t),a=x.user(),b=x.user('同学'),citizen=u=>x.store.getProfessions(u).professions.citizen;
  const empty={sport:0,skill:0,care:0};
  assert.deepEqual(citizen(a).daily,empty);
  for(let i=0;i<6;i++)learn(x,a,'football-juggle');
  learn(x,a,'chef-food');
  const session=x.store.professionAction(a,{action:'start',courseId:'gamer-grid'}).session;
  x.advance(8000);assert.deepEqual(citizen(a).daily,{sport:5,skill:0,care:1});
  const finish={action:'finish',sessionId:session.id,choice:1};
  assert.equal(x.store.professionAction(a,finish).outcome.completed,1);
  assert.equal(x.store.professionAction(a,finish).replayed,true);
  const s=citizen(a);assert.deepEqual(s.daily,{sport:5,skill:1,care:1});assert.equal(s.xp,58);
  assert.deepEqual(citizen(b).daily,empty);x.advance(86400000);
  assert.deepEqual(citizen(a).daily,empty);assert.equal(citizen(a).xp,58);
});
