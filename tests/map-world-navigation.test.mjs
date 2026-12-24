import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const source = read('../public/legacy/local-game.js');
const travelSource = read('../public/legacy/local-travel.js');
const routesSource = read('../public/legacy/local-travel-routes.js');
const css = read('../public/legacy/css/style.css') + read('../public/legacy/local-game.css');
const sceneMatch = read('../public/legacy/local-scenes.js').match(/const SCENES\s*=\s*(\{[^\r\n]+\});/);
assert.ok(sceneMatch, 'fixture consumes actual scene identities');
const scenes = JSON.parse(sceneMatch[1]);
const profileFixture = read('./game-profile.test.mjs');
const setupStart = profileFixture.indexOf('function setup(');
const setupEnd = profileFixture.indexOf('\nfunction position(e)', setupStart);
assert.ok(setupStart >= 0 && setupEnd > setupStart, 'reuse the existing complete game/controller fixture');
const setupSource = profileFixture.slice(setupStart, setupEnd);
const npcFixture = read('./episode2-generic-npc-dialogue.test.mjs');
const domStart = npcFixture.indexOf('function installDOM(ctx)');
const domEnd = npcFixture.indexOf('\nfunction environment(', domStart);
assert.ok(domStart >= 0 && domEnd > domStart, 'reuse the existing DOM/event adapter without running its tests');
const descendants = element => (element.children || []).flatMap(child => [child, ...descendants(child)]);
const installDOM = vm.runInNewContext(npcFixture.slice(domStart, domEnd) + '\ninstallDOM;', { descendants });
const flush = () => new Promise(resolve => setImmediate(resolve));

// The game, travel controller and routes all run unmodified. Only primitive DOM
// layout, image decoding, handbook integration and elapsed time are controlled.
function environment(options = {}) {
  let dom, handbook;
  const layout = { width: 240, height: null };
  const vmAdapter = { runInNewContext(code, ctx, vmOptions) {
    if (code === source) {
      dom = installDOM(ctx);
      ctx.parent = dom.parentWindow;
      ctx.document.activeElement = ctx.document.body;
      Object.assign(ctx.BoxScenes.scenes, scenes);
      const load = ctx.BoxScenes.load;
      ctx.BoxScenes.load = function(id) { this.name = this.scenes[id]?.name || 'Scene ' + id; return load.call(this, id); };
      ctx.BoxHandbook = { init(value) { handbook = value; }, close() {}, open() {} };
      const prototype = Object.getPrototypeOf(ctx.document.body);
      Object.defineProperty(prototype, 'offsetWidth', { configurable: true, get() {
        if (this.id === 'worldMapPreview') return layout.width;
        if (this.classList.contains('worldMapDot')) return this.id === 'Dot1' ? 32 : 25;
        return 50;
      } });
      Object.defineProperty(prototype, 'offsetHeight', { configurable: true, get() {
        return this.id === 'worldMapPreview' ? layout.height ?? Math.min(500, 20 + this.children.length * 32) : 50;
      } });
    }
    return vm.runInNewContext(code, ctx, vmOptions);
  } };
  const setup = vm.runInNewContext(setupSource + '\nsetup;', { vm: vmAdapter, source, travelSource, routesSource, flush });
  const e = setup(options);
  for (let i = 1; i <= 18; i++) {
    const declaration = css.match(new RegExp('#Dot' + i + '\\s*\\{([^}]+)\\}'))?.[1];
    assert.ok(declaration, 'use the original stylesheet geometry for Dot' + i);
    const dot = e.get('Dot' + i);
    for (const property of ['left', 'top']) dot.style[property] = declaration.match(new RegExp(property + ':\\s*([\\d.]+px)'))[1];
  }
  e.dom = dom; e.layout = layout;
  e.open = () => e.node('#openMap').click();
  e.handbookMap = () => handbook.onAction('map');
  e.clickDot = id => e.get(id).click();
  e.hover = id => dom.dispatch(e.get(id), 'pointerenter');
  e.focusDot = id => { const dot = e.get(id); dot.focus(); dom.dispatch(dot, 'focus'); return dot; };
  e.preview = () => e.get('worldMapPreview');
  e.profile = () => e.ctx.BoxGame.profile;
  e.wear = hat => e.adopt({ ...e.profile(), revision: e.profile().revision + 1, outfit: { ...e.profile().outfit, hat } });
  e.parentLogout = () => {
    const logout = e.ctx.document.createElement('button'), child = e.ctx.document.createElement('span');
    logout.id = 'logout'; logout.append(child); e.ctx.parent.document.body.append(logout); dom.parentClick(child);
  };
  return e;
}

function remains(e, scene) {
  assert.equal(e.ctx.BoxGame.currentScene, scene);
  assert.deepEqual([...e.sceneLoads], [scene]);
  assert.equal(e.trips.length, 0);
  assert.equal(e.ctx.BoxTravel.active, false);
  assert.equal(e.get('travelTransition'), null);
  assert.equal(e.images.length, 0);
  assert.equal(e.requests.length, 0, 'denied navigation cannot mutate the authenticated profile');
}

test('entry hats must be worn: owning either spelling, a stale profile.hat or Galaxy 7 cannot impersonate the space helmet', () => {
  for (const [dot, hats, message] of [['Dot2', ['space', '10007'], /太空头盔/], ['Dot10', ['shark', '10033'], /鲨鱼帽/], ['Dot13', ['shark','10033'], /鲨鱼帽/], ['Dot18', ['space','10007'], /太空头盔/]]) {
    const e = environment({ scene: 'coffee2' });
    e.adopt({ ...e.profile(), hat: hats[0], inventory: { ...e.profile().inventory, caps: hats.map(id => [id, 'owned']) } });
    e.clickDot(dot);
    remains(e, 'coffee2');
    assert.match(e.dialogs.at(-1).text, message);
  }
  for (const hat of ['no7', '10020']) {
    const e = environment({ scene: 'coffee2', hat });
    e.clickDot('Dot2'); remains(e, 'coffee2');
    assert.match(e.dialogs.at(-1).text, /太空头盔/);
  }
});

test('both native and numeric equipped aliases enter dream and Mariana immediately from an ordinary scene', () => {
  for (const [dot, target, hats] of [['Dot2', '10', ['space', '10007']], ['Dot10', '8', ['shark', '10033']], ['Dot13','deepSea',['shark','10033']], ['Dot18','blackHole',['space','10007']]]) {
    for (const hat of hats) {
      const e = environment({ scene: 'coffee2', hat });
      e.clickDot(dot);
      assert.deepEqual([...e.sceneLoads], ['coffee2', target]);
      assert.equal(e.ctx.BoxGame.currentScene, target);
      assert.equal(e.trips.length, 0); assert.equal(e.images.length, 0);
      assert.equal(e.dialogs.length, 0); assert.equal(e.requests.length, 0);
    }
  }
});

function pendingMallConfirmation(e) {
  let confirm;
  e.ctx.swal = options => {
    e.dialogs.push(options);
    if (Array.isArray(options.buttons)) return new Promise(resolve => { confirm = resolve; });
    return Promise.resolve(false);
  };
  e.ctx.swal.close = () => {};
  e.clickDot('Dot2');
  assert.deepEqual(Array.from(e.dialogs.at(-1).buttons), ['取消', '去看看']);
  assert.equal(typeof confirm, 'function');
  return confirm;
}

test('dream rejection offers the original mall route, and cancellation or an expired confirmation cannot navigate', async () => {
  const accepted = environment();
  pendingMallConfirmation(accepted)(true); await flush();
  assert.deepEqual([...accepted.sceneLoads], ['coffee2', 'mall']);
  assert.equal(accepted.trips.length, 0, 'a mall visit from the original hint is immediate');
  const cancelled = environment();
  pendingMallConfirmation(cancelled)(false); await flush(); remains(cancelled, 'coffee2');
  const invalidations = [
    ['different scene', e => e.ctx.BoxScenes.load('2')],
    ['scene round trip', e => { e.ctx.BoxScenes.load('2'); e.ctx.BoxScenes.load('coffee2'); }],
    ['account change', e => e.adopt({ ...e.profile(), account: 'other-account' })],
    ['station change', e => e.adopt({ ...e.profile(), server: 4 })],
    ['logout', e => e.ctx.dispatchEvent(new e.ctx.CustomEvent('box:logout'))],
    ['page hidden', e => e.ctx.dispatchEvent(new e.ctx.CustomEvent('pagehide'))],
    ['page restored', e => {
      e.ctx.dispatchEvent(new e.ctx.CustomEvent('pagehide'));
      e.ctx.dispatchEvent(new e.ctx.CustomEvent('pageshow', { persisted: true }));
    }]
  ];
  for (const [reason, invalidate] of invalidations) {
    const e = environment(), confirm = pendingMallConfirmation(e);
    invalidate(e);
    const sceneLoads = [...e.sceneLoads], scene = e.ctx.BoxGame.currentScene;
    confirm(true); await flush();
    assert.deepEqual([...e.sceneLoads], sceneLoads, reason);
    assert.equal(e.ctx.BoxGame.currentScene, scene, reason);
    assert.equal(e.trips.length, 0); assert.equal(e.requests.length, 0);
  }
});

test('without a summoned mount the dinosaur map entry directs the player to the quay boat, even at the quay wearing a source hat', () => {
  for (const scene of ['1', 'matou', 'beach', 'forest']) {
    for (const hat of ['swim', '10040', 'space', 'shark']) {
      const e = environment({ scene, hat });
      e.clickDot('Dot8'); remains(e, scene);
      assert.match(e.dialogs.at(-1).text, /码头.*哒哒号/);
    }
  }
});

test('ship cannot open the map through the menu or handbook, or travel through a stale dot or map selector', () => {
  const e = environment({ scene: 'dada', hat: 'space' });
  for (const action of [e.open, e.handbookMap, () => e.clickDot('Dot2'), () => e.clickDot('Dot1'), ...['10', 'coffee', 'ditch', 'homeEarly', 'beach'].map(target => () => e.startJourney(target))]) {
    const notices = e.dialogs.length;
    action(); remains(e, 'dada');
    assert.equal(e.node('#worldMap').style.display, 'none');
    assert.equal(e.preview(), null);
    assert.equal(e.dialogs.length, notices + 1);
    assert.match(e.dialogs.at(-1).text, /船上危险.*不能使用地图/);
  }
});

test('reselecting the current scene preserves location and does not start transport or preload', () => {
  for (const [scene, dot] of [['1', 'Dot1'], ['10', 'Dot2'], ['8', 'Dot10'], ['dinosaur', 'Dot8'], ['blackHole','Dot18'], ['jurassicForest','Dot17'], ['lightyear','Dot12']]) {
    const e = environment({ scene, hat: 'default' });
    const position = [e.node('#move').style.left, e.node('#move').style.top];
    e.clickDot(dot); remains(e, scene);
    assert.deepEqual([e.node('#move').style.left, e.node('#move').style.top], position);
    assert.match(e.dialogs.at(-1).text, /已经在.*不用转换场景/);
  }
});

test('central departures recheck live equipment at commit and a late hat change cannot enter a protected scene', async () => {
  for (const [dot, target, hat, message] of [['Dot2', '10', '10007', /太空头盔/], ['Dot10', '8', '10033', /鲨鱼帽/], ['Dot13','deepSea','shark',/鲨鱼帽/], ['Dot18','blackHole','space',/太空头盔/]]) {
    const e = environment({ scene: '1', hat });
    const position = [e.node('#move').style.left, e.node('#move').style.top];
    const finishes = [];
    e.ctx.addEventListener('box:travelfinish', event => finishes.push(event.detail));
    e.open(); e.hover(dot); assert.ok(e.preview());
    e.clickDot(dot);
    assert.equal(e.trips.length, 1); assert.equal(e.trips[0].target, target);
    assert.equal(e.node('#worldMap').style.display, 'none'); assert.equal(e.preview(), null);
    await e.loadAssets();
    const duration = e.ctx.BoxTravel.profiles[target].duration;
    e.tick(duration - 1); await flush();
    assert.deepEqual([...e.sceneLoads], ['1']);
    e.wear('default');
    assert.equal(e.ctx.BoxTravel.active, true, 'permission is resolved at the actual commit boundary');
    e.tick(1); await flush();
    assert.deepEqual([...e.sceneLoads], ['1']); assert.equal(e.ctx.BoxGame.currentScene, '1');
    assert.deepEqual([e.node('#move').style.left, e.node('#move').style.top], position);
    assert.equal(e.ctx.BoxTravel.active, false); assert.equal(e.get('travelTransition'), null);
    assert.equal(e.timers.size, 0); assert.equal(finishes.length, 1);
    assert.equal(finishes[0].committed, false); assert.equal(finishes[0].reason, 'commit-failed');
    assert.match(e.dialogs.at(-1).text, message);
    assert.equal(e.requests.length, 0);
  }
});

test('central departures cannot commit or show stale popups after logout, account/station changes or a page lifetime ends', async () => {
  const invalidations = [
    ['logout event', e => e.ctx.dispatchEvent(new e.ctx.CustomEvent('box:logout'))],
    ['parent logout click', e => e.parentLogout()],
    ['station change', e => e.adopt({ ...e.profile(), revision: 2, server: 4 })],
    ['station roundtrip', e => { e.adopt({ ...e.profile(), revision: 2, server: 4 }); e.adopt({ ...e.profile(), revision: 3, server: 3 }); }],
    ['account change', e => e.adopt({ ...e.profile(), revision: 2, account: '2002' })],
    ['account roundtrip', e => { e.adopt({ ...e.profile(), revision: 2, account: '2002' }); e.adopt({ ...e.profile(), revision: 3, account: '1001' }); }],
    ['pagehide', e => e.ctx.dispatchEvent(new e.ctx.CustomEvent('pagehide'))],
    ['page restored', e => { e.ctx.dispatchEvent(new e.ctx.CustomEvent('pagehide')); e.ctx.dispatchEvent(new e.ctx.CustomEvent('pageshow', { persisted: true })); }]
  ];
  for (const [dot, target, hat] of [['Dot2', '10', '10007'], ['Dot10', '8', '10033'], ['Dot9', '9', 'default']]) {
    for (const [reason, invalidate] of invalidations) {
      const e = environment({ scene: '1', hat }), finishes = [];
      e.ctx.addEventListener('box:travelfinish', event => finishes.push(event.detail));
      const position = [e.node('#move').style.left, e.node('#move').style.top];
      e.clickDot(dot); await e.loadAssets();
      const duration = e.ctx.BoxTravel.profiles[target].duration;
      e.tick(duration - 1); await flush();
      assert.equal(e.ctx.BoxTravel.active, true); assert.deepEqual([...e.sceneLoads], ['1']);
      invalidate(e);
      e.tick(1); await flush();
      assert.deepEqual([...e.sceneLoads], ['1'], target + ': ' + reason);
      assert.equal(e.ctx.BoxGame.currentScene, '1', reason);
      assert.deepEqual([e.node('#move').style.left, e.node('#move').style.top], position, reason);
      assert.equal(e.dialogs.length, 0, 'expired journey must not show an old permission/error popup: ' + reason);
      assert.equal(e.ctx.BoxTravel.active, false); assert.equal(e.get('travelTransition'), null);
      assert.equal(e.timers.size, 0); assert.equal(finishes.length, 1); assert.equal(finishes[0].committed, false);
      e.tick(20000); await flush();
      assert.deepEqual([...e.sceneLoads], ['1']); assert.equal(e.dialogs.length, 0); assert.equal(finishes.length, 1);
    }
  }
});

test('permitted central departures commit once after motion, while ordinary map navigation remains immediate', async () => {
  for (const [dot, target, hat] of [['Dot2', '10', 'space'], ['Dot10', '8', 'shark'], ['Dot9', '9', 'default']]) {
    const e = environment({ scene: '1', hat });
    e.clickDot(dot); await e.loadAssets();
    const duration = e.ctx.BoxTravel.profiles[target].duration;
    e.tick(duration - 1); await flush(); assert.deepEqual([...e.sceneLoads], ['1']);
    e.tick(1); await flush(); assert.deepEqual([...e.sceneLoads], ['1', target]);
    assert.equal(e.ctx.BoxGame.currentScene, target); assert.equal(e.ctx.BoxTravel.active, false);
    e.tick(20000); await flush(); assert.deepEqual([...e.sceneLoads], ['1', target]); assert.equal(e.timers.size, 0);
  }
  const e = environment({ scene: 'coffee2' });
  e.clickDot('Dot5'); assert.deepEqual([...e.sceneLoads], ['coffee2', '4']);
  assert.equal(e.trips.length, 0); assert.equal(e.images.length, 0); assert.equal(e.timers.size, 0);
});

const previewContract = [
  ['中央车站', 4, '盒子世界交通枢纽中心', '铁甲守卫'],
  ['梦乡', 9, '19:00 流星雨', '戴上太空头盔进入', '银河7号组装机'],
  ['BOX乐园', 10, '白日梦工厂', '考取驾照'],
  ['巴拉布城西', 12, '咖啡馆 19:00', '咖啡馆二楼', '雪莉'],
  ['巴拉布城东', 15, '玩乐汇 · 24 款游戏', '领取鲨鱼帽、救生圈', '恐龙岛-哒哒号'],
  ['妞妞小庄', 5, '食神饺子会', '狒大豆'],
  ['吐哈拉沙漠', 8, '19:00 金沙', '赛特的魔球', '白蚁窝'],
  ['恐龙岛', 11, '去码头乘坐哒哒号前往，或召唤魅影直飞', '巨蚊兽定时出没', '选择阵营，领取阵营帽', '摘仙姑，寻魅影'],
  ['昆塔山洞', 2, '锦囊', '堂驻地'],
  ['马里亚纳', 9, '戴上鲨鱼帽进入', '住店休息'],
  ['干巴巴湿地', 6, '阵雨', '人工降雨', 'PANDA神'],
  ['不死光年', 2, '绘本探险 · 找齐三枚星印'],
  ['深蓝海底',11,'戴上鲨鱼帽进入','诺亚遗迹','迷失隧道','海底神殿','螃蟹将军','锤头狂鲨','大嘴章鱼'],
  ['盒子校园',6,'由盒子广场进入','教学楼','实验楼','萤火虫','氟利昂'],
  ['迷幻沼泽',8,'由干巴巴湿地进入','蘑菇沼泽','毒蝎巢穴','野蛮花园','幻彩蘑菇','紫尾蝎','馋嘴食人花'],
  ['砂砾荒漠',8,'由火焰山进入','热刺迷城','龙骨沙丘','荒芜之地','仙人守卫','大嘴秃鹫','沙漠巨狼'],
  ['侏罗森林',6,'乘哒哒号到海滩后进入','远古地洞','荆棘虫谷','部落酋长','装甲独角仙'],
  ['黑洞',5,'戴上太空头盔进入','发条星球','好奇号舰长']
];
const previewText = preview => descendants(preview).map(node => node.textContent).filter(Boolean).join(' ');
function previewCleared(e) {
  assert.equal(e.preview(), null);
  for (const dot of e.node('#worldMap').querySelectorAll('.worldMapDot')) assert.equal(dot.getAttribute('aria-describedby'), null);
}

test('all eighteen accessible previews retain original scene/NPC/activity details and stay within the map frame', () => {
  const e = environment(); e.open();
  assert.equal(e.node('#worldMap').querySelectorAll('.worldMapDot').length, 18);
  for (const [index, [title, rows, ...details]] of previewContract.entries()) {
    const dot = e.get('Dot' + (index + 1)); e.hover(dot.id);
    const preview = e.preview();
    assert.ok(preview); assert.equal(preview.parentNode, e.node('#worldMap'));
    assert.equal(preview.getAttribute('role'), 'tooltip'); assert.equal(dot.getAttribute('role'), 'button');
    assert.equal(dot.getAttribute('aria-label'), title); assert.equal(dot.getAttribute('title'), null);
    assert.equal(dot.getAttribute('aria-describedby'), preview.id); assert.equal(preview.children.length, rows);
    assert.equal(preview.children[0].children[0].textContent, title);
    for (const detail of details) assert.ok(previewText(preview).includes(detail), title + ': ' + detail);
    assert.equal(e.ctx.document.querySelectorAll('#worldMapPreview').length, 1);
    const left = parseFloat(preview.style.left), top = parseFloat(preview.style.top), x = parseFloat(dot.style.left);
    assert.ok(left >= 60 && left + preview.offsetWidth <= 950);
    assert.ok(top >= 36 && top + preview.offsetHeight <= 555);
    if (x > 512) assert.ok(left + preview.offsetWidth < x, 'east-side preview sits to the left of its dot');
    else assert.ok(left > x, 'west-side preview sits to the right of its dot');
  }
  e.layout.width = 300; e.layout.height = 500;
  for (const [id, x, left] of [['Dot2', '-40px', 60], ['Dot10', '1200px', 650]]) {
    e.get(id).style.left = x; e.hover(id);
    assert.equal(parseFloat(e.preview().style.left), left); assert.equal(parseFloat(e.preview().style.top), 55);
  }
});

test('hover and keyboard previews clean up on leaving, changing focus, closing, scene change and navigation', () => {
  const e = environment(); e.open();
  e.hover('Dot2'); e.dom.dispatch(e.get('Dot2'), 'pointerleave'); previewCleared(e);
  const focused = e.focusDot('Dot2'); assert.ok(e.preview());
  e.dom.dispatch(focused, 'pointerleave'); assert.ok(e.preview(), 'hover leave retains the focused button explanation');
  e.node('#openMap').focus(); e.dom.dispatch(focused, 'blur'); previewCleared(e);
  e.hover('Dot4'); e.open(); previewCleared(e); assert.equal(e.node('#worldMap').style.display, 'none');
  e.hover('Dot4'); previewCleared(e); e.open(); e.hover('Dot4');
  e.ctx.BoxScenes.load('mall'); previewCleared(e); assert.equal(e.node('#worldMap').style.display, 'none');
  e.open(); e.hover('Dot12'); e.dom.key(e.get('Dot12'), 'Enter', { repeat: true }); assert.ok(e.preview());
  const key = e.dom.key(e.get('Dot12'), ' '); assert.equal(key.defaultPrevented, true); previewCleared(e);
  assert.equal(e.ctx.BoxGame.currentScene, 'lightyear'); e.open();
  e.hover('Dot5'); e.dom.key(e.get('Dot5'), 'Enter'); previewCleared(e);
  assert.equal(e.ctx.BoxGame.currentScene, '4'); assert.equal(e.trips.length, 0);
});

test('station labels update from the server profile and all real home interiors locate the farm-town marker', () => {
  const e = environment({ scene: 'home' }); e.open();
  assert.match(e.node('#worldMapName').textContent, /^003号站台 · 你在/);
  e.adopt({ ...e.profile(), server: 120 }); assert.match(e.node('#worldMapName').textContent, /^120号站台 · 你在/);
  for (const server of [0, 121, 3.5, undefined]) {
    e.adopt({ ...e.profile(), server }); assert.match(e.node('#worldMapName').textContent, /^站台连接中 · 你在/);
  }
  for (const scene of ['home', 'homeEarly', 'mushroom1', 'garden1', 'bear1', 'strawberry1', 'farm', 'garage']) {
    assert.ok(scenes[scene], 'exercise an actual runtime interior alias: ' + scene);
    e.ctx.BoxScenes.load(scene); e.open();
    assert.deepEqual(Array.from(e.node('#worldMap').querySelectorAll('.currentLoc'), dot => dot.id), ['Dot6'], scene);
    assert.ok(e.node('#worldMapName').textContent.endsWith(scenes[scene].name), scene);
  }
});

test('green stops lead to the five atlas scenes and black hole but never grant a shortcut past the voyage',()=>{
 for(const [dot,target] of [['Dot14','boxSchool'],['Dot15','illusionSwamp'],['Dot16','gravelDesert']]){
  const e=environment();e.clickDot(dot);assert.equal(e.ctx.BoxGame.currentScene,target);
 }
 for(const scene of ['coffee2','matou','1','mirrorBeach']){
  const e=environment({scene,hat:'swim'});e.clickDot('Dot17');remains(e,scene);
  assert.match(e.dialogs.at(-1).text,/码头.*哒哒号.*海滩/);
 }
 const onIsland=environment({scene:'beach'});onIsland.clickDot('Dot17');assert.equal(onIsland.ctx.BoxGame.currentScene,'jurassicForest');
});

test('可乐飞船通向马里亚纳的出口在出发和抵达时核对鲨鱼帽', () => {
  const walk = e => e.ctx.onSceneExit('8', {clientX:551, pageY:375}, {id:'colaShipO',isConnected:true});
  const e = environment({ scene:'colaShip',hat:'space' });
  walk(e); e.tick(3000);
  assert.match(e.dialogs.at(-1)?.text || '',/鲨鱼帽/);
  assert.deepEqual([...e.sceneLoads], ['colaShip']);
  e.wear('shark'); walk(e); e.wear('space'); e.tick(3000);
  assert.deepEqual([...e.sceneLoads], ['colaShip']);
  for(const hat of ['shark','10033']){
    const ready = environment({ scene:'colaShip',hat });
    walk(ready); ready.tick(3000);
    assert.deepEqual([...ready.sceneLoads], ['colaShip','8']);
  }
});

test('地图到达回调只在目的场景提交后执行；车站动画、普通跳转和拒绝进入共用同一约定',async()=>{
  for(const origin of ['coffee2','1']){
    const e=environment({scene:origin}),calls=[];
    const load=e.ctx.BoxScenes.load.bind(e.ctx.BoxScenes);
    e.ctx.BoxScenes.load=(id,options={})=>{load(id);options.onReady?.();return true;};
    const api=e.ctx.BoxGame;
    const onReady=()=>calls.push([api.currentScene,e.ctx.BoxTravel.active]);
    api.travelTo('7',{onReady});
    if(origin==='1'){
      assert.deepEqual(calls,[]);
      await e.loadAssets();e.tick(e.ctx.BoxTravel.profiles['7'].duration);await flush();
    }
    assert.deepEqual(calls,[['7',false]]);
    assert.equal(api.travelTo('8',{onReady}),false);
    assert.equal(calls.length,1);
  }
  const cancelled=environment({scene:'1'}),api=cancelled.ctx.BoxGame;
  let opened=false;
  api.travelTo('7',{beforeCommit:()=>false,onReady:()=>{opened=true;}});
  await cancelled.loadAssets();cancelled.tick(cancelled.ctx.BoxTravel.profiles['7'].duration);await flush();
  assert.equal(opened,false);assert.equal(api.currentScene,'1');
});

test('职业按钮等待模块到齐，不重复打开；中途换图、换人、按 Esc 或打开别的面板弃用旧请求',async()=>{
  for(const leave of ['ready','close','scene','account','pagehide','error']){
    const e=environment({scene:'coffee2'}),entry=e.node('#professionBtn');
    let finish,reject,loaded=0,opens=0;
    e.ctx.BoxSceneLoading={prepareProfessions(){loaded++;return new Promise((resolve,fail)=>{finish=resolve;reject=fail;});}};
    entry.click();entry.click();await flush();
    assert.equal(loaded,1);assert.equal(entry.getAttribute('aria-busy'),'true');
    if(leave==='close')e.ctx.BoxGame.closePanels();
    if(leave==='scene')e.ctx.BoxScenes.load('1');
    if(leave==='account')e.adopt({...e.profile(),account:'4321987',revision:2});
    if(leave==='pagehide')e.ctx.dispatchEvent(new e.ctx.CustomEvent('pagehide'));
    if(leave==='error')reject(Error('网络中断'));
    else{e.ctx.BoxProfessions={open(){opens++;},close(){}};finish();}
    await flush();assert.equal(opens,leave==='ready'?1:0,leave);
    assert.notEqual(entry.getAttribute('aria-busy'),'true');
    if(leave==='error')assert.match(e.dialogs.at(-1).text,/职业.*重试/);
  }
});

test('带草稿前往邮局：取消、到站各自回调一次，普通场景由原载入器处理',async()=>{
  for(const cancel of [true,false]){
    const e=environment({scene:'1'}),calls=[];
    assert.equal(e.ctx.BoxGame.travelTo('mail',{onReady:()=>calls.push('ready'),onCancel:()=>calls.push('cancel')}),true);
    if(cancel)e.ctx.BoxTravel.cancel();else await e.loadAssets();
    e.tick(10000);await flush();
    assert.deepEqual(calls,[cancel?'cancel':'ready']);
    assert.equal(e.ctx.BoxGame.currentScene,cancel?'1':'mail');
  }
  const e=environment({scene:'coffee2'}),calls=[];
  e.ctx.BoxScenes.navigate=async(id,opts)=>{calls.push(id);return opts.beforeCommit();};
  e.ctx.BoxGame.travelTo('mail',{beforeCommit:()=>false,onReady:()=>calls.push('ready'),onCancel:()=>calls.push('cancel')});
  await flush();assert.deepEqual(calls,['mail','cancel']);
});

test('地图指路：只聚焦装备展台或租借柜台，不直接领帽或租借',async()=>{
  for(const [dot,room,spot,title] of [
    ['Dot2','mall','getSpaceCap','梦乡'],['Dot18','mall','getSpaceCap','黑洞'],
    ['Dot10','matou','getSharkCap','马里亚纳'],['Dot13','matou','getSharkCap','深蓝海底']
  ]){
    const e=environment(),stand=e.node('#'+spot),load=e.ctx.BoxScenes.load.bind(e.ctx.BoxScenes);
    e.ctx.BoxScenes.load=(room,settings)=>{load(room);settings.onReady();};
    e.ctx.swal=async message=>{e.dialogs.push(message);return true;};e.ctx.swal.close=()=>{};
    e.open();e.clickDot(dot);await flush();
    assert.ok(e.dialogs[0].text.includes(title));assert.ok(e.dialogs[0].text.includes(room==='mall'?'圆展台':'出租处'));
    assert.equal(e.ctx.BoxGame.currentScene,room);assert.equal(e.ctx.document.activeElement,stand);
    assert.equal(e.requests.length,0);assert.equal(e.node('#worldMap').style.display,'none');
  }
});
test('已有旧编号或原名的帽子只定位，取消、失效、换场不翻包',async()=>{
  for(const [dot,id] of [['Dot2','10007'],['Dot18','space'],['Dot10','10033'],['Dot13','shark']]){
    for(const action of ['取消','换场','消失','打开']){
      const e=environment();let resolve,ids=[];
      e.adopt({...e.profile(),revision:2,inventory:{...e.profile().inventory,caps:[[id,'旧帽']]}});
      e.ctx.BoxInventory.locateHat=values=>ids.push(...values);
      e.ctx.swal=message=>{e.dialogs.push(message);return new Promise(done=>{resolve=done;});};e.ctx.swal.close=()=>{};
      e.open();e.clickDot(dot);assert.equal(e.dialogs[0].buttons[1],'去背包');
      if(action==='换场')e.ctx.BoxScenes.load('1');
      if(action==='消失')e.adopt({...e.profile(),revision:3,inventory:{...e.profile().inventory,caps:[]}});
      resolve(action!=='取消');await flush();
      assert.equal(ids.includes(id),action==='打开');assert.equal(e.node('#backpackPic').style.display==='block',action==='打开');
      assert.equal(e.requests.length,0);assert.equal(e.profile().outfit.hat,'default');
    }
  }
});

test('地图直飞只认背包中正在召唤的魅影；抵达前到期或换装则取消',async()=>{
 for(const id of ['10181','meiying_b','10111','10190','10273']){
  for(const cancel of [false,true]){
   const e=environment({scene:'bank',hat:id});
   assert.ok(e.ctx.BoxGame.mapPermission('dinosaur'));
   const bag=e.profile().inventory.caps;
   if(id==='10190'||id==='10273'){
    bag.push([id,id==='10273'?'紫色灵哨':'灵哨',0,Date.now()+86400000]);
    assert.match(e.ctx.BoxGame.mapPermission('dinosaur'),/密使灵哨/);
    bag.at(-1).push(id==='10273'?'envoy-purple-v1':'envoy-whistle-v1');
   }else bag.push([id,'魅影',0,'Infinity']);
   assert.equal(e.ctx.BoxGame.mapPermission('dinosaur'),'');
   e.open();e.clickDot('Dot8');
   assert.equal(e.trips.at(-1).target,'dinosaur');
   await e.loadAssets();
   e.tick(e.ctx.BoxTravel.profiles.dinosaur.duration-1);await flush();
   if(cancel)e.wear('default');
   e.tick(1);await flush();
   assert.equal(e.ctx.BoxGame.currentScene,cancel?'bank':'dinosaur');
   assert.equal(e.ctx.BoxTravel.active,false);
  }
 }
 for(const scene of ['dada','divingroom']){
  const e=environment({scene,hat:'10181'});
  e.profile().inventory.caps.push(['10181','魅影']);
  assert.ok(e.ctx.BoxGame.mapPermission('dinosaur'));
 }
});

test('恐龙岛进林 · 出发和抵达两次检查变身，旧帽可用，伪装、途中摘帽、丢失背包记录会阻止进入',()=>{
  const go=e=>e.ctx.onSceneExit('forest',{clientX:835,pageY:364},{id:'forest',isConnected:true});
  for(const hat of ['default','zztest','10110']){
    const empty=environment({scene:'dinosaur',hat});
    go(empty);empty.tick(6500);
    assert.deepEqual([...empty.sceneLoads],['dinosaur']);
    if(hat==='default')continue;
    for(const lost of ['','bag','gear']){
      const e=environment({scene:'dinosaur',hat});
      e.profile().inventory.caps.push([hat,'阿凡达帽',0,'Infinity']);
      go(e);
      if(lost==='bag')e.profile().inventory.caps.pop();
      if(lost==='gear')e.wear('default');
      e.tick(6500);
      assert.deepEqual([...e.sceneLoads],lost?['dinosaur']:['dinosaur','forest']);
    }
  }
  const back=environment({scene:'mouth'});
  back.ctx.onSceneExit('forest',{clientX:835,pageY:364},{id:'dragonMouthO',isConnected:true});
  back.tick(6500);assert.deepEqual([...back.sceneLoads],['mouth','forest']);
});


test('地图提示保留人物、红字条件、活动、小游戏和普通说明各自的样式', () => {
  const e = environment();
  e.open();
  e.hover('Dot2');
  const rows = e.preview().children;
  const [title, npc] = rows[0].children;
  assert.equal(title.textContent, '梦乡');
  assert.equal(npc.textContent, '呼噜大侠');
  assert.equal(npc.className, 'mapTooltipNpc');
  assert.equal(rows[1].className, 'mSubLine');
  assert.equal(rows[1].children[0].className, 'mRedname');
  assert.equal(rows[1].children[0].textContent, '戴上太空头盔进入');
  assert.equal(rows[3].className, 'mSubLine mIconActivity');
  assert.equal(rows[3].children[0].textContent, '银河7号组装机');
  assert.equal(rows[5].className, 'mSubLine mIconGame');
  assert.equal(rows[5].children[0].textContent, '挖矿');
  e.hover('Dot1');
  const line = e.preview().children[1];
  assert.equal(line.className, 'mSubLine');
  assert.equal(line.children[0].className, '');
  assert.equal(line.children[0].textContent, '盒子世界交通枢纽中心');
});
