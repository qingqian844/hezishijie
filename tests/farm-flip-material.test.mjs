import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {defaultProfile} from '../server/store.mjs';
import {createLifeStore} from '../server/life-store.mjs';
import {createBoxCrystalStore} from '../server/box-crystal-store.mjs';
import {assertFlipStock} from './helpers/farm-flip-stock.mjs';

const a='7301401',b='7301402',paper='31000001',context={sessionId:'flip-material-session'};
const order=(extra={})=>({cardIndex:7,requestId:randomUUID(),...extra});
const quote=afterId=>({requestId:randomUUID(),afterId,currency:'boxCrystals',price:8});
const tables=['farm_flip_reveals','farm_flip_bonus_reveals','farm_flip_trial_reveals'];

function fixture(t){
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL) STRICT;');
  let time=Date.parse('2026-05-10T23:59:59.999+08:00'),trialEnd=0,store;
  const now=()=>time,rolls=[],one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  function transaction(fn){
    if(db.isTransaction)return fn();
    db.exec('BEGIN IMMEDIATE');
    try{const value=fn();db.exec('COMMIT');return value;}
    catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
  }
  const requireProfile=id=>JSON.parse(one('SELECT profile FROM users WHERE account=?',id).profile);
  const save=p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);
  const persist=p=>{p.revision++;save(p);};
  const visit=(id,scene,owner=id,server=1)=>save({...requireProfile(id),scene,visitOwner:owner,server});
  const getLiveActor=(id,ctx)=>ctx?.sessionId===context.sessionId?{...requireProfile(id),owner:id}:null;
  const activeTrial=(id,at)=>id===a&&at<trialEnd?{expiresAt:trialEnd}:null;
  const options={db,one,run,transaction,now,requireProfile,persist};
  const wallet=createBoxCrystalStore(options);
  const reopen=()=>store=createLifeStore({...options,...wallet,getLiveActor,activeTrial,
    flipRandomIndex:n=>{assert.equal(n,6);assert.ok(rolls.length,'unexpected draw');return rolls.shift();}});
  reopen();
  for(const id of [a,b]){
    run('INSERT INTO users VALUES(?,?)',id,JSON.stringify({...defaultProfile(id,'翻格子'),scene:'farm',visitOwner:id,server:1,coins:24000}));
    store.getFarm(id);
  }
  const fund=()=>wallet.exchangeBoxCrystals(a,{requestId:randomUUID(),quantity:24,coinsPerCrystal:1000});
  const reveal=(body,id=a)=>store.revealFarmFlip(id,body);
  const buy=body=>store.buyFarmFlipChance(a,body);
  const read=(id=a)=>store.getFarmFlip(id);
  const rows=()=>['users','farms','homes','farm_receipts',...tables,'farm_flip_chances','box_crystal_shop_receipts','box_crystal_wallets']
    .map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
  return {db,one,run,rolls,read,buy,reveal,visit,rows,fund,reopen,get store(){return store;},
    advance:ms=>time+=ms,trial:duration=>trialEnd=time+duration};
}

test('翻到三张纸板只进本人材料仓，旧单、串号、换站和次日首翻分开核对',t=>{
  const x=fixture(t),q=order();x.rolls.push(5,0,5);
  x.visit(a,'farm',b);
  assert.throws(()=>x.reveal(q),{code:'FARM_FLIP_SCENE_REQUIRED'});
  x.visit(a,'farm');
  for(const fields of [{materialId:paper},{quantity:3},{paperStock:3},{reward:{materialId:paper}}])
    assert.throws(()=>x.reveal({...q,...fields}),{code:'UNKNOWN_FIELD'});
  const before=x.read(),r=x.reveal(q),reward={materialId:paper,name:'纸板',quantity:3};
  assert.deepEqual(r.result.reward,reward);assert.deepEqual(r.farmFlip.cards[7].reward,reward);
  assert.equal(r.farmFlip.remaining,0);assert.equal(r.farmFlip.paperStock,3);
  assert.deepEqual(r.farm.seeds,{});assert.equal(r.profile.revision,before.profile.revision+1);
  assert.equal(r.profile.coins,before.profile.coins);assert.deepEqual(r.profile.inventory,before.profile.inventory);
  assert.equal(x.read(b).farmFlip.paperStock,0);assertFlipStock(x.db,x.store,a,1);
  assert.throws(()=>x.reveal(order()),{code:'FARM_FLIP_DAILY_LIMIT'});
  assert.throws(()=>x.reveal({...q,cardIndex:1}),{code:'FLIP_REQUEST_CONFLICT'});
  const other=x.reveal(q,b);assert.equal(other.result.reward.cropId,'22000001');
  assertFlipStock(x.db,x.store,b,1);assert.notEqual(other.receiptId,r.receiptId);
  x.visit(a,'farm',a,3);x.reopen();
  const rows=x.rows();assert.equal(x.reveal(q).replayed,true);assert.deepEqual(x.rows(),rows);
  x.advance(1);const retry=x.reveal(q);
  assert.deepEqual(retry.result,r.result);assert.equal(retry.farmFlip.day,'2026-05-11');
  assert.equal(retry.farmFlip.lastGrant,null);assert.equal(retry.farmFlip.remaining,1);
  assert.equal(x.reveal(order()).farmFlip.paperStock,6);
  assert.equal(x.reveal(q).farmFlip.paperStock,6);assertFlipStock(x.db,x.store,a,2);
});

test('纸板可来自普通、密使和已购轮，八盒晶只扣一次，午夜先免费后使用旧机会',t=>{
  const x=fixture(t);x.fund();x.rolls.push(5,5,5,5);
  const first=x.reveal(order()),intent=quote(first.receiptId),credit=x.buy(intent),chanceId=credit.purchase.chanceId;
  assert.equal(credit.boxCrystals.balance,16);assert.equal(x.buy(intent).replayed,true);
  const paid=order({chanceId});x.advance(1);x.trial(5000);
  assert.equal(x.read().farmFlip.remaining,2);assert.equal(x.read().farmFlip.chanceId,null);
  assert.throws(()=>x.reveal(paid),{code:'FLIP_BOARD_CHANGED'});
  const free=x.reveal(order()),extra=order({trialAfterId:free.receiptId});
  assert.equal(free.farmFlip.lastResult,null);assert.deepEqual(free.farmFlip.lastGrant,free.result);
  assert.throws(()=>x.reveal(extra,b),{code:'FLIP_BOARD_CHANGED'});
  assert.throws(()=>x.buy(quote(free.receiptId)),{code:'FLIP_BOARD_CHANGED'});
  const second=x.reveal(extra);assert.equal(second.farmFlip.chanceId,chanceId);
  assert.equal(second.farmFlip.paperStock,9);assert.equal(x.reveal(extra).replayed,true);
  const hit=x.reveal(paid);assert.equal(hit.farmFlip.lastResult.receiptId,hit.receiptId);
  assert.equal(hit.farmFlip.paperStock,12);assert.equal(hit.boxCrystals.balance,16);
  assert.throws(()=>x.reveal(order({chanceId})),{code:'FLIP_BOARD_CHANGED'});
  x.advance(5000);x.reopen();assert.deepEqual(x.reveal(paid).result,hit.result);
  assert.deepEqual(x.reveal(extra).result,second.result);assert.equal(x.read().farmFlip.limit,1);
  assert.equal(x.buy(intent).boxCrystals.balance,16);assertFlipStock(x.db,x.store,a,4);
});

test('材料余量须容纳三张，买机会和翻牌前先核容量，写入失败原样回滚',t=>{
  const x=fixture(t);x.fund();
  const stock=n=>x.run('INSERT OR REPLACE INTO homes VALUES(?,?,?)',a,
    JSON.stringify({placements:[],workshop:{quantities:{[paper]:n}}}),1);
  const top=Number.MAX_SAFE_INTEGER,free=order();
  stock(top-2);const full=x.rows();
  assert.equal(x.read().farmFlip.capacityAvailable,false);
  assert.throws(()=>x.reveal(free),{code:'MATERIAL_CAPACITY'});assert.deepEqual(x.rows(),full);
  stock(top-3);x.rolls.push(5);
  const ok=x.reveal(free),intent=quote(ok.receiptId);
  assert.equal(ok.farmFlip.paperStock,top);assert.equal(ok.farmFlip.canBuy,false);
  assert.equal(x.reveal(free).replayed,true);
  assert.throws(()=>x.buy(intent),{code:'MATERIAL_CAPACITY'});assert.equal(x.read().boxCrystals.balance,24);
  stock(0);const paid=order({chanceId:x.buy(intent).purchase.chanceId});
  stock(top);assert.throws(()=>x.reveal(paid),{code:'MATERIAL_CAPACITY'});
  assert.equal(x.read().farmFlip.paidReady,true);
  stock(2);x.rolls.push(5,5,5);
  for(const table of ['homes','farms']){
    x.db.exec("CREATE TEMP TRIGGER no_stock BEFORE UPDATE ON "+table+" BEGIN SELECT RAISE(ABORT,'stock unavailable'); END;");
    const rows=x.rows();assert.throws(()=>x.reveal(paid),/stock unavailable/);
    assert.deepEqual(x.rows(),rows);assert.equal(x.read().farmFlip.chanceId,paid.chanceId);
    x.db.exec('DROP TRIGGER no_stock');
  }
  const done=x.reveal(paid);assert.equal(done.farmFlip.paperStock,5);assert.equal(done.boxCrystals.balance,16);
  assert.equal(done.farmFlip.paidReady,false);assert.equal(x.reveal(paid).farmFlip.paperStock,5);
});

test('翻到的三张接上蘑菇洗手间原配方，按整套七张扣，翻牌核单不再补发',t=>{
  const x=fixture(t),room='mushroom1',q=order();x.rolls.push(5);
  const produce={'22000016':50,'22000018':150,'22000012':120,'22000014':50,'22000013':50};
  const quantities={'31000004':13,'31000008':4,'31000006':4,[paper]:4};
  x.run('INSERT INTO homes VALUES(?,?,?)',a,JSON.stringify({placements:[],roomsLocked:true,workshop:{quantities}}),1);
  x.run("UPDATE farms SET data=json_set(data,'$.produce',json(?)) WHERE account=?",JSON.stringify(produce),a);
  x.visit(a,room);const {plan}=x.store.getModelSet(a,context);
  const craft={action:'craftSet',room,server:1,confirmed:true,version:plan.version,modelId:plan.modelId,week:plan.week,requestId:randomUUID()};
  const make=()=>x.store.homeAction(a,craft,context);
  assert.equal(plan.modelId,'32000011');assert.equal(plan.costs.find(r=>r.id===paper).held,4);
  assert.throws(make,{code:'SET_MATERIAL_SHORT'});
  x.visit(a,'farm');const win=x.reveal(q);assert.equal(win.farmFlip.paperStock,7);
  assert.deepEqual(win.farm.produce,produce);assert.equal(x.store.isHomeLocked(a),true);
  x.visit(a,room);x.reopen();const after=make();
  assert.equal(after.receipt.pieces.length,5);assert.equal(after.home.workshop.quantities[paper],0);
  for(const id of after.receipt.pieces)assert.equal(after.profile.inventory.furniture.filter(row=>row[0]===id).length,1);
  assert.equal(make().replayed,true);assert.equal(x.store.isHomeLocked(a),true);
  const old=x.reveal(q);assert.equal(old.replayed,true);assert.deepEqual(old.result,win.result);
  assert.equal(old.farmFlip.paperStock,0);assert.equal(x.store.getHome(a).home.workshop.quantities[paper],0);
});

test('旧种子三类索引原位升级，旧单仍占次数，已购未翻可开出纸板，再开不回填奖励',t=>{
  const x=fixture(t);x.fund();x.trial(60000);x.rolls.push(4,3,2,5);
  const free=order(),first=x.reveal(free),extra=order({trialAfterId:first.receiptId}),second=x.reveal(extra);
  const spent=order({chanceId:x.buy(quote(second.receiptId)).purchase.chanceId}),last=x.reveal(spent);
  const saved=x.buy(quote(last.receiptId)),pending=order({chanceId:saved.purchase.chanceId}),before=x.rows();
  // Restore the old column layout and seed-only constraint on each populated
  // index, retaining foreign keys, chance references and the actual hashes.
  for(const table of tables)x.db.exec('ALTER TABLE '+table+' RENAME COLUMN prize_id TO crop_id; '+
    'CREATE TRIGGER seed_only_'+table+' BEFORE INSERT ON '+table+
    " WHEN NEW.prize_index>4 OR NEW.quantity<>2 BEGIN SELECT RAISE(ABORT,'only seeds'); END;");
  x.reopen();assert.deepEqual(x.rows(),before);
  assert.deepEqual(x.db.prepare('PRAGMA foreign_key_check').all(),[]);
  assert.equal(x.read().farmFlip.chanceId,pending.chanceId);
  assert.throws(()=>x.reveal(order()),{code:'FARM_FLIP_DAILY_LIMIT'});
  assert.throws(()=>x.reveal(order({trialAfterId:first.receiptId})),{code:'FLIP_BOARD_CHANGED'});
  for(const [q,r] of [[free,first],[extra,second],[spent,last]]){
    const old=x.reveal(q);assert.equal(old.replayed,true);assert.deepEqual(old.result,r.result);
  }
  assert.deepEqual(x.rows(),before);
  const hit=x.reveal(pending);assert.equal(hit.boxCrystals.balance,8);
  assert.equal(hit.farmFlip.paperStock,3);assert.equal(hit.farmFlip.remaining,0);assertFlipStock(x.db,x.store,a,4);
  const done=x.rows();x.reopen();assert.equal(x.reveal(pending).replayed,true);assert.deepEqual(x.rows(),done);
});

test('旧索引若与回单不符，升级整体回滚，三个旧索引均未改写',t=>{
  const x=fixture(t);x.trial(5000);x.rolls.push(3,0);
  const first=x.reveal(order()),extra=x.reveal(order({trialAfterId:first.receiptId}));
  for(const table of tables)x.db.exec('ALTER TABLE '+table+' RENAME COLUMN prize_id TO crop_id');
  x.run("UPDATE farm_receipts SET detail=json_set(detail,'$.result.reward.quantity',3) WHERE id=?",extra.receiptId);
  const rows=x.rows();assert.throws(()=>x.reopen(),/farm flip receipt mismatch/);
  assert.deepEqual(x.rows(),rows);
  for(const table of tables)assert.ok(x.one("SELECT 1 FROM pragma_table_info(?) WHERE name='crop_id'",table));
  assert.equal(x.one("SELECT count(*) n FROM sqlite_schema WHERE name LIKE 'farm_flip%_v3'").n,0);
});

test('旧材料数量异常不覆盖，纸板与种子字段、份数和轮次不可串用',t=>{
  const x=fixture(t),q=order();
  for(const n of [-1,'3',0.5,null]){
    x.run('INSERT OR REPLACE INTO homes VALUES(?,?,?)',a,JSON.stringify({placements:[],workshop:{quantities:{[paper]:n}}}),1);
    const rows=x.rows();assert.throws(()=>x.reveal(q),{code:'FARM_DATA_INVALID'});assert.deepEqual(x.rows(),rows);
  }
  const day='2026-05-10',time=Date.parse(day+'T13:20:00+08:00');
  const reward={materialId:paper,name:'纸板',quantity:3};
  function invalid(prize,extra={}){
    const id=randomUUID(),requestId=randomUUID();
    const result={cardIndex:3,reward:prize,receiptId:id,requestId,day,createdAt:time,...extra};
    x.run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',id,b,b,'flip',0,JSON.stringify({requestId,result}),time);
    assert.throws(()=>x.run('INSERT INTO farm_flip_reveals VALUES(?,?,?,?,?,?,?,?,?,?)',
      id,b,requestId,'c'.repeat(64),day,3,5,paper,prize.quantity,time),/receipt mismatch|CHECK/);
  }
  invalid({...reward,cropId:paper});invalid({...reward,quantity:2});
  invalid({cropId:paper,name:'纸板',quantity:3});invalid({...reward,materialId:'31000002'});
  invalid(reward,{chanceId:randomUUID()});invalid(reward,{trialAfterId:randomUUID()});
  assert.equal(x.read(b).farmFlip.remaining,1);assert.equal(x.read(b).farmFlip.paperStock,0);
});
