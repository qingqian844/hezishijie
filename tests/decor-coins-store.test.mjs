import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createStore} from '../server/store.mjs';
import {hashPassword} from '../server/auth.mjs';
import {FURNITURE} from '../server/life-catalog.mjs';

// Independent source contract: clear-v2 decoded goods and native config rows.
const expected=[
  ['14387','龙年年画',260,1204,1,2],['14386','红灯笼',150,1205,1,3],
  ['14385','窗花',100,1203,1,4],['14384','春联',150,1202,1,5],
  ['14383','2012年挂历',1,1201,1,6],['14378','黄星闪闪',20,1196,1,8],
  ['14377','小雪片',10,1188,1,9],['14367','咕嘟咕嘟锅',245,1185,2,3],
  ['14363','苦脸南瓜贴',20,1181,2,5],['14362','邪恶南瓜贴',20,1180,2,6],
  ['14361','笑笑南瓜贴',20,1179,2,7],['14360','发光眼球',249,1178,2,8],
  ['14359','可爱小骨头',20,1177,2,9],['14351','足球',30,1169,2,10]
];
const withheld=['preview-decor-p1-s1','14375','14374','preview-decor-p1-s10'];
const passwordHash=await hashPassword('decor-Coins-Memory-Only-12345');
function fixture(t){
 let account=4732100;
 const store=createStore({filename:':memory:',accountNumber:()=>String(++account),now:()=>2000000000000});
 t.after(()=>store.close());
 const a=store.createUser({name:'普通装饰买家',passwordHash}),b=store.createUser({name:'普通装饰收件人',passwordHash});
 return {store,a,b};
}
const row=(store,account,id)=>store.getHome(account).home.inventory.find(item=>item.itemId===id);
function snapshot(store,a,b){return {a:store.getProfile(a),b:store.getProfile(b),homeA:store.getHome(a).home,homeB:store.getHome(b).home,inboxA:store.homeInbox(a).gifts,inboxB:store.homeInbox(b).gifts};}
const protectedProfile=profile=>({...profile,revision:0,coins:0,inventory:{...profile.inventory,furniture:[]}});

test('fourteen ordinary decoration identities, prices, coin units and source boundaries match XML and decoded goods',()=>{
 // Historical evidence files are external to the game repository. Supplied
 // paths are mandatory; otherwise run the independent expectations above.
 const config=new URL('../../original-flash-assets/source/config.xml',import.meta.url);
 const archive=new URL('../../../work/episode2-resume-20261020/lamp-decor-clear-v2-review/FINAL-FIELDS-CLARIFICATION.json',import.meta.url);
 const evidence=(file,path)=>path||existsSync(file)?readFileSync(path||file,'utf8'):null;
 const xml=evidence(config,process.env.BOX_DECOR_CONFIG)?.split(/\r?\n/);
 const clear=JSON.parse(evidence(archive,process.env.BOX_DECOR_ARCHIVE));
 for(const [id,name,price,line,page,cell] of expected){
  const item=FURNITURE.find(item=>item.id===id);assert.ok(item,'server catalog missing '+id);
  const kind=id==='14360'?6:5;
  if(xml){
   const native=xml[line-1];assert.ok(native.includes('id="'+id+'"'));assert.ok(native.includes('name="'+name+'"'));assert.ok(native.includes('price="'+price+'"'));
   assert.equal(Number(native.match(/kind="(\d+)"/)[1]),kind);
  }
  if(clear){
   const visual=clear.rows.find(row=>row.canonicalIdProposal===id);assert.equal(visual.displayNameProposal,name);assert.equal(visual.videoPrice,price);assert.equal(visual.videoCurrency,'coins');assert.equal(visual.visibleCornerBadge,'none_observed');
  }
  assert.equal(item.name,name);assert.equal(item.price,price);assert.equal(item.currency,'coins');assert.equal(item.category,'decoration');assert.equal(FURNITURE.filter(item=>item.id===id).length,1);
  assert.equal(item.source.priceSource,'config.xml:'+line);assert.equal(item.source.configPath,'outputs/original-flash-assets/source/config.xml');assert.equal(item.source.originalConfigKind,kind);
  assert.equal(item.source.originalIdRecovered,true);assert.equal(item.source.nameRecovered,true);assert.equal(item.source.priceConfirmedByVideo,true);assert.equal(item.source.currencyConfirmedByVideo,true);
  assert.equal(item.source.sourceVideoPage,page);assert.equal(item.source.sourceVideoCell,cell);assert.equal(item.source.video,'episode2 source-live-decor-clear-v2/'+(page===1?'04-observed-1069.png':'11-observed-1075.png'));assert.equal(item.source.videoTimecodeCertified,false);
  assert.equal(item.source.placementSizeReconstructed,true);assert.equal(item.source.placementSizeSource,'local-reconstruction');assert.ok(Number.isSafeInteger(item.width)&&item.width>0&&Number.isSafeInteger(item.height)&&item.height>0);assert.equal(item.width,item.height,'square atlas cells must keep their aspect ratio');
  assert.equal(item.source.originalPostMeaningRecovered,false);assert.equal(item.source.originalGiftPermissionRecovered,false);assert.equal(item.source.permanenceSource,'existing-local-furniture-rule');assert.equal(item.source.giftRuleSource,'existing-local-furniture-transfer');
 }
 assert.equal(new Set(FURNITURE.map(item=>item.id)).size,FURNITURE.length);
 for(const id of withheld)assert.equal(FURNITURE.some(item=>item.id===id),false);
});

test('all fourteen can be bought for exact server coin prices with permanent inventory and no B asset changes',t=>{
 const {store,a,b}=fixture(t),beforeA=store.getProfile(a.account),beforeB=store.getProfile(b.account);let coins=3000;
 assert.equal(store.lifeCatalog().furniture.filter(item=>expected.some(([id])=>id===item.id)).length,14);
 for(const [id,name,price] of expected){
  const result=store.homeAction(a.account,{action:'buy',itemId:id,quantity:1});coins-=price;
  assert.equal(result.profile.coins,coins);assert.deepEqual(result.profile.inventory.furniture.at(-1),[id,name,0,'Infinity']);assert.deepEqual(row(store,a.account,id),{itemId:id,owned:1,available:1});
  assert.deepEqual(store.getProfile(b.account),beforeB);
 }
 assert.equal(coins,1705);assert.equal(store.getProfile(a.account).inventory.furniture.length,14);assert.deepEqual(protectedProfile(store.getProfile(a.account)),protectedProfile(beforeA));
});

test('new wall and floor decorations reserve owned quantities, reject cross-owner moves and return on storing',t=>{
 const {store,a,b}=fixture(t);store.homeAction(a.account,{action:'buy',itemId:'14387'});store.homeAction(a.account,{action:'buy',itemId:'14351',quantity:2});
 const wall=store.homeAction(a.account,{action:'place',itemId:'14387',x:450,y:420,room:'mushroom1'}).placement;
 const ball=store.homeAction(a.account,{action:'place',itemId:'14351',x:600,y:470,room:'mushroom1'}).placement;
 assert.equal(row(store,a.account,'14387').available,0);assert.equal(row(store,a.account,'14351').available,1);
 const before=snapshot(store,a.account,b.account);
 assert.throws(()=>store.homeAction(a.account,{action:'place',itemId:'14387',x:500,y:420}),{code:'FURNITURE_UNAVAILABLE'});
 assert.throws(()=>store.homeAction(b.account,{action:'move',placementId:wall.id,x:500,y:420}),{code:'PLACEMENT_NOT_FOUND'});
 assert.throws(()=>store.giftHome(a.account,{recipient:b.account,itemId:'14387',quantity:1}),{code:'FURNITURE_UNAVAILABLE'});
 assert.deepEqual(snapshot(store,a.account,b.account),before);
 const moved=store.homeAction(a.account,{action:'move',placementId:wall.id,x:470,y:430,rotation:180}).placement;assert.equal(moved.rotation,180);
 for(const placement of [wall,ball])store.homeAction(a.account,{action:'store',placementId:placement.id});
 assert.deepEqual(row(store,a.account,'14387'),{itemId:'14387',owned:1,available:1});assert.deepEqual(row(store,a.account,'14351'),{itemId:'14351',owned:2,available:2});assert.equal(store.getProfile(a.account).coins,2680);
});

test('all fourteen inherit existing permanent gifting with conserved quantities and unchanged sender/recipient balances',t=>{
 const {store,a,b}=fixture(t);
 for(const [id] of expected)store.homeAction(a.account,{action:'buy',itemId:id});
 const coinA=store.getProfile(a.account).coins,coinB=store.getProfile(b.account).coins,ids=new Set();
 for(const [id,name] of expected){
  const gift=store.giftHome(a.account,{recipient:b.account,itemId:id,quantity:1,message:'普通家具本地赠送'}).gift;ids.add(gift.id);
  assert.equal(gift.itemId,id);assert.equal(gift.itemName,name);assert.equal(gift.quantity,1);
  assert.equal(row(store,a.account,id).owned+row(store,b.account,id).owned,1);assert.equal(row(store,a.account,id).owned,0);assert.equal(row(store,b.account,id).available,1);
  assert.equal(store.getProfile(a.account).coins,coinA);assert.equal(store.getProfile(b.account).coins,coinB);
 }
 assert.equal(ids.size,14);assert.equal(store.homeInbox(b.account).gifts.length,14);assert.equal(store.getProfile(a.account).inventory.furniture.length,0);assert.equal(store.getProfile(b.account).inventory.furniture.length,14);
 assert.ok(store.getProfile(b.account).inventory.furniture.every(item=>item[3]==='Infinity'));assert.equal(coinA,1705);assert.equal(coinB,3000);
});

test('the remaining withheld previews and client price/currency/owner overrides cannot mutate either economy',t=>{
 const {store,a,b}=fixture(t),before=snapshot(store,a.account,b.account);
 for(const itemId of withheld){
  assert.throws(()=>store.homeAction(a.account,{action:'buy',itemId,quantity:1}),{code:'FURNITURE_NOT_FOUND'});
  assert.throws(()=>store.giftHome(a.account,{recipient:b.account,itemId,quantity:1}),{code:'FURNITURE_NOT_FOUND'});
 }
 for(const extra of [{price:0},{price:1},{currency:'crystals'},{coins:99999},{owner:b.account}])assert.throws(()=>store.homeAction(a.account,{action:'buy',itemId:'14387',quantity:1,...extra}),{code:'UNKNOWN_FIELD'});
 assert.throws(()=>store.homeAction(a.account,{action:'buy',itemId:'14383',quantity:0}),{code:'INVALID_QUANTITY'});
 assert.deepEqual(snapshot(store,a.account,b.account),before);
});

test('insufficient coins roll back the new SKU purchase without partial inventory, home or recipient changes',t=>{
 const {store,a,b}=fixture(t),before=snapshot(store,a.account,b.account);
 assert.throws(()=>store.homeAction(a.account,{action:'buy',itemId:'14387',quantity:12}),{code:'INSUFFICIENT_FUNDS'});assert.deepEqual(snapshot(store,a.account,b.account),before);
 store.homeAction(a.account,{action:'buy',itemId:'14387',quantity:11});assert.equal(store.getProfile(a.account).coins,140);assert.equal(row(store,a.account,'14387').owned,11);
 const spent=snapshot(store,a.account,b.account);assert.throws(()=>store.homeAction(a.account,{action:'buy',itemId:'14387'}),{code:'INSUFFICIENT_FUNDS'});assert.deepEqual(snapshot(store,a.account,b.account),spent);
});

test('later confirmed coin sofa and crystal tree do not allow free gifts or a coin bypass',t=>{
 const {store,a,b}=fixture(t),before=snapshot(store,a.account,b.account);
 for(const itemId of ['14364','14382'])assert.throws(()=>store.giftHome(a.account,{recipient:b.account,itemId,quantity:1}),{code:'FURNITURE_UNAVAILABLE'});
 assert.throws(()=>store.homeAction(a.account,{action:'buy',itemId:'14382'}),{code:'HOME_CHECKOUT_REQUIRED'});
 assert.deepEqual(snapshot(store,a.account,b.account),before);
 const result=store.homeAction(a.account,{action:'buy',itemId:'14364'});
 assert.equal(result.profile.coins,2600);
 assert.deepEqual(result.profile.inventory.furniture.at(-1),['14364','面包虫沙发',0,'Infinity']);
});
