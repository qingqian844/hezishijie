/* Local soccer physics; optional bounded model tactics arrive through the same-origin GameAI bridge. */
(function () {
  'use strict';
  window.io = function () {
    const handlers = {}, coin = { goal: 0, win: 0, lose: 0, draw: 0 };
    const pid = 'local-player', dt = 1 / 30;
    let state = null, number = 0, timer = null, resumeTimer = null, countTimer = null;
    let ball = { x: 450, y: 270, vx: 0, vy: 0 }, owner = null, lastTouch = null, lockUntil = 0;
    let direction = { dx: 0, dy: 0 }, aim = { x: 827, y: 270 }, settled = false;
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
    function stopTimers() { clearInterval(timer); clearInterval(aiTimer); clearTimeout(resumeTimer); clearTimeout(countTimer); timer = aiTimer = resumeTimer = countTimer = null; invalidateAI(); }
    async function requestTactic() {
      if (disposed || !state || state.phase !== 'play' || aiTask || performance.now() - lastAIAt < 12000 || (aiScope && !aiScope.valid())) return;
      const task = { generation: aiGeneration, state }; aiTask = task; lastAIAt = performance.now();
      const norm = (n, bound) => Math.max(0, Math.min(1, n / bound));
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
    function resetPositions(kickoffTeam) {
      for (const team of ['A', 'B']) state.players.filter(p => p.team === team).forEach((p, i) => {
        p.x = team === 'A' ? 265 + i * 55 : 635 - i * 55;
        p.y = [270, 150, 395][i]; p.vx = p.vy = 0;
      });
      ball = { x: 450, y: 270, vx: 0, vy: 0 }; owner = lastTouch = null;
      if (kickoffTeam) { const kicker = state.players.find(p => p.team === kickoffTeam); kicker.x = 450; kicker.y = 270; owner = kicker.uid; lastTouch = kicker; }
      lockUntil = performance.now() + 400; direction = { dx: 0, dy: 0 };
    }
    function tickPacket() {
      fire('sc:tick', { t: performance.now(), left: Math.ceil(state.left), b: [ball.x, ball.y, ball.vx, ball.vy], p: state.players.map(p => [p.uid, p.x, p.y, p.vx, p.vy, p.theta, owner === p.uid]) });
    }
    function start() {
      if (!state || state.phase !== 'lobby') return;
      for (const team of ['A', 'B']) while (state.players.filter(p => p.team === team).length < 3) addBot(team);
      state.phase = 'count'; state.scoreA = state.scoreB = 0; state.left = state.matchSec = 180;
      state.players.forEach(p => { p.goals = 0; }); settled = false; resetPositions(); snap(); tickPacket();
      fire('sc:count', { ms: 3000 });
      const match = state;
      countTimer = setTimeout(() => { if (disposed || state !== match || state.phase !== 'count') return; state.phase = 'play'; snap(); timer = setInterval(step, 1000 / 30); aiTimer = setInterval(requestTactic, 12000); void requestTactic(); }, 3000);
    }
    function kick(p, data) {
      if (!state || state.phase !== 'play' || !p || (owner !== p.uid && Math.hypot(ball.x - p.x, ball.y - p.y) > 31)) return;
      const targetX = Number.isFinite(data.x) ? data.x : aim.x, targetY = Number.isFinite(data.y) ? data.y : aim.y;
      let dx = targetX - p.x, dy = targetY - p.y, mag = Math.hypot(dx, dy) || 1;
      const speed = 370 * Math.max(.42, Math.min(1.15, Number(data.power) || 1));
      owner = null; lastTouch = p; ball.x = p.x + dx / mag * 25; ball.y = p.y + dy / mag * 25;
      ball.vx = dx / mag * speed; ball.vy = dy / mag * speed; p.theta = Math.atan2(dy, dx);
      lockUntil = performance.now() + 300; fire('sc:kick', {});
    }
    function score(team) {
      state['score' + team]++;
      const by = lastTouch, own = !!by && by.team !== team;
      if (by && !own) by.goals++;
      owner = null; state.phase = 'goal'; snap();
      fire('sc:goal', { by: by ? { name: by.name } : null, own, scoreA: state.scoreA, scoreB: state.scoreB, ms: 2500 });
      resumeTimer = setTimeout(() => { if (!state || state.phase !== 'goal') return; resetPositions(team === 'A' ? 'B' : 'A'); state.phase = 'play'; snap(); tickPacket(); }, 2500);
    }
    function finish() {
      if (settled) return; settled = true; stopTimers(); state.phase = 'over';
      const win = state.scoreA === state.scoreB ? null : state.scoreA > state.scoreB ? 'A' : 'B';
      const rows = state.players.map(p => ({ name: p.name, team: p.team, goals: p.goals, gain: p.goals * coin.goal + (!win ? coin.draw : win === p.team ? coin.win : coin.lose) }));
      const mine = state.players.findIndex(p => p.uid === pid);
      if (mine >= 0) window.heziCoin?.notice('本局为本地陪练，得分不兑换账号盒币。');
      document.querySelector('#clock').textContent = '0:00';
      snap(); fire('sc:over', { scoreA: state.scoreA, scoreB: state.scoreB, win, rows });
      document.querySelector('#localReturn').hidden = false;
    }
    function step() {
      if (!state || state.phase !== 'play') return;
      state.left = Math.max(0, state.left - dt); if (!state.left) return finish();
      const possessor = state.players.find(p => p.uid === owner);
      for (const p of state.players) {
        let dx = direction.dx, dy = direction.dy;
        if (p.ai) {
          let target = ball;
          const keeper = state.players.find(q => q.ai && q.team === p.team);
          if (owner === p.uid) target = { x: p.team === 'A' ? 830 : 70, y: 270 };
          else if (p === keeper) target = { x: p.team === 'A' ? 112 : 788, y: Math.max(210, Math.min(330, ball.y)) };
          else if (possessor && possessor.team === p.team) {
            const i = state.players.filter(q => q.team === p.team).indexOf(p);
            target = { x: possessor.x + (p.team === 'A' ? 85 : -85), y: 145 + i * 110 };
          } else {
            const nearest = state.players.filter(q => q.team === p.team).sort((a, b) => Math.hypot(a.x - ball.x, a.y - ball.y) - Math.hypot(b.x - ball.x, b.y - ball.y))[0];
            if (nearest !== p) target = { x: (ball.x + (p.team === 'A' ? 145 : 755)) / 2, y: p.uid.charCodeAt(p.uid.length - 1) % 2 ? 175 : 370 };
          }
          if (owner !== p.uid && p !== keeper) {
            const lane = state.players.filter(q => q.team === p.team).indexOf(p);
            if (tactic === 'defend') target = { x: p.team === 'A' ? 210 : 690, y: 120 + lane * 120 };
            else if (tactic === 'spread') target = { x: p.team === 'A' ? 470 : 430, y: lane % 2 ? 90 : 450 };
            else if (tactic === 'press') target = ball;
          }
          dx = target.x - p.x; dy = target.y - p.y;
          const mag = Math.hypot(dx, dy); if (mag < 8) dx = dy = 0; else { dx /= mag; dy /= mag; }
          if (owner === p.uid && Math.abs(p.x - (p.team === 'A' ? 827 : 73)) < 215 && (tactic === 'shoot' || Math.random() < .045)) {
            kick(p, { x: p.team === 'A' ? 865 : 35, y: 248 + Math.random() * 44, power: 1 });
          }
          else if (owner === p.uid && p === keeper && Math.random() < .08) kick(p, { x: 450, y: 125 + Math.random() * 290, power: .75 });
        }
        const mag = Math.max(1, Math.hypot(dx, dy)), speed = p.ai ? 109 : 145;
        p.vx = dx / mag * speed; p.vy = dy / mag * speed;
        p.x = Math.max(74, Math.min(826, p.x + p.vx * dt)); p.y = Math.max(22, Math.min(518, p.y + p.vy * dt));
        if (Math.hypot(p.vx, p.vy) > 1) p.theta = Math.atan2(p.vy, p.vx);
      }
      if (owner) {
        const p = state.players.find(p => p.uid === owner);
        ball.x = p.x + Math.cos(p.theta) * 20; ball.y = p.y + Math.sin(p.theta) * 20;
        ball.vx = p.vx; ball.vy = p.vy;
        if (performance.now() > lockUntil) {
          const thief = state.players.find(q => q.team !== p.team && Math.hypot(q.x - ball.x, q.y - ball.y) < 23);
          if (thief) { owner = thief.uid; lastTouch = thief; lockUntil = performance.now() + 900; }
        }
      } else {
        ball.x += ball.vx * dt; ball.y += ball.vy * dt; ball.vx *= .988; ball.vy *= .988;
        if (ball.y < 12 || ball.y > 528) { ball.vy *= -.78; ball.y = Math.max(12, Math.min(528, ball.y)); }
        if (ball.x < 73 || ball.x > 827) {
          if (ball.y > 220 && ball.y < 320) return score(ball.x > 827 ? 'A' : 'B');
          ball.vx *= -.8; ball.x = Math.max(73, Math.min(827, ball.x));
        }
        if (performance.now() > lockUntil) {
          const p = state.players.filter(p => Math.hypot(p.x - ball.x, p.y - ball.y) < 25).sort((a, b) => Math.hypot(a.x - ball.x, a.y - ball.y) - Math.hypot(b.x - ball.x, b.y - ball.y))[0];
          if (p) { owner = p.uid; lastTouch = p; lockUntil = performance.now() + 600; }
        }
      }
      tickPacket();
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
        if (name === 'sc:move') { const dx = Number(data.dx), dy = Number(data.dy); direction = { dx: Number.isFinite(dx) ? dx : 0, dy: Number.isFinite(dy) ? dy : 0 }; return; }
        if (name === 'sc:aim') { if (Number.isFinite(data.x) && Number.isFinite(data.y)) aim = data; return; }
        if (name === 'sc:kick') return kick(mine, data);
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
    function blur() { direction = { dx: 0, dy: 0 }; }
    function dispose() { if (disposed) return; disposed = true; booting = false; bootstrapController.abort(); if (readyButton) readyButton.disabled = true; unwatchBootstrap(); stopTimers(); aiScope?.dispose(); state = null; direction = { dx: 0, dy: 0 }; window.removeEventListener?.('blur', blur); window.removeEventListener?.('pagehide', dispose); }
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
