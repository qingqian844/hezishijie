const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const legacy = path.resolve(__dirname, '../public/legacy');
const actionSource = fs.readFileSync(path.join(legacy, 'local-avatar-actions.js'), 'utf8');
const gameSource = fs.readFileSync(path.join(legacy, 'local-game.js'), 'utf8');
const nativeBank = JSON.parse(fs.readFileSync(path.join(legacy, 'UI/avatar/native/sit-directions.json'), 'utf8'));
const tick = () => new Promise(setImmediate);

// Isolated DOM/VM playback exercises actual source strings and timers. It does
// not render a page, emulate Flash, or establish visual browser acceptance.
function harness({ bank = nativeBank } = {}) {
  let document, time = 1000, next = 0;
  const frames = new Map(), timers = new Map(), requests = [], images = [], listeners = new Map(), observers = [];
  class Element {
    constructor(tag = 'div') {
      this.tagName = tag; this.children = []; this.parentNode = null;
      this.dataset = {}; this.attributes = {}; this.style = { setProperty(name, value) { this[name] = String(value); } };
      this._className = ''; this._html = ''; this.textContent = ''; this.offsetWidth = 53;
      this.classList = {
        contains: value => this._className.split(/\s+/).includes(value),
        add: (...values) => { this._className = [...new Set([...this._className.split(/\s+/).filter(Boolean), ...values])].join(' '); },
        remove: (...values) => { this._className = this._className.split(/\s+/).filter(value => value && !values.includes(value)).join(' '); }
      };
    }
    get className() { return this._className; }
    set className(value) { this._className = value; }
    get isConnected() { return this === document?.body || !!this.parentNode?.isConnected; }
    get innerHTML() { return this._html; }
    set innerHTML(value) {
      this._html = value;
      for (const child of [...this.children]) child.remove();
      const stack = [this];
      for (const match of value.matchAll(/<\/?([\w:-]+)\b([^>]*?)>/g)) {
        if (match[0].startsWith('</')) { if (stack.length > 1) stack.pop(); continue; }
        const child = new Element(match[1]);
        for (const attr of match[2].matchAll(/([\w:-]+)="([^"]*)"/g)) child.setAttribute(attr[1], attr[2]);
        stack.at(-1).appendChild(child);
        if (!match[0].endsWith('/>')) stack.push(child);
      }
    }
    setAttribute(name, value) {
      this.attributes[name] = String(value);
      if (name === 'class') this.className = String(value);
      if (name === 'id') this.id = String(value);
      if (name.startsWith('data-')) this.dataset[name.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase())] = String(value);
    }
    getAttribute(name) { return this.attributes[name] ?? null; }
    appendChild(child) { child.remove(); child.parentNode = this; this.children.push(child); return child; }
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(child => child !== this); this.parentNode = null; }
    matches(selector) { return selector.startsWith('.') ? selector.slice(1).split('.').every(cls => this.classList.contains(cls)) : selector.startsWith('#') ? this.id === selector.slice(1) : this.tagName === selector; }
    querySelectorAll(selector) {
      const options = selector.split(',').map(value => value.trim());
      const matches = (node, option) => {
        if (option.includes(' > ')) {
          const [parent, child] = option.split(' > ');
          return node.matches(child) && !!node.parentNode?.matches(parent);
        }
        const chain = option.split(/\s+/); if (!node.matches(chain.pop())) return false;
        let parent = node.parentNode;
        while (chain.length) { const cls = chain.pop(); while (parent && !parent.matches(cls)) parent = parent.parentNode; if (!parent) return false; parent = parent.parentNode; }
        return true;
      };
      const found = [];
      const visit = node => { for (const child of node.children) { if (options.some(option => matches(child, option))) found.push(child); visit(child); } };
      visit(this); return found;
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    cloneNode(deep) {
      const clone = new Element(this.tagName); clone.className = this.className; clone.dataset = { ...this.dataset }; clone.attributes = { ...this.attributes };
      clone.style = { ...this.style }; clone._html = this._html; clone.textContent = this.textContent; clone.id = this.id;
      if (deep) for (const child of this.children) clone.appendChild(child.cloneNode(true));
      return clone;
    }
  }
  const body = new Element('body');
  document = {
    body, documentElement: body, readyState: 'complete', hidden: false,
    createElement: tag => new Element(tag), createElementNS: (_, tag) => new Element(tag),
    querySelectorAll: selector => body.querySelectorAll(selector),
    querySelector: selector => body.querySelector(selector),
    addEventListener(name, fn) { listeners.set(name, [...(listeners.get(name) || []), fn]); },
    removeEventListener(name, fn) { listeners.set(name, (listeners.get(name) || []).filter(value => value !== fn)); }
  };
  class Image {
    constructor() { images.push(this); }
    load() { this.onload?.(); }
    fail() { this.onerror?.(); }
  }
  class Observer {
    constructor(fn) { this.fn = fn; observers.push(this); }
    observe(target, options) { this.options = options; this.target = target; }
    disconnect() { this.disconnected = true; }
  }
  const context = vm.createContext({
    document, Image, MutationObserver: Observer, Promise, WeakMap, Set, Map, Math, Number, Object, console,
    Date: class extends Date { static now() { return time; } }, performance: { now: () => time },
    fetch(url) {
      if (url === '/legacy/UI/avatar/native/action-poses.json') {
        return Promise.resolve({ ok: true, json: async () => JSON.parse(fs.readFileSync(path.join(legacy, 'UI/avatar/native/action-poses.json'), 'utf8')) });
      }
      return new Promise((resolve, reject) => requests.push({ url, resolve, reject }));
    },
    setTimeout(fn, ms) { const id = ++next; timers.set(id, { fn, ms }); return id; }, clearTimeout: id => timers.delete(id),
    requestAnimationFrame(fn) { const id = ++next; frames.set(id, fn); return id; }, cancelAnimationFrame: id => frames.delete(id),
    addEventListener: document.addEventListener, removeEventListener: document.removeEventListener,
    getComputedStyle: el => ({ left: el.visibleLeft || el.style.left || '500px', top: el.visibleTop || el.style.top || '400px' })
  });
  context.window = context;
  vm.runInContext(actionSource, context, { filename: 'local-avatar-actions.js' });
  function sprite(direction = 3) {
    const el = new Element(); el.className = 'sprite spring'; el.dataset.dir = String(direction);
    const top = el.appendChild(new Element()); top.className = 'moveTop';
    const box = top.appendChild(new Element('svg')); box.className = 'box';
    box.innerHTML = '<g class="native-avatar" transform="translate(26.5 56)"></g><g class="native-avatar-foot-bank"><g class="native-avatar-idle"></g></g>';
    const foot = top.appendChild(new Element()); foot.className = 'foot';
    const wear = top.appendChild(new Element()); wear.className = 'wearBox'; wear.appendChild(new Element('img'));
    const name = el.appendChild(new Element()); name.className = 'name'; name.textContent = 'current profile name';
    const ring = el.appendChild(new Element()); ring.className = 'holoPlaceholder';
    body.appendChild(el); return el;
  }
  return {
    context, document, body, api: context.BoxAvatarActions, sprite, Element, requests, images, frames, timers, observers, listeners,
    setTime(value) { time = value; },
    frame(value) { time = value; const pending = [...frames.values()]; frames.clear(); pending.forEach(fn => fn(value)); },
    mutate() { for (const observer of observers) if (!observer.disconnected) observer.fn([]); },
    ready(index = 0, value = bank) { requests[index].resolve({ ok: true, json: async () => value }); },
    pagehide() { for (const fn of listeners.get('pagehide') || []) fn(); },
    finishImages() { images.forEach(image => image.load()); }
  };
}
const frameNumbers = sprite => ['foot', 'color', 'out'].map(part => Number(sprite.querySelector('.native-sit-' + part + '-frame').dataset.frame));
const poseValues = pose => pose && [pose.kind, pose.direction, pose.startedAt];

test('sit waits for a complete bank, mounts split source layers together and preserves avatar anchors', async () => {
  const h = harness(), sprite = h.sprite(), box = sprite.querySelector('.box'), bank = sprite.querySelector('.native-avatar-foot-bank');
  const anchors = ['wearBox', 'name', 'holoPlaceholder'].map(cls => sprite.querySelector('.' + cls));
  const operation = h.api.sit(sprite, '#12bcde', 3);
  assert.deepEqual(poseValues(h.api.getPose(sprite)), ['sit', 3, 1000]);
  assert.equal(sprite.classList.contains('sitting'), false); assert.equal(sprite.querySelector('.native-sit-body-animation'), null);
  assert.equal(h.requests[0].url, '/legacy/UI/avatar/native/sit-directions.json'); h.ready(); assert.equal(await operation, true);
  assert.equal(sprite.classList.contains('sitting'), true); assert.equal(sprite.querySelector('.box'), box); assert.equal(sprite.querySelector('.native-avatar-foot-bank'), bank);
  assert.deepEqual(['wearBox', 'name', 'holoPlaceholder'].map(cls => sprite.querySelector('.' + cls)), anchors);
  const body = sprite.querySelector('.native-sit-body-animation'), foot = sprite.querySelector('.native-sit-foot-animation');
  assert.equal(body.parentNode, box); assert.equal(foot.parentNode, sprite.querySelector('.foot'));
  assert.equal(body.getAttribute('viewBox'), '0 0 53 53'); assert.equal(foot.getAttribute('viewBox'), '0 0 53 53');
  for (const registration of sprite.querySelectorAll('.native-sit-registration')) assert.equal(registration.getAttribute('transform'), 'translate(26.5 56)');
  assert.deepEqual(frameNumbers(sprite), [0, 0, 0]); assert.equal(h.images.length, 0); assert.equal(h.timers.size, 0);
  assert.ok(sprite.querySelectorAll('.native-sit-body-animation .native-avatar-skin').every(node => node.style.fill === '#12bcde'));
});

test('all eight directions play the actual source strings at 12 fps using one elapsed time', async () => {
  const h = harness(), operations = [], sprites = [];
  for (let direction = 0; direction < 8; direction++) { const sprite = h.sprite(direction); sprites.push(sprite); operations.push(h.api.sit(sprite, 'lightblue', direction, { startedAt: 1000 })); }
  assert.equal(h.requests.length, 1); h.ready(); assert.ok((await Promise.all(operations)).every(Boolean));
  h.frame(1083); for (const sprite of sprites) assert.deepEqual(frameNumbers(sprite), [0, 0, 0]);
  h.frame(1084); for (const sprite of sprites) assert.deepEqual(frameNumbers(sprite), [1, 1, 1]);
  h.frame(1500);
  sprites.forEach((sprite, direction) => {
    assert.deepEqual(frameNumbers(sprite), [6, 6, 6]);
    for (const part of ['foot', 'color', 'out']) assert.equal(sprite.querySelector('.native-sit-' + part + '-frame').innerHTML, nativeBank.directions[direction].layers[part].frames[6]);
  });
  h.pagehide(); assert.equal(h.frames.size, 0);
});

test('front color and outline clamp at 17 frames while feet continue to 23, then hold without expiry or looping', async () => {
  const h = harness(), sprite = h.sprite(), operation = h.api.sit(sprite, 'red', 3); h.ready(); await operation;
  h.frame(2334); assert.deepEqual(frameNumbers(sprite), [16, 16, 16]);
  h.frame(2750); assert.deepEqual(frameNumbers(sprite), [21, 16, 16]); assert.equal(h.frames.size, 1);
  h.frame(2834); assert.deepEqual(frameNumbers(sprite), [22, 16, 16]); assert.equal(h.frames.size, 0);
  h.setTime(601001); h.mutate(); assert.deepEqual(frameNumbers(sprite), [22, 16, 16]);
  assert.equal(sprite.classList.contains('sitting'), true); assert.equal(h.timers.size, 0); assert.deepEqual(poseValues(h.api.getPose(sprite)), ['sit', 3, 1000]);
});

test('late bank readiness catches up to the supplied clock and never restarts the transition', async () => {
  const h = harness(), sprite = h.sprite(), operation = h.api.sit(sprite, 'red', 1, { startedAt: 250 });
  h.setTime(5000); h.ready(); await operation;
  assert.deepEqual(frameNumbers(sprite), [22, 22, 22]); assert.equal(h.frames.size, 0); assert.equal(h.api.getPose(sprite).startedAt, 250);
});

test('invalid partial bank and fetch failure leave normal geometry visible and permit a fresh retry', async () => {
  const h = harness(), sprite = h.sprite(), partial = structuredClone(nativeBank); partial.directions[7].layers.out.frames = [];
  const invalid = h.api.sit(sprite, 'red', 3); h.ready(0, partial); assert.equal(await invalid, false);
  assert.equal(sprite.classList.contains('sitting'), false); assert.equal(h.api.getPose(sprite), null); assert.equal(sprite.querySelector('.native-sit-body-animation'), null);
  const failed = h.api.sit(sprite, 'blue', 3); h.requests[1].reject(new Error('offline')); assert.equal(await failed, false);
  const retry = h.api.sit(sprite, 'green', 3); h.ready(2); assert.equal(await retry, true); assert.equal(h.requests.length, 3);
});

test('bank readiness rejects nonempty truncated layers and stretched front timelines', async () => {
  for (const [direction, part, length] of [[1, 'foot', 22], [3, 'color', 23], [3, 'out', 16]]) {
    const bank = structuredClone(nativeBank), frames = bank.directions[direction].layers[part].frames;
    bank.directions[direction].layers[part].frames = Array.from({ length }, (_, index) => frames[Math.min(index, frames.length - 1)]);
    const h = harness({ bank }), sprite = h.sprite(), operation = h.api.sit(sprite, 'red', 3); h.ready();
    assert.equal(await operation, false); assert.equal(sprite.querySelector('.native-sit-body-animation'), null); assert.equal(h.api.getPose(sprite), null);
  }
});

test('pending and active skin changes tint actual native paths without changing the shared clock', async () => {
  const h = harness(), sprite = h.sprite(), operation = h.api.sit(sprite, 'red', 2);
  h.api.tint(sprite, 'rgba(173,216,230,.4)'); h.ready(); await operation;
  assert.ok(sprite.querySelectorAll('.native-avatar-skin').filter(node => node.parentNode.isConnected).length > 0);
  for (const node of sprite.querySelectorAll('.native-sit-body-animation .native-avatar-skin')) assert.equal(node.style.fill, 'rgba(173,216,230,.4)');
  h.frame(1417); h.api.tint(sprite, '#00ffee'); h.frame(1584);
  assert.deepEqual(frameNumbers(sprite), [7, 7, 7]); assert.equal(h.api.getPose(sprite).startedAt, 1000);
  for (const node of sprite.querySelectorAll('.native-sit-body-animation .native-avatar-skin')) assert.equal(node.style.fill, '#00ffee');
});

test('getPose returns an immutable snapshot and applying the same pose preserves nodes, clock and cache', async () => {
  const h = harness(), sprite = h.sprite(), operation = h.api.sit(sprite, 'red', 4); h.ready(); await operation;
  const body = sprite.querySelector('.native-sit-body-animation'), pose = h.api.getPose(sprite);
  assert.equal(Object.isFrozen(pose), true); assert.notEqual(h.api.getPose(sprite), pose);
  h.frame(1500); await h.api.sit(sprite, 'blue', pose.direction, { startedAt: pose.startedAt });
  assert.equal(sprite.querySelector('.native-sit-body-animation'), body); assert.deepEqual(frameNumbers(sprite), [6, 6, 6]);
  assert.equal(h.api.getPose(sprite).startedAt, 1000); assert.equal(h.requests.length, 1); assert.equal(h.frames.size, 1);
});

test('body-bank and outfit redraws restore a lost sit overlay at the existing elapsed frame', async () => {
  const h = harness(), sprite = h.sprite(), operation = h.api.sit(sprite, 'red', 5); h.ready(); await operation; h.frame(1500);
  const old = sprite.querySelector('.native-sit-body-animation'), box = sprite.querySelector('.box'), foot = sprite.querySelector('.foot');
  const name = sprite.querySelector('.name'), wear = sprite.querySelector('.wearBox'), ring = sprite.querySelector('.holoPlaceholder');
  box.innerHTML = '<g class="native-avatar"></g><g class="native-avatar-foot-bank"></g>';
  box.style.visibility = 'hidden'; foot.style.display = 'none'; wear.appendChild(new h.Element('img')); h.setTime(1750); h.mutate();
  assert.equal(old.isConnected, false); assert.equal(sprite.querySelectorAll('.native-sit-body-animation').length, 1); assert.equal(sprite.querySelectorAll('.native-sit-foot-animation').length, 1);
  assert.deepEqual(frameNumbers(sprite), [9, 9, 9]); assert.equal(h.api.getPose(sprite).startedAt, 1000);
  assert.equal(box.style.visibility, 'hidden'); assert.equal(foot.style.display, 'none'); assert.equal(sprite.querySelector('.name'), name); assert.equal(sprite.querySelector('.wearBox'), wear); assert.equal(sprite.querySelector('.holoPlaceholder'), ring);
});

test('terminal body-bank redraws retain the final pose without allocating a new animation clock', async () => {
  const h = harness(), sprite = h.sprite(), operation = h.api.sit(sprite, 'red', 3); h.ready(); await operation; h.frame(3000);
  sprite.querySelector('.box').innerHTML = '<svg><g class="native-avatar"></g></svg>'; h.setTime(4000); h.mutate();
  assert.deepEqual(frameNumbers(sprite), [22, 16, 16]); assert.equal(h.frames.size, 0); assert.equal(h.api.getPose(sprite).startedAt, 1000);
});

test('stop settles a pending sit immediately and stale readiness cannot affect a new pose', async () => {
  const h = harness(), sprite = h.sprite(), waiting = h.api.sit(sprite, 'red', 0); h.api.stop(sprite);
  assert.equal(await waiting, false); assert.equal(h.api.getPose(sprite), null);
  h.setTime(1250); const latest = h.api.sit(sprite, 'blue', 7); h.ready(); assert.equal(await latest, true);
  assert.equal(h.requests.length, 1); assert.deepEqual(poseValues(h.api.getPose(sprite)), ['sit', 7, 1250]); assert.deepEqual(frameNumbers(sprite), [0, 0, 0]);
  h.api.stop(sprite); assert.equal(sprite.querySelector('.native-sit-body-animation'), null); assert.equal(sprite.querySelector('.native-sit-foot-animation'), null); assert.equal(h.frames.size, 0);
  const cached = h.api.sit(sprite, 'green', 1); assert.equal(await cached, true); assert.equal(h.requests.length, 1);
});

test('sit, greet and dance replace each other without stale GIF callbacks or expiry stopping a later sit', async () => {
  const h = harness(), sprite = h.sprite(), greeting = h.api.greet(sprite, 'red'), sitting = h.api.sit(sprite, 'blue', 3);
  h.finishImages(); assert.equal(await greeting, false); h.ready(); assert.equal(await sitting, true); assert.equal(sprite.querySelector('.native-greet-animation'), null);
  const dance = h.api.dance(sprite, 'green'); assert.equal(h.api.getPose(sprite), null); assert.equal(sprite.querySelector('.native-sit-body-animation'), null); h.finishImages(); assert.equal(await dance, true);
  const expiry = [...h.timers.values()].find(row => row.ms === 600000); assert.ok(expiry);
  h.setTime(1500); assert.equal(await h.api.sit(sprite, 'red', 2), true); expiry.fn();
  assert.equal(sprite.classList.contains('sitting'), true); assert.equal(sprite.querySelector('.native-dance-animation'), null); assert.equal(h.timers.size, 0);
  const second = harness(), peer = second.sprite(), pending = second.api.sit(peer, 'red', 3), greet = second.api.greet(peer, 'blue');
  assert.equal(await pending, false); second.ready(); second.finishImages(); assert.equal(await greet, true); await tick();
  assert.equal(peer.querySelector('.native-sit-body-animation'), null); assert.equal(peer.classList.contains('greeting'), true);
});

test('detachment, terminal removal and cloned-node cleanup leave source avatar and timers independent', async () => {
  const h = harness(), sprite = h.sprite(), operation = h.api.sit(sprite, 'red', 4); h.ready(); await operation;
  const clone = sprite.cloneNode(true); h.body.appendChild(clone); h.mutate();
  assert.equal(clone.classList.contains('sitting'), false); assert.equal(clone.querySelector('.native-sit-body-animation'), null); assert.equal(h.api.getPose(clone), null);
  assert.equal(sprite.classList.contains('sitting'), true); assert.equal(h.frames.size, 1);
  h.frame(3000); sprite.remove(); h.mutate(); assert.equal(h.api.getPose(sprite), null); assert.equal(sprite.querySelector('.native-sit-foot-animation'), null); assert.equal(h.frames.size, 0);
  const other = h.sprite(), pending = h.api.sit(other, 'red', 1); other.remove(); assert.equal(await pending, false); assert.equal(h.api.getPose(other), null);
});

test('pagehide stops active and pending sit, disconnects observer and ignores later readiness', async () => {
  const h = harness(), sprite = h.sprite(), operation = h.api.sit(sprite, 'red', 1); h.ready(); await operation;
  h.pagehide(); assert.equal(h.frames.size, 0); assert.equal(h.api.getPose(sprite), null); assert.equal(h.observers[0].disconnected, true);
  const waiting = harness(), peer = waiting.sprite(), pending = waiting.api.sit(peer, 'red', 2); waiting.pagehide(); assert.equal(await pending, false);
  waiting.ready(); await tick(); assert.equal(peer.querySelector('.native-sit-body-animation'), null); assert.equal(peer.classList.contains('sitting'), false); assert.equal(waiting.frames.size, 0);
});

test('removing an avatar while its shared bank is pending settles cancellation before fetch completion', async () => {
  const h = harness(), sprite = h.sprite(), pending = h.api.sit(sprite, 'red', 1);
  sprite.remove(); h.mutate(); assert.equal(await pending, false); assert.equal(h.api.getPose(sprite), null);
  h.ready(); await tick(); assert.equal(sprite.querySelector('.native-sit-body-animation'), null); assert.equal(h.frames.size, 0);
});

test('reapplying a detached sit cannot report a successful pose or retain its frame callback', async () => {
  const h = harness(), sprite = h.sprite(), operation = h.api.sit(sprite, 'red', 1); h.ready(); await operation;
  const pose = h.api.getPose(sprite); sprite.remove();
  assert.equal(await h.api.sit(sprite, 'blue', pose.direction, { startedAt: pose.startedAt }), false);
  assert.equal(h.api.getPose(sprite), null); assert.equal(h.frames.size, 0); assert.equal(sprite.querySelector('.native-sit-body-animation'), null);
});

test('nine sit buttons stop at the actual visible position, face correctly, then invoke sit and send online', () => {
  const h = harness(), player = h.sprite(5), buttons = Array.from({ length: 9 }, () => new h.Element('button')), calls = [];
  const actualStop = h.api.stop; h.api.stop = sprite => { calls.push(['stop', sprite.style.left, sprite.style.top]); actualStop(sprite); };
  Object.assign(h.context, {
    player, profile: { skin: '#12bcde' }, walkTimer: null, stepTimer: null, depthFrame: 0, movementVersion: 0, travelling: true,
    $: selector => h.document.querySelector(selector), $$: () => buttons, depth: () => 1, updateSceneDepth() {},
    face(dir) { calls.push(['face', dir]); player.dataset.dir = String(dir); }, hide(id) { calls.push(['hide', id]); }
  });
  h.context.BoxAvatarActions = { ...h.api, sit(sprite, skin, direction) { calls.push(['sit', direction, skin]); } };
  h.context.BoxOnline = { action(kind) { calls.push(['online', kind]); } };
  vm.runInContext(gameSource.slice(gameSource.indexOf('function stop('), gameSource.indexOf('function depth(')), h.context);
  const start = gameSource.indexOf('const sitDirections='), end = gameSource.indexOf('\n', gameSource.indexOf("$$('.actionSit')", start));
  vm.runInContext(gameSource.slice(start, end), h.context);
  const expected = [6, 7, 0, 5, 5, 1, 4, 3, 2];
  buttons.forEach((button, index) => {
    calls.length = 0; player.dataset.dir = '5'; player.style.left = '900px'; player.style.top = '450px'; player.visibleLeft = '221.5px'; player.visibleTop = '331.25px'; button.onclick();
    assert.deepEqual(calls, [['stop', '221.5px', '331.25px'], ['face', expected[index]], ['sit', expected[index], '#12bcde'], ['hide', 'actionPanel'], ['online', 'sit']]);
  });
  assert.equal(buttons[4].getAttribute('aria-label'), '按当前朝向坐下');
});

test('local face redraw uses getPose to preserve the sitting clock through actual body replacement', async () => {
  const h = harness(), player = h.sprite(3), box = player.querySelector('.box'); box.id = 'me';
  const operation = h.api.sit(player, 'red', 3); h.ready(); await operation; h.frame(1500);
  Object.assign(h.context, { player, profile: { skin: 'blue' }, directions: Array.from({ length: 8 }, () => '<g class="native-avatar"></g>'),
    $: selector => h.document.querySelector(selector), paint() { h.api.tint(player, 'blue'); } });
  h.context.BoxInventory = { applyHat() {} };
  vm.runInContext(gameSource.slice(gameSource.indexOf('function face('), gameSource.indexOf('function stop(')), h.context);
  h.context.face(3); assert.deepEqual(frameNumbers(player), [6, 6, 6]); assert.equal(h.api.getPose(player).startedAt, 1000); assert.equal(h.requests.length, 1);
});

test('sitting suppresses the standing walk bank even when a stray walking class remains', async () => {
  const h = harness(), sprite = h.sprite(3);
  vm.runInContext(fs.readFileSync(path.join(legacy, 'local-avatar-geometry.js'), 'utf8'), h.context);
  sprite.classList.add('walkani'); h.mutate(); h.frame(1120);
  assert.equal(sprite.querySelector('.native-avatar').dataset.motion, 'walk');
  const operation = h.api.sit(sprite, 'red', 3); h.ready(); await operation;
  sprite.classList.add('walkani'); h.mutate(); h.frame(1620);
  assert.equal(sprite.querySelector('.native-avatar').dataset.motion, 'idle'); assert.equal(sprite.querySelector('.native-avatar').dataset.frame, '0');
  assert.deepEqual(frameNumbers(sprite), [6, 6, 6]);
  for (let ms = 1700; ms <= 3200; ms += 100) h.frame(ms);
  assert.deepEqual(frameNumbers(sprite), [22, 16, 16]);
  assert.equal(h.frames.size, 0, 'a held seated pose must not keep a whole-scene frame loop alive');
  h.mutate();
  assert.equal(h.frames.size, 0);
  h.pagehide(); assert.equal(h.frames.size, 0);
});

test('sit CSS uses the existing body and foot registration and preserves outfit visibility without another vertical shift', () => {
  const css = fs.readFileSync(path.join(legacy, 'local-avatar-geometry.css'), 'utf8');
  assert.match(css, /\.native-sit-body-animation\{[^}]*left:0;top:0;[^}]*width:53px;height:53px/);
  assert.match(css, /\.native-sit-foot-animation\{[^}]*top:-44px;margin-left:-26\.5px;width:53px;height:53px/);
  assert.match(css, /\.sprite\.sitting \.box \.native-avatar,[\s\S]*?\.sprite\.sitting \.native-avatar-foot-layer\{visibility:hidden/);
  const sitRules = css.slice(css.indexOf('/* The native sit'));
  assert.doesNotMatch(sitRules, /12px|translate|\.wearBox|\.name|\.holoPlaceholder|\.foot\{[^}]*visibility/);
});
