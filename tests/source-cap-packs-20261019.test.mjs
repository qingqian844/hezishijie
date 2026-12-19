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
// 原包的偏移是未贴合的预览值。实际佩戴用 PNG 像素接触点，镜像在图片坐标里计算一次。
function assertContact(view) {
 const {src,headAnchor:anchor,imageFrame:frame,width,height,top,left,mirror}=view;
 assert.equal(view.attachmentRole,'head',src);
 assert.equal(view.seatModel,'pixel-contact-native-frame-v3',src);
 assert.equal(view.seatFit,true);
 assert.equal(anchor.placementAlreadyApplied,true);
 assert.equal(anchor.space,'frame-pixels-before-mirror');
 const bytes=read('public/legacy/'+src);
 assert.equal(frame.sourceWidth,bytes.readUInt32BE(16),src);
 assert.equal(frame.sourceHeight,bytes.readUInt32BE(20),src);
 const [x,y]=anchor.source,[tx,ty]=anchor.target;
 assert.ok(x>=0&&x<=frame.width&&y>=0&&y<=frame.height,src);
 assert.ok(width>0&&height>0&&Math.abs(height-width*frame.height/frame.width)<0.0001,src);
 assert.ok(Math.abs(left+width*(mirror?1-x/frame.width:x/frame.width)-tx)<0.0001,src);
 assert.ok(Math.abs(top+height*y/frame.height-ty)<0.0001,src);
 if(view.seatStrategy==='surface')assert.ok(tx>=25&&tx<=28&&ty>=10&&ty<=17,src);
}
test('canonical owned hats, transports, gift aliases, and new source IDs choose all eight real source views',()=>{
 const nonHead={snailcar:'vehicle',aomamabanma:'vehicle',falalabaozi:'vehicle',paopaohu:'vehicle',tieniuiniu:'vehicle',zhentan007:'vehicle',
   meiying_b:'effect',paopaotun:'costume',shituotuo:'costume',tent:'costume'};
 for(const [id,packId]of Object.entries({...Object.fromEntries(Object.keys(packs).map(id=>[id,id])),...aliases,'10181':'meiying_b','10111':'meiying_b'}))for(let d=0;d<8;d++){
  const actual=describe(id,d),p=packs[packId],cfg=p.dirs[d];
  assert.equal(actual.src,'canvas/mall/assets/wear/custom/'+packId+'/'+cfg.f,id+' '+d);
  assert.equal(actual.mirror,!!cfg.mirror);
  assert.equal(actual.showBody,Number(p.sbody)!==0);
  assert.equal(actual.showFoot,Number(p.sfoot)!==0);
  assert.ok(fs.existsSync(path.join(app,'public/legacy',actual.src)));
  if(!Object.hasOwn(nonHead,packId)){assertContact(actual);continue;}
  assert.equal(actual.attachmentRole,nonHead[packId]);
  if(nonHead[packId]==='vehicle')assert.equal(actual.hideRider,true);
  assert.equal(actual.width,cfg.w??p.w??64);
  assert.equal(actual.top,cfg.mt??p.mt??-8);
  assert.equal(actual.left,cfg.ml??p.ml??-8);
 }
 for(const id of ['10106','10120'])assert.ok(Array.from({length:8},(_,d)=>describe(id,d)).every(r=>r.src.includes('/wear/custom/')));
});
test('旧帽保留原图和轮廓，棒棒糖、兔子与白菜校准帽口，小帮工保留八向原图和旧正面资源',()=>{
 for(const [id,views]of Object.entries(expected.protectedViews))for(let d=0;d<8;d++){
  const view=plain(describe(id,d)),prior=views[d];
  assertContact(view);
  if(id==='10318'){
   assert.equal(view.seatStrategy,'surface');
   assert.equal(view.imageFrame.view,'source-direction');
   assert.equal(view.width,prior.width);
   assert.equal(view.showBody,prior.showBody);
   assert.equal(view.showFoot,prior.showFoot);
   continue;
  }
  assert.equal(view.seatStrategy,'hood');
  // Keep the original PNG, mirroring and every unadjusted view. The fallback
  // does not load the turnaround bank, so its front candy view is independent.
  const fitted={
   '10050:0':{width:80,top:-24.2,left:-13.5,height:80*514/590},
   '10022:6':{left:.55,top:-21.8},
   '10118:1':{width:108,top:-35.5,left:-38.5,height:108*1199/1312},
   '10118:6':{width:92,top:-36.5,left:-24,height:92*1199/1312},
   '10118:7':{width:110,top:-34.3,left:-22.6,height:110*1199/1312}
  }[id+':'+d]||{};
  for(const [key,value]of Object.entries({...prior,...fitted})){
   if(key==='height')assert.ok(Math.abs(view.height-value)<0.00001,id+' '+d);
   else if(key!=='seatModel'&&key!=='seatStrategy')assert.deepEqual(view[key],value,id+' '+d+' '+key);
  }
 }
 assert.equal(new Set(Array.from({length:8},(_,d)=>describe('10318',d).src)).size,8);
 assert.equal(sha(read('public/legacy/'+expected.protectedViews['10318'][0].src)),'f29a572647694705abfbd3971814ddeceedbe1f52ac6fb38ea073cd6e5f1f0cc');
 assert.equal(sha(code.match(/const DIRECTIONAL = ([^\r\n]+);/)[1]),expected.reconstructedDirectionsHash,'old reconstructed view tables remain available');
});
test('rear masks use source under-body layers and source float/sink styles cleanly restore when switching hats',()=>{
 const list=()=>{const values=new Set();return {add:v=>values.add(v),remove:v=>values.delete(v),toggle(v,on){on?values.add(v):values.delete(v);},contains:v=>values.has(v)};};
 const image={style:{},classList:list(),attributes:{},getAttribute(name){return this.attributes[name];},set src(value){this.attributes.src=value;}};
 const layer={dataset:{},style:{},querySelector(){return image;},replaceChildren(){},removeAttribute(){}};
 const body={style:{zIndex:'7'}},foot={style:{}},top={style:{top:'2px'},classList:list()},bottom={style:{},classList:list()};const sprite={dataset:{},querySelector:key=>({'.wearBox':layer,'.box':body,'.foot':foot,'.moveTop':top,'.moveBottom':bottom}[key])};
 for(const id of ['10181','10111','meiying_b']){
  context.window.BoxInventory.applyHat(sprite,id,0);assert.equal(sprite.dataset.phantom,'1');
  assert.equal(sprite.dataset.locomotion,'float');assert.equal(body.style.zIndex,'4');
  context.window.BoxInventory.applyHat(sprite,'default',0);assert.equal(sprite.dataset.phantom,undefined);
 }
 context.window.BoxInventory.applyHat(sprite,'diaochan',4);assert.equal(body.style.zIndex,'4');assert.equal(layer.style.zIndex,'3');context.window.BoxInventory.applyHat(sprite,'diaochan',0);assert.equal(body.style.zIndex,'7');assert.equal(layer.style.zIndex,'4');
 context.window.BoxInventory.applyHat(sprite,'tent',0);assert.equal(top.style.top,'10px');context.window.BoxInventory.applyHat(sprite,'paopaotun',0);assert.equal(top.style.top,'2px');assert.equal(top.classList.contains('spaceFloat'),true);assert.equal(bottom.classList.contains('spfFix'),true);context.window.BoxInventory.applyHat(sprite,'10050',0);assert.equal(top.classList.contains('spaceFloat'),false);assert.equal(bottom.classList.contains('spfFix'),false);assert.equal(body.style.zIndex,'7');assert.equal(body.style.visibility,'');
});
test('source aliases identify the existing product without creating duplicate prices or catalog slots',()=>{
 // 旧目录按商品身份比较，不受新页插入顺序影响；只接纳已核对的价格、别名及购买条件变化。
 const changes={
  // 沉睡器与原道具 10110 对应；旧包 zztest 仍是商城同一件盒帽，并非新商品。
  zztest:{aliases:['10110']},
  // 昆塔会白头巾仍沿用原条目；老存档的数字编号不是第二件商品。
  scarfw:{aliases:['10028']},
  '10162':{price:199,currency:'crystals',purchasable:true,communityPage:4,communityOrder:1,description:'保护皮肤，防止晒伤！为你抵挡大太阳！'},
  ice:{price:179,currency:'crystals',purchasable:true,communityPage:4,communityOrder:5,sourceId:'10159',aliases:['10159'],originalPrice:199,discountLabel:'9折',description:'太热了，快把自己伪装成冰块吧！'},
  '10119':{currency:'coins',purchasable:true,communityPage:8,communityOrder:6,description:'带你环游盒子世界。'},
  snailcar:{sourceId:'40000',aliases:['40000'],currency:'coins',purchasable:true,transportPage:2,mallOrder:2,originalPrice:1000,discountLabel:'8折'},
  '40029':{purchasable:true},'40028':{purchasable:true}
 };
 const byId=new Map(CATALOG.map(row=>[row.id,row]));
 assert.equal(byId.size,CATALOG.length);
 for(const [id,source] of [['zztest','10110'],['scarfw','10028']]){
  const matches=CATALOG.filter(r=>r.id===source||r.id===id||r.aliases?.includes(source)||r.aliases?.includes(id));
  assert.deepEqual(matches.map(r=>r.id),[id]);
  assert.deepEqual(matches[0].aliases,[source]);
 }
 for(const old of expected.oldCatalog){
  const row={...old,...changes[old.id]};
  if(Object.hasOwn(aliases,row.id))row.aliases=[aliases[row.id]];
  if(row.previewReason==='crystal-payment-unavailable'){
   if(row.id==='10265')row.previewReason='wear-source-unavailable';
   else{delete row.previewReason;row.purchasable=true;}
  }
  assert.deepEqual(byId.get(row.id),row,row.id);
  byId.delete(row.id);
 }
 assert.deepEqual([...byId.keys()],'falalabaozi aomamabanma 10259 10252 10161 10160 10246 10245 10244 10017 10016 10076 10031 10105 10081 10224 10083 10082 10086 10085 10038 10030 10123 10029 10023 10147 10206 paopaotun 10196 10192 10191 10168 beegift 10053 10051 konglong tuzhu'.split(' '));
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
