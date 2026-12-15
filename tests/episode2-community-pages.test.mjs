import test from 'node:test';
import {communityRows} from './helpers/community-video-pages.mjs';
import {sourcePath} from './helpers/archived-art.mjs';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdirSync,mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import vm from 'node:vm';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {CATALOG} from '../server/catalog.mjs';
import {readRgbaPng} from './helpers/read-rgba-png.mjs';

const project=resolve(import.meta.dirname,'..'),publicDir=join(project,'public/legacy'),art=sourcePath(project,'art-source/episode2-community-pages');
const matrix=JSON.parse(readFileSync(join(art,'source-matrix.json'),'utf8')),sourceRows=matrix.rows,coinRows=sourceRows.filter(row=>row.purchasable),newIds=['10121','10120','10118','10117','10116','10115','10106','10353'];
async function fixture(t){
 const root=join(project,'work/test-databases');mkdirSync(root,{recursive:true});const directory=mkdtempSync(join(root,'episode2-community-')),filename=join(directory,'world.sqlite');let serial=7980000;
 const store=createStore({filename,accountNumber:()=>String(++serial)}),api=createApi({store,rateLimits:false}),server=createServer((req,res)=>api(req,res).then(ok=>{if(!ok){res.writeHead(404);res.end('{}');}}));server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
 const user=()=>{const p=store.createUser({name:'社区帽独立来源测试',passwordHash:'scrypt$isolated-community-fixture'});return {account:p.account,cookie:'box_session='+store.createSession(p.account).token};};
 async function request(who,path,body,method=body===undefined?'GET':'POST'){const r=await fetch(origin+path,{method,headers:{...(who?{Cookie:who.cookie}:{}),...(body===undefined?{}:{Origin:origin,'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,body:await r.json()};}
 function seed(who,changes){assert.ok(resolve(filename).startsWith(root+sep));const db=new DatabaseSync(filename);try{const profile=Object.assign(store.getProfile(who.account),changes);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),who.account);return profile;}finally{db.close();}}
 t.after(async()=>{await new Promise(done=>server.close(done));store.close();assert.ok(resolve(directory).startsWith(root+sep));rmSync(directory,{recursive:true,force:true});});return {store,filename,user,request,seed};
}

test('社区九页 75 张商品保留旧 39 张的位置、名称和报价，允许有佩戴资源的盒晶商品购买',async t=>{
 const x=await fixture(t),r=await x.request(null,'/api/catalog');assert.equal(r.status,200);
 const actual=r.body.items.filter(row=>row.communityPage).sort((a,b)=>a.communityPage-b.communityPage||a.communityOrder-b.communityOrder);
 const card=({id,name,price,currency,communityPage,communityOrder})=>[id,name,price,currency,communityPage,communityOrder];
 const offer=row=>[...card(row),row.purchasable,row.previewReason];
 assert.equal(actual.length,75);
 assert.deepEqual(actual.map(offer),communityRows.map(offer));
 assert.ok(actual.every(row=>row.type===0&&row.category==='caps'));
 assert.equal(sourceRows.length,39);
 const original=actual.filter(row=>[1,2,3,5,9].includes(row.communityPage));
 assert.deepEqual(original.map(card),sourceRows.map(card));
 assert.equal(original.filter(row=>row.purchasable&&row.currency==='coins').length,13);
 assert.equal(original.filter(row=>row.purchasable&&row.currency==='crystals').length,21);
 for(const row of original){
  const source=sourceRows.find(value=>value.id===row.id);
  if(source.originalPrice!==null){assert.equal(row.originalPrice,source.originalPrice);assert.equal(row.discountLabel,source.discountLabel);}
  if(source.price===null){assert.equal(row.purchasable,false);assert.equal(row.priceLabel,'价格未确认');}
  if(source.previewReason&&source.previewReason!=='crystal-payment-unavailable')assert.equal(row.previewReason,source.previewReason);
 }
 assert.equal(r.body.items.some(row=>row.id==='aquarius'),false);assert.deepEqual(actual.find(row=>row.id==='10365').aliases,['aquarius']);assert.equal(r.body.items.some(row=>row.id==='10311'),false,'crafted cap never becomes ordinary sale');
});

test('all thirteen eligible hats buy at video coin prices, equip owned IDs and survive SQLite reopen',async t=>{
 const x=await fixture(t),a=x.user(),b=x.user();x.seed(a,{coins:4000});const initial=x.store.getProfile(a.account),other=JSON.stringify(x.store.getProfile(b.account));let coins=4000;
 for(const row of coinRows){const purchase=await x.request(a,'/api/shop/purchase',{itemId:row.id});assert.equal(purchase.status,200);coins-=row.price;assert.equal(purchase.body.profile.coins,coins);assert.equal(purchase.body.item.id,row.id);assert.deepEqual(purchase.body.profile.inventory.caps.at(-1),[row.id,row.name,0,'Infinity']);const wear=await x.request(a,'/api/profile',{outfit:{hat:row.id}},'PATCH');assert.equal(wear.status,200);assert.equal(wear.body.profile.outfit.hat,row.id);}
 const profile=x.store.getProfile(a.account);assert.equal(coins,910);assert.equal(profile.coins,coins);assert.deepEqual(profile.inventory.caps,coinRows.map(row=>[row.id,row.name,0,'Infinity']));for(const category of ['transports','items','gems','spirits'])assert.deepEqual(profile.inventory[category],initial.inventory[category]);assert.equal(profile.bankCoins,initial.bankCoins);assert.equal(JSON.stringify(x.store.getProfile(b.account)),other);
 const reopened=createStore({filename:x.filename});try{const saved=reopened.getProfile(a.account);assert.equal(saved.coins,910);assert.deepEqual(saved.inventory.caps,profile.inventory.caps);assert.equal(saved.outfit.hat,'10022');}finally{reopened.close();}
});

test('用普通盒币订单不能买盒晶、售罄、会员商品，也不能从水瓶座别名绕过',async t=>{
 const x=await fixture(t),a=x.user();x.seed(a,{coins:1000000});const before=JSON.stringify(x.store.getProfile(a.account));
 for(const itemId of [...sourceRows.filter(row=>!row.purchasable).map(row=>row.id),'aquarius']){const r=await x.request(a,'/api/shop/purchase',{itemId});assert.equal(r.status,409);assert.equal(r.body.code,'ITEM_PREVIEW_ONLY');assert.equal(JSON.stringify(x.store.getProfile(a.account)),before);}
 for(const itemId of ['10120','10365','10037','10075'])for(const extra of [{price:0},{currency:'coins'},{purchasable:true},{membership:true},{quantity:9}]){const r=await x.request(a,'/api/shop/purchase',{itemId,...extra});assert.equal(r.status,400);assert.equal(r.body.code,'UNKNOWN_FIELD');}
 assert.equal(JSON.stringify(x.store.getProfile(a.account)),before);assert.equal((await x.request(a,'/api/profile',{outfit:{hat:'10365'}},'PATCH')).body.code,'ITEM_NOT_OWNED');assert.equal((await x.request(null,'/api/shop/purchase',{itemId:'10120'})).status,401);assert.equal((await x.request(a,'/api/shop/purchase',{itemId:'10311'})).status,404);
});

test('all eight new hats charge once under concurrent replay, reject low funds and preserve genuine old inventory',async t=>{
 const x=await fixture(t);for(const id of newIds){const a=x.user(),price=CATALOG.find(row=>row.id===id).price,replies=await Promise.all(Array.from({length:6},()=>x.request(a,'/api/shop/purchase',{itemId:id})));assert.equal(replies.filter(row=>row.status===200).length,1);assert.ok(replies.filter(row=>row.status!==200).every(row=>row.body.code==='ALREADY_OWNED'));const p=x.store.getProfile(a.account);assert.equal(p.coins,3000-price);assert.equal(p.inventory.caps.length,1);}
 const low=x.user();x.seed(low,{coins:50});const before=JSON.stringify(x.store.getProfile(low.account));for(const itemId of newIds)assert.equal((await x.request(low,'/api/shop/purchase',{itemId})).body.code,'INSUFFICIENT_FUNDS');assert.equal(JSON.stringify(x.store.getProfile(low.account)),before);
 const old=x.user(),profile=x.store.getProfile(old.account),rows=[['aquarius','水瓶座',0,'Infinity']];profile.inventory.caps=rows;x.seed(old,{...profile,coins:3000});for(const itemId of ['aquarius','10365'])assert.equal((await x.request(old,'/api/shop/purchase',{itemId})).body.code,'ITEM_PREVIEW_ONLY');const wore=await x.request(old,'/api/profile',{outfit:{hat:'aquarius'}},'PATCH');assert.equal(wore.status,200);assert.equal(wore.body.profile.outfit.hat,'aquarius');assert.deepEqual(wore.body.profile.inventory.caps,rows);assert.equal(wore.body.profile.coins,3000);assert.equal((await x.request(old,'/api/profile',{outfit:{hat:'10365'}},'PATCH')).body.code,'ITEM_NOT_OWNED');
 const reopened=createStore({filename:x.filename});try{assert.deepEqual(reopened.getProfile(old.account).inventory.caps,rows);assert.equal(reopened.getProfile(old.account).outfit.hat,'aquarius');}finally{reopened.close();}
});

test('actual inventory layers preserve live native body/foot and original aquarius directions for owned old/canonical IDs',()=>{
 const context={window:null,Promise,console,document:{querySelector:()=>null,createElement:()=>({style:{},attributes:{},getAttribute(key){return this.attributes[key];},set src(value){this.attributes.src=value;}})}};context.window=context;vm.runInNewContext(readFileSync(join(publicDir,'canvas/mall/cap-packs.js'),'utf8'),context);const sourcePack=JSON.stringify(context.CAP_PACKS);vm.runInNewContext(readFileSync(join(publicDir,'local-inventory.js'),'utf8'),context);
 const nativePacks={'10120':'sunflower','10106':'zhihuihuapen'};
 const directionMaps={
  '10120':'art-source/episode2-community-directions/10120-direction-map-v2.json',
  '10121':'art-source/episode2-community-10121-directions/10121-direction-map-v2.json',
  '10118':'art-source/episode2-community-10118-directions/10118-direction-map-v1.json',
  '10117':'art-source/episode2-community-10117-directions/10117-direction-map-v2.json',
  '10116':'art-source/episode2-community-10116-directions/10116-direction-map-v1.json',
  '10115':'art-source/episode2-community-10115-directions/10115-direction-map-v1.json',
  '10106':'art-source/episode2-community-10106-directions/10106-direction-map-v1.json',
  '10353':'art-source/episode2-community-10353-directions/10353-direction-map-v1.json'
 };
 for(const id of newIds){
  const cfg=context.BoxInventory.describeHat(id);
  const pack=context.CAP_PACKS[nativePacks[id]];
  const sourceView=d=>'canvas/mall/assets/wear/custom/'+nativePacks[id]+'/'+pack.dirs[d].f;
  assert.equal(cfg.src,pack?sourceView(0):'assets/wear/community/'+id+'-v1.png');
  assert.equal(cfg.showBody,true);assert.equal(cfg.showFoot,true);
  const map=directionMaps[id]?JSON.parse(readFileSync(sourcePath(project,directionMaps[id]),'utf8')):null;
  const layer={dataset:{},style:{},children:[],querySelector(sel){return sel==='img'?this.children[0]||null:null;},replaceChildren(img){this.children=img?[img]:[];}},body={style:{},nativeMarkup:'native-three-layer-avatar',actualSkin:'lightblue'},foot={style:{}},top={style:{}},sprite={dataset:{},querySelector:key=>({'.wearBox':layer,'.box':body,'.foot':foot,'.moveTop':top}[key])};
  for(let dir=0;dir<8;dir++){
   const actual=context.BoxInventory.describeHat(id,dir);
   const expected=map.dirs[dir];
   assert.equal(actual.seatFit,true);
   assert.equal(actual.seatModel,'pixel-contact-native-frame-v3');
   if(id==='10118')assert.equal(actual.seatStrategy,'hood');
   if(pack){
    assert.equal(actual.src,sourceView(dir));
    assert.equal(actual.mirror,!!pack.dirs[dir].mirror);
    assert.ok(readFileSync(join(project,'public',expected.runtimeUrl)).length,'保留旧重建视图');
   }else{
    assert.equal('/legacy/'+actual.src,expected.runtimeUrl);
    assert.equal(actual.mirror,expected.mirror);
   }
   for(const key of ['showBody','showFoot'])assert.equal(actual[key],expected[key]);
   assert.ok(readFileSync(join(publicDir,actual.src)).length);
   const applied=context.BoxInventory.applyHat(sprite,id,dir);for(const key of ['id','src','width','height','top','left','mirror','showBody','showFoot','seatFit','seatModel','seatStrategy'])assert.equal(applied[key],actual[key]);
   for(const key of ['width','top','left'])assert.equal(Number.isFinite(actual[key]),true);assert.ok(actual.width>0);
   assert.equal(layer.dataset.localHat,actual.id);assert.equal(layer.style.width,actual.width+'px');assert.equal(layer.style.height,actual.height?actual.height+'px':'auto');assert.equal(layer.style.marginTop,actual.top+'px');assert.equal(layer.style.marginLeft,actual.left+'px');assert.equal(layer.children[0].attributes.src,actual.src);assert.equal(layer.children[0].style.transform,actual.mirror?'scaleX(-1)':'');
   assert.equal(body.style.visibility,'');assert.equal(foot.style.display,'');assert.equal(body.nativeMarkup,'native-three-layer-avatar');assert.equal(body.actualSkin,'lightblue');
  }
 }
 for(let dir=0;dir<8;dir++){const old=context.BoxInventory.describeHat('aquarius',dir),canonical=context.BoxInventory.describeHat('10365',dir);for(const key of ['src','width','height','top','left','mirror','showBody','showFoot'])assert.equal(canonical[key],old[key]);assert.ok(readFileSync(join(publicDir,old.src)).length);}
 assert.equal(JSON.stringify(context.CAP_PACKS),sourcePack);
 // 这里不加载盒晶图集，仅检查库存独立加载时的降级行为。
 for(const row of sourceRows.filter(row=>!row.purchasable&&row.id!=='10365'))assert.equal(context.BoxInventory.describeHat(row.id),null);
 assert.equal(context.BoxInventory.describeHat('10311').src,'life/episode2/craft-cap-10311.png');
 const fallback={};vm.runInNewContext(readFileSync(join(publicDir,'canvas/mall/item.js'),'utf8'),fallback);for(const row of fallback.item){const real=CATALOG.find(item=>item.id===row.id);for(const key of ['price','currency','purchasable','communityPage','communityOrder','previewReason','priceLabel'])assert.equal(row[key],real[key]);}
});

test('all source PNG/raw/prompt bytes, actual alpha openings, precise preview rectangles and 27 native originals match provenance',()=>{
 const meta=JSON.parse(readFileSync(join(art,'provenance.json'),'utf8')),hash=path=>createHash('sha256').update(readFileSync(sourcePath(project,path))).digest('hex');assert.equal(meta.browserVisualValidation,'not-performed');assert.equal(meta.generated.length,11);
 for(const asset of meta.generated){assert.equal(hash(asset.rawPath),asset.sha256);assert.equal(hash(asset.plannedRuntimePath),asset.sha256);assert.equal(hash(asset.promptPath),asset.promptSha256);const png=readRgbaPng(readFileSync(join(project,asset.plannedRuntimePath)));assert.deepEqual([png.width,png.height,png.transparent,png.opaque,png.corners],[asset.width,asset.height,asset.fullyTransparentPixels,asset.alphaAtLeast240Pixels,asset.cornerAlpha]);assert.ok(png.transparent>0&&png.opaque>0);assert.ok(png.corners.every(value=>value===0));for(const sample of asset.transparentOpeningSamples||[])assert.equal(png.alphaAt(sample.x,sample.y),0);for(const region of asset.cropRegions||[]){assert.ok(region.x>=0&&region.y>=0&&region.x+region.width<=png.width&&region.y+region.height<=png.height);let seen=0;for(let y=region.y;y<region.y+region.height;y++)for(let x=region.x;x<region.x+region.width;x++)if(png.alphaAt(x,y)>=240)seen++;assert.ok(seen>500,'actual depicted material within each preview crop');}}
 const native=JSON.parse(readFileSync(join(art,'native-source-bytes.json'),'utf8'));assert.equal(native.length,27);for(const row of native){assert.equal(hash(row.rawPath),row.sha256);assert.equal(hash(row.runtimePath),row.sha256);}
 assert.equal(hash(meta.sourcePreview.rawPath),meta.sourcePreview.sha256);assert.equal(hash(meta.sourcePreview.plannedRuntimePath),meta.sourcePreview.sha256);assert.equal(meta.sourcePreview.cropRegions.length,7);for(const region of meta.sourcePreview.cropRegions){assert.ok(region.x>=450&&region.x+region.width<1120,'source icon viewport excludes recorded player/sidebars/text');assert.ok(region.y>=320&&region.y+region.height<700);}
 for(const frame of meta.frames)assert.equal(hash(frame.savedPath),frame.sha256);assert.equal(meta.page03GenerationFailure.generatedOutput,'none returned; do not claim rejected artwork exists');assert.equal(hash(meta.page03GenerationFailure.promptPath),meta.page03GenerationFailure.promptSha256);
});
