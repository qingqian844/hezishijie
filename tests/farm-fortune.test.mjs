import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {FORTUNE_BAGS,fortuneDraw,fortuneSeed} from '../server/farm-fortune.mjs';
import {lifeCatalog} from '../server/life-catalog.mjs';
import {gardener} from './helpers/farm-gardener.mjs';
import {activityApi} from './helpers/scene-activity.mjs';

const seeds=lifeCatalog().fortuneSeeds;
function ticket(g,i=0){
 const {version,bags,round}=g.read().fortuneGarden;
 const {id:bagId,cost:unitPrice}=bags[i];
 return {action:'fortuneBag',round,unitPrice,bagId,currency:'magic',offerVersion:version,server:g.server,
  confirmed:true,requestId:randomUUID()};
}

test('财气到 · 三档福袋按公示概率分配所有整数抽号，两类稀有种子的机会逐档提高',()=>{
 assert.deepEqual(seeds.map(s=>s.name),['金币摇钱树','元宝摇钱树','砖石摇钱树']);
 assert.ok(seeds.every(s=>s.exchangeOnly&&s.fortune&&s.reconstructed&&!lifeCatalog().seeds.some(e=>s.id===e.id)));
 assert.deepEqual(FORTUNE_BAGS.map(b=>b.cost),[5,10,15]);
 assert.deepEqual(FORTUNE_BAGS.map(b=>b.chances),[[70,25,5],[45,40,15],[20,50,30]]);
 for(const b of FORTUNE_BAGS){
  const draws=Array.from({length:100},(_,i)=>fortuneDraw(b,i));
  assert.deepEqual(seeds.map(s=>draws.filter(v=>v.id===s.id).length),b.chances);
  for(const invalid of [-1,100,'5',NaN,0.2])assert.throws(()=>fortuneDraw(b,invalid));
 }
});

test('财气到 · 先照料、卖出棉花攒水晶，开袋只给一颗种子，成熟后按实收存进专柜，重放不再抽取',t=>{
 const g=gardener(t,20),{act,earn,read,bag,plant,summer,board,store,a,db,tick}=g;
 assert.throws(()=>act(ticket(g)),{code:'FARM_FORTUNE_CRYSTALS'});
 earn(4);earn(2);tick(86400000);
 const before=store.getProfile(a).coins,plots=[],totals={...read().fortuneGarden.collected};
 for(let i=0;i<3;i++){
  const q=ticket(g,i),r=act(q),d=r.fortune,s=fortuneSeed(d.cropId);
  assert.equal(d.round,i+1);assert.equal(d.cost,q.unitPrice);
  assert.equal(d.after,[85,75,62][i]);assert.equal(d.before,d.after+d.cost);
  assert.equal(d.after,read().magicCrystals);assert.equal(d.total,1);
  assert.deepEqual(d,r.farm.fortuneGarden.last);assert.equal(r.farm.talentGarden.round,1);
  assert.equal(bag().seeds.find(v=>v.id===s.id).name,s.name+'种子');
  const cmd=plant(i,s.id,i!==0);
  assert.equal(act(q).replayed,true);assert.equal(read().seeds[s.id],0);
  assert.throws(()=>act(cmd),{code:'CROP_NOT_READY'});
  assert.equal(read().plots[i].readyAt-cmd.plantedAt,i?144000:180000);
  plots.push(cmd);
 }
 assert.equal(read().magicCrystals,64);assert.equal(summer().ties,12);assert.equal(summer().lit,false);
 tick(180000);
 for(const cmd of plots){
  const r=act(cmd),d=r.fortuneProduce,s=fortuneSeed(cmd.cropId);
  assert.equal(d.id,s.id);assert.equal(d.fruit,s.fruit);assert.equal(d.base,1);
  assert.ok([0,1,2].includes(d.bonus));assert.equal(d.quantity,d.bonus+1);
  assert.equal(r.harvest.quantity,d.quantity);assert.equal(r.harvest.xp,1);
  assert.equal(d.before,totals[s.id]);totals[s.id]+=d.quantity;assert.equal(d.after,totals[s.id]);
  assert.equal(r.summer.amount,2);assert.equal(r.farm.produce[s.id],undefined);
  assert.equal(bag().produce.find(e=>e.id===s.id).count,d.after);
  const old=act(cmd);assert.equal(old.replayed,true);assert.equal(old.receiptId,r.receiptId);
  assert.deepEqual(old.fortuneProduce,d);assert.deepEqual(old.farm.fortuneGarden.collected,totals);
 }
 assert.equal(read().saleAllQuote.totalQuantity,0);assert.equal(store.getProfile(a).coins,before);
 assert.deepEqual(board().today.mine,{place:1,amount:6});assert.equal(summer().ties,18);
 assert.deepEqual({...db.prepare("SELECT COUNT(*) n,SUM(crystal_delta) total FROM farm_receipts WHERE action='fortuneBag'").get()},{n:3,total:-30});
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('财气到 · 自己的站台和农场才能确认，改档位、指定种子和过期询价均拒收，同单并发与重开只扣一次',async t=>{
 const g=gardener(t),{p,store,read,a,player,act,earn,pause,enter,db}=g;
 const api=await activityApi(t,g),post=q=>api(p,'farm/action',q);
 earn();const q=ticket(g),before=read(),other=player('小小农夫','1').account;
 assert.equal(store.getFarm(other,a).farm.fortuneGarden,undefined);
 assert.equal(store.getFarm(a,other).farm.fortuneGarden,undefined);
 assert.equal((await api(null,'farm/action',q)).status,401);
 for(const change of [{confirmed:false},{confirmed:1},{offerVersion:2},{round:0},{round:2},{server:20},{bagId:'huge'},
    {unitPrice:0},{bagId:'large'},{currency:'coins'},{quantity:5},{cropId:'fortune-gem'},{seedId:'fortune-gem'},
    {chances:[0,0,100]},{requestId:'none'}])assert.ok([400,409].includes((await post({...q,...change})).status));
 for(const {id:cropId} of seeds){
  for(const action of ['buy','sell'])assert.throws(()=>act({action,cropId}),{code:'FARM_FORTUNE_ONLY'});
  assert.throws(()=>act({action:'buy',seedId:cropId}),{code:'FARM_FORTUNE_ONLY'});
 }
 enter(other);assert.throws(()=>act(q),{code:'FARM_FORTUNE_ROOM'});
 enter();g.actors.get(a).server=20;assert.throws(()=>act(q),{code:'FARM_FORTUNE_ROOM'});enter();
 pause(true);assert.throws(()=>act(q),{code:'FARM_FORTUNE_PAUSED'});pause(false);
 assert.deepEqual(read().fortuneGarden,before.fortuneGarden);assert.equal(read().magicCrystals,15);
 const [left,right]=await Promise.all([post(q),post(q)]);
 assert.deepEqual([left.status,right.status],[200,200]);assert.notEqual(left.replayed,right.replayed);
 assert.equal(left.receiptId,right.receiptId);assert.deepEqual(left.fortune,right.fortune);
 assert.throws(()=>act({...q,bagId:'large',unitPrice:15}),{code:'FARM_FORTUNE_ORDER'});
 assert.throws(()=>act({...q,requestId:randomUUID()}),{code:'FARM_FORTUNE_REFRESH'});
 const again=act(ticket(g,1));assert.equal(again.fortune.after,0);
 assert.equal(db.prepare("SELECT count(*) n FROM farm_receipts WHERE action='fortuneBag'").get().n,2);
 const copy=createStore({filename:g.filename,now:g.now,getLiveActor:id=>g.actors.get(id)});
 try{
  const old=copy.farmAction(a,q,p.context);assert.equal(old.replayed,true);assert.deepEqual(old.fortune,left.fortune);
  assert.equal(old.farm.magicCrystals,0);assert.deepEqual(old.farm.fortuneGarden,read().fortuneGarden);
  assert.deepEqual(old.farm.seeds,read().seeds);
 }finally{copy.close();}
});

test('财气到 · 任何候选种子满仓均不开袋，写收据失败不扣款，增产与五一双倍各算一次，全部出售不动活动库存',t=>{
 const g=gardener(t),{act,read,earn,at,db,a,summer,plant,tick,enter,player}=g;
 earn();at(Date.parse('2014-04-25T13:30:00+08:00'));
 const q=ticket(g);
 const stock=db.prepare("UPDATE farms SET data=json_set(data,'$.seeds.fortune-gem',?,'$.xp',100) WHERE account=?");
 stock.run(9999,a);assert.throws(()=>act(q),{code:'FARM_FORTUNE_SEEDS'});stock.run(0,a);
 db.exec("CREATE TRIGGER no_bag BEFORE INSERT ON farm_receipts WHEN NEW.action='fortuneBag' BEGIN SELECT RAISE(ABORT,'no_bag');END");
 assert.throws(()=>act(q),/no_bag/);db.exec('DROP TRIGGER no_bag');
 assert.equal(read().magicCrystals,15);assert.equal(read().fortuneGarden.round,1);
 assert.ok(seeds.every(s=>!read().seeds[s.id]));
 const {cropId}=act(q).fortune,other=player('紫色风铃','1').account;
 enter(other);assert.throws(()=>plant(0,cropId),{code:'FARM_FORTUNE_ROOM'});enter();
 const cmd=plant(0,cropId,false),{plot,plantedAt}=cmd;
 assert.throws(()=>act({action:'water',plot}),{code:'FARM_FORTUNE_PLOT'});
 act({action:'claimSupplies',requestId:randomUUID()});
 act({action:'applySupply',requestId:randomUUID(),supplyId:'food',plot,cropId,plantedAt});
 tick(180000);
 enter(other);assert.throws(()=>act(cmd),{code:'FARM_FORTUNE_ROOM'});enter();
 assert.throws(()=>act({action:'harvest',plot}),{code:'FARM_FORTUNE_PLOT'});
 const xp=read().xp,m=summer().ties;
 db.exec("CREATE TRIGGER no_ties BEFORE INSERT ON summer_marks WHEN NEW.kind='ties' BEGIN SELECT RAISE(ABORT,'no_ties');END");
 assert.throws(()=>act(cmd),/no_ties/);db.exec('DROP TRIGGER no_ties');
 assert.equal(read().xp,xp);assert.equal(summer().ties,m);assert.equal(read().plots[plot].cropId,cropId);
 assert.equal(read().fortuneGarden.collected[cropId],0);
 const r=act(cmd),d=r.fortuneProduce;
 assert.equal(r.harvest.foodBonus,2);assert.equal(d.base,3);assert.equal(r.harvest.quantity,3+d.bonus);
 assert.equal(r.harvest.xp,2);assert.equal(r.harvest.mayDay.baseXp,1);assert.equal(r.summer.amount,2);
 act({action:'buy',cropId:'22000001'});const cotton=plant(0,'22000001',false);
 assert.equal(act(cmd).receiptId,r.receiptId);assert.equal(read().plots[0].plantedAt,cotton.plantedAt);
 tick(180000);act(cotton);
 const quote=read().saleAllQuote;assert.deepEqual(quote.items.map(v=>v.cropId),['22000001']);
 const sold=act({action:'sellAll',requestId:randomUUID(),quoteHash:quote.quoteHash});
 assert.equal(sold.farm.fortuneGarden.collected[cropId],d.quantity);assert.equal(sold.farm.saleAllQuote.totalQuantity,0);
 assert.equal(summer().ties,m+4);assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});
