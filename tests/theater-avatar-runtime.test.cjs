const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const legacy = path.resolve(__dirname, '../public/legacy');
const originalBank = JSON.parse(fs.readFileSync(path.join(legacy, 'avatar-directions.json'), 'utf8'));
const tick = () => new Promise(setImmediate);

// Small DOM fixture parses the actual approved SVG bank. The real native
// geometry/actions modules execute in the same VM; no browser or rasterizer.
function harness({ delayedBank = false, invalidBank = false, retryBank = false } = {}) {
  let document, now = 100, sequence = 0, bankResolve;
  const images = [], timers = new Map(), observers = [], listeners = new Map(), requests = [], calls = { greet: 0, dance: 0, stop: 0, tint: 0, geometry: 0 };
  class Element {
    constructor(tag = 'div') {
      this.tagName = tag.toUpperCase(); this.children = []; this.parentNode = null; this.attributes = {}; this.dataset = {}; this._className = ''; this.handlers = new Map();
      this.style = { setProperty(k, v) { this[k] = String(v); }, getPropertyValue(k) { return this[k] || ''; }, removeProperty(k) { delete this[k]; } };
      const el = this;
      this.classList = { contains: v => el.className.split(/\s+/).includes(v), add(...v) { el.className = [...new Set([...el.className.split(/\s+/).filter(Boolean), ...v])].join(' '); }, remove(...v) { el.className = el.className.split(/\s+/).filter(x => x && !v.includes(x)).join(' '); }, toggle(v, force) { const on = force ?? this.contains(v) === false; on ? this.add(v) : this.remove(v); return on; } };
    }
    get className() { return this._className; }
    set className(v) { this._className = String(v); }
    get isConnected() { return this === document?.body || !!this.parentNode?.isConnected; }
    get firstChild() { return this.children[0] || null; }
    get parentElement() { return this.parentNode; }
    append(...nodes) { nodes.forEach(node => this.appendChild(node)); }
    appendChild(node) { node.remove(); node.parentNode = this; this.children.push(node); return node; }
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(x => x !== this); this.parentNode = null; }
    replaceChildren(...nodes) { [...this.children].forEach(node => node.remove()); this.append(...nodes); }
    setAttribute(k, v) { this.attributes[k] = String(v); if (k === 'class') this.className = v; if (k === 'id') this.id = String(v); if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = String(v); }
    getAttribute(k) { return k === 'class' ? this.className : this.attributes[k] ?? null; }
    removeAttribute(k) { delete this.attributes[k]; if (k === 'id') delete this.id; }
    addEventListener(k, fn) { this.handlers.set(k, [...(this.handlers.get(k) || []), fn]); }
    removeEventListener(k, fn) { this.handlers.set(k, (this.handlers.get(k) || []).filter(x => x !== fn)); }
    matches(selector) {
      if (selector === '[id]') return !!this.id;
      const attr = selector.match(/\[([^=\]]+)(?:=["']?([^"'\]]+)["']?)?\]/);
      if (attr && (this.getAttribute(attr[1]) === null || attr[2] && this.getAttribute(attr[1]) !== attr[2])) return false;
      const clean = selector.replace(/\[[^\]]+\]/g, '');
      const id = clean.match(/#([\w-]+)/); if (id && this.id !== id[1]) return false;
      const classes = [...clean.matchAll(/\.([\w-]+)/g)].map(x => x[1]); if (!classes.every(c => this.classList.contains(c))) return false;
      const tag = clean.match(/^[\w:-]+/); return !tag || this.tagName.toLowerCase() === tag[0].toLowerCase();
    }
    querySelectorAll(selector) {
      const parts = selector.split(',').map(x => x.trim()), result = [];
      const match = (node, sel) => {
        if (sel.includes('>')) {
          const [parent, child] = sel.split('>').map(x => x.trim());
          return node.matches(child) && node.parentNode?.matches(parent);
        }
        const chain = sel.split(/\s+/); if (!node.matches(chain.pop())) return false; let p = node.parentNode; while (chain.length) { const s = chain.pop(); while (p && !p.matches(s)) p = p.parentNode; if (!p) return false; p = p.parentNode; } return true; };
      const visit = el => { for (const node of el.children) { if (parts.some(s => match(node, s))) result.push(node); visit(node); } }; visit(this); return result;
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    set innerHTML(value) {
      this.replaceChildren(); const stack = [this];
      for (const item of String(value).matchAll(/<\/?[\w:-]+\b[^>]*>/g)) {
        const token = item[0]; if (token.startsWith('</')) { if (stack.length > 1) stack.pop(); continue; }
        const tag = token.match(/^<([\w:-]+)/)[1], el = new Element(tag);
        for (const a of token.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) el.setAttribute(a[1], a[2]);
        stack.at(-1).appendChild(el); if (!token.endsWith('/>')) stack.push(el);
      }
    }
    get innerHTML() { return this.children.map(el => el.outerHTML).join(''); }
    get outerHTML() { const attrs = { ...this.attributes }; if (this.className) attrs.class = this.className; return '<' + this.tagName.toLowerCase() + Object.entries(attrs).map(([k, v]) => ' ' + k + '="' + v + '"').join('') + '>' + this.innerHTML + '</' + this.tagName.toLowerCase() + '>'; }
  }
  class FakeImage extends Element {
    constructor() { super('img'); images.push(this); }
    get src() { return this._src || ''; }
    set src(v) { this._src = String(v); }
    load() { this.onload?.(); }
  }
  const body = new Element('body');
  document = { body, documentElement: body, readyState: 'complete', hidden: false, createElement: tag => new Element(tag), createElementNS: (_, tag) => new Element(tag), querySelectorAll: s => body.querySelectorAll(s), addEventListener(k, fn) { listeners.set(k, [...(listeners.get(k) || []), fn]); }, removeEventListener(k, fn) { listeners.set(k, (listeners.get(k) || []).filter(x => x !== fn)); } };
  class MutationObserver { constructor(fn) { this.fn = fn; this.active = false; observers.push(this); } observe() { this.active = true; } disconnect() { this.active = false; } }
  const fetchBank = delayedBank ? new Promise(resolve => { bankResolve = resolve; }) : Promise.resolve(invalidBank ? [] : originalBank);
  const context = vm.createContext({ document, Image: FakeImage, MutationObserver, Promise, Set, Map, WeakMap, Number, Math, Date: class extends Date { static now() { return now; } }, console, performance: { now: () => now },
    fetch(url, options) {
      if (url.endsWith('/body-surfaces.json')) return Promise.resolve({ ok: true, json: () => JSON.parse(fs.readFileSync(path.join(legacy, 'UI/avatar/native/body-surfaces.json'), 'utf8')) });
      if (url.endsWith('/action-poses.json')) return Promise.resolve({ ok: true, json: () => JSON.parse(fs.readFileSync(path.join(legacy, 'UI/avatar/native/action-poses.json'), 'utf8')) });
      requests.push({ url, options }); return Promise.resolve({ ok: true, json: () => retryBank && requests.length > 1 ? originalBank : fetchBank }); },
    setTimeout(fn, ms) { const id = ++sequence; timers.set(id, { fn, ms }); return id; }, clearTimeout(id) { timers.delete(id); }, requestAnimationFrame(fn) { const id = ++sequence; timers.set(id, { fn, raf: true }); return id; }, cancelAnimationFrame(id) { timers.delete(id); },
    addEventListener: document.addEventListener, removeEventListener: document.removeEventListener
  });
  context.window = context;
  for (const file of ['local-avatar-actions.js', 'local-avatar-geometry.js']) vm.runInContext(fs.readFileSync(path.join(legacy, file), 'utf8'), context, { filename: file });
  for (const key of ['greet', 'dance', 'stop', 'tint']) { const fn = context.BoxAvatarActions[key]; context.BoxAvatarActions[key] = (...args) => { calls[key]++; return fn(...args); }; }
  const refresh = context.BoxAvatarGeometry.refresh; context.BoxAvatarGeometry.refresh = (...args) => { calls.geometry++; return refresh(...args); };
  vm.runInContext(fs.readFileSync(path.join(legacy, 'local-theater-avatar.js'), 'utf8'), context, { filename: 'local-theater-avatar.js' });
  const flush = () => { for (const observer of [...observers]) if (observer.active) observer.fn([]); };
  return { api: context.BoxTheaterAvatar, context, body, Element, images, timers, calls, requests, listeners, flush,
    mount(node, parent = body) { parent.appendChild(node); flush(); return node; }, finishImages() { images.forEach(image => image.load()); },
    resolveBank() { bankResolve?.(invalidBank ? [] : originalBank); },
    advance(ms) { now += ms; for (const [id, timer] of [...timers]) if (timer.raf) { timers.delete(id); timer.fn(now); } },
    pagehide() { for (const fn of [...(listeners.get('pagehide') || [])]) fn(); }
  };
}

async function actor(h, roleId = '10220', options = {}) { const node = h.api.create({ roleId, ...options }); h.mount(node); assert.equal(await h.api.ready(), true); h.flush(); return node; }

test('supports the five independent costumes; unknown roles and costume IDs leave the existing renderer available', async () => {
  const h = harness(); for (const roleId of ['10241', '10242', '10269', '10270', '', 'constructor', '__proto__', 'toString']) assert.equal(h.api.create({ roleId }), null);
  assert.equal(h.requests.length, 0); const wolf = await actor(h), tree = await actor(h, '10223');
  assert.equal(wolf.dataset.role, '10220'); assert.equal(tree.querySelector('img').getAttribute('src'), '/legacy/life/episode2/theater-pine-s.svg');
  assert.equal(h.requests.length, 1); assert.equal(h.requests[0].url, '/legacy/avatar-directions.json');
});

test('actual eight native body directions follow the real path vector and a zero path keeps the last direction', async () => {
  const h = harness(), node = await actor(h), box = node.querySelector('.box'), hat = node.querySelector('img');
  for (const [x, y, expected] of [[1,-1,0],[1,0,1],[1,1,2],[0,1,3],[-1,1,4],[-1,0,5],[-1,-1,6],[0,-1,7]]) {
    h.api.update(node, { moving: true, path: { from: { x: 30, y: 40 }, to: { x: 30+x, y: 40+y } } });
    assert.equal(node.dataset.dir, String(expected)); assert.equal(box.querySelector('.native-avatar').dataset.direction, String(expected));
    assert.equal(node.querySelector('.box'), box); assert.equal(node.querySelector('img'), hat);
  }
  const drawn = box.querySelector('.native-avatar'); h.api.update(node, { moving: true, path: { from: { x: 7, y: 7 }, to: { x: 7, y: 7 } } });
  assert.equal(node.dataset.dir, '7'); assert.equal(box.querySelector('.native-avatar'), drawn);
});

test('invalid path input does not reset direction or caller-owned world coordinates', async () => {
  const h = harness(), node = await actor(h, '10220', { direction: 5 }); node.style.left = '512px'; node.style.top = '400px';
  h.api.update(node, { moving: true, path: { from: { x: 0, y: 0 }, to: { x: NaN, y: 5 } }, time: 5000 });
  assert.equal(node.dataset.dir, '5'); assert.equal(node.style.left, '512px'); assert.equal(node.style.top, '400px');
});

test('late stationary snapshots retain completed path direction; future and zero paths preserve the last direction', async () => {
  const h = harness(), node = await actor(h);
  const path = { from: { x: 20, y: 30 }, to: { x: 90, y: 30 }, startedAt: 1000, endsAt: 2000 };
  h.api.update(node, { path, moving: false, time: 3000 }); assert.equal(node.dataset.dir, '1');
  assert.equal(node.dataset.costumeView, 'back'); assert.equal(node.querySelector('img').getAttribute('src'), '/legacy/life/episode2/theater-wolf-head-back-v1.png');
  h.api.update(node, { path: { ...path, to: { x: 20, y: 10 }, startedAt: 4000 }, moving: false, time: 3000 }); assert.equal(node.dataset.dir, '1');
  h.api.update(node, { path: { ...path, to: path.from }, moving: false, time: 5000 }); assert.equal(node.dataset.dir, '1');
});

test('wolf uses only the two reconstructed views with local mirrors, including an east-facing back-side', async () => {
  const h = harness(), node = await actor(h);
  for (const [x,y,view,mirror] of [[1,-1,'back',false],[1,0,'back',false],[1,1,'front',true],[0,1,'front',false],[-1,1,'front',false],[-1,0,'back',true],[-1,-1,'back',true],[0,-1,'back',false]]) {
    h.api.update(node, { path: { from: { x: 0, y: 0 }, to: { x, y } }, moving: false });
    assert.equal(node.dataset.costumeView, view); assert.equal(node.dataset.costumeMirror, String(mirror)); assert.equal(node.dataset.costumeApproximation, 'video-reference-static');
  }
});

test('provided, unknown and NPC local-default skins remain isolated across actors', async () => {
  const h = harness(), mine = await actor(h, '10223', { skin: '#ef70aa' }), peer = await actor(h), npc = await actor(h, '10220', { npc: true, skin: '#ef70aa' });
  assert.equal(mine.querySelector('.native-avatar-skin').style.fill, '#ef70aa'); assert.equal(peer.querySelector('.native-avatar-skin').style.fill, 'lightblue');
  assert.equal(peer.dataset.skinUnknown, 'true'); assert.match(peer.getAttribute('aria-label'), /肤色未知/); assert.equal(npc.dataset.skinSource, 'local-default');
  assert.equal(npc.querySelector('.native-avatar-skin').style.fill, 'lightblue');
  h.api.update(peer, { skin: '#369cfc' }); assert.equal(peer.dataset.skinUnknown, 'false'); assert.equal(mine.querySelector('.native-avatar-skin').style.fill, '#ef70aa');
  h.api.update(peer, { skin: undefined }); assert.equal(peer.querySelector('.native-avatar-skin').style.fill, 'lightblue');
});

function assertPrivateIds(node) {
  const ids = node.querySelectorAll('[id]');
  assert.equal(ids.length,1);
  assert.equal(ids[0].tagName,'CLIPPATH');
  assert.match(ids[0].id,/^head-seat-\d+-body$/);
  assert.equal(node.querySelector('.native-avatar').getAttribute('clip-path'),'url(#'+ids[0].id+')');
}
test('only the private head clip may own an ID; no copied world outfit state', async () => {
  const h = harness(), world = new h.Element(); world.setAttribute('id', 'move'); world.dataset.nativeTransport = 'teacup-nw'; world.className = 'sprite dancing'; h.body.appendChild(world);
  const outfit = new h.Element('img'); outfit.setAttribute('src', '/owned-player-outfit.png'); world.appendChild(outfit);
  const node = await actor(h, '10223'); assertPrivateIds(node); assert.equal(node.id, undefined);
  assert.equal(node.dataset.nativeTransport, undefined); assert.equal(node.classList.contains('dancing'), false); assert.equal(outfit.getAttribute('src'), '/owned-player-outfit.png'); assert.equal(world.dataset.nativeTransport, 'teacup-nw');
});

test('repeated idle snapshots preserve body, hat and native foot nodes', async () => {
  const h = harness(), node = await actor(h, '10223'), body = node.querySelector('.native-avatar'), hat = node.querySelector('img'), foot = node.querySelector('.native-avatar-foot-layer');
  for (let i = 0; i < 4; i++) h.api.update(node, { skin: 'lightblue', moving: false, pose: 'stand' });
  assert.equal(node.querySelector('.native-avatar'), body); assert.equal(node.querySelector('img'), hat); assert.equal(node.querySelector('.native-avatar-foot-layer'), foot);
  assert.equal(h.calls.greet + h.calls.dance, 0);
});

test('movement drives the existing native geometry walk bank and stops back at idle', async () => {
  const h = harness(), node = await actor(h); h.api.update(node, { moving: true, path: { from: { x: 0, y: 0 }, to: { x: 20, y: 0 } } });
  const body = node.querySelector('.native-avatar'); assert.equal(body.dataset.motion, 'walk'); h.advance(90); assert.notEqual(body.dataset.frame, '0');
  h.api.update(node, { moving: false, pose: 'stand' }); assert.equal(body.dataset.motion, 'idle'); assert.equal(node.classList.contains('walkani'), false);
});

test('same wave pose and skin-only updates keep the actual native GIF performance alive', async () => {
  const h = harness(), node = await actor(h, '10220', { skin: '#ffdd00' }); h.api.update(node, { pose: 'wave' }); h.finishImages(); await tick();
  const layer = node.querySelector('.native-greet-animation'), color = node.querySelector('.native-action-color-frame .native-avatar-skin'), urls = layer.children.map(el => el.style.backgroundImage), imageCount = h.images.length;
  h.api.update(node, { pose: 'wave', skin: '#40a8ec' }); h.api.update(node, { pose: 'wave', skin: '#40a8ec' });
  assert.equal(h.calls.greet, 1); assert.equal(h.images.length, imageCount); assert.equal(node.querySelector('.native-greet-animation'), layer);
  assert.deepEqual(layer.children.map(el => el.style.backgroundImage), urls); assert.equal(color.style.fill, '#40a8ec');
});

test('skin updates during pending native GIF readiness use the latest tint without another performance', async () => {
  const h = harness(), node = await actor(h, '10220', { skin: 'red' }); h.api.update(node, { pose: 'wave' }); const count = h.images.length;
  h.api.update(node, { pose: 'wave', skin: '#4488ee' }); assert.equal(h.images.length, count); assert.equal(h.calls.greet, 1);
  h.finishImages(); await tick(); assert.equal(node.querySelector('.native-greet-body-animation .native-avatar-skin').style.fill, '#4488ee');
});

test('pose changes supersede pending GIF resources instead of accepting the stale action', async () => {
  const h = harness(), node = await actor(h); h.api.update(node, { pose: 'wave' }); h.api.update(node, { pose: 'dance' }); h.finishImages(); await tick();
  assert.equal(node.querySelector('.native-greet-animation'), null); assert.ok(node.querySelector('.native-dance-animation')); assert.equal(h.calls.greet, 1); assert.equal(h.calls.dance, 1);
});

test('moving cancels pending action loads and cannot replay an unchanged stale pose after stopping', async () => {
  const h = harness(), node = await actor(h); h.api.update(node, { pose: 'wave' });
  h.api.update(node, { moving: true, pose: 'wave', path: { from: { x: 0, y: 0 }, to: { x: 1, y: 0 } } }); h.finishImages(); await tick();
  h.api.update(node, { moving: false, pose: 'wave' }); assert.equal(node.querySelector('.native-greet-animation'), null); assert.equal(h.calls.greet, 1);
  h.api.update(node, { pose: 'stand' }); h.api.update(node, { pose: 'wave' }); h.finishImages(); await tick(); assert.equal(h.calls.greet, 2); assert.ok(node.querySelector('.native-greet-animation'));
});

test('synchronous persistent-node reparenting retains the GIF, body and native timer', async () => {
  const h = harness(), first = new h.Element(), second = new h.Element(); h.body.append(first, second); const node = await actor(h); first.appendChild(node);
  h.api.update(node, { pose: 'dance' }); h.finishImages(); await tick(); h.flush(); const gif = node.querySelector('.native-dance-animation'), body = node.querySelector('.native-avatar'), timers = [...h.timers.keys()];
  first.replaceChildren(); second.appendChild(node); h.flush(); h.api.update(node, { pose: 'dance' });
  assert.equal(node.querySelector('.native-dance-animation'), gif); assert.equal(node.querySelector('.native-avatar'), body); assert.deepEqual([...h.timers.keys()], timers); assert.equal(h.calls.dance, 1);
});

test('a real disconnect cancels pending actions and remounting does not resurrect them', async () => {
  const h = harness(), node = await actor(h); h.api.update(node, { pose: 'dance' }); node.remove(); h.flush(); h.finishImages(); await tick();
  assert.equal(node.querySelector('.native-dance-animation'), null); h.mount(node); h.api.update(node, { pose: 'dance' }); assert.equal(h.calls.dance, 1); assert.equal(node.querySelector('.native-dance-animation'), null);
});

test('late bank resolution uses surviving latest state and cannot revive a disposed actor', async () => {
  const h = harness({ delayedBank: true }), retired = h.api.create({ roleId: '10220' }), node = h.api.create({ roleId: '10223', skin: 'red' }); h.mount(retired); h.mount(node);
  h.api.update(node, { skin: '#1fa5da', moving: true, path: { from: { x: 0, y: 0 }, to: { x: -2, y: 0 } } }); assert.equal(h.api.dispose(retired), true);
  h.resolveBank(); assert.equal(await h.api.ready(), true); h.flush(); assert.equal(retired.children.length, 0); assert.equal(retired.dataset.avatarDisposed, 'true'); assert.equal(h.api.update(retired, { pose: 'dance' }), false);
  assert.equal(node.querySelector('.native-avatar').dataset.direction, '5'); assert.equal(node.querySelector('.native-avatar-skin').style.fill, '#1fa5da');
});

test('dispose cancels an active private action without touching a separate native world action', async () => {
  const h = harness(), node = await actor(h), world = new h.Element(); world.className = 'sprite'; world.innerHTML = '<svg class="box"></svg>'; h.body.appendChild(world);
  const operation = h.context.BoxAvatarActions.greet(world, '#ef70aa'); h.api.update(node, { pose: 'dance' }); h.finishImages(); await operation; await tick(); const worldGif = world.querySelector('.native-greet-animation'); assert.ok(worldGif);
  assert.equal(h.api.dispose(node), true); assert.equal(h.api.dispose(node), false); assert.equal(node.children.length, 0); assert.equal(world.querySelector('.native-greet-animation'), worldGif); assert.equal(world.classList.contains('greeting'), true);
});

test('pagehide cleans up every private actor and late GIF readiness stays canceled', async () => {
  const h = harness(), first = await actor(h), second = await actor(h, '10223'); h.api.update(first, { pose: 'wave' }); h.api.update(second, { pose: 'dance' }); h.pagehide(); h.finishImages(); await tick();
  assert.equal(first.children.length, 0); assert.equal(second.children.length, 0); assert.equal(first.dataset.avatarDisposed, 'true'); assert.equal(second.dataset.avatarDisposed, 'true'); assert.equal(h.api.update(first, {}), false);
});

test('an invalid native bank reports failure without rendering fallback yellow bodies or starting actions', async () => {
  const h = harness({ invalidBank: true }), node = h.api.create({ roleId: '10220' }); h.mount(node); h.api.update(node, { pose: 'wave' });
  assert.equal(await h.api.ready(), false); assert.equal(node.dataset.avatarReady, 'false'); assert.equal(node.querySelector('.native-avatar'), null); assert.equal(h.calls.greet, 0); assert.equal(h.api.dispose(node), true);
});

test('native bank failure can be retried later without creating a second actor or reviving retired DOM', async () => {
  const h = harness({ invalidBank: true, retryBank: true }), node = h.api.create({ roleId: '10223' }); h.mount(node);
  assert.equal(await h.api.ready(), false); assert.equal(node.dataset.avatarReady, 'false');
  assert.equal(await h.api.ready(), true); assert.equal(h.requests.length, 2); assert.equal(node.dataset.avatarReady, 'true'); assert.ok(node.querySelector('.native-avatar'));
});
// New costume coverage uses the existing actual native geometry/actions fixture.
const newCostumeRoles = ['10219', '10221', '10222'];

test('the three new costumes keep their actor roots and original eight-direction body banks on real paths', async () => {
  const h = harness();
  const vectors = [[1, -1, 0], [1, 0, 1], [1, 1, 2], [0, 1, 3], [-1, 1, 4], [-1, 0, 5], [-1, -1, 6], [0, -1, 7]];
  for (const roleId of newCostumeRoles) {
    const node = await actor(h, roleId, { skin: '#52a8dc' }), box = node.querySelector('.box'), hat = node.querySelector('img'), foot = node.querySelector('.foot');
    node.style.left = '0px'; node.style.top = '0px';
    for (const [x, y, expected] of vectors) {
      h.api.update(node, { moving: true, path: { from: { x: 500, y: 400 }, to: { x: 500 + x * 30, y: 400 + y * 30 }, startedAt: 100, endsAt: 200 }, time: 150 });
      assert.equal(node.dataset.dir, String(expected)); assert.equal(box.querySelector('.native-avatar').dataset.direction, String(expected));
      assert.equal(box.querySelector('.native-avatar').dataset.motion, 'walk'); assert.equal(node.querySelector('img'), hat); assert.equal(node.querySelector('.foot'), foot);
    }
    const drawn = box.querySelector('.native-avatar');
    h.api.update(node, { moving: false, path: { from: { x: 500, y: 400 }, to: { x: 500, y: 400 }, startedAt: 200, endsAt: 200 }, time: 250 });
    assert.equal(node.dataset.dir, '7'); assert.equal(box.querySelector('.native-avatar'), drawn); assert.equal(drawn.dataset.motion, 'idle');
    h.api.update(node, { path: { from: { x: 500, y: 400 }, to: { x: 530, y: 400 }, startedAt: 300, endsAt: 350 }, time: 250 });
    assert.equal(node.dataset.dir, '7');
    h.api.update(node, { moving: false, path: { from: { x: 500, y: 400 }, to: { x: 530, y: 400 }, startedAt: 100, endsAt: 200 }, time: 250 });
    assert.equal(box.querySelector('.native-avatar').dataset.direction, '1'); assert.equal(node.querySelector('.box'), box);
    assert.equal(node.style.left, '0px'); assert.equal(node.style.top, '0px'); assertPrivateIds(node);
  }
  const ids=h.body.querySelectorAll('[id]').map(el=>el.id);
  assert.equal(new Set(ids).size,newCostumeRoles.length);
  assert.equal(h.requests.length, 1);
});

test('new hat identities and finite hood views remain separate from actual, unknown and NPC skin', async () => {
  const h = harness();
  const expected = [
    ['10219', '10241', 'theater-red-costume', '/legacy/life/episode2/theater-red-hood-front-v1.png'],
    ['10221', '10269', 'theater-hunter-costume', '/legacy/life/episode2/theater-hunter-cap-v1.png'],
    ['10222', '10242', 'theater-grandmother-costume', '/legacy/life/episode2/theater-grandmother-hair-v1.png']
  ];
  for (const [roleId, costumeId, cls, src] of expected) {
    const player = await actor(h, roleId, { skin: '#ef7da1' }), unknown = await actor(h, roleId), npc = await actor(h, roleId, { npc: true, skin: '#unrelated-player' });
    const image = player.querySelector('img'); assert.equal(player.dataset.costumeId, costumeId); assert.ok(player.querySelector('.' + cls)); assert.equal(image.getAttribute('src'), src);
    assert.equal(player.querySelector('.native-avatar-skin').style.fill, '#ef7da1'); assert.equal(unknown.querySelector('.native-avatar-skin').style.fill, 'lightblue');
    assert.equal(unknown.dataset.skinUnknown, 'true'); assert.match(unknown.getAttribute('aria-label'), /肤色未知/); assert.equal(npc.dataset.skinSource, 'local-default');
    assert.equal(npc.querySelector('.native-avatar-skin').style.fill, 'lightblue');
    h.api.update(npc, { pose: 'perform' }); assert.equal(h.calls.greet + h.calls.dance, 0);
    h.api.update(player, { skin: '#52b982' }); assert.equal(player.querySelector('img'), image); assert.equal(image.getAttribute('src'), src);
    assert.equal(player.querySelector('.native-avatar-skin').style.fill, '#52b982'); assert.equal(unknown.querySelector('.native-avatar-skin').style.fill, 'lightblue');
    h.api.update(player, { path: { from: { x: 500, y: 400 }, to: { x: 530, y: 400 } } });
    if (roleId === '10219') {
      assert.equal(player.dataset.costumeView, 'back'); assert.equal(image.getAttribute('src'), '/legacy/life/episode2/theater-red-hood-back-v1.png');
      assert.equal(player.dataset.costumeMirror, 'true');
      h.api.update(player, { path: { from: { x: 500, y: 400 }, to: { x: 470, y: 400 } } });
      assert.equal(player.dataset.costumeMirror, 'false'); assert.equal(image.getAttribute('src'), '/legacy/life/episode2/theater-red-hood-back-v1.png');
    } else {
      assert.equal(player.dataset.costumeView, 'cap'); assert.equal(player.dataset.costumeMirror, 'true'); assert.equal(image.getAttribute('src'), src);
    }
    assert.ok(player.querySelector('.native-avatar')); assert.ok(player.querySelector('.native-avatar-foot-layer')); assert.equal(player.dataset.costumeApproximation, 'video-reference-static');
  }
});

test('each new actor keeps its actual greet and dance GIF, timer and hat through repeated poses, tint and reparenting', async () => {
  const h = harness(), first = new h.Element(), second = new h.Element(); h.body.append(first, second);
  for (const roleId of newCostumeRoles) {
    const node = await actor(h, roleId, { skin: '#ef7da1' }); first.appendChild(node); const hat = node.querySelector('img');
    for (const [pose, method, selector] of [['wave', 'greet', '.native-greet-animation'], ['dance', 'dance', '.native-dance-animation']]) {
      const priorCalls = h.calls[method]; h.api.update(node, { pose }); h.finishImages(); await tick(); h.flush();
      const gif = node.querySelector(selector), body = node.querySelector('.native-avatar'), urls = gif.children.map(el => el.style.backgroundImage), timers = [...h.timers.keys()], imageCount = h.images.length;
      assert.equal(h.calls[method], priorCalls + 1);
      first.replaceChildren(); second.appendChild(node); h.flush();
      h.api.update(node, { pose, skin: '#40a8ec' }); h.api.update(node, { pose, skin: '#40a8ec' });
      assert.equal(node.querySelector(selector), gif); assert.equal(node.querySelector('.native-avatar'), body); assert.equal(node.querySelector('img'), hat);
      assert.deepEqual(gif.children.map(el => el.style.backgroundImage), urls); assert.deepEqual([...h.timers.keys()], timers); assert.equal(h.images.length, imageCount);
      assert.equal(h.calls[method], priorCalls + 1); assert.equal(node.querySelector('.native-action-color-frame .native-avatar-skin').style.fill, '#40a8ec');
      first.appendChild(node); h.flush();
    }
    h.api.dispose(node);
  }
});

test('movement, real disconnect and disposal cancel new actor performances without replaying the stale pose', async () => {
  const h = harness();
  for (const roleId of newCostumeRoles) {
    const node = await actor(h, roleId); const priorGreet = h.calls.greet;
    h.api.update(node, { pose: 'wave' });
    h.api.update(node, { pose: 'wave', moving: true, path: { from: { x: 500, y: 400 }, to: { x: 530, y: 400 } } });
    h.finishImages(); await tick(); h.api.update(node, { moving: false, pose: 'wave' });
    assert.equal(node.querySelector('.native-greet-animation'), null); assert.equal(h.calls.greet, priorGreet + 1);
    h.api.update(node, { pose: 'stand' }); h.api.update(node, { pose: 'dance' }); h.finishImages(); await tick(); assert.ok(node.querySelector('.native-dance-animation'));
    const priorDance = h.calls.dance; node.remove(); h.flush(); assert.equal(node.querySelector('.native-dance-animation'), null);
    h.mount(node); h.api.update(node, { pose: 'dance' }); assert.equal(node.querySelector('.native-dance-animation'), null); assert.equal(h.calls.dance, priorDance);
    h.api.update(node, { pose: 'stand' }); h.api.update(node, { pose: 'wave' }); assert.equal(h.api.dispose(node), true); h.finishImages(); await tick();
    assert.equal(node.children.length, 0); assert.equal(h.api.update(node, { pose: 'dance' }), false); assert.equal(h.api.dispose(node), false);
  }
});

test('delayed native readiness uses surviving new actor state and never revives a retired costume or page', async () => {
  const h = harness({ delayedBank: true }), nodes = newCostumeRoles.map(roleId => h.api.create({ roleId })); nodes.forEach(node => h.mount(node));
  h.api.update(nodes[0], { skin: '#52b982', pose: 'wave', moving: false, path: { from: { x: 500, y: 400 }, to: { x: 530, y: 400 }, startedAt: 100, endsAt: 150 }, time: 200 });
  h.api.update(nodes[2], { skin: '#719fdc', pose: 'dance', path: { from: { x: 500, y: 400 }, to: { x: 470, y: 370 }, startedAt: 100, endsAt: 150 }, time: 200 });
  assert.equal(h.api.dispose(nodes[1]), true); h.resolveBank(); assert.equal(await h.api.ready(), true); h.flush(); h.finishImages(); await tick();
  assert.equal(nodes[0].querySelector('.native-avatar').dataset.direction, '1'); assert.equal(nodes[0].querySelector('.native-avatar-skin').style.fill, '#52b982'); assert.ok(nodes[0].querySelector('.native-greet-animation'));
  assert.equal(nodes[2].querySelector('.native-avatar').dataset.direction, '6'); assert.equal(nodes[2].querySelector('.native-avatar-skin').style.fill, '#719fdc'); assert.ok(nodes[2].querySelector('.native-dance-animation'));
  assert.equal(nodes[1].children.length, 0); assert.equal(h.api.update(nodes[1], {}), false);
  h.pagehide(); h.finishImages(); await tick(); for (const node of nodes) assert.equal(node.children.length, 0);
});

// Check the visible attachment rather than just the actor's direction flag.
test('costume registration is rigid and follows the same 17 walk frames as the head on every path', async () => {
  const h = harness(), node = await actor(h);
  await tick();
  const outlines = JSON.parse(fs.readFileSync(path.join(legacy, 'UI/avatar/native/body-surfaces.json'), 'utf8')).directions;
  const seat = node.querySelector('.theater-costume-seat'), costume = seat.querySelector('.theater-costume');
  assert.equal(seat.style.transform, 'none');
  for (const [x,y] of [[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1]]) {
    h.api.update(node, { moving: true, path: { from: {x:0,y:0}, to: {x,y} } });
    const body = node.querySelector('.box > .native-avatar'), frames = [], contactY = [];
    for (let i=0; i<17; i++) {
      assert.equal(body.dataset.frame, String(i));
      assert.equal(body.getAttribute('clip-path'),'url(#'+body.getAttribute('data-head-clip')+'-body)');
      assert.equal(node.querySelectorAll('.native-head-defs').length,1);
      assert.equal(node.querySelector('.native-head-defs path').getAttribute('d'),outlines[node.dataset.dir][i+1]);
      assert.equal(seat.getAttribute('data-head-frame'), 'walk:'+i);
      const [a,b,c,d,e,f] = seat.style.transform.slice(7,-1).split(',').map(Number);
      assert.ok([a,b,c,d,e,f].every(Number.isFinite));
      assert.ok(Math.abs(a*d-b*c-1)<0.00003 && b===-c && a===d);
      contactY.push(b*26.5+d*14+f);
      frames.push(seat.style.transform);
      h.advance(40);
    }
    // The source holds six drawings for two frames during the spring.
    assert.deepEqual(frames.map(m=>frames.indexOf(m)),[0,1,1,3,4,4,6,6,8,8,10,11,11,13,13,15,16]);
    assert.ok(Math.max(...contactY)-Math.min(...contactY)>13);
    h.api.update(node, { moving: false });
    assert.equal(seat.style.transform, 'none');
    assert.equal(seat.getAttribute('data-head-frame'), 'idle');
    assert.equal(node.querySelector('.native-head-defs path').getAttribute('d'),outlines[node.dataset.dir][0]);
    assert.equal(seat.querySelector('.theater-costume'), costume);
  }
  assert.match(fs.readFileSync(path.join(legacy, 'local-theater-avatar.css'), 'utf8'), /\.theater-costume\{animation:none!important/);
});

test('actions face front together with the costume; stopping restores the prior walking direction', async () => {
  const h = harness(), node = await actor(h, '10219', {direction:7});
  const seat = node.querySelector('.theater-costume-seat');
  for (const [pose,kind] of [['wave','greet'],['dance','dance']]) {
    assert.equal(node.dataset.costumeView, 'back');
    h.api.update(node,{pose}); h.finishImages(); await tick(); h.flush();
    assert.equal(node.dataset.costumeView,'front');
    assert.equal(node.dataset.dir,'7');
    assert.equal(node.querySelector('.native-avatar').getAttribute('clip-path'), null);
    assert.ok(node.querySelector('.native-action-body-animation').getAttribute('clip-path'));
    const transforms = new Set();
    for (let frame=0;frame<18;frame++) {
      assert.equal(seat.getAttribute('data-head-frame'),kind+':'+frame);
      assert.equal(node.querySelector('.native-action-body-animation').dataset.frame,String(frame));
      transforms.add(seat.style.transform);
      h.advance(80);
    }
    assert.ok(transforms.size>1);
    h.api.update(node,{pose:'stand'}); h.flush();
    assert.equal(node.dataset.costumeView,'back');
    assert.equal(seat.style.transform,'none');
  }
});

test('stage bark hood uses five authored cuts and only mirrors the west-facing costume', async () => {
  const h=harness(), node=await actor(h,'10223'), img=node.querySelector('img');
  for (const [dir,[x,y,cut,flip]] of [[1,-1,'ne',false],[1,0,'e',false],[1,1,'se',false],[0,1,'s',false],[-1,1,'se',true],[-1,0,'e',true],[-1,-1,'ne',true],[0,-1,'n',false]].entries()) {
    h.api.update(node,{moving:true,path:{from:{x:0,y:0},to:{x,y}}});
    assert.equal(node.dataset.dir,String(dir));
    assert.equal(node.dataset.costumeView,cut);
    assert.equal(img.classList.contains('mirror'),flip);
    assert.equal(img.getAttribute('src'),'/legacy/life/episode2/theater-pine-'+cut+'.svg');
    const svg=fs.readFileSync(path.join(legacy,'life/episode2/theater-pine-'+cut+'.svg'),'utf8');
    assert.match(svg,/viewBox="0 0 78 80"/);
    assert.doesNotMatch(svg,/script|href=|onload=/i);
  }
});
