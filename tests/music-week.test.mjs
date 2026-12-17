import test from 'node:test';
import assert from 'node:assert/strict';
import {noon,serverFixture} from './video-room-fixture.mjs';
import {DatabaseSync} from 'node:sqlite';
import {MUSIC_RULES,createMusicStage,createMusicStore} from '../server/music-stage.mjs';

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
  assert.equal(gained.material,undefined);
  assert.deepEqual(a.profile.inventory.items,before.inventory.items);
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
  for(const src of ['busker.svg','pinwheel.svg','fitness.svg','drums-outline.svg','amp-outline.svg','rocker.svg','paradise.svg','../emoji/emoji5.svg','../../world-atlas/assets/characters/mermaid-mimi.png']){
    const res=await fetch(base+src,{method:'HEAD'});
    assert.equal(res.status,200,src);assert.match(res.headers.get('content-type'),/^image\//);
  }
});

test('the entertainment menu yields one stage fitness point and two independent owner-only items from either instrument',async t=>{
  const f=await serverFixture(t),a=f.create('风车甲'),b=f.create('风车乙');
  const x=await a.connect(),y=await b.connect();
  await x.join('ballRoom');await y.join('ballRoom');
  const before=a.profile,claim=(drop,part,who=x)=>who.send({type:'music-collect',id:drop.id,part});
  x.send({type:'music-note',key:'drums',split:true});x.send({type:'music-note',key:'stereo',split:true});
  const drum=await x.wait('music-drop',e=>e.key==='drums'),speaker=await x.wait('music-drop',e=>e.key==='stereo');
  assert.equal(drum.split,true);assert.equal(drum.fall,500);
  assert.equal(drum.delay,4600);
  claim(drum,'fitness');await x.wait('music-result',e=>e.part==='fitness'&&e.reason==='wait');
  assert.equal(a.profile.musicFitness,before.musicFitness);
  f.advance(noon+drum.delay);
  claim(drum,'fitness',y);claim(drum,'coins',y);
  claim(drum,'coins'); // The request must follow the appearance of the two drops.
  claim(drum,'fitness');
  const fit=await x.wait('music-result',e=>e.reward?.fitness===1);
  assert.deepEqual(fit.reward,{honor:0,coins:0,fitness:1});
  assert.deepEqual(fit.material,{id:'71000010',name:'初级黑水晶',quantity:1});
  const expected=[...before.inventory.items,['初级黑水晶','71000010',3]];
  assert.deepEqual(a.profile.inventory.items,expected);
  assert.equal(a.profile.coins,before.coins);assert.equal(a.profile.citizen?.honor??0,before.citizen?.honor??0);
  claim(speaker,'fitness');const wait=await x.wait('music-result',e=>e.id===speaker.id&&e.reason==='wait');
  assert.equal(wait.retryMs,MUSIC_RULES.gap);
  claim(drum,'coins');const coin=await x.wait('music-result',e=>e.part==='coins');
  assert.deepEqual(coin.reward,{honor:0,fitness:0,coins:1});assert.equal(a.profile.coins,before.coins+1);
  assert.equal(a.profile.citizen?.honor??0,before.citizen?.honor??0);
  claim(drum,'honor');const medal=await x.wait('music-result',e=>e.part==='honor');
  assert.deepEqual(medal.reward,{honor:1,fitness:0,coins:0});
  assert.equal(a.profile.citizen.honor,(before.citizen?.honor??0)+1);assert.equal(a.profile.musicFitness,1);
  assert.equal(a.profile.citizen.xp,(before.citizen?.xp??0)+1);
  assert.equal(coin.material,undefined);assert.equal(medal.material,undefined);
  assert.deepEqual(a.profile.inventory.items,expected);assert.deepEqual(b.profile.inventory.items,b.p.inventory.items);
  assert.equal(b.profile.coins,b.p.coins);assert.equal(b.profile.musicFitness,b.p.musicFitness);
  assert.equal(y.events.some(e=>e.type==='music-drop'||e.type==='music-result'),false);
});

test('a split performance rejects omissions, fake amounts and duplicate pieces',async t=>{
  const f=await serverFixture(t),a=f.create('节拍'),x=await a.connect();
  await x.join('ballRoom');const before=a.profile;
  const start=key=>x.send({type:'music-note',key,split:true});
  start('mic');x.send({type:'music-note',key:'stereo',split:true,coins:5});start('stereo');start('stereo');
  const drop=await x.wait('music-drop');assert.equal(drop.key,'stereo');
  const claim=(part,extra={})=>x.send({type:'music-collect',id:drop.id,part,...extra});
  f.advance(noon+drop.delay);claim();claim('fitness',{amount:5});claim('fitness');
  await x.wait('music-result',e=>e.reward?.fitness);
  claim('honor');await x.wait('music-result',e=>e.reward?.honor);claim('honor');claim('fitness');
  // Use an acknowledged note as a barrier, not the rate limit, for the rejected claims.
  start('drums');await x.wait('music-drop',e=>e.key==='drums');
  assert.equal(x.events.filter(e=>e.type==='music-drop').length,2);
  assert.equal(x.events.filter(e=>e.type==='music-result').length,2);
  assert.deepEqual(a.profile.inventory.items,before.inventory.items,'音响不发架子鼓材料');
  assert.equal(a.profile.musicFitness,1);assert.equal(a.profile.coins,before.coins);assert.equal(a.profile.citizen.honor,(before.citizen?.honor??0)+1);
});

test('only live slots count: two pickups use one daily performance even at the limit; an expired leftover cannot pay',t=>{
  let time=noon;
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec("CREATE TABLE users(account TEXT PRIMARY KEY); INSERT INTO users VALUES('one')");
  const profile={scene:'ballRoom',server:1,coins:1e9,inventory:{items:[]}},owner={profile,room:'stage',scene:'ballRoom',account:'one',sessionId:'owner',server:1};
  const messages=[],now=()=>time;
  const store=createMusicStore({
    db,now,one:(sql,...args)=>db.prepare(sql).get(...args),run:(sql,...args)=>db.prepare(sql).run(...args),
    getLiveActor:()=>owner,requireProfile:()=>profile,transaction:run=>run(),persist(){},isDeploymentDraining:()=>false
  });
  const stage=createMusicStage({store,now,send:(c,m)=>messages.push(m),broadcast(){},scope:()=>({}),allowed:()=>true,updateProfile(){}});
  function start(){
    stage.play(owner,{type:'music-note',key:'drums',split:true});
    const drop=messages.at(-1);assert.equal(drop.type,'music-drop');time+=drop.delay;
    return part=>stage.play(owner,{type:'music-collect',id:drop.id,part});
  }
  let pick=start();pick('fitness');pick('coins');assert.equal(messages.at(-1).reason,'full');
  profile.coins=0;pick('coins');assert.equal(profile.coins,0);
  pick('honor');assert.equal(profile.citizen.honor,1);
  pick=start();pick('fitness');time+=MUSIC_RULES.lifetime-MUSIC_RULES.appear;
  pick('coins');pick('honor');assert.equal(profile.coins,0);assert.equal(profile.citizen.honor,1);
  for(let i=2;i<MUSIC_RULES.limit;i++){
    pick=start();pick('fitness');pick('coins');pick('coins');pick('fitness');pick('honor');pick('honor');
  }
  pick=start();pick('fitness');assert.equal(messages.at(-1).reason,'limit');
  pick('coins');pick('honor');assert.equal(profile.musicFitness,MUSIC_RULES.limit);
  assert.equal(profile.coins,MUSIC_RULES.limit-2);assert.equal(profile.citizen.honor,MUSIC_RULES.limit-1);
  assert.equal(profile.inventory.items.length,MUSIC_RULES.limit);
  profile.inventory.items=Array(10000).fill(['已满','71000010',3]);
  time=noon+12*3600*1000;pick=start();pick('fitness');
  assert.equal(messages.at(-1).material,undefined);assert.equal(messages.at(-1).materialFull,true);
  pick('honor');pick('coins');assert.equal(profile.inventory.items.length,10000);
  assert.equal(profile.musicFitness,MUSIC_RULES.limit+1);assert.equal(profile.citizen.honor,MUSIC_RULES.limit);
});

test('switching rooms invalidates an uncollected split prize without rolling back the finished performance',async t=>{
  const f=await serverFixture(t),a=f.create('转场'),x=await a.connect();await x.join('ballRoom');
  x.send({type:'music-note',key:'stereo',split:true});
  const drop=await x.wait('music-drop');f.advance(noon+drop.delay);
  const pick=part=>x.send({type:'music-collect',id:drop.id,part});
  pick('fitness');await x.wait('music-result',e=>e.reward?.fitness);
  await x.join('1');await x.join('ballRoom');
  pick('coins');pick('honor');x.send({type:'music-note',key:'stereo',split:true});
  await x.wait('music-drop',e=>e.id!==drop.id);
  assert.equal(x.events.filter(e=>e.type==='music-result').length,1);
  assert.equal(a.profile.coins,a.p.coins);assert.equal(a.profile.musicFitness,1);
  assert.equal(a.profile.citizen?.honor??0,a.p.citizen?.honor??0);
});
