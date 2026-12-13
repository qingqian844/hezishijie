const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../public/legacy/local-social.js'),'utf8');

function environment(initial={}){
  let profile={account:'1000001',name:'演员乙',server:120,scene:'home',visitOwner:'1000002',...initial};
  const owners={},requests=[];
  const context={document:{querySelector:()=>null},BoxAPI:{getProfile:()=>profile,request(...args){requests.push(args);throw Error('Host adoption must not fetch or grant access');}}};
  for(const name of ['BoxHome','BoxFarm','BoxFarmGuide','BoxFarmDelivery','BoxDream','BoxGarageGrowth'])context[name]={setOwner:value=>(owners[name]??=[]).push(value)};
  vm.runInNewContext(source,context);
  return {api:context.BoxSocial,owners,requests,get profile(){return profile;},set profile(value){profile=value;}};
}
const owner={account:'1000002',name:'演员甲'},expected={account:'1000001',server:120};

test('accepted theater host aligns every private resource without changing station, position or fetching another visit',()=>{
  const e=environment({x:790,y:425,coins:3000}),before=JSON.stringify(e.profile);
  assert.equal(e.api.adoptInvitationHost(owner,expected),true);
  for(const values of Object.values(e.owners))assert.deepEqual(values,['1000002']);
  for(const scene of ['home','farm','garage'])assert.equal(e.api.ownerForScene(scene),'1000002');
  assert.equal(e.api.ownerForScene('coffee2'),'');
  assert.deepEqual({...e.api.owner},owner);
  assert.equal(JSON.stringify(e.profile),before);assert.deepEqual(e.requests,[]);
  const copy=e.api.owner;copy.account='9999999';assert.equal(e.api.ownerForScene('home'),'1000002');
});

test('stale identity, station, location and malformed owners cannot replace the current host',()=>{
  for(const patch of [{account:'1000003'},{server:119},{scene:'farm'},{visitOwner:'1000003'},{visitOwner:''}]){
    const e=environment(patch);assert.equal(e.api.adoptInvitationHost(owner,expected),false,JSON.stringify(patch));
    assert.deepEqual(e.owners,{});assert.deepEqual(e.requests,[]);
  }
  for(const bad of [{account:'invalid',name:'演员甲'},{account:'1000002',name:''},{account:'1000002',name:' '.repeat(3)},{account:'1000002',name:'甲'.repeat(41)},{account:1000002,name:'演员甲'}]){
    const e=environment();assert.equal(e.api.adoptInvitationHost(bad,expected),false);assert.deepEqual(e.owners,{});
  }
});

test('an accepted invitation to one own home restores own ownership in all private modules',()=>{
  const e=environment();assert.equal(e.api.adoptInvitationHost(owner,expected),true);
  e.profile={...e.profile,visitOwner:''};
  assert.equal(e.api.adoptInvitationHost({account:'1000001',name:'演员乙'},expected),true);
  for(const values of Object.values(e.owners))assert.deepEqual(values,['1000002',undefined]);
  assert.equal(e.api.ownerForScene('home'),'1000001');assert.equal(e.api.ownerForScene('garage'),'1000001');
  assert.deepEqual(e.requests,[]);
});

test('another login or visit after acceptance prevents a late adoption from reviving the prior yard',()=>{
  const e=environment();assert.equal(e.api.adoptInvitationHost(owner,expected),true);
  e.profile={...e.profile,account:'1000003',visitOwner:''};
  assert.equal(e.api.adoptInvitationHost(owner,expected),false);
  assert.equal(Object.values(e.owners).every(values=>values.length===1),true);
  e.profile={...e.profile,account:'1000001',visitOwner:'1000004'};
  assert.equal(e.api.adoptInvitationHost(owner,expected),false);
  assert.equal(Object.values(e.owners).every(values=>values.length===1),true);
});
