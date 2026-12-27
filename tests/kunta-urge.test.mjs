import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {Readable} from 'node:stream';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {createTrainingUrges} from '../server/kunta-urge.mjs';
import {dojoView,dojoAction} from '../server/kunta-dojo.mjs';

const room='meditationRoom',hour=3600000,start=Date.UTC(2026,11,8);
const error=k=>({code:'KUNTA_URGE_'+k});
const order=(owner,target,{ticket,trainingId},server=1)=>({
 action:'urgeTraining',owner,target,server,trainingId,ticket,requestId:randomUUID(),confirmed:true
});
const check=({requestId})=>({action:'urgeTraining',mode:'check',requestId});

// Drive the normal enrolment, training, visiting and HTTP handlers without a
// listener or a file-backed database. Both room joins are private objects.
function game(t){
 let serial=7461050,time=start,paused=false;
 const now=()=>time,tick=n=>time+=n,actors=new Map(),notices=[],wallet=[];
 const store=createStore({filename:':memory:',now,accountNumber:()=>String(++serial),isDeploymentDraining:()=>paused,
  getLiveActor:(a,o={})=>{
   const c=actors.get(a);
   if(!c||o.sessionId&&o.sessionId!==c.sessionId)return null;
   return {server:c.server,scene:c.scene,owner:c.owner,teamId:c.teamId,...(o.dojoVisit?{dojoVisit:c.join}:{})};
  }});
 t.after(()=>store.close());
 const api=createApi({store,now,rateLimits:false,onKunta:(account,revision)=>notices.push([account,revision]),onProfile:p=>wallet.push(p)});
 function player(name){
  const {account}=store.createUser({name,passwordHash:'scrypt$kunta-urge-test'});
  const ctx=store.createSession(account);
  function enter(scene=room,server=1,owner=''){
   store.savePosition(account,{scene,server,visitOwner:owner});
   actors.set(account,{scene,server,owner,sessionId:ctx.sessionId,join:{id:randomUUID(),until:ctx.expiresAt}});
  }
  const k=()=>store.getKunta(account).kunta,act=b=>store.kuntaAction(account,b,ctx);
  const body=(action,fields={})=>({action,expectedRevision:k()?.revision??0,requestId:randomUUID(),...fields});
  const train=()=>act(body('startTraining',{courseId:1})).kunta.dojo.active;
  const claim=job=>act(body('claimTraining',{trainingId:job.id}));
  const see=other=>store.getSparring(account,{target:other.account},ctx).visit.venue;
  const prepare=other=>order(account,other.account,see(other).urge,actors.get(account).server);
  enter('midao');store.yinweiMissionAction(account,{action:'guard',missionId:1});act(body('enroll'));enter();
  async function http(value,status=200,suffix='',between){
   const get=typeof value==='string',raw=Buffer.from(JSON.stringify(value));
   async function* parts(){yield raw.subarray(0,1);between?.();yield raw.subarray(1);}
   const req=Object.assign(Readable.from(parts()),{method:get?'GET':'POST',
    url:'/api/kunta'+(get?value:'/action')+suffix,socket:{remoteAddress:'127.0.0.1'},headers:{
     host:'local.invalid',origin:'http://local.invalid',cookie:'box_session='+ctx.token,
     'content-type':'application/json','content-length':String(raw.length)}});
   let code,response;
   await api(req,{writeHead(n){code=n;},end(raw){response=JSON.parse(raw);this.writableEnded=true;}});
   assert.equal(code,status,response?.message);return response;
  }
  return {account,ctx,enter,k,act,body,train,claim,see,prepare,http};
 }
 function advance(...helpers){
  for(let n=0;n<9;n++){
   const jobs=helpers.map(p=>p.train());tick(hour);
   helpers.forEach((p,i)=>p.claim(jobs[i]));
  }
  helpers.forEach(p=>assert.equal(p.k().level,2));
 }
 return {store,actors,notices,wallet,player,advance,now,tick,pause:x=>paused=x};
}

test('督促 · 两人并发按余时递减，房主收到新期限后按时领取，客人和奖励均不变',async t=>{
 const x=game(t),a=x.player('松子'),b=x.player('月牙'),c=x.player('绿叶');
 x.advance(b,c);x.tick(6*hour+20*60000); // 23:20 in Beijing, finishes on the next day.
 const job=a.train(),before=a.k(),helpers=[b.k(),c.k()],profile=x.store.getProfile(a.account);
 const claim=a.body('claimTraining',{trainingId:job.id});
 assert.equal(job.endsAt-x.now(),hour);
 x.tick(20*60000);
 const view=await b.http('/sparring?target='+a.account+'&page=1&tab=recommended');
 const u=view.visit.venue.urge;
 assert.equal(u.state,'ready');assert.equal(u.endsAt,job.endsAt);assert.match(u.ticket,/^[a-f0-9]{32}$/);
 assert.ok(!view.visit.venue.kunta.dojo);
 const first=order(b.account,a.account,u),second=c.prepare(a);
 const results=await Promise.all([b.http(first),c.http(second),b.http(first)]);
 const writes=results.filter(r=>!r.replayed).sort((l,r)=>r.urge.endsAt-l.urge.endsAt);
 assert.equal(writes.length,2);assert.deepEqual(results[0].urge,results[2].urge);
 assert.deepEqual(writes.map(r=>[r.urge.beforeEndsAt-x.now(),r.urge.savedMs,r.urge.endsAt-x.now()]),
  [[2400000,120000,2280000],[2280000,114000,2166000]]);
 assert.ok(results.every(r=>!r.profile&&!r.kunta&&!r.kuntaUpdated));
 assert.deepEqual(x.notices,[[a.account,before.revision+1],[a.account,before.revision+2]]);
 assert.deepEqual(x.wallet,[]);
 const owner=(await a.http('')).kunta,actual=owner.dojo.active;
 assert.deepEqual(actual,{...job,endsAt:job.endsAt-234000,scheduledEndsAt:job.endsAt,savedMs:234000,urges:2});
 assert.deepEqual(owner,{...before,revision:before.revision+2,combat:{...before.combat,kuntaRevision:before.revision+2},dojo:{...before.dojo,active:actual}});
 assert.deepEqual([b.k(),c.k()],helpers);assert.deepEqual(x.store.getProfile(a.account),profile);
 assert.throws(()=>b.act({...first,requestId:randomUUID()}),error('USED'));
 assert.deepEqual(b.see(a).urge,{state:'used'});
 x.tick(1200000);assert.deepEqual(b.see(a).urge,{state:'used'});
 x.tick(965999);
 assert.throws(()=>a.act(claim),{code:'KUNTA_REVISION'});
 const collect=a.body('claimTraining',{trainingId:job.id});
 assert.throws(()=>a.act(collect),{code:'KUNTA_TRAINING_EARLY'});
 x.tick(1);
 const paid=a.act(collect);
 assert.equal(paid.kunta.dojo.active,null);assert.equal(paid.profile.coins,profile.coins+120);
 assert.deepEqual([paid.kunta.dojo.popularity,paid.kunta.totalXp,paid.kunta.dojo.bands],[2,12,5]);
 assert.deepEqual(a.act(collect).trainingReceipt,paid.trainingReceipt);
 const next=a.train();assert.notEqual(next.id,job.id);
 assert.equal(b.act(first).replayed,true);assert.deepEqual(a.k().dojo.active,next);
 assert.equal(b.act(b.prepare(a)).urge.savedMs,180000);
});

test('督促 · 同级、旧打坐、跨场、换站、掉线、屏蔽、作客和过期预览都不能新写',t=>{
 const x=game(t),a=x.player('檀木'),b=x.player('雪山'),c=x.player('小夕');
 x.advance(b);
 assert.equal(b.see(a).urge.state,'idle');assert.equal(b.see(b).urge,undefined);
 const m=x.store.getMeditation(a.account,a.ctx).meditation;
 a.act({action:'meditate',mode:'start',id:null,server:1,ticket:m.ticket,expectedRevision:m.revision,requestId:randomUUID(),confirmed:true});
 assert.deepEqual(b.see(a).urge,{state:'idle'});
 const job=c.train(),q=b.prepare(c);
 assert.deepEqual(a.see(c).urge,{state:'level'});
 assert.throws(()=>a.act(q),error('ROOM'));
 assert.throws(()=>a.act({...q,owner:a.account}),error('STALE'));
 assert.throws(()=>x.store.kuntaAction(b.account,q,{}),error('ROOM'));
 assert.throws(()=>b.act({...q,target:a.account}),error('STALE'));
 b.see(a);assert.throws(()=>b.act(q),error('STALE'));
 const move=b.prepare(c);
 c.enter(room,2);assert.throws(()=>b.act(move),error('AWAY'));
 assert.deepEqual(b.see(c).urge,{state:'away'});
 c.enter();assert.throws(()=>b.act(move),error('STALE'));
 const leave=b.prepare(c);c.enter('1');assert.throws(()=>b.act(leave),error('AWAY'));
 c.enter();assert.throws(()=>b.act(leave),error('STALE'));
 const visitor=b.prepare(c);b.enter('1');assert.throws(()=>b.act(visitor),error('ROOM'));
 b.enter();assert.throws(()=>b.act(visitor),error('STALE'));
 const meet=b.prepare(c);
 for(const person of [b,c]){
  const fail=person===b?'ROOM':'AWAY',id=person.account,old=x.actors.get(id);
  x.actors.delete(id);assert.throws(()=>b.act(meet),error(fail));
  for(const change of [{owner:a.account},{teamId:123},{scene:'home'},{server:2},{join:{...old.join,until:x.now()}}]){
   x.actors.set(id,{...old,...change});assert.throws(()=>b.act(meet),error(fail));
  }
  x.actors.set(id,old);
 }
 for(const [one,other] of [[b,c],[c,b]]){
  x.store.blockFriend(one.account,other.account);
  assert.throws(()=>b.act(meet),error('AWAY'));
  assert.throws(()=>b.see(c),{code:'KUNTA_VISIT_UNAVAILABLE'});
  x.store.unblockFriend(one.account,other.account);
 }
 const expired=b.prepare(c);x.tick(hour-19);
 assert.throws(()=>b.act(expired),error('ENDED'));
 assert.deepEqual(b.see(c).urge,{state:'ended'});assert.deepEqual(c.k().dojo.active,job);
 assert.equal(b.act(check(expired)).urge,null);
});

test('督促 HTTP · 原单核验不补交，不追访对方，重登断线、停写和同号冲突均可分辨',async t=>{
 const x=game(t),a=x.player('春水'),b=x.player('晚风');
 x.advance(b);const job=a.train(),q=b.prepare(a);
 for(const patch of [{owner:b.account,target:b.account},{server:'1'},{server:0},{target:1234567},{trainingId:''},
   {requestId:'x'},{confirmed:false},{confirmed:undefined},{coins:0},{savedMs:60000},{mode:'check'}])
  assert.throws(()=>b.act({...q,...patch}),error('FORM'));
 assert.throws(()=>b.act({...check(q),target:a.account}),error('FORM'));
 assert.throws(()=>b.act({...q,ticket:'f'.repeat(32)}),error('STALE'));
 await b.http(q,400,'?force=1');
 x.pause(true);await b.http(q,503);
 assert.deepEqual(await b.http(check(q)),{urge:null,replayed:false,serverTime:x.now()});
 assert.deepEqual(a.k().dojo.active,job);
 x.pause(false);
 const oldId=b.ctx.token;
 await b.http(q,401,'',()=>x.store.deleteSession('box_session='+oldId));
 Object.assign(b.ctx,x.store.createSession(b.account));b.enter();
 await b.http(q,409);assert.equal((await b.http(check(q))).urge,null);
 const fresh=b.prepare(a);x.tick(1);
 const paid=await b.http(fresh);
 assert.equal(paid.urge.savedMs,179999);assert.equal(paid.urge.at,x.now());
 const deadline=paid.urge.endsAt;
 assert.equal(a.k().dojo.active.endsAt,deadline);
 for(const change of [{ticket:'a'.repeat(32)},{requestId:fresh.requestId.replaceAll('-','')},{server:3}])
  assert.throws(()=>b.act({...fresh,...change}),error('CONFLICT'));
 assert.equal((await a.http(check(fresh))).urge,null);
 Object.assign(b.ctx,x.store.createSession(b.account));b.enter(room,12);x.actors.delete(a.account);
 x.pause(true);x.tick(3000);
 const reply={urge:paid.urge,replayed:true,serverTime:x.now()};
 assert.deepEqual(await b.http(check(fresh)),reply);assert.deepEqual(await b.http(fresh),reply);
 assert.equal(x.notices.length,1);assert.equal(a.k().dojo.active.endsAt,deadline);
 b.enter('1');assert.throws(()=>b.act(check(fresh)),error('ROOM'));
});

test('督促 · 历史原场次、正式师父和今日师父、提交时重判、回滚与重建后收功',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 const host='7689301',guest='7689302',ctx={sessionId:'helper-session'},trainingId=randomUUID();
 const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
 db.exec(`CREATE TABLE kunta_state(account TEXT PRIMARY KEY,data TEXT);
  CREATE TABLE kunta_actions(account TEXT,request_id TEXT,fingerprint TEXT,result TEXT,created_at INTEGER,PRIMARY KEY(account,request_id));
  CREATE TABLE social_blocks(actor TEXT,target TEXT);
  CREATE TABLE kunta_mentors(pupil TEXT PRIMARY KEY,master TEXT);
  CREATE TABLE kunta_dojo_titles(dojo TEXT PRIMARY KEY,champion TEXT,earned_day INTEGER);
  INSERT INTO kunta_actions VALUES('7689302','old','x','{"trainingReceipt":{"courseId":1}}',1);`);
 const nominal={id:trainingId,courseId:1,startedAt:start,endsAt:start+hour};
 for(const [account,data] of [[host,{revision:4,totalXp:0,dojo:{active:nominal}}],[guest,{revision:2,totalXp:100}]])
  run('INSERT INTO kunta_state VALUES(?,?)',account,JSON.stringify(data));
 const actor=account=>({account,server:1,scene:room,coins:0}),joins=new Map([host,guest].map(a=>[a,{id:randomUUID(),until:start+2*hour}]));
 const getLiveActor=a=>({...actor(a),dojoVisit:joins.get(a)});
 let clock=start+hour-20,school;
 function raw(a){return JSON.parse(one('SELECT data FROM kunta_state WHERE account=?',a).data);}
 function read(a){
  const v=raw(a);
  if(v.dojo?.active)Object.defineProperty(v,'urgeProgress',{get:()=>school.total(a,v.dojo.active.id)});
  return v;
 }
 const write=(a,v)=>run('UPDATE kunta_state SET data=? WHERE account=?',JSON.stringify(v),a);
 const reopen=()=>createTrainingUrges({db,one,run,read,write,actor,getLiveActor,day:()=>123,now:()=>clock,
  transaction:fn=>{db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}}});
 school=reopen();
 const show=()=>{const venue={account:host};school.offer(guest,venue,ctx);return venue.urge;};
 const call=q=>school.act(guest,q,ctx);
 const view=()=>dojoView(read(host),actor(host),clock).active;
 const claim=()=>dojoAction(read(host),actor(host),{action:'claimTraining',trainingId},{now:()=>clock,addXp:(_,v)=>v,persist(){}});
 assert.deepEqual(view(),nominal);
 const early=order(guest,host,show());
 run('INSERT INTO kunta_mentors VALUES(?,?)',host,guest);
 assert.throws(()=>call(early),error('MASTER'));assert.deepEqual(show(),{state:'master'});
 run('UPDATE kunta_mentors SET master=NULL');
 run('INSERT INTO kunta_dojo_titles VALUES(?,?,123)',host,guest);
 assert.deepEqual(show(),{state:'master'});
 run("UPDATE kunta_mentors SET master='7689303'");assert.equal(show().state,'ready');
 run('UPDATE kunta_mentors SET master=NULL');run('UPDATE kunta_dojo_titles SET earned_day=122');
 const q=order(guest,host,show());
 write(guest,{totalXp:99});assert.throws(()=>call(q),error('LEVEL'));
 write(guest,{totalXp:100});
 db.exec("CREATE TRIGGER stop BEFORE UPDATE ON kunta_state BEGIN SELECT RAISE(ABORT,'test rollback'); END");
 assert.throws(()=>call(q),/test rollback/);
 db.exec('DROP TRIGGER stop');
 assert.equal(call(check(q)).urge,null);assert.deepEqual(view(),nominal);assert.equal(raw(host).revision,4);
 const accepted=call(q);
 assert.equal(accepted.urge.savedMs,1);assert.deepEqual(raw(host).dojo.active,nominal);
 school=reopen();
 assert.equal(call(q).replayed,true);assert.equal(view().endsAt,nominal.endsAt-1);
 clock+=18;assert.throws(claim,{code:'KUNTA_TRAINING_EARLY'});
 clock++;assert.equal(claim().receipt.trainingId,trainingId);
 run("UPDATE kunta_actions SET result=json_set(result,'$.urge.savedMs',2) WHERE request_id=?",q.requestId);
 assert.throws(claim,error('DATA'));
 run("UPDATE kunta_state SET data=json_set(data,'$.dojo.active.endsAt',?) WHERE account=?",nominal.endsAt-1,host);
 assert.throws(view,{code:'KUNTA_TRAINING_STATE'});
});
