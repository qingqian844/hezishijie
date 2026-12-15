import test from 'node:test';
import {sourcePath} from './helpers/archived-art.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {readRgbaPng} from './helpers/read-rgba-png.mjs';
const root=path.resolve(import.meta.dirname,'..'),source='art-source/episode2-community-10106-directions';
const read=p=>fs.readFileSync(sourcePath(root,p)),json=p=>JSON.parse(read(p)),hash=b=>createHash('sha256').update(b).digest('hex');
const provenance=json(source+'/provenance-v1.json'),map=json(source+'/10106-direction-map-v1.json'),fit=json(source+'/registration-candidates-v1.json');
const dirs=['s','se','e','ne','n','nw','w','sw'],images=new Map(provenance.directions.map(r=>[r.direction,readRgbaPng(read(r.runtimePath))]));
function actualNativeEyes(body){
 const w=body.width,h=body.height,seen=new Uint8Array(w*h),out=[];
 const eye=p=>{const i=p*4;return body.pixels[i+3]>=240&&body.pixels[i]<12&&body.pixels[i+1]<12&&body.pixels[i+2]<12;};
 for(let p=0;p<w*h;p++){if(seen[p]||!eye(p))continue;seen[p]=1;const todo=[p],pixels=[];let edge=false;
  while(todo.length){const at=todo.pop(),x=at%w,y=Math.floor(at/w);pixels.push([x/8,y/8]);edge ||= x===0||y===0||x===w-1||y===h-1;
   for(const n of [x>0?at-1:-1,x<w-1?at+1:-1,y>0?at-w:-1,y<h-1?at+w:-1])if(n>=0&&!seen[n]&&eye(n)){seen[n]=1;todo.push(n);}
  }
  if(!edge&&pixels.length>80&&pixels.length<3000)out.push(pixels);
 }
 return out;
}
test('10106 maps all eight static directions, preserves old south URL and pixels, and exposes complete placement fields',()=>{
 assert.equal(map.id,'10106');assert.equal(map.name,'智慧花盆');assert.equal(map.static,true);assert.equal(map.originalTiming,null);
 assert.deepEqual(provenance.directions.map(r=>r.direction),dirs);assert.equal(new Set(provenance.directions.map(r=>r.sha256)).size,8);
 assert.equal(map.dirs[0].runtimeUrl,'/legacy/assets/wear/community/10106-v1.png');
 assert.equal(hash(read(provenance.frontReference.path)),'a064e10f0c34c60c8c9a6870ca2964a858ac4aa555a51b29ebba04f6701c9a84');
 assert.deepEqual(read(provenance.directions[0].runtimePath),read(provenance.frontReference.path));
 assert.deepEqual(fit.oldFrontCandidate,{width:116,top:-49,left:-33});assert.equal(fit.oldFrontEyePixelCount,2532);assert.equal(fit.oldFrontObscuredEyePixels,1006);
 assert.deepEqual([map.dirs[0].width,map.dirs[0].top,map.dirs[0].left],[92.127,-29.718,-19.397]);
 for(const r of provenance.directions){const cfg=map.dirs[r.index];assert.equal(cfg.direction,dirs[r.index]);assert.equal(cfg.bodyDirection,(3-r.index+8)%8);for(const k of ['runtimePath','runtimeUrl','width','top','left'])assert.equal(cfg[k],r[k]);assert.equal(cfg.mirror,false);assert.equal(cfg.showBody,true);assert.equal(cfg.showFoot,true);assert.equal(cfg.scaleX,1);assert.equal(cfg.scaleY,1);assert.equal(r.independentlyGenerated,r.index!==0);assert.equal(r.originalRegistration,null);assert.equal(r.originalFrameRate,null);}
 assert.deepEqual(fs.readdirSync(path.join(root,'public/legacy/assets/wear/community/directions/10106')).sort(),['s-v1.png','se-v2.png','e-v2.png','ne-v1.png','n-v1.png','nw-v1.png','w-v3.png','sw-v2.png'].sort());
});
test('all selected runtime bytes are raw builtin copies with true alpha and actual closed eye cutouts',()=>{
 const alpha=json(source+'/alpha-sampling-v1.json');assert.equal(alpha.runtimeBytesUnmodified,true);
 for(const r of provenance.directions){const im=images.get(r.direction);assert.equal(hash(read(r.runtimePath)),r.sha256);assert.equal(hash(read(r.rawPath)),r.rawSha256);assert.deepEqual(read(r.runtimePath),read(r.rawPath));if(r.promptPath){assert.equal(hash(read(r.promptPath)),r.promptSha256);assert.equal(r.generatedSha256,r.sha256);}assert.equal(im.width,1254);assert.equal(im.height,1254);assert.deepEqual(im.corners,[0,0,0,0]);assert.ok(im.transparent>1_000_000);assert.ok(im.opaque>450_000);assert.equal(r.image.eyeHoles.length,['s','se','e','w','sw'].includes(r.direction)?2:0);for(const hole of r.image.eyeHoles){assert.equal(hole.touchesEdge,false);assert.ok(hole.area>700);for(const sample of hole.samples)assert.equal(im.alphaAt(...sample.point),0);}assert.deepEqual(alpha.directions[r.index].image,r.image);}
});
test('all original native eye pixels are visible through zero-alpha openings and actual golden pot contacts the native crown',()=>{
 for(const f of fit.directions){const r=provenance.directions[f.index],im=images.get(r.direction),body=readRgbaPng(read(source+'/native-body-'+r.index+'-evidence.png')),eyes=actualNativeEyes(body),points=eyes.flat();
  assert.equal(eyes.length,['s','se','e','w','sw'].includes(r.direction)?2:0);assert.equal(points.length,f.eyePixelCount);assert.equal(f.obscuredEyePixels,0);
  assert.deepEqual(new Set(points.map(p=>p.join(','))),new Set(f.eyeSamples.map(s=>s.nativePoint.join(','))));
  for(const p of points){const hp=[Math.round((p[0]-r.left)/(r.width/im.width)),Math.round((p[1]-r.top)/(r.width/im.width))];assert.equal(im.alphaAt(...hp),0,r.direction+' actual native eye pixel '+p);}
  assert.ok(f.crownContactCount>0);assert.equal(f.crownContacts.length,f.crownContactCount);assert.ok(f.supportContact);
  for(const c of f.crownContacts){const[x,y]=c.nativePoint,[px,py]=c.hatPoint,i=(py*im.width+px)*4;assert.ok(c.overlapDepth>=0&&c.overlapDepth<=1);assert.ok(body.alphaAt(Math.round(x*8),Math.round(y*8))>=240);assert.ok(im.alphaAt(px,py)>=240);assert.ok(im.pixels[i]>170&&im.pixels[i+1]>85&&im.pixels[i]>=im.pixels[i+1]&&im.pixels[i+2]<130,'true golden pot/rim; exclude green leaf highlights');let crown=0;while(body.alphaAt(Math.round(x*8),crown)<240)crown++;assert.equal(crown/8,c.nativeCrown);assert.ok(Math.abs(y-c.nativeCrown-c.overlapDepth)<.001);}
 }
});
test('seven initial geometric rotations and five targeted builtin repairs remain independent with no exact mirror pairs',()=>{
 const selected=json(source+'/generated-files-v1.json');assert.equal(selected.length,7);assert.equal(provenance.generationHistory.length,12);assert.equal(new Set(provenance.generationHistory.map(r=>r.generatedPath)).size,12);
 for(const r of provenance.generationHistory){assert.equal(r.generator,'builtin image_gen');assert.equal(hash(read(r.promptPath)),r.promptSha256);assert.equal(hash(read(r.rawPath)),r.rawSha256);assert.equal(r.rawSha256,r.generatedSha256);assert.match(read(r.promptPath).toString('utf8'),/independent geometric rotation/i);}
 for(const[a,b]of [['se','sw'],['e','w'],['ne','nw']]){const p=images.get(a),q=images.get(b),flipped=Buffer.alloc(p.pixels.length);for(let y=0;y<p.height;y++)for(let x=0;x<p.width;x++)p.pixels.copy(flipped,(y*p.width+x)*4,(y*p.width+p.width-1-x)*4,(y*p.width+p.width-x)*4);assert.notEqual(hash(flipped),hash(q.pixels));assert.notEqual(hash(p.pixels),hash(q.pixels));}
});
test('all source and native-body hashes match while original rear, timing, registration, and browser acceptance remain explicitly unknown',()=>{
 for(const r of [provenance.frontReference,provenance.recordingReference,provenance.sourceMatrix,provenance.nativeBodyReference,provenance.legacyPlacementReference,provenance.registrationReference,provenance.localSourceAudit,provenance.collectionAudit,...provenance.generationReferenceInputs])assert.equal(hash(read(r.path)),r.sha256,r.path);
 const native=json(provenance.nativeBodyReference.path);for(const r of provenance.nativeBodyFragments){assert.equal(hash(Buffer.from(native[r.bodyDirection])),r.fragmentSha256);assert.equal(hash(read(r.sourceSvg.path)),r.sourceSvg.sha256);assert.equal(hash(read(r.evidencePng.path)),r.evidencePng.sha256);}
 assert.equal(provenance.sourceMatrix.row.id,'10106');assert.equal(provenance.sourceMatrix.row.name,'智慧花盆');assert.equal(provenance.recordingReference.validMediaSeconds,1929.402454);assert.equal(json(provenance.localSourceAudit.path).sourceSwfInventory.length,18);assert.equal(json(provenance.collectionAudit.path).fullCatalogueUniqueAssets,186);assert.match(provenance.boundary,/Rear geometry is inferred/);assert.match(provenance.boundary,/No original hat SWF/);assert.match(provenance.previewBoundary,/Not a browser screenshot/);assert.match(provenance.visualBoundary,/never baked/);
});
test('freeze manifest verifies every owned formal file and explicitly leaves runtime wiring and UI acceptance for root',()=>{
 const freeze=json(source+'/freeze-v1.json');assert.equal(freeze.itemId,'10106');assert.equal(freeze.runtimeWired,false);assert.equal(freeze.currentUiAccepted,false);assert.ok(freeze.files.length>=55);
 for(const r of freeze.files){const bytes=read(r.path);assert.equal(bytes.length,r.bytes);assert.equal(hash(bytes),r.sha256,r.path);}
 for(const p of [source+'/10106-direction-map-v1.json',source+'/provenance-v1.json',source+'/alpha-sampling-v1.json','docs/EPISODE2-COMMUNITY-10106-DIRECTIONS.md','tests/episode2-community-10106-directions-assets.test.mjs'])assert.ok(freeze.files.some(r=>r.path===p));
});
