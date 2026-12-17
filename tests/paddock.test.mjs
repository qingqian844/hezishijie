import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createMallFixture} from './helpers/mall-dom-fixture.mjs';
import {CATALOG} from '../server/catalog.mjs';
import {effectiveHat,poweredVehicle,transportRule,remainingPower,movementSpeed} from '../server/transport-rules.mjs';

const ids=['40030','40031','40032','40033'];
const names=['灵蛇之珠车','驶坨坨','鸵鸟车','蜗牛飞车'];
const hats=['S','SE','E','NE','N','NW','W','SW'];
const src=path=>readFileSync(new URL('../public/legacy/'+path,import.meta.url),'utf8');

async function game(t,balance=500000){
  const x=sceneActivity(t),req=await activityApi(t,x),a=x.player('小车学员','raceTrack');
  const basic=()=>{
    const round=x.store.startReward(a.account,'driving_license');x.tick(15000);
    x.store.claimReward(a.account,round.ticket,5);
  };
  const graduate=()=>{
    basic();
    ["FFFFRFFFFF","FFFFLFFFLFFRFFLBB","FFFBBRFFFBLFFFFRFFRFFLFFRBB"].forEach((path,i)=>x.store.drivingAction(a.account,{path,stage:i+1},a.context));
  };
  x.db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(balance,a.account);
  const quote=id=>({id,price:100000,account:a.account,server:1});
  const buy=(id,patch={})=>req(a,'driving/buy',{...quote(id),...patch});
  return {...x,req,a,basic,graduate,quote,buy};
}

test('赛车场 · 小车贴士展台四辆中级车不能挤掉录像商城车页、覆盖旧装扮，试转和看车不扣费',async t=>{
  const {req,a,store,basic,buy}=await game(t),before=a.profile();
  const data=await req(a,'driving/cars');
  assert.equal(data.status,200);
  assert.deepEqual(data.cars.map(c=>c.name),names);
  assert.deepEqual(data.cars.map(c=>c.id),ids);
  assert.ok(data.cars.every(c=>!c.owned&&c.price===100000&&c.speed===160));
  assert.ok(!data.driving.basic&&!data.driving.licensed);
  assert.equal((await buy(ids[0])).code,'ROAD_BASIC');
  assert.deepEqual(a.profile(),before);
  basic();
  assert.equal((await buy(ids[0])).code,'ROAD_LICENSE');
  const mall=CATALOG.filter(c=>c.type===2);
  assert.equal(mall.length,12);
  for(const row of mall)assert.ok(!transportRule(row.id).middle);
  for(const id of ids){
    assert.equal(transportRule(id).middle,true);
    assert.throws(()=>store.purchase(a.account,id),{code:'ITEM_NOT_FOUND'});
  }
  assert.equal(transportRule('shituotuo'),null);
  assert.equal(a.profile().coins,before.coins);
});

test('赛车场 · 两次确认同款只扣一笔，按原车速上车、不露盒子，电量接原充电机',async t=>{
  const {a,store,req,graduate,buy,db}=await game(t);
  graduate();
  for(const [i,id] of ids.entries()){
    const both=await Promise.all([buy(id),buy(id)]);
    assert.deepEqual(both.map(r=>r.status),[200,200]);
    assert.equal(both.filter(r=>r.replayed).length,1);
    assert.equal(both.reduce((sum,r)=>sum+r.receipt.cost,0),100000);
    const owned=a.profile();
    assert.equal(owned.coins,500000-(i+1)*100000);
    assert.equal(owned.inventory.transports.length,i+1);
    assert.equal(owned.outfit.hat,'default');
    assert.ok((await req(a,'driving/cars')).cars[i].owned);
    const row=owned.inventory.transports.at(-1);
    assert.deepEqual(row.slice(0,4),[id,names[i],0,'Infinity']);assert.equal(remainingPower(row),36000000);
    store.updateProfile(a.account,{outfit:{hat:id}});
    const p=a.profile();
    assert.equal(effectiveHat(p),id);assert.equal(poweredVehicle(p),id);assert.equal(movementSpeed(p),160);
    assert.equal(store.getCharge(a.account,a.context).charge.cars[i].energy,300);
    assert.equal(store.getCharge(a.account,a.context).charge.cars[i].riding,true);
    p.inventory.items=p.inventory.items.filter(row=>row[1]!=='12072');
    assert.equal(effectiveHat(p),'default');assert.equal(poweredVehicle(p),'');assert.equal(movementSpeed(p),100);
    store.updateProfile(a.account,{outfit:{hat:'default'}});
  }
  const p=a.profile();
  p.inventory.items.push(['充电卡','12053',3]);
  p.inventory.transports[0].push('car-power-v1:0');
  db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
  assert.throws(()=>store.updateProfile(a.account,{outfit:{hat:ids[0]}}),{code:'CAR_BATTERY_EMPTY'});
  a.visit('volcano');
  const charge=store.getCharge(a.account,a.context).charge;
  const charged=store.chargeAction(a.account,{action:'charge',carId:ids[0],energy:0,requestId:randomUUID(),day:charge.day},a.context);
  assert.equal(charged.charge.cars[0].energy,300);
  assert.equal(charged.charge.cards,0);
  store.updateProfile(a.account,{outfit:{hat:ids[0]}});
  assert.equal(a.profile().movementSpeed,160);
});

test('赛车场 · 买车核对两证、面价、身份、会话、背包和余额，证件与车不流转，旧装扮不改名',async t=>{
  const {a,buy,store,db,graduate,req,quote}=await game(t,99999);
  graduate();
  const p=a.profile(),id=ids[1];
  assert.equal((await req(a,'driving/cars?target=other')).status,400);
  assert.equal((await req(null,'driving/buy',quote(id))).status,401);
  assert.equal((await buy(id)).code,'INSUFFICIENT_FUNDS');
  for(const patch of [{id:'40003'},{id:'40034'},{id:'shituotuo'},{id:40031},{price:'100000'},{coins:0},{price:100},{car:'40031'},
    {account:'7539011'},{server:2}]){
    assert.notEqual((await buy(id,patch)).status,200);
  }
  assert.deepEqual(a.profile(),p);
  const write=()=>db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
  p.coins=110000;p.inventory.caps.push(['shituotuo','旧装扮',0,'Infinity']);write();
  p.inventory.transports.push(['40032','鸵鸟车',0,'Infinity']);p.inventory.items=p.inventory.items.filter(r=>r[1]!=='12072');write();
  assert.throws(()=>store.updateProfile(a.account,{outfit:{hat:'40032'}}),{code:'ROAD_LICENSE'});
  p.inventory.items.push(['中级驾照','12072']);write();
  assert.equal((await buy(id)).status,200);
  assert.equal(a.profile().inventory.caps.at(-1)[0],'shituotuo');
  a.visit('shichang01');
  assert.equal((await buy(id)).code,'ROAD_ROOM');
  assert.equal((await req(a,'driving/cars')).code,'ROAD_ROOM');
  const market=()=>store.getFlea(a.account,1).flea;
  const protectedIds=['12072','12054','drivingLicense','40031','40032'];
  assert.ok(!market().sellable.some(row=>protectedIds.includes(row.itemId)));
  const act=fields=>store.fleaAction(a.account,{zone:1,requestId:randomUUID(),expectedVersion:market().version,...fields});
  const stall=act({action:'rent',slot:2}).stall;
  for(const itemId of protectedIds)assert.throws(()=>act({action:'list',stallId:stall.stallId,itemId,
    category:ids.includes(itemId)?'transports':'items',quantity:1,unitPrice:5}),{code:'FLEA_ITEM_UNAVAILABLE'});
});

test('赛车场 · 中级车共 32 个方向，车头与动作一致，不覆盖老包身份或步行动作',async()=>{
  const {document,context}=await createMallFixture(),inv=context.BoxInventory;
  assert.equal(inv.describeHat('shituotuo',2).attachmentRole,'costume');
  assert.match(src('local-scenes.js'),/"id":"paddock","type":0,"label":"小车贴士"/);
  for(const id of ids){
    const layer=document.createElement('div'),body={style:{}},foot={style:{}},top={style:{}};
    layer.removeAttribute=name=>{if(name==='style')layer.style={};};
    const sprite={dataset:{},querySelector:key=>({'.wearBox':layer,'.box':body,'.foot':foot,'.moveTop':top}[key])};
    const variants=new Set();
    for(const [dir,name] of hats.entries()){
      const cfg=inv.applyHat(sprite,id,dir);
      assert.equal(cfg.vehicleDirection,name);
      assert.equal(sprite.dataset.locomotion,'ride');assert.equal(sprite.dataset.riderHidden,'true');
      assert.equal(body.style.visibility,'hidden');assert.equal(foot.style.display,'none');
      assert.equal(cfg.hideRider,true);assert.equal(cfg.showBody,false);assert.equal(cfg.showFoot,false);
      assert.ok(Math.abs(cfg.top+cfg.height-65)<0.1);
      assert.ok(Math.abs(cfg.left+cfg.width/2-26)<0.1);
      if(cfg.frame){
        assert.equal(cfg.frame.x,Math.min(dir,8-dir)*cfg.frame.width);
        assert.equal(cfg.mirror,dir>4);
        assert.match(src(cfg.src),/viewBox="0 0 800 144"/);
      }else if(dir!==4){
        assert.match(cfg.src,/custom\/shituotuo\//);
        assert.equal(cfg.mirror,dir>0&&dir<4);
      }else assert.match(cfg.src,/40031-n.svg$/);
      variants.add([cfg.src,cfg.frame?.x,cfg.mirror].join(':'));
    }
    assert.equal(variants.size,8);
    inv.applyHat(sprite,'default',0);
    assert.notEqual(body.style.visibility,'hidden');assert.notEqual(foot.style.display,'none');
  }
});

import {mount} from '../public/legacy/canvas/driving_license/paddock.js';

async function view({coins=200000,basic=true,licensed=true}={}){
  const els={},events={},messages=[],requests=[],pending=[],adopted=[];
  const account='7560001',server=1;
  const player={account,server,coins,scene:'raceTrack',revision:1,inventory:{transports:[]}};
  class Node{
    constructor(){this.style={};this.children=[];this.hidden=false;}
    setAttribute(k,v){this[k]=v;}
    focus(){}
    append(...items){this.children.push(...items);}
    click(){if(!this.disabled&&!this.hidden)return this.onclick();}
  }
  const $=id=>els[id]??=new Node();
  const parent={BoxScenes:{current:'raceTrack'},BoxInventory:{
    describeHat:(id,dir)=>({src:'assets/'+id,width:100,height:90,attachmentRole:'vehicle',vehicleDirection:hats[dir]})},
    BoxAPI:{getProfile:()=>player,adopt:p=>{adopted.push(p);Object.assign(player,p);}},
    addEventListener:(key,fn)=>events[key]=fn,removeEventListener:key=>delete events[key],
    postMessage:msg=>messages.push(msg)};
  const root={parent,location:{origin:'http://local'},document:{getElementById:$,createElement:()=>new Node()},
    addEventListener:parent.addEventListener,removeEventListener:parent.removeEventListener,
    BoxAPI:{request:(url,opts)=>new Promise((resolve,reject)=>{requests.push({url,...opts});pending.push({resolve,reject});})}};
  const data=id=>({
    cars:ids.map((no,i)=>({id:no,name:names[i],price:100000,speed:160,owned:id===no})),
    profile:{account,server,coins:id?coins-100000:coins,scene:'raceTrack',revision:id?2:1,inventory:{transports:id?[[id,names[ids.indexOf(id)]]]:[]}},
    driving:{basic,licensed},replayed:false,receipt:id?{id,cost:100000,changed:true}:null
  });
  const start=mount(root);pending.shift().resolve(data());await start;
  return {$,events,player,requests,pending,messages,adopted,data};
}

test('小车贴士 · 选车、查价、取消和打开旧驾照考试都不扣费，车库直达准确的车型',async()=>{
  for(const basic of [true,false]){
    const x=await view({licensed:false,basic});
    assert.equal(x.$('action').disabled,true);
    x.$('exam').click();assert.equal(x.messages[0].destination,basic?'middleDriving':'drivingTest');
    assert.equal(x.requests.length,1);
  }
  const x=await view(),{$}=x;
  $('cars').children[3].click();
  for(let n=0;n<8;n++)$('next').click();
  assert.match($('face').textContent,/右前/);
  $('action').click();assert.match($('message').textContent,/100000/);
  $('cancel').click();assert.equal(x.requests.length,1);
  $('cars').children[2].click();$('action').click();
  const done=$('confirm').click();$('confirm').click();$('cars').children[1].click();
  assert.equal(x.requests.length,2);
  assert.deepEqual(x.requests[1].body,{id:'40032',price:100000,account:'7560001',server:1});
  x.pending.shift().resolve(x.data('40032'));await done;
  assert.equal(x.adopted.length,1);
  x.events['box:profile']({type:'box:profile'});
  assert.match($('status').textContent,/鸵鸟车已入库/);
  $('action').click();assert.equal(x.messages[0].destination,'garageBook');
  assert.equal(x.messages[0].carId,'40032');
  const y=await view({coins:800});y.$('action').click();
  assert.match(y.$('title').textContent,/99200/);assert.equal(y.requests.length,1);
});
test('小车贴士 · 超时只发查询，收据不符或换房不覆盖新档',async()=>{
  for(const kind of ['room','lost','wrong']){
    const x=await view(),{$}=x;
    $('action').click();const done=$('confirm').click();
    if(kind==='room'){
      x.player.scene='2';x.events['box:scenechanged']({type:'box:scenechanged'});
      x.pending.shift().resolve(x.data('40030'));await done;
      assert.ok(x.requests[1].signal.aborted);
    }else{
      const pending=x.pending.shift();
      if(kind==='lost')pending.reject(Error('网络断开'));else pending.resolve(x.data('40031'));
      await done;
      assert.match($('title').textContent,/核对车库/);
      const sync=$('confirm').click();
      assert.equal(x.requests[2].method,'GET');assert.equal(x.requests[2].body,undefined);
      x.pending.shift().resolve(x.data());await sync;
    }
    assert.equal(x.adopted.length,0);
  }
});

test('赛车场 · 旧摊位寄存的驾驶证不能换主人，卖家仍可原样收回',async t=>{
  const {store,a,player,db,basic}=await game(t);
  basic();a.visit('shichang01');
  const b=player('小摊顾客','shichang01');
  function act(user,fields){
    const {version:expectedVersion}=store.getFlea(user.account,1).flea;
    return store.fleaAction(user.account,{zone:1,requestId:randomUUID(),expectedVersion,...fields});
  }
  const {stallId}=act(a,{action:'rent',slot:3}).stall;
  const p=a.profile(),items=p.inventory.items;
  const escrow=items.splice(items.findIndex(row=>row[1]==='drivingLicense'),1);
  assert.equal(escrow[0][1],'drivingLicense');
  const listingId=randomUUID();
  db.prepare("UPDATE users SET profile=? WHERE account=?").run(JSON.stringify(p),a.account);
  db.prepare("INSERT INTO flea_listings VALUES(?,?,'items','drivingLicense',?,NULL,1,1,50,1,'active',?,?)")
    .run(listingId,stallId,escrow[0][0],JSON.stringify({escrow}),Date.now());
  const {openReceipt}=act(b,{action:'openShelf',stallId});
  const before=b.profile(),coins=a.profile().coins;
  assert.throws(()=>act(b,{action:'buy',stallId,listingId,quantity:1,quotedUnitPrice:50,
    expectedListingVersion:1,openReceiptId:openReceipt.receiptId}),{code:'FLEA_ITEM_UNAVAILABLE'});
  assert.deepEqual(before,b.profile());
  assert.equal(act(a,{action:'removeListing',stallId,listingId}).returned.quantity,1);
  assert.deepEqual(a.profile().inventory.items.filter(row=>row[1]==='drivingLicense'),escrow);
  assert.equal(a.profile().coins,coins);
});

test('小车贴士 · 初考地点与好友充电和实际获取路径一致',()=>{
  const quiz=src('canvas/driving_license/main.js');
  assert.match(quiz,/购买汽车的地点是",a:\["BOX乐园的赛车场","盒子商城","A和B都对"\],r:2/);
  assert.match(quiz,/好友帮你充电一次能收到几张充电卡/);
  assert.doesNotMatch(quiz,/每邀请一位好友|减遠/);
});
