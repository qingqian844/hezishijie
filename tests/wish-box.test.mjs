import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {createOasisStore} from '../server/oasis-store.mjs';
import {createLifeStore} from '../server/life-store.mjs';
import {createMiningStore} from '../server/mining-store.mjs';
import {createBoxCrystalStore} from '../server/box-crystal-store.mjs';
import {defaultProfile} from '../server/store.mjs';
import {LIFE_RULES,placeableFurniture} from '../server/life-catalog.mjs';

const alice='8179501',bob='8179502',ctx={sessionId:'station'},pumpkin='22000023';
function setup(t){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec('PRAGMA foreign_keys=ON;CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL)');
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  const who=(account=alice)=>JSON.parse(one('SELECT profile FROM users WHERE account=?',account).profile);
  const persist=p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);
  let time=Date.parse('2012-05-24T20:00:00+08:00'),draining=false;
  const transaction=f=>{
    if(db.isTransaction)return f();
    db.exec('BEGIN IMMEDIATE');
    try{const r=f();db.exec('COMMIT');return r;}catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
  };
  for(const a of [alice,bob]){
    const p=defaultProfile(a,'车站来客');p.coins=10000000;p.scene='1';p.server=1;
    p.inventory.caps.push(['no7','银河七号',0,'Infinity']);p.outfit.hat='no7';
    run('INSERT INTO users VALUES(?,?)',a,JSON.stringify(p));
  }
  const env={db,one,run,transaction,requireProfile:who,persist,now:()=>time,isDeploymentDraining:()=>draining,
    resolveVisit:(guest,host,room)=>assert.deepEqual([guest,host,room],[bob,alice,LIFE_RULES.homeRooms[0]]),
    getLiveActor:(a,c)=>c.sessionId===ctx.sessionId?{scene:who(a).scene,server:who(a).server,account:a}:null};
  const wallet=createBoxCrystalStore(env);
  const make=()=>createLifeStore({...env,...wallet});
  const life=make(),mining=createMiningStore({...env,draw:max=>61%max});
  const view=(a=alice)=>life.getWishBox(a,ctx).wish;
  const send=(body,a=alice,session=ctx)=>life.wishBoxAction(a,body,session);
  const order=(action,extra={})=>({action,serial:view().serial,owner:alice,server:who().server,
    requestId:randomUUID(),confirmed:true,...extra});
  const open=(material='seed',kind='plain')=>{
    const {price,gift}=view().boxes[kind];
    return order('open',{kind,material,quantity:5,gift:gift?.id??null,price,currency:'crystals'});
  };
  const patch=f=>{const p=who();f(p);persist(p);};
  const stock=(n=5)=>{
    life.getFarm(alice,alice);
    run("UPDATE farms SET data=json_set(data,'$.seeds.22000023',?,'$.magicCrystals',13,'$.produce.22000023',9) WHERE account=?",n,alice);
  };
  function miningStep(finish=true){
    patch(p=>p.scene='peanutmine');
    const act=b=>mining.miningAction(alice,b);
    const {id:sessionId,probe}=act({action:'start'}).mining.active;
    const moved=act({action:'move',sessionId,x:probe.x,y:probe.y}).mining.active;
    time=moved.position.arrivalAt;
    const digId=act({action:'dig',sessionId,probeId:moved.probe.id}).mining.active.dig.id;
    const claim=()=>{time+=4500;return act({action:'finish',sessionId,digId});};
    if(finish){claim();assert.equal(claim().replayed,true);}
    patch(p=>p.scene='1');
    return {claim,cancel:()=>act({action:'stop',sessionId})};
  }
  return {env,db,one,run,who,view,send,make,order,open,patch,stock,miningStep,life,
    pause:v=>draining=v,exchange:quantity=>wallet.exchangeBoxCrystals(alice,{requestId:randomUUID(),quantity,coinsPerCrystal:1000})};
}

test('心愿盒 · 种子与成品分开，旧单换站核对，种子清零后仍可查到礼物',t=>{
  const f=setup(t);f.stock(4);
  assert.throws(()=>f.send(f.open()),{code:'WISH_MATERIAL'});
  assert.equal(f.view().serial,0);
  f.stock();const b=f.open(),r=f.send(b);
  assert.equal(r.wish.stock,0);assert.equal(r.wish.points,2);assert.equal(r.wish.balance,0);
  const farm=JSON.parse(f.one('SELECT data FROM farms WHERE account=?',alice).data);
  assert.equal(farm.seeds[pumpkin],0);assert.equal(farm.produce[pumpkin],9);assert.equal(farm.magicCrystals,13);
  assert.equal(r.receipt.gift.id,b.gift);assert.ok(f.who().inventory.furniture.some(x=>x[0]===b.gift));
  f.patch(p=>p.server=20);
  assert.deepEqual(f.send(b).receipt,r.receipt);
  const check={action:'check',requestId:b.requestId,owner:alice};
  assert.deepEqual(f.make().wishBoxAction(alice,check,ctx).receipt,r.receipt);
  assert.throws(()=>f.send({...b,material:'ore'}),{code:'WISH_CONFLICT'});
  assert.throws(()=>f.send(check,bob),{code:'WISH_OWNER'});
  assert.equal(f.send({...check,owner:bob},bob).found,false);
});

test('心愿盒 · 两条材料路线不混扣，报名当天先挖的、未挖完的和重复结算的排除',t=>{
  const f=setup(t);f.stock();
  f.miningStep();
  const early=f.miningStep(false);
  f.send(f.order('enroll'));early.claim();
  assert.equal(f.view().dig.quantity,0);
  for(let i=0;i<5;i++)f.miningStep();
  const unfinished=f.miningStep(false);
  assert.equal(f.view().dig.quantity,5);assert.equal(f.view().mined,0);
  const c=f.order('collect',f.view().dig);
  assert.throws(()=>f.send({...c,lastDig:randomUUID()}),{code:'WISH_DIG'});
  f.send(c);assert.equal(f.send(c).replayed,true);
  assert.equal(f.view().mined,5);assert.equal(f.view().dig.quantity,0);
  unfinished.claim();assert.equal(f.view().dig.quantity,1);
  const gems=f.who().inventory.gems;
  const r=f.send(f.open('ore'));
  assert.equal(r.wish.stock,5);assert.equal(r.wish.mined,0);
  assert.deepEqual(f.who().inventory.gems,gems);
  assert.throws(()=>f.send(f.open('ore')),{code:'WISH_MATERIAL'});
});

test('心愿盒 · 同一件水晶可以卖给七大大或参加活动，卖掉就不能再花，混合行保持原样',t=>{
  const f=setup(t);
  const rest=[['同号堆叠','12149',3,10],['任务存货','12149',5],['魔法水晶','60036',3]];
  f.patch(p=>{
    p.scene='volcano';
    p.inventory.gems=[['12149','同号宝石']];
    p.inventory.items=[['旧水晶',12149],...rest,...Array.from({length:4},()=>['水晶','12149',3])];
  });
  const oasis=createOasisStore(f.env);
  const sale={action:'sell',requestId:randomUUID(),items:[{id:'12149',count:1}]};
  const coins=f.who().coins;oasis.oasisAction(alice,sale,ctx);
  assert.equal(f.who().coins,coins+200);
  f.patch(p=>p.scene='1');assert.equal(f.view().mined,4);
  assert.throws(()=>f.send(f.open('ore')),{code:'WISH_MATERIAL'});
  f.patch(p=>p.inventory.items.push(['旧水晶',12149]));
  f.send(f.open('ore'));
  assert.deepEqual(f.who().inventory.items,rest);
  assert.deepEqual(f.who().inventory.gems,[['12149','同号宝石']]);
});

test('心愿盒 · 余额不足、虚假报价、换站、两张同进度单、暂停与查单',t=>{
  const f=setup(t);f.stock(15);f.exchange(78);
  const b=f.open('seed','magic');
  assert.equal(b.price,79);assert.equal(f.view().balance,78);
  assert.throws(()=>f.send(b),{code:'BOX_CRYSTAL_INSUFFICIENT'});
  assert.equal(f.view().stock,15);assert.equal(f.who().inventory.furniture.length,0);
  for(const patch of [{price:0},{price:78},{quantity:4},{currency:'coins'},{points:1000},{gift:[]},
      {server:'1'},{confirmed:false},{material:'22000023'},{kind:['magic']},{requestId:10}])
    assert.throws(()=>f.send({...b,...patch}),{code:'WISH_FORM'});
  f.exchange(80);
  assert.throws(()=>f.send(b,alice,{}),{code:'WISH_ROOM'});
  assert.throws(()=>f.send({...b,server:20}),{code:'WISH_CHANGED'});
  f.patch(p=>p.scene='farm');assert.throws(()=>f.send(b),{code:'WISH_ROOM'});
  f.patch(p=>p.scene='1');
  const success=f.send(b);assert.equal(success.wish.balance,79);
  assert.equal(success.wish.stock,10);assert.equal(success.wish.points,40);
  assert.equal(success.receipt.gift.id,'14358');assert.equal(success.receipt.payment.length,36);
  assert.throws(()=>f.send({...b,requestId:randomUUID()}),{code:'WISH_CHANGED'});
  assert.throws(()=>f.send({...b,kind:'plain',price:0}),{code:'WISH_CONFLICT'});
  f.pause(true);
  assert.equal(f.send(b).receipt.payment,success.receipt.payment);
  assert.equal(f.send({action:'check',requestId:b.requestId,owner:alice}).found,true);
  assert.equal(f.send({action:'check',requestId:randomUUID(),owner:alice}).found,false);
  assert.throws(()=>f.send(f.open()),{code:'WISH_PAUSED'});
  assert.equal(f.view().balance,79);
});

test('心愿盒 · 登记与支付故障回滚，跨站再查不会再收材料或再发家具',t=>{
  const f=setup(t);f.stock(5);f.exchange(79);
  const b=f.open('seed','magic'),before=f.view(),p=f.who();
  f.db.exec("CREATE TRIGGER late_failure BEFORE INSERT ON wish_box_events BEGIN SELECT RAISE(ABORT,'late failure'); END");
  assert.throws(()=>f.send(b),/late failure/);
  assert.deepEqual(f.view(),before);assert.deepEqual(f.who(),p);
  assert.equal(f.one('SELECT count(*) AS n FROM box_crystal_shop_receipts').n,0);
  f.db.exec('DROP TRIGGER late_failure');
  f.patch(p=>p.inventory.furniture=Array(LIFE_RULES.maxFurniture).fill(['14017','梦窝窝小床',0,'Infinity']));
  assert.throws(()=>f.send(b),{code:'WISH_FULL'});
  assert.equal(f.view().stock,5);assert.equal(f.view().balance,79);
  f.patch(p=>p.inventory.furniture=[]);const once=f.send(b);
  f.patch(p=>p.server=20);
  assert.deepEqual(f.make().wishBoxAction(alice,b,ctx).receipt,once.receipt);
  assert.equal(f.view().balance,0);assert.equal(f.view().stock,0);
  assert.equal(f.who().inventory.furniture.length,1);
});

test('心愿盒 · 25 只魔法盒达到一千，老沙发不重复发，水晶鞋浴缸可布置、访友、收回',t=>{
  const f=setup(t),id='local-wish-bath',sofa='30030001';
  f.stock(130);f.exchange(25*79);
  f.patch(p=>p.inventory.furniture.push([sofa,'南瓜车沙发',0,'Infinity']));
  const prize=gift=>f.order('super',{points:1000,gift});
  for(let i=0;i<24;i++)f.send(f.open('seed','magic'));
  assert.equal(f.view().points,960);assert.equal(f.view().stock,10);
  assert.throws(()=>f.send(prize(id)),{code:'WISH_POINTS'});
  f.send(f.open('seed','magic'));assert.equal(f.view().points,1000);
  assert.throws(()=>f.send(f.open()),{code:'WISH_READY'});
  assert.throws(()=>f.send(prize(sofa)),{code:'WISH_OWNED'});
  const b=prize(id),r=f.send(b);
  assert.equal(r.wish.points,0);assert.equal(r.wish.balance,0);assert.equal(r.wish.stock,5);
  assert.equal(f.send(b).replayed,true);assert.equal(f.view().opened,25);
  assert.equal(f.who().inventory.furniture.filter(i=>i[0]===sofa).length,1);
  assert.equal(f.who().inventory.furniture.filter(i=>i[0]===id).length,1);
  assert.throws(()=>f.send(f.open()),{code:'WISH_COMPLETE'});
  const room='mushroom1';f.patch(p=>{p.scene=room;p.visitOwner=alice;});
  assert.equal(placeableFurniture(id).name,'水晶鞋浴缸');
  const home=b=>f.life.homeAction(alice,b,ctx);
  const place={action:'place',itemId:id,room,x:420,y:440};
  const placementId=home(place).placement.id;
  assert.throws(()=>home(place),{code:'FURNITURE_UNAVAILABLE'});
  const visit=f.life.getHome(bob,alice).home;
  assert.ok(visit.placements.some(row=>row.itemId===id));
  assert.ok(!visit.inventory.some(row=>row.itemId===id));
  assert.equal(home({action:'store',placementId}).home.inventory.find(row=>row.itemId===id).available,1);
});

test('心愿盒 · 不升级也能攒够第一千点，再攒满一次可领另一件，前次回执不影响第二次',t=>{
  const f=setup(t),sofa='30030001',bath='local-wish-bath';
  const saved=f.who().coins;
  const gift=id=>f.order('super',{gift:id,points:1000});
  const before=f.who().inventory.furniture.length;
  for(let block=0;block<5;block++){
    f.stock(500);
    for(let i=0;i<100;i++){
      const r=f.send(f.open());
      assert.equal(r.wish.points,block*200+2*(i+1));
      assert.equal(r.wish.stock,495-5*i);
      assert.equal(r.receipt.price,0);
    }
  }
  assert.equal(f.who().coins,saved);
  assert.equal(f.view().balance,0);
  assert.equal(f.who().inventory.furniture.length,before+3);
  const first=gift(sofa),receipt=f.send(first).receipt;
  assert.equal(f.view().points,0);
  assert.equal(f.view().big[0].claimed,true);
  f.exchange(25*79);f.stock(130);
  // Two ordinary points carried into the second prize, even across a restart.
  f.send(f.open());
  for(let i=0;i<25;i++)f.send(f.open('seed','magic'));
  assert.equal(f.view().points,1002);
  assert.deepEqual(f.make().wishBoxAction(alice,first,ctx).receipt,receipt);
  assert.throws(()=>f.send(gift(sofa)),{code:'WISH_OWNED'});
  assert.equal(f.view().points,1002);
  const second=gift(bath);
  const r=f.make().wishBoxAction(alice,second,ctx);
  assert.equal(r.wish.points,2);
  assert.equal(r.wish.stock,0);
  assert.equal(r.wish.opened,526);
  assert.deepEqual(r.wish.awarded,[sofa,bath]);
  assert.equal(f.view().balance,0);
  assert.equal(f.who().inventory.furniture.length,before+6);
  assert.throws(()=>f.send(f.open()),{code:'WISH_COMPLETE'});
  assert.deepEqual(f.send(second).receipt,r.receipt);
});
