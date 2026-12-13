'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const legacy=path.join(__dirname,'../public/legacy'),read=name=>fs.readFileSync(path.join(legacy,name),'utf8'),settle=()=>new Promise(setImmediate);
const style=()=>({setProperty(name,value){this[name]=value;}});
class Element{
  constructor(tag='div'){this.tagName=tag;this.children=[];this.attributes={};this.dataset={};this.style=style();this.classes=new Set();this.classChanges=[];this.id='';this.textContent='';this.innerHTML='';this.isConnected=true;this.handlers=new Map();
    this.classList={add:(...v)=>v.forEach(x=>this.changeClass(x,true)),remove:(...v)=>v.forEach(x=>this.changeClass(x,false)),contains:x=>this.classes.has(x),toggle:(x,on)=>this.changeClass(x,on===undefined?!this.classes.has(x):on)};}
  changeClass(name,on){if(this.classes.has(name)!==!!on){this.classChanges.push([name,!!on]);if(on)this.classes.add(name);else this.classes.delete(name);}return !!on;}
  set className(value){this.classes=new Set(String(value).split(/\s+/).filter(Boolean));}get className(){return [...this.classes].join(' ');}
  set src(value){this.attributes.src=String(value);}get src(){return this.attributes.src;}
  append(...nodes){for(const n of nodes){n.parentNode=this;this.children.push(n);}}appendChild(node){this.append(node);return node;}
  replaceChildren(...nodes){this.children.forEach(n=>{n.parentNode=null;});this.children=[];this.append(...nodes);}
  setAttribute(name,value){this.attributes[name]=String(value);if(name==='id')this.id=String(value);if(name==='class')this.className=value;}
  getAttribute(name){return name==='id'?(this.id||null):this.attributes[name]??null;}
  removeAttribute(name){delete this.attributes[name];if(name==='id')this.id='';if(name==='style')this.style=style();}
  addEventListener(name,fn){this.handlers.set(name,fn);}removeEventListener(name){this.handlers.delete(name);}
  click(){return this.onclick?.({stopPropagation(){},preventDefault(){}});}
  matches(selector){return selector==='[id]'?!!this.id:selector[0]==='.'?this.classes.has(selector.slice(1)):selector[0]==='#'?this.id===selector.slice(1):this.tagName===selector;}
  querySelectorAll(selector){const choices=selector.split(',').map(s=>s.trim()),result=[];const visit=n=>{for(const c of n.children){if(choices.some(s=>c.matches(s)))result.push(c);visit(c);}};visit(this);return result;}
  querySelector(selector){const parts=selector.trim().split(/\s+/);if(parts.length>1)return this.querySelector(parts.shift())?.querySelector(parts.join(' '))||null;return this.querySelectorAll(selector)[0]||null;}
  remove(){this.isConnected=false;if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(n=>n!==this);this.parentNode=null;}
  cloneNode(deep){const clone=new Element(this.tagName);clone.id=this.id;clone.className=this.className;clone.dataset={...this.dataset};clone.attributes={...this.attributes};Object.assign(clone.style,this.style);clone.textContent=this.textContent;clone.innerHTML=this.innerHTML;if(deep)this.children.forEach(n=>clone.append(n.cloneNode(true)));return clone;}
  get offsetWidth(){return 53;}getAnimations(){return [];}
}
function avatar(id){const el=new Element();el.id=id||'';el.className='sprite spring';el.dataset.dir='3';el.dataset.nativeGeometry='true';el.style.left='512px';el.style.top='400px';
  const top=new Element();top.className='moveTop';const wear=new Element();wear.className='wearBox';const box=new Element('svg');box.className='box';box.innerHTML='<g/>';top.append(wear,box);
  const bottom=new Element();bottom.className='moveBottom';const foot=new Element();foot.className='foot';bottom.append(foot);const name=new Element();name.className='name';bottom.append(name);
  const msg=new Element();msg.className='msg';msg.append(new Element('span'));const emoji=new Element();emoji.className='emojiBox';el.append(msg,top,bottom,emoji);return el;}
function environment({hat='default',movementSpeed=100,inventory={caps:[],transports:[],items:[]}}={}){
  const mine=avatar('move'),bp=avatar('bpAvatar'),container=new Element(),body=new Element(),head=new Element();container.append(mine);body.append(container,bp);
  const nodes=new Map([['#move',mine],['#bpAvatar',bp],['#mapContainer',container],['#me',mine.querySelector('.box')],['#bpInfo .iAcc',new Element()]]),categories=Array.from({length:7},(_,i)=>Object.assign(new Element('li'),{title:'分类'+i})),tabs=['all','vip','normal'].map(filter=>Object.assign(new Element('button'),{dataset:{filter}}));
  function query(selector){if(nodes.has(selector))return nodes.get(selector);const parts=selector.split(' ');if(parts.length===2)return query(parts[0]).querySelector(parts[1]);const node=new Element();node.id=selector.slice(1);nodes.set(selector,node);return node;}
  const handlers=new Map(),timers=new Map(),intervals=new Map(),frames=new Map(),sockets=[],requests=[],responses=[],prompts=[],poses=new WeakMap();let counter=0,clock=2000000;
  const profile={account:'1001',name:'本人',server:1,scene:'coffee2',skin:'lightblue',coins:3000,outfit:{hat},movementSpeed,inventory};
  const actions={getPose:el=>poses.get(el)||null,stop(el){poses.delete(el);el.classList.remove('sitting','dancing','greeting');},tint(){},sit(el,skin,direction,options={}){poses.set(el,{kind:'sit',direction,startedAt:options.startedAt??clock});el.classList.add('sitting');},dance(el){poses.set(el,{kind:'dance',startedAt:clock});el.classList.add('dancing');},greet(el){poses.set(el,{kind:'greet',startedAt:clock});el.classList.add('greeting');}};
  class Socket{static OPEN=1;constructor(){this.readyState=0;this.sent=[];sockets.push(this);}send(value){this.sent.push(JSON.parse(value));}close(){this.readyState=3;this.onclose?.({code:1000});}receive(value){this.onmessage?.({data:JSON.stringify(value)});}}
  const document={body,head,documentElement:body,hidden:false,querySelector:query,querySelectorAll:s=>s==='#bpType li'?categories:s==='#backpackPic .bag-tab'?tabs:[],createElement:tag=>new Element(tag),addEventListener:(n,f)=>handlers.set('document:'+n,f),removeEventListener:n=>handlers.delete('document:'+n)};
  const context={document,console,queueMicrotask,CAP_PACKS:{},WebSocket:Socket,BoxAPI:{getProfile:()=>profile},BoxAvatarActions:actions,BoxScenes:{current:'coffee2'},location:{protocol:'http:',host:'local.test',origin:'http://local.test'},top:{location:{replace(){}}},performance:{now:()=>clock},getComputedStyle:el=>el.style,
    setTimeout(fn,ms){const id=++counter;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id),setInterval(fn){const id=++counter;intervals.set(id,fn);return id;},clearInterval:id=>intervals.delete(id),requestAnimationFrame(fn){const id=++counter;frames.set(id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id),
    fetch:async()=>({ok:true,status:200,json:async()=>Array(8).fill('<g/>')}),swal(config){prompts.push(config);return Promise.resolve(responses.shift()??false);},CustomEvent:class{constructor(type,value){this.type=type;this.detail=value.detail;}},addEventListener:(n,f)=>handlers.set(n,f),removeEventListener:n=>handlers.delete(n),dispatchEvent(){}};
  context.window=context;context.parent=context;context.top=context;
  vm.runInNewContext(read('local-inventory.js'),context);
  // Exercise the actual movement functions without mounting unrelated games.
  const game=read('local-game.js'),end=game.indexOf('  window.onSceneChanged=');assert.ok(end>0);
  vm.runInNewContext(game.slice(0,end)+'window.BoxGame={profile,moveTo,stop,face,usesSpring,currentScene:scene};})();',context);
  context.BoxInventory.init({getProfile:()=>context.BoxGame.profile,equipHat:id=>new Promise((resolve,reject)=>requests.push({id,resolve,reject}))});
  vm.runInNewContext(read('local-online.js'),context);
  const room={server:1,scene:'coffee2',owner:''},peer=(extra={})=>({account:'1002',name:'远端',skin:'yellow',x:512,y:400,direction:3,moving:false,hat:'default',...room,...extra});
  function connect(players=[]){context.BoxOnline.start({profile:context.BoxGame.profile});const socket=sockets.at(-1);socket.readyState=1;socket.receive({type:'ready',account:'1001'});socket.receive({type:'presence',self:{account:'1001',x:512,y:400,direction:3,...room},players,serverTime:2000000});return socket;}
  return {context,mine,bp,container,nodes,categories,timers,intervals,requests,responses,prompts,actions,room,peer,connect,profile:context.BoxGame.profile,remote:()=>container.children.find(n=>n.dataset.account==='1002'&&n.isConnected),setClock:value=>{clock=value;}};
}
const viewFiles=['teacup.png','transport/teacup-r.png','transport/teacup-r.png','transport/teacup-r.png','transport/teacup-t.png','transport/teacup-l.png','transport/teacup-l.png','transport/teacup-l.png'];

test('four runtime teacup PNGs retain the copied NW bytes',()=>{
  const expected={'teacup.png':'cab63ad4655bb337f2a03b1be208d72f923fff570b774d5ac513aaa3602088df','transport/teacup-l.png':'2365ca557d4b8c4770ee896707614cf6cf2de91174f807b046846b00c854ea26','transport/teacup-r.png':'4090259e9fe4954793919a5f6240f10615e7d281a7168d4f8e9d26c7d2752bd2','transport/teacup-t.png':'50a64cdc4b166d86ff0299f0510214b61c9d7cf038f892cf2b7952baee563621'};
  for(const [name,sha] of Object.entries(expected)){
    const bytes=fs.readFileSync(path.join(legacy,'canvas/mall/assets/wear',name));
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),sha);
    assert.equal(bytes.readUInt32BE(0),0x89504e47);
    const archival=path.join(__dirname,'../art-source/episode2-teacup/native-inputs/wear',name);
    if(fs.existsSync(archival))assert.deepEqual(bytes,fs.readFileSync(archival));
  }
});
test('both real IDs use the NW eight-direction registration without rewriting owned rows or profile IDs',()=>{
  for(const id of ['40034','teacup']){const e=environment({hat:id,inventory:{transports:[[id,'飞翔的茶杯',0,'Infinity']]}}),before=JSON.stringify(e.profile);
    for(let dir=0;dir<8;dir++){const cfg=e.context.BoxInventory.applyHat(e.mine,id,dir);assert.equal(cfg.id,id);assert.equal(cfg.src,'canvas/mall/assets/wear/'+viewFiles[dir]);assert.equal(cfg.width,[0,4].includes(dir)?128:90);assert.equal(cfg.left,[0,4].includes(dir)?-37:dir>4?-12:-27);assert.equal(cfg.top,dir>4?-35:-30);assert.equal(e.mine.querySelector('.moveTop').style.paddingBottom,'25px');assert.equal(e.mine.querySelector('.foot').style.display,'none');assert.equal(e.mine.querySelector('.box').style.visibility,'hidden');}
    assert.equal(e.context.BoxInventory.describeHat(id,-1).src,e.context.BoxInventory.describeHat(id,7).src);assert.equal(JSON.stringify(e.profile),before);}
});
test('same outfit repaint and turns preserve the live pair and image nodes; unwear restores standing parts',()=>{
  const e=environment({hat:'40034'}),api=e.context.BoxInventory;api.applyHat(e.mine,'40034',0);const top=e.mine.querySelector('.moveTop'),bottom=e.mine.querySelector('.moveBottom'),wear=e.mine.querySelector('.wearBox'),img=wear.querySelector('img'),changes=top.classChanges.length+bottom.classChanges.length;
  img.classList.add('mirror');for(let dir=0;dir<8;dir++)api.applyHat(e.mine,'40034',dir);api.applyHat(e.mine,'teacup',7);assert.equal(wear.querySelector('img'),img);assert.equal(top.classChanges.length+bottom.classChanges.length,changes);assert.equal(img.style.transform,'none');assert.equal(e.mine.dataset.nativeTransport,'teacup-nw');
  api.applyHat(e.mine,'default');assert.equal(e.mine.dataset.nativeTransport,undefined);assert.equal(top.classList.contains('diveFloat'),false);assert.equal(bottom.classList.contains('dfFix'),false);assert.equal(top.style.paddingBottom,'');assert.equal(e.mine.querySelector('.foot').style.display,'');assert.equal(e.mine.querySelector('.box').style.visibility,'');assert.equal(wear.children.length,0);
  api.applyHat(e.mine,'40034');api.applyHat(e.mine,'not-owned-art');assert.equal(e.mine.dataset.nativeTransport,undefined);assert.equal(bottom.classList.contains('dfFix'),false);
});
test('static avatar recipients clear copied tea motion and padding without changing the live source',()=>{
  const e=environment({hat:'teacup'}),api=e.context.BoxInventory;api.applyHat(e.mine,'teacup');const sourceImage=e.mine.querySelector('.wearBox img'),sourceChanges=e.mine.querySelector('.moveTop').classChanges.length;
  for(const name of ['home-visitors-avatar','social-card-avatar','oath-avatar','appearance-avatar']){const clone=e.mine.cloneNode(true);clone.removeAttribute('id');clone.classList.add(name);api.applyHat(clone,'teacup',2);assert.equal(clone.dataset.nativeTransport,undefined);assert.equal(clone.querySelector('.moveTop').classList.contains('diveFloat'),false);assert.equal(clone.querySelector('.moveBottom').classList.contains('dfFix'),false);assert.equal(clone.querySelector('.moveTop').style.paddingBottom,'');}
  assert.equal(e.mine.dataset.nativeTransport,'teacup-nw');assert.equal(e.mine.querySelector('.wearBox img'),sourceImage);assert.equal(e.mine.querySelector('.moveTop').classChanges.length,sourceChanges);api.applyHat(e.bp,'40034');assert.equal(e.bp.dataset.nativeTransport,'teacup-nw');
});
test('canonical and alias tea movement honor authenticated 160px per second and never use the spring walker',()=>{
  for(const hat of ['40034','teacup']){const e=environment({hat,movementSpeed:160}),game=e.context.BoxGame;assert.equal(game.usesSpring(),false);game.moveTo(612,400);assert.equal(e.mine.style.transitionDuration,'0.625s');assert.equal(e.nodes.get('#mySpirit').style.transitionDuration,'0.625s');assert.equal(e.mine.classList.contains('spring'),false);assert.equal(e.mine.classList.contains('walkani'),false);assert.equal(e.mine.querySelector('.wearBox img').src,'canvas/mall/assets/wear/transport/teacup-r.png');e.mine.style.left='560px';game.stop();assert.equal(e.mine.style.left,'560px');assert.equal(e.mine.dataset.nativeTransport,'teacup-nw');assert.equal(e.mine.classList.contains('moving'),false);}
  const normal=environment();assert.equal(normal.context.BoxGame.usesSpring(),true);normal.context.BoxGame.moveTo(612,400);assert.equal(normal.mine.style.transitionDuration,'1s');
});
test('tea repaint does not overwrite a seated origin or other native action state',()=>{
  const e=environment({hat:'40034'}),api=e.context.BoxInventory,origin=123456;e.actions.sit(e.mine,'blue',3,{startedAt:origin});e.context.BoxGame.face(7);assert.equal(e.actions.getPose(e.mine).startedAt,origin);assert.equal(e.actions.getPose(e.mine).direction,7);assert.equal(e.mine.classList.contains('sitting'),true);
  for(const kind of ['dance','greet']){e.actions.stop(e.mine);e.actions[kind](e.mine);const pose=e.actions.getPose(e.mine);api.applyHat(e.mine,'40034',4);assert.equal(e.actions.getPose(e.mine),pose);assert.equal(e.mine.dataset.nativeTransport,'teacup-nw');}e.actions.stop(e.mine);assert.equal(e.mine.querySelector('.moveTop').classList.contains('diveFloat'),true);
});
test('peer cloning clears only the clone and both real IDs render the same directions as self',async t=>{
  const e=environment({hat:'40034'});e.context.BoxInventory.applyHat(e.mine,'40034',4);const sourceTop=e.mine.querySelector('.moveTop'),sourceImage=e.mine.querySelector('.wearBox img'),socket=e.connect([e.peer()]);t.after(()=>e.context.BoxOnline.close());await settle();let peer=e.remote();assert.equal(peer.dataset.nativeTransport,undefined);assert.equal(peer.querySelector('.moveBottom').classList.contains('dfFix'),false);assert.equal(peer.querySelector('.foot').style.display,'');
  assert.equal(e.mine.querySelector('.moveTop'),sourceTop);assert.equal(e.mine.querySelector('.wearBox img'),sourceImage);assert.equal(e.mine.dataset.nativeTransport,'teacup-nw');
  for(const hat of ['40034','teacup'])for(let direction=0;direction<8;direction++){socket.receive({type:'profile',player:e.peer({hat,direction})});peer=e.remote();assert.equal(peer.querySelector('.wearBox img').src,e.context.BoxInventory.describeHat(hat,(3-direction+8)%8).src);assert.equal(peer.classList.contains('spring'),false);assert.equal(peer.dataset.nativeTransport,'teacup-nw');}
  const img=peer.querySelector('.wearBox img'),changes=peer.querySelector('.moveTop').classChanges.length;socket.receive({type:'profile',player:e.peer({hat:'teacup',direction:7,skin:'green'})});assert.equal(peer.querySelector('.wearBox img'),img);assert.equal(peer.querySelector('.moveTop').classChanges.length,changes);
});
test('remote moves keep server tea speed independent from spring and room/close cleanup cannot affect self outfit',async t=>{
  const e=environment({hat:'40034',movementSpeed:160}),socket=e.connect([e.peer({hat:'40034',movementSpeed:160})]);t.after(()=>e.context.BoxOnline.close());await settle();const peer=e.remote();socket.receive({type:'move',...e.peer({hat:'40034',x:540,direction:1,moving:true,movementSpeed:160})});assert.equal(peer.style.transitionDuration,'0.175s');assert.equal(peer.classList.contains('walkani'),false);assert.equal(peer.classList.contains('spring'),false);assert.equal(peer.querySelector('.moveBottom').classList.contains('dfFix'),true);
  socket.receive({type:'profile',player:e.peer({hat:'default'})});assert.equal(peer.dataset.nativeTransport,undefined);assert.equal(peer.querySelector('.moveBottom').classList.contains('dfFix'),false);assert.equal(peer.querySelector('.box').style.visibility,'');socket.receive({type:'left',account:'1002'});assert.equal(peer.isConnected,false);assert.equal(e.remote(),undefined);
  e.context.BoxOnline.close();socket.receive({type:'profile',player:e.peer({hat:'40034'})});assert.equal(e.remote(),undefined);assert.equal(e.mine.dataset.nativeTransport,'teacup-nw');
});
test('owned transport preview preserves the exact request ID and refusal never equips self',async()=>{
  for(const id of ['40034','teacup']){const e=environment({inventory:{transports:[[id,'飞翔的茶杯',0,'Infinity']]}});await settle();e.categories[1].click();e.responses.push(true);const before=JSON.stringify(e.profile),click=e.nodes.get('#bpList').children[0].click();await settle();assert.equal(e.requests.length,1);assert.equal(e.requests[0].id,id);assert.equal(e.profile.outfit.hat,'default');assert.equal(e.mine.dataset.nativeTransport,undefined);e.requests[0].reject(new Error('拒绝装备'));await click;await settle();assert.equal(JSON.stringify(e.profile),before);assert.equal(e.bp.dataset.nativeTransport,undefined);assert.equal(e.mine.dataset.nativeTransport,undefined);}
});

test('F6 NW mirror turns keep the original GIF node and source assignment while preserving real IDs and action state',()=>{
  for(const id of ['f6','40004']){const e=environment({hat:id}),api=e.context.BoxInventory,before=JSON.stringify(e.profile);api.applyHat(e.mine,id,0);const img=e.mine.querySelector('.wearBox img');let assignments=0;
    Object.defineProperty(img,'src',{get(){return this.attributes.src;},set(value){assignments++;this.attributes.src=String(value);}});img.classList.add('mirror');e.actions.sit(e.mine,'blue',3,{startedAt:123456});const pose=e.actions.getPose(e.mine);
    for(const direction of [1,2,3,4,5,6,7,0]){const cfg=api.applyHat(e.mine,id,direction);assert.equal(cfg.id,id);assert.equal(!!cfg.mirror,[1,2,3].includes(direction));assert.equal(cfg.src,'canvas/mall/assets/wear/transport/f6.gif');assert.equal(cfg.width,140);assert.equal(cfg.top,-45);assert.equal(cfg.left,-48);assert.equal(cfg.paddingBottom,0);assert.equal(e.mine.querySelector('.wearBox img'),img);assert.equal(img.style.transform,[1,2,3].includes(direction)?'scaleX(-1)':'none');assert.equal(e.actions.getPose(e.mine),pose);}
    api.applyHat(e.mine,id,0);assert.equal(assignments,0);assert.equal(JSON.stringify(e.profile),before);assert.equal(e.mine.querySelector('.moveTop').style.paddingBottom,'');assert.equal(e.mine.querySelector('.box').style.visibility,'hidden');assert.equal(e.mine.querySelector('.foot').style.display,'none');
    const clone=e.mine.cloneNode(true);clone.removeAttribute('id');clone.classList.add('social-card-avatar');api.applyHat(clone,id,2);assert.equal(clone.dataset.nativeTransport,undefined);assert.equal(clone.querySelector('.moveTop').classList.contains('diveFloat'),false);assert.equal(clone.querySelector('.moveBottom').classList.contains('dfFix'),false);assert.equal(clone.querySelector('.moveTop').style.paddingBottom,'');assert.equal(e.mine.querySelector('.wearBox img'),img);
    api.applyHat(e.mine,'default');assert.equal(e.mine.querySelector('.box').style.visibility,'');assert.equal(e.mine.querySelector('.foot').style.display,'');assert.equal(e.actions.getPose(e.mine),pose);}
});

test('canonical F6 self and peer movement use server 150px per second without changing stop position or native repaint continuity',async t=>{
  const e=environment({hat:'40004',movementSpeed:150}),game=e.context.BoxGame;assert.equal(game.usesSpring(),false);e.actions.sit(e.mine,'blue',3,{startedAt:123456});game.face(0);assert.equal(e.actions.getPose(e.mine).startedAt,123456);game.moveTo(612,400);assert.equal(Number.parseFloat(e.mine.style.transitionDuration),100/150);assert.equal(e.nodes.get('#mySpirit').style.transitionDuration,e.mine.style.transitionDuration);assert.equal(e.mine.classList.contains('spring'),false);assert.equal(e.mine.classList.contains('walkani'),false);e.mine.style.left='560px';game.stop();assert.equal(e.mine.style.left,'560px');
  const socket=e.connect([e.peer({hat:'40004',movementSpeed:150})]);t.after(()=>e.context.BoxOnline.close());await settle();const peer=e.remote(),img=peer.querySelector('.wearBox img');let assignments=0;Object.defineProperty(img,'src',{get(){return this.attributes.src;},set(value){assignments++;this.attributes.src=String(value);}});
  for(const hat of ['f6','40004'])for(let direction=0;direction<8;direction++){socket.receive({type:'profile',player:e.peer({hat,direction,skin:'green'})});assert.equal(peer.querySelector('.wearBox img'),img);assert.equal(img.style.transform,[1,2,3].includes((3-direction+8)%8)?'scaleX(-1)':'none');assert.equal(peer.classList.contains('spring'),false);}
  socket.receive({type:'move',...e.peer({hat:'40004',x:542,direction:1,moving:true,movementSpeed:150})});assert.equal(peer.style.transitionDuration,'0.2s');assert.equal(peer.classList.contains('spring'),false);assert.equal(peer.classList.contains('walkani'),false);assert.equal(peer.dataset.nativeTransport,undefined);assert.equal(assignments,0);assert.equal(e.profile.outfit.hat,'40004');assert.equal(e.mine.querySelector('.wearBox img').src,'canvas/mall/assets/wear/transport/f6.gif');
});

test('F6 inventory preview sends each actual owned ID and rejected equipment leaves the profile and self outfit unchanged',async()=>{
  for(const id of ['f6','40004']){const e=environment({inventory:{transports:[[id,'F6直升机',0,'Infinity']]}});await settle();e.categories[1].click();e.responses.push(true);const before=JSON.stringify(e.profile),click=e.nodes.get('#bpList').children[0].click();await settle();assert.equal(e.requests.length,1);assert.equal(e.requests[0].id,id);assert.equal(e.profile.outfit.hat,'default');assert.equal(e.mine.querySelector('.wearBox img'),null);assert.equal(e.bp.querySelector('.wearBox img').src,'canvas/mall/assets/wear/transport/f6.gif');e.requests[0].reject(new Error('拒绝装备'));await click;await settle();assert.equal(JSON.stringify(e.profile),before);assert.equal(e.mine.querySelector('.wearBox img'),null);assert.equal(e.mine.dataset.nativeTransport,undefined);}
});
