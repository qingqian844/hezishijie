const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-music-week.js'),'utf8');

function stage(t){
  t.mock.timers.enable({apis:['setTimeout']});
  const messages=[],listeners={},profile={server:1,account:'artist'},scene={current:'ballRoom'};
  class Element {
    children=[];className='';attrs={};events={};classes=new Set();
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
  return {window,profile,map,art,scene,document,find,messages,drop,result,packet,listeners,tick:ms=>t.mock.timers.tick(ms),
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

function board(t){
  const v=stage(t),w=v.window,api=w.BoxMusicWeek,actions=[];
  v.scene.current='2';v.listeners['box:scenechanged']();
  const go=(...values)=>actions.push(values);
  w.BoxGame={stop(){},closePanels:api.close,travelTo:id=>go('walk',id),openFrame:(url,title)=>go('frame',url,title),handbookAction:id=>go('book',id)};
  w.BoxCinema={gallery:()=>go('gallery')};
  w.BoxHome={musicVisit:(wall=false)=>go(wall?'wall':'model')};
  w.BoxSocial={goHome:opts=>{v.trip=opts;}};
  w.BoxGarageGrowth={openExchange:()=>go('exchange')};
  w.BoxFarm={active:true,visible:false,ownerAccount:'artist',refresh:async()=>({}),
    showStudy:recipe=>go('study',recipe),showMarket:id=>go('market',id)};
  v.press=label=>{const b=v.find(label);assert.ok(b,label);assert.ok(!b.disabled,label);b.click();};
  v.byClass=key=>v.map.all().filter(el=>el.className.split(' ').includes(key));
  v.show=()=>assert.equal(api.bulletin(),true);
  v.actions=actions;v.show();return v;
}

test('E1 update balloon has eight illustrated destinations; old offers never start a purchase or a film',t=>{
  const v=board(t),names=v.byClass('mw-balloon').map(el=>el.name);
  assert.deepEqual(names,['昆塔：盒子总动员 · 正在热映','打造 · 炫酷音乐客厅','购买 · 音乐天堂背景','培育 · 七彩音符种子','种植 · 灿烂音乐花','测试你的爆镜度','兑换冰淇淋赛车','购买密使 · 送蜗牛飞车']);
  const seen=new Set();
  for(const el of v.byClass('mw-balloon')){
    const path=el.children[0].src;seen.add(path);
    assert.match(path,/^UI\/music-week\/balloons\/[a-z]+-v1\.svg$/);
    const svg=fs.readFileSync(__dirname+'/../public/legacy/'+path,'utf8');
    assert.doesNotMatch(svg,/<(?:script|image|foreignObject)\b|href="(?!#)/);
  }
  assert.equal(seen.size,8);assert.ok(v.find('音乐记忆挑战'));assert.ok(v.find('重温奇幻之旅'));
  v.press(names[0]);assert.ok(v.find('我的昆塔'));v.press('返回公告');
  v.press(names[7]);assert.deepEqual(v.actions,[]);
  v.press('在商城预览尼奔奔蜗牛车');assert.deepEqual(v.actions,[['frame','canvas/mall/mall.html#snailcar','盒子商城']]);
  v.show();v.press(names[0]);v.press('打开盒子电影院');
  v.show();v.press(names[1]);v.show();v.press(names[2]);
  v.show();v.press('车站大舞台');
  assert.deepEqual(v.actions.slice(1),[['gallery'],['model'],['wall'],['walk','1']]);
  assert.deepEqual(v.messages,[]);
  v.scene.current='dada';assert.equal(v.window.BoxMusicWeek.bulletin(),false);
  v.scene.current='2';v.window.BoxTravel={active:true};assert.equal(v.window.BoxMusicWeek.bulletin(),false);
});
test('farm recipe, seeds and garage only open on the committed own scene, never on a late callback',async t=>{
  const v=board(t);
  v.press('培育 · 七彩音符种子');assert.equal(v.trip.scene,'farm');
  await v.trip.onReady();assert.deepEqual(v.actions,[]);
  v.scene.current='farm';await v.trip.onReady();assert.deepEqual(v.actions,[['study','study-notes']]);
  v.show();v.press('种植 · 灿烂音乐花');await v.trip.onReady();
  assert.deepEqual(v.actions.pop(),['market','22000050']);
  let done;v.window.BoxFarm.refresh=()=>new Promise(resolve=>done=resolve);
  const late=v.trip.onReady();v.window.BoxFarm.ownerAccount='visitor';done({});await late;
  v.show();v.press('兑换冰淇淋赛车');assert.equal(v.trip.scene,'garage');
  v.scene.current='garage';v.trip.onReady();assert.deepEqual(v.actions.pop(),['exchange']);
  v.profile.server=3;v.trip.onReady();v.profile.server=1;
  v.show();v.trip.onReady();assert.equal(v.actions.length,1);
});
test('expression mirror takes three explicit gestures, freezes between cues and resets without any room event',t=>{
  const v=board(t);v.press('测试你的爆镜度');
  const one=k=>v.byClass(k)[0],choices=v.byClass('mw-pose');
  assert.equal(choices.length,5);
  for(let round=1;round<=3;round++){
    assert.equal(one('mw-progress').textContent,'第 '+round+' / 3 轮');
    const match=choices.find(el=>el.children[0].src===one('mw-target').src);
    match.click();match.click();assert.equal(match.disabled,true);
    if(round!==3){v.tick(669);assert.equal(match.disabled,true);v.tick(1);}
  }
  assert.equal(one('mw-progress').textContent,'爆镜度 100%');
  assert.equal(one('mw-shards').hidden,false);v.press('再照一次');
  assert.equal(one('mw-shards').hidden,true);assert.equal(one('mw-progress').textContent,'第 1 / 3 轮');
  for(let turn=0;turn<3;turn++){
    choices.find(el=>el.children[0].src!==one('mw-target').src).click();v.tick(700);
  }
  assert.equal(one('mw-progress').textContent,'爆镜度 0%');assert.equal(one('mw-shards').hidden,true);
  v.press('再照一次');choices[1].click();
  v.listeners.keydown({key:'Escape',preventDefault(){},stopImmediatePropagation(){}});
  choices[0].click();v.tick(1000);
  assert.equal(v.byClass('mw-balloon').length,8);assert.equal(v.byClass('mw-glass').length,0);
  assert.deepEqual(v.messages,[]);assert.deepEqual(v.actions,[]);
});

test('架子鼓只有自己的已确认体力回执才提示初级黑水晶，音响与背包已满不虚报',t=>{
  const v=stage(t),material={id:'71000010',name:'初级黑水晶',quantity:1};
  const label='初级黑水晶 +1';
  v.drop();v.tick(4600);v.result('fitness',{id:'no',material});assert.ok(!v.find(label));
  v.result('fitness',{material});assert.ok(v.find(label));assert.ok(v.find('架子鼓 · 拾取奖章'));
  v.tick(3000);assert.ok(!v.find(label));
  const speaker={key:'stereo',id:'B'};
  v.drop(speaker);v.tick(4600);v.result('fitness',{...speaker,material});assert.ok(!v.find(label));
  v.drop({id:'C'});v.tick(4600);v.result('fitness',{id:'C',materialFull:true});
  assert.ok(!v.find(label));assert.ok(v.find('架子鼓 · 拾取盒币'));
  assert.ok(v.map.all().some(n=>n.className==='mw-hint'&&!n.hidden&&/背包已满/.test(n.textContent)));
});

test('歌舞城只有一位咪咪美人鱼，沿用音乐周站位和舞台说明并转入送福对话',t=>{
  const v=stage(t),used=[];
  v.window.BoxGame={openBlessings(){},stop(){}};
  v.window.onSceneHotspot=(...args)=>used.push(args);
  const matches=v.map.all().filter(el=>el.name==='咪咪美人鱼');
  assert.equal(matches.length,1);assert.equal(matches[0].id,'mimi');
  matches[0].click();assert.equal(used[0][0],'mimi');
  assert.match(used[0][2].dialogue.text,/架子鼓.*初级黑水晶.*跳舞！\n舞台体力/);
  assert.deepEqual(v.messages,[]);
  v.scene.current='inn';matches[0].click();assert.equal(used.length,1);
});
