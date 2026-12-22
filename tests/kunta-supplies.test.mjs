import {historicalTowerWin} from './helpers/tower-history.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

function setup(t){
 const x=sceneActivity(t),{store,db}=x,p=x.player('婆娑之星','midao'),a=p.account;
 store.yinweiMissionAction(a,{action:'guard',missionId:1});
 const k=()=>store.getKunta(a).kunta;
 const send=b=>store.kuntaAction(a,b,p.context);
 const command=(action,data={})=>({action,requestId:randomUUID(),
   ...(['towerTurn','abandonTower','expeditionTurn','leaveExpedition'].includes(action)?{}:{expectedRevision:k()?.revision??0}),...data});
 const act=(action,data={})=>send(command(action,data));
 const exchange=itemId=>command('exchangeSupply',{itemId,scene:p.profile().scene,server:1});
 const change=itemId=>send({...exchange(itemId),action:'switchCard'});
 const activate=id=>{const itemId=''+(60000000+id);send(exchange(itemId));change(itemId);};
 function start(targetId=1000){
  p.visit(targetId<1005?'tower1F':'tower2F');
  return act('startTower',{targetId}).kunta.tower;
 }
 function move(b,move='attack'){x.tick(401);return act('towerTurn',{battleId:b.id,targetId:b.target.targetId,turn:b.turn,move}).kunta.tower;}
 function finish(b){while(b.status==='active')b=move(b);return b;}
 function adventure(depth=1){
  p.visit('boxSchool');let b=act('startExpedition',{areaId:1,depth,gate:1}).kunta.expedition;
  while(b.status==='active'){
   x.tick(401);b=act('expeditionTurn',{expeditionId:b.id,turn:b.turn,move:'attack'}).kunta.expedition;
  }return b;
 }
 act('enroll');
 const setOrders=n=>db.prepare("UPDATE kunta_state SET data=json_set(data,'$.secretOrders',?) WHERE account=?").run(n,a);
 setOrders(3000);
 return {...x,a,p,k,send,command,act,exchange,change,activate,start,move,finish,adventure,setOrders};
}

test('catalog and live actor: all twelve tonics really enter the same pack; all 21 battle cards last 1, 5 or 10 uses',async t=>{
 const x=setup(t),{store,p,a,k,exchange,act,send,change}=x;
 const {cards,drinks}=store.kuntaCatalog().supplies;
 assert.equal(cards.length,21);assert.equal(drinks.length,12);
 assert.deepEqual(cards.map(c=>c.itemId),Array.from({length:21},(_,i)=>String(60000001+i)));
 const req=await activityApi(t,x),post=b=>req(p,'kunta/action',b);
 const first=exchange('60040002');
 for(const bad of [{cost:0},{quantity:3},{uses:30},{itemId:'60000000'}])assert.equal((await post({...first,...bad})).status,400);
 for(const bad of [{server:2},{scene:'tower1F'},{expectedRevision:0}])assert.equal((await post({...first,...bad})).status,409);
 assert.throws(()=>store.kuntaAction(a,first),{code:'KUNTA_SUPPLY_LOCATION'});
 const result=await post(first);assert.equal(result.status,200);assert.equal(result.supply.tonic,true);
 assert.equal((await post(first)).replayed,true);
 for(const i of drinks.slice(1))send(exchange(i.itemId));
 assert.deepEqual(k().dojo.tonics.map(v=>v.energy),[3,5,8,10,15,20,25,30,35,40,45,50]);
 assert.equal(k().dojo.tonics[0].quantity,1);
 assert.throws(()=>change(drinks[0].itemId),{code:'KUNTA_SUPPLY_CARD'});
 p.visit('meditationRoom');const training=act('startPractice').kunta.practice;
 send({action:'abandon',requestId:randomUUID(),battleId:training.id});
 assert.equal(act('useTonic',{itemId:'60040002'}).trainingReceipt.energyAdded,3);
 const before=k().secretOrders;
 for(const [i,c] of cards.entries()){
  assert.equal(c.uses,[1,5,10][i%3]);assert.ok(c.cost<999999);
  send(exchange(c.itemId));change(c.itemId);
  assert.equal(k().supplies.active.left,c.uses);assert.equal(k().supplies.active.itemId,c.itemId);
 }
 assert.equal(k().secretOrders,before-cards.reduce((n,c)=>n+c.cost,0));assert.equal(k().supplies.stock['60000001'],1);
 change('60000021');assert.equal(k().supplies.active,null);
 assert.ok(!('supplies' in store.getPublicKunta(a)));assert.equal(p.profile().coins,result.profile.coins);
});

test('paid skip and paced tower results multiply only eligible experience and materials, never wallet, orders or repeat credits',t=>{
 for(const skip of [false,true]){
  const {a,p,k,db,store,activate,start,finish,send,command}=setup(t);
  const profile=p.profile();profile.coins=3000;db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),a);
  if(skip)store.exchangeBoxCrystals(a,{coinsPerCrystal:1000,quantity:2,requestId:randomUUID()});
  activate(2);
  const begin=start(),body=command('skipTower',{battleId:begin.id,targetId:1000,turn:0});
  const b=skip?send(body).kunta.tower:finish(begin);
  assert.equal(b.status,'won');assert.equal(b.receipt.xpAdded,208);assert.equal(b.receipt.worldCoins,15);
  assert.equal(b.receipt.ordersAdded,3);assert.equal(b.receipt.bandsAdded,1);assert.equal(b.receipt.cardUsed.left,4);
  if(skip)assert.equal(send(body).replayed,true);
  assert.equal(finish(start()).receipt.prize,'daily-claimed');assert.equal(k().supplies.active.left,4);
  activate(10);const r=finish(start(1001)).receipt;
  assert.equal(r.bandsAdded,9);assert.equal(r.worldCoins,115);assert.equal(r.ordersAdded,7);assert.equal(r.xpAdded,119);
  assert.equal(k().supplies.active,null);assert.equal(k().supplies.stock['60000002'],4);
 }
});

test('a once-per-battle hit, dodge and opening take effect on the correct move, survive retries and settle even after exit',t=>{
 for(const id of [13,16,19]){
  const {k,send,act,activate,start,move,command,change,tick}=setup(t);
  activate(id);const b=start();assert.equal(b.card.used,false);
  assert.throws(()=>change(String(60000000+id)),{code:'KUNTA_BUSY'});
  const body=command('towerTurn',{battleId:b.id,targetId:1000,turn:0,move:'attack'});
  tick(401);const turn=send(body).kunta.tower;assert.ok(turn.card.used);
  assert.equal(turn.playerHp,b.playerHp-(id===13?8:0));assert.equal(turn.enemyHp,b.enemyHp-(id===13?8:4));
  assert.equal(send(body).replayed,true);
  const next=move(turn);assert.equal(next.enemyHp,turn.enemyHp-4);assert.equal(next.playerHp,turn.playerHp-8);
  act('abandonTower',{battleId:b.id,targetId:1000});assert.equal(k().supplies.active,null);
  assert.throws(()=>change(String(60000000+id)),{code:'KUNTA_SUPPLY_EMPTY'});
 }
});

test('expedition boosters persist in the album, do not create duplicate cards and never charge an unused effect',t=>{
 const {activate,k,adventure,act,start}=setup(t);
 activate(5);const b=start();act('abandonTower',{battleId:b.id,targetId:1000});
 assert.equal(k().supplies.active.left,5);
 assert.equal(adventure().receipt.xpAdded,45);assert.equal(k().supplies.active.left,4);
 assert.equal(adventure().receipt.xpAdded,0);assert.equal(k().supplies.active.left,4);
 activate(7);assert.equal(adventure(2).receipt.material.quantity,6);
 assert.equal(k().relicStock['64000003'],9);assert.equal(k().supplies.active,null);
 assert.equal(Object.keys(k().explored).length,2);
});

test('no overdraft, no overflow and no partial debits or grants if exchange fails',t=>{
 const {send,k,p,db,setOrders,exchange}=setup(t);setOrders(0);
 assert.throws(()=>send(exchange('60000001')),{code:'KUNTA_SUPPLY_ORDERS'});
 setOrders(2000);
 for(let i=0;i<10;i++)send(exchange('60000003'));
 assert.throws(()=>send(exchange('60000003')),{code:'KUNTA_SUPPLY_LIMIT'});
 const before=k(),profile=p.profile(),body=exchange('60040007');
 db.exec("CREATE TRIGGER no_supplies BEFORE INSERT ON kunta_events WHEN NEW.source_kind='supply' BEGIN SELECT RAISE(ABORT,'interrupt supply');END");
 assert.throws(()=>send(body),/interrupt supply/);assert.deepEqual(k(),before);assert.deepEqual(p.profile(),profile);
 db.exec('DROP TRIGGER no_supplies');send(body);assert.equal(k().dojo.tonics[0].name,'马鞭草');
});


function startTrial({p,a,store}){
 p.visit('4');
 const {slot,day,ticket}=store.getDreamTrial(a,p.context).trial;
 return store.dreamTrialAction(a,{action:'claim',day,slot,ticket,confirmed:true,requestId:randomUUID()},p.context).receipt.expiresAt;
}

test('密使塔战 · 手打与跳过动画都按开战资格翻倍，只影响本场胜利经验，不吃双倍卡',t=>{
 for(const skip of [false,true]){
  const g=setup(t),{a,k,store,activate,start,finish,send,command,now,tick}=g;
  if(skip)store.exchangeBoxCrystals(a,{coinsPerCrystal:1000,quantity:2,requestId:randomUUID()});
  activate(2);
  const until=startTrial(g);assert.equal(k().towerEnvoyUntil,until);
  tick(until-now()-1);
  const begin=start();
  assert.equal(begin.envoyUntil,until);assert.equal(begin.card.factor,2);
  const cmd=command('skipTower',{battleId:begin.id,targetId:1000,turn:0});
  tick(1);
  const b=skip?send(cmd).kunta.tower:finish(begin);
  assert.equal(b.status,'won');assert.equal(b.receipt.envoyXp,2);assert.equal(b.growth.envoyXp,2);
  assert.equal(b.receipt.xpAdded,208);assert.equal(b.receipt.worldCoins,15);
  assert.equal(b.receipt.bandsAdded,1);assert.equal(b.receipt.ordersAdded,3);
  assert.equal(b.receipt.cardUsed,undefined);assert.equal(b.card.used,false);
  assert.equal(k().supplies.active.left,5);assert.equal(k().towerEnvoyUntil,undefined);
  if(skip)assert.equal(send(cmd).replayed,true);
  const again=finish(start());assert.equal(again.receipt.prize,'daily-claimed');
  assert.equal(again.receipt.envoyXp,undefined);assert.equal(k().supplies.active.left,5);
  const out=finish(start(1001));assert.equal(out.envoyUntil,undefined);
  assert.equal(out.receipt.xpAdded,238);assert.equal(out.receipt.cardUsed.left,4);
 }
});

test('密使塔战 · 经验卡取较高倍率，超过等级上限的增量不耗卡，日奖不重复',t=>{
 for(const left of [500,270,200,4,0]){
  const g=setup(t),{a,k,db,activate,start,finish}=g;
  activate(5);startTrial(g);
  db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',?) WHERE account=?").run(13875-left,a);
  const b=finish(start()),r=b.receipt;
  assert.equal(r.xpAdded,Math.min(312,left));
  assert.equal(k().supplies.active.left,left>208?4:5);
  assert.equal(r.envoyXp,left&&left<=208?2:undefined);
  assert.equal(r.cardUsed?.left,left>208?4:undefined);
  assert.equal(finish(start()).receipt.prize,'daily-claimed');
  assert.equal(k().supplies.active.left,left>208?4:5);
 }
});

test('密使塔战 · 战败不加经验，掉落卡独立；高层首胜按各怪基础经验核算',t=>{
 const g=setup(t),{a,k,db,start,finish,activate}=g;
 activate(8);startTrial(g);
 const lost=finish(start(1001));
 assert.equal(lost.status,'lost');assert.equal(lost.receipt.envoyXp,undefined);
 assert.equal(lost.receipt.xpAdded,0);assert.equal(lost.receipt.bandsAdded,4);assert.equal(lost.receipt.cardUsed.left,4);
 db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',?) WHERE account=?").run(11700,a);
 historicalTowerWin(db,a,1);
 const win=finish(start(1005)),terms=win.target.prizes.won;
 assert.equal(win.status,'won');assert.equal(win.receipt.envoyXp,2);
 assert.equal(win.receipt.xpAdded,2*terms.xp);assert.equal(win.receipt.bandsAdded,terms.bands*2);
 assert.equal(win.receipt.worldCoins,terms.coins);assert.equal(k().supplies.active.left,3);
});
