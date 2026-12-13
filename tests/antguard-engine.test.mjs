import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createAntguardGame,ANTGUARD_RULES as R,buildLevel,checkReach,settle,chainScore,dropsFor} from '../server/antguard-engine.mjs';

test('all source rule values, original level generation and drop table are retained',()=>{
  const source=readFileSync(new URL('../../../work/updated-site-20261019/public-diff/current/legacy/canvas/antguard/antguard.js',import.meta.url),'utf8');
  const box={};vm.runInNewContext(source,box);
  for(const k of ['DIV','MAX_PAYOUT','START_LIVES','MAX_LIVES','CLEAR_SCORE','ENEMY_KILL','CHAIN_MULT','EST'])assert.deepEqual(JSON.parse(JSON.stringify(R[k])),JSON.parse(JSON.stringify(box.AG.RULE[k])));
  for(const seed of [1,42,20261006,4294967295])for(let level=0;level<3;level++){
    const actual=buildLevel(level,seed);assert.deepEqual(JSON.parse(JSON.stringify(actual)),JSON.parse(JSON.stringify(box.AG.debug.buildLevel(level,seed))));assert.equal(checkReach(actual).ok,true);
  }
  for(const kind of ['walker','flyer','jumper','shooter'])for(const random of [0,.02,.149,.499,.5,.96,.999])assert.deepEqual(dropsFor(kind,random),Array.from(box.AG.debug.dropsFor(kind,random)));
  assert.deepEqual(JSON.parse(JSON.stringify(createAntguardGame(42).state().lv)),JSON.parse(JSON.stringify(box.AG.debug.buildLevel(0,20261006))));
  assert.deepEqual([chainScore(0),chainScore(1),chainScore(2)],[200,300,450]);assert.equal(settle(60000).coin,500);assert.equal(settle(59999).coin,499);assert.equal(settle(100000).capped,true);
});

test('snapshot restoration and cosmetic events cannot change fixed-step outcomes',()=>{
  const one=createAntguardGame(42);let two=createAntguardGame(42);
  for(let i=0;i<4200;i++){
    const mask=i%30<10?12:0;one.step(mask);two.step(mask);one.events();
    if(i%73===0)two=createAntguardGame(42,JSON.parse(JSON.stringify(two.snapshot())));
  }
  assert.deepEqual(one.snapshot(),two.snapshot());assert.equal(one.state().mode,'over');assert.equal(one.state().frame,2263);assert.equal(one.state().score,400);assert.equal(one.state().killed,2);assert.equal(one.state().lives,0);
});

test('three generated levels transition through clear animation to win, with 5000 per layer',()=>{
  // Isolated engine unit setup only: this does not submit a server run or claim
  // any wallet reward. Store tests separately use ordinary input replay.
  const game=createAntguardGame(42);
  for(let level=0;level<3;level++){
    const state=game.state();assert.equal(state.levelIdx,level);state.enemies=[];state.items=[];state.player.inv=999;
    state.player.x=state.lv.goal.x-state.player.w/2;state.player.y=state.lv.goal.y-state.player.h;state.player.vy=0;
    game.step(0);assert.equal(state.score,(level+1)*5000);
    if(level<2){assert.equal(state.mode,'clear');for(let n=0;n<170;n++)game.step(0);assert.equal(game.state().mode,'play');}
  }
  assert.equal(game.state().mode,'win');assert.equal(settle(game.state().score).coin,125);assert.equal(game.step(0),false);
});

test('heart pickups respect max five lives and acid respawn uses a dry platform with protection',()=>{
  const game=createAntguardGame(42),state=game.state();state.enemies=[];state.lives=5;state.player.inv=999;
  state.items=[{type:'heart',x:state.player.x,y:state.player.y,w:20,h:20,vx:0,vy:0,life:0,taken:false}];game.step(0);assert.equal(state.lives,5);
  state.waterDelay=0;state.player.waterSafe=0;state.waterY=state.player.y-1;game.step(0);assert.equal(state.lives,4);assert.ok(state.player.waterSafe>0);assert.ok(state.player.y+state.player.h<state.waterY);
  const remaining=state.lives;game.step(0);assert.equal(state.lives,remaining);assert.ok(state.player.waterSafe>0);
});

test('original hero images remain byte-identical and frontend contains no arbitrary coin bridge',()=>{
  const root=new URL('../public/legacy/canvas/antguard/',import.meta.url),provenance=JSON.parse(readFileSync(new URL('provenance.json',root)));
  assert.equal(provenance.images.length,4);
  for(const image of provenance.images){const data=readFileSync(new URL(image.path,root));assert.equal(data.length,image.bytes);assert.equal(createHash('sha256').update(data).digest('hex'),image.sha256);assert.equal(data.readUInt32BE(0),0x89504e47);}
  const code=readFileSync(new URL('antguard.js',root),'utf8'),html=readFileSync(new URL('index.html',root),'utf8');assert.doesNotMatch(code,/heziCoin|Coin\.add|claimScore|AG\.live/);assert.doesNotMatch(html,/script\/coin\.js|src=["']https?:/);assert.match(code,/setPointerCapture/);assert.match(code,/visibilitychange/);assert.match(code,/cancelAnimationFrame/);
});
