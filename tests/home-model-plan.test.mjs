import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {PATTERN_ROOMS} from '../server/home-model-catalog.mjs';
import {createStore} from '../server/store.mjs';

const room='mushroom1',music='32000027',bath='32000011';
const plan=(modelId=music,planVersion=0,where=room)=>({
 action:'useModel',requestId:randomUUID(),room:where,server:1,modelId,planVersion
});
function setup(t){
 const e=sceneActivity(t),{store,actors,player}=e;
 const p=player('红豆泡芙','1'),{account,context}=p,friend=player('羊角面包','1');
 store.respondFriend(friend.account,store.requestFriend(account,friend.account).request.id,'accept');
 function enter(where=room,owner=account){
  p.visit(where);actors.get(account).owner=owner;
  store.savePosition(account,{scene:where,visitOwner:owner,server:1});
 }
 const home=()=>store.getHome(account).home;
 const act=body=>store.homeAction(account,body,context);
 enter();
 return {...e,p,account,context,friend,home,act,enter};
}

test('格子屋 · 27 套设计按房间独立保存，不赠家具，不改互动、余额、墙面或摆放，访客不见图纸',t=>{
 const g=setup(t),old=g.home(),before=g.p.profile();
 assert.equal(old.modelPlans,undefined);
 for(const [v,r] of PATTERN_ROOMS.entries()){
  const res=g.act(plan(r.id,v));
  const {modelPlans,...rest}=res.home;
  assert.equal(modelPlans[room].modelId,r.id);assert.equal(modelPlans[room].version,v+1);
  assert.deepEqual(rest,old);
 }
 assert.equal(g.p.profile().coins,before.coins);assert.deepEqual(g.p.profile().inventory,before.inventory);
 g.enter('garden1');g.act(plan(music,0,'garden1'));
 const own=g.home();
 assert.equal(own.modelPlans[room].version,27);assert.equal(own.modelPlans.garden1.version,1);
 assert.equal(g.store.getHome(g.friend.account,g.account).home.modelPlans,undefined);
 const reopened=createStore({filename:g.filename,now:g.now});
 try{assert.deepEqual(reopened.getHome(g.account).home.modelPlans,own.modelPlans);}finally{reopened.close();}
});

test('格子屋 · 本人站台、房间、连接和输入以服务端为准，拒绝实景房、访客及离线重放',t=>{
 const g=setup(t),b=plan(),a=g.actors.get(g.account);
 for(const patch of [{modelId:'tour-study'},{modelId:32000027},{modelId:'32000000'},{placements:[]},{requestId:''},
  {planVersion:Number.MAX_SAFE_INTEGER},{planVersion:-1},{planVersion:'0'},{planVersion:0.5},{modelId:undefined}])
  assert.throws(()=>g.act({...b,...patch}),e=>e.status===400);
 for(const patch of [{server:2},{room:'garden1'},{server:'1'}])
  assert.throws(()=>g.act({...b,...patch}),{code:'MODEL_PLAN_ROOM'});
 for(const patch of [{scene:'farm'},{server:3},{owner:g.friend.account},{teamId:7},{sessionId:'new'}]){
  g.actors.set(g.account,{...a,...patch});assert.throws(()=>g.act(b),{code:'MODEL_PLAN_ROOM'});
 }
 g.enter(room,g.friend.account);assert.throws(()=>g.act(b),{code:'MODEL_PLAN_ROOM'});
 g.enter('home');assert.throws(()=>g.act(plan(music,0,'home')),{code:'MODEL_PLAN_ROOM'});
 assert.equal(g.home().modelPlans,undefined);
 g.enter();g.act(b);g.actors.delete(g.account);
 assert.throws(()=>g.act(b),{code:'MODEL_PLAN_ROOM'});
});

test('格子屋 · HTTP 同号重试只记一次，两个窗口换图只能成功一次，停用保留版本防旧窗口回写',async t=>{
 const g=setup(t),http=await activityApi(t,g),submit=body=>http(g.p,'home/action',body);
 const b=plan(),before=g.p.profile();
 const replies=await Promise.all([submit(b),submit(b)]);
 assert.deepEqual(replies.map(r=>r.status),[200,200]);assert.deepEqual(replies.map(r=>r.replayed).sort(),[false,true]);
 assert.equal(g.p.profile().revision,before.revision+1);
 assert.equal((await submit({...b,modelId:bath})).status,409);assert.equal((await submit(plan(music,1))).status,409);
 const changed=await Promise.all([submit(plan(bath,1)),submit(plan('32000001',1))]);
 assert.deepEqual(changed.map(r=>r.status).sort(),[200,409]);
 const stop=plan(null,2);assert.equal((await submit(stop)).status,200);assert.equal((await submit(stop)).replayed,true);
 for(const cmd of [b,plan(bath),plan(null,3)])assert.equal((await submit(cmd)).status,409);
 assert.deepEqual(g.home().modelPlans[room],{version:3,modelId:null,requestId:stop.requestId});
});

test('格子屋 · 保存个人资料失败时不留下使用中的样板房',t=>{
 const g=setup(t),old=g.home(),b=plan();
 g.db.exec("CREATE TRIGGER fail_plan BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'fail plan'); END");
 assert.throws(()=>g.act(b),/fail plan/);g.db.exec('DROP TRIGGER fail_plan');
 assert.deepEqual(g.home(),old);assert.equal(g.act(b).replayed,false);
});
