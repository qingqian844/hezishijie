import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,realpathSync,rmSync} from 'node:fs';
import {resolve,join,dirname,basename} from 'node:path';
import {randomUUID} from 'node:crypto';
import {WebSocket} from 'ws';
import {fixtureChallenge} from './fixture-challenge.mjs';
import {createGameServer} from '../../server/index.mjs';
import {MISSIONS,CITIZEN_LEVEL_XP} from '../../server/mission-catalog.mjs';

export const plain=value=>JSON.parse(JSON.stringify(value));
export const settle=()=>new Promise(done=>setImmediate(done));
export const pause=ms=>new Promise(done=>setTimeout(done,ms));
const prefix='episode2-flea-http-',created=new Set();
const tables=['flea_stalls','flea_listings','flea_zone_versions','flea_open_receipts','flea_sales','flea_actions'];

export async function fixture(t,{users=2,time=Date.UTC(2026,9,7,4)}={}){
  const configured=resolve('work/test-databases');mkdirSync(configured,{recursive:true});const root=realpathSync(configured),directory=mkdtempSync(join(root,prefix)),target=realpathSync(directory),filename=join(target,'world.sqlite');
  assert.equal(dirname(target),root);assert.ok(basename(target).startsWith(prefix));created.add(target);
  const began=Date.now(),games=[],sockets=[],clients=[],http=[];let offset=time-began,game,origin;
  // Daylight offset only; normal passage of wall-clock time is retained.
  const now=()=>Date.now()+offset,challenge=fixtureChallenge();
  t.after(async()=>{
    for(const client of clients)client.e.dispatch('pagehide');
    for(const socket of sockets)socket.ws.terminate();
    for(const value of games){value.server.closeAllConnections();await value.close();}
    const actual=realpathSync(target);assert.equal(actual,target);assert.equal(dirname(actual),root);assert.ok(basename(actual).startsWith(prefix));assert.ok(created.has(actual));
    // Only this invocation's newly created, closed and checked fixture is removed.
    rmSync(actual,{recursive:true,force:true});created.delete(actual);
  });
  async function start(){game=await createGameServer({dataFile:filename,captchaVerifier:challenge,now,secureCookies:false,apiOptions:{rateLimits:false}});games.push(game);const address=await game.listen(0,'127.0.0.1');origin='http://127.0.0.1:'+address.port;}
  await start();
  async function api(user,path,{method='GET',body,headers={}}={}){
    const response=await fetch(origin+path,{method,headers:{...(user?.cookie?{Cookie:user.cookie}:{}),...(method!=='GET'?{Origin:origin,'Content-Type':'application/json'}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(5000)});
    const result={status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};http.push({path,method,status:result.status});return result;
  }
  async function ok(user,path,options){const result=await api(user,path,options);assert.equal(result.status,path==='/api/register'?201:200,result.data.message);return result.data;}
  async function register(name){const password='isolated-flea-http-only-12345',signup=await api(null,'/api/register',{method:'POST',body:{name,password,confirmPassword:password,captcha:challenge.issue(now())}});assert.equal(signup.status,201,signup.data.message);await ok({cookie:signup.cookie},'/api/logout',{method:'POST',body:{}});const login=await api(null,'/api/login',{method:'POST',body:{account:signup.data.profile.account,password,captcha:challenge.issue(now())}});assert.equal(login.status,200,login.data.message);assert.ok(/^box_session=/.test(login.cookie));assert.notEqual(login.cookie,signup.cookie);return {account:login.data.profile.account,cookie:login.cookie};}
  const a=await register('隔离摊主甲'),b=users>=2?await register('隔离买家乙'):null,c=users>=3?await register('隔离买家丙'):null;
  function inspect(fn){const db=new DatabaseSync(filename,{timeout:5000});try{return fn(db);}finally{db.close();}}
  const profile=user=>inspect(db=>JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(user.account).profile));
  const snapshot=()=>inspect(db=>({profiles:db.prepare('SELECT account,profile FROM users ORDER BY account').all().map(plain),...Object.fromEntries(tables.map(name=>[name,db.prepare('SELECT * FROM '+name+' ORDER BY rowid').all().map(plain)])),missions:db.prepare('SELECT * FROM mission_progress ORDER BY account').all().map(plain),receipts:db.prepare('SELECT * FROM mission_receipts ORDER BY rowid').all().map(plain)}));
  const counts=()=>inspect(db=>Object.fromEntries(tables.map(name=>[name,db.prepare('SELECT COUNT(*) AS n FROM '+name).get().n])));
  const state=(user,zone=1)=>ok(user,'/api/flea?zone='+zone),action=(user,body,options={})=>api(user,'/api/flea/action',{method:'POST',body,...options});
  async function body(user,action,extras={},requestId=randomUUID(),zone=1){return {action,zone,requestId,expectedVersion:(await state(user,zone)).flea.version,...extras};}
  async function command(user,actionName,extras={},zone=1){const input=await body(user,actionName,extras,randomUUID(),zone),result=await action(user,input);assert.equal(result.status,200,result.data.message);return {body:input,...result};}
  async function connect(user){const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:user.cookie}}),log=[],waiters=[];const socket={ws,log};sockets.push(socket);ws.on('error',()=>{});ws.on('message',raw=>{const packet=JSON.parse(raw.toString());log.push(packet);for(const waiter of [...waiters])if(waiter.check(packet)){clearTimeout(waiter.timer);waiters.splice(waiters.indexOf(waiter),1);waiter.resolve(packet);}});
    function wait(type,predicate=()=>true,{from=0,timeout=3000}={}){const check=packet=>packet.type===type&&predicate(packet),found=log.slice(from).find(check);if(found)return Promise.resolve(found);return new Promise((resolve,reject)=>{const waiter={check,resolve,timer:setTimeout(()=>{waiters.splice(waiters.indexOf(waiter),1);reject(Error('Timed out: '+type));},timeout)};waiters.push(waiter);});}
    await wait('ready');return {...socket,wait,send:packet=>ws.send(JSON.stringify(packet)),async join(scene='shichang01',server=1){const from=log.length;ws.send(JSON.stringify({type:'join',scene,server}));return wait('presence',packet=>packet.self.scene===scene&&packet.self.server===server,{from});}};
  }
  async function ready(user=a,scene='shichang01',server=1){const socket=await connect(user);await socket.join(scene,server);return socket;}
  const furniture=(user,quantity=1)=>ok(user,'/api/home/action',{method:'POST',body:{action:'buy',itemId:'14001',quantity}});
  const hat=(user,itemId='10022')=>ok(user,'/api/shop/purchase',{method:'POST',body:{itemId}});
  async function rent(user=a,slot=1,zone=1){return (await command(user,'rent',{slot},zone)).data.stall;}
  async function list(user,stall,quantity=1,unitPrice=37,category='furniture',itemId='14001'){return (await command(user,'list',{stallId:stall.stallId,category,itemId,quantity,unitPrice},stall.zone)).data.listing;}
  async function buyBody(user,stall,listing,quantity=1){const open=(await command(user,'openShelf',{stallId:stall.stallId},stall.zone)).data;return body(user,'buy',{stallId:stall.stallId,listingId:listing.listingId,quantity,quotedUnitPrice:listing.unitPrice,expectedListingVersion:listing.version,openReceiptId:open.openReceipt.receiptId},randomUUID(),stall.zone);}
  function prepare1046(user){inspect(db=>{const saved=profile(user);saved.citizen={xp:CITIZEN_LEVEL_XP[21],honor:0};db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(saved),user.account);const progress={version:1,activeId:null,step:0,dialogueIndex:0,points:{},claimed:MISSIONS.slice(0,MISSIONS.findIndex(row=>row.id==='1046')).map(row=>row.id),acceptedAt:null,readyAt:null,tutorial:{moved:false,changedScene:false,acknowledged:false}};db.prepare('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at').run(user.account,JSON.stringify(progress),now());});}
  async function begin1046(user){const accepted=await ok(user,'/api/missions/action',{method:'POST',body:{action:'accept',missionId:'1046'}});assert.equal(accepted.missions.active.step,1);const dialogue=await ok(user,'/api/missions/action',{method:'POST',body:{action:'dialogue',missionId:'1046',step:1,dialogueIndex:0}});assert.equal(dialogue.missions.active.step,2);return dialogue;}
  async function restart(){for(const client of clients)client.e.dispatch('pagehide');for(const socket of sockets)socket.ws.terminate();game.server.closeAllConnections();await game.close();await start();}
  async function client(user){const {default:harness}=await import('./flea-market-client-harness.cjs');let current=user,held=false;const requests=[];
    const e=harness.createFleaMarketHarness({profile:profile(user),now,request(url,options={}){const actor=current,row={url,options,account:actor.account,held,delivered:false};requests.push(row);const pending=new Promise((resolve,reject)=>{row.resolve=resolve;row.reject=reject;});row.ready=api(actor,url,{method:options.method||'GET',body:options.body}).then(result=>(row.result=result));row.deliver=async()=>{const result=await row.ready;assert.equal(row.delivered,false);row.delivered=true;if(result.status>=200&&result.status<300)row.resolve(result.data);else row.reject(Object.assign(Error(result.data.message),{status:result.status,code:result.data.code}));await settle();};if(!row.held)row.delivery=row.deliver();return pending;}});
    const adapter={e,requests,hold(value=true){held=value;},account(value){current=value;e.adopt(profile(value));},async drain(){for(let pass=0;pass<30;pass++){await settle();await Promise.all(requests.filter(row=>!row.held&&row.delivery).map(row=>row.delivery));await settle();if(requests.every(row=>row.held||row.delivered))return;}throw Error('Official flea client did not settle');},async open(slot=1){assert.equal(await e.api.openStall(Number(profile(current).scene.slice(-2)),slot),true);await adapter.drain();},async confirm(selector){const button=e.get(selector);assert.ok(button,selector);assert.equal(button.disabled,false,selector);button.click();assert.ok(e.get('.flea-market-confirm'));e.get('.flea-market-confirm').click();await adapter.drain();},async list(itemId='14001',quantity=1,price=37,category='furniture'){if(category==='furniture')e.get('.flea-market-tab_furn_r').click();const tile=e.all('.flea-market-list-item').find(el=>el.dataset.itemId===itemId&&el.dataset.category===category);assert.ok(tile,itemId);tile.click();e.input('.flea-market-quantity',quantity);e.input('.flea-market-price',price);await adapter.confirm('.flea-market-list-submit');return e.api.state.slots.find(s=>s.slot===e.api.currentSlot).stall.listings.at(-1);},async buy(itemId='14001',quantity=1,category='furniture'){if(category==='furniture')e.get('.flea-market-tab_furn').click();const tile=e.all('.flea-market-shelf').find(el=>el.dataset.itemId===itemId&&el.dataset.category===category);assert.ok(tile,itemId);tile.click();e.input('.flea-market-quantity',quantity);await adapter.confirm('.flea-market-buy-submit');}};clients.push(adapter);await adapter.drain();return adapter;
  }
  return {a,b,c,api,ok,http,filename,now,inspect,profile,snapshot,counts,state,action,body,command,connect,ready,furniture,hat,rent,list,buyBody,prepare1046,begin1046,restart,client,setTime(value){offset=value-Date.now();},get game(){return game;}};
}
