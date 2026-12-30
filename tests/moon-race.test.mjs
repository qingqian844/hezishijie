import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {runners,stride,start,finish,order as places} from '../public/legacy/canvas/moon-race/stride.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const ids=['snow','ink','apricot'];
const order=(p,previous=0,choice='ink',server=1)=>({
  action:'start',confirmed:true,server,previous,owner:p.account,choice,requestId:randomUUID(),
});
function prepare(t,options){
  const x=sceneActivity(t,options),p=x.player('金桂小盒','5'),a=order(p);
  const read=()=>x.store.getMoonRace(p.account,p.context).moon;
  const send=(b=a)=>x.store.moonRaceAction(p.account,b,p.context);
  return {x,p,a,send,read};
}

test('猜玉兔 · 确认时封存分段，最后落地才亮名次，赛后重读不增加场数',t=>{
  const {x,p,a,send,read}=prepare(t);
  const initial=p.profile();
  assert.deepEqual(read(),{account:p.account,server:1,scene:'5',now:x.now(),number:0,complete:0,hits:0,last:null});
  assert.equal(x.db.prepare('SELECT count(*) AS n FROM moon_race').get().n,0);
  const {moon,replayed}=send();
  assert.equal(replayed,false);
  assert.deepEqual(read(),moon);
  const {last}=moon;
  assert.equal(last.order,a.requestId);
  assert.equal(last.choice,'ink');
  assert.equal(last.starts,x.now()+2600);
  assert.equal(last.legs.length,3);
  const times=last.legs.map(row=>{
    assert.equal(row.length,9);
    assert.ok(row.every(ms=>ms>=750&&ms<=1250&&ms%10===0));
    return row.reduce((a,b)=>a+b,0);
  });
  assert.equal(new Set(times).size,3);
  const best=ids[times.indexOf(Math.min(...times))];
  assert.equal(last.ends,last.starts+Math.max(...times));
  assert.equal(runners[places(last.legs)[0]].id,best);
  last.legs.forEach((row,i)=>{
    assert.equal(stride(row,times[i]-1).done,false);
    assert.equal(stride(row,times[i]).done,true);
  });
  x.tick(last.ends-x.now()-1);
  assert.equal(read().last.first,null);
  assert.equal(read().complete,0);
  assert.throws(()=>send(order(p,1)),{code:'MOON_ACTIVE'});
  x.tick();
  const final=read();
  assert.equal(final.last.first,best);
  assert.equal(final.hits,Number(best===last.choice));
  assert.equal(final.complete,1);
  assert.deepEqual(send(),{moon:final,replayed:true});
  assert.deepEqual(read(),final);
  assert.deepEqual(initial,p.profile());
  assert.throws(()=>send(order(p)),{code:'MOON_STALE'});
  assert.throws(()=>send({...a,choice:'snow'}),{code:'MOON_ORDER'});
  const next=send(order(p,1,'snow')).moon;
  assert.equal(next.number,2);
  assert.equal(next.complete,1);
  assert.equal(next.hits,final.hits);
  assert.throws(()=>send(),{code:'MOON_ACTIVE'});
  x.tick(20000);
  const two=read();
  assert.equal(two.complete,2);
  assert.equal(two.hits,final.hits+Number(two.last.first==='snow'));
  assert.throws(()=>send(),{code:'MOON_STALE'});
  assert.equal(x.db.prepare('SELECT count(*) AS n FROM moon_race').get().n,1);
});

test('猜玉兔 · 同场请求随时可重查，换站不能重抽，对方不能接手',t=>{
  const {x,p,a,send,read}=prepare(t);
  const alt=x.player('墨点盒子','5');
  const m=send().moon;
  x.tick(3400);
  assert.deepEqual(send(),{moon:read(),replayed:true});
  p.visit('1');
  assert.throws(read,{code:'MOON_ROOM'});
  assert.throws(()=>send(),{code:'MOON_ROOM'});
  p.visit('5',2);
  assert.throws(()=>send(),{code:'MOON_ROOM'});
  assert.equal(read().server,2);
  assert.deepEqual(read().last,m.last);
  assert.throws(()=>send(order(p,1,'apricot',2)),{code:'MOON_ACTIVE'});
  assert.throws(()=>x.store.getMoonRace(p.account,alt.context),{code:'MOON_ROOM'});
  assert.equal(x.store.getMoonRace(alt.account,alt.context).moon.number,0);
  x.tick(20000);
  const next=send(order(p,1,'apricot',2)).moon;
  assert.equal(next.last.station,2);
  assert.notEqual(next.last.order,a.requestId);
  x.actors.delete(p.account);
  assert.throws(read,{code:'MOON_ROOM'});
});

test('猜玉兔 · 不接收成绩、礼物和多余参数，暂停时可查看旧场',t=>{
  let freeze=false;
  const {x,a,p,send,read}=prepare(t,{isDeploymentDraining:()=>freeze});
  for(const change of [{action:'finish'},{owner:'1'},{choice:1},{choice:'white'},{confirmed:1},
     {requestId:' '},{previous:'0'},{previous:-1},{first:'snow'},{legs:[]},{gift:1},{price:0}]){
    assert.throws(()=>send({...a,...change}),{code:'MOON_FORM'});
  }
  assert.equal(read().number,0);
  const m=send().moon;
  freeze=true;
  x.tick(15000);
  assert.deepEqual(send().moon.last.legs,m.last.legs);
  assert.throws(()=>send(order(p,1)),{code:'MOON_PAUSE'});
  assert.equal(read().number,1);
});

test('猜玉兔 · HTTP 访客拦截、相邻站牌、同时确认两次只生成一场',async t=>{
  const {x,p,a}=prepare(t),req=await activityApi(t,x);
  assert.equal((await req(null,'moon-race')).status,401);
  assert.equal((await req(p,'moon-race')).moon.number,0);
  assert.equal((await req(p,'moon-race/action',a,'https://other.invalid')).status,403);
  assert.equal((await req(p,'moon-race/action',{...a,confirmed:false})).status,400);
  const results=await Promise.all([a,order(p,0,'snow')].map(q=>req(p,'moon-race/action',q)));
  assert.deepEqual(results.map(q=>q.status).sort(),[200,409]);
  const good=results.find(q=>q.status===200);
  assert.deepEqual((await req(p,'moon-race')).moon,good.moon);
  p.visit('4');
  assert.equal((await req(p,'moon-race')).status,409);
});

test('猜玉兔 · 九次起跳前后位置连续，跳跃不倒退，减弱动态时只按落地点前进',()=>{
  assert.deepEqual(runners.map(r=>r.id),ids);
  const hops=[750,920,1230,1000,800,910,920,780,1250],width=(finish-start)/9;
  let time=0,old=start;
  assert.equal(stride(hops,-1).x,start);
  for(let i=0;i<9;i++){
    assert.equal(stride(hops,time).x,start+width*i);
    assert.equal(stride(hops,time).lift,0);
    const crouching=stride(hops,time+hops[i]*.09);
    assert.ok(crouching.crouch>.9&&crouching.lift===0);
    assert.ok(stride(hops,time+hops[i]*.59).lift>=30);
    for(let dt=0;dt<hops[i];dt+=5){
      const point=stride(hops,time+dt),still=stride(hops,time+dt,true);
      assert.ok(point.x>=old&&point.x<finish);
      assert.ok(point.lift>=0&&point.lift<=38);
      assert.ok(!point.done&&!still.done);
      assert.equal(still.x,start+width*i);
      assert.equal(still.lift,0);
      old=point.x;
    }
    time+=hops[i];
  }
  assert.equal(stride(hops,time).x,finish);
  assert.deepEqual(stride(hops,time),stride(hops,time+1000,true));
  assert.equal(stride(hops,time).lift,0);
});

test('猜玉兔 · 遇到 10 毫秒之差按最后落地时间排名，不依赖跑道和刷新频率',()=>{
  const row=duration=>[...Array(8).fill(840),duration];
  const legs=[row(1030),row(1010),row(1020)];
  assert.deepEqual(places(legs),[1,2,0]);
  assert.deepEqual(legs.map(s=>stride(s,8*840+1015).done),[false,true,false]);
  assert.deepEqual(legs.map(s=>stride(s,8*840+1025,true).done),[false,true,true]);
  assert.deepEqual(legs.map(s=>stride(s,8*840+1030).done),[true,true,true]);
  assert.equal(places([legs[1],legs[0],legs[2]])[0],0);
});
