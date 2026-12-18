/* Local soccer practice; optional bounded model tactics arrive through the same-origin GameAI bridge. */
(function () {
  'use strict';
  window.io = function () {
    const handlers = {}, coin = { goal: 0, win: 0, lose: 0, draw: 0 };
    const pid = 'local-player';
    let state = null, number = 0, timer = null, resumeTimer = null, countTimer = null, pitch = null;
    let disposed = false, aiTimer = null, aiTask = null, aiGeneration = 0, lastAIAt = -Infinity, tactic = null;
    let aiScope = null, booting = true, bootstrapRemovers = [];
    const bootstrapController = new AbortController();
    const readyButton = document.querySelector('#readyBtn'), readyCaption = readyButton?.querySelector?.('em');
    if (readyButton) readyButton.disabled = true;
    if (readyCaption) readyCaption.textContent = '正在确认球场';
    function profile() {
      try { const p = window.parent !== window && window.parent.BoxAPI?.getProfile?.(); if (p) return p; } catch (_) {}
      try { return window.BoxAPI?.getProfile?.() || JSON.parse(localStorage.getItem('box-world-profile') || 'null'); } catch (_) { return null; }
    }
    const openingProfile = profile(), openingScene = String(openingProfile?.scene || '');
    const openingAccount = String(openingProfile?.account || ''), openingServer = String(openingProfile?.server || '');
    let observedSoccer = openingScene === '7';
    function attached() { try { return !window.frameElement || window.frameElement.isConnected !== false; } catch (_) { return false; } }
    function sameActor(p) { return !!p && !!openingAccount && String(p.account) === openingAccount && String(p.server || '') === openingServer; }
    function bootstrapValid() {
      const p = profile(), scene = String(p?.scene || '');
      if (!attached() || !sameActor(p) || (scene !== openingScene && scene !== '7') || (observedSoccer && scene !== '7')) return false;
      if (scene === '7') observedSoccer = true;
      return true;
    }
    function unwatchBootstrap() { bootstrapRemovers.forEach(remove => remove()); bootstrapRemovers = []; }
    function rejectBootstrap() { if (disposed) return; aiLabel('fallback', '无法确认球场，请重新进入'); fire('sc:closed', {}); dispose(); }
    function watchBootstrap(target, event, fn) { if (!target?.addEventListener) return; target.addEventListener(event, fn); bootstrapRemovers.push(() => target.removeEventListener(event, fn)); }
    function bootstrapChanged() { if (booting && !bootstrapValid()) rejectBootstrap(); }
    async function bootstrap() {
      try {
        // The legacy launcher opens before its WS scene-save has necessarily
        // reached the parent profile. Lock GameAI to the real cookie session,
        // rather than permanently disposing it on that initial canonical adopt.
        const dto = await window.BoxAPI.request('/api/session', { adoptProfile: false, signal: bootstrapController.signal });
        const saved = dto?.profile;
        if (disposed) return;
        if (!bootstrapValid() || !sameActor(saved) || String(saved.scene) !== '7') return rejectBootstrap();
        let canonical = saved;
        try { if (window.parent !== window && window.parent.BoxAPI?.adopt) canonical = window.parent.BoxAPI.adopt(saved); } catch (_) { return rejectBootstrap(); }
        if (!sameActor(canonical) || String(canonical.scene) !== '7' || !bootstrapValid()) return rejectBootstrap();
        window.BoxAPI.adopt(canonical);
        aiScope = window.GameAI?.createScope(() => { fire('sc:closed', {}); dispose(); });
        booting = false; unwatchBootstrap();
        if (readyButton) readyButton.disabled = false;
        if (readyCaption) readyCaption.textContent = '';
        fire('connect', {});
      } catch (_) { rejectBootstrap(); }
    }
    function aiLabel(source, text) {
      const label = document.querySelector('.local-mode');
      if (label) { label.textContent = '足球陪练 · ' + text; if (label.dataset) label.dataset.source = source; }
    }
    function invalidateAI() { aiGeneration++; aiTask = null; tactic = null; aiScope?.cancel(); }
    function stopTimers() {
      clearInterval(timer); clearInterval(aiTimer); clearTimeout(resumeTimer); clearTimeout(countTimer);
      timer = aiTimer = resumeTimer = countTimer = pitch = null; invalidateAI();
    }
    async function requestTactic() {
      if (disposed || !state || state.phase !== 'play' || aiTask || performance.now() - lastAIAt < 12000 || (aiScope && !aiScope.valid())) return;
      const task = { generation: aiGeneration, state }; aiTask = task; lastAIAt = performance.now();
      const norm = (n, bound) => Math.max(0, Math.min(1, n / bound));
      const {ball,owner}=pitch;
      const input = { players: state.players.map(p => ({ id: p.uid, team: p.team === 'A' ? 0 : 1, x: norm(p.x, 900), y: norm(p.y, 540), hasBall: owner === p.uid })),
        ball: { x: norm(ball.x, 900), y: norm(ball.y, 540) }, score: [state.scoreA, state.scoreB].map(n => Math.max(0, Math.min(99, Math.floor(n)))), remaining: Math.max(0, Math.min(180, Math.ceil(state.left))) };
      try {
        const result = aiScope ? await aiScope.decide('soccer', input) : await window.GameAI?.decide('soccer', input);
        if (disposed || aiTask !== task || state !== task.state || task.generation !== aiGeneration || !['play', 'goal'].includes(state.phase)) return;
        if (result?.source === 'model' && ['press', 'defend', 'spread', 'shoot'].includes(result.decision?.tactic)) {
          tactic = result.decision.tactic;
          aiLabel('model', '模型' + ({ press: '逼抢', defend: '防守', spread: '拉开', shoot: '射门' })[tactic]);
        } else { tactic = null; aiLabel('fallback', '本地规则'); }
      } catch (error) {
        if (disposed || aiTask !== task || task.generation !== aiGeneration || error.name === 'AbortError') return;
        tactic = null; aiLabel('fallback', '本地规则');
      } finally { if (aiTask === task) aiTask = null; }
    }
    function fire(name, data) { if (!disposed) (handlers[name] || []).forEach(fn => fn(structuredClone(data))); }
    function snap() { if (state) fire('sc:state', state); }
    function rooms() { fire('sc:roomList', { max: 6, rooms: state ? [{ num: state.num, humans: 1, max: 6, locked: state.locked, phase: state.phase }] : [] }); }
    function player(uid, name, team, ai) { return { uid, name, team, ai, owner: !ai, ready: ai, goals: 0, x: 0, y: 0, vx: 0, vy: 0, theta: team === 'A' ? 0 : Math.PI, waiting: false }; }
    function addBot(side) {
      if (!state || state.players.length >= 6 || state.players.filter(p => p.team === side).length >= 3) return;
      state.players.push(player('bot-' + (++number), ['弹簧','星星','圆圆','小树','泡泡'][number % 5], side, true));
      state.bots = state.players.filter(p => p.ai).length;
    }
    function start() {
      if (!state || state.phase !== 'lobby') return;
      for (const team of ['A', 'B']) while (state.players.filter(p => p.team === team).length < 3) addBot(team);
      state.phase = 'count'; state.scoreA = state.scoreB = 0; state.left = state.matchSec = 180;
      state.players.forEach(p => { p.goals = 0; });
      pitch = window.BoxSoccerPitch(state, { onKick: () => fire('sc:kick', {}) });
      snap(); fire('sc:tick', pitch.packet()); fire('sc:count', { ms: 3000 });
      const match = state;
      countTimer = setTimeout(() => {
        if (disposed || state !== match || state.phase !== 'count') return;
        state.phase = 'play'; snap();
        timer = setInterval(step, 1000 / 30); aiTimer = setInterval(requestTactic, 12000);
        void requestTactic();
      }, 3000);
    }
    function step() {
      if (!state || state.phase !== 'play') return;
      const result = pitch.step(tactic);
      fire('sc:tick', pitch.packet());
      if (result?.goal) {
        snap(); fire('sc:goal', result);
        resumeTimer = setTimeout(() => {
          if (!state || state.phase !== 'goal') return;
          pitch.reset(result.goal === 'A' ? 'B' : 'A');
          state.phase = 'play'; snap(); fire('sc:tick', pitch.packet());
        }, result.ms);
      } else if (result?.over) {
        stopTimers();
        window.heziCoin?.notice?.('本局为本地陪练，得分不兑换账号盒币。');
        document.querySelector('#clock').textContent = '0:00';
        snap(); fire('sc:over', result);
        document.querySelector('#localReturn').hidden = false;
      }
    }
    const socket = {
      on(name, fn) { (handlers[name] ||= []).push(fn); return socket; },
      emit(name, data = {}) {
        if (disposed) return;
        if (name === 'sc:rooms') return rooms();
        if (booting) return;
        if (name === 'sc:create') {
          stopTimers(); aiLabel('none', '等待开球');
          state = { num: String(1000 + Math.floor(Math.random() * 9000)), owner: pid, bots: 0, players: [player(pid, String(data.name || '小盒子').slice(0, 20), 'A', false)], phase: 'lobby', locked: !!data.locked, scoreA: 0, scoreB: 0, left: 180, matchSec: 180 };
          fire('sc:hello', { pid, num: state.num, coin }); snap(); return rooms();
        }
        if (name === 'sc:join') { if (!state || String(data.room) !== state.num) return fire('sc:err', { reason: '这是本地陪练，请按中间圆钮创建自己的球场' }); fire('sc:hello', { pid, num: state.num, coin }); return snap(); }
        if (!state) return;
        const mine = state.players.find(p => p.uid === pid);
        if (name === 'sc:move') return pitch?.move(pid, data.dx, data.dy);
        if (name === 'sc:kick') return pitch?.shoot(pid, data);
        if (state.phase !== 'lobby') return;
        if (name === 'sc:ready') { mine.ready = !!data.v; snap(); if (mine.ready) start(); }
        if (name === 'sc:bots') {
          if (data.n > state.bots) addBot(data.side === 'B' ? 'B' : 'A');
          else { const i = state.players.findLastIndex(p => p.ai && p.team === data.side); if (i >= 0) state.players.splice(i, 1); state.bots = state.players.filter(p => p.ai).length; }
          snap();
        }
        if (name === 'sc:team') { if (state.players.filter(p => p.team === data).length < 3) mine.team = data; else fire('sc:err', { reason: '这边已经坐满了，请先撤掉一个 AI' }); snap(); }
        if (name === 'sc:lock') { state.locked = !!data.on; fire('sc:locked', { ok: true, on: state.locked }); snap(); rooms(); }
      },
      disconnect: dispose
    };
    function blur() { pitch?.move(pid, 0, 0); }
    function dispose() {
      if (disposed) return;
      disposed = true; booting = false; bootstrapController.abort();
      if (readyButton) readyButton.disabled = true;
      unwatchBootstrap(); stopTimers(); aiScope?.dispose(); state = null;
      window.removeEventListener?.('blur', blur); window.removeEventListener?.('pagehide', dispose);
    }
    document.querySelector('#localReturn').onclick = () => { if (disposed || !state) return; stopTimers(); state.phase = 'lobby'; state.players.forEach(p => p.ready = !!p.ai); document.querySelector('#localReturn').hidden = true; aiLabel('none', '等待开球'); snap(); };
    document.querySelector('#localExit').onclick = () => { if (disposed) return; dispose(); parent.postMessage({ type: 'box-world-close-game' }, location.origin); };
    addEventListener('blur', blur); addEventListener('pagehide', dispose);
    watchBootstrap(window, 'box:profile', bootstrapChanged); watchBootstrap(window, 'box:logout', rejectBootstrap);
    try { if (window.parent !== window) { watchBootstrap(window.parent, 'box:profile', bootstrapChanged); watchBootstrap(window.parent, 'box:logout', rejectBootstrap); } } catch (_) {}
    aiLabel('pending', '正在确认球场');
    void bootstrap();
    return socket;
  };
})();
