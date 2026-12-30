import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {FARM_SEEDS,CROPS,LIFE_RULES,lifeCatalog} from '../server/life-catalog.mjs';
import {addProduce,takeProduce,rememberRice,ricePrice} from '../server/farm-rice.mjs';

const rice='22000025',multi='seed-e2-glutinous-multi',berry='22000002',cotton='22000001';
const tag=legacyQuantity=>({unitPrice:1,legacyPrice:5,legacyQuantity});
const summary=(f,n)=>assert.deepEqual(f.ricePrice,{cropId:rice,...tag(n)});
const single=(farm,quantity,requestId=randomUUID())=>({action:'sell',cropId:rice,quantity,quoteHash:farm.saleAllQuote.quoteHash,requestId});
const bulk=(farm,requestId=randomUUID())=>({action:'sellAll',quoteHash:farm.saleAllQuote.quoteHash,requestId});
const readRice=f=>f.saleAllQuote.items.find(row=>row.cropId===rice);

function field(t){
  const dir=mkdtempSync(join(tmpdir(),'hezi-farm-rice-')),filename=join(dir,'local.sqlite');
  let clock=Date.parse('2026-12-15T01:25:00Z'),accountNumber=7314000,store,api,server;
  const now=()=>clock,tick=ms=>{assert.ok(ms>=0);clock+=ms;};
  const live=new Map(),notices=[];
  const open=()=>{
    store=createStore({filename,now,accountNumber:()=>String(++accountNumber),
      getLiveActor:(id,ctx)=>live.get(id)?.sessionId===ctx?.sessionId?live.get(id):null});
    api=createApi({store,now,onProfile:p=>notices.push(p.account)});
  };
  open();
  const db=new DatabaseSync(filename,{timeout:5000});
  const one=(s,...a)=>db.prepare(s).get(...a),run=(s,...a)=>db.prepare(s).run(...a);
  t.after(async()=>{
    if(server){
      server.closeAllConnections();
      await new Promise(done=>server.close(done));
    }
    db.close();store.close();rmSync(dir,{recursive:true,force:true});
  });
  const reopen=()=>{store.close();open();};
  function player(name='稻田小满'){
    const {account}=store.createUser({name,passwordHash:'scrypt$temporary-rice-farm'});
    let ctx;
    const enter=(station=1,owner=account)=>{
      if(ctx)store.deleteSession('box_session='+ctx.token);
      ctx=store.createSession(account);
      store.savePosition(account,{scene:'farm',server:station,visitOwner:owner});
      live.set(account,{scene:'farm',server:station,owner,account,sessionId:ctx.sessionId});
    };
    enter();
    const view=()=>store.getFarm(account,account,ctx).farm,act=body=>store.farmAction(account,body,ctx);
    const raw=()=>JSON.parse(one('SELECT data FROM farms WHERE account=?',account).data);
    const patch=fn=>{const f=raw();fn(f);run('UPDATE farms SET data=? WHERE account=?',JSON.stringify(f),account);};
    const state=()=>({
      farm:one('SELECT data FROM farms WHERE account=?',account).data,
      coins:store.getProfile(account).coins,
      receipts:one('SELECT count(*) n FROM farm_receipts WHERE actor=?',account).n,
      bulk:one('SELECT count(*) n FROM farm_bulk_sales WHERE account=?',account).n
    });
    const buy=(seedId=rice,quantity=1)=>act({action:'buy',seedId,quantity});
    const sow=(plot=0,seedId=rice)=>{
      const {cropId,plantedAt}=act({action:'sow',seedId,plot}).planting;
      return {plot,cropId,plantedAt};
    };
    const choose=()=>store.chooseStarterEgg(account,'seedBaby','manual');
    const grow=(plot=0,seedId=rice)=>{
      const f=view();
      if(f.plots[plot].sowRemaining===0)tick(f.sowing.nextResetAt-now()+1);
      const p=sow(plot,seedId);
      tick(view().plots[plot].readyAt-now());
      return act({action:'harvest',...p});
    };
    const http=async(body,code)=>{
      if(!server){
        server=createServer(async(req,res)=>{if(!await api(req,res)){res.writeHead(404);res.end();}});
        server.listen(0,'127.0.0.1');await once(server,'listening');
      }
      const origin='http://127.0.0.1:'+server.address().port;
      const res=await fetch(origin+'/api/farm'+(body?'/action':''),{
        method:body?'POST':'GET',headers:{Cookie:'box_session='+ctx.token,Origin:origin,'Content-Type':'application/json'},
        body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)});
      const data=await res.json();
      if(code){assert.equal(res.ok,false);assert.equal(data.code,code,data.message);}
      else assert.equal(res.status,200,data.message);
      return data;
    };
    view();
    return {account,enter,view,act,raw,patch,state,buy,sow,grow,http,choose};
  }
  return {player,tick,now,reopen,db,one,run,live,notices};
}


for(const action of ['sell','sellAll']){
  test('出售核单 · '+action+' 请求未到服，换日新收同价同量亦不补卖，到账后重查只读',async t=>{
    const x=field(t),a=x.player(),b=x.player('邻家小禾');
    a.buy(rice,3);
    const first=a.grow().farm;
    const pending=action==='sell'?single(first,10):bulk(first);
    const check={...pending,checkOnly:true};
    const unchanged=a.state();
    await a.http(check,'FARM_SALE_NOT_FOUND');
    assert.deepEqual(a.state(),unchanged);
    // The first request was lost before reaching the farm. The owner
    // deliberately sells this crop another way and harvests an identical lot.
    const sold=await a.http(action==='sell'?bulk(first):single(first,10));
    assert.equal(sold.farm.produce[rice],0);
    x.tick(86400000);const second=a.grow().farm;
    assert.equal(second.saleAllQuote.quoteHash,pending.quoteHash);
    x.reopen();a.enter(2);
    const before=a.state(),seen=x.notices.length;
    await a.http(check,'FARM_SALE_NOT_FOUND');
    for(const flag of [false,0,1,'true',null,{},[]])await a.http({...check,checkOnly:flag},'INVALID_SALE_CHECK');
    const {requestId,quoteHash,...partial}=check;
    await a.http({...partial,quoteHash},'INVALID_REQUEST_ID');
    await a.http({...partial,requestId},'INVALID_SALE_QUOTE');
    for(const extra of [{owner:b.account},{server:1},{coins:100},{confirmed:true}])await a.http({...check,...extra},'UNKNOWN_FIELD');
    if(action==='sell'){
      const {cropId,quantity,...rest}=check;
      await a.http({...rest,quantity},'INVALID_SALE_CHECK');
      await a.http({...rest,cropId},'INVALID_QUANTITY');
      await a.http({...rest,cropId,quantity:'10'},'INVALID_QUANTITY');
    }else await a.http({...check,quantity:10},'UNKNOWN_FIELD');
    assert.deepEqual(a.state(),before);assert.equal(x.notices.length,seen);

    // This is a new, separately confirmed sale. Subsequent checks must use
    // its immutable receipt after a new harvest, not the latest quotation.
    const current=action==='sell'?single(second,10):bulk(second);
    const receipt=await a.http(current),lookup={...current,checkOnly:true};
    assert.equal(receipt.replayed,false);assert.equal(receipt.farm.produce[rice],0);
    assert.notEqual(lookup.requestId,check.requestId);
    x.tick(86400000);a.grow();a.buy(berry);a.grow(1,berry);
    x.reopen();a.enter(5);
    const changed=a.view();assert.notEqual(changed.saleAllQuote.quoteHash,current.quoteHash);
    const after=a.state(),events=x.notices.length;
    const validate=result=>{
      assert.equal(result.checkOnly,true);assert.equal(result.replayed,true);
      assert.equal(result.receiptId,receipt.receiptId);
      assert.deepEqual(result.sale??result.saleAll,receipt.sale??receipt.saleAll);
      assert.equal(result.profile.account,a.account);assert.equal(result.profile.server,5);
      assert.equal(result.farm.produce[rice],10);
      assert.equal(result.farm.saleAllQuote.quoteHash,changed.saleAllQuote.quoteHash);
    };
    validate(await a.http(lookup));validate(await a.http(lookup));
    await a.http(check,'FARM_SALE_NOT_FOUND');
    await a.http({...lookup,quoteHash:changed.saleAllQuote.quoteHash},'FARM_SALE_REQUEST_CONFLICT');
    if(action==='sell'){
      await a.http({...lookup,cropId:berry},'FARM_SALE_REQUEST_CONFLICT');
      await a.http({...lookup,quantity:9},'FARM_SALE_REQUEST_CONFLICT');
    }
    const wrong=action==='sell'?bulk(second,current.requestId):single(second,10,current.requestId);
    await a.http({...wrong,checkOnly:true},'FARM_SALE_REQUEST_CONFLICT');
    const neighbor=b.state();
    await b.http(lookup,'FARM_SALE_NOT_FOUND');assert.deepEqual(b.state(),neighbor);
    // Another SQLite connection can hold the write lock while both
    // lookups finish. No BEGIN IMMEDIATE, UPDATE, receipt or mission.
    x.db.exec('BEGIN IMMEDIATE');
    try{
      validate(a.act(lookup));
      assert.throws(()=>a.act(check),{code:'FARM_SALE_NOT_FOUND'});
    }finally{x.db.exec('ROLLBACK');}
    assert.deepEqual(a.state(),after);assert.equal(x.notices.length,events);
    const actor=x.live.get(a.account);
    for(const mismatch of [{server:1},{owner:b.account},{teamId:2},{scene:'home'},{sessionId:'old-session'}]){
      x.live.set(a.account,{...actor,...mismatch});
      await a.http(lookup,'FARM_SALE_ROOM');
    }
    x.live.delete(a.account);await a.http(lookup,'FARM_SALE_ROOM');
    a.enter(5,b.account);await a.http(lookup,'FARM_SALE_ROOM');
    a.enter(5);validate(await a.http(lookup));
    assert.deepEqual(a.state(),after);assert.equal(x.notices.length,events);
  });
}

// Simulate a previously saved plot. All interactions after loading go through normal actions.
function oldPlot(p){
  const g=p.growthRules;
  delete g.ricePriceVersion;
  Object.assign(g,p.seedId===multi?{yield:8,xp:34,expectedYield:null}:{yield:2,xp:17,expectedYield:2});
}
function oldInventory(f,quantity){
  delete f.riceLegacyQuantity;f.produce[rice]=quantity;
}

test('录像糯米 · 普通种子标价和时长不动，只有普通有产量经验依据，多产保本，配送价固定',()=>{
  const ordinary=FARM_SEEDS.find(s=>s.id===rice),extra=FARM_SEEDS.find(s=>s.id===multi);
  for(const c of [ordinary,CROPS.find(s=>s.id===rice)]){
    assert.deepEqual([c.seedPrice,c.growthMs,c.expectedYield,c.yield,c.xp,c.sellPrice],[5,540000,10,10,6,1]);
    assert.equal(c.source.yieldForecastConfirmedByVideo,true);
    assert.equal(c.source.harvestXpConfirmedByVideo,true);
    assert.equal(c.source.sellPriceConfirmedByVideo,true);assert.equal(c.source.saleConfirmedByVideo,false);
    assert.equal(c.source.sellPriceVideo,'episode2 26:03');
  }
  assert.deepEqual([extra.seedPrice,extra.growthMs,extra.expectedYield,extra.yield,extra.xp,extra.sellPrice],[25,14400000,null,25,34,1]);
  assert.equal(extra.source.yieldForecastConfirmedByVideo,false);assert.equal(extra.source.harvestXpConfirmedByVideo,false);
  assert.equal(extra.yield*extra.sellPrice,extra.seedPrice);
  const orders=lifeCatalog().deliveries.orders.filter(o=>o.cropId===rice);
  assert.deepEqual(orders.map(o=>[o.merchantId,o.batchQuantity,o.unitPrice,o.coinsPerBatch]),[['kela',10,6,60],['wangfu',10,7,70]]);
});

test('录像糯米 · 新号 HTTP 真实播种，一盆照料一盆自然成熟，单卖与整仓各核原单',async t=>{
  const x=field(t),a=x.player(),b=x.player('稻田小禾');
  const first=(await a.http()).farm;summary(first,0);assert.equal(first.xp,0);
  const buy=await a.http({action:'buy',cropId:rice,quantity:2});
  assert.equal(buy.purchase.cost,10);
  const plants=[];
  for(const plot of [0,1]){
    const {planting,farm}=await a.http({action:'sow',plot,cropId:rice});
    const p=farm.plots[plot];plants.push(planting);
    assert.deepEqual([p.baseYield,p.expectedYield,p.growthRules.xp,p.readyAt-p.plantedAt],[10,10,6,540000]);
    assert.equal(p.riceLegacy,undefined);
  }
  const watered=await a.http({action:'water',...plants[0]});
  const sunny=await a.http({action:'sun',...plants[0]});
  assert.ok(sunny.farm.plots[0].readyAt<watered.farm.plots[0].readyAt);
  assert.equal(sunny.farm.magicCrystals,2);
  const harvest=planting=>({action:'harvest',...planting});
  x.tick(sunny.farm.plots[0].readyAt-x.now()-1);
  await a.http(harvest(plants[0]),'CROP_NOT_READY');
  x.tick(1);const picked=await a.http(harvest(plants[0]));
  assert.deepEqual([picked.harvest.quantity,picked.harvest.xp,picked.farm.xp],[10,6,6]);
  await a.http(harvest(plants[1]),'CROP_NOT_READY');
  x.tick(sunny.farm.plots[1].readyAt-x.now());const both=await a.http(harvest(plants[1]));
  const f=both.farm;summary(f,0);
  assert.deepEqual([f.xp,f.produce[rice],f.level,f.saleAllQuote.coins,f.saleAllQuote.crystals],[12,20,2,20,20]);
  assert.deepEqual(readRice(f),{cropId:rice,name:'糯米',quantity:20,coins:20,...tag(0)});
  await a.http({action:'sell',cropId:rice,quantity:1},'INVALID_SALE_QUOTE');
  const bill=single(f,7);
  await b.http(bill,'FARM_SALE_CHANGED');
  const pair=await Promise.all([a.http(bill),a.http(bill)]);
  assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);
  assert.equal(pair[0].receiptId,pair[1].receiptId);
  assert.deepEqual(pair[0].sale,{cropId:rice,quantity:7,coins:7,...tag(0)});
  await a.http({...bill,quantity:6},'FARM_SALE_REQUEST_CONFLICT');
  await a.http(bulk(f),'FARM_SALE_CHANGED');
  const rest=bulk(pair[0].farm),paid=await a.http(rest);
  assert.deepEqual([paid.saleAll.totalQuantity,paid.saleAll.coins,paid.saleAll.crystals],[13,13,13]);
  assert.equal(paid.profile.coins,buy.profile.coins+20);assert.equal(paid.farm.magicCrystals,22);
  a.enter(2);const before=a.state(),again=await a.http(rest);
  assert.equal(again.replayed,true);assert.deepEqual(again.saleAll,paid.saleAll);
  assert.equal((await a.http(bill)).receiptId,pair[0].receiptId);assert.deepEqual(a.state(),before);
  summary(b.view(),0);assert.equal(b.view().produce[rice],undefined);
});


test('录像糯米 · 旧株与新株同田，按原快照收获，混仓旧价优先且余量跨站不复活',async t=>{
  const x=field(t),a=x.player();
  a.buy(rice,3);const p=a.sow(0);a.act({action:'water',...p});
  a.patch(f=>{oldInventory(f,3);oldPlot(f.plots[0]);});
  const old=a.raw().plots[0];
  x.reopen();a.enter(2);
  const before=a.view();summary(before,3);
  assert.equal(before.plots[0].riceLegacy,true);
  assert.deepEqual(a.raw().plots[0],old);
  const next=a.sow(1);
  x.tick(a.view().plots[1].readyAt-x.now());
  const current=a.act({action:'harvest',...next});
  summary(current.farm,3);assert.equal(current.harvest.quantity,10);
  const prior=a.act({action:'harvest',...p});
  assert.deepEqual([prior.harvest.quantity,prior.harvest.xp,prior.farm.produce[rice]],[2,17,15]);
  summary(prior.farm,5);
  assert.equal(prior.farm.plots[0].riceLegacy,undefined);
  assert.deepEqual(readRice(prior.farm),{cropId:rice,name:'糯米',quantity:15,coins:35,...tag(5)});
  const bill=single(prior.farm,2),first=await a.http(bill);
  assert.deepEqual(first.sale,{cropId:rice,quantity:2,coins:10,...tag(2)});summary(first.farm,3);
  assert.equal(first.farm.produce[rice],13);
  const stale=bulk(first.farm),split=single(first.farm,5);
  const sold=await a.http(split);
  assert.deepEqual(sold.sale,{cropId:rice,quantity:5,coins:17,...tag(3)});summary(sold.farm,0);
  assert.equal(sold.farm.produce[rice],8);
  await a.http(stale,'FARM_SALE_CHANGED');
  x.reopen();a.enter(3);summary(a.view(),0);
  const extra=a.grow();summary(extra.farm,0);assert.equal(extra.farm.produce[rice],18);
  assert.equal(readRice(extra.farm).coins,18);const beforeReplay=a.state();
  assert.deepEqual((await a.http(split)).sale,sold.sale);
  const replay=await a.http(bill);assert.equal(replay.replayed,true);
  summary(replay.farm,0);assert.deepEqual(replay.sale,first.sale);assert.deepEqual(a.state(),beforeReplay);
  const gone=a.act(bulk(a.view()));assert.equal(gone.saleAll.coins,18);
  assert.equal(gone.farm.produce[rice],0);summary(gone.farm,0);
});

test('录像糯米 · 770 已播两株仍各得 17 经验并升三级，旧多产 8 份，新多产 25 份，同得 34 经验，仍可升九级',t=>{
  const x=field(t),a=x.player();
  a.buy(berry);a.grow(0,berry);assert.equal(a.view().xp,3);
  a.buy(rice,2);const plants=[a.sow(0),a.sow(1)];
  a.patch(f=>{oldPlot(f.plots[0]);oldPlot(f.plots[1]);delete f.riceLegacyQuantity;});
  x.tick(540000);
  for(const p of plants){
    const r=a.act({action:'harvest',...p});assert.equal(r.harvest.quantity,2);assert.equal(r.harvest.xp,17);
  }
  const level=a.view();assert.equal(level.level,3);assert.equal(level.xp,37);summary(level,4);
  const day=level.sowing.day;
  a.buy(multi,14);const planted=a.sow(0,multi);
  a.patch(f=>oldPlot(f.plots[0]));const saved=a.raw().plots[0];
  x.reopen();a.enter(2);assert.deepEqual(a.view().plots[0].growthRules,saved.growthRules);
  assert.equal(a.view().plots[0].riceLegacy,true);x.tick(saved.readyAt-x.now());
  const old=a.act({action:'harvest',...planted});
  assert.deepEqual([old.harvest.quantity,old.harvest.xp],[8,34]);summary(old.farm,12);
  for(let i=0;i<13;i++){
    const {harvest,farm}=a.grow(0,multi);
    assert.deepEqual([harvest.quantity,harvest.xp],[25,34]);summary(farm,12);
  }
  const grown=a.view();
  assert.notEqual(grown.sowing.day,day);assert.equal(grown.level,9);assert.equal(grown.xp,513);
  assert.equal(grown.produce[rice],337);
  const quote=readRice(grown);assert.equal(quote.coins,12*5+325);assert.equal(quote.legacyQuantity,12);
  const all=bulk(grown),paid=a.act(all);summary(paid.farm,0);
  assert.deepEqual(paid.saleAll.items.find(row=>row.cropId===rice),quote);
  assert.equal(paid.saleAll.coins,grown.saleAllQuote.coins);
  a.buy(rice);a.grow();summary(a.view(),0);const after=a.state();x.reopen();
  const again=a.act(all);assert.equal(again.replayed,true);assert.deepEqual(again.saleAll,paid.saleAll);
  assert.deepEqual(a.state(),after);assert.equal(again.farm.produce[rice],10);
});

test('录像糯米 · 极老档缺普通及多产快照沿旧补全，铲除旧株后不遗留旧价资格',t=>{
  const x=field(t),a=x.player();
  a.patch(f=>{f.xp=30;});a.buy(rice,2);a.buy(multi);const p=a.sow(),q=a.sow(1,multi);
  a.patch(f=>{for(const i of [0,1]){delete f.plots[i].growthRules;delete f.plots[i].butterflyReductionMs;}});
  const raw=a.raw(),view=a.view();
  for(const [i,qty,xp] of [[0,2,17],[1,8,34]]){
    const plot=view.plots[i];assert.equal(plot.riceLegacy,true);
    assert.deepEqual([plot.growthRules.yield,plot.growthRules.xp,plot.readyAt],[qty,xp,raw.plots[i].readyAt]);
  }
  a.act({action:'remove',...p});x.tick(1);
  const newRice=a.grow();summary(newRice.farm,0);assert.equal(newRice.harvest.quantity,10);
  x.tick(raw.plots[1].readyAt-x.now());
  const last=a.act({action:'harvest',...q});summary(last.farm,8);assert.equal(readRice(last.farm).coins,50);
});


test('录像糯米 · 同一批交付优先耗新，随后补货、重复读档、旧价用尽均不复活',t=>{
  const pile={produce:{[rice]:12},riceLegacyQuantity:8};
  takeProduce(pile,rice,6);assert.equal(pile.riceLegacyQuantity,6);
  addProduce(pile,rice,10);rememberRice(pile);assert.equal(ricePrice(pile).legacyQuantity,6);
  takeProduce(pile,rice,7,true);assert.equal(pile.riceLegacyQuantity,0);
  addProduce(pile,rice,10);rememberRice(pile);assert.equal(ricePrice(pile).legacyQuantity,0);
  const x=field(t),a=x.player();
  a.patch(f=>{oldInventory(f,4);f.produce['22000012']=2;});
  a.buy(rice,2);a.grow();const q=a.view();summary(q,4);assert.equal(q.produce[rice],14);
  const gift={action:'princeEgg',speciesId:'dropBaby',offerVersion:1,confirmed:true};
  a.choose();const won=a.act(gift);assert.equal(won.farm.produce[rice],12);summary(won.farm,4);
  x.reopen();summary(a.view(),4);
  const retry=a.act(gift);assert.equal(retry.replayed,true);summary(retry.farm,4);
  const sale=a.act(single(a.view(),12));assert.equal(sale.sale.coins,28);summary(sale.farm,0);
  const more=a.grow();summary(more.farm,0);assert.equal(readRice(more.farm).coins,10);
  const b=x.player('青溪片叶');
  b.patch(f=>{oldInventory(f,2);f.produce['22000012']=2;});
  b.choose();const other=b.act(gift);summary(other.farm,0);assert.equal(other.farm.produce[rice],0);
  b.buy();b.grow();x.reopen();summary(b.view(),0);assert.equal(readRice(b.view()).coins,10);
  const forged={produce:{[rice]:4},riceLegacyQuantity:-1};
  assert.throws(()=>rememberRice(forged),{code:'FARM_SALE_DATA_INVALID'});
});

test('录像糯米 · 旧未成交报价过期，已有单卖、整卖收据跨版本只读，重查不重定价',async t=>{
  const x=field(t),a=x.player();
  a.patch(f=>oldInventory(f,4));
  const ownerAccount=a.account,items=[{cropId:rice,name:'糯米',quantity:4,unitPrice:5,coins:20}],crystals=4;
  // Shape of the 770 warehouse quote before a separate legacy quantity existed.
  const quoteHash=createHash('sha256').update(JSON.stringify({ownerAccount,items,crystals})).digest('hex');
  const former={action:'sell',cropId:rice,quantity:2,requestId:randomUUID(),quoteHash};
  const all={action:'sellAll',requestId:randomUUID(),quoteHash};
  const before=a.state();
  await a.http(former,'FARM_SALE_CHANGED');await a.http(all,'FARM_SALE_CHANGED');
  assert.deepEqual(a.state(),before);
  const id=randomUUID(),sale={cropId:rice,quantity:2,coins:10};
  const previous={id:randomUUID(),ownerAccount,items,crystals,quoteHash,requestId:all.requestId,typeCount:1,totalQuantity:4,coins:20,createdAt:x.now()};
  const raw='INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)';
  x.run(raw,id,ownerAccount,ownerAccount,'sell',2,JSON.stringify({sale,requestId:former.requestId,quoteHash}),x.now());
  x.run(raw,previous.id,ownerAccount,ownerAccount,'sellAll',4,JSON.stringify({saleAll:previous}),x.now());
  x.run('INSERT INTO farm_bulk_sales VALUES(?,?,?,?,?,?,?,?,?)',previous.id,ownerAccount,all.requestId,quoteHash,4,20,4,JSON.stringify(previous),x.now());
  x.reopen();a.enter(5);
  a.buy();a.grow();const latest=a.state();
  const one=await a.http(former),many=await a.http(all);
  assert.equal(one.replayed,true);assert.equal(one.receiptId,id);assert.deepEqual(one.sale,sale);
  assert.equal(many.replayed,true);assert.deepEqual(many.saleAll,previous);
  for(const reply of [one,many]){assert.equal(reply.farm.produce[rice],14);summary(reply.farm,4);}
  for(const [body,paid] of [[former,one],[all,many]]){
    const found=await a.http({...body,checkOnly:true});
    assert.equal(found.checkOnly,true);assert.equal(found.replayed,true);
    assert.equal(found.receiptId,paid.receiptId);
    assert.deepEqual(found.sale??found.saleAll,paid.sale??paid.saleAll);
    assert.equal(found.farm.produce[rice],14);summary(found.farm,4);
  }
  assert.deepEqual(a.state(),latest);
  await a.http({...all,quoteHash:a.view().saleAllQuote.quoteHash},'FARM_SALE_REQUEST_CONFLICT');
  await a.http({...former,quoteHash:a.view().saleAllQuote.quoteHash},'FARM_SALE_REQUEST_CONFLICT');
  assert.deepEqual(a.state(),latest);
});

test('录像糯米 · 同数量不同批次旧报价无效，仓容、水晶上限、写入失败均整笔退回',t=>{
  const x=field(t),a=x.player();
  a.patch(f=>oldInventory(f,10));const initial=a.view(),bill=single(initial,3),all=bulk(initial);
  a.buy();a.act(bulk(initial));a.grow();
  const fresh=a.view();assert.equal(fresh.produce[rice],initial.produce[rice]);summary(fresh,0);
  assert.notEqual(fresh.saleAllQuote.quoteHash,initial.saleAllQuote.quoteHash);
  assert.throws(()=>a.act(bill),{code:'FARM_SALE_CHANGED'});
  assert.throws(()=>a.act(all),{code:'FARM_SALE_CHANGED'});
  a.patch(f=>{f.produce[rice]=LIFE_RULES.maxCropInventory-9;f.riceLegacyQuantity=6;});
  a.buy();const p=a.sow();x.tick(540000);const harvest={action:'harvest',...p},full=a.state();
  assert.throws(()=>a.act(harvest),{code:'PRODUCE_CAPACITY'});assert.deepEqual(a.state(),full);
  a.patch(f=>{f.produce[rice]=6;f.magicCrystals=LIFE_RULES.maxCrystals;});
  const grown=a.act(harvest).farm;summary(grown,6);assert.equal(grown.produce[rice],16);
  const split=single(grown,7),group=bulk(grown),maxed=a.state();
  for(const act of [split,group]){
    assert.throws(()=>a.act(act),{code:'CRYSTAL_CAPACITY'});assert.deepEqual(a.state(),maxed);
  }
  a.patch(f=>{f.magicCrystals=0;});
  x.db.exec("CREATE TRIGGER rice_not_saved BEFORE UPDATE ON farms BEGIN SELECT RAISE(ABORT,'rice save failed');END;");
  const baseline=a.state();
  for(const act of [split,group]){
    assert.throws(()=>a.act(act),/rice save failed/);assert.deepEqual(a.state(),baseline);
  }
  x.db.exec('DROP TRIGGER rice_not_saved');
  const paid=a.act(group);assert.equal(paid.saleAll.coins,40);assert.equal(paid.farm.produce[rice],0);summary(paid.farm,0);
  assert.deepEqual(x.db.prepare('PRAGMA foreign_key_check').all(),[]);
});
