import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './helpers/flea-market-http-fixture.mjs';
import {yardDay} from '../server/home-growth.mjs';

const type='gift-pair';
const send=(s,op,data={})=>s.send({type,op,...data});
const find=(s,phase,from=0)=>s.wait(type,p=>p.phase===phase,{from,timeout:6000});
const patch=(x,p,hat)=>x.ok(p,'/api/profile',{method:'PATCH',body:{outfit:{hat}}});
const read=(x,p)=>x.game.store.getYard(p.account,p.account).yard.garden.self;
async function setup(t,third=false){
  const x=await fixture(t,{users:third?3:2}),{a,b,c}=x;
  const join=async p=>{
    const w=await x.ready(p,'home');
    const body={action:'claimShare',owner:p.account,day:yardDay(x.now())};
    await x.ok(p,'/api/yard/action',{method:'POST',body});
    await patch(x,p,'share');await w.join('square');return w;
  };
  const A=await join(a),B=await join(b),C=third?await join(c):null;
  const ask=async(u=A,target=b,v=B)=>{
    const i=u.log.length,j=v.log.length;
    send(u,'invite',{target:target.account});const inv=await find(v,'invite',j);
    assert.equal(inv.role,'guest');assert.equal(inv.expiresAt-inv.serverTime,20000);
    const orig=await find(u,'invite',i);assert.equal(orig.role,'host');assert.equal(orig.id,inv.id);
    return inv.id;
  };
  const no=async(u,op,data)=>{
    const n=u.log.length;send(u,op,data);return find(u,'error',n);
  };
  return {...x,A,B,C,ask,no};
}

test('分享使者 · 同场双方确认交换，房间内第三人看不见，仅一次入院和上榜',async t=>{
  const x=await setup(t,true),{a,b,A,B,C,ask,no}=x,initial=[x.profile(a),x.profile(b)];
  const id=await ask();
  assert.equal(read(x,a).seeds,0);
  await no(A,'accept',{id});await no(C,'accept',{id});await no(B,'accept',{id,seeds:8});
  assert.equal(read(x,b).seeds,0);
  send(B,'accept',{id});await find(A,'done');await find(B,'done');
  await no(B,'accept',{id});await no(A,'invite',{target:b.account});
  for(const p of [a,b]){
    const g=read(x,p);assert.equal(g.seeds,1);assert.equal(g.presents,1);assert.equal(g.giftsLeft,9);
    const {tree}=await x.ok(p,'/api/home-tree');
    assert.equal(tree.mine.points,1);assert.equal(tree.mine.shared,1);assert.equal(tree.share.length,2);
  }
  assert.equal(C.log.filter(m=>m.type===type&&m.phase!=='error').length,0);
  for(const m of A.log.concat(B.log).filter(m=>m.type===type))
    assert.doesNotMatch(JSON.stringify(m),/inventory|coins|profile|session|cookie|password/i);
  assert.deepEqual([x.profile(a),x.profile(b)].map(p=>[p.outfit,p.coins,p.inventory]),
    initial.map(p=>[p.outfit,p.coins,p.inventory]));
  // A yard exchange uses the same daily receipt, even after becoming friends.
  const store=x.game.store;
  store.respondFriend(b.account,store.requestFriend(a.account,b.account).request.id,'accept');
  await B.join('home');const from=A.log.length;
  A.send({type:'join',server:1,scene:'home',owner:b.account});
  await A.wait('presence',p=>p.self.owner===b.account,{from,timeout:5000});
  const body={owner:b.account,partner:b.account,day:yardDay(x.now()),action:'exchange'};
  assert.equal((await x.api(a,'/api/yard/action',{method:'POST',body})).data.code,'YARD_EXCHANGED');
});

test('分享使者 · 跨站、同号、抢答、取消、换帽、离场与重进后旧回执都不能成交',async t=>{
  const x=await setup(t,true),{a,b,c,A,B,C,ask,no}=x;
  await no(C,'invite',{target:c.account});await B.join('square',2);
  await no(A,'invite',{target:b.account});await B.join('square',1);
  const id=await ask();await no(C,'invite',{target:a.account});send(B,'decline',{id});await find(A,'end');
  await no(A,'invite',{target:b.account});await no(B,'accept',{id});
  const cancel=await ask(B,c,C);send(B,'cancel',{id:cancel});await find(C,'end');
  x.setTime(x.now()+65000);
  const start=A.log.length;
  await ask(B,a,A);await patch(x,b,'default');await find(A,'end',start);
  await no(C,'invite',{target:b.account});
  await patch(x,b,'share');
  const away=await ask(C,a,A),before=C.log.length;
  await A.join('1');await find(C,'end',before);await A.join('square');await no(A,'accept',{id:away});
  for(const p of [a,b,c])assert.equal(read(x,p).presents,0);
});

test('分享使者 · 超过 20 秒、跨日、拉黑、掉线、写入失败均不单方发种子',async t=>{
  const x=await setup(t,true),{a,b,c,A,B,C,ask,no}=x;
  await ask();x.setTime(x.now()+21000);assert.match((await find(A,'end')).message,/20/);
  const now=x.now(),midnight=(yardDay(now)+1)*86400000-28800000;
  x.setTime(midnight-5000);
  let i=A.log.length;
  const late=await ask();x.setTime(midnight+1);send(B,'accept',{id:late});await find(A,'end',i);
  i=C.log.length;
  const id=await ask(C,a,A);
  x.inspect(db=>db.prepare('INSERT INTO social_blocks VALUES(?,?,?)').run(c.account,a.account,x.now()));
  send(A,'accept',{id});await find(C,'end',i);await no(C,'invite',{target:a.account});
  const n=B.log.length,rollback=await ask(B,c,C);
  x.inspect(db=>db.exec("CREATE TRIGGER skip_seed BEFORE UPDATE ON yard_flowers WHEN new.account='"+c.account+"' BEGIN SELECT RAISE(ABORT,'test'); END;"));
  send(C,'accept',{id:rollback});await find(B,'end',n);
  assert.equal(x.inspect(db=>db.prepare('SELECT count(*) n FROM yard_gifts').get().n),0);
  const j=A.log.length;await ask(B,a,A);B.ws.terminate();await find(A,'end',j);
  for(const p of [a,b,c])assert.equal(read(x,p).seeds,0);
});
