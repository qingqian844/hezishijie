import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {lifeCatalog} from '../server/life-catalog.mjs';
import {gardener} from './helpers/farm-gardener.mjs';
import {activityApi} from './helpers/scene-activity.mjs';

const start=Date.parse('2013-12-20T00:00:00+08:00'),dayMs=86400000,end=start+21*dayMs;
const id='christmas-cabin',supplyId='christmas';
function setup(t,time=start,server=1){
  const g=gardener(t,server,time);
  const order=()=>({server,confirmed:true,requestId:randomUUID()});
  const seed=()=>({...order(),action:'deerSeed',day:g.read().deer.day});
  const ticket=(quantity=1)=>{
    const {leaseUntil,round}=g.read().deer;
    return {...order(),action:'deerDays',quantity,round,leaseUntil};
  };
  const wear=()=>({action:'setLandscape',supplyId,requestId:randomUUID()});
  return {...g,seed,ticket,wear};
}

test('麋鹿的心愿 · 北京时间 12 月 20 日至次年 1 月 9 日每日领一颗，库存不随活动清空',t=>{
  const {read,act,at,seed,bag,store,a,plant,tick,ticket}=setup(t,start-1,20);
  const before=store.getProfile(a).coins,early=seed();
  assert.equal(read().deer.window,null);
  assert.throws(()=>act(early),{code:'FARM_DEER_DAY'});
  const offers=lifeCatalog();
  assert.equal(offers.cabinSeed.name,'圣诞小屋');
  assert.ok(offers.cabinSeed.exchangeOnly&&offers.cabinSeed.reconstructed&&!offers.seeds.some(s=>s.id===id));
  for(let i=0;i<21;i++){
    at(start+i*dayMs);
    assert.throws(()=>act(early),{code:'FARM_DEER_DAY'});
    const order=seed(),r=act(order);
    assert.equal(r.deer.before,i);assert.equal(r.deer.after,i+1);
    assert.equal(r.farm.deer.claimed,true);
    assert.equal(r.farm.seeds[id],i+1);
    assert.equal(r.farm.deer.window.season,2013);
    assert.throws(()=>act(seed()),{code:'FARM_DEER_CLAIMED'});
    assert.equal(act(order).receiptId,r.receiptId);
  }
  assert.equal(bag().seeds.find(r=>r.id===id).count,21);
  at(end);
  assert.equal(read().deer.window,null);
  assert.throws(()=>act(seed()),{code:'FARM_DEER_DAY'});
  const crop=plant(0,id,false);
  tick(179999);assert.throws(()=>act(crop),{code:'CROP_NOT_READY'});
  tick(1);const r=act(crop);
  assert.deepEqual(r.cabins,{id,quantity:1,before:0,after:1});
  assert.equal(act(crop).receiptId,r.receiptId);assert.equal(read().deer.collected,1);
  assert.equal(act(ticket()).deer.after,0);
  assert.equal(store.getProfile(a).coins,before);
});

test('麋鹿的心愿 · 收获按实际产量存小屋，卖光普通作物不扣小屋，手动换装，续期、到期再兑换和访客视图',t=>{
  const {read,act,at,seed,bag,store,a,plant,tick,ticket,wear,now,player}=setup(t);
  const other=player('冬天小鹿','1').account;
  act(seed());const cmd=plant(0,id,true);
  assert.equal(read().plots[0].readyAt,cmd.plantedAt+144000);
  tick(144000);const r=act(cmd);
  assert.equal(r.cabins.quantity,r.harvest.quantity);
  assert.equal(r.cabins.quantity,1);assert.equal(r.summer.amount,2);
  for(let i=1;i<=2;i++){
    at(start+i*dayMs);act(seed());const more=plant(i,id,false);
    tick(180000);assert.equal(act(more).cabins.after,i+1);
  }
  act({action:'buy',cropId:'22000001'});const cotton=plant(0,'22000001',false);
  tick(180000);act(cotton);
  const quote=read().saleAllQuote;
  assert.deepEqual(quote.items.map(r=>r.cropId),['22000001']);
  act({action:'sellAll',requestId:randomUUID(),quoteHash:quote.quoteHash});
  assert.equal(bag().produce.find(r=>r.id===id).count,3);
  assert.throws(()=>act(wear()),{code:'FARM_LANDSCAPE_EXPIRED'});
  assert.throws(()=>act(ticket(4)),{code:'FARM_DEER_SHORT'});
  const old=ticket(),first=act(ticket()).deer;
  assert.equal(first.from,now());assert.equal(first.expiresAt,now()+dayMs);
  assert.equal(read().supplies.active,null);
  assert.throws(()=>act(old),{code:'FARM_DEER_REFRESH'});
  act(wear());tick(10);
  const next=act(ticket(2)).deer;
  assert.equal(next.from,first.expiresAt);assert.equal(next.expiresAt,first.from+3*dayMs);
  assert.equal(read().supplies.active,supplyId);assert.equal(read().deer.collected,0);
  assert.ok(!bag().produce.some(r=>r.id===id));
  at(start+3*dayMs);act(seed());
  const visit=store.getFarm(other,a).farm;
  assert.equal(visit.deer,undefined);assert.equal(visit.seeds[id],undefined);
  assert.deepEqual(visit.supplies,{active:supplyId,expiresAt:next.expiresAt});
  const later=plant(0,id,false);tick(180000);act(later);
  at(next.expiresAt-1);assert.equal(read().supplies.active,supplyId);
  const stale=ticket();
  tick(1);assert.equal(read().supplies.active,null);
  assert.throws(()=>act(stale),{code:'FARM_DEER_REFRESH'});
  const again=act(ticket());
  assert.equal(again.deer.from,now());assert.equal(again.farm.supplies.active,null);
  assert.equal(act(wear()).farm.supplies.active,supplyId);
});

test('麋鹿的心愿 · 只在本人农场有效，种子与背景不能购买，同单并发和重启核对原收据',async t=>{
  const g=setup(t),{act,read,enter,seed,wear,ticket,player,p,a,db,tick,plant,pause}=g;
  const other=player('小法师','1').account;
  const api=await activityApi(t,g),post=b=>api(p,'farm/action',b);
  const q=seed();
  assert.equal((await api(null,'farm/action',q)).status,401);
  for(const change of [{server:20},{confirmed:false},{quantity:5},{day:'0'},{unitPrice:0},{cropId:id},{requestId:'bad'}])
    assert.ok([400,409].includes((await post({...q,...change})).status));
  for(const action of ['buy','sell'])assert.throws(()=>act({action,cropId:id}),{code:'FARM_DEER_ONLY'});
  assert.throws(()=>act({action:'buy',seedId:id}),{code:'FARM_DEER_ONLY'});
  assert.throws(()=>act({...wear(),action:'buySupply',quantity:1,currency:'crystals',unitPrice:99}),{code:'FARM_SUPPLY_PRICE'});
  enter(other);assert.throws(()=>act(q),{code:'FARM_DEER_ROOM'});enter();
  g.actors.get(a).server=20;assert.throws(()=>act(q),{code:'FARM_DEER_ROOM'});enter();
  pause(true);assert.throws(()=>act(q),{code:'FARM_DEER_PAUSED'});pause(false);
  const [lo,hi]=await Promise.all([post(q),post(q)]);
  assert.deepEqual([lo.status,hi.status],[200,200]);assert.notEqual(lo.replayed,hi.replayed);
  assert.equal(lo.receiptId,hi.receiptId);assert.deepEqual(lo.deer,hi.deer);
  assert.equal(read().deer.stock,1);
  assert.throws(()=>act({...q,day:q.day+1}),{code:'FARM_DEER_ORDER'});
  enter(other);assert.throws(()=>plant(0,id),{code:'FARM_DEER_ROOM'});enter();
  const crop=plant(0,id,true);tick(180000);
  enter(other);assert.throws(()=>act(crop),{code:'FARM_DEER_ROOM'});enter();
  assert.throws(()=>act({action:'harvest',plot:0}),{code:'FARM_DEER_PLOT'});
  act(crop);
  tick(dayMs);
  act(seed());const more=plant(1,id,false);tick(180000);act(more);
  const order=ticket(1);
  for(const patch of [{supplyId},{confirmed:1},{quantity:0},{quantity:1.5},{leaseUntil:undefined},{quantity:361},{round:2},{server:2}])
    assert.ok([400,409].includes((await post({...order,...patch})).status));
  assert.throws(()=>act({...order,requestId:q.requestId}),{code:'FARM_DEER_ORDER'});
  enter(other);assert.throws(()=>act(order),{code:'FARM_DEER_ROOM'});enter();
  const [l,r]=await Promise.all([post(order),post(order)]);
  assert.deepEqual([l.status,r.status],[200,200]);assert.notEqual(l.replayed,r.replayed);
  assert.equal(l.receiptId,r.receiptId);assert.equal(read().deer.collected,1);
  assert.throws(()=>act({...order,quantity:2}),{code:'FARM_DEER_ORDER'});
  pause(true);assert.equal(act(order).receiptId,r.receiptId);
  assert.throws(()=>act(ticket()),{code:'FARM_DEER_PAUSED'});pause(false);
  tick(25*dayMs);
  const store=createStore({filename:g.filename,now:g.now,getLiveActor:id=>g.actors.get(id)});
  try{
    for(const [request,receipt] of [[q,lo],[order,l]]){
      const again=store.farmAction(a,request,p.context);
      assert.ok(again.replayed);assert.equal(again.receiptId,receipt.receiptId);
      assert.deepEqual(again.deer,receipt.deer);assert.equal(again.farm.deer.leaseUntil,null);
      assert.deepEqual(again.farm.deer,read().deer);
    }
  }finally{store.close();}
  assert.equal(db.prepare("SELECT COUNT(*) n FROM farm_receipts WHERE action IN ('deerSeed','deerDays')").get().n,3);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('麋鹿的心愿 · 仓满、收据写入失败或超出 360 天上限均保留原状态',t=>{
  const {act,db,read,seed,a,ticket,now}=setup(t);
  act({action:'buy',cropId:'22000001'});
  const stock=db.prepare("UPDATE farms SET data=json_set(data,'$.seeds.christmas-cabin',?,'$.deerHouses',?) WHERE account=?");
  stock.run(9999,0,a);assert.throws(()=>act(seed()),{code:'SEED_CAPACITY'});
  assert.equal(read().deer.claimed,false);
  stock.run(0,361,a);
  db.exec("CREATE TRIGGER no_deer BEFORE INSERT ON farm_receipts WHEN NEW.action IN ('deerSeed','deerDays') BEGIN SELECT RAISE(ABORT,'no_deer');END");
  const before=read();assert.throws(()=>act(seed()),/no_deer/);assert.throws(()=>act(ticket(2)),/no_deer/);
  assert.deepEqual(read().deer,before.deer);assert.deepEqual(read().supplies,before.supplies);
  db.exec('DROP TRIGGER no_deer');
  const r=act(ticket(360));
  assert.equal(r.deer.expiresAt,now()+360*dayMs);
  assert.equal(read().deer.available,0);
  assert.throws(()=>act(ticket()),{code:'FARM_SUPPLY_LEASE_LIMIT'});
  assert.equal(read().deer.collected,1);assert.equal(read().deer.round,2);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});
