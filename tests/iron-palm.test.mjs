import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {verify,scaledPoint} from '../public/legacy/canvas/kung-fu/iron-palm.mjs';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {arena,bookId,initialAngle,rotate,stone,lands,complete} from '../public/legacy/canvas/kung-fu/palm-drill.mjs';

function marks(ticket){
  const slot=initialAngle(ticket);
  const turns=Array(Math.min(slot,8-slot)).fill(slot>4?1:-1);
  const hits=[0,1,2].map(i=>{const s=stone(ticket,i);return [s.cx,s.cy];});
  return {ticket,turns,hits};
}
const play=({palm})=>({action:'record',owner:palm.account,server:palm.server,confirmed:true,requestId:randomUUID(),...marks(palm.ticket)});
const lookup=({owner,requestId})=>({action:'record',owner,requestId,check:true});
function setup(t,opts){
  const x=sceneActivity(t,opts),p=x.player('阿枣','9');
  const view=(user=p)=>x.store.getIronPalm(user.account,user.context);
  const act=(body,user=p)=>x.store.ironPalmAction(user.account,body,user.context);
  const count=()=>x.db.prepare('SELECT COUNT(*) AS n FROM iron_palm_practice').get().n;
  return {...x,p,view,act,count};
}

test('铁砂掌 · 八格转盘可左右转，石块偏下能击破，边缘和偏高均不算命中',()=>{
  const slots=new Set();
  for(let n=0;n<256;n++){
    const ticket=n.toString(16).padStart(2,'0').repeat(16);
    const {turns,hits}=marks(ticket),slot=initialAngle(ticket);slots.add(slot);
    assert.ok(complete(ticket,turns,hits));
    assert.ok(complete(ticket,[-1,1,...turns],hits));
    assert.equal(complete(ticket,[...turns,1],hits),false);
    for(let i=0;i<3;i++){
      const s=stone(ticket,i);
      assert.ok(s.x>0&&s.y>0&&s.x+s.w<arena.width&&s.y+s.h<arena.height);
      assert.ok(s.cy>s.y+s.h/2);
      for(const p of [[s.cx,s.cy],[s.cx+s.rx,s.cy],[s.cx,s.cy-s.ry]])assert.ok(lands(s,p));
      for(const p of [[s.cx+s.rx+1,s.cy],[s.x+3,s.y+4],[s.cx,s.y+9],['5',s.cy],[s.cx+.5,s.cy],[s.cx,s.cy,1]])
        assert.equal(lands(s,p),false);
    }
  }
  assert.equal(slots.size,7);assert.equal(rotate(7,1),0);assert.equal(rotate(0,-1),7);
  assert.equal(rotate(0,0),null);assert.equal(initialAngle(''),null);assert.equal(stone('x',1),null);
});

test('铁砂掌 · 记录只进独立练习页，旧木人桩、任务、钱包、隐卫数值均不改',t=>{
  const {p,store,act,view,count,tick}=setup(t);
  const before=p.profile(),old=store.getKungFu(p.account,p.context);
  const start=view(),order=play(start);
  assert.equal(start.palm.book,bookId);assert.equal(start.palm.record,null);
  const first=act(order);assert.equal(first.replayed,false);assert.equal(first.receipt.changed,false);
  assert.equal(first.palm.record.requestId,order.requestId);
  assert.deepEqual(first.receipt,act(order).receipt);assert.ok(act(lookup(order)).replayed);assert.equal(count(),1);
  assert.deepEqual(p.profile(),before);assert.deepEqual(store.getKungFu(p.account,p.context),old);
  tick(86400000);assert.deepEqual(view().palm.record,first.palm.record);
  assert.throws(()=>act(play(view())),{code:'PALM_RECORDED'});assert.equal(count(),1);
});

test('铁砂掌 · 同站本人可提交，换站只读原单，其他角色和无效站台拿不到记录',t=>{
  const {p,actors,player,view,act,count}=setup(t);
  const other=player('玉兰','9'),order=play(view()),check=lookup(order),actor=actors.get(p.account);
  assert.throws(()=>act(check),{code:'PALM_MISSING'});
  const get=()=>view();
  for(const patch of [{server:2},{account:other.account},{sessionId:'other'},{scene:'1'},{owner:other.account},{teamId:20}]){
    actors.set(p.account,{...actor,...patch});assert.throws(get,{code:'PALM_ROOM'});
    assert.throws(()=>act(order),{code:'PALM_ROOM'});
  }
  actors.set(p.account,actor);
  p.visit('tang');assert.throws(()=>act(order),{code:'PALM_ROOM'});
  p.visit('9',20);assert.throws(()=>act(order),{code:'PALM_STALE'});
  p.visit('9');const receipt=act(order).receipt;
  p.visit('9',20);const again=act(check);
  assert.deepEqual(again.receipt,receipt);assert.equal(again.palm.server,20);assert.equal(again.receipt.server,1);
  assert.equal(view(other).palm.record,null);
  assert.throws(()=>act(check,other),{code:'PALM_OWNER'});
  assert.throws(()=>act(order,other),{code:'PALM_OWNER'});
  assert.throws(()=>act({...order,server:20}),{code:'PALM_CHANGED'});assert.equal(count(),1);
});

test('铁砂掌 · HTTP 只接纳真实角度与三次坐标，不收分数、空白、越界、自报完成或半份查单',async t=>{
  const x=setup(t),{p,view,count}=x,send=await activityApi(t,x),path='iron-palm',order=play(view());
  assert.equal((await send(null,path)).status,401);
  assert.equal((await send(p,path+'?a=1')).status,400);
  assert.equal((await send(p,path)).palm.ticket,order.ticket);
  const post=b=>send(p,path+'/action',b);
  for(const bad of [{action:'submit'},{requestId:'tiny'},{confirmed:1},{check:true},{iq:2000},{score:3},{mastered:true},
    {turns:[...order.turns,0]},{turns:Array(17).fill(-1)},{hits:order.hits.slice(1)},{hits:[]},{hits:Array(3).fill([0,0])},
    {hits:[[0,-1],...order.hits.slice(1)]},{hits:[...order.hits,order.hits[0]]},{hits:null},{turns:[]},{turns:[1,'1']}]){
    const out=await post({...order,...bad});assert.equal(out.status,400,JSON.stringify(bad));
  }
  assert.equal(count(),0);
  const results=await Promise.all([post(order),post(order)]);
  assert.deepEqual(results.map(r=>r.status),[200,200]);assert.deepEqual(results.map(r=>r.replayed).sort(),[false,true]);
  assert.deepEqual(results[0].receipt,results[1].receipt);
  assert.equal((await post(lookup(order))).replayed,true);
  assert.equal((await post({...order,turns:[1,-1,...order.turns]})).status,409);
  assert.equal(count(),1);
});

test('铁砂掌 · 暂停写入或存档中断不留半单，重开后同号只记一次',t=>{
  let paused=true;
  const {p,view,act,count,db,filename,now,actors}=setup(t,{isDeploymentDraining:()=>paused});
  const order=play(view());
  assert.throws(()=>act(order),{code:'PALM_PAUSED'});assert.equal(count(),0);
  paused=false;db.exec("CREATE TRIGGER stop_palm AFTER INSERT ON iron_palm_practice BEGIN SELECT RAISE(ABORT,'practice aborted'); END");
  assert.throws(()=>act(order),/practice aborted/);assert.equal(count(),0);db.exec('DROP TRIGGER stop_palm');
  const done=act(order);paused=true;
  assert.deepEqual(act(lookup(order)).receipt,done.receipt);
  const again=createStore({filename,now,getLiveActor:(account,c)=>actors.get(account)?.sessionId===c.sessionId?actors.get(account):null});
  try{
    assert.deepEqual(again.getIronPalm(p.account,p.context).palm.record,done.palm.record);
    assert.equal(again.ironPalmAction(p.account,order,p.context).replayed,true);assert.equal(count(),1);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{again.close();}
});

test('铁砂掌 · 桌面和缩放触屏按石块区域换算落点，不收面板外点击',()=>{
  const ticket='9ad43ac55dba'.padEnd(32,'f');
  for(const [width,height] of [[480,244],[240,122],[335.5,153.25],[940,491]]){
    const box={left:106.5,top:75.75,width,height};
    const point=(x,y)=>scaledPoint(box,box.left+x,box.top+y);
    for(let i=0;i<3;i++){
      const s=stone(ticket,i);
      const p=point((s.cx+.5)*width/480,(s.cy+.5)*height/244);
      assert.deepEqual(p,[s.cx,s.cy]);assert.ok(lands(s,p));
      assert.equal(lands(s,point(1,1)),false);
    }
    for(const [x,y] of [[-1,1],[1,-1],[width,0],[0,height],[NaN,4]])
      assert.equal(point(x,y),null);
    assert.equal(scaledPoint(box,box.left,null),null);
  }
  assert.equal(scaledPoint({width:0,height:99,left:0,top:0},0,1),null);
});

test('铁砂掌 · 浏览器验证原单、首次练成站台和身份，切站后可查原记录',t=>{
  const {view,p,act}=setup(t);
  const reading=view(),body=play(reading);
  assert.equal(verify(reading),true);assert.equal(verify(null),false);
  const {palm,profile}=reading;
  for(const patch of [{server:0},{server:palm.server+1},{scene:'6'},{account:''},{ticket:'x'},{book:'old'},
    {account:p.account+'7'},{record:{}}])
    assert.equal(verify({profile,palm:{...palm,...patch}}),false);
  const answer=act(body),receipt=answer.receipt,check=lookup(body);
  assert.equal(verify(answer,body),true);
  assert.equal(verify(answer),false);assert.equal(verify(answer,check),false);
  for(const patch of [{changed:true},{requestId:randomUUID()},{owner:body.owner+'7'},
    {action:'collect'},{server:receipt.server+1},{recordedAt:0}]){
    assert.equal(verify({...answer,receipt:{...receipt,...patch}},body),false);
  }
  const otherStation={...answer,replayed:true,profile:{...profile,server:profile.server+1},
    palm:{...answer.palm,server:profile.server+1,ticket:'b'.repeat(32)}};
  assert.equal(verify(otherStation,body),false);
  assert.equal(verify(otherStation,check),true);
  assert.equal(verify(otherStation,{...check,owner:'guest'}),false);
  assert.equal(verify(otherStation,{...check,requestId:randomUUID()}),false);
  assert.equal(verify(view()),true);
});
