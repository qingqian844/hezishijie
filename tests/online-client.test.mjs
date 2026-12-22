import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../public/legacy/local-online.js',import.meta.url),'utf8');
function environment({embedded=false}={}){
  const requests=[],sockets=[],received=[],dispatched=[],messages=[],stationCount={textContent:'—'},intervals=new Map(),timers=new Map(),handlers=new Map(),children=[];let id=0,position={left:'512px',top:'400px'};
  const box={innerHTML:''},mine={dataset:{dir:'5'},style:{left:'900px',top:'500px'},classList:{contains:name=>name==='moving'},querySelector:s=>s==='.box'?box:null,querySelectorAll:()=>[]};
  const body={appendChild:el=>children.push(el)};
  const document={hidden:false,body,documentElement:body,querySelector:s=>s==='#move'?mine:s==='#online_box b'?stationCount:null,createElement(){return {id:'',textContent:'',hidden:false,setAttribute(){},remove(){children.splice(children.indexOf(this),1);}};},addEventListener(k,f){handlers.set('document:'+k,f);},removeEventListener(k){handlers.delete('document:'+k);}};
  class Socket {
    static OPEN=1;static CLOSED=3;
    constructor(url){this.url=url;this.readyState=0;this.sent=[];sockets.push(this);}
    send(data){this.sent.push(JSON.parse(data));}
    close(){this.readyState=3;this.onclose?.({code:1000});}
    receive(packet){this.onmessage?.({data:JSON.stringify(packet)});}
  }
  const profile={account:'1001',name:'A',server:1,skin:'lightblue'},context={document,WebSocket:Socket,location:{protocol:'http:',host:'local.test',origin:'http://local.test'},console,performance,
    setInterval(fn){const n=++id;intervals.set(n,fn);return n;},clearInterval(n){intervals.delete(n);},setTimeout(fn){const n=++id;timers.set(n,fn);return n;},clearTimeout(n){timers.delete(n);},
    getComputedStyle:()=>position,fetch:async url=>{requests.push(url);return {ok:true,status:200,json:async()=>Array(8).fill('<path></path>')};},CustomEvent:class{constructor(type,init){this.type=type;this.detail=init.detail;}},
    addEventListener(k,f){handlers.set(k,f);},removeEventListener(k){handlers.delete(k);},dispatchEvent:event=>dispatched.push(event),BoxScenes:{current:'coffee'},BoxGame:{profile,moveTo(x,y){position={left:x+'px',top:y+'px'};},receiveChat:p=>received.push(p)}};
  context.parent=embedded?{postMessage:(packet,origin)=>messages.push({packet,origin})}:context;context.top=context;vm.runInNewContext(source,context);
  function connected(){context.BoxOnline.start({profile});const socket=sockets.at(-1);socket.readyState=1;socket.receive({type:'ready',account:'1001'});socket.receive({type:'presence',self:{account:'1001',scene:'coffee',server:1,x:512,y:400,direction:5},players:[]});return socket;}
  return {context,api:context.BoxOnline,requests,sockets,received,dispatched,messages,stationCount,intervals,timers,handlers,children,mine,connected,setPosition:(x,y)=>position={left:x+'px',top:y+'px'}};
}

test('theater invitation wakeups reach only the signed-in account, including before the scene snapshot arrives',()=>{
  const e=environment();e.api.start({profile:e.context.BoxGame.profile});const socket=e.sockets.at(-1);
  socket.readyState=1;socket.receive({type:'ready',account:'1001'});
  socket.receive({type:'theater-invitations-updated',account:'1002'});
  assert.equal(e.dispatched.filter(event=>event.type==='box:theater-invitations').length,0);
  socket.receive({type:'theater-invitations-updated',account:'1001'});
  const invitations=e.dispatched.filter(event=>event.type==='box:theater-invitations');assert.equal(invitations.length,1);
  assert.deepEqual({...invitations[0].detail},{type:'theater-invitations-updated',account:'1001'});
  assert.equal(e.api.ready,false,'control packet does not pretend that a scene has joined');
  e.api.close();
});

test('an explicit accepted-position handoff stops old room sampling until a committed scene joins',()=>{
  const e=environment(),socket=e.connected();assert.equal(e.api.ready,true);
  const before=socket.sent.length;
  socket.receive({type:'account-profile',profile:{...e.context.BoxGame.profile,coins:3010}});
  assert.equal(e.api.ready,true,'ordinary wallet notifications keep the current room');
  socket.receive({type:'account-profile',profile:{...e.context.BoxGame.profile,scene:'home',visitOwner:'1002',x:790,y:425},positionHandoff:true});
  assert.equal(e.api.ready,false);assert.equal(socket.sent.length,before,'receipt does not auto-join a scene before its assets commit');
  e.setPosition(535,415);[...e.intervals.values()][0]();assert.equal(socket.sent.length,before,'old room coordinates stop sending');
  e.context.BoxScenes.current='home';e.handlers.get('box:scenechanged')();
  assert.equal(socket.sent.at(-1).type,'join');assert.equal(socket.sent.at(-1).scene,'home');
  assert.equal(e.api.ready,false);e.api.close();
});

test('a forged other-account position handoff cannot stop the active player',()=>{
  const e=environment(),socket=e.connected();socket.receive({type:'account-profile',profile:{account:'1002',scene:'home'},positionHandoff:true});
  assert.equal(e.api.ready,true);e.api.close();
});

test('reconnecting while an accepted home is still loading cannot join or save the old visible scene',async()=>{
  const e=environment(),socket=e.connected();
  socket.receive({type:'account-profile',profile:{...e.context.BoxGame.profile,scene:'home',visitOwner:'1002',x:790,y:425},positionHandoff:true});
  socket.readyState=3;await socket.onclose({code:1006});
  const reconnect=[...e.timers.values()].at(-1);assert.equal(typeof reconnect,'function');reconnect();
  const next=e.sockets.at(-1);assert.notEqual(next,socket);next.readyState=1;next.receive({type:'ready',account:'1001'});
  assert.deepEqual(next.sent,[],'old visible coffee cannot overwrite the accepted destination');
  e.context.BoxScenes.current='home';e.handlers.get('box:scenechanged')();
  assert.equal(next.sent.at(-1).type,'join');assert.equal(next.sent.at(-1).scene,'home');
  e.api.close();
});

test('station count and whole-world count use different real fields; malformed and stale-station updates are ignored',()=>{
  const e=environment({embedded:true}),socket=e.connected();
  assert.equal(e.stationCount.textContent,'—');
  const valid={type:'counts',server:1,total:3,online:2,room:1};socket.receive(valid);
  assert.equal(e.stationCount.textContent,'2');assert.equal(e.api.counts.total,3);assert.equal(e.api.counts.online,2);
  const update=e.messages.at(-1);assert.equal(update.origin,'http://local.test');assert.equal(update.packet.count,3);assert.equal(update.packet.total,3);assert.equal(update.packet.online,2);assert.equal(update.packet.connected,true);assert.equal(update.packet.pageToken,e.api.counts.pageToken);
  const sequence=e.api.counts.sequence,messages=e.messages.length;
  for(const patch of [{server:120},{total:'3'},{online:-1},{room:3},{total:1},{total:Infinity},{total:Number.MAX_SAFE_INTEGER+1},{room:null}])socket.receive({...valid,...patch});
  assert.equal(e.stationCount.textContent,'2');assert.equal(e.api.counts.sequence,sequence);assert.equal(e.messages.length,messages);
  e.context.BoxGame.profile.server=120;e.api.rejoin();assert.equal(e.stationCount.textContent,'—');assert.equal(e.api.counts.connected,false);
  socket.receive(valid);assert.equal(e.stationCount.textContent,'—');
  socket.receive({type:'presence',self:{account:'1001',scene:'coffee',server:120,x:512,y:400,direction:5},players:[]});
  socket.receive(valid);assert.equal(e.stationCount.textContent,'—');
  socket.receive({...valid,server:120,online:1});assert.equal(e.stationCount.textContent,'1');assert.equal(e.api.counts.total,3);
  e.api.close();assert.equal(e.stationCount.textContent,'—');assert.equal(e.messages.at(-1).packet.total,null);
});

test('disconnect, rejoin, revoked visits and replaced connections clear counts without accepting old socket packets',async()=>{
  const e=environment({embedded:true}),socket=e.connected(),packet={type:'counts',server:1,total:3,online:2,room:1};socket.receive(packet);
  const oldReceive=socket.onmessage;socket.readyState=3;await socket.onclose({code:1006});
  assert.equal(e.stationCount.textContent,'—');assert.equal(e.api.counts.connected,false);assert.equal(e.messages.at(-1).packet.online,null);
  socket.receive(packet);assert.equal(e.stationCount.textContent,'—','no count before a fresh matching room snapshot');
  e.api.close();e.api.start({profile:e.context.BoxGame.profile});const next=e.sockets.at(-1);next.readyState=1;next.receive({type:'ready',account:'1001'});next.receive({type:'presence',self:{account:'1001',scene:'coffee',server:1,x:512,y:400,direction:5},players:[]});next.receive(packet);
  assert.equal(e.stationCount.textContent,'2');const sequence=e.api.counts.sequence;oldReceive({data:JSON.stringify({...packet,total:99,online:99,room:99})});assert.equal(e.api.counts.sequence,sequence);
  next.receive({type:'visit-revoked',owner:'1002',message:'拜访结束'});assert.equal(e.stationCount.textContent,'—');next.receive(packet);assert.equal(e.stationCount.textContent,'—');
  e.api.close();assert.equal(e.api.counts.total,null);
});

test('online script has no automatic session request or socket; offline sends fail visibly',()=>{
  const e=environment();assert.equal(e.requests.length,0);assert.equal(e.sockets.length,0);assert.equal(e.api.ready,false);assert.equal(e.api.sendChat('not sent'),false);assert.match(e.children[0].textContent,/未发送/);assert.equal(e.api.action('greet'),false);e.api.close();assert.equal(e.children.length,0);
});

test('chat waits for the server echo; movement samples rendered coordinates rather than CSS targets',()=>{
  const e=environment(),socket=e.connected();assert.equal(e.api.ready,true);assert.equal(socket.url,'ws://local.test/ws');assert.equal(socket.sent[0].type,'join');
  assert.equal(e.api.sendChat('hello'),true);assert.equal(e.received.length,0);socket.receive({type:'chat',account:'1001',name:'A',text:'hello',id:'m1'});assert.equal(e.received.length,1);
  e.setPosition(532.25,410.75);[...e.intervals.values()][0]();const move=socket.sent.at(-1);assert.equal(move.type,'move');assert.equal(move.x,532.25);assert.equal(move.y,410.75);assert.notEqual(move.x,Number.parseFloat(e.mine.style.left));
  const count=socket.sent.length;[...e.intervals.values()][0]();assert.equal(socket.sent.length,count,'unchanged coordinates are not resent');
  e.api.close();assert.equal(e.intervals.size,0);assert.equal(e.timers.size,0);assert.equal(e.handlers.size,0);
});

test('scene changes wait for a matching snapshot; disconnection cannot claim chat delivery',async()=>{
  const e=environment(),socket=e.connected();e.context.BoxScenes.current='coffee2';e.handlers.get('box:scenechanged')();assert.equal(e.api.ready,false);assert.equal(e.api.sendChat('still joining'),false);
  socket.receive({type:'presence',self:{account:'1001',scene:'coffee',server:1,x:512,y:400,direction:5},players:[]});assert.equal(e.api.ready,false,'stale snapshot ignored');
  socket.receive({type:'presence',self:{account:'1001',scene:'coffee2',server:1,x:512,y:400,direction:5},players:[]});assert.equal(e.api.ready,true);
  socket.readyState=3;await socket.onclose({code:1006});assert.equal(e.api.ready,false);assert.equal(e.api.sendChat('offline'),false);assert.ok(e.requests.includes('/api/session'));assert.equal(e.timers.size,1);
  e.api.close();assert.equal(e.timers.size,0);assert.equal(e.intervals.size,0);assert.equal(e.handlers.size,0);
});

test('dance flushes the stopped position before its action so a delayed move packet cannot cancel it remotely',()=>{
  const e=environment(),socket=e.connected();
  e.setPosition(550,420);e.mine.classList.contains=()=>false;
  assert.equal(e.api.action('dance'),true);
  const [move,action]=socket.sent.slice(-2);
  assert.equal(move.type,'move');assert.equal(move.moving,false);assert.equal(move.x,550);assert.equal(move.y,420);
  assert.equal(action.type,'action');assert.equal(action.kind,'dance');
  e.api.close();
});

test('a awaited movement flush requires matching committed coordinates and room before resolving',async()=>{
  const e=environment(),socket=e.connected();e.setPosition(537,410);e.mine.classList.contains=()=>false;
  const pending=e.api.flushMovement({wait:true}),packet=socket.sent.at(-1);let resolved=false;pending.then(()=>resolved=true);
  assert.equal(packet.type,'move');assert.ok(packet.requestId);assert.equal(packet.x,537);
  socket.receive({type:'movement-saved',requestId:packet.requestId,account:'1002',scene:'coffee',server:1,owner:'',x:537,y:410,direction:5});
  socket.receive({type:'movement-saved',requestId:packet.requestId,account:'1001',scene:'coffee2',server:1,owner:'',x:537,y:410,direction:5});
  socket.receive({type:'movement-saved',requestId:packet.requestId,account:'1001',scene:'coffee',server:1,owner:'',x:536,y:410,direction:5});
  await Promise.resolve();assert.equal(resolved,false);
  socket.receive({type:'movement-saved',requestId:packet.requestId,account:'1001',scene:'coffee',server:1,owner:'',x:537,y:410,direction:5});
  assert.equal(await pending,true);assert.equal(e.timers.size,0);e.api.close();
});

test('failed, timed out, disconnected and old-room movement confirmations cannot authorize a pickup',async()=>{
  const e=environment(),socket=e.connected();
  let pending=e.api.flushMovement({wait:true}),packet=socket.sent.at(-1);
  socket.receive({type:'error',code:'movement-save',requestId:packet.requestId,message:'write failed'});assert.equal(await pending,false);
  pending=e.api.flushMovement({wait:true});[...e.timers.values()].at(-1)();assert.equal(await pending,false);
  pending=e.api.flushMovement({wait:true});e.context.BoxScenes.current='coffee2';e.handlers.get('box:scenechanged')();assert.equal(await pending,false);
  socket.receive({type:'presence',self:{account:'1001',scene:'coffee2',server:1,owner:'',x:512,y:400,direction:5},players:[]});
  pending=e.api.flushMovement({wait:true});socket.readyState=3;const disconnected=socket.onclose({code:1006});assert.equal(await pending,false);await disconnected;
  assert.equal(await e.api.flushMovement({wait:true}),false);e.api.close();
});

test('private snapshots distinguish the owner even when the scene and server are unchanged',()=>{
  const e=environment(),socket=e.connected();let owner='1002';e.context.BoxSocial={ownerForScene:()=>owner};e.context.BoxScenes.current='home';e.api.rejoin();
  assert.equal(socket.sent.at(-1).owner,'1002');assert.equal(e.api.ready,false);
  socket.receive({type:'presence',self:{account:'1001',scene:'home',server:1,x:520,y:410,direction:5},players:[]});assert.equal(e.api.ready,false,'a legacy server without owner context cannot claim a valid friend visit');
  socket.receive({type:'presence',self:{account:'1001',scene:'home',server:1,owner:'1001',x:520,y:410,direction:5},players:[]});assert.equal(e.api.ready,false,'own-house snapshot is stale while visiting another owner');
  socket.receive({type:'presence',self:{account:'1001',scene:'home',server:1,owner:'1002',x:512,y:400,direction:5},players:[]});assert.equal(e.api.ready,true);
  owner='1003';e.api.rejoin();assert.equal(socket.sent.at(-1).owner,'1003');
  socket.receive({type:'presence',self:{account:'1001',scene:'home',server:1,owner:'1002',x:600,y:440,direction:5},players:[]});assert.equal(e.api.ready,false,'previous host cannot complete the new join');
  socket.receive({type:'presence',self:{account:'1001',scene:'home',server:1,owner:'1003',x:512,y:400,direction:5},players:[]});assert.equal(e.api.ready,true);assert.equal(e.api.room.owner,'1003');e.api.close();
});

test('a recipient-only full profile is adopted before joining, and a forged different account is ignored',()=>{
  const e=environment(),adopted=[];let current={account:'1001',revision:3,inventory:{furniture:[]}};
  e.context.BoxAPI={getProfile:()=>current,adopt(value){adopted.push(value);if(value.revision>=current.revision)current=value;return current;}};
  e.api.start({profile:e.context.BoxGame.profile});const socket=e.sockets.at(-1);
  socket.receive({type:'account-profile',profile:{account:'1001',revision:4,coins:3000,inventory:{furniture:[['14021','木木小凳',0,'Infinity']]}}});
  assert.equal(adopted.length,1);assert.equal(current.inventory.furniture.length,1);assert.equal(e.api.ready,false);
  socket.receive({type:'account-profile',profile:{account:'1001',revision:2,inventory:{furniture:[]}}});assert.equal(current.revision,4,'BoxAPI retains newer state');
  socket.receive({type:'account-profile',profile:{account:'1002',revision:99,inventory:{furniture:[]}}});assert.equal(adopted.length,2,'another account never reaches adoption');e.api.close();
});

test('friend controls are delivered between rooms; outdated denied-visit replies do not undo a new host',()=>{
  const e=environment(),socket=e.connected(),controls=[];e.context.BoxSocial={ownerForScene:()=> '1002',onRealtime:packet=>controls.push(packet)};e.context.BoxScenes.current='home';e.api.rejoin();
  socket.receive({type:'social-changed'});socket.receive({type:'social-presence',user:{account:'1002',online:false}});assert.equal(controls.length,2);assert.equal(e.api.ready,false);
  socket.receive({type:'error',code:'visit',message:'旧的拒绝',requested:{server:1,scene:'home',owner:'1003'}});assert.equal(controls.length,2);
  socket.receive({type:'visit-revoked',owner:'1002',message:'好友关系已变化'});assert.equal(controls.at(-1).type,'visit-revoked');assert.equal(e.api.ready,false);e.api.close();
});

function sceneSyncHarness(){
  const e=environment(),pending=[],adopted=[];
  let saved={...e.context.BoxGame.profile,scene:'coffee',visitOwner:'',revision:10,coins:3000,bankCoins:0,inventory:{},outfit:{}};
  e.context.AbortController=AbortController;
  e.context.BoxAPI={
    getProfile:()=>saved,
    request(url,options){return new Promise((resolve,reject)=>pending.push({url,options,resolve,reject}));},
    adopt(p){saved=p;adopted.push(p);e.handlers.get('box:profile')({detail:p});return saved;}
  };
  const socket=e.connected();
  function go(scene,owner=''){
    e.context.BoxScenes.current=scene;e.context.BoxSocial={ownerForScene:()=>owner};
    e.handlers.get('box:scenechanged')();
  }
  function confirm(scene,owner=''){
    socket.receive({type:'presence',self:{account:'1001',server:1,scene,owner,x:512,y:400,direction:5},players:[]});
  }
  return {...e,go,confirm,adopted,pending,get saved(){return saved;}};
}
test('the first bag or ATM read after a handbook jump shares one canonical room read and never fabricates a visit',async()=>{
  const e=sceneSyncHarness();
  try{
    assert.equal(e.pending.length,0,'unchanged initial profile needs no read');
    e.go('mushroom1','1001');
    const bag=e.api.ensureSceneProfile({isCurrent:()=>true});
    assert.equal(e.pending.length,0);assert.equal(e.saved.scene,'coffee');
    e.confirm('mushroom1','1002');assert.equal(e.pending.length,0);
    e.confirm('mushroom1','1001');
    const atm=e.api.ensureSceneProfile();
    assert.equal(e.pending.length,1);
    const [r]=e.pending;assert.equal(r.url,'/api/session');assert.equal(r.options.adoptProfile,false);
    r.resolve({profile:{...e.saved,scene:'mushroom1',visitOwner:'1001',revision:11}});
    assert.equal((await bag).visitOwner,'1001');assert.equal((await atm).scene,'mushroom1');
    assert.equal(e.adopted.length,1);assert.equal(e.saved.revision,11);
    e.go('mushroom1','1002');e.confirm('mushroom1','1002');
    assert.equal(e.pending.length,2,'a second owner is another room even at the same address');
    e.pending[1].resolve({profile:{...e.saved,visitOwner:'1002',revision:12}});
    await new Promise(r=>setImmediate(r));
    assert.equal(e.saved.visitOwner,'1002');assert.equal(e.adopted.length,2);
  }finally{e.api.close();}
});
test('a late visit, a mismatched owner, and a stale revision cannot change a newer scene or wallet',async()=>{
  const e=sceneSyncHarness();
  try{
    const flush=()=>new Promise(r=>setImmediate(r));
    e.go('mushroom1','1001');e.confirm('mushroom1','1001');
    const old=e.pending[0];e.go('farm','1002');e.confirm('farm','1002');
    assert.equal(old.options.signal.aborted,true);
    old.resolve({profile:{...e.saved,scene:'mushroom1',visitOwner:'1001',coins:4,revision:21}});
    e.pending[1].resolve({profile:{...e.saved,scene:'farm',visitOwner:'1001',coins:5,revision:22}});
    await flush();assert.equal(e.adopted.length,0);
    const retry=e.api.ensureSceneProfile();
    e.pending.at(-1).resolve({profile:{...e.saved,scene:'farm',visitOwner:'1002',coins:1,revision:9}});
    await assert.rejects(retry,/场景资料/);assert.equal(e.saved.coins,3000);
    e.go('1');e.confirm('1');const last=e.pending.at(-1);e.api.close();
    assert.equal(last.options.signal.aborted,true);
    last.resolve({profile:{...e.saved,scene:'1',coins:9000,revision:33}});
    await flush();assert.equal(e.adopted.length,0);
  }finally{e.api.close();}
});

test('home invalidations are scoped by owner, scene, station and current presence',()=>{
  const e=environment(),s=e.connected(),seen=[];
  e.context.BoxHome={onRoomUpdate:p=>seen.push(p)};
  e.context.BoxSocial={ownerForScene:()=> '1002'};
  e.context.BoxScenes.current='garden1';e.handlers.get('box:scenechanged')();
  const packet={type:'home-changed',server:1,scene:'garden1',owner:'1002'};
  s.receive(packet);assert.equal(seen.length,0);
  s.receive({type:'presence',self:{account:'1001',server:1,scene:'garden1',owner:'1002',x:512,y:410,direction:5},players:[]});
  for(const patch of [{server:2},{scene:'bear1'},{owner:'1003'},{owner:'1001'}])s.receive({...packet,...patch});
  assert.equal(seen.length,0);s.receive(packet);assert.deepEqual(JSON.parse(JSON.stringify(seen)),[packet]);
  s.receive({type:'visit-revoked',owner:'1002'});s.receive(packet);assert.equal(seen.length,1);
});

test('spirit-pair packets are bound to the active account, server, scene and room cycle',()=>{
  const e=environment(),seen=[];let cleared=0;
  e.context.BoxSpiritPairs={receive:p=>seen.push(p),reset:()=>cleared++};
  assert.equal(e.api.pairSpirit({op:'cancel'}),false);
  const socket=e.connected(),p={type:'spirit-pair',account:'1001',scene:'coffee',owner:'',server:1,phase:'request'};
  for(const bad of [{account:'1002'},{owner:'1001'},{scene:'coffee2'},{server:2},{scene:undefined}]){
    socket.receive({...p,...bad});
  }
  socket.receive(p);assert.equal(seen.length,1);
  assert.ok(e.api.pairSpirit({op:'accept',id:'test'}));
  assert.deepEqual(socket.sent.at(-1),{type:'spirit-pair',op:'accept',id:'test'});
  const n=cleared;e.context.BoxScenes.current='coffee2';e.api.rejoin();
  socket.receive(p);assert.equal(seen.length,1);assert.ok(cleared>n);
  e.api.close();assert.equal(e.api.pairSpirit({op:'cancel'}),false);
});

function stationClient(){
  const e=environment(),socket=e.connected(),loads=[];
  const p=Object.assign(e.context.BoxGame.profile,{scene:'coffee',coins:30,bankCoins:10,revision:3,inventory:{},outfit:{}});
  e.context.BoxAPI={getProfile:()=>p,adopt(value){return Object.assign(p,value);}};
  e.context.BoxScenes.load=(id,options)=>{loads.push([id,options.immediate]);e.context.BoxScenes.current=id;e.handlers.get('box:scenechanged')();return true;};
  const answer=()=>({type:'presence',players:[],self:{account:'1001',server:120,scene:'1',owner:'',x:512,y:400,direction:5},
    stationTransfer:{requestId:socket.sent.at(-1).requestId,profile:{...p,revision:4,scene:'1',server:120,visitOwner:''}}});
  return {...e,socket,p,loads,answer};
}
test('map station transfer waits for a correlated presence and commits a single join with the latest wallet',async()=>{
  const {api,socket,p,loads,answer}=stationClient(),before=api.sceneEpoch;
  for(const server of [0,1,121,3.1,'120'])await assert.rejects(api.switchStation(server),/站台/);
  const trip=api.switchStation(120),req=socket.sent.at(-1);
  assert.deepEqual(req,{type:'switch-station',requestId:req.requestId,server:120,fromServer:1,fromScene:'coffee'});
  assert.equal(api.ready,false);assert.equal(api.flushMovement(),false);assert.equal(p.server,1);
  await assert.rejects(api.switchStation(2),/连接/);
  const packet=answer();socket.receive({...packet,stationTransfer:{...packet.stationTransfer,requestId:'not_yours'}});
  assert.equal(loads.length,0);assert.equal(p.server,1);assert.equal(api.room.scene,'coffee');
  packet.stationTransfer.profile.coins=50;socket.receive(packet);
  assert.equal((await trip).coins,50);assert.equal(p.server,120);assert.equal(api.ready,true);
  assert.equal(api.room.server,120);assert.equal(api.room.scene,'1');assert.notEqual(api.sceneEpoch,before);
  socket.receive(packet);
  assert.deepEqual(loads,[['1',true]]);assert.equal(socket.sent.length,2,'only initial join and switch');api.close();
});
test('cancelled, rejected, cross-account, stale, incomplete or superseded station replies cannot move the player',async()=>{
  for(const problem of ['reject','account','revision','incomplete','join','timeout','close']){
    const {api,socket,p,timers,loads,answer}=stationClient(),trip=api.switchStation(120),packet=answer();
    const check=assert.rejects(trip,/场景|超时|未确认|稍后/);
    if(problem==='reject')socket.receive({type:'error',code:'station',message:'稍后再试',requestId:packet.stationTransfer.requestId});
    if(problem==='account')packet.self.account='1002';
    if(problem==='revision')p.revision=5;
    if(problem==='incomplete')delete packet.stationTransfer.profile.bankCoins;
    if(problem==='join')api.rejoin();
    if(problem==='timeout')[...timers.values()].at(-1)();
    if(problem==='close')api.close();
    socket.receive(packet);
    await check;assert.equal(loads.length,0,problem);assert.equal(p.server,1);assert.equal(api.room.scene,'coffee');
    api.close();assert.equal(timers.size,0);
  }
});

test('guest-room retry belongs to one join and a failed checkout restores only the correct guest',async()=>{
 const {api,context,socket,timers,handlers}=stationClient(),loads=[];
 context.BoxScenes.load=id=>loads.push(id);
 const goto=scene=>{context.BoxScenes.current=scene;handlers.get('box:scenechanged')();};
 const failed=(scene,resume,retry=false)=>socket.receive({type:'error',code:'inn',message:'客房尚未确认',requested:{scene,server:1},resume,retry});
 goto('divingroom');
 await assert.rejects(api.switchStation(4),/退房/);
 failed('divingroom','inn',true);
 const retry=[...timers.values()].at(-1);retry();
 assert.equal(socket.sent.at(-1).scene,'divingroom');
 const epoch=api.sceneEpoch;
 retry();assert.equal(api.sceneEpoch,epoch);
 goto('inn');failed('divingroom','inn');assert.deepEqual(loads,[]);
 failed('inn','divingroom');assert.deepEqual(loads,['divingroom']);
 api.close();
});

test('只把当前房间的游戏时间传给场景天气，旧场景和旧号的回执忽略',()=>{
 const e=environment(),ws=e.connected(),self={account:'1001',scene:'coffee',server:1,x:512,y:400,direction:5};
 const send=(gameTime,patch)=>ws.receive({type:'presence',gameTime,self:{...self,...patch},players:[]});
 const ticks=()=>e.dispatched.filter(evt=>evt.type==='box:room-ready').map(evt=>evt.detail.gameTime);
 assert.deepEqual(ticks(),[undefined]);
 send(501,{scene:'1'});send(502,{account:'1002'});send(503,{server:2});send(504,{});
 assert.deepEqual(ticks(),[undefined,504]);
});

test('同服足球只接受当前场景、当前线路的消息，并只发送玩法字段',()=>{
  const e=environment(),{api,context,dispatched}=e;
  context.BoxScenes.current='7';api.start({profile:context.BoxGame.profile});
  const socket=e.sockets.at(-1);socket.readyState=1;socket.receive({type:'ready',account:'1001'});
  const p={type:'soccer',scene:'7',server:1,event:'sc:state',channel:'wetland-1',data:{players:[]}};
  assert.equal(api.soccer(p),false);socket.receive(p);
  socket.receive({type:'presence',self:{account:'1001',server:1,scene:'7',x:500,y:349,direction:3},players:[]});
  assert.equal(api.ready,true);
  for(const input of [{...p,server:2},{...p,scene:'coffee'},{...p,scene:undefined},{...p,event:'other'},p])socket.receive(input);
  assert.equal(dispatched.filter(e=>e.type==='box:soccer').length,1);
  assert.equal(api.soccer({...p,type:'move',account:'1002'}),true);
  assert.deepEqual(socket.sent.at(-1),{type:'soccer',event:'sc:state',channel:'wetland-1',data:{players:[]}});
  context.BoxScenes.current='coffee';api.rejoin();
  assert.equal(api.soccer(p),false);api.close();
});

test('信箱通知可早于在线场景返回，只转交当前账号和两个非负整数',()=>{
  const e=environment(),notices=[];
  e.context.BoxPost={onRealtime:p=>notices.push({...p})};
  e.api.start({profile:e.context.BoxGame.profile});const ws=e.sockets.at(-1);
  ws.readyState=1;ws.receive({type:'ready',account:'1001'});
  const valid={type:'postal-unread',account:'1001',unreadCount:2,revision:7};
  for(const entry of [{account:'1002'},{unreadCount:-1},{revision:2.3},{unreadCount:'2'}])ws.receive({...valid,...entry});
  ws.receive({...valid,sender:'无关',text:'无关'});assert.deepEqual(notices,[valid]);
  e.api.close();ws.receive({...valid,revision:8});assert.equal(notices.length,1);
});

test('留言板刷新只接受本人通知，不转发私信或聊天文本',()=>{
  const e=environment(),calls=[];e.context.BoxHomeVisitors={notesChanged:(...args)=>calls.push(args)};
  e.api.start({profile:e.context.BoxGame.profile});const ws=e.sockets.at(-1);
  ws.readyState=1;ws.receive({type:'ready',account:'1001'});
  ws.receive({type:'home-notes-changed',account:'1002'});assert.equal(calls.length,0);
  ws.receive({type:'home-notes-changed',account:'1001',body:'不可注入'});assert.deepEqual(calls,[[]]);e.api.close();
});

test('轮值板只接收当前房间和本人事件，发包固定本服本场，不传文字、资格或他人盒号',()=>{
  const e=environment(),s=e.connected(),channel='current_board_xy';
  const post=()=>e.api.duty({channel,op:'watch',account:'1002',scene:'5',text:'x',qualified:true});
  assert.ok(post());
  assert.deepEqual(s.sent.at(-1),{type:'duty',scene:'coffee',server:1,op:'watch',channel});
  const event={type:'duty',channel,account:'1001',server:1,scene:'coffee',duty:{open:true}};
  const notices=()=>e.dispatched.filter(v=>v.type==='box:duty');
  for(const wrong of [{account:'1002'},{server:2},{scene:'8'},{owner:'1002'},{scene:undefined},{channel:42}]){
    s.receive({...event,...wrong});
  }
  assert.equal(notices().length,0);s.receive(event);assert.equal(notices().length,1);
  assert.equal(notices()[0].detail.channel,channel);
  e.context.BoxScenes.current='1';e.handlers.get('box:scenechanged')();s.receive(event);
  assert.equal(post(),false);assert.equal(notices().length,1);
  s.receive({type:'presence',self:{account:'1001',scene:'1',server:1,x:440,y:300,direction:1},players:[]});
  assert.equal(post(),false);s.receive({...event,scene:'1'});assert.equal(notices().length,1);
});

test('塔层未开启只让当前进房退回选层大厅，不响应过期回包和外部指定的去处',()=>{
 const {context,socket,handlers}=stationClient(),loads=[],notices=[];
 context.BoxScenes.load=id=>loads.push(id);context.swal=(title,msg)=>notices.push(msg);
 const go=id=>{context.BoxScenes.current=id;handlers.get('box:scenechanged')();};
 const denied=(scene,resume='towerHall',server=1)=>socket.receive({type:'error',code:'tower',
  requested:{scene,server},resume,message:'先挑战护目战神'});
 go('tower3F');denied('tower2F');denied('tower3F','home');denied('tower3F','towerHall',2);
 assert.deepEqual(loads,[]);denied('tower3F');assert.deepEqual(loads,['towerHall']);
 assert.deepEqual(notices,['先挑战护目战神']);go('1');denied('1');assert.deepEqual(loads,['towerHall']);
});
