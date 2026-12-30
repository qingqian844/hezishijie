import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {create} from '../public/legacy/local-garage-transport.js';

const actor='7123456',carId='41000055',vehicleId='40030';
const asset=file=>readFileSync(new URL('../public/legacy/'+file,import.meta.url),'utf8');
const model={id:vehicleId,resource:'snakeCar',name:'玲珑蛇',vehicle:'灵蛇之珠车',level:2,price:1};
const offer={id:carId,name:model.name,series:'生肖系列',price:1,level:2,image:'/legacy/UI/garage/transport/41000055-v1.svg'};
const names=['流星','天使翅膀','爱心','小水滴','蝴蝶结','粉色星星','蓝纹气球','皇冠'];
const crown='42000031';
const copy=x=>structuredClone(x);
function state({owner=false,bought=false,charm=true,used=false,server=1}={}){
 const ride=[vehicleId,model.vehicle,0,'Infinity'];
 const user={account:actor,scene:'garage',server,inventory:{items:[[0,'drivingLicense'],[0,'12072']],transports:owner?[ride]:[]}};
 const car={id:carId,instanceId:'car-01',charmId:used?crown:''};
 const g={readOnly:false,owner:{account:actor},level:2,energy:5000,wrenches:30,
  cars:bought?[car]:[],charmCase:{owned:charm?[crown]:[]},retirement:{spent:[]}};
 const charms=names.map((name,i)=>({name,id:String(42000024+i),owned:charm&&i===7,idle:charm&&!used&&i===7}));
 const recipe={carId,vehicleId,name:model.vehicle,level:2,instanceId:bought?car.instanceId:null,owned:owner,retired:false,
  energy:500,wrenches:30,charms,last:null,ticket:'a'.repeat(32)};
 const transport={account:actor,server,basic:true,middle:true,bagFull:false,pkBusy:false,recipes:[recipe]};
 const workshop={account:actor,version:2,marketOpenReceiptId:'open-001',researchQueue:[],marketPurchases:[],transport};
 return {account:actor,server,user,garage:g,workshop,catalog:{rules:{maxCars:5}},ready:true};
}
class El{
 constructor(tag,cls='',value=''){
  this.tag=tag;this.cls=cls;this.value=value;this.kids=[];this.attrs={};
 }
 append(...items){this.kids.push(...items);}
 setAttribute(name,value){this.attrs[name]=value;}
 all(){return [this,...this.kids.flatMap(k=>k.all())];}
}
function fixture(s=state(),shop=false,storage=new Map()){
 const calls=[],notices=[],admissions=[],panel=new El('section');
 let live=true,releases=0;
 const root={
  BoxCrystals:{state:{canTrade:true,scope:{account:s.account,server:s.server,scene:'garage'},boxCrystals:{balance:3,revision:1}},
   capture(){return this.state.scope;},uuid:randomUUID,reserveOperation(){return ()=>{releases++;};}},
  sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  BoxCompanions:{openGarage:id=>admissions.push(id)},BoxGarageGrowth:{openGarageFriends:()=>admissions.push('friends')}
 };
 const node=(...args)=>new El(...args);
 const render=()=>{panel.kids=[];desk.draw(panel);};
 const ctx={root,node,live:()=>live,read:()=>s,redraw:render,repaint:render,requestId:randomUUID,
  image:(src,cls,alt)=>Object.assign(node('img',cls,alt),{src}),
  button:(cls,text,fn,disabled)=>Object.assign(node('button',cls,text),{fn,disabled}),
  vehicleShelf:()=>[offer],transportSpec:id=>id===carId?model:null,
  act:(action,fields,version)=>calls.push({action,...fields,...(version!=null&&{expectedVersion:version})}),
  notify:text=>{notices.push(text);render();},shop(){},close(){live=false;},refresh(){}
 };
 const desk=create(ctx,carId,shop);render();
 const buttons=()=>panel.all().filter(el=>el.tag==='button');
 const find=key=>buttons().find(el=>el.value===key||el.attrs['aria-label']===key);
 const press=key=>{const el=find(key);assert.ok(el&&!el.disabled,'不能操作 '+key);return el.fn();};
 return {s,desk,find,press,root,calls,storage,admissions,notices,render,last:()=>calls.at(-1),
  releases:()=>releases,text:()=>panel.all().map(el=>el.value).join(' '),close:ctx.close};
}

function made(body,server=1){
 const s=state({owner:true,bought:true,server});
 const receipt={action:'makeTransport',account:actor,server:body.server,requestId:body.requestId,receiptId:randomUUID(),
  version:3,carId,instanceId:body.instanceId,vehicleId,name:model.vehicle,charmId:crown,charmName:'皇冠',
  energy:500,wrenches:30,energyBefore:5000,energyAfter:4500,wrenchesBefore:30,wrenchesAfter:0,createdAt:123};
 s.workshop.version=3;s.workshop.transport.recipes[0].last=copy(receipt);
 s.garage.energy=4500;s.garage.wrenches=0;
 return {...s,profile:s.user,serverTime:123,transportReceipt:receipt};
}
test('玲珑蛇 · 车车商城入口兼容研发队列、普通赛车和背包，赛车示意与交通工具图集分开',()=>{
 const source=asset('local-garage-workshop.js'),growth=asset('local-garage-growth.js');
 assert.match(source,/import\('\.\/local-garage-transport\.js\?v=video-\d+'\)/);
 for(const name of ['openResearch','tickQueue','openMarket','交通工具','冰淇淋车','飞天小猪车'])assert.ok(source.includes(name));
 assert.match(growth,/if\(neededForTransport\(row\)\)return/);assert.match(growth,/openGarageFriends,openCarDetails/);
 assert.ok(asset('UI/garage/transport/41000055-v1.svg').includes('本机赛车示意'));
 assert.ok(asset('canvas/driving_license/40030.svg').includes('id="view-1"'));
 assert.doesNotMatch(asset('local-garage-transport.js'),/innerHTML|insertAdjacentHTML|localStorage|https?:\/\//);
});
test('玲珑蛇 · 确认前列明车饰、驾照和本机材料，取消不扣盒晶，确认时锁定本人原站的盒晶余额',async()=>{
 const e=fixture(state(),true);
 for(const t of ['初级驾驶证','中级驾照','500 能量','30 把扳手','挑战车饰'])assert.ok(e.text().includes(t));
 e.press('购买玲珑蛇');e.press('取消');assert.equal(e.calls.length,0);
 e.press('购买玲珑蛇');await e.press('确认购买');
 const body=e.last();
 assert.deepEqual(body,{action:'buyShowcase',owner:actor,server:1,expectedVersion:2,requestId:body.requestId,
  confirmed:true,currency:'crystals',price:1,walletRevision:1,offerId:carId,marketReceiptId:'open-001'});
 assert.equal(e.releases(),1);assert.equal(e.calls.length,1);assert.ok(e.find('核对原单'));
 const bad=fixture(state(),true);bad.press('购买玲珑蛇');
 bad.root.BoxCrystals.state.boxCrystals.revision++;await bad.press('确认购买');
 assert.equal(bad.calls.length,0);assert.match(bad.notices[0],/重新核对/);
});
test('玲珑蛇 · 旧车主能单买赛车，无制造按钮和虚构收据，上车仍须从背包操作',()=>{
 const e=fixture(state({owner:true}));
 assert.ok(!e.find('制造')&&!e.find('制造记录'));e.press('去车车商城');assert.match(e.text(),/已拥有灵蛇之珠车/);
 e.press('购买玲珑蛇');assert.match(e.text(),/只购买一辆赛车/);e.press('取消');e.press('查看配方');
 e.press('背包查看');assert.deepEqual(e.admissions,[vehicleId]);assert.deepEqual(e.calls,[]);
});
test('玲珑蛇 · 主动挑战好友，未获得、正在佩戴和商城梦想翅膀都不能抵作闲置挑战车饰',()=>{
 for(const cfg of [{charm:false},{used:true}]){
  const s=state({bought:true,...cfg});s.garage.charmCase.owned.push('42000032');
  const e=fixture(s);assert.ok(e.find('制造').disabled);assert.ok(!e.find('皇冠 · 可选'));
  assert.ok(!e.text().includes('梦想翅膀'));e.press('挑战好友');assert.deepEqual(e.admissions,['friends']);
 }
});
test('玲珑蛇 · 制造单精确绑定原车、凭据和材料，车库忙碌或确认前票据变化时不发单',async()=>{
 const e=fixture(state({bought:true}));e.press('皇冠 · 可选');e.press('制造');e.press('取消');assert.equal(e.calls.length,0);
 e.press('制造');await e.press('确认制造');
 const b=e.last();
 assert.deepEqual(b,{action:'makeTransport',owner:actor,server:1,expectedVersion:2,confirmed:true,requestId:b.requestId,
  carId,instanceId:'car-01',vehicleId,charmId:crown,energy:500,wrenches:30,ticket:'a'.repeat(32)});
 assert.ok(![...e.storage.values()][0].includes('ticket'));assert.equal(e.desk.verify(made(b),b),true);
 const f=fixture(state({bought:true}));f.press('皇冠 · 可选');f.press('制造');
 f.s.workshop.transport.recipes[0].ticket='b'.repeat(32);await f.press('确认制造');assert.equal(f.calls.length,0);
 for(const block of [s=>s.workshop.transport.pkBusy=true,s=>s.workshop.researchQueue=[{}],s=>s.garage.energy=499,
   s=>s.garage.wrenches=29,s=>s.workshop.transport.bagFull=true]){
  const s=state({bought:true});block(s);const w=fixture(s);w.press('皇冠 · 可选');assert.ok(w.find('制造').disabled);
 }
});

test('玲珑蛇 · 丢失回执只核原单，跨站保留成交站和当时材料，拒绝错误车饰、账户或扣款',async()=>{
 const a=fixture(state({bought:true}));a.press('皇冠 · 可选');a.press('制造');await a.press('确认制造');
 const original=a.last();a.close();
 const s=made(original,20);s.replayed=true;s.garage.energy=5005;
 const b=fixture(s,false,a.storage);await b.press('核对原单');
 const body=b.last();
 assert.deepEqual(body,{action:'checkTransport',owner:actor,server:20,requestId:original.requestId});
 assert.equal(b.desk.verify(s,body),true);
 for(const change of [x=>x.transportReceipt.server=20,x=>x.transportReceipt.charmId='42000032',
   x=>x.transportReceipt.wrenchesAfter=10,x=>x.transportReceipt.account='7654321',
   x=>x.profile.server=1,x=>x.workshop.transport.recipes[0].last=null,x=>x.replayed=false]){
  const invalid=copy(s);change(invalid);assert.equal(b.desk.verify(invalid,body),false);
 }
 b.desk.accept(s);b.render();assert.equal(b.storage.size,0);assert.equal(b.calls.length,1);
 assert.match(b.text(),/原单第 1 站/);assert.match(b.text(),/当前第 20 站/);assert.match(b.text(),/能量 5005/);
});
test('玲珑蛇 · 核对空回执不会重发，退出柜台后不接收迟到的结果',async()=>{
 const a=fixture(state({bought:true}));a.press('皇冠 · 可选');a.press('制造');await a.press('确认制造');
 const order=a.last();a.close();assert.ok(!a.desk.verify(made(order),order));
 const b=fixture(a.s,false,a.storage);await b.press('核对原单');
 const missing={...a.s,profile:a.s.user,purchase:null,transportReceipt:null,replayed:true};
 assert.ok(b.desk.verify(missing,b.last()));b.desk.accept(missing);
 assert.equal(b.storage.size,0);assert.equal(b.calls.length,1);assert.match(b.notices[0],/未成交/);
});
