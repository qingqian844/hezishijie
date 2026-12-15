import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {WebSocket} from 'ws';
import {createStore} from '../server/store.mjs';
import {createGameServer} from '../server/index.mjs';
import {hashPassword} from '../server/auth.mjs';
import {SKIN_COLORS} from '../server/catalog.mjs';
import {fixtureChallenge} from './helpers/fixture-challenge.mjs';

const PASSWORD='appearance-fixture-only',passwordHash=await hashPassword(PASSWORD);
function temporaryDatabase(){
  const base=resolve('work/test-databases');mkdirSync(base,{recursive:true});const directory=mkdtempSync(join(base,'appearance-'));
  return {filename:join(directory,'world.sqlite'),cleanup(){const target=resolve(directory);assert.ok(target.startsWith(base+sep));rmSync(target,{recursive:true,force:true});}};
}
function storeFixture(t){const {filename,cleanup}=temporaryDatabase(),store=createStore({filename});t.after(()=>{store.close();cleanup();});return {filename,store,user(name='Appearance'){return store.createUser({name,passwordHash});}};}
// Gems are prepared only in the disposable test database. This is deliberately
// not a product API, an inventory grant or a change to any running user's data.
function testGems(filename,account,gems){const db=new DatabaseSync(filename);try{const p=JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(account).profile);p.inventory.gems=gems;db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),account);}finally{db.close();}}
// Previous-version CSS representations exist only in this temporary fixture.
function testLegacySkin(filename,account,skin){const db=new DatabaseSync(filename);try{const p=JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(account).profile);p.skin=skin;db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),account);}finally{db.close();}}
function unchanged(store,account,fn,code){const before=store.getProfile(account);assert.throws(fn,error=>error.code===code);assert.deepEqual(store.getProfile(account),before);}
async function httpFixture(t){
  const challenge=fixtureChallenge();t.after(()=>challenge.close());
  const {filename,cleanup}=temporaryDatabase(),game=await createGameServer({captchaVerifier:challenge,dataFile:filename,apiOptions:{rateLimits:false}}),address=await game.listen(0,'127.0.0.1');t.after(async()=>{await game.close();cleanup();});const origin='http://127.0.0.1:'+address.port;
  async function request(path,{method='GET',body,cookie,headers={}}={}){
    const values={...(method==='GET'?{}:{Origin:origin}),...(body===undefined?{}:{'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{}),...headers};for(const key of Object.keys(values))if(values[key]===undefined)delete values[key];
    const r=await fetch(origin+path,{method,headers:values,...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0],headers:r.headers};
  }
  async function register(name='Appearance'){const r=await request('/api/register',{method:'POST',body:{name,password:PASSWORD,confirmPassword:PASSWORD,captcha:challenge.issue()}});assert.equal(r.status,201);return {account:r.body.profile.account,profile:r.body.profile,cookie:r.cookie};}
  function color(cookie,body,options={}){return request('/api/appearance/color',{method:'POST',body,cookie,...options});}
  return {filename,game,origin,request,register,color};
}

test('standard source colors charge exactly 100 coins and do not alter inventory or equipment',t=>{
  const f=storeFixture(t),a=f.user();
  const sourceColors=['#FFBF0C','#FFC2E2','lightblue','#B47EF6','#FEFEFA','#ff0000','#CCCCCC','#363B3D','#1CAC2B','rgba(255, 255, 255, 0.3)'];
  assert.deepEqual(SKIN_COLORS.map(row=>row.color),sourceColors);
  assert.deepEqual(f.store.changeSkin(a.account,{mode:'standard',color:'lightblue'}).appearance,{changed:false,price:0,gemUsed:false});
  for(const color of sourceColors){
    const before=f.store.getProfile(a.account),r=f.store.changeSkin(a.account,{mode:'standard',color});
    assert.deepEqual(r.appearance,{changed:true,price:100,gemUsed:false});assert.deepEqual(r.profile,{...before,revision:before.revision+1,skin:color,coins:before.coins-100});
  }
  assert.equal(f.store.getProfile(a.account).coins,2000);
});
test('custom color atomically consumes 2000 coins and exactly one gem 12, preserving other resources',t=>{
  const f=storeFixture(t),a=f.user();f.store.claimGift(a.account,'baozi');f.store.chooseStarterSpirit(a.account,'dropBaby');f.store.updateProfile(a.account,{outfit:{hat:'baozi'}});f.store.bank(a.account,'deposit',400);
  const gems=[['2','花生石'],['12','炫彩石'],[12,'炫彩石'],['1','鹅卵石']];testGems(f.filename,a.account,gems);
  const before=f.store.getProfile(a.account),r=f.store.changeSkin(a.account,{mode:'custom',color:'#12aBcD'});
  assert.deepEqual(r.appearance,{changed:true,price:2000,gemUsed:true});assert.equal(r.profile.skin,'#12ABCD');
  assert.deepEqual(r.profile,{...before,revision:before.revision+1,skin:'#12ABCD',coins:before.coins-2000,inventory:{...before.inventory,gems:[gems[0],gems[2],gems[3]]}});
  assert.equal(r.profile.bankCoins,400);assert.equal(r.profile.spirit,'dropBaby');assert.equal(r.profile.outfit.hat,'baozi');
});
test('insufficient balance, missing gem, invalid mode/color and free profile edits leave all state unchanged',t=>{
  const f=storeFixture(t),poor=f.user('Poor'),noGem=f.user('NoGem'),invalid=f.user('Invalid');
  testGems(f.filename,poor.account,[['12','炫彩石']]);f.store.bank(poor.account,'deposit',3000);
  unchanged(f.store,poor.account,()=>f.store.changeSkin(poor.account,{mode:'standard',color:'#FFC2E2'}),'INSUFFICIENT_FUNDS');
  unchanged(f.store,poor.account,()=>f.store.changeSkin(poor.account,{mode:'custom',color:'#123456'}),'INSUFFICIENT_FUNDS');
  unchanged(f.store,noGem.account,()=>f.store.changeSkin(noGem.account,{mode:'custom',color:'#123456'}),'GEM_REQUIRED');
  testGems(f.filename,invalid.account,[['12','炫彩石']]);
  for(const input of [{},{mode:'gift',color:'#123456'},{mode:'standard',color:'pink'},{mode:'standard',color:'url(secret)'},{mode:'custom',color:'#123'},{mode:'custom',color:'#12345678'},{mode:'custom',color:'rgba(1,2,3,.5)'},{mode:'custom',color:null},{mode:'custom',color:123456},{mode:{},color:'#123456'}])unchanged(f.store,invalid.account,()=>f.store.changeSkin(invalid.account,input),'INVALID_SKIN');
  unchanged(f.store,invalid.account,()=>f.store.updateProfile(invalid.account,{name:'Changed',sound:false,skin:'#FFC2E2'}),'SKIN_REQUIRES_PAYMENT');
  const before=f.store.getProfile(invalid.account),same=f.store.updateProfile(invalid.account,{skin:before.skin,sound:false});assert.deepEqual(same,{...before,revision:before.revision+1,sound:false});
});
test('same colors including standard/custom HEX case changes cannot charge twice or consume gems',t=>{
  const f=storeFixture(t),a=f.user('StandardRed'),b=f.user('CustomRed');testGems(f.filename,a.account,[['12','炫彩石']]);testGems(f.filename,b.account,[['12','炫彩石']]);
  f.store.changeSkin(a.account,{mode:'standard',color:'#ff0000'});const afterStandard=f.store.getProfile(a.account);
  for(const [index,input] of [{mode:'standard',color:'#ff0000'},{mode:'custom',color:'#ff0000'},{mode:'custom',color:'#FF0000'}].entries()){
    const r=f.store.changeSkin(a.account,input);assert.deepEqual(r.appearance,{changed:false,price:0,gemUsed:false});assert.deepEqual(r.profile,{...afterStandard,revision:afterStandard.revision+index+1});
  }
  f.store.changeSkin(b.account,{mode:'custom',color:'#ff0000'});const afterCustom=f.store.getProfile(b.account);assert.equal(afterCustom.coins,1000);assert.equal(afterCustom.inventory.gems.length,0);
  for(const [index,input] of [{mode:'custom',color:'#ff0000'},{mode:'custom',color:'#FF0000'},{mode:'standard',color:'#ff0000'}].entries()){
    const repeated=f.store.changeSkin(b.account,input);assert.deepEqual(repeated.appearance,{changed:false,price:0,gemUsed:false});assert.deepEqual(repeated.profile,{...afterCustom,revision:afterCustom.revision+index+1});
  }
});
test('lightblue and custom #ADD8E6 are the same color in both directions without spending resources',t=>{
  const f=storeFixture(t),a=f.user('NamedBlue'),b=f.user('CustomBlue');testGems(f.filename,a.account,[['12','炫彩石']]);testGems(f.filename,b.account,[['12','炫彩石']]);
  const original=f.store.getProfile(a.account),same=f.store.changeSkin(a.account,{mode:'custom',color:'#ADD8E6'});
  assert.deepEqual(same.appearance,{changed:false,price:0,gemUsed:false});assert.deepEqual(same.profile,{...original,revision:original.revision+1});
  f.store.bank(a.account,'deposit',3000);const emptyWallet=f.store.getProfile(a.account),stillSame=f.store.changeSkin(a.account,{mode:'custom',color:'#add8e6'});
  assert.deepEqual(stillSame.appearance,{changed:false,price:0,gemUsed:false});assert.deepEqual(stillSame.profile,{...emptyWallet,revision:emptyWallet.revision+1});
  f.store.changeSkin(b.account,{mode:'standard',color:'#FFBF0C'});f.store.changeSkin(b.account,{mode:'custom',color:'#ADD8E6'});const custom=f.store.getProfile(b.account);
  assert.equal(custom.skin,'#ADD8E6');assert.equal(custom.coins,900);assert.equal(custom.inventory.gems.length,0);
  const named=f.store.changeSkin(b.account,{mode:'standard',color:'lightblue'});assert.deepEqual(named.appearance,{changed:false,price:0,gemUsed:false});assert.deepEqual(named.profile,{...custom,revision:custom.revision+1});
  const repeated=f.store.changeSkin(b.account,{mode:'custom',color:'#add8e6'});assert.deepEqual(repeated.appearance,{changed:false,price:0,gemUsed:false});assert.deepEqual(repeated.profile,{...custom,revision:custom.revision+2});
});
test('saved glass RGBA spacing is free for the same alpha, while opaque white remains a paid different color',t=>{
  const f=storeFixture(t),a=f.user('Glass'),b=f.user('Opaque');testGems(f.filename,a.account,[['12','炫彩石']]);
  testLegacySkin(f.filename,a.account,'rgba(255,255,255,.3)');const glass=f.store.getProfile(a.account);
  const same=f.store.changeSkin(a.account,{mode:'standard',color:'rgba(255, 255, 255, 0.3)'});assert.deepEqual(same.appearance,{changed:false,price:0,gemUsed:false});assert.deepEqual(same.profile,{...glass,revision:glass.revision+1});
  unchanged(f.store,a.account,()=>f.store.changeSkin(a.account,{mode:'standard',color:'rgba(255,255,255,.3)'}),'INVALID_SKIN'); // Whitelist remains unchanged.
  const white=f.store.changeSkin(a.account,{mode:'custom',color:'#FFFFFF'});assert.deepEqual(white.appearance,{changed:true,price:2000,gemUsed:true});assert.equal(white.profile.coins,1000);assert.equal(white.profile.inventory.gems.length,0);
  testLegacySkin(f.filename,b.account,'rgb(255, 255, 255)');const opaque=f.store.getProfile(b.account),equivalent=f.store.changeSkin(b.account,{mode:'custom',color:'#ffffff'});
  assert.deepEqual(equivalent.appearance,{changed:false,price:0,gemUsed:false});assert.deepEqual(equivalent.profile,{...opaque,revision:opaque.revision+1});
});
test('paid color, deducted wallet and consumed gem survive SQLite reopening',t=>{
  const f=storeFixture(t),a=f.user();testGems(f.filename,a.account,[['12','炫彩石']]);const result=f.store.changeSkin(a.account,{mode:'custom',color:'#654321'});f.store.close();
  const reopened=createStore({filename:f.filename});try{assert.deepEqual(reopened.getProfile(a.account),result.profile);assert.equal(reopened.getProfile(a.account).coins,1000);assert.equal(reopened.getProfile(a.account).inventory.gems.length,0);}finally{reopened.close();}
});
test('HTTP color route requires auth, same origin, JSON and exact fields; catalogue and paid profile stay authoritative',async t=>{
  const f=await httpFixture(t),a=await f.register(),body={mode:'standard',color:'#FFC2E2'},before=f.game.store.getProfile(a.account);
  assert.equal((await f.color(undefined,body)).status,401);
  for(const headers of [{Origin:'https://foreign.invalid'},{Origin:undefined},{'Sec-Fetch-Site':'cross-site'}])assert.equal((await f.color(a.cookie,body,{headers})).status,403);
  assert.equal((await f.color(a.cookie,body,{headers:{'Content-Type':'text/plain'}})).status,415);
  for(const extra of [{price:0},{gemUsed:false},{coins:99999},{account:'7654321'},{inventory:{gems:[['12','fake']]}}])assert.equal((await f.color(a.cookie,{...body,...extra})).status,400);
  for(const input of [{},[],null,'bad',{mode:'standard',color:'pink'},{mode:'custom',color:'url(fake)'}])assert.equal((await f.color(a.cookie,input)).status,400);
  const wrongMethod=await f.request('/api/appearance/color',{method:'PATCH',body,cookie:a.cookie});assert.equal(wrongMethod.status,405);assert.equal(wrongMethod.headers.get('allow'),'POST');
  assert.deepEqual(f.game.store.getProfile(a.account),before);
  assert.equal((await f.request('/api/profile',{method:'PATCH',body:{skin:'#FFC2E2'},cookie:a.cookie})).status,403);assert.deepEqual(f.game.store.getProfile(a.account),before);
  const catalog=(await f.request('/api/catalog')).body;assert.deepEqual(catalog.skinColors,SKIN_COLORS);assert.deepEqual(catalog.skinCosts,{standard:100,custom:2000,customGem:'12'});
  const paid=await f.color(a.cookie,body);assert.equal(paid.status,200);assert.deepEqual(paid.body.appearance,{changed:true,price:100,gemUsed:false});assert.equal(paid.body.profile.coins,2900);assert.equal(paid.body.profile.skin,'#FFC2E2');
  const actual=(await f.request('/api/session',{cookie:a.cookie})).body.profile;assert.deepEqual(actual,paid.body.profile);
});
test('real HTTP lightblue/custom #ADD8E6 transitions stay free in both directions and preserve the saved representation',async t=>{
  const f=await httpFixture(t),a=await f.register('NamedBlue'),b=await f.register('CustomBlue');testGems(f.filename,a.account,[['12','炫彩石']]);testGems(f.filename,b.account,[['12','炫彩石']]);
  const original=f.game.store.getProfile(a.account),same=await f.color(a.cookie,{mode:'custom',color:'#ADD8E6'});assert.equal(same.status,200);assert.deepEqual(same.body.appearance,{changed:false,price:0,gemUsed:false});assert.deepEqual(same.body.profile,{...original,revision:original.revision+1});
  assert.equal((await f.color(b.cookie,{mode:'standard',color:'#FFBF0C'})).status,200);const paid=await f.color(b.cookie,{mode:'custom',color:'#ADD8E6'});assert.equal(paid.status,200);assert.equal(paid.body.profile.coins,900);assert.equal(paid.body.profile.inventory.gems.length,0);
  const named=await f.color(b.cookie,{mode:'standard',color:'lightblue'});assert.equal(named.status,200);assert.deepEqual(named.body.appearance,{changed:false,price:0,gemUsed:false});assert.deepEqual(named.body.profile,{...paid.body.profile,revision:paid.body.profile.revision+1});
  const repeated=await f.color(b.cookie,{mode:'custom',color:'#add8e6'});assert.equal(repeated.status,200);assert.deepEqual(repeated.body.appearance,{changed:false,price:0,gemUsed:false});assert.deepEqual(repeated.body.profile,{...paid.body.profile,revision:paid.body.profile.revision+2});
  assert.deepEqual((await f.request('/api/session',{cookie:b.cookie})).body.profile,repeated.body.profile);
});
test('concurrent duplicate HTTP requests debit a standard/custom color once and consume one test gem',async t=>{
  const f=await httpFixture(t),a=await f.register();testGems(f.filename,a.account,[['12','炫彩石'],['2','花生石'],['12','炫彩石']]);
  const standard=await Promise.all(Array.from({length:8},()=>f.color(a.cookie,{mode:'standard',color:'#FFC2E2'})));
  assert.ok(standard.every(r=>r.status===200));assert.equal(standard.filter(r=>r.body.appearance.changed).length,1);assert.equal(f.game.store.getProfile(a.account).coins,2900);
  const custom=await Promise.all(Array.from({length:8},(_,i)=>f.color(a.cookie,{mode:'custom',color:i%2?'#12abcd':'#12ABCD'})));
  assert.ok(custom.every(r=>r.status===200));assert.equal(custom.filter(r=>r.body.appearance.changed).length,1);
  const p=f.game.store.getProfile(a.account);assert.equal(p.coins,900);assert.equal(p.skin,'#12ABCD');assert.deepEqual(p.inventory.gems,[['2','花生石'],['12','炫彩石']]);
});
function connection(origin,cookie){
  const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{headers:{Origin:origin,Cookie:cookie}}),packets=[],waiters=[];
  ws.on('message',data=>{const packet=JSON.parse(data);packets.push(packet);for(const w of [...waiters])if(w.predicate(packet)){waiters.splice(waiters.indexOf(w),1);clearTimeout(w.timer);w.resolve(packet);}});
  function wait(predicate,after=0){const found=packets.slice(after).find(predicate);if(found)return Promise.resolve(found);return new Promise((resolve,reject)=>{const w={predicate,resolve,timer:setTimeout(()=>{waiters.splice(waiters.indexOf(w),1);reject(Error('Appearance packet timed out'));},3000)};waiters.push(w);});}
  return {ws,packets,wait};
}
test('paid HTTP colors synchronize real WS clients and new presence without exposing wallet/inventory',async t=>{
  const f=await httpFixture(t),a=await f.register('ColorOwner'),b=await f.register('ColorPeer'),d=await f.register('ColorNew');testGems(f.filename,a.account,[['12','炫彩石']]);
  const owner=connection(f.origin,a.cookie),observer=connection(f.origin,b.cookie);let newcomer;t.after(()=>{owner.ws.terminate();observer.ws.terminate();newcomer?.ws.terminate();});
  async function joinRoom(c){await c.wait(p=>p.type==='ready');c.ws.send(JSON.stringify({type:'join',server:1,scene:'coffee2'}));return c.wait(p=>p.type==='presence');}
  await joinRoom(owner);await joinRoom(observer);owner.ws.send(JSON.stringify({type:'move',x:532,y:404,direction:3,moving:true}));await observer.wait(p=>p.type==='move'&&p.account===a.account);
  const keys=['account','name','skin','hat','outfit','spirit','movementSpeed','server','scene','owner','x','y','direction','moving','pose','serverTime'].sort();
  for(const [mode,color,expectedCoins]of [['standard','#FFC2E2',2900],['custom','#12abcd',900]]){
    const cursors=[owner.packets.length,observer.packets.length],result=await f.color(a.cookie,{mode,color});assert.equal(result.status,200);assert.equal(result.body.profile.coins,expectedCoins);
    const updates=await Promise.all([owner,observer].map((c,i)=>c.wait(p=>p.type==='profile'&&p.player.account===a.account,cursors[i])));
    for(const p of updates){assert.deepEqual(Object.keys(p.player).sort(),keys);assert.equal(p.player.pose,null);assert.equal(p.player.serverTime,p.serverTime);assert.ok(Number.isSafeInteger(p.serverTime)&&p.serverTime>0&&p.serverTime<=Date.now()+1000);assert.equal(p.player.skin,result.body.profile.skin);assert.equal(p.player.x,532);assert.equal(p.player.y,404);assert.equal(p.player.moving,true);}
  }
  newcomer=connection(f.origin,d.cookie);const presence=await joinRoom(newcomer),player=presence.players.find(p=>p.account===a.account);assert.equal(player.skin,'#12ABCD');assert.deepEqual(Object.keys(player).sort(),keys);assert.equal(player.coins,undefined);assert.equal(player.inventory,undefined);assert.equal(player.pose,null);assert.equal(player.serverTime,presence.serverTime);assert.ok(Number.isSafeInteger(player.serverTime)&&player.serverTime>0&&player.serverTime<=Date.now()+1000);
  const stored=f.game.store.getProfile(a.account);assert.equal(stored.coins,900);assert.equal(stored.inventory.gems.length,0);
});
