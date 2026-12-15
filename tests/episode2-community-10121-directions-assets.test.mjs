import test from 'node:test';
import {sourcePath} from './helpers/archived-art.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {readRgbaPng} from './helpers/read-rgba-png.mjs';
const root=path.resolve(import.meta.dirname,'..');
const source=sourcePath(root,'art-source/episode2-community-10121-directions');
const pro=JSON.parse(fs.readFileSync(path.join(source,'provenance-v2.json'),'utf8'));
const map=JSON.parse(fs.readFileSync(path.join(source,'10121-direction-map-v2.json'),'utf8'));
const read=p=>fs.readFileSync(sourcePath(root,p));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const dirs=['s','se','e','ne','n','nw','w','sw'];
const decoded=new Map();
const pixels=r=>{if(!decoded.has(r.direction))decoded.set(r.direction,readRgbaPng(read(r.runtimePath)));return decoded.get(r.direction);};

test('10121 keeps the front URL/bytes/width/left and maps seven independent static views to native directions',()=>{
 assert.equal(pro.itemId,'10121');assert.equal(map.id,'10121');
 assert.equal(map.originalTiming,null);assert.equal(map.static,true);
 assert.deepEqual(pro.eyeApertures,[]);assert.deepEqual(map.eyeApertures,[]);
 assert.deepEqual(pro.directions.map(r=>r.direction),dirs);
 assert.equal(new Set(pro.directions.map(r=>r.sha256)).size,8);
 for(const r of pro.directions){
  const cfg=map.dirs[r.index];
  assert.equal(cfg.bodyDirection,(3-r.index+8)%8);
  assert.equal(cfg.direction,dirs[r.index]);
  assert.equal(cfg.runtimePath,r.runtimePath);
  assert.equal(cfg.runtimeUrl,r.index===0?'/legacy/assets/wear/community/10121-v1.png':'/'+r.runtimePath.replace(/^public\//,''));
  assert.equal(cfg.mirror,false);assert.equal(cfg.showBody,true);assert.equal(cfg.showFoot,true);assert.equal(cfg.scale,1);
  assert.deepEqual(r.eyeApertures,[]);
  assert.equal(r.static,true);assert.equal(r.originalRegistration,null);assert.equal(r.originalTiming,null);
  for(const k of ['width','top','left'])assert.equal(cfg[k],r[k]);
 }
 const s=pro.directions[0];
 assert.deepEqual([s.width,s.top,s.left],[84,-29.281,-17]);
 assert.deepEqual(pro.registrationMethod.legacyFront,[84,-40,-17]);
 assert.equal(pro.version,2);assert.equal(map.version,2);
 assert.equal(hash(read(pro.frontReference.path)),'b0bd8559d23c32d1bc7db6de0914245af3ea52a4aa35135441b5a905bd4bab59');
 assert.deepEqual(read(s.runtimePath),read(pro.frontReference.path));
 assert.deepEqual(read(s.rawPath),read(pro.frontReference.path));
 assert.deepEqual(fs.readdirSync(path.join(root,'public/legacy/assets/wear/community/directions/10121')).filter(f=>f.endsWith('.png')).sort(),dirs.map(d=>d+'-v1.png').sort());
});

test('actual RGBA has clear exterior and lower body region, preserves hat palette, and keeps raw bytes',()=>{
 for(const r of pro.directions){
  const bytes=read(r.runtimePath);assert.equal(hash(bytes),r.sha256);assert.deepEqual(bytes,read(r.rawPath));
  assert.equal(hash(read(r.rawPath)),r.rawSha256);
  if(r.promptPath){assert.equal(hash(read(r.promptPath)),r.promptSha256);assert.equal(r.generatedSha256,r.sha256);}
  const png=pixels(r);
  assert.equal(png.width,1536);assert.equal(png.height,1024);assert.deepEqual(png.corners,[0,0,0,0]);
  assert.ok(png.transparent>800000);assert.ok(png.opaque>80000);
  for(const [x,y] of r.image.bottomClearSamples)assert.equal(png.alphaAt(x,y),0);
  let pink=0,yellow=0,green=0,cyan=0;
  for(let at=0;at<png.pixels.length;at+=4){
   const [R,G,B,A]=png.pixels.subarray(at,at+4);
   if(A<240)continue;
   if(R>180&&B>100&&R>G*1.1)pink++;
   if(R>190&&G>150&&B<100)yellow++;
   if(G>R*1.1&&G>B*1.25&&G>65)green++;
   if(R<100&&G>120&&B>120)cyan++;
  }
  assert.ok(pink>50000,r.direction+' keeps pink petals');assert.ok(yellow>500,r.direction+' keeps yellow round stamen tips');
  assert.ok(green>1000,r.direction+' keeps the small green calyx');assert.equal(cyan,0,'live blue skin must not be painted into hat PNG');
 }
});

test('SE/SW, E/W and NE/NW are not exact mirrored pixel copies',()=>{
 for(const [a,b] of [['se','sw'],['e','w'],['ne','nw']]){
  const left=pixels(pro.directions.find(r=>r.direction===a)),right=pixels(pro.directions.find(r=>r.direction===b));
  const flip=Buffer.alloc(left.pixels.length);
  for(let y=0;y<left.height;y++)for(let x=0;x<left.width;x++)
   left.pixels.copy(flip,(y*left.width+x)*4,(y*left.width+left.width-1-x)*4,(y*left.width+left.width-x)*4);
  assert.notEqual(hash(flip),hash(right.pixels),a+' / '+b);
 }
});

test('source provenance remains bounded, 10120 frozen assets are unchanged, and local registration matches its declared method',()=>{
 for(const ref of pro.sourceReferences)assert.equal(hash(read(ref.path)),ref.sha256);
 for(const ref of pro.preserved10120)assert.equal(hash(read(ref.path)),ref.sha256);
 assert.match(pro.boundary,/No authored hat registration/);
 assert.match(pro.sourceAuditBoundary,/no new network/i);
 assert.match(pro.previewBoundary,/Not browser\/current UI/);
 assert.equal(pro.visualReview.reviewedByAgent,true,'agent must personally inspect the local contact sheet before freeze');
 for(const ref of pro.visualReview.evidence)assert.equal(hash(read(ref.path)),ref.sha256,'review must match final preview/map bytes');
 for(const r of pro.directions){
  const scale=r.width/r.image.width;
  const [x1,y1,x2,y2]=r.image.solidBBoxAlpha240;
  assert.ok(Math.abs((y2-y1)*scale-pro.registrationMethod.solidVisibleHeight)<.05);
  const [gx1,,gx2]=r.image.calyxBBox;
  assert.ok(Math.abs(r.left+(gx1+gx2)/2*scale-pro.registrationMethod.calyxJointXInBodyCoordinates)<.05);
  const native=readRgbaPng(read(r.registration.nativePreviewPath));
  assert.equal(hash(read(r.registration.nativePreviewPath)),r.registration.nativePreviewSha256);
  assert.equal(native.width,212);assert.equal(native.height,212);
  const hat=pixels(r);let maxOverlap=-Infinity;
  for(let bx=13*4;bx<40*4;bx++){
   const x=bx/4,hx=Math.round((x-r.left)/scale);
   if(hx<0||hx>=hat.width)continue;
   let hy=-1,by=-1;
   for(let y=hat.height-1;y>=0;y--)if(hat.alphaAt(hx,y)>=240){hy=y+1;break;}
   for(let y=0;y<native.height;y++)if(native.alphaAt(bx,y)>=240){by=y/4;break;}
   if(hy!==-1&&by!==-1)maxOverlap=Math.max(maxOverlap,r.top+hy*scale-by);
  }
  assert.ok(Math.abs(maxOverlap-r.registration.actualOverlap)<.002);
  if(['se','ne','nw','sw'].includes(r.direction)){
   const support=r.registration.centralSupport;
   assert.equal(support.rule,'diagonal central green support');
   const [start,end]=support.hatPixelWindowX;let lowest=-1,lowestXs=[];
   for(let x=start;x<end;x++)for(let y=0;y<hat.height;y++){
    const at=(y*hat.width+x)*4,[R,G,B,A]=hat.pixels.subarray(at,at+4);
    if(A<240||!(G>R*1.1&&G>B*1.25&&G>65))continue;
    if(y>lowest){lowest=y;lowestXs=[x];}else if(y===lowest)lowestXs.push(x);
   }
   lowestXs.sort((a,b)=>a-b);
   const px=Math.floor((lowestXs[Math.floor((lowestXs.length-1)/2)]+lowestXs[Math.floor(lowestXs.length/2)])/2);
   assert.equal(support.greenBottomY,lowest+1);assert.equal(support.hatPixelPointX,px);
   const bodyX=r.left+px*scale,bx=Math.round(bodyX*4);
   assert.ok(Math.abs(bodyX-support.bodyX)<.001);assert.equal(bx,support.nativeBodyColumn);
   let roof=-1;
   for(let y=0;y<native.height;y++)if(native.alphaAt(bx,y)>=240){roof=y/4;break;}
   assert.equal(roof,support.headEdgeY);
   const greenOverlap=r.top+(lowest+1)*scale-roof;
   assert.ok(Math.abs(greenOverlap-1)<.002,r.direction+' actual central green calyx must seat on the roof with 1px overlap');
   assert.ok(Math.abs(greenOverlap-support.greenOverlap)<.002);
   assert.ok(maxOverlap>=greenOverlap&&maxOverlap<8,'outer petals can cover a small part of the source roof');
  }else{
   assert.ok(Math.abs(maxOverlap-1.5)<.002,r.direction+' reviewed cardinal petal-base contact remains unchanged');
  }
 }
});
