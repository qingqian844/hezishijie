import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const source = read('../public/legacy/local-game.js');
const travelSource = read('../public/legacy/local-travel.js');
const routesSource = read('../public/legacy/local-travel-routes.js');
const apiSource = read('../public/legacy/local-api.js');
const profileFixture = read('./game-profile.test.mjs');
const fixtureStart = profileFixture.indexOf('function setup(');
const fixtureEnd = profileFixture.indexOf('\nfunction position(e)', fixtureStart);
assert.ok(fixtureStart >= 0 && fixtureEnd > fixtureStart, 'existing full-game fixture is available');
const setupSource = profileFixture.slice(fixtureStart, fixtureEnd);
const sceneMatch = read('../public/legacy/local-scenes.js').match(/const SCENES\s*=\s*(\{[^\r\n]+\});/);
assert.ok(sceneMatch, 'consume actual source scene NPC details');
const scenes = JSON.parse(sceneMatch[1]);
const flush = () => new Promise(resolve => setImmediate(resolve));
const descendants = element => (element.children || []).flatMap(child => [child, ...descendants(child)]);

// The original fixture stays read-only. These are primitive DOM/event adapters,
// installed before the complete production game evaluates; no NPC code is copied.
function installDOM(ctx) {
  const document = ctx.document, prototype = Object.getPrototypeOf(document.body);
  const documentEvents = new Map(), originalQuery = document.querySelector;
  const originalCreate = document.createElement;
  const matches = (element, selector) => selector.split(',').some(part => {
    const tokens = part.trim().split(/\s+(?![^\[]*\])/);
    const matchOne = (node, token) => {
      if (!node) return false;
      let allowed = true;
      token = token.replace(/:not\(([^)]+)\)/g, (_, excluded) => {
        if (matchOne(node, excluded)) allowed = false;
        return '';
      });
      if (!allowed || (token.includes(':disabled') && !node.disabled)) return false;
      token = token.replace(/:disabled/g, '');
      const tag = token.match(/^[a-z][\w-]*/i)?.[0];
      if (tag && String(node.tagName || '').toLowerCase() !== tag.toLowerCase()) return false;
      for (const [, id] of token.matchAll(/#([\w-]+)/g)) if (node.id !== id) return false;
      for (const [, name] of token.matchAll(/\.([\w-]+)/g)) if (!node.classList?.contains(name)) return false;
      for (const [, name, expected] of token.matchAll(/\[([\w-]+)(?:=["']?([^\]"']+)["']?)?\]/g)) {
        const value = name === 'tabindex' ? node.tabIndex : name === 'disabled' ? (node.disabled ? '' : null) : node.getAttribute?.(name);
        if (value == null || (expected !== undefined && String(value) !== expected)) return false;
      }
      return true;
    };
    if (!matchOne(element, tokens.pop())) return false;
    let parent = element.parentNode;
    while (tokens.length) {
      const token = tokens.pop();
      while (parent && !matchOne(parent, token)) parent = parent.parentNode;
      if (!parent) return false;
      parent = parent.parentNode;
    }
    return true;
  });
  prototype.matches = function(selector) { return matches(this, selector); };
  prototype.closest = function(selector) { for (let node = this; node; node = node.parentNode) if (matches(node, selector)) return node; return null; };
  prototype.querySelectorAll = function(selector) { return descendants(this).filter(node => matches(node, selector)); };
  prototype.querySelector = function(selector) { return this.querySelectorAll(selector)[0] || null; };
  prototype.addEventListener = function(type, fn, options = {}) {
    this.events ??= new Map();
    const rows = this.events.get(type) || []; rows.push({ fn, once: !!options.once, capture: options === true || !!options.capture }); this.events.set(type, rows);
  };
  prototype.removeEventListener = function(type, fn) { this.events?.set(type, (this.events.get(type) || []).filter(row => row.fn !== fn)); };
  prototype.replaceChildren = function(...nodes) { for (const child of this.children) child.parentNode = null; this.children = []; this.append(...nodes); };
  document.querySelectorAll = selector => [document.body, ...descendants(document.body)].filter(node => matches(node, selector));
  document.querySelector = selector => document.querySelectorAll(selector)[0] || originalQuery(selector);
  document.createElement = tag => { const node = originalCreate(tag); node.tagName = String(tag).toUpperCase(); return node; };
  document.addEventListener = (type, fn, options = {}) => { const rows = documentEvents.get(type) || []; rows.push({ fn, capture: options === true || !!options.capture }); documentEvents.set(type, rows); };
  document.removeEventListener = (type, fn) => documentEvents.set(type, (documentEvents.get(type) || []).filter(row => row.fn !== fn));
  function dispatch(target, type, values = {}, documentRows = documentEvents) {
    const event = { type, target, defaultPrevented: false, propagationStopped: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() { this.propagationStopped = true; },
      stopImmediatePropagation() { this.propagationStopped = true; this.immediateStopped = true; }, ...values };
    let result;
    const parents = []; for (let node = target; node; node = node.parentNode) parents.push(node);
    for (const row of documentRows.get(type) || []) { if (row.capture) row.fn(event); if (event.immediateStopped) break; }
    for (const node of [...parents].reverse()) {
      if (event.propagationStopped) break;
      for (const row of node.events?.get(type) || []) if (row.capture) { row.fn(event); if (event.immediateStopped) break; }
    }
    for (const node of parents) {
      if (event.propagationStopped) break;
      event.currentTarget = node;
      result = node['on' + type]?.(event) ?? result;
      for (const row of [...(node.events?.get(type) || [])]) {
        if (event.immediateStopped) break;
        if (row.capture) continue;
        result = row.fn(event) ?? result;
        if (row.once) node.removeEventListener(type, row.fn);
      }
      if (event.propagationStopped) break;
    }
    if (!event.propagationStopped) for (const row of documentRows.get(type) || []) { if (!row.capture) row.fn(event); if (event.immediateStopped) break; }
    return { event, result };
  }
  prototype.click = function() { if (!this.disabled) return dispatch(this, 'click').result; };
  const parentEvents = new Map(), parentBody = document.createElement('div');
  const parentDocument = { body: parentBody,
    addEventListener(type, fn, options = {}) { const rows = parentEvents.get(type) || []; rows.push({ fn, capture: options === true || !!options.capture }); parentEvents.set(type, rows); },
    removeEventListener(type, fn) { parentEvents.set(type, (parentEvents.get(type) || []).filter(row => row.fn !== fn)); } };
  return { dispatch, parentWindow: { document: parentDocument, postMessage() {} },
    parentClick(target) { return dispatch(target, 'click', {}, parentEvents); },
    key(target, key, values = {}) { return dispatch(target, 'keydown', { key, ...values }).event; } };
}

function environment() {
  let dom;
  const transport = [], requestCalls = [], prompts = [], notices = [];
  const vmAdapter = { runInNewContext(code, ctx, options) {
    if (code === source) {
      dom = installDOM(ctx);
      const initial = { ...ctx.BoxAPI.getProfile(), revision: 1 };
      ctx.BoxScenes.scenes.baozipu = { name: '包子铺' };
      ctx.BoxScenes.scenes.mail = { name: '邮局' };
      ctx.BoxSocial = { owner: { account: initial.account }, close() {}, ownerForScene() { return String(this.owner?.account || ''); } };
      ctx.BoxAudio.enterGame = () => {}; ctx.BoxAudio.leaveGame = () => {};
      ctx.parent = dom.parentWindow; ctx.AbortController = AbortController;
      const directionsFetch = ctx.fetch;
      ctx.fetch = (path, options) => path === 'avatar-directions.json' ? directionsFetch(path, options) : new Promise((resolve, reject) => {
        transport.push({ path, options, resolve(data, status = 200) { resolve({ ok: status >= 200 && status < 300, status, json: async () => data }); }, reject });
      });
      vm.runInNewContext(apiSource, ctx);
      ctx.BoxAPI.adopt(initial);
      const actualRequest = ctx.BoxAPI.request;
      ctx.BoxAPI.request = (path, options) => { requestCalls.push({ path, options }); return actualRequest(path, options); };
      ctx.swal = options => {
        notices.push(options);
        if (options.buttons === true) return new Promise(resolve => prompts.push({ options, resolve }));
        return Promise.resolve(false);
      };
      ctx.swal.close = () => {};
    }
    return vm.runInNewContext(code, ctx, options);
  } };
  const setup = vm.runInNewContext(setupSource + '\nsetup;', { vm: vmAdapter, source, routesSource, travelSource, flush });
  const e = setup({ scene: 'baozipu' });
  e.transport = transport; e.requestCalls = requestCalls; e.prompts = prompts; e.notices = notices;
  e.key = dom.key;
  e.dialog = () => e.get('dialog');
  e.open = (id = 'baoyilong', details = scenes.baozipu.dialogues[0]) => {
    assert.ok(details, 'test uses an actual existing NPC dialogue');
    e.ctx.onSceneHotspot(id, details.name, { scene: e.ctx.BoxGame.currentScene, element: id, dialogue: details });
    return e.dialog();
  };
  e.control = name => e.dialog().querySelector('.' + name);
  e.profile = () => e.ctx.BoxAPI.getProfile();
  e.adoptReal = value => e.ctx.BoxAPI.adopt(value);
  e.event = (type, detail) => e.ctx.dispatchEvent(new e.ctx.CustomEvent(type, { detail }));
  e.parentLogout = () => {
    const logout = e.ctx.document.createElement('button'), child = e.ctx.document.createElement('span'); logout.id = 'logout'; logout.append(child);
    e.ctx.parent.document.body.append(logout); dom.parentClick(child);
  };
  e.ack = (index, value = {}) => transport[index].resolve(value);
  e.claim = () => { e.open(); return e.control('event2').click(); };
  return e;
}

function savedProfile(e, changes = {}) {
  return { ...e.profile(), revision: e.profile().revision + 1,
    inventory: { ...e.profile().inventory, caps: [...e.profile().inventory.caps, ['baozi', '包子帽']] }, ...changes };
}
const position = e => [e.node('#move').style.left, e.node('#move').style.top];
const receipts = e => e.notices.filter(row => String(row.text || '').includes('领取成功'));
const frame = e => e.get('game2')?.querySelector('iframe') || null;

test('actual NPC controls trap keyboard focus, isolate movement and close accessibly', () => {
  const e = environment(), opener = e.ctx.document.createElement('button');
  e.ctx.document.body.append(opener); opener.focus();
  const dialog = e.open(), controls = dialog.querySelectorAll('[role="button"]');
  assert.equal(dialog.style.display, 'block'); assert.equal(e.control('npcName').textContent, '包一笼');
  assert.equal(e.control('npcMsg').textContent, scenes.baozipu.dialogues[0].text);
  assert.equal(controls.length, 3); assert.equal(e.control('close').tabIndex, 0);
  assert.ok(dialog.contains(e.ctx.document.activeElement));
  const before = position(e);
  for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'w', 'a', 's', 'd']) e.key(e.control('event2'), key);
  assert.deepEqual(position(e), before); assert.equal(e.transport.length, 0);
  controls.at(-1).focus(); e.key(controls.at(-1), 'Tab'); assert.equal(e.ctx.document.activeElement, controls[0]);
  e.key(controls[0], 'Tab', { shiftKey: true }); assert.equal(e.ctx.document.activeElement, controls.at(-1));
  e.key(e.control('close'), ' '); assert.equal(dialog.style.display, 'none'); assert.equal(e.ctx.document.activeElement, opener);
  e.open(); e.key(e.control('event1'), 'Escape'); assert.equal(dialog.style.display, 'none'); assert.equal(e.transport.length, 0);
  for (const id of ['openMaimai', 'openNews']) {
    const outside = environment(), calls = [];
    outside.ctx.BoxSocial.toggle = () => calls.push('social');
    outside.ctx.BoxCinema = { close() {}, toggleMenu() { calls.push('cinema'); } };
    outside.open(); const old = outside.control('event2'); outside.node('#' + id).click();
    assert.equal(outside.dialog().style.display, 'none'); assert.equal(calls.length, 1, 'actual external toolbar action still executes');
    old.click(); assert.equal(outside.transport.length, 0, 'old open-view control cannot submit after outside action');
  }
});

test('existing NPC game routes open normally but stale asynchronous confirmations cannot open a frame', async () => {
  const e = environment(); e.open(); e.control('event1').click();
  assert.equal(e.prompts.length, 1); assert.equal(frame(e), null); e.prompts[0].resolve(true); await flush();
  assert.equal(frame(e).src, 'canvas/dumplings/index.html?v=video-779');
  const iron = environment(); iron.open('ironGuard', { name: '铁盒卫士', portrait: '/legacy/map/npc/ironGuard.png', text: '已有入口', buttons: [] });
  iron.control('event1').click(); assert.equal(frame(iron).src, 'canvas/yinwei/index.html?view=missions');
  for (const change of [e => e.ctx.BoxGame.closePanels(), e => e.open(), e => e.ctx.BoxGame.show('news'), e => e.ctx.BoxScenes.load('mail'), e => e.adoptReal({ ...e.profile(), account: '2002', revision: 1 })]) {
    const stale = environment(); stale.open(); stale.control('event1').click(); change(stale);
    stale.prompts[0].resolve(true); await flush(); assert.equal(frame(stale), null, 'stale confirmation cannot open old route');
  }
});

test('Baozi own-choice hide keeps one legitimate ACK and adopts only the actual server inventory', async () => {
  const e = environment(), initial = e.profile(); e.open(); const action = e.control('event2');
  e.key(action, 'Enter', { repeat: true }); e.key(action, 'Enter', { isComposing: true }); assert.equal(e.transport.length, 0);
  const pending = action.click(); action.click(); action.click();
  assert.equal(e.dialog().style.display, 'none'); assert.equal(e.transport.length, 1); assert.equal(e.profile(), initial);
  assert.equal(e.requestCalls[0].path, '/api/claims'); assert.equal(e.requestCalls[0].options.adoptProfile, false);
  assert.equal(e.transport[0].options.method, 'POST'); assert.deepEqual(JSON.parse(e.transport[0].options.body), { claim: 'baozi' });
  const saved = savedProfile(e); e.ack(0, { profile: saved }); await pending; await flush();
  assert.equal(e.profile(), saved); assert.equal(e.ctx.BoxGame.profile.inventory, saved.inventory); assert.equal(receipts(e).length, 1);
  assert.equal(e.ctx.BoxGame.profile.coins, initial.coins); assert.equal(e.transport.length, 1);
  action.click(); await flush(); assert.equal(e.transport.length, 1, 'detached/closed old action never resubmits');
});

test('close, replacement, scene and owner changes suppress late UI without undoing a committed same-account claim', async () => {
  for (const change of [e => e.ctx.BoxGame.closePanels(), e => e.open(), e => e.ctx.BoxScenes.load('mail'), e => {
    e.ctx.BoxSocial.owner = { account: '2002' };
  }]) {
    const e = environment(); e.open(); const old = e.control('event2'), pending = old.click(); change(e);
    const noticeCount = e.notices.length, saved = savedProfile(e); e.ack(0, { profile: saved }); await pending; await flush();
    assert.equal(e.profile(), saved, 'same account/server committed item may still be adopted');
    assert.equal(e.notices.length, noticeCount); old.click(); await flush(); assert.equal(e.transport.length, 1);
  }
  const revision = environment(), pending = revision.claim(), old = savedProfile(revision);
  const newer = { ...revision.profile(), revision: 8, coins: 700 }; revision.adoptReal(newer);
  revision.ack(0, { profile: old }); await pending; await flush(); assert.equal(revision.profile(), newer, 'real API preserves monotonic revision');
});

test('account/server lifetimes, malformed ACK identity, logout and pagehide prevent late adoption and UI', async () => {
  const scenarios = [
    { change: e => e.adoptReal({ ...e.profile(), account: '2002', revision: 1 }) },
    { change: e => e.adoptReal({ ...e.profile(), server: 4, revision: 2 }) },
    { change: e => { e.adoptReal({ ...e.profile(), account: '2002', revision: 1 }); e.adoptReal({ ...e.profile(), account: '1001', revision: 3 }); } },
    { change: e => e.event('box:logout') }, { change: e => e.parentLogout() }, { change: e => e.event('pagehide') },
    { response: { account: '2002' } }, { response: { server: 4 } }
  ];
  for (const scenario of scenarios) {
    const e = environment(), submitted = savedProfile(e), pending = e.claim(); scenario.change?.(e);
    const current = e.profile(), noticeCount = e.notices.length;
    e.ack(0, { profile: { ...submitted, ...scenario.response } }); await pending; await flush();
    assert.equal(e.profile(), current); assert.equal(e.notices.length, noticeCount); assert.equal(receipts(e).length, 0);
  }
  const staleFailure = environment(), pending = staleFailure.claim(); staleFailure.ctx.BoxScenes.load('mail');
  const count = staleFailure.notices.length; staleFailure.transport[0].resolve({ message: '已领取' }, 409);
  await pending; await flush(); assert.equal(staleFailure.notices.length, count);
  for (const reset of [e => e.event('box:logout'), e => { e.event('pagehide'); e.ctx.dispatchEvent(new e.ctx.CustomEvent('pageshow', { persisted: true })); }]) {
    const fresh = environment(), oldProfile = savedProfile(fresh), oldPending = fresh.claim(); reset(fresh);
    const next = fresh.claim(); assert.equal(fresh.transport.length, 2, 'old identity epoch cannot block a deliberate new submission');
    const current = fresh.profile(); fresh.ack(0, { profile: oldProfile }); await oldPending; await flush(); assert.equal(fresh.profile(), current);
    fresh.open(); fresh.control('event2').click(); assert.equal(fresh.transport.length, 2, 'old finally must not clear a newer pending slot');
    const saved = savedProfile(fresh); fresh.ack(1, { profile: saved }); await next; await flush(); assert.equal(fresh.profile(), saved);
  }
});

test('failed claims retain inventory, a deliberate fresh retry works and cancelled game prompts do nothing', async () => {
  const e = environment(), initial = e.profile(), pending = e.claim();
  e.transport[0].resolve({ message: '已有包子帽', code: 'ALREADY_CLAIMED' }, 409); await pending; await flush();
  assert.equal(e.profile(), initial); assert.equal(receipts(e).length, 0); assert.equal(e.notices.at(-1).text, '已有包子帽');
  const retry = e.claim(); assert.equal(e.transport.length, 2); assert.deepEqual(JSON.parse(e.transport[1].options.body), { claim: 'baozi' });
  e.ack(1, { profile: savedProfile(e) }); await retry; await flush(); assert.equal(receipts(e).length, 1);
  const cancel = environment(); cancel.open(); cancel.control('event1').click(); cancel.prompts[0].resolve(false); await flush();
  assert.equal(frame(cancel), null); assert.equal(cancel.transport.length, 0);
});

test('generic dialogue neither advances mission contracts nor invents game URLs for unknown or inherited names', async () => {
  const e = environment(), missionCalls = []; e.ctx.BoxMissions = { close() {}, open(value) { missionCalls.push(value); } };
  for (const name of ['嘎嘎', '未知 NPC', '__proto__', 'constructor']) {
    e.open('ordinaryNPC', { name, portrait: '/legacy/map/npc/gaga.png', text: '已保存的普通对白', buttons: ['我知道了'] });
    e.control('event1').click(); await flush(); assert.equal(frame(e), null);
  }
  assert.equal(e.prompts.length, 0); assert.equal(e.transport.length, 0); assert.deepEqual(missionCalls, []);
  const opener = e.ctx.document.createElement('button'); e.ctx.document.body.append(opener); opener.focus(); e.open(); opener.remove();
  e.key(e.control('close'), 'Enter'); assert.notEqual(e.ctx.document.activeElement, opener, 'removed opener must not be restored');
});

function atSecretWay() {
  const e = environment(), { BoxScenes: scenesApi, BoxOnline: online } = e.ctx;
  e.ctx.crypto = { randomUUID: () => 'daa82100-bcef-4549-bb91-c25e2ef92631' };
  const load = scenesApi.load.bind(scenesApi);
  scenesApi.load = (id, settings = {}) => {
    if (settings.beforeCommit?.() === false) return false;
    load(id); settings.onReady?.(); return true;
  };
  const actor = e.profile().account;
  scenesApi.load('midao');
  e.adoptReal(savedProfile(e, { scene: 'midao', visitOwner: '' }));
  online.ready = false;
  e.guard = () => e.open('ironGuard', scenes.midao.dialogues[0]);
  e.answer = () => e.control('event1').click();
  e.greet = () => { e.guard(); e.answer(); e.answer(); return e.control('event1'); };
  e.model = (guard, enrolled, activeId = 1) => ({ profile: { ...e.profile() },
    yinweiMissions: { revision: 1, account: actor, activeId, progress: { guard }, enrolled } });
  e.join = () => {
    online.ready = true; online.room = { scene: 'meditationRoom', server: e.profile().server };
    e.event('box:online-count', {});
  };
  return e;
}

test('only the actual passage offers the three replies and retains direct access to the mission book', async () => {
  const e = atSecretWay();
  e.guard();
  const first = e.control('event1');
  assert.match(e.control('npcMsg').textContent, /闲杂人等/);
  assert.equal(e.ctx.document.activeElement, first);
  assert.match(first.textContent, /我想当隐卫/);
  assert.equal(e.control('event2').textContent, '隐卫使命');
  first.click(); first.onclick(); // detached callbacks cannot answer the second line
  assert.match(e.control('npcMsg').textContent, /至少你得/);
  assert.match(e.control('event1').textContent, /坚持不懈/);
  e.answer();
  assert.match(e.control('event1').textContent, /登记并前往道场/);
  e.key(e.control('event1'), 'Escape');
  assert.equal(e.transport.length, 0);
  e.guard(); e.control('event2').click();
  assert.equal(frame(e).src, 'canvas/yinwei/index.html?view=missions');
});

test('new guard enrolment waits for guard proof, enrolment, genuine room presence and a matching saved scene', async () => {
  const e = atSecretWay(), send = e.greet(), task = send.click();
  send.click(); assert.equal(e.transport.length, 1);
  assert.equal(e.requestCalls[0].path, '/api/yinwei/missions');
  assert.equal(e.requestCalls[0].options.adoptProfile, false);
  e.ack(0, e.model(false, false)); await flush();
  assert.equal(e.requestCalls[1].path, '/api/yinwei/missions/action');
  assert.equal(JSON.stringify(e.requestCalls[1].options.body), '{"action":"guard","missionId":1}');
  e.ack(1, e.model(true, false)); await flush();
  assert.equal(e.requestCalls[2].path, '/api/kunta/action');
  const body = e.requestCalls[2].options.body;
  assert.equal(body.action, 'enroll'); assert.equal(body.expectedRevision, 0);
  assert.equal(body.requestId, e.ctx.crypto.randomUUID());
  assert.equal(e.ctx.BoxGame.currentScene, 'midao');
  e.ack(2, { kunta: { account: e.profile().account, revision: 1 } }); await task;
  assert.equal(e.ctx.BoxGame.currentScene, 'meditationRoom');
  assert.equal(e.transport.length, 3); assert.equal(frame(e), null);
  e.join(); assert.equal(e.requestCalls[3].path, '/api/session');
  assert.equal(frame(e), null);
  e.ack(3, { profile: savedProfile(e, { scene: 'meditationRoom' }) }); await flush();
  assert.equal(frame(e).src, 'canvas/yinwei/index.html?view=appearance&intro=1');
  assert.equal(e.requestCalls.every(c => c.options.adoptProfile === false), true);
});

test('intro does not consume later guard steps or issue duplicate enrolments and stale contexts cannot continue', async () => {
  for (const id of [1, 2, 3, 4, null]) {
    const e = atSecretWay(), sent = e.greet().click();
    e.ack(0, e.model(id === 1, true, id)); await sent;
    assert.equal(e.transport.length, 1); assert.equal(e.ctx.BoxGame.currentScene, 'meditationRoom');
  }
  for (const cancel of [e => e.control('close').click(), e => e.ctx.BoxScenes.load('mail'),
    e => e.parentLogout(), e => e.event('pagehide', {}), e => e.guard(), e => e.adoptReal(savedProfile(e, { account: '8888888' }))]) {
    const e = atSecretWay(), sent = e.greet().click();
    e.ack(0, e.model(false, false)); await flush();
    const done = e.model(true, false);
    cancel(e); e.ack(1, done); await sent;
    assert.equal(e.transport.length, 2);
    assert.notEqual(e.ctx.BoxGame.currentScene, 'meditationRoom');
    assert.equal(frame(e), null);
  }
});

test('intro rejects wrong-scene or mismatched authority and retries lost acknowledgements from the current mission snapshot', async () => {
  for (const patch of [{ scene: '1' }, { server: 9 }, { account: '9999999' }, { visitOwner: '8888888' }]) {
    const e = atSecretWay(), reply = e.greet(), sent = reply.click(), info = e.model(false, false);
    Object.assign(info.profile, patch); e.ack(0, info); await sent;
    assert.equal(e.transport.length, 1); assert.match(e.control('npcMsg').textContent, /尚未同步/);
    assert.equal(reply.getAttribute('aria-disabled'), null);
  }
  const e = atSecretWay(), reply = e.greet(), task = reply.click();
  e.ack(0, e.model(true, false)); await flush();
  e.transport[1].reject(new Error('network')); await task;
  assert.equal(e.ctx.BoxGame.currentScene, 'midao');
  const retry = reply.click(); e.ack(2, e.model(true, true)); await retry;
  assert.equal(e.ctx.BoxGame.currentScene, 'meditationRoom');
  assert.equal(e.transport.length, 3); assert.equal(e.requestCalls[2].path, '/api/yinwei/missions');
});

test('the ditch guide opens the real supplies only by explicit choice and only while still in the ditch',()=>{
 const e=environment();let opened=0;
 e.ctx.LocalWorldBattles={close(){},speedOf(){return 1;},openSupplies(){opened++;}};
 const ask=()=>{e.open('zuozuo',scenes.ditch.dialogues[0]);return e.control('event1');};
 ask().click();assert.equal(opened,0);
 e.ctx.BoxScenes.load('ditch');e.adoptReal(savedProfile(e,{scene:'ditch',visitOwner:''}));
 ask();e.control('event2').click();assert.equal(opened,0);
 const first=ask();assert.equal(first.textContent,'查看召集与补给');first.click();first.onclick();
 assert.equal(opened,1);
 const stale=ask();e.ctx.BoxScenes.load('8');stale.onclick();
 assert.equal(opened,1);assert.equal(e.transport.length,0);
});

function reception(){
 const e=environment();
 e.ctx.BoxScenes.scenes.divingroom=scenes.divingroom;
 e.ctx.BoxScenes.load('inn');
 e.adoptReal(savedProfile(e,{scene:'inn',visitOwner:''}));
 Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene:'inn',server:e.profile().server},sceneEpoch:3});
 e.open('xiaoma',scenes.inn.dialogues[0]);
 e.stay=()=>e.control('event1').click();
 return e;
}

test('free check-in has one real confirmation, checks the same guest at decode, and never dispatches a payment',async()=>{
 const e=reception(),accepted=[];
 const load=e.ctx.BoxScenes.load.bind(e.ctx.BoxScenes);
 e.ctx.BoxScenes.load=(id,options)=>{accepted.push({id,options});return true;};
 const old=e.control('event1');assert.equal(old.textContent,'我要住店');
 const request=e.stay();old.onclick();
 assert.equal(e.prompts.length,1);assert.match(e.prompts[0].options.text,/暂不增长盒龄.*免费入住A套餐/);
 e.prompts[0].resolve(true);await request;await flush();
 assert.equal(accepted.length,1);assert.equal(accepted[0].id,'divingroom');
 e.ctx.BoxGame.closePanels();assert.equal(accepted[0].options.beforeCommit(),true);
 e.ctx.BoxOnline.sceneEpoch++;assert.equal(accepted[0].options.beforeCommit(),false);
 assert.equal(e.transport.length,0);
 load('divingroom');assert.equal(e.ctx.BoxGame.travelTo('10'),false);
 assert.equal(e.ctx.BoxGame.handbookAction('map'),false);
 assert.match(e.notices.at(-1).text,/退房/);assert.equal(e.prompts.length,1);
});

test('cancel, stale guest, disconnected lobby and superseded confirmation stay out of the room',async()=>{
 for(const change of [null,e=>e.ctx.BoxScenes.load('8'),e=>e.parentLogout(),e=>e.ctx.BoxOnline.ready=false,
   e=>e.ctx.BoxOnline.room.scene='8',e=>e.adoptReal(savedProfile(e,{server:5})),e=>e.open('xiaoma',scenes.inn.dialogues[0])]){
   const e=reception(),request=e.stay();
   change?.(e);e.prompts[0].resolve(!!change);await request;await flush();
   assert.equal(e.sceneLoads.includes('divingroom'),false);assert.equal(e.transport.length,0);
 }
});

test('a guest sits on reaching the shell bed, not after walking away',()=>{
 const e=reception(),actions=[];
 e.ctx.BoxOnline.action=kind=>actions.push(kind);
 e.ctx.BoxScenes.load('divingroom');
 const bed=()=>e.ctx.onSceneHotspot('droomBed','贝壳床 · 坐下休息',{scene:'divingroom'});
 bed();e.ctx.BoxGame.moveTo(631,390);e.tick(9000);
 assert.deepEqual(actions,[]);
 bed();e.tick(9000);assert.deepEqual(actions,['sit']);
 assert.deepEqual(position(e),['188px','240px']);
 e.ctx.BoxGame.moveTo(450,0);e.tick(9000);assert.equal(position(e)[1],'295px');
});

test('friend navigation keeps normal travel permissions and defers the last presence check until scene commit',()=>{
  const e=reception(),calls=[];
  e.ctx.BoxScenes.load=(id,options)=>{calls.push({id,options});return true;};
  const game=e.ctx.BoxGame;
  assert.match(game.mapPermission('8'),/鲨鱼帽/);assert.match(game.mapPermission('10'),/太空头盔/);
  let canMeet=true;
  game.travelTo('ballRoom',{beforeCommit:()=>canMeet});
  assert.equal(calls.length,1);assert.equal(calls[0].id,'ballRoom');canMeet=false;
  assert.equal(calls[0].options.beforeCommit(),false);
  game.travelTo('8');assert.equal(calls.length,1);assert.match(e.notices.at(-1).text,/鲨鱼帽/);
});

test('BOX park hosts only route explicit current-scene choices and never make purchases',()=>{
 const e=environment(),exits=[];let screenings=0;
 e.ctx.BoxCinema={close(){},gallery(){screenings++;}};
 e.ctx.onSceneExit=(scene,where,el)=>exits.push([scene,where.clientX,where.pageY,el.id]);
 const ask=id=>{
   e.open(id,scenes['2'].dialogues[id==='parkSnack'?2:1]);
   return e.control('event1');
 };
 ask('parkSnack').click();assert.equal(screenings,0);
 e.ctx.BoxScenes.load('2');e.adoptReal(savedProfile(e,{scene:'2',visitOwner:''}));
 ask('parkSnack');e.control('event2').click();assert.equal(screenings,0);
 const first=ask('parkSnack');assert.equal(first.textContent,'盒子电影院');first.click();first.onclick();
 assert.equal(screenings,1);
 const go=ask('npc-boboright');assert.equal(go.textContent,'去赛车场');
 go.click();go.onclick();assert.deepEqual(exits,[['raceTrack',845,483,'raceTrack']]);
 const stale=ask('parkSnack');e.ctx.BoxScenes.load('8');stale.onclick();
 assert.equal(screenings,1);assert.equal(e.transport.length,0);
});

test('only a current station invitation enters the fireworks plaza; help and the forest egg stay local',()=>{
  const e=environment(),go=id=>e.ctx.BoxScenes.load(id);
  const invite=()=>{e.open('npc-fireworks',scenes['1'].dialogues[1]);return e.control('event1');};
  go('1');invite();e.control('event2').click();assert.equal(e.ctx.BoxGame.scene,'1');
  const stale=invite();go('townHall');stale.onclick();assert.equal(e.ctx.BoxGame.scene,'townHall');
  let helps=0;e.ctx.BoxHandbook={showHelp:()=>++helps,close(){}};
  e.ctx.onSceneHotspot('hall-help','帮助中心',{scene:'townHall'});assert.equal(helps,1);
  go('1');const first=invite();first.click();first.onclick();assert.equal(e.ctx.BoxGame.scene,'newYearPlaza');
  go('forest');e.ctx.onSceneHotspot('egg1','恐龙蛋',{scene:'forest'});
  assert.match(e.notices.at(-1).text,/超级小玉.*登上龙嘴.*98940/);
  assert.equal(e.ctx.BoxGame.scene,'forest');assert.equal(e.transport.length,0);
});

test('水獭 · 只接这一项时克拉妈妈保留出生证，不借用采访和牧场提示',()=>{
 const e=environment(),w=e.ctx,seen=[];
 w.BoxScenes.scenes['5']=scenes['5'];w.BoxScenes.load('5');w.BoxSocial.owner=null;
 w.BoxBirth={handleHotspot:id=>{seen.push(id);return true;},close(){}};
 const open=n=>{
  e.adoptReal(savedProfile(e,{scene:'5',visitOwner:'',pressTrail:0,otterStory:{step:n}}));
  w.onSceneHotspot('kela','克拉妈妈');
 };
 open(8);assert.equal(e.control('event1').textContent,'出生证');assert.equal(e.control('event2').textContent,'寂寞的水獭');
 assert.ok(!e.control('event3'));assert.doesNotMatch(e.control('npcMsg').textContent,/树叶|土鱼沟/);
 e.control('event1').click();assert.deepEqual(seen,['kela']);open(11);
 assert.deepEqual(seen,['kela','kela']);assert.equal(e.transport.length,0);
});
test('水獭 · 小马、啾啾和克拉妈妈在当步追加手记，与其余任务及原对话同页',async()=>{
 for(const [scene,id,step,old] of [
  ['inn','xiaoma',1,['我要住店','水龙神的传人','新年送祝福','小黑妞米诺']],
  ['book','editorBird',5,['打开任务书','读故事','残缺的木板','快乐过端午','恐龙岛的蜃景','梦乡惊现怪兽']],
  ['5','kela',8,['出生证','盒子通讯员','爱美的毛毛虫']],
  ['5','kela',10,['出生证','盒子通讯员','爱美的毛毛虫']]
 ]){
  const e=environment();e.ctx.BoxScenes.scenes[scene]=scenes[scene];e.ctx.BoxScenes.load(scene);
  const stage=n=>e.adoptReal(savedProfile(e,{scene,visitOwner:'',pressTrail:5,dreamMonster:{step:1,count:0},
   summerStories:{captain:{step:4},plank:{step:1},duanwu:{step:3},mirage:{step:4}},
   otterStory:{step:n},caterpillar:{step:6}}));
  stage(0);Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene,server:e.profile().server}});e.ctx.BoxSocial.owner=null;
  const talk=()=>{
   if(id==='kela')e.ctx.onSceneHotspot(id,'克拉妈妈');else e.open(id,scenes[scene].dialogues[0]);
   assert.deepEqual(old.map((_,i)=>e.control('event'+(i+1)).textContent),old);
   return e.control('event'+(old.length+1));
  };
  assert.ok(!talk());stage(step);const stale=talk();assert.equal(stale.textContent,'寂寞的水獭');
  stage(11);stale.onclick();assert.equal(e.transport.length,0);assert.ok(!talk());
  stage(step);const now=talk();now.click();now.onclick();
  assert.deepEqual(e.transport.map(r=>r.path),['/api/session']);e.ack(0,{profile:e.profile()});await flush();
  assert.equal(frame(e)?.src,'canvas/otter/index.html?v=video-696');assert.equal(e.profile().otterStory.step,step);
 }
});
test('水獭 · 部落的交易与海滩的罗盘首选不变，非本步仍直接打开原入口',async()=>{
 for(const [scene,id,label,old,steps,hook] of [
  ['tribe','tribeTrade','小土著','交换麻瓜',[2,6,7],'child'],
  ['beach','isleCompass','探险罗盘','探险罗盘',[3,9],'guide'],
  ['tribe','isleFruit','果实大丰收','',[],'fruit']
 ]){
  for(const step of new Set([0,3,...steps,11]))for(const task of steps.includes(step)?[true,false]:[false]){
   const e=environment(),w=e.ctx;w.BoxScenes.scenes[scene]=scenes[scene];w.BoxScenes.load(scene);
   e.adoptReal(savedProfile(e,{scene,visitOwner:'',otterStory:{step}}));
   w.BoxSocial.owner=null;Object.assign(w.BoxOnline,{ready:true,room:{scene,server:e.profile().server}});
   const talk=()=>w.onSceneHotspot(id,label);talk();
   if(steps.includes(step)){
    assert.equal(e.control('event1').textContent,old);assert.equal(e.control('event2').textContent,'寂寞的水獭');
    const stale=e.control('event2');talk();stale.onclick();assert.equal(e.transport.length,0);
    const current=e.control(task?'event2':'event1');current.click();current.onclick();
   }
   assert.deepEqual(e.transport.map(q=>q.path),['/api/session']);
   e.ack(0,{profile:e.profile()});await flush();
   assert.equal(frame(e)?.src,task?'canvas/otter/index.html?v=video-696':'canvas/island/index.html#'+hook);
   assert.equal(e.transport.length,1);assert.equal(e.profile().otterStory.step,step);
  }
 }
});

test('梦乡惊现怪兽 · 啾啾与七大大仅在本步追加手记，保留读故事、旧货与通讯员',async()=>{
 for(const [scene,id,options]of [['book','editorBird',['打开任务书','读故事']],['volcano','qiDada',['卖旧货','先不卖','盒子通讯员']]]){
  for(const step of [0,1,2,3,4,5,6]){
   const e=environment();e.ctx.BoxScenes.scenes[scene]=scenes[scene];e.ctx.BoxScenes.load(scene);
   e.adoptReal(savedProfile(e,{scene,visitOwner:'',dreamMonster:{step,count:step>=4?50:0}}));
   Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene,server:e.profile().server}});e.ctx.BoxSocial.owner=null;
   const talk=()=>{e.open(id,scenes[scene].dialogues[0]);return e.control('event'+(options.length+1));};
   const stale=talk();assert.deepEqual(options.map((_,i)=>e.control('event'+(i+1)).textContent),options);
   if(scene==='book'?step!==1:![2,4].includes(step)){assert.ok(!stale);continue;}
   assert.equal(stale.textContent,'梦乡惊现怪兽');
   const now=talk();stale.onclick();assert.equal(e.transport.length,0);
   now.click();now.onclick();assert.deepEqual(e.transport.map(r=>r.path),['/api/session']);
   e.ack(0,{profile:e.profile()});await flush();
   assert.equal(frame(e)?.src,'canvas/dream-monster/index.html?v=video-695');
   assert.equal(e.profile().dreamMonster.step,step);assert.equal(e.transport.length,1);
  }
 }
});

test('啾啾在书屋引导公民任务，不在切图后响应旧按钮，也不会直接推进任务',()=>{
  const e=environment(),go=id=>e.ctx.BoxScenes.load(id);
  let opened=0;e.ctx.BoxMissions={close(){},open(){opened++;}};
  const invite=()=>{e.open('editorBird',scenes.book.dialogues[0]);return e.control('event1');};
  go('book');e.adoptReal(savedProfile(e,{scene:'book',visitOwner:''}));
  const first=invite();assert.equal(first.textContent,'打开任务书');first.click();first.onclick();
  assert.equal(opened,1);assert.equal(e.transport.length,0);
  const stale=invite();go('paintingRoom');stale.onclick();assert.equal(opened,1);
  const signs=scenes.book.ops.filter(o=>o.op==='sign').map(o=>o.id);
  for(const id of ['book-shelf','newspaper','libO','paintingRoom','storyBox','storyMachine','lib-topic','mook','editorBird'])assert.ok(signs.includes(id));
});

test('巴拉布市长与雪莉的两个按钮都可以操作，切图后不接旧任务',()=>{
  const e=environment(),calls=[];let opened=0;e.ctx.BoxMissions={close(){},open(){opened++;}};
  const hotspot=e.ctx.onSceneHotspot;
  e.ctx.onSceneHotspot=(id,text,details)=>details?hotspot(id,text,details):calls.push([id,text]);
  const visit=id=>{e.ctx.BoxScenes.load(id);e.adoptReal(savedProfile(e,{scene:id,visitOwner:''}));};
  const button=(scene,id,n)=>{e.open(id,scenes[scene].dialogues[0]);return e.control('event'+n);};
  visit('townHall');button('townHall','mayor',1).click();button('townHall','mayor',2).click();
  const stale=button('townHall','mayor',1);visit('factory');stale.onclick();
  button('factory','coder',1).click();button('factory','coder',2).click();
  assert.deepEqual(calls,[['citizenRules','公民守则'],['protection','盒号保护'],['diyBook','作品册']]);
  assert.equal(opened,1);assert.equal(e.transport.length,0);
});

test('路易88：城西接收购摊与城西轶事；海滩不跳城西任务；切图不接受过期点击',()=>{
  const e=environment(),calls=[],tasks=[];
  const hotspot=e.ctx.onSceneHotspot;
  e.ctx.onSceneHotspot=(id,text,details)=>details?hotspot(id,text,details):calls.push(id);
  e.ctx.BoxMissions={close(){},open(id){tasks.push(id);}};
  const visit=id=>{e.ctx.BoxScenes.load(id);e.adoptReal(savedProfile(e,{scene:id,visitOwner:''}));};
  const click=(scene,id,n)=>{e.open(id,scenes[scene].dialogues[0]);return e.control('event'+n);};
  visit('3');click('3','lu88West',1).click();click('3','lu88West',2).click();
  const old=click('3','lu88West',1);visit('beach');old.onclick();
  click('beach','lu88Beach',1).click();click('beach','lu88Beach',2).click();
  visit('matou');click('matou','lu88Pier',1).click();click('matou','lu88Pier',2).click();
  assert.deepEqual(calls,['lu88Sale','lu88Sale','lu88Sale']);assert.deepEqual(tasks,['1032']);
  assert.equal(e.transport.length,0);
});

test('坏芝麻两条问答和两种头像，卡托尔与泰小戈分别续接自己的对白，旧回复失效',()=>{
  const e=environment();
  const visit=id=>{e.ctx.BoxScenes.scenes[id]=scenes[id];e.ctx.BoxScenes.load(id);e.adoptReal(savedProfile(e,{scene:id,visitOwner:''}));};
  const talk=(id,index)=>e.open(id,scenes[e.ctx.BoxGame.scene].dialogues[index]);
  visit('4');
  for(const i of [0,1]){
    talk('npc-sesame',0);const old=e.control('event2');old.click();old.onclick();
    assert.equal(e.control('npcMsg').textContent,scenes['4'].dialogues[1].text);
    e.control('event'+(i+1)).click();
    const end=scenes['4'].dialogues[2+i];assert.equal(e.control('npcMsg').textContent,end.text);
    assert.ok(e.control('npcPhoto').style.backgroundImage.includes(end.portrait));
    e.control('event1').click();assert.equal(e.dialog().style.display,'none');
  }
  talk('npc-sesame',0);const old=e.control('event1');visit('townHall2');old.onclick();assert.equal(frame(e),null);
  for(const [id,index] of [['npc-cattle',0],['npc-tiger',2]]){
    talk(id,index);e.control('event1').click();
    assert.equal(e.control('npcMsg').textContent,scenes.townHall2.dialogues[index+1].text);
    e.control('event1').click();assert.equal(e.dialog().style.display,'none');
    talk(id,index);e.control('event2').click();assert.equal(e.dialog().style.display,'none');
  }
  assert.equal(e.transport.length,0);
});
test('淘店长和月饼邀请只打开商城，不会直接购买',()=>{
  for(const [room,id,hash] of [['4','npc-sesame','#mooncake'],['mall','shopkeeper','']]){
    const e=environment();e.ctx.BoxScenes.load(room);e.adoptReal(savedProfile(e,{scene:room,visitOwner:''}));
    e.open(id,scenes[room].dialogues[0]);const control=e.control('event1');control.click();control.onclick();
    assert.equal(frame(e).src,'canvas/mall/mall.html'+hash);assert.equal(e.transport.length,0);
  }
});

test('咖啡馆的抱抱兔从任务按钮打开原 1036，和交食材、完成任务相互独立',async()=>{
 const e=environment(),tasks=[];
 e.ctx.BoxScenes.scenes.coffee=scenes.coffee;e.ctx.BoxScenes.load('coffee');
 e.adoptReal(savedProfile(e,{scene:'coffee',visitOwner:''}));
 e.ctx.BoxMissions={close(){},open(id){tasks.push(id);}};
 e.open('baobaotu',scenes.coffee.dialogues[0]);
 assert.equal(e.control('npcName').textContent,'抱抱兔');
 assert.equal(e.control('event1').textContent,'一起找珍珠');
 const old=e.control('event2');await old.click();old.onclick();
 assert.deepEqual(tasks,['1036']);assert.equal(e.transport.length,0);
});

test('Panda神的两种选择都要等魔法树屋的房间和资料就绪，旧按钮不能再次打开',async()=>{
 for(const [i,target] of [[1,'lab'],[2,'quiz']]){
   const e=environment();e.ctx.BoxScenes.scenes.treeHouse=scenes.treeHouse;e.ctx.BoxScenes.load('treeHouse');
   e.adoptReal(savedProfile(e,{scene:'treeHouse',visitOwner:''}));
   Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene:'treeHouse',server:e.profile().server}});
   e.open('pandaGod',scenes.treeHouse.dialogues[0]);
   const b=e.control('event'+i);b.click();b.onclick();assert.equal(e.transport.length,1);
   assert.equal(e.transport[0].path,'/api/session');e.ack(0,{profile:e.profile()});await flush();
   assert.equal(frame(e)?.src,'canvas/growth/index.html?v=video-787#'+target);
 }
});

test('龙嘴的魅影与 ZYN 分别引导仙菇、化石、灯塔和赶海，换图前旧按钮不重复打开',async()=>{
  for(const [index,id,targets] of [[0,'zyn',['light','tide']],[1,'meiYing',['fungus','revive']]]){
    for(const [choice,target] of targets.entries()){
      const e=environment();e.ctx.BoxScenes.scenes.mouth=scenes.mouth;e.ctx.BoxScenes.load('mouth');
      e.adoptReal(savedProfile(e,{scene:'mouth',visitOwner:''}));
      Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene:'mouth',server:e.profile().server}});
      e.open(id,scenes.mouth.dialogues[index]);const b=e.control('event'+(choice+1));
      b.click();b.onclick();assert.equal(e.transport.length,1);
      e.ack(0,{profile:e.profile()});await flush();assert.equal(frame(e)?.src,'canvas/island/index.html#'+target);
    }
  }
});

test('锦囊从昆塔山洞打开入会手册，场景未就绪、离开、旧回复均不重复开窗',async()=>{
 const e=environment(),ask=()=>{e.open('jinnang',scenes['9'].dialogues[0]);return e.control('event1');};
 e.ctx.BoxScenes.scenes['9']=scenes['9'];e.ctx.BoxScenes.load('9');
 e.adoptReal(savedProfile(e,{scene:'9',visitOwner:''}));
 const b=ask();assert.equal(b.textContent,'昆塔手册');
 b.click();b.onclick();assert.equal(e.transport.length,0);
 Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene:'9',server:e.profile().server}});
 e.event('box:online-count',{});assert.equal(e.transport[0].path,'/api/session');
 e.ack(0,{profile:e.profile()});await flush();
 assert.match(frame(e)?.src,/^canvas\/kunta-club\/index\.html/);
 const stale=ask();e.ctx.BoxScenes.load('1');stale.onclick();assert.equal(e.transport.length,1);
});

test('昆塔秘籍 · 锦囊第二项在未入会时也能翻阅，拒绝旧回复重复触发',async()=>{
 const e=environment();e.ctx.BoxScenes.scenes['9']=scenes['9'];e.ctx.BoxScenes.load('9');
 e.adoptReal(savedProfile(e,{scene:'9',visitOwner:''}));
 Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene:'9',server:e.profile().server}});
 e.open('jinnang',scenes['9'].dialogues[0]);const b=e.control('event2');
 assert.equal(b.textContent,'昆塔秘籍');b.click();b.onclick();
 assert.equal(e.transport.length,1);e.ack(0,{profile:e.profile()});await flush();
 assert.equal(frame(e)?.src,'canvas/yinwei/index.html?view=lessons#club');
});

test('三国体验从牧场小妞、密道铁甲守卫、中央车站烦不怕进入，等候本人场景落库',async()=>{
 for(const [room,id,index] of [['ranch','xiaoniu',2],['midao','ironGuard',3],['1','stationMaster',2]]){
  const e=atSecretWay(),{BoxScenes,BoxOnline}=e.ctx;
  BoxScenes.scenes[room]=scenes[room];BoxScenes.load(room);
  e.adoptReal(savedProfile(e,{scene:room,visitOwner:''}));
  e.open(id,scenes[room].dialogues[0]);
  const action=e.control('event'+index);
  assert.equal(action.textContent,'三国体验任务');
  assert.equal(e.control('event'+(index-1)).textContent,index===3?'隐卫使命':'我知道了');
  action.click();action.onclick();
  assert.equal(frame(e),null);assert.equal(e.transport.length,0);
  BoxOnline.ready=true;BoxOnline.room={scene:room,server:e.profile().server};e.event('box:online-count',{});
  assert.equal(e.transport.length,1);assert.equal(e.transport[0].path,'/api/session');
  e.ack(0,{profile:savedProfile(e,{scene:room})});await flush();
  assert.equal(frame(e)?.src,'canvas/yinwei/saga.html?v=video-233');
 }
});
test('三国体验不接受上一轮守卫对话、换场后的回包或同名 NPC',async()=>{
 const e=atSecretWay(),{BoxScenes,BoxOnline}=e.ctx;
 e.guard();const option=e.control('event3');e.answer();option.onclick();
 assert.equal(e.transport.length,0);assert.equal(frame(e),null);
 BoxOnline.ready=true;BoxOnline.room={scene:'midao',server:e.profile().server};
 e.guard();e.control('event3').click();
 BoxScenes.load('mail');e.ack(0,{profile:savedProfile(e,{scene:'midao'})});await flush();
 assert.equal(frame(e),null);e.open('xiaoniu',scenes.ranch.dialogues[0]);
 assert.equal(e.node('#dialog').querySelector('.event2'),null);
});

test('铁甲守卫附加选项和台面都先等密道连接，旧对话和别的场景不能打开弹珠台',async()=>{
  for(const byGuard of [true,false]){
    const e=atSecretWay(),{BoxOnline,BoxScenes}=e.ctx;
    e.guard();const old=e.control('event4');e.answer();old.onclick();
    assert.equal(e.transport.length,0);
    if(byGuard){
      e.guard();assert.equal(e.control('event3').textContent,'三国体验任务');
      assert.equal(e.control('event4').textContent,'霹雳弹珠');e.control('event4').click();
    }else e.ctx.onSceneHotspot('marbleGame');
    assert.equal(e.transport.length,0);
    BoxOnline.ready=true;BoxOnline.room={scene:'midao',server:e.profile().server};e.event('box:online-count',{});
    assert.equal(e.transport.length,1);assert.equal(e.transport[0].path,'/api/session');
    e.ack(0,{profile:savedProfile(e,{scene:'midao'})});await flush();
    assert.equal(frame(e)?.src,'canvas/marbles/index.html?v=video-211');
    BoxScenes.load('mail');e.ctx.onSceneHotspot('marbleGame');
    assert.equal(e.transport.length,1);
  }
});
test('银河七号的腿只提示本人已有零件；换图后丢弃查询，白日梦工厂先征求前往乐园',async()=>{
  const e=atSecretWay();
  e.guard();assert.equal(e.control('event5').textContent,'银河七号的腿');e.control('event5').click();
  const reply={profile:savedProfile(e,{scene:'midao'}),galaxy:{assembled:false,
    parts:Array.from({length:6},(_,i)=>({id:String(12021+i),owned:i===4?1:0}))}};
  assert.equal(e.transport[0].path,'/api/galaxy');e.ack(0,reply);await flush();
  assert.match(e.notices.at(-1).text,/1 \/ 3/);
  assert.match(e.notices.at(-1).text,/定位杆1、定位杆3/);
  assert.doesNotMatch(e.notices.at(-1).text,/定位杆2/);
  e.guard();e.control('event6').click();await flush();
  assert.equal(e.notices.at(-1).title,'白日梦工厂');assert.equal(e.ctx.BoxGame.currentScene,'midao');
  const count=e.notices.length;e.guard();e.control('event5').click();
  e.ctx.BoxScenes.load('mail');e.ack(1,reply);await flush();
  assert.equal(e.notices.length,count);assert.equal(e.transport.length,2);assert.equal(frame(e),null);
});

test('真正在守卫确认框上点击同意时不会被页面捕获阶段当作外部点击取消',async()=>{
  const e=atSecretWay(),{document}=e.ctx;
  const overlay=document.createElement('div'),yes=document.createElement('button');
  overlay.className='swal-overlay';overlay.append(yes);document.body.append(overlay);
  const notices=[];
  e.ctx.swal=options=>{
    notices.push(options);
    if(options.title!=='银河七号的腿')return Promise.resolve(false);
    return new Promise(resolve=>{yes.onclick=()=>resolve(true);});
  };
  e.guard();e.control('event5').click();
  e.ack(0,{profile:savedProfile(e,{scene:'midao'}),galaxy:{assembled:false,
    parts:Array.from({length:6},(_,i)=>({id:String(12021+i),owned:0}))}});
  await flush();assert.equal(notices.length,1);yes.click();await flush();
  assert.equal(notices.length,2);assert.match(notices[1].text,/头盔/);
  assert.equal(e.ctx.BoxGame.currentScene,'midao');
});

test('绿洲 MOMO · 算术战和巧借东风各有入口，到场前连点等待同一份场景确认',async()=>{
 for(const [index,label,url] of [[1,'风沙怪算术战','oasis/index.html?v=video-244#wind'],[2,'巧借东风','yinwei/saga.html?v=video-233']]){
  const e=atSecretWay(),{BoxScenes,BoxOnline}=e.ctx;
  BoxScenes.scenes.oasis=scenes.oasis;BoxScenes.load('oasis');
  e.adoptReal(savedProfile(e,{scene:'oasis',visitOwner:''}));e.ctx.onSceneHotspot('momoOasis','MOMO');
  const b=e.control('event'+index);assert.equal(b.textContent,label);b.click();b.onclick();
  assert.equal(e.transport.length,0);assert.equal(frame(e),null);
  BoxOnline.ready=true;BoxOnline.room={scene:'oasis',server:e.profile().server};e.event('box:online-count',{});
  assert.equal(e.transport.length,1);assert.equal(e.transport[0].path,'/api/session');
  e.ack(0,{profile:savedProfile(e,{scene:'oasis'})});await flush();
  assert.equal(frame(e)?.src,'canvas/'+url);
 }
});

test('市长的红旗小卫士从本人议事厅资料打开宝典，不自动交旗',async()=>{
  const e=environment();e.ctx.BoxScenes.scenes.townHall=scenes.townHall;e.ctx.BoxScenes.load('townHall');
  e.adoptReal(savedProfile(e,{scene:'townHall',visitOwner:''}));
  Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene:'townHall',server:e.profile().server}});
  e.ctx.BoxSocial.owner=null; // 议事厅是公共场景。
  e.open('mayor',scenes.townHall.dialogues[0]);
  const btn=e.control('event3');assert.equal(btn.textContent,'红旗小卫士');btn.click();btn.onclick();
  assert.equal(e.transport.length,1);assert.equal(e.transport[0].path,'/api/session');
  e.ack(0,{profile:e.profile()});await flush();
  assert.equal(frame(e)?.src,'canvas/red-flag/index.html?v=video-238');assert.equal(e.transport.length,1);
});

test('市长保留第三个红旗按钮，第四个按钮单独打开马里亚纳告急且不直接领奖',async()=>{
  const e=environment();e.ctx.BoxScenes.scenes.townHall=scenes.townHall;e.ctx.BoxScenes.load('townHall');
  e.adoptReal(savedProfile(e,{scene:'townHall',visitOwner:''}));
  Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene:'townHall',server:e.profile().server}});
  e.ctx.BoxSocial.owner=null;e.open('mayor',scenes.townHall.dialogues[0]);
  assert.equal(e.control('event3').textContent,'红旗小卫士');
  const button=e.control('event4');assert.equal(button.textContent,'马里亚纳告急');button.click();button.onclick();
  assert.equal(e.transport.length,1);assert.equal(e.transport[0].path,'/api/session');
  e.ack(0,{profile:e.profile()});await flush();
  assert.equal(frame(e)?.src,'canvas/mariana/index.html?v=video-251#mayor');assert.equal(e.transport.length,1);
});

test('毛毛虫按进度在四位伙伴处翻书，其他剧情、出生证和商城的原选项保留',async()=>{
  for(const [scene,id,step,original] of [['ballRoom','mimi',0,'新年送祝福'],['treeHouse','pandaGod',2,'寻找福蛋'],
    ['treeHouse','pandaGod',4,'残缺的木板'],['treeHouse','pandaGod',5,'合成成长剂'],
    ['5','kela',6,'出生证'],['treeHouse','pandaGod',12,'水龙神的传人'],['mall','shopkeeper',14,'淘宝贝']]){
    const e=environment();e.ctx.BoxScenes.scenes[scene]=scenes[scene];e.ctx.BoxScenes.load(scene);
    e.adoptReal(savedProfile(e,{scene,visitOwner:'',caterpillar:{step},pressTrail:5,summerStories:{plank:{step:3},mirage:{step:1}}}));
    e.ctx.BoxSocial.owner=null;Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene,server:e.profile().server}});
    const talk=()=>e.open(id,scenes[scene].dialogues[0]||{name:'咪咪美人鱼',text:'唱歌吧',buttons:[]});
    talk();const options=()=>[1,2,3,4,5,6,7].map(i=>e.control('event'+i)).filter(Boolean);
    const story=()=>options().find(b=>b.textContent==='爱美的毛毛虫');
    assert.ok(options().some(b=>b.textContent===original),original);
    if(id==='kela')assert.equal(e.control('event2').textContent,'盒子通讯员');
    if(id==='pandaGod')assert.equal(e.control('event7'),story());
    const old=story();assert.ok(old,id);talk();old.onclick();assert.equal(e.transport.length,0);
    const b=story();b.click();b.onclick();assert.deepEqual(e.transport.map(r=>r.path),['/api/session']);
    e.ack(0,{profile:e.profile()});await flush();
    assert.equal(frame(e)?.src,'canvas/caterpillar/index.html?v=video-681');
  }
});

test('单独问树叶时，克拉妈妈保留出生证，不提前提示土鱼沟采访',()=>{
  const e=environment();e.ctx.BoxScenes.scenes['5']=scenes['5'];e.ctx.BoxScenes.load('5');
  const seen=[];e.ctx.BoxSocial.owner=null;e.ctx.BoxBirth={handleHotspot:id=>{seen.push(id);return true;},close(){}};
  e.adoptReal(savedProfile(e,{scene:'5',visitOwner:'',pressTrail:0,caterpillar:{step:6}}));
  e.open('kela',scenes['5'].dialogues[0]);
  assert.equal(e.control('event1').textContent,'出生证');assert.equal(e.control('event2').textContent,'爱美的毛毛虫');
  assert.doesNotMatch(e.control('npcMsg').textContent,/土鱼沟/);e.control('event1').click();assert.deepEqual(seen,['kela']);
});

test('毛毛虫指路先到小庄和马里亚纳，等新房间同步才开下一页',async()=>{
  for(const [scene,step,to] of [['5',7,'ranch'],['ranch',8,'5'],['8',0,'ballRoom']]){
    const e=environment(),ctx=e.ctx;
    for(const key of [scene,to])ctx.BoxScenes.scenes[key]=scenes[key];
    ctx.BoxScenes.load(scene);ctx.BoxSocial.owner=null;
    e.adoptReal(savedProfile(e,{scene,visitOwner:'',caterpillar:{step},outfit:{hat:'shark'},
      inventory:{...e.profile().inventory,caps:[['10033']]}}));
    const {account,server}=e.profile();
    Object.assign(ctx.BoxOnline,{ready:true,room:{scene,server}});
    ctx.BoxGame.openCaterpillar();e.ack(0,{profile:e.profile()});await flush();
    const book=frame(e);book.setAttribute('src',book.src);book.contentWindow={};
    const loaded=[],load=ctx.BoxScenes.load.bind(ctx.BoxScenes);
    ctx.BoxScenes.load=(id,settings={})=>{loaded.push(id);load(id);settings.onReady?.();return true;};
    const travel=(destination,extra={})=>ctx.dispatchEvent({type:'message',origin:ctx.location.origin,source:book.contentWindow,
      data:{type:'box-world:journey-go',rule:'caterpillar',destination,target:{account,server,scene,...extra}}});
    travel(to,{server:server+1});travel('mine');travel(scene==='5'?'ballRoom':'ranch');
    assert.deepEqual(loaded,[]);travel(to);assert.deepEqual(loaded,[to]);
    assert.equal(e.transport.length,1);assert.ok(!frame(e));
    ctx.BoxOnline.room={scene:to,server};e.event('box:online-count');
    assert.deepEqual(e.transport.map(r=>r.path),['/api/session','/api/session']);
    e.ack(1,{profile:savedProfile(e,{scene:to})});await flush();
    assert.equal(frame(e)?.src,'canvas/caterpillar/index.html?v=video-681');
  }
});

test('克拉妈妈 · 普通点击仍直达出生证，采访环节并列两项，旧按钮不会串进下一次对话',async()=>{
  const e=environment();e.ctx.BoxScenes.scenes['5']=scenes['5'];e.ctx.BoxScenes.load('5');
  const visit=pressTrail=>e.adoptReal(savedProfile(e,{scene:'5',visitOwner:'',pressTrail}));
  const seen=[];e.ctx.BoxBirth={handleHotspot:id=>{seen.push(id);return true;},close(){}};
  const talk=()=>e.ctx.onSceneHotspot('kela','',{dialogue:scenes['5'].dialogues[0]});
  e.ctx.BoxSocial.owner=null;visit(0);talk();assert.deepEqual(seen,['kela']);
  visit(5);Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene:'5',server:e.profile().server}});
  talk();const old=e.control('event2');assert.equal(old.textContent,'盒子通讯员');
  e.control('event1').click();assert.deepEqual(seen,['kela','kela']);
  talk();old.onclick();assert.equal(e.transport.length,0);e.control('event2').click();
  assert.equal(e.transport.length,1);e.ack(0,{profile:e.profile()});await flush();
  assert.equal(frame(e)?.src,'canvas/reporters/index.html?v=video-251#kela');
});

test('市长第六个选择只在寻找五彩环时出现，不占用原来五项',async()=>{
  const e=environment();e.ctx.BoxScenes.scenes.townHall=scenes.townHall;e.ctx.BoxScenes.load('townHall');
  e.adoptReal(savedProfile(e,{scene:'townHall',visitOwner:'',summerStories:{rings:{step:1}}}));
  Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene:'townHall',server:e.profile().server}});
  e.ctx.BoxSocial.owner=null;e.open('mayor',scenes.townHall.dialogues[0]);
  assert.equal(e.control('event5').textContent,'盒子通讯员');
  const action=e.control('event6');assert.equal(action.textContent,'五彩环的秘密');action.click();action.onclick();
  assert.equal(e.transport.length,1);assert.equal(e.transport[0].path,'/api/session');
  e.ack(0,{profile:e.profile()});await flush();
  assert.equal(frame(e)?.src,'canvas/summer/index.html?v=video-305#mayor');
});

test('木板案 · 啾啾和 Panda神只在相应步骤增加调查选项，保留原来的选择',async()=>{
  for(const [scene,id,step,entry,n] of [['book','editorBird',1,'bird',3],['treeHouse','pandaGod',3,'panda',5]]){
    const e=environment();e.ctx.BoxScenes.scenes[scene]=scenes[scene];e.ctx.BoxScenes.load(scene);
    e.adoptReal(savedProfile(e,{scene,visitOwner:'',summerStories:{plank:{step}}}));
    Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene,server:e.profile().server}});
    e.ctx.BoxSocial.owner=null;e.open(id,scenes[scene].dialogues[0]);
    const action=e.control('event'+n);assert.equal(action.textContent,'残缺的木板');action.click();action.onclick();
    assert.equal(e.transport.length,1);assert.equal(e.transport[0].path,'/api/session');
    e.ack(0,{profile:e.profile()});await flush();
    assert.equal(frame(e)?.src,'canvas/casebook/index.html?v=video-303#plank-'+entry);
  }
});

test('魔法树屋 · 木板案保留第五项，寻找福蛋跟在所有原有选项后，重按和旧按钮不串任务',async()=>{
  for(const step of [0,2,3,4]){
    const e=environment();e.ctx.BoxScenes.scenes.treeHouse=scenes.treeHouse;e.ctx.BoxScenes.load('treeHouse');
    e.adoptReal(savedProfile(e,{scene:'treeHouse',visitOwner:'',summerStories:{plank:{step}}}));
    Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene:'treeHouse',server:e.profile().server}});
    e.ctx.BoxSocial.owner=null;e.open('pandaGod',scenes.treeHouse.dialogues[0]);
    const plank=step===3?e.control('event5'):null;
    if(plank)assert.equal(plank.textContent,'残缺的木板');
    const eggs=e.control(step===3?'event6':'event5');
    assert.equal(eggs.textContent,'寻找福蛋');eggs.click();eggs.onclick();plank?.onclick();
    assert.equal(e.transport.length,1);assert.equal(e.transport[0].path,'/api/session');
    e.ack(0,{profile:e.profile()});await flush();
    assert.match(frame(e)?.src,/^canvas\/panda-eggs\/index\.html\?v=video-\d+#panda$/);
    assert.equal(e.transport.length,1);assert.equal(e.profile().summerStories.plank.step,step);
  }
});

test('夏日小发明 · 奶泡泡、8P、小妞保留旧入口和任务，只有对应进度才送图',async()=>{
  for(const [scene,id,index,step,entry] of [['2','parkSnack',2,0,'snack'],['peanutplanet','inventor8p',0,1,'eight'],['ranch','xiaoniu',0,2,'calf']]){
    const e=environment();e.ctx.BoxScenes.scenes[scene]=scenes[scene];e.ctx.BoxScenes.load(scene);
    e.adoptReal(savedProfile(e,{scene,visitOwner:'',summerStories:{buzz:{step}}}));
    Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene,server:e.profile().server}});
    e.ctx.BoxSocial.owner=null;e.open(id,scenes[scene].dialogues[index]);
    const action=e.control('event3');assert.equal(action.textContent,'防蚊小妙招');action.click();action.onclick();
    assert.equal(e.transport.length,1);assert.equal(e.transport[0].path,'/api/session');
    e.ack(0,{profile:e.profile()});await flush();
    assert.equal(frame(e)?.src,'canvas/casebook/index.html?v=video-303#buzz-'+entry);
  }
});

test('每日委托 · 接取后在地瓜或小妞原选项末尾追加，重开旧按钮、双击都不代交任务',async()=>{
 for(const [scene,id,key,label,old] of [
  ['square','yambean','sweep','垃圾扫扫扫',['新年送祝福','五彩环纪念家具','帮地瓜雕刻南瓜','蜂蜜的诱惑']],
  ['ranch','xiaoniu','cow','奶牛告急',['三国体验任务','小黑妞米诺','防蚊小妙招']]
 ])for(const step of [0,1,2,3]){
  const e=environment();e.ctx.BoxScenes.scenes[scene]=scenes[scene];e.ctx.BoxScenes.load(scene);
  e.adoptReal(savedProfile(e,{scene,visitOwner:'',honeyStory:{step:2},yardStories:{sweep:2,cow:2,[key]:step},
    summerStories:{captain:{step:2},buzz:{step:2}}}));
  Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene,server:e.profile().server}});
  e.ctx.BoxSocial.owner=null;
  const talk=()=>e.open(id,scenes[scene].dialogues[0]);talk();
  assert.deepEqual(old.map((_,i)=>e.control('event'+(i+2)).textContent),old);
  const end='event'+(old.length+2),stale=e.control(end);
  if(!step){assert.ok(!stale);continue;}
  assert.equal(stale.textContent,label);talk();stale.onclick();assert.equal(e.transport.length,0);
  const action=e.control(end);action.click();action.onclick();
  assert.deepEqual(e.transport.map(r=>r.path),['/api/session']);
  e.ack(0,{profile:e.profile()});await flush();
  assert.equal(frame(e)?.src,'canvas/yard-errands/index.html?v=video-693#'+key);
  assert.equal(e.transport.length,1);assert.equal(e.profile().yardStories[key],step);
 }
});

test('地瓜只在接取后追加采蜜委托，原三条活动顺序不变，打开对话不会替玩家答应或回报',async()=>{
  for(const step of [0,1,2,3]){
    const e=environment();e.ctx.BoxScenes.scenes.square=scenes.square;e.ctx.BoxScenes.load('square');
    e.adoptReal(savedProfile(e,{scene:'square',visitOwner:'',honeyStory:step?{step}:undefined}));
    Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene:'square',server:e.profile().server}});
    const talk=()=>e.open('yambean',scenes.square.dialogues[0]);
    e.ctx.BoxSocial.owner=null;talk();
    assert.deepEqual([2,3,4].map(i=>e.control('event'+i).textContent),['新年送祝福','五彩环纪念家具','帮地瓜雕刻南瓜']);
    const old=e.control('event5');
    if(!step){assert.ok(!old);continue;}
    assert.equal(old.textContent,'蜂蜜的诱惑');talk();old.onclick();assert.equal(e.transport.length,0);
    const action=e.control('event5');action.click();action.onclick();
    assert.deepEqual(e.transport.map(r=>r.path),['/api/session']);
    e.ack(0,{profile:e.profile()});await flush();
    assert.equal(frame(e)?.src,'canvas/honey/index.html?v=video-683#yambean');
    assert.equal(e.transport.length,1);
  }
});

test('地瓜第三项领纪念家具，保留新年送祝福；双击只进一次，不直接发奖',async()=>{
  const e=environment();e.ctx.BoxScenes.scenes.square=scenes.square;e.ctx.BoxScenes.load('square');
  e.adoptReal(savedProfile(e,{scene:'square',visitOwner:''}));
  Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene:'square',server:e.profile().server}});
  e.ctx.BoxSocial.owner=null;e.open('yambean',scenes.square.dialogues[0]);
  assert.equal(e.control('event2').textContent,'新年送祝福');
  const action=e.control('event3');assert.equal(action.textContent,'五彩环纪念家具');action.click();action.onclick();
  assert.equal(e.transport.length,1);assert.equal(e.transport[0].path,'/api/session');
  e.ack(0,{profile:e.profile()});await flush();
  assert.equal(frame(e)?.src,'canvas/gala/index.html?v=video-596');
});

function atWetland(){
  const e=environment();e.ctx.BoxSocial.owner=null;
  e.ctx.BoxScenes.scenes['7']=scenes['7'];e.ctx.BoxScenes.load('7');
  e.adoptReal(savedProfile(e,{scene:'7',visitOwner:''}));
  Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene:'7',server:e.profile().server}});
  e.open('frogJump',scenes['7'].dialogues[0]);return e;
}
test('阿瓜 · 跳绳和青蛙公主保留在前两项，借还只开湿地窗口，不替玩家借出',async()=>{
  const e=atWetland();
  assert.deepEqual([1,2,3,4].map(i=>e.control('event'+i).textContent),['蛤蟆跳绳','青蛙公主','借还跳绳','踢足球']);
  const borrow=e.control('event3');borrow.click();borrow.onclick();
  assert.deepEqual(e.transport.map(r=>r.path),['/api/session']);
  e.ack(0,{profile:e.profile()});await flush();
  assert.match(frame(e)?.src,/^canvas\/jump-rope\/index\.html\?v=video-\d+$/);
  assert.equal(e.transport.length,1);
  const old=atWetland();old.control('event1').click();old.prompts[0].resolve(true);await flush();
  assert.equal(frame(old)?.src,'canvas/swf/index.html?game=frogjump');
  assert.equal(old.transport.length,0);
});
test('阿瓜 · 足球仍按原入口确认和同步，取消、离开湿地或换站不能继续',async()=>{
  for(const step of ['go','cancel','leave','station']){
    const e=atWetland(),action=e.control('event4');action.click();action.onclick();
    assert.equal(e.prompts.length,1);assert.match(e.prompts[0].options.text,/组队.*单人陪练/);
    if(step==='leave')e.ctx.BoxScenes.load('baozipu');
    if(step==='station')e.adoptReal(savedProfile(e,{server:e.profile().server+1}));
    e.prompts[0].resolve(step!=='cancel');await flush();
    if(step==='go'){
      assert.equal(e.transport[0].path,'/api/session');e.ack(0,{profile:e.profile()});await flush();
      assert.equal(frame(e)?.src,'canvas/soccer/index.html?v=video-208');
    }else{assert.equal(frame(e),null);assert.equal(e.transport.length,0);}
  }
});
test('阿瓜 · 背包跳绳先到湿地并等入场，不把点开当获胜，途中换站即取消',async()=>{
  for(const cancel of [false,true]){
    const e=environment(),api=e.ctx.BoxScenes;
    e.ctx.BoxSocial.owner=null;api.scenes['7']=scenes['7'];
    const load=api.load.bind(api);let trip;
    api.load=(room,opt)=>{trip={room,opt};return true;};
    e.ctx.BoxGame.visitRope();assert.equal(trip.room,'7');assert.equal(frame(e),null);assert.equal(e.transport.length,0);
    if(cancel)e.adoptReal(savedProfile(e,{server:e.profile().server+1}));
    assert.equal(trip.opt.beforeCommit(),!cancel);
    if(cancel)continue;
    load('7');e.adoptReal(savedProfile(e,{scene:'7',visitOwner:''}));
    Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene:'7',server:e.profile().server}});
    trip.opt.onReady();assert.equal(frame(e),null);assert.equal(e.transport[0].path,'/api/session');
    e.ack(0,{profile:e.profile()});await flush();
    assert.equal(frame(e)?.src,'canvas/swf/index.html?game=frogjump');
    assert.equal(e.transport.length,1);
  }
});

test('阿瓜的号召及雷老虎的传雷约定不覆盖原场景操作',async()=>{
  for(const [scene,id,label,stop] of [['7','frogJump','蛤蟆跳绳','agua'],['boomzone','leiTiger','我知道了','tiger']]){
    const e=environment();e.ctx.BoxScenes.scenes[scene]=scenes[scene];e.ctx.BoxScenes.load(scene);
    e.adoptReal(savedProfile(e,{scene,visitOwner:''}));
    Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene,server:e.profile().server}});
    e.ctx.BoxSocial.owner=null;e.open(id,scenes[scene].dialogues[0]);
    assert.equal(e.control('event1').textContent,label);
    const action=e.control('event2');assert.equal(action.textContent,'青蛙公主');action.click();action.onclick();
    assert.equal(e.transport.length,1);assert.equal(e.transport[0].path,'/api/session');
    e.ack(0,{profile:e.profile()});await flush();
    assert.equal(frame(e)?.src,'canvas/pond/index.html?v=video-307#'+stop);
  }
});


test('奶泡泡给雪糕铺留第四项，不占电影院和任务，不自动领取，离场不能继续点旧对话',()=>{
 const e=environment();
 let opens=0;e.ctx.BoxSundaes={open(){opens++;},close(){}};
 e.ctx.BoxScenes.load('2');e.adoptReal(savedProfile(e,{scene:'2',visitOwner:''}));
 e.ctx.BoxSocial.owner=null;
 const talk=()=>{e.open('parkSnack',scenes['2'].dialogues[2]);return e.control('event4');};
 const first=talk();assert.equal(first.textContent,'精灵雪糕铺');
 assert.equal(e.control('event1').textContent,'盒子电影院');assert.equal(e.control('event3').textContent,'防蚊小妙招');
 first.click();first.onclick();assert.equal(opens,1);
 const old=talk();e.ctx.BoxScenes.load('4');old.onclick();
 assert.equal(opens,1);assert.equal(e.transport.length,0);
});

test('端午 · 奶奶和啾啾的活动对话保留饺子会、故事和木板案入口，双击只开一次',async()=>{
  for(const [scene,id,step,entry] of [['nongshe','gourmand',0,'granny'],['book','editorBird',3,'bird']]){
    const e=environment();e.ctx.BoxScenes.scenes[scene]=scenes[scene];e.ctx.BoxScenes.load(scene);
    e.adoptReal(savedProfile(e,{scene,visitOwner:'',summerStories:{plank:{step:1},duanwu:{step}}}));
    Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene,server:e.profile().server}});
    e.ctx.BoxSocial.owner=null;e.open(id,scenes[scene].dialogues[0]);
    assert.equal(e.control('event3').textContent,step===0?'幽灵派对':'残缺的木板');
    const action=e.control('event4');assert.equal(action.textContent,'快乐过端午');action.click();action.onclick();
    assert.equal(e.transport.length,1);assert.equal(e.transport[0].path,'/api/session');
    e.ack(0,{profile:e.profile()});await flush();
    assert.equal(frame(e)?.src,'canvas/duanwu/index.html?v=video-398#'+entry);
  }
});

test('龙嘴的魅影 · 第三项密使灵哨只在本人仍在龙嘴时开页，不领物也不动原有两项',async()=>{
 for(const leave of [true,false]){
  const e=environment(),entry=scenes.mouth.dialogues[1];
  assert.deepEqual(entry.buttons,['寻找仙菇','复活图鉴','密使灵哨']);
  e.ctx.BoxScenes.scenes.mouth=scenes.mouth;e.ctx.BoxScenes.load('mouth');
  e.adoptReal(savedProfile(e,{scene:'mouth',visitOwner:''}));
  Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene:'mouth',server:e.profile().server}});
  e.open('meiYing',entry);const b=e.control('event3');
  if(leave)e.ctx.BoxScenes.load('1');
  b.onclick();b.onclick();
  if(leave){assert.equal(e.transport.length,0);continue;}
  assert.equal(e.transport.length,1);assert.equal(e.transport[0].path,'/api/session');
  e.ack(0,{profile:e.profile()});await flush();
  assert.match(frame(e)?.src,/^canvas\/envoy\/index\.html\?v=video-\d+#whistle$/);
  assert.equal(e.transport.length,1);
 }
});

test('恐龙岛的蜃景 · 延续淘店长和啾啾原按钮，追加任务，只开一次当前地点手册',async()=>{
 for(const [scene,id,step,key,n] of [['mall','shopkeeper',1,'tao',2],['mall','shopkeeper',2,'tao',2],['book','editorBird',4,'bird',5]]){
  const e=environment();e.ctx.BoxScenes.scenes[scene]=scenes[scene];e.ctx.BoxScenes.load(scene);
  e.adoptReal(savedProfile(e,{scene,visitOwner:'',summerStories:{plank:{step:1},duanwu:{step:3},mirage:{step}}}));
  Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene,server:e.profile().server}});
  e.ctx.BoxSocial.owner=null;e.open(id,scenes[scene].dialogues[0]);
  if(scene==='book'){
   assert.equal(e.control('event3').textContent,'残缺的木板');assert.equal(e.control('event4').textContent,'快乐过端午');
  }else assert.equal(e.control('event1').textContent,'淘宝贝');
  const action=e.control('event'+n);assert.equal(action.textContent,'恐龙岛的蜃景');action.click();action.onclick();
  assert.equal(e.transport.length,1);assert.equal(e.transport[0].path,'/api/session');
  e.ack(0,{profile:e.profile()});await flush();
  assert.equal(frame(e)?.src,'canvas/mirage/index.html?v=video-466#'+key);
 }
});

test('淘店长 · 保留淘宝贝和蜃景，最后一项才打开一盒币专场，双击不扣款',async()=>{
 for(const step of [0,1,2,3]){
  const scene='mall',e=environment();e.ctx.BoxScenes.scenes[scene]=scenes[scene];e.ctx.BoxScenes.load(scene);
  e.adoptReal(savedProfile(e,{scene,visitOwner:'',summerStories:{mirage:{step}}}));
  Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene,server:e.profile().server}});
  e.ctx.BoxSocial.owner=null;e.open('shopkeeper',scenes[scene].dialogues[0]);
  assert.equal(e.control('event1').textContent,'淘宝贝');
  const action=e.control('event'+([1,2].includes(step)?3:2));assert.equal(action.textContent,'1 盒币秒杀');
  action.click();action.onclick();
  assert.deepEqual(e.transport.map(r=>r.path),['/api/session']);
  e.ack(0,{profile:e.profile()});await flush();
  assert.equal(frame(e)?.src,'canvas/summer-sale/index.html?v=video-467');
 }
});

test('小黑妞米诺 · 保留小妞、咪咪、小马枪枪的其他选项，按当前一步打开手记',async()=>{
 for(const [scene,id,step] of [['ranch','xiaoniu',2],['ranch','xiaoniu',3],['ballRoom','mimi',1],['inn','xiaoma',4]]){
  const e=environment();e.ctx.BoxScenes.scenes[scene]=scenes[scene];e.ctx.BoxScenes.load(scene);
  e.adoptReal(savedProfile(e,{scene,visitOwner:'',summerStories:{buzz:{step:2},captain:{step}}}));
  Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene,server:e.profile().server}});
  e.ctx.BoxSocial.owner=null;e.open(id,scenes[scene].dialogues[0]||{name:'咪咪美人鱼',text:'唱歌吧',buttons:[]});
  const buttons=[1,2,3,4,5,6,7].map(i=>e.control('event'+i)).filter(Boolean);
  const action=buttons.find(b=>b.textContent==='小黑妞米诺');
  assert.ok(action,scene);assert.ok(buttons.some(b=>b.textContent===({ranch:'防蚊小妙招',inn:'我要住店',ballRoom:'新年送祝福'})[scene]));
  action.click();action.onclick();assert.equal(e.transport.length,1);assert.equal(e.transport[0].path,'/api/session');
  e.ack(0,{profile:e.profile()});await flush();
  assert.equal(frame(e)?.src,'canvas/captain/index.html?v=video-469#'+id);
 }
});

test('抱抱兔与咪咪 · 接下委托才出现三选一，保留新年送祝福和队长任务',async()=>{
 for(const scene of ['coffee','ballRoom']){
  const e=environment(),rabbit=scene==='coffee';e.ctx.BoxScenes.scenes[scene]=scenes[scene];e.ctx.BoxScenes.load(scene);
  e.adoptReal(savedProfile(e,{scene,visitOwner:'',pearlHunt:{phase:'select'},summerStories:{captain:{step:1}}}));
  Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene,server:e.profile().server}});
  e.ctx.BoxSocial.owner=null;
  e.open(rabbit?'baobaotu':'mimi',rabbit?scenes.coffee.dialogues.find(x=>x.name==='抱抱兔'):{name:'咪咪美人鱼',text:'来吧',buttons:[]});
  const buttons=[1,2,3,4,5,6,7].map(i=>e.control('event'+i)).filter(Boolean);
  const action=buttons.find(b=>b.textContent===(rabbit?'一起找珍珠':'找珍珠'));
  assert.ok(action,scene);if(!rabbit)for(const title of ['小黑妞米诺','新年送祝福'])assert.ok(buttons.some(b=>b.textContent===title));
  action.click();action.onclick();assert.equal(e.transport.length,1);
  e.ack(0,{profile:e.profile()});await flush();
  assert.equal(frame(e)?.src,'canvas/pearls/index.html?v=video-472#'+(rabbit?'rabbit':'mimi'));
 }
});

test('帮地瓜雕刻南瓜在第四项，双击只核对一次广场位置，迟到回包不能换人开工',async()=>{
  for(const change of [false,true]){
    const e=environment();e.ctx.BoxScenes.scenes.square=scenes.square;e.ctx.BoxScenes.load('square');
    e.adoptReal(savedProfile(e,{scene:'square',visitOwner:''}));
    Object.assign(e.ctx.BoxOnline,{ready:true,room:{scene:'square',server:e.profile().server}});
    e.ctx.BoxSocial.owner=null;e.open('yambean',scenes.square.dialogues[0]);
    assert.deepEqual([2,3,4].map(i=>e.control('event'+i).textContent),['新年送祝福','五彩环纪念家具','帮地瓜雕刻南瓜']);
    const button=e.control('event4'),p=e.profile();
    button.click();button.onclick();
    assert.deepEqual(e.transport.map(x=>x.path),['/api/session']);
    if(change)e.adoptReal({...p,account:'other-player'});
    e.ack(0,{profile:p});await flush();
    if(change)assert.ok(!frame(e));
    else assert.equal(frame(e)?.src,'canvas/pumpkin/index.html?v=video-622');
    assert.equal(e.transport.length,1);
  }
});
