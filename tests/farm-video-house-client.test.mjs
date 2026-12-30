import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {videoHouse} from '../server/farm-video-butterflies.mjs';
import {createHouse,readOffer,validCheck,validCommit} from '../public/legacy/canvas/butterfly-video/house.mjs';

const actor='旅行花园',time=1000000,profile={account:actor,scene:'farm',server:1,visitOwner:actor};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function farm({level=6,crystals=22,items=[],fastSlot=1,trial=null,server=1}={}){
  const data={magicCrystals:crystals,butterflies:items,fastSlot};
  return {...data,level,owner:{account:actor},pollen:{stock:{},videoHouse:videoHouse({...profile,server},data,time,level,trial,20)}};
}
function receipt(){
  const q={kind:'blue',server:1,requestId:randomUUID(),before:22};
  const body={action:'summonVideoButterfly',kind:q.kind,requestId:q.requestId,account:actor,unitPrice:6,confirmed:true,
    ticket:farm().pollen.videoHouse.ticket,server:1};
  const butterfly={id:randomUUID(),kind:q.kind,createdAt:time};
  const core={mode:'video',requestId:q.requestId,butterfly,receiptId:randomUUID(),cost:6,before:22,after:16};
  const r={...core,farm:farm({crystals:16,items:[butterfly]}),profile,server:1,serverTime:time,replayed:false};
  const miss={mode:'video',action:'checkVideoButterfly',kind:q.kind,account:actor,requestId:q.requestId,scene:'farm',server:20,found:false};
  const found={...miss,...core,found:true,saleServer:1,replayed:true};
  return {q,body,r,miss,found};
}
test('录像蝴蝶 · 逐项核对八张价签、等级、临时位和常规版早开位',()=>{
  const f=farm(),h=readOffer(f,time);
  assert.deepEqual(h.kinds.map(k=>k.cost),[6,40,10,65,20,120,30,150]);
  assert.deepEqual(h.levels,[1,3,15,25]);assert.equal(h.capacity,2);
  for(const [level,count]of [[1,1],[3,2],[14,2],[15,3],[20,3]])assert.equal(readOffer(farm({level}),time).capacity,count);
  assert.equal(readOffer(farm({level:25}),time),null);
  const trial=farm({fastSlot:4,trial:{expiresAt:time+1}});
  assert.equal(readOffer(trial,time).capacity,6);assert.equal(readOffer(trial,time+1),null);
  const items=Array.from({length:6},()=>({id:randomUUID()}));
  assert.equal(readOffer(farm({items}),time).overflow,4);
  assert.equal(readOffer(farm({items:[items[0],items[0]]}),time),null);
  for(const change of [{kinds:h.kinds.slice(1)},{kinds:h.kinds.map(k=>({...k,cost:3}))},{levels:[1,3,5,7]},
    {ticket:'unknown'},{maxLevel:25},{envoySlots:2},{envoyUntil:time-1},{regularCapacity:4},{capacity:1},{overflow:2}]){
    assert.equal(readOffer({...f,pollen:{videoHouse:{...h,...change}}},time),null);
  }
});
test('录像蝴蝶 · 成交要有同一角色的余额、种类、库存和原站，收据错项不能显示成功',()=>{
  const {q,body,r}=receipt(),ok=(change={},order={})=>validCommit(q,actor,1,{...body,...order},{...r,...change});
  assert.equal(ok(),true);
  for(const change of [{cost:3},{before:23},{after:22},{requestId:randomUUID()},{mode:'classic'},{server:20},
    {receiptId:null},{butterfly:{...r.butterfly,kind:'pieris'}},{profile:{...profile,account:'另一位'}},
    {profile:{...profile,scene:'yard'}},{profile:{...profile,visitOwner:'别人'}},{profile:{...profile,visitTeamId:'guest'}},
    {serverTime:time-1},{farm:farm({crystals:16})},{farm:farm({items:[r.butterfly]})}])assert.equal(ok(change),false);
  for(const order of [{ticket:''},{action:'summonButterfly'},{confirmed:false},{confirmed:1},{server:2},{unitPrice:3},
    {account:'他人'},{requestId:randomUUID()},{kind:'tiger'}])assert.equal(ok({},order),false);
  assert.equal(ok({replayed:true,farm:farm({crystals:16})}),true);
});
test('录像蝴蝶 · 换站只核本人原单，区分原站、当前站、待核和未查到',()=>{
  const {q,miss,found}=receipt();
  assert.ok(validCheck(q,actor,20,miss));assert.ok(validCheck(q,actor,20,found));
  assert.equal(validCheck(q,actor,20,{...miss,replayed:true}),false);
  for(const change of [{action:'checkSummonButterfly'},{account:'其他花园'},{server:1},{saleServer:20},{scene:'yard'},
    {profile},{farm:farm()},{serverTime:time},{requestId:randomUUID()},{replayed:false},{mode:'classic'},
    {butterfly:{...found.butterfly,kind:'morpho'}},{cost:3},{before:25},{after:17},{kind:'ring'}]){
    assert.equal(validCheck(q,actor,20,{...found,...change}),false);
  }
});

// 轻量弹窗使用真实的 UI 构造、点击与回执逻辑，不把浏览器输出当成数据库回执。
function view(){
  const data=new Map(),calls=[],written=[];
  let draw=null,epoch=1,clock=time,ready=true,refreshes=0,read=()=>null;
  const storage={getItem:k=>data.get(k),removeItem:k=>data.delete(k),setItem:(k,v)=>data.set(k,v)};
  const root={sessionStorage:storage,BoxOnline:{get sceneEpoch(){return epoch;}},
    BoxAPI:{request:async(url,options)=>{calls.push([url,options.body]);return read(options.body);}},
    BoxFarm:{refresh:()=>{refreshes++;}}};
  const make=(tag,css='',text='')=>({tag,css,textContent:text,dataset:{},children:[],
    append(...rows){this.children.push(...rows);},setAttribute(k,v){this[k]=v;},querySelector(){return null;},
    classList:{add(){}},focus(){}});
  const ui={actor,server:1,busy:false,own:()=>true,current:panel=>panel===draw,uuid:randomUUID,make,
    farm:farm(),time:()=>clock,recipes:[],button:(css,label,press)=>({...make('button',css),label,press}),
    act:async(action,body)=>{written.push({action,...body});return false;},
    paint(){draw=make('panel');app.draw(draw,ui.farm);}};
  const app=createHouse(root,ui,{reelKey:a=>'keep:'+a,species:id=>ui.farm.pollen.videoHouse.kinds.find(k=>k.id===id),
    colour:id=>id,onFarm:s=>ready&&s.actor===ui.actor&&s.server===ui.server&&s.epoch===epoch,rememberOwned(){}});
  const enter=()=>app.enter({actor:ui.actor,server:ui.server,epoch});
  const all=n=>[n,...n.children.flatMap(all)];
  const button=label=>all(draw).find(n=>n.label===label);
  const pick=label=>{const b=button(label);assert.ok(b&&!b.disabled,label);b.press();};
  enter();
  return {root,app,ui,pick,button,enter,written,calls,storage,read:f=>{read=f;},
    reconnect:()=>epoch++,offline:()=>{ready=false;},advance:ms=>{clock+=ms;app.tick(draw);},refreshes:()=>refreshes};
}
test('录像蝴蝶 · 预览、余额不足、取消、旧按钮和过时站台均不出单',()=>{
  const a=view();
  a.pick('粉蝶 40 魔法水晶');assert.equal(a.button('确认召唤粉蝶').disabled,true);
  a.pick('取消录像召唤');a.pick('灰蝶 6 魔法水晶');
  const confirm=a.button('确认召唤灰蝶');a.pick('取消录像召唤');confirm.press();
  a.pick('灰蝶 6 魔法水晶');a.ui.farm=farm({crystals:10});a.pick('确认召唤灰蝶');
  assert.equal(a.refreshes(),1);
  a.enter();a.pick('灰蝶 6 魔法水晶');a.reconnect();a.pick('确认召唤灰蝶');
  a.enter();a.pick('灰蝶 6 魔法水晶');a.offline();a.pick('确认召唤灰蝶');
  assert.deepEqual(a.written,[]);assert.deepEqual(a.calls,[]);
});
test('录像蝴蝶 · 密使在确认前到期，旧库存完整保留',()=>{
  const a=view(),items=[{id:randomUUID()},{id:randomUUID(),kind:'blue'}];
  a.ui.farm=farm({items,trial:{expiresAt:time+1}});a.enter();a.pick('灰蝶 6 魔法水晶');
  const stale=a.button('确认召唤灰蝶');assert.equal(stale.disabled,false);
  a.advance(1);stale.press();assert.equal(a.refreshes(),1);
  a.ui.farm=farm({items});a.enter();a.pick('灰蝶 6 魔法水晶');
  assert.equal(a.button('确认召唤灰蝶').disabled,true);
  assert.equal(a.ui.farm.butterflies.length,2);assert.deepEqual(a.written,[]);
});
test('录像蝴蝶 · 连按只发一次，原单在同页换站核对，不看其他人的回执',async()=>{
  const a=view();a.pick('灰蝶 6 魔法水晶');
  const go=a.button('确认召唤灰蝶');go.press();go.press();await tick();
  assert.equal(a.written.length,1);
  const q=a.app.pending(actor),{found}=receipt();
  const r={...found,requestId:q.requestId};
  a.app.leave();a.ui.server=20;a.ui.farm=farm({crystals:16,items:[r.butterfly],server:20});a.enter();
  a.read(()=>({...r,account:'他人'}));a.pick('核对录像原单');await tick();
  assert.equal(a.app.pending(actor),q);
  a.reconnect();a.read(()=>r);a.pick('核对录像原单');await tick();
  assert.equal(a.app.pending(actor),null);assert.ok(a.button('返回常规版准备放飞'));
  assert.equal(a.written.length,1);assert.equal(a.calls.length,2);
  assert.deepEqual(a.calls[1][1],{action:'checkVideoButterfly',kind:'blue',requestId:q.requestId});
});
test('录像蝴蝶 · 未成交要手动用原编号二次确认，关闭时抛弃迟到查单',async()=>{
  const a=view();a.pick('灰蝶 6 魔法水晶');a.pick('确认召唤灰蝶');await tick();
  const q=a.app.pending(actor),r={...receipt().miss,requestId:q.requestId,server:1};
  let resolve;a.read(()=>new Promise(r=>{resolve=r;}));a.pick('核对录像原单');
  a.app.leave();resolve(r);await tick();assert.equal(a.app.pending(actor),q);
  a.enter();a.read(()=>r);a.pick('核对录像原单');await tick();
  assert.equal(a.written.length,1);a.pick('选回原编号');
  assert.equal(a.written.length,1);a.pick('确认召唤灰蝶');await tick();
  assert.equal(a.written.length,2);assert.deepEqual(a.written[0],a.written[1]);
  a.pick('核对录像原单');await tick();a.pick('收起未查到的原单');a.pick('保留待核单');
  assert.equal(a.app.pending(actor),q);a.pick('收起未查到的原单');a.pick('确认收起待核单');
  assert.equal(a.app.pending(actor),null);assert.equal(a.written.length,2);
});
