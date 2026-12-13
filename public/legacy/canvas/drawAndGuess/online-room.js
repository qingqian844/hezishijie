/* Authenticated same-origin dg:* transport. The server owns membership and rounds. */
(function () {
  'use strict';
  function create() {
    var listeners = {}, alive = true, closing = false, ready = false, key = '', epoch = 0, membership = 0;
    var state = null, cursor = 0, seen = 0, answerRound = '', timer = null, reading = false;
    var writing = false, writeSerial = 0, transitioning = false, uncertain = false, queue = [], pending = new Set(), removers = [];
    var bootReading = false, bootAdopting = false, bootIdentity = '';
    var host = window, frame = null, frameDocument = document, frameSource = '';
    try { if (window.parent !== window) { host = window.parent; frame = window.frameElement; frameSource = frame && frame.getAttribute('src'); } } catch (_) {}
    var api = window.BoxAPI;
    function profile() { try { return host.BoxAPI?.getProfile?.() || api?.getProfile?.(); } catch (_) { return null; } }
    function identity() { var p = profile(); return p?.account ? [String(p.account), String(p.server ?? ''), String(host.BoxScenes?.current || host.BoxGame?.currentScene || p.scene || '')].join('|') : ''; }
    function attached() {
      try {
        if (window.document !== frameDocument) return false;
        if (!frame) return host === window;
        if (!frame.isConnected || frame.contentWindow !== window || frame.contentDocument !== frameDocument || frame.getAttribute('src') !== frameSource) return false;
        for (var node = frame; node; node = node.parentElement) if (node.hidden || node.style?.display === 'none') return false;
        return true;
      } catch (_) { return false; }
    }
    function fire(name, data) { if (alive) (listeners[name] || []).slice().forEach(function (fn) { fn(data || {}); }); }
    function cancel() { pending.forEach(function (c) { c.abort(); }); pending.clear(); }
    function valid() {
      if (!alive || closing) return false;
      if (!attached() || (ready && identity() !== key)) { dispose(false, '账号或场景已变化，请重新打开画猜。'); return false; }
      return true;
    }
    function watch(target, name, fn) { if (!target?.addEventListener) return; target.addEventListener(name, fn); removers.push(function () { target.removeEventListener(name, fn); }); }
    function invalidated() { dispose(false, '登录已退出，请重新打开画猜。'); }
    function changed(event) {
      if (!ready && bootReading && !bootAdopting && (event?.type === 'box:profile' || identity() !== bootIdentity)) return dispose(false, '登录信息已变化，请重新打开画猜。');
      valid();
    }
    function error(error) {
      if (!valid()) return;
      if (error.status === 401) return dispose(false, '登录已失效，请重新登录。');
      fire('dg:err', { reason: error.message || '连接房间失败，请稍后重试' });
    }
    async function request(path, options, token, member) {
      var controller = new AbortController(); pending.add(controller);
      try {
        var value = await api.request(path, Object.assign({}, options, { signal: controller.signal, adoptProfile: false }));
        if (controller.signal.aborted || !valid() || token !== epoch || member !== membership) return null;
        return value;
      } finally { pending.delete(controller); }
    }
    function accept(data) {
      if (!data || !valid() || !Number.isSafeInteger(data.cursor) || data.cursor < 0 || data.self?.uid !== String(profile()?.account || '')) throw Error('房间状态尚未确认，请刷新后重试');
      if (data.cursor < cursor) return;
      if (state && data.state && (state.roomId !== data.state.roomId || state.memberId !== data.state.memberId)) return dispose(false, '房间身份已变化，请重新进入。');
      fire('dg:identity', data.self);
      if (data.closed) {
        state = null; cursor = seen = 0; answerRound = ''; queue = []; uncertain = false;
        fire('dg:closed', data.closed); return;
      }
      var next = data.state;
      if (next && (!/^\d{4}$/.test(String(next.room)) || !next.roomId || !next.memberId || !Number.isSafeInteger(next.revision))) throw Error('房间身份尚未确认，请刷新后重试');
      if (next && state && next.revision < state.revision) return;
      var projected = next && Object.assign({}, next), previousSeen = seen, delivered = new Set();
      var latestOver = (data.events || []).reduce(function (id, event) { return event.name === 'dg:over' && Number.isSafeInteger(event.id) && event.id <= data.cursor ? Math.max(id, event.id) : id; }, 0);
      if (projected) {
        if (data.reset) {
          // Client projection metadata only: never stored in HTTP state or sent as an action.
          projected.localHistoryReset = true;
          fire('dg:state', projected);
        } else delete projected.strokes;
      }
      (data.events || []).forEach(function (event) {
        if (!Number.isSafeInteger(event.id) || event.id < 1 || event.id > data.cursor || !/^dg:/.test(event.name)) return;
        if (delivered.has(event.id)) return; delivered.add(event.id);
        var historyChat = data.reset && (event.name === 'dg:chat' || event.name === 'dg:retracted');
        if (event.id <= previousSeen && !historyChat) return;
        seen = Math.max(seen, event.id);
        if (event.name === 'dg:over' && (next?.phase !== 'over' || event.id !== latestOver)) return;
        // Snapshots own the board, lock and current phase. History restores chat,
        // while a new current over may still open its actual result exactly once.
        if (data.reset && !historyChat && event.name !== 'dg:over') return;
        if (event.name === 'dg:answer' || event.name === 'dg:identity' || event.name === 'dg:state') return;
        fire(event.name, event.data);
      });
      cursor = data.cursor; seen = Math.max(seen, cursor);
      if (next) {
        state = next; uncertain = false;
        if (!data.reset) fire('dg:state', projected);
        var round = next.roomId + '|' + next.round;
        if (next.phase === 'drawing' && next.drawer === data.self.uid && next.answer && answerRound !== round) {
          answerRound = round; fire('dg:answer', { answer: next.answer, hint: next.hint });
        }
      } else {
        state = null; uncertain = false; cursor = seen = 0; answerRound = '';
      }
      if (data.now) fire('dg:clock', { now: data.now });
      fire('dg:connection', { online: true });
    }
    async function read() {
      if (!ready || !valid() || reading || transitioning) return;
      var token = epoch, member = membership; reading = true;
      try {
        if (state || uncertain) {
          var path = '/api/drawguess/state?' + (state ? 'room=' + encodeURIComponent(state.room) + '&' : '') + 'since=' + (uncertain ? 0 : cursor);
          var data = await request(path, {}, token, member); if (data) accept(data);
        } else {
          var rooms = await request('/api/drawguess/rooms', {}, token, member); if (rooms) { fire('dg:rooms', rooms); fire('dg:connection', { online: true }); }
        }
      } catch (e) { if (token === epoch && member === membership && valid() && e.name !== 'AbortError') { if (e.status === 401) error(e); else fire('dg:connection', { online: false, reason: e.message }); } }
      finally { reading = false; }
    }
    function schedule() { if (!alive) return; clearTimeout(timer); timer = setTimeout(async function () { if (!valid()) return; await read(); schedule(); }, state || uncertain ? 500 : 2000); }
    function scoped(action, data) {
      var body = { action: action, requestId: window.crypto.randomUUID(), since: cursor };
      if (action === 'create') body.locked = !!data.locked;
      else if (action === 'join') body.room = String(data.room || '');
      else {
        if (!state) return null;
        Object.assign(body, { room: String(state.room), roomId: state.roomId, memberId: state.memberId });
        if (action === 'lock' || action === 'kick') body.revision = state.revision;
        else if (['stroke', 'clear', 'guess'].includes(action)) body.round = state.round;
        if (action === 'lock') body.on = !!data.on;
        if (action === 'kick') body.uid = String(data.uid || '');
        if (action === 'guess') body.text = String(data.text || '');
        if (action === 'stroke') Object.assign(body, { pts: data.pts, color: data.color, size: data.size, erase: !!data.erase });
      }
      return body;
    }
    async function drain() {
      if (writing || !valid() || !queue.length) return;
      writing = true;
      var task = queue.shift(), token = epoch, member = membership, serial = ++writeSerial;
      // The cursor and revision are captured at submission, after prior writes settle.
      var body = task.body || scoped(task.action, task.data);
      if (!body) { writing = false; return drain(); }
      if (task.round !== undefined && body.round !== task.round) { writing = false; return drain(); }
      if (task.action === 'create' || task.action === 'join') transitioning = true;
      try {
        var value = await request('/api/drawguess/action', { method: 'POST', body: body }, token, member);
        if (value) accept(value);
      } catch (e) {
        if (token !== epoch || member !== membership || !valid() || e.name === 'AbortError') return;
        if (!e.status || e.status >= 500) {
          uncertain = true; queue = [];
          fire('dg:err', { reason: '操作结果尚未确认，正在重新读取房间；请勿重复提交。' });
        } else error(e);
      } finally { if (serial === writeSerial) { writing = false; transitioning = false; if (valid()) { schedule(); if (!uncertain) drain(); } } }
    }
    function emit(name, data) {
      if (!ready || !valid()) return; data = data || {};
      if (name === 'dg:list') { void read(); return; }
      var action = { 'dg:create': 'create', 'dg:join': 'join', 'dg:leave': 'leave', 'dg:lock': 'lock', 'dg:kick': 'kick', 'dg:stroke': 'stroke', 'dg:clear': 'clear', 'dg:guess': 'guess' }[name];
      if (!action) return fire('dg:err', { reason: '联网房间由服务器安排回合；AI 陪玩请切换到练习模式。' });
      if (action === 'leave') {
        var leaving = scoped('leave', {}); membership++; writeSerial++; cancel(); queue = []; writing = false;
        state = null; cursor = seen = 0; answerRound = ''; uncertain = false;
        if (!leaving) { void read(); return; }
        transitioning = true; queue.push({ action: 'leave', body: leaving }); void drain(); return;
      }
      if (uncertain) return fire('dg:err', { reason: '上次操作结果尚未确认，请等待房间重新读取。' });
      if (action === 'create' || action === 'join') {
        if (transitioning || writing || queue.length || state) return;
        if (action === 'join' && !/^\d{4}$/.test(String(data.room))) return fire('dg:err', { reason: '请输入四位房号' });
        membership++; cursor = seen = 0; answerRound = ''; cancel();
      }
      if (queue.length >= 64) return fire('dg:err', { reason: '笔迹发送较慢，请稍等连接恢复。' });
      if (action === 'stroke') {
        var points = (Array.isArray(data.pts) ? data.pts : []).filter(function (p) { return Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]); }).map(function (p) { return [Math.max(0, Math.min(478, p[0])), Math.max(0, Math.min(356, p[1]))]; });
        for (var i = 0; i < points.length - 1; i += 127) {
          if (queue.length >= 64) { fire('dg:err', { reason: '笔迹发送较慢，请稍等连接恢复。' }); break; }
          queue.push({ action: action, data: Object.assign({}, data, { pts: points.slice(i, i + 128) }), round: state?.round });
        }
      } else queue.push({ action: action, data: data, round: ['clear', 'guess'].includes(action) ? state?.round : undefined });
      void drain();
    }
    function dispose(leave, reason) {
      if (!alive || closing) return; closing = true;
      var previous = state, sameIdentity = ready && identity().split('|').slice(0, 2).join('|') === key.split('|').slice(0, 2).join('|');
      if (reason) fire('dg:closed', { reason: reason });
      alive = false; epoch++; clearTimeout(timer); cancel(); queue = [];
      removers.forEach(function (fn) { fn(); }); removers = [];
      if (leave && previous && sameIdentity) {
        // Best effort, one POST only. No rejoin/create/draw is retried on failure.
        try { window.fetch('/api/drawguess/action', { method: 'POST', credentials: 'same-origin', cache: 'no-store', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'leave', requestId: window.crypto.randomUUID(), since: cursor, room: String(previous.room), roomId: previous.roomId, memberId: previous.memberId }) }).catch(function () {}); } catch (_) {}
      }
      listeners = {};
    }
    async function boot() {
      try {
        if (!api?.request || !window.crypto?.randomUUID) throw Error('登录连接尚未就绪，请重新打开画猜');
        if (!identity()) {
          bootIdentity = identity(); bootReading = true;
          var session = await request('/api/session', {}, epoch, membership); if (!session || !valid()) return;
          if (!session.profile?.account) throw Error('请先登录后进入画猜');
          if (identity() !== bootIdentity) return dispose(false, '登录信息已变化，请重新打开画猜。');
          bootAdopting = true; try { api.adopt(session.profile); } finally { bootAdopting = false; bootReading = false; }
        }
        if (!valid()) return; key = identity(); if (!key) throw Error('请先登录后进入画猜'); ready = true;
        fire('connect'); await read(); schedule();
      } catch (e) { bootReading = false; error(e); }
    }
    watch(window, 'pagehide', function () { dispose(true); }); watch(window, 'box:profile', changed); watch(window, 'box:logout', invalidated); watch(window, 'storage', changed);
    if (host !== window) { watch(host, 'box:profile', changed); watch(host, 'box:logout', invalidated); watch(host, 'box:scenechanged', function () { dispose(true, '场景已变化，请重新打开画猜。'); }); }
    else watch(window, 'box:scenechanged', function () { dispose(true, '场景已变化，请重新打开画猜。'); });
    var adapter = { on: function (name, fn) { (listeners[name] || (listeners[name] = [])).push(fn); return adapter; }, emit: emit, disconnect: function () { dispose(true); } };
    setTimeout(boot, 0); return adapter;
  }
  window.OnlineDrawRoom = { create: create };
})();
