const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const folder='public/legacy/canvas/puzzle/';
function fixture(book=false){
  const calls=[],pending=[],adopted=[],events={},elems={},timers=[],profile={account:'7581023',server:1,scene:'gamehall',revision:12};
  class El{
    constructor(){this.style={};this.textContent='';this.attrs={};this.children=[];this.classList={toggle(){}};}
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
  vm.runInNewContext(fs.readFileSync(folder+'puzzle.js','utf8'),{window:win,location:{hash:book?'#book':'',origin:'http://127.0.0.1'},
    document:{createElement:()=>new El(),getElementById:id=>elems[id]},AbortController,
    setInterval:f=>timers.push(f),clearInterval:()=>timers.splice(0),crypto:require('node:crypto').webcrypto});
  const fixture={...profile,book:{map:false,equipped:false,teams:[],card:null},ticket:'z',pictures:[{name:'干巴巴湿地',id:'7'},{name:'梦乡',id:'10'}],rooms:[{code:'123456',name:'<b>搭档',picture:'7'}],room:null};
  const room={id:'a',code:'123456',revision:2,crew:['小光','小月'],seat:0,phase:'play',turn:0,active:0,
    picture:'7',tiles:[1,0,3,2,5,4,7,6,9,8,11,10],fixed:0,peerOnline:true};
  const wait=()=>new Promise(done=>setImmediate(done));
  const ok=async(patch={},at=0)=>{pending.splice(at,1)[0].resolve({...fixture,...patch});await wait();};
  const fail=async e=>{pending.shift().reject(e);await wait();};
  return {calls,ok,fail,el:elems,events,host,profile,timers,adopted,room};
}
test('双人拼图 · 等待列表静默更新，输入、选图、选中块不被轮询打断，过期响应无效',async()=>{
  const {el,ok,room,calls,timers,adopted}=fixture();
  await ok();
  el.choices.children[1].click();
  assert.equal(el.label.textContent,'梦乡');
  el.code.value='123';
  const row=el.list.children[0];
  assert.equal(row.children[0].textContent,'<b>搭档');
  timers[0]();await ok();
  assert.equal(el.code.value,'123');assert.equal(el.list.children[0],row);
  el.join.click();assert.equal(calls.length,2);
  timers[0]();el.create.click();row.click();
  assert.equal(calls[3].body.picture,'10');assert.equal(calls.length,4);
  await ok({room},1);await ok({room:null});
  assert.ok(el.lobby.hidden);assert.match(el.who.textContent,/轮到你/);
  row.click();el.grid.children[0].click();
  const btn=el.grid.children[0];
  timers[0]();await ok({room:{...room}});
  assert.equal(el.grid.children[0],btn);assert.equal(btn.attrs['aria-pressed'],'true');
  el.hint.click();assert.equal(el.grid.children[0].children[0].textContent,2);
  el.grid.children[1].click();btn.click();
  const {requestId,...body}=calls[5].body;
  assert.deepEqual(body,{action:'swap',id:'a',revision:2,from:0,to:1,ticket:'z'});
  assert.equal(calls.length,6);
  await ok({room:{...room,revision:3,turn:1,active:1,fixed:2,tiles:[0,1,...room.tiles.slice(2)]}});
  assert.match(el.who.textContent,/小月/);assert.ok(el.grid.children.every(b=>b.disabled));
  el.grid.children[0].click();assert.equal(calls.length,6);
  assert.ok(calls.every(x=>!x.adoptProfile));assert.deepEqual(adopted,[]);
});

test('双人拼图 · 加入、意外断线按原请求重试、取消散桌、换图后拒收旧答复',async()=>{
  const {el,room,ok,calls,fail,events,profile,timers}=fixture();
  await ok();
  el.list.children[0].click();
  const intent=calls[1].body;
  assert.equal(intent.code,'123456');assert.equal(intent.action,'join');
  await fail({status:503});timers[0]();assert.equal(calls.length,2);
  el.retry.click();assert.deepEqual(calls[2].body,intent);
  await ok({room:{...room,peerOnline:false}});
  assert.match(el.who.textContent,/重新连接/);assert.ok(el.grid.children.every(b=>b.disabled));
  el.back.click();timers[0]();assert.equal(calls.length,3);
  el.cancel.click();assert.equal(calls[3].url,'/api/puzzle');
  await ok({room});assert.match(el.who.textContent,/轮到你/);
  el.back.click();el.confirm.click();assert.equal(calls[4].body.action,'leave');
  profile.scene='7';events['box:profile']();
  assert.ok(calls[4].signal.aborted);assert.equal(timers.length,0);
  await ok();assert.equal(el.desk.hidden,false);assert.equal(el.lobby.hidden,true);
});

test('双人拼图 · 单人练习、无效交换保留提示、过关去框看图、再拼回大厅',async()=>{
  const {el,room,ok,calls,fail,timers}=fixture();
  await ok();
  el.solo.click();assert.ok(calls.at(-1).body.solo);
  const r={...room,solo:true,code:null,crew:['小光']};await ok({room:r});
  for(const i of [0,3])el.grid.children[i].click();
  await fail({status:409,message:'没有拼对。'});timers[0]();await ok({room:r});
  assert.equal(el.message.textContent,'没有拼对。');
  el.hint.click();timers[0]();
  await ok({room:{...r,phase:'over',active:null,turn:6,fixed:12,revision:8,tiles:r.tiles.map((_,i)=>i)}});
  assert.equal(el.grid.className,'done');
  assert.ok(el.grid.children.every(b=>b.disabled&&b.children.length===0));
  el.back.click();assert.equal(calls.at(-1).body.revision,8);
  await ok();assert.equal(el.lobby.hidden,false);
});

test('拍档册 · 阻止未获得推推卡时发送或透传档案；轮询不打断读册',async()=>{
  const {el,host,timers,ok}=fixture(true),messages=[];
  host.postMessage=(m,origin)=>messages.push({...m,origin});
  await ok();
  assert.ok(!el.book.hidden&&el.lobby.hidden&&el.card.disabled);
  el.card.click();assert.deepEqual(messages,[]);
  el.equip.click();assert.equal(messages[0].destination,'midao');
  timers[0]();await ok({book:{map:true,equipped:true,teams:[{name:'<b>小月',total:2,special:1}],card:'我和密语拍档拼好了太空站！'}});
  assert.equal(el.best.children[0].children[1].textContent,'<b>小月');
  assert.match(el.sample.textContent,/太空站/);
  el.card.click();assert.deepEqual(messages[1],{type:'box-world:journey-go',destination:'card',rule:'puzzle',origin:'http://127.0.0.1'});
  el.equip.click();assert.equal(messages[2].destination,'camp');
  el.start.click();assert.ok(el.book.hidden&&!el.lobby.hidden);
});
