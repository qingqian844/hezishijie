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
const prefix='episode2-garage-workshop-http-';
const created=new Set();

// Only this invocation's checked directory is eligible for lifecycle cleanup.
// No old fixture is opened, traversed, adopted or removed by this helper.
export async function fixture(t,{natural=false,users=2}={}){
  const configuredRoot=resolve('work/test-databases');mkdirSync(configuredRoot,{recursive:true});
  const root=realpathSync(configuredRoot),directory=mkdtempSync(join(root,prefix)),target=realpathSync(directory),filename=join(target,'world.sqlite');
  assert.equal(dirname(target),root);assert.ok(basename(target).startsWith(prefix));created.add(target);
  let clock=Date.now(),game,origin;const games=[],sockets=[],clients=[],http=[];
  const now=natural?()=>Date.now():()=>clock;
  t.after(async()=>{
    for(const client of clients){client.e.api.close();client.e.garage.close();}
    for(const socket of sockets)socket.ws.terminate();
    for(const server of games){server.server.closeAllConnections();await server.close();}
    const actual=realpathSync(target);assert.equal(actual,target);assert.equal(dirname(actual),root);assert.ok(basename(actual).startsWith(prefix));assert.ok(created.has(actual));
    rmSync(actual,{recursive:true,force:true});created.delete(actual);
  });
  const challenge=fixtureChallenge();
  async function start(){game=await createGameServer({dataFile:filename,captchaVerifier:challenge,now,secureCookies:false,apiOptions:{rateLimits:false}});games.push(game);const address=await game.listen(0,'127.0.0.1');origin='http://127.0.0.1:'+address.port;}
  await start();
  async function api(user,path,{method='GET',body,headers={}}={}){
    const response=await fetch(origin+path,{method,headers:{...(user?.cookie?{Cookie:user.cookie}:{}),...(method!=='GET'?{Origin:origin,'Content-Type':'application/json'}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(5000)});
    const result={status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
    // Credentials and cookies stay private in this fixture, never in evidence.
    http.push({path,method,status:result.status});return result;
  }
  async function ok(user,path,options){const response=await api(user,path,options);assert.equal(response.status,path==='/api/register'?201:200,response.data.message);return response.data;}
  async function register(name){
    const password='isolated-workshop-http-only-12345';
    const signup=await api(null,'/api/register',{method:'POST',body:{name,password,confirmPassword:password,captcha:challenge.issue(now())}});assert.equal(signup.status,201,signup.data.message);
    await ok({cookie:signup.cookie},'/api/logout',{method:'POST',body:{}});
    const login=await api(null,'/api/login',{method:'POST',body:{account:signup.data.profile.account,password,captcha:challenge.issue(now())}});assert.equal(login.status,200,login.data.message);assert.ok(/^box_session=/.test(login.cookie));
    assert.ok(signup.cookie!==login.cookie);return {account:login.data.profile.account,cookie:login.cookie,profile:login.data.profile};
  }
  const a=await register('隔离研发甲'),b=users>=2?await register('隔离研发乙'):null,c=users>=3?await register('隔离研发丙'):null;
  if(b){assert.notEqual(a.account,b.account);assert.ok(a.cookie!==b.cookie);}
  function inspect(fn){const db=new DatabaseSync(filename,{timeout:5000});try{return fn(db);}finally{db.close();}}
  const profile=user=>inspect(db=>JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(user.account).profile));
  const garage=user=>inspect(db=>{const row=db.prepare('SELECT data FROM garage_state WHERE account=?').get(user.account);return row?JSON.parse(row.data):null;});
  function snapshot(user){return inspect(db=>{
    const result={profile:JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(user.account).profile)};
    for(const name of ['garage_state','claims','mission_progress','mission_receipts','garage_workshop_versions','garage_workshop_jobs','garage_workshop_completions','garage_market_opens','garage_market_purchases','garage_workshop_actions'])result[name]=db.prepare('SELECT * FROM '+name+' WHERE account=? ORDER BY rowid').all(user.account).map(plain);
    return result;
  });}
  function counts(user){return inspect(db=>Object.fromEntries(['garage_workshop_jobs','garage_workshop_completions','garage_market_opens','garage_market_purchases','garage_workshop_actions','mission_receipts'].map(name=>[name,db.prepare('SELECT COUNT(*) AS n FROM '+name+' WHERE account=?').get(user.account).n])));}
  const state=user=>ok(user,'/api/garage/workshop');
  const action=(user,body,options={})=>api(user,'/api/garage/workshop/action',{method:'POST',body,...options});
  async function body(user,actionName,extras={},requestId=randomUUID()){return {action:actionName,requestId,expectedVersion:(await state(user)).workshop.version,...extras};}
  async function command(user,actionName,extras={}){const input=await body(user,actionName,extras),response=await action(user,input);assert.equal(response.status,200,response.data.message);return {body:input,...response};}
  const starter=user=>ok(user,'/api/garage/action',{method:'POST',body:{action:'claimStarter'}});
  async function connect(user){
    const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:user.cookie}}),log=[],waiters=[];const socket={ws,log};sockets.push(socket);ws.on('error',()=>{});
    ws.on('message',raw=>{const packet=JSON.parse(raw.toString());log.push(packet);for(const waiter of [...waiters])if(waiter.check(packet)){clearTimeout(waiter.timer);waiters.splice(waiters.indexOf(waiter),1);waiter.resolve(packet);}});
    function wait(type,predicate=()=>true,{from=0,timeout=3000}={}){const check=packet=>packet.type===type&&predicate(packet),found=log.slice(from).find(check);if(found)return Promise.resolve(found);return new Promise((resolve,reject)=>{const waiter={check,resolve,timer:setTimeout(()=>{waiters.splice(waiters.indexOf(waiter),1);reject(Error('Timed out: '+type));},timeout)};waiters.push(waiter);});}
    await wait('ready');return {...socket,wait,send:packet=>ws.send(JSON.stringify(packet)),async join(owner=user.account,server=1,scene='garage'){const from=log.length;ws.send(JSON.stringify({type:'join',scene,server,owner}));return wait('presence',packet=>packet.self.scene===scene&&packet.self.server===server&&packet.self.owner===owner,{from});}};
  }
  async function ready(user=a,{claim=true}={}){const socket=await connect(user);await socket.join();if(claim)await starter(user);return socket;}
  function advance(ms){assert.equal(natural,false,'the natural test cannot inject server time');assert.ok(Number.isSafeInteger(ms)&&ms>=0);clock+=ms;game.store.sweepGaragePk();}
  async function finishResearch(user,job){advance(Math.max(0,job.readyAt-now()));return command(user,'finishResearch',{jobId:job.jobId});}
  async function friends(left=a,right=b){const sent=await ok(left,'/api/friends/request',{method:'POST',body:{target:right.account}});await ok(right,'/api/friends/respond',{method:'POST',body:{requestId:sent.request.id,decision:'accept'}});}
  function prepareMission(user){inspect(db=>{
    // The only mission fixture data: claimed predecessors and LV7. No 1010
    // point, ready flag, receipt, car, production or transaction is injected.
    const saved=JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(user.account).profile);saved.citizen={xp:CITIZEN_LEVEL_XP[6],honor:0};db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(saved),user.account);
    const progress={version:1,activeId:null,step:0,dialogueIndex:0,points:{},claimed:MISSIONS.slice(0,MISSIONS.findIndex(row=>row.id==='1010')).map(row=>row.id),acceptedAt:null,readyAt:null,tutorial:{moved:false,changedScene:false,acknowledged:false}};
    db.prepare('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at').run(user.account,JSON.stringify(progress),now());
  });}
  async function begin1010(user){
    const accepted=await ok(user,'/api/missions/action',{method:'POST',body:{action:'accept',missionId:'1010'}});assert.equal(accepted.missions.active.step,1);assert.equal(accepted.missions.active.dialogueIndex,0);
    const first=await ok(user,'/api/missions/action',{method:'POST',body:{action:'dialogue',missionId:'1010',step:1,dialogueIndex:0}});assert.equal(first.missions.active.step,1);assert.equal(first.missions.active.dialogueIndex,1);
    const second=await ok(user,'/api/missions/action',{method:'POST',body:{action:'dialogue',missionId:'1010',step:1,dialogueIndex:1}});assert.equal(second.missions.active.step,2);return second;
  }
  async function pkState(user){return ok(user,'/api/garage/pk');}
  async function pkAction(user,actionName,extras={}){const input={action:actionName,requestId:randomUUID(),expectedVersion:(await pkState(user)).garagePk.version,...extras};return ok(user,'/api/garage/pk/action',{method:'POST',body:input});}
  async function runPk(wa,wb,{missions=false}={}){
    await friends();if(missions){prepareMission(a);prepareMission(b);await begin1010(a);await begin1010(b);}
    const visit=await ok(a,'/api/friends/visit?scene=garage&owner='+b.account);await wa.join(visit.ownerAccount);await wb.join(b.account);
    const invitation=await pkAction(a,'invite',{garageOwner:b.account,ownCarInstanceId:garage(a).cars[0].instanceId,opponentCarInstanceId:garage(b).cars[0].instanceId});
    const accepted=await pkAction(b,'accept',{pkId:invitation.pk.pkId});assert.equal(accepted.pk.status,'active');advance(Math.max(0,accepted.pk.readyAt-now())+1);
    const completed=(await pkState(a)).garagePk.history.find(row=>row.pkId===accepted.pk.pkId);assert.equal(completed.status,'completed');return completed;
  }
  async function restart(){for(const client of clients)client.e.api.close();for(const socket of sockets)socket.ws.terminate();game.server.closeAllConnections();await game.close();await start();}
  async function client(user,owner=user.account){
    const {default:harness}=await import('./garage-workshop-client-harness.cjs');let current=user,held=false;const requests=[];
    const e=harness.createGarageWorkshopHarness({profile:profile(user),owner,now,request(url,options={}){
      const actor=current,row={url,options,account:actor.account,held,delivered:false};requests.push(row);
      const pending=new Promise((resolve,reject)=>{row.resolve=resolve;row.reject=reject;});row.ready=api(actor,url,{method:options.method||'GET',body:options.body}).then(result=>(row.result=result));
      row.deliver=async()=>{const result=await row.ready;assert.equal(row.delivered,false);row.delivered=true;if(result.status>=200&&result.status<300)row.resolve(result.data);else row.reject(Object.assign(Error(result.data.message),{status:result.status,code:result.data.code}));await settle();};
      if(!row.held)row.delivery=row.deliver();return pending;
    }});
    const adapter={e,requests,hold(value=true){held=value;},owner(value){e.setOwner(value);},account(value){current=value;e.adopt(profile(value));e.setOwner(value.account);},async drain(){for(let pass=0;pass<25;pass++){await settle();await Promise.all(requests.filter(row=>!row.held&&row.delivery).map(row=>row.delivery));await settle();if(requests.every(row=>row.held||row.delivered))return;}throw Error('Official workshop client did not settle');}};clients.push(adapter);return adapter;
  }
  return {a,b,c,now,natural,http,filename,api,ok,inspect,profile,garage,snapshot,counts,state,action,body,command,starter,connect,ready,advance,finishResearch,friends,prepareMission,begin1010,pkState,pkAction,runPk,restart,client,get game(){return game;}};
}
