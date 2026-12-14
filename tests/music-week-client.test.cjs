const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-music-week.js'),'utf8');

function stage(t){
  t.mock.timers.enable({apis:['setTimeout']});
  const messages=[],listeners={},profile={server:1,account:'artist'},scene={current:'ballRoom'};
  class Element {
    children=[];attrs={};events={};classes=new Set();
    classList={add:c=>this.classes.add(c),remove:c=>this.classes.delete(c)};
    style={setProperty:(k,v)=>{this.style[k]=v;}};
    get isConnected(){return this===map||!!this.parent?.isConnected;}
    get name(){return this.attrs['aria-label'];}
    setAttribute(k,v){this.attrs[k]=v;}
    getBoundingClientRect(){return {left:12,top:this===art?4:12,width:512,height:315};}
    addEventListener(k,fn){this.events[k]=fn;}
    removeEventListener(k,fn){if(fn===this.events[k])delete this.events[k];}
    append(...els){for(const el of els){el.parent=this;this.children.push(el);}}
    remove(){if(this.parent)this.parent.children=this.parent.children.filter(item=>item!==this);this.parent=null;}
    focus(){document.activeElement=this;}
    click(extra={}){this.events.click({stopPropagation(){},...extra});}
    contains(el){return this===el||this.children.some(child=>child.contains(el));}
    all(){return [this,...this.children.flatMap(el=>el.all())];}
  }
  const map=new Element(),art=new Element(),document={
    createElement:()=>new Element(),getElementById:id=>({mapContainer:map,mapPic:art})[id]
  };
  let connected=true;
  const window={
    addEventListener:(key,fn)=>{listeners[key]=fn;},BoxScenes:scene,BoxAPI:{getProfile:()=>profile},
    BoxOnline:{
      playMusic:(key,split)=>{messages.push(['note',key,split]);return connected;},
      collectMusic:(id,part)=>{messages.push(['collect',id,part]);return connected;}
    }
  };
  vm.runInNewContext(source,{window,document,setTimeout,clearTimeout});
  window.BoxMusicWeek.start();
  function packet(type,data){window.BoxMusicWeek.receive({type,scene:'ballRoom',server:1,key:'drums',id:'A',...data});}
  const drop=extra=>packet('music-drop',{delay:4600,lifetime:25000,split:true,...extra});
  const result=(part,extra)=>packet('music-result',{part,reward:{fitness:0,coins:0,honor:0,[part]:1},...extra});
  const find=name=>map.all().find(el=>el.name===name);
  return {map,art,scene,document,find,messages,drop,result,packet,listeners,tick:ms=>t.mock.timers.tick(ms),
    offline(){connected=false;listeners['box:online-count']({detail:{connected:false}});}};
}

test('the scaled pointer and keyboard open the windmill first; a peer never starts a local reward timer',t=>{
  const v=stage(t),drum=v.find('敲击架子鼓'),speaker=v.find('打开音响');
  assert.equal(v.map.children[0].style['--map-top'],'-16px');
  drum.click({detail:1,clientX:352,clientY:160});
  const first=v.find('架子鼓 · 娱乐');
  assert.equal(first.style.left,'653px');assert.equal(first.style.top,'221px');
  assert.equal(v.document.activeElement,first);assert.equal(drum.attrs['aria-expanded'],'true');
  v.listeners.pointerdown({target:first.children[0]});assert.ok(first.isConnected);
  v.listeners.keydown({key:'Escape',stopImmediatePropagation(){},preventDefault(){}});
  assert.equal(v.document.activeElement,drum);assert.equal(drum.attrs['aria-expanded'],'false');
  first.click();speaker.click();v.listeners.pointerdown({target:v.map});
  assert.equal(v.find('音响 · 娱乐'),undefined);
  v.packet('music-note',{account:'other'});assert.ok(drum.classes.has('mw-lit'));
  v.tick(5000);assert.deepEqual(v.messages,[]);
  speaker.click();v.find('音响 · 娱乐').click();
  assert.deepEqual(v.messages,[['note','stereo',true]]);
});

test('no ticket, no prize; a live performance credits fitness first, then two independent pickups',t=>{
  const v=stage(t);
  v.drop({lifetime:15});v.drop({server:2});v.drop({key:'toString'});v.drop({scene:'1'});v.tick(5000);
  assert.deepEqual(v.messages,[]);
  v.drop();v.drop();v.tick(4599);assert.deepEqual(v.messages,[]);
  v.tick(1);assert.deepEqual(v.messages,[['collect','A','fitness']]);
  v.result('fitness',{id:'B'});v.result('fitness',{key:'stereo'});v.result('fitness',{reward:{coins:5}});
  v.result('coins');assert.equal(v.find('架子鼓 · 拾取盒币'),undefined);
  v.result('fitness');assert.equal(v.find('体力 +1').parent,v.map);
  const coin=v.find('架子鼓 · 拾取盒币'),medal=v.find('架子鼓 · 拾取奖章');
  v.find('敲击架子鼓').click();v.find('架子鼓 · 娱乐').click();
  assert.equal(v.messages.length,1);
  medal.click();medal.click();assert.equal(medal.disabled,true);assert.equal(v.messages.length,2);
  v.result('honor');medal.click();assert.equal(v.messages.length,2);
  assert.ok(v.find('奖章 +1'));assert.equal(medal.isConnected,false);assert.ok(coin.isConnected);
  v.tick(1800);assert.equal(v.find('体力 +1'),undefined);
  coin.click();v.result('coins');assert.ok(v.find('盒币 +1'));
  assert.deepEqual(v.messages.map(m=>m[2]),['fitness','honor','coins']);
  v.tick(1300);assert.equal(v.find('盒币 +1'),undefined);assert.equal(coin.isConnected,false);
});

test('parallel instruments honour a single delay; one full counter does not hide the other item',t=>{
  const v=stage(t);
  const speaker={key:'stereo',id:'B'};
  v.drop();v.drop(speaker);v.tick(4600);v.result('fitness');
  const wait={...speaker,reason:'wait',reward:undefined,retryMs:2200};
  v.result('fitness',wait);v.result('fitness',wait);v.tick(2199);assert.equal(v.messages.length,2);
  v.tick(1);assert.deepEqual(v.messages.slice(1),[['collect','B','fitness'],['collect','B','fitness']]);
  v.result('fitness',speaker);v.find('音响 · 拾取盒币').click();
  v.result('coins',{...speaker,reward:undefined,reason:'full'});
  assert.equal(v.find('音响 · 拾取盒币'),undefined);assert.equal(v.find('盒币 +1'),undefined);
  assert.ok(v.find('音响 · 拾取奖章'));assert.ok(v.find('架子鼓 · 拾取盒币'));
  v.tick(25000);assert.equal(v.find('音响 · 拾取奖章'),undefined);assert.equal(v.find('架子鼓 · 拾取盒币'),undefined);
});

test('late responses, disconnects, scene changes and logout cannot resurrect a detached performance',t=>{
  const v=stage(t);v.drop();v.tick(4600);v.result('fitness');
  const old=v.find('架子鼓 · 拾取盒币');old.click();v.tick(5100);
  assert.equal(old.disabled,false);v.result('coins');assert.ok(v.find('盒币 +1'));
  v.drop({id:'B'});v.offline();v.tick(4600);old.click();
  v.drop({id:'C'});v.scene.current='1';v.listeners['box:scenechanged']();v.tick(5000);
  v.result('fitness',{id:'C'});assert.equal(v.find('体力 +1'),undefined);assert.equal(v.art.events.load,undefined);
  v.find('琴键 3').click();assert.deepEqual(v.messages.at(-1),['note','3',false]);
  v.scene.current='ballRoom';v.listeners['box:scenechanged']();v.drop();v.listeners['box:logout']();v.tick(5000);
  assert.equal(v.map.children.length,0);assert.equal(v.messages.length,3);
});

test('legacy drop packets retain the one-click combined pickup without spending a split ticket',t=>{
  const v=stage(t);v.drop({split:undefined,delay:1300});v.tick(1300);
  assert.deepEqual(v.messages,[]);v.find('拾取奖章和体力').click();
  assert.deepEqual(v.messages,[['collect','A',undefined]]);
  v.packet('music-result',{reward:{honor:1,coins:0,fitness:1}});
  assert.ok(v.find('体力 +1'));assert.ok(v.find('奖章 +1'));assert.equal(v.find('拾取奖章和体力'),undefined);
});
