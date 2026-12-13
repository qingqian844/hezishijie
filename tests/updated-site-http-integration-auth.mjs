import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,modules,pause} from './updated-site-http-integration-fixture.mjs';
import {ANTGUARD_RULES} from '../server/antguard-engine.mjs';
import {BHCATCH_RULES} from '../server/bhcatch-catalog.mjs';

test('all four actual authenticated APIs enforce methods, exact query fields, Origin and current Cookie identity',async t=>{
 const x=await fixture(t),actor=await x.user('新玩法边界甲');
 for(const [module,scene]of modules){
  assert.equal((await x.api('/api/'+module)).status,401,module+' anonymous GET');assert.equal((await x.api('/api/'+module+'/action',{method:'POST',body:{action:'start'}})).status,401,module+' anonymous POST');
  assert.equal((await x.api('/api/'+module,{actor,method:'DELETE',body:{}})).status,405);const wrong=await x.api('/api/'+module+'/action',{actor});assert.equal(wrong.status,405);assert.equal(wrong.allow,'POST');
  for(const originHeader of [null,'https://unrelated.invalid'])assert.equal((await x.api('/api/'+module+'/action',{actor,method:'POST',body:{action:'start'},originHeader})).status,403);
  for(const suffix of ['?account=9999999','?owner=x&owner=y','?scene='+scene]){assert.equal((await x.api('/api/'+module+suffix,{actor})).status,400);assert.equal((await x.api('/api/'+module+'/action'+suffix,{actor,method:'POST',body:{action:'start'}})).status,400);}
 }
 for(const [module,scene]of modules){const user=await x.user('正常读取'+module.slice(0,5));await x.connect(user,scene);const value=await x.read(user,module);assert.equal(value.status,200,JSON.stringify(value.data));assert.equal(value.data.profile.account,user.account);assert.equal(module==='world-battles'?value.data.worldBattles.now:value.data.serverTime,x.now());}
});
test('each streamed gameplay POST is rejected if its exact session logs out before the final body byte',async t=>{
 const x=await fixture(t);
 for(const [module,scene]of modules){
  const actor=await x.user('流式注销'+module.slice(0,5));await x.connect(actor,scene);const state=await x.read(actor,module);assert.equal(state.status,200);
  const body=module==='antguard'?{action:'start',version:ANTGUARD_RULES.version,requestId:x.id()}:module==='bhcatch'?{action:'create',version:BHCATCH_RULES.version,contextToken:state.data.bhcatch.contextToken,requestId:x.id()}:module==='world-battles'?{action:'camp-choose',camp:'konglong',requestId:x.id()}:{action:'start',contextToken:state.data.alchemy.contextToken,materials:['tudou','shuicong'],gems:[],requestId:x.id()};
  const before=x.profile(actor),held=x.hold(actor,'/api/'+module+'/action',body);await pause(20);assert.equal((await x.api('/api/logout',{actor,method:'POST',body:{}})).status,200);held.finish();const result=await held.result;assert.equal(result.status,401,module+' '+JSON.stringify(result.data));assert.equal(result.data.code,'AUTH_REQUIRED');assert.deepEqual(x.profile(actor),before,module+' held action must have no persistent effect');
 }
});
