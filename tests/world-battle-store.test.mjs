import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,basename} from 'node:path';
import {createWorldBattleStore} from '../server/world-battle-store.mjs';
import {WORLD_BATTLE_RULES as R} from '../server/world-battle-catalog.mjs';

function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'box-world-battles-')),filename=join(dir,'world.sqlite'),presence=new Map(),connections=[];let time=2000000000000,failPersist=false;
 function open(){const db=new DatabaseSync(filename,{timeout:5000});connections.push(db);db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS users(account TEXT PRIMARY KEY,profile TEXT NOT NULL CHECK(json_valid(profile))) STRICT;');const one=(s,...a)=>db.prepare(s).get(...a),run=(s,...a)=>db.prepare(s).run(...a),requireProfile=a=>{const r=one('SELECT profile FROM users WHERE account=?',a);if(!r)throw new Error('missing account');return JSON.parse(r.profile);},persist=p=>{if(failPersist)throw new Error('test persist failure');p.revision++;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);};return {db,one,run,requireProfile,store:createWorldBattleStore({db,one,run,requireProfile,persist,getPresence:a=>presence.get(a),now:()=>time,transaction:fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}}})};}
 let x=open();function user(account,scene='stonehenge',server=1){const p={account,name:'盒子'+account,server,scene,x:512,y:400,coins:3000,bankCoins:0,revision:0,inventory:{caps:[],items:[],gems:[],furniture:[],transports:[],spirits:[],photos:[]},outfit:{hat:'default'}};x.run('INSERT INTO users VALUES(?,?)',account,JSON.stringify(p));presence.set(account,{online:true,authenticated:true,server,scene});return account;}
 const move=(a,scene,server=1)=>{const p=x.requireProfile(a);p.scene=scene;p.server=server;x.run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),a);presence.set(a,{online:true,authenticated:true,server,scene});};
 t.after(()=>{for(const db of connections)if(db.isOpen)db.close();const target=resolve(dir);assert.equal(dirname(target),resolve(tmpdir()));assert.ok(basename(target).startsWith('box-world-battles-'));rmSync(target,{recursive:true,force:true});});
 return {get store(){return x.store;},get db(){return x.db;},get one(){return x.one;},p:a=>x.requireProfile(a),user,move,presence,advance:ms=>time+=ms,action:(a,b)=>x.store.worldBattleAction(a,{requestId:randomUUID(),...b}),id:randomUUID,open:()=>open(),reopen:()=>{x=open();},failPersist:v=>failPersist=v,now:()=>time};
}
const denied=(fn,code)=>assert.throws(fn,{code:'WORLD_BATTLE_'+code});
function fighter(x,a,scene='ditch'){x.action(a,{action:'camp-choose',camp:'konglong'});x.move(a,scene);x.action(a,{action:'boss-supply',weapon:'fireball'});x.action(a,{action:'boss-supply',weapon:'icebomb'});}
function startSl(x,a='1000001',b='1000002'){x.user(a,'boomzone');x.user(b,'boomzone');x.action(a,{action:'saolei-join',suit:'purple'});return x.action(b,{action:'saolei-join',suit:'red'}).worldBattles.saolei;}

test('camp is server owned, exclusive, scene gated, durable and nonce idempotent',t=>{
 const x=fixture(t),a=x.user('1000001'),body={action:'camp-choose',camp:'konglong',requestId:x.id()};const r=x.store.worldBattleAction(a,body);assert.equal(r.profile.outfit.hat,'konglong');assert.equal(r.profile.inventory.caps.length,1);assert.equal(r.worldBattles.camp.nextAt,x.now()+R.campCooldownMs);
 assert.equal(x.open().store.worldBattleAction(a,body).replayed,true);assert.equal(x.p(a).revision,1);denied(()=>x.store.worldBattleAction(a,{...body,camp:'tuzhu'}),'REQUEST_CONFLICT');denied(()=>x.action(a,{action:'camp-choose',camp:'tuzhu'}),'CAMP_COOLDOWN');
 x.advance(R.campCooldownMs);x.action(a,{action:'camp-choose',camp:'tuzhu'});assert.deepEqual(x.p(a).inventory.caps.map(r=>r[0]),['tuzhu']);x.move(a,'ditch');denied(()=>x.action(a,{action:'camp-choose',camp:'konglong'}),'SCOPE');assert.equal(x.store.worldBattleAction(a,body).replayed,true);assert.equal(x.p(a).outfit.hat,'tuzhu');
});
test('client declared victory, wallet, damage, identity, scope and hidden timer are rejected',t=>{
 const x=fixture(t),a=x.user('1000001');for(const extra of [{coins:999},{reward:999},{hp:1},{account:'1000002'},{scene:'ditch'},{server:2},{winner:a},{fuseAt:0}])denied(()=>x.action(a,{action:'camp-choose',camp:'konglong',...extra}),'FIELDS');assert.equal(x.p(a).coins,3000);
});
test('boss warning, server phase, ammo, cooldown, shared HP, KO and bounded reward',t=>{
 const x=fixture(t),a=x.user('1000001'),b=x.user('1000002');fighter(x,a);fighter(x,b);const started=x.action(a,{action:'boss-start'}).worldBattles.boss,id=started.id;
 denied(()=>x.action(a,{action:'boss-hit',bossId:id,weapon:'fireball'}),'BOSS_NOT_LIVE');x.advance(R.boss.warnMs);x.store.sweepWorldBattles();assert.equal(x.store.getWorldBattles(b).worldBattles.boss.hp,180);
 const hit={action:'boss-hit',bossId:id,weapon:'fireball',requestId:x.id()},before=x.p(a);x.store.worldBattleAction(a,hit);assert.equal(x.store.getWorldBattles(b).worldBattles.boss.hp,165);assert.equal(x.store.worldBattleAction(a,hit).replayed,true);assert.equal(x.p(a).inventory.items.find(r=>r[1]==='fireball')[3],9);denied(()=>x.action(a,{action:'boss-hit',bossId:id,weapon:'fireball'}),'HAND');
 let done;for(let i=1;i<12;i++){x.advance(R.boss.hitMs);const actor=i%2?a:b,boss=x.store.getWorldBattles(actor).worldBattles.boss;done=x.action(actor,{action:'boss-hit',bossId:id,weapon:boss.phase==='fire'?'icebomb':'fireball'});}
 assert.equal(done.worldBattles.boss.state,'defeated');assert.equal(done.worldBattles.boss.hp,0);assert.equal(x.p(a).coins,2995);assert.equal(x.p(b).coins,2995);assert.equal(x.one('SELECT COUNT(*) AS n FROM world_battle_awards').n,2);denied(()=>x.action(a,{action:'boss-hit',bossId:id,weapon:'fireball'}),'BOSS_NOT_LIVE');x.reopen();x.store.sweepWorldBattles();assert.equal(x.p(a).coins,2995);assert.equal(x.p(a).bankCoins,before.bankCoins);
});
test('wrong phase, missing cap, offline, forged target and cross station cannot consume ammo',t=>{
 const x=fixture(t),a=x.user('1000001');fighter(x,a);const id=x.action(a,{action:'boss-start'}).worldBattles.boss.id;x.advance(R.boss.warnMs+R.boss.phaseMs);x.store.sweepWorldBattles();const p=x.p(a);denied(()=>x.action(a,{action:'boss-hit',bossId:id,weapon:'icebomb'}),'ELEMENT');assert.deepEqual(x.p(a),p);x.presence.set(a,{online:false});denied(()=>x.action(a,{action:'boss-hit',bossId:id,weapon:'fireball'}),'SCOPE');x.move(a,'ditch',2);denied(()=>x.action(a,{action:'boss-hit',bossId:id,weapon:'fireball'}),'BOSS_NOT_LIVE');
});
test('purchase rollback and duplicate nonce cannot double debit wallet or add ammunition',t=>{
 const x=fixture(t),a=x.user('1000001');x.action(a,{action:'camp-choose',camp:'konglong'});x.move(a,'ditch');const body={action:'boss-supply',weapon:'fireball',requestId:x.id()},before=x.p(a);x.failPersist(true);assert.throws(()=>x.store.worldBattleAction(a,body),/persist failure/);x.failPersist(false);assert.deepEqual(x.p(a),before);assert.equal(x.one('SELECT COUNT(*) AS n FROM world_battle_requests WHERE request_id=?',body.requestId).n,0);x.store.worldBattleAction(a,body);x.open().store.worldBattleAction(a,body);assert.equal(x.p(a).coins,2990);assert.equal(x.p(a).inventory.items[0][3],10);assert.equal(x.one('SELECT packs FROM world_battle_supply WHERE account=?',a).packs,1);
});
test('two real opposing players start saolei, holder rights and hidden fuse survive restart',t=>{
 const x=fixture(t),s=startSl(x);assert.equal(s.phase,'active');const raw=JSON.stringify(s);for(const key of ['fuseAt','restAt','startedAt'])assert.equal(raw.includes(key),false);const holder=s.holder,other=s.members.find(m=>m.account!==holder).account;
 x.advance(R.saolei.passMs);denied(()=>x.action(other,{action:'saolei-pass',roundId:s.id,target:holder}),'HOLDER');denied(()=>x.action(holder,{action:'saolei-pass',roundId:s.id,target:'9999999'}),'TARGET');const body={action:'saolei-pass',roundId:s.id,target:other,requestId:x.id()};assert.equal(x.store.worldBattleAction(holder,body).worldBattles.saolei.holder,other);x.reopen();assert.equal(x.store.worldBattleAction(holder,body).replayed,true);assert.equal(x.store.getWorldBattles(other).worldBattles.saolei.holder,other);
});
test('natural explosion moves victim, removes suit, drops one fruit and awards survivor once',t=>{
 const x=fixture(t),s=startSl(x),victim=s.holder,survivor=s.members.find(m=>m.account!==victim).account;const before=x.p(survivor);x.advance(14000);x.store.sweepWorldBattles();const done=x.store.getWorldBattles(survivor).worldBattles.saolei;
 assert.equal(done.phase,'rest');assert.equal(x.p(victim).scene,'volcano');assert.equal(done.members.length,1);assert.equal(done.drops.length,1);assert.equal(x.p(survivor).coins,before.coins+R.saolei.rewardCoins);assert.equal(x.one('SELECT COUNT(*) AS n FROM world_battle_awards').n,1);
 const pick={action:'saolei-pick',dropId:done.drops[0].id,requestId:x.id()};x.action(survivor,pick);const after=x.p(survivor);x.reopen();assert.equal(x.store.worldBattleAction(survivor,pick).replayed,true);assert.deepEqual(x.p(survivor),after);x.store.sweepWorldBattles();assert.equal(x.one('SELECT COUNT(*) AS n FROM world_battle_awards').n,1);assert.equal(x.store.getWorldBattles(survivor).worldBattles.saolei.drops.length,0);
});
test('offmap, logout and station switch abort without giving opponents free coins',t=>{
 for(const why of ['offmap','logout','station']){const x=fixture(t),s=startSl(x),a=s.holder,b=s.members.find(m=>m.account!==a).account;if(why==='logout')x.presence.delete(a);else x.move(a,why==='station'?'boomzone':'coffee2',why==='station'?2:1);x.store.worldBattlePresenceChanged(a);assert.equal(x.store.getWorldBattles(b).worldBattles.saolei.phase,'rest');assert.equal(x.p(a).coins,3000);assert.equal(x.p(b).coins,3000);assert.equal(x.one('SELECT COUNT(*) AS n FROM world_battle_awards').n,0);}
});
test('a same-team crowd and fake/offline accounts cannot start a round',t=>{
 const x=fixture(t),a=x.user('1000001','boomzone'),b=x.user('1000002','boomzone');x.action(a,{action:'saolei-join',suit:'purple'});const s=x.action(b,{action:'saolei-join',suit:'purple'}).worldBattles.saolei;assert.equal(s.phase,'waiting');x.presence.delete(b);x.store.sweepWorldBattles();assert.equal(x.store.getWorldBattles(a).worldBattles.saolei.members.length,1);denied(()=>x.action(b,{action:'saolei-join',suit:'red'}),'SCOPE');
});
test('blast failure rolls profile, fruit creation, timer and survivor award back together',t=>{
 const x=fixture(t),s=startSl(x),victim=s.holder,survivor=s.members.find(m=>m.account!==victim).account,before=x.p(victim);x.advance(14000);x.failPersist(true);assert.throws(()=>x.store.sweepWorldBattles(),/persist failure/);x.failPersist(false);assert.deepEqual(x.p(victim),before);assert.equal(x.store.getWorldBattles(survivor).worldBattles.saolei.drops.length,0);assert.equal(x.one('SELECT COUNT(*) AS n FROM world_battle_awards').n,0);assert.equal(x.one('SELECT COUNT(*) AS n FROM world_battle_fruit_drops').n,0);x.store.sweepWorldBattles();assert.equal(x.p(victim).scene,'volcano');assert.equal(x.store.getWorldBattles(survivor).worldBattles.saolei.drops.length,1);assert.equal(x.one('SELECT COUNT(*) AS n FROM world_battle_awards').n,1);
});
test('server fruit consumption changes authoritative speed only until its expiry and cannot replay a second use',t=>{
 const x=fixture(t),s=startSl(x),a=s.members.find(m=>m.account!==s.holder).account;x.advance(14000);x.store.sweepWorldBattles();const d=x.store.getWorldBattles(a).worldBattles.saolei.drops[0];x.action(a,{action:'saolei-pick',dropId:d.id});const body={action:'saolei-fruit',fruit:d.fruit,target:a,requestId:x.id()};x.store.worldBattleAction(a,body);const expected=d.fruit==='huoluoluo'?R.saolei.fxSpeed.up:R.saolei.fxSpeed.down;assert.equal(x.store.getWorldBattleSpeed(a),expected);const before=x.p(a);x.advance(1000);assert.equal(x.store.worldBattleAction(a,body).replayed,true);assert.deepEqual(x.p(a),before);denied(()=>x.action(a,{action:'saolei-fruit',fruit:d.fruit,target:a}),'AMMO');x.advance(R.saolei.fruitMs);assert.equal(x.store.getWorldBattleSpeed(a),1);assert.equal(x.p(a).coins,3010);
});
test('repeated real rounds respect durable daily coin and fruit ceilings across reopen',t=>{
 const x=fixture(t);let s=startSl(x);for(let i=0;i<20;i++){const victim=s.members.find(m=>m.account===s.holder);x.advance(14000);x.store.sweepWorldBattles();const after=x.store.getWorldBattles(victim.account).worldBattles.saolei;assert.equal(after.phase,'rest');x.move(victim.account,'boomzone');x.action(victim.account,{action:'saolei-join',suit:victim.suit});x.advance(R.saolei.restMs);x.store.sweepWorldBattles();s=x.store.getWorldBattles(victim.account).worldBattles.saolei;if(i===9)x.reopen();}const awards=x.db.prepare('SELECT account,SUM(coins) AS coins FROM world_battle_awards GROUP BY account').all(),drops=x.db.prepare('SELECT * FROM world_battle_fruit_drops').all();assert.ok(awards.every(r=>r.coins<=R.saolei.dailyRewardCap));assert.ok(drops.every(r=>r.drops<=R.saolei.fruitDropDailyLimit));assert.ok(awards.reduce((n,r)=>n+r.coins,0)<=60);assert.ok(drops.reduce((n,r)=>n+r.drops,0)<=12);assert.ok(x.p('1000001').coins+x.p('1000002').coins<=6060);
});

test('free baskets require matching live presence; wallet and grant ledger roll back together and survive reopens',t=>{
 const x=fixture(t),a=x.user('1000001','beach'),b=x.user('1000002','beach');
 x.advance(Date.parse('2033-06-01T15:00:00+08:00')-x.now());
 const body={action:'basket-claim',server:1,scene:'beach',weapon:'icebomb',requestId:x.id()},before=x.p(a);
 for(const patch of [{server:2},{scene:'8'},{online:false},{authenticated:false}]){
   x.presence.set(a,{online:true,authenticated:true,server:1,scene:'beach',...patch});
   denied(()=>x.action(a,body),'SCOPE');
 }
 x.move(a,'beach');x.failPersist(true);
 assert.throws(()=>x.action(a,body));x.failPersist(false);assert.deepEqual(x.p(a),before);
 assert.equal(x.one('SELECT COUNT(*) n FROM world_ammo_claims').n,0);
 const first=x.action(a,body);assert.equal(first.receipt.quantity,200);
 assert.equal(first.profile.coins,before.coins);
 denied(()=>x.action(a,{...body,weapon:'fireball'}),'REQUEST_CONFLICT');
 x.reopen();assert.deepEqual(x.action(a,body).receipt,first.receipt);
 assert.equal(x.action(b,body).replayed,false);
 x.move(a,'beach',2);denied(()=>x.action(a,{...body,requestId:x.id(),server:2}),'ALREADY_CLAIMED');
 const full=x.p(b);full.inventory.items=Array(10000).fill(['其他','11111']);x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(full),b);
 denied(()=>x.action(b,{...body,weapon:'fireball',requestId:x.id()}),'INVENTORY_FULL');
 assert.equal(x.one('SELECT COUNT(*) n FROM world_ammo_claims').n,2);
});
test('loose ammunition follows seeded scene positions, a fixed bucket, actual inventory and per-kind daily limits',t=>{
 const x=fixture(t),a=x.user('1000001','snowMount');
 x.advance(Date.parse('2033-06-01T00:00:00+08:00')-x.now());
 for(const [weapon,scenes] of [['icebomb',['snowMount','beach']],['fireball',['6','tribe']]]){
   let total=0;
   for(let n=0;n<32&&total<10;n++){
     const scene=scenes[n%2];x.move(a,scene);
     const get=()=>x.store.getWorldBattles(a).worldBattles.pickups.loose;
     const value=get();assert.deepEqual(get(),value);assert.equal(value.weapon,weapon);
     const req={action:'ammo-pick',server:1,scene,weapon,bucket:value.bucket};
     denied(()=>x.action(a,{...req,spot:4}),'NO_PICKUP');
     for(const spot of value.spots){
       const hit={...req,spot,requestId:x.id()};
       const result=x.action(a,hit);assert.equal(result.receipt.quantity,1);total++;
       assert.ok(!get().spots.includes(spot));assert.equal(result.worldBattles.ammo[weapon],total);
       assert.ok(x.action(a,hit).replayed);denied(()=>x.action(a,{...req,spot}),'NO_PICKUP');
     }
     x.advance(600000);
     denied(()=>x.action(a,{...req,spot:0}),'NO_PICKUP');
   }
   assert.equal(total,10);assert.deepEqual(x.store.getWorldBattles(a).worldBattles.pickups.loose.spots,[]);
 }
 assert.equal(x.one('SELECT COUNT(*) n FROM world_ammo_claims').n,20);
 assert.equal(x.p(a).coins,3000);
 x.advance(86400000);
 assert.equal(x.store.getWorldBattles(a).worldBattles.pickups.loose.remaining,10);
});

function board(x,account){
 x.db.exec('CREATE TABLE IF NOT EXISTS social_blocks(actor TEXT,target TEXT,PRIMARY KEY(actor,target)) STRICT;');
 return x.store.getMineHeroes(account);
}
test('雷区英雄榜只在真实爆炸结算时给全队一分，零币幸存者也上榜，重开和重复扫表不会累加',t=>{
 const x=fixture(t),w={account:'1000001',suit:'purple'},mate='1000003',target='1000002';
 for(const a of [w.account,mate]){x.user(a,'boomzone');x.action(a,{action:'saolei-join',suit:w.suit});}
 x.user(target,'boomzone');
 const s=x.action(target,{action:'saolei-join',suit:'red'}).worldBattles.saolei;
 x.advance(R.saolei.passMs);
 if(s.holder!==target)x.action(s.holder,{action:'saolei-pass',roundId:s.id,target});
 x.db.prepare('INSERT INTO world_battle_awards VALUES(?,?,?,?,?)').run(mate,'old','saolei',new Date(x.now()).toISOString().slice(0,10),R.saolei.dailyRewardCap);
 assert.deepEqual(board(x,mate).teams,{purple:0,red:0});
 x.advance(14000);x.store.sweepWorldBattles();x.store.sweepWorldBattles();x.reopen();
 const result=board(x,w.account);
 assert.equal(result.teams[w.suit],1);
 assert.equal(result.teams.red+result.teams.purple,1);
 assert.deepEqual(result.top,[{name:x.p(mate).name,wins:2,mine:false},{name:x.p(w.account).name,wins:1,mine:true}]);
 assert.deepEqual(result.me,{rank:2,wins:1});assert.equal(x.p(mate).coins,3000);
 denied(()=>board(x,target),'SCOPE');
});
test('雷区英雄榜不记断线、超时和未提交的轮次，也不计巨蚊奖励',t=>{
 const x=fixture(t),s=startSl(x),w=s.members.find(m=>m.account!==s.holder);
 x.db.prepare('INSERT INTO world_battle_awards VALUES(?,?,?,?,?)').run(w.account,'old','boss','2026-01-01',1);
 x.advance(14000);
 x.db.exec("CREATE TRIGGER broken_deposit BEFORE INSERT ON world_battle_awards BEGIN SELECT RAISE(ABORT,'test rollback'); END;");
 assert.throws(()=>x.store.sweepWorldBattles(),/test rollback/);
 x.db.exec('DROP TRIGGER broken_deposit');
 const check=()=>{const b=board(x,w.account);assert.deepEqual(b.top,[]);assert.deepEqual(b.me,{rank:0,wins:0});assert.deepEqual(b.teams,{purple:0,red:0});};
 check();x.advance(R.saolei.roundLimitMs);x.store.sweepWorldBattles();check();
 x.advance(R.saolei.restMs);x.store.sweepWorldBattles();x.presence.delete(s.holder);x.store.sweepWorldBattles();check();
});
test('雷区英雄榜承接旧局，双向屏蔽后重排，榜外本人仍显示名次，不补猜旧队色',t=>{
 const x=fixture(t);
 for(let i=0;i<13;i++){
  const a=String(1000100+i);x.user(a,'boomzone');
  x.db.prepare('INSERT INTO world_battle_awards VALUES(?,?,?,?,?)').run(a,'old','saolei','2026-01-01',10);
 }
 const me='1000112';assert.equal(board(x,me).me.rank,13);
 x.db.exec("INSERT INTO social_blocks VALUES('1000100','1000112'),('1000112','1000101');");
 const result=board(x,me);assert.equal(result.top.length,10);assert.deepEqual(result.me,{rank:11,wins:1});
 assert.equal(result.top[0].name,x.p('1000102').name);
 assert.deepEqual(result.teams,{purple:0,red:0});
 x.presence.delete(me);denied(()=>board(x,me),'SCOPE');
});

test('手选同属性耗一发、恢复生命，只有实际造成伤害者有掉落，重试不重复回血',t=>{
 const x=fixture(t),a=x.user('1000001'),b=x.user('1000002');fighter(x,a);fighter(x,b);
 const bossId=x.action(a,{action:'boss-start'}).worldBattles.boss.id;
 const fire=(who,weapon,aimPhase)=>x.action(who,{action:'boss-hit',weapon,bossId,aimPhase});
 x.advance(5000);
 const hit=fire(a,'fireball','norm');assert.equal(hit.receipt.damage,15);assert.equal(hit.receipt.healed,0);
 x.advance(9000);
 const wrong={action:'boss-hit',bossId,weapon:'icebomb',aimPhase:'ice',requestId:x.id()};
 const before=x.p(b);
 x.failPersist(true);assert.throws(()=>x.store.worldBattleAction(b,wrong),/persist failure/);x.failPersist(false);
 assert.deepEqual(x.p(b),before);assert.equal(x.store.getWorldBattles(a).worldBattles.boss.hp,165);
 const result=x.store.worldBattleAction(b,wrong);
 assert.equal(result.receipt.healed,15);assert.equal(result.receipt.damage,0);
 assert.equal(result.worldBattles.boss.hp,180);assert.equal(result.worldBattles.boss.myDamage,0);
 assert.equal(result.worldBattles.ammo.icebomb,9);
 denied(()=>fire(b,'fireball','ice'),'HAND');
 assert.equal(x.store.worldBattleAction(b,wrong).replayed,true);
 denied(()=>x.store.worldBattleAction(b,{...wrong,aimPhase:'fire'}),'REQUEST_CONFLICT');
 x.advance(600);const full=fire(b,'icebomb','ice');
 assert.equal(full.worldBattles.boss.hp,180);assert.equal(full.receipt.healed,0);
 assert.equal(full.worldBattles.ammo.icebomb,8);
 x.advance(8400);const blue=fire(a,'icebomb','fire');assert.equal(blue.receipt.damage,15);
 const gold=fire(b,'fireball','fire');assert.equal(gold.receipt.healed,15);assert.equal(gold.worldBattles.boss.hp,180);
 x.action(a,{action:'boss-supply',weapon:'icebomb'});
 let fin;
 for(let i=0;i<12;i++){x.advance(600);fin=fire(a,'icebomb','fire');}
 assert.equal(fin.worldBattles.boss.state,'defeated');assert.equal(fin.worldBattles.boss.myLoot,'12079');
 const observer=x.store.getWorldBattles(b).worldBattles.boss;
 assert.equal(observer.myReward,null);assert.equal(observer.myLoot,undefined);
 const previous=x.store.worldBattleAction(b,wrong);
 assert.equal(previous.replayed,true);assert.equal(previous.worldBattles.boss.hp,0);
});
test('蓝黄交界的延迟瞄准不扣弹，客户端不能指定恢复量或靠旧版弹药请求误伤',t=>{
 const x=fixture(t),a=x.user('1000001');fighter(x,a);
 const bossId=x.action(a,{action:'boss-start'}).worldBattles.boss.id;
 x.advance(5000+9000);
 const request={action:'boss-hit',bossId,weapon:'fireball',aimPhase:'ice'};
 const first=x.action(a,request);assert.equal(first.worldBattles.boss.hp,165);
 x.advance(9000);
 const prev=x.p(a);
 denied(()=>x.action(a,request),'PHASE');
 denied(()=>x.action(a,{...request,aimPhase:'fire',healed:1234}),'FIELDS');
 denied(()=>x.action(a,{...request,aimPhase:null}),'PHASE');
 denied(()=>x.action(a,{action:'boss-hit',bossId,weapon:'fireball'}),'ELEMENT');
 assert.deepEqual(x.p(a),prev);assert.equal(x.store.getWorldBattles(a).worldBattles.boss.hp,165);
 x.reopen();
 const shot=x.action(a,{...request,weapon:'icebomb',aimPhase:'fire'});
 assert.equal(shot.worldBattles.boss.hp,150);assert.equal(shot.receipt.damage,15);
});

test('火焰山与沙漠、土著共用十枚火球的当日额度，换站和重开也不再出现',t=>{
 const x=fixture(t),a=x.user('1000001');
 x.advance(Date.parse('2033-05-19T09:00:00+08:00')-x.now());
 const see=()=>x.store.getWorldBattles(a).worldBattles.pickups.loose;
 let total=0,volcano=0;
 for(let i=0;i<32&&total<10;i++){
  const scene=['6','volcano','tribe','volcano'][i%4];
  x.move(a,scene);
  const s=see();assert.equal(s.weapon,'fireball');assert.equal(s.remaining,10-total);
  for(const spot of s.spots){
   const req={action:'ammo-pick',scene,server:1,weapon:s.weapon,spot,bucket:s.bucket,requestId:x.id()};
   if(scene==='volcano'){
    denied(()=>x.action(a,{...req,weapon:'icebomb'}),'NO_PICKUP');
    denied(()=>x.action(a,{...req,action:'basket-claim',bucket:undefined,spot:undefined}),'FIELDS');
    denied(()=>x.action(a,{action:'basket-claim',scene,server:1,weapon:s.weapon}),'SCOPE');
    denied(()=>x.action(a,{...req,server:2}),'SCOPE');
    denied(()=>x.action(a,{...req,scene:'6'}),'SCOPE');
    if(!volcano){
     x.failPersist(true);assert.throws(()=>x.action(a,req));x.failPersist(false);
     assert.ok(see().spots.includes(spot));
    }
    volcano++;
   }
   const r=x.action(a,req);assert.equal(r.worldBattles.ammo.fireball,++total);
   assert.equal(r.receipt.scene,scene);assert.equal(r.receipt.cost,0);
   if(scene==='volcano'){
    x.reopen();assert.ok(x.action(a,req).replayed);assert.ok(!see().spots.includes(spot));
    x.move(a,scene,2);assert.ok(!see().spots.includes(spot));x.move(a,scene);
    denied(()=>x.action(a,{...req,requestId:x.id()}),'NO_PICKUP');
   }
  }
  x.advance(600000);
 }
 assert.equal(total,10);assert.ok(volcano>0&&volcano<10);
 for(const scene of ['6','tribe','volcano']){
  x.move(a,scene);assert.equal(see().remaining,0);assert.deepEqual(see().spots,[]);
 }
 assert.equal(x.one('SELECT COUNT(*) n FROM world_volcano_fireballs').n,volcano);
 assert.equal(x.one('SELECT COUNT(*) n FROM world_ammo_claims').n,10-volcano);
 assert.equal(x.p(a).coins,3000);
 x.move(a,'snowMount');assert.equal(see().remaining,10);
 x.advance(86400000);x.move(a,'volcano');assert.equal(see().remaining,10);
});

test('编号洞按八小、三中、一大分配生命，落地起十分钟，野外仍三分钟',t=>{
 const x=fixture(t),a=x.user('1000001');
 fighter(x,a,'volcano');
 const outdoor=x.action(a,{action:'boss-start'}).worldBattles.boss;
 assert.equal(outdoor.maxHp,180);assert.equal(outdoor.endsAt-outdoor.liveAt,180000);
 for(let i=1;i<=12;i++){
  const den='mos'+String(i).padStart(2,'0'),scope={den,station:1};
  x.move(a,den);
  denied(()=>x.action(a,{action:'boss-start',...scope,hp:0}),'FIELDS');
  denied(()=>x.action(a,{action:'boss-start',...scope,liveMs:1}),'FIELDS');
  const request={action:'boss-start',...scope,requestId:x.id()};
  const {boss,rules}=x.action(a,request).worldBattles;
  const group=rules.boss.den.groups.find(g=>g.rooms.includes(den));
  const hp=i<=8?180:i<=11?360:540;
  assert.equal(boss.hp,hp);assert.equal(boss.maxHp,hp);
  assert.equal(group.players,hp/18);assert.equal(boss.endsAt-boss.liveAt,600000);
  assert.equal(x.action(a,request).worldBattles.boss.id,boss.id);
 }
 const scope={station:1,den:'mos12'};
 const get=()=>x.store.getWorldBattles(a).worldBattles;
 const saved=get().boss;x.advance(saved.liveAt+180001-x.now());x.reopen();
 x.store.sweepWorldBattles();assert.equal(get().boss.state,'live');
 const hit=()=>x.action(a,{action:'boss-hit',...scope,bossId:saved.id,
    weapon:get().boss.phase==='fire'?'icebomb':'fireball'});
 assert.equal(hit().worldBattles.boss.hp,525);
 x.advance(saved.endsAt-x.now()-1);assert.equal(hit().worldBattles.boss.hp,510);
 const before=x.p(a);x.advance(1);x.store.sweepWorldBattles();
 assert.equal(get().boss.state,'escaped');assert.equal(get().boss.myReward,null);
 denied(hit,'BOSS_NOT_LIVE');assert.deepEqual(x.p(a),before);
 x.move(a,'mosNest');assert.equal(get().dens[11].state,'rest');
 x.advance(saved.restUntil-x.now());assert.equal(get().dens[11].state,'open');
});
test('旧存档进行中的大型洞保留原场次结束时刻和生命，下一场再采用十分钟',t=>{
 const x=fixture(t),a=x.user('1000001'),den='mos12';
 x.action(a,{action:'camp-choose',camp:'konglong'});x.move(a,den);
 const start=()=>x.action(a,{action:'boss-start',station:1,den}).worldBattles.boss;
 const b=start(),end=b.liveAt+180000;
 x.db.prepare(`UPDATE world_battle_rooms
     SET data=json_set(data,'$.endsAt',?,'$.restUntil',?,'$.hp',165,'$.maxHp',180)
     WHERE kind='boss' AND scene='mos12'`).run(end,end+300000);
 x.reopen();
 const get=()=>x.store.getWorldBattles(a).worldBattles.boss;
 assert.equal(get().id,b.id);assert.equal(get().endsAt,end);assert.equal(get().hp,165);
 x.advance(end-x.now());x.store.sweepWorldBattles();assert.equal(get().state,'escaped');
 x.advance(300000);const next=start();assert.notEqual(next.id,b.id);assert.equal(next.hp,540);
 assert.equal(next.endsAt-next.liveAt,600000);
});

test('自动选弹只在收到明确请求时按命中时的属性换弹，两种模式互斥，原单重试不二次扣弹',t=>{
 const x=fixture(t),a=x.user('1000001');fighter(x,a);
 const bossId=x.action(a,{action:'boss-start'}).worldBattles.boss.id;
 x.advance(5000+9000);
 const fire={action:'boss-hit',weapon:'icebomb',auto:true,bossId,requestId:x.id()};
 const before=x.p(a);
 for(const auto of [1,'true',null,false,{}])denied(()=>x.action(a,{...fire,auto}),'AIM');
 denied(()=>x.action(a,{...fire,aimPhase:'ice'}),'AIM');
 denied(()=>x.action(a,{...fire,phase:'norm'}),'FIELDS');
 denied(()=>x.action(a,{action:'boss-hit',weapon:'icebomb',bossId}),'ELEMENT');
 assert.deepEqual(x.p(a),before);
 const hit=x.action(a,fire);assert.equal(hit.receipt.phase,'ice');assert.equal(hit.receipt.weapon,'fireball');
 assert.equal(hit.receipt.auto,true);assert.equal(hit.receipt.requestId,fire.requestId);
 assert.equal(hit.receipt.damage,15);assert.equal(hit.worldBattles.boss.hp,165);
 assert.deepEqual(hit.worldBattles.ammo,{icebomb:10,fireball:9});
 x.advance(9000);
 const ice=x.action(a,{action:'boss-hit',weapon:'fireball',auto:true,bossId});
 assert.equal(ice.receipt.phase,'fire');assert.equal(ice.receipt.weapon,'icebomb');
 assert.deepEqual(ice.worldBattles.ammo,{icebomb:9,fireball:9});
 const replay=x.action(a,fire);assert.ok(replay.replayed);assert.deepEqual(replay.receipt,hit.receipt);
 assert.deepEqual(replay.worldBattles.ammo,ice.worldBattles.ammo);
 denied(()=>x.action(a,{...fire,weapon:'fireball'}),'REQUEST_CONFLICT');
 x.advance(600);
 const manual=x.action(a,{action:'boss-hit',weapon:'fireball',aimPhase:'fire',bossId});
 assert.equal(manual.receipt.healed,15);assert.equal(manual.receipt.weapon,'fireball');
 assert.deepEqual(manual.worldBattles.ammo,{icebomb:9,fireball:8});
});
test('自动选弹遇到缺弹不能退回同属性射击，库存和战果保持不变',t=>{
 const x=fixture(t),a=x.user('1000001');
 x.action(a,{action:'camp-choose',camp:'konglong'});x.move(a,'volcano');
 x.action(a,{action:'boss-supply',weapon:'fireball'});
 const bossId=x.action(a,{action:'boss-start'}).worldBattles.boss.id;
 x.advance(5000+18000);
 const before=x.p(a);
 denied(()=>x.action(a,{action:'boss-hit',weapon:'fireball',auto:true,bossId}),'AMMO');
 assert.deepEqual(x.p(a),before);assert.equal(x.store.getWorldBattles(a).worldBattles.boss.myDamage,0);
});
