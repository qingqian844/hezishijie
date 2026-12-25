import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {activityApi} from './helpers/scene-activity.mjs';
import {gardener} from './helpers/farm-gardener.mjs';

const june=Date.parse('2013-06-20T00:00:00+08:00'),day=86400000,end=june+7*day;
const cropId='22000043',hat='10368',grow=900000;
function garden(t,time=june,server=1){
  const g=gardener(t,server,time),{db,read,act,a}=g;
  read();
  db.prepare("UPDATE farms SET data=json_set(data,'$.xp',517) WHERE account=?").run(a);
  const buy=(quantity=3)=>act({action:'buy',cropId,quantity});
  const order=()=>({action:'greenHat',requestId:randomUUID(),server,quantity:3,confirmed:true,cropId});
  function fill(){
    buy();
    const picks=[0,1,2].map(n=>g.plant(n,cropId,false));
    g.tick(grow);picks.forEach(act);
    return picks;
  }
  return {...g,buy,order,fill};
}

test('绿色小能手 · 按采收时刻判定北京日期，前一天播种、魔晶增产和活动结束后重查',t=>{
  const {read,act,plant,buy,at,tick,order,db,a}=garden(t,june-grow-1);
  assert.equal(read().green.active,false);
  buy(4);
  const [early,first,last,late]=[0,1,2,3].map(i=>plant(i,cropId,i===1));
  // 已成功魔晶增产的快照。普通七彩小丑的浇水和阳光只缩短时间。
  assert.ok(read().plots[1].readyAt<june-1);
  db.prepare("UPDATE farms SET data=json_set(data,'$.plots[1].boostBonus',1,'$.plots[1].boostAttempts',1) WHERE account=?").run(a);
  at(june-1);
  assert.equal(act(early).greenLeaf,undefined);
  tick(1);
  assert.equal(read().green.active,true);
  const before=read().produce[cropId],r=act(first);
  assert.deepEqual(r.greenLeaf,{cropId,plot:1,plantedAt:first.plantedAt,at:june,before:0,after:1});
  assert.equal(r.harvest.quantity,3);assert.equal(r.harvest.boostBonus,1);
  assert.equal(read().produce[cropId],before+r.harvest.quantity);
  assert.equal(act(first).receiptId,r.receiptId);
  assert.equal(read().green.leaves,1);
  at(end-1);
  assert.equal(act(last).greenLeaf.after,2);
  at(end);
  assert.equal(act(late).greenLeaf,undefined);
  assert.equal(read().green.active,false);
  assert.equal(read().green.leaves,2);
  assert.equal(act(first).replayed,true);
  assert.throws(()=>act(order()),{code:'FARM_GREEN_SHORT'});
  at(june+365*day);assert.ok(read().green.active);
  buy(1);const next=plant(1,cropId,false);
  assert.equal(act(first).replayed,true);assert.equal(read().plots[1].plantedAt,next.plantedAt);
  tick(grow);assert.equal(act(next).greenLeaf.after,3);
});

test('三株集齐后收第四株只入库，收集期过后可以换帽，离场重进按原单核对',t=>{
  const g=garden(t,june,20),{read,act,a,store,order,fill,plant,tick,buy,at,p}=g;
  const before=store.getProfile(a).coins;
  const [one]=fill();
  assert.equal(read().green.leaves,3);assert.equal(read().produce[cropId],6);
  buy(1);const extra=plant(3,cropId,false);tick(grow);
  assert.equal(act(extra).greenLeaf,undefined);
  assert.equal(read().produce[cropId],8);
  at(end+day);
  const ticket=order(),saved=act(ticket);
  assert.equal(saved.greenHat.at,end+day);assert.equal(saved.farm.green.redeemed,end+day);
  assert.equal(saved.farm.green.active,false);assert.equal(saved.farm.green.leaves,0);
  assert.deepEqual(saved.profile.inventory.caps,[[hat,'绿色精灵帽',0,'Infinity']]);
  assert.equal(saved.profile.outfit.hat,'default');assert.equal(saved.profile.coins,before-120);
  assert.equal(act(one).greenLeaf.after,1);assert.equal(read().green.leaves,0);
  assert.throws(()=>act(order()),{code:'FARM_GREEN_TAKEN'});
  const second=createStore({filename:g.filename,now:g.now,getLiveActor:id=>g.actors.get(id)});
  try{
    const copy=second.farmAction(a,ticket,p.context);
    assert.equal(copy.replayed,true);assert.equal(copy.receiptId,saved.receiptId);
    assert.deepEqual(copy.profile.inventory.caps,saved.profile.inventory.caps);
    assert.equal(copy.farm.produce[cropId],8);
  }finally{second.close();}
});

test('绿色小能手 · 访客看不到私人的集叶卡，拒绝代收、错站、改份数与领取第二顶',async t=>{
  const g=garden(t),{read,act,store,order,pause,enter,plant,buy,tick,a,p}=g;
  const friend=g.player('熊熊园丁','1').account;
  const api=await activityApi(t,g),post=b=>api(p,'farm/action',b);
  const q=order();
  assert.equal((await api(null,'farm/action',q)).status,401);
  for(const change of [{server:20},{confirmed:1},{quantity:1},{quantity:'3'},{requestId:' '},
      {cropId:'22000001'},{owner:friend},{round:1},{unitPrice:1}]){
    const r=await post({...q,...change});assert.ok([400,409].includes(r.status));
  }
  buy();const picks=[0,1,2].map(n=>plant(n,cropId,false));tick(grow);
  assert.throws(()=>act({action:'harvest',plot:0}),{code:'FARM_GREEN_PLANT'});
  enter(friend);assert.throws(()=>act(picks[0]),{code:'FARM_GREEN_ROOM'});enter();
  g.actors.get(a).server=20;assert.throws(()=>act(picks[0]),{code:'FARM_GREEN_ROOM'});enter();
  const [x,y]=await Promise.all([post(picks[0]),post(picks[0])]);
  assert.deepEqual([x.status,y.status],[200,200]);assert.equal(x.receiptId,y.receiptId);
  assert.equal(+!!x.replayed + +!!y.replayed,1);
  assert.equal(store.getFarm(friend,a).farm.green,undefined);
  assert.equal(read().green.leaves,1);
  act(picks[1]);act(picks[2]);
  enter(friend);assert.throws(()=>act(q),{code:'FARM_GREEN_ROOM'});enter();
  pause(true);assert.throws(()=>act(q),{code:'FARM_GREEN_PAUSED'});pause(false);
  const [l,r]=await Promise.all([post(q),post(q)]);
  assert.deepEqual([l.status,r.status],[200,200]);assert.notEqual(l.replayed,r.replayed);
  assert.equal(l.receiptId,r.receiptId);
  pause(true);assert.equal(act(q).receiptId,l.receiptId);pause(false);
  assert.throws(()=>act(order()),{code:'FARM_GREEN_TAKEN'});
  enter(a,20);
  assert.throws(()=>act({...q,server:20}),{code:'FARM_GREEN_STATION'});
  assert.equal(read().green.leaves,0);assert.equal(store.getProfile(a).inventory.caps.length,1);
  assert.equal(store.getProfile(friend).inventory.caps.length,0);
});

test('小绿叶 · 收获或入包失败时，产量、叶子、帽子和原收据都能一起回滚',t=>{
  const {db,read,act,plant,tick,buy,order,store,a}=garden(t);
  buy();const picks=[0,1,2].map(n=>plant(n,cropId,false));tick(grow);
  db.exec("CREATE TRIGGER no_leaf BEFORE INSERT ON farm_receipts WHEN NEW.action='harvest' BEGIN SELECT RAISE(ABORT,'no_leaf'); END;");
  assert.throws(()=>act(picks[0]),/no_leaf/);
  assert.equal(read().green.leaves,0);assert.equal(read().xp,517);
  assert.equal(read().plots[0].cropId,cropId);assert.equal(read().produce[cropId]??0,0);
  db.exec('DROP TRIGGER no_leaf');
  picks.forEach(act);
  const q=order();
  db.exec("CREATE TRIGGER no_hat BEFORE UPDATE OF profile ON users BEGIN SELECT RAISE(ABORT,'no_hat'); END;");
  assert.throws(()=>act(q),/no_hat/);
  db.exec('DROP TRIGGER no_hat');
  assert.equal(read().green.leaves,3);assert.equal(read().green.redeemed,null);
  assert.equal(store.getProfile(a).inventory.caps.length,0);
  assert.equal(act(q).replayed,false);
  assert.equal(db.prepare("SELECT count(*) AS n FROM farm_receipts WHERE action='greenHat'").get().n,1);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
