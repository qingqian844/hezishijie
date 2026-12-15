'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const legacy=path.join(__dirname,'../public/legacy'),read=file=>fs.readFileSync(path.join(legacy,file),'utf8'),settle=()=>new Promise(setImmediate);
const modules=['local-mobile.js','local-api.js','local-shell.js','local-auth.js','local-server.js'];

class Events {
  constructor(){this.events=new Map();}
  addEventListener(type,fn){const list=this.events.get(type)||[];list.push(fn);this.events.set(type,list);}
  removeEventListener(type,fn){this.events.set(type,(this.events.get(type)||[]).filter(value=>value!==fn));}
  dispatchEvent(event){event.target??=this;event.preventDefault??=()=>{};event.stopPropagation??=()=>{};const results=[];if(this['on'+event.type])results.push(this['on'+event.type](event));for(const fn of this.events.get(event.type)||[])results.push(fn(event));return Promise.all(results);}
}
class Element extends Events {
  constructor(tag='div',owner){super();this.tagName=tag;this.ownerDocument=owner;this.children=[];this.parentNode=null;this.id='';this.dataset={};this.style={};this.attributes={};this.value='';this.checked=false;this.textContent='';this.offsetHeight=36;this.classes=new Set();this.classList={add:(...values)=>values.forEach(value=>this.classes.add(value)),remove:(...values)=>values.forEach(value=>this.classes.delete(value)),contains:value=>this.classes.has(value),toggle:(value,on)=>on?this.classes.add(value):this.classes.delete(value)};}
  set className(value){this.classes=new Set(String(value).split(/\s+/).filter(Boolean));}get className(){return [...this.classes].join(' ');}
  get isConnected(){return this===this.ownerDocument?.documentElement||!!this.parentNode?.isConnected;}
  appendChild(node){node.remove();node.parentNode=this;this.children.push(node);return node;}append(...nodes){nodes.forEach(node=>this.appendChild(node));}
  remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(node=>node!==this);this.parentNode=null;}
  setAttribute(key,value){this.attributes[key]=String(value);if(key==='id')this.id=String(value);}getAttribute(key){return this.attributes[key]??null;}
  matches(selector){return selector[0]==='#'?this.id===selector.slice(1):selector[0]==='.'?this.classes.has(selector.slice(1)):this.tagName===selector;}
  querySelectorAll(selector){const tokens=selector.trim().split(/\s+/);if(tokens.length>1){const first=this.querySelector(tokens.shift());return first?first.querySelectorAll(tokens.join(' ')):[];}const result=[];for(const child of this.children){if(child.matches(selector))result.push(child);result.push(...child.querySelectorAll(selector));}return result;}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  closest(selector){for(let node=this;node;node=node.parentNode)if(node.matches(selector))return node;return null;}
  click(){return this.dispatchEvent({type:'click',target:this});}
  focus(){this.ownerDocument.activeElement=this;}
  getContext(){return new Proxy({},{get:()=>()=>{},set:()=>true});}
  async requestFullscreen(){this.ownerDocument.metrics.fullscreenRequests.push(this);this.ownerDocument.fullscreenElement=this;await this.ownerDocument.dispatchEvent({type:'fullscreenchange'});}
}
class Document extends Events {
  constructor(){super();this.readyState='loading';this.activeElement=null;this.fullscreenElement=null;this.metrics={fullscreenRequests:[],fullscreenExits:0};this.documentElement=new Element('html',this);this.head=new Element('head',this);this.body=new Element('body',this);this.documentElement.append(this.head,this.body);}
  createElement(tag){return new Element(tag,this);}getElementById(id){return this.documentElement.querySelector('#'+id);}querySelector(selector){return this.documentElement.querySelector(selector);}querySelectorAll(selector){return this.documentElement.querySelectorAll(selector);}
  async exitFullscreen(){this.metrics.fullscreenExits++;this.fullscreenElement=null;await this.dispatchEvent({type:'fullscreenchange'});}
}
function location(address){let current=new URL(address);const navigations=[];return {navigations,get href(){return current.href;},set href(value){current=new URL(value,current);navigations.push(current.href);},get origin(){return current.origin;},get pathname(){return current.pathname;},get search(){return current.search;},get hash(){return current.hash;},assign(value){this.href=value;},replace(value){this.href=value;},history(value){current=new URL(value,current);}};}
function add(document,tag,id,parent=document.body){const node=document.createElement(tag);node.id=id||'';parent.appendChild(node);return node;}
function makeHarness({address='https://hezi.kuocai.cn/legacy/mobile.html?view=login&mobile=1',authenticated=false,phone=true,shell=true}={}){
  const storage=new Map(),requests=[],dialogs=[],loadings=[],histories=[],locks=[],frames=[],timers=new Map();let serial=0,profile=authenticated?{account:'1234567',name:'隔离测试',server:1,scene:'coffee2',revision:1,coins:3000,inventory:{caps:[],transports:[],items:[]},outfit:{hat:'default'}}:null;
  function network(url,options={}){const endpoint=new URL(url,'https://hezi.kuocai.cn').pathname,row={endpoint,options};requests.push(row);if(endpoint==='/api/session')return Promise.resolve({ok:!!profile,status:profile?200:401,json:async()=>profile?{profile}:{code:'LOGIN_REQUIRED',message:'请先登录'}});return new Promise((resolve,reject)=>{row.resolve=(data={profile})=>{if(data.profile)profile=data.profile;resolve({ok:true,status:200,json:async()=>data});};row.fail=(code='LOGIN_FAILED',message='请求被拒绝',status=403)=>resolve({ok:false,status,json:async()=>({code,message})});row.reject=reject;});}
  function windowFor(url,document){const root=new Events();Object.assign(root,{document,location:location(url),innerWidth:390,innerHeight:844,navigator:{userAgent:phone?'iPhone':'Desktop',maxTouchPoints:phone?5:0},screen:{width:phone?390:1440,height:phone?844:900,orientation:{type:'portrait-primary',lock:async value=>locks.push(value)}},matchMedia:()=>({matches:phone}),URL,URLSearchParams,AbortController,Promise,console,queueMicrotask,fetch:network,CustomEvent:class{constructor(type,options={}){this.type=type;this.detail=options.detail;}},getComputedStyle:()=>({paddingLeft:'0',paddingRight:'0',paddingTop:'0',paddingBottom:'0'}),requestAnimationFrame:fn=>{const id=++serial;frames.push({id,fn});return id;},cancelAnimationFrame:()=>{},setTimeout:(fn,ms)=>{const id=++serial;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id),alert:message=>dialogs.push(message),localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,String(value)),removeItem:key=>storage.delete(key)},postMessage(){}});root.window=root;root.self=root;root.parent=root;root.top=root;root.history={replaceState(state,title,next){histories.push(next);root.location.history(next);}};root.visualViewport=new Events();Object.assign(root.visualViewport,{width:390,height:844,offsetLeft:0,offsetTop:0});root.swal=(...args)=>{dialogs.push(args);return Promise.resolve(null);};root.swal.stopLoading=()=>{};root.BoxLoading={assetGroups:{login:['login-art'],server:['server-art'],gameEntry:['game-entry']},run(options){const row={options};loadings.push(row);if(!options.onComplete)return Promise.resolve({ok:true});return new Promise((resolve,reject)=>{row.complete=()=>{options.onComplete({ok:true});resolve({ok:true});};row.fail=error=>reject(error);});}};return vm.createContext(root);}
  const document=new Document(),top=windowFor(address,document),wrapper=add(document,'div','gameWrapper'),frame=add(document,'iframe','',wrapper),controls=add(document,'div','videoControl'),paragraph=add(document,'p','',controls);
  for(const id of ['online_box','fullscreen','zoomIn','zoomOut','logout']){const button=add(document,'button',id,paragraph);if(id==='online_box')add(document,'b','',button);}
  const disclaimer=add(document,'p','disclaimer'),close=add(document,'span','',disclaimer);close.className='close';
  const assignments=[];let frameSource='about:blank';Object.defineProperty(frame,'src',{get:()=>frameSource,set:value=>{frameSource=new URL(value,top.location.href).href;assignments.push(frameSource);}});
  function execute(context,file){assert.ok(modules.includes(file));vm.runInContext(read(file),context,{filename:file});}
  execute(top,'local-mobile.js');execute(top,'local-api.js');if(shell)execute(top,'local-shell.js');
  function child({page=frame.src,marker=true,origin,host=top,nested=false,auth=true}={}){
    const childDocument=new Document(),url=new URL(page==='about:blank'?'login.html':page,top.location.href);if(origin){const alternate=new URL(origin);url.protocol=alternate.protocol;url.host=alternate.host;}
    const root=windowFor(url.href,childDocument);root.parent=host;root.top=nested?top:host;root.frameElement=marker?frame:new Element('iframe',document);if(marker)root.frameElement.dataset.boxMobileFrame='1';
    frame.contentWindow=root;frame.contentDocument=childDocument;
    let attempts=0;
    root.BoxCaptcha={createGate:()=>({warm:async()=>{},run:async()=>({proof:'fixture-'+(++attempts)}),reset(){},destroy(){}})};
    const login=add(childDocument,'form','loginContainer');add(childDocument,'p','login-status',login);for(const id of ['accountTxt','passwordTxt','rememberMe','regsiterBtn','findPassword','starBtn'])add(childDocument,id.endsWith('Txt')?'input':'button',id,login);
    const serverList=add(childDocument,'ul','serverList',login);for(let index=0;index<3;index++)add(childDocument,'li','',serverList);for(const id of ['serverNumber','serverNumbers','recommend','submitBtn','prePage','nextPage'])add(childDocument,id==='serverNumbers'?'canvas':'button',id,login);
    execute(root,'local-mobile.js');if(auth)execute(root,'local-api.js');return {root,document:childDocument,execute:file=>execute(root,file),get:id=>childDocument.getElementById(id),submit:()=>login.dispatchEvent({type:'submit'}),ready:()=>frame.dispatchEvent({type:'load'})};
  }
  return {top,document,wrapper,frame,controls,assignments,requests,dialogs,loadings,histories,locks,child,execute,async flush(){await settle();while(frames.length){const batch=frames.splice(0);batch.forEach(row=>row.fn());}await settle();},get profile(){return profile;}};
}
const pathname=value=>new URL(value).pathname;
function stable(e,viewport){assert.equal(e.document.fullscreenElement,viewport);assert.equal(e.document.getElementById('box-mobile-viewport'),viewport);assert.equal(e.document.querySelector('#gameWrapper iframe'),e.frame);assert.equal(e.document.getElementById('gameWrapper'),e.wrapper);assert.equal(e.document.metrics.fullscreenRequests.length,1);assert.equal(e.top.location.navigations.length,0);}

test('real auth and station modules keep one fullscreen viewport and frame through failures, duplicate submissions, loading and login to game',async()=>{
  const e=makeHarness();await e.flush();assert.equal(pathname(e.frame.src),'/legacy/login.html');const viewport=e.document.getElementById('box-mobile-viewport');assert.ok(viewport);assert.equal(e.document.metrics.fullscreenRequests.length,0);await e.document.getElementById('fullscreen').click();stable(e,viewport);
  const login=e.child();login.execute('local-auth.js');login.get('accountTxt').value='1234567';login.get('passwordTxt').value='isolated-fixture-password';
  const first=login.submit();login.submit();login.submit();await e.flush();assert.equal(e.requests.filter(row=>row.endpoint==='/api/login').length,1);assert.equal(pathname(e.frame.src),'/legacy/login.html');e.requests.find(row=>row.endpoint==='/api/login').fail('INVALID_PASSWORD','密码错误');await first;await e.flush();stable(e,viewport);
  const retry=login.submit();await e.flush();const logins=e.requests.filter(row=>row.endpoint==='/api/login');assert.equal(logins.length,2);assert.deepEqual(JSON.parse(logins[0].options.body).captcha,{proof:'fixture-1'});assert.deepEqual(JSON.parse(logins[1].options.body),{account:'1234567',password:'isolated-fixture-password',captcha:{proof:'fixture-2'}});logins[1].resolve({profile:{account:'1234567',name:'隔离测试',server:1,scene:'coffee2',revision:1,coins:3000,inventory:{caps:[],transports:[],items:[]},outfit:{hat:'default'}}});await retry;await e.flush();
  const serverLoading=e.loadings.find(row=>row.options.assets[0]==='server-art');assert.ok(serverLoading?.complete);await login.submit();assert.equal(e.requests.filter(row=>row.endpoint==='/api/login').length,2);assert.equal(pathname(e.frame.src),'/legacy/login.html');serverLoading.complete();await e.flush();assert.equal(pathname(e.frame.src),'/legacy/server.html');assert.equal(login.root.location.navigations.length,0);stable(e,viewport);
  const server=e.child();server.execute('local-server.js');const station=server.get('recommend').click();server.get('recommend').click();await e.flush();let stations=e.requests.filter(row=>row.endpoint==='/api/station');assert.equal(stations.length,1);stations[0].fail('STATION_FAILED','站台连接失败');await station;await e.flush();assert.equal(pathname(e.frame.src),'/legacy/server.html');stable(e,viewport);
  const second=server.get('recommend').click();await e.flush();stations=e.requests.filter(row=>row.endpoint==='/api/station');assert.equal(stations.length,2);assert.deepEqual(JSON.parse(stations[1].options.body),{server:1});stations[1].resolve({profile:{...e.profile,server:1,revision:2}});await second;await e.flush();const gameLoading=e.loadings.find(row=>row.options.assets[0]==='game-entry');assert.ok(gameLoading?.complete);await server.get('recommend').click();assert.equal(e.requests.filter(row=>row.endpoint==='/api/station').length,2);assert.equal(pathname(e.frame.src),'/legacy/server.html');gameLoading.complete();await e.flush();assert.equal(pathname(e.frame.src),'/legacy/game.html');assert.equal(server.root.location.navigations.length,0);stable(e,viewport);assert.deepEqual(e.locks,['landscape']);
});

test('navigation accepts the mounted shell and its marked same-origin direct child, and rejects unsafe or unrelated callers without side effects',async()=>{
  const e=makeHarness({authenticated:true});await e.flush();assert.equal(typeof e.top.BoxMobile.navigate,'function');const child=e.child();const before=e.assignments.length;
  for(const target of ['https://example.net/legacy/game.html','javascript:alert(1)','/outside/game.html','/legacy/canvas/game.html','/legacy/mobile.html','/legacy/not-found.html'])assert.equal(child.root.BoxMobile.navigate(target),false,target);
  assert.equal(e.assignments.length,before);assert.equal(e.top.location.navigations.length,0);assert.equal(e.document.metrics.fullscreenRequests.length,0);
  const unmarked=e.child({marker:false});assert.equal(unmarked.root.BoxMobile.navigate('game.html'),false);const external=e.child({origin:'https://example.net'});assert.equal(external.root.BoxMobile.navigate('/legacy/game.html'),false);const detached=makeHarness({shell:false,authenticated:true});assert.equal(detached.top.BoxMobile.navigate('game.html'),false);
  const nested=e.child({host:unmarked.root,nested:true});assert.equal(nested.root.BoxMobile.navigate('game.html'),false);const direct=e.child();assert.equal(direct.root.BoxMobile.navigate('index.html?select=1&scene=3&keep=target#gate'),true);assert.equal(pathname(e.frame.src),'/legacy/server.html');const target=new URL(e.frame.src);assert.equal(target.searchParams.get('scene'),'3');assert.equal(target.searchParams.get('keep'),'target');assert.equal(target.hash,'#gate');assert.equal(e.document.metrics.fullscreenRequests.length,0);
});

test('all supported routes normalize inside the existing frame and preserve explicit scene, query and hash without automatic fullscreen',async()=>{
  const e=makeHarness({address:'https://hezi.kuocai.cn/legacy/mobile.html?view=login&mobile=1&saved=parent#original',authenticated:true});await e.flush();const frame=e.frame,viewport=e.document.getElementById('box-mobile-viewport');
  for(const [address,page] of [['index.html?select=1','server'],['index.html?login=1','login'],['index.html?view=login','login'],['index.html?view=server','server'],['index.html?view=game','game'],['index.html','game'],['login.html','login'],['server.html','server'],['game.html?scene=coffee2&other=%E4%B8%AD%E6%96%87#room','game']]){
    assert.equal(e.top.BoxMobile.navigate(address),true);assert.equal(pathname(e.frame.src),'/legacy/'+page+'.html');assert.equal(e.frame,frame);assert.equal(e.document.getElementById('box-mobile-viewport'),viewport);const target=new URL(e.frame.src);assert.equal(target.searchParams.has('view'),false);assert.equal(target.searchParams.has('select'),false);assert.equal(target.searchParams.has('login'),false);
  }
  const target=new URL(e.frame.src),top=new URL(e.top.location.href);assert.equal(target.searchParams.get('scene'),'coffee2');assert.equal(target.searchParams.get('other'),'中文');assert.equal(target.hash,'#room');assert.equal(top.searchParams.get('saved'),'parent');assert.equal(top.searchParams.get('mobile'),'1');assert.equal(top.searchParams.get('view'),'game');assert.equal(top.searchParams.get('scene'),'coffee2');assert.equal(top.hash,'#room');e.top.BoxMobile.navigate('game.html');assert.equal(new URL(e.frame.src).searchParams.has('scene'),false);assert.equal(new URL(e.top.location.href).searchParams.has('scene'),false);assert.equal(e.document.metrics.fullscreenRequests.length,0);assert.equal(e.top.location.navigations.length,0);
});

test('mobile shared shell boots login without authentication and restores authenticated server/game deep links',async()=>{
  for(const [query,page] of [['view=login','login'],['view=server','server'],['view=game','game'],['select=1','server']]){
    const e=makeHarness({address:'https://hezi.kuocai.cn/legacy/mobile.html?'+query+'&scene=coffee2&other=1#anchor',authenticated:page!=='login',phone:false});await e.flush();assert.equal(pathname(e.frame.src),'/legacy/'+page+'.html');assert.ok(e.document.getElementById('box-mobile-viewport'),'explicit mobile route must force mount even on desktop');const target=new URL(e.frame.src);assert.equal(target.searchParams.get('scene'),'coffee2');assert.equal(target.searchParams.get('other'),'1');assert.equal(target.hash,'#anchor');assert.equal(e.requests.filter(row=>row.endpoint==='/api/session').length,page==='login'?0:1);assert.equal(e.document.metrics.fullscreenRequests.length,0);
  }
});

test('only explicit shared-shell fullscreen controls enter or leave fullscreen, including F11',async()=>{
  const e=makeHarness();await e.flush();const viewport=e.document.getElementById('box-mobile-viewport');e.top.BoxMobile.navigate('server.html');await e.flush();assert.equal(e.document.metrics.fullscreenRequests.length,0);assert.deepEqual(e.locks,[]);let prevented=0;await e.document.dispatchEvent({type:'keydown',key:'F11',preventDefault(){prevented++;}});await e.flush();assert.equal(prevented,1);assert.deepEqual(e.locks,['landscape']);stable(e,viewport);await e.document.getElementById('fullscreen').click();assert.equal(e.document.fullscreenElement,null);assert.equal(e.document.metrics.fullscreenExits,1);assert.equal(e.document.metrics.fullscreenRequests.length,1);assert.deepEqual(e.locks,['landscape']);
});

test('shared-shell logout waits for the real API, stays in game on failure and returns to login inside the same fullscreen frame on success',async()=>{
  const e=makeHarness({address:'https://hezi.kuocai.cn/legacy/mobile.html?view=game&mobile=1&scene=coffee2&other=1#room',authenticated:true});await e.flush();
  const viewport=e.document.getElementById('box-mobile-viewport'),logout=e.document.getElementById('logout'),online=e.document.getElementById('online_box'),count=online.querySelector('b');
  assert.equal(pathname(e.frame.src),'/legacy/game.html');assert.equal(logout.hidden,false);assert.equal(online.hidden,false);
  const game=e.child(),presence={pageToken:'game-page',sequence:1,connected:true,server:1,total:17,online:2,room:1};game.root.BoxOnline={get counts(){return {...presence};}};await game.ready();await e.top.dispatchEvent({type:'message',origin:e.top.location.origin,source:game.root,data:{type:'box-world:online-count',...presence,count:17}});assert.equal(count.textContent,'17');
  await e.document.getElementById('fullscreen').click();await e.flush();stable(e,viewport);const gameURL=e.frame.src,assignments=e.assignments.length,history=e.histories.length;
  const failed=logout.click();await e.flush();let requests=e.requests.filter(row=>row.endpoint==='/api/logout');assert.equal(requests.length,1);assert.equal(requests[0].options.method,'POST');assert.equal(requests[0].options.credentials,'same-origin');assert.equal(requests[0].options.headers['Content-Type'],'application/json');assert.deepEqual(JSON.parse(requests[0].options.body),{});
  assert.equal(e.frame.src,gameURL);assert.equal(e.assignments.length,assignments);assert.equal(e.histories.length,history);assert.equal(logout.hidden,false);assert.equal(online.hidden,false);assert.equal(count.textContent,'17');stable(e,viewport);
  requests[0].fail('LOGOUT_FAILED','注销失败，请重试',503);await failed;await e.flush();assert.equal(e.dialogs.at(-1),'注销失败，请重试');assert.equal(e.frame.src,gameURL);assert.equal(e.assignments.length,assignments);assert.equal(e.histories.length,history);assert.equal(logout.hidden,false);assert.equal(online.hidden,false);assert.equal(count.textContent,'17');stable(e,viewport);
  const succeeded=logout.click();await e.flush();requests=e.requests.filter(row=>row.endpoint==='/api/logout');assert.equal(requests.length,2);assert.equal(requests[1].options.method,'POST');assert.deepEqual(JSON.parse(requests[1].options.body),{});assert.equal(e.frame.src,gameURL);assert.equal(e.assignments.length,assignments);stable(e,viewport);
  requests[1].resolve({ok:true});await succeeded;await e.flush();assert.equal(pathname(e.frame.src),'/legacy/login.html');assert.equal(e.assignments.length,assignments+1);assert.equal(logout.hidden,true);assert.equal(online.hidden,true);assert.equal(count.textContent,'—');assert.equal(new URL(e.top.location.href).searchParams.get('view'),'login');assert.equal(new URL(e.frame.src).searchParams.get('other'),'1');assert.equal(new URL(e.frame.src).searchParams.has('scene'),false);assert.equal(new URL(e.frame.src).hash,'#room');assert.equal(viewport.dataset.fullscreen,'1');assert.equal(e.document.metrics.fullscreenExits,0);stable(e,viewport);
});

test('both shells show whole-world totals and reject queued old-page, disconnected, malformed and unrelated count messages',async()=>{
  for(const [page,phone] of [['mobile',true],['index',false]]){
    const e=makeHarness({address:'https://hezi.kuocai.cn/legacy/'+page+'.html?view=game',authenticated:true,phone});await e.flush();
    const count=e.document.querySelector('#online_box b'),game=e.child();let snapshot={pageToken:'page-a',sequence:1,connected:true,server:1,total:3,online:2,room:1};game.root.BoxOnline={get counts(){return {...snapshot};}};
    const send=(data,options={})=>e.top.dispatchEvent({type:'message',origin:options.origin??e.top.location.origin,source:options.source??game.root,data:{type:'box-world:online-count',...data}});
    assert.equal(count.textContent,'—');await game.ready();assert.equal(count.textContent,'3','iframe load recovers a count published before its load event');
    const old={...snapshot};snapshot={...snapshot,sequence:2,total:4};await send(snapshot);assert.equal(count.textContent,'4');
    for(const data of [old,{...snapshot,total:-1},{...snapshot,total:'4'},{...snapshot,total:1},{...snapshot,total:Infinity},{...snapshot,pageToken:'old-document'},{...snapshot,online:99},{...snapshot,total:2}]){await send(data);assert.equal(count.textContent,'4');}
    await send(snapshot,{origin:'https://other.example'});await send(snapshot,{source:{}});assert.equal(count.textContent,'4');
    const beforeDisconnect={...snapshot};snapshot={...snapshot,sequence:3,connected:false,total:null,online:null,room:null};await send(snapshot);assert.equal(count.textContent,'—');await send(beforeDisconnect);assert.equal(count.textContent,'—');
    snapshot={pageToken:'page-b',sequence:1,connected:true,server:120,total:3,online:1,room:1};await send(snapshot);assert.equal(count.textContent,'—','a new document must finish loading before replacing the bound page');await game.ready();await send(snapshot);assert.equal(count.textContent,'3');await send(old);assert.equal(count.textContent,'3','a reused WindowProxy cannot revive the previous document');
    if(phone){e.top.BoxMobile.navigate('server.html');assert.equal(count.textContent,'—');await send(snapshot);assert.equal(count.textContent,'—');}
  }
});

test('desktop child navigation from station to game binds counts despite the retained iframe src attribute',async()=>{
  const e=makeHarness({address:'https://hezi.kuocai.cn/legacy/index.html?select=1',authenticated:true,phone:false});await e.flush();const server=e.child();await server.ready();
  const online=e.document.getElementById('online_box'),count=online.querySelector('b');assert.equal(online.hidden,true);assert.equal(count.textContent,'—');
  const originalSource=e.frame.src;server.root.location.href='game.html';let snapshot={pageToken:'desktop-game',sequence:0,connected:false,server:1,total:null,online:null,room:null};server.root.BoxOnline={get counts(){return {...snapshot};}};await server.ready();
  assert.equal(e.frame.src,originalSource);assert.equal(online.hidden,false);snapshot={...snapshot,sequence:1,connected:true,total:3,online:2,room:2};await e.top.dispatchEvent({type:'message',origin:e.top.location.origin,source:server.root,data:{type:'box-world:online-count',...snapshot}});assert.equal(count.textContent,'3');
  server.root.location.href='login.html';await server.ready();assert.equal(online.hidden,true);assert.equal(count.textContent,'—');
});

test('repeated login navigation from the shell and its marked child does not reload the existing login frame or leave fullscreen',async()=>{
  const e=makeHarness({address:'https://hezi.kuocai.cn/legacy/mobile.html?view=game&mobile=1&other=1#anchor',authenticated:true});await e.flush();const viewport=e.document.getElementById('box-mobile-viewport');await e.document.getElementById('fullscreen').click();
  const before=e.assignments.length;assert.equal(e.top.BoxMobile.navigate('login.html'),true);await e.flush();assert.equal(pathname(e.frame.src),'/legacy/login.html');assert.equal(e.assignments.length,before+1);const loginURL=e.frame.src,assignments=e.assignments.length;
  for(const address of ['login.html','index.html?view=login']){assert.equal(e.top.BoxMobile.navigate(address),true);await e.flush();assert.equal(e.frame.src,loginURL);assert.equal(e.assignments.length,assignments);stable(e,viewport);}
  const child=e.child();for(let attempt=0;attempt<2;attempt++){assert.equal(child.root.BoxMobile.navigate('login.html'),true);await e.flush();assert.equal(e.frame.src,loginURL);assert.equal(e.assignments.length,assignments);assert.equal(child.root.location.navigations.length,0);stable(e,viewport);}
  assert.equal(e.document.getElementById('logout').hidden,true);assert.equal(e.document.getElementById('online_box').hidden,true);assert.equal(viewport.dataset.fullscreen,'1');assert.equal(e.document.metrics.fullscreenExits,0);
});

test('an unauthenticated server deep link returns to login within its mounted frame',async()=>{
  const e=makeHarness({address:'https://hezi.kuocai.cn/legacy/mobile.html?view=server&mobile=1',authenticated:false});await e.flush();assert.equal(pathname(e.frame.src),'/legacy/login.html');assert.equal(e.top.location.navigations.length,0);assert.ok(e.document.getElementById('box-mobile-viewport'));assert.equal(e.document.metrics.fullscreenRequests.length,0);
});

test('legacy index links loaded inside the marked mobile iframe promote into a frame route without replacing the fullscreen shell',async()=>{
  const e=makeHarness({authenticated:true});await e.flush();const viewport=e.document.getElementById('box-mobile-viewport');await e.document.getElementById('fullscreen').click();
  for(const [address,page] of [['index.html?select=1&scene=3&other=1#dock','server'],['index.html?scene=matou&other=2#boat','game']]){
    const child=e.child({page:address});await child.ready();await e.flush();assert.equal(pathname(e.frame.src),'/legacy/'+page+'.html');const target=new URL(e.frame.src),input=new URL(address,e.top.location.href);assert.equal(target.searchParams.get('scene'),input.searchParams.get('scene'));assert.equal(target.searchParams.get('other'),input.searchParams.get('other'));assert.equal(target.hash,input.hash);assert.equal(child.root.location.navigations.length,0);stable(e,viewport);
  }
});

test('ordinary desktop auth retains its previous top-level navigation when no mobile controller handles the route',async()=>{
  const e=makeHarness({address:'https://hezi.kuocai.cn/legacy/login.html',phone:false,shell:false}),login=e.child({page:'login.html',marker:false});login.execute('local-auth.js');login.get('accountTxt').value='1234567';login.get('passwordTxt').value='isolated-fixture-password';const pending=login.submit();await e.flush();e.requests.find(row=>row.endpoint==='/api/login').resolve({profile:{account:'1234567',revision:1,server:1}});await pending;await e.flush();e.loadings.find(row=>row.options.assets[0]==='server-art').complete();await e.flush();assert.equal(e.top.location.navigations.length,1);assert.equal(new URL(e.top.location.href).pathname,'/legacy/index.html');assert.equal(new URL(e.top.location.href).searchParams.get('select'),'1');assert.equal(e.document.metrics.fullscreenRequests.length,0);assert.equal(e.document.getElementById('box-mobile-viewport'),null);
});

test('ordinary desktop framed station entry retains its established child navigation and top history cleanup',async()=>{
  const e=makeHarness({address:'https://hezi.kuocai.cn/legacy/index.html?select=1&scene=3&other=1',phone:false,authenticated:true});await e.flush();assert.equal(e.document.getElementById('box-mobile-viewport'),null);assert.equal(pathname(e.frame.src),'/legacy/server.html');const server=e.child({marker:false});server.execute('local-server.js');const pending=server.get('recommend').click();await e.flush();e.requests.find(row=>row.endpoint==='/api/station').resolve({profile:e.profile});await pending;await e.flush();e.loadings.find(row=>row.options.assets[0]==='game-entry').complete();await e.flush();assert.equal(pathname(server.root.location.href),'/legacy/game.html');assert.equal(server.root.location.navigations.length,1);assert.equal(e.top.location.navigations.length,0);assert.equal(new URL(e.top.location.href).searchParams.has('select'),false);assert.equal(new URL(e.top.location.href).searchParams.has('scene'),false);assert.equal(new URL(e.top.location.href).searchParams.get('other'),'1');assert.equal(e.document.metrics.fullscreenRequests.length,0);
});
