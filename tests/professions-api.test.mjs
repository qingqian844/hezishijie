import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {hashPassword} from '../server/auth.mjs';
let passwordHash;
async function fixture(t){
  let time=2000000000000,number=2500000;const notifications=[],store=createStore({filename:':memory:',now:()=>time,accountNumber:()=>String(++number)}),api=createApi({store,now:()=>time,rateLimits:false,onProfile:p=>notifications.push(p)}),server=createServer((req,res)=>api(req,res).then(handled=>{if(!handled){res.writeHead(404);res.end();}}));
  server.listen(0,'127.0.0.1');await once(server,'listening');const origin=`http://127.0.0.1:${server.address().port}`;passwordHash??=await hashPassword('local-Profession-Test-12345');
  function user(name='学习盒子'){const p=store.createUser({name,passwordHash}),session=store.createSession(p.account);return {account:p.account,cookie:'box_session='+session.token};}
  async function request(user,path,{method='GET',body,headers={}}={}){const r=await fetch(origin+path,{method,headers:{...(user?{Cookie:user.cookie}:{}),...(method==='POST'?{Origin:origin,'Content-Type':'application/json'}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,body:await r.json()};}
  const action=(user,body)=>request(user,'/api/professions/action',{method:'POST',body});t.after(async()=>{await new Promise(done=>server.close(done));store.close();});return {store,user,request,action,notifications,advance:ms=>time+=ms};
}
test('profession HTTP routes expose public catalog but private state/actions retain Cookie identity, origin and field validation',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('其他职业盒子');assert.equal((await x.request(null,'/api/professions/catalog')).status,200);assert.equal((await x.request(null,'/api/professions')).status,401);assert.equal((await x.action(null,{action:'start',courseId:'chef-food'})).status,401);
  assert.equal((await x.request(a,'/api/professions/action',{method:'POST',body:{action:'start',courseId:'chef-food'},headers:{Origin:'https://elsewhere.invalid'}})).status,403);
  assert.equal((await x.action(a,{action:'start',courseId:'chef-food',owner:b.account})).status,400);const own=(await x.request(a,'/api/professions?owner='+b.account)).body;assert.equal(own.professions.owner.account,a.account);assert.equal(own.profile.account,a.account);assert.equal(own.professions.active,null);
});
test('five authenticated lessons settle one reward even when the final HTTP requests arrive together',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('旁观者');let lastId,receipt;
  for(let lesson=0;lesson<5;lesson++){
    const start=await x.action(a,{action:'start',courseId:'chef-food'});assert.equal(start.status,200);assert.equal(start.body.session.lesson,lesson);assert.equal(start.body.profile.coins,3000);lastId=start.body.session.id;
    if(lesson===0){assert.equal((await x.action(a,{action:'finish',sessionId:lastId})).status,409);assert.equal((await x.action(b,{action:'finish',sessionId:lastId})).status,404);}
    x.advance(8000);
    if(lesson<4)assert.equal((await x.action(a,{action:'finish',sessionId:lastId})).body.outcome.completed,lesson+1);
    else{const results=await Promise.all([x.action(a,{action:'finish',sessionId:lastId}),x.action(a,{action:'finish',sessionId:lastId})]);assert.ok(results.every(r=>r.status===200));assert.equal(results.filter(r=>r.body.replayed).length,1);assert.equal(results[0].body.receiptId,results[1].body.receiptId);receipt=results[0].body.receiptId;}
  }
  const final=(await x.request(a,'/api/professions')).body;assert.equal(final.profile.coins,3027);assert.deepEqual(final.profile.inventory.items,[['面团','71000030',3]]);assert.equal(final.professions.careers.find(c=>c.id==='chef').level,2);assert.equal(final.professions.active,null);assert.equal(x.store.getProfile(b.account).coins,3000);
  const replay=await x.action(a,{action:'finish',sessionId:lastId});assert.equal(replay.body.receiptId,receipt);assert.equal(x.store.getProfile(a.account).inventory.items.length,1);assert.ok(x.notifications.some(p=>p.account===a.account&&p.coins===3027));
});
test('HTTP stop and continue preserve real progress and free enrollment while future football courses remain locked',async t=>{
  const x=await fixture(t),a=x.user();assert.equal((await x.action(a,{action:'start',courseId:'football-stop'})).body.code,'COURSE_LOCKED');const session=(await x.action(a,{action:'start',courseId:'football-juggle',continuous:true})).body.session;
  const result=await x.action(a,{action:'stop',sessionId:session.id});assert.equal(result.body.professions.active,null);assert.equal(result.body.professions.continuous,true);const resume=await x.action(a,{action:'start',courseId:'football-juggle'});assert.equal(resume.body.profile.coins,3000);assert.equal(resume.body.session.lesson,0);assert.notEqual(resume.body.session.id,session.id);assert.equal((await x.action(a,{action:'finish',sessionId:session.id})).body.code,'LEARNING_CANCELLED');
});
