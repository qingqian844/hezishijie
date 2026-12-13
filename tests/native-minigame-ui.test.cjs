const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const project=path.resolve(__dirname,'..'),canvas=path.join(project,'public/legacy/canvas');
const uiSource=fs.readFileSync(path.join(canvas,'native-minigame-ui.js'),'utf8');
function harness(){
  const listeners=new Map(),windowListeners=new Map(),elements=new Map(),messages=[],claims=[],stored=new Map();
  let document,resolveClaim,rejectClaim;
  const context2d=new Proxy({}, {get:(target,key)=>target[key]||(()=>{}),set:(target,key,value)=>(target[key]=value,true)});
  class Element{
    constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.style={setProperty(){}};this.dataset={};this.attributes={};this.textContent='';this.disabled=false;this.isConnected=false;this.handlers={};this.classList={add(){}};}
    setAttribute(key,value){this.attributes[key]=String(value);}
    append(...children){for(const child of children){child.parent=this;child.isConnected=this.isConnected;this.children.push(child);}}
    appendChild(child){this.append(child);return child;}
    replaceChildren(...children){this.children=[];this.append(...children);}
    remove(){if(this.parent)this.parent.children=this.parent.children.filter(el=>el!==this);this.isConnected=false;}
    focus(){if(!this.disabled)document.activeElement=this;}
    click(){if(!this.disabled)return this.onclick?.({detail:1});}
    addEventListener(key,fn){this.handlers[key]=fn;}
    getContext(){return context2d;}
    matches(){return false;}
  }
  const body=new Element('body');body.isConnected=true;
  const el=id=>{if(!elements.has(id)){const value=new Element(['board','next'].includes(id)?'canvas':'div');value.isConnected=true;elements.set(id,value);}return elements.get(id);};
  document={body,activeElement:el('board'),hidden:false,createElement:tag=>new Element(tag),getElementById:el,
    querySelectorAll:()=>[],addEventListener:(key,fn,capture)=>{const all=listeners.get(key)||[];all.push({fn,capture});listeners.set(key,all);},
    removeEventListener:(key,fn,capture)=>listeners.set(key,(listeners.get(key)||[]).filter(row=>row.fn!==fn||row.capture!==capture))};
  const heziCoin={claimScore:score=>{claims.push(score);return new Promise((resolve,reject)=>{resolveClaim=resolve;rejectClaim=reject;});},msg:()=> '服务器未确认，本局奖励未保存。',sync(){}};
  const window={addEventListener:(key,fn)=>{const all=windowListeners.get(key)||[];all.push(fn);windowListeners.set(key,all);},heziCoin};
  const context=vm.createContext({window,document,heziCoin,console,Math,Number,Set,TypeError,Promise,performance:{now:()=>0},
    localStorage:{getItem:key=>stored.get(key)||null,setItem:(key,value)=>stored.set(key,String(value))},
    parent:{postMessage:(message,origin)=>messages.push({message,origin})},location:{origin:'http://local.test',href:'',reload(){messages.push({reload:true});}},
    requestAnimationFrame(){},setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){}});
  vm.runInContext(uiSource,context);
  return{window,document,context,elements,el,listeners,windowListeners,messages,claims,stored,
    resolve:coins=>resolveClaim({profile:{coins:1500},reward:{coins}}),reject:()=>rejectClaim(Error('offline'))};
}
const tick=()=>new Promise(setImmediate);
function tetris(){const h=harness();vm.runInContext(fs.readFileSync(path.join(canvas,'tetris/engine.js'),'utf8'),h.context);vm.runInContext(fs.readFileSync(path.join(canvas,'tetris/tetris.js'),'utf8'),h.context);return h;}
function catchbaozi(){
  const h=harness();h.window.innerWidth=1024;h.window.innerHeight=630;h.document.querySelector=selector=>h.el(selector.slice(1));
  h.context.$=()=>({css(){},attr(){}});h.context.Image=class{constructor(){this.width=10;this.height=10;this.complete=false;this.naturalWidth=0;}};
  h.context.Audio=class{play(){return Promise.resolve();}pause(){}};
  h.intervals=[];h.context.setInterval=fn=>(h.intervals.push(fn),h.intervals.length);
  vm.runInContext(fs.readFileSync(path.join(canvas,'catchbaozi/main.js'),'utf8'),h.context);return h;
}
test('native result displays current score and only response-confirmed reward; pending and failure do not fabricate coins',()=>{
  const h=harness(),ui=h.window.BoxMinigameUI,p=ui.showResult({score:137,summary:'消除了 2 行',pending:true});
  assert.equal(p.score.textContent,'137');assert.equal(p.summary.textContent,'消除了 2 行');assert.equal(p.reward.textContent,'');assert.equal(p.again.disabled,true);
  p.setError('服务器未确认，本局未保存。');assert.equal(p.reward.textContent,'');assert.equal(p.layer.dataset.phase,'error');assert.equal(p.again.disabled,false);
  p.setPending();p.setReward(0);assert.equal(p.reward.textContent,'本局奖励：0 盒币');assert.equal(p.status.textContent,'服务器已保存');
  assert.throws(()=>p.setReward('99'),/有效数值/);assert.throws(()=>ui.showResult({score:NaN}),/有效数值/);
  assert.equal(ui.current,p);assert.equal(p.score.textContent,'137');
});
test('stale panel updates cannot change a later round; pagehide removes listener and restores focus',()=>{
  const h=harness(),before=h.document.activeElement,ui=h.window.BoxMinigameUI,a=ui.showResult({score:8,pending:true}),b=ui.showResult({score:17,pending:true});
  assert.equal(a.closed,true);assert.equal(a.setReward(99),false);assert.equal(b.reward.textContent,'');assert.equal((h.listeners.get('keydown')||[]).length,1);
  h.windowListeners.get('pagehide')[0]();assert.equal(ui.current,null);assert.equal(b.closed,true);assert.equal((h.listeners.get('keydown')||[]).length,0);
  // The replaced dialog's disconnected button is never focused after closing.
  assert.notEqual(h.document.activeElement,a.again);assert.equal(before.isConnected,true);
});
test('buttons preserve restart/exit actions and pending exit waits; keyboard never leaks into game controls',async()=>{
  const h=harness(),ui=h.window.BoxMinigameUI;let again=0,exit=0,release;
  const p=ui.showResult({score:1,pending:true,onAgain:()=>again++,onExit:()=>{exit++;return new Promise(resolve=>release=resolve);}});
  p.again.click();assert.equal(again,0);const operation=p.exit.click();p.exit.click();assert.equal(exit,1);assert.equal(p.exit.disabled,true);
  release();await operation;assert.equal(p.closed,true);
  const q=ui.showResult({score:2,onAgain:()=>again++});let stopped=0,prevented=0;
  const key=(h.listeners.get('keydown')||[])[0].fn;key({key:' ',stopPropagation:()=>stopped++,preventDefault:()=>prevented++});
  assert.equal(stopped,1);assert.equal(prevented,0);q.again.click();assert.equal(again,1);assert.equal(q.closed,true);
});
test('Tetris end-game submits actual cleared lines once, shows engine score, waits before restart, and exits after settlement',async()=>{
  const h=tetris(),g=h.window.TetrisGame;h.el('start').click();g.score=321;g.lines=3;g.finish();g.finish();
  assert.deepEqual(h.claims,[3]);const panel=h.window.BoxMinigameUI.current;assert.equal(panel.score.textContent,'321');assert.equal(panel.summary.textContent,'消除了 3 行');assert.equal(h.el('overlay').style.display,'none');
  panel.again.click();assert.equal(g.status,'over');h.resolve(6);await tick();assert.equal(panel.reward.textContent,'本局奖励：6 盒币');
  panel.again.click();assert.equal(g.status,'playing');assert.equal(g.score,0);assert.equal(h.window.BoxMinigameUI.current,null);
  g.score=71;g.lines=1;const closing=h.el('quit').click();assert.deepEqual(h.claims,[3,1]);assert.equal(h.messages.length,0);
  h.resolve(2);await closing;assert.equal(h.messages.length,1);assert.equal(h.messages[0].message.type,'box-world-close-game');assert.equal(h.messages[0].origin,'http://local.test');
});
test('Tetris settlement rejection retains current score, displays unsaved status and allows real restart without local wallet writes',async()=>{
  const h=tetris(),g=h.window.TetrisGame;h.el('start').click();g.score=51;g.lines=1;g.finish();const p=h.window.BoxMinigameUI.current;
  h.reject();await tick();assert.equal(p.score.textContent,'51');assert.equal(p.reward.textContent,'');assert.equal(p.layer.dataset.phase,'error');assert.match(p.status.textContent,/未保存/);
  assert.equal(h.stored.has('box-world-profile'),false);p.again.click();assert.equal(g.status,'playing');assert.deepEqual(h.claims,[1]);
});
test('catchbaozi finish preserves score/life/time rules, claims once and uses actual saved coins before reload',async()=>{
  const h=catchbaozi();assert.equal(h.context.life,5);assert.equal(h.context.gameTime,120);h.context.fs=87;h.context.stop();h.context.stop();
  assert.deepEqual(h.claims,[87]);const p=h.window.BoxMinigameUI.current;assert.equal(p.score.textContent,'87');assert.equal(p.summary.textContent,'接到了 87 个包子');
  p.again.click();assert.equal(h.messages.length,0);h.resolve(1);await tick();assert.equal(p.reward.textContent,'本局奖励：1 盒币');
  p.again.click();assert.equal(h.messages[0].reload,true);assert.equal(h.context.life,5);assert.equal(h.context.gameTime,120);
});
test('native hearts reflect only explicit existing life values, use filled/empty frames and cannot create a counter for no-life games',()=>{
  const h=harness(),host=h.el('lives'),ui=h.window.BoxMinigameUI;assert.equal(ui.renderLives(host,5),false);assert.equal(host.children.length,0);
  assert.equal(ui.renderLives(host,5,5),true);assert.equal(host.children.filter(image=>image.dataset.state==='full').length,5);
  const slots=host.children.slice();ui.renderLives(host,2,5);assert.equal(host.children[0],slots[0]);assert.equal(host.children.filter(image=>image.dataset.state==='full').length,2);assert.equal(host.children.filter(image=>image.dataset.state==='empty').length,3);
  ui.renderLives(host,-1,5);assert.equal(host.children.filter(image=>image.dataset.state==='full').length,0);assert.equal(host.attributes['aria-label'],'剩余生命 0/5');
  assert.equal(ui.renderLives(host,undefined,5),false);assert.equal(ui.renderLives(null,5,5),false);
  const game=catchbaozi();assert.equal(game.context.life,5);assert.equal(game.el('catchHearts').children.length,5);
  game.context.jianche=()=>false;game.context.life=2;game.intervals[0]();
  assert.equal(game.el('catchHearts').children.filter(image=>image.dataset.state==='full').length,2);
  assert.equal(game.el('l').innerHTML,2);assert.equal(game.context.life,2);assert.equal(game.context.gameTime,120);
});
test('catchbaozi HUD covers baked full hearts at the actual 1024x630 canvas scale and zero life only draws empty states',()=>{
  const game=catchbaozi(),host=game.el('catchHearts'),sx=1024/1280,sy=630/788;
  assert.equal(parseFloat(host.style.left),104*sx);assert.equal(parseFloat(host.style.top),65*sy);
  assert.equal(parseFloat(host.style.width),142*sx);assert.equal(parseFloat(host.style.height),26*sy);
  assert.equal(host.style.backgroundColor,'#fef4ab');assert.equal(host.style.pointerEvents,'none');
  assert.equal(host.style.zIndex,'1');assert.equal(host.style.boxSizing,'border-box');
  const bakedBounds=[[108,69,129,87],[136,69,158,87],[164,70,186,87],[192,70,214,87],[220,70,242,87]];
  const left=parseFloat(host.style.left),top=parseFloat(host.style.top),right=left+parseFloat(host.style.width),bottom=top+parseFloat(host.style.height);
  for(const [x1,y1,x2,y2] of bakedBounds){assert.ok(left<x1*sx&&top<y1*sy&&right>x2*sx&&bottom>y2*sy);}
  assert.equal(parseFloat(host.children[0].style.width),23.5*sx);assert.equal(parseFloat(host.children[0].style.height),20.3*sy);
  game.context.jianche=()=>false;game.context.life=0;game.intervals[0]();
  assert.equal(host.children.length,5);assert.equal(host.children.filter(image=>image.dataset.state==='full').length,0);
  assert.equal(host.children.filter(image=>image.dataset.state==='empty').length,5);assert.equal(game.context.life,0);assert.equal(game.el('l').innerHTML,0);
  assert.equal(game.context.gameTime,120);assert.equal(game.context.roundEnded,true);assert.deepEqual(game.claims,[0]);
});
test('catchbaozi failure does not save fabricated reward; native exit waits for pending settlement',async()=>{
  const h=catchbaozi();h.context.fs=42;h.context.stop();const p=h.window.BoxMinigameUI.current,leaving=p.exit.click();assert.equal(h.messages.length,0);
  h.reject();await leaving;assert.equal(p.reward.textContent,'');assert.match(p.status.textContent,/未保存/);assert.equal(p.closed,true);
  assert.equal(h.messages.length,1);assert.equal(h.messages[0].message.type,'box-world-close-game');assert.equal(h.stored.has('box-world-profile'),false);
});
test('original blue panel and buttons have provenance hashes and no baked dynamic values; all native CSS asset paths exist',()=>{
  const folder=path.join(project,'public/legacy/UI/native/minigame'),manifest=JSON.parse(fs.readFileSync(path.join(folder,'provenance.json'),'utf8'));
  assert.equal(manifest.aiGenerated,false);assert.deepEqual(manifest.panel.removedPlacements.map(row=>row.id),['90','94','98']);
  const raw=fs.readFileSync(path.join(folder,'result-panel.svg'),'utf8');assert.doesNotMatch(raw,/txt_thisScore|txt_iq|txt_eq|btn_again|btn_nogame/);
  for(const asset of [manifest.panel,...manifest.hearts])assert.match(fs.readFileSync(path.join(folder,asset.file),'utf8'),/^<\?xml[^>]+encoding=['"]utf-8['"]/i);
  for(const asset of [manifest.panel,...manifest.buttons,...manifest.hearts])assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(folder,asset.file))).digest('hex'),asset.sha256);
  const css=fs.readFileSync(path.join(canvas,'native-minigame-ui.css'),'utf8');for(const match of css.matchAll(/url\('([^']+)'\)/g))assert.equal(fs.existsSync(path.resolve(canvas,match[1])),true,match[1]);
  const html=fs.readFileSync(path.join(canvas,'tetris/index.html'),'utf8');assert.ok(html.indexOf('native-minigame-ui.js')<html.indexOf('tetris.js'));
});
