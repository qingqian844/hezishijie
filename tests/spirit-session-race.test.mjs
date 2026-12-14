import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {fixtureChallenge} from './helpers/fixture-challenge.mjs';
import {createGameServer} from '../server/index.mjs';

const PASSWORD='local-spirit-session-fixture-only';

async function fixture(t){
  const temporaryRoot=resolve(tmpdir()),directory=mkdtempSync(join(temporaryRoot,'box-spirit-session-'));
  const challenge=fixtureChallenge();
  const game=await createGameServer({captchaVerifier:challenge,dataFile:join(directory,'world.sqlite'),publicOrigin:'',moderation:false,apiOptions:{rateLimits:false}});
  const address=await game.listen(0,'127.0.0.1'),origin='http://127.0.0.1:'+address.port;
  const pending=new Set();let observed=null;
  // Observe a real resolver result without changing authentication or mocking
  // the account/session. This makes the held-body race deterministic.
  const resolveSession=game.store.resolveSession.bind(game.store);
  game.store.resolveSession=cookie=>{
    const session=resolveSession(cookie);
    if(observed&&cookie===observed.cookie&&session){const waiter=observed;observed=null;waiter.resolve();}
    return session;
  };
  t.after(async()=>{
    for(const request of pending)request.destroy();
    game.server.closeAllConnections();await game.close();
    const target=resolve(directory);
    assert.equal(dirname(target),temporaryRoot);assert.ok(basename(target).startsWith('box-spirit-session-'));
    rmSync(target,{recursive:true,force:true});
  });
  async function request(path,{body,cookie,method=body?'POST':'GET'}={}){
    if(path==='/api/register'||path==='/api/login')body={...body,captcha:challenge.issue()};
    const response=await fetch(origin+path,{method,headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
    return {status:response.status,body:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
  }
  async function register(name){
    const result=await request('/api/register',{body:{name,password:PASSWORD,confirmPassword:PASSWORD}});
    assert.equal(result.status,201);return {account:result.body.profile.account,cookie:result.cookie};
  }
  const owner=await register('慢请求甲'),other=await register('旁观乙');
  // The public, once-per-account starter claim and normal GET migration create
  // the owned UUID. No SQL writes, profile seeds, clock jumps or fake pets.
  assert.equal((await request('/api/spirits/starter',{cookie:owner.cookie,body:{id:'dropBaby'}})).status,200);
  const owned=await request('/api/spirits',{cookie:owner.cookie});assert.equal(owned.status,200);
  const row=owned.body.spirits.owned[0];
  assert.match(row.instanceId,/^[a-f0-9-]{36}$/);assert.equal(row.location,'bag');
  assert.equal(owned.body.profile.spiritInstance,row.instanceId);
  async function slowStore(){
    const bytes=Buffer.from(JSON.stringify({action:'store',instanceId:row.instanceId}));let ready;
    const authenticated=new Promise(resolve=>{ready=resolve;});observed={cookie:owner.cookie,resolve:ready};
    let stream;
    const result=new Promise((resolve,reject)=>{
      stream=http.request(origin+'/api/spirits/action',{method:'POST',headers:{Cookie:owner.cookie,Origin:origin,'Content-Type':'application/json','Content-Length':bytes.length}},response=>{
        const chunks=[];response.on('data',chunk=>chunks.push(chunk));response.on('end',()=>resolve({status:response.statusCode,body:JSON.parse(Buffer.concat(chunks).toString('utf8'))}));
      });
      pending.add(stream);stream.on('error',reject);stream.write(bytes.subarray(0,1));
    });
    let timer;
    try{await Promise.race([authenticated,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Real initial session authentication was not observed')),2000);})]);}
    finally{clearTimeout(timer);}
    return {finish(){stream.end(bytes.subarray(1));return result;}};
  }
  const profile=account=>JSON.parse(JSON.stringify(game.store.getProfile(account)));
  return {game,request,owner,other,row,slowStore,profile};
}

function summary(profile,instanceId){
  const row=profile.inventory.spirits.find(row=>row.instanceId===instanceId);
  return {coins:profile.coins,bankCoins:profile.bankCoins,revision:profile.revision,ownedCount:profile.inventory.spirits.length,instanceId:row?.instanceId,location:row?.location,following:profile.spiritInstance};
}

for(const replacement of [false,true]){
  test('held spirit body cannot store a real owned UUID after '+(replacement?'logout and same-account replacement login':'logout'),{timeout:15000},async t=>{
    const x=await fixture(t),before=x.profile(x.owner.account),otherBefore=x.profile(x.other.account),held=await x.slowStore();
    assert.equal((await x.request('/api/logout',{cookie:x.owner.cookie,body:{}})).status,200);
    assert.equal((await x.request('/api/session',{cookie:x.owner.cookie})).status,401);
    if(replacement){
      const login=await x.request('/api/login',{body:{account:x.owner.account,password:PASSWORD}});
      assert.equal(login.status,200);assert.notEqual(login.cookie,x.owner.cookie);
      assert.equal((await x.request('/api/session',{cookie:login.cookie})).status,200);
    }
    const result=await held.finish(),after=x.profile(x.owner.account);
    t.diagnostic(JSON.stringify({scenario:replacement?'replacement':'logout',status:result.status,before:summary(before,x.row.instanceId),after:summary(after,x.row.instanceId)}));
    assert.equal(result.status,401,'the exact original session must still authorize the write after its body finishes');
    assert.equal(result.body.code,'AUTH_REQUIRED');
    assert.deepEqual(after,before,'no wallet, inventory, UUID, follow, stats or revision change after revoked-session request');
    assert.deepEqual(x.profile(x.other.account),otherBefore,'another account remains untouched');
  });
}

test('valid exact original session can finish a held spirit body and store only its real UUID',{timeout:15000},async t=>{
  const x=await fixture(t),before=x.profile(x.owner.account),otherBefore=x.profile(x.other.account),held=await x.slowStore();
  const result=await held.finish();assert.equal(result.status,200);
  const refreshed=await x.request('/api/spirits',{cookie:x.owner.cookie});assert.equal(refreshed.status,200);
  const after=refreshed.body.profile,expected=JSON.parse(JSON.stringify(before));
  expected.inventory.spirits.find(row=>row.instanceId===x.row.instanceId).location='storage';
  expected.spirit=null;expected.spiritInstance=null;expected.revision=before.revision+1;
  assert.deepEqual(after,expected,'only the authorized storage/follow transition and monotonic revision change');
  assert.deepEqual(x.profile(x.other.account),otherBefore);
  assert.equal(result.body.profile.inventory.spirits[0].instanceId,x.row.instanceId);
  t.diagnostic(JSON.stringify({scenario:'valid',status:result.status,before:summary(before,x.row.instanceId),after:summary(after,x.row.instanceId)}));
});
