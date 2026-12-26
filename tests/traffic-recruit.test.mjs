import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {magicCount} from '../server/magic-catalog.mjs';
import {recruitmentPeriod} from '../server/traffic-recruit.mjs';
import {trafficStop} from '../public/legacy/canvas/duty/stops.mjs';

const day=86400000,start=Date.parse('2012-07-05T00:00:00+08:00');
const close=start+7*day,announce=start+8*day,duty=start+9*day,end=start+14*day;
const units=p=>magicCount(p.inventory.items,'16010');
const flags=p=>p.inventory.caps.filter(r=>r?.[0]==='10035');
const refused=(f,code)=>assert.throws(f,{code:'TRAFFIC_RECRUIT_'+code});
function setup(t){
 let paused=false;
 const x=sceneActivity(t,{isDeploymentDraining:()=>paused}),{player,db,store,now,tick}=x;
 const at=time=>tick(time-now());
 at(start-1);
 const a=player('松塔','7'),b=player('石榴','5');
 at(start);const late=player('暮云','1');
 function age(p,ms=576000000){
  db.prepare('INSERT OR REPLACE INTO citizen_growth(account,bonus_ms) VALUES(?,?)').run(p.account,ms);
 }
 age(a);age(b);age(late);
 const read=(p=a)=>store.getTrafficRecruit(p.account,p.context).recruit;
 const send=(cmd,p=a)=>store.trafficRecruitAction(p.account,cmd,p.context);
 function command(action,p=a){
  const {account:owner,server,ticket,start}=read(p);
  return {action,server,ticket,start,owner,requestId:randomUUID(),confirmed:true};
 }
 const apply=(p=a,post='7')=>({...command('apply',p),pledge:true,reason:0,post});
 function answer(p=a){
  const {exam,entry}=read(p);
  const signs=trafficStop(entry.post).items;
  return {...command('exam',p),answers:exam.clues.map(text=>signs.find(r=>r[2]===text)[0])};
 }
 function enter(p=a,post='7'){
  send(apply(p,post),p);send(answer(p),p);
 }
 const wall=(p=a)=>store.getMedals(p.account,p.context).wall;
 const act=(action,p=a,extra={})=>store.medalsAction(p.account,{action,id:'10035',requestId:randomUUID(),
   ticket:wall(p).ticket,...extra},p.context);
 const change=(fn,p=a)=>{
  const state=p.profile();fn(state);
  db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(state),p.account);
 };
 return {...x,a,b,late,age,read,send,at,command,apply,answer,enter,wall,act,change,pause:v=>paused=v};
}

test('暑期小交警 · 报名、评审、公布和任职按北京零点切换，年末余日并入最后一轮',t=>{
 const {at,read}=setup(t);
 assert.deepEqual(recruitmentPeriod(start),{start,close,announce,duty,end,phase:'apply',annual:true});
 for(const [instant,phase] of [[close-1,'apply'],[close,'review'],[announce,'result'],[duty,'duty'],[end-1,'duty']]){
  at(instant);assert.equal(read().phase,phase);
 }
 at(end);assert.equal(read().start,end);assert.equal(read().annual,false);
 for(const yr of [2013,2016,2027,2028]){
  const first=Date.UTC(yr,6,5)-28800000;
  const v=recruitmentPeriod(first-1);
  assert.equal(v.end,first);assert.equal(v.phase,'duty');
  assert.equal(recruitmentPeriod(first).annual,true);
 }
});
test('暑期小交警 · 盒龄差一毫秒、未确认约定、资料不同步和多报都不通过',t=>{
 const x=setup(t),{age,a,b,read,send,apply,at,actors,pause}=x;
 age(a,575999999);refused(()=>send(apply()),'AGE');
 age(a);
 const cmd=apply();
 for(const input of [{confirmed:false},{name:'代填'},{cameras:90},{post:7},{reason:'1'},
    {post:'constructor'},{post:'4'},{pledge:false},{reason:4},{answers:[]},{requestId:4}]){
  assert.throws(()=>send({...cmd,...input}),{status:400});
 }
 refused(()=>send(cmd,b),'ROOM');
 actors.get(a.account).owner=b.account;refused(()=>send(cmd),'ROOM');
 a.visit('1',20);refused(()=>send(cmd),'ROOM');
 a.visit('1',1);pause(true);refused(()=>send(cmd),'PAUSE');pause(false);
 assert.equal(read().entry,null);assert.equal(units(a.profile()),0);
 const v=send(cmd);
 assert.equal(v.receipt.quantity,10);assert.equal(v.receipt.item,'16010');
 assert.equal(v.recruit.entry.reason,0);assert.equal(read(b).entry,null);
 const prior=send(cmd);assert.equal(prior.replayed,true);assert.deepEqual(prior.receipt,v.receipt);
 refused(()=>send({...cmd,post:'1'}),'CONFLICT');
 refused(()=>send({...cmd,requestId:randomUUID()}),'STALE');
 refused(()=>send(apply()),'DUPLICATE');
 const old=apply(b);
 at(close);refused(()=>send(old,b),'DATE');
 at(end);assert.deepEqual(send(cmd).receipt,v.receipt);assert.equal(read().entry,null);
 assert.equal(units(a.profile()),10);
});
test('暑期小交警 · 7 月 5 日注册也能参评，当期没有报名礼，晚一期满足注册条件',t=>{
 const {send,apply,late,read,at}=setup(t);
 assert.equal(read(late).early,false);
 const v=send(apply(late,'1'),late);
 assert.equal(v.receipt.quantity,0);assert.equal(v.profile,undefined);assert.equal(v.recruit.entry.post,'1');
 assert.equal(units(late.profile()),0);
 at(end);assert.equal(read(late).early,true);assert.equal(read(late).previous.cameras,0);
 assert.equal(send(apply(late,'5'),late).receipt.quantity,10);
});
test('暑期小交警 · 三道题交卷后保密，公布时可查成绩，未考和未入选都保留报名礼',t=>{
 const {a,b,enter,read,send,answer,at,apply,command}=setup(t);
 send(apply());const cmd=answer();
 assert.equal(new Set(cmd.answers).size,3);
 refused(()=>send({...cmd,answers:[...cmd.answers.slice(0,2),'forest']}),'ANSWERS');
 cmd.answers[2]=cmd.answers[0];
 const result=send(cmd);
 assert.equal(result.recruit.entry.score,null);assert.equal(result.recruit.entry.selected,null);
 assert.equal(result.recruit.exam,undefined);assert.ok(!('score' in result.receipt));
 assert.ok(send(cmd).replayed);
 refused(()=>send({...command('exam'),answers:cmd.answers}),'EXAM');
 send(apply(b,'5'),b);
 const late=answer(b);at(close);refused(()=>send(late,b),'DATE');
 at(announce-1);assert.equal(read().entry.selected,null);
 at(announce);assert.equal(read().entry.score,2);assert.equal(read().entry.selected,false);
 assert.equal(read(b).entry.tested,false);assert.equal(read(b).entry.selected,false);
 at(duty);for(const p of [a,b]){
  refused(()=>send(command('collect',p),p),'UNIFORM');
  assert.equal(units(p.profile()),10);assert.equal(flags(p.profile()).length,0);
 }
 at(end);assert.equal(read().previous.score,2);assert.equal(read().entry,null);
 enter();assert.equal(units(a.profile()),20);
});

test('暑期小交警 · 领帽另行佩戴，指路领薪后到期收回，隔期重试不会多发一顶',t=>{
 const {a,at,send,enter,command,read,act,store,wall}=setup(t);
 enter();at(announce);
 assert.equal(read().entry.score,3);assert.ok(read().entry.selected);
 refused(()=>send(command('collect')),'DATE');
 at(duty);
 const order=command('collect'),got=send(order);
 assert.deepEqual(flags(got.profile),[['10035','小红旗',0,end,'traffic-term-v1']]);
 assert.equal(got.profile.outfit.hat,'default');
 assert.equal(send(order).replayed,true);
 refused(()=>send(command('collect')),'UNIFORM');
 act('uniform');const ctx={...a.context,scene:'7',server:1};
 assert.equal(store.trafficShift(a.account,ctx),end);
 store.recordTrafficCredit(a.account,ctx);
 assert.equal(wall().trafficPay.status,'ready');
 const slip=wall().trafficPay;
 const pay=act('wage',a,{day:slip.day,ticket:slip.ticket});
 assert.equal(pay.profile.coins,3300);
 at(end-1);assert.equal(a.profile().outfit.hat,'10035');
 at(end);
 assert.equal(a.profile().outfit.hat,'default');assert.deepEqual(flags(a.profile()),[]);
 assert.equal(wall().trafficPay,undefined);assert.ok(store.hasTrafficCredit(a.account));
 assert.throws(()=>store.recordTrafficCredit(a.account,ctx),{code:'MEDAL_SCENE'});
 const seen=send(order);
 assert.ok(seen.replayed);assert.deepEqual(seen.receipt,got.receipt);
 assert.equal(seen.recruit.previous.uniform,'loan');assert.deepEqual(flags(seen.profile),[]);
 assert.equal(seen.profile.coins,3300);assert.equal(units(seen.profile),10);
 a.visit('1');act('signup',a,{answers:['queue','kind','guide']});
 assert.equal(flags(a.profile())[0][4],'traffic-v1');
});
test('暑期小交警 · 车站旧帽可确认沿用，不改写物品来源，不借出第二顶，也不随任期收回',t=>{
 const {a,at,act,enter,read,send,command,store}=setup(t);
 a.visit('1');act('signup',a,{answers:['queue','kind','guide']});act('uniform');
 const old=flags(a.profile());assert.equal(old.length,1);
 enter(a,'1');at(duty);assert.equal(read().permanent,true);
 const r=send(command('collect'));
 assert.equal(r.receipt.uniform,'kept');assert.equal(r.receipt.expires,null);assert.ok(!r.profile);
 assert.deepEqual(flags(a.profile()),old);
 at(end);assert.deepEqual(flags(a.profile()),old);assert.equal(a.profile().outfit.hat,'10035');
 assert.equal(store.trafficShift(a.account,{...a.context,scene:'1',server:1}),Infinity);
 assert.equal(read().previous.uniform,'kept');assert.equal(units(a.profile()),10);
});
test('暑期小交警 · 旧存档同号混放只还借帽，其他号码和来源不误收',t=>{
 const {a,at,act,enter,send,command,change}=setup(t);
 enter();at(duty);send(command('collect'));act('uniform');
 const old=['10035','小红旗',0,'Infinity','traffic-v1'],other=['10122','另一顶',0,end,'traffic-term-v1'];
 change(p=>p.inventory.caps.push(old,other));
 at(end);assert.deepEqual(flags(a.profile()),[old]);assert.equal(a.profile().outfit.hat,'10035');
 assert.deepEqual(a.profile().inventory.caps.at(-1),other);
});
test('暑期小交警 · 恐龙岛海滩报名和领取都要核实密使资格，过期后不能沿用旧凭条',t=>{
 const {a,at,enter,store,read,apply,send,command}=setup(t);
 assert.equal(read().island,false);refused(()=>send(apply(a,'dinosaur')),'ISLAND');
 const stale=apply(a,'dinosaur');
 a.visit('4');
 const {day:date,slot,ticket}=store.getDreamTrial(a.account,a.context).trial;
 const pass=store.dreamTrialAction(a.account,{action:'claim',confirmed:true,day:date,slot,ticket,requestId:randomUUID()},a.context);
 assert.ok(read().island);refused(()=>send(stale),'STALE');
 enter(a,'dinosaur');
 assert.equal(read().entry.post,'dinosaur');assert.equal(units(a.profile()),10);
 at(Math.max(duty,pass.receipt.expiresAt));assert.equal(read().island,false);
 refused(()=>send(command('collect')),'ISLAND');
 assert.equal(read().entry.uniform,null);
});

test('暑期小交警 · 相机容量、帽柜容量、保存中断不吞报名和领奖资格',t=>{
 const {a,db,change,read,send,apply,answer,command,at}=setup(t);
 const cmd=apply();
 change(p=>p.inventory.items=[['照相机','16010',3,999991]]);
 refused(()=>send(cmd),'BAG');assert.equal(read().entry,null);
 change(p=>p.inventory.items[0][3]=2);
 const stop=()=>db.exec("CREATE TRIGGER no_receipt BEFORE INSERT ON traffic_recruit_actions BEGIN SELECT RAISE(ABORT,'no-receipt');END");
 const resume=()=>db.exec("DROP TRIGGER no_receipt");
 stop();assert.throws(()=>send(cmd),/no-receipt/);
 assert.equal(units(a.profile()),2);assert.equal(read().entry,null);resume();
 send(cmd);assert.equal(units(a.profile()),12);send(answer());at(duty);
 const order=command('collect');
 const old=a.profile().inventory.caps;
 change(p=>p.inventory.caps=Array.from({length:10000},()=>['hat','盒帽']));
 refused(()=>send(order),'BAG');assert.equal(read().entry.uniform,null);
 change(p=>p.inventory.caps=old);stop();assert.throws(()=>send(order),/no-receipt/);
 assert.equal(flags(a.profile()).length,0);assert.equal(read().entry.uniform,null);resume();
 send(order);assert.equal(flags(a.profile()).length,1);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
test('暑期小交警 HTTP · 报名和领帽同时重试各只入账一次，照相机实际拍照后重试不补回',async t=>{
 const x=setup(t),{a,b,at,apply,answer,command,send,store}=x,updates=[];
 const req=await activityApi(t,x,{onProfile:p=>updates.push(p.revision)});
 const get='tuitui/recruit',act=get+'/action',cmd=apply();
 assert.equal((await req(null,get)).status,401);
 assert.equal((await req(a,get)).recruit.level,16);
 assert.equal((await req(b,act,cmd)).status,409);
 assert.equal((await req(a,act,{...cmd,id:'10035'})).status,400);
 async function twice(body){
  const r=await Promise.all([req(a,act,body),req(a,act,body)]);
  assert.deepEqual(r.map(v=>v.status),[200,200]);
  assert.deepEqual(r.map(v=>v.replayed).sort(),[false,true]);
  assert.deepEqual(r[0].receipt,r[1].receipt);
  return r[0];
 }
 const got=await twice(cmd);assert.equal(units(got.profile),10);
 assert.deepEqual(updates,[a.profile().revision]);
 assert.equal((await req(b,get)).recruit.entry,null);
 const {account,server,scene,skin,outfit:{hat}}=a.profile();
 const shot={action:'shoot',requestId:randomUUID(),account,server,scene,hat,skin,x:452,y:476,direction:3,zoom:2,frame:'sea'};
 assert.equal((await req(a,'camera/action',shot)).remaining,9);
 const recheck=await req(a,act,cmd);assert.ok(recheck.replayed);assert.equal(units(recheck.profile),9);
 assert.equal((await twice(answer())).recruit.entry.tested,true);
 at(duty);const cap=command('collect');
 assert.equal((await req(a,act,cap)).status,401);
 Object.assign(a.context,store.createSession(account));a.visit(scene,server);
 updates.length=0;
 assert.equal((await twice(cap)).receipt.id,'10035');
 assert.equal(flags(a.profile()).length,1);assert.deepEqual(updates,[a.profile().revision]);
 assert.equal(a.profile().coins,3000);assert.equal(units(a.profile()),9);
 assert.equal(send(cmd).replayed,true);
});
