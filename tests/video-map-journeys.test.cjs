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
  nodes.worldMap=new Element('div');nodes.worldMapName=new Element('div');
  const window={
    BoxScenes:{current:'farm',name:'农场',load(id){loads.push(id);},async prepare(id){assert.equal(id,'1');}},
    BoxGame:{profile:{server:2,account:'10'},stop(){},openFrame(path){loads.push(path);}},
    BoxSocial:{goHome(options){origins.push(options.scene);}},
    BoxOnline:{sceneEpoch:'1:2',room:{server:2},ready:true,async switchStation(n){stations.push(n);}},
    BoxLoading:{async run({prepare}){await prepare({signal:{aborted:false}});}}
  };
  const document={getElementById:id=>nodes[id],createElement:tag=>new Element(tag)};
  vm.runInNewContext(source,{window,document});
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
