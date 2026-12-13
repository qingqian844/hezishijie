import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {CATALOG} from '../server/catalog.mjs';
const app=path.resolve(import.meta.dirname,'..'),read=file=>fs.readFileSync(path.join(app,file)),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const expected=JSON.parse(read('tests/fixtures/source-caps-mining-20261019.json'));
const code=read('public/legacy/local-inventory.js').toString(),context={window:{},document:{querySelector(){return null;}}};
vm.createContext(context);vm.runInContext(read('public/legacy/canvas/mall/cap-packs.js').toString(),context);vm.runInContext(code,context);
const packs=context.window.CAP_PACKS,describe=context.window.BoxInventory.describeHat,plain=value=>JSON.parse(JSON.stringify(value));
const aliases={'10045':'snail_hat','40007':'paopaohu','40008':'tieniuiniu','40006':'zhentan007','10120':'sunflower','10106':'zhihuihuapen','10180':'baozi'};

test('all 49 registrations match frozen source evidence while the original 13 stay unchanged',()=>{
 assert.equal(Object.keys(packs).length,49);assert.equal(expected.oldPackIds.length,13);
 for(const [id,hash]of Object.entries(expected.packHashes))assert.equal(sha(JSON.stringify(packs[id])),hash,id);
});
test('every newly downloaded asset remains its exact public HTTP PNG bytes',()=>{
 assert.equal(expected.resources.length,322);
 for(const row of expected.resources){const bytes=read(row.file);assert.equal(sha(bytes),row.sha256,row.file);assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a',row.file);assert.ok(bytes.readUInt32BE(16)>0);assert.ok(bytes.readUInt32BE(20)>0);assert.match(row.url,/^http:\/\/b2\.sjcmc\.cn:16839\/legacy\/(?:wear\/custom\/[\w]+\/[\w-]+\.png|UI\/item\/13\.png)$/);}
});
test('canonical owned hats, transports, gift aliases, and new source IDs choose all eight real source views',()=>{
 for(const [id,packId]of Object.entries({...Object.fromEntries(Object.keys(packs).filter(id=>!['10022','10318'].includes(id)).map(id=>[id,id])),...aliases}))for(let d=0;d<8;d++){
  const actual=describe(id,d),p=packs[packId],cfg=p.dirs[d];assert.equal(actual.src,'canvas/mall/assets/wear/custom/'+packId+'/'+cfg.f,id+' '+d);assert.equal(actual.width,cfg.w??p.w??64);assert.equal(actual.top,cfg.mt??p.mt??-8);assert.equal(actual.left,cfg.ml??p.ml??-8);assert.equal(actual.mirror,!!cfg.mirror);assert.equal(actual.showBody,Number(p.sbody)!==0);assert.equal(actual.showFoot,Number(p.sfoot)!==0);assert.ok(fs.existsSync(path.join(app,'public/legacy',actual.src)));
 }
 for(const id of ['10106','10120'])assert.ok(Array.from({length:8},(_,d)=>describe(id,d)).every(r=>r.src.includes('/wear/custom/')));
});
test('three protected hats and the police gift retain every exact prior descriptor and preserved fallback mapping',()=>{
 for(const [id,views]of Object.entries(expected.protectedViews))for(let d=0;d<8;d++)assert.deepEqual(plain(describe(id,d)),views[d],id+' '+d);
 assert.equal(sha(code.match(/const DIRECTIONAL = ([^\r\n]+);/)[1]),expected.reconstructedDirectionsHash,'old reconstructed view tables remain available');
});
test('rear masks use source under-body layers and source float/sink styles cleanly restore when switching hats',()=>{
 const list=()=>{const values=new Set();return {add:v=>values.add(v),remove:v=>values.delete(v),toggle(v,on){on?values.add(v):values.delete(v);},contains:v=>values.has(v)};};
 const image={style:{},classList:list(),attributes:{},getAttribute(name){return this.attributes[name];},set src(value){this.attributes.src=value;}};
 const layer={dataset:{},style:{},querySelector(){return image;},replaceChildren(){},removeAttribute(){}};
 const body={style:{zIndex:'7'}},foot={style:{}},top={style:{top:'2px'},classList:list()},bottom={style:{},classList:list()};const sprite={dataset:{},querySelector:key=>({'.wearBox':layer,'.box':body,'.foot':foot,'.moveTop':top,'.moveBottom':bottom}[key])};
 context.window.BoxInventory.applyHat(sprite,'diaochan',4);assert.equal(body.style.zIndex,'4');assert.equal(layer.style.zIndex,'3');context.window.BoxInventory.applyHat(sprite,'diaochan',0);assert.equal(body.style.zIndex,'7');assert.equal(layer.style.zIndex,'4');
 context.window.BoxInventory.applyHat(sprite,'tent',0);assert.equal(top.style.top,'10px');context.window.BoxInventory.applyHat(sprite,'paopaotun',0);assert.equal(top.style.top,'2px');assert.equal(top.classList.contains('spaceFloat'),true);assert.equal(bottom.classList.contains('spfFix'),true);context.window.BoxInventory.applyHat(sprite,'10050',0);assert.equal(top.classList.contains('spaceFloat'),false);assert.equal(bottom.classList.contains('spfFix'),false);assert.equal(body.style.zIndex,'7');assert.equal(body.style.visibility,'');
});
test('source aliases identify the existing product without creating duplicate prices or catalog slots',()=>{
 assert.deepEqual(CATALOG.slice(0,expected.oldCatalog.length).map(row=>{const copy={...row};if(Object.hasOwn(aliases,copy.id)&&copy.id!=='10180')delete copy.aliases;return copy;}),expected.oldCatalog);
 assert.equal(CATALOG.length,expected.oldCatalog.length+2);
 for(const [id,alias]of Object.entries(aliases).filter(([id])=>id!=='10180')){const rows=CATALOG.filter(row=>row.id===id||row.id===alias||row.aliases?.includes(alias));assert.equal(rows.length,1);assert.equal(rows[0].id,id);}
 assert.equal(CATALOG.find(row=>row.id==='10045').price,100);assert.equal(CATALOG.find(row=>row.id==='10120').price,313);assert.equal(CATALOG.find(row=>row.id==='10106').price,100);assert.equal(CATALOG.find(row=>row.id==='40007').price,100000);
 assert.deepEqual(CATALOG.filter(row=>row.mallPage===2).sort((a,b)=>a.mallOrder-b.mallOrder).map(row=>row.id),['40034','40029','40004','40028','40009','40008','40007','40006','40005']);
});
test('camp appearances are claim-only and cannot be purchased or claimed through the general gift endpoint',()=>{
 const store=createStore({filename:':memory:',accountNumber:()=> '9876501'});try{const p=store.createUser({name:'阵营帽契约',passwordHash:'scrypt$test-isolated'}),before=JSON.stringify(store.getProfile(p.account));
  for(const id of ['konglong','tuzhu']){const row=CATALOG.find(row=>row.id===id);assert.equal(row.price,0);assert.equal(row.purchasable,false);assert.equal(row.claim,'camp');assert.throws(()=>store.purchase(p.account,id));assert.throws(()=>store.claimGift(p.account,id));}
  assert.equal(JSON.stringify(store.getProfile(p.account)),before);
 }finally{store.close();}
});
