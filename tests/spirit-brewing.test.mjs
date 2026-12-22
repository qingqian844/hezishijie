import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const prices={berry:10,leaf:10,spring:15,vitality:20};
const intent=(action='mix',recipeId='berry',expectedCount=action==='mix'?0:1)=>({
 action,recipeId,expectedCount,requestId:randomUUID(),expectedFee:action==='mix'?0:prices[recipeId],
 confirmed:true,server:1,version:1
});
const row=(v,id='berry')=>v.rows.find(r=>r.id===id);

function setup(t){
 const x=sceneActivity(t),{db,actors,store}=x;
 const a=x.player('小林药师','home'),{account,context}=a;
 function enter(scene='farm',owner=account,server=1){
  actors.set(account,{account,sessionId:context.sessionId,scene,owner,server});
  store.savePosition(account,{scene,visitOwner:owner,server});
 }
 enter('spiritRoom');
 const {egg}=store.chooseStarterEgg(account,'numbMonkey');
 store.spiritAction(account,{action:'instantHatch',eggId:egg.eggId},context);
 enter();
 const farm=body=>store.farmAction(account,body,context);
 function harvest(){
  const cropId='22000002';
  farm({action:'buy',cropId,quantity:1});farm({action:'sow',cropId,plot:0});
  x.tick(540000);farm({action:'harvest',plot:0});
 }
 const buy=(quantity=1)=>farm({action:'buySupply',supplyId:'fusion',requestId:randomUUID(),quantity,currency:'coins',unitPrice:50});
 const view=()=>store.getSpiritBrewing(account,context).brewing;
 const act=(body,ctx=context)=>store.spiritBrewingAction(account,body,ctx);
 const coins=value=>db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(value,account);
 return {...x,a,enter,harvest,buy,view,act,coins};
}

test('从播种收获和市场货架到合成再到小屋制药，重开保留仓库、药品和原回执',async t=>{
 const x=setup(t),{a,enter,view,buy,harvest,store}=x;
 const call=await activityApi(t,x),path='spirits/brewing',post=body=>call(a,path+'/action',body);
 assert.equal((await call(null,path)).status,401);
 assert.deepEqual((await call(a,path)).brewing,view());
 assert.equal(view().last,null);assert.equal(row(view()).medicine,1);
 harvest();buy();
 const first=view();
 assert.equal(row(first).inputs[0].have,9);assert.equal(first.fusion,1);
 const req=intent(),made=await post(req);
 assert.equal(made.status,200);assert.equal(made.replayed,false);
 assert.equal(made.brewing.coins,first.coins);assert.equal(made.receipt.fusionAfter,0);
 assert.deepEqual(made.receipt.consumed,[{cropId:'22000002',before:9,after:6}]);
 assert.equal(store.getFarm(a.account).farm.produce['22000002'],6);
 assert.equal(row(view()).count,1);assert.equal(row(view()).medicine,1);
 const drug=intent('brew');assert.equal((await post(drug)).status,409);
 enter('spiritRoom');
 const cooked=await post(drug);
 assert.equal(cooked.status,200);assert.equal(cooked.profile.coins,first.coins-10);
 assert.deepEqual(view().last,cooked.receipt);assert.equal(row(view()).count,0);
 assert.equal(store.getSpirits(a.account).spirits.medicines.find(m=>m.id==='berry').count,2);
 const again=await post(drug);assert.equal(again.replayed,true);assert.deepEqual(again.receipt,cooked.receipt);
 enter();
 const fresh=createStore({filename:x.filename,now:x.now,getLiveActor:k=>x.actors.get(k)});
 try{
  const retry=fresh.spiritBrewingAction(a.account,req,a.context);
  assert.equal(retry.replayed,true);assert.deepEqual(retry.receipt,made.receipt);
  assert.deepEqual(retry.brewing,view());assert.equal(row(retry.brewing).count,0);
  assert.deepEqual(retry.brewing.last,cooked.receipt);assert.equal(row(view()).medicine,2);
 }finally{fresh.close();}
});

test('四种配方共用收获物，复合配方少一项也不扣，制成后分别入包',t=>{
 const {a,db,enter,act,view,harvest,buy}=setup(t);
 harvest();buy(4);
 const add=apples=>db.prepare(`UPDATE farms SET data=json_set(data,'$.produce."22000003"',4,'$.produce."22000005"',?) WHERE account=?`).run(apples,a.account);
 add(0);const before=view();
 assert.throws(()=>act(intent('mix','vitality')),{code:'BREW_SHORT'});assert.deepEqual(view(),before);
 add(3);for(const id of Object.keys(prices))act(intent('mix',id));
 const mixed=view();
 assert.deepEqual(row(mixed,'vitality').inputs.map(i=>i.have),[3,0,0]);
 assert.equal(mixed.fusion,0);assert.ok(mixed.rows.every(r=>r.count===1));
 enter('spiritRoom');
 for(const id of Object.keys(prices)){
  const {receipt:r}=act(intent('brew',id));
  assert.equal(r.fee,prices[id]);assert.equal(r.medicineAfter,r.medicineBefore+1);
 }
 assert.equal(view().coins,before.coins-55);
 assert.ok(view().rows.every(r=>r.count===0&&r.medicine===row(before,r.id).medicine+1));
});

test('并发重试按原编号找回同一回执，不同编号同一份报价只能成交一笔',async t=>{
 const x=setup(t),{a,enter,act,view,buy,harvest}=x;
 harvest();buy(2);
 const call=await activityApi(t,x),post=body=>call(a,'spirits/brewing/action',body);
 const ticket=intent(),pair=await Promise.all([post(ticket),post({...ticket})]);
 assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);
 assert.deepEqual(pair[0].receipt,pair[1].receipt);assert.equal(view().fusion,1);
 assert.throws(()=>act({...ticket,recipeId:'spring'}),{code:'BREW_CONFLICT'});
 const two=await Promise.all([post(intent('mix','berry',1)),post(intent('mix','berry',1))]);
 assert.deepEqual(two.map(r=>r.status).sort(),[200,409]);assert.equal(row(view()).count,2);
 assert.equal(row(view()).inputs[0].have,3);assert.equal(view().fusion,0);
 enter('spiritRoom');const before=view();
 const drugs=await Promise.all([post(intent('brew','berry',2)),post(intent('brew','berry',2))]);
 assert.deepEqual(drugs.map(r=>r.status).sort(),[200,409]);
 assert.equal(view().coins,before.coins-10);assert.equal(row(view()).medicine,2);
});

test('访客、别站、过期会话、缺字段、越界数量和改价不结算',t=>{
 const {a,enter,act,player,actors,view,buy,harvest}=setup(t);
 const other=player('来访者','home');harvest();buy();const before=view(),body=intent();
 for(const patch of [{confirmed:false},{requestId:1},{requestId:''},{recipeId:'constructor'},{recipeId:['berry']},
  {expectedCount:-1},{expectedCount:100},{expectedCount:'0'},{expectedFee:0.1},{version:0},{grant:1},{action:'claim'}])
  assert.throws(()=>act({...body,...patch}),{code:'BREW_FIELDS'});
 for(const k of Object.keys(body)){const next={...body};delete next[k];assert.throws(()=>act(next),{code:'BREW_FIELDS'});}
 for(const patch of [{expectedCount:1},{expectedFee:10}])assert.throws(()=>act({...body,...patch}),{code:'BREW_CHANGED'});
 assert.throws(()=>act(body,other.context),{code:'BREW_ROOM'});
 assert.throws(()=>act({...body,server:2}),{code:'BREW_ROOM'});
 actors.get(a.account).server=2;assert.throws(view,{code:'BREW_ROOM'});
 enter('farm',other.account);assert.throws(view,{code:'BREW_ROOM'});assert.throws(()=>act(body),{code:'BREW_ROOM'});
 enter('spiritRoom',other.account);assert.throws(()=>act(intent('brew')),{code:'BREW_ROOM'});
 enter();assert.deepEqual(view(),before);
});

test('缺合成剂、缺钱、满仓、空仓与药品上限都不多扣',t=>{
 const {a,db,enter,act,view,buy,harvest,coins}=setup(t);
 harvest();assert.throws(()=>act(intent()),{code:'BREW_REAGENT'});buy();
 db.prepare("INSERT INTO spirit_formulas VALUES(?,'berry',99)").run(a.account);
 const full=view();assert.throws(()=>act(intent('mix','berry',99)),{code:'BREW_FULL'});assert.deepEqual(view(),full);
 enter('spiritRoom');coins(9);const poor=view();
 assert.throws(()=>act(intent('brew','berry',99)),{code:'BREW_COINS'});
 assert.throws(()=>act(intent('brew','leaf',0)),{code:'BREW_EMPTY'});assert.deepEqual(view(),poor);
 coins(10);
 db.prepare("UPDATE spirit_state SET data=json_set(data,'$.medicines.berry',?) WHERE account=?").run(Number.MAX_SAFE_INTEGER,a.account);
 const stock=view();assert.throws(()=>act(intent('brew','berry',99)),{code:'MEDICINE_LIMIT'});assert.deepEqual(view(),stock);
});

test('写回执失败时作物、融合剂、配方、盒币、药品和角色版本一并回滚',t=>{
 const {a,db,enter,act,view,buy,harvest}=setup(t);harvest();buy();
 for(const body of [intent(),intent('brew')]){
  if(body.action==='brew')enter('spiritRoom');
  const before=view(),profile=a.profile();
  db.exec("CREATE TRIGGER stop_brew BEFORE INSERT ON spirit_brewing_receipts BEGIN SELECT RAISE(ABORT,'no-brew'); END");
  assert.throws(()=>act(body),/no-brew/);db.exec('DROP TRIGGER stop_brew');
  assert.deepEqual(view(),before);assert.deepEqual(a.profile(),profile);assert.equal(act(body).replayed,false);
 }
});
