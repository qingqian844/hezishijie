const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const legacy = path.resolve(__dirname, '../public/legacy');
const source = () => fs.readFileSync(path.join(legacy, 'local-avatar-actions.js'), 'utf8');
const tick = () => new Promise(setImmediate);

const readPoses = () => JSON.parse(fs.readFileSync(path.join(legacy, 'UI/avatar/native/action-poses.json'), 'utf8'));
const skin = sprite => sprite.querySelector('.native-action-color-frame .native-avatar-skin');
// The vector body pose bank and the foot GIF complete independently,
// so tests can stop or replace an action before its first visible frame.
function harness({ loadActions = true } = {}) {
  const images = [], timers = new Map(), listeners = new Map();
  let nextTimer = 0, document;
  class Element {
    constructor(tag = 'div') {
      this.tagName = tag.toUpperCase();
      this.children = []; this.parentNode = null; this.dataset = {};
      this.attributes = {}; this.handlers = new Map(); this._className = '';
      this.hidden = false; this.innerHTML = ''; this.textContent = '';
      this.style = {
        setProperty(key, value) { this[key] = String(value); },
        getPropertyValue(key) { return this[key] || ''; },
        removeProperty(key) { delete this[key]; }
      };
      const el = this;
      this.classList = {
        contains: value => el._className.split(/\s+/).includes(value),
        add(...values) { el._className = [...new Set([...el._className.split(/\s+/).filter(Boolean), ...values])].join(' '); },
        remove(...values) { el._className = el._className.split(/\s+/).filter(value => value && !values.includes(value)).join(' '); },
        toggle(value, force) { const on = force ?? !this.contains(value); on ? this.add(value) : this.remove(value); return on; }
      };
    }
    get className() { return this._className; }
    get innerHTML() { return this._html || ''; }
    set innerHTML(html) {
      this._html = html;
      if (!this.classList?.contains('native-action-color-frame')) return;
      this.replaceChildren();
      for (const match of html.matchAll(/<path\b[^>]*class="native-avatar-skin"[^>]*>/g)) {
        const fill = new Element('path'); fill.className = 'native-avatar-skin'; this.appendChild(fill);
      }
    }
    set className(value) { this._className = String(value); }
    get isConnected() { return this === document?.body || !!this.parentNode?.isConnected; }
    get parentElement() { return this.parentNode; }
    get firstChild() { return this.children[0] || null; }
    get lastChild() { return this.children.at(-1) || null; }
    append(...children) { for (const child of children) this.appendChild(child); }
    appendChild(child) { child.remove(); child.parentNode = this; this.children.push(child); return child; }
    insertBefore(child, before) { child.remove(); child.parentNode = this; const i = this.children.indexOf(before); this.children.splice(i < 0 ? this.children.length : i, 0, child); return child; }
    replaceChildren(...children) { for (const child of [...this.children]) child.remove(); this.append(...children); }
    removeChild(child) { child.remove(); return child; }
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(child => child !== this); this.parentNode = null; }
    setAttribute(key, value) { this.attributes[key] = String(value); if (key === 'class') this.className = value; if (key === 'id') this.id = String(value); }
    getAttribute(key) { return key === 'class' ? this.className : this.attributes[key] ?? null; }
    removeAttribute(key) { delete this.attributes[key]; if (key === 'id') delete this.id; if (key === 'style') this.style = { setProperty(k, v) { this[k] = String(v); } }; }
    addEventListener(name, fn) { const values = this.handlers.get(name) || []; values.push(fn); this.handlers.set(name, values); }
    removeEventListener(name, fn) { this.handlers.set(name, (this.handlers.get(name) || []).filter(value => value !== fn)); }
    dispatchEvent(event) { this['on' + event.type]?.(event); for (const fn of this.handlers.get(event.type) || []) fn(event); return true; }
    matches(selector) {
      if (selector.startsWith('.')) return selector.slice(1).split('.').every(value => this.classList.contains(value));
      if (selector.startsWith('#')) return this.id === selector.slice(1);
      if (selector === '[id]') return !!this.id;
      if (selector === '[data-native-dance]') return 'nativeDance' in this.dataset;
      return this.tagName.toLowerCase() === selector.toLowerCase();
    }
    querySelectorAll(selector) {
      const parts = selector.split(',').map(value => value.trim()), result = [];
      const matchesSelector = (el, value) => {
        const chain = value.split(/\s+/); if (!el.matches(chain.pop())) return false;
        let parent = el.parentNode;
        while (chain.length) {
          const ancestor = chain.pop(); while (parent && !parent.matches(ancestor)) parent = parent.parentNode;
          if (!parent) return false; parent = parent.parentNode;
        }
        return true;
      };
      const visit = el => { for (const child of el.children) { if (parts.some(value => matchesSelector(child, value))) result.push(child); visit(child); } };
      visit(this); return result;
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    cloneNode(deep) {
      const clone = new Element(this.tagName); clone.className = this.className; clone.dataset = { ...this.dataset }; clone.attributes = { ...this.attributes };
      clone.style = Object.assign(clone.style, this.style); clone.id = this.id; clone.hidden = this.hidden; clone.innerHTML = this.innerHTML; clone.textContent = this.textContent;
      if (deep) for (const child of this.children) clone.appendChild(child.cloneNode(true)); return clone;
    }
  }
  class FakeImage extends Element {
    constructor() { super('img'); this.complete = false; this.naturalWidth = 0; this.naturalHeight = 0; this.width = 250; this.height = 200; images.push(this); }
    get src() { return this._src || ''; }
    set src(value) { this._src = String(value); }
    load() { this.complete = true; this.naturalWidth = 250; this.naturalHeight = 200; this.dispatchEvent({ type: 'load' }); }
    fail() { this.complete = true; this.naturalWidth = 0; this.dispatchEvent({ type: 'error' }); }
  }
  const body = new Element('body');
  document = {
    body, documentElement: body, hidden: false,
    createElement: tag => tag === 'img' ? new FakeImage() : new Element(tag),
    createElementNS: (ns, tag) => new Element(tag),
    querySelector: selector => body.matches(selector) ? body : body.querySelector(selector),
    querySelectorAll: selector => body.querySelectorAll(selector),
    addEventListener(name, fn) { listeners.set(name, [...(listeners.get(name) || []), fn]); },
    removeEventListener(name, fn) { listeners.set(name, (listeners.get(name) || []).filter(value => value !== fn)); }
  };
  const context = vm.createContext({
    document, Image: FakeImage, console, Promise, WeakMap, Set, Map, Math, Number, performance: { now: () => 100 },
    setTimeout(fn, ms) { const id = ++nextTimer; timers.set(id, { fn, ms }); return id; },
    clearTimeout: id => timers.delete(id),
    setInterval(fn, ms) { const id = ++nextTimer; timers.set(id, { fn, ms, interval: true }); return id; },
    clearInterval: id => timers.delete(id),
    requestAnimationFrame(fn) { const id = ++nextTimer; timers.set(id, { fn, ms: 16 }); return id; },
    cancelAnimationFrame: id => timers.delete(id),
    addEventListener: document.addEventListener, removeEventListener: document.removeEventListener, dispatchEvent() {},
    getComputedStyle: el => ({ left: el.style.left || '512px', top: el.style.top || '400px', fill: el.style.fill || 'lightblue' }),
    location: { origin: 'http://local.test', host: 'local.test', protocol: 'http:', href: '' },
    fetch: async url => ({ ok: true, json: async () => url === '/legacy/UI/avatar/native/action-poses.json'
      ? readPoses() : Array.from({ length: 8 }, () => '<svg/>') }),
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } }
  });
  context.window = context; context.parent = context; context.top = context;
  function sprite() {
    const el = new Element(); el.className = 'sprite';
    const top = new Element(); top.className = 'moveTop'; el.appendChild(top);
    const box = new Element(); box.className = 'box'; box.innerHTML = '<svg>original body</svg>'; top.appendChild(box);
    const hat = new Element(); hat.className = 'wearBox'; hat.appendChild(new Element('img')); top.appendChild(hat);
    const name = new Element(); name.className = 'name'; el.appendChild(name);
    body.appendChild(el); return el;
  }
  if (loadActions) vm.runInContext(source(), context, { filename: 'local-avatar-actions.js' });
  return { context, document, body, images, timers, listeners, sprite, Element, api: context.BoxAvatarActions,
    finishImages: start => images.slice(start || 0).forEach(image => image.load()),
    runTimer(id) { const row = timers.get(id); if (!row) return; if (!row.interval) timers.delete(id); row.fn(); }
  };
}

test('dance waits for the pose bank and source foot; vector layout replaces only the body, preserving its hat', async () => {
  const h = harness(), sprite = h.sprite(), box = sprite.querySelector('.box'), hat = sprite.querySelector('.wearBox');
  const operation = h.api.dance(sprite, '#ffd500');
  assert.equal(h.images.length, 1);
  assert.match(h.images[0].src, /\/foot_dance\.gif\?dance=\d+$/);
  assert.equal(sprite.classList.contains('dancing'), false);
  await tick();
  assert.equal(sprite.classList.contains('dancing'), false, 'a missing foot must retain the normal body');
  h.images[0].load(); assert.equal(await operation, true);
  const layer = sprite.querySelector('.danceGifAni'); assert.ok(layer);
  assert.deepEqual(layer.children.map(el => el.className), ['gifStroke', 'gifColor', 'gifFoot']);
  assert.equal(sprite.classList.contains('dancing'), true);
  assert.equal(layer.querySelector('.gifStroke').style.backgroundImage, 'none');
  assert.equal(layer.querySelector('.gifColor').style.backgroundImage, 'none');
  assert.equal(layer.querySelector('.gifFoot').style.backgroundImage, 'url("' + h.images[0].src + '")');
  assert.equal(box.querySelector('.native-action-registration').getAttribute('transform'), 'translate(26.5 56)');
  assert.ok(box.querySelector('.native-action-out-frame').innerHTML.includes('<path'));
  assert.equal(sprite.querySelector('.box'), box); assert.equal(box.innerHTML, '<svg>original body</svg>');
  assert.equal(sprite.querySelector('.wearBox'), hat); assert.equal(hat.children.length, 1);
  const css = fs.readFileSync(path.join(legacy, 'local-game.css'), 'utf8');
  assert.match(css, /\.dancing[^{}]*\.box[^{}]*\{[^}]*visibility\s*:\s*hidden/);
  assert.match(css, /\.dancing[^{}]*\.foot[^{}]*\{[^}]*visibility\s*:\s*hidden/);
  assert.match(css, /\.dancing\s*>\s*\.moveTop\s*\{[^}]*animation\s*:\s*none/);
  assert.doesNotMatch(css, /\.dancing[^{}]*\.wearBox[^{}]*\{[^}]*visibility\s*:\s*hidden/);
});

test('native color layer follows current skin, including tint during an active dance', async () => {
  const h = harness(), sprite = h.sprite(), operation = h.api.dance(sprite, '#1da4e2'); h.finishImages(); await operation;
  const color = skin(sprite); assert.equal(color.style.fill, '#1da4e2');
  h.api.tint(sprite, '#ffdd00'); assert.equal(color.style.fill, '#ffdd00');
  const pose = h.api.getHeadPose(sprite);
  h.api.getHeadPose(sprite, pose.startedAt + 80);
  assert.notEqual(skin(sprite), color);
  assert.equal(skin(sprite).style.fill, '#ffdd00');
  const css = fs.readFileSync(path.join(legacy, 'local-avatar-geometry.css'), 'utf8');
  assert.match(css, /\.native-action-body-animation\{[^}]*width:53px;height:53px;/);
});

test('movement stop cancels late image readiness and cannot hide the regular avatar', async () => {
  const h = harness(), sprite = h.sprite(), operation = h.api.dance(sprite, 'red');
  h.images[0].load(); h.api.stop(sprite); h.finishImages();
  assert.equal(await operation, false); assert.equal(sprite.classList.contains('dancing'), false);
  assert.equal(sprite.querySelector('.danceGifAni'), null); assert.equal(h.timers.size, 0);
});

test('new dance supersedes a pending one; old completions and timers cannot remove the current animation', async () => {
  const h = harness(), sprite = h.sprite(), first = h.api.dance(sprite, 'red'), firstImages = [...h.images];
  const second = h.api.dance(sprite, 'blue'), secondImages = h.images.slice(firstImages.length);
  firstImages.forEach(image => image.load()); await tick();
  assert.equal(await first, false); assert.equal(sprite.classList.contains('dancing'), false);
  secondImages.forEach(image => image.load()); assert.equal(await second, true);
  assert.equal(sprite.querySelectorAll('.danceGifAni').length, 1); assert.equal(skin(sprite).style.fill, 'blue');
  assert.equal([...h.timers.values()].filter(timer => timer.ms === 600000).length, 1);
});

test('restarting an active dance uses a fresh foot GIF URL and cancels the previous expiry', async () => {
  const h = harness(), sprite = h.sprite(), first = h.api.dance(sprite, 'red'); h.finishImages(); await first;
  const previousExpiry = [...h.timers].find(([, timer]) => timer.ms === 600000), oldImages = [...h.images];
  const second = h.api.dance(sprite, 'blue');
  assert.equal(h.timers.has(previousExpiry[0]), false); assert.equal(sprite.classList.contains('dancing'), false);
  const currentImages = h.images.slice(oldImages.length);
  assert.equal(currentImages.length, 1);
  for (let i = 0; i < currentImages.length; i++) assert.notEqual(currentImages[i].src, oldImages[i].src);
  currentImages.forEach(image => image.load()); assert.equal(await second, true);
  previousExpiry[1].fn();
  assert.equal(sprite.classList.contains('dancing'), true); assert.equal(sprite.querySelectorAll('.danceGifAni').length, 1);
  assert.equal([...h.timers.values()].filter(timer => timer.ms === 600000).length, 1);
});

test('skin changes while the pose bank is pending tint the first visible dance with the current profile color', async () => {
  const h = harness(), sprite = h.sprite(), operation = h.api.dance(sprite, 'red');
  h.images[0].load(); h.api.tint(sprite, '#0ff0cc'); h.finishImages(); await operation;
  assert.equal(skin(sprite).style.fill, '#0ff0cc');
});

test('failed GIF keeps normal body visible, creates no dance layer, and can recover on retry', async () => {
  const h = harness(), sprite = h.sprite(), operation = h.api.dance(sprite, 'blue');
  h.images[0].fail(); assert.equal(await operation, false);
  assert.equal(sprite.classList.contains('dancing'), false); assert.equal(sprite.querySelector('.danceGifAni'), null);
  assert.equal(sprite.querySelector('.box').style.visibility || '', ''); assert.equal(h.timers.size, 0);
  const offset = h.images.length, retry = h.api.dance(sprite, 'blue'); h.finishImages(offset); assert.equal(await retry, true);
});

test('stop and original ten-minute expiry clear all animation nodes and owned timers, including a cloned avatar', async () => {
  const h = harness(), sprite = h.sprite(), operation = h.api.dance(sprite, 'blue'); h.finishImages(); await operation;
  const expiry = [...h.timers].find(([, timer]) => timer.ms === 600000); assert.ok(expiry);
  const clone = sprite.cloneNode(true); h.body.appendChild(clone); h.api.stop(clone);
  assert.equal(clone.querySelector('.danceGifAni'), null); assert.equal(clone.classList.contains('dancing'), false);
  assert.equal(clone.querySelector('.native-action-body-animation'), null);
  assert.equal(sprite.classList.contains('dancing'), true, 'clone cleanup must not stop the source avatar');
  h.runTimer(expiry[0]); assert.equal(sprite.querySelector('.danceGifAni'), null); assert.equal(sprite.classList.contains('dancing'), false);
  assert.equal(h.timers.size, 0); h.api.stop(sprite); assert.equal(h.timers.size, 0);
});

test('pagehide cancels both active and pending dances without leaving timers or late callbacks', async () => {
  const h = harness(), active = h.sprite(), pending = h.sprite(), started = h.api.dance(active, 'blue');
  h.finishImages(); await started; const waiting = h.api.dance(pending, 'red');
  // Window event listeners share the same registry in this DOM harness.
  assert.equal(h.listeners.get('pagehide').length, 1);
  h.listeners.get('pagehide')[0]();
  h.finishImages(); assert.equal(await waiting, false);
  assert.equal(active.querySelector('.danceGifAni'), null); assert.equal(pending.querySelector('.danceGifAni'), null);
  assert.equal(active.classList.contains('dancing'), false); assert.equal(pending.classList.contains('dancing'), false);
  assert.equal(h.timers.size, 0);
});

test('remote network dance, movement and removal use the shared action controller; cloned local dance is cleared', async () => {
  const h = harness({ loadActions: false }), mine = h.sprite(); mine.id = 'move';
  const top = mine.querySelector('.moveTop'), stale = new h.Element(); stale.className = 'danceGifAni gifAni native-dance-animation'; top.appendChild(stale); mine.classList.add('dancing');
  const container = new h.Element(); container.id = 'mapContainer'; h.body.appendChild(container);
  const calls = [];
  h.context.BoxAvatarActions = {
    dance(el, skin) { calls.push(['dance', el, skin]); return Promise.resolve(true); },
    tint(el, skin) { calls.push(['tint', el, skin]); },
    stop(el) { calls.push(['stop', el]); el.classList.remove('dancing'); el.querySelectorAll('.danceGifAni').forEach(node => node.remove()); }
  };
  const sockets = [];
  h.context.WebSocket = class {
    static OPEN = 1; static CLOSED = 3;
    constructor() { this.readyState = 1; this.sent = []; sockets.push(this); }
    send(value) { this.sent.push(JSON.parse(value)); } close() { this.readyState = 3; }
  };
  vm.runInContext(fs.readFileSync(path.join(legacy, 'local-online.js'), 'utf8'), h.context);
  h.context.BoxOnline.start({ profile: { account: 'self', skin: 'red', scene: 'coffee2', server: 1 } });
  const send = packet => sockets[0].onmessage({ data: JSON.stringify(packet) });
  send({ type: 'ready', account: 'self' });
  const peer = { account: 'other', name: 'remote', skin: '#44aa00', scene: 'coffee2', server: 1, x: 100, y: 200, direction: 5 };
  send({ type: 'presence', self: { scene: 'coffee2', server: 1, x: 100, y: 200, direction: 5 }, players: [peer] });
  const remote = container.children.find(el => el.classList.contains('remote-avatar')); assert.ok(remote);
  assert.equal(remote.querySelector('.danceGifAni'), null); assert.equal(remote.classList.contains('dancing'), false);
  send({ type: 'action', account: 'other', kind: 'dance' });
  const dance = calls.find(row => row[0] === 'dance'); assert.ok(dance); assert.equal(dance[1], remote); assert.equal(dance[2], peer.skin);
  const stopCount = calls.filter(row => row[0] === 'stop' && row[1] === remote).length;
  send({ type: 'move', account: 'other', x: 120, y: 200, moving: true, direction: 5 });
  assert.ok(calls.filter(row => row[0] === 'stop' && row[1] === remote).length > stopCount);
  const removalStopCount = calls.filter(row => row[0] === 'stop' && row[1] === remote).length;
  send({ type: 'left', account: 'other' });
  assert.ok(calls.filter(row => row[0] === 'stop' && row[1] === remote).length > removalStopCount); assert.equal(remote.isConnected, false);
  h.context.BoxOnline.close(); await tick();
});

test('local dance and movement wire the real controller before multiplayer script initialization', () => {
  const game = fs.readFileSync(path.join(legacy, 'local-game.js'), 'utf8');
  const stopBody = game.slice(game.indexOf('function stop('), game.indexOf('function stop(') + 1800);
  assert.match(stopBody, /BoxAvatarActions\?*\.stop\?*\.?(?:\s*)\(player\)/);
  const click = game.slice(game.indexOf("$('#actionDance').onclick"), game.indexOf("$('#actionDance').onclick") + 600);
  assert.match(click, /BoxAvatarActions\?*\.dance\?*\.?(?:\s*)\(player\s*,\s*profile\.skin\)/);
  assert.doesNotMatch(click, /player\.classList\.add\('dancing'\)/);
  const html = fs.readFileSync(path.join(legacy, 'game.html'), 'utf8');
  assert.ok(html.indexOf('local-avatar-actions.js') >= 0);
  assert.ok(html.indexOf('local-avatar-actions.js') < html.indexOf('local-bootstrap.js'));
  const bootstrap = fs.readFileSync(path.join(legacy, 'local-bootstrap.js'), 'utf8');
  assert.match(bootstrap, /local-game\.js/);
  assert.ok(html.indexOf('local-avatar-actions.js') < html.indexOf('local-online.js'));
});

test('greet waits for both sources and uses its own registration and current skin', async () => {
  const h = harness(), sprite = h.sprite(), box = sprite.querySelector('.box'), hat = sprite.querySelector('.wearBox');
  const operation = h.api.greet(sprite, 'red');
  assert.equal(h.images.length, 1);
  assert.match(h.images[0].src, /\/foot_greet\.gif\?greet=\d+$/);
  h.api.tint(sprite, '#12bcde'); await tick();
  assert.equal(sprite.classList.contains('greeting'), false); assert.equal(sprite.querySelector('.greetGifAni'), null);
  h.images[0].load(); assert.equal(await operation, true);
  assert.equal(sprite.classList.contains('greeting'), true); assert.equal(sprite.classList.contains('dancing'), false);
  const animation = sprite.querySelector('.greetGifAni'); assert.ok(animation);
  assert.deepEqual(animation.children.map(el => el.className), ['gifStroke', 'gifColor', 'gifFoot']);
  assert.equal(animation.parentNode, sprite); assert.equal(sprite.querySelector('.box'), box); assert.equal(sprite.querySelector('.wearBox'), hat);
  assert.equal(animation.getAttribute('aria-hidden'), 'true');
  assert.equal(skin(sprite).style.fill, '#12bcde');
  h.api.tint(sprite, '#ff9922'); assert.equal(skin(sprite).style.fill, '#ff9922');
  assert.equal([...h.timers.values()].filter(timer => timer.ms === 600000).length, 1);
  assert.equal([...h.timers.values()].filter(timer => timer.ms === 2000).length, 0);
  h.api.stop(sprite); assert.equal(h.timers.size, 0);
});

test('greet failed or cancelled readiness keeps the regular avatar and cannot revive a stopped action', async () => {
  const h = harness(), sprite = h.sprite(), failed = h.api.greet(sprite, 'red');
  h.images[0].fail(); assert.equal(await failed, false);
  assert.equal(sprite.querySelector('.greetGifAni'), null); assert.equal(sprite.classList.contains('greeting'), false);
  assert.equal(sprite.querySelector('.box').style.visibility || '', ''); assert.equal(h.timers.size, 0);
  const start = h.images.length, waiting = h.api.greet(sprite, 'blue');
  h.images[start].load(); h.api.stop(sprite); h.finishImages(start);
  assert.equal(await waiting, false); assert.equal(sprite.querySelector('.greetGifAni'), null); assert.equal(h.timers.size, 0);
  const retryStart = h.images.length, retry = h.api.greet(sprite, 'green'); h.finishImages(retryStart); assert.equal(await retry, true);
  h.api.stop(sprite);
});

test('greet and dance replace each other without stale readiness, layers or expiry callbacks', async () => {
  const h = harness(), sprite = h.sprite(), pendingGreet = h.api.greet(sprite, 'red'), oldImages = [...h.images];
  const dancing = h.api.dance(sprite, 'blue'), danceImages = h.images.slice(oldImages.length);
  oldImages.forEach(image => image.load()); assert.equal(await pendingGreet, false);
  danceImages.forEach(image => image.load()); assert.equal(await dancing, true);
  assert.equal(sprite.querySelector('.greetGifAni'), null); assert.equal(sprite.querySelectorAll('.danceGifAni').length, 1);
  const previousExpiry = [...h.timers].find(([, timer]) => timer.ms === 600000), start = h.images.length;
  const greeting = h.api.greet(sprite, 'green');
  assert.equal(h.timers.has(previousExpiry[0]), false); assert.equal(sprite.querySelector('.danceGifAni'), null);
  h.finishImages(start); assert.equal(await greeting, true); previousExpiry[1].fn();
  assert.equal(sprite.querySelectorAll('.greetGifAni').length, 1); assert.equal(sprite.classList.contains('greeting'), true);
  assert.equal(skin(sprite).style.fill, 'green');
  assert.equal([...h.timers.values()].filter(timer => timer.ms === 600000).length, 1);
  h.api.stop(sprite);
});

test('restarted greet uses fresh URLs; cloned layers and source expiry clean up independently', async () => {
  const h = harness(), sprite = h.sprite(), first = h.api.greet(sprite, 'blue'); h.finishImages(); await first;
  const firstImages = [...h.images], start = h.images.length, restarted = h.api.greet(sprite, 'blue'); h.finishImages(start); await restarted;
  assert.equal(firstImages.length, 1); assert.notEqual(h.images[start].src, firstImages[0].src);
  const clone = sprite.cloneNode(true); h.body.appendChild(clone); h.api.stop(clone);
  assert.equal(clone.querySelector('.greetGifAni'), null); assert.equal(clone.classList.contains('greeting'), false);
  assert.equal(sprite.classList.contains('greeting'), true);
  const expiry = [...h.timers].find(([, timer]) => timer.ms === 600000); h.runTimer(expiry[0]);
  assert.equal(sprite.querySelector('.greetGifAni'), null); assert.equal(sprite.classList.contains('greeting'), false); assert.equal(h.timers.size, 0);
});

test('pagehide cancels active and waiting greetings including late resource completions', async () => {
  const h = harness(), active = h.sprite(), pending = h.sprite(), greeting = h.api.greet(active, 'blue');
  h.finishImages(); await greeting; const waiting = h.api.greet(pending, 'red');
  h.listeners.get('pagehide')[0](); h.finishImages(); assert.equal(await waiting, false);
  assert.equal(active.querySelector('.greetGifAni'), null); assert.equal(pending.querySelector('.greetGifAni'), null);
  assert.equal(active.classList.contains('greeting'), false); assert.equal(pending.classList.contains('greeting'), false); assert.equal(h.timers.size, 0);
});

function nativeGreetOnlineHarness() {
  const h = harness(), mine = h.sprite(); mine.id = 'move';
  const container = new h.Element(); container.id = 'mapContainer'; h.body.appendChild(container);
  const sockets = [];
  h.context.WebSocket = class {
    static OPEN = 1; static CLOSED = 3;
    constructor() { this.readyState = 1; this.sent = []; sockets.push(this); }
    send(value) { this.sent.push(JSON.parse(value)); } close() { this.readyState = 3; }
  };
  const profile = { account: 'self', skin: 'red', scene: 'coffee2', server: 1 };
  h.context.BoxGame = { profile, currentScene: 'coffee2', moveTo(x, y) { mine.style.left = x + 'px'; mine.style.top = y + 'px'; } };
  vm.runInContext(fs.readFileSync(path.join(legacy, 'local-online.js'), 'utf8'), h.context);
  h.context.BoxOnline.start({ profile });
  const send = packet => sockets[0].onmessage({ data: JSON.stringify(packet) });
  send({ type: 'ready', account: 'self' });
  const peer = { account: 'other', name: 'remote', skin: '#44aa00', scene: 'coffee2', server: 1, x: 100, y: 200, direction: 5 };
  const presence = () => send({ type: 'presence', self: { scene: 'coffee2', server: 1, x: 100, y: 200, direction: 5 }, players: [peer] });
  return { ...h, mine, container, sockets, send, peer, presence, online: h.context.BoxOnline };
}

test('actual remote greet controller cancels delayed images on movement and removal, then recovers on a new action', async () => {
  const h = nativeGreetOnlineHarness(); h.presence();
  const remote = h.container.children.find(el => el.classList.contains('remote-avatar')); assert.ok(remote);
  h.send({ type: 'action', account: 'other', kind: 'greet' });
  assert.equal(h.images.length, 1);
  h.send({ type: 'move', account: 'other', x: 120, y: 200, moving: true, direction: 5 }); h.finishImages(); await tick();
  assert.equal(remote.querySelector('.greetGifAni'), null); assert.equal(remote.classList.contains('greeting'), false);
  const start = h.images.length; h.send({ type: 'action', account: 'other', kind: 'greet' }); h.finishImages(start); await tick();
  assert.equal(remote.querySelectorAll('.greetGifAni').length, 1); assert.equal(remote.classList.contains('moving'), false);
  assert.equal(skin(remote).style.fill, '#44aa00');
  assert.equal([...h.timers.values()].filter(timer => timer.ms === 2000).length, 0);
  h.send({ type: 'left', account: 'other' });
  assert.equal(remote.isConnected, false); assert.equal(remote.querySelector('.greetGifAni'), null); assert.equal(remote.classList.contains('greeting'), false);
  assert.equal([...h.timers.values()].filter(timer => timer.ms === 600000).length, 0); h.online.close(); await tick();
});

test('remote cloning and scene rejoin clear native greet layers and pending completions', async () => {
  const h = nativeGreetOnlineHarness(), local = h.api.greet(h.mine, 'red'); h.finishImages(); await local;
  h.presence(); const remote = h.container.children.find(el => el.classList.contains('remote-avatar')); assert.ok(remote);
  assert.equal(remote.querySelector('.greetGifAni'), null); assert.equal(remote.classList.contains('greeting'), false);
  assert.equal(h.mine.querySelectorAll('.greetGifAni').length, 1, 'cloning must not stop the local action');
  const start = h.images.length; h.send({ type: 'action', account: 'other', kind: 'greet' });
  h.context.BoxGame.currentScene = 'coffee'; h.online.rejoin(); h.finishImages(start); await tick();
  assert.equal(remote.isConnected, false); assert.equal(remote.querySelector('.greetGifAni'), null);
  assert.equal(remote.classList.contains('greeting'), false); h.api.stop(h.mine); h.online.close(); await tick();
});

test('greet flushes the stopped position before sending its multiplayer action', async () => {
  const h = nativeGreetOnlineHarness(); h.presence();
  h.mine.style.left = '550px'; h.mine.style.top = '420px'; h.mine.classList.remove('moving', 'walkani');
  assert.equal(h.online.action('greet'), true);
  const [move, action] = h.sockets[0].sent.slice(-2);
  assert.equal(move.type, 'move'); assert.equal(move.moving, false); assert.equal(move.x, 550); assert.equal(move.y, 420);
  assert.equal(action.type, 'action'); assert.equal(action.kind, 'greet'); h.online.close(); await tick();
});

function capricornHarness(online = false) {
  const h = online ? nativeGreetOnlineHarness() : harness();
  for (const file of ['canvas/mall/cap-packs.js','local-crystal-wearables.js','local-inventory.js']) {
    vm.runInContext(fs.readFileSync(path.join(legacy,file),'utf8'),h.context,{filename:file});
  }
  if (!online) { h.mine = h.sprite(); h.mine.id = 'move'; }
  h.wear = (id='10358',sprite=h.mine) => h.context.BoxInventory.applyHat(sprite,id,0);
  h.chart = (sprite=h.mine) => sprite.querySelector('.capricorn-chart');
  h.act = async (kind='dance',sprite=h.mine) => {
    const play = h.api[kind](sprite,'#eef');
    h.finishImages(); assert.equal(await play,true);
    return h.api.getHeadPose(sprite).startedAt;
  };
  return h;
}

test('摩羯座 10358 穿戴后点跳舞才显星图，原舞点、换色和十分钟时限保留', async () => {
  const h = capricornHarness(), mine = h.mine;
  assert.equal(h.wear().id,'10358'); assert.equal(h.chart(),null);
  const views = JSON.parse(fs.readFileSync(path.join(legacy,'data/hat-directions-r28.json'),'utf8')).hats['10358'].directions;
  assert.equal(views.length,8);
  assert.equal(h.wear().src,views[0].src); assert.ok(views.every(view=>fs.existsSync(path.join(legacy,view.src))));
  const start = await h.act(), chart = h.chart();
  assert.equal(chart.getAttribute('role'),'img');
  assert.match(chart.getAttribute('aria-label'),/羊头鱼尾.*本机示意/);
  assert.match(chart.textContent,/摩羯座星图.*本机示意/);
  assert.equal(chart.style.getPropertyValue('--chart-time'),'7680ms');
  h.wear('10358'); h.api.tint(mine,'pink');
  assert.equal(h.api.getHeadPose(mine,start+7679).frameIndex,95);
  assert.equal(h.chart(),chart);
  assert.equal(h.api.getHeadPose(mine,start+7680).frameIndex,96);
  assert.equal(h.chart(),null); assert.equal(skin(mine).style.fill,'pink');
  assert.equal(h.api.getHeadPose(mine,start+246*80).frameIndex,0);
  assert.equal(h.chart(),null,'原舞循环不重复生成星图');
  h.runTimer([...h.timers].find(([,row])=>row.ms===600000)[0]);
  assert.equal(mine.classList.contains('dancing'),false); assert.equal(h.timers.size,0);
});

test('异帽、晚戴、打招呼和试衣不显星图，换帽后戴回须重新跳舞', async () => {
  const h = capricornHarness(), mine = h.mine;
  assert.equal(h.wear('10354').id,'10354'); await h.act(); assert.equal(h.chart(),null);
  h.wear(); h.api.getHeadPose(mine); assert.equal(h.chart(),null);
  await h.act('greet'); assert.equal(h.chart(),null);
  const preview = h.sprite(); preview.id='bpAvatar';
  h.wear('10358',preview); await h.act('dance',preview); assert.equal(h.chart(preview),null);
  h.api.stop(preview);
  await h.act(); assert.ok(h.chart()); h.wear('default'); h.api.getHeadPose(mine);
  assert.equal(h.chart(),null); assert.equal(h.api.getHeadPose(mine).kind,'dance');
  h.wear(); h.api.getHeadPose(mine); assert.equal(h.chart(),null);
  await h.act(); assert.ok(h.chart());
  const timer = [...h.timers.values()].find(r=>r.ms===7680);
  await h.act(); timer.fn(); assert.ok(h.chart());
  h.runTimer([...h.timers].find(([,r])=>r.ms===7680)[0]);
  assert.equal(h.chart(),null); h.api.stop(mine); assert.equal(h.timers.size,0);
});

test('摩羯星图沿用同场 dance，复制人偶、移动、换房和换帽不残留', async () => {
  const h = capricornHarness(true); h.wear(); await h.act(); assert.ok(h.chart());
  h.context.BoxGame.profile.outfit={hat:'10358'};
  h.peer.outfit={hat:'10358'}; h.presence();
  const remote = h.container.children.find(el=>el.classList.contains('remote-avatar'));
  assert.ok(remote); assert.equal(h.chart(remote),null);
  assert.equal(h.online.action('dance'),true);
  assert.deepEqual(h.sockets[0].sent.at(-1),{type:'action',kind:'dance'});
  const dance={type:'action',kind:'dance',account:h.peer.account,scene:'coffee2',server:1};
  const enter=async packet=>{h.send(packet); h.finishImages(); await tick();};
  await enter({...dance,account:'absent'}); assert.equal(h.chart(remote),null);
  await enter({...dance,scene:'coffee'}); assert.equal(h.chart(remote),null);
  await enter({...dance,server:2}); assert.equal(h.chart(remote),null);
  await enter(dance); assert.ok(h.chart(remote));
  h.send({type:'profile',player:{...h.peer,outfit:{hat:'10354'}}});
  h.api.getHeadPose(remote); assert.equal(h.chart(remote),null);
  h.send({type:'profile',player:h.peer}); await enter(dance); assert.ok(h.chart(remote));
  h.send({type:'move',account:'other',x:120,y:200,moving:true,direction:5});
  assert.equal(h.chart(remote),null);
  await enter(dance); assert.ok(h.chart(remote));
  h.send({type:'left',account:'other'}); assert.equal(h.chart(remote),null);
  h.send({type:'joined',player:h.peer}); h.send(dance);
  assert.ok(h.chart());
  h.context.BoxGame.currentScene='coffee'; h.online.rejoin(); h.finishImages(); await tick();
  h.api.getHeadPose(h.mine); assert.equal(h.chart(),null);
  assert.equal(h.container.querySelector('.capricorn-chart'),null);
  h.online.close(); h.api.stop(h.mine);
});

test('切场、退出、失败和动作未载完换帽均不会迟挂星图', async () => {
  const h=capricornHarness(); h.wear();
  const start=()=>h.api.dance(h.mine,'red');
  const failed=start(); h.images.at(-1).fail(); assert.equal(await failed,false);
  assert.equal(h.chart(),null);
  const pending=start(); h.wear('default'); h.finishImages(); await pending;
  assert.equal(h.chart(),null);
  h.wear(); const interrupted=start(); h.api.stop(h.mine); h.finishImages();
  assert.equal(await interrupted,false); assert.equal(h.chart(),null);
  for (const name of ['box:scenechanged','box:logout']) {
    const perform=start(); h.listeners.get(name)[0](); h.finishImages(); await perform;
    assert.equal(h.chart(),null);
    await h.act(); assert.ok(h.chart()); h.listeners.get(name)[0](); assert.equal(h.chart(),null);
  }
  await h.act(); assert.ok(h.chart()); h.listeners.get('pagehide')[0]();
  assert.equal(h.chart(),null); assert.equal(h.timers.size,0);
});

test('同帧卸下再戴回也清掉旧星图，同帽刷新保留，动作停止注销观察', async () => {
  const h=capricornHarness(), watchers=[];
  h.context.MutationObserver=class {
    constructor(callback){this.callback=callback;}
    observe(el,options){if(options.attributes){this.el=el; this.options=options; watchers.push(this);}}
    disconnect(){this.disconnected=true;}
  };
  h.wear(); await h.act();
  const watch=watchers[0];
  assert.equal(watch.el,h.mine.querySelector('.wearBox'));
  assert.deepEqual([...watch.options.attributeFilter],['data-local-hat']);
  assert.equal(watch.options.attributeOldValue,true);
  watch.callback([{oldValue:'10358'}]); assert.ok(h.chart());
  h.wear('default'); h.wear(); watch.callback([{oldValue:'10358'},{oldValue:null}]);
  assert.equal(h.chart(),null); assert.ok(watch.disconnected);
  await h.act(); h.api.stop(h.mine); assert.ok(watchers[1].disconnected);
});

test('摩羯星图适应后排与左右边缘，透传点击，减少动态时保持静态', async () => {
  const h=capricornHarness(); h.wear();
  for (const [x,y] of [[0,0],[974,133],[400,269],[0,270],[487,400],[974,490]]) {
    h.mine.style.left=x+'px'; h.mine.style.top=y+'px';
    await h.act();
    const rect=h.chart().style, k=.86+.28*Math.max(0,Math.min(1,(y-90)/485));
    const left=x+25+k*(parseFloat(rect.left)-25), top=y+65+k*(parseFloat(rect.top)-65);
    assert.ok(left>=0&&left+220*k<=1024&&top>=60&&top+150*k<=555);
    assert.ok(top+150*k<y-20||left>x+68||left+220*k<x-20);
  }
  h.api.stop(h.mine);
  const read=name=>fs.readFileSync(path.join(legacy,name),'utf8');
  const css=read('local-native-action.css'), file='UI/native-action/capricorn-chart-v1.svg';
  assert.match(css,/#move \.wearBox\[data-local-hat="10358"\].*#actionPanel::before/);
  assert.match(css,/\.dancing > \.capricorn-chart\s*\{[^}]*pointer-events:\s*none/);
  assert.match(css,/\.dancing:has\(> \.capricorn-chart\)\s*\{[^}]*z-index:\s*191\s*!important/);
  assert.match(css,/@media \(prefers-reduced-motion: no-preference\)\s*\{\s*\.capricorn-chart\s*\{\s*animation: capricorn-dawn/);
  assert.ok(css.includes(file)); assert.match(read(file),/羊头鱼尾.*本机示意/);
  assert.doesNotMatch(read(file),/<(?:image|script|audio|animate|foreignObject)\b/i);
  const loading={}; vm.runInNewContext(read('local-loading.js'),loading);
  assert.ok(loading.BoxLoading.assetGroups.game.includes('/legacy/'+file));
  assert.ok(!loading.BoxLoading.assetGroups.gameEntry.includes('/legacy/'+file));
});

test('local greet calls the native controller and the source GIF bytes and registration remain intact', () => {
  const game = fs.readFileSync(path.join(legacy, 'local-game.js'), 'utf8');
  const click = game.slice(game.indexOf("$('#actionGreet').onclick"), game.indexOf("$('#actionDance').onclick"));
  assert.match(click, /stop\(\).*BoxAvatarActions\?\.greet\(player,profile\.skin\).*BoxOnline\?\.action\('greet'\)/);
  assert.doesNotMatch(click, /classList\.add\('greeting'\)|2000/);
  const css = fs.readFileSync(path.join(legacy, 'local-game.css'), 'utf8');
  assert.match(css, /\.greeting\s*>\s*\.moveTop\s*\{\s*animation:none/); assert.doesNotMatch(css, /box-greet/);
  assert.match(css, /\.greeting[^{}]*\.box[^{}]*\{[^}]*visibility\s*:\s*hidden/);
  assert.match(css, /\.greeting[^{}]*\.foot[^{}]*\{[^}]*visibility\s*:\s*hidden/);
  const geometry = fs.readFileSync(path.join(legacy, 'local-avatar-geometry.css'), 'utf8');
  assert.match(geometry, /\.sprite\.greeting\[data-native-foot="true"\] \.native-avatar-foot-layer\{visibility:hidden/);
  const registration = fs.readFileSync(path.join(legacy, 'css/style.css'), 'utf8');
  assert.match(registration, /\.greetGifAni\s*\{[^}]*width:\s*188px;[^}]*height:\s*130px;[^}]*left:\s*-62px;[^}]*top:\s*-35px/);
  assert.match(registration, /\.greetGifAni\s+\.gifColor\s*\{[^}]*transform:\s*translateX\(-180px\)/);
  const createHash = require('node:crypto').createHash;
  const expected = {
    stroke_greet: '4672eb9a7aa3a79eda84663d1a14512d6b6700935b1e71e15407a40598db515e',
    color_greet: 'e916ab398e88cb26e557f004340b8f8aacc5b0c6a27cb1ed01677dbfacc86f8d',
    foot_greet: '5dd74aa7bb0aa07fa4d6bd2abfc3028e72283467493831c2636b7722698d8b15'
  };
  for (const [name, sha] of Object.entries(expected)) assert.equal(createHash('sha256').update(fs.readFileSync(path.join(legacy, 'wear/avatar/gifAni', name + '.gif'))).digest('hex'), sha);
});

for (const kind of ['greet', 'dance']) {
  test(kind + ' body and hat read identical source frames, including wraparound and removal', async () => {
    const h = harness(), sprite = h.sprite(), play = h.api[kind](sprite, '#112233');
    h.finishImages();
    assert.equal(await play, true);
    const { startedAt } = h.api.getHeadPose(sprite);
    const { frames, frameMs } = readPoses().actions[kind];
    const body = sprite.querySelector('.native-action-body-animation');
    for (let i = 0; i <= frames.length; i++) {
      const index = i % frames.length;
      const pose = h.api.getHeadPose(sprite, startedAt + i * frameMs);
      assert.equal(pose.kind, kind);
      assert.equal(pose.frameIndex, index);
      assert.equal(body.dataset.frame, String(index));
      assert.deepEqual(pose.anchors, frames[index].anchors);
      assert.equal(pose.bodyClip, frames[index].bodyClip);
      assert.equal(skin(sprite).style.fill, '#112233');
    }
    sprite.remove();
    assert.equal(h.api.getHeadPose(sprite), null);
    assert.equal(h.timers.size, 0);
  });
}
test('an incomplete pose bank preserves the avatar and a later action retries it', async () => {
  const h = harness(), sprite = h.sprite(), fetch = h.context.fetch;
  const bank = readPoses(); bank.actions.greet.frames.pop();
  h.context.fetch = async () => ({ ok: true, json: async () => bank });
  const first = h.api.greet(sprite, 'red'); h.finishImages();
  assert.equal(await first, false);
  assert.equal(sprite.querySelector('.native-action-body-animation'), null);
  assert.equal(sprite.querySelector('.greetGifAni'), null);
  assert.equal(h.timers.size, 0);
  h.context.fetch = fetch;
  const second = h.api.greet(sprite, 'red'); h.finishImages();
  assert.equal(await second, true);
  h.api.stop(sprite);
});

test('精灵联谊只读取同场可见的好友跟随精灵，切图、离开或收起后不再出现',()=>{
  const h=nativeGreetOnlineHarness();
  h.context.BoxSocial={friends:[{account:'other'},{account:'absent'}]};
  h.context.BoxCompanions={isFighter:id=>id==='seedBaby',isPersonalSpirit:id=>id==='xxx'};
  const count=()=>h.online.spiritFriends().length;
  assert.equal(count(),0);
  Object.assign(h.peer,{spirit:'seedBaby',spiritStage:1,spiritLook:2});
  h.presence();
  assert.deepEqual({...h.online.spiritFriends()[0]},{account:'other',name:'remote',id:'seedBaby',evolutionStage:1,appearance:2});
  h.context.BoxSocial.friends=[];assert.equal(count(),0);
  h.context.BoxSocial.friends=[{account:'other'}];assert.equal(count(),1);
  const icon=h.container.children.find(e=>e.classList.contains('remote-spirit'));
  icon.hidden=true;assert.equal(count(),0);icon.hidden=false;
  h.peer.spirit='xxx';h.presence();assert.equal(count(),0);
  h.peer.spirit='';h.presence();assert.equal(count(),0);
  h.peer.spirit='seedBaby';h.presence();assert.equal(count(),1);
  h.send({type:'left',account:'other',scene:'coffee2',server:1});assert.equal(count(),0);
  h.presence();assert.equal(count(),1);h.online.close();assert.equal(count(),0);
});

test('公开切磋只列当前能看见的战斗精灵，不要求先加好友，屏蔽、隐藏、收回和离场立即消失',()=>{
  const h=nativeGreetOnlineHarness();
  let mute=false;
  h.context.BoxSocial={friends:[],isBlocked:account=>mute&&account==='other'};
  h.context.BoxCompanions={isFighter:id=>id==='seedBaby',isPersonalSpirit:id=>id==='xxx'};
  const count=()=>h.online.spiritRivals().length;
  assert.equal(count(),0);
  Object.assign(h.peer,{spirit:'seedBaby',spiritStage:2,spiritLook:1});
  h.presence();assert.equal(h.online.spiritFriends().length,0);assert.equal(count(),1);
  assert.deepEqual({...h.online.spiritRivals()[0]},{account:'other',name:'remote',id:'seedBaby',evolutionStage:2,appearance:1});
  mute=true;assert.equal(count(),0);mute=false;
  const pet=h.container.children.find(e=>e.classList.contains('remote-spirit'));
  pet.hidden=true;assert.equal(count(),0);pet.hidden=false;
  h.peer.spirit='xxx';h.presence();assert.equal(count(),0);
  h.peer.spirit='';h.presence();assert.equal(count(),0);
  h.peer.spirit='seedBaby';h.presence();assert.equal(count(),1);
  h.send({type:'left',account:'other',scene:'coffee2',server:1});assert.equal(count(),0);
  h.presence();assert.equal(count(),1);h.online.close();assert.equal(count(),0);
});
