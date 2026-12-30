import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {brickTrial} from './helpers/brick-trial.mjs';
import {proof,readProof,validReply,awardLine} from '../public/legacy/canvas/kung-fu/brick-records.mjs';

function trial(t){
 const x=brickTrial(t),{owner,actors,form,send}=x;
 const run=(body,prior)=>{
  const pending=prior||(!['brickView','brickCheck'].includes(body.action)?proof(body):null);
  const options={owner,action:body.action,pending,server:actors.get(owner).server};
  if(body.action==='brickStep')options.pattern=x.view().active?.pattern;
  const data=JSON.parse(JSON.stringify(send(body)));
  assert.equal(validReply(data,options),true);
  return {body,options,data,s:data.brick,r:data.brickReceipt};
 };
 const check=q=>run(form('brickCheck',{requestId:q.body.requestId}),q.options.pending);
 const start=()=>run(x.start()),strike=()=>run(x.stage()),cancel=()=>run(x.cancel());
 const finish=()=>{start();strike();strike();return strike();};
 return {...x,run,start,strike,check,cancel,finish};
}
function bad({data,options},...changeFns){
 for(const alter of changeFns){
  const d=structuredClone(data);alter(d,d.brick,d.brickReceipt);
  assert.equal(validReply(d,options),false,String(alter));
 }
}

test('硬功核单 · 会话凭条只保存当前动作必要信息，排除转盘票和他人的单号',t=>{
 const {create,owner,start,strike,cancel,check}=trial(t);
 create();
 const s=start(),a=strike(),c=cancel();
 assert.equal(s.options.pending.ticket,undefined);assert.equal(s.options.pending.turns,undefined);
 assert.equal(c.options.pending.confirmed,undefined);
 assert.deepEqual(a.options.pending.point,a.r.point);
 for(const q of [s,a,c]){
  const b=q.options.pending;
  assert.deepEqual(readProof(JSON.stringify(b),owner),b);assert.deepEqual(check(q).r,q.r);
  for(const p of [{requestId:''},{action:'summitStep'},{owner:'另一人'},{server:0},{day:'2026-02-30'},{ticket:'x'},{point:[20.5,-2]}]){
   assert.equal(readProof(JSON.stringify({...b,...p}),owner),null);
  }
 }
 bad(s,(d,k)=>k.active.pattern='wrong',(d,k)=>k.active.zone=2,(d,k)=>k.active.server=0);
 bad(a,(d,k)=>k.active.zone=2,(d,k)=>k.active.runId=randomUUID(),(d,k,r)=>r.zone=2,(d,k,r)=>r.point[0]++);
 bad(c,(d,k,r)=>r.points=2,(d,k,r)=>r.result='credited');
});

test('硬功核单 · 三个贡献项、实际落点、回执归属、档期和站台须一致',t=>{
 const {create,p,finish,check,start}=trial(t);
 create();const q=finish();
 assert.match(awardLine(q.r),/听风堂 · 堂贡献 \+2/);
 bad(q,d=>d.profile.scene='1',d=>d.profile.account='别的账号',d=>d.profile.visitOwner='访客',d=>d.profile.server++,
   d=>d.receipt.changed=true,d=>d.receipt.action='summitStep',
   (d,k)=>k.member.total++,(d,k)=>k.day='2026-12-11',(d,k)=>k.member.name='其他堂',(d,k)=>k.title='铁砂掌',(d,k)=>k.count=2,(d,k)=>k.cap=0,(d,k)=>k.lightDaily=4,(d,k)=>k.today.points=4,
   (d,k)=>k.finished++,(d,k)=>k.member.daily=11,(d,k)=>k.latest.teamName='别的堂',
   (d,k,r)=>r.pattern='x',(d,k,r)=>r.zone--,(d,k,r)=>r.point=[0,0],(d,k,r)=>r.source='light-summit',
   (d,k,r)=>r.day='2026-02-30',(d,k,r)=>r.startDay='2020-01-01',(d,k,r)=>r.totalAfter=-2,
   (d,k,r)=>r.points=4,(d,k,r)=>r.server++,(d,k,r)=>r.result='practice');
 p.visit('9',2);const r=check(q);
 assert.equal(r.r.server,1);assert.equal(r.s.server,2);assert.deepEqual(r.r,q.r);
 bad(r,d=>d.replayed=false,(d,k,r)=>r.server=2);
 const b=start();assert.equal(check(q).s.active.runId,b.s.active.runId);
});

test('硬功核单 · 未找到只读单、自由练习、封顶与跨日说明均不显示新增贡献',t=>{
 const {create,now,tick,form,run,start,strike,finish,check}=trial(t);
 const q=finish();assert.match(awardLine(q.r),/没有入堂/);assert.equal(q.r.points,0);
 const pending={...q.options.pending,requestId:randomUUID()};
 const blank=run(form('brickCheck',{requestId:pending.requestId}),pending);
 assert.equal(blank.r,null);bad(blank,d=>d.replayed=true);
 create();finish();finish();
 const cap=finish();assert.equal(cap.r.points,0);assert.match(awardLine(cap.r),/已满 4 点/);
 start();strike();strike();tick(Date.parse('2026-12-11T00:00:05+08:00')-now());
 const late=strike();assert.equal(late.r.points,0);assert.match(awardLine(late.r),/北京零点/);
 assert.match(awardLine(cap.r,late.s.day),/当天已满/);
 assert.deepEqual(check(cap).r,cap.r);assert.deepEqual(check(q).r,q.r);
});
