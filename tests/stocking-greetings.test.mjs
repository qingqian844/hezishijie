import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture} from './helpers/flea-market-http-fixture.mjs';
import {yardDay} from '../server/home-growth.mjs';

const send=(socket,op,extra)=>socket.send({type:'gift-pair',op,...extra});
const wait=(socket,phase,from=0)=>socket.wait('gift-pair',p=>p.phase===phase,{from,timeout:6500});
const time=Date.parse('2026-12-24T18:00:00+08:00');
const cap='10357';
const counts=n=>({'60033':n,'60034':n,'60035':n});
async function setup(t,initial=time){
  const x=await fixture(t,{users:3,time:initial}),{a,b,c}=x;
  const A=await x.ready(a,'1'),B=await x.ready(b,'1'),C=await x.ready(c,'1');
  const supply=async user=>(await x.ok(user,'/api/station-tree')).tree.supplies;
  const wear=(user,hat=cap)=>x.ok(user,'/api/profile',{method:'PATCH',body:{outfit:{hat}}});
  const equip=async user=>{
    await x.ok(user,'/api/station-tree/action',{method:'POST',body:{
      action:'claim',requestId:randomUUID(),confirmed:true,item:cap,season:2026,server:1}});
    await wear(user);
  };
  const ask=async(host=A,peer=b,guest=B)=>{
    const i=host.log.length,j=guest.log.length;
    send(host,'christmas',{target:peer.account});
    const h=await wait(host,'invite',i),g=await wait(guest,'invite',j);
    assert.equal(h.id,g.id);assert.equal(h.role,'host');assert.equal(g.role,'guest');
    assert.equal(h.holiday,true);assert.equal(g.holiday,true);assert.equal(g.expiresAt-g.serverTime,20000);
    return h.id;
  };
  const no=async(socket,op,extra)=>{const i=socket.log.length;send(socket,op,extra);return wait(socket,'error',i);};
  const settle=async(id,guest=B,host=A)=>{
    const i=guest.log.length,j=host.log.length;
    send(guest,'accept',{id});
    const one=await wait(host,'done',j),two=await wait(guest,'done',i);
    assert.equal(one.id,id);assert.equal(two.id,id);assert.match(two.message,/小彩虹.*毛绒球.*金丝球/);
  };
  const total=()=>x.inspect(db=>db.prepare('SELECT count(*) n FROM stocking_greetings').get().n);
  await equip(a);
  return {...x,A,B,C,supply,wear,equip,ask,no,settle,total};
}

test('圣诞快乐 · 发起人戴帽，对方可以不戴，两个真实会话确认后双方各收三种材料',async t=>{
  const x=await setup(t),{a,b,c,A,B,C,ask,no,settle,supply,total}=x;
  const before=[x.profile(a),x.profile(b)];
  await no(B,'christmas',{target:a.account});await no(A,'christmas',{target:a.account});
  await no(A,'christmas',{target:b.account,material:'60032'});
  const id=await ask();
  assert.equal(total(),0);assert.deepEqual((await supply(b)).counts,counts(0));
  await no(A,'accept',{id});await no(C,'accept',{id});await no(B,'accept',{id,amount:12});
  assert.equal(total(),0);await settle(id);await no(B,'accept',{id});
  assert.equal(total(),2);
  for(const p of [a,b]){
    const data=await supply(p);assert.equal(data.today,1);assert.equal(data.earned,1);assert.deepEqual(data.counts,counts(1));
  }
  assert.equal((await supply(c)).today,0);assert.equal(C.log.some(p=>p.type==='gift-pair'&&p.id===id),false);
  assert.deepEqual([x.profile(a),x.profile(b)],before);
  await A.join('square');await B.join('square');await settle(await ask());
  await A.join('1');await B.join('1');assert.deepEqual((await supply(a)).counts,counts(2));
  await settle(await ask());assert.deepEqual((await supply(b)).counts,counts(3));
  await x.equip(c);assert.match((await no(C,'christmas',{target:a.account})).message,/3 次/);
  assert.equal(total(),6);
  x.setTime((yardDay(x.now())+1)*86400000-28800000+1);
  assert.equal((await supply(b)).today,0);await settle(await ask(C,b,B),B,C);
  assert.deepEqual((await supply(b)).counts,counts(4));assert.equal(total(),8);
});

test('圣诞快乐 · 拒绝、取消和摘帽都没有奖励',async t=>{
  const x=await setup(t),{a,b,A,B,no,ask,total,wear}=x;
  let id=await ask(),i=A.log.length;
  send(B,'decline',{id});await wait(A,'end',i);
  x.setTime(x.now()+61000);
  id=await ask();i=B.log.length;send(A,'cancel',{id});await wait(B,'end',i);
  id=await ask();i=B.log.length;await wear(a,'default');await wait(B,'end',i);await no(B,'accept',{id});
  assert.equal(total(),0);
});

test('圣诞快乐 · 换场、不同房间和两端超时会结束邀请',async t=>{
  const {A,B,b,ask,no,total,setTime,now}=await setup(t);
  let id=await ask(),i=A.log.length;await B.join('4');await wait(A,'end',i);
  await no(A,'christmas',{target:b.account});await B.join('1');
  id=await ask();i=A.log.length;setTime(now()+21000);assert.match((await wait(A,'end',i)).message,/20/);
  await no(B,'accept',{id});assert.equal(total(),0);
});

test('圣诞快乐 · 过夜、拉黑后未确认的邀请失效',async t=>{
  const x=await setup(t),{a,b,c,A,B,C,no,ask,total}=x;
  let i,id;
  const midnight=(yardDay(x.now())+1)*86400000-28800000;
  x.setTime(midnight-5000);id=await ask();i=A.log.length;x.setTime(midnight+10);
  send(B,'accept',{id});await wait(A,'end',i);
  id=await ask(A,c,C);i=A.log.length;
  x.inspect(db=>db.prepare('INSERT INTO social_blocks VALUES(?,?,?)').run(c.account,a.account,x.now()));
  send(C,'accept',{id});await wait(A,'end',i);
  await no(A,'christmas',{target:c.account});assert.equal(total(),0);
});

test('圣诞快乐 · 第二份写入失败整组回滚，不与分享使者混发',async t=>{
  const x=await setup(t),{b,A,B,ask,no,total,settle}=x;
  const id=await ask(),i=A.log.length;
  x.inspect(db=>db.exec("CREATE TRIGGER late_error BEFORE INSERT ON stocking_greetings WHEN new.actor='"+b.account+"' BEGIN SELECT RAISE(ABORT,'test pair'); END;"));
  send(B,'accept',{id});await wait(A,'end',i);assert.equal(total(),0);
  x.inspect(db=>db.exec('DROP TRIGGER late_error'));
  await no(A,'invite',{target:b.account});await settle(await ask());assert.equal(total(),2);
});

test('圣诞快乐 · 延期最后一天仍可邀请，次年一月十日不再发料',async t=>{
  const {a,b,A,no,total,supply,ask,settle,setTime}=await setup(t,Date.parse('2027-01-09T23:58:00+08:00'));
  await settle(await ask());assert.equal((await supply(a)).today,1);
  setTime(Date.parse('2027-01-10T00:00:01+08:00'));
  assert.match((await no(A,'christmas',{target:b.account})).message,/12 月/);
  assert.equal(total(),2);assert.equal(await supply(a),null);
});
