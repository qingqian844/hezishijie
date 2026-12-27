const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {dom}=require('./helpers/tower-client-fixture.cjs');

// Exercise the real scene renderer and decoration lifecycle. This isolated DOM
// proves route preservation and stale-image handling, not visual similarity.
function setup({cached=false}={}){
  const d=dom(),root=new d.Events(),exits=[],images=[];
  const create=d.document.createElement;
  d.document.createElement=tag=>{
    const node=create(tag),custom={};
    node.style=new Proxy({setProperty(key,value){custom[key]=String(value);},getPropertyValue(key){return custom[key]||'';}},{set(target,key,value){if(String(key).startsWith('--'))return true;target[key]=value;return true;}});
    if(tag==='img'){
      images.push(node);node.complete=false;node.naturalWidth=0;node.naturalHeight=0;
      if(cached)Object.defineProperty(node,'src',{get(){return this._src;},set(value){this._src=value;if(value.endsWith('towerHall-source-clean-v1.png')){this.complete=true;this.naturalWidth=1580;this.naturalHeight=995;}if(value.endsWith('towerHall-nine-stones-atlas-v1.png')){this.complete=true;this.naturalWidth=1254;this.naturalHeight=1254;}}});
    }
    return node;
  };
  d.Element.prototype.appendChild=function(child){this.append(child);return child;};
  Object.defineProperty(d.Element.prototype,'isConnected',{get(){let node=this;while(node.parentNode)node=node.parentNode;return node===d.document.body;}});
  Object.defineProperty(d.Element.prototype,'classList',{get(){const node=this;return {toggle(name,force=!node.className.split(/\s+/).includes(name)){if(force)this.add(name);else this.remove(name);return !!force;},add(...names){node.className=[...new Set([...node.className.split(/\s+/).filter(Boolean),...names])].join(' ');},remove(...names){node.className=node.className.split(/\s+/).filter(name=>!names.includes(name)).join(' ');},contains(name){return node.className.split(/\s+/).includes(name);}};}});
  d.Element.prototype.getBoundingClientRect=function(){return {left:0,top:this.id==='mapPic'?-15:0,width:1024,height:this.id==='mapPic'?645:630};};
  Object.defineProperty(d.Element.prototype,'offsetWidth',{get(){return this.id==='mapContainer'?1024:100;}});
  Object.defineProperty(d.Element.prototype,'offsetHeight',{get(){return this.id==='mapContainer'?630:30;}});
  Object.assign(root,{window:root,document:d.document,console,CustomEvent:class{constructor(type,values={}){this.type=type;Object.assign(this,values);}},setTimeout:()=>0,clearTimeout(){},dispatchEvent(event){return root.emit(event.type,event);},onSceneExit:(target,event,element)=>exits.push({target,element:element.id})});
  const container=d.document.createElement('div');container.id='mapContainer';
  const pic=d.document.createElement('img');pic.id='mapPic';container.append(pic);d.document.body.append(container);
  const spirit=d.document.createElement('div');spirit.id='mySpirit';spirit.style.transform='scale(1)';spirit.style.left='220px';spirit.style.top='310px';container.append(spirit);
  for(const name of ['local-scenes.js','local-scene-decorations.js'])vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/legacy',name),'utf8'),root,{filename:name});
  const load=id=>root.BoxScenes.load(id,{immediate:true});
  const imageLoaded=(image,width=image.className==='scene-decoration scene-decoration-tower-hall'?1580:1254,height=width===1580?995:1254)=>{image.complete=true;image.naturalWidth=width;image.naturalHeight=height;image.emit('load');};
  const motion=()=>d.document.getElementById('towerHallFloatingStones');
  const atlas=()=>images.filter(image=>image.className==='tower-hall-atlas-preload').at(-1);
  const stoneImages=()=>motion()?.querySelectorAll('.tower-hall-stone-image')||[];
  const fullyLoaded=()=>{imageLoaded(d.document.getElementById('towerHallSourceDecoration'));imageLoaded(atlas());stoneImages().forEach(image=>imageLoaded(image));};
  return {...d,root,container,pic,spirit,exits,images,load,imageLoaded,motion,atlas,stoneImages,fullyLoaded,art:()=>d.document.getElementById('towerHallSourceDecoration')};
}

test('hall display leaves all three existing walking exits and hover labels intact',()=>{
  const e=setup();e.load('towerHall');
  assert.deepEqual(JSON.parse(JSON.stringify(e.root.BoxScenes.scenes.towerHall.doors)),{towerHallO:'midao',tower1F:'tower1F',meditationRoom:'meditationRoom',...Object.fromEntries(Array.from({length:8},(_,i)=>['tower'+(i+2)+'F','tower'+(i+2)+'F']))});
  assert.equal(e.pic.src,'/map/towerHall.jpg');
  const art=e.art();assert.ok(art);assert.equal(art.src,'/map/restored/towerHall-source-clean-v1.png');
  assert.equal(art.dataset.sourceScene,'1006');assert.equal(art.getAttribute('aria-hidden'),'true');assert.equal(art.alt,'');
  assert.equal(art.style.pointerEvents,'none');assert.equal(art.style.zIndex,'0');assert.equal(art.style.left,'0px');assert.equal(art.style.top,'-15px');assert.equal(art.style.margin,'0');assert.equal(art.style.width,'1024px');assert.equal(art.style.height,'645px');
  assert.deepEqual(Object.keys(art.events).sort(),['error','load']);
  for(const [id,target,label] of [['towerHallO','midao','密道'],['tower1F','tower1F','使命之塔一层'],['meditationRoom','meditationRoom','隐卫道场']]){
    const door=e.document.getElementById(id);assert.ok(door);assert.equal(door.dataset.label,label);assert.equal(door.style.zIndex,'190');
    for(const key of ['position','left','top','width','height'])assert.equal(door.style[key],undefined,'retain native door geometry '+id+' '+key);
    door.emit('pointerenter',{clientX:200,clientY:250});assert.equal(e.document.getElementById('sceneTooltip').textContent,label);
    door.click();assert.deepEqual(e.exits.at(-1),{target,element:id});
  }
  assert.equal(e.root.BoxScenes.current,'towerHall','the existing arrival callback still owns scene changes');
  assert.equal(e.container.querySelectorAll('.door,.flag').length,12,'nine stones, two existing exits and unchanged wall');
  const centers=[[460,309],[437,229],[578,174],[406,114],[500,74],[365,176],[646,200],[526,235],[537,333]];
  for(let floor=2;floor<=9;floor++){
    const id='tower'+floor+'F',button=e.document.getElementById(id);
    assert.equal(button.dataset.floor,String(floor));assert.equal(button.tabIndex,0);
    assert.deepEqual([parseFloat(button.style.left)+27,parseFloat(button.style.top)+27],centers[floor-1]);
    button.click();assert.equal(e.exits.at(-1).target,id);
  }
});

test('hall artwork reveals only on load and repeated refresh does not duplicate display layers',()=>{
  const e=setup();e.load('towerHall');const art=e.art();assert.equal(art.style.opacity,'0');
  for(let i=0;i<4;i++)e.root.BoxSceneDecorations.refresh();
  assert.equal(e.art(),art);assert.equal(e.container.querySelectorAll('.scene-decoration-tower-hall').length,1);
  e.imageLoaded(art);assert.equal(art.style.opacity,'0','do not reveal a clean but stoneless hall while the atlas is pending');
  e.imageLoaded(e.atlas());const sprites=e.stoneImages();assert.equal(sprites.length,9);sprites.slice(0,8).forEach(image=>e.imageLoaded(image));assert.equal(art.style.opacity,'0');e.imageLoaded(sprites[8]);assert.equal(art.style.opacity,'1');assert.equal(e.motion().style.opacity,'1');assert.equal(e.pic.src,'/map/towerHall.jpg');
  e.pic.emit('load');assert.equal(e.art(),art);
});

test('failed decoration retains the loaded map and exits without an unbounded retry loop',()=>{
  const e=setup();e.load('towerHall');const failed=e.art();failed.emit('error');assert.equal(e.art(),null);assert.equal(failed.isConnected,false);
  for(let i=0;i<5;i++){e.root.BoxSceneDecorations.refresh();e.pic.emit('load');}
  assert.equal(e.art(),null);assert.equal(e.pic.src,'/map/towerHall.jpg');e.document.getElementById('tower1F').click();assert.equal(e.exits.at(-1).target,'tower1F');
  e.load('midao');e.load('towerHall');assert.ok(e.art());assert.notEqual(e.art(),failed,'a new scene entry may try the asset again');
});

test('leaving the hall removes its image and stale load/error events cannot affect reentry',()=>{
  const e=setup();e.load('towerHall');const old=e.art();e.load('tower1F');assert.equal(old.isConnected,false);assert.equal(e.art(),null);
  old.emit('load');assert.equal(old.style.opacity,'0');assert.ok(e.document.getElementById('treeM1').querySelector('.scene-decoration-tree-image'));
  e.load('towerHall');const current=e.art();assert.ok(current);assert.notEqual(current,old);old.emit('error');old.emit('load');assert.equal(e.art(),current);assert.equal(current.style.opacity,'0');
  e.fullyLoaded();assert.equal(current.style.opacity,'1');assert.equal(e.container.querySelectorAll('.scene-decoration-tree-image').length,0);
});

test('destroy removes the display and late callbacks cannot recreate it',()=>{
  const e=setup();e.load('towerHall');const art=e.art();e.root.BoxSceneDecorations.destroy();assert.equal(e.art(),null);assert.equal(art.isConnected,false);
  art.emit('load');art.emit('error');e.pic.emit('load');e.load('midao');e.load('towerHall');e.root.BoxSceneDecorations.refresh();assert.equal(e.art(),null);assert.equal(e.pic.src,'/map/towerHall.jpg');
});

test('cached images and atlas-first loading reveal one complete hall with nine distinct source cutouts',()=>{
  const cached=setup({cached:true});cached.load('towerHall');assert.equal(cached.art().style.opacity,'1');assert.equal(cached.motion().dataset.ready,'true');assert.equal(cached.stoneImages().length,9);
  const e=setup();e.load('towerHall');e.imageLoaded(e.atlas());e.stoneImages().forEach(image=>e.imageLoaded(image));assert.equal(e.motion().dataset.ready,'true');assert.equal(e.motion().style.opacity,'0');assert.equal(e.art().style.opacity,'0');e.imageLoaded(e.art());assert.equal(e.motion().style.opacity,'1');assert.equal(e.art().style.opacity,'1');
  const stones=e.motion().querySelectorAll('.tower-hall-stone');assert.equal(new Set(stones.map(stone=>stone.dataset.atlasFrame)).size,9);
  assert.deepEqual(e.motion().querySelectorAll('.tower-hall-stone-digit').map(node=>node.textContent).sort(),['1','2','3','4','5','6','7','8','9']);
  for(const stone of stones){assert.ok(stone.style.getPropertyValue('--tower-stone-period').endsWith('s'));assert.ok(stone.style.getPropertyValue('--tower-stone-phase').endsWith('s'));assert.equal(stone.style.pointerEvents,'none');assert.equal(stone.querySelector('.tower-hall-stone-crop').style.overflow,'hidden');}
});

test('background, atlas and sprite failures or unexpected dimensions all restore the original scene',()=>{
  for(const [stage,wrongSize] of [['background',false],['background',true],['atlas',false],['atlas',true],['sprite',false],['sprite',true]]){
    const e=setup();e.load('towerHall');const background=e.art();
    let target=background;if(stage==='atlas')target=e.atlas();if(stage==='sprite'){e.imageLoaded(e.atlas());target=e.stoneImages()[3];}
    if(wrongSize)e.imageLoaded(target,100,100);else target.emit('error');
    assert.equal(e.art(),null,stage);assert.equal(e.motion(),null,stage);assert.equal(background.isConnected,false);assert.equal(e.pic.src,'/map/towerHall.jpg');assert.equal(e.container.classList.contains('tower-hall-decoration-active'),false);
    e.root.BoxSceneDecorations.refresh();assert.equal(e.art(),null,'no automatic failure retry loop');e.document.getElementById('tower1F').click();assert.equal(e.exits.at(-1).target,'tower1F');
  }
});

test('late atlas and stone callbacks cannot reveal, remove or pause a newer hall entry',()=>{
  const e=setup();e.load('towerHall');const oldAtlas=e.atlas();e.load('tower1F');e.imageLoaded(oldAtlas);assert.equal(e.motion(),null);
  e.load('towerHall');e.imageLoaded(e.atlas());const oldSprite=e.stoneImages()[0],oldMotion=e.motion();e.load('midao');e.load('towerHall');const current=e.art();e.fullyLoaded();assert.equal(current.style.opacity,'1');assert.equal(oldMotion.isConnected,false);
  oldAtlas.emit('error');oldSprite.emit('error');e.imageLoaded(oldSprite);assert.equal(e.art(),current);assert.equal(e.motion().style.opacity,'1');assert.equal(e.motion().querySelectorAll('.tower-hall-stone').length,9);
});

test('page visibility pauses the display and the reduced-motion rule preserves a static hall',()=>{
  const e=setup();e.document.hidden=true;e.load('towerHall');assert.equal(e.motion().dataset.motionPaused,'true');e.fullyLoaded();assert.equal(e.motion().style.opacity,'1');
  e.document.hidden=false;e.document.emit('visibilitychange');assert.equal(e.motion().dataset.motionPaused,'false');e.document.hidden=true;e.document.emit('visibilitychange');assert.equal(e.motion().dataset.motionPaused,'true');
  const css=e.document.getElementById('towerHallDecorationStyle').textContent;assert.match(css,/@media\(prefers-reduced-motion:reduce\).*animation:none!important;transform:none!important/s);assert.match(css,/data-motion-paused="true".*animation-play-state:paused!important/s);
  e.load('tower1F');assert.equal(e.motion(),null);e.document.emit('visibilitychange');e.root.BoxSceneDecorations.destroy();assert.equal(e.document.getElementById('towerHallDecorationStyle'),null);
});

test('the real local following spirit remains unchanged and only the active hall adds its scoped depth rule',()=>{
  const e=setup();const previous={...e.spirit.style};e.load('towerHall');assert.equal(e.container.classList.contains('tower-hall-decoration-active'),false);e.fullyLoaded();assert.equal(e.container.classList.contains('tower-hall-decoration-active'),true);
  const css=e.document.getElementById('towerHallDecorationStyle').textContent;assert.match(css,/#mapContainer\.tower-hall-decoration-active>#mySpirit\{z-index:99\}/);
  assert.deepEqual({...e.spirit.style},previous,'the original node, coordinates, transform and following state are preserved');assert.equal(e.spirit.hidden,undefined);assert.equal(e.document.getElementById('mySpirit'),e.spirit);
  e.stoneImages()[0].emit('error');assert.equal(e.container.classList.contains('tower-hall-decoration-active'),false);assert.deepEqual({...e.spirit.style},previous);e.load('towerHall');e.fullyLoaded();e.load('tower1F');assert.equal(e.container.classList.contains('tower-hall-decoration-active'),false);assert.deepEqual({...e.spirit.style},previous);
});

test('actual PNG bytes and independent alpha decoding validate all nine CSS clip rectangles',async()=>{
  const crypto=require('node:crypto'),{readRgbaPng}=await import('./helpers/read-rgba-png.mjs');
  const pngPath=path.join(__dirname,'../public/map/restored/towerHall-nine-stones-atlas-v1.png'),bytes=fs.readFileSync(pngPath),png=readRgbaPng(bytes);
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),'bd2cd350111a4a8299c7d823737bfe57960110ae771790feaebab755b4044a1a');assert.equal(png.width,1254);assert.equal(png.height,1254);
  const clean=fs.readFileSync(path.join(__dirname,'../public/map/restored/towerHall-source-clean-v1.png'));assert.equal(clean.readUInt32BE(16),1580);assert.equal(clean.readUInt32BE(20),995);assert.equal(crypto.createHash('sha256').update(clean).digest('hex'),'96e6183bf18cd87e7ca8896e41555471e47feb560b0dabf8e44e20f21eb3f4b4');
  const e=setup();e.load('towerHall');e.fullyLoaded();
  for(const stone of e.motion().querySelectorAll('.tower-hall-stone')){
    const frame=Number(stone.dataset.atlasFrame),cellX=frame%3*418,cellY=Math.floor(frame/3)*418;let minX=1254,minY=1254,maxX=-1,maxY=-1,count=0;
    for(let y=cellY;y<cellY+418;y++)for(let x=cellX;x<cellX+418;x++)if(png.alphaAt(x,y)>=8){minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);count++;}
    assert.ok(count>25000);assert.ok(minX>cellX&&minY>cellY&&maxX<cellX+417&&maxY<cellY+417,'painted silhouette is separate from adjacent cells');
    const sprite=stone.querySelector('.tower-hall-stone-image'),scale=parseFloat(sprite.style.width)/png.width,actual=[-parseFloat(sprite.style.left)/scale,-parseFloat(sprite.style.top)/scale,parseFloat(stone.style.width)/scale,parseFloat(stone.style.height)/scale],expected=[minX,minY,maxX-minX+1,maxY-minY+1];
    actual.forEach((value,index)=>assert.ok(Math.abs(value-expected[index])<1e-6,JSON.stringify({frame,actual,expected})));
    assert.equal(sprite.style.margin,'0');assert.equal(sprite.style.pointerEvents,'none');
  }
  assert.equal(e.container.querySelectorAll('.door,.flag').length,12,'loading all nine pieces does not duplicate any controls');
});

test('湿地还原长老和原地标，切图后不保留入口或拦截原有出口',()=>{
  const e=setup();let guide=0;e.root.BoxCompanions={openGuide(){guide++;}};
  e.load('7');const get=id=>e.document.getElementById(id),elder=get('wetlandElder');
  assert.ok(elder);assert.match(elder.getAttribute('aria-label'),/长老/);
  e.root.BoxSceneDecorations.refresh();assert.equal(get('wetlandElder'),elder);
  elder.click();assert.equal(guide,1);
  for(const id of ['marshO','soccer','moodnote','rainmaking','treeHouse'])assert.equal(get(id).getAttribute('role'),'button');
  for(const [id,target] of [['marshO','6'],['treeHouse','treeHouse'],['mirrorWetlandIn','mirrorWetland'],['trailToillusionSwamp','illusionSwamp']]){
    get(id).click();assert.deepEqual(e.exits.at(-1),{target,element:id});
  }
  e.load('1');assert.equal(get('wetlandElder'),null);elder.click();assert.equal(guide,1);
  e.load('7');assert.notEqual(get('wetlandElder'),elder);
  elder.click();assert.equal(guide,1);get('wetlandElder').click();assert.equal(guide,2);
});

test('every upper-floor entrance reaches five separate labeled activations, coach and usable way back',()=>{
 const e=setup(),calls=[];e.root.BoxScenes.onHotspot((id,label,detail)=>calls.push({id,label,detail}));
 for(let floor=2;floor<=9;floor++){
  e.load('towerHall');const room='tower'+floor+'F';e.document.getElementById(room).click();
  e.load(e.exits.at(-1).target);assert.equal(e.root.BoxScenes.current,room);
  assert.equal(e.pic.src,'/map/restored/tower1F-v2.png');assert.equal(e.motion(),null);
  const sign=e.root.BoxScenes.scenes[room].ops;assert.equal(sign.length,7);
  assert.equal(e.container.querySelectorAll('.tower-trim').length,1);
  const rects=[];
  for(const op of sign){
   const node=e.document.getElementById(op.id),[x,y,w,h]=op.towerRect;
   assert.equal(node.getAttribute('role'),'button');assert.equal(node.tabIndex,0);
   assert.ok(x>=0&&x+w<=1024&&y>=62&&y+h+22<=550,room+op.id);
   for(const [a,b,c,d] of rects)assert.ok(x+w<=a||a+c<=x||y+h<=b||b+d<=y,'no conflicting hotspot '+op.id);
   rects.push(op.towerRect);node.click();
   if(op.id==='towerReturn'){assert.equal(e.exits.at(-1).target,'towerHall');continue;}
   assert.equal(calls.at(-1).detail.scene,room);assert.equal(calls.at(-1).id,op.id);
   assert.equal(node.querySelector('.npcSceneName').textContent,op.label);
   if(op.battle)assert.equal(node.querySelector('img').src,'/legacy/UI/tower/'+op.art+'.svg');
  }
 }
 assert.equal(calls.length,48);e.load('towerHall');assert.equal(e.container.querySelectorAll('.tower-trim').length,0);
});

test('昆塔秘籍 · 隐卫道场问号牌可翻阅攻略，有师父时保留原拜访及独立秘籍按钮',async()=>{
 const e=setup(),calls=[],self={account:'1234567',name:'本人',server:1};
 let holder=null;
 e.root.BoxAPI={getProfile:()=>self,request:async()=>({serverTime:700,kunta:null,dojoVisitors:{holder}})};
 e.root.BoxGame={openYinweiFrame:(...args)=>calls.push(args)};
 e.load('meditationRoom');await new Promise(resolve=>setImmediate(resolve));
 const pass=e.container.querySelector('.dojo-lessons'),master=e.container.querySelector('.dojo-master');
 assert.ok(pass);assert.ok(master.hidden);assert.equal(pass.getAttribute('aria-label'),'昆塔秘籍');
 pass.click();assert.deepEqual(calls[0],['canvas/yinwei/index.html?view=lessons','昆塔秘籍','meditationRoom']);
 holder={account:'1234568',name:'热心师父'};e.root.emit('box:dojo-changed',{detail:{account:self.account}});
 await new Promise(resolve=>setImmediate(resolve));assert.equal(master.hidden,false);master.click();pass.click();
 assert.match(calls[1][0],/sparring\.html\?target=1234568/);assert.deepEqual(calls[2],calls[0]);
 const family=e.container.querySelector('.dojo-family');family.click();
 assert.deepEqual(calls[3],['canvas/yinwei/sparring.html?school=1','我的师门','meditationRoom']);
 e.load('towerHall');pass.click();family.click();assert.equal(calls.length,4);
});

test('隐卫道场旧版打坐和太极鼓独立，未收功有标识，切场后旧入口不再开启',async()=>{
 const e=setup(),calls=[],p={account:'1234567',name:'青松',server:1};
 e.root.BoxAPI={getProfile:()=>p,request:async()=>({serverTime:700,
  kunta:{account:p.account,level:1,revision:1,xpPercent:0,dojo:{meditating:true}},dojoVisitors:{}})};
 e.root.BoxGame={openYinweiFrame:(...args)=>calls.push(args)};
 e.load('meditationRoom');await new Promise(resolve=>setImmediate(resolve));
 const old=e.container.querySelector('.dojo-rest');
 assert.match(old.textContent,/旧版打坐.*查看/);
 old.click();e.container.querySelector('.dojo-drum').click();
 assert.deepEqual(calls,[['canvas/yinwei/meditation.html','旧版打坐','meditationRoom'],
  ['canvas/yinwei/training.html','隐卫训练','meditationRoom']]);
 p.server=2;old.click();p.server=1;e.load('towerHall');old.click();assert.equal(calls.length,2);
});

test('隐卫道场墙面悬赏令点击打开，离开后旧按钮不生效',async()=>{
 const e=setup(),calls=[],self={account:'1234567',name:'本人',server:1};
 e.root.BoxAPI={getProfile:()=>self,request:async()=>({serverTime:700,kunta:null,dojoVisitors:{}})};
 e.root.BoxGame={openBounty:()=>calls.push('open')};
 e.load('meditationRoom');await new Promise(resolve=>setImmediate(resolve));
 const board=e.container.querySelector('.dojo-bounty');assert.equal(board.getAttribute('aria-label'),'怪物悬赏令');
 board.click();assert.deepEqual(calls,['open']);e.load('towerHall');board.click();assert.equal(calls.length,1);
});

test('选层大厅按本人进度展示九块石头，旧战绩回包和迟到的确认都不能改场景',async()=>{
 const e=setup(),p={account:'7890001',server:1},requests=[],modals=[],opened=[];
 e.root.BoxAPI={getProfile:()=>p,request:url=>new Promise(resolve=>requests.push({resolve,url}))};
 e.root.swal=opts=>new Promise(resolve=>modals.push({opts,resolve}));
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 const answer=(i,revision,floor)=>requests[i].resolve({kunta:{account:p.account,revision,towerProgress:{
  floor,complete:false,keeper:{targetId:999+5*floor,name:floor===1?'护目战神':'钢甲螺蛳',level:10*floor,fee:{energy:10,orders:10+10*floor}}}}});
 e.load('towerHall');e.fullyLoaded();
 assert.equal(requests.length,1);assert.equal(requests[0].url,'/api/kunta');
 const enter=floor=>e.root.BoxSceneDecorations.enterTower(floor,()=>opened.push(floor));
 const early=enter(1);
 e.root.emit('box:kunta-updated',{detail:{account:p.account,revision:3}});
 answer(0,1,1);await settle();assert.equal(requests.length,2);assert.deepEqual(opened,[]);
 answer(1,3,2);await early;
 assert.deepEqual(opened,[1]);assert.match(e.document.getElementById('towerPass').textContent,/钢甲螺蛳/);
 assert.equal(e.document.getElementById('tower2F').dataset.towerState,'可挑战');
 assert.equal(e.document.getElementById('tower3F').dataset.towerState,'未开启');
 const refused=enter(3);await settle();assert.match(modals[0].opts.text,/钢甲螺蛳.*30 个密令/);
 modals[0].resolve(false);await refused;assert.deepEqual(opened,[1]);
 const delayed=enter(9);await settle();e.load('midao');modals[1].resolve(true);await delayed;
 assert.equal(e.exits.length,0);assert.ok(!e.document.getElementById('towerPass'));
 e.load('towerHall');const waiting=enter(1);p.account='7800002';e.root.emit('box:profile');answer(2,7,2);
 await waiting;assert.deepEqual(opened,[1]);assert.equal(e.exits.length,0);assert.ok(!e.document.getElementById('towerPass'));
});
test('大厅服务器读取失败可以重试，未登记只带路去铁甲守卫',async()=>{
 const e=setup(),p={account:'7330001',server:1};
 let calls=0;
 e.root.BoxAPI={getProfile:()=>p,request:async()=>{if(!calls++)throw Error('offline');return {kunta:null};}};
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 e.load('towerHall');await settle();
 const pass=e.document.getElementById('towerPass');assert.match(pass.textContent,/重新读取/);
 pass.click();await settle();assert.match(pass.textContent,/成为隐卫/);
 pass.click();assert.deepEqual(e.exits.map(d=>d.target),['midao']);
});

test('道场右侧的战绩按钮直达本人记录，离场立即失效',async()=>{
 const e=setup(),calls=[],self={account:'1234567',name:'本人',server:1};
 e.root.BoxAPI={getProfile:()=>self,request:async()=>({serverTime:700,kunta:null,dojoVisitors:{}})};
 e.root.BoxGame={openYinweiFrame:(...args)=>calls.push(args)};
 e.load('meditationRoom');await new Promise(resolve=>setImmediate(resolve));
 const button=e.container.querySelector('.n6');
 assert.equal(button.getAttribute('aria-label'),'战绩');
 assert.equal(e.container.querySelectorAll('.dojo-nav').length,7);
 button.click();assert.deepEqual(calls,[['canvas/yinwei/records.html','隐卫战绩','meditationRoom']]);
 e.load('towerHall');button.click();assert.equal(calls.length,1);
});

test('隐卫道场左边的任务与右边的使命各开一页，换站或离开不响应旧卷轴',async()=>{
 const e=setup(),calls=[],p={account:'1234567',name:'练习生',server:1};
 e.root.BoxAPI={getProfile:()=>p,request:async()=>({serverTime:700,kunta:null,dojoVisitors:{}})};
 e.root.BoxGame={openYinweiFrame:(...args)=>calls.push(args)};
 e.load('meditationRoom');await new Promise(resolve=>setImmediate(resolve));
 const scroll=e.container.querySelector('.dojo-tasks'),rail=e.container.querySelector('.dojo-rail');
 assert.equal(scroll.getAttribute('aria-label'),'隐卫任务');
 assert.ok(!scroll.textContent); // The background already contains the label.
 assert.ok(!rail.querySelector('.dojo-tasks'));scroll.click();rail.querySelector('.n1').click();
 assert.deepEqual(calls,[['canvas/yinwei/tasks.html?v=video-625','隐卫任务','meditationRoom'],
  ['canvas/yinwei/index.html?view=missions','隐卫使命','meditationRoom']]);
 p.server=2;scroll.click();p.server=1;e.load('towerHall');scroll.click();assert.equal(calls.length,2);
});
