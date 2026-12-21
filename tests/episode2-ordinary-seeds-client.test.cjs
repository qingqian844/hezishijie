const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {DatabaseSync}=require('node:sqlite'),{createHash}=require('node:crypto');
const {setup,settle,label}=require('./farm-progress-harness.cjs');
const plain=value=>JSON.parse(JSON.stringify(value));
const posts=e=>e.requests.filter(request=>request.options?.method==='POST');
const oldOrdinaryIds=[
  '22000001','22000002','22000003','22000004','22000005','22000006','22000007','22000008','22000009','22000010','22000011',
  '22000012','22000013','22000014','22000015','22000016','22000017','22000018','22000019','22000020','22000021','22000022',
  '22000023','22000024','22000025','22000026','22000027','22000028','22000029','22000030','22000031','22000033','22000034',
  '22000035','22000036','22000037','22000042','22000043','22000044','22000048','22000049','22000050','22000051'
];
const ordinaryFacts=[
  ['22000012','斑竹','竹材',10,9,11,3,'bamboo'],
  ['22000023','南瓜','南瓜',30,15,16,5,'pumpkin'],
  ['22000004','水稻','水稻',24,18,10,2,'rice'],
  ['22000018','蘑菇伞','蘑菇伞',19,21,14,4,'umbrella'],
  ['22000020','炫彩花','炫彩花',30,15,15,4,'colorflower'],
  ['22000024','气球草','气球草',20,18,18,5,'balloongrass']
];
const multiFacts=[
  ['seed-e2-potato-multi','22000003',98,360,38,6,1,'potato'],
  ['seed-e2-pumpkin-multi','22000023',60,360,8,32,5,'pumpkin'],
  ['seed-e2-rice-multi','22000004',113,480,8,20,2,'rice'],
  ['seed-e2-apple-multi','22000005',105,300,8,24,3,'apple']
];
const runtime=key=>'/legacy/life/episode2/seed-ordinary-'+key+'-v1.png';
const catalog=async()=>(await import('../server/life-catalog.mjs')).lifeCatalog();
function findMarket(e,id){
  let card=e.get('[data-crop="'+id+'"]');
  while(!card&&!label(e,'下一页市场').disabled){label(e,'下一页市场').click();card=e.get('[data-crop="'+id+'"]');}
  assert.ok(card,'actual market card '+id);return card;
}
function beginBuy(e,id,quantity=1){
  assert.equal(e.api.showMarket(),true);findMarket(e,id).click();
  const input=e.get('.farm-purchase-input');assert.ok(input);input.value=String(quantity);input.emit('input');
  return e.get('.farm-purchase-confirm');
}
function count(e,id){
  e.api.close();e.api.showDrawer('seeds',null,id);
  return e.get('[data-crop="'+id+'"]')?.querySelector('.farm-seed-count').textContent??null;
}

// The unmodified shared harness evaluates public/legacy/local-farm.js itself.
// It consumes the actual exported catalog and real createStore/SQLite replies.
// This is VM DOM + server-state verification, not HTTP or visual acceptance.
async function fixture(t,{stock=false,multiStock=false,suppressMessage=false}={}){
  const {createStore}=await import('../server/store.mjs');
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'box-ordinary-seeds-client-'));
  const filename=path.join(directory,'world.sqlite');let time=Date.UTC(2026,9,7,8),serial=8700000;
  const store=createStore({filename,now:()=>time,accountNumber:()=>String(++serial)});
  let e;
  t.after(()=>{
    e?.scene('market');store.close();
    const target=path.resolve(directory);assert.equal(path.dirname(target),path.resolve(os.tmpdir()));
    assert.ok(path.basename(target).startsWith('box-ordinary-seeds-client-'));
    fs.rmSync(target,{recursive:true,force:true});
  });
  const actor=store.createUser({name:'隔离普通种子客户端',passwordHash:'scrypt$isolated-fixture-not-login'}).account;
  store.savePosition(actor,{scene:'farm',x:513,y:419,visitOwner:''});
  store.getFarm(actor);
  function inspect(fn){const db=new DatabaseSync(filename,{timeout:5000});try{return fn(db);}finally{db.close();}}
  // Only the new temporary fixture's unlock level is seeded directly. Its seed
  // stock, purchases, sowings, harvests and wallet changes use real store actions.
  inspect(db=>{
    const farm=JSON.parse(db.prepare('SELECT data FROM farms WHERE account=?').get(actor).data);
    farm.xp=680;db.prepare('UPDATE farms SET data=? WHERE account=?').run(JSON.stringify(farm),actor);
  });
  // Six concurrent plots need two real expansions on a new farm.
  if(stock&&multiStock)for(const plot of [4,5])store.farmAction(actor,{action:'openPlot',plot,bed:plot});
  if(stock)for(const [cropId]of ordinaryFacts)store.farmAction(actor,{action:'buy',cropId,quantity:3});
  if(multiStock)for(const [seedId]of multiFacts)store.farmAction(actor,{action:'buy',seedId,quantity:2});
  const c=store.lifeCatalog();e=setup({catalog:c});e.setProfile(store.getProfile(actor));
  function stored(){return inspect(db=>({
    profile:JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(actor).profile),
    farm:JSON.parse(db.prepare('SELECT data FROM farms WHERE account=?').get(actor).data)
  }));}
  function snapshot(){return inspect(db=>JSON.stringify(['users','farms','farm_receipts','farm_sowing_days','farm_planting_clocks'].map(table=>[table,db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()])));}
  async function drain(){
    for(let pass=0;pass<30;pass++){
      await settle();const pending=e.requests.filter(request=>!request.served);if(!pending.length)return;
      for(const request of pending){
        request.served=true;
        try{
          let result;
          if(request.url==='/api/life/catalog')result=store.lifeCatalog();
          else if(request.url==='/api/farm'&&!request.options?.method)result=store.getFarm(actor);
          else if(request.url==='/api/farm/action'&&request.options?.method==='POST')result=store.farmAction(actor,plain(request.options.body));
          else assert.fail('unexpected actual client request '+request.url);
          request.reply=result;
          // A legacy ordinary acknowledgement may omit the optional message;
          // only that display field is suppressed in its dedicated fallback test.
          request.resolve(suppressMessage&&request.options?.method==='POST'?{...result,message:undefined}:result);
        }catch(error){request.error=error;request.reject(error);}
        await settle();
      }
    }
    assert.fail('unexpected unbounded request chain');
  }
  await drain();assert.equal(e.profile.account,actor);
  assert.equal(e.requests.find(request=>request.url==='/api/farm').reply.farm.level,10);
  async function buy(id,quantity){
    const before=posts(e).length;beginBuy(e,id,quantity).click();assert.equal(posts(e).length,before+1);
    const request=posts(e).at(-1);await drain();assert.equal(request.error,undefined);label(e,'去农场仓库').click();return request;
  }
  async function sow(id,plot){
    const row=c.seeds.find(seed=>seed.id===id);assert.ok(row);e.api.close();e.api.showDrawer('seeds',plot,id);
    const control=label(e,'播种'+row.name);assert.ok(control);assert.equal(control.disabled,false);
    const before=posts(e).length;control.click();assert.equal(posts(e).length,before+1);
    const request=posts(e).at(-1);await drain();assert.equal(request.error,undefined);return request;
  }
  return {e,c,store,actor,stored,snapshot,drain,buy,sow,advance:milliseconds=>time+=milliseconds};
}

test('final actual catalog preserves 43 ordinary stock keys, six evidenced facts, bamboo product name and four multi contracts',async()=>{
  const c=await catalog();assert.equal(c.crops.length,43);assert.equal(c.seeds.length,72);
  const ordinary=c.seeds.filter(row=>row.variant==='ordinary');assert.equal(ordinary.length,43);
  assert.deepEqual(ordinary.map(row=>row.id),c.crops.map(row=>row.id));assert.equal(new Set(c.seeds.map(row=>row.id)).size,72);
  assert.deepEqual(ordinary.map(row=>row.id).sort(),oldOrdinaryIds);assert.deepEqual(c.crops.slice(0,4).map(row=>row.id),['22000002','22000001','22000004','22000005']);
  for(const row of ordinary){assert.equal(row.seedId,row.id);assert.equal(row.cropId,row.id);assert.equal(row.source.legacyStockKeyPreserved,true);}
  for(const [id,seedName,productName,price,minutes,xp,level]of ordinaryFacts){
    const seed=c.seeds.find(row=>row.id===id),product=c.crops.find(row=>row.id===id);
    assert.equal(seed.name,seedName);assert.equal(product.name,productName);
    for(const row of [seed,product]){
      assert.equal(row.seedPrice,price);assert.equal(row.growthMs,minutes*60000);assert.equal(row.yield,id==='22000024'?12:2);
      assert.equal(row.xp,xp);assert.equal(row.level,level);assert.equal(row.expectedYield,id==='22000024'?12:null);
      assert.equal(row.source.seedPriceConfirmedByVideo,true);assert.equal(row.source.growthConfirmedByVideo,true);
      assert.equal(row.source.seedSkuRecovered,false);assert.equal(row.source.yieldForecastConfirmedByVideo,id==='22000024');
      assert.equal(row.source.harvestXpConfirmedByVideo,id==='22000024');assert.equal(row.source.unlockLevelConfirmedByVideo,false);
      assert.equal(row.source.expectedYield,row.expectedYield);assert.equal(row.source.harvestXp,id==='22000024'?18:null);
      for(const key of ['historicalSeedSku','historicalSeedToProductMapping','requiredFarmLevel'])assert.equal(row.source[key],null,key);
    }
  }
  for(const [id,cropId,price,minutes,yieldValue,xp,level,key]of multiFacts){
    const row=c.seeds.find(seed=>seed.id===id);assert.equal(row.variant,'multi');assert.equal(row.cropId,cropId);
    assert.equal(row.seedPrice,price);assert.equal(row.growthMs,minutes*60000);assert.equal(row.yield,yieldValue);assert.equal(row.xp,xp);assert.equal(row.level,level);
    assert.equal(row.expectedYield,key==='potato'?38:null);assert.equal(row.source.harvestXpConfirmedByVideo,key==='potato');assert.equal(row.image,'/legacy/life/episode2/seed-multi-'+key+'-v1.png');
  }
});

test('six actual market cards use their own PNG, seed name, price and time, while hover/focus show unknown original yield/XP without writes',async t=>{
  const x=await fixture(t),{e}=x,before=x.snapshot(),seen=new Set();
  for(const [id,seedName,,price,minutes,,,key]of ordinaryFacts){
    e.api.showMarket();const card=findMarket(e,id);
    assert.equal(card.querySelector('.farm-market-item-name').textContent,seedName+'种子');
    assert.equal(card.getAttribute('aria-label'),'购买'+seedName+'种子');
    assert.equal(card.querySelector('.farm-market-price').textContent,price+' 盒币');
    assert.equal(card.querySelector('.farm-market-growth').textContent,minutes+' 分钟');
    assert.equal(card.querySelector('.farm-seed-jar').style.backgroundImage,'url("'+runtime(key)+'")');
    const image=fs.readFileSync(path.join(__dirname,'../public',runtime(key)));
    assert.deepEqual([...image.subarray(0,8)],[137,80,78,71,13,10,26,10]);assert.ok(image.readUInt32BE(16)>0);assert.ok(image.readUInt32BE(20)>0);
    seen.add(createHash('sha256').update(image).digest('hex'));
    card.emit('pointerenter');const info=card.querySelector('.farm-market-info');assert.equal(info.hidden,false);
    assert.equal(info.querySelector('.farm-market-info-name').textContent,seedName+'种子');
    assert.match(info.textContent,id==='22000024'?/预计产量：12/:/预计产量：—/);assert.match(info.textContent,id==='22000024'?/收获经验：18/:/收获经验：—/);
    card.emit('pointerleave');assert.equal(info.hidden,true);card.focus();card.emit('focus');assert.equal(e.document.activeElement,card);assert.equal(info.hidden,false);
    card.emit('blur');assert.equal(info.hidden,true);
  }
  assert.equal(seen.size,6,'six separate runtime image files');assert.equal(posts(e).length,0);assert.equal(x.snapshot(),before);
  while(!label(e,'下一页市场').disabled)label(e,'下一页市场').click();assert.equal(e.get('.farm-market-pages').textContent,'◀5 / 5▶');
});

test('all six ordinary purchase dialogs keep cropId only and adopt actual SQLite debit, stock, seed names and warehouse art',async t=>{
  const x=await fixture(t,{multiStock:true}),{e}=x;let coins=x.stored().profile.coins;
  const multiBefore=Object.fromEntries(multiFacts.map(([id])=>[id,x.stored().farm.seeds[id]]));
  for(const [id,seedName,,price,minutes,,,key]of ordinaryFacts){
    const confirm=beginBuy(e,id,3);assert.equal(e.get('.farm-dialog-title').textContent,seedName+'种子');
    const detail=e.get('.farm-purchase-detail').textContent;
    assert.match(detail,new RegExp('成长时间'+minutes+' 分钟'));assert.match(detail,new RegExp('名称'+seedName+'种子'));assert.match(e.get('.farm-purchase-yield').textContent,id==='22000024'?/预计产量：12/:/预计产量：—/);
    assert.equal(e.get('.farm-purchase-cost').textContent,String(price*3));
    assert.equal(e.get('.farm-seed-jar').style.backgroundImage,'url("'+runtime(key)+'")');
    const before=posts(e).length;confirm.click();assert.equal(posts(e).length,before+1);assert.equal(e.profile.coins,coins);
    const request=posts(e).at(-1);assert.deepEqual(plain(request.options.body),{action:'buy',cropId:id,quantity:3});assert.equal(request.options.adoptProfile,false);
    await x.drain();assert.equal(request.error,undefined);coins-=price*3;
    assert.deepEqual(request.reply.purchase,{cropId:id,quantity:3,cost:price*3});assert.equal(request.reply.profile.coins,coins);
    assert.equal(e.profile.coins,coins);assert.equal(x.stored().profile.coins,coins);assert.equal(x.stored().farm.seeds[id],3);
  label(e,'去农场仓库').click();
    const slot=e.get('[data-crop="'+id+'"]');assert.ok(slot);assert.equal(slot.getAttribute('aria-pressed'),'true');
    assert.equal(slot.querySelector('.farm-seed-name').textContent,seedName+'种子');assert.equal(slot.querySelector('.farm-seed-count').textContent,'3');
    assert.equal(slot.querySelector('.farm-seed-jar').style.backgroundImage,'url("'+runtime(key)+'")');
    assert.match(e.get('.farm-price').textContent,new RegExp(price+' 盒币/颗'));assert.ok(label(e,'购买'+seedName+'种子'));assert.ok(label(e,'播种'+seedName));
    assert.match(e.get('.farm-notice').textContent,new RegExp(seedName+'种子'));
    for(const [multiId]of multiFacts)assert.equal(x.stored().farm.seeds[multiId],multiBefore[multiId]);
    assert.deepEqual(x.stored().farm.produce,{});
  }
  assert.equal(posts(e).length,6);
});

test('all six ordinary sow controls consume only the existing ordinary key and render the seed name with the new real timer',async t=>{
  const x=await fixture(t,{stock:true,multiStock:true}),{e}=x,coins=x.stored().profile.coins;
  for(let index=0;index<ordinaryFacts.length;index++){
    const [id,seedName,,price,minutes,xp]=ordinaryFacts[index],request=await x.sow(id,index),plot=request.reply.farm.plots[index];
    assert.deepEqual(plain(request.options.body),{action:'sow',plot:index,cropId:id});assert.equal(request.options.body.seedId,undefined);
    assert.deepEqual(request.reply.planting,{plot:index,cropId:id,plantedAt:plot.plantedAt});assert.equal(plot.seedId,undefined);assert.equal(plot.cropId,id);
    assert.equal(plot.readyAt-plot.plantedAt,minutes*60000);assert.equal(plot.growthRules.growthMs,minutes*60000);assert.equal(plot.growthRules.yield,id==='22000024'?12:2);assert.equal(plot.growthRules.xp,xp);
    assert.equal(x.stored().farm.seeds[id],2);assert.equal(x.stored().farm.plots[index].cropId,id);assert.equal(x.stored().farm.plots[index].readyAt,plot.readyAt);
    assert.equal(e.profile.coins,coins);assert.equal(x.stored().profile.coins,coins);assert.equal(count(e,id),'2');
    e.api.close();const bed=e.get('[data-plot="'+index+'"]');assert.match(bed.getAttribute('aria-label'),new RegExp(seedName));
    bed.click();assert.equal(e.get('.farm-dialog-title').textContent,seedName);assert.match(e.get('.farm-notice').textContent,new RegExp('种下了'+seedName));
    for(const [multiId]of multiFacts)assert.equal(x.stored().farm.seeds[multiId],2);
    assert.deepEqual(x.stored().farm.produce,{});
  }
  assert.equal(posts(e).length,6);
});

test('bamboo harvest and product warehouse remain bamboo material and a quoted single-item sale credits the product price',async t=>{
  const x=await fixture(t,{stock:true}),{e}=x,id='22000012',product=x.c.crops.find(row=>row.id===id),coins=x.stored().profile.coins;
  await x.sow(id,0);const plantedAt=x.stored().farm.plots[0].plantedAt;x.advance(540000);e.api.refresh();await x.drain();e.get('[data-plot="0"]').click();
  assert.equal(e.get('.farm-dialog-title').textContent,'斑竹');const harvest=label(e,'收获竹材');assert.ok(harvest);harvest.click();await x.drain();
  const harvested=posts(e).at(-1);assert.equal(harvested.error,undefined);assert.deepEqual(plain(harvested.options.body),{action:'harvest',plot:0,cropId:id,plantedAt});
  assert.equal(harvested.reply.harvest.cropId,id);assert.equal(harvested.reply.harvest.quantity,2);assert.equal(x.stored().farm.produce[id],2);assert.equal(x.stored().farm.seeds[id],2);
  e.api.close();e.api.showDrawer('produce',null,id);const slot=e.get('[data-crop="'+id+'"]');assert.ok(slot);
  assert.equal(slot.querySelector('.farm-seed-name').textContent,'竹材');assert.equal(slot.querySelector('.farm-seed-count').textContent,'2');
  slot.click();assert.equal(label(e,'出售斑竹'),undefined);const sell=label(e,'出售竹材');assert.ok(sell);sell.click();await x.drain();
  const sold=posts(e).at(-1);assert.equal(sold.error,undefined);const {quoteHash,requestId}=sold.options.body;
  assert.deepEqual(plain(sold.options.body),{action:'sell',cropId:id,quantity:1,quoteHash,requestId});
  assert.match(quoteHash,/^[a-f0-9]{64}$/);assert.match(requestId,/^[a-f0-9-]{36}$/);
  assert.equal(sold.reply.requestId,requestId);assert.equal(sold.reply.replayed,false);assert.equal(sold.reply.quoteHash,quoteHash);
  assert.equal(e.get('.farm-sold-coins').textContent,String(product.sellPrice));
  assert.match(e.get('.farm-sale-feedback').textContent,/竹材/);assert.doesNotMatch(e.get('.farm-sale-feedback').textContent,/斑竹/);
  label(e,'知道了').click();
  assert.deepEqual(sold.reply.sale,{cropId:id,quantity:1,coins:product.sellPrice});assert.equal(x.stored().profile.coins,coins+product.sellPrice);
  assert.equal(e.profile.coins,coins+product.sellPrice);assert.equal(x.stored().farm.produce[id],1);assert.equal(x.stored().farm.seeds[id],2);
  assert.equal(e.get('.farm-seed-count').textContent,'1');
});

test('an actual ordinary receipt without its optional message still uses bamboo seed names for buy and sow fallbacks',async t=>{
  const x=await fixture(t,{suppressMessage:true}),{e}=x;await x.buy('22000012',2);
  assert.equal(e.get('.farm-notice').textContent,'买好了斑竹种子');assert.equal(count(e,'22000012'),'2');
  await x.sow('22000012',0);assert.equal(e.get('.farm-notice').textContent,'种下了斑竹');assert.equal(count(e,'22000012'),'1');
  assert.equal(x.stored().profile.coins,2980);assert.equal(e.profile.coins,2980);
});

test('four existing multi market and actual buy/sow paths keep independent stock, prices, durations, sourced forecast/XP and frozen jar bytes',async t=>{
  const x=await fixture(t),{e}=x;let coins=3000;
  const jarHashes=require('./helpers/farm-jar-hashes.cjs');
  for(let index=0;index<multiFacts.length;index++){
    const [id,cropId,price,minutes,yieldValue,xp,,key]=multiFacts[index],row=x.c.seeds.find(seed=>seed.id===id);
    e.api.showMarket();const card=findMarket(e,id);assert.equal(card.querySelector('.farm-market-price').textContent,price+' 盒币');assert.equal(card.querySelector('.farm-market-growth').textContent,minutes+' 分钟');
    card.emit('focus');assert.match(card.querySelector('.farm-market-info').textContent,key==='potato'?/预计产量：38/:/预计产量：—/);assert.match(card.querySelector('.farm-market-info').textContent,key==='potato'?/收获经验：6/:/收获经验：—/);
    assert.equal(card.querySelector('.farm-seed-jar').style.backgroundImage,'url("'+row.image+'")');
    const bytes=fs.readFileSync(path.join(__dirname,'../public',row.image));assert.equal(createHash('sha256').update(bytes).digest('hex'),jarHashes[key]);
    const bought=await x.buy(id,2);coins-=price*2;assert.deepEqual(plain(bought.options.body),{action:'buy',seedId:id,quantity:2});assert.equal(e.profile.coins,coins);
    assert.deepEqual(bought.reply.purchase,{cropId,seedId:id,quantity:2,cost:price*2});assert.equal(x.stored().farm.seeds[id],2);assert.equal(x.stored().farm.seeds[cropId],undefined);
    const planted=await x.sow(id,index),plot=planted.reply.farm.plots[index];assert.deepEqual(plain(planted.options.body),{action:'sow',plot:index,seedId:id});
    assert.equal(plot.seedId,id);assert.equal(plot.cropId,cropId);assert.equal(plot.readyAt-plot.plantedAt,minutes*60000);
    assert.equal(plot.growthRules.yield,yieldValue);assert.equal(plot.growthRules.xp,xp);assert.equal(x.stored().farm.seeds[id],1);assert.equal(x.stored().farm.seeds[cropId],undefined);
    assert.equal(count(e,id),'1');assert.deepEqual(x.stored().farm.produce,{});
  }
  assert.equal(posts(e).length,8);assert.equal(x.stored().profile.coins,coins);assert.equal(e.profile.coins,coins);
});
