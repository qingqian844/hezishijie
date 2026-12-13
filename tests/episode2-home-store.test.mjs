import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../server/store.mjs';
import {hashPassword} from '../server/auth.mjs';
import {FURNITURE} from '../server/life-catalog.mjs';
// Names and prices transcribed from the twelve config.xml items. The full
// historic Flash package is not part of this checkout.
const sourceItems=[
  ['14369','蜡烛地灯',50],
  ['14388','鲤鱼灯',200],
  ['14350','转笔刀地灯',120],
  ['14342','图钉台灯',100],
  ['14341','图钉壁灯',80],
  ['14347','小鱼挂饰',50],
  ['14345','鲜花',25],
  ['14344','西瓜',10],
  ['14340','田字格地毯',60],
  ['14337','粉红花',5],
  ['14336','绿叶子',5],
  ['14334','苹果',10]
];
const previews=['14353','14307','14309','14375','14374','14343','14333','preview-egg'];
async function fixture(t){let account=4632100;const store=createStore({filename:':memory:',accountNumber:()=>String(++account),now:()=>2000000000000});t.after(()=>store.close());const passwordHash=await hashPassword('episode2-home-test-12345');const user=name=>store.createUser({name,passwordHash});return {store,user};}

test('new ordinary coins SKUs have exact recovered XML identity and price; preview rows never enter the buy catalog',()=>{
  for(const [id,name,price] of sourceItems){
    const row=FURNITURE.find(item=>item.id===id);assert.ok(row,id);
    assert.equal(row.currency,'coins');assert.equal(row.source.currencyConfirmedByVideo,true);
    assert.equal(row.source.placementSizeReconstructed,true);
    assert.equal(row.name,name);assert.equal(row.price,price);
  }
  for(const id of ['14396','14389']){
    // The two lamp prices were superseded by the episode 2 shop display.
    const row=FURNITURE.find(item=>item.id===id);
    assert.equal(row.source.configPrice,200);assert.equal(row.price,150);
    assert.equal(row.currency,'coins');assert.equal(row.source.pricePriority,'video');
  }
  for(const id of previews)assert.equal(FURNITURE.some(item=>item.id===id),false);
});

test('candle and bed purchases debit only actual coins and preserve available counts through placement, move and storing',async t=>{
  const {store,user}=await fixture(t),a=user('蜡烛房间测试'),b=user('另一位盒子');const initial=store.getProfile(a.account);
  assert.equal(store.getHome(a.account).home.inventory.find(item=>item.itemId==='14369').owned,0);assert.deepEqual(store.getProfile(a.account),initial);
  let reply=store.homeAction(a.account,{action:'buy',itemId:'14369',quantity:1});assert.equal(reply.profile.coins,2950);assert.deepEqual(reply.profile.inventory.furniture,[['14369','蜡烛地灯',0,'Infinity']]);
  reply=store.homeAction(a.account,{action:'buy',itemId:'14196',quantity:1});assert.equal(reply.profile.coins,2200);assert.equal(store.getProfile(b.account).coins,3000);
  reply=store.homeAction(a.account,{action:'place',itemId:'14369',x:500,y:480,room:'mushroom1'});const placement=reply.placement;assert.equal(reply.home.inventory.find(item=>item.itemId==='14369').available,0);
  assert.throws(()=>store.homeAction(a.account,{action:'place',itemId:'14369',x:600,y:450}),{code:'FURNITURE_UNAVAILABLE'});
  assert.throws(()=>store.homeAction(b.account,{action:'move',placementId:placement.id,x:500,y:400}),{code:'PLACEMENT_NOT_FOUND'});
  reply=store.homeAction(a.account,{action:'move',placementId:placement.id,x:510,y:470,rotation:180});assert.equal(reply.placement.rotation,180);assert.equal(reply.profile.coins,2200);
  reply=store.homeAction(a.account,{action:'store',placementId:placement.id});assert.equal(reply.home.inventory.find(item=>item.itemId==='14369').available,1);assert.equal(reply.profile.coins,2200);
});

test('direct API bypasses of crystal, VIP, unknown ID and client prices cannot mutate the wallet',async t=>{
  const {store,user}=await fixture(t),a=user('禁用商品测试'),initial=store.getProfile(a.account);
  for(const itemId of previews)assert.throws(()=>store.homeAction(a.account,{action:'buy',itemId,quantity:1}),{code:'FURNITURE_NOT_FOUND'});
  for(const extra of [{price:0},{currency:'crystals'},{owner:'4632102'}])assert.throws(()=>store.homeAction(a.account,{action:'buy',itemId:'14369',quantity:1,...extra}),{code:'UNKNOWN_FIELD'});
  assert.deepEqual(store.getProfile(a.account),initial);
});
