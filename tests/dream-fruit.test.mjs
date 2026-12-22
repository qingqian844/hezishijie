import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {DREAM_RULES as R} from '../server/dream-catalog.mjs';

const interval=300000,day=86400000;
function orchard(t,{height=2000,match=false}={}){
  const g=sceneActivity(t),{store,db,actors,player,now,tick}=g;
  const a=player('星星糖','1'),b=player('花小雨','1'),c=player('叶小绿','1');
  const board=()=>store.getSports(a.account,a.context).sports;
  if(match){
    store.sportsAction(a.account,{action:'join',ticket:board().ticket,answers:[3,2,1],requestId:randomUUID()},a.context);
    tick(board().diamonds.now.week+4*day-now());
  }
  for(const [p,h] of [[a,b],[a,c],[b,c]])
    store.respondFriend(h.account,store.requestFriend(p.account,h.account).request.id,'accept');
  function enter(p,host=p,room='home'){
    p.visit(room);actors.get(p.account).owner=host.account;
    store.savePosition(p.account,{scene:room,server:1,visitOwner:host.account});
  }
  const see=(p=a,h=p)=>store.getDream(p.account,h.account,p.context).dream;
  const act=(body,p=a)=>store.dreamAction(p.account,body,p.context);
  const cmd=(p=a,h=p,i=0)=>({action:'pop',owner:h.account,bubbleId:see(p,h).harvest.slots[i].id});
  const pop=(...args)=>act(cmd(...args),args[0]);
  const rows=()=>['users','dream_gardens','dream_receipts','dream_fruit_results','dream_event_results','sports_diamonds']
    .map(name=>db.prepare('SELECT * FROM '+name+' ORDER BY rowid').all());
  for(const p of [a,b,c]){
    enter(p);act({action:'plant',text:'花开时去看海',confirmed:true},p);
    db.prepare("UPDATE dream_gardens SET data=json_set(data,'$.height',?) WHERE account=?").run(height,p.account);
  }
  return {...g,a,b,c,enter,see,act,cmd,pop,rows,board};
}

test('开花结果 · 从新种子实际长到 3 米，原有的成长记录和每日次数不断档',t=>{
  const {see,act,tick,now,cmd}=orchard(t,{height:0});
  for(let i=0;i<30;i++){
    if(i&&i%5===0)tick(day);
    tick(60000);
    const d=see();assert.equal(d.height,i);assert.equal(d.harvest,undefined);
    assert.equal(act({action:'pop',bubbleId:d.bubble.id}).dreamValueEarned,[4,5,3][i%3]);
  }
  const d=see();assert.equal(d.totalPopped,30);assert.equal(d.viewer.dreamValue,120);
  assert.equal(d.harvest.slots.length,1);assert.equal(d.harvest.total,5);
  const first=act(cmd());
  assert.equal(first.fruit.ordinal,6);assert.equal(first.dream.heightMetres,3.1);
  assert.equal(first.dream.harvest.next,now()+interval);assert.equal(first.dream.bubble,null);
  assert.equal(first.dream.viewer.dreamValue,120+first.dreamValueEarned);
});

test('开花结果 · 浇水过开花线保留尚未点的云朵，旧 100 米存档继续长，200 米六颗封顶',t=>{
  const {a,b,enter,see,act,tick,db,pop}=orchard(t,{height:29});
  enter(b,a);tick(60000);
  const old=see().bubble.id;
  act({action:'water',owner:a.account},b);
  assert.equal(see().harvest.slots[0].id,old);
  assert.equal(act({action:'pop',bubbleId:old}).fruit.bubbleId,old);
  for(const [n,h] of R.fruit.tiers.entries()){
    db.prepare("UPDATE dream_gardens SET data=json_set(data,'$.height',?) WHERE account=?").run(h,a.account);
    tick(interval);
    const d=see();assert.equal(d.harvest.slots.length,n+1);assert.equal(d.heightMetres,h/10);
    assert.equal(pop().dream.height,Math.min(2000,h+1));
  }
  assert.equal(see(b,a).viewer.canWater,false);
  assert.throws(()=>act({action:'water',owner:a.account},b),{code:'DREAM_FULLY_GROWN'});
});

test('六颗果泡 · 不同位置各等五分钟，重启、重复提交和长时间离开都不重置',t=>{
  const g=orchard(t),{see,act,cmd,a,tick,now,rows}=g;
  const all=see().harvest.slots.map(s=>s.id);
  assert.equal(new Set(all).size,6);
  const order=cmd(a,a,4),first=act(order),receipt=first.fruit;
  assert.equal(receipt.index,4);assert.equal(receipt.currency,'60020');
  assert.ok(first.dreamValueEarned>=1&&first.dreamValueEarned<=5);
  assert.equal(first.dream.harvest.slots[4].id,undefined);
  assert.equal(first.dream.harvest.next,now()+interval);
  tick(12345);const second=act(cmd(a,a,2));
  const check=rows();
  const reopened=createStore({filename:g.filename,now,getLiveActor:k=>g.actors.get(k)});
  try{
    const result=reopened.dreamAction(a.account,order,a.context);
    assert.equal(result.replayed,true);assert.deepEqual(result.fruit,receipt);
    assert.equal(result.dream.viewer.dreamValue,first.dreamValueEarned+second.dreamValueEarned);
  }finally{reopened.close();}
  assert.deepEqual(rows(),check);
  tick(interval-12346);
  const hidden=JSON.parse(g.db.prepare('SELECT data FROM dream_gardens WHERE account=?').get(a.account).data).fruit[4];
  assert.throws(()=>act({...order,bubbleId:hidden.id}),{code:'DREAM_BUBBLE_GONE'});
  tick(1);const ready=see().harvest.slots;
  assert.notEqual(ready[4].id,all[4]);assert.ok(ready[4].id);assert.equal(ready[2].id,undefined);
  for(const i of [0,1,3,5])assert.equal(ready[i].id,all[i]);
  tick(12345);const ids=see().harvest.slots.map(s=>s.id);assert.equal(new Set(ids).size,6);
  tick(2*day);assert.deepEqual(see().harvest.slots.map(s=>s.id),ids);
  assert.deepEqual(act(order).fruit,receipt);assert.equal(see().harvest.total,0);
});

test('好友果泡 · 主客共用果实，HTTP 并发只结算一次，好友各限一颗，跨日重置',async t=>{
  const g=orchard(t),{a,b,c,see,act,cmd,enter,rows,now,tick}=g;
  enter(b,a);enter(c,a);
  const req=await activityApi(t,g),order=cmd(b,a,4);
  const post=(p,body)=>req(p,'dream/action',body);
  const catalog=await req(b,'dream/catalog');
  assert.equal(catalog.rules.fruit.regrowMs,300000);assert.equal(catalog.rules.maxHeight,2000);
  assert.deepEqual(cmd(),cmd(b,a));
  const before=rows();
  for(const field of ['ordinal','earned','actionId','cost','index','fruit','readyAt','actor','currency','amount'])
    assert.equal((await post(b,{...order,[field]:888})).status,400);
  assert.deepEqual(rows(),before);
  const out=await Promise.all([post(b,order),post(b,order),post(b,order)]);
  assert.equal(out.filter(r=>r.status===200&&!r.replayed).length,1);
  assert.ok(out.every(r=>r.status===200&&r.fruit.receipt===out[0].receiptId&&r.fruit.earned===out[0].fruit.earned));
  assert.equal(see().viewer.dreamValue,0);assert.equal(see(b,a).viewer.dreamValue,out[0].fruit.earned);
  assert.equal(see(b,a).harvest.blocked,'friend');assert.equal(see(b,a).viewer.canPop,false);
  assert.ok(see(b,a).harvest.slots.every(s=>!s.id));
  assert.throws(()=>act(cmd(),b),{code:'DREAM_FRIEND_LIMIT'});
  assert.throws(()=>act(order,c),{code:'DREAM_BUBBLE_GONE'});
  act(cmd(c,a),c);assert.equal(see().harvest.slots.filter(s=>s.id).length,4);
  enter(b,c);act(cmd(b,c),b);assert.equal(see(b,c).harvest.total,2);
  const reset=see(b,c).harvest.resetAt;assert.equal((reset+8*3600000)%day,0);
  tick(reset-now()-1);assert.equal(see(b,c).harvest.blocked,'friend');
  tick(1);assert.equal(see(b,c).harvest.total,0);assert.equal(see(b,c).harvest.blocked,null);
  enter(b,a);assert.deepEqual(act(order,b).fruit,out[0].fruit);assert.equal(see(b,a).harvest.total,0);
});

test('好友果泡 · 断线、换站、错房和解除好友不泄露可用编号，写入失败不留下奖励或冷却',t=>{
  const {a,b,enter,cmd,actors,db,see,act,rows,store}=orchard(t);
  enter(b,a);const order=cmd(b,a),actor=actors.get(b.account);
  for(const change of [{scene:'farm'},{server:2},{owner:b.account},{teamId:'team'},{sessionId:'other'}]){
    actors.set(b.account,{...actor,...change});
    assert.equal(see(b,a).harvest.blocked,'room');assert.equal(see(b,a).bubble,null);
    assert.throws(()=>act(order,b),{code:'DREAM_EVENT_ROOM'});
  }
  actors.set(b.account,actor);
  const before=rows();
  db.exec("CREATE TRIGGER refuse BEFORE UPDATE ON dream_gardens BEGIN SELECT RAISE(ABORT,'fruit fail'); END");
  assert.throws(()=>act(order,b),/fruit fail/);assert.deepEqual(rows(),before);db.exec('DROP TRIGGER refuse');
  assert.ok(act(order,b).fruit.earned);enter(b);
  assert.throws(()=>act(order,b),{code:'DREAM_EVENT_ROOM'});
  store.blockFriend(a.account,b.account);
  assert.throws(()=>act(order,b),{code:'VISIT_FORBIDDEN'});
});

for(const match of [false,true])test('六颗果泡 · 主客合计 100 颗，'+(match?'梦想爆爆之后只得钻，跨赛段原单可查':'未报名不能多扎，换家也不重置'),t=>{
  const {a,b,see,act,cmd,enter,pop,board,rows,tick,now}=orchard(t,{match});
  enter(a,b);const first=pop(a,b);enter(a);
  let points=first.dreamValueEarned;
  for(let i=2;i<=100;i++){
    if(!see().bubble)tick(interval);
    const r=pop(a,a,see().harvest.slots.find(s=>s.id).index);
    assert.ok(r.dreamValueEarned>=1&&r.dreamValueEarned<=5);
    assert.equal(r.fruit.earned,r.dreamValueEarned);assert.equal(r.fruit.ordinal,i);points+=r.dreamValueEarned;
  }
  tick(interval);assert.equal(see().viewer.dreamValue,points);
  if(match){
    const order=cmd(),r=act(order);
    assert.equal(r.fruit.ordinal,101);assert.equal(r.sports.ordinal,101);
    assert.equal(r.fruit.earned,0);assert.equal(r.sports.amount,5);assert.equal(r.sports.total,215);
    assert.equal(r.dream.viewer.dreamValue,points);assert.equal(r.dream.viewer.bubbles.wings,false);
    const check=rows();assert.deepEqual(act(order).sports,r.sports);assert.deepEqual(rows(),check);
    tick(3*day);assert.equal(see().viewer.bubbles,undefined);assert.deepEqual(act(order).fruit,r.fruit);
    assert.equal(board().diamonds.now.matches.find(m=>m.id==='bubbles').me.points,0);
  }else{
    assert.equal(see().harvest.blocked,'daily');assert.equal(see().bubble,null);
    enter(b,a);assert.throws(()=>act(cmd(b,a)),{code:'DREAM_DAILY_LIMIT'});
    enter(a,b);enter(b);assert.throws(()=>act(cmd(b)),{code:'DREAM_DAILY_LIMIT'});
    tick(see(a,b).harvest.resetAt-now());assert.equal(see(a,b).harvest.total,0);
    assert.equal(pop(a,b).fruit.ordinal,1);
  }
});
