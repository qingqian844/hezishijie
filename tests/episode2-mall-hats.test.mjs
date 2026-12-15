import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {existsSync,mkdirSync,mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import vm from 'node:vm';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {CATALOG} from '../server/catalog.mjs';
import {transportCatalogItem} from '../server/transport-rules.mjs';

const project=resolve(import.meta.dirname,'..'),publicDir=join(project,'public/legacy');
const hats=[['10050','棒棒糖',400],['10045','蜗牛帽',100],['10237','小绿树',312],['10022','雪绒兔',100]];
async function fixture(t){
 const root=join(project,'work/test-databases');mkdirSync(root,{recursive:true});const directory=mkdtempSync(join(root,'episode2-mall-')),filename=join(directory,'world.sqlite');let serial=7930000;
 const store=createStore({filename,accountNumber:()=>String(++serial)}),api=createApi({store,rateLimits:false});
 const server=createServer((req,res)=>api(req,res).then(ok=>{if(!ok){res.writeHead(404);res.end('{}');}}));server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
 function user(){const p=store.createUser({name:'商城测试盒子',passwordHash:'scrypt$isolated-mall-fixture'});return {account:p.account,cookie:'box_session='+store.createSession(p.account).token};}
 async function request(who,path,body){const r=await fetch(origin+path,{method:body===undefined?'GET':'POST',headers:{...(who?{Cookie:who.cookie}:{}),...(body===undefined?{}:{Origin:origin,'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,body:await r.json()};}
 t.after(async()=>{await new Promise(done=>server.close(done));store.close();assert.ok(resolve(directory).startsWith(root+sep));rmSync(directory,{recursive:true,force:true});});
 return {store,filename,user,request};
}

test('episode 2 hats are real catalog purchases at source prices and persist owned rows with actual wallet debits',async t=>{
 const x=await fixture(t),a=x.user(),b=x.user(),catalog=await x.request(null,'/api/catalog');assert.equal(catalog.status,200);
 let coins=3000;for(const [id,name,price] of hats){const item=catalog.body.items.find(row=>row.id===id);assert.deepEqual(item,{id,name,price,type:0,category:'caps',currency:'coins',purchasable:true,communityPage:id==='10237'?5:9,communityOrder:({'10050':0,'10045':1,'10022':2,'10237':5})[id],...(id==='10045'?{aliases:['snail_hat']}:{})});const r=await x.request(a,'/api/shop/purchase',{itemId:id});assert.equal(r.status,200);coins-=price;assert.equal(r.body.profile.coins,coins);assert.deepEqual(r.body.profile.inventory.caps.find(row=>row[0]===id),[id,name,0,'Infinity']);assert.equal(r.body.profile.inventory.transports.length,0);}
 assert.equal(coins,2088);assert.equal(x.store.getProfile(a.account).inventory.caps.length,4);assert.equal(x.store.getProfile(b.account).coins,3000);assert.equal(x.store.getProfile(b.account).inventory.caps.length,0);
 const reopened=createStore({filename:x.filename});try{assert.equal(reopened.getProfile(a.account).coins,2088);assert.deepEqual(reopened.getProfile(a.account).inventory.caps,x.store.getProfile(a.account).inventory.caps);}finally{reopened.close();}
});

test('concurrent same-hat purchases grant one actual cap and debit the authoritative price once',async t=>{
 const x=await fixture(t);for(const [id,,price] of hats.slice(0,3)){const a=x.user(),before=x.store.getProfile(a.account),replies=await Promise.all(Array.from({length:5},()=>x.request(a,'/api/shop/purchase',{itemId:id})));assert.equal(replies.filter(r=>r.status===200).length,1);assert.ok(replies.filter(r=>r.status!==200).every(r=>r.status===409&&r.body.code==='ALREADY_OWNED'));const p=x.store.getProfile(a.account);assert.equal(p.coins,before.coins-price);assert.equal(p.revision,before.revision+1);assert.equal(p.inventory.caps.filter(row=>row[0]===id).length,1);}
});

test('new hats cannot be forged through client price owner or inventory, and insufficient coins leave state intact',async t=>{
 const x=await fixture(t),a=x.user(),b=x.user();const before=JSON.stringify(x.store.getProfile(a.account));for(const [id] of hats.slice(0,3)){for(const extra of [{price:0},{coins:0},{account:b.account},{owner:b.account},{quantity:9}]){const r=await x.request(a,'/api/shop/purchase',{itemId:id,...extra});assert.equal(r.status,400);assert.equal(r.body.code,'UNKNOWN_FIELD');}assert.equal((await x.request(null,'/api/shop/purchase',{itemId:id})).status,401);}assert.equal(JSON.stringify(x.store.getProfile(a.account)),before);
 x.store.bank(a.account,'deposit',2999);const low=JSON.stringify(x.store.getProfile(a.account));for(const [id] of hats){const r=await x.request(a,'/api/shop/purchase',{itemId:id});assert.equal(r.status,409);assert.equal(r.body.code,'INSUFFICIENT_FUNDS');assert.equal(JSON.stringify(x.store.getProfile(a.account)),low);}assert.equal(x.store.getProfile(b.account).inventory.caps.length,0);
});

// Decode the actual 8-bit RGBA PNG rows, including all five PNG filters, so
// transparency and crop provenance checks do not rely on declared JSON alone.
function png(file){
 const bytes=readFileSync(file);assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');let width,height,offset=8;const chunks=[];
 while(offset<bytes.length){const size=bytes.readUInt32BE(offset),type=bytes.toString('ascii',offset+4,offset+8),data=bytes.subarray(offset+8,offset+8+size);if(type==='IHDR'){width=data.readUInt32BE(0);height=data.readUInt32BE(4);assert.equal(data[8],8);assert.equal(data[9],6);assert.equal(data[12],0);}if(type==='IDAT')chunks.push(data);offset+=size+12;}
 const raw=inflateSync(Buffer.concat(chunks)),stride=width*4,pixels=Buffer.alloc(stride*height);assert.equal(raw.length,(stride+1)*height);
 const paeth=(a,b,c)=>{const p=a+b-c,x=Math.abs(p-a),y=Math.abs(p-b),z=Math.abs(p-c);return x<=y&&x<=z?a:y<=z?b:c;};
 for(let y=0;y<height;y++){const filter=raw[y*(stride+1)];assert.ok(filter<=4);for(let x=0;x<stride;x++){const at=y*stride+x,left=x>=4?pixels[at-4]:0,up=y?pixels[at-stride]:0,upperLeft=y&&x>=4?pixels[at-stride-4]:0,predictor=filter===0?0:filter===1?left:filter===2?up:filter===3?Math.floor((left+up)/2):paeth(left,up,upperLeft);pixels[at]=(raw[y*(stride+1)+1+x]+predictor)&255;}}
 return {bytes,width,height,pixels};
}
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
test('three cap files match the approved PNGs, and their source pixels when the art archive is mounted',()=>{
 const archival=file=>file.startsWith('art-source/')?join(process.env.BOX_ART_SOURCE_DIR||join(project,'art-source'),file.slice('art-source/'.length)):join(project,file);
 // Distribution checkouts contain the final PNGs and their pinned digests, not the private artwork.
 const expectedFiles={
   10050:'a78c0af4ce7f0dfd97ba5c39697d174775305c2b38ded45fb33f980a33779459',
   10045:'59a6b443c35c8df31afb5d3e9675ffd718df78a69da853c7215e1b74fb3e0c48',
   10237:'cfaedc13a5316366e6801fde8d9528a46dd1f64f0ab9e4b37341ffd56cad0135'
 };
 for(const [id,digest] of Object.entries(expectedFiles))assert.equal(sha(readFileSync(join(publicDir,'assets/wear',id+'.png'))),digest);
 if(process.env.BOX_ART_SOURCE_DIR||existsSync(archival('art-source/episode2-mall-hats/provenance.json'))){
 const meta=JSON.parse(readFileSync(archival('art-source/episode2-mall-hats/provenance.json'),'utf8')),source=png(archival(meta.source.preservedPath));assert.equal(sha(source.bytes),meta.source.sha256);assert.equal(meta.promptIsSummary,true);assert.equal(meta.processing.alphaThreshold,24);
 for(const row of meta.assets){const result=png(join(project,row.path));assert.equal(sha(result.bytes),row.sha256);assert.equal(sha(result.pixels),row.rawRgbaSha256);assert.deepEqual([result.width,result.height],row.cropDimensions);assert.deepEqual(row.views,['front-static']);const [left,top,right,bottom]=row.cropBoxExclusive;assert.equal(result.width,right-left);assert.equal(result.height,bottom-top);let transparent=0,solid=0;
  for(let y=0;y<result.height;y++){assert.deepEqual(result.pixels.subarray(y*result.width*4,(y+1)*result.width*4),source.pixels.subarray(((top+y)*source.width+left)*4,((top+y)*source.width+right)*4));for(let x=0;x<result.width;x++){const alpha=result.pixels[(y*result.width+x)*4+3];if(alpha===0)transparent++;if(alpha>=240)solid++;}}assert.ok(transparent>result.width*result.height*.15,'clear outside and face opening');assert.ok(solid>result.width*result.height*.15,'visible hat material');
 }
 }
 const packText=readFileSync(join(publicDir,'canvas/mall/cap-packs.js'),'utf8'),packData=JSON.parse(packText.slice(packText.indexOf('{')).trim().replace(/;\s*$/,'')),expected=JSON.parse(readFileSync(join(project,'tests/fixtures/source-caps-mining-20261019.json'),'utf8'));
 assert.equal(sha(packText),'10486c5a6d68f6f88b63820d312b42f1d3eea969f6836ff96024ff6a4a254ea0','new source package freeze');assert.equal(expected.oldPackIds.length,13);for(const id of expected.oldPackIds)assert.equal(sha(JSON.stringify(packData[id])),expected.packHashes[id],id+' original registration unchanged');
});

test('original mall cards remain while owned snail hat uses its current source directions and protected snow rabbit remains intact',()=>{
 const records=new Map(),$=selector=>{if(typeof selector==='function')return;let r=records.get(selector);if(!r){r={style:{},htmlValue:'',css(a,b){typeof a==='string'?this.style[a]=b:Object.assign(this.style,a);return this;},text(value){this.label=value;return this;},append(value){this.child=value;return this;},html(value){this.htmlValue=value;return this;},hide(){return this;},show(){return this;},empty(){this.htmlValue='';return this;}};records.set(selector,r);}return r;};
 const context={console,Promise,addEventListener(){},document:{addEventListener(){},querySelector(){return null;},createElement(){return {attributes:{},style:{},getAttribute(k){return this.attributes[k];},set src(v){this.attributes.src=v;}};}},$,mallStorage:{getItem:key=>key==='coin'?'3000':null},parseInt};context.window=context;vm.runInNewContext(readFileSync(join(publicDir,'canvas/mall/cap-packs.js'),'utf8'),context);const native=JSON.stringify(context.CAP_PACKS['10022']);vm.runInNewContext(readFileSync(join(publicDir,'local-inventory.js'),'utf8'),context);vm.runInNewContext(readFileSync(join(publicDir,'canvas/mall/mall.js'),'utf8'),context);
 for(const [id,name] of hats.slice(0,3)){const cfg=context.BoxInventory.describeHat(id,0),oldSrc='assets/wear/'+id+'.png';assert.equal(cfg.src,id==='10045'?'canvas/mall/assets/wear/custom/snail_hat/s.png':oldSrc);assert.equal(cfg.showBody,true);assert.equal(cfg.showFoot,true);for(let direction=1;direction<8;direction++)assert.equal(context.BoxInventory.describeHat(id,direction).src,id==='10045'?'canvas/mall/assets/wear/custom/snail_hat/'+context.CAP_PACKS.snail_hat.dirs[direction].f:cfg.src);
  const layer={dataset:{},style:{},children:[],querySelector(){return this.children[0]||null;},replaceChildren(img){this.children=img?[img]:[];}},body={style:{}},foot={style:{}},top={style:{}},sprite={dataset:{},querySelector:key=>({'.wearBox':layer,'.box':body,'.foot':foot,'.moveTop':top}[key])};context.BoxInventory.applyHat(sprite,id,4);const rear=context.BoxInventory.describeHat(id,4);assert.equal(layer.children[0].attributes.src,rear.src);assert.equal(body.style.visibility,'');assert.equal(foot.style.display,'');assert.equal(layer.style.marginTop,rear.top+'px');
  assert.equal(context.mallImgSrc({id,type:0}),'/legacy/'+oldSrc);
  context.pvShow({id,name,type:0});const preview=records.get('#pvWear');
  assert.equal(records.get('#pvName').label,name);
  assert.equal(cfg.seatFit,true);
  assert.equal(preview.child.getAttribute('src'),'/legacy/'+cfg.src);
  assert.equal(preview.child.style.marginTop,'0');
  assert.equal(preview.style['margin-top'],cfg.top+'px');
  assert.equal(preview.style['margin-left'],cfg.left+'px');
  assert.equal(preview.style.width,cfg.width+'px');
  assert.equal(preview.style.height,cfg.height+'px');
 }
 assert.equal(JSON.stringify(context.CAP_PACKS['10022']),native);assert.equal(context.BoxInventory.describeHat('10022',0).width,62);assert.equal(context.BoxInventory.describeHat('10022',0).seatFit,true);assert.equal(context.BoxInventory.describeHat('10022',4).src,'canvas/mall/assets/wear/custom/10022/n.png');
 const fallback={};vm.runInNewContext(readFileSync(join(publicDir,'canvas/mall/item.js'),'utf8'),fallback);for(const [id,,price] of hats)assert.equal(fallback.item.find(row=>row.id===id).price,price);
 assert.deepEqual(JSON.parse(JSON.stringify(fallback.item)),CATALOG.filter(row=>!row.claim).map(transportCatalogItem));
 const loading=readFileSync(join(publicDir,'local-loading.js'),'utf8');for(const [id] of hats.slice(0,3))assert.ok(loading.includes("'assets/wear/"+id+".png'"));
});
