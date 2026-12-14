import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {existsSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createStore} from '../server/store.mjs';
import {lifeCatalog,priorPlantingSeed} from '../server/life-catalog.mjs';
import harness from './farm-progress-harness.cjs';
import {fixture as httpFixture} from './helpers/farm-http-client-fixture.mjs';

const {farmMarketPages:pages,seeds,rules}=lifeCatalog();
const byId=id=>seeds.find(s=>s.id===id);
const grid=pages.map(page=>page.map(byId));

test('recorded shelves have 58 independent jars; 14 other stock keys remain usable outside them',()=>{
  const codes=grid.map(page=>page.map(s=>(s.variant==='ordinary'?1:-1)*Number(s.cropId.slice(-2))));
  assert.deepEqual(codes,[
    [1,25,2,22,-1,-22,-25,-2,16,3,-16,24],
    [12,-3,50,-24,23,4,17,-12,42,43,20,-50],
    [-23,-4,-17,-42,-43,-20,5,18,-5,6,13,-18],
    [-6,-13,7,19,-7,-19,8,14,29,-8,9,-14],
    [-29,-9,10,21,-10,-21,11,15,-11,-15]
  ]);
  const ids=new Set(pages.flat()),others=seeds.filter(s=>!ids.has(s.id));
  assert.equal(ids.size,58);assert.equal(others.length,14);
  assert.equal(others.filter(s=>s.researchOnly).length,1);
  assert.equal(byId('22000026').seedPrice,22);assert.equal(byId('22000026').yield,12);
  assert.equal(byId('22000026').sellPrice,2);
  for(const [index,rows] of grid.entries()){
    for(const [i,seed] of rows.entries()){
      assert.equal(seed.source.marketPage,index+1);
      assert.equal(seed.source.marketCell,'R'+(i<6?1:2)+'C'+(i%6+1));
      assert.ok(!seed.researchOnly && seed.marketLevel>=seed.level && seed.marketLevel<=20);
      assert.equal(seed.sellPrice,byId(seed.cropId).sellPrice);
      if(seed.jarImage||seed.variant==='multi')
        assert.ok(existsSync(new URL('../public'+(seed.jarImage||seed.image),import.meta.url)),seed.id);
      assert.equal(grid.flat().filter(s=>s.cropId===seed.cropId).length,2);
      if(!priorPlantingSeed(seed.id)){
        assert.equal(seed.variant,'multi');
        assert.ok(seed.yield*seed.sellPrice>=seed.seedPrice);
        assert.equal(seed.source.harvestXpConfirmedByVideo,seed.id==='seed-e2-corn-multi');
      }
    }
  }
  assert.equal(rules.xpLevels.length,20);
  assert.ok(rules.xpLevels.every((v,i,a)=>i? v>a[i-1] : v===0));
  assert.deepEqual(grid[0].filter(s=>s.marketLevel<=3).map(s=>s.name),
    ['棉花','糯米','草莓','爱心泡泡','多产棉花','多产爱心泡泡','多产糯米','多产草莓','点子草']);
  assert.deepEqual(grid[1].filter(s=>s.marketLevel<=5).map(s=>s.name),['斑竹','多产土豆','音乐花']);
  assert.deepEqual(grid[4].map(s=>s.seedPrice),[60,208,62,43,255,69,79,10,300,90]);
});

function setup(t){
  const root=mkdtempSync(join(tmpdir(),'farm-shelves-')),filename=join(root,'test.sqlite');
  let now=Date.UTC(2026,9,4,2),serial=7400000;
  const open=()=>createStore({filename,now:()=>now,accountNumber:()=>String(++serial)});
  let store=open();
  t.after(()=>{store.close();rmSync(root,{recursive:true,force:true});});
  function farmer(xp,stock={}){
    const {account}=store.createUser({name:'农场'+String.fromCharCode(65+serial%26),passwordHash:'scrypt$isolated-test'});
    store.getFarm(account);
    const db=new DatabaseSync(filename);
    try{
      const data=JSON.parse(db.prepare('SELECT data FROM farms WHERE account=?').get(account).data);
      db.prepare('UPDATE farms SET data=? WHERE account=?').run(JSON.stringify({...data,xp,seeds:stock}),account);
    }finally{db.close();}
    return body=>body?store.farmAction(account,body):store.getFarm(account).farm;
  }
  return {farmer,advance:ms=>{now+=ms;},reopen(){store.close();store=open();}};
}

test('every newly added multi seed buys, sows, receives care and harvests to the underlying product after reopen',t=>{
  const x=setup(t),extra=seeds.filter(s=>!priorPlantingSeed(s.id));
  assert.equal(extra.length,21);
  let act,balance;
  for(const [i,seed] of extra.entries()){
    if(i%7===0){act=x.farmer(5100);balance=3000;assert.equal(act().level,20);assert.equal(act().nextLevelXp,null);}
    const buy=act({action:'buy',seedId:seed.id,quantity:1});
    assert.equal(buy.profile.coins,balance-=seed.seedPrice);
    assert.equal(buy.farm.seeds[seed.id],1);
    const plot=act({action:'sow',plot:0,seedId:seed.id}).farm.plots[0];
    assert.equal(plot.readyAt-plot.plantedAt,seed.growthMs);
    assert.equal(plot.expectedYield,seed.expectedYield);
    const watered=act({action:'water',plot:0}).farm.plots[0];
    assert.ok(watered.readyAt<plot.readyAt);
    if(i%7===2)x.reopen();
    x.advance(watered.readyAt-plot.plantedAt);
    const harvest=act({action:'harvest',plot:0});
    assert.equal(harvest.harvest.seedId,seed.id);
    assert.equal(harvest.harvest.quantity,seed.yield+1);
    assert.equal(harvest.harvest.xp,seed.xp);
    assert.equal(harvest.farm.produce[seed.cropId],seed.yield+1);
    assert.equal(harvest.farm.produce[seed.id],undefined);
  }
});

test('market purchase locks do not lock older warehouse stock; the last multi jar opens at level 20',t=>{
  const x=setup(t),id='22000003',act=x.farmer(0,{[id]:1});
  assert.throws(()=>act({action:'buy',cropId:id}),{code:'CROP_LEVEL_REQUIRED'});
  assert.equal(act({action:'sow',cropId:id,plot:0}).farm.plots[0].cropId,id);
  const seedId=pages[4].at(-1),last=x.farmer(5099);
  assert.equal(last().level,19);
  assert.throws(()=>last({action:'buy',seedId}),{code:'CROP_LEVEL_REQUIRED'});
  assert.equal(x.farmer(5100)({action:'buy',seedId}).purchase.cost,90);
});

test('real client follows a task to page two and lets players browse the other shelves without writes',async t=>{
  const x=await httpFixture(t);x.setXp(x.a,100);
  const client=x.adapter(x.a),e=client.e;
  await client.drain();
  const {label}=harness,click=name=>label(e,name).click(),snapshot=x.snapshot();
  const page=()=>e.get('.farm-market-pages').textContent;
  const cells=()=>Array.from(e.get('.farm-market-grid').querySelectorAll('[data-crop]'));
  e.api.showMarket('seed-e2-potato-multi');
  assert.equal(page(),'◀2 / 5▶');
  assert.equal(e.get('.farm-market-target').dataset.crop,'seed-e2-potato-multi');
  assert.equal(cells()[2].getAttribute('aria-disabled'),'false');
  assert.equal(cells()[6].getAttribute('aria-disabled'),'true');
  click('上一页市场');
  const ids=[];
  for(let i=0;i<5;i++){
    assert.equal(page(),'◀'+(i+1)+' / 5▶');
    const grid=cells();
    assert.deepEqual(grid.map(node=>node.dataset.crop),pages[i]);
    for(const cell of grid){
      const picture=cell.querySelector('.farm-seed-jar').style.backgroundImage;
      assert.ok(picture.includes('/legacy/life/'),picture);
      const file=picture.match(/url\("([^"]+)"\)/)[1];
      assert.ok(existsSync(new URL('../public'+file,import.meta.url)),file);
      ids.push(file);
    }
    if(i<4)click('下一页市场');
  }
  assert.equal(new Set(ids).size,58);
  click('更多种子');assert.equal(page(),'◀1 / 2▶');
  const extra=cells();click('下一页市场');extra.push(...cells());
  assert.equal(new Set([...pages.flat(),...extra.map(n=>n.dataset.crop)]).size,72);
  for(const cell of extra){
    const file=byId(cell.dataset.crop).jarImage;
    assert.equal(cell.querySelector('.farm-seed-jar').style.backgroundImage,'url("'+file+'")');
    assert.ok(existsSync(new URL('../public'+file,import.meta.url)),file);
    ids.push(file);
  }
  assert.equal(new Set(ids).size,72);
  click('返回农贸市场');assert.equal(page(),'◀1 / 5▶');
  e.api.showMarket('22000026');assert.equal(e.get('.farm-market-target').dataset.crop,'22000026');
  assert.equal(e.requests.filter(r=>r.options?.method==='POST').length,0);
  assert.equal(x.snapshot(),snapshot);
});
