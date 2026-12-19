import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {give} from '../server/island-inventory.mjs';

const create=(solo=false)=>({action:'create',solo,requestId:randomUUID()});
function cmd(r,action,fields={}){return {action,id:r.id,revision:r.revision,requestId:randomUUID(),...fields};}
function boats(t){
  const x=sceneActivity(t);
  const p=x.player('划船小队','beach'),q=x.player('投掷小队','beach');
  const read=u=>x.store.getRafts(u.account,u.context);
  const act=(u,b)=>x.store.raftAction(u.account,b,u.context);
  const pair=()=>{
    const {room:r}=act(p,create());
    return act(q,{action:'join',code:r.code,requestId:randomUUID()}).room;
  };
  const grant=(u,id,n=1)=>{
    const v=u.profile();give(v.inventory.items,id,n);
    x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(v),u.account);
  };
  return {...x,p,q,read,act,pair,grant};
}
test('海滩木筏：同服列表、六位房号、抢最后一席、双方轮换与重连',async t=>{
  const x=boats(t),{p,q}=x,j=x.player('迟来一刻','beach'),get=await activityApi(t,x);
  const send=(u,b)=>get(u,'rafts/action',b);
  const b=create(),a=await send(p,b),r=a.room;
  assert.equal(a.status,200);assert.equal(r.phase,'wait');assert.match(r.code,/^[1-9]\d{5}$/);
  assert.ok((await send(p,b)).replayed);assert.equal((await send(p,create())).status,409);
  assert.deepEqual((await get(q,'rafts')).rooms,[{name:'划船小队',code:r.code}]);
  const join={action:'join',code:r.code,requestId:randomUUID()};
  j.visit('beach',2);assert.deepEqual((await get(j,'rafts')).rooms,[]);
  assert.equal((await send(j,join)).code,'RAFT_FULL');j.visit('beach');
  const res=await Promise.all([send(q,join),send(j,join)]);
  assert.deepEqual(res.map(v=>v.status).sort(),[200,409]);
  const [friend,left]=res[0].room?[q,j]:[j,q],row=x.read(p).room;
  assert.equal(row.seat,0);assert.equal(row.active,0);
  assert.equal(x.read(friend).room.seat,1);assert.deepEqual(x.read(left).rooms,[]);
  assert.equal((await send(friend,cmd(row,'row',{step:1}))).code,'RAFT_TURN');
  const m=cmd(row,'row',{step:1});
  const moved=await send(p,m);assert.equal(moved.room.boat,3);assert.equal(moved.room.phase,'toss');
  assert.equal((await send(p,{...m,requestId:randomUUID()})).code,'RAFT_STALE');
  const hit=cmd(moved.room,'toss',{lane:3,item:''});
  assert.equal((await send(p,hit)).code,'RAFT_TURN');
  const reply=await send(friend,hit);
  assert.equal(reply.room.turn,2);assert.equal(reply.room.active,1);assert.equal(reply.room.rival,3);
  assert.equal(reply.room.hp,3);assert.equal(reply.profile,undefined);
  assert.equal((await send(friend,hit)).room.rival,3);
  assert.equal((await send(friend,{...hit,lane:2})).code,'RAFT_REUSE');
  assert.equal(x.read(p).room.revision,reply.room.revision);
  assert.equal((await send(left,cmd(reply.room,'leave'))).status,409);
  assert.equal((await send(friend,cmd(reply.room,'leave'))).room,null);
  assert.equal(x.read(p).room,null);assert.equal(x.read(friend).room,null);
});
test('木筏请求限定同一场景会话，字段、过时动作和跨用户读取均会拒绝',async t=>{
  const x=boats(t),{p,q}=x,get=await activityApi(t,x);
  assert.equal((await get(null,'rafts')).status,401);
  assert.equal((await get(p,'rafts?account='+q.account)).status,400);
  assert.equal((await get(p,'rafts/action',create(),'https://bad.test')).status,403);
  const r=x.pair();
  for(const bad of [null,{}, {...create(),account:q.account},create('0'),cmd(r,'row',{step:2}),
    cmd(r,'toss',{lane:-1,item:''}),cmd(r,'toss',{lane:1,item:'12110'}),
    cmd(r,'toss',{lane:1,item:12099}),{action:'buy',quantity:11,requestId:randomUUID()},
    {action:'join',code:'123',requestId:randomUUID()}])
    assert.throws(()=>x.act(p,bad),{code:'RAFT_INPUT'});
  assert.throws(()=>x.store.raftAction(p.account,cmd(r,'row',{step:0}),q.context),{code:'RAFT_PLACE'});
  p.visit('beach');assert.equal(x.read(p).room.id,r.id);
  p.visit('beach',2);assert.equal(x.read(q).room,null);
  p.visit('beach');x.pair();q.visit('3');assert.equal(x.read(p).room,null);
  q.visit('coffee2');assert.equal((await get(q,'rafts')).code,'RAFT_PLACE');
});
test('赶海螃蟹、雪山冰西瓜和路易88发酵粉：消耗一份，缺货与越界都不走回合',t=>{
  const x=boats(t),{act,read,p,q}=x;
  for(const item of ['12098','12099','12100']){
    const r=x.pair();
    const a=act(p,cmd(r,'row',{step:0})).room;
    const b=cmd(a,'toss',{lane:item==='12100'?2:3,item});
    assert.throws(()=>act(q,b),{code:'ISLAND_LACK'});
    assert.equal(read(p).room.revision,a.revision);x.grant(q,item);
    assert.throws(()=>act(q,{...b,lane:0}),{code:'RAFT_RANGE'});
    assert.equal(read(q).items[item],1);
    const reply=act(q,b),again=act(q,b);
    assert.equal(reply.profile.account,q.account);assert.equal(reply.room.hp,item==='12099'?3:2);
    assert.equal(reply.room.rival,item==='12098'?2:3);assert.equal(reply.room.turn,2);
    assert.equal(again.replayed,true);assert.equal(again.items[item],0);
    assert.equal(again.profile.revision,reply.profile.revision);
    act(q,cmd(again.room,'leave'));
  }
});
test('雪山结算 100 分送冰西瓜，购买回执与物品、盒币同一事务',async t=>{
  const x=boats(t),{store,p,read}=x,notify=[];
  const get=await activityApi(t,x,{onProfile:v=>notify.push(v.account)});
  const dig=()=>store.startReward(p.account,'digTreasure').ticket;
  assert.throws(dig,{code:'SNOW_SCENE'});
  p.visit('snowMount');
  const empty=dig();x.tick(6000);assert.equal(store.claimReward(p.account,empty,0).reward.items.length,0);
  const ticket=dig();x.tick(6000);
  const claim=store.claimReward(p.account,ticket,100);
  assert.equal(claim.reward.coins,1);assert.equal(claim.reward.items[0].id,'12099');
  assert.throws(()=>store.claimReward(p.account,ticket,100),{code:'TICKET_USED'});
  const away=dig();x.tick(6000);p.visit('3');store.claimReward(p.account,away,200);
  const start=read(p);assert.equal(start.items['12099'],1);
  const b={action:'buy',quantity:3,requestId:randomUUID()};
  const send=body=>get(p,'rafts/action',body);
  assert.equal((await send(create())).code,'RAFT_SEA');
  const pair=await Promise.all([send(b),send(b)]);
  assert.equal(pair.filter(a=>a.replayed).length,1);
  assert.equal(read(p).items['12100'],3);assert.equal(read(p).coins,start.coins-30);
  assert.deepEqual(notify,[p.account]);
  store.bank(p.account,'deposit',read(p).coins);
  assert.equal((await send({...b,requestId:randomUUID()})).code,'RAFT_WALLET');
  assert.equal(read(p).items['12100'],3);
});
test('单人练手不扣道具且不挤占大厅，出界、结束与轮询过期',t=>{
  const {p,q,act,read,tick}=boats(t);
  const start=act(p,create(true));let r=start.room;
  assert.deepEqual(read(q).rooms,[]);
  for(let round=1;round<=9;round++){
    r=act(p,cmd(r,'row',{step:r.boat?-1:0})).room;
    const spent=act(p,cmd(r,'toss',{lane:0,item:'12099'}));
    assert.equal(spent.profile,undefined);r=spent.room;
    if(r.phase==='over')break;
    if(!r.boat)assert.throws(()=>act(p,cmd(r,'row',{step:-1})),{code:'RAFT_EDGE'});
    assert.equal(r.turn,round+1);
  }
  assert.equal(r.phase,'over');assert.equal(r.hp,3);assert.ok(r.result);
  assert.throws(()=>act(p,cmd(r,'row',{step:0})),{code:'RAFT_TURN'});
  assert.deepEqual(read(p).items,start.items);assert.equal(read(p).coins,start.coins);
  act(p,cmd(r,'leave'));act(p,create());tick(899999);assert.equal(read(q).rooms.length,1);tick(1);
  assert.equal(read(p).room,null);assert.deepEqual(read(q).rooms,[]);
  assert.equal(act(p,create()).room.revision,1);
});

test('先返回的一端不会让同伴错过结局，各自回到大厅后清除房间',t=>{
  const {p,q,act,read,pair,db}=boats(t);
  let r=pair();
  for(let i=0;i<3;i++){
    r=act(i%2?q:p,cmd(r,'row',{step:0})).room;
    r=act(i%2?p:q,cmd(r,'toss',{lane:2,item:''})).room;
  }
  assert.equal(r.phase,'over');assert.equal(r.hp,0);
  act(p,cmd(r,'leave'));assert.equal(read(p).room,null);
  assert.equal(read(q).room.result,r.result);assert.deepEqual(read(q).room.crew,r.crew);
  q.visit('3');assert.equal(db.prepare('SELECT COUNT(*) AS n FROM raft_rooms').get().n,0);
});

test('码头补给只卖发酵粉，不可在陆地上创建木筏房间',t=>{
  const {p,act,read}=boats(t);p.visit('matou');
  const b={action:'buy',quantity:1,requestId:randomUUID()},coins=read(p).coins;
  assert.equal(act(p,b).items['12100'],1);assert.equal(act(p,b).replayed,true);
  assert.equal(read(p).coins,coins-10);assert.throws(()=>act(p,create()),{code:'RAFT_SEA'});
  p.visit('beach');assert.equal(read(p).items['12100'],1);
});
