const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const canvasPath = path.resolve(__dirname, '../public/legacy/canvas/tetris');
const engineSource = fs.readFileSync(path.join(canvasPath, 'engine.js'), 'utf8');
const clientSource = fs.readFileSync(path.join(canvasPath, 'tetris.js'), 'utf8');

function createGame(options = {}) {
  const context = vm.createContext({Math});
  vm.runInContext(engineSource, context, {filename:'tetris/engine.js'});
  const game = new context.BoxTetris.Game({random:() => .1, ...options});
  game.reset(true);
  return game;
}

function square(game, y = 0) {
  game.active = {type:'O', rotation:0, x:4, y};
  game.gravityClock = 0;
  game.lockClock = 0;
}

function countBlocks(game) {
  return game.board.flat().filter(Boolean).length;
}

function prepareClear(game, rows) {
  game.board = Array.from({length:20}, () => Array(10).fill(''));
  for (let y = 20 - rows; y < 20; y++) {
    game.board[y].fill('J');
    game.board[y][4] = '';
  }
  // A vertical I fills the same gap in each of the bottom four rows.
  game.active = {type:'I', rotation:1, x:2, y:0};
  game.gravityClock = 0;
  game.lockClock = 0;
}

test('Tetris repeated soft drops move the piece without scoring, including failed drops at the floor', () => {
  const game = createGame();
  square(game);
  for (let y = 1; y <= 18; y++) {
    assert.equal(game.softDrop(), true);
    assert.equal(game.active.y, y);
    assert.equal(game.score, 0);
    assert.equal(game.lines, 0);
  }
  for (let attempt = 0; attempt < 30; attempt++) {
    assert.equal(game.softDrop(), false);
    assert.equal(game.active.y, 18);
    assert.equal(game.score, 0);
  }
  assert.equal(countBlocks(game), 0, 'soft drop preserves the existing delayed lock');
});

test('Tetris natural gravity and its delayed lock do not award points without a clear', () => {
  const game = createGame();
  square(game);
  for (let y = 1; y <= 5; y++) {
    game.tick(game.interval);
    assert.equal(game.active.y, y);
    assert.equal(game.score, 0);
  }
  square(game, 18);
  const groundedPiece = game.active;
  game.tick(499);
  assert.equal(game.active, groundedPiece);
  assert.equal(countBlocks(game), 0);
  game.tick(1);
  assert.notEqual(game.active, groundedPiece);
  assert.equal(countBlocks(game), 4);
  assert.equal(game.score, 0);
  assert.equal(game.lines, 0);
});

test('Tetris hard drop across the board locks normally without distance points', () => {
  const game = createGame();
  square(game);
  const fallingPiece = game.active;
  assert.equal(game.hardDrop(), true);
  assert.notEqual(game.active, fallingPiece, 'hard drop must still spawn the next piece');
  assert.equal(game.board[18][4], 'O');
  assert.equal(game.board[19][5], 'O');
  assert.equal(countBlocks(game), 4);
  assert.equal(game.score, 0);
  assert.equal(game.lines, 0);
  assert.equal(game.status, 'playing');
});

test('Tetris hard drop at zero distance locks the piece and preserves an existing score', () => {
  const game = createGame();
  square(game, 18);
  game.score = 400;
  const groundedPiece = game.active;
  assert.equal(game.hardDrop(), true);
  assert.notEqual(game.active, groundedPiece);
  assert.equal(countBlocks(game), 4);
  assert.equal(game.score, 400);
  assert.equal(game.lines, 0);
});

for (const level of [1, 3]) {
  for (const [rows, points] of [[1,100], [2,300], [3,500], [4,800]]) {
    test(`Tetris ${rows}-line clear awards ${points} times the current level ${level}`, () => {
      const clears = [];
      const game = createGame({onClear:rows => clears.push(rows)});
      game.lines = (level - 1) * 10;
      game.level = level;
      game.score = 75;
      prepareClear(game, rows);
      assert.equal(game.hardDrop(), true);
      assert.equal(game.score, 75 + points * level);
      assert.equal(game.lines, (level - 1) * 10 + rows);
      assert.equal(game.level, level);
      assert.deepEqual(clears, [rows]);
      assert.equal(game.board.length, 20);
      assert.ok(game.board.every(row => row.some(cell => !cell)), 'cleared rows must be removed');
    });
  }
}

test('Tetris crossing ten cleared lines scores the current clear at the old level and the next at the new level', () => {
  for (const [initialLines, rows, points] of [[9,1,100], [8,4,800]]) {
    const game = createGame();
    game.lines = initialLines;
    prepareClear(game, rows);
    game.hardDrop();
    assert.equal(game.score, points);
    assert.equal(game.lines, initialLines + rows);
    assert.equal(game.level, 2);
    prepareClear(game, 1);
    game.hardDrop();
    assert.equal(game.score, points + 200);
    assert.equal(game.lines, initialLines + rows + 1);
    assert.equal(game.level, 2);
  }
});

class FakeTimers {
  constructor() { this.now = 0; this.serial = 0; this.pending = new Map(); }
  schedule(fn, delay, interval = false) {
    const id = ++this.serial;
    this.pending.set(id, {fn, due:this.now + delay, interval:interval ? delay : 0});
    return id;
  }
  clear(id) { this.pending.delete(id); }
  advance(milliseconds) {
    const target = this.now + milliseconds;
    while (true) {
      let candidate;
      for (const entry of this.pending) {
        if (entry[1].due <= target && (!candidate || entry[1].due < candidate[1].due)) candidate = entry;
      }
      if (!candidate) break;
      const [id, timer] = candidate;
      this.now = timer.due;
      if (timer.interval) timer.due += timer.interval;
      else this.pending.delete(id);
      timer.fn();
    }
    this.now = target;
  }
}

function clientHarness() {
  const timers = new FakeTimers(), elements = new Map(), stored = new Map(), claims = [];
  let document;
  class EventTarget {
    constructor() { this.listeners = new Map(); }
    addEventListener(type, fn) {
      const listeners = this.listeners.get(type) || [];
      listeners.push(fn);
      this.listeners.set(type, listeners);
    }
    emit(type, values = {}) {
      const event = {type, target:this, defaultPrevented:false, preventDefault() { this.defaultPrevented = true; }, ...values};
      for (const fn of this.listeners.get(type) || []) fn(event);
      this['on' + type]?.(event);
      return event;
    }
  }
  const drawing = new Proxy({}, {
    get:(target, property) => target[property] || (() => {}),
    set:(target, property, value) => (target[property] = value, true)
  });
  class Element extends EventTarget {
    constructor(tag = 'div') {
      super();
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.dataset = {};
      this.style = {setProperty() {}};
      this.disabled = false;
      this.textContent = '';
    }
    set textContent(value) { this.text = String(value); }
    get textContent() { return this.text; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    getContext() { return drawing; }
    focus() { document.activeElement = this; }
    matches(selector) { return selector === 'input,textarea' && ['INPUT','TEXTAREA'].includes(this.tagName); }
    setPointerCapture(id) { this.capturedPointer = id; }
    click(detail = 1) { if (!this.disabled) return this.emit('click', {detail}); }
  }
  const el = id => {
    if (!elements.has(id)) elements.set(id, new Element(['board','next'].includes(id) ? 'canvas' : 'div'));
    return elements.get(id);
  };
  const buttons = Object.fromEntries(['rotate','left','down','right','drop'].map(action => {
    const button = new Element('button');
    button.dataset.action = action;
    return [action, button];
  }));
  document = Object.assign(new EventTarget(), {
    hidden:false,
    getElementById:el,
    createElement:tag => new Element(tag),
    querySelectorAll:selector => selector === '[data-action]' ? Object.values(buttons) : []
  });
  const heziCoin = {sync() {}, claimScore:async lines => { claims.push(lines); return {reward:{coins:lines * 2}}; }, msg:error => error.message};
  const window = Object.assign(new EventTarget(), {heziCoin});
  const context = vm.createContext({
    window, document, heziCoin, Math, console,
    localStorage:{getItem:key => stored.get(key) ?? null, setItem:(key, value) => stored.set(key, String(value))},
    location:{origin:'https://test.invalid'}, parent:{postMessage() {}},
    performance:{now:() => timers.now},
    // Input tests advance only input timers; gravity has its own engine test above.
    requestAnimationFrame() {},
    setTimeout:(fn, delay) => timers.schedule(fn, delay),
    clearTimeout:id => timers.clear(id),
    setInterval:(fn, delay) => timers.schedule(fn, delay, true),
    clearInterval:id => timers.clear(id)
  });
  vm.runInContext(engineSource, context, {filename:'tetris/engine.js'});
  vm.runInContext(clientSource, context, {filename:'tetris/tetris.js'});
  el('start').click();
  const game = window.TetrisGame;
  square(game);
  return {game, el, buttons, window, timers, claims};
}

test('Tetris actual ArrowDown key repeats continue descending without increasing the displayed score', () => {
  const h = clientHarness();
  for (let press = 0; press < 13; press++) {
    const event = h.window.emit('keydown', {target:h.el('board'), key:'ArrowDown', repeat:press > 0});
    assert.equal(event.defaultPrevented, true);
    assert.equal(h.game.active.y, press + 1);
    assert.equal(h.game.score, 0);
    assert.equal(h.el('score').textContent, '0');
  }
  for (let press = 0; press < 30; press++) h.window.emit('keydown', {target:h.el('board'), key:'ArrowDown', repeat:true});
  assert.equal(h.game.active.y, 18);
  assert.equal(h.game.score, 0);
  assert.equal(h.el('score').textContent, '0');
  assert.equal(h.el('lines').textContent, '0');
  assert.deepEqual(h.claims, []);
});

test('Tetris actual held down button repeats without points and pointerup stops the timer', () => {
  const h = clientHarness(), button = h.buttons.down;
  assert.equal(button.emit('pointerdown', {pointerId:1}).defaultPrevented, true);
  assert.equal(button.capturedPointer, 1);
  assert.equal(h.game.active.y, 1);
  h.timers.advance(179);
  assert.equal(h.game.active.y, 1);
  h.timers.advance(1);
  assert.equal(h.game.active.y, 1);
  h.timers.advance(90);
  assert.equal(h.game.active.y, 2);
  h.timers.advance(540);
  assert.equal(h.game.active.y, 8);
  assert.equal(h.game.score, 0);
  assert.equal(h.el('score').textContent, '0');
  button.emit('pointerup', {pointerId:1});
  button.click();
  h.timers.advance(1000);
  assert.equal(h.game.active.y, 8, 'release and its generated mouse click must not add another drop');
  assert.equal(h.timers.pending.size, 0);
  assert.equal(h.game.score, 0);
  assert.equal(h.el('score').textContent, '0');
  assert.deepEqual(h.claims, []);
});

test('Tetris releasing down before the hold delay prevents a later repeat', () => {
  const h = clientHarness();
  h.buttons.down.emit('pointerdown', {pointerId:2});
  h.timers.advance(120);
  h.buttons.down.emit('pointerup', {pointerId:2});
  h.timers.advance(1000);
  assert.equal(h.game.active.y, 1);
  assert.equal(h.timers.pending.size, 0);
  assert.equal(h.game.score, 0);
  assert.equal(h.el('score').textContent, '0');
});

for (const stopEvent of ['pointercancel', 'lostpointercapture']) {
  test(`Tetris ${stopEvent} stops an active down-button repeat`, () => {
    const h = clientHarness();
    h.buttons.down.emit('pointerdown', {pointerId:3});
    h.timers.advance(360);
    assert.equal(h.game.active.y, 3, 'the repeat must actually be active before cancellation');
    h.buttons.down.emit(stopEvent, {pointerId:3});
    h.timers.advance(1000);
    assert.equal(h.game.active.y, 3);
    assert.equal(h.timers.pending.size, 0);
    assert.equal(h.game.score, 0);
    assert.equal(h.el('score').textContent, '0');
  });
}
