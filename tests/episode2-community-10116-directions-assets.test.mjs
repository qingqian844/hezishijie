import test from 'node:test';
import {sourcePath} from './helpers/archived-art.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {readRgbaPng} from './helpers/read-rgba-png.mjs';

const root=path.resolve(import.meta.dirname,'..');
const source='art-source/episode2-community-10116-directions';
const read=p=>fs.readFileSync(sourcePath(root,p));
const json=p=>JSON.parse(read(p));
const hash=b=>createHash('sha256').update(b).digest('hex');
const provenance=json(source+'/provenance-v1.json');
const map=json(source+'/10116-direction-map-v1.json');
const dirs=['s','se','e','ne','n','nw','w','sw'];
const pixels=new Map(provenance.directions.map(r=>[r.direction,readRgbaPng(read(r.runtimePath))]));

test('10116 keeps the old front URL and exact original bytes while mapping eight independent static directions',()=>{
 assert.equal(map.id,'10116');assert.equal(map.name,'胖燕子');assert.equal(provenance.itemId,'10116');
 assert.equal(map.static,true);assert.equal(map.originalTiming,null);
 assert.deepEqual(provenance.directions.map(r=>r.direction),dirs);
 assert.equal(new Set(provenance.directions.map(r=>r.sha256)).size,8);
 const front=provenance.directions[0];
 assert.equal(front.runtimeUrl,'/legacy/assets/wear/community/10116-v1.png');
 assert.equal(front.width,100);
 assert.equal(hash(read(provenance.frontReference.path)),'8343f51f0a945f6f110e99743901ed2fe6d7c1f6f961f244425d1da9e564433c');
 assert.deepEqual(read(front.runtimePath),read(provenance.frontReference.path));
 assert.deepEqual(read(front.rawPath),read(provenance.frontReference.path));
 for(const r of provenance.directions){
  const cfg=map.dirs[r.index];
  assert.equal(cfg.bodyDirection,(3-r.index+8)%8);assert.equal(cfg.direction,dirs[r.index]);
  assert.equal(cfg.runtimeUrl,r.index===0?front.runtimeUrl:'/'+r.runtimePath.replace(/^public\//,''));
  for(const key of ['runtimePath','width','top','left'])assert.equal(cfg[key],r[key]);
  assert.equal(cfg.mirror,false);assert.equal(cfg.scale,1);assert.equal(cfg.showBody,true);assert.equal(cfg.showFoot,true);
  assert.equal(r.static,true);assert.equal(r.originalRegistration,null);assert.equal(r.originalFrameRate,null);
  assert.equal(r.independentlyGenerated,r.index!==0);
 }
 assert.deepEqual(fs.readdirSync(path.join(root,'public/legacy/assets/wear/community/directions/10116')).filter(f=>f.endsWith('.png')).sort(),dirs.map(d=>d+'-v1.png').sort());
});

test('raw/runtime PNG bytes remain direct copies and decoded alpha contains genuine bottom-open face windows',()=>{
 const alpha=json(source+'/alpha-sampling-v1.json');
 assert.equal(alpha.runtimeBytesUnmodified,true);
 for(const r of provenance.directions){
  const bytes=read(r.runtimePath),png=pixels.get(r.direction),opening=r.image.wearerOpening;
  assert.equal(hash(bytes),r.sha256);assert.equal(hash(read(r.rawPath)),r.rawSha256);assert.deepEqual(bytes,read(r.rawPath));
  if(r.promptPath){assert.equal(hash(read(r.promptPath)),r.promptSha256);assert.equal(r.generatedSha256,r.sha256);}
  assert.equal(png.width,r.image.width);assert.equal(png.height,r.image.height);
  assert.deepEqual(png.corners,[0,0,0,0]);assert.ok(png.transparent>900_000);assert.ok(png.opaque>400_000);
  assert.equal(opening.samples.length,15);
  for(const sample of opening.samples)assert.equal(png.alphaAt(...sample.point),0,r.direction+' actual wearer opening '+sample.point);
  assert.equal(png.alphaAt(...opening.seed),0);
  const [sx,sy]=opening.seed;
  for(let y=sy;y<png.height;y++)assert.equal(png.alphaAt(sx,y),0,r.direction+' opening connects to exterior');
  const [left,right]=opening.rowBounds;
  assert.ok(left>0&&right<png.width-1);assert.ok(right-left>png.width*.15);
  assert.ok(png.alphaAt(left-1,opening.row)>0);assert.ok(png.alphaAt(right+1,opening.row)>0);
  assert.equal(png.alphaAt(opening.rowCenter,opening.roofAtCenter),0);
  assert.ok(png.alphaAt(opening.rowCenter,opening.roofAtCenter-1)>0);
  assert.deepEqual(alpha.directions.find(v=>v.direction===r.direction).image.wearerOpening,opening);
  let white=0,blue=0,orange=0;
  for(let i=0;i<png.pixels.length;i+=4){const[red,g,b,a]=png.pixels.subarray(i,i+4);if(a<240)continue;if(red>=220&&g>=220&&b>=220)white++;if(b>red*1.15&&b>g*1.05)blue++;if(red>170&&red>g*1.25&&g>b*1.5)orange++;}
  assert.ok(blue>200_000);assert.ok(orange>10_000);
  assert.equal(white,r.image.colorPixels.white);
  if(r.direction==='n')assert.equal(white,0,'full rear must not invent white front bird eyes');
  else assert.ok(white>3_000,'visible bird eyes are opaque artwork, separate from the wearer alpha opening');
 }
});

test('seven generation calls are distinct and opposite directions are not duplicate or exact flipped rasters',()=>{
 const generated=json(source+'/generated-files-v1.json');
 assert.equal(generated.length,7);assert.equal(new Set(generated.map(r=>r.generatedPath)).size,7);
 assert.deepEqual(new Set(generated.map(r=>r.direction)),new Set(dirs.slice(1)));
 assert.ok(generated.every(r=>r.generator==='builtin image_gen'&&r.selected));
 for(const r of generated){assert.match(read(r.promptPath).toString('utf8'),/independent geometric rotation/);}
 for(const[a,b]of [['se','sw'],['e','w'],['ne','nw']]){
  const p=pixels.get(a),q=pixels.get(b);
  assert.notEqual(hash(p.pixels),hash(q.pixels));
  if(p.width!==q.width||p.height!==q.height)continue;
  const flip=Buffer.alloc(p.pixels.length);
  for(let y=0;y<p.height;y++)for(let x=0;x<p.width;x++)p.pixels.copy(flip,(y*p.width+x)*4,(y*p.width+p.width-1-x)*4,(y*p.width+p.width-x)*4);
  assert.notEqual(hash(flip),hash(q.pixels),a+'/'+b+' independent side geometry');
 }
});

test('registration candidates seat each window on unchanged native crown and leave native face pixels exposed',()=>{
 const fit=json(source+'/registration-candidates-v1.json');
 assert.deepEqual(fit.oldFrontCandidate,{width:100,top:-30,left:-25});
 assert.equal(fit.directions.length,8);assert.equal(fit.openingCrownOverlap,2);
 assert.equal(hash(read(provenance.registrationReference.path)),provenance.registrationReference.sha256);
 for(const f of fit.directions){
  const r=provenance.directions.find(v=>v.direction===f.direction),png=pixels.get(r.direction),opening=r.image.wearerOpening,scale=r.width/png.width;
  const body=readRgbaPng(read(source+'/native-body-'+r.index+'-evidence.png'));
  const center=r.left+opening.rowCenter*scale,roof=r.top+opening.roofAtCenter*scale;
  assert.ok(Math.abs(center-f.openingCenterTarget)<.001);
  assert.ok(roof-f.nativeHeadTop>1.99&&roof-f.nativeHeadTop<2.01);
  assert.ok(Math.abs((r.image.opaqueBBox[3]-r.image.opaqueBBox[1])*scale-fit.targetVisibleHeight)<.002);
  const nativeX=Math.round(center*8),nativeY=Math.round((f.nativeHeadTop+5)*8);
  assert.ok(body.alphaAt(nativeX,nativeY)>=240,'native crown is actually present behind opening');
  const hatX=Math.round((center-r.left)/scale),hatY=Math.round((f.nativeHeadTop+5-r.top)/scale);
  assert.equal(png.alphaAt(hatX,hatY),0,'native crown+5 face region remains visible through true alpha');
  const seatY=Math.round((f.nativeHeadTop+.5-r.top)/scale);
  assert.ok(png.alphaAt(hatX,seatY)>=240,'cap seats over source body crown without a gap');
 }
});

test('saved front-only source evidence and negative audit boundaries remain explicit and current hashes match',()=>{
 for(const r of [provenance.frontReference,provenance.recordingReference,provenance.sourceMatrix,provenance.localSourceAudit,provenance.collectionAudit,provenance.nativeBodyReference])assert.equal(hash(read(r.path)),r.sha256);
 assert.equal(provenance.sourceMatrix.row.id,'10116');assert.equal(provenance.sourceMatrix.row.name,'胖燕子');
 assert.equal(provenance.recordingReference.validMediaSeconds,1929.402454);
 const local=json(provenance.localSourceAudit.path),collection=json(provenance.collectionAudit.path);
 assert.equal(local.sourceSwfInventory.length,18);assert.deepEqual(local.targetFilenameMatches,[]);assert.deepEqual(local.sourceCapPacks.targetIdsPresent,[]);assert.match(local.negativeBoundary,/Unlabelled/);
 assert.equal(collection.fullCatalogueUniqueAssets,186);
 assert.equal(collection.requestedGameSKUs['10116'],'胖燕子');
 assert.ok(collection.queries.filter(r=>r.term==='10116'||r.term==='胖燕子').every(r=>r.total===0));
 assert.match(provenance.boundary,/Rear geometry is inferred/);assert.match(provenance.boundary,/No original hat SWF/);
 assert.match(provenance.previewBoundary,/Not a browser screenshot/);assert.match(provenance.visualBoundary,/no drawn user box/);
});

test('freeze manifest verifies all owned deliverables and states runtime wiring and UI acceptance boundaries',()=>{
 const freeze=json(source+'/freeze-v1.json');
 assert.equal(freeze.itemId,'10116');assert.equal(freeze.runtimeWired,false);assert.equal(freeze.currentUiAccepted,false);
 assert.ok(freeze.files.length>=35);
 for(const r of freeze.files){const bytes=read(r.path);assert.equal(bytes.length,r.bytes);assert.equal(hash(bytes),r.sha256,r.path);}
 assert.ok(freeze.files.some(r=>r.path===source+'/10116-direction-map-v1.json'));
 assert.ok(freeze.files.some(r=>r.path==='tests/episode2-community-10116-directions-assets.test.mjs'));
});
