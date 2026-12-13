import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';

const read=path=>fs.readFileSync(new URL(path,import.meta.url),'utf8');
const source=read('../public/legacy/local-game.js'),travelSource=read('../public/legacy/local-travel.js'),routesSource=read('../public/legacy/local-travel-routes.js');
const sceneSource=read('../public/legacy/local-scenes.js'),quaySource=read('../public/legacy/local-quay.js');
const gameFixture=read('./game-profile.test.mjs'),setupStart=gameFixture.indexOf('function setup('),setupEnd=gameFixture.indexOf('\nfunction position(e)',setupStart);
assert.ok(setupStart>=0&&setupEnd>setupStart,'reuse the full game fixture without running its unrelated tests');
const npcFixture=read('./episode2-generic-npc-dialogue.test.mjs'),domStart=npcFixture.indexOf('function installDOM(ctx)'),domEnd=npcFixture.indexOf('\nfunction environment(',domStart);
assert.ok(domStart>=0&&domEnd>domStart,'reuse the existing bubbling DOM/event adapter');
const descendants=element=>(element.children||[]).flatMap(child=>[child,...descendants(child)]);
const installDOM=vm.runInNewContext(npcFixture.slice(domStart,domEnd)+'\ninstallDOM;',{descendants});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function environment(options={}){
  let dom;
  const adapter={runInNewContext(code,ctx,vmOptions){
    if(code===source){
      dom=installDOM(ctx);ctx.document.querySelector('#mapPic');
      vm.runInNewContext(sceneSource,ctx,{filename:'local-scenes.js'});
      vm.runInNewContext(quaySource,ctx,{filename:'local-quay.js'});
    }
    return vm.runInNewContext(code,ctx,vmOptions);
  }};
  const setup=vm.runInNewContext(gameFixture.slice(setupStart,setupEnd)+'\nsetup;',{vm:adapter,source,travelSource,routesSource,flush});
  const e=setup({scene:'matou',...options});e.dom=dom;
  e.emit=(type,detail)=>e.ctx.dispatchEvent(new e.ctx.CustomEvent(type,{detail}));
  e.wear=hat=>e.adopt({...e.ctx.BoxGame.profile,revision:e.ctx.BoxGame.profile.revision+1,outfit:{hat}});
  return e;
}
function clickShip(e){const ship=e.get('dada');assert.ok(ship?.isConnected);e.dom.dispatch(ship.children[0],'click');}

test('the real quay scene inserts the NW ship image and ship/image clicks enforce the currently equipped ring',()=>{
  for(const hat of ['default','shark','space','no7']){
    const e=environment({hat}),ship=e.get('dada'),before=JSON.stringify(e.ctx.BoxGame.profile);
    assert.equal(ship.children.length,1);assert.equal(ship.children[0].src,'/legacy/map/dd.png');assert.equal(ship.children[0].draggable,false);
    assert.equal(ship.getAttribute('role'),'button');assert.equal(ship.tabIndex,0);
    e.adopt({...e.ctx.BoxGame.profile,hat:'swim',inventory:{...e.ctx.BoxGame.profile.inventory,caps:[['swim','owned'],['10040','owned']]}});
    clickShip(e);assert.equal(e.ctx.BoxScenes.current,'matou');assert.equal(e.ctx.BoxQuay.active,false);
    assert.match(e.dialogs.at(-1).text,/戴上救生圈才能乘坐哒哒号/);assert.equal(e.requests.length,0);assert.equal(e.trips.length,0);
    assert.equal(JSON.parse(before).outfit.hat,e.ctx.BoxGame.profile.outfit.hat,'the gate never equips a ring locally');
    e.tick(121000);assert.equal(e.ctx.BoxScenes.current,'matou');
  }
});

test('both equipped ring IDs board through the shipped hotspot handler and arrive after exactly two minutes',()=>{
  for(const hat of ['swim','10040']){
    const e=environment({hat}),before=JSON.stringify(e.ctx.BoxGame.profile);
    clickShip(e);assert.equal(e.ctx.BoxScenes.current,'dada');assert.equal(e.ctx.BoxGame.currentScene,'dada');
    assert.equal(e.ctx.BoxQuay.remainingMs,120000);assert.equal(e.get('dadaMin').textContent,'2');assert.equal(e.get('dada'),null);
    e.tick(59999);assert.equal(e.get('dadaMin').textContent,'2');e.tick(1);assert.equal(e.get('dadaMin').textContent,'1');
    e.tick(59999);assert.equal(e.ctx.BoxScenes.current,'dada');assert.equal(e.ctx.BoxQuay.active,true);
    e.tick(1);assert.equal(e.ctx.BoxScenes.current,'beach');assert.equal(e.ctx.BoxGame.currentScene,'beach');assert.equal(e.ctx.BoxQuay.active,false);
    assert.equal(e.timers.size,0);assert.equal(e.requests.length,0);assert.equal(e.trips.length,0);assert.equal(JSON.stringify(e.ctx.BoxGame.profile),before);
    e.tick(120000);assert.equal(e.ctx.BoxScenes.current,'beach','arrival must run only once');
  }
});

test('ship keyboard activation works and the existing map guard cannot bypass the voyage',()=>{
  const e=environment({hat:'swim'});const event=e.dom.key(e.get('dada'),'Enter');assert.equal(event.defaultPrevented,true);
  assert.equal(e.ctx.BoxScenes.current,'dada');e.node('#openMap').onclick();assert.match(e.dialogs.at(-1).text,/船上危险/);
  e.node('#mapSelect').onchange({target:{value:'4'}});assert.equal(e.ctx.BoxScenes.current,'dada');assert.equal(e.ctx.BoxQuay.remainingMs,120000);
  e.tick(120000);assert.equal(e.ctx.BoxScenes.current,'beach');
});

test('leaving or replacing the voyage invalidates queued callbacks; another voyage receives its full two minutes',()=>{
  const e=environment({hat:'swim'});clickShip(e);const stale=[...e.timers.values()][0].fn;
  e.tick(30000);e.ctx.BoxScenes.load('4');assert.equal(e.ctx.BoxQuay.active,false);stale();e.tick(200000);assert.equal(e.ctx.BoxScenes.current,'4');
  e.ctx.BoxScenes.load('matou');clickShip(e);assert.equal(e.ctx.BoxQuay.remainingMs,120000);stale();assert.equal(e.ctx.BoxQuay.remainingMs,120000);
  e.tick(119999);assert.equal(e.ctx.BoxScenes.current,'dada');e.tick(1);assert.equal(e.ctx.BoxScenes.current,'beach');assert.equal(e.timers.size,0);
});

test('scene restoration starts one original-length voyage and reloading the ship disposes its previous timer',()=>{
  const e=environment({scene:'dada',hat:'default'});assert.equal(e.ctx.BoxQuay.remainingMs,120000);
  e.tick(30000);const stale=[...e.timers.values()][0].fn;e.ctx.BoxScenes.load('dada');assert.equal(e.ctx.BoxQuay.remainingMs,120000);assert.equal(e.timers.size,1);
  stale();assert.equal(e.timers.size,1);e.tick(119999);assert.equal(e.ctx.BoxScenes.current,'dada');e.tick(1);assert.equal(e.ctx.BoxScenes.current,'beach');
});

test('account, station, logout and pagehide cancel a voyage without a delayed beach jump',()=>{
  for(const leave of [e=>e.adopt({...e.ctx.BoxGame.profile,account:'another'}),e=>e.adopt({...e.ctx.BoxGame.profile,server:4}),e=>e.emit('box:logout'),e=>e.emit('pagehide')]){
    const e=environment({hat:'swim'});clickShip(e);const stale=[...e.timers.values()][0].fn;leave(e);assert.equal(e.ctx.BoxQuay.active,false);assert.equal(e.timers.size,0);
    stale();e.tick(180000);assert.equal(e.ctx.BoxScenes.current,'dada');assert.equal(e.ctx.BoxQuay.active,false);
  }
  const e=environment({hat:'swim'});clickShip(e);e.wear('default');e.tick(120000);assert.equal(e.ctx.BoxScenes.current,'beach','source checks the ring at boarding, not throughout the voyage');
});

test('the boat handler rejects other scenes, unavailable accounts, page departure and another active journey',()=>{
  for(const block of [e=>e.ctx.BoxScenes.load('4'),e=>e.adopt({...e.ctx.BoxGame.profile,account:''}),e=>e.emit('pagehide'),e=>Object.defineProperty(e.ctx.BoxTravel,'active',{get:()=>true})]){
    const e=environment({hat:'swim'});block(e);const room=e.ctx.BoxScenes.current;
    assert.equal(e.ctx.BoxQuay.board(),false);assert.equal(e.ctx.BoxScenes.current,room);assert.equal(e.ctx.BoxQuay.active,false);assert.equal(e.requests.length,0);
  }
});

test('native ship and independently anchored quay targets stay visible without borrowing image flow',()=>{
  const bytes=fs.readFileSync(new URL('../public/legacy/map/dd.png',import.meta.url));
  assert.equal(bytes.readUInt32BE(16),490);assert.equal(bytes.readUInt32BE(20),343);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),'6a356a823fbb7de776681dc83dd27242e5507faa0bdbca1a32b08b817dbe46ce','unmodified recovered NW dd.png');
  const css=read('../public/legacy/css/scene.css');
  for(const id of ['dada','quayO','skinPanel','getSharkCap','getSwimCap']){
    const rule=css.match(new RegExp('#'+id+'\\s*\\{([^}]+)\\}'))?.[1];assert.ok(rule);
    assert.match(rule,/position\s*:\s*absolute/);
    const n=key=>Number(rule.match(new RegExp(key+'\\s*:\\s*([\\d.]+)px'))?.[1]);
    const left=n('left'),top=n('top'),width=n('width'),height=n('height');
    assert.ok(left>=0&&top>=0&&width>0&&height>0);assert.ok(left<1024&&top<630,'visible clickable area for '+id);
    if(id!=='dada')assert.ok(left+width<=1024&&top+height<=630,'whole hotspot lies in scene for '+id);
  }
  assert.match(css,/#mapContainer #dada img\s*\{[^}]*margin:0/,'global scene img margin must not move the ship or following targets');
});
