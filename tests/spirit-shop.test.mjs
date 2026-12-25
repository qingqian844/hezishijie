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

function summerSetup(t){
 const x=setup(t),{a,store,enter,view}=x;
 const activate=()=>{
  a.visit('4');
  const {day,slot,ticket}=store.getDreamTrial(a.account,a.context).trial;
  store.dreamTrialAction(a.account,{action:'claim',day,slot,ticket,requestId:randomUUID(),confirmed:true},a.context);
  enter();
 };
 const ask=()=>({action:'summerKit',version:1,requestId:randomUUID(),confirmed:true,server:1,until:view().summer.until});
 return {...x,activate,ask};
}

test('夏日精灵赠礼 · 个人体验只领一次，和商城购买分单，背包和战斗都能使用',async t=>{
 const x=summerSetup(t),{a,store,activate,ask,spirit,buy,quote,id,view}=x;
 const post=await activityApi(t,x),route='spirits/shop/action';
 assert.equal(view().summer.until,null);
 assert.equal((await post(a,route,{...ask(),until:x.now()+1000})).code,'SPIRIT_SHOP_EXPIRED');
 activate();
 const quoteBody=quote('spring',1),request=ask(),profile=a.profile();
 for(const extra of [{until:request.until+1},{quantity:2},{confirmed:false},{account:a.account},{medicineId:'summerPower'}]){
  assert.throws(()=>buy({...request,...extra}),{code:extra.until?'SPIRIT_SHOP_CHANGED':'SPIRIT_SHOP_FIELDS'});
 }
 const data=await post(a,route,request);
 assert.equal(data.status,200);assert.equal(data.profile.coins,profile.coins);
 assert.equal(data.shop.last,null);assert.deepEqual(data.receipt,data.shop.summer.claim);
 const names=['强力药剂','小型营养药剂','天然果味胶囊','天然果味饮料'];
 assert.deepEqual(data.shop.summer.rows.map(r=>r.name),names);
 assert.ok(data.shop.summer.rows.every(r=>r.stock===1&&r.count===1));
 assert.throws(()=>buy(ask()),{code:'SPIRIT_SHOP_TAKEN'});
 assert.throws(()=>buy({...quoteBody,requestId:request.requestId}),{code:'SPIRIT_SHOP_CONFLICT'});
 assert.throws(()=>buy({...request,until:request.until+1}),{code:'SPIRIT_SHOP_CONFLICT'});
 const full=()=>spirit({action:'useMedicine',instanceId:id,medicineId:'summerNutrition',expectedRevision:a.profile().revision});
 assert.throws(full,{code:'MEDICINE_FULL'});assert.equal(view().summer.rows[1].stock,1);
 const start=()=>spirit({action:'startFight',mode:'trial',instanceId:id}).fight;
 let fight=start();
 for(let n=0;n<2;n++)fight=spirit({action:'fightTurn',fightId:fight.fightId,expectedTurn:n,move:'element'}).spirits.fight;
 spirit({action:'abandonFight',fightId:fight.fightId});
 assert.equal(full().spirits.owned[0].mp,71);
 fight=start();const turn={action:'fightTurn',fightId:fight.fightId,expectedTurn:0,move:'medicine',medicineId:'summerJuice'};
 assert.equal(spirit(turn).spirits.fight.player.mp,80);assert.throws(()=>spirit(turn),{code:'FIGHT_TURN'});
 assert.deepEqual(view().summer.rows.map(r=>r.stock),[1,0,1,0]);
 buy(quoteBody);assert.equal(view().last.requestId,quoteBody.requestId);
 x.tick(86400001);assert.equal(view().summer.until,null);
 const fresh=createStore({filename:x.filename,now:x.now,getLiveActor:k=>x.actors.get(k)});
 try{
  const replay=fresh.spiritShopAction(a.account,request,a.context);
  assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,data.receipt);
  assert.deepEqual(replay.shop,view());assert.equal(replay.profile.coins,profile.coins-180);
 }finally{fresh.close();}
});

test('夏日精灵赠礼 · 本人小屋且在有效期内，换服、回滚及药品溢出不记领取',async t=>{
 const x=summerSetup(t),{store,actors,enter,a,activate,ask,buy,quote,view,db,tick,now}=x;
 activate();
 const req=ask(),fixture=quote();buy(fixture);
 assert.throws(()=>buy({...req,requestId:fixture.requestId}),{code:'SPIRIT_SHOP_CONFLICT'});
 const bad=()=>assert.throws(()=>buy(req),{code:'SPIRIT_SHOP_ROOM'});
 actors.delete(a.account);bad();
 enter('spiritRoom',a.account,2);bad();enter('home');bad();
 enter();const actor=actors.get(a.account);actor.owner='other';bad();actor.owner=a.account;
 const profile=a.profile(),before=view().summer;
 db.exec("CREATE TRIGGER rejectKit BEFORE INSERT ON spirit_summer_kits BEGIN SELECT RAISE(ABORT,'rollback kit'); END");
 assert.throws(()=>buy(req),/rollback kit/);db.exec('DROP TRIGGER rejectKit');
 assert.deepEqual(a.profile(),profile);assert.deepEqual(view().summer,before);
 db.prepare("UPDATE spirit_state SET data=json_set(data,'$.medicines.summerJuice',?) WHERE account=?").run(Number.MAX_SAFE_INTEGER,a.account);
 assert.throws(()=>buy(req),{code:'MEDICINE_LIMIT'});
 assert.deepEqual(view().summer.rows.map(r=>r.stock),[0,0,0,Number.MAX_SAFE_INTEGER]);
 tick(req.until-now());assert.throws(()=>buy(req),{code:'SPIRIT_SHOP_EXPIRED'});
 assert.equal(store.getSpiritShop(a.account,a.context).shop.summer.claim,null);
});

function bookSetup(t){
 const x=setup(t),{a:{account},store,coins,view}=x;
 coins(16000);
 const exchange=(quantity,requestId=randomUUID())=>store.exchangeBoxCrystals(account,{requestId,quantity,coinsPerCrystal:1000});
 function order(){
  const {bookworm:b,server,version}=view();
  return {action:'bookwormEgg',version,server,requestId:randomUUID(),confirmed:true,currency:b.currency,price:b.price,
   expectedBalance:b.boxCrystals.balance,walletRevision:b.boxCrystals.revision};
 }
 return {...x,exchange,order};
}

test('小书虫新品八折走盒晶账，药品另记。精确定位、手孵、跟随、战斗、重开与迟到的旧单',async t=>{
 const x=bookSetup(t),{a,db,store,buy,quote,exchange,order,spirit,view}=x;
 exchange(10);
 const med=buy(quote('leaf',1)),before=view(),b=before.bookworm;
 assert.deepEqual([b.id,b.listPrice,b.price,b.currency,b.boxCrystals.balance,b.localPrice],['bookworm',5,4,'crystals',10,true]);
 assert.equal(b.last,null);assert.deepEqual(b.eggs,[]);
 const call=await activityApi(t,x),body=order(),post=()=>call(a,'spirits/shop/action',body);
 const both=await Promise.all([post(),post()]);
 assert.deepEqual(both.map(i=>i.status),[200,200]);
 assert.deepEqual(both.map(i=>i.replayed).sort(),[false,true]);
 const r=both[0].receipt,first=view();
 assert.deepEqual(r,both[1].receipt);assert.deepEqual(r,first.bookworm.last);
 assert.equal(r.paymentId,db.prepare('SELECT id FROM box_crystal_shop_receipts WHERE request_id=?').get(body.requestId).id);
 assert.deepEqual([r.before,r.after,r.price,r.walletRevision],[10,6,4,body.walletRevision+1]);
 assert.deepEqual(first.bookworm.eggs,[r.eggId]);assert.equal(first.bookworm.boxCrystals.balance,6);
 assert.equal(first.coins,before.coins);assert.deepEqual(first.last,med.receipt);
 assert.equal(first.bookworm.boxCrystals.mallPoints,b.boxCrystals.mallPoints);
 const again=buy(order()).receipt;
 assert.notEqual(again.eggId,r.eggId);assert.equal(again.after,2);
 const tray=store.getSpirits(a.account).spirits.eggs;
 assert.deepEqual(tray.map(e=>[e.id,e.eggId,e.startedAt,e.starter]),[r,again].map(v=>['bookworm',v.eggId,null,false]));
 const hatch={action:'hatch',eggId:again.eggId};
 assert.throws(()=>spirit(hatch),{code:'EGG_NOT_STARTED'});
 spirit({...hatch,action:'startHatch'});x.tick(4999);
 assert.throws(()=>spirit(hatch),{code:'EGG_NOT_READY'});x.tick(1);
 const {hatched,firstDiscovery}=spirit(hatch),{instanceId}=hatched;
 assert.equal(firstDiscovery,true);
 assert.deepEqual([hatched.id,hatched.name,hatched.location],['bookworm','小书虫','storage']);
 assert.deepEqual(view().bookworm.eggs,[r.eggId]);
 spirit({action:'carry',instanceId});assert.equal(spirit({action:'follow',instanceId}).profile.spiritInstance,instanceId);
 const f=spirit({action:'startFight',mode:'trial',instanceId}).fight;
 const turn=spirit({action:'fightTurn',fightId:f.fightId,expectedTurn:f.turn,move:'element'}).spirits.fight;
 assert.equal(turn.turn,1);assert.ok(turn.player.mp<f.player.mp);
 const fresh=createStore({filename:x.filename,now:x.now,getLiveActor:k=>x.actors.get(k)});
 try{
  const replay=fresh.spiritShopAction(a.account,body,a.context);
  assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,r);
  assert.deepEqual(replay.shop,view());assert.deepEqual(replay.shop.bookworm.last,again);
  assert.equal(replay.profile.spirit,'bookworm');assert.equal(replay.shop.bookworm.boxCrystals.balance,2);
  assert.equal(fresh.getSpirits(a.account).spirits.fight.turn,1);
 }finally{fresh.close();}
});

test('小书虫的报价、站台与原单分开核对，余额回到旧数也须重新确认',async t=>{
 const {store,a,buy,order,view,spirit,exchange,quote,actors}=bookSetup(t);
 assert.throws(()=>buy(order()),{code:'BOX_CRYSTAL_INSUFFICIENT'});
 assert.throws(()=>spirit({action:'buyEgg',id:'bookworm',incubation:'manual'}),{code:'INVALID_SPIRIT'});
 const id=randomUUID();exchange(4,id);
 const one=order(),two=order(),state=view();
 for(const bad of [{price:5},{price:0},{server:'1'},{currency:'coins'},{version:2},{expectedBalance:null},
  {walletRevision:0.1},{id:'iceBeard'},{confirmed:1},{quantity:2},{eggId:randomUUID()},{requestId:'0'}])
   assert.throws(()=>buy({...one,...bad}),{code:'SPIRIT_SHOP_FIELDS'});
 assert.throws(()=>buy({...one,requestId:id}),{code:'BOX_CRYSTAL_REQUEST_REUSED'});
 assert.throws(()=>buy({...one,server:2}),{code:'SPIRIT_SHOP_ROOM'});
 assert.throws(()=>buy(one,{sessionId:'old'}),{code:'SPIRIT_SHOP_ROOM'});
 const actor=actors.get(a.account);
 for(const patch of [{owner:'someone'},{teamId:'team'},{scene:'farm'},{server:2}]){
  actors.set(a.account,{...actor,...patch});assert.throws(()=>buy(one),{code:'SPIRIT_SHOP_ROOM'});
 }
 actors.set(a.account,actor);assert.deepEqual(view(),state);
 const bought=buy(one);assert.equal(bought.receipt.after,0);
 assert.throws(()=>buy(two),{code:'SPIRIT_SHOP_CHANGED'});
 assert.throws(()=>buy({...one,expectedBalance:2}),{code:'SPIRIT_SHOP_CONFLICT'});
 assert.throws(()=>buy({...quote(),requestId:one.requestId}),{code:'SPIRIT_SHOP_CONFLICT'});
 assert.throws(()=>exchange(1,one.requestId),{code:'BOX_CRYSTAL_REQUEST_REUSED'});
 exchange(4);assert.equal(view().bookworm.boxCrystals.balance,4);
 assert.throws(()=>buy(two),{code:'SPIRIT_SHOP_CHANGED'});
 const med=buy(quote()).receipt;assert.deepEqual(view().bookworm.last,bought.receipt);
 assert.throws(()=>buy({...order(),requestId:med.requestId}),{code:'SPIRIT_SHOP_CONFLICT'});
 assert.equal(store.getSpirits(a.account).spirits.eggs.length,1);
});

test('先保留免费初始蛋，满仓和交易写入失败不扣盒晶、不占孵化位置',t=>{
 const x=bookSetup(t),{order,db,view,a,exchange,store,buy,actors,player}=x;
 const n=player('夏荷塘','spiritRoom'),body=order();
 actors.set(n.account,{...actors.get(n.account),owner:n.account});
 assert.equal(store.getSpiritShop(n.account,n.context).shop.bookworm.starter,true);
 assert.throws(()=>store.spiritShopAction(n.account,body,n.context),{code:'SPIRIT_SHOP_STARTER'});
 const chosen=store.chooseStarterEgg(n.account,'seedBaby','manual');
 assert.equal(chosen.egg.starter,true);
 exchange(5);const ready=order(),state=view(),profile=a.profile();
 for(const where of ['UPDATE ON spirit_state','INSERT ON box_crystal_shop_receipts','INSERT ON spirit_shop_purchases']){
  db.exec("CREATE TRIGGER stop_egg BEFORE "+where+" BEGIN SELECT RAISE(ABORT,'stop egg'); END");
  assert.throws(()=>buy(ready),/stop egg/);db.exec('DROP TRIGGER stop_egg');
  assert.deepEqual(view(),state);assert.deepEqual(a.profile(),profile);
  assert.equal(db.prepare('SELECT count(*) n FROM box_crystal_shop_receipts').get().n,0);
 }
 const {catalog}=store.getSpirits(a.account);
 for(let i=0;i<catalog.rules.maxOwned-1;i++)x.spirit({action:'buyEgg',id:'seedBaby',incubation:'manual'});
 const full=view();assert.equal(full.bookworm.space,false);
 assert.throws(()=>buy(ready),{code:'SPIRIT_SHOP_SPACE'});assert.deepEqual(view(),full);
});

test('小绿芽 · 密使体验与药品分开记账，手孵后养到五级，进化两种造型、跟随和参战，重开不补蛋',async t=>{
 const x=summerSetup(t),{a,store,buy,spirit,view,ask,activate,db,now,tick}=x;
 const post=await activityApi(t,x),url='spirits/shop/action';
 const request=()=>({...ask(),action:'sproutEgg'}),p=a.profile(),before=store.getBoxCrystals(a.account).boxCrystals;
 assert.throws(()=>buy({...request(),until:now()+1}),{code:'SPIRIT_SHOP_EXPIRED'});
 assert.throws(()=>spirit({action:'buyEgg',id:'sprout',incubation:'manual'}),{code:'INVALID_SPIRIT'});
 activate();const b=request();
 const gift=await post(a,url,b),{receipt:r}=gift;
 assert.equal(gift.replayed,false);assert.deepEqual(gift.shop.sprout.claim,r);
 assert.ok(gift.shop.sprout.waiting);assert.equal(r.id,'sprout');
 assert.equal(gift.shop.summer.claim,null);assert.equal(gift.shop.last,null);
 assert.deepEqual(gift.shop.bookworm.eggs,[]);assert.equal(gift.profile.coins,p.coins);
 assert.throws(()=>buy(request()),{code:'SPIRIT_SHOP_TAKEN'});
 assert.throws(()=>buy({...ask(),requestId:r.requestId}),{code:'SPIRIT_SHOP_CONFLICT'});
 const kit=buy(ask());assert.equal(kit.receipt.action,'summerKit');assert.deepEqual(kit.shop.sprout.claim,r);
 const hatch={action:'hatch',eggId:r.eggId};
 assert.throws(()=>spirit(hatch),{code:'EGG_NOT_STARTED'});
 spirit({...hatch,action:'startHatch'});tick(4999);
 assert.throws(()=>spirit(hatch),{code:'EGG_NOT_READY'});tick(1);
 const {hatched,firstDiscovery}=spirit(hatch),{instanceId}=hatched;
 assert.ok(firstDiscovery);assert.deepEqual([hatched.name,hatched.level,hatched.location],['小绿芽',1,'storage']);
 assert.equal(view().sprout.waiting,false);assert.deepEqual(store.getBoxCrystals(a.account).boxCrystals,before);
 const pet=()=>a.profile().inventory.spirits.find(row=>row.instanceId===instanceId);
 const act=(action,extra={})=>spirit({action,instanceId,...extra});
 act('carry');act('follow');assert.equal(a.profile().spiritInstance,instanceId);
 for(let step=1;step<=20;step++){
   if(step===20)assert.throws(()=>act('evolve'),{code:'SPIRIT_LEVEL_REQUIRED'});
   act('train');tick(10000);act('finishTraining');
 }
 const young=pet();assert.equal(young.xp,400);assert.equal(young.level,5);
 act('evolve',{expectedRevision:a.profile().revision});
 const adult=pet();assert.equal(adult.evolution,1);assert.ok(adult.stats.attack>young.stats.attack);
 const {spiritPortrait}=await import('../server/spirit-catalog.mjs');
 assert.match(spiritPortrait(young),/evolution\/sprout\.svg$/);
 assert.match(spiritPortrait(adult),/evolution\/canopy\.svg$/);
 act('changeLook',{appearance:2,expectedRevision:a.profile().revision});
 assert.match(spiritPortrait(pet()),/evolution\/lotus\.svg$/);
 assert.deepEqual(pet().stats,adult.stats);
 assert.equal(a.profile().coins,p.coins-300);
 tick(b.until-now());assert.equal(view().sprout.until,null);
 const f=act('startFight',{mode:'trial'}).fight;
 const turn=spirit({action:'fightTurn',fightId:f.fightId,expectedTurn:f.turn,move:'element'}).spirits.fight;
 assert.equal(turn.turn,1);assert.ok(turn.player.mp<f.player.mp);
 const fresh=createStore({filename:x.filename,now,getLiveActor:k=>x.actors.get(k)});
 try{
  const old=fresh.spiritShopAction(a.account,b,a.context);
  assert.ok(old.replayed);assert.deepEqual(old.receipt,r);assert.equal(old.shop.sprout.waiting,false);
  assert.equal(old.profile.spirit,'sprout');assert.equal(old.profile.spiritInstance,instanceId);
  assert.equal(old.profile.inventory.spirits.filter(s=>s.id==='sprout').length,1);
  assert.equal(fresh.getSpirits(a.account).spirits.eggs.length,0);
 }finally{fresh.close();}
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('小绿芽 · 无初始蛋、访友、换站、错单、失效和满仓均不得领，写入失败整笔回滚',t=>{
 const x=summerSetup(t),{store,buy,view,activate,ask,a,actors,player,enter,db,now,tick,spirit,coins}=x;
 activate();const b={...ask(),action:'sproutEgg'};
 const n=player('窗边的种子','4'),pass=store.getDreamTrial(n.account,n.context).trial;
 const {day,slot,ticket}=pass;
 store.dreamTrialAction(n.account,{action:'claim',day,slot,ticket,requestId:randomUUID(),confirmed:true},n.context);
 n.visit('spiritRoom');actors.set(n.account,{...actors.get(n.account),owner:n.account});
 const until=store.getSpiritShop(n.account,n.context).shop.sprout.until;
 assert.throws(()=>store.spiritShopAction(n.account,{...b,until},n.context),{code:'SPIRIT_SHOP_STARTER'});
 enter('spiritRoom',n.account);assert.throws(()=>buy(b),{code:'SPIRIT_SHOP_ROOM'});
 enter('spiritRoom',a.account,20);assert.throws(()=>buy(b),{code:'SPIRIT_SHOP_ROOM'});enter();
 for(const extra of [{confirmed:1},{account:a.account},{item:'sprout'},{price:0},{requestId:''},{until:b.until+1}])
  assert.throws(()=>buy({...b,...extra}),{code:extra.until?'SPIRIT_SHOP_CHANGED':'SPIRIT_SHOP_FIELDS'});
 const before=a.profile(),shop=view();
 for(const where of ['UPDATE ON spirit_state','INSERT ON spirit_shop_purchases']){
  db.exec("CREATE TRIGGER no_sprout BEFORE "+where+" BEGIN SELECT RAISE(ABORT,'no sprout'); END");
  assert.throws(()=>buy(b),/no sprout/);db.exec('DROP TRIGGER no_sprout');
  assert.deepEqual(view(),shop);assert.deepEqual(a.profile(),before);
  assert.equal(store.getSpirits(a.account).spirits.eggs.length,0);
 }
 const kit=buy(ask());
 assert.throws(()=>buy({...b,requestId:kit.receipt.requestId}),{code:'SPIRIT_SHOP_CONFLICT'});
 coins(15000);
 for(let i=0;i<store.getSpirits(a.account).catalog.rules.maxOwned-1;i++)
  spirit({action:'buyEgg',id:'seedBaby',incubation:'manual'});
 assert.equal(view().sprout.space,false);assert.throws(()=>buy(b),{code:'SPIRIT_SHOP_SPACE'});
 tick(b.until-now());assert.throws(()=>buy(b),{code:'SPIRIT_SHOP_EXPIRED'});
 assert.equal(view().sprout.claim,null);
});
