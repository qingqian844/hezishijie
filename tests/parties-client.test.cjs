const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-party.js'),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const account='7221234',guest='7220001',id=randomUUID(),base=Date.UTC(2026,11,14,7,23);
const row=(kind='public',patch={})=>({
  kind,id,mine:false,host:{account:guest,name:'<测试>'},server:20,scene:kind==='public'?'9':'home',
  place:kind==='public'?'昆塔山洞':'他的小家',title:kind==='public'?'精灵切磋':'Happy聚会活动',
  start:base+7*60000,end:base+37*60000,status:'soon',enrolled:0,checkedCount:0,joined:false,checked:false,...patch
});
const board=(kind='public',patch={})=>({
  account,kind,serverTime:base,day:Math.floor((base+28800000)/86400000),page:1,pages:1,total:1,quota:kind==='public'?1:3,
  remaining:kind==='public'?1:3,counts:{checkIns:12,public:1,private:13},duration:1800000,
  topics:kind==='public'?['精灵切磋','音乐舞会']:['Happy聚会活动','交换礼物盒活动'],
  places:kind==='public'?[{scene:'9',name:'昆塔山洞'},{scene:'1',name:'中央车站'}]:[{scene:'home',name:'我的小家'}],
  entries:[row(kind)],selected:null,...patch
});
const detail=(kind,values={})=>{const card=row(kind,values);return board(kind,{entries:[card],selected:card});};
function setup(scene='2'){
  let profile={account,server:1,scene,name:'测试'},now=0,timerId=0;
  const requests=[],adoptions=[],listeners={},timers=new Map(),intervals=new Map(),calls=[];
  const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
  function matches(node,selector){selector=selector.trim();if(selector[0]==='#')return node.id===selector.slice(1);if(selector[0]==='.')return node.className.split(/\s+/).includes(selector.slice(1));const data=selector.match(/^\[data-([\w-]+)(?:="([^"]*)")?\]$/);if(data){const key=data[1].replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase());return data[2]===undefined?node.dataset[key]!==undefined:node.dataset[key]===data[2];}if(selector==='[id]')return !!node.id;return node.tagName===selector||!node.disabled&&selector===node.tagName+':not(:disabled)';}
  class Element{
    constructor(tag){this.tagName=tag;this.id='';this.className='';this.children=[];this.parentNode=null;this.attributes={};this.dataset={};this.style={};this.events={};this._text='';this.value='';this.disabled=false;this.hidden=false;this.classList={add:(...names)=>{this.className=[...new Set([...this.className.split(/\s+/).filter(Boolean),...names])].join(' ');},remove:(...names)=>{this.className=this.className.split(/\s+/).filter(value=>!names.includes(value)).join(' ');}};}
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}
    set textContent(value){this._text=String(value);this.replaceChildren();}
    get isConnected(){let node=this;while(node.parentNode)node=node.parentNode;return node===body;}
    append(...nodes){for(const child of nodes){child.parentNode=this;this.children.push(child);}}
    replaceChildren(...nodes){for(const child of this.children)child.parentNode=null;this.children=[];this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;}
    setAttribute(key,value){this.attributes[key]=String(value);}
    getAttribute(key){return this.attributes[key]??null;}
    removeAttribute(key){delete this.attributes[key];if(key==='id')this.id='';}
    addEventListener(type,fn){(this.events[type]??=[]).push(fn);}
    querySelectorAll(selector){return descendants(this).filter(child=>selector.split(',').some(part=>matches(child,part)));}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    contains(node){return node===this||descendants(this).includes(node);}
    focus(){document.activeElement=this;}
    fire(type,options={}){for(const fn of this.events[type]||[])fn({target:this,preventDefault(){},stopPropagation(){},...options});}
    click(){if(!this.disabled)this.fire('click');}
  }
  const body=new Element('body'),map=new Element('div');map.id='mapContainer';body.append(map);
  const top=new Element('button');top.id='tbParty';map.append(top);
  const document={body,activeElement:body,getElementById:id=>body.querySelector('#'+id),querySelector:s=>body.querySelector(s),createElement:tag=>new Element(tag)};
  function emit(type,detail){for(const fn of listeners[type]||[])fn({detail});}
  const context={document,console,Date,crypto:{randomUUID},performance:{now:()=>now},BoxScenes:{current:scene},
    BoxGame:{travelTo:id=>{calls.push(id);return true;}},
    BoxSocial:{visit(a,room,guard){if(!guard.isCurrent())return false;calls.push({a,room,station:guard.station});return true;}},
    BoxOnline:{ready:true,room:{scene,server:1,owner:''},rejoin(){calls.push('rejoin');}},
    addEventListener(type,fn){(listeners[type]??=[]).push(fn);},
    setTimeout(fn,delay){timers.set(++timerId,{fn,delay});return timerId;},clearTimeout:id=>timers.delete(id),setInterval(fn,delay){intervals.set(++timerId,{fn,delay});return timerId;},clearInterval:id=>intervals.delete(id),
    BoxAPI:{getProfile:()=>profile,adopt(value){if(value.account===profile.account&&Number.isInteger(value.revision)&&value.revision<profile.revision)return profile;profile=value;adoptions.push(value);emit('box:profile',value);return profile;},request:(url,options={})=>new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}))}};
  context.window=context;vm.runInNewContext(source,context);
  return {context,requests,timers,intervals,api:context.BoxParty,top,get:s=>document.querySelector(s),emit,calls,
    button:label=>body.querySelectorAll('button').find(b=>b.textContent===label||b.getAttribute('aria-label')===label),
    click(label){const b=this.button(label);assert.ok(b,label+' absent');b.click();},
    async resolve(value,index=-1){requests.at(index).resolve(value);await settle();},
    async open(value=board()){top.click();await this.resolve(value);},
    refresh(){for(const t of intervals.values())t.fn();},
    async choose(kind='public',patch={}){this.get('.party-note').click();await this.resolve(detail(kind,patch));}
  };
}

require('./helpers/party-props-client.cjs')({setup,detail,id,account,guest,base,settle});

test('top button, episode 3 counters and memo, quiet refresh and rerender guards',async()=>{
  const f=setup();await f.open();
  assert.equal(f.requests[0].url,'/api/parties?kind=public&page=1');
  assert.match(f.get('.party-stats').textContent,/签到12次.*公共1次.*私人13次/);
  const first=f.get('.party-note');
  assert.match(first.textContent,/精灵切磋15:30即将开始20站台昆塔山洞<测试>/);
  f.refresh();assert.equal(f.get('.party-note'),first);
  await f.resolve(board('public',{serverTime:base+5000}));
  assert.equal(f.get('.party-note'),first);
  f.refresh();f.click('私人派对');assert.equal(f.get('.party-note'),null);
  await f.resolve(board('private'));await f.resolve(board(),-2);
  assert.match(f.get('.party-remaining').textContent,/3 次私人/);
  assert.match(f.get('.party-note').textContent,/Happy聚会活动/);
  f.click('关闭派对');assert.equal(f.get('.party-layer'),null);assert.equal(f.intervals.size,0);
  assert.equal(f.context.document.activeElement,f.top);
  assert.doesNotMatch(source,/innerHTML|localStorage|<iframe/);
});

test('RSVP and venue actions depend on the accepted session room and matching receipts',async()=>{
  const f=setup('9');await f.open();const values={server:1,start:base,end:base+1800000,status:'live'};
  await f.choose('public',values);
  const btn=f.button('我要报名'),before=f.requests.length;btn.click();btn.click();
  assert.equal(f.requests.length,before+1);
  assert.deepEqual({...f.requests.at(-1).options.body},{action:'join',id});
  await f.resolve({...detail('public',{...values,joined:true,enrolled:1}),receipt:{id,action:'join',replayed:false},message:'报名成功'});
  assert.ok(f.button('取消报名'));
  f.click('派对签到');
  const signed={...detail('public',{...values,joined:true,enrolled:1,checked:true,checkedCount:1}),receipt:{id,action:'checkIn',replayed:false}};
  await f.resolve({...signed,receipt:{...signed.receipt,id:randomUUID()}});
  assert.equal(f.get('.party-stamped'),null);
  assert.match(f.get('.party-notice').textContent,/回执/);
  await f.resolve(signed);
  assert.equal(f.get('.party-stamped').textContent,'已签到');assert.ok(!f.button('取消报名'));
  f.get('.party-layer').fire('keydown',{key:'Escape'});assert.ok(f.get('.party-note'));
  f.get('.party-layer').fire('keydown',{key:'Escape'});assert.equal(f.api.visible,false);
});

test('successful apply, no double-submit, stable retry id, and cancellation confirmation',async()=>{
  const f=setup();await f.open();f.refresh();f.click('我要举办');
  await f.resolve(board('public',{remaining:0}));
  const selectors=f.get('.party-detail').querySelectorAll('select');
  assert.equal(selectors.length,3);assert.equal(selectors[2].children.length,49);
  const first=selectors[2].children[1];assert.equal(first.textContent,'今天 15:30');
  selectors[2].value=first.value;selectors[2].fire('change');
  f.click('发布派对');
  const draft=f.requests.at(-1).options.body;
  assert.equal(draft.action,'host');assert.equal(draft.scene,'9');assert.equal(draft.start,base+420000);
  const requestId=draft.requestId;assert.ok(requestId);
  f.requests.at(-1).reject(Error('断线'));await settle();f.click('发布派对');
  assert.equal(f.requests.at(-1).options.body.requestId,requestId);
  const data=detail('public',{mine:true,host:{account,name:'测试'},server:1});
  await f.resolve({...data,remaining:0,receipt:{action:'host',id,replayed:true}});
  assert.ok(f.button('取消派对'));assert.ok(!f.button('我要报名'));
  f.click('取消派对');f.click('保留派对');f.click('取消派对');f.click('确认取消');
  assert.deepEqual({...f.requests.at(-1).options.body},{action:'cancel',id});
  await f.resolve({...board('public',{entries:[],remaining:0,total:0}),receipt:{action:'cancel',id,replayed:false}});
  assert.equal(f.get('.party-note'),null);assert.equal(f.button('我要举办').disabled,true);
});

test('cross-station travel revalidates the venue, never auto signs or follows a roaming host',async()=>{
  for(const kind of ['public','private']){
    const f=setup();f.api.open(kind,id);await f.resolve(detail(kind));
    f.click('换到 20 站前往');
    assert.match(f.requests.at(-1).url,/id=/);
    await f.resolve(detail(kind));
    const s=f.requests.at(-1);assert.equal(s.url,'/api/station');assert.equal(s.options.body.server,20);
    await f.resolve({profile:{account,server:20,scene:'2'}});
    assert.deepEqual(f.calls,['rejoin',kind==='public'?'9':{a:guest,room:'home',station:20}]);
    assert.equal(f.requests.length,3);assert.equal(f.api.visible,false);
    f.emit('pagehide');assert.equal(f.timers.size,0);assert.equal(f.get('.party-at-venue'),null);
  }
  const f=setup();await f.open();await f.choose();f.click('换到 20 站前往');
  f.click('关闭派对');await f.resolve(detail('public'));assert.deepEqual(f.calls,[]);
  const b=setup('dada');await b.open();await b.choose();
  assert.equal(b.button('换到 20 站前往'),undefined);assert.ok(b.button('我要报名'));
});

test('stale replies, missing host, invalid ids and logout cannot revive a closed screen',async()=>{
  const f=setup();await f.open(board('public',{account:guest}));
  assert.ok(f.button('重新读取'));assert.equal(f.get('.party-note'),null);
  f.click('重新读取');await f.resolve(board('public',{entries:[row('public',{id:'no'})]}));
  assert.ok(f.button('重新读取'));f.click('重新读取');await f.resolve(board());
  f.get('.party-note').click();await f.resolve(board('public',{entries:[],total:0}));
  assert.match(f.get('.party-notice').textContent,/不可见/);assert.equal(f.get('.party-detail'),null);
  f.click('刷新');f.emit('box:logout');await f.resolve(board());assert.equal(f.api.visible,false);
  f.top.click();f.context.BoxAPI.adopt({account:guest,server:1});await f.resolve(board());
  assert.equal(f.api.visible,false);
});

function meetSetup(){
  const trial=setup('9'),c=trial.context;
  const pals=Array.from({length:4},(_,i)=>({account:'722000'+(i+1),name:'桃花'+i,id:'seedBaby'}));
  const state={self:{instanceId:'water',name:'水滴宝宝'},friends:pals,opened:[]};
  const card=detail('public',{title:'精灵联谊',server:1,start:base,end:base+1800000,status:'live'});
  card.topics.push('精灵联谊');
  c.BoxCompanions={follower:()=>state.self,openSpirits:(id,o)=>state.opened.push(o.bag)};
  c.BoxOnline.spiritFriends=()=>state.friends;
  c.CustomEvent=class{constructor(type,{detail}){this.type=type;this.detail=detail;}};
  c.dispatchEvent=e=>state.opened.push([e.type,e.detail.account]);
  return {trial,c,state,card};
}
test('公共联谊只从现场卡片主动看好友精灵，不代报名、签到或发出邀请',async()=>{
  const {trial:f,state,card}=meetSetup();
  f.api.open('public',id);await f.resolve(card);
  assert.equal(f.get('.party-pals').children.length,3);
  assert.ok(f.button('上一组').disabled);f.click('下一组');
  assert.ok(f.button('下一组').disabled);assert.equal(f.get('.party-pals').children.length,1);
  assert.deepEqual(state.opened,[]);assert.equal(f.requests.length,1);
  f.click('查看 桃花3 的精灵名片');
  assert.deepEqual(state.opened,[['box:spiritinspect','7220004']]);
  assert.equal(f.api.visible,false);assert.equal(f.requests.length,1);
});
test('离场或收回时原名片失效，没有跟随精灵可进背包，自行决定带谁',async()=>{
  const {trial:f,state,card}=meetSetup();
  f.api.open('public',id);await f.resolve(card);
  const talk=f.button('查看 桃花0 的精灵名片');
  state.friends=[];talk.click();await f.resolve(card);
  assert.match(f.get('.party-meet').textContent,/没看到/);
  assert.equal(f.get('.party-pal'),null);assert.deepEqual(state.opened,[]);
  state.self=null;f.refresh();await f.resolve(card);
  f.context.BoxCompanions.visible=true;
  f.click('打开精灵背包');assert.deepEqual(state.opened,[true]);assert.equal(f.api.visible,false);
  const back=f.button('回联谊场');assert.equal(back.hidden,true);back.click();assert.equal(f.api.visible,false);
  f.context.BoxCompanions.visible=false;state.self={instanceId:'sprout',name:'种子娃娃'};
  [...f.timers.values()].at(-1).fn();assert.equal(back.hidden,false);back.click();
  assert.equal(f.button('回联谊场'),undefined);assert.equal(f.api.visible,true);
  assert.ok(f.requests.at(-1).url.endsWith('&id='+id));await f.resolve(card);assert.ok(f.button('再找找'));
});
test('不在场、未开场、重连中和普通派对均不展示联谊好友，静默刷新可看到到场和离场',async()=>{
  const {trial:f,c,card}=meetSetup();f.api.open('public',id);
  const early={...card,selected:{...card.selected,start:base+1,end:base+1800001,status:'soon'}};
  await f.resolve(early);assert.equal(f.get('.party-pal'),null);
  c.BoxOnline.ready=false;f.refresh();await f.resolve(card);assert.equal(f.get('.party-pal'),null);
  c.BoxOnline.ready=true;c.BoxOnline.room.server=2;f.refresh();await f.resolve(card);assert.equal(f.get('.party-pal'),null);
  c.BoxOnline.room.server=1;f.refresh();await f.resolve(card);assert.ok(f.get('.party-pal'));
  const stale=f.button('查看 桃花0 的精灵名片');
  c.BoxOnline.ready=false;f.refresh();await f.resolve(card);
  assert.equal(f.get('.party-pal'),null);stale.click();assert.ok(f.api.visible);
  c.BoxOnline.ready=true;
  f.refresh();await f.resolve(detail('public',{title:'音乐舞会',server:1,start:base,end:base+1800000,status:'live'}));
  assert.equal(f.get('.party-meet'),null);
});

function duelSetup(){
  const {trial,c,state}=meetSetup(),card=detail('public',{server:1,start:base,end:base+1800000,status:'live'});
  state.rivals=[{account:'7220008',name:'远山',id:'dropBaby',appearance:2,evolutionStage:1}];
  c.BoxOnline.spiritRivals=()=>state.rivals;
  return {trial,c,state,card};
}

test('精灵切磋主题显示同场对手，互非好友也能看名片，查看不等于邀请或自动签到',async()=>{
  const {trial:f,card,state}=duelSetup();
  f.api.open('public',id);await f.resolve(card);
  const panel=f.get('.party-meet');
  assert.equal(panel.dataset.mode,'duel');assert.equal(panel.getAttribute('aria-label'),'同场切磋');
  assert.match(panel.textContent,/胜方精灵得 50 经验/);assert.doesNotMatch(panel.textContent,/好友|联谊|桃花/);
  assert.equal(f.get('.party-pals').children.length,1);
  assert.deepEqual(state.opened,[]);assert.equal(f.requests.length,1);
  f.click('查看 远山 的精灵名片');
  assert.deepEqual(state.opened,[['box:spiritinspect','7220008']]);assert.equal(f.api.visible,false);
  assert.equal(f.requests.length,1);
});

test('切磋卡不显示异地玩家，换装、换站或离场后旧按钮失效，重新到场只列新名片',async()=>{
  const {trial:f,c,card,state}=duelSetup();
  f.api.open('public',id);
  const soon={...card,selected:{...card.selected,status:'soon',start:base+100,end:base+1800100}};
  await f.resolve(soon);assert.equal(f.get('.party-pal'),null);
  c.BoxOnline.room.server=20;f.refresh();await f.resolve(card);assert.equal(f.get('.party-pal'),null);
  c.BoxOnline.room.server=1;f.refresh();await f.resolve(card);
  const name='查看 远山 的精灵名片',old=f.button(name);
  state.rivals=[{...state.rivals[0],appearance:1}];old.click();await f.resolve(card);
  assert.deepEqual(state.opened,[]);assert.ok(f.button(name));
  const before=f.button(name);state.rivals=[];before.click();await f.resolve(card);
  assert.deepEqual(state.opened,[]);assert.ok(f.button('再找找'));assert.equal(f.get('.party-pal'),null);
  state.rivals=state.friends;
  f.refresh();await f.resolve(card);f.click('下一组');assert.ok(f.button('查看 桃花3 的精灵名片'));
  state.rivals=state.friends.slice(0,1);f.refresh();await f.resolve(card);
  assert.ok(f.button('查看 桃花0 的精灵名片'));assert.equal(f.button('下一组'),undefined);
  c.BoxOnline.ready=false;f.click('查看 桃花0 的精灵名片');await f.resolve(card);
  assert.deepEqual(state.opened,[]);assert.equal(f.get('.party-pal'),null);
});

test('切磋场缺跟随精灵可去背包，回原卡仍需自行查看，联谊主题不借用公开名单',async()=>{
  const {trial:f,c,card,state}=duelSetup();
  state.self=null;f.api.open('public',id);await f.resolve(card);
  assert.ok(!f.get('.party-pal'));f.click('打开精灵背包');
  assert.deepEqual(state.opened,[true]);assert.equal(f.button('回联谊场'),undefined);
  state.self={instanceId:'one',name:'种子娃娃'};f.click('回切磋场');await f.resolve(card);
  assert.ok(f.button('查看 远山 的精灵名片'));assert.equal(f.requests.length,2);
  state.friends=[];const greeting=meetSetup().card;
  f.refresh();await f.resolve(greeting);
  assert.equal(f.get('.party-meet').dataset.mode,'meet');assert.equal(f.get('.party-pal'),null);
  assert.deepEqual(state.opened,[true]);assert.ok(c.BoxOnline.ready);
});
