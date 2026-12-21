const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('public/legacy/local-world-atlas.js','utf8');

function setup(){
  let focus;const nodes={},loads=[],stations=[],origins=[];
  class Element {
    constructor(tag){this.tag=tag;this.handlers={};this.attributes={};this.children=[];this.style={};}
    setAttribute(k,v){this.attributes[k]=String(v);}
    appendChild(el){this.children.push(el);if(el.id)nodes[el.id]=el;}
    addEventListener(name,fn){this.handlers[name]=fn;}
    focus(){focus=this;}
    select(){this.selected=true;}
    emit(name,key){
      return this.handlers[name]({key,preventDefault(){this.defaultPrevented=true;},stopPropagation(){}});
    }
  }
  Element.prototype.remove=function(){this.removed=true;};
  Element.prototype.replaceChildren=function(){this.children=[];};
  Object.defineProperty(Element.prototype,'classList',{get(){return this.classes??=new Set();}});
  // Add DOM-style removal on this fixture only.
  const classes=e=>{e.classList.remove=k=>e.classList.delete(k);e.classList.contains=k=>e.classList.has(k);return e;};
  nodes.worldMap=new Element('div');nodes.worldMapName=new Element('div');classes(nodes.worldMap);
  const window={
    BoxScenes:{current:'farm',name:'农场',load(id){loads.push(id);},async prepare(id){assert.equal(id,'1');}},
    BoxGame:{profile:{server:2,account:'10'},stop(){},openFrame(path){loads.push(path);}},
    BoxSocial:{goHome(options){origins.push(options.scene);}},
    BoxOnline:{sceneEpoch:'1:2',room:{server:2},ready:true,async switchStation(n){stations.push(n);}},
    BoxLoading:{async run({prepare}){await prepare({signal:{aborted:false}});}}
  };
  const document={getElementById:id=>nodes[id],createElement:tag=>new Element(tag)};
  const listeners=new Map();
  window.addEventListener=(key,fn)=>listeners.set(key,fn);
  window.removeEventListener=(key,fn)=>{if(listeners.get(key)===fn)listeners.delete(key);};
  window.event=key=>listeners.get(key)?.();
  window.mountDoor=id=>nodes[id]=classes(new Element('div'));
  vm.runInNewContext(source,{window,document,setTimeout:()=>1,clearTimeout(){}});
  const {mapStationInput:field,mapStationNumber:toggle,mapStationForm:menu,mapStationNotice:notice,mapShortcuts:shortcuts}=nodes;
  const open=()=>toggle.emit('click'),send=n=>{field.value=String(n);return menu.emit('submit');};
  return {window,atlas:window.BoxWorldAtlas,nodes,open,send,focus:()=>focus,field,toggle,menu,notice,shortcuts,loads,stations,origins};
}
test('the map ticket expands, validates, accepts a padded number, and resets with the map',async()=>{
  const e=setup();e.atlas.mount();assert.equal(e.nodes.worldMap.children.length,3);
  assert.equal(e.toggle.textContent,'2号站台');assert.equal(e.nodes.worldMapName.attributes['data-place'],'你在农场');
  assert.ok(e.menu.hidden);e.open();assert.equal(e.focus(),e.field);assert.equal(e.toggle.attributes['aria-expanded'],'true');
  for(const bad of ['','0','-1','3e1','02','121','0.5','厂','0005']){
    await e.send(bad);assert.equal(e.stations.length,0);assert.ok(e.notice.textContent);
  }
  e.window.BoxOnline.ready=false;await e.send(4);assert.match(e.notice.textContent,/连接/);e.window.BoxOnline.ready=true;
  e.nodes.mapStation.emit('keydown','Escape');assert.ok(e.menu.hidden);assert.equal(e.focus(),e.toggle);
  assert.equal(e.field.value,'');e.open();await e.send('001');assert.deepEqual(e.stations,[1]);assert.ok(!e.atlas.busy);
  e.window.BoxGame.profile.server=1;e.atlas.refresh();assert.equal(e.toggle.textContent,'1号站台');
  e.atlas.fold();assert.equal(e.toggle.attributes['aria-expanded'],'false');
});
test('dialog is single-flight and will not send an obsolete trip after closing or changing users or rooms',async()=>{
  for(const reason of ['closed','rejoin','account','failure','server','success']){
    const e=setup();e.open();let resume;
    e.window.BoxScenes.prepare=()=>new Promise(r=>{resume=r;});
    const trip=e.send(120);assert.ok(e.atlas.busy);assert.ok(e.toggle.disabled);
    await e.send(119);e.shortcuts.children[1].emit('click');assert.equal(e.origins.length,0);
    if(reason==='closed')e.atlas.fold();
    if(reason==='rejoin')e.window.BoxOnline.sceneEpoch='2:5';
    if(reason==='account')e.window.BoxGame.profile.account='11';
    if(reason==='failure')e.window.BoxOnline.switchStation=async()=>{throw Error('请稍后重试');};
    if(reason==='server')e.window.BoxOnline.ready=false;
    resume();await trip;
    assert.equal(e.atlas.busy,false);assert.equal(e.toggle.disabled,false);
    assert.deepEqual(e.stations,reason==='success'?[120]:[]);
    if(reason==='failure')assert.match(e.notice.textContent,/重试/);
  }
});
test('five routes use the personal destination even while visiting; boat and hidden map cannot navigate',()=>{
  const e=setup();
  assert.deepEqual(e.shortcuts.children.map(b=>b.textContent),['盒子屋','农场','精灵小屋','跑跑车库','隐卫道场']);
  const all=()=>e.shortcuts.children.forEach(b=>b.emit('click'));
  e.window.BoxScenes.current='dada';all();e.open();assert.equal(e.menu.hidden,true);
  e.window.BoxScenes.current='farm';e.nodes.worldMap.style.display='none';all();
  e.nodes.worldMap.style.display='block';all();
  assert.deepEqual(e.origins,['mushroom1','farm','spiritRoom','garage']);
  assert.deepEqual(e.loads,['meditationRoom']);
  e.nodes.worldAtlasEntry.emit('click');assert.equal(e.loads.at(-1),'world-atlas/index.html');
});

function intel(scene='1'){
  const e=setup(),{window:w,nodes:n}=e,g=w.BoxGame,s=w.BoxScenes;
  s.scenes=JSON.parse(fs.readFileSync('public/legacy/local-scenes.js','utf8').match(/const SCENES = (.*);/)[1]);
  s.assetFor=id=>s.scenes[id].background.src;
  const enter=id=>{
    s.current=id;s.name=s.scenes[id].name;
    for(const door of [...Object.keys(s.scenes[id].doors),...s.scenes[id].ops.filter(o=>o.glint).map(o=>o.id)])w.mountDoor(door);
    w.event('box:scenechanged');
  };
  enter(scene);
  const trips=[];
  g.handbookAction=key=>{assert.equal(key,'map');return false;};
  g.show=()=>{n.worldMap.style.display='block';};
  g.hide=g.closePanels=()=>{n.worldMap.style.display='none';e.atlas.fold();};
  g.travelTo=(to,options)=>{trips.push(to);if(options){enter(to);options.onReady();}return !!options;};
  const launch=()=>{
    assert.equal(e.atlas.openIntel(),true);
    const layer=n.worldMap.children.at(-1);
    const [,close,buttons,card,key]=layer.children;
    return {layer,close,pins:buttons.children,card,key,go:()=>card.children.at(-1).emit('click')};
  };
  return {...e,trips,launch,enter};
}

test('精灵情报按实际魔镜与光点组图，保留普通地图和受限目的地的原有权限判断',()=>{
  const paths=[['7','mirrorWetlandIn'],['6','oasis'],['6','volcano'],['8','ditch'],['dinosaur','dinosaurO'],['blackHole','reverseBlackHoleIn']];
  for(const [i,[hub,sign]] of paths.entries()){
    const e=intel(),{pins,key,go,layer}=e.launch();
    assert.equal(pins.length,6);assert.match(key.textContent,/6 面魔镜.*33 处精灵光点/);
    assert.equal(e.focus(),pins[0]);assert.equal(pins[0].attributes['aria-pressed'],'true');
    pins[i].emit('click');assert.equal(pins[i].attributes['aria-pressed'],'true');
    assert.match(pins[i].attributes['aria-label'],i===5?/3 处光点/:/6 处光点/);
    go();assert.deepEqual(e.trips,[hub]);assert.ok(layer.removed);
    assert.equal(e.focus(),e.nodes[sign]);assert.ok(e.nodes[sign].classList.has('intel-target'));
    if(hub==='6'||hub==='8'||hub==='dinosaur'){
      e.enter(e.window.BoxScenes.scenes[hub].doors[sign]);
      const portal=e.window.BoxScenes.scenes[e.window.BoxScenes.current].mirrorPortal;
      assert.equal(e.focus(),e.nodes[portal.id]);
    }
    const last=e.focus();e.enter('1');assert.ok(!last.classList.has('intel-target'));
    assert.ok(!e.nodes.worldMap.classList.has('reading-intel'));
    e.nodes.worldMap.style.display='block';e.open();assert.equal(e.menu.hidden,false);
  }
});

test('已在入口或镜内时只作定位；关闭、场景切换、重选或换号后旧按钮失效',()=>{
  const e=intel('oasis'),m=e.launch();
  assert.equal(e.focus(),m.pins[1]);m.go();assert.equal(e.focus(),e.nodes.mirrorOasisIn);
  e.enter('mirrorOasis');const f=e.launch();
  e.nodes.glint100007.classList.add('heard');f.go();assert.equal(e.focus(),e.nodes.glint100008);
  e.enter('1');const u=e.launch();
  const first=u.card.children.at(-1);
  u.pins[5].emit('click');first.emit('click');
  u.close.emit('click');u.go();assert.equal(u.layer.removed,true);
  const v=e.launch();e.window.BoxGame.profile.account='x';v.go();
  const a=e.launch();e.enter('6');a.go();
  assert.deepEqual(e.trips,[]);
  for(const id of ['dada','divingroom']){
    const x=intel(id);assert.equal(x.atlas.openIntel(),false);
    assert.deepEqual(x.trips,[]);assert.equal(x.nodes.worldMap.children.length,3);
  }
});

test('精灵情报按本人的战斗记录显示六区进度，异步结果不抢焦点，未听过不等于未战胜',async()=>{
  const e=intel('mirrorWetland');
  for(const [id,v] of Object.entries(e.nodes))if(id.startsWith('glint'))v.id=id;
  e.nodes.glint100002.classList.add('heard');
  const read={account:'10',total:33,cleared:['100001','100001','extra','100031','100032','100033'],active:null};
  let send;
  e.window.BoxAPI={request:(path,opts)=>{assert.equal(path,'/api/spirits/intel');assert.equal(opts.adoptProfile,false);return new Promise(ok=>{send=ok;});}};
  const m=e.launch();const original=m.card.children.at(-1);
  send(read);await new Promise(setImmediate);
  assert.equal(e.focus(),m.pins[0]);assert.equal(original,m.card.children.at(-1));
  assert.match(m.key.textContent,/4 \/ 33/);assert.match(m.pins[0].attributes['aria-label'],/1 \/ 6/);
  assert.equal(m.pins[5].classList.has('intel-complete'),true);
  assert.match(m.card.children[2].textContent,/1 \/ 6/);
  m.pins[5].emit('click');assert.match(m.card.children[2].textContent,/3 \/ 3/);
  m.pins[0].emit('click');m.go();assert.equal(e.focus(),e.nodes.glint100002);
  const n=e.launch();send({...read,active:{key:'100006',server:1}});await new Promise(setImmediate);
  assert.match(n.card.children[2].textContent,/1 号站台 · 6 号战斗中/);
  n.go();assert.equal(e.focus(),e.nodes.glint100006);
  const o=e.launch();send({...read,cleared:['100001','100002','100003','100004','100005','100006']});
  await new Promise(setImmediate);o.go();assert.equal(e.focus(),e.nodes.glint100001);
});
test('关闭、换号、重开精灵情报时不串进度；获取失败仍可找路',async()=>{
  const e=intel(),pending=[];
  e.window.BoxAPI={request:()=>new Promise((ok,fail)=>pending.push({ok,fail}))};
  const read={account:'10',total:33,cleared:['100001'],active:null};
  const a=e.launch(),b=e.launch();
  b.pins[1].emit('click');pending[0].ok(read);await new Promise(setImmediate);
  for(const m of [a,b])assert.match(m.key.textContent,/6 面魔镜/);
  e.window.BoxGame.profile.account='20';pending[1].ok(read);await new Promise(setImmediate);
  assert.match(b.key.textContent,/6 面魔镜/);
  const c=e.launch();pending[2].ok(read);await new Promise(setImmediate);
  assert.match(c.key.textContent,/6 面魔镜/);
  const d=e.launch();pending[3].fail(new Error('测试离线'));await new Promise(setImmediate);
  assert.match(d.key.textContent,/仍能指路/);
  d.go();assert.deepEqual(e.trips,['7']);
});
