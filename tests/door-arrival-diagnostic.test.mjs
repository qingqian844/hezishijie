// Independent diagnostic: production sources are evaluated without changing
// the shared game, scene, online or theater modules.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const gameSource = read('../public/legacy/local-game.js');
const sceneSource = read('../public/legacy/local-scenes.js');
const navigationSource = read('../public/legacy/local-navigation.js');
const onlineSource = read('../public/legacy/local-online.js');
const theaterSource = read('../public/legacy/local-theater.js');
const profileFixture = read('./game-profile.test.mjs');
const fixtureStart = profileFixture.indexOf('function setup(');
const fixtureEnd = profileFixture.indexOf('\nfunction position(e)', fixtureStart);
assert.ok(fixtureStart >= 0 && fixtureEnd > fixtureStart, 'Existing controlled-clock fixture must be available');
const fixture = profileFixture.slice(fixtureStart, fixtureEnd);
const flush = () => new Promise(resolve => setImmediate(resolve));

function environment({ source = gameSource } = {}) {
  const setup = vm.runInNewContext(fixture + '\nsetup;', {
    vm, source, flush,
    routesSource: read('../public/legacy/local-travel-routes.js'),
    travelSource: read('../public/legacy/local-travel.js')
  });
  const e = setup();
  const prototype = Object.getPrototypeOf(e.node('#mapContainer'));
  const descendants = el => el.children.flatMap(child => [child, ...descendants(child)]);
  const match = (el, selector) => selector.startsWith('#') ? el.id === selector.slice(1) : selector.startsWith('.') && el.classList.contains(selector.slice(1));
  prototype.addEventListener = function(name, fn) {
    this.events ??= new Map();
    const rows = this.events.get(name) || [];
    rows.push(fn); this.events.set(name, rows);
  };
  prototype.querySelectorAll = function(selector) {
    return descendants(this).filter(el => selector.split(',').some(s => match(el, s.trim())));
  };
  prototype.querySelector = function(selector) {
    return this.querySelectorAll(selector)[0] || null;
  };
  prototype.click = function(event = {}) {
    for (const fn of this.events?.get('click') || []) fn({ clientX: 382, pageY: 343, stopPropagation() {}, ...event });
  };
  // Load the real scene creation and real navigation after adding DOM events.
  e.node('#mapPic');
  vm.runInNewContext(sceneSource, e.ctx);
  vm.runInNewContext(navigationSource, e.ctx);
  e.ctx.BoxScenes.load('home');
  const openings = [];
  e.ctx.BoxTheater = { close() {}, handleHotspot(id) { openings.push(id); return true; } };
  e.openings = openings;
  e.position = () => [e.node('#move').style.left, e.node('#move').style.top];
  e.door = () => e.get('theatre');
  e.clickDoor = () => e.door().click();
  e.replaceDoor = () => {
    const old = e.door(), replacement = e.ctx.document.createElement('div');
    replacement.id = old.id; replacement.className = old.className;
    replacement.dataset.sceneHotspot = 'true';
    old.remove(); e.node('#mapContainer').append(replacement);
    return replacement;
  };
  return e;
}

function connectOnline(e) {
  const sockets = [];
  class Socket {
    static OPEN = 1;
    static CLOSED = 3;
    constructor() { this.readyState = 1; this.sent = []; sockets.push(this); }
    send(text) { this.sent.push(JSON.parse(text)); }
    receive(packet) { this.onmessage?.({ data: JSON.stringify(packet) }); }
    close() { this.readyState = 3; }
  }
  e.ctx.document.removeEventListener = () => {};
  e.ctx.WebSocket = Socket;
  e.ctx.location.protocol = 'http:'; e.ctx.location.host = 'local.test';
  e.ctx.parent = e.ctx;
  vm.runInNewContext(onlineSource, e.ctx);
  e.ctx.BoxOnline.start({ profile: e.ctx.BoxGame.profile });
  const socket = sockets[0];
  socket.receive({ type: 'ready', account: '1001' });
  socket.receive({ type: 'presence', self: { account: '1001', scene: 'home', server: 3, owner: '1001', x: 512, y: 400, direction: 5 }, players: [] });
  assert.equal(e.ctx.BoxOnline.ready, true);
  return socket;
}

test('home theatre opens after normal arrival and zero-distance repeat click', () => {
  const e = environment();
  assert.equal(e.ctx.BoxGame.currentScene, 'home');
  assert.equal(e.door().isConnected, true);
  e.clickDoor(); e.tick(5000);
  assert.deepEqual(e.position(), ['357px', '278px']);
  assert.deepEqual(e.openings, ['theatre']);
  e.clickDoor(); e.tick(1);
  assert.deepEqual(e.openings, ['theatre', 'theatre']);
});

test('same-account profile adoption neither replaces the theatre node nor cancels its arrival', () => {
  const e = environment(), door = e.door();
  e.clickDoor(); e.tick(400);
  e.adopt({ ...e.ctx.BoxGame.profile, revision: 2, coins: 110, name: 'Renamed' });
  assert.equal(e.door(), door);
  assert.equal(door.isConnected, true);
  e.tick(5000);
  assert.deepEqual(e.openings, ['theatre']);
});

test('manual same-scene node replacement reproduces a failed connected-node guard', () => {
  const e = environment(), old = e.door();
  e.clickDoor(); e.tick(400); e.replaceDoor(); e.tick(5000);
  assert.equal(old.isConnected, false);
  assert.equal(e.door().isConnected, true);
  assert.deepEqual(e.position(), ['357px', '278px']);
  assert.deepEqual(e.openings, []);
});

test('real same-scene reload cancels the old trip and resets the avatar instead of leaving it at the door', () => {
  const e = environment(), old = e.door();
  e.clickDoor(); e.tick(400); e.ctx.BoxScenes.load('home'); e.tick(5000);
  assert.equal(old.isConnected, false);
  assert.notEqual(e.door(), old);
  assert.deepEqual(e.position(), ['512px', '400px']);
  assert.deepEqual(e.openings, []);
});

test('instant authoritative position correction cancels the arrival even when corrected to the door coordinate', () => {
  const e = environment();
  e.clickDoor(); e.tick(400); e.ctx.BoxGame.moveTo(357, 278, true); e.tick(5000);
  assert.deepEqual(e.position(), ['357px', '278px']);
  assert.equal(e.node('#move').style.transitionDuration, '0s');
  assert.equal(e.door().isConnected, true);
  assert.deepEqual(e.openings, []);
  e.clickDoor(); e.tick(1);
  assert.deepEqual(e.openings, ['theatre'], 'A fresh click still opens unless interrupted again');
});

test('explicit stop cancels the trip and prevents a stale callback from opening theatre', () => {
  const e = environment();
  e.clickDoor(); e.tick(400); e.ctx.BoxGame.stop(); e.tick(5000);
  assert.deepEqual(e.openings, []);
  e.clickDoor(); e.tick(5000);
  assert.deepEqual(e.openings, ['theatre']);
});

test('production online movement error cancels an arrival, while a later clean repeat succeeds', () => {
  const e = environment(), socket = connectOnline(e);
  e.clickDoor(); e.tick(400);
  socket.receive({ type: 'error', code: 'movement', position: { x: 357, y: 278, direction: 5 } });
  e.tick(5000);
  assert.deepEqual(e.position(), ['357px', '278px']);
  assert.deepEqual(e.openings, []);
  e.clickDoor(); e.tick(1);
  assert.deepEqual(e.openings, ['theatre']);
  e.ctx.BoxOnline.close();
});

test('repeated authoritative corrections can reproduce failure of a zero-distance repeat', () => {
  const e = environment(), socket = connectOnline(e);
  for (let i = 0; i < 2; i++) {
    e.clickDoor();
    socket.receive({ type: 'error', code: 'movement', position: { x: 357, y: 278, direction: 5 } });
    e.tick(5000);
  }
  assert.deepEqual(e.position(), ['357px', '278px']);
  assert.equal(e.node('#move').style.transitionDuration, '0s');
  assert.deepEqual(e.openings, []);
  e.ctx.BoxOnline.close();
});

test('production theatre mounts the loading dialog synchronously when the arrival guard passes', () => {
  const e = environment();
  vm.runInNewContext(theaterSource, e.ctx);
  e.clickDoor(); e.tick(5000);
  assert.equal(e.ctx.BoxTheater.visible, true);
  assert.equal(e.get('theaterLayer')?.isConnected, true);
  assert.equal(e.get('theaterLayer').querySelector('.theater-screen').getAttribute('aria-label'), '百盒汇小剧场');
  assert.equal(e.requests.at(-1).path, '/api/theater/catalog');
});

test('stable-id proposed guard survives same-scene node replacement but preserves cancellation', () => {
  const before = 'if(scene!==origin||!door.isConnected||!permit())return;';
  const after = "const currentDoor=document.getElementById(door.id);if(scene!==origin||!currentDoor?.isConnected||currentDoor.dataset.sceneHotspot!=='true'||!permit())return;";
  assert.ok(gameSource.includes(before), 'Proposal must match the inspected source');
  const e = environment({ source: gameSource.replace(before, after) });
  e.clickDoor(); e.tick(400); e.replaceDoor(); e.tick(5000);
  assert.deepEqual(e.openings, ['theatre']);
  const other = environment({ source: gameSource.replace(before, after) });
  other.clickDoor(); other.ctx.BoxScenes.load('coffee2'); other.tick(5000);
  assert.deepEqual(other.openings, []);
});

test('online account-profile does not itself call selfPosition; presence and movement error do', () => {
  // Preserve a precise call-chain assertion alongside the production motion
  // behavior above; this is not evidence of which packet reached Root's tab.
  const profileBranch = onlineSource.slice(onlineSource.indexOf("if(packet.type==='account-profile')"), onlineSource.indexOf("if(['social-changed'"));
  assert.doesNotMatch(profileBranch, /selfPosition|moveTo/);
  assert.match(onlineSource, /if\(packet\.type==='presence'\)[\s\S]*?selfPosition\(packet\.self(?:,\s*packet\.serverTime)?\)/);
  assert.match(onlineSource, /packet\.code==='movement'&&packet\.position\)selfPosition\(packet\.position\)/);
});


test('exit hit areas remain above the highest avatar depth at an already occupied doorway',()=>{
  const e=environment();
  assert.equal(e.door().style.zIndex,'190');
  assert.ok(Number(e.door().style.zIndex)>179);
  assert.equal(e.get('farm').style.zIndex,'190');
  assert.equal(e.get('lastScene').style.zIndex,'190');
  e.clickDoor();e.tick(3000);assert.deepEqual(e.openings,['theatre']);
});

test('dragon mouth return reaches the island exit without opening the placeholder dialogue',()=>{
  const e=environment(),hotspots=[];
  e.ctx.BoxTheater.handleHotspot=()=>false;
  e.ctx.onSceneHotspot=(...args)=>hotspots.push(args);
  e.ctx.BoxScenes.load('mouth');
  const door=e.get('dragonMouthO');
  assert.equal(door.dataset.label,'恐龙岛');
  assert.equal(door.style.zIndex,'190');
  door.click({clientX:760,pageY:355});
  assert.equal(e.ctx.BoxGame.currentScene,'mouth');
  e.tick(100);
  assert.equal(e.ctx.BoxGame.currentScene,'mouth','Physical exits still wait for arrival');
  e.tick(5000);
  assert.equal(e.ctx.BoxGame.currentScene,'dinosaur');
  assert.equal(e.ctx.BoxScenes.name,'恐龙岛');
  assert.deepEqual(hotspots,[]);
});

test('a new walk cancels the dragon mouth return instead of jumping to the island later',()=>{
  const e=environment();
  e.ctx.BoxTheater.handleHotspot=()=>false;
  e.ctx.BoxScenes.load('mouth');
  e.get('dragonMouthO').click({clientX:760,pageY:355});
  e.tick(100);
  e.ctx.BoxGame.moveTo(500,400);
  e.tick(5000);
  assert.equal(e.ctx.BoxGame.currentScene,'mouth');
});

test('six yard landmarks use walk targets rather than roof clicks; all hit centres clear the bottom toolbar',()=>{
  const e=environment(),map=e.node('#mapContainer'),trips=[];
  e.ctx.onSceneExit=(target,pos,door)=>trips.push([door.id,pos.clientX,pos.pageY,target]);
  const places=[
    ['farm',148,475,'farm'],['theatre',382,343,'story1act1'],['cellRoom',586,367,'mushroom1'],
    ['garage',620,504,'garage'],['lastScene',323,540],['spiritRoom',785,515,'spiritRoom']
  ];
  const drawings=map.querySelectorAll('.yard-building');
  assert.equal(drawings.length,5); // The milk carton is part of the original background.
  for(const el of drawings)assert.match(el.style.backgroundImage,/^url\("\/legacy\/life\/yard\/[a-z]+\.svg"\)$/);
  for(const place of places){
    const el=e.get(place[0]);
    assert.equal(el.tabIndex,0);assert.equal(el.style.zIndex,'190');
    assert.ok(parseInt(el.style.height)/2+parseInt(el.style.top)<560);
    el.click({clientX:30,pageY:125});
    assert.deepEqual(trips.at(-1).slice(0,place.length),place);
    for(const key of el.events.get('keydown')){
      const ev={key:'Enter',preventDefault(){},stopPropagation(){}};
      key({...ev,repeat:true});key({...ev,isComposing:true});key({...ev,key:'Escape'});key(ev);
    }
    assert.deepEqual(trips.at(-1).slice(0,place.length),place);
  }
  assert.equal(trips.length,12);
  const stale=e.get('garage');
  assert.equal(stale.style.height,'54px');
  e.ctx.BoxScenes.load('coffee2');
  assert.equal(map.querySelectorAll('.yard-building').length,0);
  stale.click();
  assert.equal(trips.length,12);
  e.ctx.BoxScenes.load('home');
  assert.equal(map.querySelectorAll('.yard-building').length,5);
  e.get('lastScene').click();
  assert.equal(trips.at(-1)[3],'coffee2');
});

test('旧院子进格子屋再换房主，不把另一个人的格子屋送回旧院子',()=>{
  const e=environment(),trips=[];let owner='10001';
  e.ctx.BoxSocial={close(){},ownerForScene:()=>owner};
  e.ctx.onSceneExit=target=>trips.push(target);
  const enter=id=>e.ctx.BoxScenes.load(id);
  enter('homeEarly');enter('mushroom1');e.get('cellRoomO').click();
  owner='10002';enter('garden1');enter('mushroom1');e.get('cellRoomO').click();
  assert.deepEqual(trips,['homeEarly','home']);
  enter('homeEarly');enter('home');enter('mushroom1');e.get('cellRoomO').click();
  assert.equal(trips.at(-1),'home');
});
