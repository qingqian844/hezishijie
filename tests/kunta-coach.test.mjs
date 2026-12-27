import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {createKuntaStore} from '../server/kunta-store.mjs';
import {createApi} from '../server/api.mjs';
import {defaultProfile} from '../server/store.mjs';
import {createMentors} from '../server/kunta-mentors.mjs';

const start=Date.UTC(2026,7,18,15,30),hour=3600000,room='meditationRoom';
const check=({requestId})=>({action:'coachPupil',mode:'check',requestId});
const error=k=>({code:'KUNTA_COACH_'+k});

// Real enrolment, seats, training clock, posting and settlement in a single in-memory database.
// Only the surrounding login/room, clock and four-way draw are test doubles.
function school(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec(`CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT);
 CREATE TABLE social_blocks(actor TEXT,target TEXT);
 CREATE TABLE saves(account TEXT,slot TEXT,data TEXT);
 CREATE TABLE yinwei_mission_state(account TEXT PRIMARY KEY,data TEXT);`);
 const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
 const all=(sql,...args)=>db.prepare(sql).all(...args);
 const json=a=>JSON.parse(one('SELECT data FROM kunta_state WHERE account=?',a).data);
 const requireProfile=a=>JSON.parse(one('SELECT profile FROM users WHERE account=?',a).profile);
 function persist(p){p.revision++;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);}
 function transaction(fn){
  db.exec('BEGIN IMMEDIATE');
  try{const value=fn();db.exec('COMMIT');return value;}catch(e){db.exec('ROLLBACK');throw e;}
 }
 const online=new Map(),draws=[],notices=[],profiles=[];
 let time=start,serial=7651430,paused=false,busy=false,world;
 const now=()=>time;
 const getLiveActor=(a,opt)=>{
  const live=online.get(a);
  return live&&(!opt?.sessionId||opt.sessionId===live.sessionId)?live:null;
 };
 const open=()=>world=createKuntaStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor,
  drawPupilPrize:n=>{assert.equal(n,4);assert.ok(draws.length,'不应重新抽奖');return draws.shift();},
  isOtherCombatBusy:()=>busy,isDeploymentDraining:()=>paused,
  wings:{rush(){assert.fail('带徒不得计入奥运');}}});
 open();
 const mentors=createMentors({db,one,run,all,read:json});
 const connect=(a,server=1,sessionId=randomUUID())=>{
  const src=requireProfile(a);
  persist({...src,server,scene:room});
  online.set(a,{account:a,server,scene:room,sessionId,dojoVisit:{id:randomUUID(),until:start+24*hour}});
 };
 function member(name){
  const a=String(++serial);
  run('INSERT INTO users VALUES(?,?)',a,JSON.stringify({...defaultProfile(a,name),scene:'midao'}));
  run('INSERT INTO yinwei_mission_state VALUES(?,?)',a,JSON.stringify({index:0,progress:{guard:true,guardAt:start}}));
  world.kuntaAction(a,{action:'enroll',expectedRevision:0,requestId:randomUUID()});
  connect(a);
  return a;
 }
 const teach=(a,b)=>mentors.recruit(a,b,time);
 const venue=(a,target=a)=>world.getSparring(a,{target},online.get(a)).visit.venue;
 const act=(a,b)=>world.kuntaAction(a,b,online.get(a));
 const job=(a,b)=>act(a,{...b,expectedRevision:json(a).revision,requestId:randomUUID()});
 const train=(a,courseId=1)=>job(a,{action:'startTraining',courseId}).kunta.dojo.active;
 const claim=(a,trainingId)=>job(a,{action:'claimTraining',trainingId});
 function offer(a,p){
  const v=venue(a),row=v.students.find(x=>x.account===p);
  return {action:'coachPupil',owner:a,target:p,trainingId:v.coach.trainingId,server:online.get(a).server,
   seat:row.seat,ticket:row.coach.ticket,confirmed:true,requestId:randomUUID()};
 }
 async function http(a,value,status=200,between){
  const api=createApi({store:{...world,getProfile:requireProfile,resolveSession:()=>({...online.get(a),profile:requireProfile(a)})},
   now,rateLimits:false,onKunta:(id,rev)=>notices.push([id,rev]),onProfile:p=>profiles.push(p)});
  const get=typeof value==='string',raw=Buffer.from(JSON.stringify(value));
  async function* parts(){yield raw.subarray(0,1);between?.();yield raw.subarray(1);}
  const req=Object.assign(Readable.from(parts()),{method:get?'GET':'POST',url:'/api/kunta'+(get?value:'/action'),
   socket:{remoteAddress:'127.0.0.1'},headers:{host:'local.invalid',origin:'http://local.invalid',cookie:'box_session=fake',
   'content-type':'application/json','content-length':String(raw.length)}});
  let code,body;
  await api(req,{writeHead(n){code=n;},end(v){body=JSON.parse(v);this.writableEnded=true;}});
  assert.equal(code,status,body?.message);return body;
 }
 return {db,one,run,online,draws,notices,profiles,open,now,time:t=>time=t,busy:b=>busy=b,pause:b=>paused=b,
  member,connect,teach,venue,act,offer,train,claim,job,json,http,profile:requireProfile};
}

test('带徒 · 正式徒弟离线可领人气，公开师门无票，重复确认与跨站重查只读原单',async t=>{
 const x=school(t),a=x.member('云峰'),b=x.member('晓晴'),c=x.member('寒露');
 x.teach(a,b);
 x.run('INSERT INTO kunta_dojo_titles VALUES(?,?,?,?)',c,a,Math.floor((start+8*hour)/(24*hour)),start);
 assert.deepEqual(x.venue(a).coach,{state:'idle',trainingId:null,courseId:null,endsAt:null,last:null});
 assert.equal(x.venue(a).students.find(p=>p.account===c).coach,undefined);
 const job=x.train(a);
 const publicView=x.venue(b,a);
 assert.equal(publicView.coach,undefined);
 assert.ok(publicView.students.every(p=>!p.coach&&!p.seat));
 x.online.delete(b);
 const order=x.offer(a,b),p=x.profile(a),before=x.json(a),pupil=x.json(b);
 const changes=()=>x.one('SELECT total_changes() AS n').n,n=changes();
 const view=(await x.http(a,'/sparring?target='+a)).visit.venue;
 assert.deepEqual(view.coach,{state:'ready',courseId:1,trainingId:job.id,endsAt:job.endsAt,last:null});
 assert.deepEqual(view.students.find(s=>s.account===b).coach,{ticket:order.ticket,receipt:null});
 assert.deepEqual(await x.http(a,check(order)),{coach:null,replayed:false,serverTime:start});
 assert.equal(changes(),n);
 x.draws.push(0);
 const [first,other]=await Promise.all([x.http(a,order),x.http(a,order)]);
 const r={...order,at:start,courseId:1,endsAt:job.endsAt,popularityAdded:1,reward:{kind:'coins',amount:10}};
 assert.deepEqual(first,{coach:r,replayed:false,serverTime:start,profile:{...p,revision:p.revision+1,coins:p.coins+10}});
 assert.deepEqual(other,{coach:r,replayed:true,serverTime:start});
 assert.deepEqual(x.profiles,[first.profile]);
 assert.deepEqual(x.notices,[[a,before.revision+1],[b,pupil.revision+1]]);
 assert.deepEqual(x.json(a),{...before,revision:before.revision+1});
 assert.deepEqual(x.json(b),{...pupil,revision:pupil.revision+1,dojo:{...pupil.dojo,popularity:1}});
 assert.deepEqual(x.venue(a).students.find(p=>p.account===b).coach,{ticket:null,receipt:r});
 assert.throws(()=>x.act(a,{...order,requestId:randomUUID()}),error('USED'));
 x.time(job.endsAt);x.claim(a,job.id);x.connect(a,2);x.open();x.pause(true);
 assert.deepEqual(x.venue(a).coach.last,r);
 const after=changes();
 for(const q of [order,check(order)])assert.deepEqual(await x.http(a,q),{coach:r,replayed:true,serverTime:job.endsAt});
 assert.equal(changes(),after);
 assert.equal(x.profiles.length,1);assert.equal(x.notices.length,2);
 assert.throws(()=>x.act(a,{...order,server:2}),error('CONFLICT'));
 assert.throws(()=>x.act(a,{...check(order),requestId:order.requestId.replaceAll('-','')}),error('CONFLICT'));
 assert.equal(x.act(c,check(order)).coach,null);
});

test('带徒 · 同场四名正式徒弟，四种抽取按实入账，徒弟原训练、体力与其他材料不变',t=>{
 const x=school(t),a=x.member('望云'),p=['木','水','火','雷'].map(n=>x.member(n+'团子'));
 for(const b of p)x.teach(a,b);
 x.train(p[1]);x.train(a);
 const orders=p.map(b=>x.offer(a,b)),master=x.json(a),before=p.map(x.json),wallet=x.profile(a);
 assert.equal(new Set(orders.map(b=>b.ticket)).size,4);
 const awards=[['coins',10],['xp',3],['bands',1],['none',0]];
 x.draws.push(0,1,2,3);
 for(const [i,b] of p.entries()){
  const [kind,amount]=awards[i],order=orders[i];
  const r=x.act(a,order);
  assert.deepEqual(r.coach.reward,{kind,amount});
  assert.equal(!!r.profile,i===0);
  assert.deepEqual(x.json(b),{...before[i],revision:before[i].revision+1,dojo:{...before[i].dojo,popularity:1}});
  assert.deepEqual(x.act(a,check(order)).coach,r.coach);
  assert.deepEqual(x.act(a,order).coach,r.coach);
  assert.equal(x.venue(a).coach.last.requestId,order.requestId);
 }
 assert.deepEqual(x.json(a),{...master,totalXp:master.totalXp+3,revision:master.revision+4,dojo:{...master.dojo,bands:master.dojo.bands+1}});
 assert.deepEqual(x.profile(a),{...wallet,coins:wallet.coins+10,revision:wallet.revision+1});
 assert.equal(x.draws.length,0);
 assert.equal(x.one("SELECT COUNT(*) AS n FROM kunta_actions WHERE json_extract(result,'$.coach.trainingId') IS NOT NULL").n,4);
});

test('带徒 · 师门转移时旧票失效，两位师父各核本人原单，重收和零点都不重置本场',t=>{
 const x=school(t),a=x.member('山岚'),b=x.member('飞雪'),c=x.member('早春');
 x.train(a);x.train(c);x.teach(a,b);
 const old=x.offer(a,b);
 x.teach(c,b);
 assert.throws(()=>x.act(a,old),error('PUPIL'));
 const oldC=x.offer(c,b);
 x.teach(a,b);
 assert.throws(()=>x.act(c,oldC),error('PUPIL'));
 assert.throws(()=>x.act(a,old),error('PUPIL'));
 const order=x.offer(a,b);
 assert.notEqual(order.seat,old.seat);assert.notEqual(order.ticket,old.ticket);
 x.draws.push(3,2);
 const r1=x.act(a,order).coach;
 x.teach(c,b);
 assert.deepEqual(x.venue(a).coach.last,r1);
 assert.deepEqual(x.venue(a).students,[]);
 assert.throws(()=>x.act(c,oldC),error('PUPIL'));
 const q={...x.offer(c,b),requestId:order.requestId},r2=x.act(c,q).coach;
 x.time(start+hour/2);x.teach(a,b);
 const again=x.venue(a).students[0];
 assert.notEqual(again.seat,r1.seat);assert.deepEqual(again.coach,{ticket:null,receipt:r1});
 assert.throws(()=>x.act(a,{...order,requestId:randomUUID(),seat:again.seat}),error('USED'));
 assert.equal(x.json(b).dojo.popularity,2);
 assert.deepEqual(x.act(a,check(order)).coach,r1);assert.deepEqual(x.act(c,check(order)).coach,r2);
 assert.deepEqual(x.act(a,order).coach,r1);assert.deepEqual(x.act(c,q).coach,r2);
 assert.throws(()=>x.act(c,order),error('ROOM'));
 assert.equal(x.draws.length,0);
});

test('带徒 · 真实督促缩时，最后一毫秒可带，到点只可收功，再开一场重新确认',t=>{
 const x=school(t),a=x.member('溪水'),b=x.member('百合'),c=x.member('青竹'),d=x.member('金桂');
 x.teach(a,b);x.teach(a,d);
 x.run("UPDATE kunta_state SET data=json_set(data,'$.totalXp',100) WHERE account=?",c);
 const job=x.train(a),order=x.offer(a,b);
 x.train(b);assert.equal(x.venue(a,b).urge.state,'master');
 const u=x.venue(c,a).urge;
 const result=x.act(c,{action:'urgeTraining',owner:c,target:a,server:1,trainingId:u.trainingId,ticket:u.ticket,requestId:randomUUID(),confirmed:true});
 const {endsAt}=result.urge;
 assert.equal(endsAt,job.endsAt-180000);
 assert.equal(x.venue(a).coach.endsAt,endsAt);
 assert.throws(()=>x.act(a,order),error('STALE'));
 const refreshed=x.offer(a,b),late=x.offer(a,d);
 assert.notEqual(refreshed.ticket,order.ticket);
 x.time(endsAt-1);x.draws.push(1);
 const r=x.act(a,refreshed).coach;
 assert.equal(r.endsAt,endsAt);assert.equal(x.json(a).dojo.active.endsAt,job.endsAt);
 assert.throws(()=>x.claim(a,job.id),{code:'KUNTA_TRAINING_EARLY'});
 x.time(endsAt);
 assert.equal(x.venue(a).coach.state,'ended');assert.throws(()=>x.act(a,late),error('ENDED'));
 const done=x.claim(a,job.id);
 assert.equal(done.trainingReceipt.xpAdded,12);
 assert.equal(x.json(a).totalXp,15);
 assert.equal(x.venue(a).coach.state,'idle');assert.deepEqual(x.act(a,refreshed).coach,r);
 assert.throws(()=>x.act(a,late),error('IDLE'));
 const next=x.train(a);assert.notEqual(next.id,job.id);
 assert.throws(()=>x.act(a,late),error('STALE'));
 assert.equal(x.venue(a).students.find(s=>s.account===b).coach.receipt,null);
 x.draws.push(3);
 assert.equal(x.act(a,x.offer(a,b)).coach.trainingId,next.id);
 assert.equal(x.json(b).dojo.popularity,2);
});

test('带徒 · 确认、师徒、会话、场地、忙碌和重连据提交时重核，查询绝不补写',async t=>{
 const x=school(t),a=x.member('山花'),b=x.member('冬青'),c=x.member('迟星');
 x.teach(a,b);x.teach(a,c);x.train(a);
 const q=x.offer(a,b),other=x.offer(a,c),original=x.json(a),student=x.json(b);
 for(const changes of [{target:a},{server:'1'},{server:121},{trainingId:''},{seat:'open'},{requestId:'A'.repeat(32)},
  {ticket:0},{confirmed:false},{confirmed:1},{popularityAdded:5},{reward:{kind:'xp'}},{mode:'check'}])
  assert.throws(()=>x.act(a,{...q,...changes}),error('FORM'));
 assert.throws(()=>x.act(a,{...check(q),target:b}),error('FORM'));
 assert.throws(()=>x.act(a,{...q,target:c,seat:other.seat}),error('STALE'));
 assert.throws(()=>x.act(a,{...q,trainingId:randomUUID()}),error('STALE'));
 x.pause(true);await x.http(a,q,503);x.pause(false);
 x.busy(true);
 assert.equal(x.venue(a).coach.state,'busy');
 assert.ok(x.venue(a).students.every(p=>!p.coach.ticket));
 assert.throws(()=>x.act(a,q),error('BUSY'));x.busy(false);
 const live=x.online.get(a);
 for(const patch of [{scene:'4'},{server:2},{owner:c},{teamId:5},{online:false},{authenticated:false},{dojoVisit:{id:randomUUID(),until:start}}]){
  x.online.set(a,{...live,...patch});
  assert.equal(x.venue(a).coach,undefined);
  assert.throws(()=>x.act(a,q),error('ROOM'));
 }
 x.online.delete(a);
 assert.throws(()=>x.act(a,check(q)),error('ROOM'));
 x.connect(a,1,live.sessionId);
 assert.throws(()=>x.act(a,q),error('STALE'));
 const prior=x.offer(a,b);
 await x.http(a,prior,401,()=>x.connect(a));
 assert.throws(()=>x.act(a,prior),error('STALE'));
 x.connect(a,2);assert.throws(()=>x.act(a,prior),error('ROOM'));
 x.connect(a);const last=x.offer(a,b);
 x.run('INSERT INTO social_blocks VALUES(?,?)',b,a);
 assert.throws(()=>x.act(a,last),error('PUPIL'));
 assert.ok(!x.venue(a).students.some(s=>s.account===b));
 for(const r of [q,prior,last])assert.deepEqual(x.act(a,check(r)),{coach:null,replayed:false,serverTime:start});
 assert.deepEqual(x.json(a),original);assert.deepEqual(x.json(b),student);
 assert.deepEqual(x.notices,[]);assert.deepEqual(x.profiles,[]);
});

test('带徒 · 徒弟写入失败回滚师徒、钱包与原单，修复后同号确认只生效一次',t=>{
 const x=school(t),a=x.member('春雪'),b=x.member('暖阳');
 x.teach(a,b);x.train(a);
 const q={...x.offer(a,b),requestId:randomUUID().replaceAll('-','')};
 const state=()=>[x.profile(a),x.profile(b),x.json(a),x.json(b),x.venue(a).coach];
 const before=state();
 x.db.exec(`CREATE TRIGGER stop BEFORE UPDATE ON kunta_state WHEN NEW.account='${b}' BEGIN SELECT RAISE(ABORT,'pupil write'); END`);
 x.draws.push(0);
 assert.throws(()=>x.act(a,q),/pupil write/);
 assert.deepEqual(state(),before);assert.equal(x.act(a,check(q)).coach,null);
 x.db.exec('DROP TRIGGER stop');
 x.draws.push(0);const receipt=x.act(a,q).coach;
 assert.equal(x.profile(a).coins,before[0].coins+10);
 assert.deepEqual(x.profile(b),before[1]);assert.equal(x.json(b).dojo.popularity,1);
 const after=state();x.open();
 assert.deepEqual(x.act(a,q).coach,receipt);assert.deepEqual(state(),after);
});

test('带徒 · 隐卫封顶按实收记经验，抽到零经验仍记徒弟人气，不能再抽',t=>{
 const x=school(t),a=x.member('天青'),b=x.member('石青'),c=x.member('秋蓝');
 x.teach(a,b);x.teach(a,c);
 x.run("UPDATE kunta_state SET data=json_set(data,'$.totalXp',13874) WHERE account=?",a);
 x.train(a);
 const q=x.offer(a,b),r=x.offer(a,c);
 x.draws.push(1,1);
 assert.deepEqual(x.act(a,q).coach.reward,{kind:'xp',amount:1});
 assert.deepEqual(x.act(a,r).coach.reward,{kind:'xp',amount:0});
 assert.equal(x.json(a).totalXp,13875);
 for(const p of [b,c])assert.equal(x.json(p).dojo.popularity,1);
 assert.throws(()=>x.act(a,{...r,requestId:randomUUID()}),error('USED'));
 assert.equal(x.draws.length,0);
});

test('带徒 · 研读秘籍和打扫道场沿用原时长，所得人气可实际解锁下一课且不免原消耗',t=>{
 const x=school(t),a=x.member('杉木'),b=x.member('小茶');
 x.teach(a,b);
 for(const id of [a,b]){
  x.run(`UPDATE kunta_state SET data=json_set(data,'$.totalXp',13875,'$.secretOrders',300,'$.dojo',
   json_object('mud',150,'popularity',?)) WHERE account=?`,id===a?50:9,id);
  x.run("UPDATE users SET profile=json_set(profile,'$.coins',40000) WHERE account=?",id);
 }
 const unlock=(id,courseId)=>x.job(id,{action:'unlockTraining',courseId});
 assert.throws(()=>unlock(b,2),{code:'KUNTA_TRAINING_LEVEL'});
 x.draws.push(3,3);
 for(const [courseId,minutes] of [[2,90],[3,120]]){
  unlock(a,courseId);
  const active=x.train(a,courseId);
  const paid=x.act(a,x.offer(a,b)).coach;
  assert.equal(paid.courseId,courseId);assert.equal(paid.endsAt,x.now()+minutes*60000);
  if(courseId===2){
   assert.equal(x.json(b).dojo.popularity,10);unlock(b,2);
   assert.deepEqual(x.json(b).dojo.unlocked,[1,2]);assert.equal(x.profile(b).coins,30000);
   assert.equal(x.json(b).secretOrders,200);assert.equal(x.json(b).dojo.mud,130);
  }
  x.time(paid.endsAt);x.claim(a,active.id);
 }
 assert.equal(x.json(b).dojo.popularity,11);
});
