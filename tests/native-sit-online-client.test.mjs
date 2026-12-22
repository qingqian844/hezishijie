import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../public/legacy/local-online.js',import.meta.url),'utf8');
function environment({now=1900000000000}={}){
  const sockets=[],timers=new Map(),intervals=new Map(),handlers=new Map(),calls=[],poses=new WeakMap();let timerId=0,clock=now;
  function classes(initial=[]){const set=new Set(initial);return {add:(...v)=>v.forEach(x=>set.add(x)),remove:(...v)=>v.forEach(x=>set.delete(x)),contains:x=>set.has(x),toggle(x,on){if(on)set.add(x);else set.delete(x);},values:()=>[...set]};}
  function node(){return {dataset:{},style:{setProperty(name,value){this[name]=value;}},classList:classes(),setAttribute(){},removeAttribute(){},addEventListener(){},removeEventListener(){},remove(){this.removed=true;},replaceChildren(){},textContent:'',innerHTML:''};}
  function avatar(){const el=node(),parts=new Map(['.box','.name','.moveTop','.wearBox','.emojiBox','.msg'].map(key=>[key,node()]));parts.get('.msg').querySelector=()=>node();el.dataset.dir='5';el.style.left='512px';el.style.top='400px';el.querySelector=s=>parts.get(s)||null;el.querySelectorAll=()=>[];el.cloneNode=()=>{const clone=avatar();clone.classList=classes(el.classList.values());return clone;};return el;}
  const mine=avatar(),container=node(),children=[];container.appendChild=el=>children.push(el);
  const document={hidden:false,body:container,documentElement:container,querySelector:s=>s==='#move'?mine:s==='#mapContainer'?container:null,createElement:node,addEventListener:(name,fn)=>handlers.set('document:'+name,fn),removeEventListener:name=>handlers.delete('document:'+name)};
  const actions={getPose:el=>poses.get(el)?{...poses.get(el)}:null,sit(el,skin,direction,options={}){const pose={kind:'sit',direction,startedAt:options.startedAt??clock};poses.set(el,pose);el.classList.add('sitting');calls.push({kind:'sit',el,skin,...pose});return true;},stop(el){poses.delete(el);el.classList.remove('sitting');calls.push({kind:'stop',el});},tint(el,skin){calls.push({kind:'tint',el,skin});},dance(el){poses.set(el,{kind:'dance',direction:Number(el.dataset.dir),startedAt:clock});calls.push({kind:'dance',el});},greet(el){poses.set(el,{kind:'greet',direction:Number(el.dataset.dir),startedAt:clock});calls.push({kind:'greet',el});}};
  class Socket{static OPEN=1;static CLOSED=3;constructor(){this.readyState=0;this.sent=[];sockets.push(this);}send(packet){this.sent.push(JSON.parse(packet));}close(){this.readyState=3;this.onclose?.({code:1000});}receive(packet){this.onmessage?.({data:JSON.stringify(packet)});}}
  class LocalDate extends Date{static now(){return clock;}}
  const profile={account:'1001',name:'本人',server:1,skin:'#5ac9f5',hat:'default'},context={document,WebSocket:Socket,Date:LocalDate,console,performance:{now:()=>clock},location:{protocol:'http:',host:'local.test',origin:'http://local.test'},getComputedStyle:el=>el.style,
    setInterval(fn){const id=++timerId;intervals.set(id,fn);return id;},clearInterval:id=>intervals.delete(id),setTimeout(fn){const id=++timerId;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id),fetch:async()=>({ok:true,status:200,json:async()=>Array(8).fill('<path/>')}),CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},
    addEventListener:(name,fn)=>handlers.set(name,fn),removeEventListener:name=>handlers.delete(name),dispatchEvent(){},BoxScenes:{current:'coffee2'},BoxAvatarActions:actions,BoxGame:{profile,moveTo(x,y){actions.stop(mine);mine.classList.remove('moving','walkani');mine.style.left=x+'px';mine.style.top=y+'px';}},BoxInventory:{applyHat(){},ready:Promise.resolve()}};
  context.parent=context;context.top=context;vm.runInNewContext(source,context);
  const room={server:1,scene:'coffee2',owner:''},player=(account='1002',extra={})=>({account,name:'远端',skin:'#f7bd44',hat:'default',x:512,y:400,direction:5,moving:false,...room,...extra});
  function presence(socket,{self=player('1001'),players=[],serverTime=1000000}={}){socket.receive({type:'presence',self,players,serverTime});}
  function connected(options){context.BoxOnline.start({profile});const socket=sockets.at(-1);socket.readyState=1;socket.receive({type:'ready',account:'1001'});presence(socket,options);return socket;}
  function localSit(direction=5){mine.dataset.dir=String(direction);mine.classList.remove('moving');actions.sit(mine,profile.skin,direction);}
  return {context,api:context.BoxOnline,mine,actions,calls,sockets,timers,intervals,handlers,children,room,player,presence,connected,localSit,setNow:value=>clock=value,get now(){return clock;},peer:account=>children.find(el=>el.dataset.account===account&&!el.removed)};
}
const pose=(direction=5,startedAt=998000)=>({kind:'sit',direction,startedAt});
const sitPacket=(e,request,extra={})=>({type:'action',account:'1001',kind:'sit',direction:5,moving:false,startedAt:1000000,serverTime:1000000,pose:pose(5,1000000),...e.room,requestId:request.requestId,...extra});

test('remote movement uses each peer server speed and follows the later dismount profile',()=>{
  for(const speed of [100,150,160,170]){
    const e=environment(),player=e.player('1002',{movementSpeed:speed,spirit:'dropBaby'}),socket=e.connected({players:[player]}),peer=e.peer('1002');
    socket.receive({type:'move',...e.player('1002',{x:532,moving:true,movementSpeed:speed,spirit:'dropBaby'}),pose:null,serverTime:1000100});
    assert.equal(Number.parseFloat(peer.style.transitionDuration),20/speed);
    const spirit=e.children.find(el=>el!==peer&&el!==e.mine&&el.className==='spirit remote-spirit');
    assert.equal(spirit.style.transitionDuration,peer.style.transitionDuration);
    socket.receive({type:'profile',player:e.player('1002',{x:532,movementSpeed:100,spirit:'dropBaby'}),serverTime:1000200});
    socket.receive({type:'move',...e.player('1002',{x:542,moving:true}),pose:null,serverTime:1000300});
    assert.equal(peer.style.transitionDuration,'0.1s');
    socket.receive({type:'move',...e.player('1002',{x:742,moving:true,movementSpeed:100}),pose:null,serverTime:1000400});
    assert.equal(peer.style.transitionDuration,'0s');e.api.close();
  }
});

test('sit sends rendered stopped coordinates before action with a fresh correlation',()=>{
  const e=environment(),socket=e.connected();e.mine.style.left='540.25px';e.mine.style.top='410.5px';e.localSit(2);assert.equal(e.api.action('sit'),true);
  const [move,action]=socket.sent.slice(-2);assert.deepEqual(move,{type:'move',x:540.25,y:410.5,direction:2,moving:false});assert.equal(action.kind,'sit');assert.match(action.requestId,/^[A-Za-z0-9_-]{8,80}$/);assert.equal('startedAt' in action,false);assert.equal('direction' in action,false);e.api.close();
});

test('own sit ACK applies elapsed server time despite a skewed client clock',()=>{
  const e=environment(),socket=e.connected();e.localSit();e.api.action('sit');const request=socket.sent.at(-1);socket.receive(sitPacket(e,request,{serverTime:1000500}));const current=e.actions.getPose(e.mine);assert.equal(current.kind,'sit');assert.equal(current.startedAt,e.now-500);assert.equal(current.direction,5);e.api.close();
});

test('moving before own ACK prevents the old server sit from reviving the avatar',()=>{
  const e=environment(),socket=e.connected();e.localSit();e.api.action('sit');const request=socket.sent.at(-1);e.actions.stop(e.mine);e.mine.classList.add('moving');e.mine.style.left='535px';[...e.intervals.values()][0]();socket.receive(sitPacket(e,request));assert.equal(e.actions.getPose(e.mine),null);e.api.close();
});

test('a same-position local stop sends explicit cancellation before the late own ACK and cannot be revived',()=>{
  const e=environment(),socket=e.connected();e.localSit();e.api.action('sit');const request=socket.sent.at(-1);e.actions.stop(e.mine);[...e.intervals.values()][0]();const move=socket.sent.at(-1);assert.equal(move.type,'move');assert.equal(move.x,512);assert.equal(move.y,400);assert.equal(move.moving,false);assert.equal(move.cancelPose,true);socket.receive(sitPacket(e,request));assert.equal(e.actions.getPose(e.mine),null);e.api.close();
});

test('a stop followed by its sit ACK before the next poll retains the cancellation until the poll sends it',()=>{
  const e=environment(),socket=e.connected();e.localSit();e.api.action('sit');const request=socket.sent.at(-1),count=socket.sent.length;e.actions.stop(e.mine);socket.receive(sitPacket(e,request));assert.equal(e.actions.getPose(e.mine),null);assert.equal(socket.sent.length,count);[...e.intervals.values()][0]();assert.equal(socket.sent.at(-1).type,'move');assert.equal(socket.sent.at(-1).cancelPose,true);assert.equal(e.actions.getPose(e.mine),null);e.api.close();
});

test('a new same-direction sit after stop and old ACK replaces pending cancellation without clearing the new pose',()=>{
  const e=environment(),socket=e.connected();e.localSit();e.api.action('sit');const oldRequest=socket.sent.at(-1);e.actions.stop(e.mine);socket.receive(sitPacket(e,oldRequest));e.setNow(e.now+200);e.localSit();e.api.action('sit');const newRequest=socket.sent.at(-1),local=e.actions.getPose(e.mine).startedAt;assert.notEqual(newRequest.requestId,oldRequest.requestId);socket.receive(sitPacket(e,oldRequest));assert.equal(e.actions.getPose(e.mine).startedAt,local);[...e.intervals.values()][0]();assert.equal(socket.sent.some(p=>p.cancelPose===true),false);socket.receive(sitPacket(e,newRequest,{serverTime:1000700}));assert.equal(e.actions.getPose(e.mine).startedAt,e.now-700);e.api.close();
});

test('a same-position stop after an accepted sit sends cancellation and ordinary seated polls omit it',()=>{
  const e=environment(),socket=e.connected();e.localSit();e.api.action('sit');socket.receive(sitPacket(e,socket.sent.at(-1)));const count=socket.sent.length;[...e.intervals.values()][0]();assert.equal(socket.sent.length,count);e.actions.stop(e.mine);[...e.intervals.values()][0]();assert.equal(socket.sent.at(-1).cancelPose,true);assert.equal(e.actions.getPose(e.mine),null);e.api.close();
});

test('older same-direction requests and wrong-room echoes cannot overwrite the newest local sit',()=>{
  const e=environment(),socket=e.connected();e.localSit();e.api.action('sit');const first=socket.sent.at(-1);e.setNow(e.now+200);e.localSit();e.api.action('sit');const second=socket.sent.at(-1),local=e.actions.getPose(e.mine).startedAt;
  socket.receive(sitPacket(e,first));assert.equal(e.actions.getPose(e.mine).startedAt,local);socket.receive(sitPacket(e,second,{scene:'coffee'}));assert.equal(e.actions.getPose(e.mine).startedAt,local);socket.receive(sitPacket(e,second,{serverTime:1000600}));assert.equal(e.actions.getPose(e.mine).startedAt,e.now-600);e.api.close();
});

for(const bad of [{serverTime:999999},{serverTime:Infinity},{startedAt:-1,pose:pose(5,-1)},{pose:pose(8,1000000)},{direction:2}])test(`invalid own ACK time or direction is ignored: ${JSON.stringify(bad)}`,()=>{
  const e=environment(),socket=e.connected();e.localSit();e.api.action('sit');const request=socket.sent.at(-1),before=e.actions.getPose(e.mine).startedAt;socket.receive(sitPacket(e,request,bad));assert.equal(e.actions.getPose(e.mine).startedAt,before);e.api.close();
});

test('presence restores own sitting after moveTo and repeated same-room snapshots keep the same local origin',()=>{
  const e=environment(),self=e.player('1001',{pose:pose(),serverTime:1000000}),socket=e.connected({self,serverTime:1000000}),origin=e.actions.getPose(e.mine).startedAt;
  assert.equal(origin,e.now-2000);e.setNow(e.now+700);e.api.rejoin();e.presence(socket,{self,serverTime:1000700});assert.equal(e.actions.getPose(e.mine).startedAt,origin);e.api.close();assert.equal(e.actions.getPose(e.mine),null);
});

test('late remote presence, profile repaint and stationary move preserve elapsed pose and skin',async()=>{
  const e=environment(),player=e.player('1002',{pose:pose(),serverTime:1000000}),socket=e.connected({players:[player],serverTime:1000000}),peer=e.peer('1002'),origin=e.actions.getPose(peer).startedAt;
  assert.equal(origin,e.now-2000);assert.equal(e.calls.findLast(c=>c.kind==='sit'&&c.el===peer).skin,player.skin);
  e.setNow(e.now+300);socket.receive({type:'profile',player:{...player,name:'换名',skin:'#00cc88'},serverTime:1000300});assert.equal(e.actions.getPose(peer).startedAt,origin);assert.equal(e.calls.findLast(c=>c.kind==='sit'&&c.el===peer).skin,'#00cc88');
  socket.receive({type:'move',...player,pose:pose(),serverTime:1000300});assert.equal(e.actions.getPose(peer).startedAt,origin);e.api.rejoin();e.presence(socket,{players:[player],serverTime:1000300});assert.equal(e.peer('1002'),peer);assert.equal(e.actions.getPose(peer).startedAt,origin);
  await Promise.resolve();await Promise.resolve();assert.equal(e.actions.getPose(peer).startedAt,origin);e.api.close();assert.equal(e.actions.getPose(peer),null);
});

test('remote sit action accepts authority and emoji or chat leaves it untouched',()=>{
  const e=environment(),socket=e.connected({players:[e.player()]}),peer=e.peer('1002');socket.receive({...sitPacket(e,{requestId:'peer_request'}),account:'1002',serverTime:1000900});const origin=e.actions.getPose(peer).startedAt;assert.equal(origin,e.now-900);
  socket.receive({type:'action',account:'1002',kind:'emoji',value:3,...e.room});socket.receive({type:'chat',account:'1002',text:'坐着聊天',...e.room});assert.equal(e.actions.getPose(peer).startedAt,origin);e.api.close();
});

for(const kind of ['greet','dance'])test(`remote ${kind} clears sitting state so a legacy profile packet cannot resurrect it`,()=>{
  const e=environment(),socket=e.connected({players:[e.player('1002',{pose:pose()})]}),peer=e.peer('1002');socket.receive({type:'action',account:'1002',kind,pose:null,...e.room});assert.equal(e.actions.getPose(peer).kind,kind);socket.receive({type:'profile',player:e.player('1002',{name:'后续资料'}),serverTime:1000500});assert.equal(e.actions.getPose(peer).kind,kind);e.api.close();
});

test('explicit pose-null movement and legacy movement both clear remote sit before profile redraw',()=>{
  for(const modern of [true,false]){const e=environment(),socket=e.connected({players:[e.player('1002',{pose:pose()})]}),peer=e.peer('1002');socket.receive({type:'move',...e.player('1002',{x:530,moving:true}),...(modern?{pose:null,serverTime:1000500}:{})});assert.equal(e.actions.getPose(peer),null);socket.receive({type:'profile',player:e.player('1002',{x:530}),serverTime:1000500});assert.equal(e.actions.getPose(peer),null);e.api.close();}
});

test('avatar clones start clean and left, scene changes, visit revocation and close cancel poses',()=>{
  const e=environment(),socket=e.connected();e.localSit();socket.receive({type:'joined',player:e.player('1002'),serverTime:1000000});const clean=e.peer('1002');assert.equal(clean.classList.contains('sitting'),false);assert.equal(e.actions.getPose(clean),null);
  socket.receive({type:'profile',player:e.player('1002',{pose:pose()}),serverTime:1000000});socket.receive({type:'left',account:'1002',...e.room});assert.equal(e.actions.getPose(clean),null);assert.equal(clean.removed,true);
  socket.receive({type:'joined',player:e.player('1003',{pose:pose()}),serverTime:1000000});const other=e.peer('1003');e.context.BoxScenes.current='coffee';e.handlers.get('box:scenechanged')();assert.equal(e.actions.getPose(other),null);assert.equal(e.actions.getPose(e.mine),null);
  e.presence(socket,{self:e.player('1001',{scene:'coffee',pose:pose()}),players:[],serverTime:1000000});assert.equal(e.actions.getPose(e.mine).kind,'sit');socket.receive({type:'visit-revoked'});assert.equal(e.actions.getPose(e.mine),null);e.api.close();assert.equal(e.timers.size,0);assert.equal(e.intervals.size,0);assert.equal(e.handlers.size,0);
});

test('WebSocket close cancels local and peer sit and an obsolete generation cannot reapply an ACK',async()=>{
  const e=environment(),socket=e.connected({players:[e.player('1002',{pose:pose()})]}),peer=e.peer('1002');e.localSit();e.api.action('sit');const request=socket.sent.at(-1);socket.readyState=3;await socket.onclose({code:1006});assert.equal(e.actions.getPose(e.mine),null);assert.equal(e.actions.getPose(peer),null);e.api.close();socket.receive(sitPacket(e,request));assert.equal(e.actions.getPose(e.mine),null);
});

test('E1 55:15 other names do not inherit my title, movement keeps it and new snapshots clear it',()=>{
  const e=environment(),clone=e.mine.cloneNode;
  e.mine.cloneNode=()=>{const peer=clone();peer.querySelector('.name').dataset.displayTitle='自己的称号';return peer;};
  const socket=e.connected({players:[e.player('1002')]}),name=e.peer('1002').querySelector('.name');
  assert.equal(name.dataset.displayTitle,undefined);
  const update=fields=>socket.receive({type:'profile',player:e.player('1002',fields),serverTime:1000001});
  update({title:'结义-闪亮'});assert.equal(name.dataset.displayTitle,'结义-闪亮');
  socket.receive({type:'move',...e.player('1002',{x:526,moving:true}),serverTime:1000012});
  assert.equal(name.dataset.displayTitle,'结义-闪亮');
  update({});assert.equal(name.dataset.displayTitle,undefined);
  e.api.close();
});

test('房间个性精灵仅绘制预设图，跟随与普通精灵共用一个位置',()=>{
  const e=environment();e.context.BoxCompanions={isPersonalSpirit:id=>id==='hmz'};
  const socket=e.connected({players:[e.player('1002',{spirit:'hmz'})]});
  const find=()=>e.children.filter(n=>n.className==='spirit remote-spirit'&&!n.removed);
  assert.equal(find().length,1);const pet=find()[0];
  assert.match(pet.style.backgroundImage,/hmz\.png/);
  const change=spirit=>socket.receive({type:'profile',player:e.player('1002',{spirit})});
  change('unknown');assert.equal(pet.hidden,true);assert.equal(pet.style.backgroundImage,'none');
  change('dropBaby');assert.equal(pet.hidden,false);assert.match(pet.style.backgroundImage,/dropBaby\.png/);
  change('hmz');assert.equal(find().length,1);change(null);assert.equal(pet.hidden,true);
  e.api.close();
});

test('密使红名 · 本人只接收本房间外观，走动不清色，重连和没有标识的快照清理旧颜色',()=>{
  const e=environment(),me=e.player('1001',{redName:true}),other=e.player('1002');
  const s=e.connected({self:me,players:[other]});
  const mine=e.mine.querySelector('.name').dataset,peer=e.peer('1002').querySelector('.name').dataset;
  assert.equal(mine.envoyName,'1');assert.equal(peer.envoyName,undefined);
  s.receive({type:'profile',player:{...me,server:2,redName:false}});
  s.receive({type:'profile',player:{...other,scene:'1',redName:true}});
  assert.equal(mine.envoyName,'1');assert.equal(peer.envoyName,undefined);
  s.receive({type:'profile',player:{...other,redName:true,title:'奥运健将',medal:'red-flag'}});
  assert.equal(peer.envoyName,'1');assert.equal(peer.displayTitle,'奥运健将');assert.equal(peer.medal,'red-flag');
  s.receive({type:'move',...other,x:524,redName:false});assert.equal(peer.envoyName,'1');
  s.receive({type:'profile',player:{...me,redName:'true'}});
  assert.equal(mine.envoyName,undefined);assert.equal(peer.envoyName,'1');
  e.presence(s,{self:me,players:[other]});
  assert.equal(mine.envoyName,'1');assert.equal(peer.envoyName,undefined);
  e.api.close();assert.equal(mine.envoyName,undefined);
});
