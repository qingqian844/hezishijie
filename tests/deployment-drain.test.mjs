import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,unlinkSync,rmdirSync,existsSync,utimesSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createDeploymentDrain} from '../server/deployment.mjs';
import {createApi} from '../server/api.mjs';
import {fixtureChallenge} from './helpers/fixture-challenge.mjs';
import {kuntaFixture} from './helpers/kunta-fixture.mjs';

test('private deployment marker expires and belongs to the selected data directory',t=>{
  const directory=mkdtempSync(join(tmpdir(),'box-world-drain-')),marker=join(directory,'deploy-drain.json');
  t.after(()=>{if(existsSync(marker))unlinkSync(marker);rmdirSync(directory);});
  let time=Date.now();const draining=createDeploymentDrain(join(directory,'world.sqlite'),{now:()=>time});
  assert.equal(draining(),false);
  writeFileSync(marker,JSON.stringify({schema:1,token:'fixture',expiresAt:time+1000}));
  assert.equal(draining(),true);time+=1000;assert.equal(draining(),false);
  writeFileSync(marker,'invalid');utimesSync(marker,new Date(time),new Date(time));
  assert.equal(draining(),true);time+=15*60000+1;assert.equal(draining(),false);
  unlinkSync(marker);assert.equal(draining(),false);
});

test('draining blocks authenticated new match admission but preserves ongoing input and auth checks',async t=>{
  let draining=true,calls=0;
  const store={resolveSession:cookie=>cookie==='fixture=session'?{account:'1234567'}:null,
    yinweiDuelAction(){calls++;return {accepted:true};},garagePkAction(){calls++;return {accepted:true};}};
  const api=createApi({store,rateLimits:false,isDeploymentDraining:()=>draining});
  const server=createServer((req,res)=>api(req,res));server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin=`http://127.0.0.1:${server.address().port}`;
  async function request(path,action,{cookie='fixture=session',requestOrigin=origin}={}){
    return fetch(origin+path,{method:'POST',headers:{Origin:requestOrigin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify({action})});
  }
  for(const action of ['startExpedition','startTurban','startNian']){
    const response=await request('/api/kunta/action',action);
    assert.equal(response.status,503);assert.equal((await response.json()).code,'DEPLOYMENT_DRAIN');
  }
  for(const path of ['/api/yinwei/duels/action','/api/garage/pk/action']){
    for(const action of ['invite','accept']){
      const response=await request(path,action);assert.equal(response.status,503);assert.equal(response.headers.get('retry-after'),'30');
      assert.equal((await response.json()).code,'DEPLOYMENT_DRAIN');
    }
    for(const action of ['input','reject','cancel','leave'])assert.equal((await request(path,action)).status,200);
    assert.equal((await request(path,'invite',{cookie:''})).status,401);
    assert.equal((await request(path,'invite',{requestOrigin:'https://foreign.invalid'})).status,403);
  }
  assert.equal(calls,8);draining=false;
  for(const path of ['/api/yinwei/duels/action','/api/garage/pk/action'])assert.equal((await request(path,'invite')).status,200);
  assert.equal(calls,10);
});

test('real Cookie Kunta admission drain preserves persisted NPC turns and abandonment, then admits a fresh practice',async t=>{
  const x=kuntaFixture(t),filename=x.db.prepare('PRAGMA database_list').get().file;
  const marker=join(dirname(filename),'deploy-drain.json'),draining=createDeploymentDrain(filename,{now:x.now});
  const challenge=fixtureChallenge();t.after(()=>challenge.close());
  const handler=createApi({captchaVerifier:challenge,store:x.world,now:x.now,rateLimits:false,isDeploymentDraining:draining});
  const server=createServer(async(req,res)=>{if(!await handler(req,res)){res.writeHead(404);res.end();}});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
  const origin=`http://127.0.0.1:${server.address().port}`;
  async function request(path,body,{cookie='',requestOrigin=origin,method='POST'}={}){
    const response=await fetch(origin+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),
      ...(method!=='GET'&&requestOrigin!==null?{Origin:requestOrigin}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},
      body:body===undefined?undefined:JSON.stringify(body)});
    return {status:response.status,data:await response.json(),retryAfter:response.headers.get('retry-after'),cookie:response.headers.get('set-cookie')?.split(';')[0]};
  }
  const registered=await request('/api/register',{captcha:challenge.issue(x.now()),name:'昆塔更新测试',password:'isolated-drain-kunta-12345',confirmPassword:'isolated-drain-kunta-12345'});
  assert.equal(registered.status,201);assert.ok(registered.cookie);
  const account=registered.data.profile.account,cookie=registered.cookie;
  // The existing helper arranges canonical room/presence; all registration,
  // guard, enrollment and practice actions below use actual Cookie HTTP.
  // This case does not claim a browser or real-WS acceptance.
  x.scene(account);
  assert.equal((await request('/api/yinwei/missions/action',{action:'guard',missionId:1},{cookie})).status,200);
  const enrolled=await request('/api/kunta/action',{action:'enroll',expectedRevision:0,requestId:x.id()},{cookie});
  assert.equal(enrolled.status,200);assert.equal(enrolled.data.kunta.bag.length,2);
  const started=await request('/api/kunta/action',{action:'startPractice',expectedRevision:enrolled.data.kunta.revision,requestId:x.id()},{cookie});
  assert.equal(started.status,200);const battle=started.data.kunta.practice;assert.equal(battle.status,'active');
  const beforeCoins=x.world.getProfile(account).coins;
  const snapshot=()=>Object.fromEntries(['kunta_state','kunta_items','kunta_events','kunta_actions','kunta_practices','yinwei_practice_completions']
    .map(table=>[table,x.db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()]));
  writeFileSync(marker,JSON.stringify({schema:1,token:'isolated-kunta-drain',expiresAt:x.now()+15*60000}));
  assert.equal(draining(),true);
  const beforeBlocked=snapshot(),body={action:'startPractice',expectedRevision:started.data.kunta.revision,requestId:x.id()};
  const blocked=await request('/api/kunta/action',body,{cookie});
  assert.equal(blocked.status,503);assert.equal(blocked.data.code,'DEPLOYMENT_DRAIN');assert.equal(blocked.retryAfter,'30');
  const raid=await request('/api/kunta/action',{...body,action:'startRaid'},{cookie});
  assert.equal(raid.status,503);assert.equal(raid.data.code,'DEPLOYMENT_DRAIN');
  const unauthenticated=await request('/api/kunta/action',body);
  assert.equal(unauthenticated.status,401);assert.equal(unauthenticated.data.code,'AUTH_REQUIRED');
  for(const requestOrigin of ['https://foreign.invalid',null]){
    const forbidden=await request('/api/kunta/action',body,{cookie,requestOrigin});
    assert.equal(forbidden.status,403);assert.equal(forbidden.data.code,'ORIGIN_REJECTED');
  }
  assert.deepEqual(snapshot(),beforeBlocked,'blocked and unauthorized admissions must not consume a nonce or mutate persisted gameplay');
  x.advance(401);
  const turned=await request('/api/kunta/action',{action:'turn',battleId:battle.id,turn:battle.turn,move:'attack',requestId:x.id()},{cookie});
  assert.equal(turned.status,200);assert.equal(turned.data.kunta.practice.status,'active');assert.equal(turned.data.kunta.practice.turn,1);
  assert.ok(turned.data.kunta.practice.enemyHp<battle.enemyHp);
  const persistedTurn=JSON.parse(x.db.prepare('SELECT data FROM kunta_practices WHERE account=? AND id=?').get(account,battle.id).data);
  assert.equal(persistedTurn.turn,1);assert.equal(persistedTurn.enemyHp,turned.data.kunta.practice.enemyHp);
  const abandoned=await request('/api/kunta/action',{action:'abandon',battleId:battle.id,requestId:x.id()},{cookie});
  assert.equal(abandoned.status,200);assert.equal(abandoned.data.kunta.practice.status,'abandoned');
  const receipt=x.db.prepare('SELECT * FROM yinwei_practice_completions WHERE account=? AND battle_id=?').get(account,battle.id);
  assert.equal(receipt.kind,'kuntaPractice');assert.equal(receipt.outcome,'abandoned');assert.equal(receipt.qualified,0);
  assert.equal(receipt.receipt_id,abandoned.data.kunta.practice.receipt.id);
  const effect=JSON.parse(x.db.prepare("SELECT payload FROM kunta_events WHERE account=? AND source_kind='practice' AND source_id=?").get(account,battle.id).payload);
  assert.equal(effect.xpAdded,0);assert.deepEqual(effect.itemsGranted,[]);assert.equal(effect.economicReward,null);
  const terminal=await request('/api/kunta',undefined,{cookie,method:'GET'});
  assert.equal(terminal.status,200);assert.equal(terminal.data.kunta.practice.status,'abandoned');assert.equal(terminal.data.kunta.practice.turn,1);
  assert.equal(terminal.data.kunta.totalXp,0);assert.equal(terminal.data.kunta.bag.length,2);assert.equal(x.world.getProfile(account).coins,beforeCoins);
  const freshBody={action:'startPractice',expectedRevision:terminal.data.kunta.revision,requestId:x.id()},beforeFreshBlocked=snapshot();
  const stillBlocked=await request('/api/kunta/action',freshBody,{cookie});
  assert.equal(stillBlocked.status,503);assert.equal(stillBlocked.retryAfter,'30');assert.deepEqual(snapshot(),beforeFreshBlocked);
  unlinkSync(marker);assert.equal(draining(),false);
  const resumed=await request('/api/kunta/action',freshBody,{cookie});
  assert.equal(resumed.status,200);assert.equal(resumed.data.kunta.practice.status,'active');assert.notEqual(resumed.data.kunta.practice.id,battle.id);
  assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM kunta_practices WHERE account=?').get(account).n,2);
  assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM yinwei_practice_completions WHERE account=?').get(account).n,1);
  assert.equal(resumed.data.kunta.totalXp,0);assert.equal(resumed.data.kunta.bag.length,2);
});
