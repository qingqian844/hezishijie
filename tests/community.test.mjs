import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {WebSocket} from 'ws';
import {attachRealtime} from '../server/realtime.mjs';

function fixture(t,{persistent=false}={}){
 let clock=1700000000000,n=4567800;
 const dir=resolve('work/test-databases');mkdirSync(dir,{recursive:true});const folder=persistent?mkdtempSync(join(dir,'community-')):null,filename=folder?join(folder,'world.sqlite'):':memory:';
 let store=createStore({filename,now:()=>clock,accountNumber:()=>String(++n)});
 t.after(()=>{store.close();if(folder)rmSync(folder,{recursive:true,force:true});});
 return {get store(){return store;},user(name='社区盒子'){return store.createUser({name,passwordHash:'scrypt$fixture'}).account;},advance(ms){clock+=ms;},reopen(){store.close();store=createStore({filename,now:()=>clock,accountNumber:()=>String(++n)});},friends(a,b){const request=store.requestFriend(a,b).request;store.respondFriend(b,request.id,'accept');}};
}
test('public player cards expose only real public growth and appearance',t=>{
 const f=fixture(t),a=f.user('读者'),b=f.user('名片主人');f.store.getMissions(b);
 const privateBefore=f.store.getProfile(b),card=f.store.getPublicPlayer(a,b).user;
 assert.deepEqual(Object.keys(card).sort(),['account','boxAge','farm','followingSpirit','garage','home','kunta','kuntaAppearance','name','outfit','professions','progress','skin','team']);
 assert.equal(card.account,b);assert.equal(card.name,'名片主人');assert.equal(card.progress.level,1);assert.equal(card.farm.level,1);assert.equal(card.farm.xp,0);assert.equal(card.home,null);assert.equal(card.kunta,null);assert.equal(card.kuntaAppearance,null);assert.equal(card.professions.length,4);
 const text=JSON.stringify(card);for(const field of ['coins','bankCoins','password','inventory','token','session','position'])assert.ok(!text.includes('"'+field+'"'));
 assert.deepEqual(f.store.getProfile(b),privateBefore);
});
test('blocked users cannot read cards; unknown accounts are never fabricated',t=>{
 const f=fixture(t),a=f.user(),b=f.user();f.store.blockFriend(a,b);
 assert.throws(()=>f.store.getPublicPlayer(a,b),{code:'PLAYER_UNAVAILABLE'});assert.throws(()=>f.store.getPublicPlayer(b,a),{code:'PLAYER_UNAVAILABLE'});
 assert.throws(()=>f.store.getPublicPlayer(a,'9999999'),{code:'ACCOUNT_NOT_FOUND'});assert.throws(()=>f.store.getPublicPlayer(a,'not-an-account'),{code:'INVALID_ACCOUNT'});
});
test('welcome snapshots actual offline time and unique authorized visitors',t=>{
 const f=fixture(t),owner=f.user(),visitor=f.user(),stranger=f.user();f.friends(owner,visitor);
 f.store.recordPresence(owner,true);f.advance(1000);f.store.recordPresence(owner,false);f.advance(60000);
 assert.throws(()=>f.store.recordHomeVisit(stranger,owner,'home'),{code:'VISIT_FORBIDDEN'});
 assert.equal(f.store.recordHomeVisit(owner,owner,'home'),false);assert.equal(f.store.recordHomeVisit(visitor,owner,'farm'),false);
 f.store.recordHomeVisit(visitor,owner,'home');f.store.recordHomeVisit(visitor,owner,'mushroom1');f.advance(180000);
 const session=f.store.createSession(owner),welcome=f.store.getHomeWelcome(owner,session.sessionId).welcome;
 assert.equal(welcome.awayMs,240000);assert.equal(welcome.visitors,1);assert.equal(welcome.firstVisit,false);assert.equal(welcome.acknowledged,false);
 f.advance(60000);f.store.recordPresence(owner,true);f.store.recordHomeVisit(visitor,owner,'home');assert.deepEqual(f.store.getHomeWelcome(owner,session.sessionId).welcome,welcome);
});
test('welcome acknowledgement survives reopen and is isolated to its authenticated session',t=>{
 const f=fixture(t,{persistent:true}),a=f.user(),b=f.user(),s=f.store.createSession(a),other=f.store.createSession(b);
 assert.equal(f.store.getHomeWelcome(a,s.sessionId).welcome.firstVisit,true);assert.throws(()=>f.store.acknowledgeHomeWelcome(b,s.sessionId),{code:'WELCOME_NOT_FOUND'});
 assert.throws(()=>f.store.getHomeWelcome(b,s.sessionId),{code:'AUTH_REQUIRED'});
 f.store.acknowledgeHomeWelcome(a,s.sessionId);f.store.acknowledgeHomeWelcome(a,s.sessionId);f.reopen();assert.equal(f.store.getHomeWelcome(a,s.sessionId).welcome.acknowledged,true);assert.equal(f.store.getHomeWelcome(b,other.sessionId).welcome.acknowledged,false);
});
async function httpFixture(t){
 const f=fixture(t),a=f.user('接口盒子'),b=f.user('真实名片'),session=f.store.createSession(a),cookie='box_session='+session.token;
 const api=createApi({store:f.store,rateLimits:false}),server=http.createServer((req,res)=>api(req,res).then(ok=>{if(!ok){res.writeHead(404);res.end();}}));
 server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
 t.after(()=>new Promise(done=>server.close(done)));
 async function request(path,{method='GET',body,authenticated=true,requestOrigin=origin}={}){const res=await fetch(origin+path,{method,headers:{...(authenticated?{Cookie:cookie}:{}),...(method==='GET'?{}:{Origin:requestOrigin,'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});return {status:res.status,data:await res.json()};}
 return {...f,a,b,request,origin,cookie,server};
}
test('HTTP public cards and welcome routes require auth and enforce read/ack boundaries',async t=>{
 const f=await httpFixture(t),path='/api/players/'+f.b+'/public';assert.equal((await f.request(path,{authenticated:false})).status,401);
 const card=await f.request(path);assert.equal(card.status,200);assert.equal(card.data.user.account,f.b);assert.equal((await f.request(path,{method:'POST',body:{}})).status,405);
 assert.equal((await f.request('/api/home/welcome',{authenticated:false})).status,401);assert.equal((await f.request('/api/home/welcome')).data.welcome.acknowledged,false);
 assert.equal((await f.request('/api/home/welcome/acknowledge',{method:'POST',body:{visitors:999}})).status,400);
 assert.equal((await f.request('/api/home/welcome/acknowledge',{method:'POST',body:{},requestOrigin:'https://foreign.example'})).status,403);
 assert.equal((await f.request('/api/home/welcome/acknowledge',{method:'POST',body:{}})).status,200);assert.equal((await f.request('/api/home/welcome')).data.welcome.acknowledged,true);
});
test('accepted realtime room entry records a visit, presence refresh does not duplicate it',async t=>{
 const f=fixture(t),owner=f.user('房主'),visitor=f.user('访客');f.friends(owner,visitor);f.store.recordPresence(owner,false);f.advance(60000);
 const session=f.store.createSession(visitor),server=http.createServer();const realtime=attachRealtime({server,store:f.store,sceneIds:['home','coffee2']});server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
 const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:'box_session='+session.token}}),packets=[];ws.on('message',raw=>packets.push(JSON.parse(raw)));ws.on('error',()=>{});
 t.after(async()=>{ws.terminate();await realtime.close();await new Promise(done=>server.close(done));});
 await once(ws,'open');ws.send(JSON.stringify({type:'join',server:1,scene:'home',owner}));
 await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('visit did not enter')),2000);ws.on('message',raw=>{if(JSON.parse(raw).type==='presence'){clearTimeout(timer);resolve();}});});
 ws.send(JSON.stringify({type:'join',server:1,scene:'home',owner}));f.advance(60000);
 const welcome=f.store.getHomeWelcome(owner,f.store.createSession(owner).sessionId).welcome;assert.equal(welcome.visitors,1);assert.equal(welcome.awayMs,120000);
});
