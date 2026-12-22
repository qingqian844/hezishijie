import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './helpers/scene-activity.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {createStore} from '../server/store.mjs';
import {lifeCatalog} from '../server/life-catalog.mjs';

const room='mushroom1';
const goods=[
  ['14353','作业满分床',600],['14307','茸茸床',600],['14309','藤蔓澡盆',580],
  ['14375','圣诞祝福窗帘',210],['14374','圣诞挂钟',180],['14343','五道杠窗帘',280],['14333','粉红楼梯',200]
];
function shop(t){
  const g=sceneActivity(t),{store,db,actors,player}=g;
  const a=player('暖风','4'),b=player('雨点','4');
  const enter=(p=a,owner=p.account,scene=room)=>{
    store.savePosition(p.account,{scene,visitOwner:owner,server:1});
    actors.set(p.account,{account:p.account,scene,owner,server:1,sessionId:p.context.sessionId});
  };
  const view=()=>store.getHome(a.account).home;
  function start(){
    const {trial:{ticket,slot,day}}=store.getDreamTrial(a.account,a.context);
    store.dreamTrialAction(a.account,{action:'claim',ticket,slot,day,requestId:randomUUID(),confirmed:true},a.context);
    enter();
  }
  const order=(i=0,quantity=1)=>{
    const [itemId,,price]=goods[i];
    return {action:'checkout',itemId,quantity,price,currency:'coins',room,envoyUntil:view().envoyUntil,requestId:randomUUID()};
  };
  const buy=(body,context=a.context)=>store.homeAction(a.account,body,context);
  const paid=()=>db.prepare('SELECT count(*) n FROM home_furniture_orders').get().n;
  return {...g,a,b,view,enter,start,order,buy,paid};
}

test('家居店七个红标 · 原价入库，跨日过期后仍能转向收回和再摆，访客看不到体验期限',t=>{
  const {a,b,start,order,buy,paid,view,tick,store,filename,now}=shop(t);
  const {furniture,showroomPreviews,envoyDecorations}=lifeCatalog();
  assert.deepEqual([...showroomPreviews,...envoyDecorations].map(item=>[item.id,item.name,item.price]),goods);
  assert.ok(goods.every(([id])=>!furniture.some(item=>item.id===id)));
  assert.equal(view().envoyUntil,undefined);
  store.respondFriend(b.account,store.requestFriend(a.account,b.account).request.id,'accept');
  start();
  const until=view().envoyUntil;
  assert.equal(until,now()+86400000);
  assert.equal(store.getHome(b.account,a.account).home.envoyUntil,undefined);
  let coins=3000;
  for(const [i,[itemId,name,price]] of goods.entries()){
    const body=order(i),result=buy(body),{purchaseReceipt:r}=result;
    assert.equal(result.profile.coins,coins-=price);
    assert.equal(r.price,price);assert.equal(r.account,a.account);assert.equal(r.envoyUntil,until);
    assert.equal(r.room,room);assert.equal(r.requestId,body.requestId);
    assert.deepEqual(result.profile.inventory.furniture.at(-1),[itemId,name,0,'Infinity']);
    assert.equal(fleaItemDescriptor('furniture',[itemId,name,0,'Infinity']),null);
    assert.deepEqual(buy(body).purchaseReceipt,r);
    const {placement}=buy({action:'place',itemId,x:120+i*125,y:455,room});
    assert.equal(view().inventory.find(row=>row.itemId===itemId).available,0);
    assert.equal(store.getHome(b.account,a.account).home.placements.at(-1).id,placement.id);
  }
  assert.equal(a.profile().coins,350);assert.equal(paid(),7);
  assert.equal(b.profile().inventory.furniture.length,0);
  tick(86400000);
  assert.equal(view().envoyUntil,undefined);
  for(const {id:placementId,itemId} of view().placements){
    const {placement}=buy({action:'move',placementId,x:400,y:450,room,rotation:180});
    assert.equal(placement.rotation,180);
    buy({action:'store',placementId});
    assert.equal(view().inventory.find(row=>row.itemId===itemId).available,1);
    buy({action:'place',itemId,x:420,y:400,room});
  }
  const fair=store.getRoomFair(a.account,a.context);
  const {ticket,order:sort,page}=fair;
  assert.deepEqual(fair.preview.pieces.map(r=>r.itemId),goods.map(([id])=>id));
  const entry=store.roomFairAction(a.account,{action:'enter',ticket,page,order:sort,confirm:true},a.context);
  assert.ok(entry.mine);
  assert.doesNotMatch(JSON.stringify(entry.mine),/envoyUntil|requestId|coins|account/);
  const reader=createStore({filename,now});
  try{
    assert.deepEqual(reader.getHome(a.account).home.placements,view().placements);
    assert.equal(reader.getProfile(a.account).coins,350);
  }finally{reader.close();}
});

test('红标核价 · 体验、站台、小家、本人连接与订单相符才可扣款，普通入口不能买、送或寄售',t=>{
  const {a,b,order,enter,start,actors,now,buy,paid,store}=shop(t);
  const before=order();enter();
  assert.throws(()=>buy({...before,envoyUntil:now()+86400000}),{code:'HOME_ENVOY_CHANGED'});
  a.visit('4');start();const body=order();
  for(const [change,code] of [[{currency:'crystals'},'HOME_PRICE_CHANGED'],[{price:1},'HOME_PRICE_CHANGED'],
    [{itemId:'14369'},'UNKNOWN_FIELD'],[{envoyUntil:body.envoyUntil+1},'HOME_ENVOY_CHANGED'],
    [{envoyUntil:undefined},'FURNITURE_NOT_FOUND'],[{quantity:6},'INSUFFICIENT_FUNDS'],
    [{quantity:0},'INVALID_QUANTITY'],[{owner:b.account},'UNKNOWN_FIELD'],[{room:'home'},'HOME_ENVOY_ROOM']])
    assert.throws(()=>buy({...body,...change}),{code});
  assert.throws(()=>buy(body,b.context),{code:'HOME_ENVOY_ROOM'});
  actors.get(a.account).server=2;
  assert.throws(()=>buy(body),{code:'HOME_ENVOY_ROOM'});
  enter(a,b.account);assert.throws(()=>buy(body),{code:'HOME_ENVOY_ROOM'});
  enter();actors.delete(a.account);assert.throws(()=>buy(body),{code:'HOME_ENVOY_ROOM'});
  assert.equal(a.profile().coins,3000);assert.equal(paid(),0);
  enter();buy(body);
  assert.throws(()=>buy({action:'buy',itemId:body.itemId,quantity:1}),{code:'FURNITURE_NOT_FOUND'});
  assert.throws(()=>buy({action:'sellFurniture',itemId:body.itemId,room}),{code:'FURNITURE_NOT_FOUND'});
  const {envoyUntil,room:where,...plain}=body;
  assert.throws(()=>store.giftHome(a.account,{...plain,requestId:randomUUID(),action:'checkoutGift',recipient:b.account}),{code:'FURNITURE_NOT_FOUND'});
  assert.throws(()=>store.giftHome(a.account,{recipient:b.account,itemId:body.itemId,quantity:1}),{code:'FURNITURE_NOT_FOUND'});
  assert.equal(a.profile().coins,2400);assert.equal(a.profile().inventory.furniture.length,1);assert.equal(paid(),1);
});

test('体验在断线后到期 · 同单退回原回执，不能换品或再扣一次，多件库存只有一行，流水失败整单回滚',t=>{
  const {a,db,start,order,buy,paid,view,tick}=shop(t);
  start();
  const body=order(1,2);
  db.exec("CREATE TRIGGER test_fail BEFORE INSERT ON home_furniture_orders BEGIN SELECT RAISE(ABORT,'no receipt'); END;");
  assert.throws(()=>buy(body),/no receipt/);
  assert.equal(paid(),0);assert.equal(a.profile().coins,3000);assert.equal(a.profile().inventory.furniture.length,0);
  db.exec('DROP TRIGGER test_fail');
  const original=buy(body);
  assert.equal(original.purchaseReceipt.cost,1200);
  assert.deepEqual(view().inventory.filter(row=>row.itemId===body.itemId),[{itemId:body.itemId,owned:2,available:2}]);
  tick(86400000);
  const replay=buy(body);assert.equal(replay.replayed,true);
  assert.deepEqual(replay.purchaseReceipt,original.purchaseReceipt);
  for(const change of [{quantity:1},{itemId:'14353'},{room:'home'},{envoyUntil:body.envoyUntil+1}])
    assert.throws(()=>buy({...body,...change}),{code:'HOME_ORDER_CONFLICT'});
  assert.throws(()=>buy({...body,requestId:randomUUID()}),{code:'HOME_ENVOY_CHANGED'});
  assert.equal(a.profile().coins,1800);assert.equal(paid(),1);
});
