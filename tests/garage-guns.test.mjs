import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

function game(t){
 const rolls=[],limits=[];
 let paused=false;
 const x=sceneActivity(t,{getPresence:id=>x.actors.get(id),isDeploymentDraining:()=>paused,
   drawGarageGun:limit=>{limits.push(limit);assert.ok(rolls.length,'unexpected draw');return rolls.shift();}});
 const {store,db,actors,tick}=x,a=x.player('小蓝车','garage'),b=x.player('小黄车','garage');
 function room(p=a,owner=p.account,server=1){
  p.visit('garage',server);Object.assign(actors.get(p.account),{owner,online:true,authenticated:true});
  store.savePosition(p.account,{scene:'garage',server,visitOwner:owner});
 }
 const edit=(fn,p=a)=>{
  const data=JSON.parse(db.prepare('SELECT data FROM garage_state WHERE account=?').get(p.account).data);
  fn(data);db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify(data),p.account);
 };
 for(const p of [a,b]){
  room(p);
  p.act=(body,ctx=p.context)=>store.garageAction(p.account,body,ctx);
  p.id=p.act({action:'claimStarter'}).garage.cars[0].instanceId;
  p.form=(action,extra)=>({action,owner:p.account,server:actors.get(p.account).server,...extra});
  p.open=()=>p.act(p.form('gunOpen'));
  p.check=order=>p.act(p.form('gunCheck',{requestId:order.requestId}));
  p.credit=quantity=>store.exchangeBoxCrystals(p.account,{requestId:randomUUID(),coinsPerCrystal:1000,quantity});
  db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',500000) WHERE account=?").run(p.account);
  p.buy=(kind='cocoa')=>{
   const {balance,revision}=p.open().boxCrystals;
   return p.form('gunBuy',{kind,requestId:randomUUID(),currency:'crystals',price:39,confirmed:true,balance,walletRevision:revision});
  };
  p.use=(kind='cocoa',number=1)=>{
   const {guns,garage}=p.open(),{unitId}=guns.inventory.find(g=>g.kind===kind),car=garage.cars[number-1];
   return p.form('gunUse',{kind,number,unitId,instanceId:car.instanceId,carId:car.id,
     previousPaintId:car.paintId||'',version:car.paintVersion||0,confirmed:true,requestId:randomUUID()});
  };
  p.free=paintId=>{
   const car=p.open().garage.cars[0];
   return p.act(p.form('sprayCar',{instanceId:p.id,paintId,previousPaintId:car.paintId||'',
     version:car.paintVersion||0,confirmed:true,requestId:randomUUID()}));
  };
  p.pk=fields=>store.garagePkAction(p.account,{requestId:randomUUID(),
    expectedVersion:store.getGaragePk(p.account).garagePk.version,...fields}).pk;
 }
 store.respondFriend(b.account,store.requestFriend(a.account,b.account).request.id,'accept');
 function challenge(cancel=false){
  room(a,b.account);
  const {pkId}=a.pk({action:'invite',garageOwner:b.account,ownCarInstanceId:a.id,opponentCarInstanceId:b.id});
  if(cancel){a.pk({action:'cancel',pkId});room();return;}
  const race=b.pk({action:'accept',pkId});
  tick(race.readyAt-x.now());store.sweepGaragePk();room();
  return [a,b].map(p=>store.getGaragePk(p.account).garagePk.history.find(r=>r.pkId===pkId).receipt);
 }
 return {...x,a,b,rolls,limits,room,edit,challenge,pause:v=>{paused=v;}};
}
const code=code=>({code});
const gun=key=>code('GARAGE_GUN_'+key);

test('十色市场 · 实扣 39 只入库，38 不足、保价、跨站查原单、私有和重复请求',async t=>{
 const g=game(t),{a,b,room,store}=g,post=await activityApi(t,g);
 const before=a.open();
 assert.equal(before.guns.paints.length,10);
 assert.equal(store.getGarage(a.account).catalog.sprayPaints.length,9);
 assert.deepEqual(before.guns.inventory,[]);
 a.credit(38);
 const low=a.buy();
 assert.throws(()=>a.act(low),code('BOX_CRYSTAL_INSUFFICIENT'));
 assert.equal(a.open().boxCrystals.balance,38);
 a.credit(1);
 assert.throws(()=>a.act(low),gun('WALLET'));
 const order=a.buy();
 for(const change of [{kind:'wild'},{kind:'gold'},{price:38},{currency:'coins'},{confirmed:false},
  {walletRevision:'2'},{balance:null},{quantity:2},{requestId:'short'},{server:2},{owner:b.account}]){
  const r=await post(a,'garage/action',{...order,...change});assert.ok([400,409].includes(r.status));
 }
 assert.equal((await post(a,'garage/action?quantity=2',order)).status,400);
 assert.throws(()=>a.act(order,b.context),gun('ROOM'));
 assert.throws(()=>b.act(order),gun('ROOM'));
 room(a,b.account);assert.throws(()=>a.act(order),gun('ROOM'));
 room();g.pause(true);assert.throws(()=>a.act(order),gun('PAUSED'));g.pause(false);
 assert.equal(a.check(order).gunReceipt,null);
 const r=await post(a,'garage/action',order);
 assert.equal(r.status,200);assert.equal(r.boxCrystals.balance,0);
 assert.equal(r.boxCrystals.mallPoints,0);assert.equal(r.gunReceipt.balanceAfter,0);
 assert.deepEqual(r.garage.cars,before.garage.cars);
 assert.deepEqual(r.guns.inventory,[{kind:'cocoa',quantity:1,unitId:r.gunReceipt.unitId}]);
 room(a,a.account,2);
 assert.deepEqual(a.check(order).gunReceipt,r.gunReceipt);
 assert.deepEqual(a.act(order).gunReceipt,r.gunReceipt);
 assert.throws(()=>a.act({...order,kind:'gray'}),gun('CONFLICT'));
 assert.equal(a.open().guns.lastBuy.server,1);
 assert.equal(a.open().guns.inventory[0].quantity,1);
 assert.equal(b.check(order).gunReceipt,null);assert.deepEqual(b.open().guns.inventory,[]);
 const visit=store.getGarage(b.account,a.account);
 assert.equal(visit.guns,undefined);assert.equal(visit.garage.guns,undefined);
});

test('单独选车 · 同款两辆只改所选，原车饰和出战车保留，跨站与重开不重喷',t=>{
 const {a,b,edit,room,store,filename,now,actors}=game(t);
 edit(data=>{data.cars[0].paintId='mint';data.cars.push({...data.cars[0],instanceId:randomUUID(),charmId:'42000031'});});
 a.credit(78);a.act(a.buy());a.act(a.buy());
 const before=a.open(),use=a.use('cocoa',2);
 assert.equal(before.guns.inventory[0].quantity,2);
 for(const change of [{confirmed:false},{number:1},{instanceId:a.id},{carId:'41000009'},{version:1},{kind:'mint'},
   {previousPaintId:''},{unitId:randomUUID()},{paintId:'rose'},{kind:'wild'},{server:2}]){
  assert.throws(()=>a.act({...use,...change}));
 }
 assert.deepEqual(a.open().guns.inventory,before.guns.inventory);
 const after=a.act(use),{garage}=after;
 assert.equal(garage.selectedCarId,before.garage.selectedCarId);
 assert.deepEqual(garage.cars[0],before.garage.cars[0]);
 assert.equal(garage.cars[1].charmId,'42000031');assert.equal(garage.cars[1].paintId,'cocoa');
 assert.equal(garage.cars[1].paintVersion,1);
 assert.notEqual(after.guns.inventory[0].unitId,use.unitId);
 assert.throws(()=>a.act(a.use('cocoa',2)),gun('SAME'));
 assert.throws(()=>a.act({...a.use('cocoa'),unitId:use.unitId}),gun('EMPTY'));
 assert.throws(()=>a.act({...use,kind:'ocean'}),gun('CONFLICT'));
 assert.equal(store.getGarage(b.account,a.account).garage.cars[1].paintId,'cocoa');
 room(a,a.account,3);
 assert.deepEqual(a.check(use).gunReceipt,after.gunReceipt);
 assert.equal(a.act(use).replayed,true);
 const other=createStore({filename,now,getLiveActor:id=>actors.get(id)});
 try{
  const reloaded=other.garageAction(a.account,a.form('gunOpen'),a.context);
  assert.equal(reloaded.guns.inventory[0].quantity,1);
  assert.equal(reloaded.garage.cars[1].paintId,'cocoa');
  assert.deepEqual(reloaded.guns.lastUse,after.gunReceipt);
 }finally{other.close();}
});

test('旧九色与三色 · 换回原色仍拒绝旧预览，退役缺车不吞枪，单次涂色不解锁 PK',t=>{
 const {a,edit}=game(t);
 a.credit(78);a.act(a.buy('grape'));a.act(a.buy());
 assert.throws(()=>a.free('grape'),code('GARAGE_PAINT_LOCKED'));
 assert.throws(()=>a.free('cocoa'),code('GARAGE_SPRAY_FIELDS'));
 a.free('rose');const stale=a.use('grape');a.free('sun');a.free('rose');
 assert.throws(()=>a.act(stale),code('GARAGE_PAINT_CHANGED'));
 const once=a.act(a.use('grape'));assert.equal(once.garage.cars[0].paintId,'grape');
 a.free('gray');assert.throws(()=>a.free('grape'),code('GARAGE_PAINT_LOCKED'));
 const gone=a.use();let original;
 edit(data=>{original=data.cars[0].instanceId;data.selectedCarId=data.cars[0].instanceId=randomUUID();});
 assert.throws(()=>a.act(gone),gun('CAR'));assert.equal(a.open().guns.inventory.length,1);
 edit(data=>{data.selectedCarId=data.cars[0].instanceId=original;});
 a.act(a.use());assert.equal(a.free('orange').garage.cars[0].paintId,'orange');
 assert.equal(a.open().guns.inventory.length,0);
});

test('真实好友 PK · 撤回不抽，两边独立，胜负均可得，低级遇高 50% 和普通 25% 边界',t=>{
 const {a,b,tick,rolls,limits,challenge,store}=game(t);
 a.act({action:'installToolbox'});tick(60000);a.act({action:'collectEnergy'});
 a.act({action:'claimTask',taskId:'garage-first-output'});
 for(let i=0;i<5;i++){
  a.act({action:'buySupply',kind:'wrenches',quantity:15});
  const training=a.act({action:'train',instanceId:a.id,mode:'basic'}).training;
  tick(60000);a.act({action:'finishTraining',trainingId:training.trainingId});
 }
 challenge(true);assert.deepEqual(limits,[]);
 rolls.push(24,49,25,50);
 const [won,lost]=challenge();assert.equal(won.outcome,'won');assert.equal(lost.outcome,'lost');
 assert.ok(won.gun.level>lost.gun.level);
 assert.equal(won.gun.chance,25);assert.equal(lost.gun.chance,50);
 for(const p of [a,b]){
  assert.equal(p.open().guns.inventory[0].kind,'wild');
  assert.equal(store.getGaragePk(p.account).garagePk.history[0].receipt.gun.won,true);
  assert.equal(p.open().guns.inventory[0].quantity,1);
 }
 const again=challenge();
 assert.ok(again.every(row=>row.gun.won===false));assert.deepEqual(limits,[100,100,100,100]);
 assert.equal(a.open().guns.inventory[0].quantity,1);assert.equal(b.open().guns.inventory[0].quantity,1);
});

test('百变喷枪 · 平局也按本机规则抽，首次确认固定第十色，重读与同色结果不重抽',t=>{
 const {a,b,rolls,limits,challenge,room}=game(t);
 rolls.push(0,99,9,0,99,9);
 const [aa,bb]=challenge();
 assert.equal(aa.outcome,'draw');assert.equal(bb.outcome,'draw');
 assert.equal(aa.gun.won,true);assert.equal(bb.gun.won,false);assert.equal(b.open().guns.inventory.length,0);
 const order=a.use('wild');
 assert.throws(()=>a.act({...order,confirmed:false}),gun('FIELDS'));
 assert.throws(()=>a.act({...order,unitId:randomUUID()}),gun('EMPTY'));
 const first=a.act(order);
 assert.equal(first.gunReceipt.paintId,'cocoa');assert.equal(first.garage.cars[0].paintVersion,1);
 room(a,a.account,2);
 assert.deepEqual(a.act(order).gunReceipt,first.gunReceipt);
 assert.deepEqual(a.check(order).gunReceipt,first.gunReceipt);
 assert.deepEqual(limits,[100,100,10]);room();challenge();
 const second=a.act(a.use('wild'));
 assert.equal(second.gunReceipt.paintId,'cocoa');assert.equal(second.garage.cars[0].paintVersion,2);
 assert.deepEqual(second.guns.inventory,[]);assert.equal(second.boxCrystals.balance,0);
});

test('断线对账与数据库回滚 · 显式关闭空单拦截迟到支付，先到的真实结果保留，记账失败均回滚',t=>{
 const {a,db}=game(t);
 a.credit(39);
 const early=a.buy(),close=order=>a.act(a.form('gunClose',{requestId:order.requestId}));
 assert.equal(a.check(early).gunReceipt,null);
 assert.equal(close(early).gunReceipt.action,'gunClose');
 assert.throws(()=>a.act(early),gun('CONFLICT'));
 const fail=()=>db.exec("CREATE TRIGGER block_order BEFORE INSERT ON garage_gun_orders BEGIN SELECT RAISE(ABORT,'ledger blocked'); END;");
 const restore=()=>db.exec('DROP TRIGGER block_order');
 const buy=a.buy();fail();assert.throws(()=>a.act(buy),/ledger blocked/);restore();
 assert.equal(a.open().boxCrystals.balance,39);assert.equal(a.open().guns.inventory.length,0);
 const purchase=a.act(buy);
 assert.deepEqual(close(buy).gunReceipt,purchase.gunReceipt);
 const use=a.use();fail();assert.throws(()=>a.act(use),/ledger blocked/);restore();
 assert.equal(a.open().guns.inventory.length,1);assert.equal(a.open().garage.cars[0].paintId,undefined);
 const done=a.act(use);assert.equal(done.guns.inventory.length,0);
 assert.deepEqual(close(use).gunReceipt,done.gunReceipt);
});

test('好友赛事务 · 第二人的完赛回执写入失败时双方均未得枪，重试成功后重读不增发',t=>{
 const {a,b,db,challenge,rolls,store}=game(t);
 const rows=table=>db.prepare('SELECT count(*) n FROM '+table).get().n;
 db.exec(`CREATE TRIGGER fail_second_finish BEFORE INSERT ON garage_pk_completions
  WHEN (SELECT count(*) FROM garage_pk_completions)=1
  BEGIN SELECT RAISE(ABORT,'second completion blocked'); END;`);
 rolls.push(0,0);
 assert.throws(()=>challenge(),/second completion blocked/);
 assert.equal(rows('garage_gun_units'),0);assert.equal(rows('garage_pk_completions'),0);
 db.exec('DROP TRIGGER fail_second_finish');
 rolls.push(0,0);store.sweepGaragePk();store.sweepGaragePk();
 for(const p of [a,b]){
  const pk=store.getGaragePk(p.account).garagePk.history[0];
  assert.equal(pk.receipt.gun.won,true);
 }
 assert.equal(rows('garage_gun_units'),2);assert.equal(rows('garage_pk_completions'),2);
});
