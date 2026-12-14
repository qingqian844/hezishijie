import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtempSync,rmSync,mkdirSync,readFileSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {hashPassword,verifyPassword,createRateLimiter} from '../server/auth.mjs';
import {GALAXY_PARTS,GALAXY_RULES} from '../server/galaxy-parts-catalog.mjs';
import {fixtureChallenge} from './helpers/fixture-challenge.mjs';

const PASSWORD='local-Test-12345';
test('galaxy HTTP pickups use the session actor, actual scene and coordinates, and stable request receipts',async t=>{
  const x=await fixture(t),a=await x.register('部件甲'),b=await x.register('部件乙'),part=GALAXY_PARTS[0];
  assert.equal((await x.request('/api/galaxy/catalog')).body.parts.length,6);
  assert.equal((await x.request('/api/galaxy')).status,401);
  assert.equal((await x.request('/api/galaxy',{cookie:a.cookie})).body.galaxy.parts.filter(item=>item.owned).length,0);
  const body={partId:part.id,requestId:'api-real-pickup-1'};
  assert.equal((await x.request('/api/galaxy/pick',{method:'POST',cookie:a.cookie,body})).status,403);
  x.store.savePosition(a.account,{scene:part.scene,x:part.x,y:part.y,visitOwner:''});
  for(const extra of [{account:b.account},{x:part.x},{coins:9999}])assert.equal((await x.request('/api/galaxy/pick',{method:'POST',cookie:a.cookie,body:{...body,...extra}})).status,400);
  assert.equal((await x.request('/api/galaxy/pick',{method:'POST',cookie:a.cookie,body,headers:{Origin:'https://foreign.invalid'}})).status,403);
  const first=await x.request('/api/galaxy/pick',{method:'POST',cookie:a.cookie,body}),repeat=await x.request('/api/galaxy/pick',{method:'POST',cookie:a.cookie,body});
  assert.equal(first.status,200);assert.equal(repeat.status,200);assert.equal(first.body.receiptId,repeat.body.receiptId);assert.equal(repeat.body.replayed,true);
  assert.equal(x.store.getProfile(a.account).inventory.items.filter(row=>row[1]===part.id).length,1);assert.equal(x.store.getGalaxyParts(b.account).galaxy.parts.some(item=>item.owned),false);assert.equal(first.body.profile.coins,a.profile.coins);
  const other=GALAXY_PARTS[1];x.store.savePosition(a.account,{scene:other.scene,x:other.x,y:other.y});
  assert.equal((await x.request('/api/galaxy/pick',{method:'POST',cookie:a.cookie,body:{...body,partId:other.id}})).status,409);
  assert.equal((await x.request('/api/galaxy/pick',{method:'GET',cookie:a.cookie})).status,405);
});
async function fixture(t,opts={}) {
  const tempRoot=resolve('work/test-databases');mkdirSync(tempRoot,{recursive:true});const directory=mkdtempSync(join(tempRoot,'api-')),filename=join(directory,'world.sqlite');let time=Date.now();
  const challenge=fixtureChallenge();t.after(()=>challenge.close());
  const store=createStore({filename,now:()=>time,...opts.store});const api=createApi({store,captchaVerifier:challenge,now:()=>time,rateLimits:false,...opts.api});
  const server=createServer((req,res)=>api(req,res).then(handled=>{if(!handled){res.writeHead(404);res.end()}}));server.listen(0,'127.0.0.1');await once(server,'listening');const origin=`http://127.0.0.1:${server.address().port}`;
  t.after(async()=>{await new Promise(r=>server.close(r));store.close();const target=resolve(directory);assert.ok(target.startsWith(tempRoot+sep));rmSync(target,{recursive:true,force:true});});
  async function request(path,{method='GET',body,cookie,headers={}}={}){
    if(method==='POST'&&['/api/login','/api/register'].includes(path)&&body&&!Object.hasOwn(body,'captcha')){
      body={...body,captcha:challenge.issue(time)};
    }
    const r=await fetch(origin+path,{method,headers:{...(method==='GET'?{}:{Origin:origin}),...(body===undefined?{}:{'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});return{status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie'),headers:r.headers};}
  async function register(name='测试盒子'){const r=await request('/api/register',{method:'POST',body:{name,password:PASSWORD,confirmPassword:PASSWORD}});assert.equal(r.status,201);return{account:r.body.profile.account,cookie:r.cookie.split(';')[0],profile:r.body.profile,header:r.cookie};}
  return {store,filename,request,register,origin,now:()=>time,advance:ms=>time+=ms};
}

test('password salt and constant-time verifier: equal passwords have different stored hashes',async()=>{
  const a=await hashPassword(PASSWORD),b=await hashPassword(PASSWORD);assert.notEqual(a,b);assert.equal(await verifyPassword(PASSWORD,a),true);assert.equal(await verifyPassword('other-password',a),false);assert.equal(await verifyPassword(PASSWORD,'invalid'),false);
});
test('register/login/session/logout use real credentials, generated accounts and HttpOnly cookies',async t=>{
  const x=await fixture(t),a=await x.register(),b=await x.register();assert.match(a.account,/^[1-9]\d{6}$/);assert.notEqual(a.account,b.account);assert.match(a.header,/HttpOnly/);assert.match(a.header,/SameSite=Lax/);assert.match(a.header,/Max-Age=604800/);assert.equal(a.profile.coins,3000);assert.equal(a.profile.bankCoins,0);
  let r=await x.request('/api/login',{method:'POST',body:{account:'',password:''}});assert.equal(r.status,400);assert.equal(r.body.message,'请先注册账号并设置密码');
  const unverified=await x.request('/api/login',{method:'POST',body:{account:a.account,password:PASSWORD,captcha:null}});
  assert.equal(unverified.status,403);assert.equal(unverified.body.code,'CAPTCHA_REQUIRED');
  const missing=await x.request('/api/login',{method:'POST',body:{account:'1',password:PASSWORD}});
  assert.equal(missing.status,401);assert.equal(missing.body.code,'INVALID_CREDENTIALS');assert.equal(x.store.getProfile('1'),null);
  r=await x.request('/api/login',{method:'POST',body:{account:a.account,password:'wrong'}});assert.equal(r.status,401);assert.deepEqual(r.body,missing.body);
  r=await x.request('/api/login',{method:'POST',body:{account:a.account,password:PASSWORD},cookie:a.cookie});assert.equal(r.status,200);const cookie=r.cookie.split(';')[0];assert.notEqual(cookie,a.cookie);assert.equal((await x.request('/api/session',{cookie:a.cookie})).status,401);assert.equal((await x.request('/api/session',{cookie})).body.profile.account,a.account);
  const db=new DatabaseSync(x.filename);const user=db.prepare('SELECT password_hash FROM users WHERE account=?').get(a.account),session=db.prepare('SELECT token_hash FROM sessions WHERE account=?').get(a.account);assert.ok(!user.password_hash.includes(PASSWORD));assert.ok(!session.token_hash.includes(cookie.split('=')[1]));assert.equal(session.token_hash.length,64);db.close();
  let revoked;x.store.subscribeSessionRevoked(value=>revoked=value);assert.equal((await x.request('/api/logout',{method:'POST',cookie})).status,200);assert.equal(revoked.account,a.account);assert.equal((await x.request('/api/session',{cookie})).status,401);
});
test('validation and same-origin writes reject blank/weak credentials, foreign requests, and forbidden fields',async t=>{
  const x=await fixture(t),a=await x.register();
  for(const body of [{name:'盒',password:PASSWORD},{name:'Test',password:'short'},{name:'Test',password:PASSWORD,confirmPassword:'different'},{name:'Test',password:PASSWORD,account:'1234567'}])assert.equal((await x.request('/api/register',{method:'POST',body})).status,400);
  assert.equal((await x.request('/api/bank',{method:'POST',body:{action:'deposit',amount:10},headers:{Origin:'https://elsewhere.invalid'},cookie:a.cookie})).status,403);
  assert.equal((await x.request('/api/bank',{method:'POST',body:{action:'deposit',amount:10}})).status,401);
  for(const patch of [{coins:999999},{inventory:{caps:[['tiger','fake']]}},{account:'1234567'},{outfit:{hat:'tiger'}},{skin:'url(https://elsewhere.invalid/)'}])assert.ok([400,403].includes((await x.request('/api/profile',{method:'PATCH',body:patch,cookie:a.cookie})).status));
  const r=await x.request('/api/profile',{method:'PATCH',body:{name:'NewBox',sound:false,skin:'lightblue'},cookie:a.cookie});assert.equal(r.status,200);assert.equal(r.body.profile.sound,false);assert.equal(r.body.profile.coins,3000);
  assert.equal((await x.request('/api/profile',{method:'PATCH',body:{skin:'#FFC2E2'},cookie:a.cookie})).status,403);
  const color=await x.request('/api/appearance/color',{method:'POST',body:{mode:'standard',color:'#FFC2E2'},cookie:a.cookie});assert.equal(color.status,200);assert.equal(color.body.profile.skin,'#FFC2E2');assert.equal(color.body.profile.coins,2900);
});
test('SQLite WAL survives reopen with position, wallet, inventory, saves, session, and 7-day expiry',async t=>{
  const x=await fixture(t),a=await x.register();x.store.purchase(a.account,'teacup');x.store.bank(a.account,'deposit',500);x.store.savePosition(a.account,{server:120,scene:'coffee',x:-25,y:-65,direction:7});x.store.setSave(a.account,'sokoban',{level:9,moves:24});
  x.store.close();const reopened=createStore({filename:x.filename,now:x.now});assert.equal(reopened.getProfile(a.account).coins,2400);assert.equal(reopened.getProfile(a.account).bankCoins,500);assert.equal(reopened.getProfile(a.account).server,120);assert.equal(reopened.getProfile(a.account).x,-25);assert.equal(reopened.getSave(a.account,'sokoban').data.level,9);assert.equal(reopened.resolveSession(a.cookie).account,a.account);
  const db=new DatabaseSync(x.filename);assert.equal(db.prepare('PRAGMA journal_mode').get().journal_mode,'wal');db.close();x.advance(7*86400000+1);assert.equal(reopened.resolveSession(a.cookie),null);reopened.close();
});
test('account allocation handles a collision without replacing the existing account',async t=>{
  const numbers=['1234567','1234567','7654321'];const x=await fixture(t,{store:{accountNumber:()=>numbers.shift()}});const a=await x.register('FirstBox'),b=await x.register('SecondBox');assert.equal(a.account,'1234567');assert.equal(b.account,'7654321');assert.equal(x.store.getProfile(a.account).name,'FirstBox');
});
test('concurrent duplicate purchases charge once; concurrent bank requests conserve both balances',async t=>{
  const x=await fixture(t),a=await x.register();const buy=()=>x.request('/api/shop/purchase',{method:'POST',body:{itemId:'snailcar'},cookie:a.cookie});const results=await Promise.all(Array.from({length:12},buy));assert.equal(results.filter(r=>r.status===200).length,1);assert.equal(x.store.getProfile(a.account).coins,2200);assert.equal(x.store.getProfile(a.account).inventory.transports.length,1);
  const deposits=await Promise.all(Array.from({length:8},()=>x.request('/api/bank',{method:'POST',body:{action:'deposit',amount:500},cookie:a.cookie})));assert.equal(deposits.filter(r=>r.status===200).length,4);let p=x.store.getProfile(a.account);assert.equal(p.coins,200);assert.equal(p.bankCoins,2000);assert.equal(p.coins+p.bankCoins,2200);
  const withdrawals=await Promise.all(Array.from({length:8},()=>x.request('/api/bank',{method:'POST',body:{action:'withdraw',amount:500},cookie:a.cookie})));assert.equal(withdrawals.filter(r=>r.status===200).length,4);p=x.store.getProfile(a.account);assert.equal(p.coins,2200);assert.equal(p.bankCoins,0);
  assert.equal((await x.request('/api/shop/purchase',{method:'POST',body:{itemId:'tiger',price:0},cookie:a.cookie})).status,400);
});
test('reward tickets enforce ownership, time, score, one claim, entry cost, and local item grants',async t=>{
  const x=await fixture(t),a=await x.register('PlayerOne'),b=await x.register('PlayerTwo');
  let r=await x.request('/api/rewards/start',{method:'POST',body:{gameId:'dumplings'},cookie:a.cookie});const ticket=r.body.ticket;assert.ok(ticket);
  assert.equal((await x.request('/api/rewards/claim',{method:'POST',body:{ticket,score:900},cookie:a.cookie})).body.code,'ROUND_TOO_SHORT');x.advance(15001);
  assert.equal((await x.request('/api/rewards/claim',{method:'POST',body:{ticket,score:900},cookie:b.cookie})).status,404);
  assert.equal((await x.request('/api/rewards/claim',{method:'POST',body:{ticket,score:999999},cookie:a.cookie})).status,400);
  const replies=await Promise.all(Array.from({length:5},()=>x.request('/api/rewards/claim',{method:'POST',body:{ticket,score:900},cookie:a.cookie})));assert.equal(replies.filter(r=>r.status===200).length,1);assert.equal(x.store.getProfile(a.account).coins,3045);
  for(const[gameId,score,wait]of [['driving_license',5,15000],['assemble_no7',6,5000]]){if(gameId==='assemble_no7'){for(const part of GALAXY_PARTS){x.store.savePosition(a.account,{scene:part.scene,x:part.x,y:part.y,visitOwner:''});x.store.pickGalaxyPart(a.account,{partId:part.id,requestId:'qualification-pickup-'+part.id});}x.store.savePosition(a.account,{scene:GALAXY_RULES.assembly.scene,x:GALAXY_RULES.assembly.x,y:GALAXY_RULES.assembly.y});}const start=x.store.startReward(a.account,gameId);x.advance(wait);x.store.claimReward(a.account,start.ticket,score);}
  const p=x.store.getProfile(a.account);assert.equal(p.inventory.items[0][1],'drivingLicense');assert.equal(p.inventory.caps[0][0],'no7');assert.equal(p.inventory.gems.length,0);assert.throws(()=>x.store.startReward(a.account,'dig_mine'),{code:'UNSUPPORTED_GAME'});
  const pin=x.store.startReward(a.account,'pinball');assert.equal(pin.profile.coins,3025);x.advance(2000);assert.equal(x.store.claimReward(a.account,pin.ticket,20).profile.coins,3045);
  for(const gameId of ['__proto__','constructor','unknown'])assert.throws(()=>x.store.startReward(a.account,gameId),{code:'UNSUPPORTED_GAME'});
});
test('station, one-time NPC claims, save whitelist and no wallet escalation through saves',async t=>{
  const x=await fixture(t),a=await x.register();let r=await x.request('/api/station',{method:'POST',body:{server:120},cookie:a.cookie});assert.equal(r.status,200);assert.equal(r.body.profile.server,120);
  assert.equal((await x.request('/api/station',{method:'POST',body:{server:121},cookie:a.cookie})).status,400);
  r=await x.request('/api/claims',{method:'POST',body:{claim:'baozi'},cookie:a.cookie});assert.equal(r.status,200);assert.equal(r.body.profile.inventory.caps[0][0],'baozi');assert.equal((await x.request('/api/claims',{method:'POST',body:{claim:'baozi'},cookie:a.cookie})).status,409);
  assert.equal((await x.request('/api/profile',{method:'PATCH',body:{outfit:{hat:'baozi'}},cookie:a.cookie})).status,200);
  const retired=await x.request('/api/saves/moodnote',{method:'PUT',body:{data:{items:[{text:'今天很好',mood:1}]}},cookie:a.cookie});
  assert.equal(retired.status,409);assert.equal(retired.body.code,'MOOD_BREAD_SHARED');
  assert.equal((await x.request('/api/saves/moodnote',{cookie:a.cookie})).body.data,null);
  assert.equal((await x.request('/api/saves/sokoban',{method:'PUT',body:{data:{level:4}},cookie:a.cookie})).status,200);
  assert.equal((await x.request('/api/saves/sokoban',{cookie:a.cookie})).body.data.level,4);
  assert.equal((await x.request('/api/saves/sokoban',{method:'PUT',body:{data:{nested:{coins:123}}},cookie:a.cookie})).status,400);assert.equal(x.store.getProfile(a.account).coins,3000);
});
test('book and NPC share one baozi claim and preserve a native 10180 hat without issuing a duplicate',async t=>{
  const x=await fixture(t),a=await x.register('原包子帽盒子');
  const db=new DatabaseSync(x.filename);
  try{const profile=x.store.getProfile(a.account);profile.inventory.caps.push(['10180','包子帽',0,'Infinity']);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),a.account);}finally{db.close();}
  const first=await x.request('/api/claims',{method:'POST',body:{claim:'baozi'},cookie:a.cookie});
  assert.equal(first.status,200);assert.equal(first.body.item.id,'10180');assert.equal(first.body.item.sourceId,'10180');
  assert.deepEqual(first.body.profile.inventory.caps,[['10180','包子帽',0,'Infinity']]);assert.equal(first.body.profile.coins,3000);
  assert.equal((await x.request('/api/claims',{method:'POST',body:{claim:'baozi'},cookie:a.cookie})).status,409);
  assert.deepEqual(x.store.getProfile(a.account).inventory.caps,[['10180','包子帽',0,'Infinity']]);
});

test('rate limit windows expire; IP/account login bucket stops repeated guesses',async t=>{
  let now=100;const consume=createRateLimiter({now:()=>now,maxKeys:2});consume('one',{limit:1,windowMs:100});assert.throws(()=>consume('one',{limit:1,windowMs:100}),{code:'RATE_LIMITED'});now=201;consume('two',{limit:1,windowMs:100});consume('three',{limit:1,windowMs:100});
  const x=await fixture(t,{api:{rateLimits:true}}),a=await x.register();let result;for(let i=0;i<9;i++)result=await x.request('/api/login',{method:'POST',body:{account:a.account,password:'wrong-password'},cookie:a.cookie});assert.equal(result.status,429);assert.ok(Number(result.headers.get('retry-after'))>0);
});
