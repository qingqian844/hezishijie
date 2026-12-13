import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {ApiError,hashPassword} from '../server/auth.mjs';

const passwordHash=await hashPassword('RoomFixtureOnly2026');
const origin='http://room-fixture.invalid';
async function fixture({rateLimits=false}={}){
 const dir=await mkdtemp(join(tmpdir(),'hezi-gomoku-room-http-'));let n=7100000;
 const store=createStore({filename:join(dir,'world.sqlite'),accountNumber:()=>String(++n)});
 let draining=false,reads=0,ipBlocked=false;
 const resolve=store.resolveSession.bind(store),ipAllowed=store.assertIpAllowed.bind(store);
 store.resolveSession=(cookie)=>{reads++;return resolve(cookie);};
 store.assertIpAllowed=(ip)=>{if(ipBlocked)throw new ApiError(403,'TEST_IP_BLOCKED','网络暂不可用');return ipAllowed(ip);};
 const profiles=['棋室甲','棋室乙','棋室丙'].map(name=>store.createUser({name,passwordHash}));
 const cookies=profiles.map(p=>'box_session='+store.createSession(p.account).token);
 const api=createApi({store,publicOrigin:origin,rateLimits,isDeploymentDraining:()=>draining});
 const server=http.createServer(async(req,res)=>{if(!await api(req,res)){res.writeHead(404);res.end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 async function request(path,{actor=0,body,method=body===undefined?'GET':'POST',requestOrigin=origin}={}){
  const headers={};if(actor!==null)headers.Cookie=cookies[actor];
  if(method!=='GET'){headers['Content-Type']='application/json';if(requestOrigin!==null)headers.Origin=requestOrigin;}
  const response=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
  return {status:response.status,data:await response.json(),headers:response.headers};
 }
 const get=(actor=0)=>request('/api/gomoku/rooms',{actor});
 const action=(actor,body,extra={})=>request('/api/gomoku/rooms/action',{actor,body,...extra});
 async function pair(){let r=await action(0,{action:'create'});assert.equal(r.status,200);const code=r.data.room.code;
  r=await action(1,{action:'join',code});assert.equal(r.status,200);
  r=await action(0,{action:'ready',roomId:r.data.room.id,revision:r.data.room.revision,ready:true});assert.equal(r.status,200);
  r=await action(1,{action:'ready',roomId:r.data.room.id,revision:r.data.room.revision,ready:true});assert.equal(r.status,200);assert.equal(r.data.room.status,'playing');return r.data.room;
 }
 async function held(body,mutate){
  const text=JSON.stringify(body),before=reads;let resolveResponse,rejectResponse;
  const response=new Promise((resolve,reject)=>{resolveResponse=resolve;rejectResponse=reject;});
  const req=http.request(base+'/api/gomoku/rooms/action',{method:'POST',headers:{Cookie:cookies[0],Origin:origin,'Content-Type':'application/json','Transfer-Encoding':'chunked'}},res=>{
   const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolveResponse({status:res.statusCode,data:JSON.parse(Buffer.concat(chunks).toString())}));
  });req.on('error',rejectResponse);req.write(text.slice(0,5));
  const deadline=Date.now()+3000;while(reads===before&&Date.now()<deadline)await new Promise(r=>setTimeout(r,5));
  assert.ok(reads>before,'request captured initial exact session before releasing body');
  await mutate();req.end(text.slice(5));return response;
 }
 return {store,profiles,cookies,get,action,request,pair,held,setDraining:v=>{draining=v;},setIpBlocked:v=>{ipBlocked=v;},async close(){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));store.close();await rm(dir,{recursive:true,force:true});}};
}
async function use(fn,options){const f=await fixture(options);try{await fn(f);}finally{await f.close();}}
const command=(room,action,extra={})=>({action,roomId:room.id,revision:room.revision,...extra});

test('rooms HTTP enforces login, Origin, scene, queries, bounded strict bodies and nonmember privacy',()=>use(async f=>{
 assert.equal((await f.request('/api/gomoku/rooms',{actor:null})).status,401);
 assert.equal((await f.action(null,{action:'create'})).status,401);
 assert.equal((await f.action(0,{action:'create'},{requestOrigin:'https://wrong.invalid'})).status,403);
 assert.equal((await f.action(0,{action:'create'},{requestOrigin:null})).status,403);
 assert.equal((await f.request('/api/gomoku/rooms?roomId=anything')).status,400);
 assert.equal((await f.action(0,{action:'create',account:f.profiles[1].account})).status,400);
 assert.equal((await f.action(0,{action:'create',board:'x'.repeat(5000)})).status,413);
 const created=await f.action(0,{action:'create'});assert.equal(created.status,200);
 const stranger=await f.get(2);assert.equal(stranger.data.room,null);assert.equal(Object.hasOwn(stranger.data.rooms[0],'board'),false);
 f.store.savePosition(f.profiles[2].account,{scene:'coffee'});
 assert.equal((await f.get(2)).status,403);assert.equal((await f.action(2,{action:'create'})).status,403);
}));

test('two real cookies ready and alternate confirmed stones; heartbeat does not change CAS revision',()=>use(async f=>{
 let room=await f.pair();const polled=await f.get();assert.equal(polled.data.room.revision,room.revision);
 assert.equal((await f.action(1,command(room,'move',{x:7,y:7}))).status,409);
 const first=await f.action(0,command(room,'move',{x:7,y:7}));assert.equal(first.status,200);room=first.data.room;
 assert.equal(room.board[7][7],1);assert.equal(room.turn,2);
 const white=await f.get(1);assert.deepEqual(white.data.room.board,room.board);assert.equal(white.data.room.you,2);
 assert.equal((await f.action(1,command({...room,revision:room.revision-1},'move',{x:8,y:7}))).status,409);
 assert.equal((await f.action(1,command(room,'move',{x:7,y:7}))).status,409);
 assert.equal((await f.action(2,command(room,'move',{x:8,y:7}))).status,403);
 assert.equal((await f.action(1,command(room,'move',{x:8,y:7,color:1}))).status,400);
 const second=await f.action(1,command(room,'move',{x:8,y:7}));assert.equal(second.status,200);
 assert.deepEqual((await f.get()).data.room.board,second.data.room.board);assert.equal(second.data.room.turn,1);
}));

test('concurrent join requests admit one white seat and no third player',()=>use(async f=>{
 const created=(await f.action(0,{action:'create'})).data.room;
 assert.equal((await f.action(0,{action:'join',code:created.code})).status,409);
 const results=await Promise.all([f.action(1,{action:'join',code:created.code}),f.action(2,{action:'join',code:created.code})]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);const room=(await f.get()).data.room;
 assert.equal(room.seats.filter(Boolean).length,2);assert.equal(new Set(room.seats.map(s=>s.account)).size,2);
}));

test('cross-server code is hidden and asserted server/color/board fields cannot bypass scope',()=>use(async f=>{
 const room=(await f.action(0,{action:'create'})).data.room;
 f.store.savePosition(f.profiles[1].account,{server:2});
 assert.deepEqual((await f.get(1)).data.rooms,[]);
 assert.equal((await f.action(1,{action:'join',code:room.code})).status,404);
 assert.equal((await f.action(1,{action:'join',code:room.code,server:1})).status,400);
}));

test('server judges five, forbids post-result move, both must ready rematch, and never awards online coins',()=>use(async f=>{
 f.store.actGomoku(f.profiles[0].account,{action:'start',mode:'ai',human:1});
 const old=structuredClone(f.store.getGomoku(f.profiles[0].account));
 const before=f.profiles.map(p=>f.store.getProfile(p.account));let room=await f.pair();
 for(let i=0;i<9;i++){const who=i%2,x=who===0?3+Math.floor(i/2):Math.floor(i/2),y=who===0?7:0;
  const r=await f.action(who,command(room,'move',{x,y}));assert.equal(r.status,200);room=r.data.room;}
 assert.equal(room.status,'over');assert.equal(room.winner,1);assert.equal(room.winCells.length,5);
 assert.equal((await f.action(1,command(room,'move',{x:9,y:9}))).status,409);
 let r=await f.action(0,command(room,'ready',{ready:true}));assert.equal(r.status,200);assert.equal(r.data.room.status,'over');assert.equal(r.data.room.history.length,9);
 r=await f.action(1,command(r.data.room,'ready',{ready:true}));assert.equal(r.status,200);assert.equal(r.data.room.round,2);assert.equal(r.data.room.status,'playing');assert.equal(r.data.room.history.length,0);
 assert.deepEqual(f.profiles.map(p=>f.store.getProfile(p.account)),before);assert.deepEqual(f.store.getGomoku(f.profiles[0].account),old);
}));

test('actual profile scope hook forfeits departures but preserves same-scene position updates',()=>use(async f=>{
 const room=await f.pair();f.store.savePosition(f.profiles[0].account,{scene:'coffee2',x:450,y:360});
 assert.equal((await f.get(1)).data.room.revision,room.revision);
 f.store.savePosition(f.profiles[0].account,{scene:'coffee'});
 assert.equal((await f.get()).status,403);const other=(await f.get(1)).data.room;
 assert.equal(other.status,'over');assert.equal(other.winner,2);assert.equal(other.reason,'scope_changed');
 f.store.savePosition(f.profiles[0].account,{scene:'coffee2'});assert.equal((await f.get()).data.room,null);
}));

test('streamed room body cannot survive revocation followed by same-account replacement session',()=>use(async f=>{
 const result=await f.held({action:'create'},()=>{f.store.deleteSession(f.cookies[0]);f.store.createSession(f.profiles[0].account);});
 assert.equal(result.status,401);assert.equal(result.data.code,'AUTH_REQUIRED');
 assert.equal(f.store.getGomokuRooms(f.profiles[0].account).room,null);
}));

test('streamed room body rechecks actual scene, server and IP before any synchronous action',()=>use(async f=>{
 let r=await f.held({action:'create'},()=>f.store.savePosition(f.profiles[0].account,{scene:'coffee'}));assert.equal(r.status,409);
 f.store.savePosition(f.profiles[0].account,{scene:'coffee2'});
 r=await f.held({action:'create'},()=>f.store.savePosition(f.profiles[0].account,{server:2}));assert.equal(r.status,409);
 r=await f.held({action:'create'},()=>f.setIpBlocked(true));assert.equal(r.status,403);f.setIpBlocked(false);
 assert.equal(f.store.getGomokuRooms(f.profiles[0].account).room,null);
}));

test('deployment drain rejects create/join/ready while allowing an existing confirmed move and resign',()=>use(async f=>{
 let room=await f.pair();f.setDraining(true);
 assert.equal((await f.action(2,{action:'create'})).status,503);assert.equal((await f.action(2,{action:'join',code:room.code})).status,503);
 assert.equal((await f.action(0,command(room,'ready',{ready:true}))).status,503);
 const moved=await f.action(0,command(room,'move',{x:7,y:7}));assert.equal(moved.status,200);room=moved.data.room;
 assert.equal((await f.action(1,command(room,'resign'))).status,200);
}));

test('per-account room poll budget remains active under the separate bounded shared-IP room bucket',()=>use(async f=>{
 // Three authenticated players behind one NAT exceed the unrelated all-IP300
 // limit while each stays within the room120/account budget.
 for(let i=0;i<120;i++)assert.deepEqual((await Promise.all([f.get(0),f.get(1),f.get(2)])).map(r=>r.status),[200,200,200]);
 for(const actor of [0,1,2])assert.equal((await f.get(actor)).status,429);
},{rateLimits:true}));
