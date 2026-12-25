const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const base=path.resolve(__dirname,'../public/legacy/canvas');
const clone=x=>JSON.parse(JSON.stringify(x));
const flush=()=>new Promise(setImmediate);
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return{promise,resolve,reject};}
function harness(adapter,provider){
 let now=0,id=0,profile={account:'7121526',server:'default',scene:'5',coins:2890};
 const timers=new Map(),events=new Map(),elements=new Map(),calls=[],messages=[],awards=[];
 const element=s=>{if(!elements.has(s))elements.set(s,{textContent:'',dataset:{},hidden:true});return elements.get(s)};
 const math=Object.create(Math);math.random=()=>0;
 class ClockDate extends Date {constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const c={console,Math:math,Date:ClockDate,Number,String,JSON,Set,AbortController,structuredClone,performance:{now:()=>now},location:{origin:'http://local.test'},localStorage:{getItem:()=>JSON.stringify(profile)},document:{querySelector:element},
  setTimeout(fn,ms=0){const n=++id;timers.set(n,{fn,at:now+ms});return n},setInterval(fn,ms){const n=++id;timers.set(n,{fn,at:now+ms,ms});return n},clearTimeout:n=>timers.delete(n),clearInterval:n=>timers.delete(n),
  addEventListener(name,fn){if(!events.has(name))events.set(name,new Set());events.get(name).add(fn)},removeEventListener(name,fn){events.get(name)?.delete(fn)},postMessage:(...args)=>messages.push(args),
  BoxAPI:{getProfile:()=>profile,request:async()=>({profile}),adopt:value=>value},heziCoin:{notice(){},add:(...args)=>awards.push(args),claimScore:(...args)=>awards.push(args)},
  fetch(url,options){const call={url,...options,input:JSON.parse(options.body),at:now};calls.push(call);return Promise.resolve(provider?provider(call):{source:'model',decision:call.input.kind==='soccer'?{tactic:'defend'}:call.input.kind==='draw-paint'?{strokes:[{color:'#33291A',width:7,points:[[.1,.2],[.8,.7]]}]}:{guesses:['石头']}}).then(data=>({ok:data.http!==503,status:data.http||200,json:()=>data.jsonPromise||Promise.resolve(data)}));}
 };
 c.window=c;c.parent=c;vm.createContext(c);
 vm.runInContext(fs.readFileSync(path.join(base,'game-ai.js'),'utf8'),c);
 if(adapter==='soccer/local-socket.js'){
  // pitch.mjs runs outside this VM. Pass the fixture's random source so
  // an accidental goal cannot hide the next 12-second tactic interval.
  const {createPitch}=require('../public/legacy/canvas/soccer/pitch.mjs');
  c.BoxSoccerPitch=(state,options)=>c.testPitch=createPitch(state,{...options,random:math.random});
 }
 if(adapter)vm.runInContext(fs.readFileSync(path.join(base,adapter),'utf8'),c);
 function advance(ms){const end=now+ms;let runs=0;while(true){const first=[...timers].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!first)break;if(++runs>100000)throw Error('timer loop');now=first[1].at;timers.delete(first[0]);if(first[1].ms)timers.set(first[0],{...first[1],at:now+first[1].ms});first[1].fn();}now=end;}
 function event(name){for(const fn of [...(events.get(name)||[])])fn({});}
 return{c,calls,elements,element,timers,events,messages,awards,advance,event,setProfile(next){profile=next;event('box:profile')},profile:()=>profile};
}
function room(provider){const h=harness('drawAndGuess/local-room.js',provider);h.states=[];h.chats=[];h.strokes=[];h.answers=[];h.closed=[];h.r=h.c.LocalDrawRoom.create();h.r.on('dg:state',s=>{h.state=s;h.states.push(s)}).on('dg:chat',m=>h.chats.push(m)).on('dg:stroke',s=>h.strokes.push(s)).on('dg:answer',a=>h.answers.push(a.answer)).on('dg:closed',m=>h.closed.push(m));h.r.emit('dg:create',{name:'真实练习'});h.r.emit('dg:inviteAi');h.advance(1200);return h;}
async function soccer(provider){const h=harness('soccer/local-socket.js',provider);h.setProfile({...h.profile(),scene:'7'});h.s=h.c.io();h.s.on('sc:state',s=>h.state=s).on('sc:over',s=>h.over=s).on('sc:tick',t=>h.tick=t);await flush();h.advance(0);h.s.emit('sc:create',{name:'测试'});h.s.emit('sc:ready',{v:true});h.advance(3000);return h;}

test('shared bridge uses authenticated same-origin fetch, permits a 20s provider and never sends identity/config',async()=>{
 const d=deferred(),h=harness(null,()=>d.promise);const input={players:[],ball:{x:.5,y:.5},score:[0,0],remaining:180};const pending=h.c.GameAI.decide('soccer',input);
 h.advance(20000);assert.equal(h.calls[0].signal.aborted,false);
 const call=h.calls[0];assert.equal(call.url,'/api/game-ai/decision');assert.equal(call.credentials,'same-origin');assert.equal(call.cache,'no-store');assert.equal(call.method,'POST');assert.deepEqual(Object.keys(call.input),['kind','input']);assert.deepEqual(call.input.input,input);
 assert.doesNotMatch(call.body,/account|model|prompt|secret|7121526/);
 d.resolve({source:'model',decision:{tactic:'press',score:999999}});const result=await pending;assert.deepEqual(clone(result),{source:'model',decision:{tactic:'press'}});assert.equal(h.timers.size,0);
});
test('shared bridge masks failure details and rejects malformed or oversized model output',async()=>{
 for(const payload of [{http:503,reason:'SECRET prompt'}, {source:'model',decision:{tactic:'teleport'}}, {source:'model',decision:{guesses:['a'.repeat(31)]}}, {source:'model',decision:{strokes:[{color:'red',width:7,points:[[0,0]]}]}}]){
  const h=harness(null,()=>payload),kind=payload.decision?.guesses?'draw-guess':payload.decision?.strokes?'draw-paint':'soccer';
  const result=await h.c.GameAI.decide(kind,{});assert.deepEqual(clone(result),{decision:null,source:'fallback',reason:'UNAVAILABLE'});
 }
 const h=harness();assert.throws(()=>h.c.GameAI.validatePaint(Array.from({length:33},()=>({color:'#000000',width:7,points:[[0,0]]}))));
 assert.throws(()=>h.c.GameAI.validatePaint(Array.from({length:5},()=>({color:'#000000',width:7,points:Array.from({length:64},()=>[.5,.5])}))));
});
test('shared 30s deadline aborts a stalled fetch and falls back without publishing the provider error',async()=>{
 const h=harness(null,call=>new Promise((resolve,reject)=>call.signal.addEventListener('abort',()=>{const error=new Error('private upstream');error.name='AbortError';reject(error)})));
 const p=h.c.GameAI.decide('soccer',{});h.advance(29999);assert.equal(h.calls[0].signal.aborted,false);h.advance(1);
 assert.deepEqual(clone(await p),{decision:null,source:'fallback',reason:'UNAVAILABLE'});assert.equal(h.timers.size,0);
});
test('shared scope cancels stale generations and removes listeners after an account/scene switch',async()=>{
 for(const change of ['cancel','account','scene']){
  const d=deferred(),h=harness(null,()=>d.promise);let invalidated=0;const scope=h.c.GameAI.createScope(()=>invalidated++);const p=scope.decide('soccer',{});
  if(change==='cancel')scope.cancel();else h.setProfile({...h.profile(),[change==='account'?'account':'scene']:change==='account'?'6597355':'home'});
  assert.equal(h.calls[0].signal.aborted,true);d.resolve({source:'model',decision:{tactic:'shoot'}});await assert.rejects(p,{name:'AbortError'});
  if(change!=='cancel'){assert.equal(invalidated,1);assert.equal([...h.events.values()].reduce((n,s)=>n+s.size,0),0);}
  scope.dispose();assert.equal([...h.timers].length,0);
 }
});
test('own and parent logout permanently invalidate a same-account scope while response JSON is pending',async()=>{
 for(const target of ['window','parent']){
  const d=deferred(),h=harness(null,()=>({jsonPromise:d.promise})),parentEvents=new Map();let invalidations=0;
  if(target==='parent')h.c.parent={BoxAPI:h.c.BoxAPI,addEventListener(name,fn){if(!parentEvents.has(name))parentEvents.set(name,new Set());parentEvents.get(name).add(fn)},removeEventListener(name,fn){parentEvents.get(name)?.delete(fn)}};
  const scope=h.c.GameAI.createScope(()=>invalidations++),pending=scope.decide('soccer',{});await flush();
  const logout=()=>target==='window'?h.event('box:logout'):[...(parentEvents.get('box:logout')||[])].forEach(fn=>fn({type:'box:logout'}));
  logout();logout();assert.equal(h.profile().account,'7121526');assert.equal(invalidations,1);assert.equal(h.calls[0].signal.aborted,true);
  d.resolve({source:'model',decision:{tactic:'shoot'}});await assert.rejects(pending,{name:'AbortError'});assert.equal(scope.valid(),false);
  h.event('box:profile');await assert.rejects(scope.decide('soccer',{}),{name:'AbortError'});assert.equal(h.calls.length,1);assert.equal(h.timers.size,0);assert.equal([...parentEvents.values()].reduce((n,s)=>n+s.size,0),0);
 }
});
test('soccer normalizes real six-player geometry and has only one request per 12s with one inflight',async()=>{
 const first=deferred();let count=0;const h=await soccer(()=>++count===1?first.promise:{source:'model',decision:{tactic:'defend'}});
 assert.equal(h.calls.length,1);const input=h.calls[0].input.input;assert.equal(input.players.length,6);assert.equal(input.remaining,180);assert.deepEqual(input.ball,{x:.5,y:.5});
 assert.ok(input.players.every(p=>['local-player',...Array.from({length:5},(_,i)=>'bot-'+(i+1))].includes(p.id)&&[0,1].includes(p.team)&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1&&typeof p.hasBall==='boolean'));
 h.advance(24000);assert.equal(h.calls.length,1);first.resolve({source:'model',decision:{tactic:'defend'}});await flush();assert.match(h.element('.local-mode').textContent,/模型防守/);
 h.advance(12000);await flush();assert.equal(h.calls.length,2);assert.ok(h.calls[1].at-h.calls[0].at>=12000);
 h.s.disconnect();
});
test('足球陪练 · 进球暂停跳过一次战术请求，开球后下一个周期继续',async()=>{
 const h=await soccer(()=>({source:'model',decision:{tactic:'defend'}}));
 await flush();assert.equal(h.calls.length,1);
 h.advance(11900);
 // Send a loose ball across the right goal line just before the timer.
 const pitch=h.c.testPitch;pitch.reset();
 Object.assign(pitch.ball,{x:824,y:270,vx:400,vy:0});
 h.advance(100);await flush();
 assert.equal(h.state.phase,'goal');assert.equal(h.calls.length,1);
 h.advance(2600);assert.equal(h.state.phase,'play');assert.equal(h.calls.length,1);
 h.advance(9400);await flush();
 assert.equal(h.calls.length,2);assert.equal(h.calls[1].at-h.calls[0].at,24000);
 assert.deepEqual(h.calls[1].input.input.score,[1,0]);
 h.s.disconnect();assert.equal(h.timers.size,0);
});
test('soccer ignores a late tactic after reset and closes on account change without rewarding',async()=>{
 for(const action of ['reset','exit','account','pagehide']){
  const d=deferred(),h=await soccer(()=>d.promise);
  if(action==='reset')h.s.emit('sc:create',{name:'新球场'});else if(action==='exit')h.element('#localExit').onclick();else if(action==='account')h.setProfile({...h.profile(),account:'6597355'});else h.event('pagehide');
  assert.equal(h.calls[0].signal.aborted,true);const text=h.element('.local-mode').textContent;
  d.resolve({source:'model',decision:{tactic:'shoot'}});await flush();assert.equal(h.element('.local-mode').textContent,text);assert.equal(h.awards.length,0);
  if(action==='reset')assert.equal(h.state.phase,'lobby');else assert.equal(h.timers.size,0);
  h.s.disconnect();
 }
});
test('soccer still ends by local physics/time with zero account coins under fallback',async()=>{
 const h=await soccer(()=>({http:503}));await flush();assert.match(h.element('.local-mode').textContent,/本地规则/);
 h.advance(300000);await flush();assert.equal(h.state.phase,'over');assert.ok(h.over.rows.every(p=>p.gain===0));assert.equal(h.awards.length,0);assert.equal(h.element('#clock').textContent,'0:00');h.s.disconnect();
});
test('draw-guess sends only bounded actually visible vectors and never topic/aliases/answer',async()=>{
 const h=room();h.r.emit('dg:stroke',{pts:[[0,100],[478,100]],color:'#c0331f'});h.advance(350);await flush();
 assert.equal(h.calls.length,1);const call=h.calls[0];assert.equal(call.input.kind,'draw-guess');assert.deepEqual(Object.keys(call.input.input).sort(),['height','strokes','width','wordLength']);assert.doesNotMatch(call.body,/太阳|日头|aliases|answer|category/);
 const input=call.input.input;assert.equal(input.width,478);assert.equal(input.height,356);assert.equal(input.wordLength,2);assert.equal(input.strokes[0].color,'#C0331F');assert.equal(input.strokes[0].width,7);assert.deepEqual(input.strokes[0].points,[[0,100/356],[1,100/356]]);
 assert.ok(h.state.players.every(p=>p.gscore===0));assert.ok(h.chats.some(m=>m.text==='石头'));h.r.disconnect();
});
test('ink/time and model failure never automatically solve the hidden answer',async()=>{
 const h=room(()=>({http:503}));h.r.emit('dg:stroke',{pts:[[0,0],[478,356]],color:'#33291A'});h.advance(40000);await flush();
 assert.equal(h.state.phase,'drawing');assert.ok(h.state.players.every(p=>p.gscore===0));assert.equal(h.chats.filter(m=>m.right).length,0);assert.ok(h.chats.some(m=>/不会自动猜对/.test(m.text)));assert.equal(h.awards.length,0);h.r.disconnect();
});
test('eraser removes historical ink from a later guess request instead of leaking the cleared drawing',async()=>{
 const h=room();h.r.emit('dg:stroke',{pts:[[0,100],[478,100]],color:'#33291A'});h.r.emit('dg:stroke',{pts:[[0,100],[478,100]],erase:true});h.advance(350);await flush();assert.equal(h.calls.length,0);
 h.r.emit('dg:stroke',{pts:[[20,250],[400,250]],color:'#5A8F1E'});h.r.emit('local:finish');h.advance(0);await flush();assert.equal(h.calls.length,1);
 assert.ok(h.calls[0].input.input.strokes.every(s=>s.color==='#5A8F1E'&&s.points.every(p=>p[1]===250/356)));h.r.disconnect();
});
test('dense actual drawing is bounded before the HTTP request and keeps only finite visible coordinates',async()=>{
 const h=room();
 for(let i=0;i<30;i++)h.r.emit('dg:stroke',{pts:Array.from({length:300},(_,j)=>[j*2,i*10]),color:'#33291A'});
 h.r.emit('local:finish');h.advance(0);await flush();assert.equal(h.calls.length,1);
 const call=h.calls[0],strokes=call.input.input.strokes;assert.ok(strokes.length<=64);assert.ok(strokes.reduce((n,s)=>n+s.points.length,0)<=2048);assert.ok(strokes.every(s=>s.points.length>=1&&s.points.length<=128&&s.points.every(p=>p.every(n=>Number.isFinite(n)&&n>=0&&n<=1))));assert.ok(Buffer.byteLength(call.body)<131072);h.r.disconnect();
});
test('only an actual matching model guess uses the old normalized judge and local points, never coins',async()=>{
 const h=room(()=>({source:'model',decision:{guesses:[' 日头！ ']}}));h.r.emit('dg:stroke',{pts:[[0,0],[478,356]],color:'#33291A'});h.advance(350);await flush();
 assert.equal(h.state.phase,'result');assert.equal(h.chats.filter(m=>m.right).length,1);assert.equal(h.state.players.find(p=>!p.ai).gscore,20);assert.ok(h.state.players.find(p=>p.ai).gscore>=10);assert.equal(h.awards.length,0);h.r.disconnect();
});
test('clear/recreate/seat/account/dispose invalidate a held guess without changing later round scores',async()=>{
 for(const action of ['clear','recreate','seat','account','dispose']){
  const d=deferred(),h=room(()=>d.promise);h.r.emit('dg:stroke',{pts:[[0,0],[478,356]],color:'#33291A'});h.advance(350);
  if(action==='clear')h.r.emit('dg:clear');else if(action==='recreate')h.r.emit('dg:create',{name:'新房'});else if(action==='seat')h.r.emit('dg:inviteAi');else if(action==='account')h.setProfile({...h.profile(),account:'6597355'});else h.r.disconnect();
  assert.equal(h.calls[0].signal.aborted,true);const count=h.chats.length;d.resolve({source:'model',decision:{guesses:['太阳']}});await flush();assert.equal(h.chats.length,count);assert.equal(h.chats.filter(m=>m.right).length,0);assert.equal(h.awards.length,0);h.r.disconnect();
 }
});
test('natural round expiry invalidates a held guess even after the answer is publicly revealed',async()=>{
 const d=deferred(),h=room(()=>d.promise);h.r.emit('dg:stroke',{pts:[[0,0],[478,356]],color:'#33291A'});h.advance(350);h.advance(90000);
 assert.equal(h.state.phase,'result');assert.equal(h.calls[0].signal.aborted,true);d.resolve({source:'model',decision:{guesses:['太阳']}});await flush();assert.ok(h.state.players.every(p=>p.gscore===0));assert.equal(h.chats.filter(m=>m.right).length,0);h.r.disconnect();
});
test('model painter uses bounded scaled vectors when ready without restarting the round clock',async()=>{
 const paint=deferred(),h=room(call=>call.input.kind==='draw-guess'?{source:'model',decision:{guesses:['太阳']}}:paint.promise);
 h.r.emit('dg:stroke',{pts:[[0,0],[478,356]],color:'#33291A'});h.advance(350);await flush();h.advance(5250);await flush();
 assert.equal(h.state.round,2);assert.equal(h.calls.at(-1).input.kind,'draw-paint');assert.deepEqual(Object.keys(h.calls.at(-1).input.input).sort(),['height','width','word']);const deadline=h.state.endsAt;
 h.advance(10000);assert.equal(h.strokes.length,0);paint.resolve({source:'model',decision:{strokes:[{color:'#4A3A9B',width:12,points:[[.1,.2],[.8,.7]]}]}});await flush();h.advance(500);
 assert.equal(h.strokes.length,1);assert.deepEqual(h.strokes[0].pts,[[47.800000000000004,71.2],[382.40000000000003,249.2]]);assert.equal(h.strokes[0].size,12);assert.equal(h.state.endsAt,deadline);assert.ok(h.chats.some(m=>/模型绘图/.test(m.text)));h.r.disconnect();
});
test('painter failure is an explicit original-vector fallback and a removed painter cannot paint late',async()=>{
 for(const mode of ['fallback','kick','round','pagehide']){
  const d=deferred(),h=room(call=>call.input.kind==='draw-guess'?{source:'model',decision:{guesses:['太阳']}}:mode==='fallback'?{http:503}:d.promise);
  h.r.emit('dg:stroke',{pts:[[0,0],[478,356]],color:'#33291A'});h.advance(350);await flush();h.advance(5250);await flush();
  if(mode==='fallback'){h.advance(1000);assert.ok(h.strokes.length>0);assert.ok(h.chats.some(m=>/原预制图/.test(m.text)));}
  else{
   if(mode==='kick')h.r.emit('dg:kick',{uid:h.state.drawer});else if(mode==='round')h.advance(91000);else h.event('pagehide');
   assert.equal(h.calls.find(c=>c.input.kind==='draw-paint').signal.aborted,true);const count=h.strokes.length;d.resolve({source:'model',decision:{strokes:[{color:'#000000',width:7,points:[[0,0],[1,1]]}]}});await flush();h.advance(500);assert.equal(h.strokes.length,count);
  }
  assert.equal(h.awards.length,0);h.r.disconnect();
 }
});
test('same-account logout blocks late JSON from applying a tactic, awarding a guess or drawing a model stroke',async()=>{
 for(const kind of ['soccer','draw-guess','draw-paint']){
  const d=deferred();let h;
  if(kind==='soccer')h=await soccer(()=>({jsonPromise:d.promise}));
  else{
   h=room(call=>kind==='draw-paint'&&call.input.kind==='draw-guess'?{source:'model',decision:{guesses:['太阳']}}:{jsonPromise:d.promise});
   h.r.emit('dg:stroke',{pts:[[0,0],[478,356]],color:'#33291A'});h.advance(350);await flush();
   if(kind==='draw-paint'){h.advance(5250);await flush();assert.equal(h.state.round,2);}
  }
  await flush();const target=h.calls.findLast(c=>c.input.kind===kind);h.event('box:logout');assert.equal(h.profile().account,'7121526');assert.equal(target.signal.aborted,true);
  const before={label:h.element('.local-mode').textContent,chats:h.chats?.length,strokes:h.strokes?.length};
  d.resolve({source:'model',decision:kind==='soccer'?{tactic:'shoot'}:kind==='draw-guess'?{guesses:['太阳']}:{strokes:[{color:'#000000',width:7,points:[[0,0],[1,1]]}]}});await flush();h.advance(1000);
  assert.equal(h.element('.local-mode').textContent,before.label);assert.equal(h.chats?.length,before.chats);assert.equal(h.strokes?.length,before.strokes);assert.equal(h.awards.length,0);assert.equal(h.timers.size,0);
  if(kind==='soccer')h.s.disconnect();else{assert.equal(h.closed.length,1);h.r.disconnect();}
 }
});
