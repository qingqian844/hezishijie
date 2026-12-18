'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const candidate=path.resolve(process.env.HAT_DIRECTION_CANDIDATE||path.join(__dirname,'..'));
const read=name=>fs.readFileSync(path.join(candidate,'public/legacy',name),'utf8');
function fixture(){
  const requests=[],pending=[],images=[],events=[],root={};let inventoryRefreshes=0,geometryRefreshes=0;
  class ImageStub{
    constructor(){this.complete=false;this.naturalWidth=0;this.naturalHeight=0;images.push(this);}
    set src(value){this.url=value;}
    loaded(width,height){this.complete=true;this.naturalWidth=width;this.naturalHeight=height;this.onload?.();}
    failed(){this.complete=true;this.onerror?.();}
  }
  root.Image=ImageStub;root.fetch=(url,options)=>{requests.push({url,options});return new Promise((resolve,reject)=>pending.push({resolve,reject}));};
  root.CustomEvent=class{constructor(type,options){this.type=type;this.detail=options.detail;}};root.dispatchEvent=event=>events.push(event);
  const context={window:root,Promise,console};
  vm.runInNewContext(read('canvas/mall/cap-packs.js'),context);
  vm.runInNewContext(read('local-crystal-wearables.js'),context);
  vm.runInNewContext(read('local-inventory.js'),context);
  const originalDescribe=root.BoxInventory.describeHat;
  const originalFront=JSON.parse(JSON.stringify(originalDescribe('10050',0)));
  const originalBaozi=JSON.parse(JSON.stringify(originalDescribe('10180',0)));
  root.BoxInventory.refresh=()=>inventoryRefreshes++;root.BoxAvatarGeometry={refresh:()=>geometryRefreshes++};
  vm.runInNewContext(read('local-hat-directions.js'),context);
  const syntheticRow=direction=>({src:'assets/wear/test-fixture-r28.png',frame:{x:direction*100,y:0,width:100,height:120,sheetWidth:1774,sheetHeight:887},width:50,height:60,left:1+direction,top:2,
    scale:1,mirror:false,showBody:true,showFoot:true,paddingBottom:0,attachmentRole:'head',seatFit:true,seatModel:'test-precalibrated',
    headAttachment:{strategy:'hood',fit:direction%2?'rigid':'affine',lidMode:'inside'},imageFrame:{sourceWidth:1774,sourceHeight:887,width:100,height:120,view:'local-direction-reconstruction'},
    headAnchor:{space:'frame-pixels-before-mirror',source:[50,90],target:[26+direction,47],placementAlreadyApplied:true}});
  const bank={schemaVersion:1,coordinateSystem:'host-53',registration:[26.5,56],sourceType:'local-direction-reconstruction',aliases:{baozi:'10180'},
    hats:{'10050':{directions:[originalFront,...Array.from({length:7},(_,i)=>syntheticRow(i+1))]},'10180':{directions:[originalBaozi,...Array.from({length:7},(_,i)=>syntheticRow(i+1))]}}};
  const tick=async()=>{for(let i=0;i<5;i++)await Promise.resolve();};
  return {root,requests,pending,images,events,bank,originalFront,originalBaozi,originalDescribe,tick,
    counts:()=>({inventoryRefreshes,geometryRefreshes}),async accept(value=bank){await tick();pending[0].resolve({ok:true,json:async()=>value});await root.BoxHatDirections.ready;await tick();},
    load(url='assets/wear/test-fixture-r28.png',width=1774,height=887){const image=images.find(entry=>entry.url===url);assert.ok(image,'the requested image exists');image.loaded(width,height);return image;}};
}

test('one pending bank request retains the original descriptor and fails without frame-driven retries',async()=>{
  const f=fixture();for(let i=0;i<30;i++)assert.equal(f.root.BoxInventory.describeHat('10050',4).src,f.originalFront.src);
  await f.tick();assert.equal(f.requests.length,1);assert.equal(f.requests[0].url,'/legacy/data/hat-directions-r28.json');
  assert.equal(f.requests[0].options.credentials,'same-origin');f.pending[0].reject(Error('offline'));assert.equal(await f.root.BoxHatDirections.ready,false);
  for(let i=0;i<30;i++)assert.equal(f.root.BoxHatDirections.describe('10050',4),null);
  assert.equal(f.root.BoxHatDirections.status,'failed');assert.equal(f.requests.length,1);assert.equal(f.images.length,0);
});

test('complete rows wait for actual image dimensions and bypass the old registration once ready',async()=>{
  const f=fixture();await f.accept();assert.equal(f.root.BoxHatDirections.status,'ready');
  assert.equal(f.root.BoxHatDirections.describe('10050',4),null);assert.equal(f.root.BoxInventory.describeHat('10050',4).directionRegistration,undefined);
  assert.equal(f.images.length,1);f.load();await f.tick();const cfg=f.root.BoxInventory.describeHat('10050',4);
  assert.equal(cfg.directionRegistration,true);assert.equal(cfg.sourceType,'local-direction-reconstruction');assert.equal(cfg.id,'10050');
  assert.equal(cfg.left,5);assert.equal(cfg.top,2);assert.equal(cfg.width,50);assert.equal(cfg.height,60);assert.equal(cfg.frame.x,400);
  assert.equal(cfg.headAttachment.fit,'affine');assert.equal(cfg.headAnchor.sheetSource[0],450);assert.equal(cfg.imageFrame.sourceWidth,1774);
  assert.ok(Object.isFrozen(cfg)&&Object.isFrozen(cfg.frame)&&Object.isFrozen(cfg.headAnchor.source));
  assert.equal(f.root.BoxHatDirections.describe('10050',12),cfg);assert.equal(f.root.BoxHatDirections.describe('10050',-4),cfg);
  assert.equal(f.images.length,1);assert.ok(f.counts().inventoryRefreshes>=2&&f.counts().geometryRefreshes>=2);
});

test('preserved S row keeps original image, placement, fit and mirror; canonical aliases share one descriptor',async()=>{
  const f=fixture();await f.accept();f.root.BoxHatDirections.describe('10050',0);f.load(f.originalFront.src,590,514);await f.tick();
  const cfg=f.root.BoxInventory.describeHat('10050',0);for(const key of ['src','width','height','top','left','mirror'])assert.equal(cfg[key],f.originalFront[key]??false,key);
  assert.equal(cfg.imageFrame.view,'static-front');assert.equal(cfg.sourceType,undefined);assert.equal(cfg.preservedOriginalFront,true);
  assert.equal(cfg.headAttachment.fit,f.originalFront.headAttachment.fit);assert.equal(cfg.headAnchor.placementAlreadyApplied,true);
  f.root.BoxHatDirections.describe('baozi',2);f.load();await f.tick();const alias=f.root.BoxInventory.describeHat('baozi',2),canonical=f.root.BoxInventory.describeHat('10180',2);
  assert.equal(alias,canonical);assert.equal(alias.id,'10180');assert.equal(alias.frame.x,200);
});

test('image error or dimension mismatch stays on original fallback and does not start repeated images',async()=>{
  for(const mode of ['error','size']){
    const f=fixture();await f.accept();f.root.BoxHatDirections.describe('10050',3);
    if(mode==='error')f.images[0].failed();else f.images[0].loaded(100,100);await f.tick();
    for(let i=0;i<30;i++){assert.equal(f.root.BoxHatDirections.describe('10050',3),null);assert.equal(f.root.BoxInventory.describeHat('10050',3).src,f.originalFront.src);}
    assert.equal(f.images.length,1);assert.equal(f.requests.length,1);
  }
});

test('invalid bank crop, partial direction set, fit or conflicting dimensions fails atomically',async()=>{
  const cases=[bank=>bank.hats['10050'].directions.pop(),bank=>bank.hats['10050'].directions[1].frame.x=1774,
    bank=>bank.hats['10050'].directions[1].headAttachment.fit='unknown',bank=>bank.hats['10050'].directions[1].headAnchor.placementAlreadyApplied=false,
    bank=>{bank.hats['10180'].directions[1].imageFrame.sourceWidth=2000;bank.hats['10180'].directions[1].frame.sheetWidth=2000;}];
  for(const change of cases){const f=fixture();change(f.bank);await f.accept();assert.equal(f.root.BoxHatDirections.status,'failed');assert.equal(f.root.BoxHatDirections.describe('10050',1),null);assert.equal(f.root.BoxInventory.describeHat('10050',1).directionRegistration,undefined);assert.equal(f.requests.length,1);}
});

test('bank records cannot change vehicles, costumes, effects or cabins',async()=>{
  const f=fixture(),ids=['40034','10007','ghost','10119'];const before=ids.map(id=>JSON.parse(JSON.stringify(f.originalDescribe(id,2))));
  for(const id of ids)f.bank.hats[id]={directions:structuredClone(f.bank.hats['10050'].directions)};
  await f.accept();ids.forEach((id,index)=>assert.deepEqual(JSON.parse(JSON.stringify(f.root.BoxInventory.describeHat(id,2))),before[index]));
  assert.equal(f.images.length,0);
});

test('unowned incomplete directional descriptors never suppress the original registration',async()=>{
  const f=fixture();f.root.BoxHatDirections={describe:()=>({...f.originalFront,directionRegistration:true,sourceType:'local-direction-reconstruction',left:999}),isDescriptor:()=>false};
  assert.equal(f.root.BoxInventory.describeHat('10050',0).left,f.originalFront.left);
});

test('birth gift and historic 10026 both sit on the eight real, registered Kela cap views',()=>{
 const {root}=fixture();
 const dirs=new Set();
 for(let d=0;d<8;d++){
  const live=root.BoxInventory.describeHat('kucha',d),legacy=root.BoxInventory.describeHat('10026',d);
  assert.equal(live.attachmentRole,'head');assert.equal(live.seatFit,true);
  assert.equal(live.headAnchor.placementAlreadyApplied,true);
  assert.equal(live.imageFrame.view,'source-direction');
  assert.equal(live.showBody,true);assert.equal(live.showFoot,true);
  assert.equal(legacy.id,'10026');assert.equal(live.src,legacy.src);
  assert.deepEqual(legacy.headAnchor,live.headAnchor);assert.ok(fs.existsSync(path.join(candidate,'public/legacy',live.src)));
  dirs.add(live.src);
 }
 assert.equal(dirs.size,8);
});

test('绿色小卫士五张供图覆盖八向，保留弹簧并与旧编号共用注册点',()=>{
  const {root}=fixture(),inventory=root.BoxInventory;
  const variants=new Set();
  for(let dir=0;dir<8;dir++){
    const cfg=inventory.describeHat('guard',dir),alias=inventory.describeHat('10024',dir);
    assert.deepEqual({...alias},{...cfg,id:'10024'});
    const png=fs.readFileSync(path.join(candidate,'public/legacy',cfg.src));
    assert.ok(Math.abs(cfg.width*png.readUInt32BE(20)/png.readUInt32BE(16)-cfg.height)<0.01);
    assert.equal(cfg.top+cfg.height,54);assert.equal(cfg.left+cfg.width/2,26.5);
    assert.equal(cfg.showFoot,true);assert.equal(cfg.showBody,false);
    variants.add(cfg.src+':'+cfg.mirror);
    assert.equal(inventory.describeHat('10110',dir).src,inventory.describeHat('zztest',dir).src);
  }
  assert.equal(variants.size,8);
});

test('当前装扮预取正面和转身图集一次，省流模式及未知装扮不预取',async()=>{
  const f=fixture(),api=f.root.BoxHatDirections;
  api.prepareTurn('10050');await f.accept();
  assert.equal(f.images.length,0);
  f.root.navigator={connection:{saveData:true}};
  api.prepareTurn('10050');assert.equal(f.images.length,0);
  f.root.navigator.connection.saveData=false;
  api.prepareTurn('unknown');assert.equal(f.images.length,0);
  for(let i=0;i<20;i++)api.prepareTurn('10050');
  assert.equal(f.images.length,2);
  assert.equal(api.describe('10050',7),null);
  f.load();f.load(f.originalFront.src,590,514);await f.tick();
  for(let i=0;i<8;i++)assert.equal(api.describe('10050',i).id,'10050');
  assert.equal(f.images.length,2);
});

test('照相机等待目标方向的图集解码，和场景共用一份图片',async()=>{
  const f=fixture();await f.accept();
  let finished=false;
  const first=f.root.BoxHatDirections.preparePhoto('10050',5).then(()=>finished=true);
  const second=f.root.BoxHatDirections.preparePhoto('10050',5);
  await f.tick();assert.equal(finished,false);assert.equal(f.images.length,1);
  f.load();await Promise.all([first,second]);assert.equal(finished,true);
  assert.equal(f.root.BoxInventory.describeHat('10050',5).directionRegistration,true);
  await f.root.BoxHatDirections.preparePhoto('default',0);
  await f.root.BoxHatDirections.preparePhoto('10050',5);assert.equal(f.images.length,1);
});
