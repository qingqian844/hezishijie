import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const oneDay=86400000;
const items=(energy,wrenches)=>[{id:'energy',quantity:energy},{id:'wrenches',quantity:wrenches}];
function garage(t){
  const x=sceneActivity(t),{store}=x,a=x.player('新车手','garage');
  const state=()=>store.getSceneGifts(a.account,'garage').sceneGifts;
  const claim=(body,context=a.context)=>store.claimSceneGift(a.account,'garage',body,context);
  const gift=(envoy=true)=>({requestId:randomUUID(),day:state().day,...(envoy?{tier:'envoy',server:1}:{})});
  function stock(){
    const {energy,wrenches}=store.getGarage(a.account).garage;
    return {energy,wrenches};
  }
  function trial(){
    a.visit('4');
    const {day,slot,ticket}=store.getDreamTrial(a.account,a.context).trial;
    const {receipt}=store.dreamTrialAction(a.account,{day,slot,ticket,confirmed:true,action:'claim',requestId:randomUUID()},a.context);
    a.visit('garage');return receipt;
  }
  return {...x,state,claim,gift,stock,a,trial};
}

test('车库两档各记一次，先领密使、并发和补发回执都不消耗普通礼',async t=>{
  const x=garage(t),{a,trial,stock,state,gift}=x,send=await activityApi(t,x),path='garage/gifts/claim';
  const req=gift(),first=(await send(a,'garage/gifts')).sceneGifts;
  assert.equal(first.envoy.canClaim,false);
  assert.deepEqual(first.today,items(500,1));assert.deepEqual(first.tomorrow,items(500,2));
  assert.deepEqual(first.envoy.today,items(1000,2));assert.deepEqual(first.envoy.tomorrow,items(1000,3));
  assert.equal((await send(a,path,req)).status,409);
  const {expiresAt}=trial();assert.equal(state().envoy.expiresAt,expiresAt);
  for(const patch of [{quantity:3},{tier:'garage'},{server:undefined},{server:-1},{day:'1'}])
    assert.equal((await send(a,path,{...req,...patch})).status,400);
  const [firstPay,other]=await Promise.all([send(a,path,req),send(a,path,req)]);
  assert.deepEqual([firstPay.replayed,other.replayed].sort(),[false,true]);
  assert.deepEqual(firstPay.receipt,other.receipt);
  assert.deepEqual(firstPay.receipt.items,first.envoy.today);
  assert.equal(firstPay.receipt.tier,'envoy');assert.equal(firstPay.receipt.server,1);
  assert.ok(state().canClaim&&state().envoy.claimed);
  assert.equal((await send(a,path,gift())).status,409);
  assert.equal((await send(a,path,{...gift(false),requestId:req.requestId})).status,409);
  assert.deepEqual(stock(),{energy:1000,wrenches:2});
  assert.equal((await send(a,path,gift(false))).status,200);
  assert.deepEqual(stock(),{energy:1500,wrenches:3});
  assert.equal(state().envoy.claimId,firstPay.receipt.id);assert.ok(state().claimed);
});

test('连续进入才累计，第二天预览可兑现，三天封顶，漏进一天从头算',t=>{
  const {a,trial,stock,state,gift,claim,tick}=garage(t);
  trial();
  const req=gift(),paid=claim(req),next=state();
  tick(13*3600000);assert.equal(state().streakDays,0);
  assert.throws(()=>claim(gift()),{code:'SCENE_GIFT_ENTRY'});
  a.visit('garage');assert.equal(state().streakDays,2);
  assert.deepEqual(state().today,next.tomorrow);assert.deepEqual(state().envoy.today,next.envoy.tomorrow);
  assert.deepEqual(claim(req).receipt,paid.receipt);assert.equal(state().envoy.claimed,false);
  assert.throws(()=>claim({...req,requestId:randomUUID()}),{code:'SCENE_GIFT_NEW_DAY'});
  assert.deepEqual(claim(gift(false)).receipt.items,items(500,2));
  assert.deepEqual(claim(gift()).receipt.items,items(1000,3));
  tick(oneDay);a.visit('garage');trial();
  assert.deepEqual(claim(gift(false)).receipt.items,items(500,3));
  assert.deepEqual(claim(gift()).receipt.items,items(1000,4));
  tick(oneDay);a.visit('garage');assert.equal(state().streakDays,4);
  assert.deepEqual(state().today,items(500,3));assert.deepEqual(state().envoy.today,items(1000,4));
  assert.deepEqual(stock(),{energy:4000,wrenches:14});
  tick(oneDay*2);a.visit('garage');assert.equal(state().streakDays,1);
  assert.deepEqual(state().today,items(500,1));assert.deepEqual(state().envoy.today,items(1000,2));
});

test('密使礼要求现场、本人、同站和有效体验，过期仍能找回已发的同一张回执',t=>{
  const {a,player,actors,trial,stock,state,gift,claim,tick,now}=garage(t);
  const b=player('邻居车手','garage'),{expiresAt}=trial(),req=gift();
  assert.throws(()=>claim(req,b.context),{code:'SCENE_GIFT_ENTRY'});
  assert.throws(()=>claim({...req,server:2}),{code:'SCENE_GIFT_ENTRY'});
  actors.get(a.account).owner=b.account;
  assert.throws(()=>claim(req),{code:'SCENE_GIFT_ENTRY'});
  a.visit('garage');const receipt=claim(req).receipt;
  a.visit('garage',2);assert.throws(()=>claim({...req,server:2}),{code:'SCENE_GIFT_CONFLICT'});
  a.visit('garage');tick(expiresAt-now());
  assert.equal(state().envoy.expiresAt,null);assert.deepEqual(claim(req).receipt,receipt);
  a.visit('garage');assert.throws(()=>claim(gift()),{code:'SCENE_GIFT_ENVOY'});
  assert.deepEqual(stock(),{energy:1000,wrenches:2});assert.equal(state().canClaim,true);
});

test('密使礼扳手超限时能量和密使领取记录回滚，保留已经领取的普通礼',t=>{
  const {a,db,trial,stock,state,gift,claim}=garage(t);
  trial();claim(gift(false));const req=gift();
  db.prepare("UPDATE garage_state SET data=json_set(data,'$.wrenches',999999) WHERE account=?").run(a.account);
  const before=a.profile().revision;
  assert.throws(()=>claim(req),{code:'GARAGE_RESOURCE_LIMIT'});
  assert.equal(state().envoy.canClaim,true);assert.equal(state().claimed,true);
  assert.deepEqual(stock(),{energy:500,wrenches:999999});assert.equal(a.profile().revision,before);
  db.prepare("UPDATE garage_state SET data=json_set(data,'$.wrenches',999998) WHERE account=?").run(a.account);
  assert.deepEqual(claim(req).receipt.items,items(1000,2));
  assert.deepEqual(stock(),{energy:1500,wrenches:1000000});
});

test('升级前连续第二天已领一把扳手，今日按原收据显示，明日按新规则且不补发',t=>{
  const {a,db,state,gift,claim,stock,tick,trial}=garage(t);
  tick(oneDay);a.visit('garage');const old=gift(false);
  const receipt={...old,id:randomUUID(),scene:'garage',items:items(500,1),claimedAt:Date.parse(old.day+'T03:00:00Z')};
  db.prepare("UPDATE scene_gift_days SET request_id=?,receipt=? WHERE scene='garage' AND day=? AND account=?")
    .run(old.requestId,JSON.stringify(receipt),old.day,a.account);
  const start=stock();
  assert.equal(state().streakDays,2);assert.deepEqual(state().today,receipt.items);
  assert.deepEqual(state().tomorrow,items(500,3));assert.deepEqual(claim(old).receipt,receipt);
  assert.throws(()=>claim(gift(false)),{code:'SCENE_GIFT_CLAIMED'});assert.deepEqual(stock(),start);
  trial();assert.deepEqual(claim(gift()).receipt.items,items(1000,3));
  assert.deepEqual(state().today,receipt.items);
});
