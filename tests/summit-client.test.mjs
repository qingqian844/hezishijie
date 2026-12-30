import test from 'node:test';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {sceneActivity} from './helpers/scene-activity.mjs';
import {initialAngle} from '../public/legacy/canvas/kung-fu/palm-drill.mjs';
import {begin,step,ledges,mountain as R} from '../public/legacy/canvas/kung-fu/summit-motion.mjs';
import {proof,readProof,validReply,awardLine} from '../public/legacy/canvas/kung-fu/summit-records.mjs';

function setup(t){
 const {store,actors,player,tick}=sceneActivity(t),p=player('听雪','9'),owner=p.account;
 const team=()=>store.teamAction(owner,{action:'create',name:'远山堂',announcement:'踏雪'});
 const send=body=>JSON.parse(JSON.stringify(store.ironPalmAction(owner,body,p.context)));
 const call=(action,fields={},pending)=>{
  const server=actors.get(owner).server,body={action,owner,server,...fields};
  if(!['summitCheck','summitView'].includes(action)){
   body.requestId=randomUUID();pending=proof(body);
   assert.deepEqual(readProof(JSON.stringify(pending),owner),pending);
  }
  const data=send(body),options={owner,server,action,pending};
  assert.equal(validReply(data,options),true);
  return {data,body,options,s:data.summit,r:data.summitReceipt};
 };
 const view=()=>call('summitView').s;
 const start=()=>{
  const {ticket}=store.getIronPalm(owner,p.context).palm,{day,serial}=view();
  return call('summitStart',{day,serial,ticket,turns:Array(initialAngle(ticket)).fill(-1)});
 };
 const next=()=>{
  const a=view().active,{seed,zone,runId}=a,s=begin(seed,zone,20),moves=[];
  while(!s.end){
   const x=ledges(seed,zone,s.phase+s.tick)[s.from+1].x;
   if(s.target!==x)moves.push([s.tick,x]);step(s,x);
  }
  tick(Math.ceil(s.tick*1000/R.hz));
  return call('summitStep',{zone,runId,frames:s.tick,phase:s.phase,moves});
 };
 const check=({options:{pending}})=>call('summitCheck',{requestId:pending.requestId},pending);
 const climb=()=>{start();next();next();return next();};
 return {p,team,view,call,check,start,next,climb,wait:tick};
}
function wrong({data,options},...changes){
 for(const change of changes){
  const d=structuredClone(data);change(d,d.summit,d.summitReceipt);
  assert.equal(validReply(d,options),false,String(change));
 }
}
test('轻功验单 · 不把转盘、路径、确认值或别人的核单信息留在会话凭条',t=>{
 const {start,next,check,view,call}=setup(t);
 const a=start(),b=next(),s=view(),c=call('summitQuit',{runId:s.active.runId,zone:1,confirmed:true});
 for(const run of [a,b,c]){
  const {options:{pending,owner}}=run;
  assert.deepEqual(check(run).r,run.r);
  assert.equal(readProof(JSON.stringify(run.body),owner),null);
  assert.equal(readProof(JSON.stringify(pending),'另一账号'),null);
  for(const patch of [{server:0},{action:'record'},{requestId:'x'},{moves:[]},{day:'2026-02-30'}]){
   assert.equal(readProof(JSON.stringify({...pending,...patch}),owner),null);
  }
 }
 assert.equal(readProof('{"bad"',a.options.owner),null);
 wrong(a,(d,s,r)=>s.active.seed=-1,(d,s,r)=>s.active.jumps=1,(d,s,r)=>s.active.zone=1);
 wrong(b,(d,s,r)=>r.frames++,(d,s,r)=>r.runId=randomUUID(),(d,s,r)=>r.points=5,(d,s,r)=>s.active.boosts++);
 wrong(c,(d,s,r)=>r.zone++,(d,s,r)=>r.origin=null);
});
test('轻功验单 · 原站登顶后换站查旧单，新练习不回退，不把用户、日期或贡献串到账',t=>{
 const {p,team,climb,check,start}=setup(t);team();const r=climb();
 assert.match(awardLine(r.r),/远山堂 · 堂贡献 \+5/);
 wrong(r,(d,s)=>s.latest.points=0,(d,s)=>s.latest.requestId=randomUUID(),(d,s)=>s.today.points=10,
  (d,s)=>s.member.daily=s.cap+1,(d,s)=>s.owner='别人',(d,s)=>s.finished++,
  (d,s,r)=>r.teamName='别的堂',(d,s,r)=>r.source='donate',(d,s,r)=>r.zone=0,
  (d,s,r)=>r.result='practice',(d,s,r)=>r.server++,(d,s,r)=>r.startDay='2000-01-01',
  d=>d.profile.scene='1',d=>d.profile.visitOwner='别人',d=>d.profile.server++,d=>d.profile.account='别人',
  d=>d.receipt.changed=true,d=>d.receipt.action='record');
 p.visit('9',2);const read=check(r);
 assert.deepEqual(read.r,r.r);assert.equal(read.s.server,2);
 wrong(read,d=>d.replayed=false,(d,s,r)=>r.server=2);
 const active=start();assert.equal(check(r).s.active.runId,active.s.active.runId);
});
test('轻功验单 · 未入堂自由练习没有堂名或到账金额，封顶仍可看到登顶成绩',t=>{
 const {team,climb,check,call,start}=setup(t);
 const first=climb(),pending={...first.options.pending,requestId:randomUUID()};
 const empty=call('summitCheck',{requestId:pending.requestId},pending);
 assert.equal(empty.r,null);wrong(empty,d=>d.replayed=true);
 assert.match(awardLine(first.r),/未入堂/);assert.equal(first.r.points,0);
 wrong(first,(d,s,r)=>r.points=5,(d,s,r)=>r.teamName='新堂');
 team();climb();climb();const last=climb();assert.equal(last.r.points,0);
 assert.match(awardLine(last.r),/已满 10 点/);check(first);
 assert.equal(start().s.active.eligibility,'full');
});
test('轻功验单 · 留在黄兔上连续救回，过区及登顶的统计可查单、换站和重开',t=>{
 const {team,p,start,view,next,check,call,wait}=setup(t);
 function rebound(times){
  const {seed,zone,runId}=view().active,extra=57*times,frames=188+extra;
  const moves=[[0,250],[36,381],[72,258],[108+extra,139],[152+extra,279]];
  if((seed+zone)&1)for(const point of moves)point[1]=R.width-point[1];
  wait(Math.ceil(frames*1000/R.hz));
  return call('summitStep',{zone,runId,phase:20,frames,moves});
 }
 const counts=s=>[s.jumps,s.boosts,s.rescues];
 team();start();const first=rebound(5);
 assert.deepEqual(counts(first.r),[10,6,5]);
 assert.deepEqual(check(first).r,first.r);
 assert.deepEqual(counts(view().active),[10,6,5]);
 wrong(first,(d,s,r)=>s.active.boosts=r.boosts=r.jumps+1,
  (d,s,r)=>s.active.rescues=r.rescues=r.jumps+1);
 next();next();start();next();next();
 const last=rebound(13);
 assert.deepEqual(counts(last.r),[28,16,13]);
 p.visit('9',2);
 assert.deepEqual(check(last).r,last.r);
 assert.deepEqual(counts(view().latest),[28,16,13]);
 assert.equal(view().today.points,10);
 assert.equal(start().s.active.zone,0);
 assert.deepEqual(counts(view().latest),[28,16,13]);
});
