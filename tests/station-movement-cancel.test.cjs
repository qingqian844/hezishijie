const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const read=relative=>fs.readFileSync(path.join(__dirname,relative),'utf8');
const source=read('../public/legacy/local-game.js');
const profileFixture=read('game-profile.test.mjs');
const start=profileFixture.indexOf('function setup(');
const end=profileFixture.indexOf('\nfunction position(e)',start);
assert.ok(start>=0&&end>start,'existing controlled DOM/clock fixture is available');
// Reuse only the existing DOM/clock setup. It evaluates the complete production
// game, travel and route controllers; movement/cancel code is never extracted,
// copied or replaced by a test implementation.
const setup=vm.runInNewContext(profileFixture.slice(start,end)+'\nsetup;',{
  vm,source,flush:()=>new Promise(resolve=>setImmediate(resolve)),
  routesSource:read('../public/legacy/local-travel-routes.js'),
  travelSource:read('../public/legacy/local-travel.js'),
});
const position=e=>[e.node('#move').style.left,e.node('#move').style.top];
const flags=e=>['moving','walkani'].map(name=>e.node('#move').classList.contains(name));
const freeze=(e,x,y)=>{
  e.node('#move').computedStyle={...e.node('#move').style,left:x+'px',top:y+'px'};
  e.node('#mySpirit').computedStyle={...e.node('#mySpirit').style,left:(x+55)+'px',top:(y+35)+'px'};
};
const unfreeze=e=>{delete e.node('#move').computedStyle;delete e.node('#mySpirit').computedStyle;};

test('cancel the owned station approach at its visible position and suppress even a queued arrival',()=>{
  const e=setup({scene:'1'}),game=e.ctx.BoxGame;let arrivals=0;
  const handle=game.moveTo(800,420,false,{onArrival:()=>arrivals++});
  assert.equal(typeof handle?.cancel,'function');assert.deepEqual(flags(e),[true,true]);
  const queued=[...e.timers.values()].map(timer=>timer.fn);
  freeze(e,640,420);handle.cancel();unfreeze(e);
  assert.deepEqual(position(e),['640px','420px']);
  assert.equal(e.node('#move').style.transitionDuration,'0s');
  assert.equal(e.node('#mySpirit').style.left,'695px');
  assert.equal(e.node('#mySpirit').style.transitionDuration,'0s');
  assert.deepEqual(flags(e),[false,false]);assert.equal(e.timers.size,0);
  queued.forEach(callback=>callback());e.tick(10000);
  assert.equal(arrivals,0);assert.deepEqual(position(e),['640px','420px']);
});

test('cancelling an older approach cannot stop a later user walk or fire its old arrival',()=>{
  const e=setup({scene:'1'}),game=e.ctx.BoxGame;let oldArrivals=0,newArrivals=0;
  const old=game.moveTo(800,420,false,{onArrival:()=>oldArrivals++});
  const queued=[...e.timers.values()].map(timer=>timer.fn);
  freeze(e,650,420);
  const current=game.moveTo(750,420,false,{onArrival:()=>newArrivals++});unfreeze(e);
  const timers=[...e.timers.keys()],transition=e.node('#move').style.transitionDuration;
  old.cancel();old.cancel();queued.forEach(callback=>callback());
  assert.equal(typeof current.cancel,'function');assert.deepEqual([...e.timers.keys()],timers);
  assert.equal(e.node('#move').style.transitionDuration,transition);assert.deepEqual(flags(e),[true,true]);
  e.tick(999);assert.equal(newArrivals,0);e.tick(1);
  assert.equal(oldArrivals,0);assert.equal(newArrivals,1);assert.deepEqual(position(e),['750px','420px']);
});

test('an idempotent cancelled handle also cannot stop a replacement started after cancellation',()=>{
  const e=setup(),game=e.ctx.BoxGame;let arrivals=0;
  const old=game.moveTo(800,420);freeze(e,650,420);old.cancel();old.cancel();unfreeze(e);
  game.moveTo(750,420,false,{onArrival:()=>arrivals++});const timers=[...e.timers.keys()];
  old.cancel();assert.deepEqual([...e.timers.keys()],timers);assert.deepEqual(flags(e),[true,true]);
  e.tick(1000);assert.equal(arrivals,1);assert.deepEqual(position(e),['750px','420px']);
});

test('scoped cancellation during a later path segment suppresses remaining corners and arrival',()=>{
  const e=setup(),game=e.ctx.BoxGame;let arrivals=0;
  e.ctx.BoxNavigation={plan:()=>[{x:675,y:485},{x:725,y:485},{x:775,y:485}]};
  const handle=game.moveTo(750,420,false,{onArrival:()=>arrivals++});
  e.tick(500);const queued=[...e.timers.values()].map(timer=>timer.fn);
  freeze(e,675,420);handle.cancel();unfreeze(e);queued.forEach(callback=>callback());e.tick(10000);
  assert.equal(arrivals,0);assert.deepEqual(position(e),['675px','420px']);
  assert.deepEqual(flags(e),[false,false]);assert.equal(e.timers.size,0);
});

test('zero-distance arrival remains asynchronous and can be cancelled before its callback',()=>{
  const e=setup(),game=e.ctx.BoxGame;let arrivals=0;
  const handle=game.moveTo(600,420,false,{onArrival:()=>arrivals++});
  assert.equal(arrivals,0);const queued=[...e.timers.values()].map(timer=>timer.fn);
  handle.cancel();queued.forEach(callback=>callback());e.tick(1000);
  assert.equal(arrivals,0);assert.deepEqual(position(e),['600px','420px']);assert.deepEqual(flags(e),[false,false]);
});

test('an arrival callback may start another walk and the completed old handle cannot cancel it',()=>{
  const e=setup(),game=e.ctx.BoxGame;let first=0,second=0;
  const old=game.moveTo(700,420,false,{onArrival:()=>{first++;game.moveTo(800,420,false,{onArrival:()=>second++});}});
  e.tick(1000);assert.equal(first,1);assert.deepEqual(flags(e),[true,true]);
  const timers=[...e.timers.keys()];old.cancel();assert.deepEqual([...e.timers.keys()],timers);
  e.tick(1000);assert.equal(second,1);assert.deepEqual(position(e),['800px','420px']);
});

test('instant movement bypasses planning, schedules no arrival and its old handle cannot stop a new walk',()=>{
  const e=setup(),game=e.ctx.BoxGame;let arrivals=0;
  e.ctx.BoxNavigation={plan(){throw Error('instant corrections must not plan a path');}};
  const instant=game.moveTo(720,390,true,{onArrival:()=>arrivals++});
  assert.equal(typeof instant.cancel,'function');assert.deepEqual(position(e),['720px','390px']);
  assert.equal(e.node('#move').style.transitionDuration,'0s');assert.equal(e.timers.size,0);assert.equal(arrivals,0);
  delete e.ctx.BoxNavigation;
  game.moveTo(820,390,false,{onArrival:()=>arrivals++});instant.cancel();assert.deepEqual(flags(e),[true,true]);
  e.tick(1000);assert.equal(arrivals,1);assert.deepEqual(position(e),['820px','390px']);
});

test('an idle no-path request returns no handle, does not move and never invokes arrival',()=>{
  const e=setup(),game=e.ctx.BoxGame;let arrivals=0;
  e.ctx.BoxNavigation={plan:()=>[]};
  const handle=game.moveTo(800,420,false,{onArrival:()=>arrivals++});
  assert.equal(handle,undefined);assert.deepEqual(position(e),['600px','420px']);
  assert.equal(e.timers.size,0);assert.deepEqual(flags(e),[false,false]);e.tick(10000);assert.equal(arrivals,0);
});

test('a no-path request interrupts an old walk and clears its retained spring animation',()=>{
  const e=setup(),game=e.ctx.BoxGame;let arrivals=0;
  const old=game.moveTo(800,420,false,{onArrival:()=>arrivals++});
  const queued=[...e.timers.values()].map(timer=>timer.fn);
  freeze(e,650,420);e.ctx.BoxNavigation={plan:()=>[]};
  const empty=game.moveTo(810,430,false,{onArrival:()=>arrivals++});unfreeze(e);
  assert.equal(empty,undefined);old.cancel();queued.forEach(callback=>callback());e.tick(10000);
  assert.equal(arrivals,0);assert.deepEqual(position(e),['650px','420px']);assert.equal(e.timers.size,0);
  assert.deepEqual(flags(e),[false,false],'no path cannot leave permanent walking animation without a timer');
});
