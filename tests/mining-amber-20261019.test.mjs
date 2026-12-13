import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {MINERALS,MINING_RULES,mineralFor,selectMiningMineral} from '../server/mining-catalog.mjs';
import {createMiningStore} from '../server/mining-store.mjs';
const amber='old-honey-amber';
const original=[['12039','1',2,3],['12038','2',2,3],['12028','3',200,1],['12030','4',100,1],['12031','5',100,1],['12033','6',50,2],['12032','7',100,1],['12036','8',10,3],['12037','9',10,2],['12034','10',50,2],['12029','11',200,1],['12027','12',500,1]];
function fixture(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());db.exec('PRAGMA foreign_keys=ON;CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL) STRICT');
 let time=2000000000000,rare=0,reject=false;
 const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args),profile=()=>JSON.parse(one('SELECT profile FROM users WHERE account=?','9865101').profile);
 const initial={account:'9865101',name:'琥珀测试',revision:0,scene:'peanutmine',coins:3000,outfit:{hat:'no7'},inventory:{caps:[['no7','银河七号',0,'Infinity']],gems:[]}};run('INSERT INTO users VALUES(?,?)',initial.account,JSON.stringify(initial));
 const store=createMiningStore({db,one,run,now:()=>time,requireProfile:()=>profile(),persist:p=>{if(reject)throw Error('isolated failed persistence');p.revision++;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);},draw:max=>max===800?rare:Math.floor(max/2),transaction:fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(error){db.exec('ROLLBACK');throw error;}}});
 return {db,store,profile,setRare:value=>rare=value,setReject:value=>reject=value,advance:ms=>time+=ms,patch:change=>{const p=profile();Object.assign(p,change);run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);},snapshot:()=>JSON.stringify(['users','mining_sessions','mining_digs','mining_sales'].map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()))};
}
function begin(x){const account=x.profile().account;let active=x.store.miningAction(account,{action:'start'}).mining.active;const moved=x.store.miningAction(account,{action:'move',sessionId:active.id,x:active.probe.x,y:active.probe.y});x.advance(moved.mining.active.position.arrivalAt-moved.serverTime);active=moved.mining.active;const begun=x.store.miningAction(account,{action:'dig',sessionId:active.id,probeId:active.probe.id});return {account,sessionId:active.id,digId:begun.mining.active.dig.id,started:begun};}
const finish=(x,round)=>x.store.miningAction(round.account,{action:'finish',sessionId:round.sessionId,digId:round.digId});
const sell=(x,items,requestId=randomUUID())=>x.store.recycleMinerals(x.profile().account,{items,requestId});

test('new amber has local canonical identity, source 13 alias and 2000 price while every prior price and weight stays exact',()=>{
 assert.deepEqual(MINERALS.slice(0,12).map(r=>[r.id,r.legacyId,r.price,r.weight]),original);
 const row=mineralFor('13');assert.equal(row,mineralFor(amber));assert.equal(row.name,'老蜜琥珀');assert.equal(row.price,2000);assert.equal(row.weight,0);assert.equal(row.inlay,false);assert.equal(row.icon,'/legacy/canvas/dig_mine/assets/item/13.png');assert.match(row.source,/local canonical ID/);
 assert.equal(MINING_RULES.durationMs,200000);assert.equal(MINING_RULES.digMs,4500);assert.equal(MINING_RULES.maxInventory,2000);assert.equal(MINING_RULES.maxSaleItems,13);
});
test('exactly one of 800 rare outcomes wins independently and all original weighted intervals remain unchanged',()=>{
 let rareCount=0;for(let rare=0;rare<800;rare++){const calls=[],row=selectMiningMineral(max=>{calls.push(max);return max===800?rare:0;});if(row.id===amber)rareCount++;assert.deepEqual(calls,rare===0?[800]:[800,21]);}assert.equal(rareCount,1);
 const counts=new Map();for(let ordinary=0;ordinary<21;ordinary++){const row=selectMiningMineral(max=>max===800?799:ordinary);counts.set(row.id,(counts.get(row.id)||0)+1);}assert.deepEqual([...counts],original.map(([id,,,weight])=>[id,weight]));
 for(const invalid of [-1,800,.5,NaN,Infinity])assert.throws(()=>selectMiningMineral(()=>invalid),/Invalid mining random draw/);
});
test('amber must finish a genuine server dig, enters the account inventory once, and sells once at the bank',t=>{
 const x=fixture(t),round=begin(x);assert.equal(x.profile().inventory.gems.length,0);assert.equal(round.started.mining.active.dig.readyAt-round.started.serverTime,4500);assert.throws(()=>finish(x,round),{code:'DIG_NOT_READY'});x.advance(4499);assert.throws(()=>finish(x,round),{code:'DIG_NOT_READY'});x.advance(1);const got=finish(x,round);assert.equal(got.outcome.item.id,amber);assert.deepEqual(x.profile().inventory.gems,[[amber,'老蜜琥珀']]);assert.equal(finish(x,round).outcome.receiptId,got.outcome.receiptId);assert.equal(x.profile().inventory.gems.length,1);
 assert.throws(()=>sell(x,[{itemId:'13',quantity:1}]),{code:'MINING_SCENE_REQUIRED'});x.patch({scene:'bank'});const nonce=randomUUID(),sale=sell(x,[{itemId:'13',quantity:1}],nonce);assert.equal(sale.sale.coins,2000);assert.equal(x.profile().coins,5000);assert.equal(x.profile().inventory.gems.length,0);
 const p=x.profile();p.inventory.gems.push([amber,'老蜜琥珀']);x.patch({inventory:p.inventory});const replay=sell(x,[{itemId:amber,quantity:1}],nonce);assert.equal(replay.replayed,true);assert.equal(replay.sale.receiptId,sale.sale.receiptId);assert.equal(x.profile().coins,5000);assert.deepEqual(x.profile().inventory.gems,[[amber,'老蜜琥珀']]);assert.throws(()=>sell(x,[{itemId:amber,quantity:2}],nonce),{code:'SALE_REQUEST_REUSED'});
});
test('amber settlement and recycle rollback completely on persistence failure and reject duplicated aliases or forged fields',t=>{
 const x=fixture(t),round=begin(x);x.advance(4500);x.setReject(true);const pending=x.snapshot();assert.throws(()=>finish(x,round),/failed persistence/);assert.equal(x.snapshot(),pending);x.setReject(false);finish(x,round);x.patch({scene:'bank'});
 for(const items of [[{itemId:amber,quantity:1},{itemId:'13',quantity:1}],[{itemId:'13',quantity:1,price:0}],[{itemId:'13',quantity:2}]]){const snap=x.snapshot();assert.throws(()=>sell(x,items));assert.equal(x.snapshot(),snap);}
 x.setReject(true);const snap=x.snapshot();assert.throws(()=>sell(x,[{itemId:amber,quantity:1}]),/failed persistence/);assert.equal(x.snapshot(),snap);x.setReject(false);assert.equal(sell(x,[{itemId:amber,quantity:1}]).sale.coins,2000);
});
test('all thirteen mineral types can be sold atomically without relaxing quantity, ownership or inventory limits',t=>{
 const x=fixture(t),p=x.profile();p.inventory.gems=MINERALS.map(r=>[r.legacyId,r.name]);x.patch({scene:'bank',inventory:p.inventory});const items=MINERALS.map(r=>({itemId:r.id,quantity:1})),sale=sell(x,items);assert.equal(sale.sale.items.length,13);assert.equal(sale.sale.coins,3324);assert.equal(x.profile().coins,6324);assert.deepEqual(x.profile().inventory.gems,[]);
 const y=fixture(t),round=begin(y),held=y.profile();held.inventory.gems=Array.from({length:2000},()=>['12039','鹅卵石']);y.patch({inventory:held.inventory});y.advance(4500);const snap=y.snapshot();assert.throws(()=>finish(y,round),{code:'MINERAL_INVENTORY_FULL'});assert.equal(y.snapshot(),snap);
});
