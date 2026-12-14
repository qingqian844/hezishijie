const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const legacy=path.join(__dirname,'../public/legacy');
const source=fs.readFileSync(path.join(legacy,'local-voyage.js'),'utf8');

function setup(scene='dada',{reduced=false}={}){
  let now=0,time=5000,serial=0;
  const listeners={},timers=new Map(),intervals=new Map(),horns=[],sounds=[],landings=[];
  const body=new ElementRoot(),document={body,activeElement:body,createElement:tag=>new ElementRoot(tag),
    getElementById:id=>body.querySelector('#'+id)};
  function ElementRoot(tag){
    this.tag=tag;this.children=[];this.dataset={};this.events={};this.attrs={};this.hidden=false;
    this.style={setProperty(k,v){this[k]=v;}};this.className='';this.animations=[];this.content='';
    this.classList={
      add:name=>{this.classList.toggle(name,true);},remove:name=>{this.classList.toggle(name,false);},
      toggle:(name,on)=>{const all=new Set(this.className.split(/\s+/).filter(Boolean));if(on)all.add(name);else all.delete(name);this.className=[...all].join(' ');}
    };
    Object.defineProperties(this,{
      textContent:{get:()=>this.content+this.children.map(n=>n.textContent).join(''),set:text=>{this.replaceChildren();this.content=String(text);}},
      isConnected:{get:()=>this===body||Boolean(this.parent?.isConnected)}
    });
    this.setAttribute=(key,value)=>{this.attrs[key]=String(value);};
    this.append=(...items)=>{for(let n of items){if(typeof n==='string')n=Object.assign(new ElementRoot('text'),{content:n});n.parent=this;this.children.push(n);}};
    this.replaceChildren=(...items)=>{for(const n of this.children)n.parent=null;this.children=[];this.content='';this.append(...items);};
    this.remove=()=>{if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null;};
    this.contains=n=>this===n||this.children.some(c=>c.contains(n));
    this.all=()=>this.children.flatMap(c=>[c,...c.all()]);
    this.querySelectorAll=q=>this.all().filter(c=>q.startsWith('.')?c.className.split(/\s+/).includes(q.slice(1)):q[0]==='#'?c.id===q.slice(1):c.tag===q.split(':')[0]);
    this.querySelector=q=>this.querySelectorAll(q)[0]||null;
    this.addEventListener=(type,fn)=>{(this.events[type]??=[]).push(fn);};
    this.fire=(type,options={})=>{for(const fn of this.events[type]||[])fn({target:this,stopPropagation(){},preventDefault(){},...options});};
    this.click=()=>this.fire('click');this.focus=()=>{document.activeElement=this;this.fire('focus');};
    this.animate=frames=>this.animations.push(frames);
  }
  const node=(id,root)=>{const n=new ElementRoot('div');n.id=id;root.append(n);return n;};
  const map=node('mapContainer',body);
  for(const id of ['dadaSea','dadaMin','dadaHorn','dada'])node(id,map);
  const profile={account:'101',scene,server:1};
  const window={BoxAPI:{getProfile:()=>profile},BoxScenes:{current:scene},
    BoxGame:{closePanels(){},stop(){}},BoxQuay:{land:id=>{landings.push(id);return true;}},
    BoxOnline:{ready:true,soundHorn:id=>{horns.push(id);return true;}},
    BoxAudio:{playEffect:id=>sounds.push(id)},matchMedia:()=>({matches:reduced}),
    addEventListener:(type,fn)=>{listeners[type]=fn;}};
  const bind=table=>(fn,ms)=>{table.set(++serial,{fn,ms});return serial;};
  vm.runInNewContext(source,{window,document,performance:{now:()=>now},setTimeout:bind(timers),clearTimeout:id=>timers.delete(id),
    setInterval:bind(intervals),clearInterval:id=>intervals.delete(id)});
  listeners['box:scenechanged']();
  const {receive,handleHotspot:tap}=window.BoxVoyage;
  const state={id:125000,departure:125000,arrival:425000,deadline:425000,horns:0,shipHp:100,monsterHp:100};
  const send=(phase,patch={},scope={})=>receive({server:1,scene,...scope,state:{...state,serverTime:time++,phase,...patch}});
  return {map,document,profile,window,horns,sounds,landings,timers,intervals,emit:(e,p)=>listeners[e](p),
    tick:ms=>{now+=ms;for(const {fn} of intervals.values())fn();},tap,send,find:q=>map.querySelector(q)};
}

test('the instrument opens the parchment, focus returns, and changing a hint cannot cause a landing',()=>{
  const f=setup(),{send,tap,find}=f;
  send('boarding',{deadline:125000});assert.equal(find('#dadaMin').textContent,'2');
  find('#dadaSea').focus();assert.equal(tap('dadaSea'),true);
  const chart=find('.voyage-island-map');assert.match(chart.src,/island-chart/);
  assert.equal(f.document.activeElement,find('.voyage-close'));chart.onload();
  for(const [name,word] of [['.trees','救生圈'],['.wings','手柄'],['.island','海滩']]){
    find(name).click();assert.ok(find('.voyage-chart-hint').textContent.includes(word));
  }
  assert.deepEqual(f.landings,[]);
  find('.voyage-sheet').fire('keydown',{key:'Escape'});assert.equal(find('.voyage-sheet'),null);
  assert.equal(f.document.activeElement,find('#dadaSea'));
  tap('dadaMin');chart.onerror();assert.ok(find('.voyage-island-map'));
  find('.voyage-island-map').onerror();assert.ok(find('.voyage-chart'));
  find('.voyage-close').click();find('.voyage-helm').click();
  assert.equal(f.map.querySelectorAll('.voyage-stamp').length,4);
  send('sailing',{serverTime:125000});assert.equal(find('#dadaMin').textContent,'5');
  send('warning',{serverTime:175000});assert.equal(find('.voyage-sheet'),null);
});

test('late chart, warning and defeat callbacks cannot reopen a hidden cue or another voyage',()=>{
  const {tap,find,send,landings,emit,intervals,timers}=setup();
  send('sailing');tap('dadaSea');const chart=find('.voyage-island-map');
  send('warning');chart.onerror();assert.equal(find('.voyage-sheet'),null);
  const cue=find('.voyage-cue');assert.equal(cue.hidden,true);assert.match(cue.src,/warning/);
  assert.match(find('.voyage-poster').textContent,/团结起来/);
  find('.voyage-poster').querySelector('button').click();cue.onload();
  assert.equal(find('.voyage-poster').hidden,true);assert.equal(find('.voyage-whirlpool'),null);
  send('warning');assert.equal(find('.voyage-poster').hidden,true);
  send('battle');assert.equal(find('.voyage-cue'),null);assert.match(find('.voyage-talk').textContent,/口水/);
  send('lost',{deadline:19000,shipHp:0});
  const defeat=find('.voyage-cue');cue.onload();assert.equal(find('.voyage-whirlpool'),null);
  assert.match(defeat.src,/defeat/);assert.equal(timers.size,0);
  send('lost',{serverTime:14500,deadline:19000,shipHp:0});
  assert.equal(find('.voyage-poster').hidden,true);assert.match(find('.voyage-talk').textContent,/还太嫩/);
  send('arrived',{serverTime:19000,destination:'matou'});send('arrived',{serverTime:19999,destination:'matou'});
  assert.deepEqual(landings,['matou']);emit('box:logout');defeat.onload();
  assert.equal(find('.voyage-layer'),null);assert.equal(intervals.size,0);assert.equal(timers.size,0);
});

test('fleet echoes move the lever, never count a second blow; stale or offline updates cannot change the battle',()=>{
  const {tick,send,tap,find,horns,sounds,landings,window}=setup();
  const turn=()=>find('.voyage-handle').animations.length;
  send('warning');find('.voyage-cue').onload();assert.ok(find('.voyage-whirlpool'));
  tap('dadaHorn');assert.equal(turn(),0);
  send('battle');tap('dadaHorn');tap('dadaHorn');assert.equal(turn(),1);assert.deepEqual(horns,[125000]);
  send('battle',{horns:1,monsterHp:99});assert.equal(turn(),1);
  tick(1100);send('battle',{horns:11,monsterHp:82,shipHp:60});assert.equal(turn(),2);
  assert.equal(find('.voyage-glass').dataset.cracks,'1');assert.equal(find('.red').attrs['aria-valuenow'],'82');
  assert.equal(find('.voyage-talk').dataset.voice,'angry');
  assert.deepEqual(sounds,['ship-horn']);assert.equal(horns.length,1);
  send('arrived',{id:123,destination:'beach'});send('lost',{serverTime:2});send('lost',{}, {server:2});
  assert.equal(find('.voyage-layer').dataset.phase,'battle');assert.deepEqual(landings,[]);
  tick(5600);assert.equal(find('.voyage-disembark').hidden,false);tap('dadaHorn');assert.equal(horns.length,1);
  send('battle',{shipHp:20,horns:11});assert.equal(find('.voyage-glass').dataset.cracks,'2');
  window.BoxOnline.ready=false;tap('dadaHorn');assert.equal(horns.length,1);
  window.BoxOnline.ready=true;tap('dadaHorn');assert.equal(horns.length,2);
  send('won',{shipHp:20,horns:60});assert.equal(find('.voyage-fight').hidden,true);
  assert.equal(find('.voyage-disembark').hidden,true);send('arrived',{destination:'beach'});assert.deepEqual(landings,['beach']);
});

test('no animation preference, asset failures and page restoration preserve controls',()=>{
  const {tap,find,send,emit,intervals,horns}=setup('dada',{reduced:true});
  send('battle');tap('dadaHorn');assert.equal(horns.length,1);assert.equal(find('.voyage-handle').animations.length,0);
  find('.voyage-captain').click();assert.equal(find('.voyage-talk').dataset.voice,'sailor');
  tap('dadaSea');const stale=find('.voyage-island-map');
  emit('pagehide');emit('pageshow',{persisted:true});stale.onerror();
  assert.equal(intervals.size,1);assert.equal(find('.voyage-sheet'),null);
  send('lost',{deadline:25000});assert.match(find('.voyage-poster').textContent,/战斗失败/);
  assert.equal(find('.voyage-poster').hidden,false);
});

test('no remote art: every voyage clip has the intended local frames and dimensions',()=>{
  const clips={'kraken-port':[114,82],'kraken-arm':[14*102,74],'kraken-eye':[14*36,10],'kraken-curl':[10*104,70],
    'kraken-tip':[10*54,16],'kraken-avatar':[92,92],watch:[92,112],'island-chart':[588,416],warning:[600,386],defeat:[600,392],whirlpool:[26*158,58]};
  const style=fs.readFileSync(path.join(legacy,'local-voyage.css'),'utf8');
  for(const [name,size] of Object.entries(clips)){
    const f=fs.readFileSync(path.join(legacy,'UI/voyage',name+'-v1.webp'));
    assert.equal(f.toString('ascii',8,16),'WEBPVP8 ');
    assert.deepEqual([f.readUInt16LE(26)&16383,f.readUInt16LE(28)&16383],size,name);
    assert.ok((source+style).includes(name),name);
  }
  assert.match(style,/@media\(prefers-reduced-motion:reduce\)[\s\S]*\.voyage-whirlpool\{display:none/);
});
