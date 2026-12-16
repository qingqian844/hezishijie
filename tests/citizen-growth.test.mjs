import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {createStore} from '../server/store.mjs';
const H=3600000;
const task=(action,item,extra={})=>({action,requestId:randomUUID(),...(item?{item}:{}),...extra});
function setup(t,scene='treeHouse'){
  const x=sceneActivity(t),p=x.player('小葱',scene),a=p.account;
  const read=()=>x.store.getGrowth(a,p.context);
  const run=(b,c=p.context)=>x.store.growthAction(a,b,c);
  function patch(items,changes={}){
    const profile={...p.profile(),...changes};profile.inventory.items=items;
    delete profile.movementSpeed;
    x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),a);
  }
  function online(ms){
    for(let i=1;ms>0;i++,ms-=24*H)x.db.prepare('INSERT INTO online_gift_days VALUES(?,?,?,1,1,0)').run(a,'2026-10-0'+i,Math.min(ms,24*H));
  }
  return {x,p,a,read,run,patch,online};
}
const cases=[['水葱','shuicong','水'],['火鸡','huoji','火'],['风蜜','fengmi','风'],['土豆','tudou','土']];
for(const [i,[name,key,sign]] of cases.entries()){
  const id=String(12055+i),potion=String(16016+i);
  test(sign+'像：旧编号、捕捉单件和炼金堆叠混合，合成后仅扣五，使用一瓶不延长领奖时间',t=>{
    const {x,a,read,run,patch}=setup(t);
    patch([[name,Number(id),3,2],[name,key,3],[name,id,3,3]]);
    const before=x.store.getOnlineGifts(a).onlineGifts.onlineMs;
    assert.equal(read().growth.kinds[i].quantity,6);
    const brewed=task('brew',id),b=run(brewed);
    assert.deepEqual(b.profile.inventory.items,[[name,id,3,1],[sign+'像成长剂',potion,3,1]]);
    assert.equal(run(brewed).replayed,true);
    assert.throws(()=>run(task('brew',id)),{code:'GROWTH_MISSING'});
    const use=task('use',potion),done=run(use);
    assert.equal(done.receipt.credit,5*H);assert.equal(done.growth.kinds[i].bottles,0);
    assert.equal(run(use).replayed,true);
    assert.equal(read().growth.age.total,5*H);
    assert.equal(x.store.getOnlineGifts(a).onlineGifts.onlineMs,before);
    assert.equal(x.store.getBackpack(a).book.age.remainingHours,5);
    assert.throws(()=>run(task('use',potion)),{code:'GROWTH_MISSING'});
    assert.equal(fleaItemDescriptor('items',[name,key,3]).name,name);
    assert.equal(fleaItemDescriptor('items',['成长剂',potion,3]).name,sign+'像成长剂');
  });
}
test('魔法树屋和食品收购机分场操作，售卖数量、余额、库存和跨重试校验',t=>{
  const {p,run,patch}=setup(t);patch([['土豆','12058',3,5],['土豆','tudou',3,15]]);
  const sale=task('sell','12058',{quantity:17});
  assert.throws(()=>run(sale),{code:'GROWTH_ROOM'});
  p.visit('coffee2');
  assert.throws(()=>run(task('brew','12058')),{code:'GROWTH_ROOM'});
  const before=p.profile().coins;
  const sold=run(sale);assert.equal(sold.profile.coins,before+170);assert.equal(sold.growth.kinds[3].quantity,3);
  assert.equal(run(sale).replayed,true);
  assert.throws(()=>run({...sale,quantity:1}),{code:'GROWTH_CONFLICT'});
  assert.throws(()=>run({...sale,requestId:randomUUID()}),{code:'GROWTH_MISSING'});
  assert.equal(p.profile().coins,before+170);
  patch([['土豆','tudou',3,5]],{coins:999999999});
  const then=p.profile();
  assert.throws(()=>run(task('sell','12058',{quantity:1})),{code:'BALANCE_LIMIT'});
  assert.deepEqual(p.profile(),then);
});
test('领证前一毫秒不能领，补至16岁后不消耗第二瓶。证件与出生证互不影响且不出售',t=>{
  const {x,p,a,read,run,patch,online}=setup(t,'townHall');
  online(160*H-1);
  patch([['土像成长剂','16019',3,2]]);
  const birth=x.store.getBirth(a),print=task('print'),issue=task('use','16019');
  assert.equal(read().growth.age.level,15);
  assert.throws(()=>run(print),{code:'GROWTH_AGE'});
  assert.equal(run(issue).receipt.credit,1);
  assert.equal(read().growth.age.level,16);
  assert.throws(()=>run(task('use','16019')),{code:'GROWTH_AGE'});
  assert.equal(read().growth.kinds[3].bottles,1);
  const before=p.profile(),result=run(print);
  assert.equal(result.growth.hasCard,true);assert.equal(result.growth.age.issuedAt,x.now());
  assert.equal(run(print).profile.revision,result.profile.revision);
  assert.throws(()=>run(task('print')),{code:'GROWTH_ISSUED'});
  assert.equal(p.profile().coins,before.coins);assert.deepEqual(x.store.getBirth(a),birth);
  assert.equal(fleaItemDescriptor('items',['身份证',12052,3]),null);
  assert.equal(p.profile().inventory.items.filter(r=>r[1]==='12052').length,1);
  const b=x.player('同班同学','townHall').account;
  assert.equal(x.store.getPublicPlayer(b,a).user.progress.playAge,undefined);
  const id=x.store.requestFriend(b,a).request.id;x.store.respondFriend(a,id,'accept');
  const age=x.store.getBackpack(a).book.age;
  assert.deepEqual(age,{level:16,remainingHours:10,rule:'local-play-hours-v1'});
  assert.deepEqual(x.store.getPublicPlayer(b,a).user.progress.playAge,age);
  const restarted=createStore({filename:x.filename,now:x.now,getLiveActor:()=>x.actors.get(a)});
  try{
    const same=restarted.growthAction(a,print,p.context);
    assert.equal(same.replayed,true);assert.equal(same.growth.age.credit,1);assert.equal(same.growth.hasCard,true);
  }finally{restarted.close();}
});
test('旧身份证、背包空间和设备状态不会造成重复领证或无效加成',t=>{
  const {x,p,run,patch,online}=setup(t,'townHall');online(161*H);
  patch([['旧身份证',12052,3]]);
  assert.throws(()=>run(task('print')),{code:'GROWTH_ISSUED'});
  patch(Array(10000).fill(['水葱','12055',3]));
  assert.throws(()=>run(task('print')),{code:'GROWTH_FULL'});
  assert.equal(x.db.prepare('SELECT count(*) n FROM citizen_growth').get().n,0);
  patch([]);assert.equal(run(task('print')).growth.hasCard,true);p.visit('treeHouse');
  assert.throws(()=>run(task('print')),{code:'GROWTH_ROOM'});
  assert.throws(()=>run(task('use','16016'),{}),{code:'GROWTH_ROOM'});
});
test('真实 HTTP：本人房间、固定配方、收据复用和背包广播；不接受改写时长或单价',async t=>{
  const {x,p,patch}=setup(t);
  const seen=[],request=await activityApi(t,x,{onProfile:r=>seen.push(r.revision)});
  patch([['火鸡',12056,3,5],['水葱','12055',3,1]]);
  assert.equal((await request(null,'growth')).status,401);
  assert.equal((await request(p,'growth?room=treeHouse')).status,400);
  const info=await request(p,'alchemy');assert.equal(info.alchemy.materials.find(m=>m.id==='huoji').quantity,5);
  const op=task('brew','12056');
  for(const body of [{...op,account:p.account},{...op,price:0},{...op,credit:100},{...op,item:'16017'},task('print','12052'),
    task('sell','12055',{quantity:-2}),task('sell','12055',{quantity:0.5}),task('sell','12055',{quantity:10001})])
    assert.equal((await request(p,'growth/action',body)).status,400);
  const r=await request(p,'growth/action',op);assert.equal(r.status,200);assert.equal(r.receipt.reward,'16017');
  assert.equal((await request(p,'growth/action',op)).replayed,true);assert.deepEqual(seen,[r.profile.revision]);
  assert.equal((await request(p,'alchemy')).alchemy.materials.find(m=>m.id==='huoji').quantity,0);
  assert.equal((await request(p,'growth/action',task('use','16017'))).growth.age.credit,5*H);
  const other=x.store.createSession(p.account);
  assert.equal((await request({context:other},'growth')).status,409);
});
