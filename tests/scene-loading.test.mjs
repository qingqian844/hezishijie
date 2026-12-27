import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const legacy = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/legacy');
const loaderSource = fs.readFileSync(path.join(legacy, 'local-scene-loading.js'), 'utf8');
const tick = () => new Promise(setImmediate);
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }

function harness({ withLoader = true, busy = null, assets, blobFetch = false } = {}) {
  const timers = new Map(), events = new Map(), images = [], commits = [], callbacks = [], fetches = [], objectURLs = [], revoked = [];
  let now = 0, timerId = 0, current = 'coffee2', closePanels = 0, stops = 0;
  const profile = { account: 'alice', server: 1 }, finalDecode = deferred();
  class Element {
    constructor(tag = 'div') {
      this.tagName = tag.toUpperCase(); this.children = []; this.parentNode = null;
      this.attributes = {}; this.style = { setProperty(name,value){ this[name]=value; } }; this.dataset = {}; this.className = ''; this.textContent = '';
      const self = this;
      this.classList = {
        add(...values) { self.className = [...new Set([...self.className.split(/\s+/).filter(Boolean), ...values])].join(' '); },
        remove(...values) { self.className = self.className.split(/\s+/).filter(value => !values.includes(value)).join(' '); },
        contains(value) { return self.className.split(/\s+/).includes(value); }
      };
    }
    append(...children) { children.forEach(child => this.appendChild(child)); }
    appendChild(child) { child.remove(); child.parentNode = this; this.children.push(child); return child; }
    prepend(child) { child.remove(); child.parentNode = this; this.children.unshift(child); }
    replaceChildren(...children) { [...this.children].forEach(child => child.remove()); this.append(...children); }
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(child => child !== this); this.parentNode = null; }
    contains(target) { return this === target || this.children.some(child => child.contains(target)); }
    setAttribute(key, value) { this.attributes[key] = String(value); }
    getAttribute(key) { return this.attributes[key] ?? null; }
    removeAttribute(key) { delete this.attributes[key]; }
    get src() { return this.getAttribute('src') || ''; }
    set src(value) { this.setAttribute('src', value); }
    matches(selector) { return selector.startsWith('#') ? this.id === selector.slice(1) : selector.startsWith('.') ? this.classList.contains(selector.slice(1)) : this.tagName.toLowerCase() === selector.toLowerCase(); }
    querySelectorAll(selector) { const selectors = selector.split(',').map(value => value.trim()), result = []; const visit = el => el.children.forEach(child => { if (selectors.some(value => child.matches(value))) result.push(child); visit(child); }); visit(this); return result; }
    querySelector(selector) { if (selector.includes(' ')) return null; return this.querySelectorAll(selector)[0] || null; }
    addEventListener() {}
    removeEventListener() {}
    click() { this.onclick?.({ target: this }); }
  }
  const body = new Element('body'), container = new Element(); container.id = 'mapContainer'; body.appendChild(container);
  const pic = new Element('img'); pic.id = 'mapPic'; pic.src = '/map/coffee2.jpg'; pic.decodeCalls = 0;
  pic.decode = () => { pic.decodeCalls++; return finalDecode.promise; }; container.appendChild(pic);
  if (busy !== null) container.setAttribute('aria-busy', busy);
  class FakeImage {
    constructor() { this.naturalWidth = 0; this.naturalHeight = 0; this.decodeCalls = 0; this.decodeResult = deferred(); images.push(this); }
    decode() { this.decodeCalls++; return this.decodeResult.promise; }
    load(width = 1024, height = 630) { this.naturalWidth = width; this.naturalHeight = height; this.onload?.(); }
    fail() { this.onerror?.(); }
  }
  function emit(type, detail = {}, target = container) {
    const event = { type, detail, target, defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() { this.stopped = true; } };
    const capture = row => row.options === true || !!row.options?.capture;
    for (const row of [...(events.get(type) || [])].sort((a, b) => Number(capture(b)) - Number(capture(a)))) { row.fn(event); if (event.stopped) break; }
    return event;
  }
  const context = vm.createContext({
    console, document: { body, hidden: false, createElement: tag => new Element(tag), getElementById: id => body.id === id ? body : body.querySelector('#' + id), querySelector: selector => body.querySelector(selector) },
    Image: FakeImage, Promise, Map, Set, JSON, Date,
    setTimeout(fn, ms) { const id = ++timerId; timers.set(id, { fn, at: now + ms, ms }); return id; },
    clearTimeout: id => timers.delete(id),
    requestAnimationFrame(fn) { const id = ++timerId; timers.set(id, { fn, at: now + 16, ms: 16, raf: true }); return id; },
    addEventListener(type, fn, options) { events.set(type, [...(events.get(type) || []), { fn, options }]); },
    removeEventListener(type, fn) { events.set(type, (events.get(type) || []).filter(row => row.fn !== fn)); },
    dispatchEvent(event) { emit(event.type, event.detail); },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
    BoxAPI: { getProfile: () => profile },
    BoxGame: { profile, closePanels() { closePanels++; }, stop() { stops++; } }
  });
  context.window = context;
  if (blobFetch) {
    context.fetch = (src, options) => { const response = deferred(); fetches.push({ src, options, response }); return response.promise; };
    context.URL = {
      createObjectURL(blob) { const url = 'blob:test-' + (objectURLs.length + 1); objectURLs.push({ blob, url }); return url; },
      revokeObjectURL: url => revoked.push(url)
    };
    context.AbortController = class { constructor() { this.signal = { aborted: false }; } abort() { this.signal.aborted = true; } };
  }
  if (withLoader) vm.runInContext(loaderSource, context, { filename: 'local-scene-loading.js' });
  const assetMap = assets || { west: ['/map/west.jpg'], east: ['/map/east.jpg'], multi: ['/map/multi.jpg', '/map/npc/multi.png'] };
  const api = withLoader ? context.BoxSceneLoading.create({
    current: () => current, name: id => id, assets: id => assetMap[id] || null,
    commit(id) { commits.push(id); current = id; pic.src = api?.sourceFor(assetMap[id]?.[0]) || assetMap[id]?.[0]; emit('box:scenechanged', { id }); return true; }
  }) : null;
  async function advance(ms) {
    const end = now + ms;
    for (;;) {
      const next = [...timers].filter(([, row]) => row.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break; now = next[1].at; timers.delete(next[0]); next[1].fn(); await tick();
    }
    now = end; await tick();
  }
  async function finish(image) { image.load(); await tick(); image.decodeResult.resolve(); await tick(); }
  return { context, api, profile, body, container, pic, finalDecode, images, timers, events, commits, callbacks, fetches, objectURLs, revoked, emit, advance, finish,
    async fetchOK(index) { const row = fetches[index]; row.response.resolve({ ok: true, blob: async () => ({ source: row.src }) }); await tick(); },
    get layer() { return body.querySelector('#sceneLoading'); },
    get inputHandlers() { return (events.get('click') || []).length; },
    get current() { return current; }, set current(value) { current = value; },
    get closedPanels() { return closePanels; }, get stopped() { return stops; }
  };
}

test('navigation waits for image load and decode before commit, then waits for the actual mapPic decode before ready', async () => {
  const h = harness(), trip = h.api.start('west', { onReady: () => h.callbacks.push('ready') });
  assert.equal(h.api.active, true); assert.equal(h.container.getAttribute('aria-busy'), 'true');
  assert.equal(h.closedPanels, 1); assert.equal(h.stopped, 1); assert.equal(h.inputHandlers, 1);
  assert.equal(h.images.length, 1); assert.equal(h.commits.length, 0);
  h.images[0].load(); await tick(); assert.equal(h.images[0].decodeCalls, 1); assert.equal(h.commits.length, 0);
  h.images[0].decodeResult.resolve(); await tick(); assert.deepEqual(h.commits, ['west']);
  assert.equal(h.pic.decodeCalls, 1); assert.equal(h.api.active, true); assert.equal(h.callbacks.length, 0);
  assert.equal(h.container.getAttribute('aria-busy'), 'true');
  h.finalDecode.resolve(); assert.equal(await trip, true); assert.deepEqual(h.callbacks, ['ready']);
  assert.equal(h.api.active, false); assert.equal(h.container.getAttribute('aria-busy'), null); assert.equal(h.inputHandlers, 0);
  assert.equal(h.timers.size, 0); assert.equal(h.layer, null);
});

test('slow navigation shows loader after 100 ms and keeps it through the real final decode; loader controls alone remain usable', async () => {
  const h = harness(), trip = h.api.start('west');
  await h.advance(99); assert.equal(h.layer, null); assert.equal(h.emit('click').defaultPrevented, true);
  await h.advance(1); assert.ok(h.layer); assert.equal(h.layer.getAttribute('role'), 'status');
  assert.equal(h.emit('click', {}, h.layer).defaultPrevented, false);
  await h.finish(h.images[0]); assert.equal(h.commits.length, 0, 'paint the loading cover before committing');
  await h.advance(32); assert.deepEqual(h.commits, ['west']); assert.ok(h.layer); assert.equal(h.api.active, true);
  h.finalDecode.resolve(); assert.equal(await trip, true); assert.equal(h.layer, null); assert.equal(h.inputHandlers, 0);
});

test('capture input lock blocks existing game handlers and restores them only after actual mapPic readiness', async () => {
  const h = harness(); let gameClicks = 0;
  h.context.addEventListener('click', () => gameClicks++); h.emit('click'); assert.equal(gameClicks, 1);
  const trip = h.api.start('west'); h.emit('click'); assert.equal(gameClicks, 1);
  await h.finish(h.images[0]); h.emit('click'); assert.equal(gameClicks, 1);
  h.finalDecode.resolve(); await trip; h.emit('click'); assert.equal(gameClicks, 2);
});

test('hot decoded background reuses Image and has no artificial 100 ms or frame delay', async () => {
  const h = harness(), prepared = h.api.prepare(['/map/west.jpg', '/map/west.jpg']); assert.equal(h.images.length, 1);
  await h.finish(h.images[0]); await prepared; assert.equal(h.timers.size, 0);
  h.finalDecode.resolve(); const trip = h.api.start('west'); assert.equal(await trip, true);
  assert.equal(h.images.length, 1); assert.deepEqual(h.commits, ['west']); assert.equal(h.layer, null); assert.equal(h.timers.size, 0);
});

test('every required scene asset must decode; a decoded background cannot bypass a pending NPC asset', async () => {
  const h = harness(), trip = h.api.start('multi'); assert.equal(h.images.length, 2);
  await h.finish(h.images[0]); assert.equal(h.commits.length, 0);
  h.images[1].load(); await tick(); assert.equal(h.commits.length, 0);
  h.images[1].decodeResult.resolve(); await tick(); assert.deepEqual(h.commits, ['multi']);
  h.finalDecode.resolve(); assert.equal(await trip, true);
});

test('failed resource supports a fresh retry and does not commit the old room until the retry is decoded', async () => {
  const h = harness(), trip = h.api.start('west'); h.images[0].fail(); await tick();
  assert.equal(h.current, 'coffee2'); assert.equal(h.commits.length, 0); assert.equal(h.layer.dataset.state, 'error');
  const buttons = h.layer.querySelectorAll('button'); assert.deepEqual(buttons.map(button => button.textContent), ['重试', '取消']);
  assert.equal(h.emit('click', {}, buttons[0]).defaultPrevented, false); buttons[0].click(); assert.equal(h.images.length, 2);
  await h.finish(h.images[1]); await h.advance(32); assert.deepEqual(h.commits, ['west']);
  h.finalDecode.resolve(); assert.equal(await trip, true); assert.equal(h.api.active, false); assert.equal(h.layer, null);
});

test('cancel from failed loader restores pre-existing aria-busy and input state; stale load/decode cannot commit', async () => {
  const h = harness({ busy: 'false' }), trip = h.api.start('west'); h.images[0].fail(); await tick();
  h.layer.querySelectorAll('button').find(button => button.textContent === '取消').click(); assert.equal(await trip, false);
  assert.equal(h.api.active, false); assert.equal(h.layer, null); assert.equal(h.container.getAttribute('aria-busy'), 'false');
  assert.equal(h.inputHandlers, 0); assert.equal(h.emit('click').defaultPrevented, false); assert.equal(h.commits.length, 0);
});

test('new request settles the previous promise false and late old decode cannot overwrite the new target', async () => {
  const h = harness(), first = h.api.start('west'); h.images[0].load(); await tick();
  const second = h.api.start('east'); assert.equal(await first, false); assert.equal(h.inputHandlers, 1);
  h.images[0].decodeResult.resolve(); await tick(); assert.equal(h.commits.length, 0);
  await h.finish(h.images[1]); assert.deepEqual(h.commits, ['east']); h.finalDecode.resolve(); assert.equal(await second, true);
  assert.equal(h.current, 'east'); assert.equal(h.inputHandlers, 0); assert.equal(h.api.active, false);
});

for (const [label, change, event] of [
  ['scene', h => { h.current = 'somewhereElse'; }, 'box:scenechanged'],
  ['account', h => { h.profile.account = 'bob'; }, 'box:profile'],
  ['server', h => { h.profile.server = 2; }, 'box:profile'],
  ['logout', () => {}, 'box:logout'],
  ['pagehide', () => {}, 'pagehide']
]) {
  test(`${label} change cancels navigation and releases controls before late resources complete`, async () => {
    const h = harness(), trip = h.api.start('west', { onReady: () => h.callbacks.push('ready') });
    change(h); h.emit(event); assert.equal(await trip, false);
    assert.equal(h.api.active, false); assert.equal(h.container.getAttribute('aria-busy'), null); assert.equal(h.inputHandlers, 0);
    await h.finish(h.images[0]); assert.equal(h.commits.length, 0); assert.equal(h.callbacks.length, 0);
    if (event === 'pagehide') { assert.equal(h.api.start('east'), false); h.emit('pageshow'); assert.ok(h.api.start('east')); h.api.cancel(); }
  });
}

test('context mismatch without an event and beforeCommit rejection never commit or call onReady', async () => {
  const h = harness(), trip = h.api.start('west', { onReady: () => h.callbacks.push('ready') });
  h.profile.server = 3; await h.finish(h.images[0]); assert.equal(await trip, false); assert.equal(h.commits.length, 0);
  const denied = h.api.start('west', { beforeCommit: () => false, onReady: () => h.callbacks.push('wrong') });
  assert.equal(await denied, false); assert.equal(h.commits.length, 0); assert.equal(h.callbacks.length, 0);
  assert.equal(h.inputHandlers, 0); assert.equal(h.container.getAttribute('aria-busy'), null);
});

test('account/server change during final mapPic decode immediately releases UI and suppresses onReady', async () => {
  for (const field of ['account', 'server']) {
    const h = harness(), trip = h.api.start('west', { onReady: () => h.callbacks.push('ready') });
    await h.finish(h.images[0]); assert.deepEqual(h.commits, ['west']);
    h.profile[field] = field === 'account' ? 'bob' : 2; h.emit('box:profile');
    assert.equal(await trip, false); assert.equal(h.api.active, false); assert.equal(h.inputHandlers, 0);
    assert.equal(h.container.getAttribute('aria-busy'), null);
    h.finalDecode.resolve(); await tick(); assert.deepEqual(h.commits, ['west']); assert.equal(h.callbacks.length, 0);
  }
});

test('external scene change during final mapPic decode cancels immediately without a late ready callback', async () => {
  const h = harness(), trip = h.api.start('west', { onReady: () => h.callbacks.push('ready') });
  await h.finish(h.images[0]); assert.deepEqual(h.commits, ['west']); assert.equal(h.api.active, true, 'own synchronous scenechanged is not an external cancellation');
  h.current = 'anotherRoom'; h.emit('box:scenechanged'); assert.equal(await trip, false);
  assert.equal(h.api.active, false); assert.equal(h.inputHandlers, 0); assert.equal(h.container.getAttribute('aria-busy'), null);
  h.finalDecode.resolve(); await tick(); assert.equal(h.callbacks.length, 0); assert.deepEqual(h.commits, ['west']);
});

test('logout/pagehide during final mapPic decode immediately release UI and suppress late onReady', async () => {
  for (const event of ['box:logout', 'pagehide']) {
    const h = harness(), trip = h.api.start('west', { onReady: () => h.callbacks.push('ready') });
    await h.finish(h.images[0]); h.emit(event); assert.equal(await trip, false); assert.equal(h.api.active, false);
    assert.equal(h.inputHandlers, 0); assert.equal(h.container.getAttribute('aria-busy'), null);
    h.finalDecode.resolve(); await tick(); assert.equal(h.callbacks.length, 0); assert.deepEqual(h.commits, ['west']);
  }
});

test('actual mapPic decode failure cannot report ready or leave a blocking overlay', async () => {
  const h = harness(), trip = h.api.start('west', { onReady: () => h.callbacks.push('ready') });
  await h.advance(100); await h.finish(h.images[0]); await h.advance(32);
  assert.deepEqual(h.commits, ['west']); assert.ok(h.layer); assert.equal(h.api.start('east'), false, 'a synchronous commit in final decode is not overwritten');
  h.finalDecode.reject(new Error('visible image decode failed')); assert.equal(await trip, false);
  assert.equal(h.callbacks.length, 0); assert.equal(h.api.active, false); assert.equal(h.layer, null);
  assert.equal(h.container.getAttribute('aria-busy'), null); assert.equal(h.inputHandlers, 0);
});

test('decoded background cache retains at most six images with LRU reuse; pending decode remains awaited', async () => {
  const h = harness(), urls = Array.from({ length: 8 }, (_, i) => '/map/cache-' + i + '.jpg');
  const prepared = h.api.prepare(urls); assert.equal(h.images.length, 8);
  h.images.forEach(image => image.load()); await tick(); assert.equal(h.images.every(image => image.decodeCalls === 1), true);
  for (const image of h.images.slice(0, 7)) image.decodeResult.resolve(); await tick();
  let complete = false; prepared.then(() => { complete = true; }); await tick(); assert.equal(complete, false);
  h.images[7].decodeResult.resolve(); await prepared;
  await h.api.prepare(urls.slice(2)); assert.equal(h.images.length, 8, 'six most recent decoded images are retained');
  const oldest = h.api.prepare([urls[0], urls[1]]); assert.equal(h.images.length, 10, 'older two were evicted');
  await h.finish(h.images[8]); await h.finish(h.images[9]); await oldest;
  const evicted = h.api.prepare([urls[2]]); assert.equal(h.images.length, 11, 'new entries still obey the cache limit');
  await h.finish(h.images[10]); await evicted;
});

test('decoded cache also obeys 48 MiB memory limit without evicting images still decoding', async () => {
  const h = harness(), urls = ['/map/huge-a.jpg', '/map/huge-b.jpg'];
  const prepared = h.api.prepare(urls); h.images.forEach(image => image.load(4000, 3000)); await tick();
  h.images[0].decodeResult.resolve(); await tick();
  const pendingAgain = h.api.prepare([urls[1]]); assert.equal(h.images.length, 2, 'reuse an in-flight decode rather than evict it');
  h.images[1].decodeResult.resolve(); await prepared; await pendingAgain;
  const reloadOld = h.api.prepare([urls[0]]); assert.equal(h.images.length, 3, 'two 48 MB images cannot both remain cached');
  await h.finish(h.images[2]); await reloadOld;
});

test('blob path fetches once and retains decoded bytes under the same URL used by the actual mapPic', async () => {
  const h = harness({ blobFetch: true }), trip = h.api.start('west', { onReady: () => h.callbacks.push('ready') });
  assert.equal(h.fetches.length, 1); assert.equal(h.fetches[0].src, '/map/west.jpg'); assert.ok(h.fetches[0].options.signal);
  assert.equal(h.images[0].src, undefined); assert.equal(h.api.sourceFor('/map/west.jpg'), '/map/west.jpg');
  await h.fetchOK(0); assert.equal(h.images[0].src, h.objectURLs[0].url); assert.equal(h.commits.length, 0);
  h.images[0].load(); await tick(); assert.equal(h.commits.length, 0, 'fetched bytes still need decode');
  h.images[0].decodeResult.resolve(); await tick(); assert.deepEqual(h.commits, ['west']);
  assert.equal(h.pic.src, h.objectURLs[0].url); assert.equal(h.api.sourceFor('/map/west.jpg'), h.pic.src);
  assert.equal(h.callbacks.length, 0); h.finalDecode.resolve(); assert.equal(await trip, true);
  assert.deepEqual(h.callbacks, ['ready']);
  await h.api.prepare(['/map/west.jpg']); assert.equal(h.fetches.length, 1); assert.equal(h.images.length, 1);
  assert.deepEqual(h.revoked, []);
});

test('blob decode failure revokes the unusable URL; retry allocates and decodes a fresh blob', async () => {
  const h = harness({ blobFetch: true }), trip = h.api.start('west'); await h.fetchOK(0);
  h.images[0].load(); await tick(); h.images[0].decodeResult.reject(new Error('corrupt PNG')); await tick();
  assert.equal(h.layer.dataset.state, 'error'); assert.equal(h.commits.length, 0); assert.deepEqual(h.revoked, [h.objectURLs[0].url]);
  assert.equal(h.api.sourceFor('/map/west.jpg'), '/map/west.jpg');
  h.layer.querySelectorAll('button')[0].click(); assert.equal(h.fetches.length, 2); await h.fetchOK(1);
  await h.finish(h.images[1]); await h.advance(32); assert.equal(h.pic.src, h.objectURLs[1].url);
  h.finalDecode.resolve(); assert.equal(await trip, true); assert.deepEqual(h.commits, ['west']);
});

test('failed HTTP fetch exposes retry without allocating object URLs or committing unavailable art', async () => {
  const h = harness({ blobFetch: true }), trip = h.api.start('west');
  h.fetches[0].response.resolve({ ok: false, blob() { throw Error('unavailable response body must not be read'); } }); await tick();
  assert.equal(h.layer.dataset.state, 'error'); assert.equal(h.objectURLs.length, 0); assert.equal(h.commits.length, 0);
  h.layer.querySelectorAll('button')[0].click(); await h.fetchOK(1); await h.finish(h.images[1]); await h.advance(32);
  h.finalDecode.resolve(); assert.equal(await trip, true); assert.equal(h.objectURLs.length, 1);
});

test('timed out blob fetch aborts and cannot allocate a late object URL; an explicit retry remains possible', async () => {
  const h = harness({ blobFetch: true }), preparation = h.api.prepare(['/map/timeout.jpg']);
  const rejected = assert.rejects(preparation, /超时/); await h.advance(20000); await rejected;
  assert.equal(h.fetches[0].options.signal.aborted, true); await h.fetchOK(0);
  assert.equal(h.objectURLs.length, 0); assert.equal(h.images[0].src, undefined);
  const retry = h.api.prepare(['/map/timeout.jpg']); assert.equal(h.fetches.length, 2);
  await h.fetchOK(1); await h.finish(h.images[1]); await retry;
});

test('blob cache evicts and revokes old URLs while protecting the URL currently displayed by mapPic', async () => {
  const h = harness({ blobFetch: true }), urls = Array.from({ length: 8 }, (_, i) => '/map/blob-' + i + '.jpg');
  const preparation = h.api.prepare(urls);
  for (let i = 0; i < urls.length; i++) { await h.fetchOK(i); await h.finish(h.images[i]); }
  await preparation; assert.equal(h.revoked.length, 2);
  const displayed = h.api.sourceFor(urls[2]); h.pic.src = displayed;
  const newcomer = h.api.prepare(['/map/blob-8.jpg']); await h.fetchOK(8); await h.finish(h.images[8]); await newcomer;
  assert.equal(h.revoked.includes(displayed), false); assert.equal(h.api.sourceFor(urls[2]), displayed);
  assert.equal(h.revoked.includes(h.objectURLs[3].url), true, 'next old unused URL is evicted instead');
  h.pic.src = '/map/new-unmanaged.jpg';
  const next = h.api.prepare(['/map/blob-9.jpg']); await h.fetchOK(9); await h.finish(h.images[9]); await next;
  assert.equal(h.revoked.includes(displayed), true, 'former display URL can be released after it is no longer displayed');
});

test('real scene commit uses the retained blob URL and preserves the existing mapPic node', async () => {
  const h = harness({ blobFetch: true }); vm.runInContext(fs.readFileSync(path.join(legacy, 'local-scenes.js'), 'utf8'), h.context);
  const original = h.pic, trip = h.context.BoxScenes.navigate('shichang01');
  assert.equal(h.fetches[0].src, '/map/fleaZone.jpg'); await h.fetchOK(0); await h.finish(h.images[0]);
  assert.equal(h.context.BoxScenes.current, 'shichang01'); assert.equal(h.context.document.getElementById('mapPic'), original);
  assert.equal(original.src, h.objectURLs[0].url); h.finalDecode.resolve(); assert.equal(await trip, true);
  await h.context.BoxScenes.prepare('shichang02'); assert.equal(h.fetches.length, 1);
});

test('scene API preserves boolean load, async navigate, immediate bootstrap/fallback and real prepare wiring', async () => {
  const h = harness(); vm.runInContext(fs.readFileSync(path.join(legacy, 'local-scenes.js'), 'utf8'), h.context);
  assert.equal(h.context.BoxScenes.load('missing'), false); assert.equal(await h.context.BoxScenes.navigate('missing'), false);
  assert.equal(h.context.BoxScenes.load('shichang01', { immediate: true }), true); assert.equal(h.context.BoxScenes.current, 'shichang01');
  const ready = [];
  assert.equal(h.context.BoxScenes.load('shichang02', { onReady: () => ready.push('room') }), true);
  assert.equal(h.context.BoxScenes.current, 'shichang01'); assert.equal(h.context.BoxScenes.loading, true);
  const requested = h.images.find(image => image.src === '/map/fleaZone.jpg'); assert.ok(requested);
  await h.finish(requested); assert.equal(h.context.BoxScenes.current, 'shichang02'); assert.equal(ready.length, 0);
  h.finalDecode.resolve(); await tick(); assert.equal(h.context.BoxScenes.loading, false); assert.deepEqual(ready, ['room']);
  const count = h.images.length; await h.context.BoxScenes.prepare('shichang03'); assert.equal(h.images.length, count);
  const fallback = harness({ withLoader: false }); vm.runInContext(fs.readFileSync(path.join(legacy, 'local-scenes.js'), 'utf8'), fallback.context);
  assert.equal(fallback.context.BoxScenes.load('shichang04'), true); assert.equal(fallback.context.BoxScenes.current, 'shichang04');
  assert.equal(fallback.images.length, 0);
  const bootstrap = harness(); delete bootstrap.context.BoxGame;
  vm.runInContext(fs.readFileSync(path.join(legacy, 'local-scenes.js'), 'utf8'), bootstrap.context);
  assert.equal(bootstrap.context.BoxScenes.load('shichang05'), true); assert.equal(bootstrap.context.BoxScenes.current, 'shichang05');
  assert.equal(bootstrap.images.length, 0, 'before game initialization the initial scene remains synchronous');
});

test('central-station travel prepares real decoded room art and retains immediate commit while ordinary exits use the loader', () => {
  const game = fs.readFileSync(path.join(legacy, 'local-game.js'), 'utf8');
  assert.match(game, /if\(!window\.BoxTravel\|\|scene!=='1'&&!sightseeing&&id!=='dinosaur'\)\{\s*if\(!onCancel\|\|!window\.BoxScenes\?\.navigate\)return window\.BoxScenes\?\.load\(id,beforeCommit\|\|onReady\?\{beforeCommit,onReady\}:undefined\)/);
  assert.match(game, /BoxScenes\.navigate\(id,\{beforeCommit,onReady\}\)\.then\(ok=>\{if\(!ok\)onCancel\(\);\},onCancel\)/);
  assert.match(game, /if\(beforeCommit\?\.\(\)===false\)return false;return window\.BoxScenes\.load\(id,\{immediate:true\}\)/);
  const travel = fs.readFileSync(path.join(legacy, 'local-travel.js'), 'utf8');
  assert.match(travel, /Promise\.all\([^;]*BoxScenes\.prepare\(target\)/);
  const html = fs.readFileSync(path.join(legacy, 'game.html'), 'utf8');
  assert.ok(html.indexOf('local-scene-loading.js') >= 0);
  assert.ok(html.indexOf('local-scene-loading.js') < html.indexOf('local-scenes.js'));
});

test('farm sheets are not fetched at login elsewhere; duplicate arrivals coalesce and one failed sheet retries in order', async () => {
  const h=harness(), doc=h.context.document,styles=h.context.BoxSceneLoading.prepareStyles;
  const marker=doc.createElement('meta');marker.id='farmStylesAnchor';h.body.append(marker);
  const links=[];
  doc.head={querySelectorAll(){return links;},insertBefore(node,before){
    node.remove=()=>links.splice(links.indexOf(node),1);
    links.splice(before===marker?links.length:links.indexOf(before),0,node);
  }};
  await styles('coffee2');assert.equal(links.length,0);
  const first=styles('farm'),second=styles('farm');
  assert.equal(links.length,4);assert.equal(links[0].href.split('?')[0],'local-farm.css');
  const original=[...links];
  for(const [i,link] of original.entries())i===1?link.onerror():link.onload();
  await assert.rejects(first,/农场/);await assert.rejects(second,/农场/);assert.equal(links.length,3);
  const retry=styles('farm');assert.equal(links.length,4);
  assert.deepEqual(links.map(e=>e.href),original.map(e=>e.href));
  assert.notEqual(links[1],original[1]);assert.equal(links[0],original[0]);assert.equal(links[2],original[2]);
  links[1].onload();await retry;await styles('farm');assert.equal(links.length,4);
});

test('a trip to the farm waits for all sheets as well as the decoded map', async ()=>{
  const h=harness({assets:{farm:['/map/farm.jpg']}}),doc=h.context.document,links=[];
  const marker=doc.createElement('meta');marker.id='farmStylesAnchor';h.body.append(marker);
  doc.head={querySelectorAll(){return links;},insertBefore(node){links.push(node);}};
  const trip=h.api.start('farm');
  await h.finish(h.images[0]);assert.equal(h.commits.length,0);
  for(const link of links)link.onload();await tick();assert.equal(h.commits.length,1);
  h.finalDecode.resolve();assert.equal(await trip,true);
});

test('the dock, ship, mine, bank and PK each await their own cascade slot, sharing only the intended style',async()=>{
  const h=harness(),doc=h.context.document,styles=h.context.BoxSceneLoading.prepareStyles,links=[];
  const game=fs.readFileSync(new URL('../public/legacy/game.html',import.meta.url),'utf8');
  for(const id of ['farm','voyage','mining','garagePK']){
    const marker=doc.createElement('meta');marker.id=id+'StylesAnchor';h.body.append(marker);
    assert.ok(game.includes('id="'+marker.id+'"'));
  }
  doc.head={querySelectorAll(){return links;},insertBefore(link,before){
    assert.equal(before.id,link.dataset.sheetGroup+'StylesAnchor');
    link.remove=()=>links.splice(links.indexOf(link),1);links.push(link);
  }};
  const tags=[];doc.head.appendChild=tag=>{tags.push(tag);};
  assert.ok(!game.includes('local-voyage.js'));
  await styles('1');await styles('home');assert.equal(links.length,0);assert.equal(tags.length,0);
  const pending=['matou','dada','peanutmine','bank','garage'].map(styles);
  assert.equal(tags.length,1);assert.match(tags[0].src,/^local-voyage\.js\?/);
  const script=fs.readFileSync(path.join(legacy,tags[0].src.split('?')[0]),'utf8');
  vm.runInContext(script,h.context);const voyage=h.context.BoxVoyage;
  assert.equal(typeof voyage.receive,'function');tags[0].onload();
  vm.runInContext(script,h.context);assert.equal(h.context.BoxVoyage,voyage);
  assert.deepEqual(links.map(link=>link.href.split('?')[0]),['local-voyage.css','local-mining.css','local-garage-pk.css']);
  const [ship,sale,garage]=links;
  garage.onload();ship.onload();sale.onerror();
  const result=await Promise.allSettled(pending);
  assert.deepEqual(result.map(r=>r.status),['fulfilled','fulfilled','rejected','rejected','fulfilled']);
  const retry=styles('bank');assert.equal(links.length,3);assert.notEqual(links[2],sale);
  links[2].onload();await retry;await styles('peanutmine');assert.equal(links.length,3);
});

test('all housing rooms share one sheet, the book room waits separately, and neither blocks the station',async()=>{
  const h=harness(),doc=h.context.document,styles=h.context.BoxSceneLoading.prepareStyles,links=[];
  const html=fs.readFileSync(new URL('../public/legacy/game.html',import.meta.url),'utf8');
  for(const id of ['home','library']){
    const marker=doc.createElement('meta');marker.id=id+'StylesAnchor';h.body.append(marker);
    assert.ok(html.includes('id="'+marker.id+'"'));
    assert.ok(!html.includes('href="local-'+id+'.css'));
  }
  const tags=[];assert.ok(!html.includes('src="local-library.js'));
  doc.head={appendChild(el){tags.push(el);},querySelectorAll(){return links;},insertBefore(link,before){
    assert.equal(before.id,link.dataset.sheetGroup+'StylesAnchor');
    assert.ok(fs.existsSync(new URL('../public/legacy/'+link.href.split('?')[0],import.meta.url)));
    link.remove=()=>links.splice(links.indexOf(link),1);links.push(link);
  }};
  await styles('1');assert.equal(links.length,0);assert.equal(tags.length,0);
  const rooms=['home','homeEarly','mushroom1','garden1','bear1','strawberry1'];
  const pending=rooms.map(styles),shelf=styles('book');
  assert.deepEqual(links.map(link=>link.href.split('?')[0]),['local-home.css','local-library.css']);
  links[0].onload();await Promise.all(pending);
  links[1].onerror();await assert.rejects(shelf,/图书馆/);
  assert.equal(tags.length,1);assert.match(tags[0].src,/^local-library\.js\?/);
  tags[0].onerror();await tick();
  const again=styles('book'),repeated=styles('book');links[1].onload();
  assert.equal(tags.length,2);assert.equal(links.length,2);
  const script=fs.readFileSync(path.join(legacy,tags[1].src.split('?')[0]),'utf8');
  vm.runInContext(script,h.context);const registered=h.context.BoxLibrary;
  assert.equal(registered.visible,false);tags[1].onload();await Promise.all([again,repeated]);
  vm.runInContext(script,h.context);assert.strictEqual(h.context.BoxLibrary,registered);
  assert.equal(typeof registered.mount(),'function');assert.equal(registered.visible,false);
  await styles('mushroom1');await styles('book');assert.equal(links.length,2);assert.equal(tags.length,2);
});

test('the ditch needs trail art, activities and coastal styles; none blocks a central-station start',async()=>{
  const h=harness(),doc=h.context.document,styles=h.context.BoxSceneLoading.prepareStyles,links=[];
  const html=fs.readFileSync(new URL('../public/legacy/game.html',import.meta.url),'utf8');
  for(const id of ['worldBattle','expeditions','dive']){
    const a=doc.createElement('meta');a.id=id+'StylesAnchor';h.body.append(a);
    assert.ok(html.includes('id="'+a.id+'"'));
  }
  doc.head={querySelectorAll(){return links;},insertBefore(link,before){
    assert.equal(before.id,link.dataset.sheetGroup+'StylesAnchor');
    link.remove=()=>links.splice(links.indexOf(link),1);links.push(link);
  }};
  const tags=[];doc.head.appendChild=tag=>{tags.push(tag);};
  assert.ok(!html.includes('local-world-battles.js'));
  await styles('1');assert.equal(links.length,0);assert.equal(tags.length,0);
  const trip=styles('ditch'),dive=styles('8');
  assert.equal(tags.length,1);assert.match(tags[0].src,/^local-world-battles\.js\?/);
  const script=fs.readFileSync(path.join(legacy,tags[0].src.split('?')[0]),'utf8');
  doc.addEventListener=()=>{};
  vm.runInContext(script,h.context);
  assert.equal(typeof h.context.LocalWorldBattles.configure,'function');tags[0].onload();
  assert.deepEqual(links.map(a=>a.href.split('?')[0]),['local-world-battles.css','local-expeditions.css','local-dive.css']);
  links[2].onload();await styles('inn');await styles('divingroom');await styles('ballRoom');await styles('colaShip');
  links[0].onload();await dive;
  links[1].onload();await trip;
  await styles('beach');await styles('volcano');assert.equal(links.length,3);assert.equal(tags.length,1);
});

test('the ranch oath, parrot greeting and visitor book load only in scenes that actually mount them',async()=>{
  const h=harness(),doc=h.context.document,styles=h.context.BoxSceneLoading.prepareStyles,links=[];
  const html=fs.readFileSync(path.join(legacy,'game.html'),'utf8');
  const ctx={};
  vm.runInNewContext(fs.readFileSync(path.join(legacy,'local-loading.js'),'utf8'),ctx);
  const entry=ctx.BoxLoading.assetGroups.gameEntry.map(url=>url.split('?')[0].split('/').pop());
  for(const [id,sheet] of [['oath','local-oath.css'],['welcome','local-home-welcome.css'],['visitors','local-home-visitors.css']]){
    const marker=doc.createElement('meta');marker.id=id+'StylesAnchor';h.body.append(marker);
    assert.ok(html.includes('id="'+marker.id+'"'));
    assert.ok(!html.includes('href="'+sheet)&&!entry.includes(sheet));
  }
  doc.head={querySelectorAll(){return links;},insertBefore(link,anchor){
    assert.equal(anchor.id,link.dataset.sheetGroup+'StylesAnchor');
    assert.ok(fs.existsSync(path.join(legacy,link.href.split('?')[0])));
    link.remove=()=>links.splice(links.indexOf(link),1);links.push(link);
  }};
  await styles('1');await styles('garage');assert.equal(links.length,0);
  const farm=styles('farm'),interior=styles('mushroom1');
  assert.deepEqual(links.map(el=>el.dataset.sheetGroup),['visitors']);
  const yard=styles('homeEarly'),home=styles('home'),ranch=styles('ranch');
  assert.deepEqual(links.map(el=>el.dataset.sheetGroup),['visitors','welcome','oath']);
  links[0].onload();await Promise.all([farm,interior]);
  links[1].onload();await Promise.all([yard,home]);
  links[2].onerror();await assert.rejects(ranch,/桃园结义/);
  const retry=styles('ranch');links[2].onload();await retry;
  await styles('garden1');await styles('bear1');await styles('strawberry1');
  assert.equal(links.length,3);
});

function withPlate(h){
  const ctx=h.context;ctx.URL=URL;ctx.document.baseURI='http://localhost/legacy/game.html';
  ctx.performance={now:()=>0};ctx.cancelAnimationFrame=ctx.clearTimeout;
  vm.runInContext(fs.readFileSync(path.join(legacy,'local-loading.js'),'utf8'),ctx);
  return h;
}
test('03 02:42: destination and real decoded counter, no wait on poster art, clean disposal including the mouse',{timeout:5000},async()=>{
  const h=withPlate(harness({assets:{home:['/a.jpg','/b.png','/a.jpg']}}));
  const trip=h.api.start('home');await h.finish(h.images[0]);
  await h.advance(99);assert.equal(h.layer,null);await h.advance(1);
  const layer=h.layer,count=layer.querySelector('.loading-count');
  assert.match(layer.querySelector('.loading-kunta').style.backgroundImage,/music-week-kunta-v1.webp/);
  assert.equal(layer.querySelector('.box-loading-status').textContent,'正在进入home……');
  assert.ok(!layer.querySelector('.box-loading-mouse').hidden);
  assert.equal(h.images.length,2);assert.equal(count.textContent,'33%  [1/3]');
  await h.finish(h.images[1]);await h.advance(32);
  assert.deepEqual(h.commits,['home']);assert.equal(count.textContent,'66%  [2/3]');
  assert.equal(h.context.BoxLoading.active,false);
  h.finalDecode.resolve();assert.equal(await trip,true);assert.equal(count.textContent,'100%  [3/3]');
  assert.equal(h.layer,null);assert.equal(h.timers.size,0);assert.equal(h.inputHandlers,0);
});
test('a late sheet, failed image and obsolete retry cannot advance a new trip',{timeout:5000},async()=>{
  const h=withPlate(harness({assets:{farm:['/farm.jpg'],inn:['/inn.jpg']}})),links=[];
  const sheet=h.context.document.createElement('meta');sheet.id='farmStylesAnchor';h.body.append(sheet);
  h.context.document.head={querySelectorAll:()=>links,insertBefore:node=>links.push(node)};
  const trip=h.api.start('farm');await h.advance(100);
  const count=h.layer.querySelector('.loading-count');
  await h.finish(h.images[0]);assert.equal(count.textContent,'16%  [1/6]');
  links[0].onerror();await tick();
  assert.equal(h.layer.dataset.state,'error');
  const [again,cancel]=h.layer.querySelectorAll('button');
  assert.equal(again.textContent,'重试');assert.equal(cancel.textContent,'取消');
  again.click();assert.equal(links.length,5);
  for(const link of links.slice(1,4))link.onload();await tick();
  assert.equal(count.textContent,'66%  [4/6]');
  links[4].onerror();await tick();again.click();cancel.click();
  assert.equal(links.length,5);assert.equal(h.api.active,true);
  const next=h.api.start('inn');assert.equal(await trip,false);assert.equal(h.layer,null);
  await h.advance(100);h.images[1].fail();await tick();
  const buttons=h.layer.querySelectorAll('button');assert.equal(buttons.length,2);
  buttons[1].click();assert.equal(await next,false);assert.equal(h.timers.size,0);
  assert.equal(h.current,'coffee2');assert.equal(h.inputHandlers,0);
});
test('decorative poster failure and cached destinations do not affect arrival',{timeout:5000},async()=>{
  const h=withPlate(harness());let calls=0;
  h.context.BoxLoading.mountScene=()=>{calls++;throw Error('decorative problem');};
  const cold=h.api.start('west');await h.advance(100);assert.ok(h.layer.querySelector('.scene-loading-panel'));
  await h.finish(h.images[0]);await h.advance(32);h.finalDecode.resolve();assert.equal(await cold,true);
  assert.equal(await h.api.start('west'),true);assert.equal(calls,1);assert.equal(h.timers.size,0);
});

test('a portable car collection shares a retryable sheet with the garage without prefetching PK or workshop',async()=>{
  const h=harness(),doc=h.context.document,styles=h.context.BoxSceneLoading.prepareStyles,links=[];
  const html=fs.readFileSync(path.join(legacy,'game.html'),'utf8'),ctx={};
  vm.runInNewContext(fs.readFileSync(path.join(legacy,'local-loading.js'),'utf8'),ctx);
  const {gameEntry,game}=ctx.BoxLoading.assetGroups;
  const sheets=['local-garage-growth.css','local-garage-pk.css','local-garage-workshop.css'];
  for(const id of ['garageGrowth','garagePK','garageWorkshop']){
    const marker=doc.createElement('meta');marker.id=id+'StylesAnchor';h.body.append(marker);
    assert.ok(html.includes('id="'+marker.id+'"'));
  }
  doc.head={querySelectorAll(){return links;},insertBefore(link,anchor){
    assert.equal(anchor.id,link.dataset.sheetGroup+'StylesAnchor');
    assert.ok(!html.includes('href="'+link.href)&&!gameEntry.includes('/legacy/'+link.href));
    assert.ok(game.includes('/legacy/'+link.href));
    link.remove=()=>links.splice(links.indexOf(link),1);links.push(link);
  }};
  await styles('1');await styles('home');assert.equal(links.length,0);
  const first=styles('garageInventory');
  assert.equal(links.length,1);links[0].onerror();await assert.rejects(first,/我的赛车/);
  const retry=styles('garageInventory'),door=styles('garage');
  assert.deepEqual(links.map(link=>link.href.split('?')[0]),sheets);
  links[0].onload();await retry;
  links[1].onload();links[2].onload();await door;
  await styles('garageInventory');await styles('garage');assert.equal(links.length,3);
});

test('梦想之藤只在两种院子载入，直接进院和二次转场共用同一份样式',async()=>{
  const h=harness(),doc=h.context.document,styles=h.context.BoxSceneLoading.prepareStyles,links=[];
  const html=fs.readFileSync(path.join(legacy,'game.html'),'utf8');
  assert.match(html,/id="dreamStylesAnchor"/);assert.doesNotMatch(html,/href="local-dream\.css/);
  const marker=doc.createElement('meta');marker.id='dreamStylesAnchor';h.body.append(marker);
  doc.head={querySelectorAll(){return links;},insertBefore(link,anchor){
    assert.equal(anchor,marker);assert.equal(link.href.split('?')[0],'local-dream.css');
    assert.ok(fs.existsSync(path.join(legacy,'local-dream.css')));
    link.remove=()=>links.splice(links.indexOf(link),1);links.push(link);
  }};
  await styles('1');await styles('farm');await styles('mushroom1');assert.equal(links.length,0);
  const first=styles('home'),again=styles('homeEarly');
  assert.equal(links.length,1);links[0].onload();await Promise.all([first,again]);
  await styles('home');assert.equal(links.length,1);
});

test('fireworks code stays out of other rooms and loads once, with retry before scene commit',async()=>{
  const {context}=harness(),prepare=context.BoxSceneLoading.prepareStyles,tags=[];
  context.document.head={appendChild(el){tags.push(el);}};
  await prepare('1');assert.equal(tags.length,0);
  const first=prepare('newYearPlaza');assert.equal(tags[0].tagName,'SCRIPT');assert.match(tags[0].src,/^local-plaza\.js\?/);
  tags[0].onerror();await assert.rejects(first,/烟火大会/);
  const retries=[prepare('newYearPlaza'),prepare('newYearPlaza')];
  assert.equal(tags.length,2);context.BoxPlaza={mount(){assert.fail('preparing should never start the show');}};
  tags[1].onload();await Promise.all(retries);await prepare('newYearPlaza');assert.equal(tags.length,2);
});

test('sky launches automatically, aims at scaled taps, respects reduced motion and releases the animation on travel',()=>{
  const {context,emit,events,timers}=harness(),changes=[],lines=[],sounds=[];
  function listenable(obj){
    const fns=new Map();
    obj.addEventListener=(k,fn)=>fns.set(k,fn);
    obj.removeEventListener=k=>fns.delete(k);
    obj.fire=(k,detail={})=>fns.get(k)?.({preventDefault(){},stopPropagation(){},...detail});
    return fns;
  }
  const media={matches:false},host=context.document.createElement('div'),doc=context.document;
  const local=listenable(host),prefs=listenable(media),page=listenable(doc);
  const pen={beginPath(){},stroke(){},clearRect(){},moveTo(){},lineTo(x,y){lines.push([x,y]);}};
  const old=doc.createElement;doc.createElement=tag=>{const el=old(tag);el.getContext=()=>pen;return el;};
  Object.assign(host,{isConnected:true,getBoundingClientRect:()=>({left:100,top:35,width:512,height:215}),
    setPointerCapture(id){changes.push(id);},hasPointerCapture(){return true;},releasePointerCapture(id){changes.push(-id);}});
  context.matchMedia=()=>media;context.cancelAnimationFrame=id=>timers.delete(id);
  context.BoxAudio={playEffect:id=>sounds.push(id)};
  const raf=()=>[...timers].filter(([,job])=>job.raf);
  let t=0;
  const run=count=>{for(let i=0;i<count;i++){
    assert.equal(raf().length,1);const [key,job]=raf()[0];timers.delete(key);job.fn(t+=17);
  }};
  const count=()=>[...events.values()].reduce((n,fns)=>n+fns.length,0),prior=count();
  vm.runInContext(fs.readFileSync(path.join(legacy,'local-plaza.js'),'utf8'),context);
  const unmount=context.BoxPlaza.mount(host);run(55);assert.ok(sounds.length>=1);assert.ok(lines.length>0);
  host.fire('pointerdown',{clientX:212,clientY:80,button:0,pointerId:4});
  run(14);host.fire('pointercancel',{pointerId:4});assert.deepEqual(changes,[4,-4]);
  run(35);assert.ok(lines.some(([x,y])=>Math.abs(x-224)<2&&Math.abs(y-90)<2));
  doc.hidden=true;doc.fire('visibilitychange');assert.equal(raf().length,0);
  doc.hidden=false;doc.fire('visibilitychange');run(1);emit('pagehide');assert.equal(raf().length,0);emit('pageshow');run(1);
  media.matches=true;media.fire('change');assert.equal(raf().length,0);
  host.fire('click',{detail:0});run(1);assert.ok(raf().length);
  unmount();assert.equal(raf().length,0);assert.equal(count(),prior);
  assert.equal(local.size+prefs.size+page.size,0);assert.equal(host.children.length,0);
});

test('flea picker and fifty rooms share two lazy scripts and styles, with independent retries',async()=>{
  const h=harness(),doc=h.context.document,prepare=h.context.BoxSceneLoading.prepareStyles,links=[],tags=[];
  for(const id of ['flea','fleaMarket']){
    const marker=doc.createElement('meta');marker.id=id+'StylesAnchor';h.body.append(marker);
  }
  doc.head={appendChild(t){tags.push(t);},querySelectorAll(){return links;},insertBefore(t,a){
    assert.equal(a.id,t.dataset.sheetGroup+'StylesAnchor');links.push(t);
  }};
  await prepare('shichang51');await prepare('5');assert.equal(tags.length+links.length,0);
  const task=prepare('shichang50');assert.equal(links.length,2);assert.equal(tags.length,2);
  links.forEach(link=>link.onload());h.context.BoxFlea={sceneChanged(){assert.fail('no mount before arrival');}};
  tags[0].onload();tags[1].onerror();await assert.rejects(task,/摊位/);
  const retry=[prepare('shichang'),prepare('shichang01')];assert.equal(tags.length,3);
  h.context.BoxFleaMarket={init(){assert.fail('no init before arrival');}};tags[2].onload();await Promise.all(retry);
  for(let i=1;i<=50;i++)await prepare('shichang'+String(i).padStart(2,'0'));
  assert.equal(tags.length,3);assert.equal(links.length,2);
});

test('取材场景首次进入按需载入物件互动，重复进场共用脚本和样式',async()=>{
  for(const room of ['stonehenge','nongshe','pyramid','square','beach','7']){
    const h=harness(),doc=h.context.document,prepare=h.context.BoxSceneLoading.prepareStyles;
    const marker=doc.createElement('meta'),links=[],tags=[];
    marker.id='fieldStylesAnchor';h.body.append(marker);
    doc.head={querySelectorAll(){return links;},insertBefore(link,at){assert.equal(at,marker);links.push(link);},
      appendChild(tag){tags.push(tag);}};
    const initial=prepare(room),same=prepare(room);
    assert.equal(tags.length,1);assert.equal(links.length,1);
    assert.match(tags[0].src,/^local-station-interactions\.js\?/);
    assert.match(links[0].href,/^local-station-interactions\.css\?/);
    vm.runInContext(fs.readFileSync(path.join(legacy,tags[0].src.split('?')[0]),'utf8'),h.context);
    tags[0].onload();links[0].onload();await Promise.all([initial,same]);
    for(const scene of ['1','7','stonehenge','nongshe','pyramid','square','beach']){
      assert.ok(h.context.BoxStationInteractions.supports(scene));await prepare(scene);
    }
    assert.equal(tags.length,1);assert.equal(links.length,1);
    assert.equal(h.context.BoxStationInteractions.visible,false);
  }
});

test('车站和漂流瓶共用按场景载入的动作脚本，失败后重试，不阻塞无关场景',async()=>{
  const h=harness(),doc=h.context.document,styles=h.context.BoxSceneLoading.prepareStyles,links=[],tags=[];
  const html=fs.readFileSync(path.join(legacy,'game.html'),'utf8'),ctx={};
  vm.runInNewContext(fs.readFileSync(path.join(legacy,'local-loading.js'),'utf8'),ctx);
  const {gameEntry,game}=ctx.BoxLoading.assetGroups;
  const marker=doc.createElement('meta');marker.id='fieldStylesAnchor';h.body.append(marker);
  assert.ok(html.includes('id="fieldStylesAnchor"'));assert.ok(!/local-station-interactions\.(js|css)/.test(html));
  doc.head={querySelectorAll(){return links;},insertBefore(link,before){assert.equal(before,marker);links.push(link);},appendChild(tag){tags.push(tag);}};
  await styles('home');assert.equal(tags.length,0);assert.equal(links.length,0);
  const first=styles('1'),again=styles('7');
  assert.equal(links.length,1);assert.equal(tags.length,1);
  for(const url of [links[0].href,tags[0].src]){
    assert.ok(game.includes('/legacy/'+url));assert.ok(!gameEntry.includes('/legacy/'+url));
    assert.ok(fs.existsSync(path.join(legacy,url.split('?')[0])));
  }
  links[0].onload();tags[0].onerror();await Promise.all([first,again].map(p=>assert.rejects(p,/物件互动/)));
  const retry=styles('7');
  assert.equal(links.length,1);assert.equal(tags.length,2);
  const script=fs.readFileSync(path.join(legacy,tags[1].src.split('?')[0]),'utf8');
  vm.runInContext(script,h.context);const api=h.context.BoxStationInteractions;assert.equal(api.visible,false);
  tags[1].onload();await retry;await styles('1');assert.equal(tags.length,2);
  vm.runInContext(script,h.context);assert.equal(h.context.BoxStationInteractions,api);
  // Book still has its own activity. Completing it must not spawn another
  // field loader; resolve the real second module in this fake head.
  for(const room of ['1','5','6','7','10','ballRoom','book','treeHouse','peanutplanet','gamehall','stonehenge','nongshe','pyramid','square','beach']){
    assert.ok(api.supports(room),room);
    const ready=styles(room);
    if(room==='book'){
      assert.match(tags[2].src,/^local-library\.js\?/);
      vm.runInContext(fs.readFileSync(path.join(legacy,tags[2].src.split('?')[0]),'utf8'),h.context);
      tags[2].onload();
    }
    await ready;
  }
  assert.equal(tags.length,3);assert.equal(links.length,1);
  assert.ok(!api.supports('home'));
});

test('家具工坊按需载入，打开房间不下载，失败后只重试缺少的模块',async()=>{
  const h=harness(),doc=h.context.document,api=h.context.BoxSceneLoading,links=[],tags=[];
  const marker=doc.createElement('meta');marker.id='craftFurnitureStylesAnchor';h.body.append(marker);
  const html=fs.readFileSync(path.join(legacy,'game.html'),'utf8'),ctx={};
  assert.ok(html.includes('id="craftFurnitureStylesAnchor"'));assert.ok(!html.includes('local-craft-furniture.'));
  vm.runInNewContext(fs.readFileSync(path.join(legacy,'local-loading.js'),'utf8'),ctx);
  const {gameEntry,game}=ctx.BoxLoading.assetGroups;
  doc.head={querySelectorAll(){return links;},insertBefore(link,before){assert.equal(before,marker);links.push(link);},appendChild(tag){tags.push(tag);}};
  await api.prepareStyles('mushroom1');assert.equal(tags.length+links.length,0);
  const a=api.prepareFurniture(),b=api.prepareFurniture();
  assert.equal(links.length,1);assert.equal(tags.length,1);
  for(const url of [links[0].href,tags[0].src]){
    assert.ok(game.includes('/legacy/'+url));assert.ok(!gameEntry.includes('/legacy/'+url));
    assert.ok(fs.existsSync(path.join(legacy,url.split('?')[0])));
  }
  links[0].onload();tags[0].onerror();
  await Promise.all([a,b].map(p=>assert.rejects(p,/家具配方/)));
  const retry=api.prepareFurniture();
  assert.equal(links.length,1);assert.equal(tags.length,2);
  vm.runInContext(fs.readFileSync(path.join(legacy,tags[1].src.split('?')[0]),'utf8'),h.context);
  tags[1].onload();await retry;await api.prepareFurniture();assert.equal(tags.length,2);
});

test('职业课程只在打开时取脚本与样式，重复点击不重复下载，重试不会重载成功的部分',async()=>{
  const h=harness(),doc=h.context.document,api=h.context.BoxSceneLoading,links=[],tags=[];
  const marker=doc.createElement('meta');marker.id='professionStylesAnchor';h.body.append(marker);
  const html=fs.readFileSync(path.join(legacy,'game.html'),'utf8'),ctx={};
  assert.ok(html.includes('id="professionStylesAnchor"'));assert.ok(!html.includes('local-professions.'));
  vm.runInNewContext(fs.readFileSync(path.join(legacy,'local-loading.js'),'utf8'),ctx);
  const {gameEntry,game}=ctx.BoxLoading.assetGroups;
  doc.head={querySelectorAll(){return links;},insertBefore(link,before){assert.equal(before,marker);links.push(link);},appendChild(tag){tags.push(tag);}};
  await api.prepareStyles('coffee2');assert.equal(tags.length+links.length,0);
  const a=api.prepareProfessions(),b=api.prepareProfessions();
  assert.equal(links.length,1);assert.equal(tags.length,1);
  for(const url of [links[0].href,tags[0].src]){
    assert.ok(game.includes('/legacy/'+url));assert.ok(!gameEntry.includes('/legacy/'+url));
    assert.ok(fs.existsSync(path.join(legacy,url.split('?')[0])));
  }
  vm.runInContext(fs.readFileSync(path.join(legacy,tags[0].src.split('?')[0]),'utf8'),h.context);
  tags[0].onload();links[0].onerror();
  await Promise.all([a,b].map(p=>assert.rejects(p,/职业/)));
  const retry=api.prepareProfessions();assert.equal(links.length,2);assert.equal(tags.length,1);
  links[1].onload();await retry;await api.prepareProfessions();assert.equal(links.length,2);
});

test('职业帽互动在首次请教时按需加载；脚本失败可重试，清单与入口版本一致',async()=>{
  const h=harness(),doc=h.context.document,api=h.context.BoxSceneLoading,links=[],tags=[];
  const marker=doc.createElement('meta');marker.id='hatSkillsStylesAnchor';h.body.append(marker);
  const html=fs.readFileSync(path.join(legacy,'game.html'),'utf8'),ctx={};
  assert.ok(html.includes('id="hatSkillsStylesAnchor"'));assert.ok(!html.includes('local-hat-skills.'));
  vm.runInNewContext(fs.readFileSync(path.join(legacy,'local-loading.js'),'utf8'),ctx);
  const {gameEntry,game}=ctx.BoxLoading.assetGroups;
  doc.head={querySelectorAll(){return links;},insertBefore(link,before){assert.equal(before,marker);links.push(link);},appendChild(tag){tags.push(tag);}};
  const a=api.prepareHatSkills(),b=api.prepareHatSkills();
  assert.equal(tags.length,1);assert.equal(links.length,1);
  for(const url of [links[0].href,tags[0].src]){
    assert.ok(game.includes('/legacy/'+url));assert.ok(!gameEntry.includes('/legacy/'+url));
    assert.ok(fs.existsSync(path.join(legacy,url.split('?')[0])));
  }
  links[0].onload();tags[0].onerror();await Promise.all([a,b].map(p=>assert.rejects(p,/盒帽/)));
  const retry=api.prepareHatSkills();assert.equal(links.length,1);assert.equal(tags.length,2);
  vm.runInContext(fs.readFileSync(path.join(legacy,tags[1].src.split('?')[0]),'utf8'),h.context);
  tags[1].onload();await retry;await api.prepareHatSkills();assert.equal(tags.length,2);
});

test('farm-only activities: load on arrival, retry one missing module, keep visitor read-only and use live callbacks',async()=>{
  const h=harness(),w=h.context,doc=w.document,tags=[];
  const html=fs.readFileSync(path.join(legacy,'game.html'),'utf8');
  assert.match(html,/id="farmActivitiesAnchor"/);
  assert.doesNotMatch(html,/src="local-farm-(guide|flip|delivery)\.js/);
  const anchor=doc.createElement('meta');anchor.id='farmActivitiesAnchor';h.body.append(anchor);
  doc.head={appendChild(node){tags.push(node);node.remove=()=>{};}};
  const prepare=w.BoxSceneLoading.prepareStyles,events=[];
  w.BoxAPI={getProfile:()=>({account:'alice',scene:'farm'})};w.BoxFarm={ownerAccount:'visitor',refresh:()=>events.push('refresh')};
  w.BoxGame={closePanels:()=>events.push('close'),stop:()=>events.push('stop')};
  await prepare('tang');assert.equal(tags.length,0);
  const p=prepare('farm'),q=prepare('farm');
  assert.deepEqual(tags.map(t=>t.src.split('?')[0]),['local-farm-guide.js','local-farm-delivery.js','local-farm-flip.js']);
  for(const tag of tags)assert.ok(fs.existsSync(path.join(legacy,tag.src.split('?')[0])));
  const registered={},module=key=>({init(value){registered[key]=value;},setOwner(value){registered[key].owner=value;}});
  w.BoxFarmGuide=module('guide');w.BoxFarmDelivery=module('delivery');
  tags[0].onload();tags[1].onload();tags[2].onerror();await assert.rejects(p,/幸运格子/);await assert.rejects(q,/幸运格子/);
  assert.equal(registered.guide.owner,'visitor');assert.equal(registered.delivery.owner,'visitor');
  w.BoxFarm.ownerAccount='';const back=prepare('farm');assert.equal(tags.length,4);
  w.BoxFarmFlip=module('flip');tags[3].onload();await back;await prepare('farm');assert.equal(tags.length,4);
  assert.equal(registered.delivery.owner,'');assert.equal(registered.flip.profile.account,'alice');
  registered.flip.stopMovement();registered.flip.onReward();assert.deepEqual(events,['close','stop','refresh']);
});

test('出生证、银河零件与矿场只随对应场景加载，梦乡也有挖矿提醒；预取失败允许重试',async()=>{
  const h=harness(),doc=h.context.document,styles=h.context.BoxSceneLoading.prepareStyles,links=[],tags=[];
  const html=fs.readFileSync(path.join(legacy,'game.html'),'utf8'),ctx={};
  vm.runInNewContext(fs.readFileSync(path.join(legacy,'local-loading.js'),'utf8'),ctx);
  const {gameEntry,game}=ctx.BoxLoading.assetGroups;
  for(const id of ['sceneCountersAnchor','birthStylesAnchor','galaxyPartsStylesAnchor','miningStylesAnchor']){
    assert.ok(html.includes('id="'+id+'"'));
    const marker=doc.createElement('meta');marker.id=id;h.body.append(marker);
  }
  doc.head={querySelectorAll(){return links;},insertBefore(t,a){
    assert.equal(a.id,t.dataset.sheetGroup+'StylesAnchor');links.push(t);
  },appendChild(tag){tags.push(tag);}};
  for(const room of ['home','shichang01','2','7','1'])await styles(room);
  assert.equal(links.length+tags.length,0);
  const activate=(index,name)=>{
    const js=fs.readFileSync(path.join(legacy,tags[index].src.split('?')[0]),'utf8');
    vm.runInContext(js,h.context);const desk=h.context[name];assert.ok(desk?.init);
    vm.runInContext(js,h.context);assert.equal(h.context[name],desk);
    tags[index].onload();
  };
  const a=styles('5'),b=styles('5');
  assert.equal(tags.length,1);assert.equal(links.length,1);assert.match(tags[0].src,/birth-certificate/);
  links[0].onload();activate(0,'BoxBirth');await Promise.all([a,b]);
  const before=styles('10'),also=styles('peanutplanet');
  assert.equal(links.length,2);assert.equal(tags.length,3);assert.match(tags[1].src,/galaxy-parts/);
  links[1].onload();activate(1,'BoxGalaxyParts');tags[2].onerror();
  await assert.rejects(before,/矿场/);await also;
  const bank=styles('bank'),mine=styles('peanutmine'),dream=styles('10');
  assert.equal(links.length,3);assert.equal(tags.length,4);assert.equal(tags[2].src,tags[3].src);
  links[2].onload();activate(3,'BoxMining');await Promise.all([bank,mine,dream]);
  for(const url of [...links.map(t=>t.href),...tags.map(t=>t.src)]){
    assert.ok(game.includes('/legacy/'+url));assert.ok(!gameEntry.includes('/legacy/'+url));
    assert.ok(fs.existsSync(path.join(legacy,url.split('?')[0])));assert.ok(!html.includes(url.split('?')[0]));
  }
});

test('留言工具只在能翻木书的场景按需准备；失败不当作已加载',async()=>{
  const h=harness(),doc=h.context.document,styles=h.context.BoxSceneLoading.prepareStyles,tags=[];
  const marker=doc.createElement('meta');marker.id='homeNotesAnchor';h.body.append(marker);
  assert.ok(fs.readFileSync(path.join(legacy,'game.html'),'utf8').includes('id="homeNotesAnchor"'));
  doc.head={appendChild:t=>tags.push(t)};
  await styles('1');await styles('garage');assert.equal(tags.length,0);
  const before=styles('home');assert.equal(tags.length,1);
  tags[0].onerror();await assert.rejects(before,/留言板/);
  const next=styles('homeEarly'),farm=styles('farm');
  assert.equal(tags.length,2);assert.equal(tags[1].src,tags[0].src);
  const js=fs.readFileSync(path.join(legacy,tags[1].src.split('?')[0]),'utf8');
  vm.runInContext(js,h.context);const registered=h.context.BoxHomeNotes;
  vm.runInContext(js,h.context);assert.equal(registered,h.context.BoxHomeNotes);
  tags[1].onload();await Promise.all([next,farm]);await styles('strawberry1');assert.equal(tags.length,2);
  const ctx={};vm.runInNewContext(fs.readFileSync(path.join(legacy,'local-loading.js'),'utf8'),ctx);
  const {gameEntry,game}=ctx.BoxLoading.assetGroups;
  assert.ok(!gameEntry.includes('/legacy/'+tags[1].src));assert.ok(game.includes('/legacy/'+tags[1].src));
});

test('格子屋仅在玩家打开装扮大赛时加载展厅；共享请求和重试不影响逛小家',async()=>{
  const h=harness(),doc=h.context.document,api=h.context.BoxSceneLoading,links=[],tags=[];
  const marker=doc.createElement('meta');marker.id='roomFairStylesAnchor';h.body.append(marker);
  const html=fs.readFileSync(path.join(legacy,'game.html'),'utf8'),ctx={};
  assert.ok(html.includes('id="roomFairStylesAnchor"'));assert.ok(!html.includes('local-room-fair.'));
  vm.runInNewContext(fs.readFileSync(path.join(legacy,'local-loading.js'),'utf8'),ctx);
  const {gameEntry,game}=ctx.BoxLoading.assetGroups;
  doc.head={querySelectorAll(){return links;},insertBefore(link,before){assert.equal(before,marker);links.push(link);},appendChild(tag){tags.push(tag);}};
  await api.prepareStyles('mushroom1');assert.equal(tags.length+links.length,0);
  const a=api.prepareRoomFair(),b=api.prepareRoomFair();
  assert.equal(tags.length,1);assert.equal(links.length,1);
  for(const url of [links[0].href,tags[0].src]){
    assert.ok(game.includes('/legacy/'+url));assert.ok(!gameEntry.includes('/legacy/'+url));
    assert.ok(fs.existsSync(path.join(legacy,url.split('?')[0])));
  }
  links[0].onload();tags[0].onerror();await Promise.all([a,b].map(p=>assert.rejects(p,/装扮大赛/)));
  const retry=api.prepareRoomFair();assert.equal(links.length,1);assert.equal(tags.length,2);
  const file=path.join(legacy,tags[1].src.split('?')[0]),source=fs.readFileSync(file,'utf8');
  vm.runInContext(source,h.context);
  assert.equal(h.context.BoxRoomFair.visible,false);
  const same=h.context.BoxRoomFair;vm.runInContext(source,h.context);assert.equal(same,h.context.BoxRoomFair);
  tags[1].onload();await retry;await api.prepareRoomFair();assert.equal(tags.length,2);
});

test('牧场和小家按需预备各自脚本，重复到达、加载失败和只预取不激活玩法',async()=>{
  const h=harness(),doc=h.context.document,prepare=h.context.BoxSceneLoading.prepareStyles,tags=[];
  const html=fs.readFileSync(path.join(legacy,'game.html'),'utf8'),ctx={};
  vm.runInNewContext(fs.readFileSync(path.join(legacy,'local-loading.js'),'utf8'),ctx);
  const {gameEntry,game}=ctx.BoxLoading.assetGroups;
  const marker=doc.createElement('meta');marker.id='lifeActivitiesAnchor';h.body.append(marker);
  assert.ok(html.includes('id="'+marker.id+'"'));doc.head={appendChild:tag=>tags.push(tag)};
  for(const room of ['1','bookshop','farm','gamehall'])await prepare(room);
  assert.equal(tags.length,0);
  const ranch=prepare('ranch'),home=prepare('home'),early=prepare('homeEarly');
  assert.deepEqual(tags.map(t=>t.src.split('?')[0]),['local-oath.js','local-dream.js']);
  tags[0].onerror();await assert.rejects(ranch,/桃园结义/);
  const retry=prepare('ranch');assert.equal(tags.length,3);
  const listening=[],add=h.context.addEventListener;
  h.context.addEventListener=(...args)=>{listening.push(args[0]);return add(...args);};
  for(const [i,key] of [[1,'BoxDream'],[2,'BoxOath']]){
    const url=tags[i].src,name=url.split('?')[0];
    assert.ok(!html.includes(name));assert.ok(!gameEntry.includes('/legacy/'+url));assert.ok(game.includes('/legacy/'+url));
    const code=fs.readFileSync(path.join(legacy,name),'utf8');
    vm.runInContext(code,h.context);const api=h.context[key];assert.equal(typeof api.init,'function');
    vm.runInContext(code,h.context);assert.equal(h.context[key],api);tags[i].onload();
  }
  await Promise.all([retry,home,early]);await prepare('homeEarly');await prepare('ranch');
  assert.equal(tags.length,3);assert.deepEqual(listening,[]);assert.equal(h.context.BoxOath.initialized,false);
});

test('首次进农场才按顺序装入工具和田地；背包种子提前可见，好友农场恢复不先读自己的田',async()=>{
  const h=harness(),w=h.context,doc=w.document,tags=[],owners=[];
  const source=name=>fs.readFileSync(path.join(legacy,name),'utf8');
  const ctx={};vm.runInNewContext(source('local-loading.js'),ctx);
  const {gameEntry,game}=ctx.BoxLoading.assetGroups;
  assert.ok(gameEntry.some(p=>p.includes('/local-farm-art.js')));
  assert.ok(!gameEntry.some(p=>/local-farm(?:-supplies|-center|-pollen|-prince|-talent|-fortune|-deer|-green|-yam|-neighbors)?\.js/.test(p)));
  const run=tag=>{assert.ok(game.some(p=>p.endsWith('/'+tag.src)));
    vm.runInContext(source(tag.src.split('?')[0]),w);tag.onload();};
  const marker=doc.createElement('meta');marker.id='farmActivitiesAnchor';h.body.append(marker);
  doc.head={appendChild(n){tags.push(n);}};
  w.BoxAPI={getProfile:()=>({account:'101',server:1}),request:()=>assert.fail('no farm read until room commit')};
  w.BoxSocial={ownerForScene:room=>room==='farm'?'202':'101'};w.BoxScenes={current:'coffee2'};
  const panel={init(){},setOwner:owner=>owners.push(owner)};
  w.BoxFarmGuide=panel;w.BoxFarmDelivery=panel;w.BoxFarmFlip=panel;
  const load=w.BoxSceneLoading.prepareStyles;vm.runInContext(source('local-farm-art.js'),w);
  assert.match(w.BoxFarmArt.backpackPicture({id:'22000001'},true).style.backgroundImage,/seed-ordinary-cotton/);
  assert.match(w.BoxFarmArt.backpackPicture({id:'22000017'},false).style.backgroundImage,/produce-bookflower/);
  await load('coffee2');assert.equal(tags.length,0);assert.equal(w.BoxFarm,undefined);
  const p=load('farm'),q=load('farm');
  assert.deepEqual(tags.map(t=>t.src.split('?')[0]),['supplies','prince','center','pollen','talent','fortune','yam','green','deer']
    .map(name=>'local-farm-'+name+'.js'));
  for(const index of [1,3,4,5,6,7,8])run(tags[index]);
  assert.equal(typeof w.createFarmGreen,'function');
  assert.equal(typeof w.createFarmYam,'function');
  assert.match(w.BoxFarmArt.backpackPicture({id:'christmas-cabin'},true).style.backgroundImage,/field\/christmas-cabin\.svg/);
  assert.match(w.BoxFarmArt.backpackPicture({id:'fortune-coin'},true).style.backgroundImage,/field\/fortune-coin\.svg/);
  assert.match(w.BoxFarmArt.backpackPicture({id:'talent-star'},true).style.backgroundImage,/field\/talent-star\.svg/);
  tags[0].onerror();await Promise.all([assert.rejects(p,/农场工具/),assert.rejects(q,/农场工具/)]);
  assert.equal(w.BoxFarm,undefined);assert.deepEqual(owners,[]);
  const retryCenter=load('farm');
  assert.equal(tags.length,10);assert.match(tags[9].src,/farm-supplies/);run(tags[9]);
  tags[2].onerror();await assert.rejects(retryCenter,/种子培育中心/);
  assert.equal(w.BoxFarm,undefined);assert.deepEqual(owners,[]);
  const retry=load('farm');assert.equal(tags.length,11);assert.equal(tags[10].src,tags[2].src);
  run(tags[10]);await tick();assert.equal(tags.length,12);
  assert.equal(typeof w.createFarmSeedCenter,'function');
  assert.match(tags[11].src,/local-farm\.js/);tags[11].onerror();await assert.rejects(retry,/农场/);
  const last=load('farm');await tick();assert.equal(tags.length,13);assert.equal(tags[12].src,tags[11].src);
  run(tags[12]);await last;assert.equal(w.BoxFarm.active,false);
  assert.equal(w.BoxFarm.ownerAccount,'202');assert.deepEqual(owners,['202','202','202']);
  w.BoxFarm.setOwner('');await load('farm');assert.equal(tags.length,13);
  assert.deepEqual(owners.slice(-3),['','','']);
  const neighbors=w.BoxSceneLoading.prepareFarmNeighbors;
  const first=neighbors(),same=neighbors();assert.equal(tags.length,14);
  assert.match(tags[13].src,/farm-neighbors/);tags[13].onerror();
  await Promise.all([assert.rejects(first,/邻居/),assert.rejects(same,/邻居/)]);
  const again=neighbors();run(tags[14]);await again;await neighbors();assert.equal(tags.length,15);
  const basket=w.BoxSceneLoading.preparePumpkinBasket;
  assert.ok(!gameEntry.some(p=>p.includes('local-farm-pumpkin.js')));
  assert.ok(game.includes('/legacy/canvas/east-seeds/basket.svg'));
  assert.equal(w.createPumpkinBasket,undefined);
  const pending=basket(),sameBasket=basket();assert.equal(tags.length,16);
  assert.match(tags[15].src,/local-farm-pumpkin\.js/);tags[15].onerror();
  await Promise.all([assert.rejects(pending,/南瓜篮/),assert.rejects(sameBasket,/南瓜篮/)]);
  const reload=basket();run(tags[16]);await reload;await basket();
  assert.equal(tags.length,17);assert.equal(typeof w.createPumpkinBasket,'function');
});

test('车库脚本按需加载 · 背包只取赛车手册，切场合并请求，失败可重试，预取不自动读车',async()=>{
  const h=harness(),w=h.context,doc=w.document,tags=[],context={};
  const html=fs.readFileSync(path.join(legacy,'game.html'),'utf8'),prepare=w.BoxSceneLoading.prepareStyles;
  assert.match(html,/id="garageActivitiesAnchor" src="local-garage-entry\.js/);
  assert.doesNotMatch(html,/src="local-garage-(growth|pk|workshop)\.js/);
  vm.runInNewContext(fs.readFileSync(path.join(legacy,'local-loading.js'),'utf8'),context);
  const {gameEntry,game}=context.BoxLoading.assetGroups;
  const marker=doc.createElement('script');marker.id='garageActivitiesAnchor';h.body.append(marker);
  doc.head={appendChild(node){
    assert.ok(!gameEntry.includes('/legacy/'+node.src)&&game.includes('/legacy/'+node.src));
    assert.ok(fs.existsSync(path.join(legacy,node.src.split('?')[0])));
    tags.push(node);node.remove=()=>{};
  }};
  await prepare('1');await prepare('farm');assert.equal(tags.length,0);
  const collection=prepare('garageInventory');assert.equal(tags.length,1);
  const a=prepare('garage'),b=prepare('garage');
  assert.deepEqual(tags.map(t=>t.src.split('?')[0]),['local-garage-growth.js','local-garage-pk.js','local-garage-workshop.js']);
  let calls=0;
  w.BoxGarageGrowth={init(){calls++;}};tags[0].onload();await collection;
  w.BoxGaragePK={init(){calls++;}};tags[1].onload();tags[2].onerror();
  await assert.rejects(a,/车库市场/);await assert.rejects(b,/车库市场/);
  const retry=prepare('garage');assert.equal(tags.length,4);assert.equal(tags[2].src,tags[3].src);
  w.BoxGarageWorkshop={init(){calls++;}};tags[3].onload();await retry;
  await prepare('garage');assert.equal(calls,0);assert.equal(tags.length,4);
});

function handbookEntry(){
  const h=harness(),w=h.context,d=w.document,links=[],tags=[],requests=[],trips=[];
  const read=name=>fs.readFileSync(path.join(legacy,name.split('?')[0]),'utf8');
  const create=d.createElement;
  d.createElement=tag=>{
    const el=create(tag);
    el.focus=()=>{d.activeElement=el;};
    Object.defineProperty(el,'isConnected',{get:()=>h.body.contains(el)});
    return el;
  };
  const anchor=create('meta');anchor.id='handbookStylesAnchor';h.body.append(anchor);
  d.head={querySelectorAll(){return links;},insertBefore(t,a){assert.equal(a,anchor);links.push(t);},appendChild(t){tags.push(t);}};
  w.BoxScenes={current:'townHall'};
  w.BoxAPI.adopt=()=>{};w.BoxAPI.request=async(url,opt)=>{requests.push([url,opt.body]);return {};};
  vm.runInContext(read('local-handbook-entry.js'),w);
  w.BoxHandbook.init({profile:h.profile,onAction:id=>trips.push(id)});
  const run=()=>{vm.runInContext(read(tags.at(-1).src),w);tags.at(-1).onload?.();};
  const layer=()=>d.getElementById('handbookLayer');
  return {h,w,links,tags,requests,trips,read,run,layer};
}

test('玩转手册 · 首屏只保留入口，首开时等脚本和样式齐备，关窗重开沿用原目录',async()=>{
  const {w,links,tags,requests,trips,read,run,layer}=handbookEntry();
  const html=read('game.html'),ctx={};
  vm.runInNewContext(read('local-loading.js'),ctx);
  const {gameEntry,game}=ctx.BoxLoading.assetGroups;
  assert.ok(html.includes('id="handbookStylesAnchor"')&&html.includes('src="local-handbook-entry.js?'));
  assert.ok(gameEntry.some(s=>s.includes('/local-handbook-entry.js?')));
  assert.equal(links.length+tags.length,0);
  const entry=w.BoxHandbook;
  assert.equal(entry.showHelp(),true);assert.equal(entry.showHelp(),false);
  for(const url of [tags[0].src,links[0].href]){
    assert.ok(!html.includes(url)&&!gameEntry.includes('/legacy/'+url)&&game.includes('/legacy/'+url));
  }
  run();await tick();
  assert.equal(w.BoxHandbook,entry);assert.equal(requests.length,0);
  assert.equal(layer().className,'handbook-wait');
  links[0].onload();await tick();
  assert.ok(layer().querySelector('.handbook-help'));
  assert.equal(requests.length,1);assert.equal(requests[0][0],'/api/reader/read');
  assert.equal(requests[0][1].publication,'help');
  w.BoxHandbook.close();w.BoxHandbook.open('planting');
  assert.equal(w.BoxHandbook.category,'planting');
  await w.BoxHandbook.handleAction('farm');
  assert.deepEqual(trips,['farm']);assert.equal(layer(),null);
  assert.equal(links.length+tags.length,2);
});

test('玩转手册 · 离场换号、换站、换主人及手动取消后，迟到的帮助页不提交阅读',async()=>{
  for(const change of [
    e=>e.h.emit('box:profile',{account:'other',server:1}),e=>e.h.emit('box:scenechanged'),e=>e.h.emit('pagehide'),e=>e.h.emit('box:logout'),
    e=>e.h.profile.account='other',e=>e.h.profile.server++,e=>e.h.profile.visitOwner='other',
    e=>e.layer().onkeydown({key:'Escape',preventDefault(){},stopPropagation(){}}),
    e=>e.w.BoxScenes.current='home',e=>e.w.BoxHandbook.close(),e=>e.layer().querySelector('button').click()
  ]){
    const e=handbookEntry();
    e.w.BoxHandbook.showHelp();change(e);e.run();e.links[0].onload();await tick();
    assert.equal(e.layer(),null);assert.equal(e.requests.length,0);
  }
  const e=handbookEntry();
  e.w.BoxHandbook.showHelp();e.w.BoxHandbook.close();e.w.BoxHandbook.promptMap();
  e.run();e.links[0].onload();await tick();
  assert.equal(e.requests.length,0);assert.ok(e.layer().querySelector('.hb-intro-open'));
  assert.equal(e.links.length+e.tags.length,2);
});

test('玩转手册 · 样式失败、脚本超时可逐项重试，收到新手完成状态不再强开引导',async()=>{
  const {h,w,links,tags,requests,run,layer}=handbookEntry();
  w.BoxHandbook.promptMap();
  links[0].onerror();await tick();
  const retry=layer().querySelector('button');
  assert.equal(retry.textContent,'重试');retry.click();retry.click();
  assert.equal(links.length,2);assert.equal(tags.length,1);
  links[1].onload();await h.advance(20001);
  layer().querySelector('button').click();
  assert.equal(links.length,2);assert.equal(tags.length,2);
  h.profile.handbookMapCompleted=true;
  run();await tick();
  assert.equal(layer(),null);assert.equal(requests.length,0);
  w.BoxHandbook.open();assert.equal(layer().querySelectorAll('.handbook-card').length,5);
  const live=w.BoxHandbook;
  run();assert.equal(w.BoxHandbook,live);assert.ok(live.visible);
});

test('赛车手册首次读取和车饰预览 · 只在同一账号、站台、主人和场景打开，关窗后不追弹',async()=>{
  const h=harness(),w=h.context,doc=w.document,jobs=[];
  const element=doc.createElement;
  doc.createElement=tag=>{
    const el=element(tag);el.focus=()=>{};
    Object.defineProperty(el,'isConnected',{get:()=>h.body.contains(el)});
    return el;
  };
  let owner=h.profile.account,opens=0,started=0;
  w.BoxScenes={current:'1'};w.BoxSocial={ownerForScene:()=>owner};
  w.BoxSceneLoading={prepareStyles(room){assert.equal(room,'garageInventory');const job=deferred();jobs.push(job);return job.promise;}};
  vm.runInContext(fs.readFileSync(path.join(legacy,'local-garage-entry.js'),'utf8'),w);
  const entry=w.BoxGarageEntry,img=doc.createElement('img');img.className='book-buddy';
  assert.equal(entry.dressCar(img,'outside'),img);
  assert.equal(entry.dressCar(img,'42000024').children[1].src,'/legacy/UI/garage/charms/42000024.svg');
  w.BoxGarageGrowth={init({profile}){assert.equal(profile,h.profile);started++;return this;},openCars(){opens++;}};
  for(const change of [()=>owner='friend',()=>h.profile.server++,()=>w.BoxScenes.current='4',
    ()=>h.profile.account='alex',()=>entry.close(),()=>w.dispatchEvent({type:'box:scenechange'})]){
    assert.equal(entry.openCars(),true);assert.equal(entry.openCars(),false);change();jobs.at(-1).resolve();
    await tick();assert.equal(started,0);assert.equal(doc.getElementById('garageEntryWait'),null);
  }
  entry.openCars();jobs.at(-1).reject(Error('offline'));await tick();
  const button=doc.getElementById('garageEntryWait').querySelectorAll('button')[0];assert.equal(button.textContent,'重试');
  button.click();button.click();assert.equal(jobs.length,8);jobs.at(-1).resolve();await tick();
  assert.equal(started,1);assert.equal(opens,1);assert.equal(doc.getElementById('garageEntryWait'),null);
});

test('星星雨 · 城东、小庄和广场按需共用，不提前摘星，首次载入失败可重试',async()=>{
 const h=harness(),doc=h.context.document,styles=h.context.BoxSceneLoading.prepareStyles,links=[],tags=[];
 const listeners=[];doc.addEventListener=(type,fn)=>listeners.push([type,fn]);
 const anchor=doc.createElement('meta');anchor.id='starRainStylesAnchor';h.body.append(anchor);
 assert.ok(fs.readFileSync(path.join(legacy,'game.html'),'utf8').includes('id="starRainStylesAnchor"'));
 doc.head={querySelectorAll(){return links;},insertBefore(t,a){assert.equal(a,anchor);links.push(t);},appendChild(t){tags.push(t);}};
 await styles('1');await styles('3');assert.equal(links.length+tags.length,0);
 const first=styles('4');assert.equal(links.length,1);assert.equal(tags.length,1);
 links[0].onload();tags[0].onerror();await assert.rejects(first,/星星雨/);
 const rest=[styles('5'),styles('square')];
 assert.equal(tags.length,2);assert.equal(links.length,1);
 assert.equal(tags[1].src,tags[0].src);
 const src=fs.readFileSync(path.join(legacy,tags[1].src.split('?')[0]),'utf8');
 vm.runInContext(src,h.context);const api=h.context.BoxStarRain;
 assert.equal(api.visible,false);vm.runInContext(src,h.context);assert.equal(h.context.BoxStarRain,api);
 assert.deepEqual(listeners.map(([type])=>type),['visibilitychange']);
 tags[1].onload();await Promise.all(rest);await styles('4');
 assert.equal(tags.length,2);
 const ctx={};vm.runInNewContext(fs.readFileSync(path.join(legacy,'local-loading.js'),'utf8'),ctx);
 const {gameEntry,game}=ctx.BoxLoading.assetGroups;
 for(const src of [tags[1].src,links[0].href]){
  assert.ok(!gameEntry.includes('/legacy/'+src));assert.ok(game.includes('/legacy/'+src));
 }
});

test('哒哒号 · 码头与船舱共享脚本，失败后可从任一场景重试，进站不等待',async()=>{
  const h=harness(),doc=h.context.document,styles=h.context.BoxSceneLoading.prepareStyles;
  const marker=doc.createElement('meta'),links=[],tags=[];
  marker.id='voyageStylesAnchor';h.body.append(marker);
  doc.head={querySelectorAll(){return links;},insertBefore(link){links.push(link);},appendChild(tag){tags.push(tag);}};
  const first=styles('matou'),together=styles('dada');
  assert.equal(links.length,1);assert.equal(tags.length,1);links[0].onload();
  await styles('1');assert.equal(h.context.BoxVoyage,undefined);
  tags[0].onerror();
  await Promise.all([first,together].map(task=>assert.rejects(task,/哒哒号/)));
  const retry=styles('dada');assert.equal(tags.length,2);assert.equal(links.length,1);
  vm.runInContext(fs.readFileSync(path.join(legacy,tags[1].src.split('?')[0]),'utf8'),h.context);
  tags[1].onload();await retry;await styles('matou');
  assert.equal(tags.length,2);assert.equal(typeof h.context.BoxVoyage.canBoard,'function');
});

test('双人邀请 · 分享使者和圣诞快乐共用窗口，按需载入样式，首次失联时可重试',async()=>{
  const h=harness(),doc=h.context.document,api=h.context.BoxSceneLoading,links=[],tags=[];
  const marker=doc.createElement('meta');marker.id='giftPairStylesAnchor';h.body.append(marker);
  const html=fs.readFileSync(path.join(legacy,'game.html'),'utf8'),ctx={};
  assert.equal(html.split('id="giftPairStylesAnchor"').length,2);assert.ok(!html.includes('local-live-gifts.'));
  vm.runInNewContext(fs.readFileSync(path.join(legacy,'local-loading.js'),'utf8'),ctx);
  const {gameEntry,game}=ctx.BoxLoading.assetGroups;
  doc.head={querySelectorAll(){return links;},insertBefore(link,before){assert.equal(before,marker);links.push(link);},appendChild(tag){tags.push(tag);}};
  const a=api.prepareLiveGifts(),b=api.prepareLiveGifts();
  assert.equal(tags.length,1);assert.equal(links.length,1);
  for(const url of [links[0].href,tags[0].src]){
    assert.ok(game.includes('/legacy/'+url));assert.ok(!gameEntry.includes('/legacy/'+url));
    assert.ok(fs.existsSync(path.join(legacy,url.split('?')[0])));
  }
  vm.runInContext(fs.readFileSync(path.join(legacy,tags[0].src.split('?')[0]),'utf8'),h.context);
  tags[0].onload();links[0].onerror();await Promise.all([a,b].map(p=>assert.rejects(p,/样式/)));
  const retry=api.prepareLiveGifts();assert.equal(links.length,2);assert.equal(tags.length,1);
  links[1].onload();await retry;await api.prepareLiveGifts();assert.equal(tags.length,1);
});

test('巨蚊兽 · 共用弹药补给和战斗脚本，资源失败可在其他战场重试，重复执行不重复监听',async()=>{
  const h=harness(),doc=h.context.document,styles=h.context.BoxSceneLoading.prepareStyles;
  const marker=doc.createElement('meta'),links=[],tags=[],listeners=[];
  doc.addEventListener=name=>listeners.push(name);
  marker.id='worldBattleStylesAnchor';h.body.append(marker);
  doc.head={querySelectorAll(){return links;},insertBefore(link){links.push(link);},appendChild(tag){tags.push(tag);}};
  await styles('1');await styles('5');assert.equal(tags.length,0);
  const first=styles('beach'),next=styles('stonehenge');
  assert.equal(tags.length,1);assert.equal(links.length,1);
  links[0].onload();tags[0].onerror();
  await Promise.all([first,next].map(p=>assert.rejects(p,/世界战斗/)));
  const retry=styles('mos12');assert.equal(tags.length,2);
  const js=fs.readFileSync(path.join(legacy,tags[1].src.split('?')[0]),'utf8');
  vm.runInContext(js,h.context);
  const initial=h.context.LocalWorldBattles,n=listeners.length;
  assert.equal(typeof initial.openBoss,'function');assert.ok(n>0);
  tags[1].onload();await retry;vm.runInContext(js,h.context);
  assert.equal(listeners.length,n);assert.equal(h.context.LocalWorldBattles,initial);
  for(const scene of ['snowMount','tribe','dinosaur','volcano','mosNest','hmos','boomzone'])await styles(scene);
  assert.equal(tags.length,2);assert.equal(links.length,1);
});

test('格子屋 · 春日试搭脚本只在小家加载，六间共用，出错时下次进屋重试',async()=>{
  const h=harness(),doc=h.context.document,styles=h.context.BoxSceneLoading.prepareStyles;
  const marker=doc.createElement('meta');marker.id='springWallsAnchor';h.body.append(marker);
  const html=fs.readFileSync(path.join(legacy,'game.html'),'utf8');
  assert.ok(html.includes('id="springWallsAnchor"'));assert.ok(!html.includes('src="local-spring-walls.js'));
  const tags=[];doc.head={appendChild(script){script.remove=()=>{};tags.push(script);}};
  await styles('1');assert.equal(tags.length,0);
  const a=styles('home'),b=styles('bear1');
  assert.equal(tags.length,1);assert.equal(tags[0].src,'local-spring-walls.js?v=video-602');
  tags[0].onerror();await assert.rejects(a,/春日背景/);await assert.rejects(b,/春日背景/);
  const rest=['mushroom1','garden1','strawberry1','homeEarly'].map(styles);
  assert.equal(tags.length,2);h.context.BoxSpringWalls={tour(){}};tags[1].onload();
  await Promise.all(rest);await styles('home');assert.equal(tags.length,2);
});
