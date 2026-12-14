import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,realpathSync,rmSync} from 'node:fs';
import {basename,dirname,join,resolve} from 'node:path';
import {WebSocket} from 'ws';
import {fixtureChallenge} from './fixture-challenge.mjs';
import {createGameServer} from '../../server/index.mjs';
import {MISSIONS,CITIZEN_LEVEL_XP,citizenState} from '../../server/mission-catalog.mjs';

export const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export const plain=value=>JSON.parse(JSON.stringify(value));
const created=new Set();
const prefix='current-run-';

// This helper owns a dedicated directory, and only its current mkdtemp result
// can be removed after all of its HTTP/WS/store handles have closed.
export async function spiritTrialHttpFixture(t){
  const configured=resolve('work/test-databases/episode2-spirit-trial-http');
  mkdirSync(configured,{recursive:true});
  const root=realpathSync(configured),directory=mkdtempSync(join(root,prefix));
  const target=realpathSync(directory),filename=join(target,'world.sqlite');
  assert.equal(dirname(target),root);assert.ok(basename(target).startsWith(prefix));created.add(target);
  const challenge=fixtureChallenge(),sockets=[],requests=[],games=[];let game,origin;
  t.after(async()=>{
    for(const socket of sockets)socket.ws.terminate();
    for(const server of games){server.server.closeAllConnections();await server.close();}
    const actual=realpathSync(target);
    assert.equal(actual,target);assert.equal(dirname(actual),root);
    assert.ok(basename(actual).startsWith(prefix));assert.ok(created.has(actual));
    rmSync(actual,{recursive:true,force:true});created.delete(actual);
  });
  async function start(){
    game=await createGameServer({dataFile:filename,captchaVerifier:challenge,secureCookies:false,apiOptions:{rateLimits:false}});
    games.push(game);const address=await game.listen(0,'127.0.0.1');
    assert.ok(![4173,4174].includes(address.port));origin='http://127.0.0.1:'+address.port;
  }
  await start();
  async function api(user,path,{method='GET',body,headers={}}={}){
    const response=await fetch(origin+path,{method,headers:{...(user?.cookie?{Cookie:user.cookie}:{}),...(method==='GET'?{}:{Origin:origin,'Content-Type':'application/json'}),...headers},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(6000)});
    const result={status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
    requests.push({path,method,status:result.status});return result;
  }
  async function ok(user,path,options){const response=await api(user,path,options);assert.equal(response.status,path==='/api/register'?201:200,response.data.message);return response.data;}
  async function discardTurnResponse(user,body){
    const path='/api/spirits/action';
    const response=await fetch(origin+path,{method:'POST',headers:{Cookie:user.cookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(6000)});
    assert.equal(response.status,200);
    // Cancel the actual HTTP body before any JSON consumer receives the
    // committed final result. Recovery must come from subsequent real GETs.
    await response.body.cancel();requests.push({path,method:'POST',status:response.status,delivery:'body-discarded'});
  }
  async function register(name){
    const password='isolated-spirit-trial-http-12345';
    const signup=await api(null,'/api/register',{method:'POST',body:{name,password,confirmPassword:password,captcha:challenge.issue()}});
    assert.equal(signup.status,201,signup.data.message);assert.ok(signup.cookie);
    await ok({cookie:signup.cookie},'/api/logout',{method:'POST',body:{}});
    const login=await api(null,'/api/login',{method:'POST',body:{account:signup.data.profile.account,password,captcha:challenge.issue()}});
    assert.equal(login.status,200,login.data.message);assert.match(login.cookie,/^box_session=/);
    assert.notEqual(login.cookie,signup.cookie);
    return {account:login.data.profile.account,cookie:login.cookie};
  }
  const a=await register('试炼验收甲'),b=await register('试炼验收乙');
  assert.notEqual(a.account,b.account);assert.notEqual(a.cookie,b.cookie);
  function inspect(fn){const db=new DatabaseSync(filename,{timeout:5000});try{return fn(db);}finally{db.close();}}
  const profile=user=>inspect(db=>JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(user.account).profile));
  const missionState=user=>inspect(db=>{const row=db.prepare('SELECT data FROM mission_progress WHERE account=?').get(user.account);return row?JSON.parse(row.data):null;});
  function snapshot(user){return inspect(db=>({profile:JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(user.account).profile),spiritState:db.prepare('SELECT * FROM spirit_state WHERE account=?').all(user.account).map(plain),trialStarts:db.prepare('SELECT * FROM spirit_trial_starts WHERE account=? ORDER BY rowid').all(user.account).map(plain),trialResults:db.prepare('SELECT * FROM spirit_trial_results WHERE account=? ORDER BY rowid').all(user.account).map(plain),missionProgress:db.prepare('SELECT * FROM mission_progress WHERE account=?').all(user.account).map(plain),missionReceipts:db.prepare('SELECT * FROM mission_receipts WHERE account=? ORDER BY rowid').all(user.account).map(plain)}));}
  function prepare1014(user){inspect(db=>{
    // Only LV9 and thirteen claimed predecessors are synthetic fixture state.
    // No active 1014, task point, fight/result/receipt, spirit or reward is seeded.
    const saved=JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(user.account).profile);
    saved.citizen=citizenState({xp:CITIZEN_LEVEL_XP[8],honor:0});
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(saved),user.account);
    const index=MISSIONS.findIndex(row=>row.id==='1014');assert.equal(index,13);
    const data={version:1,activeId:null,step:0,dialogueIndex:0,points:{},claimed:MISSIONS.slice(0,index).map(row=>row.id),acceptedAt:null,readyAt:null,tutorial:{moved:false,changedScene:false,acknowledged:false}};
    db.prepare('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at').run(user.account,JSON.stringify(data),Date.now());
  });}
  async function connect(user){
    const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:user.cookie}}),log=[],waiters=[];
    const socket={ws,log};sockets.push(socket);ws.on('error',()=>{});
    ws.on('message',raw=>{const packet=JSON.parse(raw.toString());log.push(packet);for(const waiter of [...waiters])if(waiter.check(packet)){clearTimeout(waiter.timer);waiters.splice(waiters.indexOf(waiter),1);waiter.resolve(packet);}});
    function wait(type,predicate=()=>true,{from=0,timeout=4000}={}){
      const check=packet=>packet.type===type&&predicate(packet),found=log.slice(from).find(check);
      if(found)return Promise.resolve(found);
      return new Promise((resolve,reject)=>{const waiter={check,resolve,timer:setTimeout(()=>{waiters.splice(waiters.indexOf(waiter),1);reject(Error('Timed out: '+type));},timeout)};waiters.push(waiter);});
    }
    await wait('ready');
    return {...socket,wait,async join(scene='spiritRoom',owner=scene==='spiritRoom'?user.account:''){const from=log.length,canonicalOwner=scene==='spiritRoom'?(owner||user.account):owner;ws.send(JSON.stringify({type:'join',scene,server:1,owner}));return wait('presence',packet=>packet.self.scene===scene&&packet.self.server===1&&packet.self.owner===canonicalOwner,{from});}};
  }
  const action=(user,body,options={})=>api(user,'/api/spirits/action',{method:'POST',body,...options});
  const act=async(user,body)=>{const response=await action(user,body);assert.equal(response.status,200,response.data.message);return response.data;};
  const task=(user,body)=>api(user,'/api/missions/action',{method:'POST',body});
  async function begin1014(user){
    const accepted=await task(user,{action:'accept',missionId:'1014'});assert.equal(accepted.status,200);assert.equal(accepted.data.missions.active.step,1);assert.equal(accepted.data.missions.active.dialogueIndex,0);
    for(let i=0;i<2;i++){const reply=await task(user,{action:'dialogue',missionId:'1014',step:1,dialogueIndex:i});assert.equal(reply.status,200);if(i===0){assert.equal(reply.data.missions.active.step,1);assert.equal(reply.data.missions.active.dialogueIndex,1);}else{assert.equal(reply.data.missions.active.step,2);assert.equal(reply.data.missions.active.status,'active');}}
  }
  async function hatch(user,id='numbMonkey'){
    const startedBefore=Date.now(),selected=await ok(user,'/api/spirits/egg',{method:'POST',body:{id}});
    assert.ok(selected.egg.eggId);assert.equal(selected.profile.inventory.spirits.length,0);
    const early=await action(user,{action:'hatch',eggId:selected.egg.eggId});assert.equal(early.status,409);assert.equal(early.data.code,'EGG_NOT_READY');
    // Real Date.now and real wait: no server clock injection or ready flag seed.
    await pause(Math.max(0,selected.egg.readyAt-Date.now())+15);
    const born=await act(user,{action:'hatch',eggId:selected.egg.eggId});
    assert.equal(born.hatched.id,id);assert.ok(born.hatched.instanceId);assert.equal(born.hatched.xp,0);assert.equal(born.hatched.location,'bag');
    assert.ok(Date.now()-startedBefore>=5000);
    return {row:born.hatched,egg:selected.egg,elapsedMs:Date.now()-startedBefore};
  }
  async function startFight(user,instanceId){return act(user,{action:'startFight',instanceId,mode:'trial'});}
  const turnBody=(fight,move)=>({action:'fightTurn',fightId:fight.fightId,expectedTurn:fight.turn,move});
  async function fightUntilLast(user,initial){
    let data=initial,fight=data.spirits.fight;const moves=[];
    // Actual server combat only. First attack, then heal, then elemental moves.
    for(let i=0;i<30&&fight.status==='active';i++){
      const move=fight.turn===0?'attack':fight.turn===1?'heal':fight.player.mp>=12?'element':'attack';
      const cost=move==='element'?12:0;
      const guaranteedDamage=move==='heal'?0:Math.max(1,Math.floor(fight.player.stats.attack*(cost?1.65:1)-fight.enemy.stats.defense*.45));
      if(guaranteedDamage>=fight.enemy.hp)return {data,fight,finalBody:turnBody(fight,move),moves};
      data=await act(user,turnBody(fight,move));moves.push(move);fight=data.spirits.fight;
    }
    assert.fail('Expected an active fight with a guaranteed natural final attack');
  }
  async function win(user,initial){const pending=await fightUntilLast(user,initial);const data=await act(user,pending.finalBody);assert.equal(data.spirits.fight.status,'won');return {...pending,data,moves:[...pending.moves,pending.finalBody.move]};}
  async function restart(){for(const socket of sockets)socket.ws.terminate();game.server.closeAllConnections();await game.close();await start();}
  return {a,b,api,ok,discardTurnResponse,requests,filename,inspect,profile,missionState,snapshot,prepare1014,connect,action,act,task,begin1014,hatch,startFight,turnBody,fightUntilLast,win,restart,get game(){return game;}};
}
