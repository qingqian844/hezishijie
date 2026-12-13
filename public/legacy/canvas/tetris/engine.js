/* Local completion of the source site's unavailable Tetris entry. */
(function (global) {
  'use strict';
  const WIDTH = 10, HEIGHT = 20;
  const SHAPES = {
    I:[[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]],
    J:[[1,0,0],[1,1,1],[0,0,0]], L:[[0,0,1],[1,1,1],[0,0,0]],
    O:[[1,1],[1,1]], S:[[0,1,1],[1,1,0],[0,0,0]],
    T:[[0,1,0],[1,1,1],[0,0,0]], Z:[[1,1,0],[0,1,1],[0,0,0]]
  };
  const TYPES = Object.keys(SHAPES);
  const emptyRow = () => Array(WIDTH).fill('');
  function shape(type, rotation = 0) {
    let cells = SHAPES[type].map(row => row.slice());
    for (let i = 0; i < ((rotation % 4) + 4) % 4; i++) cells = cells[0].map((_, x) => cells.map(row => row[x]).reverse());
    return cells;
  }
  class Game {
    constructor(options = {}) {
      this.random = options.random || Math.random;
      this.onOver = options.onOver || (() => {});
      this.onClear = options.onClear || (() => {});
      this.round = 0; this.reset(false);
    }
    reset(playing = true) {
      this.board = Array.from({length:HEIGHT}, emptyRow);
      this.bag = []; this.next = []; this.active = null;
      this.score = 0; this.lines = 0; this.level = 1;
      this.gravityClock = 0; this.lockClock = 0; this.lockResets = 0;
      this.status = playing ? 'playing' : 'ready'; this.round++;
      this.fillQueue(); if (playing) this.spawn();
    }
    fillQueue() {
      while (this.next.length < 5) {
        if (!this.bag.length) {
          this.bag = TYPES.slice();
          for (let i = this.bag.length - 1; i > 0; i--) {
            const j = Math.floor(this.random() * (i + 1));
            [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
          }
        }
        this.next.push(this.bag.pop());
      }
    }
    valid(piece, dx = 0, dy = 0, rotation = piece.rotation) {
      return shape(piece.type, rotation).every((row, y) => row.every((filled, x) => {
        if (!filled) return true;
        const bx = piece.x + x + dx, by = piece.y + y + dy;
        return bx >= 0 && bx < WIDTH && by < HEIGHT && (by < 0 || !this.board[by][bx]);
      }));
    }
    spawn() {
      const type = this.next.shift(); this.fillQueue();
      this.active = {type, rotation:0, x:Math.floor((WIDTH - SHAPES[type].length) / 2), y:type === 'O' ? 0 : -1};
      this.gravityClock = 0; this.lockClock = 0; this.lockResets = 0;
      if (!this.valid(this.active)) this.finish();
    }
    grounded() { return this.active && !this.valid(this.active, 0, 1); }
    resetLock(wasGrounded) {
      if (wasGrounded && this.lockResets < 15) { this.lockClock = 0; this.lockResets++; }
    }
    move(dx) {
      if (this.status !== 'playing' || !this.valid(this.active, dx, 0)) return false;
      const wasGrounded = this.grounded(); this.active.x += dx; this.resetLock(wasGrounded); return true;
    }
    rotate(direction = 1) {
      if (this.status !== 'playing') return false;
      const rotation = (this.active.rotation + direction + 4) % 4;
      const wasGrounded = this.grounded();
      // Local wall/floor kicks: try the pivot, nearby columns, then one/two rows up.
      const kicks = this.active.type === 'I'
        ? [[0,0],[-1,0],[1,0],[-2,0],[2,0],[0,-1],[0,-2]]
        : [[0,0],[-1,0],[1,0],[0,-1],[-2,0],[2,0],[0,-2]];
      for (const [dx, dy] of kicks) if (this.valid(this.active, dx, dy, rotation)) {
        this.active.x += dx; this.active.y += dy; this.active.rotation = rotation;
        this.resetLock(wasGrounded); return true;
      }
      return false;
    }
    // Drop controls move pieces; only cleared rows award points.
    softDrop() {
      if (this.status !== 'playing' || !this.valid(this.active, 0, 1)) return false;
      this.active.y++; this.gravityClock = 0; return true;
    }
    ghostY() {
      if (!this.active) return 0;
      let y = this.active.y; while (this.valid({...this.active, y}, 0, 1)) y++; return y;
    }
    hardDrop() {
      if (this.status !== 'playing') return false;
      this.active.y = this.ghostY();
      this.lock(); return true;
    }
    lock() {
      if (this.status !== 'playing' || !this.active) return;
      const cells = shape(this.active.type, this.active.rotation);
      let above = false;
      cells.forEach((row, y) => row.forEach((filled, x) => {
        if (!filled) return;
        const by = this.active.y + y;
        if (by < 0) above = true;
        else this.board[by][this.active.x + x] = this.active.type;
      }));
      if (above) { this.finish(); return; }
      const remaining = this.board.filter(row => row.some(cell => !cell));
      const removed = HEIGHT - remaining.length;
      if (removed) {
        this.score += [0,100,300,500,800][removed] * this.level;
        this.lines += removed; this.level = 1 + Math.floor(this.lines / 10);
        this.board = [...Array.from({length:removed}, emptyRow), ...remaining];
        this.onClear(removed);
      }
      this.spawn();
    }
    get interval() { return Math.max(70, 850 * Math.pow(.8, this.level - 1)); }
    tick(milliseconds) {
      if (this.status !== 'playing') return;
      const elapsed = Math.max(0, Number(milliseconds) || 0);
      this.gravityClock += elapsed;
      while (this.gravityClock >= this.interval) {
        this.gravityClock -= this.interval;
        if (this.valid(this.active, 0, 1)) this.active.y++;
        else break;
      }
      if (this.grounded()) {
        this.lockClock += elapsed;
        if (this.lockClock >= 500) this.lock();
      } else this.lockClock = 0;
    }
    pause() { if (this.status === 'playing') this.status = 'paused'; else if (this.status === 'paused') this.status = 'playing'; }
    finish() {
      if (this.status === 'over') return;
      this.status = 'over'; this.onOver({score:this.score, lines:this.lines, level:this.level, round:this.round});
    }
  }
  global.BoxTetris = {Game, shape, TYPES, WIDTH, HEIGHT};
})(typeof window === 'undefined' ? globalThis : window);
