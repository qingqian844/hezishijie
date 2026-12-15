import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const apiSource = fs.readFileSync(new URL('../public/legacy/local-api.js', import.meta.url), 'utf8');
const atmSource = fs.readFileSync(new URL('../public/legacy/canvas/mall/atm/atm.js', import.meta.url), 'utf8');
const read = name => fs.readFileSync(new URL('../public/legacy/' + name, import.meta.url), 'utf8');
const mallSource = read('canvas/mall/mall.js'), mallHTML = read('canvas/mall/mall.html');
const mallCaller = mallSource.slice(mallSource.indexOf('    window.methods = window.methods || {};'), mallSource.indexOf("    $('#pvBox').html(FRONT_SVG);"));
const flush = async () => { await new Promise(setImmediate); await new Promise(setImmediate); };
function actualModalHost() {
  const source = fs.readFileSync(new URL('./scene-loading.test.mjs', import.meta.url), 'utf8');
  function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
  const harness = vm.runInNewContext(source.slice(source.indexOf('function harness('), source.indexOf('\ntest(')) + '\nharness;',
    { vm, loaderSource: read('local-scene-loading.js'), tick: flush, deferred });
  const modalSource = fs.readFileSync(new URL('./episode2-dream-mining-reminder-client-20261021.test.mjs', import.meta.url), 'utf8');
  const modalDOM = vm.runInNewContext(modalSource.slice(modalSource.indexOf('function modalDOM('), modalSource.indexOf('\nasync function setup(')) + '\nmodalDOM;', { vm, read });
  const h = harness({ withLoader: false }); modalDOM(h); return h;
}
function events(target = {}) {
  const listeners = new Map();
  target.addEventListener = (name, fn) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); };
  target.removeEventListener = (name, fn) => listeners.get(name)?.delete(fn);
  target.dispatchEvent = event => { for (const fn of [...(listeners.get(event.type) || [])]) fn(event); };
  return target;
}
function node() {
  const element = events({ textContent: '', className: '', dataset: {}, children: [], isConnected: false, style: {}, attributes: {}, parentNode: null, parentElement: null });
  const styles = {}; element.style = new Proxy(styles, { set(target, key, value) {
    const oldValue = Object.entries(target).map(([name, entry]) => name + ':' + entry).join(';'); target[key] = value;
    for (const observer of element.observers || []) observer.enqueue({ type: 'attributes', target: element, attributeName: 'style', oldValue });
    return true;
  } });
  element.classList = { toggle() {} };
  element.contains = child => child === element || element.children.some(row => row.contains(child));
  element.querySelectorAll = selector => element.children.flatMap(child => [child, ...child.querySelectorAll(selector)]).filter(child =>
    selector.startsWith('.') ? child.className.split(/\s+/).includes(selector.slice(1)) : false);
  element.querySelector = selector => element.querySelectorAll(selector)[0] || null;
  element.appendChild = child => { child.parentNode = child.parentElement = element; child.isConnected = element.isConnected; element.children.push(child); };
  element.removeChild = child => { element.children = element.children.filter(row => row !== child); child.parentNode = child.parentElement = null; child.isConnected = false;
    for (const observer of element.observers || []) observer.enqueue({ type: 'childList', target: element, removedNodes: [child] }); };
  element.getAttribute = key => element.attributes[key] ?? null;
  element.setAttribute = (key, value) => { const oldValue = element.getAttribute(key); element.attributes[key] = String(value);
    if (key === 'src') element.src = String(value);
    for (const observer of element.observers || []) observer.enqueue({ type: 'attributes', target: element, attributeName: key, oldValue }); };
  return element;
}
class MutationObserverFixture {
  constructor(callback) { this.callback = callback; this.records = []; this.targets = new Set(); }
  observe(target) { this.targets.add(target); (target.observers ||= new Set()).add(this); }
  enqueue(record) { this.records.push(record); queueMicrotask(() => { if (this.records.length) this.callback(this.takeRecords()); }); }
  takeRecords() { const records = this.records; this.records = []; return records; }
  disconnect() { for (const target of this.targets) target.observers.delete(this); this.targets.clear(); this.records = []; }
}
function profile(changes = {}) {
  return { account: '1728643', name: '真实当前用户', server: 1, scene: 'bank', revision: 7, coins: 731, bankCoins: 19,
    inventory: { caps: [['10022', '雪绒兔']], gems: [] }, outfit: { hat: '10022' }, sourceMarker: 'full-profile', ...changes };
}
async function setup({ standalone = false, noSwal = false, childSwal = false, realSwal = false,
  nested = false, standaloneMall = false, outer = false, scene = 'bank', query = '?entry=normal&cache=v2', unowned = false, initialProfile = null } = {}) {
  const elements = Object.fromEntries(['accountName', 'instruction', 'cash', 'savings', 'tip', 'amount', 'panel', 'in', 'out'].map(id => [id, node()]));
  const calls = [], dialogs = [], messages = [], redirects = [], storage = new Map(), timers = new Map();
  let timerId = 0, hostProfile = initialProfile || profile({ scene }), frame, rootFrame, closes = 0, rootCloses = 0, mall = null, mallWrap = null, mallProfile;
  const origin = 'http://isolated-atm.invalid', atmURL = origin + '/legacy/canvas/mall/atm/index.html' + query;
  const modes = ['in', 'out'].map(k => { elements[k].dataset.k = k; return elements[k]; });
  const doc = { getElementById: id => elements[id], createElement: () => node(), querySelectorAll: selector => selector === '.key.mode' ? modes : [] };
  const root = events({ location: { origin, href: origin + '/legacy/game.html?entry=world' }, BoxScenes: { current: scene } });
  root.parent = root; root.BoxAPI = { getProfile: () => hostProfile };
  const rootElement = node(), game2 = node(); rootElement.isConnected = game2.isConnected = true;
  game2.parentNode = game2.parentElement = rootElement; rootElement.children.push(game2);
  root.document = { documentElement: rootElement, createElement: () => node(), getElementById: id => id === 'game2' ? game2 : null,
    querySelector: selector => selector === '#game2 iframe' ? (unowned ? null : rootFrame) : selector === '.swal-modal' ? root.modal : null };
  root.postMessage = (message, targetOrigin) => {
    messages.push({ message, origin: targetOrigin });
    if (message.type === 'box-world:profile' && message.profile) { hostProfile = message.profile; root.dispatchEvent({ type: 'box:profile', detail: hostProfile }); }
  };
  function embed(child, owner, holder, src) {
    const element = node(); element.isConnected = true; element.contentWindow = child; element.ownerDocument = owner.document;
    element.parentNode = element.parentElement = holder; holder.children.push(element); element.setAttribute('src', src); return element;
  }
  root.methods = { closeFrame() { rootCloses++; if (!mall) closes++; rootFrame.isConnected = false; game2.children = game2.children.filter(row => row !== rootFrame); rootFrame = null; } };
  let parent = root;
  if (nested || standaloneMall) {
    assert.match(mallHTML, /id='atmWrap'[^>]*><iframe id='atmFrame'/, 'fixture uses the actual nested holder markup');
    mallProfile = hostProfile; mall = events({ location: { origin, href: origin + '/legacy/canvas/mall/mall.html?entry=normal' } });
    mall.parent = standaloneMall ? mall : root;
    // An embedded mall reads the host API, not its standalone frame copy.
    if (nested) root.BoxAPI.adopt = value => {
      if (!value?.account || (value.account === hostProfile.account && Number.isInteger(hostProfile.revision) &&
          (!Number.isInteger(value.revision) || value.revision < hostProfile.revision))) return hostProfile;
      hostAdopt(value);
      return hostProfile;
    };
    const mallElement = node(), coinNode = node(); mallElement.isConnected = true; mallWrap = node(); mallWrap.isConnected = true;
    mallWrap.style.display = 'none'; mallWrap.parentNode = mallWrap.parentElement = mallElement; mallElement.children.push(mallWrap);
    const hot = node(); mallElement.children.push(hot); hot.parentNode = hot.parentElement = mallElement;
    mall.document = { documentElement: mallElement, createElement: () => node(),
      getElementById: id => id === 'atmWrap' ? mallWrap : id === 'atmFrame' ? frame : null,
      querySelector: selector => selector === '#atmWrap' ? mallWrap : selector === '#atmFrame' ? frame : selector === '#atmHot' ? hot : selector === '.swal-modal' ? mall.modal : null,
      querySelectorAll: selector => selector === '#coin,.coin' ? [coinNode] : [] };
    mall.BoxAPI = { getProfile: () => mallProfile, adopt(value) { mallProfile = value; if (standaloneMall) hostProfile = value; mall.dispatchEvent({ type: 'box:profile', detail: value }); },
      requireSession: async () => mallProfile, request: async path => { assert.equal(path, '/api/catalog'); return { items: [] }; }, refresh: async () => mallProfile };
    mall.postMessage = (message, targetOrigin) => { messages.push({ message, origin: targetOrigin }); };
    vm.runInNewContext(read('canvas/mall/local-mall-store.js'), { window: mall, location: mall.location, document: mall.document, Promise }, { filename: 'local-mall-store.js' });
    const $ = selector => { const target = mall.document.querySelector(selector); return {
      hide() { target.style.display = 'none'; }, show() { target.style.display = 'block'; },
      attr(key, value) { target.setAttribute(key, value); }, click(fn) { target.addEventListener('click', fn); }
    }; };
    const callerContext = { window: mall, $, coin: mallProfile.coins, mallStorage: mall.mallStorage, heziCoin: mall.heziCoin, parseInt };
    // The actual unmodified caller fragment owns both open and close handlers.
    frame = embed(null, mall, mallWrap, ''); vm.runInNewContext(mallCaller, callerContext, { filename: 'mall.js:ATM-caller' });
    const actualClose = mall.methods.closeFrame; mall.methods.closeFrame = () => { closes++; actualClose(); };
    hot.dispatchEvent({ type: 'click' }); if (query) frame.setAttribute('src', 'atm/index.html' + query);
    mall.openActualATM = () => hot.dispatchEvent({ type: 'click' });
    if (!standaloneMall) { rootFrame = embed(mall, root, game2, origin + '/legacy/canvas/mall/mall.html?entry=normal'); mall.frameElement = rootFrame; }
    parent = mall;
  }
  const context = events({ document: doc, location: { origin, href: atmURL }, parent,
    top: { location: { replace: value => redirects.push(value) } },
    CustomEvent: class { constructor(type, options = {}) { this.type = type; this.detail = options.detail; } },
    AbortController, Promise, URL, MutationObserver: MutationObserverFixture,
    localStorage: { setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    setTimeout: fn => { const id = ++timerId; timers.set(id, fn); return id; }, clearTimeout: id => timers.delete(id),
    fetch: (url, options) => new Promise((resolve, reject) => {
      const request = { url, options, body: options.body === undefined ? undefined : JSON.parse(options.body), done: false,
        resolve(data, status = 200) { assert.equal(this.done, false); this.done = true; resolve({ ok: status >= 200 && status < 300, status, json: async () => data }); },
        reject(error) { assert.equal(this.done, false); this.done = true; reject(error); } };
      calls.push(request);
    }) });
  context.window = context;
  if (standalone) { context.parent = context; context.document.querySelector = selector => selector === '.swal-modal' ? context.modal : null; }
  else if (mall) { frame.contentWindow = context; context.frameElement = frame; }
  else { rootFrame = frame = embed(context, root, game2, atmURL); context.frameElement = frame; }
  let outerWindow = null, outerFrame = null;
  if (outer) {
    outerWindow = events({ location: { origin, href: origin + '/legacy/index.html' } }); outerWindow.parent = outerWindow;
    const outerElement = node(); outerElement.isConnected = true;
    outerWindow.document = { documentElement: outerElement };
    outerFrame = embed(root, outerWindow, outerElement, root.location.href); root.parent = outerWindow; root.frameElement = outerFrame;
  }
  function installSwal(target) {
    function swal(options) {
      if (target.modal) for (const child of target.modal.children) child.isConnected = false;
      const modal = node(); modal.isConnected = true;
      if (options.content) { options.content.isConnected = true; modal.children.push(options.content); }
      target.modal = modal;
      return new Promise((resolve, reject) => dialogs.push({ options, target, modal, resolve, reject }));
    }
    swal.close = () => { if (target.modal) { for (const child of target.modal.children) child.isConnected = false; target.modal = null; } };
    target.swal = swal;
  }
  let modalHost = null;
  const authHost = standaloneMall ? mall : root;
  if (realSwal) {
    modalHost = actualModalHost(); const actual = modalHost.context.swal, realDocument = modalHost.context.document;
    authHost.Object = vm.runInContext('Object', modalHost.context);
    const originalDocument = authHost.document, originalQuery = originalDocument.querySelector;
    originalDocument.createElement = tag => realDocument.createElement(tag);
    originalDocument.querySelector = selector => selector === '#game2 iframe' || selector === '#atmWrap' || selector === '#atmFrame' || selector === '#atmHot' ? originalQuery(selector) : realDocument.querySelector(selector);
    authHost.swal = Object.assign(options => { const entry = { options, target: authHost }; dialogs.push(entry);
      try { return actual(options); } catch (error) { entry.error = error; throw error; } }, actual);
  } else if (!noSwal) installSwal(standalone ? context : authHost);
  if (childSwal && !standalone) { doc.querySelector = selector => selector === '.swal-modal' ? context.modal : null; installSwal(context); }
  vm.createContext(context);
  if (frame) frame.contentWindow = vm.runInContext('window', context);
  vm.runInContext(apiSource, context, { filename: 'local-api.js' });
  assert.equal(context.BoxAPI.getProfile(), null, 'normal ATM page initially has no child API profile');
  vm.runInContext(atmSource, context, { filename: 'atm.js' });
  await flush();
  const pending = url => calls.find(row => row.url === url && !row.done);
  function press(key) { elements.panel.dispatchEvent({ type: 'click', target: { dataset: { k: key }, closest: () => ({ dataset: { k: key } }) } }); }
  function hostAdopt(changes) { hostProfile = changes; if (standaloneMall) mallProfile = changes; authHost.dispatchEvent({ type: 'box:profile', detail: changes }); }
  async function boot() { pending('/api/session').resolve({ profile: hostProfile }); await flush(); }
  async function startDeposit(amount = '641') {
    for (const key of amount) press(key); press('ok'); await flush();
    assert.ok(pending('/api/session')); pending('/api/session').resolve({ profile: hostProfile }); await flush();
    assert.ok(pending('/api/bank')); return pending('/api/bank');
  }
  const saved = changes => profile({ ...hostProfile, revision: hostProfile.revision + 1, coins: 90, bankCoins: 660, ...changes });
  return { context, parent, authHost, root, mall, mallWrap, game2, elements, calls, dialogs, messages, redirects, storage, modalHost, pending, press, boot, startDeposit, saved, hostAdopt,
    get hostProfile() { return hostProfile; }, get closes() { return closes; },
    get rootCloses() { return rootCloses; }, get frame() { return frame; }, get rootFrame() { return rootFrame; },
    replaceFrame() { const old = frame; old.isConnected = false; frame = embed({}, parent, mallWrap || game2, atmURL); if (!mall) rootFrame = frame; return old; },
    replaceAncestor() { assert.ok(mall && rootFrame); rootFrame.isConnected = false; rootFrame = embed({}, root, game2, origin + '/legacy/canvas/mall/mall.html?entry=new'); },
    hideAncestor() { game2.style.display = 'none'; },
    ancestorABA() { const original = rootFrame; game2.removeChild(original); game2.appendChild(original); },
    outerLeave() { assert.ok(outerFrame); outerFrame.isConnected = false; },
    expireRequests() { for (const callback of [...timers.values()]) callback(); },
    emit(name, target = authHost) { target.dispatchEvent({ type: name }); },
    get posts() { return calls.filter(row => row.url === '/api/bank'); } };
}

test('normal initially-unbound page query, real deposit profile, one knowing action and current parent close', async () => {
  const e = await setup(); assert.equal(e.dialogs.length, 0); assert.equal(e.calls.length, 1);
  await e.boot(); assert.equal(e.elements.cash.textContent, 731); assert.equal(e.elements.savings.textContent, 19);
  const post = await e.startDeposit(); assert.deepEqual(post.body, { action: 'deposit', amount: 641 });
  assert.equal(e.dialogs.length, 0); assert.equal(e.closes, 0);
  const actual = e.saved({ extraAuthoritativeField: { retained: true } }); post.resolve({ profile: actual }); await flush();
  assert.equal(e.dialogs.length, 1); assert.equal(e.elements.cash.textContent, 90); assert.equal(e.elements.savings.textContent, 660);
  assert.equal(e.hostProfile, actual, 'adopt the complete returned profile rather than manufacturing a receipt');
  assert.equal(e.context.BoxAPI.getProfile(), actual); assert.equal(e.hostProfile.extraAuthoritativeField.retained, true);
  const dialog = e.dialogs[0]; assert.equal(dialog.options.content.textContent, '恭喜你，存款成功');
  assert.deepEqual(Object.keys(dialog.options.buttons), ['confirm']); assert.equal(dialog.options.buttons.confirm.text, '知道了');
  assert.equal(dialog.options.closeOnClickOutside, false); assert.equal(dialog.options.closeOnEsc, false);
  for (const key of ['clr', '1', 'in', 'out', 'ok', 'max']) e.press(key);
  await flush(); assert.equal(e.posts.length, 1); assert.equal(e.closes, 0);
  dialog.resolve(dialog.options.buttons.confirm.value); await flush(); assert.equal(e.closes, 1);
  dialog.resolve(dialog.options.buttons.confirm.value); e.context.quit(); await flush(); assert.equal(e.closes, 1);
});

test('query, rejected deposit, withdrawal and no-swal fallback retain inline behavior', async () => {
  const rejected = await setup(); await rejected.boot(); const fail = await rejected.startDeposit();
  fail.resolve({ code: 'insufficient_funds' }, 409); await flush(); assert.equal(rejected.dialogs.length, 0); assert.equal(rejected.closes, 0);
  assert.match(rejected.elements.tip.textContent, /没有完成/); assert.equal(rejected.hostProfile.coins, 731);
  const withdraw = await setup(); await withdraw.boot(); withdraw.press('out'); withdraw.press('1'); withdraw.press('ok'); await flush();
  withdraw.pending('/api/session').resolve({ profile: withdraw.hostProfile }); await flush();
  const post = withdraw.pending('/api/bank'); assert.equal(post.body.action, 'withdraw'); post.resolve({ profile: withdraw.saved({ coins: 732, bankCoins: 18 }) });
  await flush(); assert.equal(withdraw.dialogs.length, 0); assert.equal(withdraw.closes, 0); assert.match(withdraw.elements.tip.textContent, /取出 1 成功/);
  const fallback = await setup({ noSwal: true }); await fallback.boot(); (await fallback.startDeposit()).resolve({ profile: fallback.saved() });
  await flush(); assert.equal(fallback.dialogs.length, 0); assert.equal(fallback.closes, 0); assert.match(fallback.elements.tip.textContent, /存入 641 成功/);
  fallback.press('1'); assert.equal(fallback.elements.amount.textContent, '1', 'inline fallback must not leave the page locked');
});

test('standalone initial query without a cached profile works and an existing child swal may supply the acknowledgement', async () => {
  const standalone = await setup({ standalone: true, noSwal: true }); await standalone.boot();
  assert.equal(standalone.elements.cash.textContent, 731); assert.equal(standalone.context.BoxAPI.getProfile().account, '1728643');
  const child = await setup({ noSwal: true, childSwal: true }); await child.boot(); (await child.startDeposit()).resolve({ profile: child.saved() });
  await flush(); assert.equal(child.dialogs.length, 1); assert.equal(child.dialogs[0].target.document, child.context.document);
  assert.notEqual(child.dialogs[0].target.document, child.parent.document);
  child.dialogs[0].resolve('atm-deposit-known'); await flush(); assert.equal(child.closes, 1);
});

test('current initial session 401 retains existing login handling while a departed session 401 cannot redirect', async () => {
  const e = await setup(); e.pending('/api/session').resolve({ message: '登录已过期' }, 401); await flush();
  assert.deepEqual(e.redirects, ['/legacy/login.html']); assert.equal(e.dialogs.length, 0);
  const departed = await setup(); departed.context.quit(); departed.pending('/api/session').resolve({ message: '过期' }, 401); await flush();
  assert.deepEqual(departed.redirects, []); assert.equal(departed.closes, 1); assert.equal(departed.posts.length, 0);
});

test('invalid, foreign, stale and unchanged write profiles never announce or adopt a deposit success', async () => {
  const patches = [{ account: 'other' }, { server: 2 }, { scene: 'home' }, { revision: undefined }, { revision: 7 },
    { revision: 1.5 }, { inventory: undefined }, { outfit: null }, { name: undefined },
    { coins: -1 }, { bankCoins: '660' }, { bankCoins: Number.MAX_SAFE_INTEGER + 1 }];
  for (const patch of patches) {
    const e = await setup(); await e.boot(); const post = await e.startDeposit(), before = JSON.stringify(e.context.BoxAPI.getProfile());
    post.resolve({ profile: e.saved(patch) }); await flush();
    assert.equal(e.dialogs.length, 0, JSON.stringify(patch)); assert.equal(e.closes, 0); assert.equal(JSON.stringify(e.context.BoxAPI.getProfile()), before);
    assert.match(e.elements.tip.textContent, /结果尚未确认/, 'an unconfirmed response must not claim the server did not commit or invite a blind retry');
    const requests = e.calls.length; e.press('ok'); e.press('clr'); e.press('1'); e.press('out'); await flush();
    assert.equal(e.calls.length, requests, 'an unconfirmed write profile locks further writes until this ATM is closed');
  }
  const newer = await setup(); await newer.boot(); const post = await newer.startDeposit();
  newer.hostAdopt(newer.saved({ revision: 20 })); post.resolve({ profile: newer.saved({ revision: 8 }) }); await flush(); assert.equal(newer.dialogs.length, 0);
});

test('late preflight or POST after quit, pagehide, replacement, logout, account or scene ABA has no success/close/adoption', async () => {
  const exits = {
    quit: e => e.context.quit(), pagehide: e => e.emit('pagehide', e.context), parentPagehide: e => e.emit('pagehide'), replace: e => e.replaceFrame(),
    logout: e => e.emit('box:logout'),
    account: e => { const original = e.hostProfile; e.hostAdopt({ ...original, account: 'other' }); e.hostAdopt(original); },
    scene: e => { e.parent.BoxScenes.current = 'home'; e.emit('box:scenechanged'); e.parent.BoxScenes.current = 'bank'; },
    server: e => { const original = e.hostProfile; e.hostAdopt({ ...original, server: 2 }); e.hostAdopt(original); }
  };
  for (const [name, exit] of Object.entries(exits)) for (const phase of ['session', 'post']) {
    const e = await setup(); await e.boot(); let pending;
    if (phase === 'post') pending = await e.startDeposit();
    else { e.press('1'); e.press('ok'); await flush(); pending = e.pending('/api/session'); }
    const before = JSON.stringify(e.context.BoxAPI.getProfile()); exit(e); const closes = e.closes, messages = e.messages.length;
    pending.resolve({ profile: e.saved() }); await flush();
    assert.equal(e.dialogs.length, 0, name + '/' + phase); assert.equal(e.closes, closes, name + '/' + phase);
    assert.equal(e.messages.length, messages, name + '/' + phase); assert.equal(JSON.stringify(e.context.BoxAPI.getProfile()), before, name + '/' + phase);
    if (phase === 'session') assert.equal(e.posts.length, 0, name);
  }
});

test('stale acknowledgement cannot close a replacement iframe or a new parent modal', async () => {
  const e = await setup(); await e.boot(); (await e.startDeposit()).resolve({ profile: e.saved() }); await flush();
  const old = e.dialogs[0]; e.replaceFrame(); old.resolve('atm-deposit-known'); await flush(); assert.equal(e.closes, 0);
  const other = await setup(); await other.boot(); (await other.startDeposit()).resolve({ profile: other.saved() }); await flush();
  const first = other.dialogs[0], replacement = other.parent.document.createElement('div'); replacement.textContent = 'other task';
  other.parent.swal({ content: replacement }); first.resolve('atm-deposit-known'); await flush();
  assert.equal(other.closes, 0); assert.equal(replacement.isConnected, true); assert.equal(other.parent.modal.contains(replacement), true);
});

test('invalidating a shown success only closes its owned modal and never a later modal', async () => {
  const e = await setup(); await e.boot(); (await e.startDeposit()).resolve({ profile: e.saved() }); await flush();
  const old = e.dialogs[0]; e.emit('box:scenechanged'); assert.equal(old.options.content.isConnected, false);
  old.resolve('atm-deposit-known'); await flush(); assert.equal(e.closes, 0);
  const other = await setup(); await other.boot(); (await other.startDeposit()).resolve({ profile: other.saved() }); await flush();
  const replacement = other.parent.document.createElement('div'); other.parent.swal({ content: replacement });
  other.emit('pagehide', other.context); assert.equal(replacement.isConnected, true); assert.equal(other.closes, 0);
});

test('actual unmodified parent SweetAlert renders one knowing control, ignores Escape/outside and closes only after its real button', async () => {
  const e = await setup({ realSwal: true }); await e.boot(); (await e.startDeposit()).resolve({ profile: e.saved() });
  await flush(); await e.modalHost.advance(0);
  const modal = e.parent.document.querySelector('.swal-modal'); assert.ok(modal, String(e.dialogs[0]?.error || e.elements.tip.textContent));
  const buttons = modal.querySelectorAll('button');
  assert.equal(buttons.length, 1); assert.equal(buttons[0].textContent, '知道了');
  assert.equal(modal.contains(e.dialogs[0].options.content), true); assert.equal(e.parent.swal.getState().isOpen, true);
  e.modalHost.body.fire('keyup', { key: 'Escape' }); e.parent.document.querySelector('.swal-overlay').click();
  assert.equal(e.parent.swal.getState().isOpen, true); assert.equal(e.closes, 0);
  buttons[0].click(); await flush(); assert.equal(e.closes, 1); assert.equal(e.posts.length, 1);
});

test('existing same-origin close-message bridge is used only by the current acknowledged iframe', async () => {
  const e = await setup(); e.parent.methods = undefined; await e.boot();
  (await e.startDeposit()).resolve({ profile: e.saved() }); await flush();
  assert.equal(e.messages.some(row => row.message.type === 'box-world-close-game'), false);
  e.dialogs[0].resolve('atm-deposit-known'); await flush();
  const close = e.messages.filter(row => row.message.type === 'box-world-close-game');
  assert.equal(close.length, 1); assert.equal(close[0].origin, e.context.location.origin); assert.equal(e.posts.length, 1);
});

test('actual mall nested caller initializes, deposits and closes only its inner ATM; query/cache suffixes are accepted', async () => {
  const e = await setup({ nested: true }); assert.equal(e.mallWrap.style.display, 'block'); assert.match(e.frame.src, /atm\/index\.html\?entry=normal&cache=v2$/);
  await e.boot(); assert.equal(e.elements.cash.textContent, 731); assert.equal(e.context.BoxAPI.getProfile().account, e.authHost.BoxAPI.getProfile().account);
  (await e.startDeposit()).resolve({ profile: e.saved() }); await flush();
  assert.equal(e.dialogs.length, 1); assert.equal(e.dialogs[0].target, e.authHost); assert.notEqual(e.dialogs[0].target, e.mall);
  assert.equal(e.mall.BoxMallStore.read().coins, 90, 'actual mall compatibility store receives the entire confirmed profile');
  assert.equal(e.mall.BoxMallStore.read(), e.root.BoxAPI.getProfile());
  assert.equal(e.hostProfile.bankCoins, 660);
  assert.equal(String(e.mall.document.querySelectorAll('#coin,.coin')[0].textContent), '90');
  e.dialogs[0].resolve('atm-deposit-known'); await flush();
  assert.equal(e.closes, 1); assert.equal(e.rootCloses, 0); assert.equal(e.mallWrap.style.display, 'none'); assert.equal(e.frame.getAttribute('src'), '');
  assert.equal(e.rootFrame.isConnected, true); assert.equal(e.game2.contains(e.rootFrame), true, 'the outer mall remains open');
});

test('standalone mall inner ATM and direct home ATM preserve normal withdraw and existing quit bridges', async () => {
  for (const options of [{ nested: true }, { standaloneMall: true }, { scene: 'home' }]) {
    const e = await setup(options); await e.boot(); e.press('out'); e.press('1'); e.press('ok'); await flush();
    e.pending('/api/session').resolve({ profile: e.hostProfile }); await flush();
    e.pending('/api/bank').resolve({ profile: e.saved({ coins: 732, bankCoins: 18 }) }); await flush();
    assert.equal(e.dialogs.length, 0); assert.match(e.elements.tip.textContent, /取出 1 成功/);
    e.context.quit(); assert.equal(e.closes, 1); if (e.mall) { assert.equal(e.mallWrap.style.display, 'none'); assert.equal(e.rootCloses, 0); }
  }
  const standaloneMall = await setup({ standaloneMall: true }); await standaloneMall.boot();
  (await standaloneMall.startDeposit()).resolve({ profile: standaloneMall.saved() }); await flush();
  assert.equal(standaloneMall.dialogs[0].target, standaloneMall.mall); standaloneMall.dialogs[0].resolve('atm-deposit-known'); await flush(); assert.equal(standaloneMall.closes, 1);
});

test('nested close/reopen ABA, inner/ancestor replacement, ancestor removal or hidden wrapper reject late session and POST', async () => {
  const exits = {
    inner: e => e.replaceFrame(), ancestor: e => e.replaceAncestor(), ancestorQuit: e => e.root.methods.closeFrame(),
    wrapper: e => { e.mallWrap.style.display = 'none'; },
    closeReopen: e => { e.mall.methods.closeFrame(); e.mall.openActualATM(); },
    ancestorRemoveRestore: e => e.ancestorABA(),
    ancestorHideRestore: e => { e.game2.style.display = 'none'; e.game2.style.display = 'block'; },
    mallAccountABA: e => { const original = e.mall.BoxAPI.getProfile(); e.mall.BoxAPI.adopt({ ...original, account: 'other' }); e.mall.BoxAPI.adopt(original); }
  };
  for (const [name, exit] of Object.entries(exits)) for (const phase of ['session', 'post']) {
    const e = await setup({ nested: true, query: '' }); await e.boot(); let pending;
    if (phase === 'post') pending = await e.startDeposit(); else { e.press('1'); e.press('ok'); await flush(); pending = e.pending('/api/session'); }
    const before = JSON.stringify(e.context.BoxAPI.getProfile()); exit(e); const closes = e.closes, rootCloses = e.rootCloses, messages = e.messages.length;
    pending.resolve({ profile: e.saved() }); await flush();
    assert.equal(e.dialogs.length, 0, name + '/' + phase); assert.equal(e.closes, closes, name + '/' + phase); assert.equal(e.rootCloses, rootCloses);
    assert.equal(e.messages.length, messages, name + '/' + phase); assert.equal(JSON.stringify(e.context.BoxAPI.getProfile()), before, name + '/' + phase);
    if (phase === 'session') assert.equal(e.posts.length, 0);
  }
});

test('nested pending knowing action cannot close a new inner/outer frame or a closed-and-restored ancestor', async () => {
  for (const mutate of [e => e.replaceFrame(), e => e.replaceAncestor(), e => e.ancestorABA(),
    e => { e.mall.methods.closeFrame(); e.mall.openActualATM(); }]) {
    const e = await setup({ nested: true, query: '' }); await e.boot(); (await e.startDeposit()).resolve({ profile: e.saved() }); await flush();
    const old = e.dialogs[0]; mutate(e); const closes = e.closes, rootCloses = e.rootCloses;
    old.resolve('atm-deposit-known'); await flush(); assert.equal(e.closes, closes); assert.equal(e.rootCloses, rootCloses);
  }
});

test('live same-origin outer frame chain is retained while a detached ancestor and an unknown holder are rejected', async () => {
  const e = await setup({ nested: true, outer: true }); await e.boot();
  (await e.startDeposit()).resolve({ profile: e.saved() }); await flush(); assert.equal(e.dialogs.length, 1);
  e.dialogs[0].resolve('atm-deposit-known'); await flush(); assert.equal(e.closes, 1); assert.equal(e.rootCloses, 0);
  const old = await setup({ nested: true, outer: true }); await old.boot(); const post = await old.startDeposit(); old.outerLeave(); post.resolve({ profile: old.saved() }); await flush();
  assert.equal(old.dialogs.length, 0); assert.equal(old.closes, 0);
  const unknown = await setup({ unowned: true }); assert.equal(unknown.calls.length, 0); unknown.context.quit(); assert.equal(unknown.closes, 0);
});

test('actual nested parent SweetAlert has no title and only its owned knowing button receives orange/white pointer hover', async () => {
  const e = await setup({ nested: true, realSwal: true }); await e.boot();
  (await e.startDeposit()).resolve({ profile: e.saved() }); await flush(); await e.modalHost.advance(0);
  const modal = e.authHost.document.querySelector('.swal-modal'), button = modal.querySelector('.swal-button--confirm');
  assert.equal(modal.querySelectorAll('button').length, 1); assert.equal(modal.querySelector('.swal-title')?.textContent || '', '');
  button.fire('pointerenter'); assert.equal(button.style.backgroundColor, '#f2a21c'); assert.equal(button.style.color, '#fff');
  button.fire('pointerleave'); assert.equal(button.style.backgroundColor, ''); assert.equal(button.style.color, '');
  button.click(); await flush(); assert.equal(e.closes, 1); assert.equal(e.rootCloses, 0); assert.equal(e.rootFrame.isConnected, true);
});

test('uncertain POST network, abort, timeout, 5xx and invalid success responses lock further writes while quit remains usable', async () => {
  const replies = {
    network: (_e, post) => post.reject(new TypeError('connection lost')),
    abort: (_e, post) => post.reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
    timeout: (e, post) => { e.expireRequests(); post.resolve({ profile: e.saved() }); },
    server: (_e, post) => post.resolve({ message: 'server unavailable' }, 503),
    invalidSuccess: (_e, post) => post.resolve({}),
  };
  for (const [name, reply] of Object.entries(replies)) {
    const e = await setup({ nested: true }); await e.boot(); const post = await e.startDeposit();
    const before = JSON.stringify(e.context.BoxAPI.getProfile()); reply(e, post); await flush();
    assert.match(e.elements.tip.textContent, /结果尚未确认/, name); assert.doesNotMatch(e.elements.tip.textContent, /未完成|失败|再试|重试/, name);
    assert.equal(e.dialogs.length, 0); assert.equal(JSON.stringify(e.context.BoxAPI.getProfile()), before, name);
    for (const key of ['ok', 'clr', '1', 'in', 'out', 'max', 'ok']) e.press(key); await flush();
    assert.equal(e.posts.length, 1, name); assert.equal(e.pending('/api/session'), undefined, name);
    e.context.quit(); assert.equal(e.closes, 1, name); assert.equal(e.rootCloses, 0); assert.equal(e.rootFrame.isConnected, true);
  }
});

test('a simulated server commit with a dropped response sends one POST, then a fresh ATM query reads the committed balance', async () => {
  const e = await setup({ nested: true }); await e.boot(); const post = await e.startDeposit();
  // The service commits this authoritative state, but the response never reaches this client.
  const committedServerProfile = e.saved({ sourceMarker: 'committed-before-response-loss' });
  post.reject(new TypeError('response dropped after commit')); await flush();
  e.press('ok'); e.press('clr'); e.press('max'); e.press('in'); await flush();
  assert.equal(e.posts.length, 1); assert.equal(e.hostProfile.coins, 731); assert.match(e.elements.tip.textContent, /结果尚未确认/);
  e.context.quit(); assert.equal(e.closes, 1);
  const fresh = await setup({ nested: true, initialProfile: committedServerProfile }); await fresh.boot();
  assert.equal(fresh.calls.length, 1); assert.equal(fresh.posts.length, 0); assert.equal(fresh.dialogs.length, 0);
  assert.equal(fresh.elements.cash.textContent, 90); assert.equal(fresh.elements.savings.textContent, 660);
  assert.equal(fresh.context.BoxAPI.getProfile().sourceMarker, 'committed-before-response-loss');
});

test('explicit 4xx business rejection and query transport failure do not lock a later valid deposit', async () => {
  for (const phase of ['query', 'write']) {
    const e = await setup();
    if (phase === 'query') { e.pending('/api/session').reject(new TypeError('query offline')); await flush(); }
    else { await e.boot(); (await e.startDeposit()).resolve({ code: 'insufficient_funds' }, 400); await flush(); e.press('clr'); }
    assert.equal(e.dialogs.length, 0); assert.doesNotMatch(e.elements.tip.textContent, /结果尚未确认/);
    const post = await e.startDeposit('1'); assert.equal(e.posts.length, phase === 'write' ? 2 : 1);
    post.resolve({ profile: e.saved() }); await flush(); assert.equal(e.dialogs.length, 1);
    e.dialogs[0].resolve('atm-deposit-known'); await flush(); assert.equal(e.closes, 1);
  }
});

test('第二集：只显示已确认的昵称；642 超过现金时停在 641，退格后可重输', async () => {
  const e = await setup({ initialProfile: profile({ name: '闪亮的星星', coins: 641, bankCoins: 0 }) });
  const { accountName, amount, instruction } = e.elements;
  assert.equal(accountName.textContent, '');
  await e.boot();
  assert.equal(accountName.textContent, '闪亮的星星的帐号');
  assert.equal(instruction.textContent, '请选择你要存入的金额');
  assert.equal(e.elements.in.getAttribute('aria-pressed'), 'true');
  for (const key of ['6', '4', '2', '9']) e.press(key);
  assert.equal(amount.textContent, '641');
  e.press('del'); assert.equal(amount.textContent, '64');
  e.press('1'); assert.equal(amount.textContent, '641');
  e.press('ok'); e.press('ok'); e.press('clr'); await flush();
  assert.equal(amount.textContent, '641');
  assert.equal(e.calls.length, 2);
  e.pending('/api/session').resolve({ profile: e.hostProfile }); await flush();
  assert.deepEqual(e.pending('/api/bank').body, { action: 'deposit', amount: 641 });
  e.pending('/api/bank').resolve({ profile: e.saved({ coins: 0, bankCoins: 641 }) }); await flush();
  assert.equal(e.dialogs.length, 1);
  assert.equal(e.posts.length, 1);
});

test('切换存取方向不会隐式划款，最大金额受来源、单笔和目标余额上限约束', async () => {
  const e = await setup({ nested: true, initialProfile: profile({ coins: 201234, bankCoins: 17 }) });
  await e.boot(); e.press('max'); assert.equal(e.elements.amount.textContent, '100000');
  e.press('in'); e.press('out'); await flush();
  assert.equal(e.calls.length, 1);
  assert.equal(e.elements.amount.textContent, '0');
  assert.equal(e.elements.in.getAttribute('aria-pressed'), 'false');
  assert.equal(e.elements.out.getAttribute('aria-pressed'), 'true');
  assert.equal(e.elements.instruction.textContent, '请选择你要取出的金额');
  e.press('max'); assert.equal(e.elements.amount.textContent, '17');
  e.press('clr'); e.press('1'); e.press('00'); assert.equal(e.elements.amount.textContent, '17');
  e.press('ok'); await flush(); e.pending('/api/session').resolve({ profile: e.hostProfile }); await flush();
  assert.deepEqual(e.pending('/api/bank').body, { action: 'withdraw', amount: 17 });
  e.pending('/api/bank').resolve({ profile: e.saved({ coins: 201251, bankCoins: 0 }) }); await flush();
  e.press('max'); e.press('ok'); assert.equal(e.elements.amount.textContent, '0');
  assert.equal(e.posts.length, 1); assert.equal(e.calls.length, 3);
  const high = await setup({ initialProfile: profile({ bankCoins: 999999993 }) });
  await high.boot(); high.press('max'); assert.equal(high.elements.amount.textContent, '7');
  high.press('out'); high.press('max'); assert.equal(high.elements.amount.textContent, '100000');
});

test('键盘走同一确认流程，组合输入、长按回车和原生按钮不重复提交', async () => {
  const e = await setup({ initialProfile: profile({ name: '<b>小明</b>' }) });
  await e.boot();
  assert.equal(e.elements.accountName.textContent, '<b>小明</b>的帐号');
  const type = (key, props = {}) => {
    let handled = false;
    e.context.dispatchEvent({ type: 'keydown', key, preventDefault() { handled = true; }, ...props });
    return handled;
  };
  assert.equal(type('3', { isComposing: true }), false);
  assert.equal(type('9', { ctrlKey: true }), false);
  type('1'); type('0'); type('Backspace'); assert.equal(e.elements.amount.textContent, '1');
  type('Delete'); assert.equal(e.elements.amount.textContent, '0');
  type('7'); type('Enter', { repeat: true });
  assert.equal(type('Enter', { target: { tagName: 'BUTTON' } }), false);
  assert.equal(e.calls.length, 1);
  type('Enter'); type('Enter'); await flush();
  assert.equal(e.calls.length, 2);
  e.pending('/api/session').resolve({ profile: e.hostProfile }); await flush();
  assert.deepEqual(e.pending('/api/bank').body, { action: 'deposit', amount: 7 });
  e.pending('/api/bank').resolve({ profile: e.saved({ coins: 724, bankCoins: 26 }) }); await flush();
  type('Escape'); assert.equal(e.closes, 0);
  e.dialogs[0].resolve('atm-deposit-known'); await flush(); type('1'); type('Enter');
  assert.equal(e.posts.length, 1); assert.equal(e.closes, 1);
});
