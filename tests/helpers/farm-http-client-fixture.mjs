import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,basename} from 'node:path';
import {fixtureChallenge} from './fixture-challenge.mjs';
import {createGameServer} from '../../server/index.mjs';
import harness from '../farm-progress-harness.cjs';
const {setup,settle}=harness;
const plain=value=>JSON.parse(JSON.stringify(value));
export async function fixture(t){
  const directory=mkdtempSync(join(tmpdir(),'box-seed-client-http-'));
  const filename=join(directory,'world.sqlite');
  assert.equal(dirname(resolve(directory)),resolve(tmpdir()));
  const challenge=fixtureChallenge();
  const game=await createGameServer({captchaVerifier:challenge,dataFile:filename,secureCookies:false,apiOptions:{rateLimits:false}});
  const clients=[],http=[];
  t.after(async()=>{
    for(const e of clients)e.scene('market');
    game.server.closeAllConnections();await game.close();
    const target=resolve(directory);
    assert.equal(dirname(target),resolve(tmpdir()));assert.ok(basename(target).startsWith('box-seed-client-http-'));
    rmSync(target,{recursive:true,force:true});
  });
  const address=await game.listen(0,'127.0.0.1'),origin='http://127.0.0.1:'+address.port;
  async function api(path,{method='GET',body,cookie}={}){
    const response=await fetch(origin+path,{method,headers:{
      ...(cookie?{Cookie:cookie}:{}),
      ...(method!=='GET'?{Origin:origin,'Content-Type':'application/json'}:{})
    },body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(5000)});
    const data=await response.json();
    const result={status:response.status,data,cookie:response.headers.get('set-cookie')?.split(';')[0]};
    http.push({path,method,body:body===undefined?undefined:plain(body),status:result.status});
    return result;
  }
  async function ok(path,options){const result=await api(path,options);assert.equal(result.status,path==='/api/register'?201:200,result.data.message);return result;}
  async function user(name){
    const password='isolated-seed-client-http-12345';
    const signup=await ok('/api/register',{method:'POST',body:{name,password,confirmPassword:password,captcha:challenge.issue()}});
    await ok('/api/logout',{method:'POST',cookie:signup.cookie,body:{}});
    const login=await ok('/api/login',{method:'POST',body:{account:signup.data.profile.account,password,captcha:challenge.issue()}});
    assert.match(login.cookie,/^box_session=/);
    return {account:login.data.profile.account,cookie:login.cookie,profile:login.data.profile};
  }
  const a=await user('隔离真实种子客户端甲'),b=await user('隔离真实种子客户端乙');
  assert.notEqual(a.account,b.account);assert.notEqual(a.cookie,b.cookie);
  await ok('/api/farm',{cookie:a.cookie});await ok('/api/farm',{cookie:b.cookie});
  function inspect(fn){
    const db=new DatabaseSync(filename,{timeout:5000});
    try{return fn(db);}finally{db.close();}
  }
  function stored(user){return inspect(db=>({
    profile:JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(user.account).profile),
    farm:JSON.parse(db.prepare('SELECT data FROM farms WHERE account=?').get(user.account).data)
  }));}
  function snapshot(){return JSON.stringify([stored(a),stored(b)]);}
  // Only fixture setup uses SQL: unlock higher-level jars in this temporary DB.
  // Every stock, wallet and planting mutation under test is a real HTTP action.
  function setXp(user,xp=500){inspect(db=>{
    const row=db.prepare('SELECT data FROM farms WHERE account=?').get(user.account),farm=JSON.parse(row.data);
    farm.xp=xp;db.prepare('UPDATE farms SET data=? WHERE account=?').run(JSON.stringify(farm),user.account);
  });}
  // Test account funding, before the adapter opens. Crystal grants must
  // still go through the ordinary exchange and use its real wallet ledger.
  function fund(user,coins){
    assert.ok([a,b].includes(user)&&Number.isSafeInteger(coins)&&coins>=0);
    inspect(db=>db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(coins,user.account));
  }
  async function friends(){
    const sent=await ok('/api/friends/request',{method:'POST',cookie:a.cookie,body:{target:b.account}});
    await ok('/api/friends/respond',{method:'POST',cookie:b.cookie,body:{requestId:sent.data.request.id,decision:'accept'}});
  }
  function adapter(user){
    const e=setup();let current=user;
    // setup queues the actual script's initial catalog request synchronously.
    e.requests[0].session=user;
    const original=e.context.BoxAPI.request;
    e.context.BoxAPI.request=(path,options)=>{
      const promise=original(path,options);
      e.requests.at(-1).session=current;return promise;
    };
    e.setProfile(user.profile);clients.push(e);
    async function capture(request){
      assert.ok(request);assert.equal(request.sent,undefined,'request sent once');request.sent=true;
      assert.ok(request.session?.cookie,'Cookie captured when the actual client queued the request');
      const result=await api(request.url,{cookie:request.session.cookie,method:request.options?.method||'GET',body:request.options?.body});
      request.httpStatus=result.status;request.reply=result.data;
      let delivered=false;
      return {request,result,async deliver(){
        assert.equal(delivered,false,'reply delivered once');delivered=true;request.delivered=true;
        if(result.status>=200&&result.status<300)request.resolve(result.data);
        else request.reject(Object.assign(Error(result.data.message||'HTTP request failed'),{status:result.status,code:result.data.code}));
        await settle();
      }};
    }
    async function drain(){
      for(let pass=0;pass<30;pass++){
        await settle();const pending=e.requests.filter(request=>!request.sent);
        if(!pending.length)return;
        for(const request of pending)await (await capture(request)).deliver();
      }
      assert.fail('unexpected unbounded client request chain');
    }
    async function bind(next){
      current=next;
      const response=await ok('/api/session',{cookie:next.cookie});
      next.profile=response.data.profile;e.setProfile(next.profile);await drain();
    }
    return {e,capture,drain,bind,get current(){return current;}};
  }
  return {game,api,ok,a,b,stored,snapshot,fund,levelNine:user=>setXp(user),setXp,friends,adapter,http};
}
