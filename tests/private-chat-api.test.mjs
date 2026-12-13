import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {resolve,join,sep} from 'node:path';
import WebSocket from 'ws';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {attachRealtime} from '../server/realtime.mjs';

async function fixture(t,{rateLimits=false}={}){
 const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const dir=mkdtempSync(join(root,'private-chat-api-'));let n=3334500;
 const store=createStore({filename:join(dir,'world.sqlite'),accountNumber:()=>String(++n)});let realtime;
 const notifications=[];
 const api=createApi({store,rateLimits,onPrivateChat:async event=>{notifications.push(event);await realtime.notifyPrivateChat(event);}});
 const server=createServer((req,res)=>api(req,res).then(handled=>{if(!handled){res.writeHead(404);res.end();}}));
 realtime=attachRealtime({server,store,sceneIds:['coffee2','station','home']});server.listen(0,'127.0.0.1');await once(server,'listening');
 const origin=`http://127.0.0.1:${server.address().port}`,sockets=[];
 const user=name=>{const p=store.createUser({name,passwordHash:'scrypt$test-fixture-not-a-login-hash'}),session=store.createSession(p.account);return {account:p.account,cookie:'box_session='+session.token};};
 const connect=async(a,scene='coffee2',station=1)=>{
  const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{headers:{Cookie:a.cookie,Origin:origin}}),packets=[];sockets.push(ws);ws.on('message',bytes=>packets.push(JSON.parse(bytes.toString())));
  const wait=async predicate=>{const until=Date.now()+3000;while(Date.now()<until){const found=packets.find(predicate);if(found)return found;await new Promise(done=>setTimeout(done,10));}assert.fail('expected realtime packet did not arrive');};
  await wait(p=>p.type==='ready');ws.send(JSON.stringify({type:'join',scene,server:station,x:512,y:400,direction:5}));await wait(p=>p.type==='presence');return {ws,packets,wait};
 };
 async function request(path,a,{body,method=body?'POST':'GET',headers={}}={}){const response=await fetch(origin+path,{method,headers:{...(a?{Cookie:a.cookie}:{}),...(body?{Origin:origin,'Content-Type':'application/json'}:{}),...headers},body:body?JSON.stringify(body):undefined});return {status:response.status,body:await response.json()};}
 function friends(a,b){const req=store.requestFriend(a.account,b.account).request;store.respondFriend(b.account,req.id,'accept');}
 t.after(async()=>{await realtime.close();await new Promise(done=>server.close(done));store.close();const absolute=resolve(dir);assert.ok(absolute.startsWith(root+sep));rmSync(absolute,{recursive:true,force:true});});
 return {store,user,request,friends,connect,notifications};
}

test('private chat HTTP requires session, same origin, accepted friendship and exact request fields',async t=>{
 const x=await fixture(t),a=x.user('私聊甲'),b=x.user('私聊乙'),send={recipient:b.account,text:'你好',requestId:'chat-request-0001'};
 assert.equal((await x.request('/api/private-chats')).status,401);
 assert.equal((await x.request('/api/private-chats/send',a,{body:send,headers:{Origin:'https://outside.invalid'}})).status,403);
 assert.equal((await x.request('/api/private-chats/send',a,{body:send})).status,403);x.friends(a,b);
 assert.equal((await x.request('/api/private-chats/send',a,{body:{...send,sender:b.account}})).status,400);
 assert.equal((await x.request('/api/private-chats/thread?peer='+b.account+'&account='+b.account,a)).status,400);
 const result=await x.request('/api/private-chats/send',a,{body:send});assert.equal(result.status,200);assert.equal(result.body.message.sender.account,a.account);assert.equal(result.body.message.recipient.account,b.account);assert.equal('notifyAccounts' in result.body,false);
 assert.equal(x.notifications.length,1);const again=await x.request('/api/private-chats/send',a,{body:send});assert.equal(again.body.replayed,true);assert.equal(x.notifications.length,1);
 assert.equal((await x.request('/api/private-chats/thread?peer='+b.account,a)).body.messages.length,1);
 x.store.blockFriend(b.account,a.account);assert.equal((await x.request('/api/private-chats/send',a,{body:{...send,requestId:'chat-request-0002'}})).status,403);assert.equal((await x.request('/api/private-chats/thread?peer='+b.account,a)).status,403);
});

test('private messages cross scene and server only to the two authenticated peers; read acknowledgement is persistent and never room-broadcast',async t=>{
 const x=await fixture(t),a=x.user('好友甲'),b=x.user('好友乙'),c=x.user('旁观者');x.friends(a,b);
 const aa=await x.connect(a,'coffee2',1),bb=await x.connect(b,'home',2),cc=await x.connect(c,'coffee2',1);
 const sent=await x.request('/api/private-chats/send',a,{body:{recipient:b.account,text:'跨场景 hi <b>你好</b>',requestId:'cross-room-message-01'}});assert.equal(sent.status,200);
 const received=await bb.wait(p=>p.type==='private-chat-message');await aa.wait(p=>p.type==='private-chat-message');assert.equal(received.message.id,sent.body.message.id);assert.equal(received.peer,a.account);assert.equal(received.message.sender.account,a.account);assert.equal(received.message.text,'跨场景 hi <b>你好</b>');assert.equal(cc.packets.some(p=>p.type.startsWith('private-chat-')),false);
 assert.equal((await x.request('/api/private-chats',b)).body.unread,1);
 const read=await x.request('/api/private-chats/read',b,{body:{peer:a.account,throughId:sent.body.message.id}});assert.equal(read.status,200);assert.equal(read.body.changed,true);const acknowledgement=await aa.wait(p=>p.type==='private-chat-read');assert.equal(acknowledgement.actor,b.account);assert.equal(acknowledgement.readThroughId,sent.body.message.id);
 assert.equal((await x.request('/api/private-chats',b)).body.unread,0);assert.ok((await x.request('/api/private-chats/thread?peer='+b.account,a)).body.messages[0].readAt>0);assert.equal(cc.packets.some(p=>p.type.startsWith('private-chat-')),false);
});

test('offline delivery, reconnect summary and send throttling use real stored messages without modifying wallets',async t=>{
 const x=await fixture(t,{rateLimits:true}),a=x.user('离线甲'),b=x.user('离线乙');x.friends(a,b);const before=x.store.getProfile(a.account);
 for(let i=0;i<60;i++)assert.equal((await x.request('/api/private-chats/send',a,{body:{recipient:b.account,text:'离线 '+i,requestId:'offline-message-'+String(i).padStart(3,'0')}})).status,200);
 assert.equal((await x.request('/api/private-chats/send',a,{body:{recipient:b.account,text:'被限速',requestId:'offline-message-last'}})).status,429);
 const history=await x.request('/api/private-chats/thread?peer='+a.account,b);assert.equal(history.body.messages.length,40);assert.equal(history.body.messages.at(-1).text,'离线 59');assert.equal((await x.request('/api/private-chats',b)).body.unread,60);assert.deepEqual(x.store.getProfile(a.account),before);
 const bb=await x.connect(b,'station',3);assert.equal(bb.packets.some(p=>p.type==='private-chat-message'),false);assert.equal((await x.request('/api/private-chats',b)).body.unread,60);
 assert.equal((await x.request('/api/private-chats/read',b,{body:{peer:a.account,throughId:history.body.messages.at(-1).id}})).status,200);assert.equal((await x.request('/api/private-chats',b)).body.unread,0);
});
