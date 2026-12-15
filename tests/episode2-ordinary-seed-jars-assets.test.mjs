import test from 'node:test';
import {sourcePath} from './helpers/archived-art.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readRgbaPng } from './helpers/read-rgba-png.mjs';

const app=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const prefix='art-source/episode2-ordinary-seed-jars';
const source=sourcePath(app,prefix);
const read=p=>fs.readFileSync(sourcePath(app,p));
const hash=b=>createHash('sha256').update(b).digest('hex');
const json=p=>JSON.parse(fs.readFileSync(path.join(source,p),'utf8'));
const slugs=['bamboo','pumpkin','rice','umbrella','colorflower','balloongrass'];
const meta=json('asset-metadata.json').assets,calls=json('generation-calls.json').calls;
const inputs=json('input-provenance.json'),provenance=json('provenance.json');

test('six separate ordinary jars use exact builtin prompts and literal runtime paths',()=>{
 assert.deepEqual(meta.map(a=>a.slug),slugs);
 assert.deepEqual(calls.map(a=>a.slug),slugs);
 assert.equal(new Set(calls.map(a=>a.generatedOrigin)).size,6);
 assert.equal(new Set(meta.map(a=>a.rawSha256)).size,6);
 for(const call of calls){
  assert.equal(call.tool,'builtin:image_gen__imagegen');
  assert.equal(call.independentCall,true);
  assert.equal(call.exactArguments.transparent_background,true);
  assert.equal(call.runtimePath,`public/legacy/life/episode2/seed-ordinary-${call.slug}-v1.png`);
  const prompt=fs.readFileSync(path.join(source,call.promptPath),'utf8');
  assert.equal(prompt.replace(/\r?\n$/,''),call.exactArguments.prompt);
  assert.equal(hash(Buffer.from(prompt)),meta.find(a=>a.slug===call.slug).promptSha256);
  assert.equal(call.exactArguments.referenced_image_paths.length,2);
  assert.match(call.exactArguments.referenced_image_paths[0],/style-potato-jar\.png$/);
  assert.match(call.exactArguments.referenced_image_paths[1],new RegExp(`${call.slug}-jar-source-6x\\.png$`));
 }
});

test('runtime and saved raw retain every original generated PNG byte',()=>{
 for(const a of meta){
  const raw=fs.readFileSync(path.join(source,a.rawPath)),runtime=read(a.runtimePath);
  assert.ok(raw.equals(runtime),a.slug);
  assert.equal(raw.length,a.bytes);
  assert.equal(hash(raw),a.rawSha256);
  assert.equal(hash(runtime),a.runtimeSha256);
  assert.equal(a.generatedOriginSha256,a.rawSha256);
  if(fs.existsSync(a.generatedOrigin)) assert.ok(raw.equals(fs.readFileSync(a.generatedOrigin)),`${a.slug} live original tool output`);
  assert.equal(a.directCopy.originEqualsRaw,true);
  assert.equal(a.directCopy.rawEqualsRuntime,true);
  assert.deepEqual(a.directCopy.imagePixelOperations,[]);
 }
});

test('actual RGBA has transparent outside space and intact centered jar body',()=>{
 for(const a of meta){
  const png=readRgbaPng(read(a.runtimePath)),total=png.width*png.height;
  assert.equal(png.width,1215);assert.equal(png.height,1295);
  assert.deepEqual(png.corners,[0,0,0,0]);
  assert.equal(png.transparent,a.alpha.transparentPixels);
  assert.equal(png.opaque,a.alpha.alphaAtLeast240Pixels);
  assert.ok(png.transparent/total>0.40&&png.transparent/total<0.56,a.slug);
  assert.ok(png.opaque/total>0.40&&png.opaque/total<0.60,a.slug);
  const box=[png.width,png.height,-1,-1];let edgeMax=0,maxAlpha=0;
  for(let y=0;y<png.height;y++)for(let x=0;x<png.width;x++){
   const alpha=png.alphaAt(x,y);maxAlpha=Math.max(maxAlpha,alpha);
   if(x===0||x===png.width-1||y===0||y===png.height-1)edgeMax=Math.max(edgeMax,alpha);
   if(alpha>=128){box[0]=Math.min(box[0],x);box[1]=Math.min(box[1],y);box[2]=Math.max(box[2],x+1);box[3]=Math.max(box[3],y+1);}
  }
  assert.ok(maxAlpha>=240);
  assert.equal(edgeMax,a.alpha.edgeMaximumAlpha);assert.ok(edgeMax<=1);
  assert.deepEqual(box,a.alpha.bboxByMinimumAlpha['128']);
  assert.ok(box[0]>100&&box[1]>30&&box[2]<png.width-100&&box[3]<png.height-60,`${a.slug} full jar margins`);
  assert.ok(Math.abs((box[0]+box[2])/2-png.width/2)<25,`${a.slug} centered`);
 }
});

test('copied reference frames, input crops and approved potato style retain source hashes',()=>{
 const expectedFrames={
  '0031-21m50s.jpg':'75a3ff5ad4b97a244e90e4308232bd210b9dfff356a553cc7391debf80d4b0cf',
  '0029-21m04s.jpg':'5d50ae08c06610bdac96193f48645a817755c202a74bfd8fcfb91ee83e737c7a',
  '0030-21m27s.jpg':'dfea947dfbb0d61f5bb33beb1900cb43461cb1fd8b3e649d73bb45567b2d0a2e'
 };
 for(const [frame,sha]of Object.entries(expectedFrames))assert.equal(hash(fs.readFileSync(path.join(source,'inputs',frame))),sha);
 assert.equal(inputs.style.sha256,'36cdeb69cbc8595309cf3d2d7aedd1f38ae6f6a7b682515a19164867cc8e3f8d');
 assert.equal(hash(read(inputs.style.originalPath)),inputs.style.sha256);
 assert.equal(hash(fs.readFileSync(path.join(source,inputs.style.copiedPath))),inputs.style.sha256);
 for(const a of inputs.assets){
  assert.equal(a.frameSha256,expectedFrames[a.frame]);
  assert.equal(hash(fs.readFileSync(path.join(source,a.focusedCrop))),a.focusedCropSha256);
  if(a.copiedCell)assert.equal(hash(fs.readFileSync(path.join(source,a.copiedCell))),a.copiedCellSha256);
  assert.equal(a.historicalSeedSku,null);assert.equal(a.productId,null);
 }
});

test('names come from known source cells and reconstructed detail claims stay bounded',()=>{
 const expected=[['bamboo','斑竹种子','episode2:p2:r1:c1'],['pumpkin','南瓜种子','episode2:p2:r1:c5'],['rice','水稻种子','episode2:p2:r1:c6'],['umbrella','蘑菇伞种子','episode2:p3:r2:c2'],['colorflower','炫彩花种子','episode2:p2:r2:c5'],['balloongrass','气球草种子','episode2:p1:r2:c6']];
 assert.deepEqual(provenance.plantReview.map(a=>[a.slug,a.name,a.sourceKey]),expected);
 for(const a of provenance.plantReview){assert.equal(a.historicalSeedSku,null);assert.equal(a.productId,null);assert.ok(a.visibleSource.length>20);assert.ok(a.reconstruction.length>40);}
 for(const value of Object.values(provenance.boundaries))assert.equal(value,false);
 assert.equal(provenance.personalVisualReview.tool,'view_image');
 assert.ok(provenance.personalVisualReview.reviewed.includes('all six runtime PNGs'));
 const contact=json('contact-sheet-provenance.json');
 assert.equal(hash(fs.readFileSync(path.join(source,contact.path))),contact.sha256);
 assert.equal(contact.currentWebpageRendered,false);assert.equal(contact.runtimePixelChanges,false);
 assert.deepEqual(contact.assets.map(a=>a.slug),slugs);
});

test('formal freeze covers all six runtime jars and every source, doc and test file',()=>{
 const frozen=json('freeze-v1.json');
 assert.ok(frozen.files.length>=20);assert.equal(frozen.runtimeWiredByThisTask,false);assert.equal(frozen.currentUiAccepted,false);
 const paths=frozen.files.map(a=>a.path);assert.equal(new Set(paths).size,paths.length);
 for(const slug of slugs){assert.ok(paths.includes(`public/legacy/life/episode2/seed-ordinary-${slug}-v1.png`));assert.ok(paths.includes(`${prefix}/raw/${slug}-v1.png`));assert.ok(paths.includes(`${prefix}/prompts/${slug}-v1.txt`));}
 assert.ok(paths.includes('docs/EPISODE2-ORDINARY-SEED-JARS.md'));assert.ok(paths.includes('tests/episode2-ordinary-seed-jars-assets.test.mjs'));
 for(const item of frozen.files){
  assert.ok(!path.isAbsolute(item.path)&&!item.path.includes('..'),item.path);
  assert.ok(item.path.startsWith(prefix+'/')||/^public\/legacy\/life\/episode2\/seed-ordinary-(bamboo|pumpkin|rice|umbrella|colorflower|balloongrass)-v1\.png$/.test(item.path)||item.path==='docs/EPISODE2-ORDINARY-SEED-JARS.md'||item.path==='tests/episode2-ordinary-seed-jars-assets.test.mjs',item.path);
  const bytes=read(item.path);assert.equal(bytes.length,item.bytes,item.path);assert.equal(hash(bytes),item.sha256,item.path);
 }
});
