const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const code=fs.readFileSync(path.join(__dirname,'../public/legacy/canvas/charge/charge.js'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function environment(scene='volcano',hash=''){
  const elements=[],byId=id=>elements.find(e=>e.id===id&&e.isConnected);
  class Element {
    constructor(tag){this.tag=tag;this.attrs={};this.style={};this.className='';this.textContent='';this.children=[];elements.push(this);}
    get isConnected(){return this.base||!!this.parent?.isConnected;}
    setAttribute(key,value){this.attrs[key]=value;}
    removeAttribute(key){delete this.attrs[key];}
    append(...kids){for(const node of kids){this.children.push(node);node.parent=this;}}
    replaceChildren(...kids){this.children.forEach(c=>{c.parent=null;});this.children=[];this.append(...kids);}
    focus(){this.focused=true;}
    querySelector(selector){return this.children.find(node=>'.'+node.className===selector);}
    click(){if(!this.disabled)this.onclick?.();}
  }
  for(const id of ['toolbar','list','nav','title','hint','counts','stock'])Object.assign(new Element('div'),{id,base:true});
  const pending=[],requests=[],adopted=[],events={},messages=[];
  const owner={scene,account:'7330001',server:1,coins:50,inventory:{items:[['充电卡','12053',3]],transports:[['40034','飞翔的茶杯',0,'Infinity']]},revision:4};
  const host={BoxAPI:{getProfile:()=>owner,adopt:p=>{adopted.push(p);Object.assign(owner,p);events['box:profile']?.();}},BoxScenes:{current:scene},
    addEventListener:(n,fn)=>events[n]=fn,removeEventListener:n=>delete events[n],postMessage:msg=>messages.push(msg)};
  const document={getElementById:byId,createElement:t=>new Element(t)};
  const root={parent:host,addEventListener:host.addEventListener,removeEventListener:host.removeEventListener,
    crypto:require('node:crypto').webcrypto,
    BoxAPI:{request:(url,opts)=>new Promise((resolve,reject)=>{pending.push({resolve,reject});requests.push({url,...opts});})}};
  vm.runInNewContext(code,{window:root,document,location:{origin:'http://local',hash},AbortController});
  const data={profile:structuredClone(owner),charge:{scene,account:owner.account,server:1,rules:{units:300,maximum:600,perDay:5},cards:1,
    day:'2026-12-16',sent:0,received:1,cars:[{id:'40034',energy:300,name:'飞翔的茶杯'}],friends:[]}};
  const btn=label=>elements.find(e=>e.isConnected&&e.tag==='button'&&(e.textContent===label||e.attrs['aria-label']===label));
  const reply=async(value=data)=>{pending.shift().resolve(value);await flush();};
  function charged(){
    const result=structuredClone(data);
    result.profile.inventory.items=[];result.profile.revision++;
    result.charge.cars[0].energy=600;result.charge.cards=0;
    result.profile.inventory.transports[0].push('car-power-v1:72000000');
    result.receipt={...requests.at(-1).body,cards:-1,before:300,after:600};
    return result;
  }
  return {byId,owner,btn,requests,pending,adopted,events,messages,reply,charged,data,root};
}
test('电霸须确认，核对同一张收据后更新背包和电量，车库回到刚充过的车',async()=>{
  const x=environment('volcano','#40001');
  await x.reply();
  assert.equal(x.requests[0].adoptProfile,false);assert.equal(x.byId('stock').textContent,'充电卡 × 1');
  x.btn('充电').click();x.btn('再想想').click();assert.equal(x.requests.length,1);
  x.btn('充电').click();const ok=x.btn('确定');assert.ok(ok.focused);ok.click();ok.click();
  assert.equal(x.requests.length,2);assert.equal(x.requests[1].body.energy,300);
  x.pending.shift().reject(Error('断开'));await flush();
  x.btn('核对收据').click();assert.deepEqual(x.requests.at(-1).body,x.requests[1].body);
  const wrong=x.charged();wrong.receipt.carId='40001';await x.reply(wrong);assert.equal(x.adopted.length,0);
  x.btn('核对收据').click();await x.reply({...x.charged(),replayed:true});
  assert.equal(x.adopted.length,1);assert.ok(x.btn('电量充足').disabled);
  assert.equal(x.byId('stock').textContent,'充电卡 × 0');assert.equal(x.requests.length,4);
  x.btn('看交通工具').click();assert.equal(x.messages[0].destination,'garageBook');assert.equal(x.messages[0].carId,'40034');
});
test('好友列表从真关系读，帮助时不接收他人的资料，空列表可直接加好友',async()=>{
  const x=environment('raceTrack');
  x.data.charge.friends=[{account:'7330002',name:'球球',helped:false}];await x.reply();
  x.btn('帮忙充电').click();x.btn('确定').click();assert.equal(x.requests[1].body.friend,'7330002');
  const done=structuredClone(x.data);done.charge.sent++;done.charge.friends[0].helped=true;
  done.receipt={...x.requests[1].body,cards:1};await x.reply(done);
  assert.equal(x.adopted.length,0);assert.ok(x.btn('今天已帮').disabled);assert.match(x.byId('counts').textContent,/今日已帮 1 次/);
  const y=environment('raceTrack');await y.reply();y.btn('唛唛好友').click();assert.equal(y.messages[0].destination,'friends');
});
test('确认期间收到好友充电卡，取消时重新读，不覆盖更新；切场后迟到结果不生效',async()=>{
  const x=environment();await x.reply();x.btn('充电').click();
  x.owner.inventory.items.push(['充电卡','12053',3]);x.owner.revision++;
  x.events['box:profile']();assert.equal(x.requests.length,1);
  x.btn('再想想').click();assert.equal(x.requests[1].method,'GET');
  x.data.profile=structuredClone(x.owner);x.data.charge.cards=2;await x.reply();
  assert.equal(x.byId('stock').textContent,'充电卡 × 2');
  x.btn('充电').click();x.btn('确定').click();x.owner.scene='coffee2';x.events['box:scenechanged']();
  assert.equal(x.requests.at(-1).signal.aborted,true);
  await x.reply(x.charged());assert.equal(x.adopted.length,0);assert.equal(x.messages[0].type,'box-world-close-game');
});
test('房间或电量收据不符时不接受结果；未获得卡不能点击',async()=>{
  const x=environment();await x.reply({...x.data,profile:{...x.data.profile,server:2}});
  assert.match(x.byId('hint').textContent,/没有核对上/);
  x.btn('刷新').click();x.data.profile.inventory.items=[];x.data.charge.cards=0;await x.reply();
  assert.ok(x.btn('缺充电卡').disabled);x.btn('缺充电卡').click();assert.equal(x.btn('确定'),undefined);
});

test('充电广播先于收据时不重复读；不同步时只用无请求体的 GET 并保留成功提示',async()=>{
  for(const newer of [false,true]){
    const x=environment();await x.reply();x.btn('充电').click();x.btn('确定').click();
    const v=x.charged();Object.assign(x.owner,structuredClone(v.profile));
    if(newer){x.owner.revision++;x.owner.inventory.items.push(['充电卡','12053',3]);}
    x.events['box:profile']();await x.reply(v);
    if(newer){
      assert.equal(x.requests[2].method,'GET');assert.equal(x.requests[2].body,undefined);
      v.profile=structuredClone(x.owner);v.charge.cards=1;await x.reply(v);
      assert.equal(x.adopted.length,0);
    }
    assert.equal(x.requests.length,newer?3:2);assert.match(x.byId('hint').textContent,/充电成功/);
  }
});
