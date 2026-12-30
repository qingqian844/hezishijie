import test from 'node:test';
import {auditScenes} from '../scripts/audit-scene-routes.mjs';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {dom} from './helpers/tower-client-fixture.cjs';
import {expeditionCatalog} from '../server/expedition-catalog.mjs';

const source=readFileSync(new URL('../public/legacy/local-scenes.js',import.meta.url),'utf8');
const catalog=expeditionCatalog();

function world({day,handler,profile}={}){
 const {document,Element,Events}=dom(),ctx=new Events(),moves=[],opened=[],exits=[];
 Element.prototype.appendChild=function(child){this.append(child);return child;};
 Element.prototype.prepend=function(child){child.remove();child.parentNode=this;this.children.unshift(child);};
 Object.defineProperty(Element.prototype,'isConnected',{get(){return document.body.contains(this);}});
 document.createElement=tag=>{
  const node=new Element(tag);
  node.style.setProperty=(name,value)=>{node.style[name]=value;};
  return node;
 };
 const get=document.getElementById,root=document.createElement('div'),pic=document.createElement('img');
 root.id='mapContainer';pic.id='mapPic';root.append(pic);document.body.append(root);
 Object.assign(ctx,{window:ctx,document,clearTimeout,getComputedStyle:()=>({backgroundImage:'none'}),
  CustomEvent:class{constructor(type,body){this.type=type;this.detail=body.detail;}},
  dispatchEvent:event=>ctx.emit(event.type,event),
  onSceneExit:(to,{clientX,pageY},node)=>exits.push([to,clientX,pageY,node.id]),
  onSceneHotspot:(id,label,detail)=>opened.push([id,label,detail.scene,detail.expedition]),
  BoxOnline:{ready:true},BoxGame:{moveTo:(x,y,now)=>moves.push([x+25,y+65,now])}});
 if(profile)ctx.BoxAPI={getProfile:()=>profile};
 if(day)ctx.Date=class extends Date{constructor(){super(2026,4,day,12);}};
 if(handler)ctx.onSceneHotspot=handler;
 runInNewContext(readFileSync(new URL('../public/legacy/canvas/looking-glass/chapters.js',import.meta.url),'utf8'),ctx);
 runInNewContext(source,ctx);
 const api=ctx.BoxScenes;
 return {api,moves,opened,exits,get,load:id=>{
  assert.ok(api.load(id,{immediate:true}));assert.equal(api.current,id);
  assert.equal(pic.alt,api.scenes[id].name);
 }};
}

test('five paired paths walk to the green shell before landing; mirror, map and return destinations remain separate',()=>{
 const {api,load,get,exits,moves,opened}=world();
 for(const [outer,inside] of [['ditch','deepSea'],['square','boxSchool'],['7','illusionSwamp'],['volcano','gravelDesert'],['beach','jurassicForest']]){
  load(outer);
  for(const [origin,to] of [[outer,inside],[inside,outer]]){
   const scene=api.scenes[origin],arrow='trailTo'+to,door=get(arrow);
   assert.ok(door?.isConnected,arrow);
   const mirror=scene.mirrorPortal;
   if(mirror){
    assert.notEqual(arrow,mirror.id);
    get(mirror.id).click();
    assert.equal(exits.at(-1)[0],mirror.target);
   }
   const before=exits.length,trail=scene.ops.find(o=>o.id===arrow).path;
   door.emit('keydown',{key:'Enter',repeat:true});assert.equal(exits.length,before);
   door.emit('keydown',{key:'Enter'});
   assert.deepEqual(exits.at(-1),[to,...trail.foot,arrow]);
   const n=moves.length;load(to);
   assert.equal(moves.length,n+1);
   const target=api.scenes[to].landings[origin];
   assert.deepEqual(moves.at(-1),[...target,true]);
   assert.ok(target[0]>25&&target[0]<1000&&target[1]>225&&target[1]<555);
   assert.equal(door.isConnected,false);door.click();assert.equal(exits.length,before+1);
  }
 }
 assert.deepEqual(opened,[]);
});

test('every visible guard, sign and wreck opens only its own route and is inert once detached',()=>{
 const {api,load,get,opened,exits}=world(),seen=new Set(),markers=new Set(),stale=[];
 for(const [id,name] of Object.entries(catalog.habitats)){
  load(id);
  assert.equal(api.name,name);
  const scene=api.scenes[id],ids=new Set();
  if(['6','pyramid','termitarium'].includes(id))assert.equal(api.assetFor(id),'/map/'+id+'.jpg');
  else if(id!=='blackHole'){
   assert.equal(api.assetFor(id),'/legacy/world-atlas/assets/scenes/'+id+'.jpg');
   assert.ok(existsSync(new URL('../public'+api.assetFor(id),import.meta.url)));
  }
  for(const op of scene.ops.filter(o=>o.expedition)){
   assert.ok(!ids.has(op.id));ids.add(op.id);
   const row=catalog.areas.find(a=>a.id===op.expedition&&a.scene===id);
   assert.ok(row,op.id);
   const item=get(op.id),kind=op.path.kind;
   assert.equal(item.getAttribute('role'),'button');assert.equal(item.tabIndex,0);
   assert.equal(item.getAttribute('aria-label'),op.label);assert.equal(item.dataset.trail,kind);
   assert.equal(kind==='actor',row.field);
   if(kind==='marker')markers.add(row.id);
   else if(kind==='wreck'){assert.equal(row.id,6);assert.equal(id,'deepSea');}
   const [x,y,w,h]=op.path.rect;
   assert.ok(x>=0&&y>0&&x+w<=1024&&y+h<555);
   item.emit('keydown',{key:' '});assert.deepEqual(opened.at(-1),[op.id,op.label,id,row.id]);
   stale.push(item);seen.add(row.id);
  }
  if(scene.mirrorPortal)assert.ok(get(scene.mirrorPortal.id));
 }
 assert.equal(seen.size,catalog.areas.length);assert.equal(markers.size,14);
 assert.equal(opened.length,stale.length);
 load('ditch');for(const old of stale)old.click();
 assert.equal(opened.length,stale.length);assert.deepEqual(exits,[]);
});

test('all 84 collection portraits and the 17 field encounters resolve to local, self-contained vectors',()=>{
 const stages=catalog.areas.flatMap(row=>row.stages);
 assert.equal(stages.length,101);
 const assets=new Set(stages.map(t=>t.art));assets.add('green-stops');
 for(const art of assets){
  assert.match(art,/^[a-z-]+$/);
  const svg=readFileSync(new URL('../public/legacy/UI/expeditions/'+art+'.svg',import.meta.url),'utf8');
  assert.match(svg,/^<svg[^>]*viewBox=/);assert.match(svg,/<\/svg>\s*$/);
  assert.doesNotMatch(svg,/<(?:script|image|foreignObject)\b|href="(?!#)|\son\w+=/i);
 }
});

test('可乐飞船 · 左侧美容器独立可点，保留寂寞的小幽灵、海路和黑洞旧门',()=>{
 const {api,load,get,exits,opened}=world();
 const css=readFileSync(new URL('../public/legacy/local-dive.css',import.meta.url),'utf8');
 const rule=css.match(/#mapContainer\[data-scene-id="colaShip"\]>#shipCarPaint\{([^}]+)\}/)?.[1];
 const [x,y,w,h]=['left','top','width','height'].map(key=>Number(rule.match(new RegExp(key+':(\\d+)px'))?.[1]));
 assert.ok(x>0&&y>=160&&x+w<320&&y+h<520&&w>=80&&h>=80);
 assert.ok(x<128&&x+w>128&&y<322&&y+h>322);
 assert.match(rule,/touch-action:manipulation/);
 assert.equal(api.scenes.blackHole.doors.colaShip2,'colaShip');
 assert.equal(api.scenes['8'].doors.colaShip,'colaShip');
 load('8');get('colaShip').click();assert.equal(exits.pop()[0],'colaShip');
 load('colaShip');
 const machine=get('shipCarPaint');
 assert.equal(machine.getAttribute('aria-label'),'小车美容器');
 assert.equal(machine.getAttribute('role'),'button');assert.equal(machine.tabIndex,0);
 machine.emit('keydown',{key:'Enter',repeat:true});assert.equal(opened.length,0);
 for(const key of ['Enter',' ']){
  machine.emit('keydown',{key});assert.deepEqual(opened.pop(),['shipCarPaint','小车美容器','colaShip',undefined]);
 }
 machine.click();assert.equal(opened.pop()[0],'shipCarPaint');
 get('lonelyGhost').click();assert.equal(opened.pop()[0],'lonelyGhost');
 get('colaShipO').click();assert.deepEqual(exits.pop(),['8',551,375,'colaShipO']);
 load('8');machine.click();assert.equal(opened.length,0);
});

test('Mariana doors keep their own travel points, landing places, NPCs and controls when scenes change',()=>{
 const {api,load,get,exits,moves,opened}=world();
 const rows=JSON.parse(readFileSync(new URL('../public/legacy/scene-data.json',import.meta.url))).filter(row=>['8','ditch','inn'].includes(row.id));
 for(const {id,signs} of rows){
  for(const op of api.scenes[id].ops.filter(op=>op.op==='sign'&&!op.path&&!op.id.startsWith('mirror'))){
   assert.deepEqual(signs.find(sign=>sign.id===op.id),{id:op.id,type:op.type,label:op.label});
  }
 }
 load('8');
 const old=[];
 for(const [to,exit] of [['ditch','ditchO'],['inn','innO'],['ballRoom','ballroomO'],['colaShip','colaShipO']]){
  for(const [from,dest,id] of [['8',to,to],[to,'8',exit]]){
   const gate=get(id),op=api.scenes[from].ops.find(op=>op.id===id);
   assert.ok(gate.isConnected);assert.equal(gate.getAttribute('role'),'button');assert.equal(gate.tabIndex,0);
   assert.equal(gate.getAttribute('aria-label'),op.label);
   assert.equal(gate.classList.contains('dive-door'),true);
   const [x,y,w,h]=op.doorway.rect;assert.ok(x>=0&&x+w<=1024&&y>0&&y+h<=560);
   gate.emit('keydown',{key:'Enter'});
   assert.deepEqual(exits.at(-1),[dest,...op.doorway.foot,id]);
   const before=moves.length;old.push(gate);load(dest);
   assert.equal(moves.length,before+1);assert.deepEqual(moves.at(-1),[...api.scenes[dest].landings[from],true]);
   assert.ok(!gate.isConnected);
   if(['inn','ditch'].includes(dest)){
    const actor=get(dest==='inn'?'xiaoma':'zuozuo');
    const d=api.scenes[dest].dialogues[0];
    assert.equal(actor.querySelector('.npcSceneName').textContent,d.name);
    assert.ok(actor.querySelector('.bubble'));assert.ok(existsSync(new URL('../public'+d.portrait,import.meta.url)));
    actor.click();assert.deepEqual(opened.at(-1),[actor.id,d.name,dest,undefined]);old.push(actor);
   }
   if(dest==='ditch'){
    const light=get('ditchLight');assert.equal(light.getAttribute('aria-pressed'),'true');light.click();
    assert.equal(light.getAttribute('aria-pressed'),'false');assert.ok(get('trailTodeepSea')&&get('mirrorDitchIn'));
   }
   if(dest==='inn')for(const key of ['innTable','innHatch','innTea','innLight'])assert.equal(get(key).getAttribute('aria-hidden'),'true');
   if(dest==='8')assert.ok(!get('ditchLight')&&!get('innTable')&&!get('innHatch'));
  }
 }
 old.forEach(o=>o.click());assert.equal(exits.length,8);assert.equal(opened.length,2);
});

test('underwater art follows the real picture origin at half scale, including late decode',()=>{
 const {load,get}=world(),pic=get('mapPic'),root=get('mapContainer');
 let top=127;
 root.getBoundingClientRect=()=>({top:128,height:315});
 pic.getBoundingClientRect=()=>({top});
 load('inn');assert.equal(root.style['--dive-origin'],'-2px');
 assert.equal(root.style['--dive-art'],'url("/map/inn.jpg")');
 top=120.5;pic.emit('load');assert.equal(root.style['--dive-origin'],'-15px');
 load('8');assert.equal(root.style['--dive-art'],'url("/map/8.jpg")');
 load('ditch');top=80;pic.emit('load');assert.equal(root.style['--dive-origin'],'-15px');
});

test('潜水客栈 · 大厅柜台、客房住宿单可点击和键盘进入，离场后旧按钮失效',()=>{
 const {load,get,opened}=world();
 load('inn');const counter=get('innCashier');
 assert.equal(counter.getAttribute('aria-label'),'住店柜台');assert.equal(counter.tabIndex,0);
 counter.emit('keydown',{key:' '});assert.deepEqual(opened.at(-1).slice(0,3),['innCashier','住店柜台','inn']);
 counter.click();assert.equal(opened.length,2);
 load('divingroom');const bill=get('droomBill');
 bill.emit('keydown',{key:'Enter'});assert.deepEqual(opened.at(-1).slice(0,3),['droomBill','住宿单','divingroom']);
 bill.click();assert.equal(opened.length,4);counter.click();assert.equal(opened.length,4);
 load('inn');bill.click();assert.equal(opened.length,4);
});

test('the guest cabin can only be reached from reception; door and bed are separate keyboard targets',async()=>{
 const {load,get,api,opened,exits}=world();
 assert.equal(api.load('divingroom'),false);
 const hash=JSON.parse(readFileSync(new URL('../public/legacy/scene-data.json',import.meta.url))).find(row=>row.id==='divingroom');
 load('inn');load('divingroom');
 assert.equal(api.assetFor('divingroom'),'/map/restored/divingroom-v1.webp');
 assert.ok(existsSync(new URL('../public'+api.assetFor('divingroom'),import.meta.url)));
 for(const sign of hash.signs){
   const el=get(sign.id);assert.equal(el.getAttribute('aria-label'),sign.label);
   assert.equal(el.getAttribute('role'),'button');assert.equal(el.tabIndex,0);
 }
 assert.ok(get('cabinWindow'));const bed=get('droomBed'),out=get('droomO');
 bed.emit('keydown',{key:' '});assert.deepEqual(opened.at(-1).slice(0,3),['droomBed','贝壳床 · 坐下休息','divingroom']);
 assert.equal(api.load('1'),false);assert.equal(await api.navigate('home'),false);
 assert.equal(api.current,'divingroom');assert.equal(exits.length,0);
 out.emit('keydown',{key:'Enter'});assert.deepEqual(exits,[['inn',878,380,'droomO']]);
 load('inn');assert.equal(!!get('cabinWindow'),false);assert.ok(get('xiaoma'));
 out.click();bed.click();assert.equal(exits.length,1);assert.equal(opened.length,1);
 load('8');load('home');get('lastScene').click();assert.equal(exits.at(-1)[0],'8');
});

test('BOX park keeps the slate, both BOBOs, snack host, four doors and mirror independent, including on a keyboard',()=>{
 const {load,get,api,opened,exits}=world();
 const data=JSON.parse(readFileSync(new URL('../public/legacy/scene-data.json',import.meta.url))).find(x=>x.id==='2');
 load('2');
 const slate=get('dreamFactory'),guide=get('npc-boboright');
 assert.equal(slate.children[0].getAttribute('aria-hidden'),'true');
 assert.equal(slate.children[0].children[0].textContent.split('\n').join(''),'0987654321');
 assert.deepEqual([...api.scenes['2'].dialogues].map(d=>d.name),['BOBO左','BOBO右','奶泡泡']);
 const spot=data.signs.filter(sign=>sign.type===0);
 for(const {id,label} of data.signs){
   const button=get(id);
   assert.equal(button.getAttribute('role'),'button');
   assert.equal(button.getAttribute('aria-label'),label);
   assert.equal(button.tabIndex,0);
   button.emit('keydown',{key:'Enter',repeat:true});
   button.emit('keydown',{key:' ',isComposing:true});
   button.emit('keydown',{key:'Enter'});
 }
 assert.deepEqual(opened.map(a=>a.slice(0,2)),spot.map(s=>[s.id,s.label]));
 assert.deepEqual(exits,[
   ['gamehall',304,512,'gamehall'],['3',913,352,'boxO'],
   ['snowMount',727,288,'snowMount'],['raceTrack',845,483,'raceTrack'],
   ['mirrorPark',397,401,'mirrorParkIn']
 ]);
 get('raceTrack').emit('click',{detail:1,clientX:931,pageY:419});
 assert.deepEqual(exits.at(-1),['raceTrack',931,419,'raceTrack']);
 load('raceTrack');slate.click();guide.click();
 load('2');guide.emit('keydown',{key:'Enter'});slate.click();
 assert.equal(opened.length,spot.length);assert.equal(exits.length,6);
});

test('station, help and egg controls stay distinct from dialogue and the plaza exit returns on foot',()=>{
  const {load,get,exits,opened}=world();
  for(const [room,id,label] of [['1','npc-fireworks','路过的小盒子'],['1','free-gift','免费领取圣诞帽'],['townHall','hall-help','帮助中心'],['forest','egg1','恐龙蛋']]){
    load(room);const button=get(id),n=opened.length;
    assert.equal(button.getAttribute('aria-label'),label);
    button.emit('keydown',{key:'Enter'});button.emit('keydown',{key:' ',repeat:true});
    assert.deepEqual(opened.at(-1).slice(0,3),[id,label,room]);
    load('newYearPlaza');button.click();assert.equal(opened.length,n+1);
  }
  const back=get('plazaExit');back.emit('keydown',{key:' '});
  assert.deepEqual(exits,[['1',145,487,'plazaExit']]);load('1');back.click();assert.equal(exits.length,1);
});

test('九对镜门双向到达，仅缺少专用底图的五处沿用普通场景镜像',async()=>{
  const {api,load,get,exits,moves}=world();
  const {validateCatalog,validImagePath}=await import('../public/legacy/world-atlas/catalogue.js');
  const file=path=>readFileSync(new URL('../public/legacy/world-atlas/'+path,import.meta.url));
  const data=JSON.parse(file('catalog.json'));
  const {createHash}=await import('node:crypto');
  const provenance=JSON.parse(file('provenance.json'));
  assert.equal(createHash('sha256').update(file('catalog.json')).digest('hex'),provenance.catalogueSha256);
  const mirrors=validateCatalog(data).scenes.filter(s=>s.status==='mirror');
  assert.equal(mirrors.length,9);assert.equal(data.scenes.length,provenance.inventory.previewScenes);
  assert.equal(validImagePath('/map/coffee2.jpg'),false);
  for(const row of mirrors){
    const reverse=api.scenes[row.id],home=api.scenes[row.mirrorFrom],picture=get('mapPic');
    const flip=['mirrorOasis','mirrorVolcano','mirrorWest','mirrorPark','mirrorEast'].includes(row.id);
    assert.equal(!!row.reflected,flip);assert.equal(api.assetFor(row.id),row.src);
    assert.equal(reverse.mirrorFrom,home.id);assert.equal(home.name,row.mirrorFromName);
    assert.equal(reverse.mirrorPortal.target,home.id);assert.equal(home.mirrorPortal.target,reverse.id);
    assert.equal(api.assetFor(row.id)===api.assetFor(home.id),flip);
    assert.ok(existsSync(new URL('../public'+row.src,import.meta.url)));
    load(home.id);assert.equal(picture.dataset.reflected,'false');
    const arrivals=[];
    for(const [from,to] of [[home,reverse],[reverse,home]]){
      const gate=from.mirrorPortal,button=get(gate.id);
      assert.equal(button.getAttribute('role'),'button');assert.equal(button.tabIndex,0);
      const n=exits.length;button.emit('keydown',{key:' ',isComposing:true});assert.equal(exits.length,n);
      button.emit('keydown',{key:'Enter'});assert.deepEqual(exits.at(-1),[to.id,...gate.foot,gate.id]);
      load(to.id);
      assert.equal(picture.dataset.reflected,String(flip&&to===reverse));
      assert.deepEqual(moves.at(-1),[...to.mirrorPortal.arrival,true]);arrivals.push(moves.at(-1));
      button.click();assert.equal(exits.length,n+1);
    }
    if(flip){
      assert.equal(home.mirrorPortal.rect[0]+reverse.mirrorPortal.rect[0]+reverse.mirrorPortal.rect[2],1024);
      assert.deepEqual(arrivals[0].slice(0,2),({mirrorOasis:[431,223],mirrorVolcano:[131,363],mirrorWest:[270,460],mirrorPark:[546,369],mirrorEast:[456,337]})[row.id]);
    }
  }
  for(const patch of [{reflected:false},{src:'/map/volcano.jpg'},{mirrorFrom:'volcano'}]){
    const invalid=structuredClone(data);Object.assign(invalid.scenes.find(x=>x.id==='mirrorOasis'),patch);
    assert.throws(()=>validateCatalog(invalid));
  }
});

test('原有姓名和对话泡泡可按任意顺序装入，重复切图不丢失、不重复',()=>{
  const {api,get,load,opened}=world();let pairs=0;
  for(const room of ['1','5','mall','townHall','bank','mail','square','nongshe','treeHouse','townHall2']){
    load(room);load(room);
    const ops=api.scenes[room].ops;
    for(const tag of ops.filter(op=>op.op==='sceneName'&&ops.some(p=>p.op==='bubble'&&p.id===op.id))){
      const el=get(tag.id);
      assert.equal(el.querySelectorAll('.bubble').length,1,tag.id);
      assert.equal(el.querySelectorAll('.npcSceneName').length,1,tag.id);
      assert.equal(el.querySelector('.npcSceneName').textContent,tag.text);
      pairs++;
    }
  }
  assert.ok(pairs>=12);
  for(const [room,id,name] of [['4','npc-sesame','坏芝麻'],['townHall2','npc-cattle','卡托尔'],['townHall2','npc-tiger','泰小戈'],['mall','shopkeeper','淘店长']]){
    load(room);const actor=get(id);assert.equal(actor.getAttribute('aria-label'),name);
    actor.emit('keydown',{key:'Enter'});assert.deepEqual(opened.at(-1).slice(0,3),[id,name,room]);
    const count=opened.length;load('3');actor.click();assert.equal(opened.length,count);
  }
});

test('巡检运行时地图、资源、游戏表、任务地点与旧索引',()=>{
  const report=auditScenes();
  assert.deepEqual(report.issues,[]);
  const {counts:c,missions:m}=report;
  assert.equal(c.scenes,c.routed+report.legacyRows.length);
  assert.ok(c.scenes>=128&&c.doors>=138&&c.signs>=290&&c.assets>=225&&c.gameEntries>=26);
  assert.equal(c.zones,50);assert.ok(report.mirrors.length>=6);
  assert.ok(m.count>=46&&m.steps>=125);
  assert.equal(m.actions,m.shortcuts);
  assert.deepEqual(m.otherActions,[]);assert.deepEqual(m.special,['1014:2','1019:2','1027:2']);
  const via=id=>report.scenes.find(x=>x.id===id).path;
  assert.deepEqual(via('divingroom').slice(-2),['inn','divingroom']);
  for(let i=1;i<=12;i++){
    const name='mos'+String(i).padStart(2,'0');
    assert.ok(['volcano','ditch'].includes(via(name).at(-3)));
    assert.deepEqual(via(name).slice(-2),['mosNest',name]);
  }
  assert.deepEqual(via('hmos').slice(-3),['9','tang','hmos']);
  assert.deepEqual(via('leitai').slice(-2),['midao','leitai']);
  assert.deepEqual(via('mouth').slice(-4),['beach','dinosaur','forest','mouth']);
  assert.ok(via('beach').includes('dada'));assert.equal(via('story1act1'),null);
  assert.deepEqual(via('shichang50').slice(-2),['shichang','shichang50']);
});

// 执行客户端自己的热点分派；此处只替代弹窗、iframe 与外接模块的边界，
// 不把“有回调”当成该玩法的联网结算测试。
function traceHotspots(profile){
  const js=readFileSync(new URL('../public/legacy/local-game.js',import.meta.url),'utf8');
  const source=js.slice(js.indexOf('  const games={'),js.indexOf("  window.addEventListener('box:spiritinspect'"));
  const calls=[],end=type=>(value)=>{calls.push([type,value]);return true;};
  const w={yinweiOpening:null,$:()=>null,BoxAPI:{getProfile:()=>profile},stop(){},closeAll(){},modal:title=>{calls.push(['modal',title]);return Promise.resolve(false);},
    npcGeneration:1,npcIdentityEpoch:1,npcPageHidden:false,npcSyncIdentity:()=>w.scene,npcSameContext:(a,b)=>a===b,
    BoxSceneLoading:{prepareKnights:()=>{calls.push(['knights','ironKnights']);return Promise.resolve();}},
    BoxStarRain:{open:()=>end('starRain')(w.scene)},BoxStationGuide:{open:end('guide')},BoxKnights:{open(){}},reportError:e=>assert.fail(e),
    topTrip(to,arrive){assert.equal(to,w.scene);return arrive();},
    openFrame:end('game'),openYinweiFrame:end('panel'),npcDialogue:d=>end('npc')(d.name),claimMapHat:end('hat'),
    claimQuaySwim:end('quay'),moveTo:end('move'),BoxScenes:world().api,
    BoxSanctuary:{activate:end('shrine')},BoxHandbook:{showHelp:end('help')},BoxQuay:{board:end('board')},LocalWorldBattles:{openCamp:end('camp')},
    BoxCompanions:{openSpirits:end('spirits')},BoxHome:{showWarehouse:end('decor')},BoxAppearance:{open:end('appearance')}};
  for(const [module,ids] of Object.entries({
    BoxTeams:'tangList tangNotice tangFlag tangTreasury tangWeapon tangReport tangDen tangCombat tangBattle',
    BoxVoyage:'getSwimCap getSharkCap dadaSea dadaMin dadaHorn',BoxLibrary:'book-shelf',BoxTheater:'theatreData',
    BoxGalaxyParts:'getno7Cap',BoxCraft:'citizenCraft',BoxMining:'sellMine miningInstruction digMine digMine2 digMine3',
    BoxOath:'oath_0',BoxFarm:'farmData'
  }))w[module]={handleHotspot:id=>ids.split(' ').includes(id)&&end(module)(id)};
  // 报柜、画室与报内跳转用相同的入口，执行原声明，不在夹具另存版本号。
  const desk=js.match(/^  const drawingUrl='[^']+';\r?\n  function drawingDesk\([^)]*\)\{[\s\S]*?^  \}/m);
  const news=js.match(/^  const newsUrl='[^']+';$/m);
  const fair=js.match(/^  const fairUrl='[^']+',labaUrl='[^']+';$/m);
  const sail=js.match(/^  const sagaPage=.*strawPage='[^']+';$/m);
  assert.ok(desk&&news&&sail&&fair,'画室、旧报、年货铺和码头入口');
  const otter=js.match(/^  function otterAt\(id\)\{[\s\S]*?^  \}/m);
  assert.ok(otter,'海滩与部落的水獭入口');
  w.window=w;runInNewContext([desk[0],news[0],sail[0],fair[0],otter[0],source].join('\n'),w);
  return {calls,run:(id,label,detail)=>{w.scene=detail.scene;w.onSceneHotspot(id,label,detail);}};
}

test('逐场装载，逐个点击及键盘触发运行时热区；无重复调用、无误用旁边角色对白',()=>{
  const profile={summerStories:{crater:{step:2}},pandaStory:{step:1,correct:3}};
  const h=traceHotspots(profile),game=world(),all=game.api.list;
  const scenery=new Set(['doorNo','doorNoE','garageData','cafe2-handrail','fwContainer']);
  const actors=new Set(),inputs=new Set();let checked=0;
  for(const {id} of all){
    profile.pandaStory=id==='5'?{step:7,hunt:{won:100}}:id==='mouth'?{step:4,passage:{climbed:10}}:{step:1,correct:3};
    // 每一处手记只在对应剧情步骤出现。让角色走到线索所在场景再测试。
    profile.summerStories.shadow={step:({'3':0,'4':2,matou:4})[id]??0};
    profile.summerStories.tiny={step:id==='oasis'?3:0};
    if(id==='oasis')profile.summerStories.shadow.step=6;
    if(id==='square'){
      profile.summerStories.shadow.step=6;
      profile.summerStories.tiny.step=5;
    }
    const {api,get,load,exits}=world({day:1,handler:h.run,profile});
    if(id==='divingroom')load('inn');
    if(id==='hmos')load('tang');
    if(id==='mosNest'||api.scenes[id].doors.mosExit)load('ditch');
    if(api.scenes[id].doors.mosExit)load('mosNest');
    if(id==='leitai')load('midao');
    if(id==='dragonTent'||id==='tigerTent')load('square');
    load(id);
    const room=api.scenes[id];
    for(const op of room.ops.filter(o=>o.op==='sign')){
      const el=get(op.id),name=id+'/'+op.id;assert.ok(el?.isConnected,name);
      if(op.id.startsWith('wall-')||scenery.has(op.id)){
        assert.notEqual(el.getAttribute('role'),'button',name);continue;
      }
      assert.equal(el.getAttribute('role'),'button',name);
      assert.ok(el.getAttribute('aria-label'),name);assert.equal(el.tabIndex,0,name);
      const prev=()=>h.calls.length+exits.length;
      const n=prev();
      el.emit('keydown',{key:'Enter',repeat:true});el.emit('keydown',{key:' ',isComposing:true});
      assert.equal(prev(),n,name);
      const check=()=>{
        const door=room.doors[op.id];
        if(door&&op.id!=='dada'||['lastScene','lastSceneE'].includes(op.id)){
          assert.equal(exits.at(-1)?.[0],door||'coffee2',name);
          assert.ok(exits.at(-1).slice(1,3).every(v=>Number.isFinite(v)&&v>0),name);
        }else{
          const [type,value]=h.calls.at(-1);
          if(op.lemon){
            assert.equal(op.id,({book:'bookLemon',coffee2:'cafeLemon'})[id]);
            assert.equal(type,'panel');assert.match(value,/^canvas\/lemon-hats\/index\.html\?v=video-\d+$/);
          }
          if(op.starRain){
            assert.equal(type,'starRain',name);assert.equal(value,id,name);
            assert.equal(op.id,({'4':'eastStarRain','5':'villageStarRain',square:'starHatStand'})[id],name);
          }
          if(op.id==='shipCarPaint'){
            assert.equal(id,'colaShip');assert.equal(type,'panel');
            assert.match(value,/^canvas\/car-paint\/index\.html\?v=video-\d+#ship$/);
          }
          if(op.id==='envoyShop'){
            assert.equal(id,'4');assert.equal(type,'panel');
            assert.match(value,/^canvas\/envoy-sale\/index\.html\?v=video-\d+$/);
          }
          if(op.id==='healthEgg'){
            assert.equal(id,'5');assert.equal(type,'panel');
            assert.match(value,/^canvas\/panda-eggs\/index\.html\?v=video-\d+#health$/);
          }
          if(op.id==='luckyEgg'){
            assert.equal(id,'mouth');assert.equal(type,'panel');
            assert.match(value,/^canvas\/panda-eggs\/index\.html\?v=video-\d+#luck$/);
          }
          if(op.id==='wisdomEgg'){
            assert.equal(id,'volcano');assert.equal(type,'panel');
            assert.match(value,/^canvas\/panda-eggs\/index\.html\?v=video-\d+#wisdom$/);
          }
          if(op.id==='winterSnowman'){
            assert.equal(id,'midao');assert.equal(type,'panel');
            assert.equal(value,'canvas/yinwei/expedition.html?view=snowman');
          }
          if(['stationEgg','villageEgg','wetlandEgg'].includes(op.id)){
            assert.equal(op.id,({'1':'stationEgg','5':'villageEgg','7':'wetlandEgg'})[id]);
            assert.equal(type,'panel');assert.match(value,/^canvas\/winter-eggs\/index\.html\?v=video-\d+$/);
          }
          if(op.id==='craterSite'){
            assert.equal(id,'beach');assert.equal(type,'panel');
            assert.match(value,/^canvas\/crater-rescue\/index\.html\?v=video-\d+$/);
          }
          if(op.id==='pierSpinach'){
            assert.equal(id,'matou');assert.equal(type,'panel');
            assert.match(value,/^canvas\/crater\/index\.html\?v=video-\d+#spinach$/);
          }
          if(op.id==='scienceDesk'){
            assert.equal(id,'1');assert.equal(type,'panel',name);
            assert.match(value,/^canvas\/science-week\/index\.html\?v=video-\d+$/,name);
          }
          if(op.id==='castleBook'||op.id==='castleGate'){
            const entrance=op.id==='castleGate';
            if(entrance)assert.equal(id,'1');
            else assert.ok(['boxSchool','illusionSwamp','gravelDesert','deepSea','jurassicForest'].includes(id),name);
            assert.equal(type,'panel',name);
            assert.equal(value,'canvas/yinwei/expedition.html?view='+(entrance?'castle':'castle-book'),name);
          }
          if(op.id==='potionClue'){
            assert.equal(el.hidden,false,name);
            const chapter=({'3':'shadow','4':'shadow',matou:'shadow',oasis:'tiny',square:'remedy'})[id];
            assert.ok(chapter,name);
            assert.equal(type,'panel',name);
            assert.match(value,/^canvas\/potion\/index\.html\?v=video-\d+#\w+$/);
            assert.equal(value.split('#')[1],chapter,name);
          }
          if(op.id==='glassClue'){
            assert.equal(type,'panel');
            assert.match(value,/^canvas\/looking-glass\/index\.html\?v=video-\d+#clue$/);
          }
          if(id==='leitai'){
            const page=({ringMystery:'mystery',ringBattle:'battle',ringAll:'all',ringInvite:'invite',ringHelp:'help',
              ringRecord:'record',ringLeaders:'leaders'})[op.id];
            assert.ok(page);assert.equal(type,'panel');assert.match(value,/^canvas\/yinwei\/leitai\.html\?v=video-\d+#/);
            assert.equal(value.split('#')[1],page);
          }
          if(id==='lightyear'){
            const page=({starLens:'lens',starChimes:'chimes',starLetter:'letter',starGate:'gate'})[op.id];
            assert.ok(page);assert.equal(type,'panel');assert.match(value,/^canvas\/lightyear\/index\.html\?v=video-\d+#/);
            assert.equal(value.split('#')[1],page);
          }
          if(op.id==='mirrorStone')assert.match(value,/^canvas\/water-mirror\/index\.html\?v=video-\d+#mirrorStone$/);
          if(op.id==='strawPier')assert.match(value,/^canvas\/yinwei\/straw\.html\?v=video-\d+$/);
          if(op.id==='auctionHall')assert.match(value,/^canvas\/auction\/index\.html\?v=video-\d+$/);
          if(op.duty)assert.match(value,/^canvas\/duty\/index\.html\?v=video-\d+$/);
          if(op.id==='newspaper')assert.match(value,/^local-news\.html\?v=video-\d+$/);
          if(op.id==='phantomKiosk')assert.match(value,/^canvas\/phantom\/index\.html\?v=video-\d+$/);
          if(op.id==='gratitudeWall')assert.match(value,/^canvas\/gratitude\/index\.html\?v=video-\d+$/);
          if(op.id==='sportsWheel'){assert.equal(id,'1');assert.match(value,/^canvas\/sports\/index\.html\?v=video-\d+#wheel$/);}
          if(op.id==='eastLantern'){
            assert.equal(id,'4');assert.equal(type,'panel');
            assert.match(value,/^canvas\/wishing-light\/index\.html\?v=video-\d+$/);
          }
          if(op.id==='eastCampus'){
            assert.equal(id,'4');assert.equal(type,'panel');
            assert.equal(value,'canvas/yinwei/expedition.html?view=campus');
          }
          if(op.id==='dreamTrialStand'){assert.equal(id,'4');assert.match(value,/^canvas\/dream-trial\/index\.html\?v=video-\d+$/);}
          if(op.id==='dreamMapStand'){assert.equal(id,'4');assert.match(value,/^canvas\/dream-map\/index\.html\?v=video-\d+$/);}
          if(op.id==='sunRitualStand'){
            assert.ok(id==='1'||id==='4');assert.equal(type,'panel');
            assert.match(value,/^canvas\/sun-ritual\/index\.html\?v=video-\d+$/);
          }
          if(op.id==='dragonContestStand'){
            assert.ok(id==='1'||id==='4');assert.equal(type,'panel');
            assert.match(value,/^canvas\/yinwei\/dragon-contest\.html\?v=video-\d+$/);
          }
          if(op.id==='sportsStand')assert.match(value,/^canvas\/sports\/index\.html\?v=video-\d+$/);
          if(op.id==='doodleShow')assert.match(value,/^canvas\/paint\/index\.html\?v=video-\d+#gallery$/);
          if(type==='npc')actors.add(value);
          if(type==='modal')assert.ok(['小游戏','你找到了一个彩蛋'].includes(value),name+' → '+value);
          inputs.add(type);
        }
      };
      el.click();assert.equal(prev(),n+1,name);check();
      el.emit('keydown',{key:'Enter'});assert.equal(prev(),n+2,name);check();
      el.emit('keydown',{key:' '});assert.equal(prev(),n+3,name);check();checked++;
    }
  }
  assert.ok(checked>=278);
  for(const name of ['年年和阿岁','雪莉（Sherry）','泰小戈','伊妹妹','坏芝麻','ZYN','路易88','MOMO'])assert.ok(actors.has(name),name);
  assert.ok(inputs.has('shrine')&&inputs.has('game')&&inputs.has('panel')&&inputs.has('camp')&&inputs.has('board'));
});

test('手记跟随当前章节，离开线索所在的房间不再响应点击或按键',()=>{
  const profile={summerStories:{shadow:{step:2}}};
  const h=traceHotspots(profile),{load,get}=world({day:1,handler:h.run,profile});
  load('3');
  const inactive=get('potionClue');
  assert.equal(inactive.hidden,true);
  inactive.click();inactive.emit('keydown',{key:'Enter'});
  assert.equal(h.calls.length,0);
  load('4');
  const active=get('potionClue');
  assert.equal(active.hidden,false);
  active.click();assert.equal(h.calls.length,1);
  load('matou');
  assert.equal(get('potionClue').hidden,true);
  active.click();active.emit('keydown',{key:' '});
  assert.equal(h.calls.length,1);
});

test('缩放画布下无专用脚点的门从门底落脚，不改变原有指针位置；旧场景无法再开门',()=>{
  const {get,load,exits}=world();load('3');
  const el=get('cafe'),box=get('mapContainer');
  box.getBoundingClientRect=()=>({left:114,top:260,width:512,height:315});
  el.getBoundingClientRect=()=>({left:210,top:324,width:48,height:89});
  el.emit('keydown',{key:' '});assert.deepEqual(exits[0],['coffee',240,306,'cafe']);
  el.emit('click',{detail:1,clientX:304,pageY:270});assert.deepEqual(exits[1],['coffee',304,270,'cafe']);
  load('coffee');el.click();el.emit('keydown',{key:'Enter'});assert.equal(exits.length,2);
});

test('小屋海报不压住原门，试炼、营救与寻宝均可点击，各宫殿可以去也可以回',()=>{
 const {api,load,get,exits,opened,moves}=world();
 load('spiritRoom');get('digPoster').emit('keydown',{key:'Enter'});
 assert.equal(opened.at(-1)[0],'digPoster');
 const old=get('trialPoster');old.click();assert.equal(exits.at(-1)[0],'spriteTrial');
 load('spriteTrial');old.click();assert.equal(exits.length,1);
 get('trialEggs').click();get('spriteTrialFight').click();
 assert.deepEqual(opened.slice(-2).map(r=>r[0]),['trialEggs','spriteTrialFight']);
 for(const origin of ['spriteTrial','trialCave']){
   for(const [i,target] of ['trialFire','trialWater','trialWood','trialThunder'].entries()){
     load(origin);get(origin+'Gate'+i).emit('keydown',{key:' '});
     assert.equal(exits.at(-1)[0],target);
     load(target);get(target+'Fight').click();assert.equal(opened.at(-1)[0],target+'Fight');
     get(target+'Cave').click();assert.equal(exits.at(-1)[0],'trialCave');
     get(target+'Hall').click();assert.equal(exits.at(-1)[0],'spriteTrial');
     get(target+'Home').click();assert.equal(exits.at(-1)[0],'spiritRoom');
     load('spiritRoom');assert.deepEqual(moves.at(-1),[457,422,true]);
   }
 }
 get('minoPoster').click();assert.equal(exits.at(-1)[0],'trialCave');
 load('trialCave');get('freeMino').click();assert.equal(opened.at(-1)[0],'freeMino');
 for(const m of Object.values(api.scenes).filter(r=>r.sanctuary)){
   assert.ok(existsSync(new URL('../public'+api.assetFor(m.id),import.meta.url)));
   for(const {rect:[x,y,w,h]} of m.ops){
     const [a,b]=m.landings.default;
     assert.ok(x+w<=1024&&y+h<560&&y>=55,m.name);
     assert.ok(b>=220&&b<=459,m.name+' 落点须避开移动限位和提示牌');
     assert.ok(a+72<x||a+30>x+w||b+18<y||b-30>y+h,m.name+' 跟随精灵也应可见');
     assert.ok(a+21<x||a-21>x+w||b<y||b-58>y+h,m.name+' 出生位置不能埋在按钮下');
   }
 }
});

test('壁纸上的四项活动在画布内独立命中，不随相对定位的地图图片下沉',()=>{
 const {load,get,opened,exits}=world();
 const css=readFileSync(new URL('../public/legacy/local-updated-scenes.css',import.meta.url),'utf8');
 for(const [map,id,name,cx,cy] of [
  ['treeHouse','alchemyPot','炼金锅',462,139],
  ['termitarium','antGuard','灭蚁小卫士',127,412],
  ['stonehenge','stonehengeSecret','巨石阵的秘密',154,497],
  ['blackHole','bhCatch','捕捉成长剂',115,439],
  ['blackHole','colaShip2','可乐飞船',422,369]
 ]){
  const style=css.match(new RegExp('#'+id+'\\s*\\{([^}]+)\\}'))?.[1]||'';
  assert.match(style,/position:\s*absolute/,id+' 不能跟在壁纸和其他路标后面排版');
  const [x,y,w,h]=['left','top','width','height'].map(key=>Number(style.match(new RegExp(key+':\\s*([\\d.]+)px'))?.[1]));
  assert.ok(x>=0&&y>=0&&w>=44&&h>=44&&x+w<=1024&&y+h<560,id);
  assert.ok(cx>x&&cy>y&&cx<x+w&&cy<y+h,name);
  load(map);
  const target=get(id);
  assert.equal(target.getAttribute('aria-label'),name);
  assert.equal(target.tabIndex,0);
  target.emit('keydown',{key:'Enter'});
  if(id==='colaShip2')assert.deepEqual(exits.pop(),['colaShip',431,428,id]);
  else assert.deepEqual(opened.pop(),[id,name,map,undefined]);
  load('1');target.click();
  assert.deepEqual([opened,exits],[[],[]]);
 }
});

test('黑洞红色翼板去可乐飞船，小艇只捕捉成长剂，梦乡仍有正常太空站入口',()=>{
 const {api,load,get,exits,opened,moves}=world();
 const rows=JSON.parse(readFileSync(new URL('../public/legacy/scene-data.json',import.meta.url)));
 const {doors,signs}=rows.find(x=>x.id==='blackHole');
 assert.deepEqual(Object.fromEntries(doors.map(x=>[x.id,x.to])),{
  colaShip2:'colaShip',blackHoleO:'10',reverseBlackHoleIn:'reverseBlackHole'
 });
 assert.equal(signs.find(x=>x.id==='colaShip2').label,'可乐飞船');
 assert.equal(api.scenes['10'].doors.spaceStation,'spaceStation');
 load('blackHole');
 get('bhCatch').click();
 assert.equal(opened.at(-1)[0],'bhCatch');
 assert.equal(exits.length,0);
 for(const {id,to} of doors){
  get(id).emit('keydown',{key:' '});
  assert.equal(exits.at(-1)[0],to);
 }
 load('colaShip');
 assert.deepEqual(moves.at(-1),[583,415,true]);
 get('colaShipO').click();
 assert.equal(exits.at(-1)[0],'8');
});

test('梦乡太空站只放大图案，不再把黑洞入口挤到工具栏下面',()=>{
 const css=readFileSync(new URL('../public/legacy/css/scene.css',import.meta.url),'utf8');
 const rules=[...css.matchAll(/(#(?:spaceStation|blackHole)(?::[^{]+)?)\s*\{([^}]+)\}/g)];
 const ruleFor=selector=>rules.find(([_,name])=>name.trim()===selector)?.[2]||'';
 assert.doesNotMatch(css,/#spaceStation:hover\s*\{/);
 assert.match(ruleFor('#spaceStation::before'),/pointer-events:\s*none/);
 for(const [id,cx,cy] of [['spaceStation',700,320],['blackHole',815,450]]){
  const style=ruleFor('#'+id);
  assert.match(style,/position:\s*absolute/);
  const [x,y,w,h]=['left','top','width','height'].map(key=>Number(style.match(new RegExp(key+':\\s*([\\d.]+)px'))?.[1]));
  assert.ok(w>=44 && h>=44 && Math.abs(x+w/2-cx)<4 && Math.abs(y+h/2-cy)<4 && y+h<560,id);
 }
});

test('黑洞镜门以顶部工具栏下方的真实镜面为点击中心',()=>{
 const {api}=world();
 const [x,y,w,h]=api.scenes.blackHole.mirrorPortal.rect;
 assert.ok(y>=58 && y+h<=126 && h>=48);
 assert.ok(x<=640 && x+w>=680);
});

test('旧院子的树门、百盒汇和出门箭头使用不同的插画、落脚点和键盘入口',()=>{
 const {api,get,load,exits}=world();
 load('5');load('homeEarly');
 const buttons=[
  ['lastSceneE','出门','5',[365,519]],
  ['cellRoomE','格子屋','mushroom1',[534,506]],
  ['theatre','百盒汇','story1act1',[668,457]]
 ];
 const drawings=get('mapContainer').querySelectorAll('.yard-building');
 assert.equal(drawings.length,3);
 for(const file of ['exit','treehouse','theatre']){
  const path='/legacy/life/yard/'+file+'.svg';
  assert.ok(drawings.some(el=>el.style.backgroundImage==='url("'+path+'")'));
  assert.ok(existsSync(new URL('../public'+path,import.meta.url)));
 }
 for(const [id,label,to,foot] of buttons){
  const door=get(id);
  assert.equal(door.getAttribute('aria-label'),label);
  const [x,y,w,h]=['left','top','width','height'].map(k=>parseInt(door.style[k]));
  assert.ok(x>320 && x+w<800 && y>315 && y+h<560 && w>=48 && h>=48);
  assert.equal(door.style.position,'absolute');
  door.emit('keydown',{key:'Enter'});
  assert.deepEqual(exits.at(-1),[to,...foot,id]);
 }
 const stale=get('lastSceneE');load('mushroom1');stale.click();
 assert.equal(exits.length,3);assert.equal(get('mapContainer').querySelectorAll('.yard-building').length,0);
 load('garden1');load('mushroom1');get('cellRoomO').click();
 assert.equal(exits.at(-1)[0],'homeEarly');
 load('homeEarly');get('lastSceneE').click();assert.equal(exits.at(-1)[0],'5');
 load('home');load('mushroom1');get('cellRoomO').click();
 assert.equal(exits.at(-1)[0],'home');
 assert.equal(api.scenes.mushroom1.doors.cellRoomO,'home');
});

test('百盒汇旧档从森林布景选择剧本，返回院子再出门不陷入循环',()=>{
 const {api,load,get,exits,opened}=world();
 load('4');load('story1act1');
 assert.equal(api.assetFor('story1act1'),'/legacy/life/episode2/theater-forest-v1.png');
 assert.ok(existsSync(new URL('../public'+api.assetFor('story1act1'),import.meta.url)));
 const start=get('theatreData'),leave=get('theatreExit');
 assert.equal(start.getAttribute('aria-label'),'选择剧本');
 assert.equal(leave.getAttribute('aria-label'),'退出小剧场');
 start.emit('keydown',{key:' '});
 assert.deepEqual(opened,[['theatreData','选择剧本','story1act1',undefined]]);
 leave.click();assert.deepEqual(exits.pop(),['home',813,476,'theatreExit']);
 load('home');leave.click();start.click();
 assert.equal(opened.length,1);assert.equal(exits.length,0);
 get('lastScene').click();assert.equal(exits.at(-1)[0],'4');
});

test('欢乐闹新年在新春广场单独开面板，保留烟花和回车站；离场后旧灯笼失效',()=>{
  const h=traceHotspots(),{load,get,exits}=world({handler:h.run});
  load('newYearPlaza');const kiosk=get('festivalBooth');assert.ok(kiosk?.isConnected);
  assert.ok(get('fwContainer').isConnected);assert.equal(kiosk.getAttribute('aria-label'),'欢乐闹新年');
  kiosk.emit('keydown',{key:'Enter'});assert.match(h.calls[0][1],/^canvas\/festival\/index\.html/);
  get('plazaExit').click();assert.equal(exits.at(-1)[0],'1');
  load('1');kiosk.click();assert.equal(h.calls.length,1);
});

test('新春广场的跑跑小红包能用键盘打开，不遮掉烟花或年货铺',()=>{
 const h=traceHotspots(),{load,get}=world({handler:h.run});
 load('newYearPlaza');const red=get('redRun');
 assert.equal(red.getAttribute('aria-label'),'跑跑小红包');
 assert.ok(get('fwContainer').isConnected&&get('festivalBooth').isConnected);
 red.emit('keydown',{key:' '});assert.match(h.calls[0][1],/^canvas\/red-run\/index\.html/);
 load('1');red.click();assert.equal(h.calls.length,1);
});

test('密道大黑箱 · 键盘进入密语训练营，保留守卫和使命塔入口，切场撤销旧按钮',()=>{
 const h=traceHotspots(),{load,get}=world({handler:h.run});
 load('midao');const box=get('whisperCase');
 assert.match(box.getAttribute('aria-label'),/黑色密码箱/);
 assert.ok(get('towerHall').isConnected&&get('ironGuard').isConnected);
 box.emit('keydown',{key:'Enter'});
 assert.match(h.calls[0][1],/^canvas\/whisper\/index\.html/);
 load('1');box.click();assert.equal(h.calls.length,1);
});

test('游戏大棚 · 彩球拼图与弹珠桌、抓娃娃机、出口分别可用，移除后不再打开',()=>{
 const h=traceHotspots(),{load,get}=world({handler:h.run});
 load('gamehall');const box=get('jigsaw');
 assert.equal(box.getAttribute('aria-label'),'双人拼图');
 for(const id of ['clawMachine','pinball','gamehallO','sokoban'])assert.ok(get(id).isConnected);
 box.emit('keydown',{key:'Enter'});
 assert.match(h.calls[0][1],/^canvas\/puzzle\/index\.html/);
 load('1');box.click();assert.equal(h.calls.length,1);
});

test('盒子广场 · 蜂王的求助和蜜蜂孵化器分开，离场后旧入口不再响应',()=>{
 const h=traceHotspots(),{load,get}=world({handler:h.run});
 load('square');const box=get('beeKing');
 assert.equal(box.getAttribute('aria-label'),'蜂王的求助');
 box.emit('keydown',{key:'Enter'});assert.match(h.calls[0][1],/^canvas\/bee-king\/index\.html/);
 get('beeIncubator').click();assert.deepEqual(h.calls[1],['hat','bee']);
 load('1');box.click();assert.equal(h.calls.length,2);
});

test('梦乡 · 樱桃和花生各归各，转场后旧入口失效',()=>{
 const h=traceHotspots(),{load,get,api}=world({handler:h.run});
 load('10');const entry=get('cherryDefense');
 assert.equal(entry.getAttribute('aria-label'),'拯救小樱桃');
 assert.equal(api.scenes['10'].doors.planet,'peanutplanet');
 entry.emit('keydown',{key:'Enter'});
 assert.match(h.calls[0][1],/^canvas\/cherry\/index\.html/);
 load('1');entry.click();assert.equal(h.calls.length,1);
});

test('龙虎帐篷 · 车站、双采集点、仓库和进出门都独立响应，离场撤下',()=>{
 const h=traceHotspots(),{load,get,exits,moves,api}=world({handler:h.run});
 for(const [scene,sign] of [['1','rallyJoin'],['snowMount','rallyIce'],['treeHouse','rallyWood']]){
   load(scene);const el=get(sign);el.emit('keydown',{key:'Enter'});
   assert.equal(h.calls.at(-1)[1].split('#').at(-1),sign);
 }
 for(const name of ['dragon','tiger']){
   load('square');const door=get(name+'Gate');door.click();
   assert.equal(exits.at(-1)[0],name+'Tent');load(name+'Tent');
   const mark='rally'+(name==='dragon'?'Dragon':'Tiger');
   get(mark).click();assert.equal(h.calls.at(-1)[1].split('#').at(-1),mark);
   const ops=api.scenes[name+'Tent'].ops;
   const out=ops.find(o=>o.id===name+'Out'),center=ops.find(o=>o.id===name+'Center');
   assert.ok(out.rally[0]+out.rally[2]-108>=out.foot[0]+80,'回程路名留出勋章和姓名宽度');
   assert.ok(center.energy[0]>out.foot[0]+80,'油桶不压读档位置的帽子');
   get(name+'Out').click();assert.equal(exits.at(-1)[0],'square');
   const before=exits.length;door.click();assert.equal(exits.length,before);
   load('square');const [,top,,height]=api.scenes.square.ops.find(o=>o.id===name+'Gate').rally;
   assert.ok(moves.at(-1)[1]-110>top+height,'出门后标牌不能遮住帽子');
 }
});

test('龙争虎斗 · 广场星星兑换、双营能量中心与仓库热区独立',()=>{
 const h=traceHotspots(),{load,get}=world({handler:h.run});
 for(const [scene,button] of [['square','giftStars'],['dragonTent','dragonCenter'],['tigerTent','tigerCenter']]){
   load('square');if(scene!=='square')load(scene);
   get(button).click();assert.match(h.calls.at(-1)[1],/^canvas\/energy\/index\.html/);
   if(scene!=='square'){get(scene.replace('Tent','Book')).click();assert.match(h.calls.at(-1)[1],/^canvas\/rally\/index\.html/);}
 }
});

test('hall stops: cave register, drum, flag and real walking exit use scene-bound buttons',()=>{
 const {load,moves,opened,exits,get}=world();load('9');
 const register=get('tangList');register.click();
 assert.deepEqual(opened.at(-1).slice(0,3),['tangList','堂花名册','9']);
 load('tang');assert.deepEqual(moves.at(-1),[628,443,true]);register.click();assert.equal(opened.length,1);
 for(const id of ['tangFlag','tangNotice','tangWeapon','tangTreasury','tangCombat','tangBattle','tangReport','tangDen']){
  const spot=get(id);assert.equal(spot.tabIndex,0);spot.click();assert.equal(opened.at(-1)[0],id);assert.equal(opened.at(-1)[2],'tang');
 }
 const arrow=get('tangOut');arrow.click();assert.deepEqual(exits.at(-1),['9',918,328,'tangOut']);
 load('9');assert.deepEqual(moves.at(-1),[732,390,true]);arrow.click();assert.equal(exits.length,1);
});

test('龙虎广场和堂驻地的飞镖靶不是擂台、宝箱或队伍帐篷',()=>{
 const {load,opened,get}=world();load('tang');const a=get('tangDart');a.click();
 assert.deepEqual(opened.at(-1).slice(0,3),['tangDart','飞镖留言板','tang']);
 load('square');a.click();assert.equal(opened.length,1);get('rallyDart').click();
 assert.deepEqual(opened.at(-1).slice(0,3),['rallyDart','飞镖留言板','square']);
});

test('家园树和爱分享榜在各自场景生效，旧按钮不能越图操作',()=>{
 const h=traceHotspots(),{load,get}=world({handler:h.run});
 load('square');const tree=get('homeTree');tree.click();
 assert.match(h.calls.at(-1)[1],/^canvas\/home-tree\/index\.html/);
 load('1');const n=h.calls.length;tree.click();assert.equal(h.calls.length,n);
 get('sharingBoard').click();assert.match(h.calls.at(-1)[1],/^canvas\/home-tree\/index\.html/);
});

test('游戏大棚 · 对战俄罗斯独立招牌可点可按，离开后不再进桌',()=>{
 const h=traceHotspots(),{load,get}=world({handler:h.run});load('gamehall');const spot=get('duelBlocks');
 assert.equal(spot.tabIndex,0);assert.equal(spot.textContent,'对战俄罗斯');
 for(const id of ['tetris','tetris2','clawMachine','tigerCat','gamehallO'])assert.ok(get(id).isConnected);
 const n=h.calls.length;
 spot.emit('keydown',{key:'Enter',repeat:true});assert.equal(h.calls.length,n);
 spot.click();spot.emit('keydown',{key:'Enter'});spot.emit('keydown',{key:' '});
 assert.equal(h.calls.length,n+3);
 for(const row of h.calls.slice(n))assert.equal(row[1],'canvas/duel-blocks/index.html?v=video-758');
 load('2');spot.click();spot.emit('keydown',{key:'Enter'});assert.equal(h.calls.length,n+3);
});

test('游戏大棚 · 虎猫赛跑入口与机器分开，离开大棚不再开局',()=>{
 const h=traceHotspots(),{load,get}=world({handler:h.run});load('gamehall');const spot=get('tigerCat');
 assert.equal(spot.tabIndex,0);spot.click();assert.match(h.calls.at(-1)[1],/^canvas\/tiger-cat\/index\.html/);
 for(const id of ['clawMachine','pinball','jigsaw','sokoban','tetris','tetris2','gamehallO'])assert.ok(get(id).isConnected);
 load('1');const n=h.calls.length;spot.click();assert.equal(h.calls.length,n);
});

test('昆塔山洞 · 转盘用触控或键盘进铁砂掌，木人桩与隐卫营独立，离场不能再开',()=>{
 const h=traceHotspots(),{load,get}=world({handler:h.run});load('9');
 const wheel=get('palmWheel');assert.equal(wheel.tabIndex,0);assert.equal(wheel.textContent,'昆塔转盘');
 const actions=[()=>wheel.click(),()=>wheel.emit('keydown',{key:'Enter'}),()=>wheel.emit('keydown',{key:' '})];
 for(const go of actions){
  const n=h.calls.length;go();assert.equal(h.calls.length,n+1);
  assert.match(h.calls.at(-1)[1],/^canvas\/kung-fu\/iron-palm\.html\?v=video-793$/);
 }
 for(const id of ['tangList','jinnang','kungFuPost','huntPoster','yinweiTrainingCampAd'])assert.ok(get(id).isConnected);
 get('kungFuPost').click();assert.match(h.calls.at(-1)[1],/^canvas\/kung-fu\/index\.html/);
 load('tang');const n=h.calls.length;for(const go of actions)go();assert.equal(h.calls.length,n);
});

test('昆塔山洞木人桩旁能练功，不挤占堂花名册与锦囊',()=>{
 const h=traceHotspots(),{load,get}=world({handler:h.run});load('9');const post=get('kungFuPost');
 assert.equal(post.tabIndex,0);post.click();assert.match(h.calls.at(-1)[1],/^canvas\/kung-fu\/index\.html/);
 for(const id of ['tangList','jinnang'])assert.ok(get(id).isConnected);
 load('tang');const n=h.calls.length;post.click();assert.equal(h.calls.length,n);
});

test('中央车站 · 盒子向导独立入口，不覆盖站长与两块榜',()=>{
 const h=traceHotspots(),{load,get}=world({handler:h.run});
 load('1');const guide=get('stationGuide');
 assert.equal(guide.getAttribute('aria-label'),'盒子向导');
 // 音乐周舞台从 x=385 左右开始，站长气泡在 y=180 下方。
 assert.ok(parseInt(guide.style.left)+parseInt(guide.style.width)<385);
 assert.ok(parseInt(guide.style.top)+parseInt(guide.style.height)<180);
 for(const id of ['stationMaster','rallyJoin','sharingBoard'])assert.ok(get(id).isConnected);
 guide.click();assert.equal(h.calls.at(-1)[0],'guide');
 const n=h.calls.length;load('2');guide.click();assert.equal(h.calls.length,n);
});

test('勇斗黄巾怪 · 原场景直达备战，旧门和游戏留在原处，不再响应上个房间的按钮',()=>{
 const h=traceHotspots(),{load,get,api}=world({handler:h.run});
 const targets=[['6',2301,'张梁',['pyramid','termitarium','getGuardCap']],['pyramid',2302,'张角',['zuma','pyramidO']],['termitarium',2303,'张宝',['termitariumO','antMarket','antGuard']]];
 let old;
 for(const [scene,id,name,doors] of targets){
  load(scene);const n=h.calls.length;
  old?.click();assert.equal(h.calls.length,n);
  for(const door of doors)assert.ok(get(door).isConnected,door);
  const sign=get('expedition'+id);
  assert.ok(sign);assert.match(sign.getAttribute('aria-label'),new RegExp(name+' Lv'));
  assert.ok(api.scenes[scene].ops.find(o=>o.expedition===id).path.art);
  sign.emit('keydown',{key:'Enter'});assert.equal(h.calls.length,n+1);
  assert.equal(h.calls.at(-1)[1],'canvas/yinwei/expedition.html?area='+id);
  old=sign;
 }
});

test('招募勇士 · 昆塔山洞独立入口，切场后失效，保留锦囊、堂花名册和练功',()=>{
 const h=traceHotspots(),{load,get}=world({handler:h.run});load('9');const poster=get('huntPoster');
 assert.equal(poster.getAttribute('aria-label'),'招募勇士');poster.click();
 assert.match(h.calls.at(-1)[1],/^canvas\/yinwei\/hunt\.html/);
 for(const id of ['tangList','jinnang','kungFuPost'])assert.ok(get(id).isConnected);
 load('6');const n=h.calls.length;poster.click();assert.equal(h.calls.length,n);
});

test('隐卫道场右下角可去擂台，专用回程避开密道出口，旧场景按钮不会跨场生效',()=>{
 const {api,load,get,exits,moves}=world();
 load('meditationRoom');
 const gate=get('dojoRing');assert.equal(gate.getAttribute('aria-label'),'擂台');
 gate.emit('keydown',{key:'Enter'});assert.deepEqual(exits.at(-1),['leitai',808,498,'dojoRing']);
 load('leitai');assert.deepEqual(moves.at(-1),[786,455,true]);
 const back=get('ringDojo');assert.equal(back.getAttribute('aria-label'),'回道场');
 back.emit('keydown',{key:' '});assert.deepEqual(exits.at(-1),['meditationRoom',816,472,'ringDojo']);
 assert.equal(api.scenes.leitai.doors.ringOut,'midao');
 load('meditationRoom');assert.deepEqual(moves.at(-1),[748,477,true]);
 const n=exits.length;back.click();assert.equal(exits.length,n);
 load('1');gate.click();assert.equal(exits.length,n);
 assert.equal(api.load('leitai'),false);
});

test('密道的擂台旗只向前走，擂台七块牌各有落点；退场按旧表回到密道右侧',()=>{
 const {api,load,get,opened,exits,moves}=world();
 load('1');assert.equal(api.load('leitai'),false);
 load('midao');const gate=get('ringGate');assert.equal(gate.dataset.trail,'ring');
 gate.emit('keydown',{key:'Enter'});assert.deepEqual(exits.at(-1),['leitai',917,434,'ringGate']);
 load('leitai');assert.deepEqual(moves.at(-1),[460,426,true]);
 const name=api.assetFor('leitai');assert.equal(name,'/map/restored/leitai-v1.svg');
 const source=readFileSync(new URL('../public'+name,import.meta.url),'utf8');
 assert.match(source,/viewBox="0 0 1024 645"/);assert.doesNotMatch(source,/<script|<foreignObject|href="(?:http|\/)/i);
 const stops=api.scenes.leitai.ops.map(op=>op.path.rect);
 for(const [i,[x,y,w,h]] of stops.entries()){
  assert.ok(x>=0&&y>=62&&x+w<=1024&&y+h<=535);
  for(const [a,b,c,d] of stops.slice(i+1))assert.ok(x+w<=a||a+c<=x||y+h<=b||b+d<=y);
 }
 const sign=get('ringAll');sign.emit('keydown',{key:' '});
 assert.deepEqual(opened.at(-1).slice(0,3),['ringAll','群侠擂台','leitai']);
 get('ringOut').emit('keydown',{key:'Enter'});assert.deepEqual(exits.at(-1),['midao',156,378,'ringOut']);
 load('midao');assert.deepEqual(moves.at(-1),[830,390,true]);
 sign.click();assert.equal(opened.length,1);
});

test('从火焰山进巢穴再原路返回，保留沙漠与土鱼沟两侧旧出口',()=>{
 const {api,load,get,exits,moves}=world();
 load('volcano');const door=get('mosLava');
 assert.ok(door?.isConnected);assert.equal(door.querySelector('span').textContent,'巨蚊兽巢穴');
 assert.equal(api.scenes.volcano.doors.volcanoO,'6');
 door.emit('keydown',{key:'Enter'});
 assert.deepEqual(exits.at(-1),['mosNest',727,277,'mosLava']);
 load('mosNest');assert.deepEqual(moves.at(-1).slice(0,2),[683,501]);
 assert.equal(api.scenes.mosNest.doors.mosBank,'ditch');
 const [x,y,width,height]=api.scenes.mosNest.ops.find(o=>o.id==='mosPeak').path.rect;
 assert.ok(x+width<=1024&&y>=420&&y+height<520,'与洞门和右下角音量按钮错开');
 get('mosPeak').click();
 assert.deepEqual(exits.at(-1),['volcano',864,507,'mosPeak']);
 load('volcano');assert.deepEqual(moves.at(-1).slice(0,2),[676,272]);
});

test('土鱼沟巢穴的十二个洞门可点击或按键到达，逐洞返回正确门口',()=>{
 const {api,load,get,exits,moves}=world();
 assert.equal(api.load('mos07',{immediate:true}),false);
 load('ditch');get('mosGate').click();
 assert.deepEqual(exits.at(-1),['mosNest',146,292,'mosGate']);load('mosNest');
 for(let i=1;i<=12;i++){
   const id='mos'+String(i).padStart(2,'0'),gate=get('gate'+id);
   assert.ok(gate?.isConnected);assert.ok(gate.querySelector('small'));
   if(i%2)gate.click();else gate.emit('keydown',{key:'Enter'});
   assert.equal(exits.at(-1)[0],id);
   load(id);assert.deepEqual(moves.at(-1).slice(0,2),[808,503]);
   get('mosExit').click();assert.deepEqual(exits.at(-1),['mosNest',820,397,'mosExit']);
   load('mosNest');assert.deepEqual(moves.at(-1).slice(0,2),Array.from(api.scenes.mosNest.landings[id]));
   assert.ok(moves.at(-1)[1]>=493&&moves.at(-1)[1]<=520);
 }
 get('mosBank').click();assert.equal(exits.at(-1)[0],'ditch');load('ditch');
});

test('昆塔山洞原有训练营牌子能用键盘或指针打开，切场停用并保留其余入口',()=>{
 const h=traceHotspots(),{load,get}=world({handler:h.run});load('9');
 const ad=get('yinweiTrainingCampAd');
 assert.equal(ad.getAttribute('aria-label'),'隐卫训练营');assert.equal(ad.getAttribute('role'),'button');
 for(const go of [()=>ad.click(),()=>ad.emit('keydown',{key:'Enter'}),()=>ad.emit('keydown',{key:' '})]){
  const n=h.calls.length;go();assert.equal(h.calls.length,n+1);
  assert.match(h.calls.at(-1)[1],/^canvas\/yinwei\/camp\.html/);
 }
 for(const id of ['tangList','jinnang','kungFuPost','huntPoster'])assert.ok(get(id).isConnected);
 load('6');const n=h.calls.length;ad.click();ad.emit('keydown',{key:' '});assert.equal(h.calls.length,n);
});

test('土著部落 · 魔镜和说明牌避开四个随机火球落点，触屏不用先拾取',()=>{
 const {api}=world(),[x,y,w,h]=api.scenes.tribe.ops.find(op=>op.id==='glassClue').rect;
 const battle=readFileSync(new URL('../public/legacy/local-world-battles.js',import.meta.url),'utf8');
 const spots=JSON.parse(battle.match(/tribe:(\[\[.*?\]\])/)[1]);
 assert.equal(spots.length,4);
 for(const [left,top] of spots){
  assert.ok(left+38<=x||left>=x+w||top+38<=y||top>=y+h+24,'火球占用魔镜 '+left+' / '+top);
 }
});

test('魔镜线索 · 原地点共用的标记只显示当前目标，四章结束后不留旧按钮',()=>{
 for(const [story,scenes] of [['strange',['tribe','coffee','10','peanutplanet','1']],
    ['pocket',['townHall','coffee','peanutplanet','10','1','treeHouse']],
    ['secret',['6','book','inn','inn','midao','raceTrack','baozipu']],
    ['awaken',['treeHouse','ditch','treeHouse','1']]]){
  for(let step=0;step<=scenes.length;step++){
   const profile={summerStories:{strange:{step:5},pocket:{step:story==='strange'?0:6},secret:{step:story==='awaken'?7:0},[story]:{step}}};
   const {load,get}=world({profile});
   for(const scene of ['tribe','coffee','10','peanutplanet','1','townHall','treeHouse','6','book','inn','midao','raceTrack','baozipu','ditch']){
    load(scene);const spot=get('glassClue');
    const active=scenes[step]||(story==='strange'?'townHall':story==='pocket'?'6':story==='secret'?'treeHouse':null);
    assert.equal(spot.hidden,scene!==active,story+' / '+step+' / '+scene);
    if(!spot.hidden){
     assert.ok(spot.dataset.caption);
     assert.equal(spot.getAttribute('aria-label'),'魔镜 · '+spot.dataset.caption);
    }
   }
  }
 }
});

test('巨坑之谜 · 只在拿到第二份证词时显示码头菠菜，草船、租借和商人保持原位',()=>{
 for(const step of [undefined,0,1,2,3]){
  const profile=step==null?{}:{summerStories:{crater:{step}}};
  const {api,load,get}=world({profile});load('matou');
  const el=get('pierSpinach');
  assert.equal(el.hidden,step!==2);
  assert.deepEqual(Array.from(api.scenes.matou.ops.find(op=>op.id==='pierSpinach').rect),[354,294,81,94]);
  for(const spot of ['strawPier','getSwimCap','lu88Pier','skinPanel','quayO'])assert.ok(get(spot));
 }
});

test('智慧蛋 · 火焰山只有拿任务后答对三题到收取前显示红蛋',()=>{
 for(const [step,correct] of [[0,0],[1,0],[1,2],[1,3],[2,3],[3,3]]){
  const profile=step?{pandaStory:{step,correct}}:{};
  const {load,get,api}=world({profile});load('volcano');
  const spot=get('wisdomEgg');
  assert.equal(spot.hidden,step!==1||correct!==3);
  assert.deepEqual(Array.from(api.scenes.volcano.ops.find(op=>op.id==='wisdomEgg').rect),[572,284,95,114]);
  for(const other of ['mosLava','qiDada','chargeCar','volcanoO'])assert.ok(get(other));
 }
});

test('幸运蛋 · 靠岸、登顶、领取分开显示，龙嘴上的魅影、仙菇和观察镜仍在',()=>{
 for(const [step,climbed] of [[0,null],[3,null],[4,null],[4,123],[5,123],[6,123]]){
  const profile=step?{pandaStory:{step,passage:{climbed}}}:{};
  const {load,get,api}=world({profile});load('mouth');
  assert.equal(get('luckyEgg').hidden,step!==4||!climbed);
  assert.deepEqual(Array.from(api.scenes.mouth.ops.find(op=>op.id==='luckyEgg').rect),[236,343,98,119]);
  for(const id of ['zyn','meiYing','mirageLook','mouthHerb','dragonMouthO'])assert.ok(get(id));
 }
});

test('健康蛋 · 妞妞小庄在本人打赢后才显示健康蛋，祈祷福蛋、星星雨和牧场仍在',()=>{
 for(const [step,won] of [[0,null],[6,null],[7,null],[7,321],[8,321],[9,321]]){
  const profile=step?{pandaStory:{step,hunt:{won}}}:{};
  const {load,get,api}=world({profile});load('5');
  assert.equal(get('healthEgg').hidden,step!==7||!won);
  assert.deepEqual(Array.from(api.scenes['5'].ops.find(op=>op.id==='healthEgg').rect),[624,390,96,117]);
  assert.deepEqual(Array.from(api.scenes['5'].ops.find(op=>op.id==='moonRace').rect),[732,395,70,98]);
  assert.ok(get('moonRace'));
  for(const id of ['villageStarRain','villageEgg','pastureRabbit','ranch','kela'])assert.ok(get(id),id);
 }
});
