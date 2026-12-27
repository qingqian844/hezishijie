const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const code=fs.readFileSync(path.join(__dirname,'../public/legacy/canvas/oasis/oasis.js'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function environment(scene='oasis'){
  const elements=[],byId=id=>elements.find(e=>e.id===id&&e.isConnected);
  class Element {
    constructor(tag){this.tag=tag;this.attrs={};this.style={};this.className='';this.textContent='';this.children=[];elements.push(this);}
    get isConnected(){return this.base||!!this.parent?.isConnected;}
    setAttribute(key,value){this.attrs[key]=value;}
    removeAttribute(key){delete this.attrs[key];}
    append(...kids){for(const node of kids){this.children.push(node);node.parent=this;}}
    replaceChildren(){this.children.forEach(c=>{c.parent=null;});this.children=[];}
    querySelector(selector){return this.children.find(node=>'.'+node.className===selector);}
    click(){if(!this.disabled)this.onclick?.();}
  }
  for(const id of ['board','actions','title','hint','close'])Object.assign(new Element('div'),{id,base:true});
  const pending=[],requests=[],adopted=[],events={},messages=[];
  const owner={scene,account:'7330001',server:1,coins:50,inventory:{caps:[]},revision:4};
  const host={BoxAPI:{getProfile:()=>owner},BoxScenes:{current:scene},postMessage:msg=>messages.push(msg)};
  const document={getElementById:byId,createElement:t=>new Element(t)};
  let t=0,interval=null;
  const root={parent:host,addEventListener:(n,fn)=>events[n]=fn,removeEventListener:n=>delete events[n],BoxAPI:{
    request:(url,opts)=>new Promise((resolve,reject)=>{pending.push({resolve,reject});requests.push({url,...opts});}),
    adopt:p=>adopted.push(p)}};
  vm.runInNewContext(code,{window:root,document,crypto:require('node:crypto').webcrypto,location:{origin:'http://local'},performance:{now:()=>t},
    AbortController,setInterval:fn=>{interval=fn;return 1;},clearInterval:()=>{interval=null;}});
  const data={profile:{...owner},now:1000,wearing:true,rules:{cells:6,misses:3,hits:9,prizes:3,durationMs:45000,maxSale:100}};
  const round={id:'the-test-round',hits:0,misses:0,cell:2,readyAt:2050,endsAt:46000,result:null,step:0};
  const btn=label=>elements.find(e=>e.isConnected&&e.tag==='button'&&(e.textContent===label||e.attrs['aria-label']===label));
  const reply=async patch=>{pending.shift().resolve({...data,...patch});await flush();};
  return {root,host,data,round,btn,byId,requests,adopted,events,messages,reply,
    advance:ms=>{t+=ms;interval?.();},fail:async()=>{pending.shift().reject(Error('断线'));await flush();}};
}

test('没有卫士时只提供真实领取路线，不发送开局或扣款请求',async()=>{
  const e=environment();await e.reply({wearing:false});
  assert.match(e.byId('board').children[0].children[1].children[1].textContent,/吐哈拉沙漠/);
  e.btn('知道了').click();assert.equal(e.messages.at(-1).type,'box-world-close-game');
  assert.equal(e.requests.length,1);assert.equal(e.requests[0].url,'/api/oasis');
});

test('六沙坑只上报格子、回合和步号；禁止提前点击、连击、自动补发，收到回执后再换目标',async()=>{
  const e=environment();await e.reply({round:null});
  const launch=e.btn('开始挑战');launch.click();launch.click();assert.equal(e.requests.length,2);
  await e.reply({round:e.round});e.events.keydown({key:'3',preventDefault(){}});
  assert.equal(e.requests.length,2);e.advance(1051);
  const target=e.btn('3 号沙坑，风沙怪');assert.ok(target);
  e.events.keydown({key:'3',preventDefault(){}});target.click();
  assert.equal(e.requests.length,3);assert.deepEqual({...e.requests.at(-1).body},{action:'hit',step:0,cell:2,roundId:e.round.id});
  assert.equal(e.byId('hits').textContent,'0');e.advance(600);
  await e.reply({round:{...e.round,step:1,hits:1,cell:1,readyAt:3100},now:2050});
  assert.equal(e.byId('hits').textContent,'1');assert.equal(target.disabled,true);e.advance(1200);
  e.btn('2 号沙坑，风沙怪').click();await e.fail();assert.equal(e.requests.length,4);
  e.btn('重试原请求').click();assert.equal(e.requests[4].body,e.requests[3].body);
  await e.reply({round:{...e.round,step:9,hits:9,result:{reason:'won',awards:[{id:'12045',name:'可乐铝罐'}]}},profile:{...e.data.profile,revision:5}});
  assert.match(e.byId('title').textContent,/成功/);assert.equal(e.adopted.at(-1).revision,5);
  assert.ok(e.btn('再来一次'));assert.equal(e.byId('board').children[1].children.length,1);
});

test('离场、关闭、过时回执不会把另一场的状态带入当前背包',async()=>{
  for(const close of [false,true]){
    const e=environment();await e.reply({round:e.round});e.advance(100000);
    assert.equal(e.requests.at(-1).method,'GET');assert.equal(e.requests.length,2);
    if(close){e.root.BoxOasis.close();assert.equal(e.requests.at(-1).signal.aborted,true);}
    else e.host.BoxScenes.current='6';
    await e.reply({round:{...e.round,result:{reason:'expired'}},profile:{...e.data.profile,revision:5}});
    assert.equal(e.adopted.length,0);assert.equal(e.btn('再来一次'),undefined);
  }
});

test('七大大的旧货清单、减件、二次确认、延迟和重试均不重复出售',async()=>{
  const e=environment('volcano'),stock=[{id:'12045',count:3,price:12,name:'可乐铝罐'},{id:'12122',count:1,price:10,name:'塔门钥匙'}];
  await e.reply({stock});assert.equal(e.btn('卖旧货').disabled,true);
  e.btn('全选').click();e.btn('可乐铝罐减少一件').click();
  assert.match(e.byId('hint').textContent,/3 件.*34 盒币/);
  e.btn('卖旧货').click();e.btn('再想想').click();assert.equal(e.requests.length,1);
  e.btn('卖旧货').click();const sell=e.btn('确认卖出');sell.click();sell.click();
  assert.equal(e.requests.length,2);assert.equal(e.adopted.length,0);
  const order=JSON.parse(JSON.stringify(e.requests.at(-1).body));assert.equal(order.action,'sell');
  assert.deepEqual(order.items,[{id:'12045',count:2},{id:'12122',count:1}]);
  await e.fail();e.btn('重试原请求').click();assert.equal(e.requests.at(-1).body.requestId,order.requestId);
  await e.reply({stock:[],sale:{count:3,coins:34},profile:{...e.data.profile,revision:6,coins:84},replayed:true});
  assert.equal(e.adopted.at(-1).coins,84);assert.match(e.byId('title').textContent,/成功/);
  e.btn('继续挑选').click();assert.equal(e.btn('卖旧货'),undefined);
  assert.match(e.byId('board').children[0].children[1].children[1].textContent,/绿洲走近旧货.*确认拾取.*打败风沙怪/);
});

test('绿洲 · 算术战按键、触摸、无输入、撤位、重试和结算，不能重复出招',async()=>{
  const e=environment(),wind={open:true,round:null};await e.reply({wind});
  e.btn('风沙怪算术战').click();assert.ok(e.btn('六坑挑战'));e.btn('开始算术战').click();
  assert.equal(e.requests.at(-1).body.action,'startWind');
  const round={id:'wind-session-123',expression:'9 × 6',endsAt:90000,step:0,player:3,monster:5,counts:true,correct:null};
  await e.reply({wind:{...wind,round}});
  e.btn('出招').click();assert.equal(e.requests.length,2);
  const key=key=>e.events.keydown({key,preventDefault(){}});
  key('5');key('7');key('Backspace');e.btn('4').click();
  key('Enter');key('Enter');assert.equal(e.requests.length,3);
  const body={action:'windAnswer',roundId:round.id,step:0,answer:54};
  assert.deepEqual({...e.requests.at(-1).body},body);await e.fail();
  e.btn('重试原请求').click();assert.deepEqual({...e.requests.at(-1).body},body);
  await e.reply({wind:{open:true,round:{...round,correct:true,step:1,monster:4}}});
  assert.match(e.byId('hint').textContent,/算对/);
  e.btn('0').click();e.btn('出招').click();assert.equal(e.requests.at(-1).body.answer,0);
  await e.reply({wind:{open:true,round:{...round,result:{reason:'lost',credited:true}}}});
  assert.match(e.byId('board').children[0].children[1].children[1].textContent,/已达成/);
  key('Enter');assert.equal(e.requests.length,5);assert.equal(e.adopted.length,0);
  e.btn('六坑挑战').click();assert.ok(e.btn('开始挑战'));
});
test('绿洲 · 演练和正式局区分，退出练习不代领奖；超时仅发读取',async()=>{
  const e=environment(),wind={open:false,round:null};await e.reply({wind});e.btn('风沙怪算术战').click();
  e.btn('开始练习').click();
  const round={id:'wind0012345678',expression:'15 − 3',endsAt:3100,step:0,player:3,monster:5,counts:false,correct:null};
  await e.reply({wind:{...wind,round}});assert.match(e.byId('title').textContent,/练习/);
  e.btn('退出练习').click();assert.deepEqual({...e.requests.at(-1).body},{action:'leaveWind',roundId:round.id,step:0});
  await e.reply({wind});e.btn('开始练习').click();await e.reply({wind:{...wind,round}});
  e.advance(2200);assert.equal(e.requests.at(-1).method,'GET');e.advance(4000);assert.equal(e.requests.length,5);
});
