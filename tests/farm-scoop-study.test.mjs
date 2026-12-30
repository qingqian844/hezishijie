import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {Readable} from 'node:stream';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {FARM_SEEDS,LIFE_RULES,lifeCatalog} from '../server/life-catalog.mjs';
import {FARM_MARKET_PAGES} from '../server/farm-video-market.mjs';
import {createStarStudy} from '../server/farm-star-study.mjs';
import {centerView,createSeedCenter} from '../server/farm-seed-center.mjs';

const berry='22000002',scoop='22000049',snow='22000048';
const start=(card,server=1)=>({action:'startSeedStudy',server,requestId:randomUUID(),confirmed:true,
  recipeId:card.recipeId,studyVersion:1,quoteHash:card.quoteHash});
const trade=(card,server=1)=>({...start(card,server),action:'exchangeStudiedSeeds',studyId:card.id,round:card.exchanged});

function field(t){
  let n=7544200,time=Date.parse('2026-07-18T01:00:00Z');
  const live=new Map(),now=()=>time,tick=ms=>time+=ms;
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++n),
    getLiveActor:(a,c)=>live.get(a)?.sessionId===c?.sessionId?live.get(a):null});
  t.after(()=>store.close());
  const api=createApi({store,now,rateLimits:false});
  function player(name){
    const {account}=store.createUser({name,passwordHash:'scrypt$memory-farm-study'});
    const ctx=store.createSession(account);
    function enter(server=1,scene='farm',owner=account){
      store.savePosition(account,{scene,server,visitOwner:owner});
      live.set(account,{account,scene,server,owner,sessionId:ctx.sessionId});
    }
    function login(server=1){
      store.deleteSession('box_session='+ctx.token);Object.assign(ctx,store.createSession(account));enter(server);
    }
    enter();
    const act=b=>store.farmAction(account,b,ctx);
    const garage=b=>store.garageAction(account,b,ctx);
    const read=()=>store.getFarm(account).farm;
    const card=()=>read().seedCenter.scoop;
    const coins=()=>store.getProfile(account).coins;
    const buy=(seedId,quantity=1)=>act({action:'buy',seedId,quantity});
    function grow(seedId){
      const f=read();if(!f.plots[0].sowRemaining)tick(f.sowing.nextResetAt-now()+1);
      const p=act({action:'sow',plot:0,seedId}).farm.plots[0];
      assert.ok(p.readyAt>now());tick(p.readyAt-now());
      return act({action:'harvest',plot:0,cropId:p.cropId,plantedAt:p.plantedAt});
    }
    async function http(body){
      const raw=Buffer.from(JSON.stringify(body));
      const req=Object.assign(Readable.from([raw]),{method:'POST',url:'/api/farm/action',
        socket:{remoteAddress:'127.0.0.1'},headers:{host:'local.invalid',origin:'http://local.invalid',
          cookie:'box_session='+ctx.token,'content-type':'application/json','content-length':String(raw.length)}});
      let status,value;
      await api(req,{writeHead(n){status=n;},end(v){value=JSON.parse(v);this.writableEnded=true;}});
      return {status,value};
    }
    return {account,ctx,enter,login,act,read,card,coins,buy,grow,garage,http};
  }
  const a=player('草莓田主'),b=player('蝶园好友');
  store.respondFriend(b.account,store.requestFriend(a.account,b.account).request.id,'accept');
  function crop(){
    a.buy(berry);a.grow(berry);
    a.act({action:'sell',cropId:berry,quantity:7});
  }
  function collect(){
    const id=a.act({action:'summonButterfly',kind:'blue',requestId:randomUUID()}).butterfly.id;
    const trip=a.act({action:'butterfly',butterflyId:id,owner:b.account}).farm.pollen.flights.find(f=>f.id===id);
    tick(trip.expiresAt-now());
    const r=a.act({action:'collectPollen',butterflyId:id});assert.equal(r.pollenHarvest.gains.white,2);
    return r;
  }
  return {store,a,b,live,now,tick,crop,collect};
}

test('冰淇淋球 · 从新农场收草莓、放灰蝶取白粉、定时研发到分次换种，原五张及满天星独立',async t=>{
  const {a,b,store,crop,collect,tick}=field(t);
  const initial=a.read(),book=initial.seedCenter,plan=a.card();
  assert.equal(book.level,1);assert.equal(book.cards.length,5);assert.ok(book.cards.every(c=>c.phase==='locked'));
  assert.equal(initial.starStudy.phase,'idle');assert.equal(plan.phase,'idle');
  assert.deepEqual([plan.recipeId,plan.level,plan.produceId,plan.produce,plan.crystals,plan.coins,
    plan.durationMs,plan.pollen,plan.pollenCost,plan.seedId,plan.seeds],['study-scoop',1,berry,1,1,170,45000,'white',1,scoop,1]);
  assert.equal(lifeCatalog().recipes.some(r=>r.id===plan.recipeId),false);
  assert.equal(store.getFarm(b.account,a.account).farm.seedCenter,undefined);
  assert.throws(()=>a.act(start(plan)),{code:'SEED_STUDY_PRODUCE'});
  crop();collect();const before=a.read(),coins=a.coins();
  assert.equal(before.level,1);assert.equal(before.produce[berry],2);
  const request=start(plan);
  const pair=await Promise.all([a.http(request),a.http(request)]);
  assert.deepEqual(pair.map(p=>p.status),[200,200]);
  assert.deepEqual(pair.map(p=>p.value.replayed).sort(),[false,true]);
  assert.deepEqual(pair[0].value.centerReceipt,pair[1].value.centerReceipt);
  const job=a.card();assert.equal(job.phase,'research');assert.equal(job.readyAt-job.startedAt,45000);
  assert.equal(a.read().magicCrystals,before.magicCrystals-1);assert.equal(a.coins(),coins-170);
  assert.equal(a.read().produce[berry],1);assert.equal(a.read().seeds[snow],undefined);
  assert.throws(()=>a.act(start(job)),{code:'SEED_STUDY_STARTED'});
  tick(44999);const next=trade(job);assert.throws(()=>a.act(next),{code:'SEED_STUDY_EARLY'});
  tick(1);assert.equal(a.card().phase,'ready');
  const two=await Promise.all([a.http(next),a.http({...next,requestId:randomUUID()})]);
  assert.deepEqual(two.map(r=>r.status).sort(),[200,409]);
  const paid=two.find(r=>r.status===200).value;
  assert.equal(paid.centerReceipt.round,0);assert.equal(paid.centerReceipt.total,1);
  assert.equal(a.read().pollen.stock.white,1);
  assert.throws(()=>a.act({action:'sow',plot:0,seedId:scoop}),{code:'CROP_LEVEL_REQUIRED'});
  const again=a.act(trade(a.card()));
  assert.equal(again.farm.seeds[scoop],2);assert.equal(again.farm.pollen.stock.white,0);
  assert.throws(()=>a.act(trade(a.card())),{code:'POLLEN_REQUIRED'});
  const check=a.act({...next,requestId:paid.requestId});
  assert.equal(check.replayed,true);assert.deepEqual(check.centerReceipt,paid.centerReceipt);
  assert.equal(check.farm.seeds[scoop],2);assert.equal(check.farm.seedCenter.scoop.exchanged,2);
  assert.equal(a.read().seedCenter.level,1);assert.deepEqual(a.read().seedCenter.cards,book.cards);
  assert.deepEqual(a.read().starStudy,initial.starStudy);
});

test('冰淇淋球 · 旧第二页十二格未替换，雪花仍按原价与等级买，农场升级后用自产两球换甜筒车',t=>{
  const {a,crop,collect,tick}=field(t);
  assert.deepEqual(FARM_MARKET_PAGES[1],['22000012','seed-e2-potato-multi','22000050','seed-e2-balloongrass-multi',
    '22000023','22000004','22000017','seed-e2-bamboo-multi','22000042','22000043','22000020','seed-e2-musicflower-multi']);
  const snowCard=FARM_SEEDS.find(s=>s.id===snow);
  assert.equal(snowCard.level,5);assert.throws(()=>a.buy(snow),{code:'CROP_LEVEL_REQUIRED'});
  crop();collect();a.act(start(a.card()));tick(45000);
  const old=trade(a.card());a.act(old);a.act(trade(a.card()));
  const firstDay=a.read().sowing.day;
  // Actual daily plot limits and level gates, no profile edits or substitute produce.
  const rice='22000025',multi='seed-e2-glutinous-multi';
  a.buy(rice,2);a.grow(rice);a.grow(rice);
  // 新植普通糯米各 6 经验。旧株两盆升三级的原路线另在 farm-rice.test.mjs 沿用。
  assert.equal(a.read().level,2);assert.equal(a.read().xp,15);
  assert.throws(()=>a.buy(multi),{code:'CROP_LEVEL_REQUIRED'});
  a.buy(rice,3);for(let i=0;i<3;i++)a.grow(rice);
  assert.equal(a.read().xp,33);assert.equal(a.read().level,3);
  a.buy(multi,14);for(let i=0;i<14;i++)a.grow(multi);
  assert.notEqual(a.read().sowing.day,firstDay);assert.equal(a.read().level,9);
  a.login();const balance=a.coins();
  a.buy(snow);assert.equal(a.coins(),balance-snowCard.seedPrice);
  assert.equal(a.read().seeds[snow],1);assert.equal(a.read().seeds[scoop],2);
  const cone={action:'exchangeCar',carId:'41000100',energy:0,scoops:2};
  a.enter(1,'garage');a.garage({action:'claimStarter'});
  assert.throws(()=>a.garage(cone),{code:'GARAGE_SCOOPS_REQUIRED'});
  a.enter();
  const harvest=a.grow(scoop);assert.equal(harvest.harvest.quantity,2);
  const snapshot=harvest.farm.saleAllQuote.quoteHash,coins=a.coins();
  assert.equal(a.read().produce[scoop],2);assert.equal(a.read().seeds[scoop],1);
  a.enter(1,'garage');
  const deal=a.garage(cone);assert.equal(deal.exchange.replayed,false);
  assert.equal(deal.exchange.car.name,'冰淇淋甜筒');assert.equal(deal.garage.energy,5000);
  const repeat=a.garage(cone);assert.equal(repeat.exchange.replayed,true);
  assert.equal(repeat.exchange.car.instanceId,deal.exchange.car.instanceId);assert.equal(a.coins(),coins);
  a.enter();const after=a.read();
  assert.equal(after.produce[scoop],0);assert.equal(after.seeds[scoop],1);assert.equal(after.seeds[snow],1);
  assert.notEqual(after.saleAllQuote.quoteHash,snapshot);
  const prior=a.act(old);assert.equal(prior.replayed,true);assert.equal(prior.farm.seeds[scoop],1);
  assert.equal(prior.farm.produce[scoop],0);
});

test('冰淇淋球 · 核对场景、归属、站台、研究批次与票据，换站刷新可续，原收据不能换商品',t=>{
  const {a,b,live,tick,crop,collect}=field(t);
  crop();collect();const task=start(a.card()),before=a.coins();
  for(const extra of [{quoteHash:'wrong'},{studyVersion:2}])
    assert.throws(()=>a.act({...task,...extra}),{code:'SEED_STUDY_QUOTE'});
  assert.throws(()=>a.act({...task,confirmed:false}),{code:'SEED_STUDY_INPUT'});
  assert.throws(()=>a.act({...task,seeds:100}),{code:'UNKNOWN_FIELD'});
  a.enter(1,'farm',b.account);assert.throws(()=>a.act(task),{code:'SEED_STUDY_ROOM'});
  a.enter(1,'garage');assert.throws(()=>a.act(task),{code:'SEED_STUDY_ROOM'});
  a.enter();live.get(a.account).teamId=4;assert.throws(()=>a.act(task),{code:'SEED_STUDY_ROOM'});
  a.enter();live.get(a.account).sessionId=randomUUID();assert.throws(()=>a.act(task),{code:'SEED_STUDY_ROOM'});
  a.enter();assert.equal(a.coins(),before);
  const made=a.act(task);
  assert.throws(()=>a.act({...task,recipeId:'study-pudding'}),{code:'SEED_STUDY_CONFLICT'});
  const tradeOne=trade(a.card());
  a.login(8);tick(45000);
  assert.throws(()=>a.act(task),{code:'SEED_STUDY_ROOM'});
  assert.throws(()=>a.act(tradeOne),{code:'SEED_STUDY_ROOM'});
  assert.throws(()=>a.act({...task,server:8}),{code:'SEED_STUDY_CONFLICT'});
  const pay=trade(a.card(),8);
  assert.throws(()=>a.act({...pay,studyId:randomUUID()}),{code:'SEED_STUDY_CHANGED'});
  assert.throws(()=>a.act({...pay,round:1}),{code:'SEED_STUDY_CHANGED'});
  const receipt=a.act(pay);assert.equal(receipt.farm.seeds[scoop],1);
  a.login(8);assert.equal(a.act(pay).replayed,true);
  assert.throws(()=>a.act({...pay,round:1}),{code:'SEED_STUDY_CONFLICT'});
  a.enter();const old=a.act(task);
  assert.equal(old.replayed,true);assert.deepEqual(old.centerReceipt,made.centerReceipt);
  assert.equal(old.farm.seedCenter.scoop.exchanged,1);assert.equal(old.farm.pollen.stock.white,1);
  assert.equal(a.coins(),before-170);
  assert.throws(()=>a.act(pay),{code:'SEED_STUDY_ROOM'});
});

test('冰淇淋球 · 赛事期间按原采粉结算，随后研发、花粉换种及核单不扣翼也不多发翼',t=>{
  const {a,store,crop,collect,tick,now}=field(t);
  const sports=()=>store.getSports(a.account,a.ctx).sports;
  a.enter(1,'1','');
  const current=sports();
  store.sportsAction(a.account,{action:'join',answers:[3,2,1],ticket:current.ticket,requestId:randomUUID()},a.ctx);
  tick(current.wings.now.week+5*86400000+3600000-now());a.login();
  const score=()=>sports().wings.now.matches.find(m=>m.id==='pollen').me;
  crop();const picked=collect();assert.ok(picked.pollenHarvest.sports);
  const after=score();assert.ok(after.points>0);
  a.act(start(a.card()));tick(45000);
  const cmd=trade(a.card());a.act(cmd);assert.equal(a.act(cmd).replayed,true);
  assert.deepEqual(score(),after);assert.equal(a.read().pollen.stock.white,1);
});

function lab(t){
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec('CREATE TABLE farm_receipts(id TEXT PRIMARY KEY,actor TEXT,owner TEXT,action TEXT,crystal_delta INTEGER,detail TEXT,created_at INTEGER)');
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  const star=createStarStudy({db,one,run,maxSeeds:LIFE_RULES.maxCropInventory});
  const study=createSeedCenter({db});
  const data={produce:{[berry]:2,'22000016':2,'22000025':1,'22000004':1,'22000001':1},seeds:{[scoop]:3,[snow]:2},
    pollen:{white:2,red:1,purple:1,three:1,five:1,seven:1},magicCrystals:7};
  const p={account:'7512450',server:1,coins:3000};
  let time=2000000000000;
  const send=b=>(b.action.includes('Star')?star:study)(p,data,b,time,randomUUID());
  return {data,p,send,tick:n=>time+=n,view:()=>centerView(data,time),
    snap:()=>JSON.stringify([data,p,one('SELECT COUNT(*) AS n FROM farm_receipts').n])};
}

test('冰淇淋球 · 并行满天星、全部五款旧配方依序解锁，独立库存与等级，旧白粉共用并准确扣减',t=>{
  const {data,send,tick,view}=lab(t);
  const original=view().cards;
  const star={action:'startStarStudy',requestId:randomUUID(),studyVersion:1};
  send(star);send(start(view().scoop));tick(45000);
  send(trade(view().scoop));
  assert.equal(data.seeds[scoop],4);assert.equal(data.seeds[snow],2);
  assert.equal(data.seedResearch,undefined);assert.equal(view().level,1);
  assert.ok(view().cards.every(c=>c.phase==='locked'));
  assert.throws(()=>send(start(original[0])),{code:'SEED_STUDY_LEVEL'});
  tick(1800000-45000);assert.equal(view().level,2);
  send({action:'exchangeStarSeeds',requestId:randomUUID(),studyVersion:1,studyId:data.starStudy.id,round:0});
  assert.equal(data.seeds['22000026'],6);assert.equal(data.pollen.white,0);
  assert.throws(()=>send(trade(view().scoop)),{code:'POLLEN_REQUIRED'});
  for(const [i,old] of original.entries()){
    assert.equal(view().cards[i].phase,'idle');
    assert.equal(old.quoteHash,lifeCatalog().recipes.find(r=>r.id===old.recipeId).quoteHash);
    send(start(old));tick(old.durationMs-1);assert.equal(view().cards[i].phase,'research');
    tick(1);assert.equal(view().level,i+3);send(trade(view().cards[i]));
    assert.equal(data.seeds[old.seedId],1);
  }
  assert.deepEqual(Object.keys(data.seedResearch),original.map(c=>c.recipeId));
  assert.equal(view().level,7);assert.equal(view().scoop.exchanged,1);
  const saved=structuredClone(data);delete saved.scoopStudy;
  const legacy=centerView(saved,Number.MAX_SAFE_INTEGER);
  assert.equal(legacy.scoop.phase,'idle');assert.deepEqual(legacy.cards,view().cards);
  assert.equal(saved.seeds[scoop],4);assert.equal(saved.seeds[snow],2);
});

test('冰淇淋球 · 费用不足、错配方、缺货及满仓不扣料，释放一格后原请求可用一次',t=>{
  const {data,p,send,view,tick,snap}=lab(t);
  function reject(b,code){
    const before=snap();assert.throws(()=>send(b),{code});assert.equal(snap(),before);
  }
  const body=start(view().scoop);
  data.magicCrystals=0;reject(body,'CRYSTALS_REQUIRED');
  data.magicCrystals=1;p.coins=169;reject(body,'INSUFFICIENT_FUNDS');
  p.coins=170;reject({...body,quoteHash:view().cards[0].quoteHash},'SEED_STUDY_QUOTE');
  send(body);assert.equal(data.magicCrystals,0);assert.equal(p.coins,0);
  tick(45000);
  const pay=trade(view().scoop);
  data.seeds[scoop]=LIFE_RULES.maxCropInventory;
  reject(pay,'SEED_CAPACITY');
  data.seeds[scoop]--;
  assert.equal(send(pay).centerReceipt.total,LIFE_RULES.maxCropInventory);
  assert.equal(send(pay).replayed,true);assert.equal(data.pollen.white,1);
  assert.equal(view().scoop.exchanged,1);
  data.scoopStudy.readyAt++;assert.throws(view,{code:'SEED_STUDY_DATA'});
});

test('冰淇淋球 · 旧七级中心可直接开独立研究，不改原五项进度、老种子、雪花或冰球库存',t=>{
  const {data,send,view,tick}=lab(t);
  const old=view().cards;
  let at=1900000000000;
  data.starStudy={id:randomUUID(),startedAt:at,readyAt:at+=1800000,exchanged:3};
  data.seedResearch=Object.fromEntries(old.map(c=>[c.recipeId,
    {id:randomUUID(),version:1,startedAt:at,readyAt:at+=c.durationMs,exchanged:2}]));
  data.produce[scoop]=4;data.produce[snow]=6;
  const initial=structuredClone(data),prior=view();
  assert.equal(prior.level,7);assert.equal(prior.scoop.phase,'idle');
  const r=send(start(prior.scoop));assert.equal(r.centerReceipt.level,7);
  tick(45000);const ex=send(trade(view().scoop));assert.equal(ex.centerReceipt.level,7);
  assert.equal(view().level,7);assert.deepEqual(view().cards,prior.cards);
  assert.deepEqual(data.seedResearch,initial.seedResearch);assert.deepEqual(data.starStudy,initial.starStudy);
  assert.equal(data.seeds[scoop],4);assert.equal(data.seeds[snow],2);
  assert.equal(data.produce[scoop],4);assert.equal(data.produce[snow],6);
});
