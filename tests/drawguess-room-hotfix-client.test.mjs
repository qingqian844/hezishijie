import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { randomUUID, createHash } from 'node:crypto';

const directory = new URL('../public/legacy/canvas/drawAndGuess/', import.meta.url);
const read = name => fs.readFileSync(new URL(name, directory), 'utf8');
const flush = async () => { for (let i = 0; i < 7; i++) await new Promise(setImmediate); };
function target(object = {}) {
  const handlers = new Map();
  return Object.assign(object, {
    addEventListener(type, fn) { const rows = handlers.get(type) || []; rows.push(fn); handlers.set(type, rows); },
    removeEventListener(type, fn) { handlers.set(type, (handlers.get(type) || []).filter(row => row !== fn)); },
    dispatchEvent(event) { for (const fn of [...(handlers.get(event.type) || [])]) fn(event); },
    fire(type, detail = {}) { this.dispatchEvent({ type, detail, preventDefault() {}, stopPropagation() {}, ...detail }); }
  });
}
function harness({ renderer = true, wear = false, standalone = false, authenticated = true, adapterSource = process.env.DRAWGUESS_CLIENT_ADAPTER_SOURCE ? fs.readFileSync(process.env.DRAWGUESS_CLIENT_ADAPTER_SOURCE, 'utf8') : read('online-room.js') } = {}) {
  let now = 100000, sequence = 0, clears = 0, strokes = 0, roomList = [];
  const timers = new Map(), requests = [], elements = new Map(), writes = [], messages = [];
  const context2d = new Proxy({ clearRect() { clears++; }, stroke() { strokes++; }, fill() { strokes++; }, fillStyle: '#FFBF0C' }, { get: (o, key) => o[key] ?? (() => {}), set: (o, key, value) => (o[key] = value, true) });
  class Element {
    constructor(tag = 'div') {
      target(this); this.tagName = tag.toUpperCase(); this.children = []; this.dataset = {}; this.style = { setProperty(key, value) { this[key] = value; } }; this.attributes = {}; this.className = ''; this.isConnected = true; this.hidden = false; this.disabled = false; this.value = ''; this._html = ''; this.textContent = '';
      this.classList = { add: (...names) => { this.className = [...new Set([...this.className.split(/\s+/).filter(Boolean), ...names])].join(' '); }, remove: (...names) => { this.className = this.className.split(/\s+/).filter(name => !names.includes(name)).join(' '); }, contains: name => this.className.split(/\s+/).includes(name), toggle: (name, on) => { on = on === undefined ? !this.classList.contains(name) : on; this.classList[on ? 'add' : 'remove'](name); return on; } };
    }
    appendChild(child) { child.parentNode = child.parentElement = this; this.children.push(child); return child; }
    removeChild(child) { this.children = this.children.filter(row => row !== child); child.isConnected = false; }
    get firstChild() { return this.children[0]; } get lastElementChild() { return this.children.at(-1); }
    set innerHTML(value) { this._html = String(value); this.children.forEach(row => { row.isConnected = false; }); this.children = []; }
    get innerHTML() { return this._html; }
    setAttribute(key, value) { this.attributes[key] = String(value); } getAttribute(key) { return this.attributes[key] ?? null; }
    querySelector(selector) {
      if(wear&&selector==='.ava'){
        if(!this.avatar){
          this.avatar=new Element();
          this.avatar.className=this.innerHTML.match(/^<div class="(ava[^"]*)"/)?.[1]||'ava';
        }
        return this.avatar;
      }
      return null;
    }
    getContext() { return context2d; } setPointerCapture() {} getBoundingClientRect() { return { left: 0, top: 0, width: 478, height: 356 }; }
    click() { if (!this.disabled && !this.hidden) this.fire('click'); }
  }
  const el = id => { if (!elements.has(id)) elements.set(id, Object.assign(new Element(id === 'board' ? 'canvas' : 'div'), { id })); return elements.get(id); };
  const tools = ['black', 'red', 'green', 'purple', 'eraser'].map((key, i) => { const row = new Element('button'); row.dataset = { key, pen: ['#33291A', '#C0331F', '#5A8F1E', '#4A3A9B'][i] }; if (key === 'eraser') row.classList.add('eraser'); return row; });
  const document = { createElement: tag => new Element(tag), getElementById: el, querySelectorAll: selector => selector === '.tool' ? tools : [], body: new Element('body') };
  let profile = authenticated ? { account: '1187248', server: 1, scene: 'coffee2', revision: 10 } : null;
  const host = target({ document: {}, BoxScenes: { current: 'coffee2' }, BoxAPI: { getProfile: () => profile }, postMessage: data => messages.push(data) });
  class ClientDate extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } }
  const context = target({ document, console, Date: ClientDate, Math, URL, URLSearchParams, AbortController, Set, Map, Promise, crypto: { randomUUID }, innerWidth: 1024, innerHeight: 645,
    CustomEvent: class { constructor(type, options = {}) { this.type = type; this.detail = options.detail; } }, location: { origin: 'http://isolated-drawguess.invalid', search: '' },
    localStorage: { getItem: () => JSON.stringify({ uid: 'forged-id', name: '伪造名', skin: '#FF0000' }), setItem: (key, value) => writes.push({ key, value }) },
    setTimeout(fn, delay = 0) { timers.set(++sequence, { fn, at: now + delay }); return sequence; }, clearTimeout: id => timers.delete(id),
    setInterval(fn, delay) { timers.set(++sequence, { fn, at: now + delay, interval: delay }); return sequence; }, clearInterval: id => timers.delete(id),
    fetch(url, options = {}) {
      return new Promise((resolve, reject) => {
        const row = { url, options, body: options.body === undefined ? undefined : JSON.parse(options.body), done: false,
          resolve(data, status = 200) { if (this.done) return; this.done = true; resolve({ ok: status >= 200 && status < 300, status, json: async () => structuredClone(data) }); },
          reject(error = Error('network unavailable')) { if (this.done) return; this.done = true; reject(error); } };
        requests.push(row); if (url === '/api/drawguess/rooms') row.resolve({ cap: 6, list: roomList, now });
      });
    }
  });
  context.window = context; context.parent = standalone ? context : host;
  const frame = new Element('iframe'); frame.setAttribute('src', '/legacy/canvas/drawAndGuess/index.html'); frame.contentWindow = context; frame.contentDocument = document;
  context.frameElement = standalone ? null : frame;
  const scope = vm.createContext(context);
  // Browser WindowProxy identity is the context's global proxy, not Node's wrapper.
  frame.contentWindow = vm.runInContext('window', scope);
  vm.runInContext(fs.readFileSync(new URL('../public/legacy/local-api.js', import.meta.url), 'utf8'), scope, { filename: 'local-api.js' });
  if (standalone && profile) context.BoxAPI.adopt(profile);
  vm.runInContext(adapterSource, scope, { filename: 'online-room.js' });
  if (renderer) { vm.runInContext(read('local-room.js'), scope, { filename: 'local-room.js' }); vm.runInContext(read('drawguess.js'), scope, { filename: 'drawguess.js' }); }
  const run = async ms => {
    now += ms;
    for (let pass = 0; pass < 5; pass++) {
      const due = [...timers].filter(([, value]) => value.at <= now).sort((a, b) => a[1].at - b[1].at);
      if (!due.length) break;
      for (const [id, value] of due) { if (!timers.has(id)) continue; timers.delete(id); if (value.interval) timers.set(id, { ...value, at: now + value.interval }); void value.fn(); }
      await flush();
    }
  };
  const pending = fragment => requests.find(row => !row.done && row.url.includes(fragment));
  const self = { uid: '1187248', name: '真实盒友', skin: '#FFBF0C', dress: 'default' };
  const player = (uid = self.uid, owner = true) => ({ uid, name: uid === self.uid ? self.name : '朋友', owner, ai: false, skin: '#FFBF0C', dress: 'default', gscore: 0 });
  const state = (extra = {}) => ({ room: '1234', roomId: '11111111-1111-4111-8111-111111111111', memberId: '22222222-2222-4222-8222-222222222222', revision: 1, phase: 'waiting', locked: false, drawer: null, drawerName: '', hint: '', endsAt: 0, round: 0, total: 0, players: [player()], now, ...extra });
  const envelope = (saved = state(), extra = {}) => ({ self, state: saved, events: [], cursor: 0, reset: true, closed: null, now, ...extra });
  return { context, host, frame, document, el, tools, requests, writes, messages, run, pending, player, state, envelope, self,
    setRooms(value) { roomList = value; },
    get clears() { return clears; }, get strokes() { return strokes; }, get now() { return now; },
    setProfile(value, event = true) { profile = value; if (standalone) context.BoxAPI.adopt(value); else if (event) host.fire('box:profile', value); }, get profile() { return profile; },
    async start() { el('startBtn').click(); await run(0); },
    async create(extra = {}) { el('createRoom').click(); await flush(); const row = pending('/action'); assert.ok(row); row.resolve(envelope(state(extra))); await flush(); return row; },
    async poll(saved = state(), extra = {}) { await run(500); const row = pending('/state'); assert.ok(row); row.resolve(envelope(saved, { reset: false, ...extra })); await flush(); return row; }
  };
}

test('default actual renderer uses online directory and four-digit join; request contains no forged identity', async () => {
  const h = harness(); await h.start(); assert.equal(h.el('inviteAi').hidden, true); assert.equal(h.el('roundHelp').hidden, true);
  assert.ok(h.requests.some(row => row.url === '/api/drawguess/rooms')); assert.match(h.el('ribbonText').textContent, /联网大厅/);
  h.el('roomSearch').value = '12'; h.el('joinNum').click(); await flush(); assert.equal(h.pending('/action'), undefined); assert.match(h.el('toast').textContent, /四位/);
  h.el('roomSearch').value = '1234'; h.el('joinNum').click(); await flush(); const join = h.pending('/action');
  assert.deepEqual(Object.keys(join.body).sort(), ['action', 'requestId', 'room', 'since']); assert.equal(join.body.action, 'join'); assert.equal(join.options.credentials, 'same-origin'); assert.equal(join.options.cache, 'no-store');
  join.resolve(h.envelope(h.state({ players: [h.player('friend'), h.player(h.self.uid, false)] }))); await flush();
  assert.equal(h.el('lobbyPanel').classList.contains('show'), false); assert.equal(h.el('roomNum').textContent, '1234'); assert.equal(h.el('roomOcc').textContent, '2/6 人'); assert.equal(h.writes.length, 0);
});

test('create is single-flight and authoritative identity enables drawing; round credentials accompany writes', async () => {
  const h = harness(); await h.start(); h.el('createLocked').checked = true; h.el('createRoom').click(); h.el('createRoom').click(); await flush();
  const post = h.pending('/action'); assert.equal(h.requests.filter(row => row.body?.action === 'create').length, 1); assert.deepEqual(Object.keys(post.body).sort(), ['action', 'locked', 'requestId', 'since']); assert.equal(post.body.locked, true);
  const saved = h.state({ phase: 'drawing', drawer: h.self.uid, round: 1, total: 4, answer: '太阳', hint: '自然 · 2 个字', players: [h.player(), h.player('friend', false)] });
  post.resolve(h.envelope(saved)); await flush(); assert.equal(h.el('wordText').textContent, '太阳'); h.el('wordOk').click();
  h.el('board').fire('pointerdown', { pointerId: 1, clientX: 20, clientY: 30, buttons: 1 }); h.el('board').fire('pointerup', { pointerId: 1 }); await flush();
  const stroke = h.pending('/action'); assert.equal(stroke.body.action, 'stroke'); assert.equal(stroke.body.round, 1); assert.equal(stroke.body.roomId, saved.roomId); assert.equal(stroke.body.memberId, saved.memberId); assert.equal('uid' in stroke.body, false);
});

test('automatic polling appends confirmed peer strokes without clearing or rebuilding identical player cards', async () => {
  const h = harness(); await h.start(); await h.create({ phase: 'drawing', drawer: 'friend', round: 1, players: [h.player(), h.player('friend', false)] });
  const clears = h.clears, card = h.el('players').children[0];
  await h.poll(h.state({ phase: 'drawing', drawer: 'friend', round: 1, revision: 2, players: [h.player(), h.player('friend', false)] }), { cursor: 1, events: [{ id: 1, name: 'dg:stroke', data: { uid: 'friend', pts: [[1, 2], [3, 4]], color: '#33291A', size: 7 } }] });
  assert.equal(h.clears, clears); assert.equal(h.strokes, 1); assert.equal(h.el('players').children[0], card);
  await h.poll(h.state({ phase: 'drawing', drawer: 'friend', round: 1, revision: 2, players: [h.player(), h.player('friend', false)] }), { cursor: 1, events: [{ id: 1, name: 'dg:stroke', data: { uid: 'friend', pts: [[1, 2], [3, 4]] } }] });
  assert.equal(h.strokes, 1); assert.equal(h.clears, clears);
});

test('private answer opens once per round and is cleared when the viewer becomes a guesser', async () => {
  const h = harness(); await h.start(); const saved = h.state({ phase: 'drawing', drawer: h.self.uid, round: 1, answer: '太阳', players: [h.player(), h.player('friend', false)] }); await h.create(saved);
  assert.equal(h.el('wordModal').classList.contains('show'), true); h.el('wordOk').click(); await h.poll(saved); assert.equal(h.el('wordModal').classList.contains('show'), false);
  await h.poll({ ...saved, round: 2, revision: 2, answer: '房子' }); assert.equal(h.el('wordModal').classList.contains('show'), true); assert.equal(h.el('wordText').textContent, '房子');
  await h.poll({ ...saved, round: 3, revision: 3, drawer: 'friend', answer: undefined }); assert.equal(h.el('wordModal').classList.contains('show'), false); assert.doesNotMatch(h.el('ribbonText').textContent, /太阳|房子/);
});

test('lost create response is never retried; read-only membership recovery adopts the confirmed room', async () => {
  const h = harness(); await h.start(); h.el('createRoom').click(); await flush(); h.pending('/action').reject(); await flush(); h.el('createRoom').click(); await flush();
  assert.equal(h.requests.filter(row => row.body?.action === 'create').length, 1); await h.run(500); const get = h.pending('/state'); assert.equal(get.url, '/api/drawguess/state?since=0'); get.resolve(h.envelope()); await flush();
  assert.equal(h.el('roomNum').textContent, '1234'); assert.equal(h.el('lobbyPanel').classList.contains('show'), false); assert.equal(h.requests.filter(row => row.body?.action === 'create').length, 1);
});

test('leave aborts an old poll and cannot let its late response re-enter the room; reopen is a fresh member', async () => {
  const h = harness(); await h.start(); await h.create(); await h.run(500); const old = h.pending('/state'); h.el('leaveBtn').click(); await flush(); const leave = h.pending('/action'); assert.equal(leave.body.action, 'leave'); assert.equal(old.options.signal.aborted, true);
  old.resolve(h.envelope(h.state({ revision: 4 }))); await flush(); assert.equal(h.el('lobbyPanel').classList.contains('show'), true);
  leave.resolve(h.envelope(null)); await flush(); h.el('roomSearch').value = '1234'; h.el('joinNum').click(); await flush(); const join = h.pending('/action'); assert.equal(join.body.action, 'join'); join.resolve(h.envelope(h.state({ memberId: '33333333-3333-4333-8333-333333333333' }))); await flush(); assert.equal(h.el('lobbyPanel').classList.contains('show'), false);
});

test('account/server/scene/logout and iframe replacement invalidate outstanding responses, including account ABA', async () => {
  for (const change of ['accountABA', 'server', 'scene', 'logout', 'frame', 'hidden']) {
    const h = harness(); await h.start(); h.el('createRoom').click(); await flush(); const post = h.pending('/action'); const before = h.profile;
    if (change === 'accountABA') { h.setProfile({ ...before, account: '9999999' }); h.setProfile(before); }
    if (change === 'server') h.setProfile({ ...before, server: 2 });
    if (change === 'scene') { h.host.BoxScenes.current = 'home'; h.host.fire('box:scenechanged'); }
    if (change === 'logout') h.host.fire('box:logout');
    if (change === 'frame') h.frame.contentDocument = {};
    if (change === 'hidden') h.frame.hidden = true;
    post.resolve(h.envelope()); await flush(); assert.equal(h.el('lobbyPanel').classList.contains('show'), true, change); assert.equal(h.el('roomNum').textContent, '', change); assert.equal(h.writes.length, 0, change);
  }
});

test('unknown write recovers from snapshot, not a duplicate POST; different room/member generation is rejected', async () => {
  const h = harness(); await h.start(); await h.create(); h.el('lockBtn').click(); await flush(); const lock = h.pending('/action'); assert.equal(lock.body.revision, 1); lock.reject(); await flush(); h.el('lockBtn').click(); await flush(); assert.equal(h.requests.filter(row => row.body?.action === 'lock').length, 1);
  await h.run(500); const get = h.pending('/state'); assert.match(get.url, /since=0/); get.resolve(h.envelope(h.state({ revision: 2, locked: true }))); await flush(); assert.equal(h.el('lockBtn').textContent, '开门');
  await h.poll(h.state({ roomId: '44444444-4444-4444-8444-444444444444', memberId: '55555555-5555-4555-8555-555555555555', revision: 3 })); assert.equal(h.el('lobbyPanel').classList.contains('show'), true);
});

test('reset snapshot replays confirmed board once, stale revisions do not undo lock, and retraction edits the existing line', async () => {
  const h = harness(); await h.start(); await h.create({ revision: 3, locked: true }); const before = h.clears;
  await h.poll(h.state({ revision: 4, locked: true, strokes: [{ uid: 'friend', pts: [[1, 1], [2, 2]] }] }), { reset: true, cursor: 3, events: [{ id: 1, name: 'dg:stroke', data: { uid: 'friend', pts: [[1, 1], [2, 2]] } }, { id: 2, name: 'dg:chat', data: { id: 'message-1', uid: 'friend', name: '朋友', text: '你好' } }, { id: 3, name: 'dg:retracted', data: { id: 'message-1' } }] });
  assert.equal(h.clears, before + 1); assert.equal(h.strokes, 1); assert.equal(h.el('chat').lastElementChild.textContent, '[内容已撤回]');
  await h.poll(h.state({ revision: 2, locked: false }), { cursor: 3 }); assert.equal(h.el('lockBtn').textContent, '开门');
});

test('AI practice is explicit and retains the unchanged local adapter; returning online leaves no local room listed', async () => {
  const h = harness(); await h.start(); const count = h.requests.length; h.el('roomMode').click(); await h.run(0); assert.equal(h.el('inviteAi').hidden, false); assert.match(h.el('modeTip').textContent, /单浏览器/);
  h.el('createRoom').click(); await h.run(0); assert.match(h.el('roomNum').textContent, /^\d{4}$/); assert.equal(h.requests.length, count); h.el('roomMode').click(); await h.run(0); assert.equal(h.el('inviteAi').hidden, true); assert.equal(h.el('lobbyPanel').classList.contains('show'), true);
  assert.equal(createHash('sha256').update(read('local-room.js')).digest('hex'), '8bc01ea5aa5815b7522de66834e419a921392a0a4429e2cadba611c69df0a8be');
});

test('close sends one scoped best-effort leave, aborts pending reads, and does not post old actions after close', async () => {
  const h = harness(); await h.start(); await h.create(); await h.run(500); const get = h.pending('/state'); h.el('closeBtn').click(); h.el('closeBtn').click(); await flush();
  const leaving = h.requests.filter(row => row.options.keepalive); assert.equal(leaving.length, 1); assert.equal(leaving[0].body.action, 'leave'); assert.equal(leaving[0].body.memberId, '22222222-2222-4222-8222-222222222222'); assert.equal(get.options.signal.aborted, true);
  get.resolve(h.envelope()); await h.run(3000); assert.equal(h.requests.filter(row => row.options.keepalive).length, 1); assert.equal(h.el('startPanel').classList.contains('hide'), false);
});

test('standalone page waits for authenticated session and never adopts a response after its frame/account becomes stale', async () => {
  const h = harness({ standalone: true, authenticated: false }); await h.start(); const session = h.pending('/api/session'); assert.ok(session); assert.equal(h.requests.some(row => row.url.includes('/rooms')), false);
  session.resolve({ profile: { account: '1187248', server: 1, scene: 'coffee2', revision: 1 } }); await flush(); assert.ok(h.requests.some(row => row.url.endsWith('/rooms')));
  const embedded = harness({ authenticated: false }); await embedded.start(); const old = embedded.pending('/api/session'); embedded.frame.isConnected = false; old.resolve({ profile: { account: '1187248', revision: 1 } }); await flush(); assert.equal(embedded.writes.length, 0); assert.equal(embedded.requests.length, 1);
});

test('401 during room polling closes the current view and stops polling without adopting supplied profile', async () => {
  const h = harness(); await h.start(); await h.create(); await h.run(500); h.pending('/state').resolve({ message: '请重新登录', profile: { account: '9999999', revision: 999 } }, 401); await flush();
  assert.equal(h.el('lobbyPanel').classList.contains('show'), true); assert.match(h.el('toast').textContent, /登录/); const count = h.requests.length; await h.run(10000); assert.equal(h.requests.length, count); assert.equal(h.writes.length, 0);
});

test('network read failure only polls again; no create/join/stroke replay; leaving the same account scene sends scoped cleanup', async () => {
  const h = harness(); await h.start(); await h.create(); await h.run(500); h.pending('/state').reject(); await flush(); assert.match(h.el('ribbonText').textContent, /连接中断/);
  await h.run(500); h.pending('/state').resolve(h.envelope(h.state(), { reset: false })); await flush(); assert.equal(h.requests.filter(row => row.body?.action === 'create').length, 1); assert.equal(h.requests.filter(row => ['join', 'stroke'].includes(row.body?.action)).length, 0);
  h.host.BoxScenes.current = 'home'; h.host.fire('box:scenechanged'); await flush(); assert.equal(h.requests.filter(row => row.options.keepalive).length, 1); assert.equal(h.requests.find(row => row.options.keepalive).body.memberId, '22222222-2222-4222-8222-222222222222');
});

test('authoritative clear waits for the response and a locked/full room row cannot submit a join', async () => {
  const h = harness(); await h.start(); await h.create({ phase: 'drawing', drawer: h.self.uid, round: 1, answer: '太阳' }); h.el('wordOk').click(); const before = h.clears; h.el('clearBtn').click(); await flush(); assert.equal(h.clears, before);
  const clear = h.pending('/action'); assert.deepEqual(Object.keys(clear.body).sort(), ['action', 'memberId', 'requestId', 'room', 'roomId', 'round', 'since']); clear.resolve(h.envelope(h.state({ phase: 'drawing', drawer: h.self.uid, round: 1, answer: '太阳', revision: 2 }), { reset: false, cursor: 1, events: [{ id: 1, name: 'dg:cleared', data: {} }] })); await flush(); assert.equal(h.clears, before + 1);
  // Actual room rows use the same renderer callback as automatic list polling.
  h.el('leaveBtn').click(); await flush(); h.pending('/action').resolve(h.envelope(null)); await flush();
  h.setRooms([{ num: '4567', humans: 1, cap: 6, locked: true }, { num: '4568', humans: 6, cap: 6, locked: false }]); await h.run(2000);
  assert.equal(h.el('roomList').children.length, 2); h.el('roomList').children[0].click(); h.el('roomList').children[1].click(); await flush();
  assert.equal(h.requests.filter(row => row.body?.action === 'join').length, 0);
});

test('coalesced captured strokes are bounded to the real server 128-point contract with continuous chunks', async () => {
  const h = harness(); await h.start(); const saved = h.state({ phase: 'drawing', drawer: h.self.uid, round: 1, answer: '太阳' }); await h.create(saved); h.el('wordOk').click();
  h.el('board').fire('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, buttons: 1 });
  h.el('board').fire('pointermove', { pointerId: 1, clientX: 600, clientY: -20, buttons: 1, getCoalescedEvents: () => Array.from({ length: 280 }, (_, i) => ({ clientX: i * 3, clientY: i - 20 })) });
  h.el('board').fire('pointerup', { pointerId: 1 }); await flush();
  const chunks = [];
  while (h.pending('/action')) { const row = h.pending('/action'); assert.equal(row.body.action, 'stroke'); assert.ok(row.body.pts.length >= 2 && row.body.pts.length <= 128); assert.ok(row.body.pts.every(([x, y]) => x >= 0 && x <= 478 && y >= 0 && y <= 356)); chunks.push(row.body.pts); row.resolve(h.envelope(saved, { reset: false, cursor: chunks.length })); await flush(); }
  assert.ok(chunks.length >= 3); for (let i = 1; i < chunks.length; i++) assert.deepEqual(chunks[i][0], chunks[i - 1].at(-1));
});

test('queued old-round strokes never acquire a later round token when another poll advances the game', async () => {
  const h = harness(); await h.start(); const saved = h.state({ phase: 'drawing', drawer: h.self.uid, round: 1, answer: '太阳' }); await h.create(saved); h.el('wordOk').click();
  const draw = x => { h.el('board').fire('pointerdown', { pointerId: 1, clientX: x, clientY: 10, buttons: 1 }); h.el('board').fire('pointerup', { pointerId: 1 }); };
  draw(10); draw(20); await flush(); const old = h.pending('/action'); await h.poll({ ...saved, round: 2, revision: 2, answer: '房子' }, { cursor: 2 }); old.resolve(h.envelope(saved, { reset: false, cursor: 1 })); await flush();
  assert.equal(h.requests.filter(row => row.body?.action === 'stroke').length, 1); assert.equal(h.el('wordText').textContent, '房子');
});

test('an uncertain write still permits one explicit scoped leave and cannot reopen the departed view', async () => {
  const h = harness(); await h.start(); await h.create(); h.el('lockBtn').click(); await flush(); h.pending('/action').reject(); await flush(); h.el('leaveBtn').click(); await flush();
  const leave = h.pending('/action'); assert.equal(leave.body.action, 'leave'); leave.resolve(h.envelope(null)); await flush(); await h.run(2000); assert.equal(h.el('lobbyPanel').classList.contains('show'), true); assert.equal(h.requests.filter(row => row.body?.action === 'lock').length, 1);
});

test('bootstrap session response cannot overwrite an intervening authenticated account or ABA profile', async () => {
  for (const scenario of ['standalone-change', 'standalone-ABA', 'parent-change', 'parent-ABA']) {
    const standalone = scenario.startsWith('standalone'), h = harness({ standalone, authenticated: false }); await h.start(); const old = h.pending('/api/session');
    const current = { account: '9999999', revision: 2, server: 2, scene: 'coffee2' };
    h.setProfile(current); if (scenario.endsWith('ABA')) h.setProfile({ ...current, account: '1187248', revision: 3, server: 1 });
    assert.equal(old.options.signal.aborted, true, scenario + ' cancels the bootstrap read immediately');
    const before = h.context.BoxAPI.getProfile(), writes = h.writes.length; old.resolve({ profile: { account: '1187248', revision: 999, server: 1, scene: 'coffee2' } }); await h.run(5000);
    assert.equal(h.context.BoxAPI.getProfile(), before, scenario); assert.equal(h.writes.length, writes, scenario); assert.equal(h.requests.some(row => row.url.includes('/rooms')), false, scenario); assert.equal(h.el('lobbyPanel').classList.contains('show'), true, scenario);
  }
});

test('renderer optional player title stays empty online and preserves the existing local practice title', async () => {
  const h = harness(); await h.start(); await h.create();
  const online = h.el('players').children[0];
  assert.equal(h.player().title, undefined, 'fixture uses actual online identity fields, with no invented title');
  assert.doesNotMatch(online.innerHTML, /undefined/);
  assert.match(online.innerHTML, /<div class="title"><\/div>/, 'missing optional title keeps the existing slot empty');
  assert.match(online.innerHTML, /真实盒友/); assert.match(online.innerHTML, /本局：0 分/);
  h.el('roomMode').click(); await h.run(0); h.el('createRoom').click(); await h.run(0);
  const practice = h.el('players').children[0];
  assert.match(practice.innerHTML, /<div class="title">小画家<\/div>/, 'actual unchanged LocalDrawRoom title remains visible');
  assert.doesNotMatch(practice.innerHTML, /undefined/);
});

test('snapshot history restores chat once across rejoin and recovery, with no obsolete over or lock interaction', async () => {
  const h = harness(); await h.start(); const waiting = h.state({ players: [h.player(), h.player('friend', false)] }); await h.create(waiting);
  const panel = h.el('overPanel'), add = panel.classList.add; let openings = 0;
  panel.classList.add = (...names) => { if (names.includes('show')) openings++; return add(...names); };
  const history = [
    { id: 1, name: 'dg:chat', data: { id: 'old-chat-1', kind: 'sys', text: '朋友进入了房间' } },
    { id: 2, name: 'dg:over', data: { rounds: 4, board: [{ uid: h.self.uid, name: '甲', gscore: 55, rank: 1 }, { uid: 'friend', name: '乙', gscore: 40, rank: 2 }] } },
    { id: 3, name: 'dg:chat', data: { id: 'old-chat-2', kind: 'sys', text: '第一轮开始' } },
    { id: 4, name: 'dg:locked', data: { on: true } }
  ];
  await h.poll(waiting, { reset: true, cursor: 4, events: history });
  assert.equal(openings, 0, 'historical over never invokes the actual result renderer'); assert.equal(panel.classList.contains('show'), false);
  assert.equal(h.el('chat').children.length, 2); assert.equal(h.el('lockBtn').textContent, '锁门'); assert.doesNotMatch(h.el('toast').textContent, /门反锁了/);
  h.el('leaveBtn').click(); await flush(); h.pending('/action').resolve(h.envelope(null)); await flush();
  h.el('roomSearch').value = '1234'; h.el('joinNum').click(); await flush(); h.pending('/action').resolve(h.envelope(h.state({ ...waiting, memberId: '33333333-3333-4333-8333-333333333333' }), { reset: true, cursor: 4, events: history })); await flush();
  assert.equal(h.el('chat').children.length, 2, 'new membership reconstructs a single history instead of appending it twice');
  await h.poll(h.state({ ...waiting, memberId: '33333333-3333-4333-8333-333333333333' }), { reset: true, cursor: 4, events: history });
  assert.equal(h.el('chat').children.length, 2, 'since0 recovery also restores one copy'); assert.equal(openings, 0);
});

test('snapshot history follows current waiting/drawing/result/over phase and keeps only the current latest result', async () => {
  for (const phase of ['waiting', 'drawing', 'result', 'over']) {
    const h = harness(); await h.start(); await h.create(); const panel = h.el('overPanel'), add = panel.classList.add; let openings = 0;
    panel.classList.add = (...names) => { if (names.includes('show')) openings++; return add(...names); };
    const saved = h.state({ phase, round: 4, total: 4, drawer: phase === 'drawing' ? 'friend' : null, hint: phase === 'result' ? '太阳' : '', players: [{ ...h.player(), gscore: 12 }, { ...h.player('friend', false), gscore: 20 }], strokes: [{ uid: 'friend', pts: [[1, 1], [2, 2]] }] });
    const events = [{ id: 1, name: 'dg:over', data: { rounds: 4, board: [{ uid: h.self.uid, name: 'OLD', gscore: 55, rank: 1 }] } },
      { id: 2, name: 'dg:chat', data: { id: 'message-current', uid: 'friend', name: '乙', text: '新局消息' } },
      { id: 3, name: 'dg:over', data: { rounds: 4, board: [{ uid: h.self.uid, name: 'CURRENT', gscore: 12, rank: 2 }, { uid: 'friend', name: '乙', gscore: 20, rank: 1 }] } }];
    await h.poll(saved, { reset: true, cursor: 3, events });
    assert.equal(openings, phase === 'over' ? 1 : 0, phase); assert.equal(panel.classList.contains('show'), phase === 'over', phase);
    assert.equal(h.el('chat').children.length, 1); assert.match(h.el('players').children[0].innerHTML, /本局：12 分/); assert.equal(h.strokes, 1, 'confirmed reset board survives history filtering');
    if (phase === 'over') { assert.match(h.el('overCard').innerHTML, /CURRENT/); assert.doesNotMatch(h.el('overCard').innerHTML, /OLD/); }
    if (phase === 'result') assert.match(h.el('ribbonText').textContent, /太阳/);
  }
});

test('genuine live over opens once, stays dismissible during recovery, and clears when authoritative phase leaves over', async () => {
  const h = harness(); await h.start(); await h.create({ phase: 'drawing', drawer: 'friend', round: 4, total: 4 });
  const over = h.state({ phase: 'over', round: 4, total: 4 }), event = { id: 1, name: 'dg:over', data: { rounds: 4, board: [{ uid: h.self.uid, name: 'LIVE', gscore: 25, rank: 1 }] } };
  await h.poll(over, { cursor: 1, events: [event] }); assert.equal(h.el('overPanel').classList.contains('show'), true); assert.match(h.el('overCard').innerHTML, /LIVE/);
  await h.poll(h.state(), { cursor: 2 }); assert.equal(h.el('overPanel').classList.contains('show'), false, 'authoritative waiting clears a result without requiring a click');
  await h.poll(h.state({ phase: 'drawing', drawer: 'friend', round: 4, total: 4 }), { cursor: 3 });
  const next = { ...event, id: 4 }; await h.poll(over, { cursor: 4, events: [next] }); assert.equal(h.el('overPanel').classList.contains('show'), true);
  h.el('overOk').click(); await h.poll(over, { reset: true, cursor: 4, events: [next] }); assert.equal(h.el('overPanel').classList.contains('show'), false, 'known current over does not reopen after dismissal');
});

test('私人任务提示只显示一次，漫游轮询和 AI 练习不刷提示',async()=>{
  const h=harness();await h.start();await h.create();
  const saved=h.state({phase:'result',missionRound:'unique-result',round:1,revision:2});
  await h.poll(saved);assert.match(h.el('toast').textContent,/快餐对对碰/);
  h.el('toast').textContent='别的消息';await h.poll(saved);
  assert.equal(h.el('toast').textContent,'别的消息');assert.equal(h.writes.length,0);
});

test('玩家卡片用左前帽沿与图集的真实行列，资源就绪时只更新头像', async () => {
  const h=harness({wear:true}),{context:ctx,document}=h;
  const bank=JSON.parse(read('../../data/hat-directions-r28.json'));
  const images=[];
  document.currentScript={src:'https://scene.invalid/legacy/local-hat-directions.js?v=video-148'};
  document.baseURI='https://scene.invalid/legacy/canvas/drawAndGuess/index.html';
  const wear={document,URL,CustomEvent:ctx.CustomEvent,dispatchEvent:event=>ctx.dispatchEvent(event),
    fetch:async()=>({ok:true,json:async()=>bank}),
    Image:class {set src(url){this.url=url;images.push(this);}}};
  for(const file of ['../mall/cap-packs.js','../../local-crystal-wearables.js','../../local-inventory.js','../../local-hat-directions.js']){
    vm.runInNewContext(read(file),{window:wear,URL,document,console});
  }
  assert.equal(await wear.BoxHatDirections.ready,true);
  Object.assign(ctx,{BoxInventory:wear.BoxInventory,BoxVideoWear:wear.BoxVideoWear});
  const scene=bank.hats['10050'].directions[7],crop=scene.frame;
  await h.start();
  const players=['10050','scarfw','10141','10353','10277','default'].map((dress,i)=>({
    ...h.player(i?'person'+i:h.self.uid,i===0),dress}));
  await h.create({players});
  const cards=h.el('players').children,hero=cards[0],body=hero.avatar;
  assert.equal(cards.length,6);
  assert.match(hero.innerHTML,/wearBox/);
  assert.doesNotMatch(hero.innerHTML,/10050-turnaround/);
  assert.match(cards[1].innerHTML,/scarfw\/sw.svg/);
  assert.match(cards[1].innerHTML,/inset\(68% 0 0\)/);
  assert.match(cards[3].innerHTML,/transform-origin:26.5px 64px/);
  const zoom=Number(cards[3].innerHTML.match(/transform:scale\(([\d.]+)\)/)[1]);
  const candle=wear.BoxInventory.describeHat('10353',7);
  assert.ok(zoom>0&&zoom*(64-candle.top)<=72.01,'高帽不能盖住上一行的分数');
  assert.match(cards[4].innerHTML,/10277.svg/);
  assert.match(cards[4].innerHTML,/scaleX\(-1\)/);
  assert.doesNotMatch(cards[5].innerHTML,/wearBox|nobody/);
  const asset=images.find(i=>i.url==='https://scene.invalid/legacy/'+scene.src);
  assert.ok(asset,'资源相对于 legacy，不相对于 canvas/drawAndGuess');
  const n=h.requests.length;
  Object.assign(asset,{naturalWidth:crop.sheetWidth,naturalHeight:crop.sheetHeight});
  asset.onload();await flush();
  assert.equal(h.el('players').children[0],hero);
  assert.equal(hero.avatar,body);assert.match(body.innerHTML,/10050-turnaround/);
  assert.ok(body.innerHTML.includes((-crop.x*scene.width/crop.width)+'px '+(-crop.y*scene.height/crop.height)+'px'));
  assert.ok(body.innerHTML.includes('margin-top:'+scene.top+'px'));
  assert.ok(body.innerHTML.includes('margin-left:'+scene.left+'px'));
  assert.ok(body.innerHTML.includes(crop.sheetHeight*scene.height/crop.height+'px'));
  assert.ok(!body.className.includes('nobody'));
  const shell=bank.hats['10141'].directions[7];
  const image=images.find(i=>i.url.endsWith('/'+shell.src));
  Object.assign(image,{naturalWidth:shell.frame.sheetWidth,naturalHeight:shell.frame.sheetHeight});
  image.onload();await flush();
  assert.match(cards[2].avatar.className,/nobody/);
  assert.doesNotMatch(cards[2].avatar.className,/nofoot/);
  assert.equal(h.requests.length,n);
  assert.equal(h.el('players').children[0],hero);
  const next=['tiger','cattle','10158','touzi','10353','10050'].map((dress,i)=>({...players[i],dress,drawing:i===4}));
  await h.poll(h.state({revision:2,players:next,phase:'drawing',round:1,drawer:next[4].uid}));
  const rotated=h.el('players').children;
  for(let i=0;i<4;i++){
    const cap=wear.BoxInventory.describeHat(next[i].dress,7);
    const [color,path]=wear.BoxVideoWear.liningFor(cap,7);
    assert.ok(rotated[i].innerHTML.includes('<path fill="'+color+'" d="'+path+'"'));
    assert.ok(rotated[i].innerHTML.includes("clip-path:path('"+path+"')"));
  }
  assert.doesNotMatch(rotated[5].innerHTML,/clip-path:path/);
  assert.match(rotated[4].className,/drawing/);
  assert.ok(rotated[4].innerHTML.includes('transform:scale('+zoom+')'));
  const bob=read('drawguess.css').match(/@keyframes bob\s*\{(?:[^{}]|\{[^{}]*\})*\}/)?.[0];
  assert.ok(bob&&!/transform|scale/.test(bob),'轮到高帽玩家作画时不能覆盖头像缩放');
  const lift=Number(bob.match(/top:\s*-(\d+)px/)[1]);
  assert.ok(zoom*(64-candle.top)+lift<=75.01,'动画最高点仍在上排分数下方');
  await h.poll(h.state({revision:3,players:[{...h.player(),dress:'default'}]}));
  assert.doesNotMatch(h.el('players').children[0].innerHTML,/wearBox|nobody/);
  assert.equal(h.el('players').children.length,1);
});
