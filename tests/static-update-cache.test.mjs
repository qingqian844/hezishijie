import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rename,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,sep} from 'node:path';
import {createGameServer} from '../server/index.mjs';

test('static updates revalidate and authenticated pages cannot bypass auth using an ETag',async t=>{
  const root=resolve(tmpdir()),directory=await mkdtemp(resolve(root,'hezi-static-update-'));
  const publicDir=resolve(directory,'public');await mkdir(resolve(publicDir,'legacy'),{recursive:true});
  await writeFile(resolve(publicDir,'legacy/local-scenes.js'),'const scenes = {"coffee":{}};');
  await writeFile(resolve(publicDir,'legacy/game.html'),'protected');
  await writeFile(resolve(publicDir,'art.png'),'original');
  const game=await createGameServer({publicDir,dataFile:resolve(directory,'data/world.sqlite')});
  t.after(async()=>{await game.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep)&&target!==root);await rm(target,{recursive:true});});
  const address=await game.listen(0,'127.0.0.1'),origin=`http://127.0.0.1:${address.port}`;
  const first=await fetch(origin+'/art.png');assert.equal(first.status,200);assert.equal(first.headers.get('cache-control'),'no-cache');
  const etag=first.headers.get('etag');assert.ok(etag);assert.equal(await first.text(),'original');
  const cached=await fetch(origin+'/art.png',{headers:{'If-None-Match':etag}});assert.equal(cached.status,304);assert.equal(await cached.text(),'');
  await writeFile(resolve(publicDir,'art.new'),'updated artwork');await rename(resolve(publicDir,'art.new'),resolve(publicDir,'art.png'));
  const updated=await fetch(origin+'/art.png',{headers:{'If-None-Match':etag}});assert.equal(updated.status,200);assert.notEqual(updated.headers.get('etag'),etag);assert.equal(await updated.text(),'updated artwork');
  const range=await fetch(origin+'/art.png',{headers:{Range:'bytes=0-6'}});assert.equal(range.status,206);assert.equal(await range.text(),'updated');
  const protectedPage=await fetch(origin+'/legacy/game.html',{redirect:'manual',headers:{'If-None-Match':'*'}});assert.equal(protectedPage.status,302);assert.equal(protectedPage.headers.get('cache-control'),'no-store');
});
