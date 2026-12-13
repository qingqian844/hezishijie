const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.resolve(__dirname, '../public/legacy/canvas/24point/all.js'), 'utf8');
const roundCode = source.slice(source.indexOf('G.shutdowm = function'), source.indexOf('G.passGame = function'));

function harness(highScore = '99') {
  const values = new Map(), storage = new Map([['highScore', highScore]]);
  const intervals = new Map(), routes = [];
  let nextId = 1;
  function $(selector) { return { text(value) {
    if (arguments.length) { values.set(selector, String(value)); return this; }
    return values.get(selector) || '';
  } }; }
  $.isFunction = value => typeof value === 'function';
  const G = { router: { open: page => routes.push(page) }, refreshCard() {} };
  const context = { G, $, localStorage: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
  }, setInterval(callback, delay) { const id = nextId++; intervals.set(id, { callback, delay }); return id; },
  clearInterval(id) { intervals.delete(id); },
  fetch() { throw Error('A local round must not call any network service'); },
  XMLHttpRequest() { throw Error('A local round must not call any network service'); } };
  vm.runInNewContext(roundCode, context);
  return { G, values, storage, intervals, routes, tick() {
    for (const { callback } of [...intervals.values()]) callback();
  } };
}

test('90-second timeout renders one final result, stops the timer and stores a numeric local record', () => {
  const h = harness(); h.G.beginGame();
  h.values.set('#score', '100'); h.values.set('#level', '5');
  assert.equal([...h.intervals.values()][0].delay, 1000);
  for (let second = 1; second < 90; second++) h.tick();
  assert.equal(h.routes.at(-1), 'index');
  h.tick();
  assert.equal(h.routes.at(-1), 'gameOver');
  assert.equal(h.values.get('#overScore'), '100');
  assert.equal(h.values.get('#overLevel'), '5');
  assert.equal(h.values.get('#shutdowm'), '0');
  assert.equal(h.storage.get('highScore'), '100');
  assert.equal(h.intervals.size, 0);
  assert.equal(h.G.lifeTimer, null);
  for (let i = 0; i < 10; i++) h.tick();
  h.G.gameOver();
  assert.equal(h.routes.filter(page => page === 'gameOver').length, 1);
});

test('restart creates one fresh timer and a lower score preserves the previous best', () => {
  const h = harness('100'); h.G.beginGame(); h.G.gameOver(); h.G.beginGame();
  assert.equal(h.intervals.size, 1);
  assert.equal(h.G.roundEnded, false);
  assert.equal(h.values.get('#score'), '0');
  h.values.set('#score', '9'); h.G.gameOver();
  assert.equal(h.storage.get('highScore'), '100');
  assert.equal(h.intervals.size, 0);
  assert.equal(h.routes.filter(page => page === 'gameOver').length, 2);
});

test('timer is cleared before an end callback, so even an unexpected callback error cannot repeat', () => {
  const h = harness(); h.G.shutdowm(1, () => { throw Error('example rendering error'); });
  assert.throws(() => h.tick(), /example rendering error/);
  assert.equal(h.intervals.size, 0);
  assert.equal(h.G.lifeTimer, null);
});
