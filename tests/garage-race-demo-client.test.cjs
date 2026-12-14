const test=require('node:test'),assert=require('node:assert/strict');
const {setup,settle}=require('./helpers/garage-client-harness.cjs');
const snapshot=e=>JSON.stringify({profile:e.profile,garage:e.api.state,saved:e.saved});
function goToTrack(e){
 assert.equal(e.api.openRaceTutorial(),true);assert.equal(e.api.raceDemo.phase,'intro');
 e.button('开始教学').click();assert.equal(e.api.raceDemo.phase,'rules');
 e.button('继续').click();assert.equal(e.api.raceDemo.phase,'car');
 e.get('.garage-demo-select-car').click();assert.equal(e.api.raceDemo.phase,'challenge');
 e.get('.garage-demo-challenge-button').click();assert.equal(e.api.raceDemo.phase,'countdown');
}
function finishDemo(e){
 e.advance(1800);assert.equal(e.api.raceDemo.phase,'running');
 e.advance(1800);assert.equal(e.api.raceDemo.phase,'bubble');
 e.get('.garage-demo-bubble').click();assert.equal(e.api.raceDemo.phase,'finishing');
 e.advance(2400);assert.equal(e.api.raceDemo.phase,'result');
 e.button('知道了').click();assert.equal(e.api.raceDemo.phase,'garageReturn');e.advance(650);assert.equal(e.api.raceDemo.phase,'energy');
 e.button('继续').click();assert.equal(e.api.raceDemo.phase,'ending');
 e.button('返回攻略').click();assert.equal(e.api.mode,'guide');
}

test('complete recorded car/challenge/countdown/bubble/result/return sequence has five cars and zero asset transactions',async()=>{
 const e=await setup();e.api.openGuide();await settle();const before=snapshot(e),requests=e.requests.length;
 goToTrack(e);const cars=[...e.get('.garage-demo-track').querySelectorAll('img')];assert.equal(cars.length,5);assert.deepEqual(cars.map(c=>c.style.transform.endsWith('scaleX(-1)')),[false,false,true,false,false]);assert.equal(cars.filter(c=>c.className.includes('garage-demo-player')).length,1);assert.equal(cars.filter(c=>c.src.endsWith('rival-car-v1.png')).length,4);assert.equal(e.get('.garage-demo-countdown').textContent,'2');
 e.advance(1800);assert.equal(e.api.raceDemo.phase,'running');assert.equal(e.intervals.size,1);e.advance(1800);assert.equal(e.api.raceDemo.phase,'bubble');assert.equal(e.intervals.size,0);assert.equal(e.get('.garage-demo-progress-car').style.transform,'translateX(258px)');assert.match(e.get('.garage-demo-player').style.transform,/^translate\(\d.+\) scaleX\(-1\)$/);
 const bubble=e.get('.garage-demo-bubble');bubble.click();bubble.click();assert.equal(e.api.raceDemo.phase,'finishing');assert.equal(e.intervals.size,1);
 e.advance(2399);assert.equal(e.api.raceDemo.phase,'finishing');e.advance(1);assert.equal(e.api.raceDemo.phase,'result');assert.equal(e.intervals.size,0);assert.equal(e.get('.garage-demo-progress-car').style.transform,'translateX(679px)');assert.match(e.get('.garage-demo-result').textContent,/第 1 名/);assert.match(e.get('.garage-demo-result').textContent,/示例能量　1000/);
 e.button('知道了').click();assert.equal(e.api.raceDemo.phase,'garageReturn');assert.equal(e.get('.garage-growth-dialogue'),null);assert.ok(e.get('.garage-demo-garage-car'));e.advance(650);assert.equal(e.api.raceDemo.phase,'energy');e.button('继续').click();e.button('返回攻略').click();assert.equal(e.api.mode,'guide');assert.match(e.get('.garage-growth-guide-grid').textContent,/小车比赛已完成/);
 assert.equal(e.api.raceDemo,null);assert.equal(e.requests.length,requests);assert.equal(e.requests.filter(r=>r.options.method==='POST').length,0);assert.equal(snapshot(e),before);assert.equal(e.api.state.tutorial.raced,false);
});

test('teaching starts from both reachable controls without needing a real owned car or energy',async()=>{
 const e=await setup();e.api.openGuide();await settle();const card=[...e.get('.garage-growth-guide-grid').querySelectorAll('button')].find(c=>c.textContent.startsWith('小车比赛'));card.click();assert.equal(e.api.mode,'raceDemo');e.button('跳过').click();assert.equal(e.api.mode,'guide');
 e.api.openRaceGuide();await settle();assert.equal(e.api.state.cars.length,0);assert.equal(e.button('教学比赛').disabled,false);assert.equal(e.button('单人比赛').disabled,true);const before=snapshot(e),count=e.requests.length;e.button('教学比赛').click();assert.equal(e.api.mode,'raceDemo');e.button('跳过').click();assert.equal(snapshot(e),before);assert.equal(e.requests.length,count);
});

test('skipping every visible phase clears choreography without marking the lesson complete',async()=>{
 for(const phase of ['intro','rules','car','challenge','countdown','running','bubble','finishing','result','garageReturn','energy','ending']){
  const e=await setup();e.api.openGuide();await settle();const before=snapshot(e),requests=e.requests.length;e.api.openRaceTutorial();
  if(phase!=='intro')e.button('开始教学').click();if(!['intro','rules'].includes(phase))e.button('继续').click();if(!['intro','rules','car'].includes(phase))e.get('.garage-demo-select-car').click();if(!['intro','rules','car','challenge'].includes(phase))e.get('.garage-demo-challenge-button').click();
  if(['running','bubble','finishing','result','garageReturn','energy','ending'].includes(phase))e.advance(1800);if(['bubble','finishing','result','garageReturn','energy','ending'].includes(phase))e.advance(1800);if(['finishing','result','garageReturn','energy','ending'].includes(phase))e.get('.garage-demo-bubble').click();if(['result','garageReturn','energy','ending'].includes(phase))e.advance(2400);if(['garageReturn','energy','ending'].includes(phase))e.button('知道了').click();if(['energy','ending'].includes(phase))e.advance(650);if(phase==='ending')e.button('继续').click();
  assert.equal(e.api.raceDemo.phase,phase);const oldTicks=[...e.intervals.values()];e.button('跳过').click();oldTicks.forEach(fn=>fn());assert.equal(e.api.mode,'guide');assert.equal(e.api.raceDemo,null);assert.equal(e.intervals.size,0);assert.equal(e.requests.length,requests);assert.equal(snapshot(e),before);assert.match(e.get('.garage-growth-guide-grid').textContent,/小车比赛开始了解/);
 }
});

test('close, Escape, either scene event and pagehide clean timers and cannot reopen from queued ticks',async()=>{
 for(const cause of ['close','Escape','scene','scene-event','scene-changed-event','pagehide']){
  const e=await setup({claimed:true});e.api.openGuide();await settle();const before=snapshot(e),requests=e.requests.length;goToTrack(e);const oldTicks=[...e.intervals.values()];
  if(cause==='close')e.button('关闭').click();else if(cause==='Escape')e.get('.garage-growth-layer').onkeydown({key:'Escape',preventDefault(){},stopPropagation(){}});else if(cause==='scene')e.api.sceneChanged();else e.events[cause==='scene-event'?'box:scenechange':cause==='scene-changed-event'?'box:scenechanged':'pagehide']();
  oldTicks.forEach(fn=>fn());e.advance(30000);assert.equal(e.api.visible,false);assert.equal(e.api.raceDemo,null);assert.equal(e.intervals.size,0);assert.equal(e.requests.length,requests);assert.equal(snapshot(e),before);
 }
});

test('account switching cancels a demo and its completion is not imported by a new account',async()=>{
 const e=await setup();e.api.openGuide();await settle();goToTrack(e);finishDemo(e);assert.match(e.get('.garage-growth-guide-grid').textContent,/小车比赛已完成/);goToTrack(e);const oldTicks=[...e.intervals.values()],requests=e.requests.length;
 e.adopt({account:'1000002',revision:0,coins:123,inventory:{transports:[]},outfit:{hat:'default'}});oldTicks.forEach(fn=>fn());assert.equal(e.api.visible,false);assert.equal(e.api.state,null);assert.equal(e.api.raceDemo,null);assert.equal(e.intervals.size,0);assert.equal(e.profile.coins,123);assert.equal(e.requests.length,requests);assert.equal(e.saved.coins,3000);
 e.api.openRaceTutorial();e.button('跳过').click();assert.match(e.get('.garage-growth-guide-grid').textContent,/小车比赛开始了解/);assert.equal(e.profile.coins,123);
});

test('a profile refresh preserves the current phase and elapsed timeline instead of restarting or granting assets',async()=>{
 const e=await setup({claimed:true});e.api.openGuide();await settle();const before=snapshot(e);goToTrack(e);e.advance(900);e.api.onProfile({...e.profile});assert.equal(e.api.raceDemo.phase,'countdown');assert.equal(e.intervals.size,1);e.advance(900);assert.equal(e.api.raceDemo.phase,'running');assert.equal(snapshot(e),before);e.api.close();
});

test('replay restarts the local lesson and an active real solo race remains intact through the demo',async()=>{
 const e=await setup({claimed:true});e.api.openRaceGuide();await settle();e.button('单人比赛').click();await settle();const before=snapshot(e),requests=e.requests.length,realRaceId=e.api.state.race.raceId,realEnergy=e.api.state.energy;
 goToTrack(e);finishDemo(e);assert.equal(snapshot(e),before);assert.equal(e.api.state.energy,realEnergy);assert.equal(e.api.state.race.raceId,realRaceId);assert.equal(e.api.state.race.status,'active');assert.equal(e.requests.length,requests);goToTrack(e);assert.equal(e.api.raceDemo.phase,'countdown');e.button('跳过').click();assert.equal(snapshot(e),before);
});

test('double start and stale detached controls cannot skip phases or invoke real race actions',async()=>{
 const e=await setup();e.api.openGuide();await settle();const count=e.requests.length;e.api.openRaceTutorial();const oldStart=e.button('开始教学');oldStart.click();oldStart.click();assert.equal(e.api.raceDemo.phase,'rules');e.button('继续').click();const oldCar=e.get('.garage-demo-select-car');oldCar.click();oldCar.click();assert.equal(e.api.raceDemo.phase,'challenge');e.api.close();oldStart.click();oldCar.click();assert.equal(e.api.visible,false);assert.equal(e.requests.length,count);
});
