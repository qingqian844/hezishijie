import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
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
import {citizenState} from '../server/mission-catalog.mjs';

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
  assert.deepEqual(HOME_THEMES.map(item=>item.id),[themeId,'local-spring','local-ocean','local-paradise',
    'local-rainbow','local-garden','local-magic','local-orchard','local-forest','local-ice','30010093','30010012']);assert.equal(HOME_THEMES[0].name,'夏日星空');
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

test('third episode: 720/960 coin renewals extend the same copy, only once per confirmed quote',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('访客');
  x.patch(a.account,p=>p.coins=20000);
  const home=body=>x.store.homeAction(a.account,body);
  for(const [id,price,renewPrice] of [['spring',1000,720],['ocean',900,720],['summer-starry',1200,960]]){
    const before=x.store.getProfile(a.account).coins;
    const itemId='local-'+id,order=home({action:'buyTheme',itemId,requestId:'purchase-'+id});
    assert.equal(order.profile.coins,before-price);
    const copy=order.home.themeInventory.find(c=>c.themeId===itemId);
    equip(x,a,copy.id);
    const req={action:'renewTheme',instanceId:copy.id,price:renewPrice,expiresAt:copy.expiresAt,requestId:'renewal-'+id};
    assert.throws(()=>x.store.homeAction(b.account,req),{code:'HOME_THEME_NOT_OWNED'});
    assert.throws(()=>home({...req,price:1}),{code:'HOME_THEME_QUOTE_CHANGED'});
    assert.throws(()=>home({...req,quantity:2}),{code:'UNKNOWN_FIELD'});
    assert.throws(()=>home({...req,requestId:'purchase-'+id}),{code:'HOME_THEME_REQUEST_CONFLICT'});
    const paid=home(req),again=home(req);
    assert.equal(paid.receiptId,again.receiptId);assert.equal(again.replayed,true);
    assert.equal(again.profile.coins,before-price-renewPrice);
    assert.equal(again.home.activeThemes.mushroom1.expiresAt,copy.expiresAt+duration);
    assert.throws(()=>home({...req,requestId:'different-key-'+id}),{code:'HOME_THEME_QUOTE_CHANGED'});
    x.advance(2*duration+1);
    const restored=home({...req,expiresAt:copy.expiresAt+duration,requestId:'expired-'+id});
    assert.equal(restored.home.activeThemes.mushroom1,null);
    assert.equal(restored.home.themeInventory.find(c=>c.id===copy.id).expiresAt,x.now()+duration);
    assert.equal(restored.profile.coins,before-price-2*renewPrice);
    assert.equal(equip(x,a,copy.id).home.activeThemes.mushroom1.id,copy.id);
  }
  x.reopen();
  assert.equal(x.store.getHome(a.account).home.themeInventory.length,3);
  assert.equal(x.inspect(db=>db.prepare('SELECT count(*) n FROM home_theme_renewals').get().n),6);
});

test('music wallpaper purchase: real 191 crystal ledger, no coin fallback, rollback and replay',async t=>{
  const x=await fixture(t),a=x.user(),account=a.account;
  const req={action:'buyTheme',itemId:'local-paradise',currency:'crystals',price:191,quantity:1,requestId:'1247b0c3-1432-40f8-be1e-873b35fdad0b'};
  const buy=body=>x.store.homeAction(account,body);
  assert.throws(()=>buy(req),{code:'BOX_CRYSTAL_INSUFFICIENT'});
  assert.throws(()=>buy({...req,price:1}),{code:'BOX_CRYSTAL_SHOP_PRICE_CHANGED'});
  assert.throws(()=>buy({...req,quantity:2}),{code:'INVALID_PREMIUM_THEME'});
  x.patch(account,p=>p.coins=201000);
  const exchange=x.store.exchangeBoxCrystals(account,{quantity:200,coinsPerCrystal:1000,requestId:'1fc84c7d-b91d-47ab-8f8f-c3183433d2d3'});
  assert.equal(exchange.boxCrystals.balance,200);
  x.inspect(db=>db.exec("CREATE TRIGGER fail_grant BEFORE INSERT ON home_theme_inventory BEGIN SELECT RAISE(ABORT,'fail grant'); END;"));
  assert.throws(()=>buy(req),/fail grant/);
  x.inspect(db=>db.exec('DROP TRIGGER fail_grant'));
  assert.equal(x.store.getBoxCrystals(account).boxCrystals.balance,200);
  assert.equal(x.store.getHome(account).home.themeInventory.length,0);
  const reply=await x.request('/api/home/action',{method:'POST',cookie:a.cookie,body:req});
  assert.equal(reply.status,200);
  assert.equal(reply.body.boxCrystals.balance,9);assert.equal(reply.body.profile.coins,1000);
  const copy=reply.body.home.themeInventory[0];
  assert.equal(copy.expiresAt,x.now()+duration);
  const used=equip(x,a,copy.id);
  assert.equal(used.home.activeThemes.mushroom1.sceneImage,'/legacy/UI/music-week/paradise.svg');
  assert.throws(()=>buy({action:'renewTheme',instanceId:copy.id,requestId:'premium01',price:1,expiresAt:copy.expiresAt}),{code:'HOME_THEME_RENEW_UNAVAILABLE'});
  x.reopen();
  const replay=buy(req);
  assert.equal(replay.replayed,true);assert.equal(replay.receiptId,reply.body.receiptId);assert.equal(replay.boxCrystals.balance,9);
  assert.equal(replay.home.themeInventory.length,1);
  assert.equal(x.inspect(db=>db.prepare('SELECT count(*) n FROM box_crystal_shop_receipts WHERE id=? AND crystals_spent=191').get(replay.receiptId).n),1);
});

test('an old coins-only schema upgrades with purchase IDs, equipped copies and foreign keys intact',async t=>{
  const x=await fixture(t),a=x.user(),order=buy(x,a,{requestId:'old-coin-order'}),copy=order.home.themeInventory[0];
  equip(x,a,copy.id,'garden1');
  x.inspect(db=>{
    const names=['home_theme_purchases','home_theme_inventory','home_theme_equipment'];
    const sql=names.map(n=>db.prepare('SELECT sql FROM sqlite_master WHERE name=?').get(n).sql);
    for(const table of names)db.exec('CREATE TEMP TABLE keep_'+table+' AS SELECT * FROM '+table);
    db.exec('DROP TABLE home_theme_renewals');
    for(const table of names.slice().reverse())db.exec('DROP TABLE '+table);
    names.forEach((table,i)=>{
      db.exec(sql[i].replace("currency IN ('coins','crystals')","currency='coins'"));
      db.exec('INSERT INTO '+table+' SELECT * FROM keep_'+table);
    });
    assert.match(db.prepare("SELECT sql FROM sqlite_master WHERE name='home_theme_purchases'").get().sql,/currency='coins'/);
  });
  x.reopen();
  const after=buy(x,a,{requestId:'old-coin-order'});
  assert.equal(after.receiptId,order.receiptId);assert.equal(after.profile.coins,1800);
  assert.equal(after.home.activeThemes.garden1.id,copy.id);
  assert.deepEqual(x.inspect(db=>db.prepare('PRAGMA foreign_key_check').all()),[]);
});

const order=(extras={})=>({action:'checkout',itemId:'14395',price:300,currency:'coins',quantity:2,requestId:randomUUID(),...extras});
function friends(store,sender,receiver) {
  store.respondFriend(receiver,store.requestFriend(sender,receiver).request.id,'accept');
}
function exchange(x,account) {
  x.patch(account,profile=>profile.coins=203000);
  x.store.exchangeBoxCrystals(account,{quantity:200,coinsPerCrystal:1000,requestId:randomUUID()});
}

test('video checkout: exact quote, concurrent receipts, two placements, durable replay',async t=>{
  const x=await fixture(t),a=x.user(),body=order();
  const post=()=>x.request('/api/home/action',{method:'POST',cookie:a.cookie,body});
  const responses=await Promise.all([post(),post()]);
  for(const r of responses) {
    assert.equal(r.status,200);
    assert.equal(r.body.purchaseReceipt.cost,600);
    assert.equal(r.body.profile.coins,2400);
    assert.equal(r.body.home.inventory.find(row=>row.itemId===body.itemId).available,2);
  }
  assert.equal(responses[0].body.receiptId,responses[1].body.receiptId);
  assert.equal(responses.filter(r=>r.body.replayed).length,1);
  for(const pos of [322,601])x.store.homeAction(a.account,{action:'place',itemId:body.itemId,x:pos,y:400});
  const result=x.reopen().homeAction(a.account,body);
  assert.equal(result.replayed,true);assert.equal(result.profile.coins,2400);
  assert.equal(result.home.placements.length,2);
  assert.equal(result.home.inventory.find(row=>row.itemId===body.itemId).available,0);
  assert.throws(()=>x.store.homeAction(a.account,{...body,quantity:3}),{code:'HOME_ORDER_CONFLICT'});
});

test('shop gift: no stock needed; sender keeps existing placement; friend sees exactly one inbox message and two items',async t=>{
  const x=await fixture(t),a=x.user('买礼物'),b=x.user('收礼物');
  const body=order({action:'checkoutGift',recipient:b.account,message:'  开张大吉！ '});
  const post=()=>x.request('/api/home/gift',{method:'POST',cookie:a.cookie,body});
  assert.equal((await post()).status,403);
  assert.throws(()=>x.store.giftHome(a.account,{...body,recipient:a.account}),{code:'GIFT_SELF'});
  assert.throws(()=>x.store.giftHome(a.account,{...body,message:'\u0001'}),{code:'INVALID_GIFT_MESSAGE'});
  friends(x.store,a.account,b.account);
  x.store.homeAction(a.account,{action:'buy',itemId:body.itemId});
  x.store.homeAction(a.account,{action:'place',itemId:body.itemId,x:300,y:350});
  const replies=await Promise.all([post(),post()]);
  for(const r of replies){
    assert.equal(r.status,200);assert.equal(r.body.recipientProfile,undefined);assert.equal(r.body.gift.message,'开张大吉！');
    assert.equal(r.body.profile.coins,2100);assert.equal(r.body.home.placements.length,1);
    assert.equal(r.body.profile.inventory.furniture.length,1);
    assert.equal(r.body.gift.quantity,2);assert.equal(r.body.gift.recipient.account,b.account);
  }
  assert.equal(x.notifications.filter(e=>e.account===b.account).length,1);
  assert.equal(x.store.homeInbox(b.account).gifts.length,1);assert.equal(x.store.getProfile(b.account).coins,3000);
  assert.equal(x.store.getProfile(b.account).inventory.furniture.length,2);
  assert.throws(()=>x.store.giftHome(a.account,{...body,message:'一份新的订单'}),{code:'HOME_ORDER_CONFLICT'});
  assert.throws(()=>x.store.homeAction(a.account,order({requestId:body.requestId})),{code:'HOME_ORDER_CONFLICT'});
  x.store.blockFriend(b.account,a.account);
  assert.throws(()=>x.store.giftHome(a.account,{...body,requestId:randomUUID()}),{code:'VISIT_FORBIDDEN'});
});

test('crystal checkout: currency cannot downgrade through legacy buy; gift debits only purchaser; replay shows current wallet',async t=>{
  const x=await fixture(t),a=x.user('大风车'),b=x.user('小星星');
  friends(x.store,a.account,b.account);
  const body=order({action:'checkoutGift',itemId:'14398',currency:'crystals',price:79,recipient:b.account,quantity:1});
  for(const item of FURNITURE.filter(item=>item.currency==='crystals')){
    assert.throws(()=>x.store.homeAction(a.account,{action:'buy',itemId:item.id}),{code:'HOME_CHECKOUT_REQUIRED'});
    assert.throws(()=>x.store.homeAction(a.account,order({itemId:item.id,price:item.price,quantity:1})),{code:'HOME_PRICE_CHANGED'});
  }
  assert.throws(()=>x.store.giftHome(a.account,body),{code:'BOX_CRYSTAL_INSUFFICIENT'});
  exchange(x,a.account);
  assert.throws(()=>x.store.giftHome(a.account,{...body,quantity:2}),{code:'INVALID_PREMIUM_FURNITURE'});
  assert.throws(()=>x.store.giftHome(a.account,{...body,price:1}),{code:'HOME_PRICE_CHANGED'});
  const gift=x.store.giftHome(a.account,body);
  assert.equal(gift.boxCrystals.balance,121);assert.equal(gift.profile.coins,3000);assert.equal(gift.profile.inventory.furniture.length,0);
  const own=x.store.homeAction(a.account,order({itemId:'14382',quantity:1,currency:'crystals',price:79}));
  assert.equal(own.boxCrystals.balance,42);assert.equal(own.profile.inventory.furniture[0][0],'14382');
  const replay=x.reopen().giftHome(a.account,body);
  assert.equal(replay.replayed,true);assert.equal(replay.boxCrystals.balance,42);assert.equal(replay.receiptId,gift.receiptId);
  assert.equal(x.store.getProfile(b.account).inventory.furniture.length,1);assert.equal(x.store.homeInbox(b.account).gifts.length,1);
  assert.equal(x.store.getBoxCrystals(b.account).boxCrystals.balance,0);
});

test('checkout fails closed on unavailable rows, malformed quotes, full inventory and failed commit',async t=>{
  const x=await fixture(t),a=x.user('账本'),b=x.user('容量');
  const data=x.store.lifeCatalog();
  assert.deepEqual(data.showroomPreviews.map(row=>row.id),['14353','14307','14309']);
  assert.equal(data.rules.homeCheckout,true);assert.equal(new Set(FURNITURE.map(row=>row.id)).size,FURNITURE.length);
  for(const row of data.showroomPreviews)assert.throws(()=>x.store.homeAction(a.account,order({itemId:row.id,price:row.price})),{code:'FURNITURE_NOT_FOUND'});
  for(const bad of [{requestId:'bad'},{quantity:0},{quantity:100},{quantity:'2'},{quantity:1.5},{recipient:b.account},{price:0},{currency:'free'}])
    assert.throws(()=>x.store.homeAction(a.account,order(bad)),{status:400});
  assert.throws(()=>x.store.homeAction(a.account,order({quantity:11})),{code:'INSUFFICIENT_FUNDS'});
  friends(x.store,a.account,b.account);exchange(x,a.account);
  const body=order({action:'checkoutGift',itemId:'local-vacuum',currency:'crystals',price:159,recipient:b.account,quantity:1});
  x.patch(b.account,profile=>profile.inventory.furniture=Array(200).fill(['14369','蜡烛地灯',0,'Infinity']));
  assert.throws(()=>x.store.giftHome(a.account,body),{code:'RECIPIENT_CAPACITY'});
  x.patch(b.account,profile=>profile.inventory.furniture=[]);
  x.inspect(db=>db.exec("CREATE TRIGGER reject_home_order BEFORE INSERT ON home_furniture_orders BEGIN SELECT RAISE(ABORT,'simulation'); END;"));
  assert.throws(()=>x.store.giftHome(a.account,body),/simulation/);
  assert.equal(x.store.getBoxCrystals(a.account).boxCrystals.balance,200);assert.equal(x.store.getProfile(a.account).coins,3000);
  assert.equal(x.store.getProfile(b.account).inventory.furniture.length,0);assert.equal(x.store.homeInbox(b.account).gifts.length,0);
  x.inspect(db=>db.exec('DROP TRIGGER reject_home_order'));
  assert.equal(x.store.giftHome(a.account,body).boxCrystals.balance,41);
});

test('第三集：换上新墙面只给一次绿叶，另购、换屋、恢复原墙和续期都不重发',async t=>{
  const x=await fixture(t),a=x.user('蓝色小屋');
  x.patch(a.account,p=>{p.coins=6000;p.scene='mushroom1';p.visitOwner=a.account;p.yardExperience=0;p.citizen=citizenState({redFlowers:5,honor:8});});
  const order=buy(x,a,{quantity:2}),[first,spare]=order.home.themeInventory;
  const body={action:'equipTheme',room:'mushroom1',instanceId:first.id};
  const send=()=>x.request('/api/home/action',{method:'POST',cookie:a.cookie,body});
  const results=await Promise.all([send(),send()]);
  assert.ok(results.every(r=>r.status===200));
  assert.deepEqual(results.map(r=>r.body.homeReward).filter(Boolean),[{leaf:150}]);
  const after=x.store.getProfile(a.account);
  assert.equal(after.yardExperience,150);assert.equal(after.coins,order.profile.coins);
  assert.deepEqual(after.citizen,order.profile.citizen);
  assert.equal(x.inspect(db=>db.prepare('SELECT count(*) n FROM home_level_events WHERE account=? AND level=2').get(a.account).n),1);
  assert.equal(equip(x,a,first.id,'garden1').homeReward,undefined);
  const off=x.store.homeAction(a.account,{action:'unequipTheme',room:'garden1'});
  assert.equal(off.homeReward,undefined);
  x.reopen();
  assert.equal(equip(x,a,spare.id).homeReward,undefined);
  x.advance(duration+1);
  assert.throws(()=>equip(x,a,first.id),{code:'HOME_THEME_EXPIRED'});
  const renewal=x.store.homeAction(a.account,{action:'renewTheme',instanceId:first.id,price:960,expiresAt:first.expiresAt,requestId:randomUUID()});
  assert.equal(renewal.homeReward,undefined);
  assert.equal(equip(x,a,first.id).homeReward,undefined);
  const other=buy(x,a,{itemId:'local-ocean'}).home.themeInventory[0];
  assert.deepEqual(equip(x,a,other.id).homeReward,{leaf:150});
  assert.equal(x.store.getProfile(a.account).yardExperience,300);
});

test('墙面绿叶：历史佩戴不补发、访客不领奖、写入失败不留下回执或虚假升级',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('客人');
  const first=buy(x,a).home.themeInventory[0],second=buy(x,b).home.themeInventory[0];
  const own=account=>x.patch(account,p=>{p.scene='mushroom1';p.visitOwner=account;p.yardExperience=0;});
  x.patch(a.account,p=>{p.scene='mushroom1';p.visitOwner=b.account;});
  assert.equal(equip(x,a,first.id).homeReward,undefined);
  x.inspect(db=>db.exec('DROP TABLE IF EXISTS home_theme_first_use'));
  x.reopen();
  own(a.account);own(b.account);
  x.store.homeAction(a.account,{action:'unequipTheme',room:'mushroom1'});
  assert.equal(equip(x,a,first.id).homeReward,undefined);
  assert.equal(x.store.getProfile(a.account).yardExperience,0);
  x.patch(b.account,p=>{p.revision=Number.MAX_SAFE_INTEGER;});
  assert.throws(()=>equip(x,b,second.id),{code:'REVISION_LIMIT'});
  assert.equal(x.store.getHome(b.account).home.activeThemes.mushroom1,null);
  assert.equal(x.inspect(db=>db.prepare('SELECT count(*) n FROM home_level_events WHERE account=?').get(b.account).n),0);
  x.patch(b.account,p=>{p.revision=5;});
  const result=equip(x,b,second.id);
  assert.deepEqual(result.homeReward,{leaf:150});assert.equal(result.profile.yardExperience,150);
});

test('森林系列 · 墙面单买，三件家具核价后分开入库。收据重开，转向收回，过期的墙不带走家具',async t=>{
  const x=await fixture(t),{account,cookie}=x.user('林间课堂'),room='mushroom1';
  const ids=['hippo','dragonfly','desk'].map(name=>'local-forest-'+name),prices=[180,65,280];
  const {fleaItemDescriptor}=await import('../server/flea-catalog.mjs');
  const {furniture,themes,rules}=x.store.lifeCatalog(),rows=ids.map(id=>furniture.find(row=>row.id===id));
  assert.deepEqual(rows.map(row=>row.name),['河马饮水机','红蜻蜓','蘑菇课桌凳']);
  assert.equal(rules.homeWallY[ids[1]],98);
  assert.ok(rows.every(row=>row.currency==='coins'&&row.source.priceRecovered===false&&
    row.source.originalIdRecovered===false&&row.image==='/legacy/life/showroom/'+row.id.slice(6)+'.svg'));
  const send=body=>x.store.homeAction(account,body),post=body=>x.request('/api/home/action',{method:'POST',cookie,body});
  const cart=ids.map((itemId,i)=>order({itemId,price:prices[i],quantity:1}));
  for(const entry of cart){
    assert.throws(()=>send({...entry,price:entry.price-1}),{code:'HOME_PRICE_CHANGED'});
    assert.throws(()=>send({...entry,currency:'crystals'}),{code:'HOME_PRICE_CHANGED'});
    const replies=await Promise.all([post(entry),post(entry)]);
    assert.deepEqual(replies.map(r=>r.status),[200,200]);
    assert.deepEqual(replies.map(r=>r.body.replayed).sort(),[false,true]);
    assert.deepEqual(replies[0].body.purchaseReceipt,replies[1].body.purchaseReceipt);
  }
  const p=x.store.getProfile(account);
  assert.equal(p.coins,2475);assert.deepEqual(p.inventory.furniture.map(row=>row[0]),ids);
  for(const row of p.inventory.furniture)assert.equal(fleaItemDescriptor('furniture',row),null);
  assert.equal(x.store.getHome(account).home.themeInventory.length,0);
  const place=(i,y)=>send({action:'place',itemId:ids[i],room,x:238+i*190,y,rotation:0});
  assert.throws(()=>place(0,179),{code:'INVALID_HOME_POSITION'});
  assert.throws(()=>place(1,97),{code:'INVALID_HOME_POSITION'});
  assert.throws(()=>place(2,179),{code:'INVALID_HOME_POSITION'});
  place(0,420);place(1,98);place(2,480);
  const wall=themes.find(row=>row.id==='local-forest');
  assert.deepEqual([wall.name,wall.price,wall.durationDays,wall.currency],['森林教室',239,30,'crystals']);
  const quote={action:'buyTheme',itemId:wall.id,price:239,currency:'crystals',quantity:1,requestId:randomUUID()};
  assert.throws(()=>send(quote),{code:'BOX_CRYSTAL_INSUFFICIENT'});
  x.patch(account,p=>p.coins+=239000);
  x.store.exchangeBoxCrystals(account,{quantity:239,coinsPerCrystal:1000,requestId:randomUUID()});
  const copy=send(quote).home.themeInventory[0];
  assert.equal(send({action:'equipTheme',room,instanceId:copy.id}).home.activeThemes[room].id,copy.id);
  x.advance(duration);x.reopen();
  const saved=x.store.getHome(account).home;
  assert.equal(saved.activeThemes[room],null);assert.equal(saved.themeInventory[0].status,'expired');
  assert.deepEqual(saved.placements.map(r=>r.itemId).sort(),[...ids].sort());
  const fly=saved.placements.find(r=>r.itemId===ids[1]);
  assert.equal(fly.y,98);
  const moved=send({action:'move',placementId:fly.id,x:722,y:139,rotation:180});
  assert.equal(moved.home.placements.find(r=>r.id===fly.id).rotation,180);
  send({action:'store',placementId:fly.id});
  const again=send(cart[1]);assert.equal(again.replayed,true);assert.equal(again.profile.coins,2475);
  assert.equal(again.profile.inventory.furniture.length,3);
  assert.equal(again.home.inventory.find(r=>r.itemId===fly.itemId).available,1);
  assert.equal(x.store.getBoxCrystals(account).boxCrystals.balance,0);
});

test('森林系列 · 家居店送礼只扣买家，收礼人能摆到自己家里',async t=>{
  const x=await fixture(t),a=x.user('青蕨'),b=x.user('雨滴'),itemId='local-forest-desk';
  friends(x.store,a.account,b.account);
  const gift=order({action:'checkoutGift',recipient:b.account,itemId,price:280,quantity:1,message:'开学快乐'});
  for(let i=0;i<2;i++)assert.equal(x.store.giftHome(a.account,gift).profile.coins,2720);
  assert.equal(x.store.getProfile(a.account).inventory.furniture.length,0);
  assert.equal(x.store.homeInbox(b.account).gifts.length,1);
  const z=x.store.homeAction(b.account,{action:'place',room:'bear1',itemId,x:341,y:412});
  assert.equal(z.profile.coins,3000);assert.equal(z.home.placements.length,1);
  assert.equal(z.home.placements[0].itemId,itemId);
});

test('春日背景 · 交接表三款身份和本机标价分开，春意浓浓的原存档沿用旧键',async t=>{
  const x=await fixture(t),a=x.user();
  const reply=await x.request('/api/life/catalog',{cookie:a.cookie});
  assert.equal(reply.status,200);
  const themes=reply.body.themes.filter(w=>['30010093','30010012','local-spring'].includes(w.id));
  assert.deepEqual(themes.map(w=>[w.id,w.source.itemId,w.name,w.source.priceRecovered,w.source.durationRecovered]),[
    ['local-spring','30010023','春意浓浓',true,true],['30010093','30010093','活力森林',false,false],
    ['30010012','30010012','欢乐草莓园',false,false]
  ]);
  const {readFileSync}=await import('node:fs');
  for(const w of themes){
    assert.equal(w.price,1000);assert.equal(w.currency,'coins');assert.equal(w.durationMs,duration);
    assert.equal(w.sceneImage,w.image);assert.ok(w.source.artReconstructed);
    const svg=readFileSync('public'+w.sceneImage,'utf8');
    assert.match(svg,/viewBox="0 0 1024 645"/);assert.equal(svg.match(/href="#passage"/g).length,2);
    assert.doesNotMatch(svg,/<script|<foreignObject|href=["'](?!#)/i);
    assert.ok(!reply.body.furniture.some(row=>row.id===w.id));
  }
  assert.throws(()=>buy(x,a,{itemId:'30010023'}),{code:'HOME_THEME_NOT_FOUND'});
  assert.equal(x.store.getHome(a.account).home.themeInventory.length,0);
});

test('春日背景 · 同单一次扣费，单独换两间，访客不能带走，重开和到期保留家具',async t=>{
  const x=await fixture(t),a=x.user('甜橙'),b=x.user('雪松'),read=()=>x.store.getHome(a.account).home;
  x.store.savePosition(a.account,{scene:'mushroom1',visitOwner:a.account,server:1});
  x.store.homeAction(a.account,{action:'buy',itemId:'14021'});
  const placed=x.store.homeAction(a.account,{action:'place',itemId:'14021',x:440,y:428}).placement;
  const before=x.store.getProfile(a.account),key=randomUUID();
  const order={itemId:'30010093',requestId:key};
  assert.throws(()=>buy(x,a,{...order,price:1}));assert.throws(()=>buy(x,a,{...order,currency:'crystals'}));
  const forest=buy(x,a,order);
  assert.equal(forest.purchaseReceipt.cost,1000);assert.equal(forest.profile.coins,before.coins-1000);
  assert.equal(buy(x,a,order).replayed,true);
  assert.throws(()=>buy(x,a,{itemId:'30010012',requestId:key}),{code:'HOME_THEME_REQUEST_CONFLICT'});
  const grove=forest.home.themeInventory[0];
  assert.throws(()=>equip(x,b,grove.id),{code:'HOME_THEME_NOT_OWNED'});
  assert.deepEqual(equip(x,a,grove.id).homeReward,{leaf:150});assert.ok(!equip(x,a,grove.id).homeReward);
  x.advance(1000);
  const berry=buy(x,a,{itemId:'30010012',requestId:randomUUID()});
  const copy=berry.home.themeInventory.find(w=>w.themeId==='30010012');
  x.store.savePosition(a.account,{scene:'garden1',visitOwner:a.account,server:20});
  assert.deepEqual(equip(x,a,copy.id,'garden1').homeReward,{leaf:150});
  assert.throws(()=>buy(x,a,{itemId:'30010012'}),{code:'INSUFFICIENT_FUNDS'});
  x.reopen();const active=read().activeThemes;
  assert.equal(active.mushroom1.sceneImage,'/legacy/life/spring/grove.svg');
  assert.equal(active.garden1.sceneImage,'/legacy/life/spring/berry.svg');
  assert.equal(x.store.getProfile(a.account).coins,before.coins-2000);
  assert.equal(x.store.getProfile(a.account).yardExperience,(before.yardExperience||0)+300);
  x.advance(duration-1000);assert.equal(read().activeThemes.mushroom1,null);assert.equal(read().activeThemes.garden1.remainingMs,1000);
  x.advance(1000);assert.equal(read().activeThemes.garden1,null);
  assert.equal(buy(x,a,order).replayed,true);assert.ok(read().themeInventory.every(w=>w.status==='expired'));
  assert.deepEqual(read().placements,[placed]);assert.equal(x.store.getProfile(a.account).coins,before.coins-2000);
});
