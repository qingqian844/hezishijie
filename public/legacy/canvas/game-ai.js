/* Same-origin computer decisions. No account, model, prompt or secret is sent by callers. */
(function () {
  'use strict';
  var limits = { guess: { strokes: 64, points: 2048, perStroke: 128 }, paint: { strokes: 32, points: 256, perStroke: 64 } };
  function abortError() { var error = new Error('已取消这次电脑操作'); error.name = 'AbortError'; return error; }
  function identity() {
    var profile;
    try { if (window.parent !== window) profile = window.parent.BoxAPI?.getProfile?.(); } catch (_) {}
    try { profile = profile || window.BoxAPI?.getProfile?.() || JSON.parse(localStorage.getItem('box-world-profile') || 'null'); } catch (_) {}
    return profile && profile.account ? [String(profile.account), String(profile.server || ''), String(profile.scene || '')].join('|') : '';
  }
  function strokes(value, bound) {
    if (!Array.isArray(value) || !value.length || value.length > bound.strokes) throw new Error('INVALID_DECISION');
    var total = 0;
    return value.map(function (stroke) {
      if (!stroke || !/^#[0-9a-f]{6}$/i.test(stroke.color) || !Number.isFinite(stroke.width) || stroke.width < 1 || stroke.width > 24 ||
          !Array.isArray(stroke.points) || !stroke.points.length || stroke.points.length > bound.perStroke) throw new Error('INVALID_DECISION');
      total += stroke.points.length;
      if (total > bound.points) throw new Error('INVALID_DECISION');
      return { color: stroke.color.toUpperCase(), width: stroke.width, points: stroke.points.map(function (point) {
        if (!Array.isArray(point) || point.length !== 2 || !point.every(function (n) { return Number.isFinite(n) && n >= 0 && n <= 1; })) throw new Error('INVALID_DECISION');
        return [point[0], point[1]];
      }) };
    });
  }
  function decision(kind, value) {
    if (!value || typeof value !== 'object') throw new Error('INVALID_DECISION');
    if (kind === 'soccer') {
      if (!['press', 'defend', 'spread', 'shoot'].includes(value.tactic)) throw new Error('INVALID_DECISION');
      return { tactic: value.tactic };
    }
    if (kind === 'draw-paint') return { strokes: strokes(value.strokes, limits.paint) };
    if (kind !== 'draw-guess' || !Array.isArray(value.guesses) || !value.guesses.length || value.guesses.length > 3) throw new Error('INVALID_DECISION');
    return { guesses: value.guesses.map(function (guess) {
      if (typeof guess !== 'string' || !guess.trim() || guess.length > 30 || /[\x00-\x1f\x7f]/.test(guess)) throw new Error('INVALID_DECISION');
      return guess.trim();
    }) };
  }
  async function decide(kind, input, options) {
    options = options || {};
    if (!['soccer', 'draw-guess', 'draw-paint'].includes(kind)) throw new Error('INVALID_KIND');
    var scope = identity(), signal = options.signal, controller = new AbortController(), expired = false;
    if (signal?.aborted) throw abortError();
    function cancel() { controller.abort(); }
    signal?.addEventListener('abort', cancel, { once: true });
    var timeout = setTimeout(function () { expired = true; controller.abort(); }, 30000);
    try {
      var response = await fetch('/api/game-ai/decision', { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: kind, input: input }), signal: controller.signal });
      if (signal?.aborted || identity() !== scope) throw abortError();
      if (expired || !response.ok) return { decision: null, source: 'fallback', reason: 'UNAVAILABLE' };
      var data = await response.json();
      if (signal?.aborted || identity() !== scope) throw abortError();
      if (expired || !data || data.source !== 'model') return { decision: null, source: 'fallback', reason: 'UNAVAILABLE' };
      return { decision: decision(kind, data.decision), source: 'model' };
    } catch (error) {
      if (signal?.aborted || identity() !== scope) throw abortError();
      return { decision: null, source: 'fallback', reason: 'UNAVAILABLE' };
    } finally { clearTimeout(timeout); signal?.removeEventListener('abort', cancel); }
  }
  function createScope(onInvalidated) {
    var key = identity(), generation = 0, closed = false, pending = new Set(), removers = [];
    function cancel() { generation++; pending.forEach(function (controller) { controller.abort(); }); pending.clear(); }
    function dispose() { if (closed) return; closed = true; cancel(); removers.forEach(function (fn) { fn(); }); removers = []; }
    function invalidate() { if (closed) return; dispose(); if (onInvalidated) onInvalidated(); }
    function valid() {
      if (closed) return false;
      if (identity() === key) return true;
      invalidate(); return false;
    }
    function watch(target, name, callback) {
      if (!target?.addEventListener) return;
      target.addEventListener(name, callback); removers.push(function () { target.removeEventListener(name, callback); });
    }
    function changed() { valid(); }
    watch(window, 'box:profile', changed); watch(window, 'storage', changed);
    watch(window, 'box:logout', invalidate);
    watch(window, 'pagehide', dispose);
    try { if (window.parent !== window) { watch(window.parent, 'box:profile', changed); watch(window.parent, 'box:logout', invalidate); } } catch (_) {}
    return {
      valid: valid, cancel: cancel, dispose: dispose,
      decide: async function (kind, input) {
        if (!valid()) throw abortError();
        var epoch = generation, controller = new AbortController(); pending.add(controller);
        try {
          var result = await window.GameAI.decide(kind, input, { signal: controller.signal });
          if (!valid() || epoch !== generation || controller.signal.aborted) throw abortError();
          return result;
        } finally { pending.delete(controller); }
      }
    };
  }
  window.GameAI = { decide: decide, createScope: createScope, validatePaint: function (value) { return strokes(value, limits.paint); }, limits: limits };
})();
