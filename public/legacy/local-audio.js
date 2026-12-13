/* Source-mapped local music, with one owner and same-origin game-frame bridges. */
(function () {
  'use strict';
  if (window.BoxAudio) return;
  const script = document.currentScript;
  const base = new URL('.', script?.src || location.href);
  const storageKey = 'box-world-audio';
  const NativeAudio = window.Audio;
  const noop = () => {};
  let ancestor = window.parent, owner = null;
  try {
    while (ancestor && ancestor !== window) {
      if (ancestor.BoxAudio?._isOwner) { owner = ancestor.BoxAudio; break; }
      if (ancestor === ancestor.parent) break;
      ancestor = ancestor.parent;
    }
  } catch (_) { /* Only local same-origin frames participate. */ }

  function installBridge(api) {
    const mediaPrototype = window.HTMLMediaElement?.prototype;
    if (mediaPrototype && !mediaPrototype._boxAudioPlay) {
      const nativePlay = mediaPrototype.play;
      Object.defineProperty(mediaPrototype, '_boxAudioPlay', {value:nativePlay});
      mediaPrototype.play = function () {
        if (!this._boxAudioBackground) api.registerMedia(this, window);
        return nativePlay.apply(this, arguments);
      };
    }
    function LocalAudio() {
      const media = Reflect.construct(NativeAudio, Array.from(arguments));
      api.registerMedia(media, window);
      return media;
    }
    LocalAudio.prototype = NativeAudio.prototype;
    Object.setPrototypeOf(LocalAudio, NativeAudio);
    window.Audio = LocalAudio;
    const wrapped = new Map();
    for (const key of ['AudioContext', 'webkitAudioContext']) {
      const NativeContext = window[key];
      if (!NativeContext) continue;
      if (!wrapped.has(NativeContext)) {
        function LocalContext() {
          const context = Reflect.construct(NativeContext, Array.from(arguments));
          api.registerContext(context, window);
          return context;
        }
        LocalContext.prototype = NativeContext.prototype;
        Object.setPrototypeOf(LocalContext, NativeContext);
        wrapped.set(NativeContext, LocalContext);
      }
      window[key] = wrapped.get(NativeContext);
    }
    const scan = node => {
      if (node.matches?.('audio,video')) api.registerMedia(node, window);
      node.querySelectorAll?.('audio,video').forEach(media => api.registerMedia(media, window));
    };
    scan(document);
    const observer = new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(scan)));
    observer.observe(document.documentElement, {childList:true, subtree:true});
    const gesture = () => api.unlock();
    ['pointerdown','keydown','touchstart'].forEach(type => window.addEventListener(type, gesture, {capture:true, passive:true}));
    window.addEventListener('pagehide', () => { observer.disconnect(); api.releaseWindow(window); }, {once:true});
  }

  if (owner) {
    window.BoxAudio = {
      _isOwner:false, ready:owner.ready, unlock:() => owner.unlock(),
      setMuted:value => owner.setMuted(value), toggleMuted:() => owner.toggleMuted(),
      setVolume:value => owner.setVolume(value),
      playEffect:(name, options) => owner.playEffect(name, {...options, window}),
      get muted() { return owner.muted; }, get volume() { return owner.volume ?? owner.state?.volume; }, get state() { return owner.state; }
    };
    installBridge(owner);
    return;
  }

  let preference = {};
  try { preference = JSON.parse(localStorage.getItem(storageKey) || '{}') || {}; } catch (_) {}
  let muted = !!preference.muted;
  if (preference.muted === undefined) {
    try { muted = JSON.parse(localStorage.getItem('box-world-profile') || '{}').sound === false; } catch (_) {}
  }
  let volume = Number.isFinite(preference.volume) ? Math.max(0, Math.min(1, preference.volume)) : 1;
  let unlocked = false;
  try { unlocked = sessionStorage.getItem('box-world-audio-unlocked') === '1'; } catch (_) {}
  const background = new NativeAudio();
  background._boxAudioBackground = true;
  background.id = 'bgm'; background.preload = 'auto'; background.loop = true;
  const mediaEntries = new Map(), contextEntries = new Map();
  let manifest = null, currentScene = '', currentTrack = '', currentPage = '', game = null, error = '';
  let pendingScene = '', pendingPage = '', pendingEffect = '', playVersion = 0;
  function emit() { window.dispatchEvent(new CustomEvent('box-audio-state', {detail:api.state})); }
  function persist() {
    try { localStorage.setItem(storageKey, JSON.stringify({muted, volume})); } catch (_) {}
  }
  function tryPlay(media) {
    if (!unlocked || muted || !media.src) return;
    const version = ++playVersion;
    try {
      Promise.resolve(media.play()).then(() => {
        if (version !== playVersion || media !== background) return;
        error = ''; emit();
      }).catch(reason => {
        if (media !== background || version !== playVersion) return;
        error = reason?.name === 'NotAllowedError' ? 'gesture-required' : 'audio-unavailable'; emit();
      });
    } catch (_) { if (media === background) { error = 'audio-unavailable'; emit(); } }
  }
  function updateBackground() {
    background.muted = muted;
    background.volume = volume;
    if (muted || game?.duck || !currentTrack) background.pause();
    else tryPlay(background);
  }
  function loadTrack(id, restart) {
    const track = manifest?.tracks[id];
    if (!track?.src) { currentTrack = ''; background.pause(); background.removeAttribute('src'); emit(); return; }
    const changed = currentTrack !== id;
    currentTrack = id;
    if (changed) {
      background.pause(); background.src = new URL(track.src, base).href;
      background.loop = track.loop !== false; error = '';
    } else if (restart) { try { background.currentTime = 0; } catch (_) {} }
    updateBackground(); emit();
  }
  function setScene(id) {
    id = String(id);
    if (!manifest) { pendingScene = id; return; }
    const firstScene = !currentScene, changed = currentScene !== id;
    currentScene = id; currentPage = 'game';
    let rule = manifest.scenes[id];
    if (!rule) {
      const match = manifest.scenePatterns.find(rule => new RegExp(rule.pattern).test(id));
      if (match) rule = {mode:'track', track:match.track};
    }
    if (!rule || rule.mode === 'silence') loadTrack('', false);
    else if (rule.mode === 'inherit') {
      if (!currentTrack && firstScene && rule.fallback) loadTrack(rule.fallback, false);
      else updateBackground();
    } else loadTrack(rule.track, changed);
    emit();
  }
  function setPage(id) {
    id = String(id);
    if (!manifest) { pendingPage = id; return; }
    currentPage = id; currentScene = '';
    const rule = manifest.pages[id];
    if (rule?.track) loadTrack(rule.track, true); else loadTrack('', false);
    if (rule?.effect) {
      if (unlocked) playEffect(rule.effect); else pendingEffect = rule.effect;
    }
  }
  function gameRule(url) {
    const normalized = String(url || '').toLowerCase();
    return Object.entries(manifest?.games || {}).find(([key, value]) =>
      key.toLowerCase() === normalized || value.patterns.some(pattern => normalized.includes(pattern)))?.[1];
  }
  function enterGame(url, options = {}) {
    if (game?.frame && game.frame !== options.frame) releaseWindow(game.frame.contentWindow);
    const rule = gameRule(options.key || url);
    game = {url:String(url || ''), key:options.key, frame:options.frame || null, explicitDuck:options.duck,
      duck:options.duck === undefined ? rule?.sound === 0 : !!options.duck};
    updateBackground(); emit();
  }
  function leaveGame() {
    if (game?.frame) releaseWindow(game.frame.contentWindow);
    game = null; updateBackground(); emit();
  }
  function registerMedia(media, sourceWindow) {
    if (!media || media._boxAudioBackground) return;
    let entry = mediaEntries.get(media);
    if (!entry) {
      entry = {window:sourceWindow, originalMuted:!!media.muted};
      mediaEntries.set(media, entry);
    }
    media.muted = muted || entry.originalMuted;
  }
  function registerContext(context, sourceWindow) {
    if (contextEntries.has(context)) return;
    const entry = {window:sourceWindow, resume:context.resume.bind(context), suspend:context.suspend.bind(context), wanted:true};
    contextEntries.set(context, entry);
    context.resume = function () {
      entry.wanted = true;
      return muted ? Promise.resolve() : entry.resume();
    };
    context.suspend = function () { entry.wanted = false; return entry.suspend(); };
    if (muted) Promise.resolve(entry.suspend()).catch(noop);
  }
  function releaseWindow(sourceWindow) {
    for (const [media, entry] of mediaEntries) {
      let belongs = entry.window === sourceWindow;
      try { for (let parent = entry.window; !belongs && parent !== parent.parent; parent = parent.parent) belongs = parent.parent === sourceWindow; } catch (_) {}
      if (belongs) { media.pause(); media.removeAttribute('src'); mediaEntries.delete(media); }
    }
    for (const [context, entry] of contextEntries) {
      let belongs = entry.window === sourceWindow;
      try { for (let parent = entry.window; !belongs && parent !== parent.parent; parent = parent.parent) belongs = parent.parent === sourceWindow; } catch (_) {}
      if (belongs) { Promise.resolve(context.close()).catch(noop); contextEntries.delete(context); }
    }
  }
  function setMuted(value) {
    muted = !!value; persist();
    for (const [media, entry] of mediaEntries) media.muted = muted || entry.originalMuted;
    for (const [context, entry] of contextEntries) {
      if (context.state === 'closed') { contextEntries.delete(context); continue; }
      if (muted) Promise.resolve(entry.suspend()).catch(noop);
      else if (unlocked && entry.wanted) Promise.resolve(entry.resume()).catch(noop);
    }
    updateBackground(); emit(); return muted;
  }
  function unlock() {
    unlocked = true;
    try { sessionStorage.setItem('box-world-audio-unlocked', '1'); } catch (_) {}
    updateBackground();
    if (!muted) for (const entry of contextEntries.values()) if (entry.wanted) Promise.resolve(entry.resume()).catch(noop);
    if (pendingEffect) { const effect = pendingEffect; pendingEffect = ''; playEffect(effect); }
    emit();
  }
  function playEffect(name, options = {}) {
    const effect = manifest?.sfx[name];
    if (!effect || muted || !unlocked) return null;
    const media = new NativeAudio(new URL(effect.src, base).href);
    media.volume = Math.max(0, Math.min(1, options.volume ?? effect.volume ?? 1));
    registerMedia(media, options.window || window);
    media.addEventListener('ended', () => mediaEntries.delete(media), {once:true});
    tryPlay(media); return media;
  }
  const api = {
    _isOwner:true, setScene, setPage, enterGame, leaveGame, setMuted, unlock, playEffect,
    registerMedia, registerContext, releaseWindow,
    toggleMuted:() => setMuted(!muted),
    setVolume(value) { volume = Math.max(0, Math.min(1, Number(value) || 0)); persist(); updateBackground(); emit(); },
    get muted() { return muted; },
    get volume() { return volume; },
    get state() { return {muted, volume, unlocked, scene:currentScene, page:currentPage,
      track:currentTrack, playing:!background.paused, ducked:!!game?.duck, game:game?.url || '', error}; },
    get manifest() { return manifest; }
  };
  window.BoxAudio = api;
  installBridge(api);
  api.ready = fetch(new URL('music-scenes.json', base).href).then(response => {
    if (!response.ok) throw new Error('Music manifest '+response.status);
    return response.json();
  }).then(value => {
    manifest = value;
    if (pendingPage) { const page = pendingPage; pendingPage = ''; setPage(page); }
    if (pendingScene) { const scene = pendingScene; pendingScene = ''; setScene(scene); }
    if (game) { const previous = game; enterGame(previous.url, {frame:previous.frame, key:previous.key, duck:previous.explicitDuck}); }
    emit(); return value;
  }).catch(reason => { error = reason.message; emit(); return null; });
  window.addEventListener('box:scenechanged', event => setScene(event.detail.id));
  window.addEventListener('storage', event => {
    if (event.key !== storageKey) return;
    try { const next = JSON.parse(event.newValue || '{}'); setMuted(!!next.muted); } catch (_) {}
  });
  window.addEventListener('pagehide', () => { background.pause(); releaseWindow(window); }, {once:true});
  const append = () => { if (!background.parentNode) document.body.append(background); };
  if (document.body) append(); else document.addEventListener('DOMContentLoaded', append, {once:true});
  const page = location.pathname.split('/').pop();
  if (page === 'login.html') setPage('login');
  else if (page === 'server.html') setPage('server');
})();
