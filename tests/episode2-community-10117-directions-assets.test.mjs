import test from 'node:test';
import {sourcePath} from './helpers/archived-art.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {readRgbaPng} from './helpers/read-rgba-png.mjs';

const root=path.resolve(import.meta.dirname,'..');
const source='art-source/episode2-community-10117-directions';
const read=p=>fs.readFileSync(sourcePath(root,p));
const json=p=>JSON.parse(read(p));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const provenance=json(source+'/provenance-v2.json');
const map=json(source+'/10117-direction-map-v2.json');
const directions=['s','se','e','ne','n','nw','w','sw'];
const cache=new Map();
const pixels=r=>{if(!cache.has(r.direction))cache.set(r.direction,readRgbaPng(read(r.runtimePath)));return cache.get(r.direction);};

test('10117 direction domain and preserved south URL/bytes/width/left remain exact',()=>{
 assert.equal(map.id,'10117');assert.equal(provenance.itemId,'10117');
 assert.equal(map.version,2);assert.equal(map.static,true);assert.equal(map.originalTiming,null);
 assert.deepEqual(provenance.directions.map(r=>r.direction),directions);
 assert.equal(new Set(provenance.directions.map(r=>r.sha256)).size,8);
 for(const r of provenance.directions){
  const cfg=map.dirs[r.index];
  assert.equal(cfg.direction,directions[r.index]);
  assert.equal(cfg.bodyDirection,(3-r.index+8)%8);
  assert.equal(cfg.runtimeUrl,r.index===0?'/legacy/assets/wear/community/10117-v1.png':'/'+r.runtimePath.replace(/^public\//,''));
  for(const key of ['runtimePath','width','top','left'])assert.equal(cfg[key],r[key]);
  assert.equal(cfg.mirror,false);assert.equal(cfg.showBody,true);assert.equal(cfg.showFoot,true);assert.equal(cfg.scale,1);
  assert.equal(r.static,true);assert.equal(r.originalRegistration,null);assert.equal(r.originalFrameRate,null);
  assert.equal(r.sourceType,r.index===0?'preserved_ai_front_bytes':'ai_reference_direction_reconstruction');
  assert.equal(r.independentlyGenerated,r.index!==0);
 }
 const front=provenance.directions[0];
 assert.equal(front.width,76);assert.equal(front.top,-28.339);assert.equal(front.left,-13);
 const old=json(source+'/10117-direction-map-v1.json');
 assert.equal(old.dirs[0].top,-35);assert.equal(old.dirs[0].width,76);assert.equal(old.dirs[0].left,-13);
 assert.deepEqual(read(front.runtimePath),read(provenance.frontReference.path));
 assert.deepEqual(read(front.rawPath),read(provenance.frontReference.path));
 assert.equal(hash(read(front.runtimePath)),provenance.frontReference.sha256);
 assert.deepEqual(fs.readdirSync(path.join(root,'public/legacy/assets/wear/community/directions/10117')).filter(f=>f.endsWith('.png')).sort(),directions.map(d=>d+'-v1.png').sort());
});

test('all runtime PNGs preserve raw output bytes and actual exterior transparency with solid brown base',()=>{
 for(const r of provenance.directions){
  const bytes=read(r.runtimePath);
  assert.equal(hash(bytes),r.sha256);assert.equal(hash(read(r.rawPath)),r.rawSha256);
  assert.deepEqual(bytes,read(r.rawPath));
  if(r.promptPath){assert.equal(hash(read(r.promptPath)),r.promptSha256);assert.equal(r.generatedSha256,r.sha256);}
  const png=pixels(r);
  assert.equal(png.width,r.image.width);assert.equal(png.height,r.image.height);
  assert.deepEqual(png.corners,[0,0,0,0]);assert.ok(png.transparent>1_000_000);assert.ok(png.opaque>100_000);
  assert.deepEqual(r.image.eyeApertures,[],'sprout must not inherit the sunflower mask eye-hole policy');
  for(const sample of r.image.brownBaseSamples){const [x,y]=sample.point;assert.ok(png.alphaAt(x,y)>=240);}
  const [x0,y0,x1,y1]=r.image.brownBaseBBox;
  let zeros=0;
  for(let y=Math.ceil(y0+(y1-y0)*.3);y<y0+(y1-y0)*.7;y++)for(let x=Math.ceil(x0+(x1-x0)*.3);x<x0+(x1-x0)*.7;x++)if(png.alphaAt(x,y)===0)zeros++;
  assert.equal(zeros,0,'solid central brown base must not contain an invented eye aperture');
  let green=0,brown=0;
  for(let i=0;i<png.pixels.length;i+=4){const [red,g,b,a]=png.pixels.subarray(i,i+4);if(a<240)continue;if(g>red*1.2&&g>b*2)green++;if(red>g*1.18&&g>b*1.35)brown++;}
  assert.ok(green>50_000);assert.ok(brown>20_000);
 }
});

test('seven generated calls remain distinct and side pairs are not exact horizontal mirror rasters',()=>{
 const generated=json(source+'/generated-files-v1.json');
 assert.equal(generated.length,7);assert.equal(new Set(generated.map(r=>r.generatedPath)).size,7);
 assert.deepEqual(new Set(generated.map(r=>r.direction)),new Set(directions.slice(1)));
 for(const [a,b] of [['se','sw'],['e','w'],['ne','nw']]){
  const left=pixels(provenance.directions.find(r=>r.direction===a)),right=pixels(provenance.directions.find(r=>r.direction===b));
  if(left.width!==right.width||left.height!==right.height)continue;
  const flip=Buffer.alloc(left.pixels.length);
  for(let y=0;y<left.height;y++)for(let x=0;x<left.width;x++)left.pixels.copy(flip,(y*left.width+x)*4,(y*left.width+left.width-1-x)*4,(y*left.width+left.width-x)*4);
  assert.notEqual(hash(flip),hash(right.pixels));
 }
 const width=r=>r.image.opaqueBBox[2]-r.image.opaqueBBox[0];
 const front=width(provenance.directions[0]);
 assert.ok(width(provenance.directions[2])<front*.65,'east has depth overlap instead of repeated full-front leaves');
 assert.ok(width(provenance.directions[6])<front*.75,'west has depth overlap instead of repeated full-front leaves');
});

test('saved front-only evidence and previously frozen source-negative boundaries stay explicit',()=>{
 for(const r of [provenance.recordingReference,provenance.sourceMatrix,provenance.localSourceAudit,provenance.collectionAudit,provenance.nativeBodyReference])assert.equal(hash(read(r.path)),r.sha256);
 assert.equal(provenance.sourceMatrix.row.id,'10117');assert.equal(provenance.sourceMatrix.row.name,'嫩绿小芽');
 assert.equal(provenance.recordingReference.validMediaSeconds,1929.402454);
 const local=json(provenance.localSourceAudit.path);
 assert.equal(local.sourceSwfInventory.length,18);
 assert.deepEqual(local.targetFilenameMatches,[]);
 assert.deepEqual(local.sourceCapPacks.targetIdsPresent,[]);
 assert.match(local.negativeBoundary,/Unlabelled/);
 const collection=json(provenance.collectionAudit.path);
 assert.equal(collection.requestedGameSKUs['10117'],'嫩绿小芽');
 assert.ok(collection.queries.filter(r=>r.term==='10117'||r.term==='嫩绿小芽').every(r=>r.total===0));
 assert.ok(JSON.stringify(collection).includes('186'));
 assert.match(provenance.boundary,/No original hat SWF/);assert.match(provenance.previewBoundary,/Not a browser screenshot/);
 assert.match(provenance.visualBoundary,/no eyes or eye holes/);
});

test('v2 head-fit registration overlaps the native crown by 1-2px while retaining v1 evidence',()=>{
 const fit=json(source+'/head-fit-v2.json');
 assert.equal(fit.directions.length,8);assert.equal(fit.overlap,1.5);
 assert.equal(hash(read(provenance.headFitReference.path)),provenance.headFitReference.sha256);
 assert.equal(hash(read(provenance.previousCandidate.path)),provenance.previousCandidate.sha256);
 assert.equal(hash(read(provenance.previousCandidate.contactSheetPath)),provenance.previousCandidate.contactSheetSha256);
 for(const row of fit.directions){
  const r=provenance.directions.find(r=>r.direction===row.direction);
  const bottom=r.top+r.image.brownBaseBBox[3]*r.width/r.image.width;
  assert.ok(bottom-row.nativeHeadTop>=1);assert.ok(bottom-row.nativeHeadTop<=2);
  assert.equal(row.newTop,r.top);assert.ok(row.newTop>row.previousTop);
  const native=readRgbaPng(read(source+'/native-preview-body-'+row.bodyDirection+'-v1.png'));
  const measured=[];
  const center=Math.round(row.baseCenter*3);
  for(let x=center-3;x<=center+3;x++)for(let y=0;y<native.height;y++)if(native.alphaAt(x,y)>=240){measured.push(y/3);break;}
  measured.sort((a,b)=>a-b);
  assert.ok(Math.abs(measured[Math.floor(measured.length/2)]-row.nativeHeadTop)<.75,'saved native raster independently agrees with crown fit');
  assert.ok(row.crownSamples.length>=15);
 }
});

test('independent freeze manifest verifies each owned deliverable without depending on default generation paths',()=>{
 const freeze=json(source+'/freeze-v2.json');
 assert.equal(freeze.itemId,'10117');assert.equal(freeze.runtimeWired,false);
 assert.ok(freeze.files.length>=35);
 for(const r of freeze.files){const bytes=read(r.path);assert.equal(bytes.length,r.bytes);assert.equal(hash(bytes),r.sha256,r.path);}
 assert.ok(freeze.files.some(r=>r.path===source+'/10117-direction-map-v2.json'));
 assert.ok(freeze.files.some(r=>r.path==='tests/episode2-community-10117-directions-assets.test.mjs'));
});
