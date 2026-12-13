const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const legacy=path.join(__dirname,'../public/legacy');
const read=name=>fs.readFileSync(path.join(legacy,name),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));

// Reuse the existing controlled DOM/clock fixtures, without running their tests.
// Every navigation below executes the production failure or logout handler.
const fixtures={
  api:['api-version.test.cjs','function environment()','\nfunction deliveryCount','environment','local-api.js'],
  bootstrap:['game-bootstrap.test.cjs','function harness(','\ntest(','harness','local-bootstrap.js'],
  loading:['loading-motion.test.cjs','function harness(','\nfunction deferred','harness','local-loading.js'],
  online:['online-client.test.mjs','function environment(','\ntest(','environment','local-online.js'],
  game:['game-profile.test.mjs','function setup(','\nfunction position(e)','setup','local-game.js'],
  inventory:['inventory-fidelity.test.cjs','function setup(','\nconst count','setup','local-inventory.js']
};
function navigation(handled){
  const calls=[],redirects=[],installed=new WeakSet();let context;
  function install(value){
    context=value;const root=value.window||value;if(installed.has(root))return;installed.add(root);
    if(handled!==undefined)root.BoxMobile={navigate(address){calls.push(address);return handled;}};
    const target=(root.top||value.top).location;
    target.replace=address=>redirects.push(address);
    let href=target.href;
    Object.defineProperty(target,'href',{configurable:true,get:()=>href,set:address=>{href=address;redirects.push(address);}});
  }
  function verify(fallback='/legacy/login.html'){
    assert.deepEqual(calls,handled===undefined?[]:['/legacy/login.html']);
    assert.deepEqual(redirects,handled===true?[]:[fallback]);
  }
  return {install,calls,redirects,verify,get context(){return context;}};
}
function fixture(kind,handled,...args){
  const [file,start,end,name,script]=fixtures[kind],contents=fs.readFileSync(path.join(__dirname,file),'utf8');
  const first=contents.indexOf(start),last=contents.indexOf(end,first);
  assert.ok(first>=0&&last>first,'Existing '+kind+' fixture boundaries must be available');
  const nav=navigation(handled),runner={runInNewContext(code,context,options){nav.install(context);return vm.runInNewContext(code,context,options);}};
  const factory=Function('vm','source','assert','flush','routesSource','travelSource',contents.slice(first,last)+';return '+name+';')(
    runner,read(script),assert,flush,read('local-travel-routes.js'),read('local-travel.js'));
  return {...factory(...args),nav};
}

for(const handled of [true,false,undefined]){
  const mode=handled===true?'mobile host':handled===false?'desktop fallback':'no mobile API';
  test(`expired API session uses ${mode} and clears only the compatibility profile`,async()=>{
    const e=fixture('api',handled);e.values.set('box-world-profile','old');e.values.set('box-world-remember-account','1234567');
    const pending=e.api.requireSession();e.requests[0].reply({code:'AUTH_REQUIRED',message:'expired'},401);
    await assert.rejects(pending,error=>error.status===401);
    e.nav.verify();assert.equal(e.values.has('box-world-profile'),false);assert.equal(e.values.get('box-world-remember-account'),'1234567');
    assert.equal(e.timers.size,0);assert.equal(e.events.length,0);assert.equal(e.api.getProfile(),null);
  });

  test(`expired bootstrap uses ${mode} before scripts or sockets can start`,async()=>{
    const e=fixture('bootstrap',handled,{auth:()=>Promise.reject(Object.assign(Error('expired'),{status:401}))});
    await assert.rejects(e.calls[0].prepare(),error=>error.status===401&&error.code==='AUTH_REQUIRED');
    e.nav.verify();assert.equal(e.scripts.length,0);assert.equal(e.sockets,0);assert.equal(e.body.classList.contains('box-game-booting'),true);
  });

  test(`missing loading runtime login link uses ${mode} without suppressing its native fallback`,()=>{
    const e=fixture('bootstrap',handled,{loading:false}),link=e.fallback.children[1];let prevented=false;
    link.onclick({preventDefault(){prevented=true;}});
    assert.deepEqual(e.nav.calls,handled===undefined?[]:['/legacy/login.html']);
    assert.deepEqual(e.nav.redirects,[]);assert.equal(prevented,handled===true);
    assert.equal(link.href,'login.html');assert.equal(link.target,'_top');assert.equal(e.authCount,0);
  });

  test(`expired preload button uses ${mode} without retrying protected assets`,async()=>{
    let e;e=fixture('loading',handled,{fetcher:async url=>e.response(url,{ok:false,status:401})});
    const pending=e.api.run({container:e.host,assets:['game.html'],minDuration:0});await e.flush();
    assert.equal(e.api.lastError.code,'AUTH_REQUIRED');assert.equal(e.find('box-loading-retry').textContent,'重新登录');
    const requests=e.requests.length;e.find('box-loading-retry').fire('click');e.nav.verify();assert.equal(e.requests.length,requests);
    e.api.cancel();assert.equal((await pending).cancelled,true);assert.equal(e.liveURLs.size,0);assert.equal(e.timers.size,0);assert.equal(e.frames.size,0);
  });

  for(const reason of ['revoked','expired'])test(`online ${reason} session uses ${mode} after cleaning its connection`,async()=>{
    const e=fixture('online',handled),socket=e.connected();
    e.nav.context.fetch=async url=>{e.requests.push(url);return {status:401};};
    socket.readyState=3;await socket.onclose({code:reason==='revoked'?4001:1006});
    e.nav.verify('/legacy/index.html?login=1');assert.equal(e.api.ready,false);assert.equal(e.intervals.size,0);assert.equal(e.timers.size,0);assert.equal(e.handlers.size,0);
    assert.equal(e.requests.includes('/api/session'),reason==='expired');
  });

  test(`game without authenticated initial state uses ${mode} before accessing artwork`,()=>{
    const nav=navigation(handled),context={window:null,BoxAPI:{getProfile:()=>null},top:{location:{}},document:{querySelector(){throw Error('Unauthenticated game must not access DOM artwork');}}};
    context.window=context;nav.install(context);vm.runInNewContext(read('local-game.js'),context);nav.verify();assert.equal(context.BoxGame,undefined);
  });

  test(`game mutation denied with 401 uses ${mode} without optimistic profile writes`,async()=>{
    const e=fixture('game',handled),before=JSON.stringify(e.ctx.BoxGame.profile);
    const pending=e.node('#soundDown').onclick();e.requests[0].reject(Object.assign(Error('expired'),{status:401}));await pending;
    e.nav.verify();assert.equal(JSON.stringify(e.ctx.BoxGame.profile),before);assert.equal(e.dialogs.length,0);
  });

  test(`inventory equipment denied with 401 uses ${mode} while retaining stock and outfit`,async()=>{
    const e=fixture('inventory',handled,{transports:[['teacup','飞翔的茶杯',0,'Infinity']]});await flush();const before=JSON.stringify(e.state);
    e.categories[1].click();e.responses.push(true);e.nodes.get('#bpList').children[0].click();await flush();
    e.requests[0].reject(Object.assign(Error('expired'),{status:401}));await flush();e.nav.verify();assert.equal(JSON.stringify(e.state),before);assert.equal(e.prompts.length,1);
  });
}
