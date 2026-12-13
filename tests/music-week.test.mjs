import test from 'node:test';
import assert from 'node:assert/strict';
import {noon,serverFixture} from './video-room-fixture.mjs';
import {MUSIC_RULES} from '../server/music-stage.mjs';

test('station keyboard and ballroom broadcast instruments, not coins or other people’s tickets',async t=>{
  const f=await serverFixture(t),a=f.create('领唱甲'),b=f.create('鼓手乙');
  const x=await a.connect(),y=await b.connect();
  await x.join('1');await y.join('1');
  x.send({type:'music-note',key:'9'});
  x.send({type:'music-note',key:'1',coins:800});
  x.send({type:'music-note',key:'4'});
  const note=await y.wait('music-note');
  assert.deepEqual(note,{type:'music-note',account:a.p.account,server:1,scene:'1',owner:'',key:'4'});
  await x.join('ballRoom');await y.join('ballRoom');
  const before=a.profile;
  x.send({type:'music-note',key:'drums'});
  x.send({type:'music-note',key:'drums'});
  x.send({type:'music-note',key:'stereo'});
  const drum=await x.wait('music-drop',e=>e.key==='drums'),stereo=await x.wait('music-drop',e=>e.key==='stereo');
  await y.wait('music-note',e=>e.key==='stereo');
  assert.equal(x.events.filter(e=>e.type==='music-drop').length,2);
  assert.equal(y.events.some(e=>e.type==='music-drop'),false);
  assert.equal(stereo.delay,MUSIC_RULES.appear);
  // Get a response to a subsequent note as a barrier before advancing the clock.
  x.send({type:'music-collect',id:stereo.id});
  x.send({type:'music-note',key:'mic'});
  await y.wait('music-note',e=>e.key==='mic');
  assert.equal(a.profile.coins,before.coins);
  assert.equal(x.events.some(e=>e.type==='music-result'),false);
  f.advance(noon+MUSIC_RULES.appear);
  y.send({type:'music-collect',id:stereo.id});
  y.send({type:'music-note',key:'mic'});
  await x.wait('music-note',e=>e.key==='mic');
  assert.equal(b.profile.coins,b.p.coins);
  x.send({type:'music-collect',id:stereo.id});
  const coin=await x.wait('music-result');
  assert.deepEqual(coin.reward,{honor:1,fitness:0,coins:1});
  await x.wait('account-profile',e=>e.profile.coins===before.coins+1);
  assert.equal(a.profile.coins,before.coins+1);
  x.send({type:'music-collect',id:drum.id});
  await x.wait('music-result',e=>e.reason==='wait');
  f.advance(noon+MUSIC_RULES.appear+MUSIC_RULES.gap);
  x.send({type:'music-collect',id:drum.id});
  const gained=await x.wait('music-result',e=>e.reward?.fitness===1);
  assert.equal(gained.id,drum.id);
  // The next note must produce a fresh ticket; even a quiet reconnect cannot reuse the old one.
  x.send({type:'music-note',key:'drums'});
  await x.wait('music-drop',e=>e.key==='drums'&&e.id!==drum.id);
  x.ws.terminate();
  const reconnect=await a.connect();await reconnect.join('ballRoom');
  f.advance(noon+8000);
  reconnect.send({type:'music-collect',id:stereo.id});
  await reconnect.join('1');
  assert.equal(a.profile.citizen.honor,(before.citizen?.honor||0)+2);
  assert.equal(a.profile.musicFitness,1);
  assert.equal(a.profile.coins,before.coins+1);
  assert.equal(y.events.some(e=>e.type==='music-result'||e.type==='account-profile'&&e.profile.account===a.p.account),false);
});

test('stale music drops cannot be claimed after moving rooms, waiting out the timer or disconnecting',async t=>{
  const f=await serverFixture(t),a=f.create('独奏员'),x=await a.connect();
  await x.join('ballRoom');
  x.send({type:'music-note',key:'stereo'});
  const first=await x.wait('music-drop');
  await x.join('1');await x.join('ballRoom');
  f.advance(noon+MUSIC_RULES.appear);
  x.send({type:'music-collect',id:first.id});
  x.send({type:'music-note',key:'stereo'});
  const next=await x.wait('music-drop',e=>e.id!==first.id);
  f.advance(noon+2*MUSIC_RULES.lifetime);
  x.send({type:'music-collect',id:next.id});
  x.send({type:'music-note',key:'stereo'});
  const last=await x.wait('music-drop',e=>![next.id,first.id].includes(e.id));
  x.ws.terminate();
  const y=await a.connect();
  await y.join('ballRoom');f.advance(noon+2*MUSIC_RULES.lifetime+MUSIC_RULES.appear);
  y.send({type:'music-collect',id:last.id});
  await y.join('1');
  assert.equal(a.profile.coins,a.p.coins);
});

test('the optional muted opener streams with byte ranges; the activity art resolves on the game origin',async t=>{
  const {origin}=await serverFixture(t);
  const base=origin+'/legacy/UI/music-week/';
  const clip=await fetch(base+'newcomer-v1.mp4',{headers:{Range:'bytes=0-39'}});
  assert.equal(clip.status,206);assert.equal(clip.headers.get('content-type'),'video/mp4');
  assert.match(clip.headers.get('content-range'),/^bytes 0-39\/\d+$/);
  assert.equal(Buffer.from(await clip.arrayBuffer()).subarray(4,8).toString(),'ftyp');
  for(const src of ['rocker.svg','paradise.svg','../emoji/emoji5.svg','../../world-atlas/assets/characters/mermaid-mimi.png']){
    const res=await fetch(base+src,{method:'HEAD'});
    assert.equal(res.status,200,src);assert.match(res.headers.get('content-type'),/^image\//);
  }
});
