const test=require('node:test'),assert=require('node:assert/strict');
const counter=require('./helpers/scene-counter.cjs');
const H=3600000,Y=10*H;
function testPage({server=1,partner='ppg',station=server,memory=new Map(),revision=4}={}){
  const sessionStorage={setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k),getItem:k=>memory.get(k)};
  const p={name:'小雨',scene:'treeHouse',account:'7103001',server:station,personalSpirit:partner,coins:20,revision,
    inventory:{items:[],caps:[],gems:[]}};
  return counter('growth','treeHouse','#affinity',{sessionStorage},p);
}
function state(x,{units=6,gems=1,bottles=0,hours=147,bonus=5,inn=2,advance=0}={}){
  const p=structuredClone(x.owner);p.revision+=advance;
  p.inventory.items=units?[['水葱','shuicong',3,units]]:[];
  p.inventory.gems=gems?[[12,'炫彩石']]:[];
  const kinds=['水葱','火鸡','风蜜','土豆'].map((name,i)=>({name,id:String(12055+i),
    key:['shuicong','huoji','fengmi','tudou'][i],quantity:i?0:units,bottles:0,
    potion:String(16016+i),label:'水火风土'[i]+'像成长剂'}));
  const rules={id:'local-growth-v1',perBottle:5,hoursPerBottle:5,perYear:10,required:16,price:10};
  const age={total:hours*H,online:(hours-bonus-inn)*H,credit:bonus*H,inn:inn*H,issuedAt:null,
    level:Math.floor(hours/10),nextDose:Math.max(0,Math.min(5,160-hours))*H};
  const dose=Math.max(0,Math.min(10,160-hours))*H;
  const month={ppg:3,xxx:4,llk:7}[p.personalSpirit]||0;
  const affinity={v:1,companion:p.personalSpirit,month,item:!month?null:month===4?'12056':'12055',
    gemCount:gems,dose,overflow:Y-dose,shelf:[bottles,0,0,0]};
  return {profile:p,growth:{account:p.account,scene:p.scene,server:p.server,kinds,age,rules,affinity,hasCard:false}};
}
function tap(x,...names){
  for(const key of names){const button=x.btn(key);assert.ok(button&&!button.disabled,'可点 '+key);button.click();}
}
function pour(x){
  tap(x,'选水葱','放入炫彩石','上方星点','右方星点','下方星点','左方星点','上方星点','核对配方');
}
const assembly=b=>({...b,at:5,month:3,after:1,materials:6,gems:1,spent:5,stones:1,
  beforeMs:147*H,afterMs:147*H,credit:0,overflow:0});

test('同系药架 · 材料、月份和剂量都要对账，普通瓶数不挪用',async()=>{
  for(const change of [a=>a.gemCount++,a=>a.shelf.pop(),a=>a.shelf[0]=17,
    a=>a.item='12058',a=>a.companion='xxx',a=>a.month=7,a=>a.dose--,a=>a.overflow++]) {
    const x=testPage(),v=state(x);change(v.growth.affinity);await x.reply(v);
    assert.match(x.byId('hint').textContent,/没有核对上/);assert.ok(!x.btn('选水葱'));
  }
  const x=testPage();await x.reply(state(x));assert.ok(x.btn('饮用水系药剂').disabled);
  tap(x,'去捕捉');assert.equal(x.messages[0].destination,'blackHole');assert.equal(x.messages[0].target.account,x.owner.account);
  const y=testPage();await y.reply(state(y,{gems:0}));assert.ok(y.btn('缺炫彩石').disabled);
  tap(y,'找炫彩石');assert.equal(y.messages[0].destination,'mine');assert.equal(y.messages[0].target.scene,'treeHouse');
});

test('同系药架 · 搅拌走错可重来，预览只读取最新时长，取消不会发单',async()=>{
  const x=testPage(),v=state(x);await x.reply(v);
  tap(x,'选水葱');assert.ok(x.btn('上方星点').disabled);
  tap(x,'放入炫彩石','上方星点','下方星点');
  assert.match(x.byId('hint').textContent,/相邻亮星/);assert.ok(x.btn('核对配方').disabled);
  tap(x,'重新搅拌','取消调制');assert.equal(x.requests.length,1);
  pour(x);assert.equal(x.requests.length,2);assert.equal(x.requests[1].method,'GET');
  await x.reply(v);tap(x,'再想想');assert.equal(x.requests.length,2);assert.equal(x.adopted.length,0);
  pour(x);const changed=state(x,{advance:1});await x.reply(changed);
  assert.match(x.byId('hint').textContent,/未扣/);assert.ok(!x.btn('确定'));
});

test('同系药架 · 伪回执不进档，关窗后换站换伙伴，原药单核对不再发调制请求',async()=>{
  const memory=new Map(),x=testPage({memory});await x.reply(state(x));pour(x);
  await x.reply(state(x));const yes=x.btn('确定');yes.click();yes.click();
  assert.equal(x.requests.length,3);
  const body=x.requests[2].body;
  assert.equal(body.action,'sameBrew');assert.equal(body.turns,'01230');
  assert.equal(body.companion,'ppg');assert.equal(body.expectedInn,2*H);
  const v=state(x,{units:1,gems:0,bottles:1,advance:1});
  await x.reply({...v,receipt:{...assembly(body),stones:0},replayed:false});
  assert.equal(memory.size,1);assert.equal(x.adopted.length,0);
  const y=testPage({memory,station:2,partner:'xxx',revision:8});
  const current=state(y,{units:1,gems:0,bottles:1});await y.reply(current);
  tap(y,'核对收据');assert.deepEqual({...y.requests[1].body},{...body,check:true});
  await y.reply({...current,receipt:assembly(body),replayed:true});
  assert.equal(memory.size,0);assert.equal(y.adopted[0].personalSpirit,'xxx');
  assert.match(y.byId('title').textContent,/原单已核对/);
  assert.match(y.byId('hint').textContent,/第 2 站.*4 月伙伴.*1 瓶/);
  tap(y,'回药架');assert.ok(y.btn('饮用火系药剂').disabled);
});

test('同系药架 · 饮用前重读住宿和盒龄，边界显示实增与舍弃时长，伪加成只能核单',async()=>{
  const x=testPage(),v=state(x,{hours:157,bonus:15,bottles:1});
  await x.reply(v);tap(x,'饮用水系药剂');
  const edge=state(x,{hours:158,inn:3,bonus:15,bottles:1});
  await x.reply(edge);const box=x.byId('list').children[0];
  assert.match(box.textContent,/增加 2 小时，超出 8 小时不计入/);
  tap(x,'确定');
  const b=x.requests.at(-1).body;assert.equal(b.expectedDose,2*H);assert.equal(b.expectedInn,3*H);
  assert.equal(b.turns,undefined);
  const after=state(x,{hours:160,inn:3,bonus:17,bottles:0,advance:1});
  const receipt={...b,at:47,month:3,after:0,materials:6,gems:1,spent:0,stones:0,
    beforeMs:158*H,afterMs:160*H,credit:2*H,overflow:8*H};
  await x.reply({...after,receipt:{...receipt,credit:Y},replayed:false});
  assert.equal(x.adopted.length,0);tap(x,'核对收据');assert.deepEqual({...x.requests.at(-1).body},{...b,check:true});
  await x.reply({...after,receipt,replayed:true});
  assert.equal(x.adopted.length,1);tap(x,'回药架');assert.ok(x.btn('已满 16 岁').disabled);
  assert.ok(!x.btn('饮用水系药剂'));tap(x,'去领证');
  assert.equal(x.messages[0].destination,'townHall');assert.equal(x.messages[0].target.server,1);
});
