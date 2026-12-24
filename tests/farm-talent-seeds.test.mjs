import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {lifeCatalog} from '../server/life-catalog.mjs';

const seeds=lifeCatalog().talentSeeds,day=86400000;
function gardener(t,server=1){
 let paused=false;
 const g=sceneActivity(t,{isDeploymentDraining:()=>paused}),{store,actors,tick,now}=g;
 const at=time=>tick(time-now());
 at(Date.parse('2013-07-11T10:00:00+08:00'));
 const p=g.player('夏日禾苗','1'),a=p.account;
 function enter(owner=a,station=server){
  p.visit('farm',station);actors.get(a).owner=owner;
  store.savePosition(a,{scene:'farm',server:station,visitOwner:owner});
 }
 enter();
 const read=()=>store.getFarm(a).farm;
 const bag=()=>store.getBackpack(a).book.stock;
 const act=b=>store.farmAction(a,b,p.context);
 const summer=()=>store.getSummerStars(a,p.context).summerStars;
 const board=()=>store.getSummerTreasure(a,p.context).summerTreasure.scores.ties;
 const order=({id,magic}=seeds[0])=>({action:'talentSeed',requestId:randomUUID(),currency:'magic',unitPrice:magic,cropId:id,
  offerVersion:1,round:read().talentGarden.round,server,confirmed:true});
 function plant(plot,cropId,care=true){
  const {planting:r}=act({action:'sow',plot,cropId});
  if(care)for(const action of ['water','sun'])act({action,...r});
  return {action:'harvest',...r};
 }
 function earn(n=1){
  const cropId='22000001';
  act({action:'buy',cropId,quantity:n});
  const crops=Array.from({length:n},(_,i)=>plant(i,cropId));
  tick(180000);
  for(const cmd of crops){
   const r=act(cmd);assert.equal(r.summer.amount,2);
   act({action:'sell',cropId,quantity:r.harvest.quantity});
  }
 }
 return {...g,read,bag,act,summer,board,order,plant,earn,enter,p,a,server,at,pause:b=>{paused=b;}};
}

test('达人种子 · 三款兑换只给种子，亲自收获再按植株计 5、20、50 根，合榜与普通作物同一天只点一次星',t=>{
 const x=gardener(t,20),{act,earn,order,read,bag,plant,summer,board,db,tick}=x;
 assert.deepEqual(seeds.map(s=>[s.name,s.ties]),[['闪闪星',5],['顶呱呱',20],['金皇冠',50]]);
 assert.ok(seeds.every(s=>s.exchangeOnly&&s.reconstructed&&!lifeCatalog().seeds.some(row=>row.id===s.id)));
 assert.throws(()=>act(order()),{code:'TALENT_SEED_CRYSTALS'});
 earn(4);earn(2);assert.equal(read().magicCrystals,90);
 tick(day);
 const payouts=[];
 for(const [i,s] of seeds.entries()){
  const before=read(),q=order(s),got=act(q);
  assert.equal(got.exchange.before,before.magicCrystals);
  assert.equal(got.exchange.after,before.magicCrystals-s.magic);
  assert.equal(got.exchange.round,i+1);assert.deepEqual(got.farm.talentGarden.last,got.exchange);
  assert.equal(got.farm.seeds[s.id],1);assert.equal(bag().seeds.find(row=>row.id===s.id).count,1);
  assert.equal(act(q).replayed,true);assert.equal(read().seeds[s.id],1);
  payouts.push(plant(i,s.id,i!==0));
  assert.equal(read().seeds[s.id],0);
  assert.equal(read().plots[i].readyAt-read().plots[i].plantedAt,i?144000:180000);
  assert.throws(()=>act(payouts[i]),{code:'CROP_NOT_READY'});
 }
 assert.equal(summer().ties,12);assert.equal(summer().lit,false);
 tick(180000);
 for(const [i,cmd] of payouts.entries()){
  const s=seeds[i],r=act(cmd);
  assert.equal(r.summer.amount,s.ties);assert.equal(r.summer.lit,i===0);assert.equal(r.summer.stars,2);
  assert.deepEqual(r.talentProduce,{id:s.id,quantity:1,before:0,after:1});
  assert.equal(r.farm.talentGarden.collected[s.id],1);assert.equal(r.farm.produce[s.id],undefined);
  assert.equal(bag().produce.find(v=>v.id===s.id).count,1);assert.equal(r.farm.saleAllQuote.totalQuantity,0);
  const repeat=act(cmd);assert.equal(repeat.replayed,true);assert.deepEqual(repeat.summer,r.summer);
 }
 assert.equal(summer().ties,87);assert.equal(summer().stars,2);
 assert.deepEqual(board().today.mine,{place:1,amount:75});assert.equal(board().yesterday.mine.amount,12);
 assert.deepEqual({...db.prepare("SELECT COUNT(*) n,SUM(crystal_delta) total FROM farm_receipts WHERE action='talentSeed'").get()},{n:3,total:-75});
 assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});

test('达人种子 · 真实会话与同站本人房间，确认后才兑换一颗，旧询价与并发重放不会多扣',async t=>{
 const x=gardener(t),{store,a,p,read,act,earn,order,enter,player,db,pause}=x;
 const api=await activityApi(t,x),post=q=>api(p,'farm/action',q);
 earn();const before=read(),o=order(),other=player('麦田守望者','1').account;
 assert.equal(store.getFarm(other,a).farm.talentGarden,undefined);
 assert.equal(store.getFarm(a,other).farm.talentGarden,undefined);
 assert.equal((await api(null,'farm/action',o)).status,401);
 for(const patch of [{unitPrice:0},{offerVersion:2},{round:0},{round:2},{server:20},{currency:'crystals'},
    {confirmed:1},{confirmed:false},{cropId:'22000001'},{cropId:'talent-other'},{quantity:99},{ties:50},{requestId:'abc'}])
  assert.ok([400,409].includes((await post({...o,...patch})).status));
 for(const action of ['buy','sell'])assert.throws(()=>act({action,cropId:o.cropId}),{code:'TALENT_SEED_ONLY'});
 assert.throws(()=>act({action:'buy',seedId:o.cropId}),{code:'TALENT_SEED_ONLY'});
 enter(other);assert.throws(()=>act(o),{code:'TALENT_SEED_ROOM'});
 enter();x.actors.get(a).server=20;assert.throws(()=>act(o),{code:'TALENT_SEED_ROOM'});enter();
 pause(true);assert.throws(()=>act(o),{code:'TALENT_SEED_PAUSED'});pause(false);
 assert.deepEqual(read().talentGarden,before.talentGarden);assert.equal(read().magicCrystals,before.magicCrystals);
 const [r1,r2]=await Promise.all([post(o),post(o)]);
 assert.deepEqual([r1.status,r2.status],[200,200]);assert.notEqual(r1.replayed,r2.replayed);
 assert.equal(r1.receiptId,r2.receiptId);assert.deepEqual(r1.exchange,r2.exchange);
 assert.throws(()=>act({...o,requestId:randomUUID()}),{code:'TALENT_SEED_REFRESH'});
 assert.throws(()=>act({...o,cropId:seeds[1].id}),{code:'TALENT_SEED_ORDER'});
 assert.equal(db.prepare("SELECT count(*) n FROM farm_receipts WHERE action='talentSeed'").get().n,1);
 assert.equal(read().magicCrystals,before.magicCrystals-5);assert.equal(read().seeds[o.cropId],1);
 const copy=createStore({filename:x.filename,now:x.now,getLiveActor:id=>x.actors.get(id)});
 try{
  assert.equal(copy.farmAction(a,o,p.context).replayed,true);
  assert.deepEqual(copy.getFarm(a).farm.talentGarden,read().talentGarden);
  assert.equal(copy.getFarm(a).farm.magicCrystals,before.magicCrystals-5);
  assert.equal(copy.getProfile(a).coins,store.getProfile(a).coins);
 }finally{copy.close();}
});

test('达人种子 · 成熟、节日双倍和新的播种时钟互不替代，普通出售保留活动收获物，错场和漏发撤销整笔',t=>{
 const x=gardener(t),{store,a,act,db,earn,plant,read,order,tick,at,enter,summer,player}=x;
 earn();at(Date.parse('2014-04-25T13:30:00+08:00'));const q=order(),{cropId}=q;
 db.exec("CREATE TRIGGER no_seed BEFORE INSERT ON farm_receipts WHEN NEW.action='talentSeed' BEGIN SELECT RAISE(ABORT,'no_seed');END");
 assert.throws(()=>act(q),/no_seed/);db.exec('DROP TRIGGER no_seed');
 assert.equal(read().magicCrystals,15);assert.equal(read().talentGarden.round,1);assert.equal(read().seeds[cropId],undefined);
 act(q);act(order());const old=plant(0,cropId);tick(180000);
 const other=player('林间小桃','1').account;
 enter(other);assert.throws(()=>act(old),{code:'TALENT_SEED_ROOM'});enter();
 assert.throws(()=>act({action:'harvest',plot:0}),{code:'TALENT_SEED_PLOT'});
 const before=read().xp,m=summer().ties;
 db.exec("CREATE TRIGGER no_ties BEFORE INSERT ON summer_marks WHEN NEW.kind='ties' BEGIN SELECT RAISE(ABORT,'no_ties');END");
 assert.throws(()=>act(old),/no_ties/);db.exec('DROP TRIGGER no_ties');
 assert.equal(read().xp,before);assert.equal(summer().ties,m);assert.equal(read().plots[0].cropId,cropId);
 assert.equal(read().talentGarden.collected[cropId],0);
 const r=act(old);assert.equal(r.harvest.mayDay.baseXp,1);assert.equal(r.harvest.xp,2);assert.equal(r.summer.amount,5);
 const next=plant(0,cropId,false);assert.notEqual(next.plantedAt,old.plantedAt);
 assert.equal(act(q).replayed,true);assert.equal(read().seeds[cropId],0);
 assert.equal(act(old).receiptId,r.receiptId);assert.equal(read().plots[0].plantedAt,next.plantedAt);
 assert.equal(read().talentGarden.collected[cropId],1);
 act({action:'buy',cropId:'22000001'});const cotton=plant(1,'22000001',false);
 tick(180000);act(cotton);act(next);const quote=read().saleAllQuote;
 assert.equal(quote.items.length,1);assert.equal(quote.items[0].cropId,'22000001');
 const sold=act({action:'sellAll',requestId:randomUUID(),quoteHash:quote.quoteHash});
 assert.equal(sold.farm.talentGarden.collected[cropId],2);assert.equal(sold.farm.saleAllQuote.totalQuantity,0);
 assert.equal(summer().ties,m+12);assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('达人种子 · 营养剂加两份产物，仍按一株计分，播种上限与原有田地共用',t=>{
 const g=gardener(t),{act,earn,order,plant,read,tick,summer,bag}=g;
 earn();const q=order(),base=summer().ties;act(q);
 const start=read().plots[0].sowRemaining;
 const cmd=plant(0,q.cropId,false);assert.equal(read().plots[0].sowRemaining,start-1);
 assert.throws(()=>act({action:'claimSupplies',requestId:randomUUID()}),{code:'FARM_TRIAL_LEVEL'});
 g.db.prepare("UPDATE farms SET data=json_set(data,'$.xp',100) WHERE account=?").run(g.a);
 act({action:'claimSupplies',requestId:randomUUID()});
 const {plot,cropId,plantedAt}=cmd;
 act({action:'applySupply',requestId:randomUUID(),supplyId:'food',plot,cropId,plantedAt});
 tick(180000);const got=act(cmd);
 assert.equal(got.harvest.foodBonus,2);assert.equal(got.harvest.quantity,3);
 assert.equal(got.summer.amount,5);assert.equal(summer().ties,base+5);
 assert.equal(bag().produce[0].count,3);assert.equal(read().talentGarden.collected[cropId],3);
 assert.equal(act(cmd).replayed,true);assert.equal(read().talentGarden.collected[cropId],3);
});
