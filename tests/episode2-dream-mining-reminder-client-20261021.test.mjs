import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const legacy = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/legacy');
const read = name => fs.readFileSync(path.join(legacy, name), 'utf8');
const loaderSource = read('local-scene-loading.js');
const fixture = fs.readFileSync(new URL('./scene-loading.test.mjs', import.meta.url), 'utf8');
const tick = () => new Promise(setImmediate);
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
const harness = vm.runInNewContext(fixture.slice(fixture.indexOf('function harness('), fixture.indexOf('\ntest(')) + '\nharness;', { vm, loaderSource, tick, deferred });
const message = '需要穿上银河七号才可以挖矿哦。如果你还没有七号，就去问问矿场门口的组装机吧！';

// Primitive DOM support only: the shipped SweetAlert builds its actual modal,
// button list and action handlers. No reminder or button policy is duplicated.
function modalDOM(h) {
  const { context: ctx, body } = h, proto = Object.getPrototypeOf(body), document = ctx.document;
  proto.addEventListener = function(type, fn) { (this.handlers ||= new Map()).set(type, [...(this.handlers.get(type) || []), fn]); };
  proto.removeEventListener = function(type, fn) { this.handlers?.set(type, (this.handlers.get(type) || []).filter(value => value !== fn)); };
  proto.fire = function(type, extra = {}) { const event = { type, target: this, clientX: 700, pageY: 410, stopPropagation() {}, preventDefault() {}, ...extra }; for (const fn of this.handlers?.get(type) || []) fn(event); this['on' + type]?.(event); };
  proto.click = function() { this.fire('click'); };
  proto.focus = function() { document.activeElement = this; };
  proto.removeChild = function(child) { child.remove(); return child; };
  proto.insertBefore = function(child, next) { child.remove(); child.parentNode = this; const at = this.children.indexOf(next); this.children.splice(at < 0 ? this.children.length : at, 0, child); return child; };
  Object.defineProperties(proto, {
    firstChild: { configurable: true, get() { return this.children[0] || null; } },
    childNodes: { configurable: true, get() { return this.children; } },
    parentElement: { configurable: true, get() { return this.parentNode; } },
    nextSibling: { configurable: true, get() { return this.parentNode?.children[this.parentNode.children.indexOf(this) + 1] || null; } },
    isConnected: { configurable: true, get() { return this === body || !!this.parentNode?.isConnected; } },
    textContent: { configurable: true, get() { return (this.text || '') + this.children.map(node => node.textContent || '').join(''); }, set(value) { this.text = String(value); if (this.children) this.replaceChildren(); } },
    innerHTML: { configurable: true, set(html) {
      this.replaceChildren(); const stack = [this];
      for (const token of html.match(/<\/?[^>]+>|[^<]+/g) || []) {
        if (token.startsWith('</')) { stack.pop(); continue; }
        if (token.startsWith('<')) {
          const tag = token.match(/^<([\w-]+)/)?.[1]; if (!tag) continue;
          const node = document.createElement(tag);
          for (const [, key, value] of token.matchAll(/([\w-]+)="([^"]*)"/g)) { node.setAttribute(key, value); if (key === 'class') node.className = value; }
          stack.at(-1).appendChild(node); if (!['br', 'img', 'input'].includes(tag)) stack.push(node);
        } else if (token.trim()) stack.at(-1).appendChild(document.createTextNode(token));
      }
    } }
  });
  delete body.textContent;
  document.createTextNode = text => { const node = document.createElement('text'); node.textContent = text; return node; };
  document.createDocumentFragment = () => document.createElement('fragment');
  document.querySelectorAll = selector => body.querySelectorAll(selector);
  document.addEventListener = (type, fn) => body.addEventListener(type, fn);
  document.removeEventListener = (type, fn) => body.removeEventListener(type, fn);
  document.activeElement = body; ctx.Element = proto.constructor; ctx.navigator = { userAgent: 'isolated node DOM' };
  const schedule = ctx.setTimeout; ctx.setTimeout = (fn, delay = 0) => schedule(fn, delay);
  // Omit CSS injection only; production SweetAlert itself executes unmodified.
  delete ctx.window; vm.runInContext(read('script/lib/sweetalert.js'), ctx, { filename: 'sweetalert.js' }); ctx.window = ctx;
}

async function setup({ scene = 'coffee2', hat = 'default', caps = [], missing = false, initial = {}, staleOptions } = {}) {
  const h = harness(), ctx = h.context; modalDOM(h);
  const requests = [], dialogs = [], navigations = [], stored = new Map();
  ctx.localStorage = { setItem: (key, value) => stored.set(key, value), getItem() { throw Error('localStorage is not profile authority'); } };
  ctx.parent = ctx; ctx.location = { origin: 'http://isolated.invalid' }; ctx.AbortController = AbortController;
  ctx.setInterval = () => 1; ctx.clearInterval = () => {}; ctx.performance = { now: () => 0 };
  ctx.fetch = async (url, options) => { requests.push({ url, options }); assert.equal(url, '/api/mining/catalog', 'only the existing initialization catalog read is expected'); return { ok: true, json: async () => ({ minerals: [], rules: {} }) }; };
  vm.runInContext(read('local-api.js'), ctx, { filename: 'local-api.js' });
  const profile = { account: '1187248', server: 1, scene, revision: 1, coins: 330, bankCoins: 0, x: 615, y: 440, outfit: { hat }, inventory: { caps, gems: [] }, ...initial };
  if (!missing) ctx.BoxAPI.adopt(profile);
  ctx.BoxGame.profile = { ...profile, outfit: { hat: 'no7' }, inventory: { caps: [['no7']] } };
  const player = ctx.document.createElement('div'); player.id = 'move'; player.style.left = '615px'; player.style.top = '440px'; h.container.appendChild(player);
  ctx.onSceneChanged = id => navigations.push(id);
  vm.runInContext(read('local-scenes.js'), ctx, { filename: 'local-scenes.js' }); ctx.BoxScenes.load(scene, { immediate: true }); navigations.length = 0;
  const swal = ctx.swal; ctx.swal = Object.assign(options => { dialogs.push(options); return swal(options); }, swal);
  vm.runInContext(read('local-mining.js'), ctx, { filename: 'local-mining.js' });
  await ctx.BoxMining.init(staleOptions || {});
  const adopt = value => { ctx.BoxAPI.adopt(value); return ctx.BoxAPI.getProfile(); };
  const change = changes => adopt({ ...ctx.BoxAPI.getProfile(), revision: (ctx.BoxAPI.getProfile()?.revision || 0) + 1, ...changes });
  return { ...h, ctx, requests, dialogs, navigations, player, profile, stored, adopt, change, enter(id) { return ctx.BoxScenes.load(id, { immediate: true }); }, emit(type, detail) { ctx.dispatchEvent(new ctx.CustomEvent(type, { detail })); } };
}

async function assertNotice(e) {
  await e.advance(0);
  assert.equal(e.dialogs.length, 1); assert.equal(e.dialogs[0].title, '系统提示'); assert.equal(e.dialogs[0].text, message);
  const modal = e.ctx.document.querySelector('.swal-modal'); assert.ok(modal); assert.equal(modal.getAttribute('role'), 'dialog'); assert.equal(modal.getAttribute('aria-modal'), 'true');
  assert.equal(modal.querySelector('.swal-title').textContent, '系统提示'); assert.equal(modal.querySelector('.swal-text').textContent, message);
  const buttons = modal.querySelectorAll('button'); assert.equal(buttons.length, 1); assert.equal(buttons[0].textContent, '确定'); assert.equal(e.ctx.swal.getState().isOpen, true);
  return buttons[0];
}

test('arriving in dream commits normally then shows the real pink system reminder with one confirm', async () => {
  const e = await setup(), before = JSON.stringify(e.ctx.BoxAPI.getProfile()); assert.equal(e.enter('10'), true);
  const confirm = await assertNotice(e); assert.equal(e.ctx.BoxScenes.current, '10'); assert.equal(e.pic.src, '/map/restored/dream-world-native-v1.jpg');
  assert.equal(e.player.style.left, '615px'); assert.equal(e.player.style.top, '440px'); confirm.click();
  assert.equal(e.ctx.swal.getState().isOpen, false); assert.deepEqual(e.navigations, ['10']); assert.equal(JSON.stringify(e.ctx.BoxAPI.getProfile()), before);
  assert.equal(e.requests.length, 1); assert.match(read('css/swal-heziify.css'), /\.swal-modal::after\{[^}]*background:#f2cdcd/);
});

test('initial dream scene is handled even when its commit preceded mining init', async () => {
  const e = await setup({ scene: '10' }); await assertNotice(e); assert.deepEqual(e.navigations, []); assert.equal(e.requests.length, 1);
});

test('owned-only and unowned wearing require a reminder; both worn and owned aliases suppress it', async () => {
  for (const data of [{ caps: [['no7']] }, { hat: 'no7' }, { hat: '10020' }]) { const e = await setup({ scene: '10', ...data }); await assertNotice(e); }
  for (const hat of ['no7', '10020']) for (const owned of ['no7', '10020']) { const e = await setup({ scene: '10', hat, caps: [[owned]] }); assert.equal(e.dialogs.length, 0); e.change({ coins: 331 }); assert.equal(e.dialogs.length, 0); }
});

test('incomplete authenticated profile waits for existing profile adoption and ignores option or storage display state', async () => {
  for (const data of [{ missing: true }, { initial: { inventory: {} } }, { initial: { outfit: {} } }]) {
    const e = await setup({ scene: '10', ...data, staleOptions: { profile: { account: 'display-only', inventory: { caps: [] }, outfit: { hat: 'default' } } } });
    assert.equal(e.dialogs.length, 0); e.adopt(e.profile); if (!data.missing) assert.equal(e.dialogs.length, 0);
    e.adopt({ ...e.profile, revision: 10, outfit: { hat: 'default' }, inventory: { caps: [] } }); await assertNotice(e); assert.equal(e.requests.length, 1);
  }
});

test('leaving dream before profile ready or hiding the page prevents a late wrong-scene reminder', async () => {
  for (const departure of ['scene', 'pagehide', 'logout']) {
    const e = await setup({ scene: '10', missing: true }); if (departure === 'scene') e.enter('bank'); else e.emit(departure === 'logout' ? 'box:logout' : 'pagehide');
    e.adopt(e.profile); assert.equal(e.dialogs.length, 0); assert.equal(e.requests.length, 1);
  }
});

test('profile updates and repeated init do not repeat a decision, while leaving and reentering starts a new arrival', async () => {
  const e = await setup({ scene: '10' }); (await assertNotice(e)).click();
  for (let i = 0; i < 3; i++) e.change({ coins: 330 + i }); await e.ctx.BoxMining.init(); e.emit('box:scenechanged', { id: '10' }); assert.equal(e.dialogs.length, 1);
  e.enter('bank'); e.enter('10'); assert.equal(e.dialogs.length, 2); assert.equal(e.requests.length, 1);
  const suited = await setup({ scene: '10', hat: 'no7', caps: [['no7']] }); suited.change({ outfit: { hat: 'default' } }); assert.equal(suited.dialogs.length, 0, 'the arrival already had the suit; a later outfit update is not a new arrival');
  suited.enter('bank'); suited.enter('10'); assert.equal(suited.dialogs.length, 1);
});

test('confirm, Escape and outside dismissal never navigate, write assets or open a mine automatically', async () => {
  for (const dismissal of ['confirm', 'escape', 'outside']) {
    const e = await setup({ scene: '10' }), before = JSON.stringify(e.ctx.BoxAPI.getProfile()), button = await assertNotice(e);
    if (dismissal === 'confirm') button.click(); else if (dismissal === 'escape') e.body.fire('keyup', { key: 'Escape' }); else e.ctx.document.querySelector('.swal-overlay').click();
    assert.equal(e.ctx.swal.getState().isOpen, false); assert.equal(e.ctx.BoxScenes.current, '10'); assert.deepEqual(e.navigations, []); assert.equal(JSON.stringify(e.ctx.BoxAPI.getProfile()), before); assert.equal(e.requests.length, 1); assert.equal(e.ctx.BoxMining.visible, false);
    assert.equal(e.enter('peanutplanet'), true); assert.equal(e.enter('peanutmine'), true); assert.deepEqual(e.navigations, ['peanutplanet', 'peanutmine']); assert.equal(e.dialogs.length, 1, 'the reminder is not an entry gate');
  }
});

test('黑洞收绳十次往返不弹采矿提示，收齐后下次到梦乡恢复原来的提醒',async()=>{
  const e=await setup({scene:'10',hat:'space',caps:[['space']],initial:{summerStories:{frog:{step:5,marks:10}}}});
  for(let i=1;i<=10;i++){
    assert.equal(e.dialogs.length,0);
    e.enter('blackHole');
    e.change({summerStories:{frog:{step:i===10?6:5,marks:10+i}}});
    e.enter('10');
  }
  (await assertNotice(e)).click();
  assert.equal(e.dialogs.length,1);
});
