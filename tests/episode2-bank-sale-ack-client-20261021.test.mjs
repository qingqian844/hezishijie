import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { miningCatalog } from '../server/mining-catalog.mjs';

const legacy = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/legacy');
const read = name => fs.readFileSync(path.join(legacy, name), 'utf8');
const loaderSource = read('local-scene-loading.js'), fixture = fs.readFileSync(new URL('./scene-loading.test.mjs', import.meta.url), 'utf8');
const tick = () => new Promise(setImmediate);
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
const harness = vm.runInNewContext(fixture.slice(fixture.indexOf('function harness('), fixture.indexOf('\ntest(')) + '\nharness;', { vm, loaderSource, tick, deferred });
const reminderFixture = fs.readFileSync(new URL('./episode2-dream-mining-reminder-client-20261021.test.mjs', import.meta.url), 'utf8');
const modalDOM = vm.runInNewContext(reminderFixture.slice(reminderFixture.indexOf('function modalDOM('), reminderFixture.indexOf('\nasync function setup(')) + '\nmodalDOM;', { vm, read });
const catalog = miningCatalog();

// The actual API, scene, mining module and SweetAlert execute unmodified.
// Only DOM primitives, timers and controlled existing-endpoint responses vary.
async function setup({ stock = { '12038': 5 } } = {}) {
  const h = harness(), ctx = h.context; modalDOM(h);
  const requests = [], dialogs = [], navigation = [], storage = new Map(); let now = 100000, closes = 0;
  ctx.crypto = { randomUUID }; ctx.AbortController = AbortController; ctx.performance = { now: () => now };
  ctx.setInterval = () => 1; ctx.clearInterval = () => {}; ctx.parent = ctx; ctx.location = { origin: 'http://isolated-bank.invalid' };
  ctx.localStorage = { setItem: (key, value) => storage.set(key, value), getItem() { throw Error('no storage authorization'); } };
  ctx.fetch = (url, options) => new Promise((resolve, reject) => {
    const row = { url, options, body: options.body === undefined ? undefined : JSON.parse(options.body), done: false,
      resolve(data, status = 200) { if (this.done) return; this.done = true; resolve({ ok: status >= 200 && status < 300, status, json: async () => structuredClone(data) }); },
      reject(error) { if (this.done) return; this.done = true; reject(error); } };
    requests.push(row); if (url === '/api/mining/catalog') row.resolve(catalog);
  });
  vm.runInContext(read('local-api.js'), ctx, { filename: 'local-api.js' });
  const gems = quantities => Object.entries(quantities).flatMap(([id, count]) => Array.from({ length: count }, () => [id, catalog.minerals.find(row => row.id === id).name]));
  const initial = { account: '1187248', server: 1, scene: 'bank', revision: 1, coins: 3000, bankCoins: 0, outfit: { hat: 'no7' }, inventory: { caps: [['no7']], gems: gems(stock) } };
  ctx.BoxAPI.adopt(initial); ctx.BoxGame.profile = initial; ctx.onSceneChanged = id => navigation.push(id);
  vm.runInContext(read('local-scenes.js'), ctx, { filename: 'local-scenes.js' }); ctx.BoxScenes.load('bank', { immediate: true }); navigation.length = 0;
  const actual = ctx.swal;
  ctx.swal = Object.assign(options => { const controlled = deferred(), promise = actual(options); dialogs.push({ options, controlled }); promise.then(controlled.resolve, controlled.reject); return controlled.promise; }, actual);
  ctx.swal.close = (...args) => { closes++; return actual.close(...args); };
  const proto = Object.getPrototypeOf(h.body); proto.click = function() { if (!this.disabled) this.fire('click'); };
  vm.runInContext(read('local-mining.js'), ctx, { filename: 'local-mining.js' });
  const pending = url => requests.find(row => row.url === url && !row.done);
  const state = quantities => ({ owner: { account: ctx.BoxAPI.getProfile().account }, inventory: catalog.minerals.map(row => ({ itemId: row.id, quantity: quantities[row.id] || 0 })), active: null, dailyMined: 0 });
  const profile = (quantities, changes = {}) => ({ ...ctx.BoxAPI.getProfile(), revision: ctx.BoxAPI.getProfile().revision + 1, inventory: { ...ctx.BoxAPI.getProfile().inventory, gems: gems(quantities) }, ...changes });
  const response = (quantities, current = ctx.BoxAPI.getProfile(), extra = {}) => ({ profile: current, mining: { ...state(quantities), owner: { account: current.account } }, serverTime: now, ...extra });
  const get = selector => ctx.document.querySelector(selector);
  const label = name => ctx.document.querySelectorAll('button').find(row => row.getAttribute('aria-label') === name);
  const choose = (id, count) => { const row = catalog.minerals.find(row => row.id === id), button = ctx.document.querySelectorAll('button').find(node => node.getAttribute('aria-label')?.startsWith('选择' + row.name + '，')); button.click(); const input = get('.mining-quantity-number'); input.value = String(count); input.fire('input'); label('确定矿石数量').click(); };
  const flush = async () => { await tick(); await tick(); };
  async function open(quantities = stock, current = ctx.BoxAPI.getProfile()) { const opening = ctx.BoxMining.openBank(); await flush(); pending('/api/mining').resolve(response(quantities, current)); await opening; await flush(); }
  await open();
  return { ...h, ctx, requests, dialogs, navigation, initial, pending, state, profile, response, get, label, choose, flush, open,
    emit(type, detail) { ctx.dispatchEvent(new ctx.CustomEvent(type, { detail })); },
    enter(id) { return ctx.BoxScenes.load(id, { immediate: true }); },
    get closes() { return closes; }, get current() { return ctx.BoxAPI.getProfile(); },
    sale({ quantities = {}, coins = 4, receiptId = randomUUID(), changes = {}, extra = {} } = {}) { const post = pending('/api/mining/recycle'), saved = profile(quantities, { coins: ctx.BoxAPI.getProfile().coins + coins, ...changes }); post.resolve(response(quantities, saved, { sale: { items: post.body.items, coins, receiptId }, ...extra })); return post; }
  };
}

async function confirmButton(e, coins) {
  await e.flush(); await e.advance(0); assert.equal(e.dialogs.length, 1);
  assert.equal(e.dialogs[0].options.title, undefined); assert.equal(e.dialogs[0].options.text, '成功出售矿石，恭喜你获得' + coins + '盒币。');
  const modal = e.get('.swal-modal'), buttons = modal.querySelectorAll('button'); assert.equal(modal.getAttribute('role'), 'dialog'); assert.equal(buttons.length, 1); assert.equal(buttons[0].textContent, '知道了');
  assert.equal(modal.querySelector('.swal-title')?.textContent || '', '', 'actual SweetAlert has no visible sale heading');
  assert.equal(e.ctx.swal.getState().isOpen, true); buttons[0].fire('pointerenter'); assert.equal(buttons[0].style.backgroundColor, '#f2a21c'); assert.equal(buttons[0].style.color, '#fff'); buttons[0].fire('pointerleave'); assert.equal(buttons[0].style.backgroundColor, ''); assert.equal(buttons[0].style.color, ''); return buttons[0];
}

test('ack retains submitted minerals and receipt total until real knowing action; reopen has an empty draft', async () => {
  const e = await setup(); e.choose('12038', 2); e.label('出售所选矿石').click(); const submitted = structuredClone(e.pending('/api/mining/recycle').body);
  e.sale({ quantities: { '12038': 3 }, coins: 4 }); const knowing = await confirmButton(e, 4);
  assert.equal(e.get('.mining-bank-staged').querySelector('.mining-stone-count').textContent, '2'); assert.equal(e.get('.mining-bank-total').textContent, '4'); assert.equal(e.current.inventory.gems.length, 3);
  assert.equal(e.label('出售所选矿石').disabled, true); assert.equal(e.label('重选矿石').disabled, true); e.label('出售所选矿石').fire('click'); e.label('重选矿石').fire('click');
  assert.equal(e.requests.filter(row => row.url === '/api/mining/recycle').length, 1); assert.deepEqual(e.requests.find(row => row.url === '/api/mining/recycle').body, submitted);
  e.body.fire('keyup', { key: 'Escape' }); e.get('.swal-overlay').click(); assert.equal(e.ctx.swal.getState().isOpen, true);
  knowing.click(); await e.flush(); assert.equal(e.ctx.BoxMining.visible, false); assert.equal(e.ctx.BoxScenes.current, 'bank'); assert.deepEqual(e.navigation, []);
  await e.open({ '12038': 3 }); assert.equal(e.get('.mining-bank-staged').querySelector('.mining-stone-count'), null); assert.equal(e.get('.mining-bank-total').dataset.empty, 'true'); assert.equal(e.label('出售所选矿石').disabled, true);
});

test('receipt coins override a changed client quote, response message and concurrent wallet delta', async () => {
  const e = await setup(); e.choose('12038', 2); assert.equal(e.get('.mining-bank-total').textContent, '4'); e.label('出售所选矿石').click();
  e.sale({ quantities: { '12038': 3 }, coins: 77, changes: { coins: 9999 }, extra: { message: 'wrong client-style 12345' } }); await confirmButton(e, 77);
  assert.equal(e.get('.mining-bank-total').textContent, '77'); assert.equal(e.get('.mining-bank-staged').querySelector('.mining-stone-count').textContent, '2'); assert.equal(e.current.coins, 9999);
});

test('lost response preserves exact submitted nonce/items and first actual replayed receipt still opens success', async () => {
  const e = await setup(); e.choose('12038', 4); e.label('出售所选矿石').click(); const first = e.pending('/api/mining/recycle'), body = structuredClone(first.body); first.reject(Error('isolated lost response after commit')); await e.flush(); assert.equal(e.dialogs.length, 0);
  e.label('出售所选矿石').click(); const retry = e.pending('/api/mining/recycle'); assert.deepEqual(retry.body, body); e.sale({ quantities: { '12038': 1 }, coins: 8, extra: { replayed: true } }); await confirmButton(e, 8);
  assert.equal(e.requests.filter(row => row.url === '/api/mining/recycle').length, 2); assert.equal(e.get('.mining-bank-staged').querySelector('.mining-stone-count').textContent, '4');
});

test('failure, missing receipt and invalid coin values never announce a success', async () => {
  for (const invalid of ['http', 'sale-missing', 'id-missing', -1, 1.25, Number.MAX_SAFE_INTEGER + 1, '4']) {
    const e = await setup(); e.choose('12038', 2); e.label('出售所选矿石').click(); const post = e.pending('/api/mining/recycle');
    if (invalid === 'http') post.resolve({ message: 'isolated failure' }, 409); else if (invalid === 'sale-missing') post.resolve(e.response({ '12038': 5 }, e.current)); else e.sale({ quantities: { '12038': 3 }, coins: typeof invalid === 'string' && invalid !== '4' ? 4 : invalid, receiptId: invalid === 'id-missing' ? '' : randomUUID() });
    await e.flush(); assert.equal(e.dialogs.length, 0, String(invalid)); assert.equal(e.ctx.BoxMining.visible, true); assert.equal(e.ctx.BoxScenes.current, 'bank');
  }
});

test('late successful writes after close/reopen, scene, identity, server, logout or pagehide cannot open success', async () => {
  for (const leave of ['reopen', 'scene', 'account', 'server', 'logout', 'pagehide']) {
    const e = await setup(); e.choose('12038', 2); e.label('出售所选矿石').click(); const old = e.pending('/api/mining/recycle'), saved = e.profile({ '12038': 3 }, { coins: 3004 });
    if (leave === 'reopen') { e.emit('pagehide'); await e.open(); } else if (leave === 'scene') e.enter('coffee2'); else if (leave === 'account' || leave === 'server') e.ctx.BoxAPI.adopt(e.profile({ '12038': 5 }, leave === 'account' ? { account: '1187249' } : { server: 2 })); else e.emit(leave === 'logout' ? 'box:logout' : 'pagehide');
    old.resolve(e.response({ '12038': 3 }, saved, { sale: { items: old.body.items, coins: 4, receiptId: randomUUID() } })); await e.flush(); assert.equal(e.dialogs.length, 0, leave);
  }
});

test('old ack promises cannot close a reopened bank or a different current modal', async () => {
  for (const invalidate of ['close-reopen', 'reopen', 'scene', 'account', 'server', 'logout', 'pagehide']) {
    const e = await setup(); e.choose('12038', 2); e.label('出售所选矿石').click(); e.sale({ quantities: { '12038': 3 } }); await confirmButton(e, 4); const old = e.dialogs[0];
    if (invalidate === 'close-reopen') { await e.ctx.BoxMining.close(); await e.open({ '12038': 3 }); } else if (invalidate === 'reopen') await e.open({ '12038': 3 }); else if (invalidate === 'scene') e.enter('coffee2'); else if (invalidate === 'account' || invalidate === 'server') e.ctx.BoxAPI.adopt(e.profile({ '12038': 3 }, invalidate === 'account' ? { account: '1187249' } : { server: 2 })); else e.emit(invalidate === 'logout' ? 'box:logout' : 'pagehide');
    vm.runInContext("swal({title:'另一个窗口',text:'应保持打开',buttons:'确定'})", e.ctx); await e.advance(0); const closeCount = e.closes; old.controlled.resolve(true); await e.flush();
    assert.equal(e.ctx.swal.getState().isOpen, true, invalidate); assert.equal(e.get('.swal-title').textContent, '另一个窗口'); assert.equal(e.closes, closeCount, 'old completion must not close the other modal'); if (invalidate.endsWith('reopen')) assert.equal(e.ctx.BoxMining.visible, true);
  }
});

test('a foreign modal replacing the acknowledgement is never closed by subsequent mining cleanup', async () => {
  const e = await setup(); e.choose('12038', 2); e.label('出售所选矿石').click(); e.sale({ quantities: { '12038': 3 } }); await confirmButton(e, 4);
  vm.runInContext("swal({title:'新的模态',text:'其它模块所有',buttons:'确定'})", e.ctx); await e.advance(0); const closes = e.closes; e.emit('pagehide');
  assert.equal(e.closes, closes); assert.equal(e.ctx.swal.getState().isOpen, true); assert.equal(e.get('.swal-title').textContent, '新的模态');
});

test('sale hover handlers require the same ack, context and owned modal and never style a stale or foreign button', async () => {
  for (const invalidate of ['foreign', 'scene', 'account', 'server', 'reopen', 'context-only']) {
    const e = await setup(); e.choose('12038', 2); e.label('出售所选矿石').click(); e.sale({ quantities: { '12038': 3 } });
    await e.flush(); await e.advance(0); const old = e.get('.swal-modal').querySelector('.swal-button--confirm');
    if (invalidate === 'scene') e.enter('coffee2');
    else if (invalidate === 'account' || invalidate === 'server') e.ctx.BoxAPI.adopt(e.profile({ '12038': 3 }, invalidate === 'account' ? { account: '1187249' } : { server: 2 }));
    else if (invalidate === 'reopen') await e.open({ '12038': 3 });
    else if (invalidate === 'context-only') e.current.server = 2; // Same live node/ack, without a lifecycle event: exercise the callback's current context check.
    let foreign = null;
    if (invalidate !== 'context-only') {
      vm.runInContext("swal({title:'其它模块',text:'当前模态',buttons:'确定'})", e.ctx); await e.advance(0);
      foreign = e.get('.swal-modal').querySelector('.swal-button--confirm'); foreign.style.backgroundColor = '#abcdef'; foreign.style.color = '#fedcba';
    }
    old.style.backgroundColor = '#123456'; old.style.color = '#654321';
    for (const event of ['pointerenter', 'pointerleave']) {
      old.fire(event); assert.equal(old.style.backgroundColor, '#123456', invalidate + '/' + event); assert.equal(old.style.color, '#654321', invalidate + '/' + event);
      if (foreign) { assert.equal(foreign.style.backgroundColor, '#abcdef'); assert.equal(foreign.style.color, '#fedcba'); }
    }
    assert.equal(e.ctx.swal.getState().isOpen, true); assert.equal(e.requests.filter(row => row.url === '/api/mining/recycle').length, 1);
  }
});
