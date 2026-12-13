import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {hashPassword} from '../server/auth.mjs';
import {HOME_THEMES,HOME_THEME_RULES} from '../server/home-theme-catalog.mjs';
import {FURNITURE} from '../server/life-catalog.mjs';

const themeId='local-summer-starry',duration=30*24*60*60*1000;
let passwordHash;
async function fixture(t) {
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});
  const directory=mkdtempSync(join(root,'home-theme-')),filename=join(directory,'world.sqlite');
  let time=2000000000000,accountNo=2234566,store=createStore({filename,now:()=>time,accountNumber:()=>String(++accountNo)});
  const instances=[store],notifications=[];
  const api=createApi({store,now:()=>time,rateLimits:false,onProfile:profile=>notifications.push(profile)});
  const server=createServer((req,res)=>api(req,res).then(handled=>{if(!handled){res.writeHead(404);res.end();}}));
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin=`http://127.0.0.1:${server.address().port}`;
  passwordHash??=await hashPassword('theme-fixture-Test-12345');
  function user(name='家装盒子') {const profile=store.createUser({name,passwordHash}),session=store.createSession(profile.account);return {account:profile.account,cookie:`box_session=${session.token}`};}
  function inspect(fn) {const db=new DatabaseSync(filename);try{return fn(db);}finally{db.close();}}
  function patch(account,fn) {inspect(db=>{const row=db.prepare('SELECT profile FROM users WHERE account=?').get(account),profile=JSON.parse(row.profile);fn(profile);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),account);});}
  async function request(path,{method='GET',body,cookie,headers={}}={}) {
    const response=await fetch(origin+path,{method,headers:{...(method==='GET'?{}:{Origin:origin}),...(body===undefined?{}:{'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:response.status,body:await response.json()};
  }
  function reopen() {store.close();store=createStore({filename,now:()=>time,accountNumber:()=>String(++accountNo)});instances.push(store);return store;}
  t.after(async()=>{await new Promise(done=>server.close(done));for(const instance of instances)instance.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {get store(){return store;},filename,user,patch,inspect,request,reopen,notifications,now:()=>time,advance:ms=>time+=ms};
}
const buy=(x,a,extra={})=>x.store.homeAction(a.account,{action:'buyTheme',itemId:themeId,...extra});
const equip=(x,a,id,room='mushroom1')=>x.store.homeAction(a.account,{action:'equipTheme',instanceId:id,room});

test('recorded summer theme keeps an explicit local SKU and distinguishes recovered facts from local rules',async t=>{
  const x=await fixture(t),a=x.user(),reply=await x.request('/api/life/catalog',{cookie:a.cookie});
  assert.equal(reply.status,200);assert.equal(reply.body.furniture.length,FURNITURE.length);assert.equal(reply.body.furniture.find(item=>item.id==='14196').price,750);
  assert.deepEqual(HOME_THEMES.map(item=>item.id),[themeId]);assert.equal(HOME_THEMES[0].name,'夏日星空');
  assert.equal(HOME_THEMES[0].price,1200);assert.equal(HOME_THEMES[0].durationMs,duration);assert.equal(HOME_THEMES[0].currency,'coins');
  assert.equal(reply.body.themes[0].source.originalIdRecovered,false);assert.equal(reply.body.themes[0].source.priceRecovered,true);
  assert.equal(reply.body.rules.homeThemes.startsAt,'purchase');assert.equal(HOME_THEME_RULES.reconstructed,true);
  assert.equal(reply.body.themes.some(item=>item.id==='56004'),false);
});

test('a completed purchase debits only the real wallet, adds timed stock and leaves gems, bank, permanent furniture and progress unchanged',async t=>{
  const x=await fixture(t),a=x.user();x.patch(a.account,p=>{p.bankCoins=731;p.inventory.gems=[['fixture-gem','测试蛋晶',0,'Infinity']];p.progress={fixtureStep:7};});
  const before=x.store.getProfile(a.account),empty=x.store.getHome(a.account).home;
  assert.deepEqual(empty.themeInventory,[]);assert.ok(Object.values(empty.activeThemes).every(value=>value===null));
  const result=await x.request('/api/home/action',{method:'POST',cookie:a.cookie,body:{action:'buyTheme',itemId:themeId,requestId:'single-purchase-01'}});
  assert.equal(result.status,200);assert.equal(result.body.profile.coins,before.coins-1200);assert.equal(result.body.profile.revision,before.revision+1);
  assert.equal(result.body.profile.bankCoins,before.bankCoins);assert.deepEqual(result.body.profile.inventory,before.inventory);assert.deepEqual(result.body.profile.progress,before.progress);
  assert.equal(result.body.purchaseReceipt.cost,1200);assert.equal(result.body.home.themeInventory.length,1);
  const copy=result.body.home.themeInventory[0];assert.equal(copy.status,'owned');assert.equal(copy.themeId,themeId);assert.equal(copy.expiresAt-copy.purchasedAt,duration);assert.equal(copy.remainingMs,duration);assert.equal(copy.room,null);
  assert.ok(Object.values(result.body.home.activeThemes).every(value=>value===null));assert.equal(x.notifications.length,1);
});

test('equipment uses an owned instance and one copy cannot occupy two rooms; removing it preserves ownership',async t=>{
  const x=await fixture(t),a=x.user(),purchase=buy(x,a),id=purchase.home.themeInventory[0].id;
  let result=equip(x,a,id,'garden1');assert.equal(result.home.activeThemes.garden1.id,id);assert.equal(result.home.activeThemes.mushroom1,null);
  result=equip(x,a,id,'bear1');assert.equal(result.home.activeThemes.garden1,null);assert.equal(result.home.activeThemes.bear1.id,id);assert.equal(result.home.themeInventory[0].room,'bear1');
  const coins=result.profile.coins;
  result=x.store.homeAction(a.account,{action:'unequipTheme',room:'bear1'});assert.ok(Object.values(result.home.activeThemes).every(value=>value===null));assert.equal(result.home.themeInventory[0].status,'owned');assert.equal(result.profile.coins,coins);
  assert.throws(()=>equip(x,a,id,'station'),{code:'INVALID_HOME_ROOM'});
});

test('server time expires equipment exactly at 30 days and falls back without erasing permanent furniture or charging again',async t=>{
  const x=await fixture(t),a=x.user();x.store.homeAction(a.account,{action:'buy',itemId:'14021'});const placement=x.store.homeAction(a.account,{action:'place',itemId:'14021',x:420,y:400}).placement;
  const purchase=buy(x,a),id=purchase.home.themeInventory[0].id;equip(x,a,id);const before=x.store.getProfile(a.account);
  x.advance(duration-1);let result=x.store.getHome(a.account);assert.equal(result.home.activeThemes.mushroom1.remainingMs,1);assert.equal(result.home.themeInventory[0].status,'owned');
  x.advance(1);result=x.store.getHome(a.account);assert.equal(result.home.activeThemes.mushroom1,null);assert.equal(result.home.themeInventory[0].status,'expired');assert.equal(result.home.themeInventory[0].remainingMs,0);assert.equal(result.home.themeInventory[0].room,null);
  assert.deepEqual(result.home.placements,[placement]);assert.equal(result.home.inventory.find(item=>item.itemId==='14021').owned,1);assert.deepEqual(result.profile,before);
  assert.throws(()=>equip(x,a,id),{code:'HOME_THEME_EXPIRED'});assert.deepEqual(x.store.getProfile(a.account),before);
});

test('concurrent replay of a request charges once, and an expired receipt cannot renew an old copy for free',async t=>{
  const x=await fixture(t),a=x.user(),body={action:'buyTheme',itemId:themeId,requestId:'deduplicated-purchase-01'};
  const results=await Promise.all([1,2].map(()=>x.request('/api/home/action',{method:'POST',cookie:a.cookie,body})));
  assert.ok(results.every(result=>result.status===200));assert.equal(results.filter(result=>result.body.replayed).length,1);
  assert.equal(results[0].body.receiptId,results[1].body.receiptId);assert.equal(x.store.getProfile(a.account).coins,1800);assert.equal(x.store.getProfile(a.account).revision,1);assert.equal(x.store.getHome(a.account).home.themeInventory.length,1);
  assert.throws(()=>buy(x,a,{quantity:2,requestId:body.requestId}),{code:'HOME_THEME_REQUEST_CONFLICT'});
  x.advance(duration);const replay=buy(x,a,{requestId:body.requestId});assert.equal(replay.replayed,true);assert.equal(replay.home.themeInventory[0].status,'expired');assert.equal(replay.profile.coins,1800);
  const renewed=buy(x,a,{requestId:'new-independent-copy-01'});assert.equal(renewed.profile.coins,600);assert.equal(renewed.home.themeInventory.filter(copy=>copy.status==='owned').length,1);assert.equal(renewed.home.themeInventory.filter(copy=>copy.status==='expired').length,1);
});

test('separate purchases and requests are isolated by account, including same request identifiers and read-only visits',async t=>{
  const x=await fixture(t),a=x.user('屋主甲'),b=x.user('屋主乙');
  const first=buy(x,a,{requestId:'shared-account-key-01'}),id=first.home.themeInventory[0].id;
  assert.throws(()=>equip(x,b,id),{code:'HOME_THEME_NOT_OWNED'});assert.equal(x.store.getHome(b.account).home.themeInventory.length,0);
  const second=buy(x,b,{requestId:'shared-account-key-01'}),otherId=second.home.themeInventory[0].id;assert.notEqual(id,otherId);assert.notEqual(first.receiptId,second.receiptId);equip(x,b,otherId,'garden1');
  assert.equal((await x.request('/api/home?owner='+b.account,{cookie:a.cookie})).status,403);const friendship=x.store.requestFriend(a.account,b.account).request;x.store.respondFriend(b.account,friendship.id,'accept');
  const visited=await x.request('/api/home?owner='+b.account,{cookie:a.cookie});assert.equal(visited.status,200);assert.equal(visited.body.readOnly,true);assert.equal(visited.body.profile.account,a.account);assert.equal(visited.body.home.owner.account,b.account);assert.equal(visited.body.home.activeThemes.garden1.id,otherId);assert.equal(visited.body.home.themeInventory.some(copy=>copy.id===id),false);
  const forged=await x.request('/api/home/action',{method:'POST',cookie:a.cookie,body:{action:'equipTheme',instanceId:otherId,room:'garden1'}});assert.equal(forged.status,404);assert.equal(x.store.getHome(b.account).home.activeThemes.garden1.id,otherId);
});

test('malformed quantity, client price/expiry/status/wallet fields and unfunded purchases never create owned stock',async t=>{
  const x=await fixture(t),a=x.user(),before=x.store.getProfile(a.account);
  for(const extra of [{quantity:0},{quantity:-1},{quantity:1.5},{quantity:100},{price:0},{coins:99999},{expiresAt:x.now()+duration*100},{status:'owned'},{owner:'1234567'},{currency:'eggs'},{pending:false}]) {
    const reply=await x.request('/api/home/action',{method:'POST',cookie:a.cookie,body:{action:'buyTheme',itemId:themeId,...extra}});assert.equal(reply.status,400);
  }
  assert.throws(()=>buy(x,a,{quantity:3}),{code:'INSUFFICIENT_FUNDS'});assert.throws(()=>x.store.homeAction(a.account,{action:'buyTheme',itemId:'56004'}),{code:'HOME_THEME_NOT_FOUND'});
  assert.throws(()=>equip(x,a,'pending-copy'),{code:'HOME_THEME_NOT_OWNED'});assert.throws(()=>x.store.updateProfile(a.account,{themeInventory:[{status:'owned'}]}),{code:'FORBIDDEN_PROFILE_FIELD'});
  assert.deepEqual(x.store.getProfile(a.account),before);assert.deepEqual(x.store.getHome(a.account).home.themeInventory,[]);
});

test('theme actions retain existing authentication and origin protection',async t=>{
  const x=await fixture(t),a=x.user(),body={action:'buyTheme',itemId:themeId};
  assert.equal((await x.request('/api/home/action',{method:'POST',body})).status,401);
  assert.equal((await x.request('/api/home/action',{method:'POST',cookie:a.cookie,body,headers:{Origin:'https://foreign.invalid'}})).status,403);
  assert.equal(x.store.getProfile(a.account).coins,3000);assert.equal(x.store.getHome(a.account).home.themeInventory.length,0);assert.equal(x.notifications.length,0);
});

test('active copy capacity is checked transactionally and expired copies no longer occupy it',async t=>{
  const x=await fixture(t),a=x.user();x.patch(a.account,p=>{p.coins=1000000;});
  const result=buy(x,a,{quantity:HOME_THEME_RULES.maxOwned});assert.equal(result.home.themeInventory.length,32);assert.equal(new Set(result.home.themeInventory.map(copy=>copy.id)).size,32);
  const before=x.store.getProfile(a.account);assert.throws(()=>buy(x,a),{code:'HOME_THEME_CAPACITY'});assert.deepEqual(x.store.getProfile(a.account),before);
  assert.equal(x.inspect(db=>db.prepare('SELECT COUNT(*) AS n FROM home_theme_purchases').get().n),1);
  x.advance(duration);const next=buy(x,a);assert.equal(next.home.themeInventory.filter(copy=>copy.status==='owned').length,1);assert.equal(next.home.themeInventory.filter(copy=>copy.status==='expired').length,32);
});

test('profile write failure rolls back both the coin debit and every purchase/copy; failed equip restores prior selection',async t=>{
  const x=await fixture(t),a=x.user();x.patch(a.account,p=>{p.revision=Number.MAX_SAFE_INTEGER;});const before=x.store.getProfile(a.account);
  const failed=await x.request('/api/home/action',{method:'POST',cookie:a.cookie,body:{action:'buyTheme',itemId:themeId}});assert.equal(failed.status,409);assert.equal(failed.body.code,'REVISION_LIMIT');
  assert.deepEqual(x.store.getProfile(a.account),before);assert.equal(x.inspect(db=>db.prepare('SELECT COUNT(*) AS n FROM home_theme_purchases').get().n),0);assert.equal(x.store.getHome(a.account).home.themeInventory.length,0);assert.equal(x.notifications.length,0);
  x.patch(a.account,p=>{p.revision=0;});const purchase=buy(x,a),id=purchase.home.themeInventory[0].id;equip(x,a,id,'garden1');x.patch(a.account,p=>{p.revision=Number.MAX_SAFE_INTEGER;});
  assert.throws(()=>equip(x,a,id,'bear1'),{code:'REVISION_LIMIT'});const current=x.store.getHome(a.account);assert.equal(current.home.activeThemes.garden1.id,id);assert.equal(current.home.activeThemes.bear1,null);
});

test('restarting preserves expiry and equipment while additive migration leaves old users, homes, farm and custom progress byte-for-byte intact',async t=>{
  const x=await fixture(t),a=x.user();x.store.farmAction(a.account,{action:'buy',cropId:'22000002'});x.store.farmAction(a.account,{action:'sow',plot:0,cropId:'22000002'});x.store.homeAction(a.account,{action:'buy',itemId:'14021'});x.store.homeAction(a.account,{action:'place',itemId:'14021',x:430,y:420,room:'garden1'});x.patch(a.account,p=>{p.progress={completed:['old-farm'],customMarker:'keep'};});
  const before=x.inspect(db=>({profile:db.prepare('SELECT profile FROM users WHERE account=?').get(a.account).profile,home:db.prepare('SELECT data FROM homes WHERE account=?').get(a.account).data,farm:db.prepare('SELECT data FROM farms WHERE account=?').get(a.account).data}));
  x.inspect(db=>db.exec('DROP TABLE home_theme_equipment; DROP TABLE home_theme_inventory; DROP TABLE home_theme_purchases;'));
  x.reopen();const after=x.inspect(db=>({profile:db.prepare('SELECT profile FROM users WHERE account=?').get(a.account).profile,home:db.prepare('SELECT data FROM homes WHERE account=?').get(a.account).data,farm:db.prepare('SELECT data FROM farms WHERE account=?').get(a.account).data}));assert.deepEqual(after,before);assert.deepEqual(x.store.getHome(a.account).home.themeInventory,[]);
  const purchase=buy(x,a),copy=purchase.home.themeInventory[0];equip(x,a,copy.id,'garden1');x.advance(12345);x.reopen();let home=x.store.getHome(a.account).home;assert.equal(home.activeThemes.garden1.id,copy.id);assert.equal(home.themeInventory[0].expiresAt,copy.expiresAt);assert.equal(home.themeInventory[0].remainingMs,duration-12345);assert.equal(x.store.getProfile(a.account).progress.customMarker,'keep');
  x.advance(duration-12345);x.reopen();home=x.store.getHome(a.account).home;assert.equal(home.activeThemes.garden1,null);assert.equal(home.themeInventory[0].status,'expired');assert.equal(home.placements.length,1);assert.equal(x.store.getFarm(a.account).farm.seeds['22000002'],0);
});

test('timed themes stay outside permanent furniture gifting and do not weaken ordinary ownership transfer',async t=>{
  const x=await fixture(t),a=x.user('主题屋主'),b=x.user('收凳盒子'),purchase=buy(x,a);equip(x,a,purchase.home.themeInventory[0].id);
  assert.throws(()=>x.store.giftHome(a.account,{recipient:b.account,itemId:themeId}),{code:'FURNITURE_NOT_FOUND'});
  x.store.homeAction(a.account,{action:'buy',itemId:'14021'});x.store.giftHome(a.account,{recipient:b.account,itemId:'14021',message:'给你小凳'});
  assert.equal(x.store.getHome(a.account).home.themeInventory.length,1);assert.equal(x.store.getHome(b.account).home.themeInventory.length,0);assert.equal(x.store.getProfile(a.account).inventory.furniture.length,0);assert.equal(x.store.getHome(b.account).home.inventory.find(item=>item.itemId==='14021').owned,1);assert.equal(x.store.homeInbox(b.account).gifts[0].message,'给你小凳');
});
