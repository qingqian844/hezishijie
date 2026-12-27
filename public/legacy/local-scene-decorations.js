(function () {
  'use strict';
  if (window.BoxSceneDecorations) return;

  const TREE_IMAGE = '/legacy/map/npc/restored/treeM-stump-v2.png';
  const PAOPAO_IMAGE = '/legacy/map/npc/restored/paopao-v1.png';
  // 1006.xml declares the cyan beam and nine stones as type-1 display art.
  // The decorative layer never captures input. Walking exits live in local-scenes.
  const TOWER_HALL_IMAGE = '/map/restored/towerHall-source-clean-v1.png';
  const TOWER_STONE_IMAGE = '/map/restored/towerHall-nine-stones-atlas-v1.png';
  // Centers come from the original 2015 hall screenshot, normalized to this
  // scene's established 1024x645 drawing. Digits 1-4 are observed. 5-9 use the remaining stones locally.
  const TOWER_STONES = [
    {x: 500, y: 74, width: 49, frame: 0, digit: '5'}, {x: 406, y: 114, width: 47, frame: 1, digit: '4'},
    {x: 365, y: 176, width: 49, frame: 2, digit: '6'}, {x: 437, y: 229, width: 45, frame: 3, digit: '2'},
    {x: 578, y: 174, width: 43, frame: 8, digit: '3'}, {x: 646, y: 200, width: 49, frame: 4, digit: '7'},
    {x: 526, y: 235, width: 46, frame: 7, digit: '8'}, {x: 460, y: 309, width: 39, frame: 5, digit: '1'},
    {x: 537, y: 333, width: 47, frame: 6, digit: '9'}
  ];
  // Read-only measurement of the actual 1254x1254 RGBA PNG, using alpha>=8
  // to exclude its barely visible alpha1-7 padding noise. The 3x3 cells are
  // 418px each. These exclusive rectangles retain the painted silhouettes;
  // CSS clips the source without modifying a single original PNG byte.
  const TOWER_STONE_ALPHA = [
    [114, 81, 239, 282], [491, 108, 279, 245], [924, 102, 248, 269],
    [109, 497, 232, 268], [497, 495, 257, 259], [955, 482, 176, 280],
    [108, 870, 233, 283], [505, 877, 257, 272], [917, 887, 269, 264]
  ];
  const TREE_IDS = ['treeM1', 'treeM2', 'treeM3', 'treeM4'];
  const decoratedTrees = new Set();
  let sceneId = '';
  let mapPicture = null;
  let paopao = null;
  let wetlandElder = null;
  let towerHall = null;
  let towerGuide = null;
  let towerHallMotion = null;
  let towerStoneAtlas = null;
  let towerHallStyle = null;
  let towerHallFailed = false;
  let tooltip = null;
  let dojo = null;
  let destroyed = false;

  function getSceneId() {
    return String(window.BoxScenes?.current || sceneId || '');
  }

  function hideTooltip() {
    tooltip?.remove();
    tooltip = null;
  }

  function clear() {
    dojo?.destroy();
    dojo = null;
    document.getElementById('mapContainer')?.classList.remove('tower-hall-decoration-active');
    hideTooltip();
    wetlandElder?.remove();
    wetlandElder = null;
    paopao?.remove();
    paopao = null;
    towerGuide?.destroy();
    towerGuide = null;
    towerHall?.remove();
    towerHall = null;
    towerHallMotion?.remove();
    towerHallMotion = null;
    towerStoneAtlas = null;
    towerHallFailed = false;
    for (const node of decoratedTrees) {
      node.querySelector('.scene-decoration-tree-image')?.remove();
      node.classList.remove('scene-decoration-tree');
    }
    decoratedTrees.clear();
  }

  function characterImage(source, className) {
    const image = document.createElement('img');
    image.className = className;
    image.alt = '';
    image.draggable = false;
    image.setAttribute('aria-hidden', 'true');
    image.src = source;
    return image;
  }

  function decorateTrees(container) {
    for (const id of TREE_IDS) {
      const node = container.querySelector('#' + id);
      if (!node) continue;
      decoratedTrees.add(node);
      if (node.querySelector('.scene-decoration-tree-image')) continue;
      const image = characterImage(TREE_IMAGE, 'scene-decoration-tree-image');
      // Only the artwork changes. The original node owns flow size and clicks.
      image.addEventListener('error', () => {
        if (node.querySelector('.scene-decoration-tree-image') !== image) return;
        image.remove();
        node.classList.remove('scene-decoration-tree');
        decoratedTrees.delete(node);
      }, {once: true});
      node.classList.add('scene-decoration-tree');
      node.appendChild(image);
    }
  }

  function prepareTowerGuide(container) {
    const api = window.BoxAPI, account = String(api?.getProfile?.()?.account || '');
    const server = api?.getProfile?.()?.server;
    if (!account || !api?.request) return null;
    const sign = document.createElement('button');
    sign.type = 'button';
    sign.id = 'towerPass';
    sign.className = 'scene-decoration tower-pass';
    const name = document.createElement('strong'), detail = document.createElement('span');
    sign.appendChild(name);
    sign.appendChild(detail);
    container.appendChild(sign);
    let closed = false, pending, route = null, revision = -1, hint = -1;
    const current = () => !closed && !destroyed && sign.isConnected && getSceneId() === 'towerHall' &&
      String(api.getProfile()?.account) === account && api.getProfile()?.server === server;
    const destination = () => route.floor ? 'tower' + route.floor + 'F' : 'towerHallO';
    const badge = floor => floor > route.floor ? '未开启' : floor === route.floor && !route.complete ? '可挑战' : '可进入';
    function paint() {
      if (!route || !current()) return;
      const {floor, keeper, complete} = route;
      for (const stone of TOWER_STONES) {
        const n = Number(stone.digit), door = document.getElementById('tower' + n + 'F');
        if (door) {
          door.dataset.towerState = badge(n);
          door.setAttribute('aria-label', '使命之塔第 ' + n + ' 层 · ' + badge(n));
        }
        const cell = towerHallMotion?.querySelector('[data-floor="' + n + '"]');
        if (cell) cell.dataset.towerState = badge(n);
      }
      name.textContent = complete ? '九层已通关' : floor ? '第 ' + floor + ' 层 · ' + keeper.name : '成为隐卫';
      detail.textContent = complete ? '九层全部开放，再去塔顶' : floor ?
        '精力 ' + keeper.fee.energy + '　密令 ' + keeper.fee.orders + '　›' : '去密道找铁甲守卫　›';
      sign.title = !floor ? '前往密道' : '进入第 ' + floor + ' 层';
      sign.disabled = false;
    }
    function read() {
      if (!current() || pending) return pending;
      sign.disabled = true;
      name.textContent = '使命之塔';
      detail.textContent = '正在查阅战绩…';
      pending = (async () => {
        try {
          for (let tries = 0; tries < 2; tries++) {
            const packet = await api.request('/api/kunta', {adoptProfile:false});
            if (!current()) return;
            const k = packet.kunta, next = k === null ? {floor:0} : k?.towerProgress;
            if (!next || (k && (String(k.account) !== account || !Number.isSafeInteger(k.revision) ||
                !Number.isSafeInteger(next.floor) || next.floor < 1 || next.floor > 9 ||
                next.keeper?.targetId !== 999 + next.floor * 5 || !next.keeper.fee))) break;
            if ((k?.revision ?? 0) < Math.max(revision, hint)) continue;
            route = next;
            revision = k?.revision ?? 0;
            paint();
            return;
          }
        } catch {}
        if (!current()) return;
        route = null;
        name.textContent = '战绩暂未读到';
        detail.textContent = '点这里重新读取';
        sign.disabled = false;
      })().finally(() => { pending = null; });
      return pending;
    }
    function changed(event) {
      const data = event.detail;
      if (!current() || String(data?.account) !== account || !Number.isSafeInteger(data.revision) ||
          data.revision <= Math.max(revision, hint)) return;
      hint = data.revision;
      read();
    }
    function checkOwner() { if (!current()) destroy(); }
    function destroy() {
      if (closed) return;
      closed = true;
      sign.remove();
      window.removeEventListener('box:kunta-updated', changed);
      window.removeEventListener('box:profile', checkOwner);
      window.removeEventListener('box:logout', destroy);
    }
    sign.addEventListener('click', event => {
      event.stopPropagation();
      if (!current()) return;
      if (!route) return read();
      document.getElementById(destination())?.click();
    });
    window.addEventListener('box:kunta-updated', changed);
    window.addEventListener('box:profile', checkOwner);
    window.addEventListener('box:logout', destroy);
    read();
    return {paint, destroy, async enter(floor, proceed) {
      if (pending || !route) await read();
      if (!current()) return;
      if (!route) return window.swal?.('使命之塔', '战绩暂未读到，请点右上方的牌子重试。');
      if (floor <= route.floor) return proceed();
      const pass = route, needed = pass.keeper;
      const ok = await window.swal?.({title:'第 ' + floor + ' 层尚未开启',
        text:!needed ? '先到中央车站密道，找铁甲守卫登记成为隐卫。' :
          '先战胜第 ' + pass.floor + ' 层的' + needed.name + ' Lv' + needed.level + '，就能打开第 ' + (pass.floor + 1) + ' 层。每次挑战消耗 ' + needed.fee.energy + ' 点精力和 ' + needed.fee.orders + ' 个密令。',
        buttons:['留在大厅', !needed ? '去密道' : '去第 ' + pass.floor + ' 层']});
      if (ok && current() && route === pass) document.getElementById(destination())?.click();
    }};
  }

  function decorateTowerHall(container) {
    if (towerHall?.isConnected || towerHallFailed) return;
    const image = characterImage(TOWER_HALL_IMAGE, 'scene-decoration scene-decoration-tower-hall');
    towerHall = image;
    image.id = 'towerHallSourceDecoration';
    image.dataset.sceneDecoration = 'towerHall';
    image.dataset.sourceScene = '1006';
    image.dataset.loaded = 'false';
    // Match #mapPic's existing 1024x645 art and -15px margin without changing
    // its source, layout or loading contract. Native doors and avatars remain
    // above this non-interactive image at their original coordinates.
    Object.assign(image.style, {
      position: 'absolute', left: '0px', top: '-15px', width: '1024px',
      height: '645px', margin: '0', maxWidth: 'none', display: 'block',
      zIndex: '0', pointerEvents: 'none', userSelect: 'none', opacity: '0'
    });
    const ready = () => {
      if (destroyed || getSceneId() !== 'towerHall' || towerHall !== image || !image.isConnected) return;
      if (image.naturalWidth !== 1580 || image.naturalHeight !== 995) {failTowerHall(image);return;}
      image.dataset.loaded = 'true';
      revealTowerHallMotion();
    };
    image.addEventListener('load', ready, {once: true});
    image.addEventListener('error', () => failTowerHall(image), {once: true});
    container.appendChild(image);
    prepareTowerHallMotion(container, image);
    if (image.complete && image.naturalWidth > 0) ready();
    revealTowerHallMotion();
  }

  function failTowerHall(background) {
    if (towerHall !== background) return;
    towerHall.remove();
    towerHallMotion?.remove();
    towerHall = null;
    towerHallMotion = null;
    towerStoneAtlas = null;
    towerHallFailed = true;
    document.getElementById('mapContainer')?.classList.remove('tower-hall-decoration-active');
  }

  function ensureTowerHallStyle() {
    if (towerHallStyle?.isConnected) return;
    towerHallStyle = document.createElement('style');
    towerHallStyle.id = 'towerHallDecorationStyle';
    towerHallStyle.textContent = `
      @keyframes towerHallStoneFloat {0%,100%{transform:translateY(-5px) rotate(-.7deg)}50%{transform:translateY(5px) rotate(.7deg)}}
      @keyframes towerHallBeamPulse {0%,100%{opacity:.68}50%{opacity:.88}}
      @keyframes towerHallFloorPulse {0%,100%{opacity:.40;transform:scale(.98)}50%{opacity:.62;transform:scale(1.05)}}
      .tower-hall-stone{animation:towerHallStoneFloat var(--tower-stone-period) ease-in-out var(--tower-stone-phase) infinite;transform-origin:center}
      .tower-hall-cyan-beam{animation:towerHallBeamPulse 4.6s ease-in-out infinite}
      .tower-hall-floor-glow{animation:towerHallFloorPulse 4.6s ease-in-out infinite}
      /* The local following spirit has no original z-index. Keep its real
         node above the new background/beam and behind player depth layers. */
      #mapContainer.tower-hall-decoration-active>#mySpirit{z-index:99}
      #towerHallFloatingStones[data-motion-paused="true"] *{animation-play-state:paused!important}
      @media(prefers-reduced-motion:reduce){#towerHallFloatingStones *{animation:none!important;transform:none!important}}
    `;
    (document.head || document.body).appendChild(towerHallStyle);
  }

  function displayPart(className, styles) {
    const node = document.createElement('span');
    node.className = className;
    node.setAttribute('aria-hidden', 'true');
    for (const [key, value] of Object.entries({position: 'absolute', pointerEvents: 'none', ...styles})) {
      if (key.startsWith('--')) node.style.setProperty(key, value);
      else node.style[key] = value;
    }
    return node;
  }

  function revealTowerHallMotion() {
    if (destroyed || getSceneId() !== 'towerHall' || !towerHall?.isConnected || !towerHallMotion?.isConnected) return;
    if (towerHall.dataset.loaded === 'true' && towerHallMotion.dataset.ready === 'true') {
      towerHall.style.opacity = '1';
      towerHallMotion.style.opacity = '1';
      document.getElementById('mapContainer')?.classList.add('tower-hall-decoration-active');
    }
  }

  function pauseTowerHallMotion() {
    if (towerHallMotion) towerHallMotion.dataset.motionPaused = String(!!document.hidden);
  }

  function prepareTowerHallMotion(container, background) {
    ensureTowerHallStyle();
    const layer = document.createElement('div');
    towerHallMotion = layer;
    layer.id = 'towerHallFloatingStones';
    layer.className = 'scene-decoration scene-decoration-tower-hall-motion';
    layer.setAttribute('aria-hidden', 'true');
    layer.dataset.sourceScene = '1006';
    layer.dataset.ready = 'false';
    Object.assign(layer.style, {position: 'absolute', left: '0px', top: '0px', width: '1024px', height: '630px', zIndex: '2', pointerEvents: 'none', opacity: '0'});
    layer.appendChild(displayPart('tower-hall-cyan-beam', {
      left: '424px', top: '-15px', width: '176px', height: '490px',
      background: 'linear-gradient(90deg,transparent,rgba(77,230,234,.05) 8%,rgba(62,235,231,.32) 27%,rgba(104,253,237,.44) 47%,rgba(150,255,246,.54) 50%,rgba(52,225,226,.33) 73%,rgba(51,222,237,.06) 94%,transparent)',
      filter: 'blur(2px)'
    }));
    layer.appendChild(displayPart('tower-hall-cyan-beam', {
      left: '466px', top: '-15px', width: '89px', height: '490px',
      background: 'repeating-linear-gradient(90deg,transparent 0 12px,rgba(186,255,248,.20) 13px,transparent 15px 24px)',
      opacity: '.5'
    }));
    layer.appendChild(displayPart('tower-hall-floor-glow', {
      left: '420px', top: '436px', width: '184px', height: '57px', borderRadius: '50%',
      background: 'radial-gradient(ellipse,rgba(111,255,230,.38),rgba(45,233,221,.25) 44%,rgba(34,221,227,.03) 69%,transparent 74%)',
      filter: 'blur(4px)'
    }));
    container.appendChild(layer);
    pauseTowerHallMotion();
    const atlas = characterImage(TOWER_STONE_IMAGE, 'tower-hall-atlas-preload');
    towerStoneAtlas = atlas;
    const ready = () => {
      if (destroyed || getSceneId() !== 'towerHall' || towerHall !== background || towerHallMotion !== layer || towerStoneAtlas !== atlas || !layer.isConnected) return;
      if (atlas.naturalWidth !== 1254 || atlas.naturalHeight !== 1254) {failTowerHall(background);return;}
      if (layer.querySelector('.tower-hall-stone')) return;
      const loaded = new Set();
      TOWER_STONES.forEach((stone, index) => {
        const [x, y, width, height] = TOWER_STONE_ALPHA[stone.frame];
        const scale = stone.width / width;
        const cell = displayPart('tower-hall-stone', {
          left: (stone.x - stone.width / 2) + 'px', top: (stone.y - height * scale / 2) + 'px',
          width: stone.width + 'px', height: height * scale + 'px', overflow: 'visible',
          '--tower-stone-period': (4.2 + index % 4 * .65) + 's', '--tower-stone-phase': (-index * .63) + 's'
        });
        cell.dataset.floor = stone.digit;
        cell.dataset.sourceVisual = String(index + 1);
        cell.dataset.atlasFrame = String(stone.frame);
        const crop = displayPart('tower-hall-stone-crop', {inset: '0', overflow: 'hidden'});
        const sprite = characterImage(TOWER_STONE_IMAGE, 'tower-hall-stone-image');
        Object.assign(sprite.style, {position: 'absolute', left: (-x * scale) + 'px', top: (-y * scale) + 'px', width: atlas.naturalWidth * scale + 'px', height: atlas.naturalHeight * scale + 'px', margin: '0', maxWidth: 'none', pointerEvents: 'none'});
        const spriteReady = () => {
          if (destroyed || getSceneId() !== 'towerHall' || towerHall !== background || towerHallMotion !== layer || !layer.isConnected) return;
          if (sprite.naturalWidth !== 1254 || sprite.naturalHeight !== 1254) {failTowerHall(background);return;}
          loaded.add(sprite);
          if (loaded.size === 9) {layer.dataset.ready = 'true';revealTowerHallMotion();}
        };
        sprite.addEventListener('load', spriteReady, {once: true});
        sprite.addEventListener('error', () => failTowerHall(background), {once: true});
        crop.appendChild(sprite);
        cell.appendChild(crop);
        if (stone.digit) {
          const digit = displayPart('tower-hall-stone-digit', {inset: '0', display: 'grid', placeItems: 'center', color: '#36f6ef', font: 'italic 34px/1 "Comic Sans MS",cursive', textShadow: '0 0 3px #86fff0', transform: 'rotate(-8deg)'});
          digit.textContent = stone.digit;
          cell.appendChild(digit);
        }
        layer.appendChild(cell);
        if (sprite.complete && sprite.naturalWidth > 0) spriteReady();
      });
      towerGuide?.paint();
      revealTowerHallMotion();
    };
    atlas.addEventListener('load', ready, {once: true});
    atlas.addEventListener('error', () => {if (towerStoneAtlas === atlas) failTowerHall(background);}, {once: true});
    if (atlas.complete && atlas.naturalWidth > 0) ready();
  }

  function showTooltip(event, container) {
    hideTooltip();
    if (event.pointerType === 'touch') return;
    document.getElementById('sceneTooltip')?.remove();
    const rect = container.getBoundingClientRect();
    const width = container.offsetWidth || 1024;
    const height = container.offsetHeight || 630;
    if (!rect.width || !rect.height) return;
    tooltip = document.createElement('div');
    tooltip.id = 'sceneDecorationTooltip';
    tooltip.className = 'titleClass scene-decoration-tooltip';
    tooltip.setAttribute('role', 'tooltip');
    tooltip.textContent = '跑跑';
    container.appendChild(tooltip);
    const x = (event.clientX - rect.left) * width / rect.width;
    const y = (event.clientY - rect.top) * height / rect.height;
    tooltip.style.left = Math.max(3, Math.min(x - 10, width - tooltip.offsetWidth - 3)) + 'px';
    tooltip.style.top = Math.max(0, y - 30) + 'px';
  }

  function openTransport(container) {
    if (getSceneId() !== 'garage') return;
    // Keep the source scene's click pipeline, including custom hotspot handlers.
    const entrance = container.querySelector('#garageTransport');
    if (entrance) {
      entrance.click();
      return;
    }
    // Compatibility for a scene rendered before the entrance is mounted.
    if (typeof window.onSceneHotspot === 'function') {
      const detail = {scene: 'garage', element: 'garageTransport', source: 'garagePaopao'};
      window.onSceneHotspot('garageTransport', '选择交通工具', detail);
      window.dispatchEvent(new CustomEvent('box:hotspot', {
        detail: {id: 'garageTransport', label: '选择交通工具', ...detail}
      }));
    }
  }

  function decorateGarage(container) {
    if (paopao?.isConnected) return;
    const npc = document.createElement('button');
    paopao = npc;
    paopao.id = 'garagePaopao';
    paopao.type = 'button';
    paopao.className = 'scene-hotspot scene-decoration-npc';
    paopao.setAttribute('aria-label', '跑跑：选择交通工具');
    paopao.dataset.sceneDecoration = 'paopao';
    const image = characterImage(PAOPAO_IMAGE, 'scene-decoration-paopao-image');
    image.addEventListener('error', () => {
      npc.remove();
      if (paopao === npc) {
        hideTooltip();
        paopao = null;
      }
    }, {once: true});
    const name = document.createElement('span');
    name.className = 'scene-decoration-npc-name';
    name.textContent = '跑跑';
    paopao.appendChild(image);
    paopao.appendChild(name);
    paopao.addEventListener('pointerenter', event => showTooltip(event, container));
    paopao.addEventListener('pointerleave', hideTooltip);
    paopao.addEventListener('pointerdown', event => {
      hideTooltip();
      event.stopPropagation();
    });
    paopao.addEventListener('focus', () => {
      const rect = npc.getBoundingClientRect();
      showTooltip({clientX: rect.left + rect.width / 2, clientY: rect.top}, container);
    });
    paopao.addEventListener('blur', hideTooltip);
    paopao.addEventListener('click', event => {
      event.stopPropagation();
      hideTooltip();
      openTransport(container);
    });
    container.appendChild(paopao);
  }

  // Episode 2, 02:22–02:28. Keep scene flags and their layout in place;
  // all interaction is a separate layer on top of the 1024×645 painted room.
  function decorateDojo(container) {
    const api = window.BoxAPI;
    const root = document.createElement('div');
    const listeners = [];
    const account = String(api?.getProfile?.()?.account || '');
    const server = api?.getProfile?.()?.server;
    let closed = false, reading = false, queued = false, revision = -1, hint = -1;
    let selected = -1, wake;
    const current = () => !closed && getSceneId() === 'meditationRoom' &&
      String(api?.getProfile?.()?.account || '') === account && api?.getProfile?.()?.server === server;
    const listen = (target, type, handler) => {
      target.addEventListener(type, handler);
      listeners.push(() => target.removeEventListener(type, handler));
    };
    function button(label, cls, parent, fn) {
      const el = document.createElement('button');
      el.className = 'scene-hotspot ' + cls;
      el.type = 'button';
      el.title = label;
      el.setAttribute('aria-label', label);
      el.addEventListener('click', e => {
        e.stopPropagation();
        if (current()) fn();
      });
      parent.appendChild(el);
      return el;
    }
    const hide = () => {
      selected = -1;
      menu.hidden = true;
      for (const pupil of pupils) pupil.setAttribute('aria-expanded', 'false');
    };
    function open(file, title) {
      hide();
      window.BoxGame?.stop?.();
      window.BoxGame?.openYinweiFrame('canvas/yinwei/' + file, title, 'meditationRoom');
    }
    const training = () => open('training.html', '隐卫训练');
    const card = () => open('kunta.html', '我的昆塔');
    const challenge = () => open('index.html?view=duels&combatMode=kunta', '好友挑战');
    const visit = (target='') => open('sparring.html'+(target?'?target='+target:''), '道场切磋');
    const rail = document.createElement('nav');
    rail.className = 'dojo-rail';
    for (const [label, key, handler] of [
      ['商城',0,()=>window.BoxGame?.openFrame('canvas/mall/mall.html','盒子商城')],
      ['使命',1,()=>open('index.html?view=missions','隐卫使命')],
      ['好友',2,()=>visit()],['战绩',6,()=>open('records.html','隐卫战绩')],
      ['形象',3,()=>open('index.html?view=appearance','隐卫形象')],
      ['背包',4,()=>open('kunta.html?view=bag','隐卫背包')],
      ['联机',5,challenge]
    ]) {
      button(label,'dojo-nav n'+key,rail,handler).textContent = label;
    }
    root.appendChild(rail);
    root.id = 'dojoScene';
    container.classList.add('dojo-active');
    const board = button('怪物悬赏令', 'dojo-bounty', root, () => {
      hide();window.BoxGame?.openBounty?.();
    });
    board.textContent = '悬赏令';
    button('隐卫任务','dojo-tasks',root,()=>open('tasks.html?v=video-625','隐卫任务'));
    const rest = button('旧版打坐','dojo-rest',root,()=>open('meditation.html','旧版打坐'));
    const drum = button('太极鼓 · 隐卫训练', 'dojo-drum', root, training);
    const banner = button('我的昆塔', 'dojo-sign', root, card);
    const wallet = button('隐卫精力与密令', 'dojo-supply', root, training);
    const status = document.createElement('span');
    status.className = 'dojo-label';
    drum.appendChild(status);
    const span = (text, cls = '') => {
      const el = document.createElement('span');
      el.textContent = text;
      el.className = cls;
      return el;
    };
    const rank = span('Lv—'), bar = span('', 'dojo-bar'), name = span('', 'dojo-name'), flame = span('—', 'dojo-fire');
    const fill = span(''), percent = span('');
    bar.append(fill, percent);
    banner.append(rank, bar, name, flame);
    const energy = span('—', 'dojo-energy'), orders = span('—', 'dojo-orders');
    wallet.append(energy, orders);
    const menu = document.createElement('div');
    menu.className = 'dojo-mini scene-hotspot';
    menu.hidden = true;
    // The portrait replaces the question mark, but not the guide below it.
    const lessons = () => open('index.html?view=lessons', '昆塔秘籍');
    const guide = button('昆塔秘籍','dojo-lessons',root,lessons);
    guide.textContent = '秘籍';
    const family = button('我的师门','dojo-family',root,()=>open('sparring.html?school=1','我的师门'));
    family.textContent = '师门';
    const plaque = button('今日师父','dojo-master',root,()=>{ if (master) visit(master.account); });
    let master = null, students = [];
    plaque.hidden = true;
    const pupils = [[390,444], [466,467], [574,467], [646,444], [350,350], [611,350]].map(([x,y], index) => {
      const el = button('隐卫学徒 '+(index+1), 'dojo-pupil', root, () => {
        if (selected === index) { hide(); return; }
        hide(); selected = index;
        menu.style.left = x + 'px'; menu.style.top = y + 'px';
        studentVisit.hidden = !students[index];
        menu.hidden = false;
        el.setAttribute('aria-expanded', 'true');
      });
      el.setAttribute('aria-expanded', 'false');
      if (index > 3) el.hidden = true;
      el.style.left = x + 'px'; el.style.top = y + 'px';
      return el;
    });
    for (const [label, cls, fn] of [['训练','train',training], ['挑战','duel',challenge], ['名片','card',card]]) {
      button(label, 'mini-' + cls, menu, fn).textContent = label;
    }
    const studentVisit = button('拜访', 'mini-visit', menu, () => {
      const pupil = students[selected];
      if (pupil) visit(pupil.account);
    });
    studentVisit.textContent = '拜访';
    const valid = p => p && /^[1-9]\d{6}$/.test(p.account) && typeof p.name === 'string';
    const portrait = (el, person) => {
      const canvas = document.createElement('canvas');
      canvas.width = 165; canvas.height = 205;
      window.BoxKuntaAppearance?.draw(canvas, person.avatar);
      el.appendChild(canvas);
    };
    function titles(data) {
      master = valid(data?.holder) ? data.holder : null;
      students = Array.isArray(data?.students) ? data.students.filter(valid).slice(0,6) : [];
      plaque.replaceChildren(); plaque.hidden = !master;
      guide.classList.toggle('has-master', !!master);
      if (master) {
        portrait(plaque,master);
        plaque.appendChild(span(master.name));
        plaque.title = (master.apprenticeship?'师父 ':'今日师父 ')+master.name+' · 前去拜访';
        plaque.setAttribute('aria-label',plaque.title);
      }
      pupils.forEach((el,index)=>{
        const pupil = students[index];
        el.replaceChildren();
        el.hidden = index > 3 && !pupil;
        el.title = pupil ? '徒弟 '+pupil.name : '隐卫学徒 '+(index+1);
        el.setAttribute('aria-label',el.title);
        if (pupil) {
          if (index > 3) portrait(el,pupil);
          el.appendChild(span(pupil.name));
        }
      });
      if (selected >= 0) studentVisit.hidden = !students[selected];
    }
    root.appendChild(menu);
    container.appendChild(root);

    function owner() {
      name.textContent = (api?.getProfile?.()?.name || '我') + ' 的道场';
    }
    function paint(k, now, data) {
      const d = k?.dojo, job = d?.active;
      rank.textContent = k ? 'Lv'+k.level : 'Lv—';
      percent.textContent = k ? k.xpPercent + '%' : '—';
      fill.style.width = k ? k.xpPercent + '%' : '0%';
      flame.textContent = d?.popularity ?? 0;
      energy.textContent = d?.energy ?? '—';
      orders.textContent = k?.secretOrders ?? 0;
      wallet.title = '精力 '+energy.textContent+' / '+(d?.maxEnergy??100)+' · 密令 '+orders.textContent+
        (d?.envoyUntil?' · 密使每 3 分钟恢复 2 点':'');
      const done = job && now >= job.endsAt;
      rest.textContent = d?.meditating ? '旧版打坐 · 查看' : '旧版打坐';
      status.textContent = !job ? '训练' : done ? '领奖' : '训练中';
      drum.classList.toggle('dojo-ready', !!done);
      drum.title = !job ? '太极鼓 · 隐卫训练' : done ? '训练完成，点击领奖' :
        '训练中 · 剩余 '+Math.ceil((job.endsAt-now)/60000)+' 分钟';
      clearTimeout(wake);
      titles(data);
      const next = [d?.nextEnergyAt, d?.envoyUntil, job?.endsAt, data?.resetAt].filter(t => t > now);
      if (next.length) wake = setTimeout(read, Math.min(...next) - now + 100);
    }
    async function read() {
      if (!current() || !account || !api?.request) return;
      if (reading) { queued = true; return; }
      reading = true;
      try {
        const {kunta:k,serverTime,dojoVisitors} = await api.request('/api/kunta', {adoptProfile:false});
        if (!current() || (k && String(k.account) !== account) || !Number.isFinite(serverTime)) return;
        if ((k?.revision ?? -1) < Math.max(revision, hint)) return;
        revision = k?.revision ?? -1;
        paint(k, serverTime, dojoVisitors);
      } catch {
        if (current()) titles(null);
      } finally {
        reading = false;
        if (queued && current()) { queued = false; read(); }
        else queued = false;
      }
    }
    function destroy() {
      closed = true;
      container.classList.remove('dojo-active');
      clearTimeout(wake);
      listeners.splice(0).forEach(off => off());
      root.remove();
    }
    owner(); paint(null, 0); read();
    listen(window, 'box:kunta-updated', e => {
      const packet = e.detail;
      if (String(packet?.account) !== account || !Number.isSafeInteger(packet?.revision) || packet.revision <= Math.max(hint,revision)) return;
      hint = packet.revision; read();
    });
    listen(window, 'box:dojo-changed', e => { if (String(e.detail?.account) === account) read(); });
    listen(window, 'box:social', e => { if (e.detail?.type === 'social-changed') read(); });
    listen(window, 'box:profile', () => { if (current()) owner(); else destroy(); });
    listen(window, 'box:logout', destroy);
    listen(window, 'keydown', e => { if (e.key === 'Escape') hide(); });
    listen(container, 'pointerdown', e => { if (!root.contains(e.target)) hide(); });
    listen(document, 'visibilitychange', () => { if (!document.hidden) read(); });
    return {destroy};
  }

  // Episode 3 opens in the wetland. The NPC at the edge of the noodles
  // links to the existing spirit guide, not a second quest or a starter grant.
  function decorateWetland(container) {
    if (wetlandElder?.isConnected) return;
    const elder = document.createElement('button');
    elder.id = 'wetlandElder';
    elder.className = 'scene-hotspot';
    elder.type = 'button';
    elder.setAttribute('aria-label', '长老 · 精灵攻略');
    const name = document.createElement('span');
    name.textContent = '长老';
    name.className = 'npcSceneName';
    elder.appendChild(name);
    for (const type of ['pointerdown','pointerup','dblclick']) elder.addEventListener(type, event => event.stopPropagation());
    elder.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      if (destroyed || elder !== wetlandElder || !elder.isConnected || getSceneId() !== '7') return;
      window.BoxGame?.closePanels?.();
      window.BoxGame?.stop?.();
      window.BoxCompanions?.openGuide?.();
    });
    wetlandElder = elder;
    container.appendChild(elder);
  }

  function refresh() {
    if (destroyed) return;
    const container = document.getElementById('mapContainer');
    if (!container) return;
    const id = getSceneId();
    if (id === '7') decorateWetland(container);
    if (id === 'tower1F') decorateTrees(container);
    if (id === 'garage') decorateGarage(container);
    if (id === 'towerHall') {
      decorateTowerHall(container);
      towerGuide ??= prepareTowerGuide(container);
    }
    if (id === 'meditationRoom' && !dojo) dojo = decorateDojo(container);
  }

  function onSceneChanged(event) {
    sceneId = String(event.detail?.id || window.BoxScenes?.current || '');
    clear();
    refresh();
  }

  function initialize() {
    if (destroyed) return;
    mapPicture = document.getElementById('mapPic');
    mapPicture?.addEventListener('load', refresh);
    sceneId = getSceneId();
    refresh();
  }

  function destroy() {
    destroyed = true;
    clear();
    mapPicture?.removeEventListener('load', refresh);
    towerHallStyle?.remove();
    towerHallStyle = null;
    window.removeEventListener('box:scenechanged', onSceneChanged);
    window.removeEventListener('blur', hideTooltip);
    document.removeEventListener('DOMContentLoaded', initialize);
    document.removeEventListener('visibilitychange', pauseTowerHallMotion);
  }

  window.BoxSceneDecorations = {refresh, destroy, enterTower(floor, proceed) {
    if (towerGuide) return towerGuide.enter(floor, proceed);
    if (!destroyed && getSceneId() === 'towerHall') return proceed();
  }};
  window.addEventListener('box:scenechanged', onSceneChanged);
  window.addEventListener('blur', hideTooltip);
  document.addEventListener('visibilitychange', pauseTowerHallMotion);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize, {once: true});
  } else {
    initialize();
  }
})();
