import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createStore} from '../server/store.mjs';
import {hashPassword} from '../server/auth.mjs';
import {FURNITURE} from '../server/life-catalog.mjs';
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';

// Video is authoritative for these two150-coin prices; native200 remains
// explicit conflicting evidence. No original permanence/gift/size is inferred.
const expected=[['14396','春天落地灯',1212,3],['14389','荷花灯',1207,4]];
const passwordHash=await hashPassword('lamp-Coins-Memory-Only-12345');
function fixture(t){
 let account=4832100;
 const store=createStore({filename:':memory:',accountNumber:()=>String(++account),now:()=>2000000000000});
 t.after(()=>store.close());
 const a=store.createUser({name:'灯具本地买家',passwordHash}),b=store.createUser({name:'灯具本地收件人',passwordHash});
 return {store,a,b};
}
const stock=(store,account,id)=>store.getHome(account).home.inventory.find(item=>item.itemId===id);
const state=(store,a,b)=>({a:store.getProfile(a),b:store.getProfile(b),homeA:store.getHome(a).home,homeB:store.getHome(b).home,inboxA:store.homeInbox(a).gifts,inboxB:store.homeInbox(b).gifts});
const protectedProfile=profile=>({...profile,revision:0,coins:0,inventory:{...profile.inventory,furniture:[]}});

test('formal r11 first33 furniture objects/order stay intact; two lamp prices follow video150 over explicit XML200',()=>{
 // Keep the reviewed first 33 entries byte-for-byte, without executing
 // a JS file from an untracked historical workspace on a clean checkout.
 assert.equal(createHash('sha256').update(JSON.stringify(FURNITURE.slice(0,33))).digest('hex'),
   '59d742a2359b0f2844c04e71f6672edf5c8e17d849e47ec071daa0698da3cfe4');
 assert.deepEqual(FURNITURE.slice(33,35).map(row=>row.id),['14396','14389']);
 const config=new URL('../../original-flash-assets/source/config.xml',import.meta.url);
 const archive=new URL('../../../work/episode2-resume-20261020/lamp-coins-priority-audit-v1/AUDIT.json',import.meta.url);
 const xml=existsSync(config)?readFileSync(config,'utf8').split(/\r?\n/):null;
 const evidence=existsSync(archive)?JSON.parse(readFileSync(archive,'utf8')):null;
 if(evidence)assert.equal(evidence.status,'ACTIONABLE_VIDEO_PRIORITY_TWO_150_COIN_LAMPS');
 for(const [id,name,line,cell] of expected){
  const item=FURNITURE.find(row=>row.id===id);
  if(xml){
   const native=xml[line-1];
   assert.ok(native.includes('id="'+id+'"'));assert.ok(native.includes('name="'+name+'"'));assert.ok(native.includes('price="200"'));
  }
  if(evidence){
   const visual=evidence.items.find(row=>row.id===id);
   assert.equal(visual.name,name);assert.equal(visual.video.price,150);assert.equal(visual.video.currency,'coins');assert.equal(visual.video.readable,true);assert.equal(visual.video.greenBadgeVisible,false);assert.equal(visual.legacyConfig.price,200);assert.equal(visual.legacyConfig.line,line);
  }
  assert.equal(item.name,name);assert.equal(item.price,150);assert.equal(item.currency,'coins');assert.equal(item.category,'lights');assert.equal(item.width,100);assert.equal(item.height,112);
  assert.equal(item.source.priceSource,'episode2 continuous/0020-17m38s.jpg');assert.equal(item.source.pricePriority,'video');assert.equal(item.source.configPrice,200);assert.equal(item.source.priceConflict,true);assert.notEqual(item.price,item.source.configPrice);
  assert.equal(item.source.configPriceSource,'config.xml:'+line);assert.equal(item.source.configPath,'outputs/original-flash-assets/source/config.xml');assert.equal(item.source.originalConfigKind,6);
  assert.equal(item.source.originalIdRecovered,true);assert.equal(item.source.nameRecovered,true);assert.equal(item.source.priceConfirmedByVideo,true);assert.equal(item.source.currencyConfirmedByVideo,true);
  assert.equal(item.source.sourceVideoPage,1);assert.equal(item.source.sourceVideoCell,cell);assert.equal(item.source.videoTimecodeCertified,false);
  assert.equal(item.source.placementSizeReconstructed,true);assert.equal(item.source.placementSizeSource,'local-reconstruction');assert.equal(item.source.permanenceSource,'existing-local-furniture-rule');assert.equal(item.source.giftRuleSource,'existing-local-furniture-transfer');
  assert.equal(item.source.originalPostMeaningRecovered,false);assert.equal(item.source.originalGiftPermissionRecovered,false);assert.equal(item.source.originalArtRecovered,false);
 }
 assert.equal(new Set(FURNITURE.map(row=>row.id)).size,FURNITURE.length);
 const snow=FURNITURE.find(row=>row.id==='14379');
 assert.equal(snow.name,'雪人吊灯');assert.equal(snow.price,79);assert.equal(snow.currency,'crystals');
});

test('buying both lamps debits exactly300 ordinary coins and adds one permanent unit each without changing B',t=>{
 const {store,a,b}=fixture(t),beforeA=store.getProfile(a.account),beforeB=store.getProfile(b.account);let coins=3000;
 assert.equal(store.lifeCatalog().furniture.filter(row=>expected.some(([id])=>id===row.id)).length,2);
 for(const [id,name] of expected){
  const result=store.homeAction(a.account,{action:'buy',itemId:id,quantity:1});coins-=150;
  assert.equal(result.profile.coins,coins);assert.deepEqual(result.profile.inventory.furniture.at(-1),[id,name,0,'Infinity']);
  assert.deepEqual(stock(store,a.account,id),{itemId:id,owned:1,available:1});assert.deepEqual(store.getProfile(b.account),beforeB);
 }
 assert.equal(coins,2700);assert.equal(store.getProfile(a.account).inventory.furniture.length,2);assert.deepEqual(protectedProfile(store.getProfile(a.account)),protectedProfile(beforeA));
});

test('lamp placement reserves existing stock, enforces ownership, persists flip/move and returns stock on storing',t=>{
 const {store,a,b}=fixture(t),placed=[];
 for(const [id] of expected){store.homeAction(a.account,{action:'buy',itemId:id});placed.push(store.homeAction(a.account,{action:'place',itemId:id,x:450,y:430,room:'mushroom1'}).placement);assert.equal(stock(store,a.account,id).available,0);}
 const before=state(store,a.account,b.account);
 assert.throws(()=>store.homeAction(a.account,{action:'place',itemId:'14396',x:480,y:430}),{code:'FURNITURE_UNAVAILABLE'});
 assert.throws(()=>store.homeAction(b.account,{action:'move',placementId:placed[0].id,x:480,y:430}),{code:'PLACEMENT_NOT_FOUND'});
 assert.throws(()=>store.giftHome(a.account,{recipient:b.account,itemId:'14389',quantity:1}),{code:'FURNITURE_UNAVAILABLE'});
 assert.deepEqual(state(store,a.account,b.account),before);
 const moved=store.homeAction(a.account,{action:'move',placementId:placed[0].id,x:480,y:440,rotation:180}).placement;
 assert.equal(moved.x,480);assert.equal(moved.y,440);assert.equal(moved.rotation,180);
 assert.equal(store.getHome(a.account).home.placements.find(row=>row.id===placed[0].id).rotation,180);
 for(const placement of placed)store.homeAction(a.account,{action:'store',placementId:placement.id});
 for(const [id] of expected)assert.deepEqual(stock(store,a.account,id),{itemId:id,owned:1,available:1});
 assert.equal(store.getHome(a.account).home.placements.length,0);assert.equal(store.getProfile(a.account).coins,2700);
});

test('both lamps inherit the existing gift transfer with unit conservation, no gift fee and no duplicate on read',t=>{
 const {store,a,b}=fixture(t);for(const [id] of expected)store.homeAction(a.account,{action:'buy',itemId:id});
 const coinA=store.getProfile(a.account).coins,coinB=store.getProfile(b.account).coins,ids=new Set();
 for(const [id,name] of expected){
  const gift=store.giftHome(a.account,{recipient:b.account,itemId:id,quantity:1,message:'已有本地普通家具赠送规则'}).gift;ids.add(gift.id);
  assert.equal(gift.itemId,id);assert.equal(gift.itemName,name);assert.equal(gift.quantity,1);
  assert.equal(stock(store,a.account,id).owned,0);assert.equal(stock(store,b.account,id).owned,1);assert.equal(stock(store,a.account,id).owned+stock(store,b.account,id).owned,1);
  store.readHomeGift(b.account,gift.id);store.readHomeGift(b.account,gift.id);
  assert.equal(stock(store,b.account,id).owned,1);assert.equal(store.getProfile(a.account).coins,coinA);assert.equal(store.getProfile(b.account).coins,coinB);
 }
 assert.equal(ids.size,2);assert.equal(store.homeInbox(b.account).gifts.length,2);assert.equal(store.getProfile(a.account).inventory.furniture.length,0);assert.equal(store.getProfile(b.account).inventory.furniture.length,2);
 assert.ok(store.getProfile(b.account).inventory.furniture.every(row=>row[3]==='Infinity'));
 const placement=store.homeAction(b.account,{action:'place',itemId:'14389',x:360,y:400,room:'mushroom1'}).placement;
 assert.equal(stock(store,b.account,'14389').owned,1);assert.equal(stock(store,b.account,'14389').available,0);store.homeAction(b.account,{action:'store',placementId:placement.id});
 assert.equal(stock(store,b.account,'14389').available,1);assert.equal(coinA,2700);assert.equal(coinB,3000);assert.equal(store.getProfile(b.account).coins,3000);
});

test('insufficient lamp purchases roll back balances, inventories, homes and gift rows',t=>{
 const {store,a,b}=fixture(t),before=state(store,a.account,b.account);
 assert.throws(()=>store.homeAction(a.account,{action:'buy',itemId:'14396',quantity:21}),{code:'INSUFFICIENT_FUNDS'});assert.deepEqual(state(store,a.account,b.account),before);
 store.homeAction(a.account,{action:'buy',itemId:'14396',quantity:20});assert.equal(store.getProfile(a.account).coins,0);assert.equal(stock(store,a.account,'14396').owned,20);
 const spent=state(store,a.account,b.account);assert.throws(()=>store.homeAction(a.account,{action:'buy',itemId:'14389'}),{code:'INSUFFICIENT_FUNDS'});assert.deepEqual(state(store,a.account,b.account),spent);
});

test('client price/currency/coin overrides cannot buy or gift either lamp or mutate protected state',t=>{
 const {store,a,b}=fixture(t),before=state(store,a.account,b.account);
 for(const [id] of expected){
  for(const extra of [{price:0},{price:149},{price:200},{currency:'crystals'},{currency:'coins'},{coins:99999},{owner:b.account}])assert.throws(()=>store.homeAction(a.account,{action:'buy',itemId:id,quantity:1,...extra}),{code:'UNKNOWN_FIELD'});
  assert.throws(()=>store.giftHome(a.account,{recipient:b.account,itemId:id,quantity:1,price:0}),{code:'UNKNOWN_FIELD'});
  assert.throws(()=>store.homeAction(a.account,{action:'buy',itemId:id,quantity:0}),{code:'INVALID_QUANTITY'});
 }
 assert.deepEqual(state(store,a.account,b.account),before);
});

test('crystal lamp is separate and cannot be bought with the legacy coin endpoint',t=>{
 const {store,a,b}=fixture(t),before=state(store,a.account,b.account);
 assert.throws(()=>store.homeAction(a.account,{action:'buy',itemId:'14379',quantity:1}),{code:'HOME_CHECKOUT_REQUIRED'});
 assert.deepEqual(state(store,a.account,b.account),before);
});
