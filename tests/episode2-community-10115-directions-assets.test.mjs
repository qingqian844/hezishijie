import test from 'node:test';
import {sourcePath} from './helpers/archived-art.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {readRgbaPng} from './helpers/read-rgba-png.mjs';

const root=path.resolve(import.meta.dirname,'..'),source='art-source/episode2-community-10115-directions';
const read=p=>fs.readFileSync(sourcePath(root,p)),json=p=>JSON.parse(read(p)),hash=b=>createHash('sha256').update(b).digest('hex');
const provenance=json(source+'/provenance-v1.json'),map=json(source+'/10115-direction-map-v1.json'),dirs=['s','se','e','ne','n','nw','w','sw'];
const pixels=new Map(provenance.directions.map(r=>[r.direction,readRgbaPng(read(r.runtimePath))]));

test('10115 keeps exact old front bytes and URL with eight static direction domains and explicit candidate old/new placement',()=>{
 assert.equal(map.id,'10115');assert.equal(map.name,'大眼蛙');assert.equal(map.static,true);assert.equal(map.originalTiming,null);
 assert.deepEqual(provenance.directions.map(r=>r.direction),dirs);assert.equal(new Set(provenance.directions.map(r=>r.sha256)).size,8);
 assert.equal(hash(read(provenance.frontReference.path)),'0bd8911caf161ca3b8e6058661c1ae203d006645202a052dd357811ba6ad328a');
 assert.deepEqual(map.frontPlacement.old,{width:106,top:-40,left:-28});assert.deepEqual(map.frontPlacement.new,{width:106,top:-31.412,left:-26.5});
 assert.equal(map.frontPlacement.bytesPreserved,true);assert.equal(map.frontPlacement.mallPreviewUpdateRequired,true);
 assert.equal(map.dirs[0].runtimeUrl,'/legacy/assets/wear/community/10115-v1.png');
 for(const r of provenance.directions){
  const cfg=map.dirs[r.index];assert.equal(cfg.direction,dirs[r.index]);assert.equal(cfg.bodyDirection,(3-r.index+8)%8);
  for(const k of ['runtimePath','runtimeUrl','width','top','left'])assert.equal(cfg[k],r[k]);
  assert.equal(cfg.mirror,false);assert.equal(cfg.scaleX,1);assert.equal(cfg.scaleY,1);assert.equal(cfg.showBody,true);assert.equal(cfg.showFoot,true);
  assert.equal(r.originalRegistration,null);assert.equal(r.originalFrameRate,null);assert.equal(r.independentlyGenerated,r.index!==0);
 }
 assert.deepEqual(read(provenance.directions[0].runtimePath),read(provenance.frontReference.path));
 assert.deepEqual(read(provenance.directions[0].rawPath),read(provenance.frontReference.path));
 assert.deepEqual(fs.readdirSync(path.join(root,'public/legacy/assets/wear/community/directions/10115')).filter(f=>f.endsWith('.png')).sort(),dirs.map(d=>d+'-v1.png').sort());
});

test('decoded PNG alpha proves bottom-open wearer windows while raw/runtime bytes remain unchanged',()=>{
 const alpha=json(source+'/alpha-sampling-v1.json');assert.equal(alpha.runtimeBytesUnmodified,true);
 for(const r of provenance.directions){
  const png=pixels.get(r.direction),opening=r.image.wearerOpening,bytes=read(r.runtimePath);
  assert.equal(hash(bytes),r.sha256);assert.equal(hash(read(r.rawPath)),r.rawSha256);assert.deepEqual(bytes,read(r.rawPath));
  if(r.promptPath){assert.equal(hash(read(r.promptPath)),r.promptSha256);assert.equal(r.generatedSha256,r.sha256);}
  assert.equal(png.width,r.image.width);assert.equal(png.height,r.image.height);assert.deepEqual(png.corners,[0,0,0,0]);
  assert.ok(png.transparent>900_000);assert.ok(png.opaque>400_000);assert.equal(opening.samples.length,15);
  for(const s of opening.samples)assert.equal(png.alphaAt(...s.point),0,r.direction+' actual alpha-zero wearer sample');
  const[sx,sy]=opening.seed;assert.equal(png.alphaAt(sx,sy),0);for(let y=sy;y<png.height;y++)assert.equal(png.alphaAt(sx,y),0);
  const[left,right]=opening.rowBounds;assert.ok(left>0&&right<png.width-1);assert.ok(right-left>png.width*.15);
  assert.ok(png.alphaAt(left-1,sy)>=240);assert.ok(png.alphaAt(right+1,sy)>=240);
  assert.equal(opening.geometryAlphaThreshold,240);assert.ok(png.alphaAt(opening.rowCenter,opening.roofAtCenter)<240);assert.ok(png.alphaAt(opening.rowCenter,opening.roofAtCenter-1)>=240);
  assert.deepEqual(alpha.directions.find(v=>v.direction===r.direction).image.wearerOpening,opening);
  let green=0,red=0;for(let i=0;i<png.pixels.length;i+=4){const[rr,g,b,a]=png.pixels.subarray(i,i+4);if(a<240)continue;if(g>rr+15&&g>b+35)green++;if(rr>150&&g<90&&b<90)red++;}
  assert.ok(green>200_000,'green frog hood material');assert.equal(red,0,'no red foot artwork');
 }
});

test('seven separate builtin generation calls and opposite views are distinct and not exact reflected rasters',()=>{
 const generated=json(source+'/generated-files-v1.json');assert.equal(generated.length,7);assert.equal(new Set(generated.map(r=>r.generatedPath)).size,7);
 assert.deepEqual(new Set(generated.map(r=>r.direction)),new Set(dirs.slice(1)));assert.ok(generated.every(r=>r.generator==='builtin image_gen'&&r.selected));
 for(const r of generated){assert.match(read(r.promptPath).toString('utf8'),/independently constructed rotated view/);assert.match(read(r.promptPath).toString('utf8'),/HAT ONLY/);}
 for(const[a,b]of [['se','sw'],['e','w'],['ne','nw']]){
  const p=pixels.get(a),q=pixels.get(b);assert.notEqual(hash(p.pixels),hash(q.pixels));if(p.width!==q.width||p.height!==q.height)continue;
  const flip=Buffer.alloc(p.pixels.length);for(let y=0;y<p.height;y++)for(let x=0;x<p.width;x++)p.pixels.copy(flip,(y*p.width+x)*4,(y*p.width+p.width-1-x)*4,(y*p.width+p.width-x)*4);
  assert.notEqual(hash(flip),hash(q.pixels));
 }
});

test('opening trim makes actual contact with unchanged native crown instead of a whole-image bbox fit',()=>{
 const fit=json(source+'/registration-candidates-v1.json');assert.deepEqual(fit.oldFrontCandidate,map.frontPlacement.old);assert.equal(fit.openingCrownOverlap,2);
 assert.equal(hash(read(provenance.registrationReference.path)),provenance.registrationReference.sha256);
 for(const f of fit.directions){
  const r=provenance.directions.find(v=>v.direction===f.direction),png=pixels.get(r.direction),scale=r.width/png.width,op=r.image.wearerOpening;
  const body=readRgbaPng(read(source+'/native-body-'+r.index+'-evidence.png')),center=r.left+op.rowCenter*scale,roof=r.top+op.roofAtCenter*scale;
  assert.ok(Math.abs(center-f.openingCenterTarget)<.001);assert.ok(Math.abs(roof-f.nativeHeadTop-2)<.001);
  assert.ok(Math.abs((r.image.opaqueBBox[3]-r.image.opaqueBBox[1])*scale-fit.targetVisibleHeight)<.002);
  const hx=Math.round((center-r.left)/scale);assert.ok(body.alphaAt(Math.round(center*8),Math.round((f.nativeHeadTop+5)*8))>=240);
  assert.ok(png.alphaAt(hx,Math.round((f.nativeHeadTop+.5-r.top)/scale))>=240,'solid hat trim overlaps actual source crown');
  assert.ok(png.alphaAt(hx,Math.round((f.nativeHeadTop+5-r.top)/scale))<=1,'actual native crown+5 remains exposed');
 }
});

test('all 7636 actual original native eye pixels have hat alpha <=1, preserving five alpha1 noise samples',()=>{
 const inspection=json(source+'/eye-window-inspection-v1.json');let total=0,zero=0,one=0;
 for(const entry of inspection.directions){
  const r=provenance.directions.find(v=>v.direction===entry.direction),hat=pixels.get(r.direction),body=readRgbaPng(read(entry.bodyEvidencePath)),scale=r.width/hat.width;
  assert.equal(hash(read(entry.bodyEvidencePath)),entry.bodyEvidenceSha256);assert.equal(entry.eyes.length,[0,1,2,6,7].includes(r.index)?2:0);
  for(const eye of entry.eyes){let count=0,eyeZero=0,max=0;const[x0,y0,x1,y1]=eye.bbox;
   for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const at=(y*body.width+x)*4;if(body.pixels[at]>=30||body.pixels[at+1]>=30||body.pixels[at+2]>=30||body.pixels[at+3]<240)continue;
    const hx=Math.round((x/8-r.left)/scale),hy=Math.round((y/8-r.top)/scale),alpha=hat.alphaAt(hx,hy);assert.ok(alpha<=1,entry.direction+' original eye covered by hat');
    count++;total++;max=Math.max(max,alpha);if(alpha===0){eyeZero++;zero++;}else one++;
   }
   assert.equal(count,eye.allNativeEyePixels);assert.equal(eyeZero,eye.alphaZeroPixels);assert.equal(max,eye.maxHatAlpha);
  }
 }
 assert.equal(total,7636);assert.equal(zero,7631);assert.equal(one,5);assert.equal(provenance.eyeInspectionSummary.maxHatAlpha,1);
 assert.equal(hash(read(provenance.eyeInspectionReference.path)),provenance.eyeInspectionReference.sha256);
});

test('saved source evidence, original native SVG hashes and visual review preserve front-only inference boundaries',()=>{
 for(const ref of [provenance.frontReference,provenance.recordingReference,provenance.sourceMatrix,provenance.localSourceAudit,provenance.collectionAudit,provenance.nativeBodyReference,provenance.contactSheetReference,provenance.frontComparisonReference])assert.equal(hash(read(ref.path)),ref.sha256);
 assert.equal(provenance.sourceMatrix.row.id,'10115');assert.equal(provenance.sourceMatrix.row.name,'大眼蛙');
 const native=json(provenance.nativeBodyReference.path);for(const ref of provenance.nativeBodyDirections){assert.equal(hash(Buffer.from(native[ref.bodyDirection])),ref.originalSvgSnippetSha256);for(const item of [ref.offlineSvg,ref.offlinePng])assert.equal(hash(read(item.path)),item.sha256);}
 const local=json(provenance.localSourceAudit.path),collection=json(provenance.collectionAudit.path);assert.equal(local.sourceSwfInventory.length,18);assert.equal(collection.fullCatalogueUniqueAssets,186);assert.equal(collection.requestedGameSKUs['10115'],'大眼蛙');
 assert.ok(collection.queries.filter(r=>r.term==='10115'||r.term==='大眼蛙').every(r=>r.total===0));assert.match(local.negativeBoundary,/Unlabelled/);
 assert.match(provenance.boundary,/Rear geometry is inferred/);assert.match(provenance.boundary,/No original hat SWF/);assert.match(provenance.previewBoundary,/Not a browser screenshot/);
 const review=json(source+'/visual-review-v1.json');assert.equal(review.directions.length,8);assert.ok(review.directions.every(r=>r.personallyViewed));assert.equal(review.contactSheet.personallyViewed,true);assert.equal(review.frontComparison.personallyViewed,true);
});

test('freeze hashes every owned formal output and states runtime wiring and current UI remain pending',()=>{
 const freeze=json(source+'/freeze-v1.json');assert.equal(freeze.itemId,'10115');assert.equal(freeze.runtimeWired,false);assert.equal(freeze.currentUiAccepted,false);assert.ok(freeze.files.length>=45);
 for(const r of freeze.files){const bytes=read(r.path);assert.equal(bytes.length,r.bytes);assert.equal(hash(bytes),r.sha256,r.path);}
 assert.ok(freeze.files.some(r=>r.path===source+'/10115-direction-map-v1.json'));assert.ok(freeze.files.some(r=>r.path==='tests/episode2-community-10115-directions-assets.test.mjs'));
});
