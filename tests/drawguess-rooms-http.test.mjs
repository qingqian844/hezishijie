import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {fixtureChallenge} from './helpers/fixture-challenge.mjs';
import {hashPassword,ApiError} from '../server/auth.mjs';
import {createDrawGuessRooms,DRAWGUESS_RULES} from '../server/drawguess-rooms.mjs';

const password='DrawGuessFixtureOnly2026', passwordHash=await hashPassword(password), origin='http://drawguess-fixture.invalid';
const flush=()=>new Promise(setImmediate);
async function fixture({precheck}={}){
  let time=Date.UTC(2026,9,21),number=7300000,draining=false,blocked=false,queueFailure=false,preflight=precheck;
  const store=createStore({filename:':memory:',now:()=>time,accountNumber:()=>String(++number)});
  const profiles=['画猜甲','画猜乙','画猜丙','画猜丁','画猜戊','画猜己','画猜庚'].map(name=>store.createUser({name,passwordHash}));
  for(const p of profiles)store.savePosition(p.account,{scene:'coffee2',server:1});
  const queued=[],enqueue=store.enqueueModeration.bind(store),speak=store.assertCanSpeak.bind(store),resolve=store.resolveSession.bind(store);let sessionReads=0;
  store.resolveSession=cookie=>{sessionReads++;return resolve(cookie);};
  store.assertCanSpeak=(...args)=>{if(blocked)throw new ApiError(403,'MODERATION_MUTED','当前已禁言');return speak(...args);};
  store.enqueueModeration=job=>{if(job.channel==='chat'&&queueFailure)throw new ApiError(503,'MODERATION_UNAVAILABLE','审核暂不可用');const result=enqueue(job);if(job.channel==='chat')queued.push(structuredClone(job));return result;};
  const rooms=createDrawGuessRooms({store,now:()=>time,isDeploymentDraining:()=>draining,randomInt:(min)=>min,...(precheck?{moderateChat:(...args)=>preflight(...args)}:{})});
  const challenge=fixtureChallenge();
  const api=createApi({captchaVerifier:challenge,store,drawGuessRooms:rooms,publicOrigin:origin,rateLimits:false,now:()=>time,isDeploymentDraining:()=>draining});
  const server=http.createServer(async(req,res)=>{if(!await api(req,res)){res.writeHead(404);res.end();}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port,cookies=[],views=[];
  async function request(url,{actor=0,body,method=body===undefined?'GET':'POST',requestOrigin=origin,contentType='application/json',signal}={}){
    const headers={};if(actor!==null&&cookies[actor])headers.Cookie=cookies[actor];if(method!=='GET'){headers['Content-Type']=contentType;if(requestOrigin!==null)headers.Origin=requestOrigin;}
    const response=await fetch(base+url,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal});let data;try{data=await response.json();}catch{data=null;}
    return{status:response.status,data,headers:response.headers};
  }
  async function login(actor){const response=await request('/api/login',{actor:null,body:{account:profiles[actor].account,password,captcha:challenge.issue(time)}});assert.equal(response.status,200);cookies[actor]=response.headers.get('set-cookie').split(';')[0];return response;}
  // Real HTTP password logins and cookie authentication, rather than injected sessions.
  async function close(){rooms.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));challenge.close();store.close();}
  try{for(let i=0;i<profiles.length;i++)await login(i);}catch(error){await close();throw error;}
  async function act(actor,body){const result=await request('/api/drawguess/action',{actor,body});if(result.status===200)views[actor]=result.data;return result;}
  async function state(actor=0,room,since=views[actor]?.cursor??0){const params=new URLSearchParams({since:String(since)});if(room!==undefined)params.set('room',room);const result=await request('/api/drawguess/state?'+params,{actor});if(result.status===200)views[actor]=result.data;return result;}
  function command(actor,action,extra={}){const v=views[actor],s=v.state;return{action,requestId:randomUUID(),since:v.cursor,room:s.room,roomId:s.roomId,memberId:s.memberId,...(['lock','kick'].includes(action)?{revision:s.revision}:{}),...(['stroke','clear','guess'].includes(action)?{round:s.round}:{}),...extra};}
  const create=(actor=0,locked=false)=>act(actor,{action:'create',requestId:randomUUID(),since:0,locked});
  const join=(actor,num)=>act(actor,{action:'join',requestId:randomUUID(),since:0,room:num});
  async function pair(){const first=await create();assert.equal(first.status,200);assert.equal((await join(1,first.data.state.room)).status,200);time+=1200;await state(0);await state(1);assert.equal(views[0].state.phase,'drawing');return views[0].state;}
  async function held(body,mutate){const text=JSON.stringify(body),start=sessionReads;let done,failed;const promise=new Promise((a,b)=>{done=a;failed=b;});const req=http.request(base+'/api/drawguess/action',{method:'POST',headers:{Cookie:cookies[0],Origin:origin,'Content-Type':'application/json','Transfer-Encoding':'chunked'}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>done({status:res.statusCode,data:JSON.parse(Buffer.concat(chunks))}));});req.on('error',failed);req.write(text.slice(0,5));for(let i=0;i<100&&sessionReads===start;i++)await new Promise(r=>setTimeout(r,2));assert.ok(sessionReads>start);await mutate();req.end(text.slice(5));return promise;}
  return{store,profiles,rooms,queued,views,cookies,request,act,state,command,create,join,pair,held,login,advance:n=>{time+=n;},now:()=>time,setDraining:v=>{draining=v;},setBlocked:v=>{blocked=v;},setQueueFailure:v=>{queueFailure=v;},setPrecheck:fn=>{preflight=fn;},close};
}
async function use(fn,options){const f=await fixture(options);try{await fn(f);}finally{await f.close();}}
const ok=response=>{assert.equal(response.status,200,JSON.stringify(response.data));return response.data;};

test('actual two-login HTTP create/list/search join share server identities and private topic; input/auth/query boundaries',()=>use(async f=>{
  assert.equal((await f.request('/api/drawguess/rooms',{actor:null})).status,401);
  assert.equal((await f.request('/api/drawguess/state',{actor:null})).status,401);
  assert.equal((await f.request('/api/drawguess/action',{actor:0,body:{action:'create'},requestOrigin:null})).status,403);
  assert.equal((await f.request('/api/drawguess/action',{body:{action:'create'},requestOrigin:'https://wrong.invalid'})).status,403);
  const created=ok(await f.create()),num=created.state.room;assert.match(num,/^[1-9]\d{3}$/);assert.deepEqual(created.self,{uid:f.profiles[0].account,name:'画猜甲',skin:'#FFBF0C',dress:'default'});
  const lobby=ok(await f.request('/api/drawguess/rooms',{actor:1}));assert.equal(lobby.list[0].num,num);assert.equal(lobby.list[0].owner,'画猜甲');assert.equal(Object.hasOwn(lobby.list[0],'answer'),false);
  ok(await f.join(1,num));f.advance(1200);const a=ok(await f.state(0)),b=ok(await f.state(1));assert.equal(a.state.drawer,a.self.uid);assert.equal(typeof a.state.answer,'string');assert.equal(Object.hasOwn(b.state,'answer'),false);assert.equal(JSON.stringify(b).includes(a.state.answer),false);
  assert.equal((await f.state(2,num)).status,403);assert.equal((await f.request('/api/drawguess/state?room='+num+'&since=0&since=1')).status,400);
  assert.equal((await f.request('/api/drawguess/state?account='+f.profiles[0].account)).status,400);
  assert.equal((await f.act(2,{action:'create',requestId:randomUUID(),since:0,locked:false,uid:f.profiles[0].account,name:'冒名'})).status,400);
  assert.equal((await f.request('/api/drawguess/action',{body:{x:'x'.repeat(18000)}})).status,413);
  assert.equal((await f.request('/api/drawguess/action',{body:{},contentType:'text/plain'})).status,415);
}));

test('lock, six seats, kick and host handoff are authoritative; station/scene membership cannot be asserted by clients',()=>use(async f=>{
  const room=ok(await f.create()).state;ok(await f.act(0,f.command(0,'lock',{on:true})));
  assert.equal((await f.join(1,room.room)).status,403);assert.equal(ok(await f.request('/api/drawguess/rooms',{actor:1})).list[0].locked,true);
  ok(await f.act(0,f.command(0,'lock',{on:false})));for(let i=1;i<6;i++)ok(await f.join(i,room.room));assert.equal((await f.join(6,room.room)).status,409);
  await f.state(0);await f.state(1);assert.equal((await f.act(1,f.command(1,'lock',{on:true}))).status,403);
  const stale=f.command(0,'lock',{on:true});ok(await f.act(0,f.command(0,'kick',{uid:f.profiles[5].account})));assert.equal((await f.act(0,stale)).status,409);
  assert.deepEqual(ok(await f.state(5,room.room)).closed,{code:'kicked',reason:'你已被房主移出房间'});assert.equal((await f.join(5,room.room)).status,403);
  ok(await f.join(6,room.room));await f.state(0);ok(await f.act(0,f.command(0,'leave')));await f.state(1);assert.equal(f.views[1].state.players.find(p=>p.uid===f.profiles[1].account).owner,true);
  f.store.savePosition(f.profiles[4].account,{server:2});assert.equal(ok(await f.request('/api/drawguess/rooms',{actor:4})).list.length,0);assert.equal((await f.join(4,room.room)).status,404);
  f.store.savePosition(f.profiles[4].account,{scene:'coffee'});assert.equal((await f.state(4)).status,403);
}));

test('drawer strokes, erase and clear synchronize through bounded events; non-drawer/stale generation/round are rejected',()=>use(async f=>{
  await f.pair();const before=f.views[1].cursor,stroke=f.command(0,'stroke',{pts:[[0,0],[478,356]],color:'#33291a',size:7,erase:false});
  ok(await f.act(0,stroke));const b=ok(await f.state(1,undefined,before));const event=b.events.find(e=>e.name==='dg:stroke');assert.deepEqual(event.data.pts,stroke.pts);assert.equal(event.data.uid,f.profiles[0].account);assert.equal(event.data.color,'#33291A');assert.equal(b.reset,false);
  assert.equal((await f.act(1,f.command(1,'stroke',{pts:[[1,1],[2,2]],color:'#000000',size:7,erase:false}))).status,403);
  for(const patch of [{pts:[[NaN,2],[3,4]]},{pts:[[0,-1],[2,2]]},{pts:[[0,0],[479,356]]},{pts:Array.from({length:129},()=>[0,0])},{size:25},{size:1.2},{color:'url(evil)'},{erase:'yes'},{roomId:['wrong']}])assert.equal((await f.act(0,{...f.command(0,'stroke',{pts:[[1,1],[1,1]],color:'#000000',size:7,erase:false}),...patch})).status,400);
  ok(await f.act(0,f.command(0,'stroke',{pts:[[1,1],[2,2]],color:'#33291A',size:7,erase:true})));assert.equal(ok(await f.state(1)).events.some(e=>e.name==='dg:stroke'&&e.data.erase),true);
  ok(await f.act(0,f.command(0,'clear')));const redraw=ok(await f.state(1,undefined,0));assert.deepEqual(redraw.state.strokes,[]);assert.equal(redraw.events.some(e=>e.name==='dg:cleared'),true);
  const oldRound=f.command(0,'stroke',{pts:[[1,1],[2,2]],color:'#000000',size:7,erase:false});const answer=f.views[0].state.answer;ok(await f.act(1,f.command(1,'guess',{text:answer})));f.advance(5000);await f.state(0);await f.state(1);assert.equal((await f.act(0,oldRound)).status,409);
}));

test('duplicate create/join/ink/guess request IDs do not reapply and a changed body cannot reuse a receipt',()=>use(async f=>{
  const create={action:'create',requestId:randomUUID(),since:0,locked:false},first=ok(await f.act(0,create));assert.equal(ok(await f.act(0,create)).state.roomId,first.state.roomId);assert.equal(ok(await f.act(0,create)).replayed,true);assert.equal((await f.act(0,{...create,locked:true})).status,409);
  const join={action:'join',requestId:randomUUID(),since:0,room:first.state.room};const joined=ok(await f.act(1,join));assert.equal(ok(await f.act(1,join)).state.memberId,joined.state.memberId);f.advance(1200);await f.state(0);await f.state(1);
  const stroke=f.command(0,'stroke',{pts:[[1,1],[2,2]],color:'#000000',size:7,erase:false});await Promise.all([f.act(0,stroke),f.act(0,stroke)]);assert.equal(ok(await f.state(1,undefined,0)).state.strokes.length,1);
  const guess=f.command(1,'guess',{text:f.views[0].state.answer});const response=ok(await f.act(1,guess));const points=response.state.players.map(p=>p.gscore);ok(await f.act(1,guess));assert.deepEqual(f.views[1].state.players.map(p=>p.gscore),points);assert.equal(f.queued.length,1);
}));

test('90s/5s rotation and two turns each reveal only finished answers, finish with scores and zero wallet mutation',()=>use(async f=>{
  await f.pair();const saved=f.profiles.map(p=>f.store.getProfile(p.account));f.setDraining(true);assert.equal((await f.create(2)).status,503);assert.equal((await f.join(2,f.views[0].state.room)).status,503);
  const seen=[];for(let turn=0;turn<4;turn++){
    const drawer=turn%2,guesser=1-drawer;await f.state(drawer);await f.state(guesser);const word=f.views[drawer].state.answer;assert.equal(f.views[drawer].state.left,90);assert.equal(f.views[drawer].state.total,4);assert.equal(Object.hasOwn(f.views[guesser].state,'answer'),false);assert.equal(seen.includes(word),false);seen.push(word);
    const result=ok(await f.act(guesser,f.command(guesser,'guess',{text:word})));assert.equal(result.state.phase,'result');assert.equal(result.state.hint,word);assert.equal(result.events.some(e=>e.name==='dg:chat'&&e.data.kind==='win'&&e.data.text.includes('答案是「'+word+'」')),true);assert.equal(result.events.some(e=>e.name==='dg:chat'&&e.data.right&&e.data.text==='＊＊'),true);
    f.advance(4999);await f.state(0);await f.state(1);assert.equal(f.views[0].state.phase,'result');f.advance(1);await f.state(0);await f.state(1);
    if(turn<3){assert.equal(f.views[drawer].state.phase,'drawing');assert.equal(Object.hasOwn(f.views[drawer].state,'answer'),false);assert.equal(f.views[drawer].state.hint.includes(word),false);assert.equal(f.views[1-drawer].state.strokes,undefined);}
  }
  assert.equal(f.views[0].state.phase,'over');const over=f.views[0].events.find(e=>e.name==='dg:over')||f.views[1].events.find(e=>e.name==='dg:over');assert.equal(over.data.rounds,4);assert.deepEqual(over.data.board.map(p=>p.coin),[0,0]);assert.deepEqual(over.data.board.map(p=>p.gscore),[220,220]);assert.equal(f.rooms.busyCount(),0);
  f.advance(12000);await f.state(0);assert.equal(f.views[0].state.phase,'over');assert.equal(f.rooms.busyCount(),0);assert.deepEqual(f.profiles.map(p=>f.store.getProfile(p.account)),saved);
}));

test('timeout reaches result at exactly 90s, retains 5s reveal and does not allow an expired round stroke',()=>use(async f=>{
  await f.pair();const old=f.command(0,'stroke',{pts:[[1,1],[2,2]],color:'#000000',size:7,erase:false}),word=f.views[0].state.answer;
  f.advance(89999);await f.state(0);await f.state(1);assert.equal(f.views[0].state.phase,'drawing');f.advance(1);await f.state(0);await f.state(1);assert.equal(f.views[1].state.phase,'result');assert.equal(f.views[1].state.hint,word);assert.equal(f.rooms.busyCount(),1);assert.equal((await f.act(0,old)).status,409);
}));

test('disconnect grace rejoin rotates member generation; stale leave/ink cannot touch replacement membership and expired hosts transfer',()=>use(async f=>{
  await f.pair();const old=f.command(0,'leave'),room=old.room;ok(await f.act(0,f.command(0,'disconnect')));await f.state(1);assert.equal(f.views[1].state.players.find(p=>p.uid===f.profiles[0].account).connected,false);
  const rejoined=ok(await f.join(0,room));assert.notEqual(rejoined.state.memberId,old.memberId);ok(await f.act(0,old));assert.equal(ok(await f.state(0)).state.memberId,rejoined.state.memberId);
  assert.equal((await f.act(0,{...f.command(0,'stroke',{pts:[[1,1],[2,2]],color:'#000000',size:7,erase:false}),memberId:old.memberId})).status,403);
  f.advance(45000);await f.state(1);f.advance(45001);await f.state(1);assert.equal(f.views[1].state.phase,'waiting');assert.equal(f.views[1].state.players.length,1);assert.equal(f.views[1].state.players[0].owner,true);assert.deepEqual(ok(await f.state(0,room)).closed,{code:'expired',reason:'连接已过期，请重新加入房间'});
  ok(await f.join(0,room));const final=f.command(0,'leave');ok(await f.act(0,final));const newRoom=ok(await f.create(0));assert.notEqual(newRoom.state.roomId,old.roomId);ok(await f.act(0,final));assert.equal(ok(await f.state(0)).state.roomId,newRoom.state.roomId);
  ok(await f.act(0,f.command(0,'leave')));await f.state(1);ok(await f.act(1,f.command(1,'leave')));
  const reused=ok(await f.create(0));assert.equal(reused.state.room,old.room);assert.notEqual(reused.state.roomId,old.roomId);
  ok(await f.act(0,old));assert.equal(ok(await f.state(0)).state.roomId,reused.state.roomId);
  assert.equal((await f.act(0,{...old,action:'stroke',requestId:randomUUID(),round:1,pts:[[1,1],[2,2]],color:'#000000',size:7,erase:false})).status,403);
  assert.equal(ok(await f.state(0)).state.roomId,reused.state.roomId);
}));

test('real moderation outbox/retraction covers message101+, disallows muted chat, never counts durable jobs as deployment busy',()=>use(async f=>{
  ok(await f.create());const first=ok(await f.act(0,f.command(0,'guess',{text:'最早普通消息甲'})));const firstJob=f.queued[0],firstId=first.events.find(e=>e.name==='dg:chat').data.id;
  for(let i=0;i<110;i++){f.advance(1000);ok(await f.act(0,f.command(0,'guess',{text:'后续普通消息'+i})));}
  assert.equal(f.queued.length,111);assert.equal(firstJob.context.field,'drawguess');assert.equal(firstJob.context.id,firstId);assert.equal(firstJob.channel,'chat');assert.equal(f.rooms.busyCount(),0);
  const decision={verdict:'violation',category:'severe_abuse',confidence:0.99,evidence:['消息']},allow={verdict:'allow',category:'none',confidence:0.99,evidence:[]};let job;
  for(;;){job=f.store.nextModerationJob({workerId:'drawguess-http',leaseMs:60000});assert.ok(job);if(job.eventId===firstId)break;f.store.completeModerationJob({id:job.id,leaseToken:job.leaseToken,decision:allow});}
  const result=f.store.completeModerationJob({id:job.id,leaseToken:job.leaseToken,decision,confirmation:decision});assert.equal(result.applied,true);assert.equal(f.rooms.retractModeration(result,job),true);assert.equal(f.rooms.retractModeration(result,job),false);
  const state=ok(await f.state(0,undefined,0));assert.equal(state.events.find(e=>e.name==='dg:chat'&&e.data.id===firstId).data.text,'[内容已撤回]');assert.equal(state.events.some(e=>e.name==='dg:retracted'&&e.data.id===firstId),true);assert.equal(JSON.stringify(state.events).includes('最早普通消息甲'),false);
  assert.equal((await f.act(0,f.command(0,'guess',{text:'新的消息'}))).status,403);assert.equal(f.rooms.busyCount(),0);
}));

test('async precheck cannot leave moderation jobs or chat after scope/session/round change; pending action is busy only until settled',()=>use(async f=>{
  await f.pair();let release;f.setPrecheck(()=>new Promise(resolve=>{release=resolve;}));const original=f.queued.length;
  const pending=f.act(1,f.command(1,'guess',{text:'尚未公布的消息'}));while(!release)await flush();assert.equal(f.rooms.busyCount(),2);f.store.savePosition(f.profiles[1].account,{scene:'coffee'});release({allowed:true});assert.equal((await pending).status,409);assert.equal(f.queued.length,original);
  f.store.savePosition(f.profiles[1].account,{scene:'coffee2'});ok(await f.join(1,f.views[0].state.room));f.advance(1200);await f.state(0);await f.state(1);release=null;
  const revoked=f.act(1,f.command(1,'guess',{text:'会话已经失效'}));while(!release)await flush();f.store.deleteSession(f.cookies[1]);release({allowed:true});assert.equal((await revoked).status,401);assert.equal(f.queued.length,original);
  await f.login(1);await f.state(1);release=null;const delayed=f.act(1,f.command(1,'guess',{text:'这轮已结束'}));while(!release)await flush();f.advance(90000);await f.state(0);release({allowed:true});assert.equal((await delayed).status,409);assert.equal(f.queued.length,original);
},{precheck:()=>({allowed:true})}));

test('streamed bodies must retain actual authenticated session and scope, and enqueue failure never publishes a room message',()=>use(async f=>{
  const create={action:'create',requestId:randomUUID(),since:0,locked:false};assert.equal((await f.held(create,()=>f.store.savePosition(f.profiles[0].account,{server:2}))).status,409);assert.equal(ok(await f.state(0)).state,null);f.store.savePosition(f.profiles[0].account,{server:1});
  assert.equal((await f.held({...create,requestId:randomUUID()},()=>f.store.deleteSession(f.cookies[0]))).status,401);await f.login(0);ok(await f.create());f.setQueueFailure(true);const before=f.views[0].cursor;assert.equal((await f.act(0,f.command(0,'guess',{text:'不能泄漏'}))).status,503);assert.equal(ok(await f.state(0)).cursor,before);assert.equal(f.queued.length,0);
}));

test('HTTP abort during asynchronous precheck cannot publish chat or enqueue a moderation job',()=>use(async f=>{
  await f.pair();let release,serverSignal;f.setPrecheck((_job,options)=>new Promise(resolve=>{release=resolve;serverSignal=options.signal;}));
  const controller=new AbortController(),body=f.command(1,'guess',{text:'连接关闭后不能公布'}),before=f.queued.length;
  const pending=f.request('/api/drawguess/action',{actor:1,body,signal:controller.signal});const rejected=assert.rejects(pending,error=>error.name==='AbortError');
  while(!release)await flush();assert.equal(f.rooms.busyCount(),2);controller.abort();await rejected;
  for(let i=0;i<100&&!serverSignal.aborted;i++)await new Promise(resolve=>setTimeout(resolve,2));assert.equal(serverSignal.aborted,true);
  release({allowed:true});for(let i=0;i<100&&f.rooms.busyCount()!==1;i++)await flush();assert.equal(f.rooms.busyCount(),1);
  assert.equal(f.queued.length,before);const current=ok(await f.state(0,undefined,0));assert.equal(JSON.stringify(current.events).includes(body.text),false);
},{precheck:()=>({allowed:true})}));

test('stroke frequency and total per-round ink are bounded even across clears',()=>use(async f=>{
  await f.pair();const pts=Array.from({length:128},()=>[1,1]);let rate=false;
  for(let i=0;i<61;i++){const r=await f.act(0,f.command(0,'stroke',{pts:[[1,1],[1,1]],color:'#000000',size:7,erase:false}));if(r.status===429){assert.equal(r.data.code,'DRAWGUESS_RATE');rate=true;break;}ok(r);}assert.equal(rate,true);
  let limited=false;for(let i=0;i<300;i++){if(i%20===0)f.advance(1000);const r=await f.act(0,f.command(0,'stroke',{pts,color:'#000000',size:7,erase:false}));if(r.status===429&&r.data.code==='DRAWGUESS_INK_LIMIT'){limited=true;break;}ok(r);if(i===20)ok(await f.act(0,f.command(0,'clear')));}
  assert.equal(limited,true);assert.equal(DRAWGUESS_RULES.maxRoundPoints,32768);assert.equal(f.rooms.busyCount(),1);
}));

test('close rejects pending publication and releases game memory without changing any wallet profile',()=>use(async f=>{
  ok(await f.create());const saved=f.store.getProfile(f.profiles[0].account);let release;f.setPrecheck(()=>new Promise(resolve=>{release=resolve;}));
  const pending=f.act(0,f.command(0,'guess',{text:'服务关闭后不能公布'}));while(!release)await flush();assert.equal(f.rooms.busyCount(),1);
  f.rooms.close();f.rooms.close();release({allowed:true});assert.equal((await pending).status,503);assert.equal(f.queued.length,0);
  assert.equal(f.rooms.busyCount(),0);assert.equal((await f.state(0)).status,503);assert.deepEqual(f.store.getProfile(f.profiles[0].account),saved);
},{precheck:()=>({allowed:true})}));
