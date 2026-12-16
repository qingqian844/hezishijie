const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const code=['scene-counter.js','pearls/pearls.js'].map(f=>fs.readFileSync(path.join(__dirname,'../public/legacy/canvas',f),'utf8')).join('\n');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function environment(scene='coffee',hash=''){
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
  const owner={scene,account:'7330001',server:1,coins:50,inventory:{items:[],caps:[]},revision:4};
  const host={BoxAPI:{getProfile:()=>owner,adopt:p=>{adopted.push(p);Object.assign(owner,p);events['box:profile']?.();}},BoxScenes:{current:scene},
    addEventListener:(n,fn)=>events[n]=fn,removeEventListener:n=>delete events[n],postMessage:msg=>messages.push(msg)};
  const document={body:{},getElementById:byId,createElement:t=>new Element(t)};
  const root={parent:host,addEventListener:host.addEventListener,removeEventListener:host.removeEventListener,
    crypto:require('node:crypto').webcrypto,
    BoxAPI:{request:(url,opts)=>new Promise((resolve,reject)=>{pending.push({resolve,reject});requests.push({url,...opts});})}};
  vm.runInNewContext(code,{window:root,document,location:{origin:'http://local',hash},AbortController});
  const names=['小力菠菜','马马哈鱼','木木龙果','珊瑚','白珍珠','黑珍珠'];
  const items=['12041','12042','12043','12040','16013','16014'].map((id,i)=>({id,name:names[i],
    icon:'/legacy/'+(i<3?'canvas/alchemy/assets/items/'+['xiaolibocai','mamahayu','mumilongguo'][i]+'.png':'UI/item/'+id+'.svg'),
    ...(i<3?{materials:['测试','食材','配方']}:{}),quantity:i<3||i===3&&scene==='ditch'?1:0}));
  const pack=rows=>rows.filter(it=>it.quantity).map(it=>[it.name,['xiaolibocai','12042','mumilongguo'][items.findIndex(r=>r.id===it.id)]||it.id,3,it.quantity]);
  owner.inventory.items=pack(items);
  const data={profile:structuredClone(owner),pearls:{items,rules:{blackIn:4},account:owner.account,server:owner.server,scene}};
  const btn=label=>elements.find(e=>e.isConnected&&e.tag==='button'&&(e.textContent===label||e.attrs['aria-label']===label));
  const reply=async(value=data)=>{pending.shift().resolve(value);await flush();};
  const complete=(prize,spent)=>{
    const value=structuredClone(data);
    value.receipt={...requests.at(-1).body,spent,prize};value.profile.revision++;
    for(const row of value.pearls.items){if(row.id===prize)row.quantity++;if(spent.includes(row.id))row.quantity--;}
    value.profile.inventory.items=pack(value.pearls.items);
    return value;
  };
  return {byId,owner,btn,requests,pending,adopted,events,messages,reply,complete,data,root};
}
test('抱抱兔收到三样食材再交珊瑚，取消、重复点击与查收同一笔测试',async()=>{
 const x=environment();await x.reply();assert.equal(x.requests[0].adoptProfile,false);
 x.btn('换珊瑚').click();assert.equal(x.requests.length,1);x.btn('再想想').click();assert.equal(x.requests.length,1);
 x.btn('换珊瑚').click();const yes=x.btn('确定');yes.click();yes.click();assert.equal(x.requests.length,2);
 assert.deepEqual(Object.keys(x.requests[1].body).sort(),['action','requestId']);
 const spent=['12041','12042','12043'];await x.reply(x.complete('16014',spent));assert.equal(x.adopted.length,0);
 x.btn('核对收据').click();assert.deepEqual(x.requests.at(-1).body,x.requests[1].body);
 await x.reply({...x.complete('12040',spent),replayed:true});assert.equal(x.adopted.length,1);
 assert.ok(x.btn('食材不足').disabled);assert.match(x.byId('hint').textContent,/没有再次扣除/);
 x.btn('码头租鲨鱼帽').click();assert.equal(x.messages[0].destination,'ditch');assert.equal(x.messages[0].rule,'pearl');
});
test('选贝壳不指定掉落，核对珍珠收据；无珊瑚不可开壳且可返回咖啡馆',async()=>{
 const x=environment('ditch');await x.reply();
 x.btn('打开第 2 枚贝壳').click();x.btn('确定').click();assert.deepEqual(Object.keys(x.requests.at(-1).body).sort(),['action','requestId']);
 await x.reply(x.complete('16013',['12040']));
 assert.ok(x.btn('打开第 1 枚贝壳').disabled);assert.match(x.byId('hint').textContent,/白珍珠.*一半/);
 x.btn('找抱抱兔').click();assert.equal(x.messages[0].destination,'coffee');
});
test('离开场景、换盒号、关面板后迟到的收据不能更新界面',async()=>{
 for(const kind of ['scene','account','close']){
  const x=environment('ditch');await x.reply();x.btn('贝壳 1').click();x.btn('确定').click();
  if(kind==='close')x.root.BoxSceneCounter.close();
  else {x.owner[kind]='different';x.events['box:profile']();}
  assert.equal(x.requests.at(-1).signal.aborted,true);await x.reply(x.complete('16014',['12040']));
  assert.equal(x.adopted.length,0);assert.equal(x.events['box:profile'],undefined);
 }
});

test('房间广播抢先到达时保留珊瑚收据；如有后续背包变化，仅发一次不带请求体的读取',async()=>{
  for(const newer of [false,true]){
    const x=environment();await x.reply();x.btn('换珊瑚').click();x.btn('确定').click();
    const v=x.complete('12040',['12041','12042','12043']);
    Object.assign(x.owner,structuredClone(v.profile));
    if(newer){x.owner.revision++;x.owner.inventory.items.push(['白珍珠','16013',3,1]);}
    x.events['box:profile']();assert.equal(x.requests.length,2);await x.reply(v);
    if(newer){
      assert.equal(x.requests[2].method,'GET');assert.equal(x.requests[2].body,undefined);
      v.profile=structuredClone(x.owner);v.pearls.items[4].quantity++;await x.reply(v);
      assert.equal(x.adopted.length,0);
    }
    assert.equal(x.requests.length,newer?3:2);assert.match(x.byId('hint').textContent,/珊瑚已经放入背包/);
  }
});
test('珍珠数量与背包不一致的响应不能覆盖本地资料',async()=>{
  const x=environment('ditch');await x.reply();x.btn('贝壳 1').click();x.btn('确定').click();
  const v=x.complete('16013',['12040']);v.pearls.items[4].quantity++;
  await x.reply(v);assert.equal(x.adopted.length,0);assert.ok(x.btn('核对收据'));
});
