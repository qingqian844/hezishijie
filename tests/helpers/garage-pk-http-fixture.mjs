import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {resolve,join,dirname,basename} from 'node:path';
import {randomUUID} from 'node:crypto';
import {WebSocket} from 'ws';
import {fixtureChallenge} from './fixture-challenge.mjs';
import {createGameServer} from '../../server/index.mjs';
import {MISSIONS,CITIZEN_LEVEL_XP} from '../../server/mission-catalog.mjs';
import harness from './garage-pk-client-harness.cjs';

export const plain=value=>JSON.parse(JSON.stringify(value));
export const settle=()=>new Promise(done=>setImmediate(done));
const pause=ms=>new Promise(done=>setTimeout(done,ms));

export async function fixture(t,{natural=false,third=false}={}){
  const fixtureRoot=resolve('work/test-databases');mkdirSync(fixtureRoot,{recursive:true});
  const directory=mkdtempSync(join(fixtureRoot,'episode2-garage-pk-http-')),filename=join(directory,'world.sqlite');
  assert.equal(dirname(resolve(directory)),fixtureRoot);
  let clock=Date.now(),game,origin;const sockets=[],games=[],clients=[],http=[];
  const now=natural?()=>Date.now():()=>clock;
  const challenge=fixtureChallenge();
  async function start(){game=await createGameServer({dataFile:filename,captchaVerifier:challenge,now,secureCookies:false,apiOptions:{rateLimits:false}});games.push(game);const address=await game.listen(0,'127.0.0.1');origin='http://127.0.0.1:'+address.port;}
  await start();
  t.after(async()=>{
    for(const client of clients)client.e.api.close();
    for(const ws of sockets)ws.terminate();
    for(const server of games){server.server.closeAllConnections();await server.close();}
    const target=resolve(directory);assert.equal(dirname(target),fixtureRoot);assert.ok(basename(target).startsWith('episode2-garage-pk-http-'));rmSync(target,{recursive:true,force:true});
  });
  async function api(user,path,{method='GET',body,headers={}}={}){
    const response=await fetch(origin+path,{method,headers:{...(user?.cookie?{Cookie:user.cookie}:{}),...(method!=='GET'?{Origin:origin,'Content-Type':'application/json'}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(5000)});
    const value={status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
    // Never record Cookies/passwords/tokens in evidence; these requests remain
    // private in-memory fixture objects and logs print only test assertions.
    http.push({path,method,status:value.status});return value;
  }
  async function ok(user,path,options){const value=await api(user,path,options);assert.equal(value.status,path==='/api/register'?201:200,value.data.message);return value.data;}
  async function user(name){
    const password='isolated-garage-pk-http-only-12345';
    const signup=await api(null,'/api/register',{method:'POST',body:{name,password,confirmPassword:password,captcha:challenge.issue(now())}});assert.equal(signup.status,201,signup.data.message);
    await ok({cookie:signup.cookie},'/api/logout',{method:'POST',body:{}});
    const login=await api(null,'/api/login',{method:'POST',body:{account:signup.data.profile.account,password,captcha:challenge.issue(now())}});assert.equal(login.status,200,login.data.message);assert.match(login.cookie,/^box_session=/);
    return {account:login.data.profile.account,cookie:login.cookie,profile:login.data.profile};
  }
  const a=await user('隔离赛车甲'),b=await user('隔离赛车乙'),c=third?await user('隔离赛车第三人'):null;
  assert.notEqual(a.account,b.account);assert.notEqual(a.cookie,b.cookie);
  function inspect(fn){const db=new DatabaseSync(filename,{timeout:5000});try{return fn(db);}finally{db.close();}}
  const savedProfile=user=>inspect(db=>JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(user.account).profile));
  function stored(user){return inspect(db=>({profile:savedProfile(user),garage:plain(db.prepare('SELECT data,updated_at FROM garage_state WHERE account=?').get(user.account)??null),claims:plain(db.prepare('SELECT claim,claimed_at FROM claims WHERE account=? ORDER BY claim').all(user.account))}));}
  function business(user){const value=stored(user),{revision,position,scene,server,x,y,direction,visitOwner,visitTeamId,...profile}=value.profile;return {...value,profile};}
  async function activeCarPk(user){inspect(db=>{
    // Synthetic prerequisites only. Accepting 1010 and its original two
    // dialogues use real HTTP; no PK point, completion or ready step is seeded.
    const profile=JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(user.account).profile);
    profile.citizen={xp:CITIZEN_LEVEL_XP[6],honor:0};
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),user.account);
    const state={version:1,activeId:null,step:0,dialogueIndex:0,points:{},claimed:MISSIONS.slice(0,MISSIONS.findIndex(row=>row.id==='1010')).map(row=>row.id),acceptedAt:null,readyAt:null,tutorial:{moved:true,changedScene:true,acknowledged:true}};
    db.prepare('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at').run(user.account,JSON.stringify(state),now());
  });
    await ok(user,'/api/missions/action',{method:'POST',body:{action:'accept',missionId:'1010'}});
    for(let dialogueIndex=0;dialogueIndex<2;dialogueIndex++)await ok(user,'/api/missions/action',{method:'POST',body:{action:'dialogue',missionId:'1010',step:1,dialogueIndex}});
    assert.equal((await ok(user,'/api/missions')).missions.active.step,2);
  }
  async function friends(left=a,right=b){const sent=await ok(left,'/api/friends/request',{method:'POST',body:{target:right.account}});await ok(right,'/api/friends/respond',{method:'POST',body:{requestId:sent.request.id,decision:'accept'}});}
  const cars=new Map();
  async function starter(user){const data=await ok(user,'/api/garage/action',{method:'POST',body:{action:'claimStarter'}});cars.set(user.account,data.garage.cars[0]);return data;}
  function car(user){assert.ok(cars.get(user.account),'actual claimed car');return cars.get(user.account);}
  async function state(user){return ok(user,'/api/garage/pk');}
  const action=(user,body)=>api(user,'/api/garage/pk/action',{method:'POST',body});
  async function inviteBody(user=a,host=b,requestId=randomUUID()){return {action:'invite',garageOwner:host.account,ownCarInstanceId:car(user).instanceId,opponentCarInstanceId:car(host).instanceId,requestId,expectedVersion:(await state(user)).garagePk.version};}
  async function invite(user=a,host=b){const body=await inviteBody(user,host),result=await action(user,body);assert.equal(result.status,200,result.data.message);return {body,...result};}
  async function command(user,actionName,pkId,requestId=randomUUID()){return {action:actionName,pkId,requestId,expectedVersion:(await state(user)).garagePk.version};}
  async function accept(pk,user=b){const body=await command(user,'accept',pk.pkId),result=await action(user,body);assert.equal(result.status,200,result.data.message);return {body,...result};}
  async function connect(user){
    const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:user.cookie}});sockets.push(ws);const log=[],waiters=[];ws.on('error',()=>{});
    ws.on('message',raw=>{const packet=JSON.parse(raw.toString());log.push(packet);for(const waiter of [...waiters])if(waiter.check(packet)){clearTimeout(waiter.timer);waiters.splice(waiters.indexOf(waiter),1);waiter.resolve(packet);}});
    function wait(type,predicate=()=>true,{from=0,timeout=3000}={}){const check=p=>p.type===type&&predicate(p),found=log.slice(from).find(check);if(found)return Promise.resolve(found);return new Promise((resolve,reject)=>{const waiter={check,resolve,timer:setTimeout(()=>{waiters.splice(waiters.indexOf(waiter),1);reject(Error('Timed out: '+type));},timeout)};waiters.push(waiter);});}
    await wait('ready');return {ws,log,wait,send:packet=>ws.send(JSON.stringify(packet)),async join(owner=user.account,server=1,scene='garage'){const from=log.length;ws.send(JSON.stringify({type:'join',scene,server,owner}));return wait('presence',p=>p.self.scene===scene&&p.self.server===server&&p.self.owner===owner,{from});}};
  }
  async function ready({missions=true}={}){
    await friends();await starter(a);await starter(b);const wa=await connect(a),wb=await connect(b);
    const visit=await ok(a,'/api/friends/visit?scene=garage&owner='+b.account);await wa.join(visit.ownerAccount);await wb.join(b.account);
    if(missions){await activeCarPk(a);await activeCarPk(b);}return {wa,wb};
  }
  function counts(pkId){return inspect(db=>({sessions:db.prepare('SELECT COUNT(*) AS n FROM garage_pk_sessions WHERE pk_id=?').get(pkId).n,locks:db.prepare('SELECT COUNT(*) AS n FROM garage_pk_locks WHERE pk_id=?').get(pkId).n,completions:db.prepare('SELECT pk_id,account,opponent,receipt_id,detail,completed_at FROM garage_pk_completions WHERE pk_id=? ORDER BY account').all(pkId).map(plain),missionReceipts:db.prepare("SELECT account,event_id,kind FROM mission_receipts WHERE event_id LIKE ? ORDER BY account").all('%'+pkId+'%').map(plain)}));}
  function advance(ms){assert.equal(natural,false,'natural test must not accelerate its server clock');clock+=ms;game.store.sweepGaragePk();}
  function finish(pk){advance(Math.max(0,pk.readyAt-now())+1);}
  async function terminal(pkId,user=a){for(let pass=0;pass<30;pass++){const result=await state(user),pk=result.garagePk.history.find(row=>row.pkId===pkId);if(pk&&!['pending','active'].includes(pk.status))return pk;await pause(10);}throw Error('PK did not reach a terminal state');}
  async function noProgress(){for(const user of [a,b]){const data=await ok(user,'/api/missions');assert.equal(data.missions.active.id,'1010');assert.equal(data.missions.active.step,2);assert.equal(data.missions.active.requirements[0].current,0);}}
  async function restart(){for(const client of clients)client.e.api.close();for(const ws of sockets)ws.terminate();game.server.closeAllConnections();await game.close();await start();}
  function client(user,owner=b.account){
    let current=user,held=false;const requests=[];
    const e=harness.createGaragePKHarness({profile:savedProfile(user),owner,now,request(url,options={}){
      const actor=current,row={url,options,account:actor.account,held,delivered:false};requests.push(row);
      const pending=new Promise((resolve,reject)=>{row.resolve=resolve;row.reject=reject;});
      row.ready=api(actor,url,{method:options.method||'GET',body:options.body}).then(value=>(row.result=value));
      row.deliver=async()=>{const result=await row.ready;assert.equal(row.delivered,false);row.delivered=true;if(result.status>=200&&result.status<300)row.resolve(result.data);else row.reject(Object.assign(Error(result.data.message),{status:result.status,code:result.data.code}));await settle();};
      if(!row.held)row.delivery=row.deliver();return pending;
    }});
    const adapter={e,requests,hold(value=true){held=value;},owner(account){e.setOwner(account);},account(user){current=user;e.adopt(savedProfile(user));e.setOwner(user.account);},async drain(){for(let pass=0;pass<20;pass++){await settle();const active=requests.filter(row=>!row.held&&row.delivery);await Promise.all(active.map(row=>row.delivery));await settle();if(requests.every(row=>row.held||row.delivered))return;}throw Error('Official PK client did not settle');}};
    clients.push(adapter);return adapter;
  }
  return {a,b,c,now,get game(){return game;},api,ok,inspect,savedProfile,stored,business,activeCarPk,friends,starter,car,state,action,inviteBody,invite,command,accept,connect,ready,counts,advance,finish,terminal,noProgress,restart,client,http};
}
