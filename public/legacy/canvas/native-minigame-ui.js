/* Source GUI graphics with current game values; this module never claims rewards. */
(function () {
  'use strict';
  let current = null, serial = 0;
  const lifeSlots = new WeakMap();
  const number = (value, label) => {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new TypeError(label + '必须为本局有效数值');
    return String(value);
  };
  function create(tag, className, text) {
    const el = document.createElement(tag);
    el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function showResult(options = {}) {
    const scoreText = number(options.score, '得分');
    current?.close();
    const previousFocus = document.activeElement, id = ++serial;
    const layer = create('div', 'native-minigame-result'), card = create('section', 'native-minigame-card');
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-modal', 'true');
    layer.setAttribute('aria-label', options.title || '本局成绩');
    const score = create('output', 'native-minigame-score', scoreText);
    score.setAttribute('aria-label', '本次得分');
    const summary = create('p', 'native-minigame-summary', options.summary || '');
    const reward = create('p', 'native-minigame-reward');
    const status = create('p', 'native-minigame-status');
    status.id = 'native-result-status-' + id;
    status.setAttribute('role', 'status');
    layer.setAttribute('aria-describedby', status.id);
    const again = create('button', 'native-minigame-again'), exit = create('button', 'native-minigame-exit');
    again.type = exit.type = 'button';
    again.setAttribute('aria-label', '再玩一次');
    exit.setAttribute('aria-label', '不玩了，返回世界');
    const againLabel = create('span', 'native-minigame-sr', '再玩一次');
    const exitLabel = create('span', 'native-minigame-sr', '不玩了');
    again.append(againLabel); exit.append(exitLabel);
    card.append(score, summary, reward, status, again, exit);
    layer.append(card); document.body.append(layer);
    let closed = false, pending = !!options.pending, exiting = false;
    function live() { return !closed && current === handle; }
    function paintButtons() { again.disabled = pending || exiting; exit.disabled = exiting; }
    function close() {
      if (closed) return false;
      closed = true; layer.remove(); document.removeEventListener('keydown', keydown, true);
      if (current === handle) current = null;
      if (previousFocus?.isConnected) previousFocus.focus?.({preventScroll:true});
      return true;
    }
    const handle = {
      layer, card, score, summary, reward, status, again, exit, close,
      get closed() { return closed; },
      setPending(text = '正在等待服务器结算…') {
        if (!live()) return false;
        pending = true; reward.textContent = ''; status.textContent = String(text); layer.dataset.phase = 'pending'; paintButtons(); return true;
      },
      setReward(coins) {
        if (!live()) return false;
        const value = number(coins, '盒币奖励');
        pending = false; reward.textContent = '本局奖励：' + value + ' 盒币';
        status.textContent = '服务器已保存'; layer.dataset.phase = 'saved'; paintButtons(); return true;
      },
      setError(text) {
        if (!live()) return false;
        pending = false; reward.textContent = ''; status.textContent = String(text || '服务器未确认，本局奖励未保存。');
        layer.dataset.phase = 'error'; paintButtons(); return true;
      }
    };
    async function leave() {
      if (!live() || exiting) return;
      exiting = true; paintButtons();
      try { await options.onExit?.(); if (live()) close(); }
      catch (error) { if (live()) { exiting = false; handle.setError(error?.message || '暂时无法退出，请重试。'); } }
    }
    again.onclick = () => {
      if (!live() || pending || exiting) return;
      close(); options.onAgain?.();
    };
    exit.onclick = leave;
    function keydown(event) {
      if (!live()) return;
      if (event.key === 'Tab') {
        event.preventDefault();
        (document.activeElement === exit && !again.disabled ? again : exit).focus();
      }
      // Keep the game below the result panel from handling movement/pause keys.
      event.stopPropagation();
    }
    current = handle;
    document.addEventListener('keydown', keydown, true);
    if (pending) handle.setPending(); else { layer.dataset.phase = 'result'; paintButtons(); }
    (pending ? exit : again).focus({preventScroll:true});
    return handle;
  }
  function renderLives(host, lives, originalMaximum) {
    // Only games with an existing life counter opt in; there is no default five.
    if (!host || !Number.isInteger(lives) || !Number.isInteger(originalMaximum) || originalMaximum < 1 || originalMaximum > 20) return false;
    const remaining = Math.max(0, Math.min(originalMaximum, lives));
    let slots = lifeSlots.get(host);
    if (!slots || slots.length !== originalMaximum) {
      slots = Array.from({length:originalMaximum}, () => {
        const image = create('img', 'native-minigame-heart');
        image.alt = ''; image.setAttribute('aria-hidden', 'true');
        return image;
      });
      host.replaceChildren(...slots); host.classList.add('native-minigame-lives'); lifeSlots.set(host, slots);
    }
    host.setAttribute('role', 'img'); host.setAttribute('aria-label', '剩余生命 ' + remaining + '/' + originalMaximum);
    slots.forEach((image, index) => {
      const state = index < remaining ? 'full' : 'empty';
      if (image.dataset.state !== state) { image.dataset.state = state; image.src = '/legacy/UI/native/minigame/heart-' + state + '.svg'; }
    });
    return true;
  }
  window.BoxMinigameUI = {showResult, renderLives, close:() => current?.close(), get current() { return current; }};
  window.addEventListener('pagehide', () => current?.close());
})();
