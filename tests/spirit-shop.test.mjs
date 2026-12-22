import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

function setup(t){
 const x=sceneActivity(t),{store,actors,db}=x;
 const a=x.player('星星笺','home'),{account,context}=a;
 function enter(scene='spiritRoom',owner=account,server=1){
  actors.set(account,{account,owner,scene,server,sessionId:context.sessionId});
  store.savePosition(account,{scene,server,visitOwner:owner});
 }
 enter();
 const spirit=b=>store.spiritAction(account,b,context);
 const {egg}=store.chooseStarterEgg(account,'numbMonkey');
 const {hatched}=spirit({action:'instantHatch',eggId:egg.eggId});
 const view=()=>store.getSpiritShop(account,context).shop;
 const buy=(body,ctx=context)=>store.spiritShopAction(account,body,ctx);
 const coins=value=>db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(value,account);
 function quote(medicineId='spring',quantity=2){
  const shop=view(),item=shop.rows.find(r=>r.id===medicineId);
  return {action:'buy',medicineId,quantity,currency:'coins',unitPrice:item.unitPrice,
    version:shop.version,server:shop.server,requestId:randomUUID(),confirmed:true,
    expectedCoins:shop.coins,expectedStock:item.stock};
 }
 return {...x,a,enter,spirit,id:hatched.instanceId,view,buy,coins,quote};
}

test('本人小屋按份购买，背包和战斗各用一份，原单跨重启重查不补药',async t=>{
 const x=setup(t),{store,a,spirit,id,view,quote}=x;
 const path='spirits/shop',call=await activityApi(t,x);
 const start=()=>spirit({action:'startFight',mode:'trial',instanceId:id}).fight;
 let f=start();
 for(let i=0;i<2;i++)f=spirit({action:'fightTurn',fightId:f.fightId,expectedTurn:f.turn,move:'element'}).spirits.fight;
 spirit({action:'abandonFight',fightId:f.fightId});
 assert.equal((await call(null,path)).status,401);
 const stock=(await call(a,path)).shop;
 assert.equal(stock.last,null);assert.deepEqual(stock.rows.map(m=>[m.id,m.stock,m.unitPrice]),[['leaf',0,110],['spring',0,180],['berry',1,140]]);
 const body=quote(),confirm=await call(a,path+'/action',body);
 assert.equal(confirm.status,200);assert.equal(confirm.replayed,false);
 assert.equal(confirm.receipt.total,360);assert.equal(confirm.receipt.after,2);
 assert.equal(confirm.profile.coins,stock.coins-360);assert.deepEqual(confirm.shop.last,confirm.receipt);
 const used=spirit({action:'useMedicine',instanceId:id,medicineId:'spring',expectedRevision:confirm.profile.revision});
 assert.equal(used.spirits.owned[0].mp,71);
 assert.equal(store.getSpiritBrewing(a.account,a.context).brewing.rows.find(m=>m.id==='spring').medicine,1);
 f=start();const attack={action:'fightTurn',fightId:f.fightId,expectedTurn:0,move:'medicine',medicineId:'spring'};
 const v=spirit(attack).spirits;
 assert.equal(v.fight.turn,1);assert.equal(v.fight.player.mp,80);assert.ok(v.fight.player.hp<f.player.hp);
 assert.ok(!v.medicines.some(m=>m.id==='spring'));assert.throws(()=>spirit(attack),{code:'FIGHT_TURN'});
 const fresh=createStore({filename:x.filename,now:x.now,getLiveActor:k=>x.actors.get(k)});
 try{
  const retry=fresh.spiritShopAction(a.account,body,a.context);
  assert.equal(retry.replayed,true);assert.deepEqual(retry.receipt,confirm.receipt);
  assert.deepEqual(retry.shop,view());assert.equal(retry.shop.rows[1].stock,0);
  assert.equal(retry.profile.coins,confirm.profile.coins);
  assert.equal(fresh.getSpirits(a.account).spirits.fight.turn,1);
 }finally{fresh.close();}
});

test('并发同单只发一次，各药品持有量和报价变化后要求重新确认',async t=>{
 const x=setup(t),{a,buy,view,quote,db}=x,call=await activityApi(t,x);
 const post=b=>call(a,'spirits/shop/action',b);
 const old=quote(),body=quote('berry',3);
 const [u,v]=await Promise.all([post(body),post({...body})]);
 assert.deepEqual([u.replayed,v.replayed].sort(),[false,true]);assert.deepEqual(u.receipt,v.receipt);
 assert.equal(view().rows[2].stock,4);assert.equal(view().coins,body.expectedCoins-420);
 assert.throws(()=>buy({...body,quantity:1}),{code:'SPIRIT_SHOP_CONFLICT'});
 assert.throws(()=>buy(old),{code:'SPIRIT_SHOP_CHANGED'});
 const a1=quote('leaf',1),a2=quote('spring',2);
 const race=await Promise.all([post(a1),post(a2)]);
 assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
 const after=view();assert.equal(db.prepare('SELECT count(*) n FROM spirit_shop_purchases').get().n,2);
 const original=buy(body);assert.deepEqual(original.shop,after);assert.deepEqual(original.receipt,u.receipt);
 assert.notEqual(original.shop.last.requestId,body.requestId);
});

test('访客、其他站台与非本人在线房间均拒绝，缺少确认或错误单价不能成交',t=>{
 const {a,player,view,buy,enter,actors,quote}=setup(t),b=player('石榴籽','home');
 const before=view(),body=quote();
 for(const patch of [{quantity:0},{quantity:1.5},{quantity:-1},{quantity:'2'},{quantity:100},{unitPrice:null},
   {medicineId:'__proto__'},{medicineId:'vitality'},{medicineId:'20001'},{currency:'crystals'},
   {medicineId:['leaf']},{requestId:'unknown'},{confirmed:1},{version:0},{gift:true}]){
  assert.throws(()=>buy({...body,...patch}),{code:'SPIRIT_SHOP_FIELDS'});
 }
 for(const k of Object.keys(body)){const next={...body};delete next[k];assert.throws(()=>buy(next),{code:'SPIRIT_SHOP_FIELDS'});}
 for(const patch of [{unitPrice:1},{expectedStock:999},{expectedCoins:2}])
  assert.throws(()=>buy({...body,...patch}),{code:'SPIRIT_SHOP_CHANGED'});
 assert.throws(()=>buy(body,b.context),{code:'SPIRIT_SHOP_ROOM'});
 actors.get(a.account).server=2;
 assert.throws(view,{code:'SPIRIT_SHOP_ROOM'});
 enter('spiritRoom',b.account);assert.throws(()=>buy(body),{code:'SPIRIT_SHOP_ROOM'});
 enter('spiritRoom',a.account,2);assert.throws(()=>buy(body),{code:'SPIRIT_SHOP_ROOM'});
 enter('farm');assert.throws(view,{code:'SPIRIT_SHOP_ROOM'});
 enter();assert.deepEqual(view(),before);
});

test('药品溢出、盒币不足及订单记录失败整笔回滚，恰好 99 份可一次买齐',t=>{
 const {a,db,coins,quote,buy,view}=setup(t);
 coins(109);assert.throws(()=>buy(quote('leaf',1)),{code:'SPIRIT_SHOP_COINS'});
 coins(110*99);
 db.prepare("UPDATE spirit_state SET data=json_set(data,'$.medicines.berry',?) WHERE account=?").run(Number.MAX_SAFE_INTEGER,a.account);
 const before=view(),p=a.profile(),body=quote('leaf',99);
 assert.throws(()=>buy(quote('berry',1)),{code:'MEDICINE_LIMIT'});
 db.exec("CREATE TRIGGER broken BEFORE INSERT ON spirit_shop_purchases BEGIN SELECT RAISE(ABORT,'broken-cart'); END");
 assert.throws(()=>buy(body),/broken-cart/);db.exec('DROP TRIGGER broken');
 assert.deepEqual(view(),before);assert.deepEqual(a.profile(),p);
 const paid=buy(body);assert.equal(paid.receipt.after,99);assert.equal(paid.shop.coins,0);
 assert.equal(buy(body).replayed,true);
});
