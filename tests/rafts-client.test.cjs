const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const folder='public/legacy/canvas/rafts/';
function fixture(shop=false){
  const calls=[],pending=[],adopted=[],events={},elems={},timers=[],profile={account:'7581023',server:1,scene:shop?'3':'beach',revision:12};
  class El{
    constructor(){this.textContent='';this.attrs={};this.children=[];this.classList={toggle(){}};}
    append(...kids){this.children.push(...kids);for(const k of kids)k.parent=this;}
    replaceChildren(...kids){for(const k of this.children)k.parent=null;this.children=[];this.append(...kids);}
    setAttribute(k,v){this.attrs[k]=v;}
    get isConnected(){return !!this.id||!!this.parent?.isConnected;}
    click(){if(!this.disabled&&!this.hidden)this.onclick?.();}
    focus(){}
  }
  for(const [,id] of fs.readFileSync(folder+'index.html','utf8').matchAll(/id="([^"]+)"/g)){
    elems[id]=new El();elems[id].id=id;
  }
  const host={BoxAPI:{getProfile:()=>profile,adopt:p=>adopted.push(p)},BoxScenes:{current:profile.scene},
    addEventListener:(n,f)=>events[n]=f,removeEventListener:n=>delete events[n]};
  const win={parent:host,addEventListener(){},BoxAPI:{request:(url,opts)=>new Promise((resolve,reject)=>{
    calls.push({url,...opts});pending.push({resolve,reject});})}};
  vm.runInNewContext(fs.readFileSync(folder+'rafts.js','utf8'),{window:win,location:{hash:shop?'#stall':'#play'},
    document:{createElement:()=>new El(),getElementById:id=>elems[id]},AbortController,
    setInterval:f=>timers.push(f),clearInterval:()=>timers.splice(0),crypto:require('node:crypto').webcrypto});
  const fixture={...profile,items:{'12098':1,'12099':2,'12100':3},rooms:[{code:'123456',name:'<b>船长'}],coins:30,price:10,room:null};
  const room={id:'01',code:'123456',revision:2,crew:['小光','小月'],seat:1,phase:'toss',turn:1,wind:0,hp:3,rival:4,active:1,
    danger:[2],boat:3,enemy:3,log:[]};
  const wait=()=>new Promise(done=>setImmediate(done));
  const ok=async(patch={},at=0)=>{pending.splice(at,1)[0].resolve({...fixture,...patch});await wait();};
  const fail=async e=>{pending.shift().reject(e);await wait();};
  return {calls,ok,fail,el:elems,events,host,profile,timers,adopted,room};
}
test('木筏：静默轮询不抢输入、不重建未变化的按钮，之前的读取不会盖掉新回合',async()=>{
  const {calls,ok,el,timers,room}=fixture();
  await ok();el.code.value='123';
  const entry=el.list.children[0];
  assert.equal(entry.children[0].textContent,'<b>船长');
  timers[0]();await ok();assert.equal(el.list.children[0],entry);assert.equal(el.code.value,'123');
  timers[0]();entry.click();entry.click();
  assert.equal(calls.length,4);assert.equal(calls[3].body.code,'123456');
  await ok({room},1);await ok();
  assert.equal(el.match.hidden,false);assert.equal(el.items.children.length,4);
  const pick=el.items.children[1];pick.click();
  const fire=el.actions.children[1];fire.click();assert.equal(el.confirm.hidden,false);
  timers[0]();assert.equal(calls.length,4);el.return.click();
  assert.equal(el.confirm.hidden,true);fire.click();el.confirm.click();el.confirm.onclick();
  assert.equal(calls.length,5);assert.equal(calls[4].body.lane,3);assert.equal(calls[4].body.item,'12098');
  await ok({room:{...room,turn:2,phase:'row',revision:3}});
  fire.click();entry.click();assert.equal(calls.length,5);
});
test('路易专卖：限购、点确认后才扣款，断线原回执重试，过期资料不覆盖本地',async()=>{
  const {calls,ok,fail,el,timers,profile,adopted}=fixture(true);
  await ok();el.plus.click();el.plus.click();el.plus.click();assert.ok(el.buy.disabled);
  el.minus.click();el.buy.click();assert.equal(calls.length,1);
  el.confirm.click();assert.equal(calls[1].body.quantity,3);
  await fail(Error('断线'));timers[0]();assert.equal(calls.length,2);
  el.retry.click();assert.equal(calls[1].body.requestId,calls[2].body.requestId);
  await ok({profile:{...profile,revision:11},coins:0,replayed:true});
  assert.equal(adopted.length,0);assert.ok(el.buy.disabled);
});
test('换场景与关闭后迟到的结果不再写回，轮询和在途请求停掉',async()=>{
  const {calls,ok,el,events,profile,timers,adopted}=fixture();
  await ok();el.solo.click();events['box:scenechanged']();
  assert.equal(timers.length,0);assert.ok(calls[1].signal.aborted);
  await ok({profile:{...profile,revision:13}});assert.equal(adopted.length,0);
  el.solo.click();assert.equal(calls.length,2);
});
