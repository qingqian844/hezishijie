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
  using trial=setup(t);
  const {a,p,k,db,store,activate,start,finish,send,command}=trial;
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
  using trial=setup(t);
  const {k,send,act,activate,start,move,command,change,tick}=trial;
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
  using g=setup(t);
  const {a,k,store,activate,start,finish,send,command,now,tick}=g;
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
  using g=setup(t);
  const {a,k,db,activate,start,finish}=g;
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


function envoyGift(g,options={}){
 return {...g.exchange('60000001'),action:'claimEnvoyCard',confirmed:true,...options};
}

test('密使经验卡 · 本人确认，服务器发放一次，双端同领与过期重试只拿到原收据',async t=>{
 const g=setup(t),{store,a,p,k,now,tick,setOrders}=g,api=await activityApi(t,g),post=body=>api(p,'kunta/action',body);
 setOrders(0);
 assert.deepEqual(k().envoyCard,{itemId:'60000001',claimed:null,available:false});
 assert.equal((await post(envoyGift(g))).code,'KUNTA_SUPPLY_ENVOY');
 const end=startTrial(g),order=envoyGift(g),before=p.profile();
 assert.equal(k().envoyCard.available,true);
 for(const bad of [{confirmed:false},{confirmed:undefined},{itemId:'60000004'},{itemId:'60040002'},{expectedRevision:undefined},{spent:0},{uses:5}])
  assert.equal((await post({...order,...bad})).status,400);
 for(const bad of [{scene:'towerHall'},{server:2},{expectedRevision:0}])assert.equal((await post({...order,...bad})).status,409);
 assert.throws(()=>store.kuntaAction(a,order),{code:'KUNTA_SUPPLY_LOCATION'});
 const orders=[order,order,envoyGift(g)];
 const results=await Promise.all(orders.map(post));
 const ok=results.filter(r=>r.status===200&&!r.replayed);
 assert.equal(ok.length,1);assert.equal(results.filter(r=>r.status===409||r.replayed).length,2);
 const receipt=ok[0].supply;
 assert.deepEqual(receipt,{itemId:'60000001',action:'claimEnvoyCard',spent:0,left:1,claimedAt:now()});
 assert.deepEqual(k().envoyCard.claimed,{itemId:'60000001',left:1,claimedAt:now()});
 assert.equal(k().secretOrders,0);assert.deepEqual(p.profile(),before);
 assert.equal(k().supplies.active,null);assert.equal(k().supplies.stock['60000001'],1);
 assert.equal((await post(envoyGift(g))).code,'KUNTA_SUPPLY_TAKEN');
 assert.ok(!('envoyCard' in store.getPublicKunta(a)));
 tick(end-now());
 assert.equal(k().envoyCard.available,false);
 const winner=orders[results.indexOf(ok[0])];
 const retry=await post(winner);assert.equal(retry.replayed,true);assert.deepEqual(retry.supply,receipt);
 assert.equal((await post({...winner,action:'switchCard',confirmed:undefined})).code,'KUNTA_REQUEST_CONFLICT');
});

test('密使经验卡 · 不替换已选卡，塔内已有双倍不扣次数，过期后探险获得两倍经验',t=>{
 const g=setup(t),{k,send,activate,change,now,tick,finish,start,adventure,p}=g;
 activate(8);
 const until=startTrial(g),before=k(),order=envoyGift(g);
 const receipt=send(order).supply;assert.deepEqual(k().supplies.active,before.supplies.active);
 assert.equal(k().secretOrders,before.secretOrders);
 change('60000001');
 const tower=finish(start());assert.equal(tower.receipt.xpAdded,208);assert.equal(tower.receipt.envoyXp,2);
 assert.equal(k().supplies.active.left,1);
 tick(until-now());
 const first=adventure();assert.equal(first.receipt.xpAdded,30);assert.equal(first.receipt.cardUsed.itemId,'60000001');
 assert.equal(k().supplies.active,null);assert.equal(k().supplies.stock['60000001'],undefined);
 p.visit('4');
 const again=send(order);
 assert.equal(again.replayed,true);assert.deepEqual(again.supply,receipt);
 assert.equal(k().envoyCard.claimed.left,1);assert.equal(k().supplies.stock['60000001'],undefined);
 assert.throws(()=>send(envoyGift(g)),{code:'KUNTA_SUPPLY_TAKEN'});
});

test('密使经验卡 · 满额、战斗中、收据中断和体验到期不占资格',t=>{
 const g=setup(t),{k,db,a,p,send,act,now,tick}=g,end=startTrial(g);
 p.visit('meditationRoom');
 const b=act('startPractice').kunta.practice;
 assert.throws(()=>send(envoyGift(g)),{code:'KUNTA_BUSY'});
 send({action:'abandon',requestId:randomUUID(),battleId:b.id});
 const set=n=>db.prepare("UPDATE kunta_state SET data=json_set(data,'$.cardStock',json(?)) WHERE account=?").run(JSON.stringify({'60000001':n}),a);
 set(100);
 const order=envoyGift(g);
 assert.throws(()=>send(order),{code:'KUNTA_SUPPLY_LIMIT'});assert.equal(k().envoyCard.available,true);
 set(99);
 db.exec("CREATE TRIGGER block_gift BEFORE INSERT ON kunta_events WHEN NEW.source_kind='supply' BEGIN SELECT RAISE(ABORT,'supply interrupted');END");
 assert.throws(()=>send(order),/supply interrupted/);
 assert.equal(k().supplies.stock['60000001'],99);assert.equal(k().envoyCard.claimed,null);
 db.exec('DROP TRIGGER block_gift');
 tick(end-now());
 assert.throws(()=>send(order),{code:'KUNTA_SUPPLY_ENVOY'});
 startTrial(g);p.visit('meditationRoom');
 assert.equal(send(order).supply.left,100);
 assert.equal(k().envoyCard.available,false);
});

test('夏日双倍 · 七月和八月各自按公告的开战时刻，两张经验卡结算 4 倍与 6 倍，退出和重试不耗卡',t=>{
 for(const [id,factor] of [[2,4],[5,6]])for(const [date,active] of [
   ['2012-07-19T12:59:59.999',false],['2012-07-19T13:00:00',true],
   ['2012-08-01T15:59:59.999',true],['2012-08-01T16:00:00',false],
   ['2012-08-10T13:00:00',true],['2012-08-11T16:59:59.999',true],['2012-08-11T17:00:00',false]
 ]){
  using trial=setup(t);
  const {tick,now,start,k,activate,finish,act}=trial;
  const at=Date.parse(date+'+08:00');tick(at-now());activate(id);
  assert.equal(k().battleHours.active,active);
  const stop=start();act('abandonTower',{battleId:stop.id,targetId:1000});assert.equal(k().supplies.active.left,5);
  const b=start();assert.equal(b.summer?.at,active?at:undefined);
  const done=finish(b),r=done.receipt;
  assert.equal(r.summerXp,active?2:undefined);
  assert.equal(r.xpAdded,104*(active?factor:factor/2));
  assert.equal(done.growth.xpAdded,r.xpAdded);assert.equal(done.growth.summerXp,r.summerXp);
  const boosted=date.startsWith('2012-08-01T15:')||date.startsWith('2012-08-10T13:');
  assert.deepEqual([r.bandsAdded,r.ordersAdded,r.worldCoins],[1,boosted?6:3,15]);
  assert.equal(r.cardUsed.left,4);
  const again=finish(start());assert.equal(again.receipt.prize,'daily-claimed');
  assert.equal(again.receipt.summerXp,undefined);assert.equal(k().supplies.active.left,4);
 }
});

test('活动与密使均翻倍 · 免费倍率不相乘，达到上限时只有卡能多给经验才扣次数',t=>{
 for(const left of [700,250,209,208,1,0]){
  using g=setup(t);
  const {tick,db,a,k,activate,finish,start}=g;
  tick(3*3600000);activate(5);startTrial(g);
  db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',?) WHERE account=?").run(13875-left,a);
  const b=finish(start()),r=b.receipt;
  assert.equal(r.xpAdded,Math.min(624,left));assert.equal(k().totalXp,13875-Math.max(0,left-624));
  assert.equal(r.envoyXp,undefined);assert.equal(r.summerXp,left?2:undefined);
  assert.equal(b.card.used,left>208);assert.equal(k().supplies.active.left,left>208?4:5);
  assert.equal(r.cardUsed?.left,left>208?4:undefined);
 }
 for(const card of [0,8]){
  using g=setup(t);
  g.tick(3*3600000);if(card)g.activate(card);startTrial(g);
  const result=g.finish(g.start()).receipt;
  assert.equal(result.xpAdded,208);assert.equal(result.summerXp,2);assert.equal(result.envoyXp,undefined);
  assert.equal(result.bandsAdded,card?2:1);assert.equal(result.worldCoins,15);
 }
});

test('夏日经验 · 付费跳过沿用开局倍率，原单重放、旧战局和异常时间标记',t=>{
 for(const mode of ['new','legacy','invalid']){
  using g=setup(t);
  const {db,a,k,tick,activate,start,store,send,command}=g;
  store.exchangeBoxCrystals(a,{quantity:2,coinsPerCrystal:1000,requestId:randomUUID()});
  tick(6*3600000-1);activate(2);
  const b=start(),cmd=command('skipTower',{battleId:b.id,targetId:1000,turn:b.turn});
  if(mode==='legacy')db.prepare("UPDATE kunta_tower_battles SET data=json_remove(data,'$.summer') WHERE id=?").run(b.id);
  if(mode==='invalid')db.prepare("UPDATE kunta_tower_battles SET data=json_set(data,'$.summer.end',?) WHERE id=?").run(b.startedAt,b.id);
  tick(10);
  if(mode==='invalid'){
   assert.throws(()=>send(cmd),{code:'KUNTA_TOWER_HOURS'});
   assert.equal(k().totalXp,0);assert.equal(k().supplies.active.left,5);
   assert.equal(store.getBoxCrystals(a).boxCrystals.balance,2);continue;
  }
  const result=send(cmd);
  assert.equal(result.growth.xpAdded,mode==='new'?416:208);assert.equal(result.growth.cardUsed.left,4);
  assert.deepEqual(send(cmd).growth,result.growth);assert.equal(k().supplies.active.left,4);
  assert.equal(store.getBoxCrystals(a).boxCrystals.balance,0);
 }
});

test('使命之塔密令翻倍 · 端点按北京时间开战锁定，八月经验最后一小时不再加倍密令',t=>{
 for(const [date,orders,xp] of [
  ['2012-07-25T13:00:00',3,208],['2012-07-26T12:59:59.999',3,104],
  ['2012-07-26T13:00:00',6,208],['2012-08-01T15:59:59.999',6,208],
  ['2012-08-02T16:00:00',3,208],['2012-08-10T15:59:59.999',6,208],
  ['2012-08-15T13:00:00',6,208],['2012-08-15T16:00:00',3,208],
  ['2012-08-16T13:00:00',3,208],['2026-08-11T15:43:00',6,208]
 ]){
  using trial=setup(t);
  const {start,finish,k,now,tick}=trial;
  tick(Date.parse(date+'+08:00')-now());
  const old=k(),battle=start(),bonus=orders===6?2:undefined;
  assert.equal(battle.summer?.ordersEnd,bonus?old.battleHours.start+10800000:undefined,date);
  const {growth,receipt:r}=finish(battle);
  assert.equal(r.summerOrders,bonus,date);assert.equal(growth.summerOrders,bonus);
  assert.equal(k().secretOrders-old.secretOrders,orders);
  assert.deepEqual([r.ordersAdded,growth.ordersAdded,r.bandsAdded,r.worldCoins,r.xpAdded],[orders,orders,1,15,xp]);
  const again=finish(start());
  assert.equal(again.receipt.prize,'daily-claimed');assert.equal(again.receipt.summerOrders,undefined);
  assert.equal(k().secretOrders,old.secretOrders+orders);
 }
});

test('使命之塔密令翻倍 · 满级仍可得，无开战标记按旧额，错误时间回滚跳过费用和奖品',t=>{
 for(const mode of ['new','legacy','invalid']){
  using trial=setup(t);
  const {store,a,k,tick,now,start,db,send,command}=trial;
  tick(Date.parse('2012-08-11T15:59:59.999+08:00')-now());
  store.exchangeBoxCrystals(a,{quantity:2,coinsPerCrystal:1000,requestId:randomUUID()});
  db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',13875) WHERE account=?").run(a);
  const b=start(),cmd=command('skipTower',{battleId:b.id,targetId:1000,turn:b.turn});
  if(mode==='legacy')db.prepare("UPDATE kunta_tower_battles SET data=json_remove(data,'$.summer.ordersEnd') WHERE id=?").run(b.id);
  if(mode==='invalid')db.prepare("UPDATE kunta_tower_battles SET data=json_set(data,'$.summer.ordersEnd',?) WHERE id=?").run(b.summer.end,b.id);
  tick(10);
  if(mode==='invalid'){
   assert.throws(()=>send(cmd),{code:'KUNTA_TOWER_HOURS'});
   assert.equal(k().secretOrders,3000);assert.equal(store.getBoxCrystals(a).boxCrystals.balance,2);continue;
  }
  const {growth:g}=send(cmd),amount=mode==='new'?6:3;
  assert.equal(g.xpAdded,0);assert.equal(g.summerXp,undefined);
  assert.equal(g.ordersAdded,amount);assert.equal(g.summerOrders,mode==='new'?2:undefined);
  assert.deepEqual(send(cmd).growth,g);assert.equal(k().secretOrders,3000+amount);
  assert.equal(store.getBoxCrystals(a).boxCrystals.balance,0);
 }
});

test('密令按本场实际掉落翻倍 · 败场和胜场独立，三倍掉落卡只管橡皮筋',t=>{
 const {tick,now,start,finish,k,activate}=setup(t);
 tick(Date.parse('2012-08-10T13:05:00+08:00')-now());
 const loss=finish(start(1003));
 assert.equal(loss.status,'lost');assert.equal(loss.receipt.ordersAdded,10);
 assert.equal(loss.receipt.summerOrders,2);assert.equal(loss.receipt.xpAdded,0);
 assert.equal(finish(start(1003)).receipt.prize,'daily-claimed');
 activate(10);const before=k().secretOrders;
 const win=finish(start(1000)).receipt;
 assert.equal(win.ordersAdded,6);assert.equal(win.bandsAdded,3);assert.equal(win.worldCoins,15);
 assert.equal(k().secretOrders,before+6);assert.equal(k().supplies.active,null);
});

test('六月副本 · 6日至19日午场晚场独立，按开战瞬间冻结，场地切磋和重打不多领',t=>{
 for(const [date,bonus] of [
  ['2013-06-05T13:00:00',false],['2013-06-06T12:59:59.999',false],
  ['2013-06-06T13:00:00',true],['2013-06-06T15:59:59.999',true],['2013-06-06T16:00:00',false],
  ['2013-06-15T17:59:59.999',false],['2013-06-15T18:00:00',true],
  ['2013-06-19T19:59:59.999',true],['2013-06-19T20:00:00',false],['2013-06-20T18:00:00',false],
  ['2027-06-10T18:20:00',true]
 ]){
  using trial=setup(t);
  const {p,tick,now,act,k,adventure}=trial;
  tick(Date.parse(date+'+08:00')-now());
  const b=adventure(),r=b.receipt;
  assert.equal(!!b.dungeonSession,bonus,date);assert.equal(r.dungeonXp,bonus?2:undefined);
  assert.equal(r.xpAdded,bonus?30:15);assert.equal(r.material.quantity,3);
  const again=adventure();
  assert.equal(again.dungeonSession,undefined);assert.equal(again.receipt.xpAdded,0);
  assert.equal(k().relicStock['64000003'],3);
  p.visit('boxSchool');
  const guard=act('startExpedition',{areaId:1073,depth:0,gate:0}).kunta.expedition;
  assert.equal(guard.dungeonSession,undefined);assert.equal(k().totalXp,r.xpAdded);
 }
});

test('六月副本 · 两张卡可到四倍、六倍，满级与自然双倍已经足够时不耗卡',t=>{
 for(const [id,factor] of [[2,4],[5,6]])for(const left of [500,31,30,12,0]){
  using trial=setup(t);
  const {db,a,activate,tick,now,adventure,k}=trial;
  tick(Date.parse('2013-06-12T18:15:00+08:00')-now());activate(id);
  db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',?) WHERE account=?").run(13875-left,a);
  const b=adventure(),r=b.receipt;
  assert.equal(r.xpAdded,Math.min(left,15*factor));assert.equal(r.dungeonXp,left?2:undefined);
  assert.equal(b.card.used,left>30);assert.equal(k().supplies.active.left,left>30?4:5);
  assert.equal(r.cardUsed?.left,left>30?4:undefined);
  assert.equal(adventure().receipt.xpAdded,0);assert.equal(k().supplies.active.left,left>30?4:5);
 }
});

test('六月副本 · 旧战局不追补，撤退不扣卡，异常时段不能入账，末回合重放只给一次',t=>{
 for(const mode of ['old','bad','normal']){
  using trial=setup(t);
  const {p,a,tick,now,db,activate,act,send,command,k}=trial;
  tick(Date.parse('2013-06-07T13:50:00+08:00')-now());activate(2);p.visit('boxSchool');
  const enter=()=>act('startExpedition',{areaId:1,depth:1,gate:1}).kunta.expedition;
  const first=enter();act('leaveExpedition',{expeditionId:first.id});
  assert.equal(k().supplies.active.left,5);assert.equal(k().totalXp,0);
  let b=enter();
  if(mode==='old')db.prepare("UPDATE kunta_state SET data=json_remove(data,'$.expedition.dungeonSession') WHERE account=?").run(a);
  if(mode==='bad')db.prepare("UPDATE kunta_state SET data=json_set(data,'$.expedition.dungeonSession.end',?) WHERE account=?").run(b.dungeonSession.end+1,a);
  let last;
  while(b.status==='active'){
   tick(401);last=command('expeditionTurn',{expeditionId:b.id,turn:b.turn,move:'attack'});
   if(mode==='bad'&&b.enemyHp<=b.combat.attackDamage){
    assert.throws(()=>send(last),{code:'EXPEDITION_HOURS'});assert.equal(k().totalXp,0);
    assert.equal(k().supplies.active.left,5);assert.equal(k().relicStock['64000003'],0);break;
   }
   b=send(last).kunta.expedition;
  }
  if(mode==='bad')continue;
  assert.equal(b.receipt.xpAdded,mode==='old'?30:60);
  assert.equal(k().supplies.active.left,4);const paid=k();
  assert.equal(send(last).replayed,true);assert.deepEqual(k(),paid);
 }
});

function pillow(g,extra={}){
 return {...g.exchange('july-pillow'),action:'claimPillow',confirmed:true,...extra};
}

test('七月赠礼 · 三个领取点任选一处，共用五个塑型枕，重试和改站不多领',t=>{
 for(const scene of ['7','6','4']){
  using g=setup(t);
  const {p,k,send,exchange,now,store}=g;
  assert.deepEqual(k().pillow.places,['7','6','4']);
  assert.equal(k().pillow.claimedAt,null);
  assert.throws(()=>send(pillow(g)),{code:'KUNTA_SUPPLY_PILLOW_PLACE'});
  p.visit(scene);const order=pillow(g),before=k(),profile=p.profile();
  for(const change of [{confirmed:false},{quantity:5},{energy:20},{itemId:'60040005'},{expectedRevision:undefined}]){
   assert.throws(()=>send({...order,...change}),{status:400});
  }
  assert.throws(()=>send(exchange('july-pillow')),{status:400});
  assert.ok(!store.kuntaCatalog().supplies.drinks.some(d=>d.itemId==='july-pillow'));
  assert.deepEqual(k(),before);
  const got=send(order);
  assert.deepEqual(got.supply,{itemId:'july-pillow',scene,action:'claimPillow',spent:0,left:5,claimedAt:now()});
  assert.deepEqual(k().dojo.tonics,[{itemId:'july-pillow',name:'西川婴儿塑型枕',energy:20,quantity:5}]);
  assert.deepEqual(p.profile(),profile);assert.equal(k().secretOrders,before.secretOrders);
  assert.equal(send(order).replayed,true);
  p.visit(scene==='7'?'6':'7');
  assert.throws(()=>send(order),{code:'KUNTA_SUPPLY_LOCATION'});
  assert.throws(()=>send(pillow(g)),{code:'KUNTA_SUPPLY_PILLOW_TAKEN'});
  assert.equal(k().pillow.left,5);
 }
});

test('七月赠礼 · 只在本人道场恢复实际精力，使用和领取故障一起回滚，用完仍保留领取记录',t=>{
 const g=setup(t),{p,a,k,db,send,command,now,actors}=g;
 const set=n=>db.prepare("UPDATE kunta_state SET data=json_set(data,'$.dojo',json(?)) WHERE account=?")
    .run(JSON.stringify({energy:n,energyAt:now()}),a);
 p.visit('4');
 const take=pillow(g);
 const use=()=>command('useTonic',{itemId:'july-pillow'});
 const fail=()=>db.exec("CREATE TRIGGER failPillow BEFORE INSERT ON kunta_actions BEGIN SELECT RAISE(ABORT,'pillow rollback'); END");
 const allow=()=>db.exec("DROP TRIGGER failPillow");
 fail();assert.throws(()=>send(take),/pillow rollback/);allow();
 assert.equal(k().pillow.claimedAt,null);
 send(take);assert.throws(()=>send(use()),{code:'KUNTA_SUPPLY_LOCATION'});
 p.visit('meditationRoom');assert.throws(()=>send(use()),{code:'KUNTA_ENERGY_FULL'});
 set(3);const first=use(),before=k(),profile=p.profile();
 const actor=actors.get(a);actor.owner='a-visitor';
 assert.throws(()=>send(first),{code:'KUNTA_SUPPLY_LOCATION'});delete actor.owner;
 fail();assert.throws(()=>send(first),/pillow rollback/);allow();assert.deepEqual(k(),before);
 for(let i=0;i<5;i++){
  const req=i?use():first,r=send(req);
  assert.deepEqual(r.trainingReceipt,{kind:'useTonic',itemId:'july-pillow',energyAdded:i===4?17:20,left:4-i});
  assert.equal(send(req).replayed,true);assert.equal(k().pillow.left,4-i);
  assert.equal(k().dojo.energy,Math.min(23+20*i,100));assert.deepEqual(p.profile(),profile);
 }
 assert.deepEqual(k().dojo.tonics,[]);set(0);assert.throws(()=>send(use()),{code:'KUNTA_TONIC_EMPTY'});
 p.visit('4');const again=send(take);
 assert.equal(again.replayed,true);assert.equal(again.supply.left,5);assert.equal(again.kunta.pillow.left,0);
 assert.throws(()=>send(pillow(g)),{code:'KUNTA_SUPPLY_PILLOW_TAKEN'});
});

test('七月赠礼 · 与人参叶分开存放，密使恢复到 200，战斗和同版本并发不重复使用',async t=>{
 const g=setup(t),{p,a,k,send,store,command,exchange,actors}=g;
 const api=await activityApi(t,g),post=body=>api(p,'kunta/action',body);
 p.visit('4');const {trial:{day,slot,ticket}}=store.getDreamTrial(a,p.context);
 store.dreamTrialAction(a,{action:'claim',day,slot,ticket,confirmed:true,requestId:randomUUID()},p.context);
 send(exchange('60040005'));const profile=p.profile(),req=pillow(g);
 actors.get(a).teamId=91;assert.equal((await post(req)).code,'KUNTA_SUPPLY_LOCATION');delete actors.get(a).teamId;
 const outcomes=await Promise.all([post(req),post(pillow(g))]);
 assert.deepEqual(outcomes.map(r=>r.status).sort(),[200,409]);
 assert.equal(k().pillow.left,5);assert.equal(k().dojo.tonics.length,2);
 p.visit('meditationRoom');
 const use=()=>command('useTonic',{itemId:'july-pillow'});
 const battle=g.act('startPractice').kunta.practice;
 assert.throws(()=>send(use()),{code:'KUNTA_BUSY'});assert.equal(k().pillow.left,5);
 send({action:'abandon',requestId:randomUUID(),battleId:battle.id});
 assert.equal(k().dojo.energy,95);g.tick(9*60000);assert.equal(k().dojo.energy,101);
 const [x,y]=await Promise.all([post(use()),post(use())]);
 assert.deepEqual([x.status,y.status].sort(),[200,409]);
 for(let n=0;n<4;n++)send(use());
 assert.equal(k().dojo.energy,200);assert.equal(k().pillow.left,0);
 assert.equal(k().dojo.tonics.length,1);assert.equal(k().dojo.tonics[0].itemId,'60040005');
 assert.deepEqual(p.profile().inventory,profile.inventory);
});
