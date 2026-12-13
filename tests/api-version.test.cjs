const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-api.js'),'utf8');
function snapshot(overrides={}) {
  return {account:'1234567',name:'版本盒子',revision:0,coins:3000,bankCoins:0,inventory:{furniture:[]},...overrides};
}
function environment() {
  const values=new Map(),writes=[],events=[],parentMessages=[],requests=[],timers=new Map();let timerId=0;
  const context={AbortController,console,
    setTimeout(fn,ms){const id=++timerId;timers.set(id,{fn,ms});return id;},clearTimeout(id){timers.delete(id);},
    localStorage:{setItem(key,value){values.set(key,String(value));writes.push({key,value:String(value)});},getItem:key=>values.get(key)??null,removeItem:key=>values.delete(key)},
    location:{origin:'http://api-version.test'},
    CustomEvent:class {constructor(type,options){this.type=type;this.detail=options?.detail;}},
    dispatchEvent(event){events.push(event);},
    fetch(url,options){return new Promise((resolve,reject)=>requests.push({url,options,resolve,reject,reply(body,status=200){resolve({ok:status>=200&&status<300,status,json:async()=>body});}}));}
  };
  context.window=context;context.parent={postMessage:(body,origin)=>parentMessages.push({body,origin})};context.top={location:{replace(){throw Error('Unexpected authentication redirect');}}};
  vm.runInNewContext(source,context,{filename:'local-api.js'});
  return {api:context.BoxAPI,values,writes,events,parentMessages,requests,timers};
}
function deliveryCount(e){return [e.writes.length,e.events.length,e.parentMessages.length];}

test('closing a panel cancels an in-flight transport and cannot adopt its late profile',async()=>{
  const e=environment(),current=snapshot({revision:2,coins:2900}),controller=new AbortController();e.api.adopt(current);
  const before=deliveryCount(e),pending=e.api.request('/api/flea?zone=1',{signal:controller.signal});
  assert.equal(e.requests[0].options.signal.aborted,false);controller.abort();assert.equal(e.requests[0].options.signal.aborted,true);
  // Even a transport which resolves after abort must not restore the old panel
  // account or commit its wallet to compatibility storage.
  e.requests[0].reply({profile:snapshot({revision:3,coins:9999})});
  await assert.rejects(pending,error=>error.name==='AbortError'&&error.code==='REQUEST_ABORTED');
  assert.equal(e.api.getProfile(),current);assert.deepEqual(deliveryCount(e),before);assert.equal(e.timers.size,0);
});

test('an already cancelled panel request sends no HTTP and a completed request detaches its abort listener',async()=>{
  const e=environment(),controller=new AbortController();controller.abort();
  await assert.rejects(e.api.request('/api/flea?zone=1',{signal:controller.signal}),error=>error.name==='AbortError');
  assert.equal(e.requests.length,0);assert.equal(e.timers.size,0);
  const next=new AbortController(),pending=e.api.request('/api/flea?zone=1',{signal:next.signal,adoptProfile:false});
  e.requests[0].reply({flea:{zone:1}});await pending;const delivered=e.requests[0].options.signal;next.abort();
  assert.equal(delivered.aborted,false);assert.equal(e.timers.size,0);
});

test('a native fetch AbortError retains cancellation semantics and cleans the request timeout',async()=>{
  const e=environment(),controller=new AbortController(),pending=e.api.request('/api/flea/action',{method:'POST',body:{action:'openStall'},signal:controller.signal,adoptProfile:false});
  controller.abort();e.requests[0].reject(new DOMException('The operation was aborted.','AbortError'));
  await assert.rejects(pending,error=>error.name==='AbortError'&&error.code==='REQUEST_ABORTED'&&error.message==='请求已取消');
  assert.equal(e.timers.size,0);assert.equal(e.api.getProfile(),null);assert.deepEqual(deliveryCount(e),[0,0,0]);
});

test('same-account delayed and unversioned snapshots cannot repaint the wallet or compatibility storage',()=>{
  const e=environment(),fresh=snapshot({revision:9,coins:2750,bankCoins:80});assert.equal(e.api.adopt(fresh),fresh);
  const before=deliveryCount(e),saved=e.values.get('box-world-profile');
  assert.equal(e.api.adopt(snapshot({revision:8,coins:9999,bankCoins:999})),fresh);
  const legacy=snapshot({coins:10000});delete legacy.revision;assert.equal(e.api.adopt(legacy),fresh);
  assert.equal(e.api.getProfile(),fresh);assert.deepEqual(deliveryCount(e),before);assert.equal(e.values.get('box-world-profile'),saved);assert.equal(e.values.get('coin'),'2750');assert.equal(e.values.get('savings'),'80');assert.equal(e.events.at(-1).detail,fresh);
});

test('a real newer version reaches every profile reader and a different account may start at revision zero',()=>{
  const e=environment(),first=snapshot({revision:7}),newer=snapshot({revision:8,coins:2800});e.api.adopt(first);assert.equal(e.api.adopt(newer),newer);assert.equal(e.api.getProfile(),newer);assert.equal(e.events.at(-1).detail,newer);assert.equal(JSON.parse(e.values.get('box-world-profile')).revision,8);
  const other=snapshot({account:'7654321',name:'另一盒子',revision:0,coins:3000});assert.equal(e.api.adopt(other),other);assert.equal(e.api.getProfile(),other);assert.equal(e.values.get('coin'),'3000');assert.equal(e.events.at(-1).detail.account,'7654321');assert.equal(e.parentMessages.at(-1).origin,'http://api-version.test');
});

test('request adoptProfile false returns server data while leaving adopted profile and wallet untouched',async()=>{
  const e=environment(),current=snapshot({revision:2,coins:2900});e.api.adopt(current);const before=deliveryCount(e),incoming=snapshot({revision:3,coins:2800});
  const pending=e.api.request('/api/farm',{adoptProfile:false});assert.equal(e.requests.length,1);assert.equal(e.requests[0].options.credentials,'same-origin');assert.equal(e.requests[0].options.cache,'no-store');e.requests[0].reply({farm:{owner:{account:current.account}},profile:incoming});const response=await pending;
  assert.equal(response.profile,incoming);assert.equal(e.api.getProfile(),current);assert.deepEqual(deliveryCount(e),before);assert.equal(e.values.get('coin'),'2900');assert.equal(e.timers.size,0);
  assert.equal(e.api.adopt(response.profile),incoming);assert.equal(e.api.getProfile(),incoming);assert.equal(e.values.get('coin'),'2800');
});

test('a GET that arrives after a successful newer POST cannot undo the debit, inventory or profile event',async()=>{
  const e=environment(),initial=snapshot({revision:1});e.api.adopt(initial);
  const oldGet=e.api.request('/api/home'),buy=e.api.request('/api/home/action',{method:'POST',body:{action:'buy',itemId:'14021',quantity:1}});
  const bought=snapshot({revision:2,coins:2900,inventory:{furniture:[['14021','木木小凳',0,'Infinity']]}});e.requests[1].reply({profile:bought,home:{inventory:[{itemId:'14021',owned:1,available:1}]}});await buy;
  const before=deliveryCount(e);e.requests[0].reply({profile:initial,home:{inventory:[{itemId:'14021',owned:0,available:0}]}});const staleData=await oldGet;
  assert.equal(staleData.profile,initial,'request preserves the raw response for guarded module readers');assert.equal(e.api.getProfile(),bought);assert.equal(e.values.get('coin'),'2900');assert.equal(JSON.parse(e.values.get('box-world-profile')).inventory.furniture.length,1);assert.deepEqual(deliveryCount(e),before);assert.equal(e.events.at(-1).detail,bought);assert.equal(e.timers.size,0);
});

test('reversed mutation replies retain the latest committed revision instead of the last received packet',async()=>{
  const e=environment();e.api.adopt(snapshot({revision:0}));const first=e.api.request('/api/farm/action',{method:'POST',body:{action:'buy',cropId:'22000002',quantity:1}}),second=e.api.request('/api/farm/action',{method:'POST',body:{action:'buy',cropId:'22000002',quantity:1}});
  const latest=snapshot({revision:2,coins:2964});e.requests[1].reply({profile:latest});await second;const before=deliveryCount(e);e.requests[0].reply({profile:snapshot({revision:1,coins:2982})});await first;
  assert.equal(e.api.getProfile(),latest);assert.equal(e.values.get('coin'),'2964');assert.deepEqual(deliveryCount(e),before);assert.equal(e.timers.size,0);
});

test('refresh returns the accepted current profile when its session response arrives after a newer state',async()=>{
  const e=environment(),initial=snapshot({revision:3}),current=snapshot({revision:4,coins:2600});e.api.adopt(initial);const refresh=e.api.refresh();assert.equal(e.requests[0].url,'/api/session');e.api.adopt(current);e.requests[0].reply({profile:initial});const returned=await refresh;
  assert.equal(returned,current);assert.equal(returned,e.api.getProfile());assert.equal(e.values.get('coin'),'2600');assert.equal(e.timers.size,0);
});

test('an unsuccessful API response cannot adopt even a higher-version profile or invent a successful wallet update',async()=>{
  const e=environment(),current=snapshot({revision:2,coins:2900});e.api.adopt(current);const before=deliveryCount(e),request=e.api.request('/api/home/action',{method:'POST',body:{action:'buy',itemId:'14017',quantity:99}});
  e.requests[0].reply({code:'INSUFFICIENT_FUNDS',message:'盒币不足',profile:snapshot({revision:100,coins:999999})},409);await assert.rejects(request,error=>error.status===409&&error.code==='INSUFFICIENT_FUNDS'&&error.message==='盒币不足');assert.equal(e.api.getProfile(),current);assert.deepEqual(deliveryCount(e),before);assert.equal(e.timers.size,0);
});
