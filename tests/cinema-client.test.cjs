const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const source = fs.readFileSync(path.join(__dirname, '../public/legacy/local-cinema.js'), 'utf8');
const TITLE = '夜访短片（片段重建）';
function setup({reduced = false} = {}) {
  let document;
  const descend = node => node.children.flatMap(child => [child, ...descend(child)]);
  function matches(node, selector) {
    return selector.split(',').some(part => {
      part = part.trim();
      if (part.startsWith('#')) return node.id === part.slice(1);
      if (part.startsWith('.')) return node.className.split(/\s+/).includes(part.slice(1));
      if (part.endsWith(':not(:disabled)')) return node.tagName === part.split(':')[0] && !node.disabled;
      return node.tagName === part;
    });
  }
  class Element {
    constructor(tag) {this.tagName = tag; this.id = ''; this.className = ''; this.children = []; this.parent = null; this.events = {}; this.attributes = {}; this.dataset = {}; this.style = {}; this.isConnected = false; this._text = ''; this.disabled = false; this.hidden = false; this.complete = false; this.naturalWidth = 0;}
    connect(value) {this.isConnected = value; this.children.forEach(child => child.connect(value));}
    append(...nodes) {for (const node of nodes) {node.parent = this; node.connect(this.isConnected); this.children.push(node);}}
    remove() {if (this.parent) this.parent.children = this.parent.children.filter(node => node !== this); this.parent = null; this.connect(false);}
    contains(node) {return node === this || descend(this).includes(node);}
    get textContent() {return this._text + this.children.map(node => node.textContent).join('');}
    set textContent(value) {this.children.forEach(child => child.remove()); this.children = []; this._text = String(value);}
    setAttribute(name, value) {this.attributes[name] = String(value);}
    getAttribute(name) {return this.attributes[name] ?? null;}
    addEventListener(name, callback) {(this.events[name] ??= new Set()).add(callback);}
    removeEventListener(name, callback) {this.events[name]?.delete(callback);}
    querySelectorAll(selector) {return descend(this).filter(node => matches(node, selector));}
    querySelector(selector) {return this.querySelectorAll(selector)[0] || null;}
    fire(name, detail = {}) {const event = {target:this, key:'', relatedTarget:null, preventDefault() {this.prevented = true;}, stopPropagation() {this.stopped = true;}, ...detail}; for (const callback of [...(this.events[name] || [])]) callback(event); return event;}
    focus() {const old = document.activeElement; document.activeElement = this; if (old !== this) this.fire('focus', {relatedTarget:old});}
    click() {if (!this.disabled) this.fire('click');}
  }
  const body = new Element('body'); body.connect(true);
  const news = new Element('div'); news.id = 'openNews'; const priorClick = () => 'old archive'; news.onclick = priorClick; body.append(news);
  const listeners = new Map(), documentListeners = new Map(), timers = new Map(), rafs = new Map();
  let serial = 0, time = 0, closes = 0, stops = 0, archives = 0;
  let profile = {account:'cinema-one', coins:99, revision:7, inventory:{caps:[]}, missions:{}};
  const add = (bag, name, callback) => {if (!bag.has(name)) bag.set(name, new Set()); bag.get(name).add(callback);};
  document = {body, activeElement:news, createElement:tag => new Element(tag), getElementById:id => body.querySelector('#' + id), querySelector:selector => body.querySelector(selector), addEventListener:(name, callback) => add(documentListeners, name, callback)};
  const context = {document, console, matchMedia:() => ({matches:reduced}),
    setTimeout(callback, ms) {const id = ++serial; timers.set(id, {callback, at:time + ms}); return id;}, clearTimeout:id => timers.delete(id),
    requestAnimationFrame(callback) {const id = ++serial; rafs.set(id, callback); return id;}, cancelAnimationFrame:id => rafs.delete(id),
    addEventListener:(name, callback) => add(listeners, name, callback),
    fetch() {throw Error('Cinema must not fetch');}, localStorage:{getItem() {throw Error('No saved movie state');}, setItem() {throw Error('No economic or saved movie writes');}},
    BoxAPI:{getProfile:() => profile, request() {throw Error('No cinema API requests');}}, BoxGame:{profile}};
  context.window = context; vm.runInNewContext(source, context);
  const api = context.BoxCinema;
  api.init({closePanels:() => {closes++; api.close();}, stop:() => {stops++; api.close();}, openArchive:() => archives++});
  function emit(name, detail) {for (const callback of listeners.get(name) || []) callback({detail});}
  function frame(timestamp) {time = timestamp; const callbacks = [...rafs.values()]; rafs.clear(); callbacks.forEach(callback => callback(timestamp));}
  function advance(ms) {time += ms; for (const [id, timer] of [...timers]) if (timer.at <= time) {timers.delete(id); timer.callback();}}
  const get = selector => body.querySelector(selector);
  const all = selector => body.querySelectorAll(selector);
  const button = label => all('button').find(node => node.getAttribute('aria-label') === label);
  const load = () => all('.cinema-shot').forEach(image => {image.complete = true; image.naturalWidth = 640; image.fire('load');});
  return {api, context, document, news, priorClick, listeners, documentListeners, timers, rafs, get, all, button, load, frame, advance, emit,
    adopt(value) {profile = value; emit('box:profile', value);}, key(key) {for (const callback of documentListeners.get('keydown') || []) callback({key, preventDefault() {}});},
    get counts() {return {closes, stops, archives};}, get profile() {return profile;}, open() {api.open(); load(); frame(time);}};
}
test('init preserves the integrating NEWS onclick and installs each lifecycle listener once', () => {
  const x = setup(); x.api.init({}); x.api.init({});
  assert.equal(x.news.onclick, x.priorClick);
  assert.equal(x.news.events.mouseenter.size, 1); assert.equal(x.documentListeners.get('keydown').size, 1);
  assert.ok([...x.listeners.values()].every(listeners => listeners.size === 1));
  assert.equal(Object.isFrozen(x.api), true);
});
test('hover opens only the three native menu entries, with delayed leave and safe transfer to menu', () => {
  const x = setup(); x.news.fire('mouseenter');
  assert.equal(x.api.menuVisible, true); assert.equal(x.api.visible, false);
  assert.deepEqual(x.all('.cinema-news-item').map(node => node.dataset.entry), ['book','castle','popcorn']);
  assert.deepEqual(x.counts, {closes:0, stops:0, archives:0});
  x.news.fire('mouseleave'); assert.equal(x.timers.size, 1); x.advance(179); assert.equal(x.api.menuVisible, true);
  x.get('#cinemaNewsMenu').fire('mouseenter'); assert.equal(x.timers.size, 0); x.advance(500); assert.equal(x.api.menuVisible, true);
  x.news.fire('mouseleave', {relatedTarget:x.button(TITLE)}); assert.equal(x.timers.size, 0);
  x.get('#cinemaNewsMenu').fire('mouseleave'); x.advance(180); assert.equal(x.api.menuVisible, false);
});
test('keyboard menu choices focus real buttons and dismissal does not reopen through NEWS focus', () => {
  const x = setup(); const event = x.news.fire('keydown', {key:'ArrowDown'});
  assert.equal(event.prevented, true); assert.equal(x.document.activeElement, x.button('往期盒报'));
  x.get('#cinemaNewsMenu').fire('keydown', {key:'End'}); assert.equal(x.document.activeElement, x.button(TITLE));
  x.get('#cinemaNewsMenu').fire('keydown', {key:'Escape'});
  assert.equal(x.api.menuVisible, false); assert.equal(x.document.activeElement, x.news); assert.equal(x.timers.size, 0);
});
test('mouseenter then NEWS click pins the already open menu; a second click closes it', () => {
  const x = setup(); x.news.fire('mouseenter'); assert.equal(x.api.menuVisible, true);
  assert.equal(x.api.toggleMenu(), true); assert.equal(x.api.menuVisible, true);
  x.news.fire('mouseleave'); assert.equal(x.timers.size, 0);
  assert.equal(x.api.toggleMenu(), false); assert.equal(x.api.menuVisible, false);
  x.news.focus(); x.news.fire('focus'); assert.equal(x.api.menuVisible, true);
  x.api.toggleMenu(); const selected = x.button(TITLE).fire('click'); assert.equal(selected.stopped, true); assert.equal(x.api.visible, true);
  x.api.close(); x.news.fire('mouseenter'); x.api.toggleMenu();
  for (const callback of x.documentListeners.get('pointerdown')) callback({target:x.document.body});
  assert.equal(x.api.menuVisible, false); assert.equal(x.api.visible, false);
});
test('book delegates to the existing archive; castle now opens the six stories without modifying a save', () => {
  const x = setup(), before = JSON.stringify(x.profile); x.api.toggleMenu(); x.button('往期盒报').click();
  assert.deepEqual(x.counts, {closes:1, stops:1, archives:1}); assert.equal(x.api.visible, false); assert.equal(x.api.menuVisible, false);
  x.api.toggleMenu(); x.button('盒子电影院').click();
  assert.equal(x.api.visible, true); assert.equal(x.get('#cinemaLayer').dataset.mode, 'gallery');
  assert.equal(x.all('.cinema-story-card').length,6); assert.equal(x.all('.cinema-shot').length, 0);
  assert.equal(JSON.stringify(x.profile), before); x.button('返回游戏').click(); assert.equal(x.api.visible, false);
});
test('closePanels and stop self-close callbacks finish before the film DOM is created', () => {
  const x = setup(); x.api.toggleMenu(); x.button(TITLE).click();
  assert.deepEqual(x.counts, {closes:1, stops:1, archives:0}); assert.equal(x.api.visible, true); assert.equal(x.api.menuVisible, false);
  assert.equal(x.get('#cinemaLayer').dataset.playback, 'loading'); assert.equal(x.rafs.size, 0);
  const images = x.all('.cinema-shot'); images.slice(0, 5).forEach(image => image.fire('load')); assert.equal(x.rafs.size, 0);
  images[5].fire('load'); assert.equal(x.get('#cinemaLayer').dataset.playback, 'playing'); assert.equal(x.rafs.size, 1);
});
test('the 20-second observed order ends on the flip still without further frames or invented captions', () => {
  const x = setup(), before = JSON.stringify(x.profile); x.open();
  const layer = x.get('#cinemaLayer'); assert.equal(layer.dataset.shot, 'castle');
  assert.equal(x.get('.cinema-subtitle').textContent, '爸爸妈妈天天让我学贵族礼仪，学弹钢琴，累死我了。');
  for (const [at, shot] of [[4000,'village'],[10000,'milk-house'],[12000,'window-close'],[16000,'climb'],[18000,'flip'],[20000,'flip']]) {
    x.frame(at); assert.equal(layer.dataset.shot, shot); assert.equal(x.all('.cinema-shot').filter(image => !image.hidden).length, 1);
  }
  assert.equal(layer.dataset.playback, 'ended'); assert.equal(x.get('.cinema-subtitle').textContent, '');
  assert.equal(x.get('.cinema-status').textContent, '片段结束'); assert.equal(x.rafs.size, 0); assert.equal(x.timers.size, 0);
  assert.equal(JSON.stringify(x.profile), before); assert.ok(x.button('重播短片'));
});
test('pause freezes the visible frame, pose, subtitle and progress; resume and replay are deterministic', () => {
  const x = setup(); x.open(); const initial = x.all('.cinema-shot')[0].style.transform;
  x.frame(2500); x.button('暂停短片').click();
  const frozen = [x.all('.cinema-shot')[0].style.transform, x.get('.cinema-subtitle').textContent, x.get('.cinema-progress').value];
  assert.equal(x.rafs.size, 0); x.frame(12500); assert.deepEqual([x.all('.cinema-shot')[0].style.transform, x.get('.cinema-subtitle').textContent, x.get('.cinema-progress').value], frozen);
  x.button('播放短片').click(); x.frame(13000); x.frame(14500); assert.equal(x.get('#cinemaLayer').dataset.shot, 'village');
  x.button('从头重播').click(); assert.equal(x.get('.cinema-progress').value, '0'); assert.equal(x.get('#cinemaLayer').dataset.shot, 'castle');
  assert.equal(x.all('.cinema-shot')[0].style.transform, initial); assert.equal(x.rafs.size, 1);
});
test('seeking samples the same pose and reduced motion retains the six pictures without transforms', () => {
  const x = setup(); x.open(); x.button('暂停短片').click(); const slider = x.get('.cinema-progress');
  slider.value = '15000'; slider.fire('input'); const pose = x.all('.cinema-shot')[3].style.transform;
  slider.value = '3000'; slider.fire('input'); slider.value = '15000'; slider.fire('input');
  assert.equal(x.get('#cinemaLayer').dataset.shot, 'window-close'); assert.equal(x.all('.cinema-shot')[3].style.transform, pose); assert.equal(x.rafs.size, 0);
  const reduced = setup({reduced:true}); reduced.open(); reduced.frame(15000);
  assert.equal(reduced.all('.cinema-shot')[3].style.transform, 'none'); assert.equal(reduced.get('#cinemaLayer').dataset.shot, 'window-close');
});
test('a canceled animation callback cannot steal a resumed or restarted transport', () => {
  const x = setup(); x.open(); const oldPauseFrame = [...x.rafs.values()][0];
  x.button('暂停短片').click(); x.button('播放短片').click(); const resumed = [...x.rafs.keys()][0];
  oldPauseFrame(19000); assert.equal(x.rafs.has(resumed), true); assert.equal(x.get('.cinema-progress').value, '0');
  const oldReplayFrame = [...x.rafs.values()][0]; x.button('从头重播').click(); const replayed = [...x.rafs.keys()][0];
  oldReplayFrame(19000); assert.equal(x.rafs.has(replayed), true); assert.equal(x.get('.cinema-progress').value, '0');
});
test('close, Escape, pagehide, scene and account changes remove both DOM and pending transports', () => {
  const exits = [x => x.api.close(), x => x.key('Escape'), x => x.emit('pagehide'), x => x.emit('box:scenechange'), x => x.emit('box:scenechanged'), x => x.adopt({account:x.profile.account === 'cinema-two' ? 'cinema-one' : 'cinema-two'}), x => x.emit('box:accountchanged')];
  for (const exit of exits) {
    const x = setup(); x.open(); const stale = [...x.rafs.values()][0]; exit(x); stale(18000);
    assert.equal(x.api.visible, false); assert.equal(x.get('#cinemaLayer'), null); assert.equal(x.rafs.size, 0); assert.equal(x.timers.size, 0);
    x.news.fire('mouseenter'); x.news.fire('mouseleave'); exit(x); assert.equal(x.api.menuVisible, false); assert.equal(x.get('#cinemaNewsMenu'), null); assert.equal(x.timers.size, 0);
  }
});
test('a failed integration callback cannot leave a partially open movie', () => {
  const x = setup(); x.api.init({closePanels:() => {x.api.close(); throw Error('panel failure');}});
  assert.throws(() => x.api.open(), /panel failure/); assert.equal(x.api.visible, false); assert.equal(x.api.menuVisible, false);
  assert.equal(x.get('#cinemaLayer'), null); assert.equal(x.rafs.size, 0); assert.equal(x.timers.size, 0);
});
test('same-account revisions keep playback, and stale load/frame callbacks cannot affect a reopened player', () => {
  const x = setup(); x.open(); x.adopt({...x.profile, revision:8}); assert.equal(x.api.visible, true);
  const staleFrame = [...x.rafs.values()][0], oldImages = x.all('.cinema-shot');
  x.api.close(); x.open(); const nextFrame = [...x.rafs.keys()][0]; staleFrame(19000); oldImages.forEach(image => image.fire('error'));
  assert.equal(x.get('#cinemaLayer').dataset.shot, 'castle'); assert.equal(x.get('#cinemaLayer').dataset.playback, 'playing'); assert.equal(x.rafs.has(nextFrame), true);
});
test('failed pictures stop playback and closing invalidates late load callbacks', () => {
  const x = setup(); x.api.open(); const images = x.all('.cinema-shot'); images[0].fire('error'); images.forEach(image => image.fire('load'));
  assert.match(x.get('.cinema-status').textContent, /载入失败/); assert.equal(x.rafs.size, 0); assert.equal(x.get('.cinema-play').disabled, true);
  x.api.close(); images.forEach(image => image.fire('load')); assert.equal(x.api.visible, false); assert.equal(x.rafs.size, 0);
});
test('film keyboard trapping and pointer handling prevent movement events escaping the overlay', () => {
  const x = setup(); x.open(); const layer = x.get('#cinemaLayer'), panel = x.get('.cinema-panel');
  assert.equal(layer.fire('pointerdown').stopped, true); assert.equal(layer.fire('click').stopped, true);
  const event = layer.fire('keydown', {key:'Tab', target:panel}); assert.equal(event.prevented, true); assert.equal(x.document.activeElement, x.button('关闭短片窗口'));
  layer.fire('keydown', {key:' ', target:panel}); assert.equal(x.get('#cinemaLayer').dataset.playback, 'paused');
  layer.fire('keydown', {key:'Escape', target:panel}); assert.equal(x.api.visible, false); assert.equal(x.api.menuVisible, false);
});
test('frozen picture and menu bytes match their provenance and preserve the intended aspect ratio', () => {
  const base = path.join(__dirname, '../public/legacy/cinema');
  const provenance = JSON.parse(fs.readFileSync(path.join(base, 'night-visit-v1/provenance.json'), 'utf8'));
  assert.equal(provenance.originalMovieRecovered, false); assert.equal(provenance.originalAudioRecovered, false); assert.equal(provenance.runtimeDurationSeconds, 20);
  for (const asset of provenance.assets) {
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(base, 'night-visit-v1', asset.runtimeFile))).digest('hex'), asset.runtimeSha256);
    assert.deepEqual(asset.runtimeSize, [640,448]);
  }
  const menu = JSON.parse(fs.readFileSync(path.join(base, 'news-three-native-v1.provenance.json'), 'utf8'));
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(base, menu.runtimeFile))).digest('hex'), menu.runtimeSha256);
  const css = fs.readFileSync(path.join(__dirname, '../public/legacy/local-cinema.css'), 'utf8');
  assert.match(css, /#topBar #openNews > \.panel\{display:none!important\}/); assert.match(css, /width:640px!important;height:448px!important/);
});

test('story library only plays six local reels; the night reel follows its four cues and returns to the shelf',()=>{
 const x=setup(),before=JSON.stringify(x.profile);
 assert.equal(x.api.story('../not-film'),false);assert.equal(x.api.story('__proto__'),false);
 assert.equal(x.api.gallery(),true);
 const base=path.join(__dirname,'../public/legacy/cinema/stories');
 const create=x.document.createElement;
 x.document.createElement=tag=>Object.assign(create(tag),tag==='video'?{play(){return Promise.resolve()},pause(){}}:{});
 for(const item of x.all('.cinema-poster')){
   assert.match(item.src,/^\/legacy\/cinema\/stories\/[a-z]+-v1\.jpg$/);
   assert.ok(fs.statSync(path.join(base,path.basename(item.src))).size>1000);
   assert.ok(fs.statSync(path.join(base,path.basename(item.src).replace('.jpg','.mp4'))).size>50000);
 }
 x.button('嘎嘎夜访').click();
 const film=x.get('.cinema-recording');assert.match(film.src,/night-v1.mp4/);assert.ok(film.muted);
 for(const [time,re] of [[0,/钢琴/],[4,/走喽/],[7,/^$/],[11,/好多天/],[16,/歇一会/],[19,/^$/]]){
   film.error=null;film.currentTime=time;film.fire('timeupdate');assert.match(x.get('.cinema-story-sub').textContent,re);
 }
 film.fire('ended');assert.equal(x.all('.cinema-story-card').length,6);
 x.button('返回游戏').click();assert.equal(x.api.visible,false);assert.equal(before,JSON.stringify(x.profile));
});
test('skipping, stale playback events and scene changes cannot replace a new order or mission',()=>{
 const x=setup(),owner=x.document.body;
 assert.equal(x.api.story('straw',owner),true);
 const stale=x.get('.cinema-recording');
 assert.equal(x.api.story('applause',owner),false);
 x.button('跳过剧情').click();assert.equal(x.api.visible,false);
 assert.equal(x.api.story('applause',owner),true);
 stale.fire('ended');stale.fire('error');
 assert.match(x.get('.cinema-recording').src,/applause/);
 assert.equal(x.api.dismissStory(x.news),false);
 assert.equal(x.api.dismissStory(owner),true);
 assert.ok(x.api.story('cake',owner));x.emit('box:scenechanged',{id:'1'});assert.equal(x.api.visible,false);
 assert.equal(x.api.story('cotton',{isConnected:false}),false);
 assert.ok(x.api.story('cotton',owner));x.get('.cinema-recording').fire('error');
 assert.match(x.get('.cinema-story-sub').textContent,/跳过/);
 x.button('跳过剧情').click();assert.equal(x.api.visible,false);
});
