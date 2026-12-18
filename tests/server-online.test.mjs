import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once,EventEmitter} from 'node:events';
import {mkdir,mkdtemp,writeFile,rm,symlink} from 'node:fs/promises';
import {resolve,dirname,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {WebSocket} from 'ws';
import {createGameServer} from '../server/index.mjs';
import {fixtureChallenge} from './helpers/fixture-challenge.mjs';
import {readHidden} from '../server/reset-password.mjs';

const project=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const temporary=resolve(project,'work/test-databases');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function fixture(t,{synthetic=false,publicOrigin}={}){
  await mkdir(temporary,{recursive:true});const folder=await mkdtemp(resolve(temporary,'online-')),dataFile=resolve(folder,'data/world.sqlite');
  let publicDir;
  if(synthetic){
    publicDir=resolve(folder,'public');await mkdir(resolve(publicDir,'legacy'),{recursive:true});
    await writeFile(resolve(publicDir,'legacy/local-scenes.js'),'const SCENES = {"coffee2":{},"coffee":{},"home":{}};');
    for(const name of ['login','index','game','server'])await writeFile(resolve(publicDir,`legacy/${name}.html`),`<!doctype html><title>${name}</title>`);
    await writeFile(resolve(publicDir,'audio.mp3'),Buffer.from('0123456789'));
    await writeFile(resolve(publicDir,'module.wasm'),Buffer.from([0,97,115,109,1,0,0,0]));
    await writeFile(resolve(publicDir,'.env'),'SHOULD_NOT_BE_SERVED');await writeFile(resolve(publicDir,'dump.sqlite'),'SHOULD_NOT_BE_SERVED');
    await mkdir(resolve(folder,'outside'));await writeFile(resolve(folder,'outside/secret.html'),'SHOULD_NOT_BE_SERVED');
  }
  const sockets=[];let game,base;
  const challenge=fixtureChallenge();
  async function start(){game=await createGameServer({captchaVerifier:challenge,publicDir,dataFile,publicOrigin,apiOptions:{rateLimits:false}});const address=await game.listen(0,'127.0.0.1');base=`http://127.0.0.1:${address.port}`;}
  await start();
  t.after(async()=>{for(const ws of sockets)ws.terminate();await game.close();const rel=relative(temporary,folder);assert.ok(rel&&!rel.startsWith('..'));await rm(folder,{recursive:true,force:true});});
  async function raw(path,{method='GET',headers={},body}={}){
    return new Promise((resolve,reject)=>{const url=new URL(base);const req=http.request({hostname:url.hostname,port:url.port,path,method,headers},res=>{const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}));});req.on('error',reject);req.setTimeout(5000,()=>req.destroy(Error('HTTP request timed out')));req.end(body);});
  }
  async function api(path,{method='GET',cookie,body,origin=publicOrigin||base}={}){
    const response=await raw(path,{method,headers:{...(cookie?{Cookie:cookie}:{}),Origin:origin,...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});
    return {...response,data:JSON.parse(response.body.toString()),cookie:response.headers['set-cookie']?.[0]?.split(';')[0]};
  }
  async function register(name='测试玩家'){
    const password=randomBytes(18).toString('base64url'),result=await api('/api/register',{method:'POST',body:{name,password,captcha:challenge.issue()}});assert.equal(result.status,201);return {...result,password,account:result.data.profile.account};
  }
  async function connect(cookie,{origin=publicOrigin||base,path='/ws'}={}){
    const ws=new WebSocket(base.replace('http:','ws:')+path,{origin,headers:cookie?{Cookie:cookie}:{}});sockets.push(ws);
    const packets=[],waiters=[];ws.on('error',()=>{});
    ws.on('message',raw=>{const packet=JSON.parse(raw.toString());packets.push(packet);for(const waiter of [...waiters])if(waiter.test(packet)){waiters.splice(waiters.indexOf(waiter),1);clearTimeout(waiter.timer);waiter.resolve(packet);}});
    function wait(type,predicate=()=>true,from=0){const check=p=>p.type===type&&predicate(p),found=packets.slice(from).find(check);if(found)return Promise.resolve(found);return new Promise((resolve,reject)=>{const waiter={test:check,resolve,timer:setTimeout(()=>{waiters.splice(waiters.indexOf(waiter),1);reject(Error(`Timed out waiting for ${type}`));},4000)};waiters.push(waiter);});}
    await wait('ready');return {ws,packets,wait,send:packet=>ws.send(JSON.stringify(packet)),async join(scene='coffee2',server=1){const from=packets.length;ws.send(JSON.stringify({type:'join',scene,server}));return wait('presence',p=>p.self.scene===scene&&p.self.server===server,from);}};
  }
  async function refused(cookie,{origin=publicOrigin||base,path='/ws'}={}){
    return new Promise((resolve,reject)=>{const ws=new WebSocket(base.replace('http:','ws:')+path,{origin,headers:cookie?{Cookie:cookie}:{}});sockets.push(ws);const timer=setTimeout(()=>{ws.terminate();reject(Error('Upgrade was not rejected promptly'));},4000);ws.on('error',()=>{});ws.on('unexpected-response',(req,res)=>{clearTimeout(timer);res.resume();ws.terminate();resolve(res.statusCode);});ws.on('open',()=>{clearTimeout(timer);ws.terminate();reject(Error('Unexpected upgrade acceptance'));});});
  }
  return {raw,api,register,connect,refused,folder,dataFile,publicDir,challenge,get base(){return base},get game(){return game},async restart(){for(const ws of sockets)ws.terminate();await game.close();await start();}};
}

test('actual public pages require authentication through encoded and directory aliases',async t=>{
  const f=await fixture(t);
  assert.equal((await f.raw('/')).headers.location,'/legacy/login.html');
  const login=await f.raw('/legacy/login.html');assert.equal(login.status,200);assert.match(login.headers['content-type'],/^text\/html/);assert.ok(login.body.length>1000);assert.equal(login.headers['x-content-type-options'],'nosniff');
  for(const path of ['/legacy/game.html','/legacy/%67ame.html','/%6cegacy/game.html','/legacy/index.html','/legacy/','/legacy/server.html','/legacy/server.html?x=1']){const response=await f.raw(path);assert.equal(response.status,302,path);assert.equal(response.headers.location,'/legacy/login.html');}
  const empty=await f.api('/api/login',{method:'POST',body:{account:'',password:''}});assert.equal(empty.status,400);assert.equal(empty.data.message,'请先注册账号并设置密码');
  const required=await f.api('/api/login',{method:'POST',body:{account:'1',password:'x'}});
  assert.equal(required.status,403);assert.equal(required.data.code,'CAPTCHA_REQUIRED');
  const missing=await f.api('/api/login',{method:'POST',body:{account:'1',password:'x',captcha:f.challenge.issue()}});
  assert.equal(missing.status,401);assert.equal(missing.data.code,'INVALID_CREDENTIALS');
  const user=await f.register();
  const wrong=await f.api('/api/login',{method:'POST',body:{account:user.account,password:'x',captcha:f.challenge.issue()}});
  assert.equal(wrong.status,missing.status);assert.deepEqual(wrong.data,missing.data);
  for(const path of ['/legacy/game.html','/legacy/%67ame.html','/legacy/','/legacy/server.html']){const response=await f.raw(path,{headers:{Cookie:user.cookie}});assert.equal(response.status,200);assert.equal(response.headers['cache-control'],'private, no-store');}
  assert.equal((await f.raw('/legacy/local-api.js')).headers['content-type'],'text/javascript; charset=utf-8');
  const css=await f.raw('/legacy/css/style.css',{method:'HEAD'});assert.equal(css.status,200);assert.equal(css.headers['content-type'],'text/css; charset=utf-8');assert.equal(css.headers['cache-control'],'no-cache');assert.equal(css.body.length,0);
  assert.deepEqual((await f.api('/api/health')).data,{ok:true,drawguess:{protocol:1,busy:0}});
});

test('static routing confines real paths and protects dotfiles, database files, MIME and byte ranges',async t=>{
  const f=await fixture(t,{synthetic:true});
  for(const path of ['/server/store.mjs','/data/world.sqlite','/.env','/%2eenv','/dump.sqlite','/../outside/secret.html','/%2e%2e/outside/secret.html','/%2e%2e%2foutside/secret.html']){const response=await f.raw(path);assert.ok([403,404].includes(response.status),`${path}: ${response.status}`);assert.doesNotMatch(response.body.toString(),/SHOULD_NOT_BE_SERVED/);}
  for(const path of ['/bad%ZZ','/bad%00.html','/legacy%5cgame.html'])assert.equal((await f.raw(path)).status,400,path);
  const link=resolve(f.publicDir,'external');try{await symlink(resolve(f.folder,'outside'),link,process.platform==='win32'?'junction':'dir');assert.equal((await f.raw('/external/secret.html')).status,404);}catch(error){if(!['EPERM','EACCES'].includes(error.code))throw error;t.diagnostic('OS denied symlink creation; containment also tested through traversal paths.');}
  const wasm=await f.raw('/module.wasm');assert.equal(wasm.headers['content-type'],'application/wasm');assert.deepEqual([...wasm.body],[0,97,115,109,1,0,0,0]);
  const partial=await f.raw('/audio.mp3',{headers:{Range:'bytes=2-5'}});assert.equal(partial.status,206);assert.equal(partial.headers['content-range'],'bytes 2-5/10');assert.equal(partial.headers['content-type'],'audio/mpeg');assert.equal(partial.body.toString(),'2345');
  assert.equal((await f.raw('/audio.mp3',{headers:{Range:'bytes=-3'}})).body.toString(),'789');
  const head=await f.raw('/audio.mp3',{method:'HEAD'});assert.equal(head.status,200);assert.equal(head.headers['content-length'],'10');assert.equal(head.body.length,0);
  for(const range of ['bytes=99-100','bytes=5-2','bytes=0-1,3-4','bytes=-0'])assert.equal((await f.raw('/audio.mp3',{headers:{Range:range}})).status,416);
  assert.equal((await f.raw('/audio.mp3',{method:'POST'})).status,405);
});

test('real HTTP sessions authenticate WebSockets and isolate stations; logout closes the live socket',async t=>{
  const f=await fixture(t),a=await f.register('甲方玩家'),b=await f.register('乙方玩家');
  assert.equal(await f.refused(),401);assert.equal(await f.refused(a.cookie,{origin:'https://attacker.invalid'}),403);
  assert.equal(await f.refused(a.cookie,{path:'/not-a-socket'}),404);
  const wa=await f.connect(a.cookie),wb=await f.connect(b.cookie);await wa.join();const presence=await wb.join();assert.equal(presence.players[0].account,a.account);
  wa.send({type:'chat',account:b.account,name:'伪造名称',text:'真实 HTTP 会话联机测试'});const chat=await wb.wait('chat');assert.equal(chat.account,a.account);assert.equal(chat.name,'甲方玩家');
  wa.send({type:'move',x:532,y:404,direction:2,moving:true});assert.equal((await wb.wait('move')).x,532);
  assert.equal((await wb.join('coffee2',120)).players.length,0);assert.deepEqual((await f.api('/api/stations')).data,{total:2,servers:{1:1,120:1}});
  const left=once(wa.ws,'close');assert.equal((await f.api('/api/logout',{method:'POST',cookie:a.cookie,body:{}})).status,200);assert.equal((await left)[0],4001);
  assert.equal((await f.api('/api/session',{cookie:a.cookie})).status,401);assert.equal(await f.refused(a.cookie),401);
});

test('a complete server stop and restart preserve identity, wallet, inventory, saves, session and WebSocket position',async t=>{
  const f=await fixture(t),user=await f.register('重启玩家');
  const bought=await f.api('/api/shop/purchase',{method:'POST',cookie:user.cookie,body:{itemId:'n95'}});assert.equal(bought.status,200);
  assert.equal((await f.api('/api/bank',{method:'POST',cookie:user.cookie,body:{action:'deposit',amount:500}})).status,200);
  const retired=await f.api('/api/saves/moodnote',{method:'PUT',cookie:user.cookie,body:{data:{text:'重启保留'}}});
  assert.equal(retired.status,409);assert.equal(retired.data.code,'MOOD_BREAD_SHARED');
  assert.equal((await f.api('/api/saves/sokoban',{method:'PUT',cookie:user.cookie,body:{data:{level:4}}})).status,200);
  const ws=await f.connect(user.cookie);await ws.join('coffee2',120);ws.send({type:'move',x:545,y:412,direction:1,moving:true});await delay(100);const closed=once(ws.ws,'close');ws.ws.close();await closed;
  await f.restart();
  const session=await f.api('/api/session',{cookie:user.cookie});assert.equal(session.status,200);const p=session.data.profile;
  assert.equal(p.account,user.account);assert.equal(p.coins,2300);assert.equal(p.bankCoins,500);assert.equal(p.inventory.caps[0][0],'n95');assert.deepEqual([p.server,p.scene,p.x,p.y,p.direction],[120,'coffee2',545,412,1]);
  assert.deepEqual((await f.api('/api/saves/sokoban',{cookie:user.cookie})).data.data,{level:4});
  assert.equal((await f.api('/api/saves/moodnote',{cookie:user.cookie})).data.data,null);
  assert.equal((await f.connect(user.cookie)).ws.readyState,WebSocket.OPEN);
});

function command(args,input){return new Promise((done,reject)=>{const child=spawn(process.execPath,[resolve(project,'server/reset-password.mjs'),...args],{cwd:project,stdio:['pipe','pipe','pipe']});let stdout='',stderr='';child.stdout.on('data',chunk=>stdout+=chunk);child.stderr.on('data',chunk=>stderr+=chunk);child.on('error',reject);child.on('close',code=>done({code,stdout,stderr}));child.stdin.end(input);});}

test('administrator stdin password reset revokes all sessions and live sockets without disclosing passwords',async t=>{
  const f=await fixture(t),user=await f.register('重置玩家');
  const second=await f.api('/api/login',{method:'POST',body:{account:user.account,password:user.password,captcha:f.challenge.issue()}});assert.equal(second.status,200);
  const ws=await f.connect(user.cookie);await ws.join();const closed=once(ws.ws,'close');const password=randomBytes(18).toString('base64url');
  const result=await command(['--account',user.account,'--data-file',f.dataFile],password+'\n');assert.equal(result.code,0);assert.match(result.stdout,/已撤销 2 个会话/);assert.equal((result.stdout+result.stderr).includes(password),false);assert.equal((await closed)[0],4001);
  for(const cookie of [user.cookie,second.cookie])assert.equal((await f.api('/api/session',{cookie})).status,401);
  assert.equal((await f.api('/api/login',{method:'POST',body:{account:user.account,password:user.password,captcha:f.challenge.issue()}})).status,401);
  const login=await f.api('/api/login',{method:'POST',body:{account:user.account,password,captcha:f.challenge.issue()}});assert.equal(login.status,200);assert.equal(login.data.profile.coins,3000);
  const refused=await command(['--account',user.account,'--data-file',f.dataFile,'--password',password],'');assert.equal(refused.code,1);assert.equal((refused.stdout+refused.stderr).includes(password),false);
  const invalid=await command(['--account',user.account,'--data-file',f.dataFile],'tiny\n');assert.equal(invalid.code,1);assert.equal((await f.api('/api/session',{cookie:login.cookie})).status,200);
});

test('hidden terminal input does not echo secret characters and restores raw mode on completion or cancellation',async()=>{
  function terminal(){const input=new EventEmitter();input.isTTY=true;input.isRaw=false;input.setRawMode=value=>input.isRaw=value;input.resume=()=>{};input.pause=()=>{};return input;}
  let output='';const input=terminal(),pending=readHidden('密码：',input,{write:value=>output+=value});input.emit('keypress','s',{name:'s'});input.emit('keypress','密',{name:undefined});input.emit('keypress',undefined,{name:'backspace'});input.emit('keypress','x',{name:'x'});input.emit('keypress','\r',{name:'return'});assert.equal(await pending,'sx');assert.equal(output,'密码：\n');assert.equal(input.isRaw,false);assert.equal(input.listenerCount('keypress'),0);
  const cancelled=readHidden('密码：',input,{write:()=>{}});input.emit('keypress','\u0003',{ctrl:true,name:'c'});await assert.rejects(cancelled,/已取消/);assert.equal(input.isRaw,false);
});

test('configured HTTPS origin enforces same-origin writes and Secure cookies behind a proxy',async t=>{
  const f=await fixture(t,{publicOrigin:'https://game.example.invalid'});
  const denied=await f.api('/api/register',{method:'POST',origin:f.base,body:{name:'测试玩家',password:'unused-password'}});assert.equal(denied.status,403);
  const user=await f.register('安全玩家');assert.match(user.headers['set-cookie'][0],/; Secure/);assert.match(user.headers['set-cookie'][0],/HttpOnly; SameSite=Lax/);
});

test('风云榜 · 两位玩家在真实联机房间开局、结算、跨场查看与切服',async t=>{
  const f=await fixture(t),a=await f.register('星光小队'),b=await f.register('月光小队');
  const board=async user=>{
    const reply=await f.api('/api/scoreboard',{cookie:user.cookie});
    assert.equal(reply.status,200);return reply.data.games.find(g=>g.id==='supperzzle');
  };
  const round=(path,body)=>f.api('/api/rewards/'+path,{method:'POST',cookie:a.cookie,body});
  assert.equal((await f.api('/api/scoreboard',{cookie:b.cookie})).status,409);
  const master=await f.connect(a.cookie),observer=await f.connect(b.cookie);
  await master.join('coffee2');await observer.join('nongshe');
  const start=await round('start',{gameId:'supperzzle'});
  assert.equal(start.status,200);assert.equal((await board(b)).rows.length,0);
  const pages=await Promise.all(['index.html','scoreboard.css','scoreboard.js'].map(name=>
    f.raw('/legacy/canvas/scoreboard/'+name+'?v=video-206',{headers:{Cookie:b.cookie}})));
  assert.deepEqual(pages.map(r=>r.status),[200,200,200]);
  assert.match(pages[0].body.toString(),/小游戏风云榜/);
  await delay(start.data.minDurationMs+20);
  const settled=await round('claim',{ticket:start.data.ticket,score:15});
  assert.equal(settled.status,200);assert.equal(settled.data.reward.coins,15);
  assert.deepEqual((await board(a)).best,{place:1,score:15});
  assert.deepEqual((await board(b)).rows,[{name:'星光小队',score:15,place:1,mine:false}]);
  await observer.join('nongshe',2);
  assert.equal((await board(b)).rows.length,0);
});
