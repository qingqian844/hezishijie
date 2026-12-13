/* NEWS's observed three-icon menu and six-shot, silent night-visit reconstruction.
 * Transport supplies elapsed time; every visible pose is sampled from that time.
 * This module has no network, wallet, inventory, mission or saved-progress writes. */
(function (root) {
  'use strict';
  const TITLE = '夜访短片（片段重建）';
  const DURATION = 20000;
  const SUBTITLE = '爸爸妈妈天天让我学贵族礼仪，学弹钢琴，累死我了。';
  const SHOTS = Object.freeze([
    {id:'castle', start:0, end:4000, alt:'月下城堡', from:[0,0,1.015], to:[-.25,.1,1.028]},
    {id:'village', start:4000, end:10000, alt:'月亮下的村屋', from:[-.2,0,1.015], to:[.2,-.15,1.027]},
    {id:'milk-house', start:10000, end:12000, alt:'粉帽女孩背向牛奶盒住宅', from:[0,.2,1.015], to:[0,-.15,1.024]},
    {id:'window-close', start:12000, end:16000, alt:'女孩在蓝色拱窗外探头', from:[0,0,1.015], to:[0,.1,1.026]},
    {id:'climb', start:16000, end:18000, alt:'室内窗边，女孩举起双手', from:[0,.15,1.015], to:[0,-.2,1.024]},
    {id:'flip', start:18000, end:DURATION, alt:'女孩倒身翻入室内的已见姿势', from:[0,-.15,1.015], to:[0,.2,1.02]}
  ].map(shot => Object.freeze(shot)));
  let options = {}, initialized = false, opener = null, menu = null, hideTimer = null, menuPinned = false;
  let layer = null, panel = null, frames = [], caption = null, playButton = null, replayButton = null;
  let progress = null, status = null, timeLabel = null, elapsed = 0, playing = false, loading = false;
  let frameRequest = null, anchorTime = null, anchorElapsed = 0, generation = 0, transportGeneration = 0;
  let account = '', suppressReveal = false, returnFocus = null;
  const make = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = String(text);
    return el;
  };
  function button(cls, label, action, text = label) {
    const el = make('button', cls, text);
    el.type = 'button'; el.setAttribute('aria-label', label);
    el.addEventListener('click', event => { event.stopPropagation(); action(); });
    return el;
  }
  function cancelHide() {
    if (hideTimer !== null) root.clearTimeout(hideTimer);
    hideTimer = null;
  }
  function hideMenu() {
    cancelHide(); menu?.remove(); menu = null; menuPinned = false;
    opener?.setAttribute('aria-expanded', 'false');
  }
  function deferHide(event) {
    if (menuPinned) return;
    if (opener?.contains(event?.relatedTarget)) return;
    cancelHide(); hideTimer = root.setTimeout(hideMenu, 180);
  }
  function newsFocus(event) {
    if (!suppressReveal && (!event.relatedTarget || !opener?.contains(event.relatedTarget))) showMenu();
  }
  function newsKey(event) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault(); event.stopPropagation(); showMenu();
    const items = menu?.querySelectorAll('button');
    (event.key === 'ArrowUp' ? items?.[items.length - 1] : items?.[0])?.focus();
  }
  function bindNews() {
    const next = document.getElementById('openNews');
    if (opener === next) return;
    if (opener) {
      opener.removeEventListener('mouseenter', showMenu);
      opener.removeEventListener('mouseleave', deferHide);
      opener.removeEventListener('focus', newsFocus);
      opener.removeEventListener('focusout', deferHide);
      opener.removeEventListener('keydown', newsKey);
    }
    hideMenu(); opener = next;
    if (!opener) return;
    opener.setAttribute('aria-controls', 'cinemaNewsMenu');
    opener.setAttribute('aria-expanded', 'false');
    opener.addEventListener('mouseenter', showMenu);
    opener.addEventListener('mouseleave', deferHide);
    opener.addEventListener('focus', newsFocus);
    opener.addEventListener('focusout', deferHide);
    opener.addEventListener('keydown', newsKey);
    // The integrating game owns onclick and NEWS's button role/activation keys.
  }
  function prepare(action) {
    // closePanels includes BoxCinema.close: create the new DOM after it returns.
    close(); options.closePanels?.(); options.stop?.();
    return action();
  }
  function showMenu() {
    if (suppressReveal || layer) return false;
    bindNews(); cancelHide();
    if (!opener) return false;
    if (menu) return true;
    menu = make('div', 'cinema-news-menu'); menu.id = 'cinemaNewsMenu';
    menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', '盒报与短片');
    menu.addEventListener('mouseenter', cancelHide);
    menu.addEventListener('mouseleave', deferHide);
    menu.addEventListener('focusin', cancelHide);
    menu.addEventListener('pointerdown', event => event.stopPropagation());
    menu.addEventListener('click', event => event.stopPropagation());
    const choices = [
      ['book', '往期盒报', () => prepare(() => options.openArchive?.())],
      ['castle', '盒子电影院', () => prepare(gallery)],
      ['popcorn', TITLE, open]
    ];
    for (const [id, label, action] of choices) {
      const item = button('cinema-news-item cinema-news-' + id, label, action, '');
      item.setAttribute('role', 'menuitem'); item.dataset.entry = id;
      item.append(make('span', 'cinema-news-tip', label)); menu.append(item);
    }
    menu.addEventListener('keydown', event => {
      const items = [...menu.querySelectorAll('button')], index = items.indexOf(document.activeElement);
      let next;
      if (event.key === 'ArrowDown') next = (index + 1) % items.length;
      if (event.key === 'ArrowUp') next = (index - 1 + items.length) % items.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = items.length - 1;
      if (next !== undefined) { event.preventDefault(); event.stopPropagation(); items[next].focus(); }
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(); }
    });
    opener.append(menu); opener.setAttribute('aria-expanded', 'true'); return true;
  }
  function toggleMenu() {
    if (menu && menuPinned) { hideMenu(); return false; }
    if (!showMenu()) return false;
    menuPinned = true; cancelHide(); return true;
  }
  function outsideMenu(event) {if (menu && !opener?.contains(event.target)) hideMenu();}
  function mount(kind, title) {
    returnFocus = opener || document.activeElement;
    layer = make('div', 'cinema-layer'); layer.id = 'cinemaLayer'; layer.dataset.mode = kind;
    layer.addEventListener('pointerdown', event => event.stopPropagation());
    layer.addEventListener('click', event => event.stopPropagation());
    layer.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(); return; }
      if (event.key === 'Tab') {
        const controls = [...panel.querySelectorAll('button:not(:disabled),input:not(:disabled)')];
        const first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
          event.preventDefault(); last?.focus();
        } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel)) {
          event.preventDefault(); first?.focus();
        }
      }
      if (event.key === ' ' && kind === 'film' && event.target === panel) {
        event.preventDefault(); togglePlayback();
      }
      event.stopPropagation();
    });
    panel = make('section', 'cinema-panel cinema-' + kind);
    panel.tabIndex = -1; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', title);
    panel.append(make('h2', 'cinema-title', title), button('cinema-close', '关闭短片窗口', dismiss, ''));
    layer.append(panel); document.body.append(layer); panel.focus();
  }
  // Cropped, silent story screens from the three supplied episodes. No game data
  // is loaded or changed by playback; the underlying order/dialog remains open.
  const stories = new Map([
    ['night', ['嘎嘎夜访',[
      [0,3.7,SUBTITLE],[3.7,5.6,'我再也不想呆这个家了。嘿嘿，走喽。'],
      [10.5,13.5,'走了好多天，总算看到有盒子的小家了。'],
      [14.36,17.5,'嘿嘿，乘盒子不在家，进去歇一会。']]]],
    ['applause',['小红帽谢幕',[[3.55,5.85,'谢谢，谢谢大家！']]]],
    ['straw',['稻草人灰灰',[[3.4,6.0,'哈喽，我是灰灰。']]]],
    ['petals',['传说中七色花',[[0,4.0,'传说中，盒子世界有一朵无比美丽的花朵。'],
      [4.0,9.95,'它有七色的花瓣，每个花瓣，都能让小盒子实现一个愿望。']]]],
    ['cake',['食神奶奶的草莓蛋糕',[]]],
    ['cotton',['小妞的棉花订单',[]]]
  ]);
  let reel=null,storyOwner=null;
  function dismissStory(owner){
    if(!storyOwner||storyOwner!==owner||!reel)return false;
    close();return true;
  }
  function story(id,owner=null){
    if(!stories.has(id)||layer||owner&&owner.isConnected===false)return false;
    const [title,lines]=stories.get(id);
    hideMenu();
    const focus=document.activeElement;
    mount('story',title);
    const token=generation,video=make('video','cinema-recording');
    storyOwner=owner;reel=video;returnFocus=focus;
    video.muted=true;video.playsInline=true;video.setAttribute('playsinline','');
    video.disablePictureInPicture=true;
    const current=()=>token===generation&&reel===video;
    const subtitle=make('p','cinema-story-sub',lines[0]?.[0]===0?lines[0][2]:'');
    subtitle.setAttribute('aria-live','polite');
    const strip=make('div','cinema-story-bar');
    const toggle=button('cinema-play','播放或暂停',()=>{if(video.paused)resume();else video.pause();},'播放');
    const replay=button('cinema-replay','从头重播',()=>{video.currentTime=0;resume();},'重播');
    const skip=button('cinema-return',owner?'跳过剧情':'返回影片目录',leave);
    const timeline=make('input','cinema-story-time');
    timeline.type='range';timeline.min='0';timeline.max='1';timeline.value='0';timeline.step='.05';
    timeline.disabled=true;timeline.setAttribute('aria-label','剧情进度');
    timeline.addEventListener('input',()=>{if(current()&&!timeline.disabled)video.currentTime=Number(timeline.value);});
    strip.append(toggle,replay,timeline,skip);panel.append(video,subtitle,strip);
    function leave(){
      if(!current())return;
      if(owner){dismiss();return;}
      const target=returnFocus;close();gallery();returnFocus=target;
    }
    function failed(){
      if(!current())return;
      subtitle.textContent='暂时无法播放，可以跳过并继续游戏。';
      toggle.disabled=replay.disabled=timeline.disabled=true;
    }
    function resume(){
      if(!current())return;
      try{video.play()?.catch(()=>{if(current()&&!video.error)toggle.textContent='播放';});}
      catch{failed();}
    }
    video.addEventListener('playing',()=>{if(current())toggle.textContent='暂停';});
    video.addEventListener('pause',()=>{if(current())toggle.textContent='播放';});
    video.addEventListener('loadedmetadata',()=>{
      if(!current()||!Number.isFinite(video.duration)||video.duration<=0)return;
      timeline.max=String(video.duration);timeline.disabled=false;
    });
    video.addEventListener('timeupdate',()=>{
      if(!current()||video.error)return;
      const time=video.currentTime;
      timeline.value=String(time);
      const text=lines.find(([a,b])=>a<=time&&time<b)?.[2]||'';
      if(subtitle.textContent!==text)subtitle.textContent=text;
    });
    video.addEventListener('error',failed);
    video.addEventListener('ended',leave);
    video.poster='/legacy/cinema/stories/'+id+'-v1.jpg';
    video.src='/legacy/cinema/stories/'+id+'-v1.mp4';
    skip.focus();
    if(!root.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)resume();
    return true;
  }
  function gallery(){
    if(layer)return false;
    hideMenu();
    const target=document.activeElement;
    mount('gallery','盒子电影院');
    returnFocus=target;
    const wall=make('div','cinema-shelf');
    for(const [id,[title]] of stories){
      const thumb=make('img','cinema-poster');
      thumb.alt='';thumb.src='/legacy/cinema/stories/'+id+'-v1.jpg';thumb.draggable=false;
      const item=button('cinema-story-card',title,()=>{
        const original=returnFocus;close();story(id);returnFocus=original;
      },'');
      item.append(thumb,make('strong','',title));wall.append(item);
    }
    panel.append(wall,button('cinema-return','返回游戏',dismiss));wall.querySelector('button')?.focus();
    return true;
  }
  function stopTransport() {
    transportGeneration++;
    playing = false; anchorTime = null;
    if (frameRequest !== null) root.cancelAnimationFrame(frameRequest);
    frameRequest = null;
  }
  function renderAt(value) {
    if (!layer || layer.dataset.mode !== 'film') return;
    elapsed = Math.min(DURATION, Math.max(0, Number(value) || 0));
    const current = SHOTS.findIndex(shot => elapsed < shot.end);
    const index = current < 0 ? SHOTS.length - 1 : current;
    const reduced = root.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    frames.forEach((image, i) => {
      image.hidden = i !== index;
      if (i !== index) return;
      const shot = SHOTS[i], p = Math.min(1, Math.max(0, (elapsed - shot.start) / (shot.end - shot.start)));
      const ease = p * p * (3 - 2 * p);
      const pose = shot.from.map((start, k) => start + (shot.to[k] - start) * ease);
      image.style.transform = reduced ? 'none' : 'translate(' + pose[0].toFixed(4) + '%,' + pose[1].toFixed(4) + '%) scale(' + pose[2].toFixed(5) + ')';
    });
    caption.textContent = elapsed < 4000 ? SUBTITLE : '';
    caption.hidden = !caption.textContent;
    progress.value = String(elapsed);
    progress.setAttribute('aria-valuetext', (elapsed / 1000).toFixed(1) + ' 秒，共 20 秒');
    timeLabel.textContent = '00:' + String(Math.floor(elapsed / 1000)).padStart(2, '0') + ' / 00:20';
    layer.dataset.shot = SHOTS[index].id;
    layer.dataset.playback = loading ? 'loading' : playing ? 'playing' : elapsed === DURATION ? 'ended' : 'paused';
    playButton.textContent = playing ? '暂停' : elapsed === DURATION ? '重播' : '播放';
    playButton.setAttribute('aria-label', playing ? '暂停短片' : elapsed === DURATION ? '重播短片' : '播放短片');
    playButton.setAttribute('aria-pressed', String(playing));
    status.textContent = loading ? '正在载入画面…' : elapsed === DURATION ? '片段结束' : playing ? '正在播放' : '已暂停';
  }
  function scheduleFrame() {
    const token = generation, transportToken = transportGeneration;
    frameRequest = root.requestAnimationFrame(timestamp => {
      if (token !== generation || transportToken !== transportGeneration || !layer || !playing) return;
      frameRequest = null;
      if (anchorTime === null) { anchorTime = timestamp; anchorElapsed = elapsed; }
      renderAt(anchorElapsed + Math.max(0, timestamp - anchorTime));
      if (elapsed >= DURATION) { stopTransport(); renderAt(DURATION); } else scheduleFrame();
    });
  }
  function startPlayback(reset) {
    if (!layer || loading) return;
    stopTransport(); if (reset || elapsed >= DURATION) elapsed = 0;
    playing = true; renderAt(elapsed); scheduleFrame();
  }
  function togglePlayback() {
    if (loading) return;
    if (playing) { stopTransport(); renderAt(elapsed); } else startPlayback(false);
  }
  function mountFilm() {
    mount('film', TITLE); const token = generation;
    loading = true; elapsed = 0;
    panel.append(make('p', 'cinema-context', '关键帧重建 · 无原声'));
    const screen = make('div', 'cinema-screen');
    screen.setAttribute('aria-label', '短片画面');
    caption = make('p', 'cinema-subtitle');
    const controls = make('div', 'cinema-controls');
    playButton = button('cinema-play', '播放短片', togglePlayback, '播放');
    replayButton = button('cinema-replay', '从头重播', () => startPlayback(true), '重播');
    playButton.disabled = replayButton.disabled = true;
    progress = make('input', 'cinema-progress'); progress.type = 'range';
    progress.min = '0'; progress.max = String(DURATION); progress.step = '100'; progress.disabled = true;
    progress.setAttribute('aria-label', '短片播放位置');
    progress.addEventListener('input', () => {
      const resume = playing; stopTransport(); renderAt(progress.value);
      if (resume && elapsed < DURATION) startPlayback(false);
    });
    timeLabel = make('span', 'cinema-time');
    status = make('span', 'cinema-status'); status.setAttribute('role', 'status');
    controls.append(playButton, replayButton, progress, timeLabel, button('cinema-return', '返回游戏', dismiss));
    panel.append(screen, caption, controls, status);
    const pending = new Set(SHOTS.map(shot => shot.id)); let failed = false;
    function ready(shot) {
      if (token !== generation || !layer || failed) return;
      pending.delete(shot.id);
      if (!pending.size && loading) {
        loading = false; playButton.disabled = replayButton.disabled = progress.disabled = false; startPlayback(true);
      }
    }
    frames = SHOTS.map(shot => {
      const image = make('img', 'cinema-shot'); image.alt = shot.alt; image.draggable = false;
      image.width = 640; image.height = 448; image.dataset.shot = shot.id;
      image.addEventListener('load', () => ready(shot));
      image.addEventListener('error', () => {
        if (token !== generation || !layer) return;
        failed = true; loading = false; stopTransport();
        playButton.disabled = replayButton.disabled = progress.disabled = true;
        renderAt(elapsed); status.textContent = '画面载入失败，请关闭后重新打开。';
      });
      image.src = '/legacy/cinema/night-visit-v1/' + shot.id + '.png';
      screen.append(image); return image;
    });
    renderAt(0);
    frames.forEach((image, index) => { if (image.complete && image.naturalWidth > 0) ready(SHOTS[index]); });
    return true;
  }
  function open() { return prepare(mountFilm); }
  function close() {
    generation++;
    if(reel){reel.pause?.();reel.removeAttribute?.('src');reel.load?.();reel=null;storyOwner=null;}
    stopTransport(); hideMenu(); layer?.remove(); layer = panel = null;
    frames = []; caption = playButton = replayButton = progress = status = timeLabel = null;
    elapsed = 0; loading = false; returnFocus = null;
  }
  function dismiss() {
    const target = returnFocus || opener;
    close(); suppressReveal = true;
    try { if (target?.isConnected) target.focus(); } finally { suppressReveal = false; }
  }
  function profileChanged(event) {
    const value = event.detail?.profile || event.detail;
    if (!value || !Object.prototype.hasOwnProperty.call(value, 'account')) return;
    const next = String(value.account || '');
    if (next !== account) close(); account = next;
  }
  function escape(event) {
    if (event.key === 'Escape' && (layer || menu)) { event.preventDefault(); dismiss(); }
  }
  function init(config = {}) {
    options = {...options, ...config}; bindNews();
    if (!initialized) {
      initialized = true;
      account = String(root.BoxAPI?.getProfile?.()?.account || root.BoxGame?.profile?.account || '');
      root.addEventListener('box:profile', profileChanged);
      root.addEventListener('box:accountchanged', close);
      root.addEventListener('box:scenechange', close);
      root.addEventListener('box:scenechanged', close);
      root.addEventListener('pagehide', close);
      document.addEventListener('keydown', escape);
      document.addEventListener('pointerdown', outsideMenu);
    }
    return api;
  }
  const api = Object.freeze({init, open, toggleMenu, close, story, gallery, dismissStory, get visible() {return !!layer;}, get menuVisible() {return !!menu;}});
  root.BoxCinema = api;
})(window);
