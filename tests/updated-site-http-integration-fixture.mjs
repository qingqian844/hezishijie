import assert from 'node:assert/strict';
import http from 'node:http';
import {WebSocket} from 'ws';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join,dirname,basename} from 'node:path';
import {randomUUID} from 'node:crypto';
import {fixtureChallenge} from './helpers/fixture-challenge.mjs';
import {createGameServer} from '../server/index.mjs';
export const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export const modules=[['antguard','termitarium'],['alchemy','treeHouse'],['bhcatch','blackHole'],['world-battles','stonehenge']];
export async function fixture(t){
 const directory=mkdtempSync(join(tmpdir(),'box-updated-http-')),dataFile=join(directory,'isolated.sqlite');let time=Date.UTC(2026,9,19,4);const sockets=[],held=[],trace=[];
 const challenge=fixtureChallenge();t.after(()=>challenge.close());
 const game=await createGameServer({captchaVerifier:challenge,dataFile,now:()=>time,moderation:false,apiOptions:{now:()=>time,rateLimits:false}}),address=await game.listen(0,'127.0.0.1'),origin='http://127.0.0.1:'+address.port,db=new DatabaseSync(dataFile,{readOnly:true});assert.ok(address.port>0&&!new Set([4173,4174]).has(address.port));
 async function api(path,{actor,cookie=actor?.cookie,method='GET',body,originHeader=origin}={}){
  assert.ok(path.startsWith('/api/'));const response=await fetch(origin+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(!['GET','HEAD'].includes(method)&&originHeader!==null?{Origin:originHeader}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)}),raw=await response.text();let data;try{data=JSON.parse(raw);}catch{data=null;}
  trace.push({path,method,status:response.status,code:data?.code,action:body?.action});return {status:response.status,data,allow:response.headers.get('allow'),cookie:response.headers.get('set-cookie')?.split(';')[0]};
 }
 async function user(name){const password='Isolated-Updated-20261019';const reply=await api('/api/register',{method:'POST',body:{name,password,confirmPassword:password,captcha:challenge.issue(time)}});assert.equal(reply.status,201,JSON.stringify(reply.data));assert.ok(reply.cookie);return {account:reply.data.profile.account,cookie:reply.cookie};}
 async function connect(actor,scene='blackHole',server=1){
  const socket=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:actor.cookie}}),packets=[],waiters=[];sockets.push(socket);socket.on('error',()=>{});
  socket.on('message',raw=>{const packet=JSON.parse(raw.toString());packets.push(packet);for(const waiter of [...waiters])if(waiter.check(packet)){clearTimeout(waiter.timer);waiters.splice(waiters.indexOf(waiter),1);waiter.resolve(packet);}});
  function wait(type,predicate=()=>true,from=0){const check=p=>p.type===type&&predicate(p),found=packets.slice(from).find(check);if(found)return Promise.resolve(found);return new Promise((resolve,reject)=>{const waiter={check,resolve,timer:setTimeout(()=>{waiters.splice(waiters.indexOf(waiter),1);reject(Error('real WS timeout '+type+'; got '+packets.slice(from).map(p=>p.type).join(',')));},4000)};waiters.push(waiter);});}
  const channel={socket,packets,wait,send:value=>socket.send(JSON.stringify(value)),async join(nextScene,nextServer=1){const from=packets.length;socket.send(JSON.stringify({type:'join',server:nextServer,scene:nextScene}));return wait('presence',p=>p.self.scene===nextScene&&p.self.server===nextServer,from);}};await wait('ready');await channel.join(scene,server);actor.channel=channel;return channel;
 }
 function hold(actor,path,body){
  const payload=Buffer.from(JSON.stringify(body)),cut=Math.max(1,payload.length-1);let resolveResult,rejectResult;const result=new Promise((resolve,reject)=>{resolveResult=resolve;rejectResult=reject;});
  const request=http.request(origin+path,{method:'POST',headers:{Origin:origin,Cookie:actor.cookie,'Content-Type':'application/json','Content-Length':payload.length}},response=>{const chunks=[];response.on('data',bytes=>chunks.push(bytes));response.on('end',()=>{const data=JSON.parse(Buffer.concat(chunks).toString());trace.push({path,method:'POST',held:true,status:response.statusCode,code:data.code,action:body.action});resolveResult({status:response.statusCode,data});});});request.on('error',rejectResult);request.flushHeaders();request.write(payload.subarray(0,cut));held.push(request);return {result,finish(){request.end(payload.subarray(cut));}};
 }
 const read=(actor,module)=>api('/api/'+module,{actor}),action=(actor,module,body)=>api('/api/'+module+'/action',{actor,method:'POST',body:{requestId:randomUUID(),...body}}),profile=actor=>JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(actor.account).profile);
 t.after(async()=>{for(const request of held)request.destroy();for(const socket of sockets)socket.terminate();game.server.closeAllConnections();await game.close();db.close();const target=resolve(directory);assert.equal(dirname(target),resolve(tmpdir()));assert.ok(basename(target).startsWith('box-updated-http-'));rmSync(target,{recursive:true,force:true});});
 return {game,db,origin,api,user,connect,hold,read,action,profile,trace,advance:ms=>time+=ms,now:()=>time,id:randomUUID};
}
