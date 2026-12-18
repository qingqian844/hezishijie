const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const source=readFileSync('public/legacy/canvas/soccer/wetland-socket.js','utf8');

async function setup(){
  let time=0,serial=0;
  const timers=new Map(),events=[],sent=[];
  const profile={account:'player',scene:'7',server:1};
  const host=Object.assign(new EventTarget(),{
    BoxAPI:{getProfile:()=>profile},BoxScenes:{current:'7'},
    BoxOnline:{ready:true,room:{server:1,scene:'7'},soccer:p=>{sent.push(structuredClone(p));return true;}}
  });
  const window=Object.assign(new EventTarget(),{frameElement:{isConnected:true}});
  function later(fn,ms){const n=++serial;timers.set(n,{fn,time:time+ms});return n;}
  function advance(ms){
    const stop=time+ms;
    for(;;){
      const due=Array.from(timers.entries()).sort((a,b)=>a[1].time-b[1].time)[0];
      if(!due||due[1].time>stop)break;
      time=due[1].time;timers.delete(due[0]);due[1].fn();
    }
    time=stop;
  }
  const channel='test-wetland';
  runInNewContext(source,{window,crypto:{randomUUID:()=>channel},queueMicrotask,performance:{now:()=>time},
    setTimeout:later,clearTimeout:n=>timers.delete(n)});
  const socket=window.WetlandSoccer(host);
  for(const type of ['connect','disconnect','sc:offline','sc:tick','sc:invite','sc:state','sc:closed']){
    socket.on(type,d=>events.push({type,d}));
  }
  await Promise.resolve();
  const emit=(event,data={},extra={})=>host.dispatchEvent(new CustomEvent('box:soccer',{detail:{
    event:'sc:'+event,server:1,scene:'7',channel,data,...extra
  }}));
  const seen=name=>events.filter(e=>e.type===name);
  const outgoing=name=>sent.filter(p=>p.event==='sc:'+name);
  const start=()=>{
    emit('hello',{pid:'p-1',num:'1324',round:1});
    emit('state',{num:'1324',round:1,phase:'play'});
  };
  return {profile,host,window,socket,emit,seen,sent,outgoing,advance,start,timers};
}

test('场景、线路、频道和局次过滤；只在候场接邀请，离开后不再渲染旧帧',async()=>{
  const {socket,emit,seen,sent,start,outgoing}=await setup();
  assert.equal(sent.length,1);assert.equal(sent[0].event,'sc:watch');
  for(const opt of [{scene:'1'},{server:2},{channel:'other-channel'}])emit('roomList',{},opt);
  assert.equal(seen('connect').length,0);
  emit('roomList');emit('invite',{id:'one'},{channel:undefined});
  assert.equal(seen('connect').length,1);assert.equal(seen('sc:invite').length,1);
  start();emit('invite',{id:'two'},{channel:undefined});
  emit('state',{num:'1325',round:2,phase:'lobby'});emit('state',{num:'1324',round:0,phase:'lobby'});
  assert.equal(seen('sc:state').length,1);assert.equal(seen('sc:invite').length,1);
  socket.emit('sc:kick',{x:2,y:3});emit('tick');emit('closed');emit('tick');socket.emit('sc:kick',{});
  assert.deepEqual(outgoing('kick'),[{event:'sc:kick',channel:'test-wetland',num:'1324',round:1,data:{x:2,y:3}}]);
  assert.equal(seen('sc:tick').length,1);
  socket.disconnect();socket.disconnect();assert.equal(outgoing('drop').length,1);
  emit('roomList');assert.equal(seen('connect').length,1);
});

test('合并摇杆高频移动，持续按住续发，失焦停步，离开比赛立即停止续发',async()=>{
  const {socket,emit,start,advance,window,outgoing,timers}=await setup();
  const move=(dx,dy)=>socket.emit('sc:move',{dx,dy});
  move(1,0);start();move(NaN,0);move(1,0);move(.5,.5);move(0,1);
  advance(79);assert.equal(outgoing('input').length,1);advance(1);
  assert.deepEqual(outgoing('input')[1].data,{dx:0,dy:1});
  advance(200);assert.equal(outgoing('input').length,3);
  window.dispatchEvent(new Event('blur'));advance(500);
  assert.equal(outgoing('input').length,4);assert.deepEqual(outgoing('input')[3].data,{dx:0,dy:0});
  move(1,1);emit('state',{num:'1324',round:1,phase:'goal'});advance(500);
  assert.equal(outgoing('input').length,5);assert.equal(timers.size,0);
});

test('首次连接超时允许刷新，断线重订阅，同一频道重新入场，切换账号不串场',async()=>{
  const {host,profile,socket,seen,outgoing,sent,start,advance,timers}=await setup();
  advance(5000);assert.equal(seen('sc:offline').length,1);
  socket.emit('sc:rooms');start();
  assert.equal(seen('connect').length,1);assert.equal(outgoing('watch').length,2);
  host.BoxOnline.ready=false;host.dispatchEvent(new Event('box:online-count'));
  assert.equal(seen('disconnect').length,1);
  host.BoxOnline.ready=true;host.dispatchEvent(new Event('box:room-ready'));
  assert.equal(outgoing('watch').length,3);
  assert.equal(sent.at(-1).channel,sent[0].channel);
  assert.equal(sent.at(-1).num,'');
  start();socket.emit('sc:move',{dx:1,dy:0});
  const n=sent.length;
  profile.account='elsewhere';host.dispatchEvent(new Event('box:profile'));
  advance(3000);socket.emit('sc:kick',{});
  assert.equal(seen('sc:offline').length,2);assert.equal(sent.length,n);assert.equal(timers.size,0);
});
