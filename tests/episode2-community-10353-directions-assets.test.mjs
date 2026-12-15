import test from 'node:test';
import {sourcePath} from './helpers/archived-art.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {readRgbaPng} from './helpers/read-rgba-png.mjs';
const root=path.resolve(import.meta.dirname,'..'),source='art-source/episode2-community-10353-directions';
const read=p=>fs.readFileSync(sourcePath(root,p));
const json=p=>JSON.parse(read(p));
const hash=b=>createHash('sha256').update(b).digest('hex');
const pro=json(source+'/provenance-v1.json'),map=json(source+'/10353-direction-map-v1.json');
const dirs=['s','se','e','ne','n','nw','w','sw'];
const images=new Map(pro.directions.map(r=>[r.direction,readRgbaPng(read(r.runtimePath))]));
const alpha=(p,x,y)=>x<0||y<0||x>=p.width||y>=p.height?0:p.alphaAt(x,y);

test('10353 retains the exact old front bytes and URL, with explicit old/new registration and complete eight-direction contract',()=>{
 assert.equal(map.id,'10353');assert.equal(map.name,'爱心烛焰');assert.equal(pro.itemId,'10353');
 assert.equal(map.static,true);assert.equal(map.originalTiming,null);
 assert.deepEqual(pro.directions.map(r=>r.direction),dirs);
 assert.deepEqual(pro.oldFrontCandidate,{width:54,top:-48,left:-1});
 assert.deepEqual(pro.newFrontCandidate,{width:54,top:-60.73,left:-0.289});
 assert.equal(hash(read(pro.frontReference.path)),'b04eebc64cd31aed51fe10363a8094b3d4da869c7b4518ca97158912934a66f9');
 assert.equal(map.dirs[0].runtimeUrl,'/legacy/assets/wear/community/10353-v1.png');
 assert.deepEqual(read(pro.directions[0].runtimePath),read(pro.frontReference.path));
 assert.deepEqual(read(pro.directions[0].rawPath),read(pro.frontReference.path));
 for(const r of pro.directions){
  const cfg=map.dirs[r.index];assert.equal(cfg.direction,dirs[r.index]);assert.equal(cfg.bodyDirection,(3-r.index+8)%8);
  for(const key of ['runtimePath','runtimeUrl','width','top','left'])assert.equal(cfg[key],r[key]);
  assert.equal(cfg.mirror,false);assert.equal(cfg.showBody,true);assert.equal(cfg.showFoot,true);assert.equal(cfg.scaleX,1);assert.equal(cfg.scaleY,1);
  assert.equal(r.static,true);assert.equal(r.originalRegistration,null);assert.equal(r.originalFrameRate,null);assert.equal(r.independentlyGenerated,r.index!==0);
 }
 assert.deepEqual(fs.readdirSync(path.join(root,'public/legacy/assets/wear/community/directions/10353')).sort(),dirs.map(d=>d+'-v1.png').sort());
});

test('raw/runtime files are direct copies with genuine transparent exterior under every candle',()=>{
 const samples=json(source+'/alpha-sampling-v1.json');assert.equal(samples.runtimeBytesUnmodified,true);
 for(const r of pro.directions){
  const png=images.get(r.direction),opening=r.image.wearerOpening;
  assert.equal(hash(read(r.runtimePath)),r.sha256);assert.equal(hash(read(r.rawPath)),r.rawSha256);assert.deepEqual(read(r.runtimePath),read(r.rawPath));
  if(r.promptPath){assert.equal(hash(read(r.promptPath)),r.promptSha256);assert.equal(r.generatedSha256,r.sha256);}
  assert.equal(png.width,1024);assert.equal(png.height,1536);assert.deepEqual(png.corners,[0,0,0,0]);assert.ok(png.transparent>1_000_000);assert.ok(png.opaque>300_000);
  assert.equal(opening.samples.length,15);
  for(const sample of opening.samples)assert.equal(png.alphaAt(...sample.point),0,r.direction+' lower transparent window '+sample.point);
  for(let y=1450;y<1536;y++)for(let x=350;x<700;x++)assert.equal(png.alphaAt(x,y),0,r.direction+' exact exterior alpha '+x+','+y);
  for(const f of r.image.faceClearances){assert.equal(alpha(png,...f.hatPixel),0);assert.equal(f.alpha,0);assert.equal(f.outsideHatCanvas,true);}
  assert.deepEqual(samples.directions.find(s=>s.direction===r.direction).image.wearerOpening,opening);
 }
});

test('seven independently generated views have distinct prompts/bytes and are not exact opposite-side mirrored rasters',()=>{
 const generated=json(source+'/generated-files-v1.json');assert.equal(generated.length,7);assert.equal(new Set(generated.map(r=>r.generatedPath)).size,7);
 assert.deepEqual(new Set(generated.map(r=>r.direction)),new Set(dirs.slice(1)));
 assert.equal(new Set(pro.directions.map(r=>r.sha256)).size,8);
 for(const g of generated){assert.equal(g.generator,'builtin image_gen');assert.equal(g.selected,true);assert.match(read(g.promptPath).toString('utf8'),/independent geometric rotation/);}
 for(const[a,b]of [['se','sw'],['e','w'],['ne','nw']]){
  const p=images.get(a),q=images.get(b);assert.notEqual(hash(p.pixels),hash(q.pixels));
  const flip=Buffer.alloc(p.pixels.length);
  for(let y=0;y<p.height;y++)for(let x=0;x<p.width;x++)p.pixels.copy(flip,(y*p.width+x)*4,(y*p.width+p.width-1-x)*4,(y*p.width+p.width-x)*4);
  assert.notEqual(hash(flip),hash(q.pixels),a+'/'+b+' must not be an exact mirror');
 }
 const pink=new Map();
 for(const d of dirs){const png=images.get(d);let count=0;for(let y=0;y<420;y++)for(let x=0;x<png.width;x++){const at=(y*png.width+x)*4,[red,g,b,a]=png.pixels.subarray(at,at+4);if(a>=240&&red>190&&g<170&&b>120&&b>g*1.25)count++;}pink.set(d,count);assert.equal(count,pro.directions.find(r=>r.direction===d).image.flamePinkPixels);}
 for(const d of ['ne','n','nw'])assert.equal(pink.get(d),0,'actual rear flame pixels have no front pink heart');
 for(const d of ['e','w'])assert.ok(pink.get(d)>0&&pink.get(d)<pink.get('s')*.25,'actual side heart is edge-on');
 for(const d of ['se','sw'])assert.ok(pink.get(d)>6000,'actual diagonal front heart remains visible');
});

test('measured actual opaque wax-base supports seat over original native crown, rather than a whole-image bounding box',()=>{
 const fit=json(source+'/registration-candidates-v1.json'),native=json(pro.nativeBodyReference.path);
 assert.equal(fit.minimumCoreOverlap,1);assert.equal(fit.directions.length,8);
 for(const f of fit.directions){
  const r=pro.directions.find(r=>r.direction===f.direction),png=images.get(r.direction),body=readRgbaPng(read(f.bodyPath)),scale=r.width/png.width;
  assert.equal(hash(read(f.bodyPath)),f.bodySha256);assert.equal(hash(Buffer.from(native[r.bodyDirection])),f.nativeSvgStringSha256);
  assert.equal(f.supports.length,5);assert.ok(Math.abs(r.left+r.base.shaftCenter*scale-26.5)<.001);
  for(const s of f.supports){
   const[x,y]=s.hatPixel;assert.ok(png.alphaAt(x,y)>=240);assert.ok(alpha(png,x,y+1)<240);
   for(let yy=y+1;yy<png.height;yy++)assert.ok(png.alphaAt(x,yy)<240,'support must be final actual core pixel');
   const nativeX=r.left+x*scale;assert.ok(Math.abs(nativeX-s.nativeX)<.001);
   const column=Math.round(nativeX*8);let crown=0;while(crown<body.height&&body.alphaAt(column,crown)<240)crown++;
   assert.equal(crown/8,s.crownY);assert.ok(Math.abs(r.top+y*scale-s.nativeY)<.001);
   assert.ok(s.overlap>.999&&s.overlap<2);assert.ok(body.alphaAt(...s.nativeBodyPixel)>=240,'original native body must exist at hat base');
  }
 }
});

test('preserved recording/native/source audit evidence has current hashes and explicit rear/timing boundaries',()=>{
 for(const r of [pro.frontReference,pro.sourceMatrix,pro.recordingReference,pro.nativeBodyReference,pro.localSourceAudit,pro.collectionAudit,pro.registrationReference])assert.equal(hash(read(r.path)),r.sha256);
 assert.equal(pro.sourceMatrix.row.id,'10353');assert.equal(pro.sourceMatrix.row.name,'爱心烛焰');assert.equal(pro.sourceMatrix.row.communityPage,3);assert.equal(pro.sourceMatrix.row.communityOrder,3);
 assert.equal(pro.recordingReference.validMediaSeconds,688.719266);
 const local=json(pro.localSourceAudit.path),collection=json(pro.collectionAudit.path);
 assert.equal(local.sourceSwfInventory.length,18);assert.equal(collection.fullCatalogueUniqueAssets,186);assert.equal(collection.requestedGameSKUs['10353'],'爱心烛焰');
 assert.match(pro.boundary,/Rear geometry is inferred/);assert.match(pro.boundary,/No original hat SWF/);assert.match(pro.previewBoundary,/Not a browser screenshot/);assert.match(pro.visualBoundary,/no drawn user box/);
});

test('freeze validates every owned formal file and keeps runtime/UI acceptance pending',()=>{
 const freeze=json(source+'/freeze-v1.json');assert.equal(freeze.itemId,'10353');assert.equal(freeze.runtimeWired,false);assert.equal(freeze.currentUiAccepted,false);assert.ok(freeze.files.length>=35);
 for(const r of freeze.files){const b=read(r.path);assert.equal(b.length,r.bytes,r.path);assert.equal(hash(b),r.sha256,r.path);}
 assert.ok(freeze.files.some(r=>r.path===source+'/10353-direction-map-v1.json'));
 assert.ok(freeze.files.some(r=>r.path==='tests/episode2-community-10353-directions-assets.test.mjs'));
 assert.ok(freeze.files.some(r=>r.path==='docs/EPISODE2-COMMUNITY-10353-DIRECTIONS.md'));
});
