import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../public/legacy/canvas/gomoku/gomoku.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../public/legacy/canvas/gomoku/index.html',import.meta.url),'utf8');
const ID='731b933a-5b48-4978-98ef-fc403859e603',NEXT='e053b096-9790-48ab-9555-b9de35ff435c';
const copy=value=>JSON.parse(JSON.stringify(value));
const empty=()=>Array.from({length:15},()=>Array(15).fill(0));
function game(options={}) {
 const g={id:ID,revision:0,mode:'local',human:1,board:empty(),history:[],turn:1,status:'playing',winner:null,winCells:null,startedAt:100000,thinking:false,ai:{source:'none'},reward:{coins:0,settled:false,pending:false},...copy(options)};
 for(const p of g.history)g.board[p.y][p.x]=p.color;
 return g;
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function fixture({profile:initial}={}) {
 let profile=initial===null?null:{account:'7121526',server:1,scene:'coffee2',name:'小盒',coins:100,revision:2,...initial},clock=100000,serial=0;
 const els=new Map(),requests=[],lobby=[],timers=new Map(),adopted=[],messages=[],legacy=[],frame={isConnected:true};
 function events(target={}){const handlers=new Map();return Object.assign(target,{addEventListener(n,f){if(!handlers.has(n))handlers.set(n,new Set());handlers.get(n).add(f);},removeEventListener(n,f){handlers.get(n)?.delete(f);},emit(n,detail){for(const f of [...(handlers.get(n)||[])])f({type:n,detail,...detail});}});}
 const context2d=new Proxy({createRadialGradient(){return{addColorStop(){}};}},{get:(o,k)=>k in o?o[k]:(()=>{})});
 function el(id){if(els.has(id))return els.get(id);const classes=new Set(),e=events({id,style:{},dataset:{},hidden:false,disabled:false,textContent:'',innerHTML:'',width:1104,height:1104,isConnected:true,classList:{toggle(k,on){on?classes.add(k):classes.delete(k);},contains:k=>classes.has(k)},getContext:()=>context2d,setAttribute(k,v){this[k]=String(v);},getBoundingClientRect:()=>({left:0,top:0,width:552,height:552}),click(){if(!this.disabled)return this.onclick?.({preventDefault(){}});},focus(){document.activeElement=this;}});els.set(id,e);return e;}
 const api={getProfile:()=>profile,adopt(p){adopted.push(copy(p));profile=copy(p);host.emit('box:profile',p);}};
 const host=events({BoxAPI:api,BoxScenes:{current:'coffee2'},postMessage:(data,origin)=>messages.push({data:copy(data),origin})});
 const win=events({parent:host,frameElement:frame,BoxAPI:api,GomokuEngine:{empty,line:()=>null,choose:()=>{legacy.push('choose');return[7,7];}},heziCoin:{sync(){legacy.push('sync');},claimScore(){legacy.push('claim');return Promise.resolve({reward:{coins:10}});}}});win.window=win;
 const document=events({activeElement:null,hidden:false,getElementById:el});
 class Clock extends Date{constructor(...args){super(...(args.length?args:[clock]));}static now(){return clock;}}
 const sandbox={window:win,parent:host,document,location:{origin:'http://local.test',href:''},innerWidth:1024,innerHeight:645,Date:Clock,console,AbortController,
  addEventListener:win.addEventListener.bind(win),removeEventListener:win.removeEventListener.bind(win),heziCoin:win.heziCoin,
  localStorage:{getItem:key=>key==='box-world-profile'?JSON.stringify(profile):null,setItem(){legacy.push('storage');}},
  setTimeout(fn,ms){timers.set(++serial,{fn,ms,repeat:false});return serial;},clearTimeout:id=>timers.delete(id),setInterval(fn,ms){timers.set(++serial,{fn,ms,repeat:true});return serial;},clearInterval:id=>timers.delete(id),
  fetch(url,options={}){
   // 先查联机席位，再恢复单机棋局。大厅空响应不能冒充单机存档。
   if(url==='/api/gomoku/rooms'){
    lobby.push({method:options.method,credentials:options.credentials,priorRequests:requests.length});
    return Promise.resolve({ok:true,status:200,json:async()=>({room:null,rooms:[],serverTime:clock,disconnectGraceMs:90000})});
   }
   let resolve,reject;const q={url,options,body:options.body?JSON.parse(options.body):undefined,promise:new Promise((a,b)=>{resolve=a;reject=b;}),respond(data,status=200){resolve({ok:status>=200&&status<300,status,json:async()=>copy(data)});},fail(){reject(Error('private provider raw error must not leak'));}};requests.push(q);return q.promise;}
 };
 vm.runInNewContext(source,sandbox,{filename:'gomoku.js'});
 return {e:el,requests,lobby,timers,adopted,messages,legacy,host,win,frame,get profile(){return profile;},setProfile(p){profile=p;},reply(g,extra={}){const q=requests.filter(q=>!q.done).at(-1);assert.ok(q,'expected pending authenticated request');q.done=true;q.respond({gomoku:g,...extra});return q;},pending(){return requests.filter(q=>!q.done);},posts(){return requests.filter(q=>q.body);},async load(g=game()){await flush();this.reply(g);await flush();},run(ms){const found=[...timers].find(([,t])=>t.ms===ms&&!t.repeat);assert.ok(found,'timer '+ms);const[id,t]=found;timers.delete(id);clock+=ms;t.fn();}};
}
// DOM events carry browser event fields, not CustomEvent.detail.
function fire(element,type,fields={}){element.emit(type,fields);}
function point(x,y){return {clientX:24+x*36,clientY:24+y*36,preventDefault(){}};}

test('page stops generic reward tickets and browser engine loading',()=>{
 assert.doesNotMatch(html,/src=["'][^"']*(?:local-coin|engine)\.js/);
 assert.doesNotMatch(source,/claimScore|GomokuEngine|localStorage\.setItem/);
});

test('initial null GET starts one normal server game; start fields contain no score/account/board',async()=>{
 const x=fixture();await flush();
 assert.deepEqual(x.lobby,[{method:'GET',credentials:'same-origin',priorRequests:0}]);
 assert.equal(x.requests[0]?.url,'/api/gomoku');x.reply(null);await flush();
 assert.deepEqual(x.posts().map(q=>q.body),[{action:'start',mode:'ai',human:1}]);x.e('restart').click();assert.equal(x.posts().length,1,'pending start cannot race another start');
 x.reply(game({mode:'ai'}));await flush();assert.equal(x.e('moveCount').textContent,0);assert.deepEqual(x.legacy,[]);
});

test('saved same-screen game resumes without start; pointer and repeated enter wait for a server move',async()=>{
 const x=fixture();await x.load(game());assert.equal(x.posts().length,0);
 fire(x.e('board'),'pointerdown',point(7,7));fire(x.e('board'),'keydown',{key:'Enter',preventDefault(){}});
 assert.deepEqual(x.posts().map(q=>q.body),[{action:'move',gameId:ID,revision:0,x:7,y:7}]);assert.equal(x.e('moveCount').textContent,0,'no optimistic stone');
 x.reply(game({revision:1,history:[{x:7,y:7,color:1}],turn:2}));await flush();assert.equal(x.e('moveCount').textContent,1);
});

test('white seat requests one reserved computer turn and displays actual model source',async()=>{
 const x=fixture();await x.load(game({mode:'ai',human:2}));assert.deepEqual(x.posts().map(q=>q.body),[{action:'think',gameId:ID,revision:0}]);
 fire(x.e('board'),'pointerdown',point(4,4));assert.equal(x.posts().length,1);assert.match(x.e('status').textContent,/思考|等待/);
 x.reply(game({mode:'ai',human:2,revision:1,turn:2,history:[{x:7,y:7,color:1}],ai:{source:'model'}}));await flush();assert.match(x.e('modeNote').textContent,/模型/);assert.equal(x.e('moveCount').textContent,1);
});

test('only server fallback is displayed and raw reason is never rendered',async()=>{
 const x=fixture();await x.load(game({mode:'ai',human:1,ai:{source:'fallback',reason:'private key and provider internals'}}));
 assert.match(x.e('modeNote').textContent,/后备/);assert.doesNotMatch(x.e('modeNote').textContent,/private|provider|key/);assert.deepEqual(x.legacy,[]);
});

test('undo aborts thinking with last confirmed revision and ignores its late board/profile',async()=>{
 const x=fixture();await x.load(game({mode:'ai',turn:2,revision:1,history:[{x:7,y:7,color:1}]}));const think=x.posts().at(-1);x.e('undo').click();
 assert.equal(think.options.signal.aborted,true);assert.deepEqual(x.posts().at(-1).body,{action:'undo',gameId:ID,revision:1});
 x.reply(game({mode:'ai',revision:2}));await flush();think.done=true;think.respond({gomoku:game({mode:'ai',revision:2,turn:1,history:[{x:7,y:7,color:1},{x:8,y:7,color:2}]}),profile:{...x.profile,coins:999,revision:99}});await flush();
 assert.equal(x.e('moveCount').textContent,0);assert.equal(x.profile.coins,100);assert.equal(x.posts().length,2);
});

test('new mode invalidates a computer response and keeps the replacement server game',async()=>{
 const x=fixture();await x.load(game({mode:'ai',turn:2,revision:1,history:[{x:7,y:7,color:1}]}));const old=x.posts().at(-1);x.e('modeLocal').click();
 assert.deepEqual(x.posts().at(-1).body,{action:'start',mode:'local',human:1});const next=x.pending().at(-1);next.done=true;next.respond({gomoku:game({id:NEXT})});await flush();
 old.done=true;old.respond({gomoku:game({mode:'ai',revision:2})});await flush();fire(x.e('board'),'pointerdown',point(1,2));assert.equal(x.posts().at(-1).body.gameId,NEXT);
});

test('failed move is recovered by GET, never replayed; errors remain readable',async()=>{
 const x=fixture();await x.load();fire(x.e('board'),'pointerdown',point(7,7));const q=x.posts()[0];q.done=true;q.fail();await flush();assert.equal(x.e('retry').hidden,false);assert.doesNotMatch(x.e('connection').textContent,/private/);
 x.e('retry').click();await flush();assert.equal(x.requests.at(-1).url,'/api/gomoku');x.reply(game({revision:1,turn:2,history:[{x:7,y:7,color:1}]}));await flush();assert.equal(x.posts().length,1);assert.equal(x.e('moveCount').textContent,1);
});

test('resumed reservation polls only; expiry offers an explicit retry instead of another model call',async()=>{
 const x=fixture();await x.load(game({mode:'ai',human:2,thinking:true}));assert.equal(x.posts().length,0);x.run(1000);await flush();x.reply(game({mode:'ai',human:2,thinking:false}));await flush();
 assert.equal(x.posts().length,0);assert.equal(x.e('retry').hidden,false);x.e('retry').click();await flush();x.reply(game({mode:'ai',human:2}));await flush();assert.equal(x.posts().at(-1).body.action,'think');
});

test('terminal winner/reward and wallet are rendered only from server snapshot',async()=>{
 const x=fixture();await x.load(game({mode:'ai',status:'over',winner:2,reward:{coins:2,settled:true,pending:false}}),);
 assert.match(x.e('status').textContent,/白棋/);assert.match(x.e('rewardStatus').textContent,/2 盒币/);assert.doesNotMatch(x.e('rewardStatus').textContent,/10 盒币/);assert.deepEqual(x.legacy,[]);assert.equal(x.posts().length,0);
});

test('pending reward waits for eligibleAt then GET; only settled amount is called saved',async()=>{
 const x=fixture();await x.load(game({status:'over',winner:1,reward:{coins:3,settled:false,pending:true,eligibleAt:101000}}));
 assert.doesNotMatch(x.e('rewardStatus').textContent,/已保存|已到账/);x.run(1000);await flush();x.reply(game({status:'over',revision:1,winner:1,reward:{coins:0,settled:true,pending:false}}));await flush();assert.match(x.e('rewardStatus').textContent,/0 盒币/);assert.equal(x.posts().length,0);
});

test('close abandons known playing game once with keepalive and aborts late thinking',async()=>{
 const x=fixture();await x.load(game({mode:'ai',human:2}));const q=x.posts()[0];x.e('close').click();x.e('close').click();assert.equal(q.options.signal.aborted,true);
 const abandoned=x.posts().filter(q=>q.body.action==='abandon');assert.equal(abandoned.length,1);assert.equal(abandoned[0].options.keepalive,true);assert.deepEqual(abandoned[0].body,{action:'abandon',gameId:ID,revision:0});assert.equal(x.messages.length,1);
 q.done=true;q.respond({gomoku:game({status:'over',winner:1,reward:{coins:999,settled:true,pending:false}})});await flush();assert.equal(x.e('modal').hidden,true);assert.equal(x.timers.size,0);
});

for(const kind of ['account','server','scene','logout','detached'])test('late reply cannot survive '+kind+' invalidation',async()=>{
 const x=fixture();await x.load();fire(x.e('board'),'pointerdown',point(7,7));const q=x.posts()[0];
 if(kind==='account')x.setProfile({...x.profile,account:'6597355'});if(kind==='server')x.setProfile({...x.profile,server:2});if(kind==='scene'){x.host.BoxScenes.current='home';x.host.emit('box:scenechanged',{id:'home'});}if(kind==='logout')x.host.emit('box:logout');if(kind==='detached')x.frame.isConnected=false;
 if(kind==='account'||kind==='server')x.host.emit('box:profile',x.profile);
 q.done=true;q.respond({gomoku:game({revision:1,history:[{x:7,y:7,color:1}]}),profile:{account:'7121526',server:1,scene:'coffee2',coins:999,revision:99}});await flush();assert.equal(x.adopted.length,0);assert.equal(x.e('moveCount').textContent,0);assert.equal(x.posts().filter(p=>p.body.action==='abandon').length,0,'must not mutate using another context');
});

test('401 invalidates the client without local fallback or subsequent retry actions',async()=>{
 const x=fixture();await flush();x.requests[0].done=true;x.requests[0].respond({code:'UNAUTHORIZED'},401);await flush();const count=x.requests.length;x.e('retry').click();x.e('restart').click();assert.equal(x.requests.length,count);assert.match(x.e('connection').textContent,/登录/);assert.deepEqual(x.legacy,[]);
});

test('malformed server snapshot cannot adopt a wallet or enable board actions',async()=>{
 const x=fixture();await flush();x.reply({...game(),board:[[1]]},{profile:{...x.profile,coins:999}});await flush();assert.equal(x.adopted.length,0);assert.equal(x.e('retry').hidden,false);fire(x.e('board'),'pointerdown',point(1,1));assert.equal(x.posts().length,0);
});

test('keyboard arrows and enter retain focus coordinates and submit the legal server action',async()=>{
 const x=fixture();await x.load();fire(x.e('board'),'keydown',{key:'ArrowLeft',preventDefault(){}});fire(x.e('board'),'keydown',{key:'ArrowUp',preventDefault(){}});fire(x.e('board'),'keydown',{key:' ',preventDefault(){}});assert.deepEqual(x.posts()[0].body,{action:'move',gameId:ID,revision:0,x:6,y:6});
});

test('first standalone open resolves canonical session without reward tickets before restoring the game',async()=>{
 const x=fixture({profile:null});await flush();assert.equal(x.requests[0].url,'/api/session');x.requests[0].done=true;x.requests[0].respond({profile:{account:'7121526',server:1,scene:'coffee2',coins:123,revision:1}});await flush();
 assert.equal(x.requests.at(-1).url,'/api/gomoku');x.reply(game());await flush();assert.equal(x.e('coin').textContent,123);assert.deepEqual(x.legacy,[]);
});

test('resign during thinking uses reserved revision and later model completion cannot replace terminal result',async()=>{
 const x=fixture();await x.load(game({mode:'ai',revision:1,turn:2,history:[{x:7,y:7,color:1}]}));const think=x.posts()[0];x.e('giveup').click();assert.equal(think.options.signal.aborted,true);assert.deepEqual(x.posts().at(-1).body,{action:'resign',gameId:ID,revision:1});
 x.reply(game({mode:'ai',revision:2,status:'over',winner:2,history:[{x:7,y:7,color:1}],reward:{coins:1,settled:true,pending:false}}));await flush();think.done=true;think.respond({gomoku:game({mode:'ai',revision:2,turn:1,history:[{x:7,y:7,color:1},{x:6,y:7,color:2}]})});await flush();assert.match(x.e('status').textContent,/白棋/);assert.match(x.e('rewardStatus').textContent,/1 盒币/);
});

test('choosing white starts a server game, and server-confirmed fresh opening requests thinking once',async()=>{
 const x=fixture();await x.load(game({mode:'ai'}));x.e('chooseWhite').click();assert.deepEqual(x.posts().at(-1).body,{action:'start',mode:'ai',human:2});x.reply(game({id:NEXT,mode:'ai',human:2}));await flush();assert.deepEqual(x.posts().at(-1).body,{action:'think',gameId:NEXT,revision:0});
});

test('same revision clears a stale server reservation and daily cap remains pending without auto settlement loops',async()=>{
 const x=fixture();await x.load(game({status:'over',revision:8,winner:1,reward:{coins:3,settled:false,pending:true,eligibleAt:90000,code:'daily_limit'}}));assert.match(x.e('rewardStatus').textContent,/上限/);assert.equal(x.e('retry').hidden,false);assert.equal([...x.timers.values()].filter(t=>!t.repeat).length,0);
 x.e('retry').click();await flush();x.reply(game({status:'over',revision:8,winner:1,reward:{coins:3,settled:false,pending:true,eligibleAt:90000,code:'daily_limit'}}));await flush();assert.equal(x.posts().length,0);assert.doesNotMatch(x.e('rewardStatus').textContent,/已保存/);
});

test('parent API replacement or detachment during an unresolved body stops timers and cannot adopt it',async()=>{
 for(const kind of ['api','detach']){
  const x=fixture();await x.load();fire(x.e('board'),'pointerdown',point(2,2));const q=x.posts()[0];if(kind==='api')x.host.BoxAPI={getProfile:()=>x.profile};else x.frame.isConnected=false;
  q.done=true;q.respond({gomoku:game({revision:1,history:[{x:2,y:2,color:1}]}),profile:{...x.profile,coins:999,revision:9}});await flush();assert.equal(x.adopted.length,0);assert.equal(x.timers.size,0);
 }
});

test('snapshot mismatch and older revisions cannot overwrite confirmed game or adopt unrelated wallets',async()=>{
 const x=fixture();await x.load(game({revision:3,history:[{x:1,y:1,color:1}],turn:2}));x.win.BoxGomoku.refresh();await flush();x.reply(game({revision:2}));await flush();assert.equal(x.e('moveCount').textContent,1);assert.equal(x.e('retry').hidden,false);
 x.e('retry').click();await flush();x.reply(game({revision:3,history:[{x:1,y:1,color:1}],turn:2}),{profile:{...x.profile,account:'6597355',coins:999}});await flush();assert.equal(x.adopted.length,0);assert.equal(x.e('moveCount').textContent,1);
});

test('pagehide cancels even a later successful JSON body and never adopts its wallet',async()=>{
 const x=fixture();await x.load(game({status:'over',winner:0,reward:{coins:3,settled:true,pending:false}}));x.win.BoxGomoku.refresh();await flush();const q=x.pending().at(-1);x.win.emit('pagehide');q.done=true;q.respond({gomoku:game({status:'over',winner:0,reward:{coins:3,settled:true,pending:false}}),profile:{...x.profile,coins:103,revision:3}});await flush();assert.equal(x.profile.coins,100);assert.equal(x.adopted.length,0);assert.equal(x.timers.size,0);
});

test('standalone session network failure can retry canonical session instead of becoming stuck',async()=>{
 const x=fixture({profile:null});await flush();x.requests[0].done=true;x.requests[0].fail();await flush();assert.equal(x.e('retry').hidden,false);x.e('retry').click();await flush();assert.equal(x.requests.length,2);assert.equal(x.requests.at(-1).url,'/api/session');
});

test('deadline abort rejects a body delivered after timeout and offers a safe GET retry',async()=>{
 const x=fixture();await x.load(game({mode:'ai',human:2}));const q=x.posts()[0];x.run(30000);assert.equal(q.options.signal.aborted,true);q.done=true;q.respond({gomoku:game({mode:'ai',human:2,status:'over',winner:2,reward:{coins:10,settled:true,pending:false}}),profile:{...x.profile,coins:110,revision:3}});await flush();assert.equal(x.adopted.length,0);assert.equal(x.e('retry').hidden,false);assert.equal(x.e('modal').hidden,true);assert.equal(x.posts().length,1);
});

test('a valid response profile updates the visible wallet without client-written balances',async()=>{
 const x=fixture();await x.load();fire(x.e('board'),'pointerdown',point(1,1));x.reply(game({revision:1,history:[{x:1,y:1,color:1}],turn:2}),{profile:{...x.profile,coins:102,revision:3}});await flush();assert.equal(x.profile.coins,102);assert.equal(x.e('coin').textContent,102);assert.equal(x.adopted.length,1);assert.deepEqual(x.legacy,[]);
});

test('closing during initial session bootstrap prevents refresh from reviving its requests',async()=>{
 const x=fixture({profile:null});await flush();const q=x.requests[0];x.e('close').click();x.win.BoxGomoku.refresh();await flush();assert.equal(x.requests.length,1);assert.equal(q.options.signal.aborted,true);q.done=true;q.respond({profile:{account:'7121526',server:1,scene:'coffee2',coins:999,revision:8}});await flush();assert.equal(x.adopted.length,0);assert.equal(x.timers.size,0);
});

test('ordinary pagehide keeps a playing game resumable instead of sending abandon',async()=>{
 const saved=game({revision:1,history:[{x:7,y:7,color:1}],turn:2});const x=fixture();await x.load(saved);x.win.emit('pagehide');await flush();assert.equal(x.posts().length,0,'refresh is not an explicit resign/abandon');assert.equal(x.timers.size,0);
 const resumed=fixture();await resumed.load(saved);assert.equal(resumed.e('moveCount').textContent,1);assert.equal(resumed.posts().length,0);assert.equal(resumed.e('giveup').disabled,false);
});

test('cleared AI source after undo does not deny a computer stone already in server history',async()=>{
 const x=fixture();await x.load(game({mode:'ai',human:2,turn:2,revision:3,history:[{x:7,y:7,color:1}],ai:{source:'none'}}));assert.equal(x.e('moveCount').textContent,1);assert.equal(x.e('modeNote').textContent,'棋局已同步服务器');assert.doesNotMatch(x.e('modeNote').textContent,/尚未落子/);assert.equal(x.posts().length,0);
});
