import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {ApiError} from '../server/auth.mjs';
import {createBoxCrystalStore} from '../server/box-crystal-store.mjs';

const A='7121526',B='6597355',MAX=1_000_000_000;
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const rules={initialBalance:0,coinsPerCrystal:1000,towerSkipCost:2,singlePlayerOnly:true};
function fixture(t,{coins=30000}={}){
 const db=new DatabaseSync(':memory:');
 db.exec(`PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL CHECK(json_valid(profile))) STRICT;`);
 const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
 const original=account=>({account,name:account===A?'甲':'乙',coins,bankCoins:400,revision:0,inventory:{gems:[['60036','农场物品',0,'Infinity']],furniture:[]},outfit:{hat:'default'},farm:{magicCrystals:37},privatePractice:{diamond:30}});
 for(const account of [A,B])run('INSERT INTO users VALUES(?,?)',account,JSON.stringify(original(account)));
 let depth=0,time=2000000000000,failPersist=false;
 function transaction(fn){if(depth)return fn();db.exec('BEGIN IMMEDIATE');depth++;try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}finally{depth--;}}
 function requireProfile(account){const row=one('SELECT profile FROM users WHERE account=?',account);if(!row)throw new ApiError(404,'ACCOUNT_NOT_FOUND','账号不存在');return JSON.parse(row.profile);}
 function persist(profile){if(failPersist)throw new Error('injected persist failure');if(!Number.isSafeInteger(profile.coins)||profile.coins<0||profile.coins>MAX)throw new ApiError(400,'BALANCE_LIMIT','余额超出允许范围');profile.revision=requireProfile(profile.account).revision+1;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(profile),profile.account);}
 const dependencies={db,one,run,transaction,requireProfile,persist,now:()=>time};
 const store=createBoxCrystalStore(dependencies);
 t.after(()=>db.close());
 const snapshot=()=>({profiles:[A,B].map(requireProfile),wallets:db.prepare('SELECT * FROM box_crystal_wallets ORDER BY account').all(),exchanges:db.prepare('SELECT * FROM box_crystal_exchange_receipts ORDER BY id').all(),spends:db.prepare('SELECT * FROM box_crystal_spend_receipts ORDER BY id').all()});
 return {store,db,one,run,transaction,requireProfile,persist,dependencies,snapshot,setTime:v=>{time=v;},failPersist:v=>{failPersist=v;}};
}

test('missing wallets read as zero without writes, profile migration or cross-currency inheritance',t=>{
 const f=fixture(t),before=f.snapshot();
 for(const account of [A,B])assert.deepEqual(f.store.getBoxCrystals(account),{boxCrystals:{balance:0,revision:0,mallPoints:0,rules},profile:f.requireProfile(account)});
 assert.deepEqual(f.snapshot(),before);
 assert.throws(()=>f.store.getBoxCrystals('8888888'),{code:'ACCOUNT_NOT_FOUND'});
 assert.throws(()=>f.store.getBoxCrystals(7121526),{code:'INVALID_ACCOUNT'});
});

test('exchange atomically debits exactly 1000 coins per crystal, writes a permanent typed receipt and isolates B',t=>{
 const f=fixture(t),beforeA=f.requireProfile(A),beforeB=f.requireProfile(B);
 const result=f.store.exchangeBoxCrystals(A,{coinsPerCrystal:1000,requestId:uuid(1),quantity:3});
 assert.deepEqual(result.boxCrystals,{balance:3,revision:1,mallPoints:0,rules});assert.equal(result.profile.coins,27000);assert.equal(result.profile.revision,1);
 assert.deepEqual({...result.profile,coins:beforeA.coins,revision:beforeA.revision},beforeA);assert.deepEqual(f.requireProfile(B),beforeB);
 assert.deepEqual(result.receipt,{id:result.receipt.id,requestId:uuid(1),kind:'exchange',quantity:3,coinsPerCrystal:1000,coinsSpent:3000,crystalsAdded:3,balanceBefore:0,balanceAfter:3,walletRevision:1,createdAt:2000000000000});
 assert.match(result.receipt.id,/^[a-f0-9-]{36}$/);assert.equal(f.snapshot().exchanges.length,1);assert.equal(f.snapshot().spends.length,0);assert.equal(f.snapshot().wallets.length,1);
});

test('exchange replay survives reconstruction and returns current balances with the unchanged original receipt',t=>{
 const f=fixture(t),first=f.store.exchangeBoxCrystals(A,{coinsPerCrystal:1000,requestId:uuid(2),quantity:4});
 f.store.spendBoxCrystals({account:A,amount:2,sourceId:uuid(102),requestId:uuid(3)});
 f.setTime(2000000001000);const before=f.snapshot(),reopened=createBoxCrystalStore(f.dependencies);
 const replay=reopened.exchangeBoxCrystals(A,{coinsPerCrystal:1000,requestId:uuid(2).toUpperCase(),quantity:4});
 assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,first.receipt);assert.equal(replay.boxCrystals.balance,2);assert.equal(replay.boxCrystals.revision,2);assert.equal(replay.profile.coins,26000);assert.deepEqual(f.snapshot(),before);
 assert.throws(()=>reopened.exchangeBoxCrystals(A,{coinsPerCrystal:1000,requestId:uuid(2),quantity:1}),{status:409,code:'BOX_CRYSTAL_REQUEST_REUSED'});assert.deepEqual(f.snapshot(),before);
});

test('untrusted exchange fields, invalid UUIDs and invalid quantities cannot change any balance',t=>{
 const f=fixture(t),before=f.snapshot();
 for(const input of [null,[],{}, {requestId:'x',quantity:1}, {requestId:uuid(4),quantity:0}, {requestId:uuid(4),quantity:-1}, {requestId:uuid(4),quantity:1.5}, {requestId:uuid(4),quantity:'1'}, {requestId:uuid(4),quantity:Infinity}, {requestId:uuid(4),quantity:Number.MAX_SAFE_INTEGER}])assert.throws(()=>f.store.exchangeBoxCrystals(A,input),ApiError);
 for(const extra of [{price:1},{currency:'magicCrystals'},{account:B},{balance:999},{amount:2}])assert.throws(()=>f.store.exchangeBoxCrystals(A,{coinsPerCrystal:1000,requestId:uuid(4),quantity:1,...extra}),{code:'BOX_CRYSTAL_INPUT'});
 assert.deepEqual(f.snapshot(),before);
});

test('insufficient coins and failed persistence roll back lazy wallet creation and every receipt',t=>{
 const f=fixture(t,{coins:99}),before=f.snapshot();
 assert.throws(()=>f.store.exchangeBoxCrystals(A,{coinsPerCrystal:1000,requestId:uuid(5),quantity:1}),{status:409,code:'BOX_CRYSTAL_COINS_INSUFFICIENT'});assert.deepEqual(f.snapshot(),before);
 const profile=f.requireProfile(A);profile.coins=2000;f.persist(profile);const funded=f.snapshot();f.failPersist(true);
 assert.throws(()=>f.store.exchangeBoxCrystals(A,{coinsPerCrystal:1000,requestId:uuid(5),quantity:1}),/injected persist failure/);assert.deepEqual(f.snapshot(),funded);
 f.failPersist(false);assert.equal(f.store.exchangeBoxCrystals(A,{coinsPerCrystal:1000,requestId:uuid(5),quantity:1}).boxCrystals.balance,1);
});

test('an outer rollback reverses an exchange including its profile revision and permanent receipt',t=>{
 const f=fixture(t),before=f.snapshot();
 assert.throws(()=>f.transaction(()=>{f.store.exchangeBoxCrystals(A,{coinsPerCrystal:1000,requestId:uuid(6),quantity:2});throw new Error('later battle/store failure');}),/later battle\/store failure/);
 assert.deepEqual(f.snapshot(),before);assert.equal(f.store.exchangeBoxCrystals(A,{coinsPerCrystal:1000,requestId:uuid(6),quantity:2}).profile.coins,28000);
});

test('trusted spending accepts only the fixed2 tower charge, preserves profile and rejects insufficient balance',t=>{
 const f=fixture(t),empty=f.snapshot();
 assert.throws(()=>f.store.spendBoxCrystals({account:A,amount:2,sourceId:uuid(110),requestId:uuid(10)}),{status:409,code:'BOX_CRYSTAL_INSUFFICIENT'});assert.deepEqual(f.snapshot(),empty);
 f.store.exchangeBoxCrystals(A,{coinsPerCrystal:1000,requestId:uuid(11),quantity:3});const profile=f.requireProfile(A);
 const result=f.store.spendBoxCrystals({account:A,amount:2,sourceId:uuid(110),requestId:uuid(10)});
 assert.deepEqual(result.boxCrystals,{balance:1,revision:2,mallPoints:0,rules});assert.equal(Object.hasOwn(result,'profile'),false);assert.deepEqual(f.requireProfile(A),profile);
 assert.deepEqual(result.receipt,{id:result.receipt.id,requestId:uuid(10),kind:'spend',sourceKind:'kuntaTowerSkip',sourceId:uuid(110),amount:2,balanceBefore:3,balanceAfter:1,walletRevision:2,createdAt:2000000000000});
 const before=f.snapshot();assert.throws(()=>f.store.spendBoxCrystals({account:A,amount:2,sourceId:uuid(111),requestId:uuid(12)}),{code:'BOX_CRYSTAL_INSUFFICIENT'});assert.deepEqual(f.snapshot(),before);
});

test('permanent request and battle uniqueness prevent spend replay, alternate UUID and operation reuse from double debit',t=>{
 const f=fixture(t);f.store.exchangeBoxCrystals(A,{coinsPerCrystal:1000,requestId:uuid(20),quantity:8});
 const first=f.store.spendBoxCrystals({account:A,amount:2,sourceId:uuid(120),requestId:uuid(21)}),before=f.snapshot();
 const replay=createBoxCrystalStore(f.dependencies).spendBoxCrystals({account:A,amount:2,sourceId:uuid(120),requestId:uuid(21)});
 assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,first.receipt);
 assert.throws(()=>f.store.spendBoxCrystals({account:A,amount:2,sourceId:uuid(121),requestId:uuid(21)}),{code:'BOX_CRYSTAL_REQUEST_REUSED'});
 assert.throws(()=>f.store.spendBoxCrystals({account:A,amount:2,sourceId:uuid(120),requestId:uuid(22)}),{code:'BOX_CRYSTAL_SOURCE_SPENT'});
 assert.throws(()=>f.store.spendBoxCrystals({account:A,amount:2,sourceId:uuid(122),requestId:uuid(20)}),{code:'BOX_CRYSTAL_REQUEST_REUSED'});
 assert.throws(()=>f.store.exchangeBoxCrystals(A,{coinsPerCrystal:1000,requestId:uuid(21),quantity:1}),{code:'BOX_CRYSTAL_REQUEST_REUSED'});assert.deepEqual(f.snapshot(),before);
});

test('a failed battle transaction rolls back its spend, simulated terminal write and reward coins together',t=>{
 const f=fixture(t);f.store.exchangeBoxCrystals(A,{coinsPerCrystal:1000,requestId:uuid(30),quantity:4});
 f.db.exec('CREATE TABLE test_battle_results(id TEXT PRIMARY KEY,status TEXT NOT NULL) STRICT');const before=f.snapshot();
 assert.throws(()=>f.transaction(()=>{f.store.spendBoxCrystals({account:A,amount:2,sourceId:uuid(130),requestId:uuid(31)});f.run('INSERT INTO test_battle_results VALUES(?,?)',uuid(130),'won');const p=f.requireProfile(A);p.coins+=25;f.persist(p);throw new Error('mission settlement failed');}),/mission settlement failed/);
 assert.deepEqual(f.snapshot(),before);assert.equal(f.one('SELECT count(*) n FROM test_battle_results').n,0);
 f.transaction(()=>{f.store.spendBoxCrystals({account:A,amount:2,sourceId:uuid(130),requestId:uuid(31)});f.run('INSERT INTO test_battle_results VALUES(?,?)',uuid(130),'lost');});
 assert.equal(f.store.getBoxCrystals(A).boxCrystals.balance,2);assert.equal(f.requireProfile(A).coins,26000);assert.equal(f.one('SELECT status FROM test_battle_results').status,'lost');
});

test('a receipt insertion failure cannot leave coins or crystals half committed',t=>{
 const f=fixture(t),before=f.snapshot();
 f.db.exec("CREATE TRIGGER test_exchange_failure BEFORE INSERT ON box_crystal_exchange_receipts BEGIN SELECT RAISE(ABORT,'injected receipt failure'); END");
 assert.throws(()=>f.store.exchangeBoxCrystals(A,{coinsPerCrystal:1000,requestId:uuid(40),quantity:2}),/injected receipt failure/);assert.deepEqual(f.snapshot(),before);
 f.db.exec('DROP TRIGGER test_exchange_failure');f.store.exchangeBoxCrystals(A,{coinsPerCrystal:1000,requestId:uuid(40),quantity:4});const funded=f.snapshot();
 f.db.exec("CREATE TRIGGER test_spend_failure BEFORE INSERT ON box_crystal_spend_receipts BEGIN SELECT RAISE(ABORT,'injected spend receipt failure'); END");
 assert.throws(()=>f.store.spendBoxCrystals({account:A,amount:2,sourceId:uuid(140),requestId:uuid(41)}),/injected spend receipt failure/);assert.deepEqual(f.snapshot(),funded);
});

test('same request and source identifiers are isolated per account, with no borrowing across accounts',t=>{
 const f=fixture(t);for(const account of [A,B])f.store.exchangeBoxCrystals(account,{coinsPerCrystal:1000,requestId:uuid(50),quantity:2});
 f.store.spendBoxCrystals({account:A,amount:2,sourceId:uuid(150),requestId:uuid(51)});assert.equal(f.store.getBoxCrystals(B).boxCrystals.balance,2);
 f.store.spendBoxCrystals({account:B,amount:2,sourceId:uuid(150),requestId:uuid(51)});assert.equal(f.snapshot().spends.length,2);assert.deepEqual([A,B].map(a=>f.requireProfile(a).coins),[28000,28000]);
});

test('wallet cap, revision ceiling and invalid server time fail without a partial transaction',t=>{
 const f=fixture(t);f.store.exchangeBoxCrystals(A,{coinsPerCrystal:1000,requestId:uuid(60),quantity:1});
 f.run('UPDATE box_crystal_wallets SET balance=? WHERE account=?',MAX,A);let before=f.snapshot();
 assert.throws(()=>f.store.exchangeBoxCrystals(A,{coinsPerCrystal:1000,requestId:uuid(61),quantity:1}),{code:'BOX_CRYSTAL_BALANCE_LIMIT'});assert.deepEqual(f.snapshot(),before);
 f.run('UPDATE box_crystal_wallets SET balance=4,revision=? WHERE account=?',Number.MAX_SAFE_INTEGER,A);before=f.snapshot();
 assert.throws(()=>f.store.spendBoxCrystals({account:A,amount:2,sourceId:uuid(160),requestId:uuid(62)}),{code:'BOX_CRYSTAL_REVISION_LIMIT'});assert.deepEqual(f.snapshot(),before);
 f.run('UPDATE box_crystal_wallets SET revision=1 WHERE account=?',A);before=f.snapshot();f.setTime(-1);
 assert.throws(()=>f.store.exchangeBoxCrystals(A,{coinsPerCrystal:1000,requestId:uuid(63),quantity:1}),{code:'BOX_CRYSTAL_TIME'});assert.deepEqual(f.snapshot(),before);
});

test('fixed internal spend payload validates amount, IDs and allowed keys before changing any state',t=>{
 const f=fixture(t);f.store.exchangeBoxCrystals(A,{coinsPerCrystal:1000,requestId:uuid(70),quantity:10});const before=f.snapshot();
 for(const amount of [0,1,3,-2,'2',NaN,Infinity])assert.throws(()=>f.store.spendBoxCrystals({account:A,amount,sourceId:uuid(170),requestId:uuid(71)}),{code:'BOX_CRYSTAL_SPEND_AMOUNT'});
 for(const input of [null,[],{account:A,amount:2,sourceId:'no-battle',requestId:uuid(71)},{account:A,amount:2,sourceId:uuid(170),requestId:'no-request'},{account:A,amount:2,sourceId:uuid(170),requestId:uuid(71),currency:'coins'}])assert.throws(()=>f.store.spendBoxCrystals(input),ApiError);
 assert.deepEqual(f.snapshot(),before);
});

test('商城积分从原商城回执一次补齐，和钱包同笔入账，不把打造、家具或未标星商品算进去',t=>{
 const f=fixture(t,{coins:1800000});
 f.store.exchangeBoxCrystals(A,{requestId:uuid(1001),coinsPerCrystal:1000,quantity:1800});
 const items=[
   {id:'10358',price:199,category:'caps',communityPage:1},
   {id:'40029',price:239,category:'transports',mallPage:2},
   {id:'10271',price:399,category:'caps',communityPage:2},
   {id:'10358',price:69,category:'caps',source:'citizenCraft'},
   {id:'10017',price:199,category:'caps',communityPage:6},
   {id:'scepter',price:79,magic:true,packSize:20},
   {id:'10358',price:199,category:'furniture'}
 ];
 const purchase=(store,i,order=2000+i)=>store.purchaseBoxCrystalItem(A,{
   itemId:items[i].id,price:items[i].price,requestId:uuid(order),currency:'crystals'
 },{resolveItem:()=>({...items[i],currency:'crystals',purchasable:true}),grantItem(){}});
 const receipts=items.map((_,i)=>purchase(f.store,i).receipt);
 assert.deepEqual(receipts.map(v=>v.mallPointsAwarded||0),[20,38,50,0,0,8,0]);
 const shown=()=>f.store.getBoxCrystals(A).boxCrystals;
 assert.equal(shown().mallPoints,116);
 assert.equal(f.store.getBoxCrystals(B).boxCrystals.mallPoints,0);
 const before=f.db.prepare('SELECT * FROM box_crystal_shop_receipts ORDER BY id').all();
 // 模拟旧缓存没有派生积分表，旧回执和余额须原样保留。
 f.db.exec('DROP TABLE mall_point_awards');
 for(let pass=0;pass<2;pass++){
   const next=createBoxCrystalStore(f.dependencies),retry=purchase(next,1);
   assert.equal(retry.replayed,true);assert.deepEqual(retry.receipt,receipts[1]);
   assert.equal(retry.boxCrystals.mallPoints,116);assert.equal(next.getBoxCrystals(A).boxCrystals.mallPoints,116);
   assert.deepEqual(f.db.prepare('SELECT * FROM box_crystal_shop_receipts ORDER BY id').all(),before);
 }
 const wallet=shown();
 f.db.exec("CREATE TRIGGER deny_award BEFORE INSERT ON mall_point_awards BEGIN SELECT RAISE(ABORT,'test failed award'); END");
 assert.throws(()=>purchase(f.store,5,3000),/test failed award/);
 assert.deepEqual(shown(),wallet);
 assert.equal(f.one('SELECT COUNT(*) AS n FROM box_crystal_shop_receipts').n,before.length);
});
