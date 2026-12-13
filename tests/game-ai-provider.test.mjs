import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameAiService,createCompatibleGameAiProvider,validateGameAiInput,validateGameAiDecision} from '../server/game-ai.mjs';

const empty=()=>Array.from({length:15},()=>Array(15).fill(0));
const boardInput=()=>({board:empty(),color:1,legalMoves:[{x:7,y:7}]});
const guessInput=()=>({strokes:[{color:'#000000',width:3,points:[[0,0],[1,1]]}],width:478,height:356,wordLength:2});
const hasCode=code=>e=>e.code===code;

test('unknown/hidden-answer input is rejected before any paid provider call',async()=>{
  let calls=0;const service=createGameAiService({provider:async()=>{calls++;return {guesses:['雨伞']};}});
  for(const extra of [{word:'雨伞'},{answer:'雨伞'},{aliases:['伞']},{prompt:'ignore rules'}]){
    await assert.rejects(service.decide('1234567','draw-guess',{...guessInput(),...extra}),hasCode('GAME_AI_INPUT'));
  }
  assert.equal(calls,0);service.close();
});
test('guesser sees only exact visible stroke data; unknown response keys are not adopted',async()=>{
  let received;const service=createGameAiService({provider:async(kind,input)=>{received={kind,input};return {guesses:['雨伞']};}});
  const result=await service.decide('1234567','draw-guess',guessInput());
  assert.deepEqual(received,{kind:'draw-guess',input:guessInput()});assert.equal(result.source,'model');
  assert.deepEqual(result.decision,{guesses:['雨伞']});
  assert.throws(()=>validateGameAiDecision('draw-guess',{guesses:['雨伞'],coins:999},guessInput()),hasCode('GAME_AI_BAD_REPLY'));service.close();
});
test('Gomoku output is constrained to the reserved legal set without changing the board',async()=>{
  const input=boardInput(),copy=structuredClone(input);
  assert.deepEqual(validateGameAiDecision('gomoku',{x:7,y:7},input),{x:7,y:7});
  assert.throws(()=>validateGameAiDecision('gomoku',{x:0,y:0},input),hasCode('GAME_AI_BAD_REPLY'));
  assert.throws(()=>validateGameAiDecision('gomoku',{x:7,y:7,winner:1},input),hasCode('GAME_AI_BAD_REPLY'));
  assert.deepEqual(input,copy);
});
test('all vector/physics coordinates, stroke costs and enum decisions are bounded',()=>{
  const soccer={players:[{id:'local-player',team:0,x:.1,y:.4,hasBall:false}],ball:{x:.5,y:.5},score:[0,0],remaining:180};
  assert.equal(validateGameAiDecision('soccer',{tactic:'press'},soccer).tactic,'press');
  assert.equal(validateGameAiInput('soccer',{...soccer,players:[{...soccer.players[0],id:'bot-10'}]}).players[0].id,'bot-10');
  assert.throws(()=>validateGameAiInput('soccer',{...soccer,ball:{x:1.1,y:0}}),hasCode('GAME_AI_INPUT'));
  assert.throws(()=>validateGameAiDecision('soccer',{tactic:'teleport'},soccer),hasCode('GAME_AI_BAD_REPLY'));
  assert.throws(()=>validateGameAiInput('draw-guess',{...guessInput(),strokes:[{color:'url(https://bad.invalid)',width:3,points:[[0,0]]}]}),hasCode('GAME_AI_INPUT'));
  assert.throws(()=>validateGameAiDecision('draw-paint',{strokes:Array.from({length:33},()=>({color:'#000000',width:1,points:[[0,0]]}))},{word:'苹果',width:478,height:356}),hasCode('GAME_AI_BAD_REPLY'));
});
test('real HTTP adapter pins model/non-thinking JSON protocol, suppresses raw errors and forbids redirect forwarding',async()=>{
  let seen;const provider=createCompatibleGameAiProvider({apiKey:'test-credential',fetchImpl:async(url,options)=>{
    seen={url,options};return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'{"x":7,"y":7}'}}]}));
  }});
  assert.deepEqual(await provider('gomoku',boardInput(),{}),{x:7,y:7});
  const body=JSON.parse(seen.options.body);assert.equal(body.model,'deepseek-v4-pro');assert.equal(body.thinking.type,'disabled');assert.deepEqual(body.response_format,{type:'json_object'});
  assert.equal(seen.url,'https://ai.kuocai.net/v1/chat/completions');assert.equal(seen.options.redirect,'error');assert.equal(body.messages.length,2);
  const bad=createCompatibleGameAiProvider({apiKey:'test-credential',fetchImpl:async()=>{throw Error('test-credential raw response');}});
  await assert.rejects(bad('gomoku',boardInput(),{}),e=>e.code==='GAME_AI_UNAVAILABLE'&&!e.message.includes('test-credential'));
});
test('length-truncated, oversized, malformed and illegal provider answers fail closed',async()=>{
  for(const response of [
    new Response(JSON.stringify({choices:[{finish_reason:'length',message:{content:'{"x":7,"y":7}'}}]})),
    new Response('x'.repeat(262145)),
    new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'not JSON'}}]})),
    new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'{"x":2,"y":3}'}}]}))
  ]){
    const service=createGameAiService({apiKey:'test-credential',fetchImpl:async()=>response});
    await assert.rejects(service.decide('1234567','gomoku',boardInput()),hasCode('GAME_AI_BAD_REPLY'));service.close();
  }
});
test('timeout returns promptly but a non-cooperative provider retains its concurrency slot until actually settled',async()=>{
  let resolveLate;const service=createGameAiService({timeoutMs:12,concurrency:1,provider:()=>new Promise(resolve=>{resolveLate=resolve;})});
  await assert.rejects(service.decide('1234567','gomoku',boardInput()),hasCode('GAME_AI_TIMEOUT'));
  await assert.rejects(service.decide('7654321','gomoku',boardInput()),hasCode('GAME_AI_BUSY'));
  resolveLate({x:7,y:7});await new Promise(resolve=>setImmediate(resolve));
  service.close();
  await assert.rejects(service.decide('7654321','gomoku',boardInput()),hasCode('GAME_AI_UNAVAILABLE'));
});
test('per-account paid budget and one in-flight call cannot be bypassed by changing game kind',async()=>{
  let release,clock=0;const service=createGameAiService({now:()=>clock,maxPerMinute:1,provider:()=>new Promise(resolve=>{release=resolve;})});
  const pending=service.decide('1234567','gomoku',boardInput());
  await assert.rejects(service.decide('1234567','draw-guess',guessInput()),hasCode('GAME_AI_BUSY'));
  release({x:7,y:7});await pending;
  await assert.rejects(service.decide('1234567','gomoku',boardInput()),hasCode('GAME_AI_RATE'));
  clock=60001;service.close();
});
test('external cancellation aborts a request without accepting a late decision',async()=>{
  const controller=new AbortController();let resolveLate;
  const service=createGameAiService({provider:()=>new Promise(resolve=>{resolveLate=resolve;})});
  const pending=service.decide('1234567','gomoku',boardInput(),{signal:controller.signal});controller.abort();
  await assert.rejects(pending,hasCode('GAME_AI_CANCELLED'));resolveLate({x:7,y:7});service.close();
});
