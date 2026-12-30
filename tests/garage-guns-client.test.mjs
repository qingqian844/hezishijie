import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {fromStorage,validReply} from '../public/legacy/canvas/garage-guns/orders.mjs';
import {sceneActivity} from './helpers/scene-activity.mjs';
import {createGarageHarness,settle} from './helpers/garage-client-harness.cjs';
import {GARAGE_SPRAY_PAINTS,ICE_CREAM_CARS} from '../server/garage-catalog.mjs';
import {SNOW_MODELS} from '../server/garage-snow.mjs';

function fixture(t){
 const x=sceneActivity(t),{store,db,actors}=x,p=x.player('试色车手','garage'),owner=p.account;
 function enter(server){
  p.visit('garage',server);actors.get(owner).owner=owner;
  store.savePosition(owner,{scene:'garage',server,visitOwner:owner});
 }
 enter(1);
 const send=body=>store.garageAction(owner,body,p.context);
 send({action:'claimStarter'});
 db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',81000) WHERE account=?").run(owner);
 store.exchangeBoxCrystals(owner,{quantity:78,coinsPerCrystal:1000,requestId:randomUUID()});
 const open=send({action:'gunOpen',owner,server:1});
 const buy={action:'gunBuy',owner,server:1,kind:'cocoa',currency:'crystals',price:39,confirmed:true,
   balance:78,walletRevision:open.boxCrystals.revision,requestId:randomUUID()};
 const paid=send(buy),car=paid.garage.cars[0];
 const use={action:'gunUse',owner,server:1,kind:'cocoa',confirmed:true,version:0,previousPaintId:'',
  number:1,instanceId:car.instanceId,carId:car.id,unitId:paid.gunReceipt.unitId,requestId:randomUUID()};
 return {owner,enter,send,open,buy,paid,use};
}

test('喷枪确认单 · 只接受本人、精确报价、实际库存和对应车辆，存储残单不能改成新订单',t=>{
 const {owner,buy,use}=fixture(t);
 for(const b of [buy,use]){
  const read=v=>fromStorage(JSON.stringify(v),owner);
  assert.deepEqual(read(b),b);
  assert.equal(fromStorage('{',owner),null);
  for(const extra of [{server:0},{owner:'其他人'},{confirmed:false},{requestId:1},{kind:'gold'},{newPaint:'cocoa'},
   {action:'gunClose'},...(b===buy?[{price:38},{balance:-1},{currency:'coins'},{kind:'wild'},{walletRevision:1.5}]:
     [{instanceId:''},{unitId:''},{number:0},{carId:'\t'},{previousPaintId:'cocoa'},{version:-1}])]){
   assert.equal(read({...b,...extra}),null);
  }
 }
});

test('喷枪回包 · 实际车库与盒晶回单，错站、伪色、错误车号和错误余额均不确认',t=>{
 const {owner,open,paid,buy,use,send,enter}=fixture(t);
 const valid=(result,pending,action=pending?.action||'gunOpen',server=1)=>validReply(result,{owner,server,action,pending});
 assert.ok(valid(open));assert.ok(valid(paid,buy));
 for(const change of [v=>v.guns.owner='123',v=>v.profile.server++,v=>v.garage.readOnly=true,
  v=>v.guns.rule.higher=99,v=>v.guns.paints.reverse(),v=>v.guns.paints.pop(),v=>v.guns.lastBuy.owner='123',
  v=>v.guns.inventory.push(v.guns.inventory[0]),v=>v.guns.inventory[0].quantity=-1,
  v=>v.guns.inventory=[],v=>v.guns.inventory[0].unitId=randomUUID(),v=>v.guns.lastBuy.requestId=randomUUID(),
  v=>v.gunReceipt.balanceAfter--,v=>v.gunReceipt.paymentId='bad',v=>v.boxCrystals.balance--,
  v=>v.garage.cars[0].image='other',v=>v.guns.cars=[0],v=>v.gunReceipt.kind='gray']){
  const value=structuredClone(paid);change(value);assert.equal(valid(value,buy),false);
 }
 const done=send(use);assert.ok(valid(done,use));
 for(const change of [v=>v.gunReceipt.unitId=randomUUID(),v=>v.gunReceipt.instanceId=randomUUID(),
  v=>v.gunReceipt.versionAfter++,v=>v.garage.cars[0].paintId='sun',v=>v.gunReceipt.paintId='berry',
  v=>v.guns.inventory=paid.guns.inventory,v=>v.gunReceipt.previousPaintId='gray',
  v=>v.guns.lastUse.carName='另一台车',v=>v.garage.cars[0].instanceId=randomUUID()]){
  const value=structuredClone(done);change(value);assert.equal(valid(value,use),false);
 }
 enter(9);
 const check=send({action:'gunCheck',server:9,owner,requestId:use.requestId});
 assert.ok(valid(check,use,'gunCheck',9));assert.ok(!valid(check,use,'gunCheck',1));
 assert.ok(!valid(check,buy,'gunCheck',9));
 const absent={...use,requestId:randomUUID()};
 const close=action=>send({action,server:9,owner,requestId:absent.requestId});
 assert.ok(valid(close('gunCheck'),absent,'gunCheck',9));
 assert.ok(valid(close('gunClose'),absent,'gunClose',9));
 assert.ok(valid(close('gunCheck'),absent,'gunCheck',9));
});

test('本机车身颜色 · 冰雪与冰淇淋各五辆，十色均能显示，轮胎、车窗、原有高光和鼻尖结构不动',async()=>{
 const {context:w}=createGarageHarness({profile:{account:'1111111',server:1},request:assert.fail});
 const read=path=>readFileSync(new URL('../public'+path,import.meta.url),'utf8');
 w.fetch=async src=>({ok:true,text:()=>read(src)});
 const models=[...ICE_CREAM_CARS,...SNOW_MODELS];
 assert.equal(models.length,10);
 for(const m of models){
  const source=read(m.image),shell=/<radialGradient id="(?:paint|gelato)"[^>]*>[\s\S]*?<\/radialGradient>/;
  const seen=new Set();
  for(const id of [...GARAGE_SPRAY_PAINTS.map(p=>p.id),'cocoa']){
   const img=w.document.createElement('img');img.src=m.image;img.dataset.paint=id;
   w.BoxGarageEntry.dressCar(img);await settle();
   assert.match(img.src,/^data:image\/svg\+xml,/);
   const changed=decodeURIComponent(img.src.split(',')[1]);
   assert.equal(changed.replace(shell,''),source.replace(shell,''));
   assert.ok(changed.match(shell)[0].includes(w.BoxGarageEntry.swatch(id)));
   seen.add(changed);
  }
  assert.equal(seen.size,10);
 }
});

test('重复购同色 · 保留先买的可用编号，新单和旧单都可核实，已喷后复查历史购买也不要求原枪在仓',t=>{
 const {owner,send,buy,paid,use}=fixture(t),entry=paid.guns.inventory[0];
 const another={...buy,balance:39,walletRevision:paid.boxCrystals.revision,requestId:randomUUID()};
 const next=send(another);
 assert.equal(next.guns.inventory[0].quantity,2);
 assert.equal(next.guns.inventory[0].unitId,entry.unitId);
 assert.notEqual(next.gunReceipt.unitId,entry.unitId);
 assert.ok(validReply(next,{owner,server:1,action:'gunBuy',pending:another}));
 const first=send(use);
 assert.ok(validReply(first,{owner,server:1,action:'gunUse',pending:use}));
 assert.equal(first.guns.inventory[0].unitId,next.gunReceipt.unitId);
 const checked=send({action:'gunCheck',owner,server:1,requestId:buy.requestId});
 assert.ok(validReply(checked,{owner,server:1,action:'gunCheck',pending:buy}));
 assert.ok(validReply(send(buy),{owner,server:1,action:'gunBuy',pending:buy}));
});
