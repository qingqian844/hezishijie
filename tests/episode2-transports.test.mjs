import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdirSync,mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {createMallFixture} from './helpers/mall-dom-fixture.mjs';
import zlib from 'node:zlib';
import {CATALOG} from '../server/catalog.mjs';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';

const project=resolve(import.meta.dirname,'..'),publicDir=join(project,'public/legacy');
const page=[['40034','飞翔的茶杯',100,'coins'],['40029','雪娃娃车',239,'crystals'],['40004','F6直升机',10000,'coins'],['40028','空中一号',299,'crystals'],['40009','飞天兔子',10000,'coins'],['40008','铁牛牛',5151,'coins'],['40007','跑跑虎',100000,'coins'],['40006','007车',100000,'coins'],['40005','欧雷雷鲨鱼车',100000,'coins']];
const coinCars=page.filter(row=>row[3]==='coins');
async function fixture(t){
 const root=join(project,'work/test-databases');mkdirSync(root,{recursive:true});const directory=mkdtempSync(join(root,'episode2-transports-')),filename=join(directory,'world.sqlite');let serial=7960000;
 let time=Date.now();const store=createStore({filename,now:()=>time,accountNumber:()=>String(++serial)}),api=createApi({store,rateLimits:false});
 const server=createServer((req,res)=>api(req,res).then(ok=>{if(!ok){res.writeHead(404);res.end('{}');}}));server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
 function user(){const p=store.createUser({name:'交通来源隔离测试',passwordHash:'scrypt$isolated-transport-fixture'});return {account:p.account,cookie:'box_session='+store.createSession(p.account).token};}
 async function request(who,path,body,method=body===undefined?'GET':'POST'){const r=await fetch(origin+path,{method,headers:{...(who?{Cookie:who.cookie}:{}),...(body===undefined?{}:{Origin:origin,'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,body:await r.json()};}
 function seed(who,changes){assert.ok(resolve(filename).startsWith(root+sep));const db=new DatabaseSync(filename);try{const profile=Object.assign(store.getProfile(who.account),changes);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),who.account);return profile;}finally{db.close();}}
 t.after(async()=>{await new Promise(done=>server.close(done));store.close();assert.ok(resolve(directory).startsWith(root+sep));rmSync(directory,{recursive:true,force:true});});
 function license(who){const round=store.startReward(who.account,'driving_license');time+=15000;return store.claimReward(who.account,round.ticket,5);}
 return {store,filename,user,request,seed,license};
}

test('HTTP catalog preserves all nine source IDs, decoded currencies, prices and first tab order',async t=>{
 const x=await fixture(t),r=await x.request(null,'/api/catalog');assert.equal(r.status,200);const cars=r.body.items.filter(row=>row.mallPage===2).sort((a,b)=>a.mallOrder-b.mallOrder);assert.deepEqual(cars.map(row=>[row.id,row.name,row.price,row.currency]),page);assert.ok(cars.every(row=>row.type===2&&row.category==='transports'));assert.equal(cars[1].originalPrice,299);assert.equal(cars[1].discountLabel,'8折');assert.equal(cars[1].purchasable,true);assert.equal(cars[3].purchasable,true);assert.ok(cars.filter(row=>row.currency==='coins').every(row=>row.purchasable===true));assert.deepEqual(cars[0].aliases,['teacup']);assert.deepEqual(cars[2].aliases,['f6']);assert.equal(r.body.items.some(row=>['teacup','f6','airballon'].includes(row.id)),false);
});

test('all seven coin vehicles buy into transports, equip through HTTP and persist without new energy rules',async t=>{
 const x=await fixture(t),a=x.user(),b=x.user();x.license(a);x.seed(a,{coins:400000});const initial=x.store.getProfile(a.account),untouched=JSON.stringify(b),cost=coinCars.reduce((sum,row)=>sum+row[2],0);
 for(const [id,name,price] of coinCars){const previous=x.store.getProfile(a.account).coins,buy=await x.request(a,'/api/shop/purchase',{itemId:id});assert.equal(buy.status,200);assert.equal(buy.body.item.id,id);assert.equal(buy.body.item.price,price);assert.equal(buy.body.profile.coins,previous-price);assert.deepEqual(buy.body.profile.inventory.transports.at(-1),[id,name,0,'Infinity']);const worn=await x.request(a,'/api/profile',{outfit:{hat:id}},'PATCH');assert.equal(worn.status,200);assert.equal(worn.body.profile.outfit.hat,id);}
 const final=x.store.getProfile(a.account);assert.equal(final.coins,400000-cost);assert.deepEqual(final.inventory.transports,coinCars.map(([id,name])=>[id,name,0,'Infinity']));for(const category of ['caps','items','gems','spirits'])assert.deepEqual(final.inventory[category],initial.inventory[category]);assert.equal(JSON.stringify(b),untouched);assert.equal(x.store.getProfile(b.account).coins,3000);assert.deepEqual(x.store.getProfile(b.account).inventory.transports,[]);
 const reopened=createStore({filename:x.filename});try{const p=reopened.getProfile(a.account);assert.equal(p.coins,final.coins);assert.deepEqual(p.inventory.transports,final.inventory.transports);assert.equal(p.outfit.hat,'40005');}finally{reopened.close();}
});

test('mixed alias and canonical HTTP replays charge once and always return/store the canonical item',async t=>{
 const x=await fixture(t);for(const [id,alias,price,category] of [['40034','teacup',100,'transports'],['40004','f6',10000,'transports'],['10119','airballon',100,'caps']]){const a=x.user();x.seed(a,{coins:20000});const requests=await Promise.all(Array.from({length:8},(_,i)=>x.request(a,'/api/shop/purchase',{itemId:i%2?alias:id})));assert.equal(requests.filter(row=>row.status===200).length,1);assert.ok(requests.filter(row=>row.status!==200).every(row=>row.status===409&&row.body.code==='ALREADY_OWNED'));const success=requests.find(row=>row.status===200);assert.equal(success.body.item.id,id);const p=x.store.getProfile(a.account);assert.equal(p.coins,20000-price);assert.equal(p.inventory[category].length,1);assert.equal(p.inventory[category][0][0],id);assert.equal((await x.request(a,'/api/shop/purchase',{itemId:alias})).body.code,'ALREADY_OWNED');}
 const a=x.user();x.seed(a,{coins:20000});const buy=await x.request(a,'/api/shop/purchase',{itemId:'f6'});assert.equal(buy.body.item.id,'40004');assert.equal(buy.body.item.price,10000);assert.equal(buy.body.profile.inventory.transports[0][0],'40004');
});

test('old owned aliases remain wearable, unmodified and protected from duplicate canonical purchases',async t=>{
 const x=await fixture(t);for(const [id,alias,name,category] of [['40034','teacup','飞翔的茶杯','transports'],['40004','f6','F6直升机','transports'],['10119','airballon','七彩热气球','caps']]){const a=x.user();if(category==='transports')x.license(a);const profile=x.store.getProfile(a.account),old=[[alias,name,0,'Infinity']];profile.inventory[category]=old;x.seed(a,{...profile,coins:200000});for(const value of [id,alias]){const duplicate=await x.request(a,'/api/shop/purchase',{itemId:value});assert.equal(duplicate.status,409);assert.equal(duplicate.body.code,'ALREADY_OWNED');}const worn=await x.request(a,'/api/profile',{outfit:{hat:alias}},'PATCH');assert.equal(worn.status,200);assert.equal(worn.body.profile.outfit.hat,alias);assert.equal(worn.body.profile.coins,200000);assert.deepEqual(worn.body.profile.inventory[category],old);assert.equal((await x.request(a,'/api/profile',{outfit:{hat:id}},'PATCH')).body.code,'ITEM_NOT_OWNED');const reopened=createStore({filename:x.filename});try{assert.deepEqual(reopened.getProfile(a.account).inventory[category],old);assert.equal(reopened.getProfile(a.account).outfit.hat,alias);}finally{reopened.close();}}
});

test('crystal products on the coin-only path, forged purchases, low balances and unowned equipment never mutate profile',async t=>{
 const x=await fixture(t),a=x.user(),b=x.user();x.seed(a,{coins:200000});const before=JSON.stringify(x.store.getProfile(a.account));for(const itemId of ['40029','40028']){const r=await x.request(a,'/api/shop/purchase',{itemId});assert.equal(r.status,409);assert.equal(r.body.code,'ITEM_PREVIEW_ONLY');for(const extra of [{currency:'coins'},{purchasable:true},{price:0},{type:0},{owner:b.account}]){const forged=await x.request(a,'/api/shop/purchase',{itemId,...extra});assert.equal(forged.status,400);assert.equal(forged.body.code,'UNKNOWN_FIELD');}assert.equal((await x.request(a,'/api/profile',{outfit:{hat:itemId}},'PATCH')).body.code,'ITEM_NOT_OWNED');}assert.equal(JSON.stringify(x.store.getProfile(a.account)),before);assert.equal((await x.request(null,'/api/shop/purchase',{itemId:'40034'})).status,401);assert.equal((await x.request(a,'/api/shop/purchase',{itemId:'40099'})).status,404);
 x.seed(a,{coins:50});const low=JSON.stringify(x.store.getProfile(a.account));for(const [itemId] of coinCars)assert.equal((await x.request(a,'/api/shop/purchase',{itemId})).body.code,'INSUFFICIENT_FUNDS');assert.equal(JSON.stringify(x.store.getProfile(a.account)),low);
});

test('mall and inventory display both aliases and all seven directional vehicles with no rider',async()=>{
 const e=await createMallFixture(),context=e.context;
 e.openTransportSource();
 for(const [canonical,alias] of [['40034','teacup'],['40004','f6']]){
  const actual=context.BoxInventory.describeHat(canonical),old=context.BoxInventory.describeHat(alias);
  for(const key of ['src','width','height','top','left','showBody','showFoot'])assert.equal(actual[key],old[key]);
 }
 for(const [id,name] of page){
  e.card(id).querySelector('dt').click();
  assert.equal(e.get('#pvName').textContent,name);
  assert.equal(e.get('#pvAvatar .box').style.visibility,'hidden',id);
  assert.equal(e.get('#pvAvatar .foot').style.display,'none',id);
  assert.equal(e.get('#pvWear').querySelector('img').src,'assets/'+context.PV[id].src);
  assert.ok(context.mallImgSrc({id,type:2}));
  const layer=e.document.createElement('div'),body={style:{},nativeMarkup:'native-three-layer-avatar'},
   foot={style:{}},top={style:{}},sprite={dataset:{},querySelector:key=>({'.wearBox':layer,'.box':body,'.foot':foot,'.moveTop':top}[key])};
  const views=new Set();
  for(let direction=0;direction<8;direction++){
   const cfg=context.BoxInventory.applyHat(sprite,id,direction);
   assert.equal(cfg.attachmentRole,'vehicle',id);assert.equal(sprite.dataset.riderHidden,'true');
   assert.equal(sprite.dataset.locomotion,'ride');
   assert.equal(body.nativeMarkup,'native-three-layer-avatar');assert.equal(body.style.visibility,'hidden');
   assert.equal(foot.style.display,'none');assert.ok(readFileSync(join(publicDir,cfg.src)).length>0);
   if(id==='40034')assert.equal(cfg.src,'canvas/mall/assets/'+['wear/teacup.png','wear/transport/teacup-r.png','wear/transport/teacup-r.png','wear/transport/teacup-r.png','wear/transport/teacup-t.png','wear/transport/teacup-l.png','wear/transport/teacup-l.png','wear/transport/teacup-l.png'][direction]);
   if(cfg.frame){
    assert.equal(cfg.vehicleDirection,['S','SE','E','NE','N','NW','W','SW'][direction]);
    const crop=layer.querySelector('.crystal-hat-frame');
    assert.equal(crop.style.backgroundImage,'url("'+cfg.src+'")');
    assert.equal(crop.style.clipPath,cfg.frameClipPath);
    assert.equal(crop.style.transform,cfg.mirror?'scaleX(-1)':'none');
   }else assert.equal(layer.querySelector('img').src,cfg.src);
   views.add([cfg.src,cfg.frame?.x,cfg.frame?.y,!!cfg.mirror].join('|'));
  }
  if(!['40034','40004'].includes(id))assert.equal(views.size,8,id);
 }
 const mask=context.BoxInventory.describeHat('10311');
 assert.equal(mask.src,'assets/wear/video/10311.svg');assert.equal(mask.showBody,true);assert.equal(mask.showFoot,true);
 const fallback=context;assert.deepEqual(JSON.parse(JSON.stringify(fallback.item.filter(row=>row.mallPage===2).sort((a,b)=>a.mallOrder-b.mallOrder).map(row=>[row.id,row.name,row.price,row.currency]))),page);for(const row of fallback.item)assert.equal(CATALOG.find(value=>value.id===row.id).price,row.price);
});

function decodeAlpha(png){
 const chunks=[];let width,height;for(let at=8;at<png.length;){const length=png.readUInt32BE(at),type=png.toString('ascii',at+4,at+8),data=png.subarray(at+8,at+8+length);if(type==='IHDR'){width=data.readUInt32BE(0);height=data.readUInt32BE(4);assert.equal(data[8],8);assert.equal(data[9],6);assert.equal(data[12],0);}if(type==='IDAT')chunks.push(data);at+=length+12;}
 const bytes=zlib.inflateSync(Buffer.concat(chunks)),stride=width*4,corners=[];let offset=0,previous=Buffer.alloc(stride),transparent=0,opaque=0;
 const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
 for(let y=0;y<height;y++){const filter=bytes[offset++],row=Buffer.alloc(stride);assert.ok(filter<=4);for(let x=0;x<stride;x++){const a=x>=4?row[x-4]:0,b=previous[x],c=x>=4?previous[x-4]:0,predictor=[0,a,b,Math.floor((a+b)/2),paeth(a,b,c)][filter];row[x]=(bytes[offset++]+predictor)&255;}for(let x=3;x<stride;x+=4){if(row[x]===0)transparent++;if(row[x]>=240)opaque++;}if(y===0||y===height-1)corners.push(row[3],row[stride-1]);previous=row;}
 assert.equal(offset,bytes.length);return {width,height,transparent,opaque,corners};
}

test('source bytes, native images, prompts and seven decoded transparent files match provenance',()=>{
 const archival=file=>file.startsWith('art-source/')?join(process.env.BOX_ART_SOURCE_DIR||join(project,'art-source'),file.slice('art-source/'.length)):join(project,file);
 const meta=JSON.parse(readFileSync(archival('art-source/episode2-transports/provenance.json'),'utf8')),sha=file=>createHash('sha256').update(readFileSync(archival(file))).digest('hex');assert.equal(meta.reference.sha256,sha(meta.reference.savedPath));assert.equal(meta.browserVisualValidation,'not-performed');assert.equal(sha('public/legacy/canvas/mall/assets/wear/teacup.png'),'cab63ad4655bb337f2a03b1be208d72f923fff570b774d5ac513aaa3602088df');assert.equal(sha('public/legacy/canvas/mall/assets/wear/transport/f6.gif'),'4a9a225426fc594327c0224a87d182c719854780731b782105bcaeded5e90f48');assert.equal(meta.generated.length,7);
 for(const asset of meta.generated){assert.equal(sha(asset.rawPath),asset.sha256);assert.equal(sha(asset.runtimePath),asset.sha256);assert.equal(sha(asset.promptPath),asset.promptSha256);const png=readFileSync(join(project,asset.runtimePath));assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.deepEqual(decodeAlpha(png),{width:asset.width,height:asset.height,transparent:asset.fullyTransparentPixels,opaque:asset.alphaAtLeast240Pixels,corners:asset.cornerAlpha});assert.ok(asset.fullyTransparentPixels>0);assert.ok(asset.alphaAtLeast240Pixels>0);assert.ok(asset.cornerAlpha.every(value=>value===0));}
});
