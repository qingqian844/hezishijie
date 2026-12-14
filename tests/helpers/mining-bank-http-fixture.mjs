import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,rmSync,existsSync,readdirSync} from 'node:fs';
import {resolve,join,relative,sep,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {fixtureChallenge} from './fixture-challenge.mjs';
import {createGameServer} from '../../server/index.mjs';
import {GALAXY_PARTS,GALAXY_RULES} from '../../server/galaxy-parts-catalog.mjs';
import harness from './mining-bank-client-harness.cjs';

export const project=fileURLToPath(new URL('../../',import.meta.url));
export const plain=value=>JSON.parse(JSON.stringify(value));
const {setup,settle}=harness;
const count=(profile,id)=>profile.inventory.gems.filter(row=>String(row[0])===id).length;

// The existing harness queues the real BoxAPI fetch calls. This adapter executes
// each queued call against one new localhost server, then can deliver, hold, or
// lose its actual reply. It never constructs a sale/profile/mining response.
export async function fixture(t,cleanupRecords){
  let time=2000000000000,cookie='',account='';
  const tempRoot=resolve(project,'work/test-databases');mkdirSync(tempRoot,{recursive:true});
  const directory=mkdtempSync(join(tempRoot,'episode2-mining-bank-http-'));
  const filename=join(directory,'world.sqlite'),notifications=[],httpTrace=[];
  const challenge=fixtureChallenge();
  const game=await createGameServer({dataFile:filename,captchaVerifier:challenge,now:()=>time,apiOptions:{now:()=>time,rateLimits:false,onProfile:value=>notifications.push(structuredClone(value))}});
  await game.listen(0,'127.0.0.1');
  const address=game.server.address(),origin='http://127.0.0.1:'+address.port;
  assert.ok(address.port>0&&!new Set([4173,4174]).has(address.port));
  t.after(async()=>{
    game.server.closeAllConnections();await game.close();
    const connections=await new Promise((accept,reject)=>game.server.getConnections((error,n)=>error?reject(error):accept(n)));
    assert.equal(game.server.listening,false);assert.equal(connections,0);
    const target=resolve(directory);
    assert.ok(target.startsWith(tempRoot+sep));assert.ok(basename(target).startsWith('episode2-mining-bank-http-'));
    assert.equal(target,resolve(directory));assert.ok(existsSync(target));
    const files=readdirSync(target).sort();rmSync(target,{recursive:true});assert.equal(existsSync(target),false);
    cleanupRecords.push({directory:relative(project,target).replaceAll('\\','/'),filesBeforeRemoval:files,serverClosed:true,remainingConnections:connections,removed:true,onlyNewFixtureDirectoryRemoved:true});
  });
  async function http(path,{method='GET',body,signal}={}){
    assert.match(path,/^\/api\/[A-Za-z0-9_/-]+$/);
    const response=await fetch(origin+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(method!=='GET'?{Origin:origin}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body),signal});
    const result={status:response.status,body:await response.json()};
    httpTrace.push({path,method,status:result.status,cookieSent:!!cookie,originSent:method!=='GET',...(result.body.profile?{profileRevision:result.body.profile.revision}:{}),...(result.body.sale?{saleReceiptId:result.body.sale.receiptId,replayed:result.body.replayed===true}:{})});
    if(path==='/api/register')cookie=response.headers.get('set-cookie')?.split(';')[0]||'';
    return result;
  }
  async function ok(path,options){const result=await http(path,options);assert.equal(result.status,200,JSON.stringify({path,status:result.status,code:result.body.code}));return result.body;}
  const registration=await http('/api/register',{method:'POST',body:{name:'回收隔离玩家',captcha:challenge.issue(time),password:'Isolated-'+randomUUID()}});
  assert.equal(registration.status,201);assert.ok(cookie.startsWith('box_session='));account=registration.body.profile.account;
  // Obtain the required owned hat through the real parts/assembly store rules.
  // Only scene movement is a direct authorized store operation in this fixture.
  for(const part of GALAXY_PARTS){game.store.savePosition(account,{scene:part.scene,x:part.x,y:part.y,visitOwner:''});await ok('/api/galaxy/pick',{method:'POST',body:{partId:part.id,requestId:'bank-http-pick-'+part.id}});}
  game.store.savePosition(account,{scene:GALAXY_RULES.assembly.scene,x:GALAXY_RULES.assembly.x,y:GALAXY_RULES.assembly.y});
  const reward=await ok('/api/rewards/start',{method:'POST',body:{gameId:'assemble_no7'}});time+=reward.minDurationMs;
  await ok('/api/rewards/claim',{method:'POST',body:{ticket:reward.ticket,score:6}});
  await ok('/api/profile',{method:'PATCH',body:{outfit:{hat:'no7'}}});
  game.store.savePosition(account,{scene:'peanutmine',server:1,x:512,y:400,direction:5});
  const catalog=await ok('/api/mining/catalog');
  async function earn(minimum){
    let reply=await ok('/api/mining/action',{method:'POST',body:{action:'start'}});
    for(let digs=1;digs<=25;digs++){
      let session=reply.mining.active;
      if(time+5000>=session.expiresAt){await ok('/api/mining/action',{method:'POST',body:{action:'stop',sessionId:session.id}});reply=await ok('/api/mining/action',{method:'POST',body:{action:'start'}});session=reply.mining.active;}
      const moved=await ok('/api/mining/action',{method:'POST',body:{action:'move',sessionId:session.id,x:250,y:185}});
      time=Math.max(time,moved.mining.active.position.arrivalAt);
      const digging=await ok('/api/mining/action',{method:'POST',body:{action:'dig',sessionId:session.id,probeId:moved.mining.active.probe.id}});
      time=digging.mining.active.dig.readyAt;
      reply=await ok('/api/mining/action',{method:'POST',body:{action:'finish',sessionId:session.id,digId:digging.mining.active.dig.id}});
      assert.ok(reply.outcome.receiptId);const eligible=reply.mining.inventory.find(row=>row.quantity>=minimum);
      if(eligible){await ok('/api/mining/action',{method:'POST',body:{action:'stop',sessionId:session.id}});game.store.savePosition(account,{scene:'bank',server:1,x:500,y:400,direction:5});const bank=await ok('/api/mining');return {bank,item:catalog.minerals.find(row=>row.id===eligible.itemId),quantity:eligible.quantity,actualDigs:digs};}
    }
    throw Error('25 real completed digs must contain a triple among the 12 mineral kinds');
  }
  function sqlite(){const db=new DatabaseSync(filename,{readOnly:true});try{const profile=JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(account).profile),sales=db.prepare('SELECT request_id,selection,receipt_id,result FROM mining_sales WHERE account=? ORDER BY created_at,rowid').all(account);return {profile,sales:sales.map(row=>({...row,selection:JSON.parse(row.selection),result:JSON.parse(row.result)})),completedDigs:db.prepare('SELECT COUNT(*) AS n FROM mining_digs WHERE account=? AND finished_at IS NOT NULL').get(account).n};}finally{db.close();}}
  function adapter(profile){
    const e=setup(t,catalog,{account,server:1,scene:'bank'}),captured=new Map(),held=new Set();
    e.context.location.origin=origin;e.context.BoxAPI.adopt(structuredClone(profile));
    async function capture(request){
      assert.ok(request&&!request.done);assert.equal(request.options.credentials,'same-origin');assert.equal(request.options.cache,'no-store');
      if(captured.has(request))return captured.get(request);
      const result=await http(request.url,{method:request.options.method,body:request.body,signal:request.options.signal});held.add(request);
      const control={request,result,async deliver(){held.delete(request);request.resolve(result.body,result.status);await e.flush();},async drop(){held.delete(request);request.reject(Error('isolated transport lost the actual committed response'));await e.flush();}};
      captured.set(request,control);return control;
    }
    async function drain(){for(let turns=0;turns<30;turns++){await settle();await e.flush();const pending=e.requests.filter(request=>!request.done&&!held.has(request));if(!pending.length)return;for(const request of pending)await (await capture(request)).deliver();}throw Error('Unexpected endless client requests');}
    async function open(){const promise=e.api.openBank();await drain();await promise;await drain();}
    return {e,capture,drain,open};
  }
  return {game,catalog,notifications,httpTrace,http,ok,earn,sqlite,adapter,count};
}
