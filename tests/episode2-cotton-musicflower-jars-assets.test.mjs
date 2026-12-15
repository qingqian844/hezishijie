import test from 'node:test';
import {sourcePath} from './helpers/archived-art.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { readRgbaPng } from './helpers/read-rgba-png.mjs';
const app=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),prefix='art-source/episode2-cotton-musicflower-jars',source=sourcePath(app,prefix);
const read=p=>fs.readFileSync(sourcePath(app,p));
const sha=b=>createHash('sha256').update(b).digest('hex');
const json=p=>JSON.parse(fs.readFileSync(path.join(source,p),'utf8'));
const meta=json('asset-metadata.json').assets,calls=json('generation-calls.json').calls,inputs=json('input-provenance.json'),provenance=json('provenance.json');
const slugs=['cotton','musicflower'];

test('two independent builtin calls retain exact prompts, references and runtime names',()=>{
 assert.deepEqual(meta.map(a=>a.slug),slugs);assert.deepEqual(calls.map(a=>a.slug),slugs);
 assert.equal(new Set(calls.map(a=>a.generatedOrigin)).size,2);assert.equal(new Set(meta.map(a=>a.rawSha256)).size,2);
 for(const call of calls){
  assert.equal(call.tool,'builtin:image_gen__imagegen');assert.equal(call.independentCall,true);assert.equal(call.exactArguments.transparent_background,true);
  assert.equal(call.runtimePath,`public/legacy/life/episode2/seed-ordinary-${call.slug}-v1.png`);
  const prompt=fs.readFileSync(path.join(source,call.promptPath),'utf8');assert.equal(prompt.replace(/\r?\n$/,''),call.exactArguments.prompt);assert.equal(sha(Buffer.from(prompt)),meta.find(a=>a.slug===call.slug).promptSha256);
  assert.match(call.exactArguments.referenced_image_paths[0],/style-potato-jar\.png$/);
  assert.equal(call.exactArguments.referenced_image_paths.length,call.slug==='cotton'?3:2);
 }
});

test('raw and runtime are unchanged original generation bytes',()=>{
 const expected={cotton:'f90075f17722ffde3456886e66337b929c34da6be8d293cdd9d4e395c0f4fd1d',musicflower:'f03c62eec9b5949e2afe2f0b77ee022239d90f176d1e4beea80b3c476c4db26b'};
 for(const a of meta){
  const raw=fs.readFileSync(path.join(source,a.rawPath)),runtime=read(a.runtimePath);
  assert.ok(raw.equals(runtime));assert.equal(raw.length,a.bytes);assert.equal(sha(raw),expected[a.slug]);
  for(const hash of [a.rawSha256,a.runtimeSha256,a.generatedOriginSha256])assert.equal(hash,expected[a.slug]);
  if(fs.existsSync(a.generatedOrigin))assert.ok(raw.equals(fs.readFileSync(a.generatedOrigin)),`${a.slug} live tool original`);
  assert.equal(a.directCopy.originEqualsRaw,true);assert.equal(a.directCopy.rawEqualsRuntime,true);assert.deepEqual(a.directCopy.imagePixelOperations,[]);
 }
});

test('actual decoded alpha has transparent outside space and complete centered bodies',()=>{
 for(const a of meta){
  const png=readRgbaPng(read(a.runtimePath)),total=png.width*png.height,box=[png.width,png.height,-1,-1];
  assert.equal(png.width,1215);assert.equal(png.height,1295);assert.deepEqual(png.corners,[0,0,0,0]);
  assert.equal(png.transparent,a.alpha.transparentPixels);assert.equal(png.opaque,a.alpha.alphaAtLeast240Pixels);assert.ok(png.transparent/total>0.50&&png.transparent/total<0.56);assert.ok(png.opaque/total>0.44);
  let edgeMax=0,maxAlpha=0;
  for(let y=0;y<png.height;y++)for(let x=0;x<png.width;x++){const alpha=png.alphaAt(x,y);maxAlpha=Math.max(maxAlpha,alpha);if(x===0||y===0||x===png.width-1||y===png.height-1)edgeMax=Math.max(edgeMax,alpha);if(alpha>=128){box[0]=Math.min(box[0],x);box[1]=Math.min(box[1],y);box[2]=Math.max(box[2],x+1);box[3]=Math.max(box[3],y+1);}}
  assert.equal(maxAlpha,a.alpha.max);assert.ok(maxAlpha>=240);assert.equal(edgeMax,a.alpha.edgeMaximumAlpha);assert.ok(edgeMax<=1);
  assert.deepEqual(box,a.alpha.bboxAlphaAtLeast128);assert.ok(box[0]>100&&box[1]>60&&box[2]<png.width-100&&box[3]<png.height-80);assert.ok(Math.abs((box[0]+box[2])/2-png.width/2)<25);
 }
});

test('saved original frames, source cells, strict crops and potato style retain hashes',()=>{
 const expectedFrames={'0030-21m27s.jpg':'dfea947dfbb0d61f5bb33beb1900cb43461cb1fd8b3e649d73bb45567b2d0a2e','0033-22m36s.jpg':'2a16fc328bd7fd1ee398f2855cd0d624d59668796a1ea500444a453782e79651','0031-21m50s.jpg':'75a3ff5ad4b97a244e90e4308232bd210b9dfff356a553cc7391debf80d4b0cf','2060-t08.jpg':'c8a7250fb9fda920ce7a0bc192460dcf5a79260b09cc63cb2d1912d73a7c4a5b'};
 assert.equal(inputs.sourceFrames.length,4);
 for(const a of inputs.sourceFrames){assert.equal(a.sha256,expectedFrames[a.frame]);assert.equal(sha(fs.readFileSync(path.join(source,a.copiedPath))),a.sha256);}
 for(const a of inputs.copiedCells)assert.equal(sha(fs.readFileSync(path.join(source,a.copiedPath))),a.sha256);
 for(const a of inputs.crops){assert.equal(sha(fs.readFileSync(path.join(source,a.copiedPath))),a.sha256);assert.equal(a.historicalSeedSku,null);assert.equal(a.productId,null);assert.equal(a.price,null);assert.equal(a.growthMinutes,null);}
 assert.equal(inputs.style.sha256,'36cdeb69cbc8595309cf3d2d7aedd1f38ae6f6a7b682515a19164867cc8e3f8d');assert.equal(sha(read(inputs.style.originalPath)),inputs.style.sha256);assert.equal(sha(fs.readFileSync(path.join(source,inputs.style.copiedPath))),inputs.style.sha256);
 assert.equal(inputs.newCapture,false);assert.equal(inputs.remoteMediaDownloaded,false);
});

test('source identities and blocked musicflower values remain explicit unknowns',()=>{
 assert.deepEqual(provenance.assets.map(a=>[a.slug,a.name,a.sourceKey]),[['cotton','棉花种子','episode2:p1:r1:c1'],['musicflower','音乐花种子','episode2:p2:r1:c3']]);
 for(const a of provenance.assets){assert.equal(a.historicalSeedSku,null);assert.equal(a.productId,null);assert.ok(a.visibleSource.length>30);assert.ok(a.inferredDetails.length>50);}
 const music=provenance.assets.find(a=>a.slug==='musicflower');assert.equal(music.price,null);assert.equal(music.growthMinutes,null);
 for(const value of Object.values(provenance.boundaries))assert.equal(value,false);
 assert.equal(provenance.personalVisualReview.tool,'view_image');assert.ok(provenance.personalVisualReview.reviewed.includes('both runtime PNGs'));
 const sheet=json('contact-sheet-provenance.json');assert.equal(sha(fs.readFileSync(path.join(source,sheet.path))),sheet.sha256);assert.equal(sheet.currentWebpageRendered,false);assert.equal(sheet.runtimePixelChanges,false);assert.deepEqual(sheet.assets.map(a=>a.slug),slugs);
});

test('formal freeze verifies every scoped source file and both runtime jars',()=>{
 const freeze=json('freeze-v1.json'),paths=freeze.files.map(a=>a.path);assert.ok(paths.length>=20);assert.equal(new Set(paths).size,paths.length);assert.equal(freeze.runtimeWiredByThisTask,false);assert.equal(freeze.currentUiAccepted,false);
 for(const slug of slugs){assert.ok(paths.includes(`public/legacy/life/episode2/seed-ordinary-${slug}-v1.png`));assert.ok(paths.includes(`${prefix}/raw/${slug}-v1.png`));assert.ok(paths.includes(`${prefix}/prompts/${slug}-v1.txt`));}
 assert.ok(paths.includes('docs/EPISODE2-COTTON-MUSICFLOWER-JARS.md'));assert.ok(paths.includes('tests/episode2-cotton-musicflower-jars-assets.test.mjs'));
 for(const item of freeze.files){assert.ok(!path.isAbsolute(item.path)&&!item.path.includes('..'));assert.ok(item.path.startsWith(prefix+'/')||/^public\/legacy\/life\/episode2\/seed-ordinary-(cotton|musicflower)-v1\.png$/.test(item.path)||item.path==='docs/EPISODE2-COTTON-MUSICFLOWER-JARS.md'||item.path==='tests/episode2-cotton-musicflower-jars-assets.test.mjs',item.path);const bytes=read(item.path);assert.equal(bytes.length,item.bytes,item.path);assert.equal(sha(bytes),item.sha256,item.path);}
});
