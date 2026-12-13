import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {resolve,join,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {hashPassword} from '../server/auth.mjs';

let passwordHash;
async function fixture(t){
  let time=2000000000000,serial=3500000;
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});
  const directory=mkdtempSync(join(root,'theater-http-')),filename=join(directory,'world.sqlite');
  const notifications=[],store=createStore({filename,now:()=>time,accountNumber:()=>String(++serial)});
  const api=createApi({store,now:()=>time,rateLimits:false,onProfile:profile=>notifications.push(profile)});
  const server=createServer((req,res)=>api(req,res).then(handled=>{if(!handled){res.writeHead(404);res.end('{}');}}));
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin=`http://127.0.0.1:${server.address().port}`;
  passwordHash??=await hashPassword('Theater-Actual-Local-12345');
  function user(){const profile=store.createUser({name:'真实剧场盒子',passwordHash}),session=store.createSession(profile.account);return {account:profile.account,cookie:'box_session='+session.token};}
  function yard(user,scene='home'){store.savePosition(user.account,{scene,x:286,y:334,direction:5,server:1});}
  async function request(user,path,{method='GET',body,headers={}}={}){
    const response=await fetch(origin+path,{method,headers:{...(user?{Cookie:user.cookie}:{}),...(!['GET','HEAD'].includes(method)?{Origin:origin,'Content-Type':'application/json'}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});
    const text=await response.text();return {status:response.status,body:text?JSON.parse(text):null,allow:response.headers.get('allow')};
  }
  const action=(user,body)=>request(user,'/api/theater/action',{method:'POST',body});
  function read(sql,...args){const db=new DatabaseSync(filename);try{return db.prepare(sql).get(...args);}finally{db.close();}}
  function seedMission(user){const db=new DatabaseSync(filename);try{db.prepare('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at').run(user.account,JSON.stringify({version:1,activeId:'1002',step:1,dialogueIndex:0,points:{},claimed:['1001'],acceptedAt:time,readyAt:null,tutorial:{moved:true,changedScene:true,acknowledged:true}}),time);}finally{db.close();}}
  t.after(async()=>{await new Promise(done=>server.close(done));store.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {store,user,yard,request,action,read,seedMission,notifications,advance:ms=>time+=ms};
}
const start=(x,user,storyId='red-riding-hood',roleId='10219')=>x.action(user,{action:'start',storyId,roleId});
async function performCues(x,user,active){while(active.cue){x.advance(2000);const next=await x.action(user,{action:'advance',sessionId:active.id,cueId:active.cue.id});assert.equal(next.status,200);active=next.body.theater.active;}return active;}

test('theater HTTP public source catalog and private Cookie state retain authentication and ignore a foreign owner query',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user();
  const catalog=await x.request(null,'/api/theater/catalog');assert.equal(catalog.status,200);assert.equal(catalog.body.rules.reconstructed,true);assert.equal(catalog.body.stories.length,2);
  assert.equal((await x.request(null,'/api/theater')).status,401);assert.equal((await start(x,null)).status,401);
  assert.equal((await x.request({cookie:'box_session=invalid'},'/api/theater')).status,401);
  x.yard(a);const started=await start(x,a);assert.equal(started.status,200);
  const other=await x.request(b,'/api/theater?owner='+a.account);assert.equal(other.status,200);assert.equal(other.body.profile.account,b.account);assert.equal(other.body.theater.owner.account,b.account);assert.equal(other.body.theater.active,null);
  const own=await x.request(a,'/api/theater?owner='+b.account);assert.equal(own.body.theater.active.id,started.body.theater.active.id);
});
test('actual theater writes require same-origin JSON and route methods return 405 before changing sessions',async t=>{
  const x=await fixture(t),a=x.user();x.yard(a);
  for(const headers of [{Origin:'https://other.invalid'},{Origin:''},{'Sec-Fetch-Site':'cross-site'}]){
    const response=await x.request(a,'/api/theater/action',{method:'POST',body:{action:'start',storyId:'red-riding-hood',roleId:'10219'},headers});assert.equal(response.status,403);assert.equal(response.body.code,'ORIGIN_REJECTED');
  }
  const badType=await x.request(a,'/api/theater/action',{method:'POST',body:{action:'start'},headers:{'Content-Type':'text/plain'}});assert.equal(badType.status,415);
  for(const [path,method,allow] of [['/api/theater/action','GET','POST'],['/api/theater','POST','GET'],['/api/theater/catalog','POST','GET']]){const response=await x.request(a,path,{method,body:method==='POST'?{}:undefined});assert.equal(response.status,405);assert.equal(response.allow,allow);}
  assert.equal(x.read('SELECT COUNT(*) n FROM theater_sessions').n,0);
});
test('HTTP actor selection cannot award costumes or missions and foreign accounts cannot advance, stop, or finish the show',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user();x.yard(a);x.yard(b);const original=x.store.getProfile(a.account);
  const forged=await x.action(a,{action:'start',storyId:'red-riding-hood',roleId:'10219',owner:b.account});assert.equal(forged.status,400);
  const first=(await start(x,a)).body,active=first.theater.active;assert.equal(first.profile.coins,original.coins);assert.deepEqual(first.profile.inventory,original.inventory);
  assert.equal(x.read('SELECT COUNT(*) n FROM mission_receipts WHERE account=?',a.account).n,0);x.advance(2000);
  for(const action of ['advance','stop','finish']){const response=await x.action(b,{action,sessionId:active.id,...(action==='advance'?{cueId:active.cue.id}:{})});assert.equal(response.status,404);assert.equal(response.body.code,'THEATER_SESSION_NOT_FOUND');}
  for(const body of [{action:'advance',sessionId:active.id,cueId:active.cue.id,readyAt:0},{action:'finish',sessionId:active.id,completed:true},{action:'finish',sessionId:active.id,rewards:{coins:300}}])assert.equal((await x.action(a,body)).status,400);
  assert.equal((await x.request(a,'/api/theater')).body.theater.active.cueIndex,0);assert.equal(x.store.getProfile(b.account).coins,original.coins);
});
test('HTTP timing rejects early or skipped cues and a late offstage finish resumes safely before one idempotent receipt',async t=>{
  const x=await fixture(t),a=x.user();x.yard(a);let active=(await start(x,a)).body.theater.active;
  assert.equal((await x.action(a,{action:'advance',sessionId:active.id,cueId:active.cue.id})).body.code,'THEATER_NOT_READY');
  x.advance(2000);assert.equal((await x.action(a,{action:'advance',sessionId:active.id,cueId:'1025-4'})).body.code,'THEATER_CUE');
  assert.equal((await x.action(a,{action:'finish',sessionId:active.id})).body.code,'THEATER_INCOMPLETE');
  active=await performCues(x,a,active);assert.equal(active.cueIndex,15);assert.equal((await x.action(a,{action:'finish',sessionId:active.id})).body.code,'THEATER_NOT_READY');
  x.advance(2000);x.yard(a,'1');assert.equal((await x.action(a,{action:'finish',sessionId:active.id})).body.code,'THEATER_SCENE');
  assert.equal(x.read('SELECT receipt_id FROM theater_sessions WHERE id=?',active.id).receipt_id,null);
  x.yard(a);assert.equal((await x.request(a,'/api/theater')).body.theater.active.cueIndex,15);
  const results=await Promise.all([x.action(a,{action:'finish',sessionId:active.id}),x.action(a,{action:'finish',sessionId:active.id})]);
  assert.ok(results.every(result=>result.status===200));assert.equal(results.filter(result=>result.body.replayed).length,1);assert.equal(results[0].body.receiptId,results[1].body.receiptId);assert.match(results[0].body.receiptId,/^[a-f0-9-]{36}$/);
  const revision=x.store.getProfile(a.account).revision;x.advance(500000);const late=await x.action(a,{action:'finish',sessionId:active.id});assert.equal(late.body.replayed,true);assert.equal(late.body.receiptId,results[0].body.receiptId);assert.equal(x.store.getProfile(a.account).revision,revision);assert.equal(x.store.getProfile(a.account).coins,3000);
  assert.equal(x.read("SELECT COUNT(*) n FROM theater_sessions WHERE account=? AND status='completed'",a.account).n,1);
});
test('real HTTP theater completion advances source mission1002 only to farewell and broadcasts the authenticated updated profile once per write',async t=>{
  const x=await fixture(t),a=x.user();x.yard(a);x.seedMission(a);
  assert.equal((await x.request(a,'/api/missions')).body.missions.active.step,2);
  let active=(await start(x,a,'ugly-dragon','10233')).body.theater.active;assert.equal((await x.request(a,'/api/missions')).body.missions.active.step,2);
  active=await performCues(x,a,active);x.advance(2000);const finish=await x.action(a,{action:'finish',sessionId:active.id});assert.equal(finish.status,200);
  const progress=(await x.request(a,'/api/missions')).body.missions;assert.equal(progress.active.step,3);assert.equal(progress.claimed.includes('1002'),false);
  assert.equal(finish.body.profile.coins,3000);assert.equal(x.read('SELECT COUNT(*) n FROM mission_receipts WHERE account=?',a.account).n,1);
  assert.ok(x.notifications.some(profile=>profile.account===a.account&&profile.revision===finish.body.profile.revision));
  const duplicate=await x.action(a,{action:'finish',sessionId:active.id});assert.equal(duplicate.body.receiptId,finish.body.receiptId);assert.equal(x.read('SELECT COUNT(*) n FROM mission_receipts WHERE account=?',a.account).n,1);
});
