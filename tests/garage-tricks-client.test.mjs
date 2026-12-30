import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {create} from '../public/legacy/local-garage-transport.js';

const actor='7123456',carId='41000056',vehicleId='40031';
const asset=file=>readFileSync(new URL('../public/legacy/'+file,import.meta.url),'utf8');
const model={id:vehicleId,resource:'trickCar56',energy:true,name:'很像驶',vehicle:'驶坨坨',level:2,price:1000};
const offer={id:carId,name:model.name,series:'搞怪系列',price:1000,level:2,image:'/legacy/UI/garage/transport/41000056-v1.svg'};
const others=['真像驶','就是驶','一坨驶','驶坨坨'].map((name,i)=>({...offer,id:String(41000057+i),name,price:1,image:'/legacy/UI/garage/transport/'+(41000057+i)+'-v1.svg'}));
const crown='42000031';
const copy=x=>structuredClone(x);
function state({owner=false,bought=false,charm=true,used=false,server=1}={}){
 const ride=[vehicleId,model.vehicle,0,'Infinity'];
 const user={account:actor,scene:'garage',server,inventory:{items:[[0,'drivingLicense'],[0,'12072']],transports:owner?[ride]:[]}};
 const car={id:carId,instanceId:'car-01',charmId:used?crown:''};
 const g={readOnly:false,owner:{account:actor},level:2,energy:5000,wrenches:30,
  cars:bought?[car]:[],charmCase:{owned:charm?[crown]:[]},retirement:{spent:[]}};
 const charms=[{name:'皇冠',id:crown,owned:charm,idle:charm&&!used}];
 const recipe={carId,vehicleId,name:model.vehicle,level:2,instanceId:bought?car.instanceId:null,owned:owner,retired:false,
  energy:500,wrenches:30,charms,last:null,ticket:'a'.repeat(32)};
 const transport={account:actor,server,basic:true,middle:true,bagFull:false,pkBusy:false,recipes:[recipe]};
 transport.models=[offer,...others].map(o=>({carId:o.id,level:2,instanceId:o.id===carId?recipe.instanceId:null,retired:false}));
 const workshop={account:actor,version:2,marketOpenReceiptId:'open-001',researchQueue:[],marketPurchases:[],transport};
 return {account:actor,server,user,garage:g,workshop,catalog:{rules:{maxCars:10},showcase:[copy(offer),...copy(others)]},ready:true};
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
  vehicleShelf:()=>s.catalog.showcase,transportSpec:id=>id===carId?model:
   others.some(row=>row.id===id)?{id:null,price:1,level:2,resource:'trickCar'+id.slice(-2)}:null,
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

test('搞怪系列 · 五辆可独立切换，赛车示意与交接包交通工具分开，仅很像驶能打开皇冠配方',()=>{
 const f=fixture(state(),true),bodies=new Set();
 for(const row of [offer,...others]){
  f.press('选择'+row.name);assert.ok(f.text().includes(row.name+' · 赛车'));
  assert.equal(!!f.find('查看配方'),row.id===carId);
  const svg=asset(row.image.slice('/legacy/'.length));
  assert.match(svg,/本机赛车示意/);assert.match(svg,/radialGradient id="shell"/);
  assert.doesNotMatch(svg,/href="(?!#)/);
  bodies.add(svg.match(/d="(M[^"]+)" fill="url\(#shell\)"/)[1]);
 }
 assert.equal(bodies.size,5);assert.match(f.text(),/同名的赛车、交通工具和旧装扮各自独立/);
 f.press('选择很像驶');f.press('查看配方');assert.match(f.text(),/指定车饰/);assert.deepEqual(f.calls,[]);
});
test('很像驶 · 能量和盒晶分开，预览不扣款，车展报价变化、能量变动都须再确认',async()=>{
 const f=fixture(state(),true);f.root.BoxCrystals=null;
 f.press('购买很像驶');f.press('取消');assert.equal(f.calls.length,0);
 f.press('购买很像驶');await f.press('确认购买');
 const b=f.last();
 assert.deepEqual(b,{action:'buyShowcase',owner:actor,server:1,expectedVersion:2,requestId:b.requestId,confirmed:true,
  currency:'energy',price:1000,expectedEnergy:5000,marketReceiptId:'open-001',offerId:carId});
 assert.equal(f.releases(),0);
 for(const update of [s=>s.garage.energy--,s=>s.catalog.showcase[0].price=1000,s=>s.workshop.version++]){
  const s=state();s.catalog.showcase[0].listPrice=1000;s.catalog.showcase[0].price=800;
  const q=fixture(s,true);q.press('购买很像驶');assert.match(q.text(),/5000 → 4200/);
  update(s);await q.press('确认购买');assert.equal(q.calls.length,0);assert.match(q.notices[0],/重新核对/);
 }
 const poor=state();poor.garage.energy=999;assert.ok(fixture(poor,true).find('购买很像驶').disabled);
});

test('搞怪系列 · 四款盒晶赛车都不能制造，独立确认和取消，只传相应的盒晶版本',async()=>{
 for(const row of others){
  const f=fixture(state(),true);f.press('选择'+row.name);f.press('购买'+row.name);
  assert.match(f.text(),/只购买赛车/);f.press('取消');assert.equal(f.calls.length,0);
  f.press('购买'+row.name);await f.press('确认购买');
  const b=f.last();
  assert.deepEqual(b,{action:'buyShowcase',owner:actor,server:1,expectedVersion:2,requestId:b.requestId,confirmed:true,
   currency:'crystals',price:1,walletRevision:1,marketReceiptId:'open-001',offerId:row.id});
  assert.equal(f.releases(),1);
  f.close();const r=fixture(state({server:20}),false,f.storage);await r.press('核对原单');
  assert.equal(r.last().server,20);assert.equal(r.last().requestId,b.requestId);
  r.desk.accept({purchase:null,transportReceipt:null});r.render();
  assert.equal(r.calls.length,1);assert.ok(r.find('购买'+row.name));assert.ok(!r.find('查看配方'));
 }
});
test('很像驶 · 换站只核原单，能量按成交时报价显示，不能混入错误车、旧账号或错误扣款',async()=>{
 const s=state();s.catalog.showcase[0].price=800;s.catalog.showcase[0].listPrice=1000;
 const f=fixture(s,true);f.press('购买很像驶');await f.press('确认购买');
 const body=f.last();f.close();
 const current=state({bought:true,server:20}),r=fixture(current,true,f.storage);await r.press('核对原单');
 const q=r.last();assert.equal(q.requestId,body.requestId);assert.equal(q.server,20);
 const a={receiptId:randomUUID(),requestId:body.requestId,account:actor,server:1,createdAt:123,offerId:carId,
  marketReceiptId:body.marketReceiptId,resource:model.resource,currency:'energy',totalPrice:800,quantity:1,
  energyBefore:5000,energyAfter:4200,instanceId:'car-01'};
 current.workshop.marketPurchases.push(copy(a));
 const result={...current,serverTime:555,profile:current.user,purchase:a,replayed:true};
 assert.ok(r.desk.verify(result,q));
 for(const update of [x=>x.purchase.energyAfter=4000,x=>x.purchase.currency='crystals',x=>x.purchase.account='7654321',
   x=>x.purchase.instanceId='car-02',x=>x.purchase.server=20,x=>x.purchase.offerId='41000060',
   x=>x.workshop.marketPurchases[0].energyBefore=5020,x=>x.workshop.transport.models[0].instanceId=null]){
  const bad=copy(result);update(bad);assert.equal(r.desk.verify(bad,q),false);
 }
 r.desk.accept(result);r.render();assert.match(r.text(),/5000 → 4200/);assert.match(r.text(),/能量余额 5000/);
});

test('皇冠 · 缺皇冠、佩戴中、其他车饰和普通赛车都不能制造。退役、旧车主不重复发车',()=>{
 for(const cfg of [{bought:true,charm:false},{bought:true,used:true},{bought:false}]){
  const s=state(cfg);s.garage.charmCase.owned.push('42000024');
  s.garage.cars.push({id:'41000060',instanceId:'car-60'});s.workshop.transport.models.at(-1).instanceId='car-60';
  const f=fixture(s);assert.ok(f.find('制造').disabled);assert.ok(!f.find('流星 · 可选'));
  f.press('挑战好友');assert.deepEqual(f.admissions,['friends']);
 }
 const owned=fixture(state({owner:true}));assert.ok(!owned.find('制造')&&!owned.find('制造记录'));
 owned.press('去车车商城');owned.press('购买很像驶');assert.match(owned.text(),/只购买一辆赛车/);
 owned.press('取消');owned.press('查看配方');owned.press('背包查看');assert.deepEqual(owned.admissions,['40031']);
 const old=state({owner:true});old.workshop.transport.models[0].retired=old.workshop.transport.recipes[0].retired=true;
 old.garage.retirement.spent.push(carId);assert.ok(fixture(old,true).find('购买很像驶').disabled);
});
test('皇冠 · 唯一允许的凭据是本人闲置皇冠，确认后不在队列记录中保留材料票据',async()=>{
 const f=fixture(state({bought:true}));f.press('皇冠 · 可选');f.press('制造');
 f.press('取消');assert.deepEqual(f.calls,[]);f.press('制造');await f.press('确认制造');
 const b=f.last();assert.deepEqual(b,{action:'makeTransport',owner:actor,server:1,expectedVersion:2,confirmed:true,
  requestId:b.requestId,carId,instanceId:'car-01',vehicleId,charmId:crown,energy:500,wrenches:30,ticket:'a'.repeat(32)});
 assert.ok(![...f.storage.values()][0].includes('ticket'));
 const s=state({bought:true}),g=fixture(s);g.press('皇冠 · 可选');g.press('制造');
 s.garage.cars[0].charmId=crown;s.workshop.transport.recipes[0].charms[0].idle=false;
 await g.press('确认制造');assert.equal(g.calls.length,0);
});
