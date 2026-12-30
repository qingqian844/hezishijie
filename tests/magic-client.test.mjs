import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {Node} from './helpers/native-geometry-harness.cjs';
const file=(s)=>fs.readFileSync(new URL('../public/legacy/'+s,import.meta.url),'utf8');
const source=file('local-magic.js');
const catalog=JSON.parse(file('data/magic-items.json'));
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const rows=(...ids)=>ids.map(id=>[catalog.find(x=>x.id===id).name,id,3,2]);
const fx=(id,data={})=>({account:'2002',target:'1001',itemId:id,duration:catalog.find(x=>x.id===id).duration,...data});

class Element extends Node {
  constructor(id,tag='div'){
    super(tag);this.id=id;this.events={};
    this.style.setProperty=(k,v)=>{this.style[k]=v;};
  }
  append(...nodes){nodes.forEach(n=>this.appendChild(n));}
  addEventListener(type,fn){(this.events[type]??=[]).push(fn);}
  fire(type,fields={}){for(const fn of this.events[type]||[])fn({target:this,preventDefault(){},stopPropagation(){},...fields});}
  click(){if(!this.disabled)this.fire('click');}
  getBoundingClientRect(){return this.rect||{left:0,top:0,width:24,height:32};}
  contains(node){return node===this||this.children.some(c=>c.contains(node));}
  focus(){this.focused=true;}
}
async function run(items=[],config={}){
  let seq=0;
  const timers=new Map(),frames=new Map(),sent=[],opened=[],requests=[],adopted=[];
  const document=new Element('doc'),body=document.body=new Element('body');
  const root=new Element('window');
  const nodes=['mapContainer','magicPanel','magicProps','move'].map(id=>new Element(id));
  const [stage,panel,open,me]=nodes;
  const peer=new Element('');peer.className='sprite remote-avatar';peer.dataset.account='2002';
  const name=new Element('');name.className='name';name.textContent='星星糖';peer.append(name);
  body.connected=true;body.append(stage,panel,open);stage.append(me,peer);
  stage.rect={left:24,top:11,width:512,height:315};
  peer.rect={left:324,top:180,width:25,height:32};
  document.createElement=tag=>new Element('',tag);
  document.getElementById=id=>nodes.find(n=>n.id===id);
  const profile={account:'1001',inventory:{items}};
  root.BoxAPI={getProfile:()=>profile,adopt:p=>adopted.push(p),
    request:(url,opts)=>new Promise(resolve=>requests.push({url,opts,resolve}))};
  root.BoxOnline={sceneEpoch:1,ready:true,room:{scene:'1'},rejoin(){this.rejoining=true;},
    castMagic(value){sent.push({...value});return config.connected!==false;}};
  root.BoxGame={closePanels(){root.BoxMagic.close();},openFrame:(...args)=>opened.push(args)};
  vm.runInNewContext(source,{document,window:root,fetch:config.fetch||(()=>Promise.resolve({ok:true,json:()=>catalog})),
    setTimeout(fn,ms){timers.set(++seq,{fn,ms});return seq;},clearTimeout(id){timers.delete(id);},
    requestAnimationFrame(fn){frames.set(++seq,fn);return seq;},cancelAnimationFrame(id){frames.delete(id);}});
  const api=root.BoxMagic;
  api.presence({ticket:'first',effects:[]});
  await settle();
  const el=name=>body.querySelector('.magic-'+name);
  function expire(ms){
    const [key,timer]=[...timers].find(([,job])=>job.ms===ms)||[];
    assert.ok(timer,'timer '+ms+' ms');timers.delete(key);timer.fn();
  }
  return {api,stage,open,panel,me,peer,profile,items,root,sent,opened,document,timers,frames,el,expire,requests,adopted};
}

test('the actual tray groups stacks, never includes ingredients and opens the magic store even without items',async()=>{
  const e=await run([['蜂蜜','fengmi',3],...rows('bubblegum','waterball'),['水球','waterball',3]]);
  e.api.toggle();assert.equal(e.open.getAttribute('aria-expanded'),'true');
  assert.deepEqual(e.panel.querySelectorAll('.magic-item').map(n=>n.getAttribute('aria-label')),['水球，剩余 3 件','泡泡糖，剩余 2 件']);
  e.el('item').fire('focus');assert.match(e.el('tip').textContent,/水球/);
  e.el('restock').click();assert.equal(e.panel.style.display,'none');
  assert.deepEqual(e.opened,[['canvas/mall/mall.html#magic','盒子商城']]);
  e.profile.inventory.items=[];e.api.toggle();assert.ok(e.el('empty'));assert.equal(e.el('item'),null);
  e.el('store').click();assert.equal(e.opened.length,2);
});

test('hovering, cancelling and clicking the ground do not consume props; actors track scaled stage positions',async()=>{
  const e=await run(rows('waterball','feather'));
  e.api.select('waterball');assert.equal(e.frames.size,1);
  const button=e.el('aim').querySelectorAll('.magic-target').at(-1);
  assert.equal(button.getAttribute('aria-label'),'选择星星糖');
  assert.equal(button.style.left,'625px');assert.equal(button.style.top,'338px');
  e.el('aim').fire('click',{clientX:240,clientY:128});
  assert.match(e.el('notice').textContent,/小盒子/);
  e.document.fire('keydown',{key:'Escape'});assert.equal(e.frames.size,0);assert.equal(e.el('aim'),null);assert.ok(e.open.focused);
  e.api.select('feather');assert.equal(e.el('aim').querySelectorAll('.magic-target').length,1);
  e.document.fire('contextmenu');assert.equal(e.sent.length,0);assert.equal(e.frames.size,0);
  e.api.select('waterball');e.el('aim').querySelectorAll('.magic-target').at(-1).click();
  assert.deepEqual(e.sent,[{ticket:'first',itemId:'waterball',target:'2002'}]);
  assert.equal(e.el('aim'),null);assert.equal(e.items[0][3],2);
  e.api.select('feather');assert.equal(e.el('aim'),null);
  e.api.reply({ok:false,message:'对方已经走了',ticket:'first'});
  assert.equal(e.el('notice').textContent,'对方已经走了');assert.deepEqual(e.items,rows('waterball','feather'));
  e.api.select('waterball');e.el('self').click();
  e.api.reply({ok:true,ticket:'second'});
  e.api.toggle();assert.equal(e.el('count').textContent,'2');
  e.profile.inventory.items[0][3]=1;e.root.fire('box:profile');
  assert.equal(e.panel.querySelectorAll('.magic-count')[1].textContent,'1');
  e.api.select('feather');e.el('self').click();
  assert.deepEqual(e.sent.at(-1),{itemId:'feather',ticket:'second',target:'1001'});
});

test('a scene change or a disappearing stack cancels aiming; an expired scope cannot send the old ticket',async()=>{
  const e=await run(rows('libao','spotlight'));
  e.api.select('libao');e.root.BoxOnline.sceneEpoch++;e.el('aim').fire('click',{clientX:250,clientY:100});
  assert.equal(e.sent.length,0);assert.match(e.el('notice').textContent,/变化/);
  e.api.select('spotlight');e.profile.inventory.items.pop();e.el('self').click();assert.equal(e.sent.length,0);
  e.api.select('libao');e.root.fire('box:scenechanged');assert.equal(e.el('aim'),null);
  e.api.select('libao');assert.match(e.el('notice').textContent,/还没连上/);
  e.api.presence({ticket:'new'});e.api.select('libao');e.el('aim').fire('click',{clientX:250,clientY:100});
  assert.deepEqual(e.sent,[{itemId:'libao',ticket:'new',x:452,y:178}]);
});

test('the photo booth and cloned peers never inherit temporary changes and joining late only plays the remainder',async()=>{
  const e=await run();
  e.api.presence({ticket:'new',effects:[fx('bubblegum',{remaining:2800}),fx('spotlight',{target:'2002',remaining:389})]});
  assert.ok(e.me.classList.contains('magic-bubblegum'));assert.ok(e.peer.querySelector('.magic-light-pool'));
  e.expire(389);assert.equal(e.peer.querySelector('.magic-charm'),null);
  e.api.receive(fx('qingteng'));e.expire(2800);assert.equal(e.me.classList.contains('magic-bubblegum'),false);
  assert.equal(e.me.querySelectorAll('.magic-spinner').length,3);
  e.api.receive(fx('bianbiandou',{form:3}));assert.match(e.el('aura-bianbiandou').style.backgroundImage,/pkx\.png/);
  e.api.clearAvatar(e.me);assert.equal(e.timers.size,0);assert.equal(e.el('charm'),null);
  e.api.receive(fx('mushroom'));assert.ok(e.me.classList.contains('magic-mushroom'));
  e.api.receive(fx('sparkler',{x:180,y:160}));assert.equal(e.el('fireworks').children.length,14);
  e.api.receive(fx('waterball',{x:220,y:350,from:{x:500,y:240}}));assert.equal(e.el('waterball').style['--dx'],'-280px');
  e.api.receive(fx('feather',{from:{x:12,y:72},destination:{x:323,y:277}}));assert.equal(e.el('arrival').style.left,'348px');
  e.root.fire('pagehide');assert.equal(e.timers.size,0);assert.equal(e.el('charm'),null);assert.equal(e.el('fx'),null);
  assert.equal(e.me.classList.contains('magic-mushroom'),false);
});

test('watchdog never resends, refreshes the current inventory after the new presence, and drops stale reads',async()=>{
  const e=await run(rows('qingteng'));
  e.api.select('qingteng');e.el('self').click();e.expire(6000);
  assert.equal(e.root.BoxOnline.rejoining,true);assert.equal(e.sent.length,1);
  e.api.presence({ticket:'new'});
  assert.equal(e.requests[0].url,'/api/session');assert.equal(e.requests[0].opts.adoptProfile,false);
  e.api.reset();e.requests[0].resolve({profile:{account:'1001',revision:3}});await settle();
  assert.equal(e.adopted.length,0);
  e.api.presence({ticket:'next'});e.requests[1].resolve({profile:{account:'1001',revision:5}});await settle();
  assert.deepEqual(e.adopted,[{account:'1001',revision:5}]);assert.equal(e.sent.length,1);
});

test('a delayed response for another map cannot paint an effect after a new presence',async()=>{
  let complete;
  const e=await run(rows('mushroom'),{fetch:()=>new Promise(resolve=>{complete=resolve;})});
  e.api.receive(fx('mushroom'));e.api.presence({ticket:'new'});
  complete({ok:true,json:()=>catalog});await settle();
  assert.equal(e.me.classList.contains('magic-mushroom'),false);
  e.root.BoxOnline.room.scene='dada';e.api.select('mushroom');assert.equal(e.el('aim'),null);
  assert.match(e.el('notice').textContent,/普通场景/);
});

test('第三集四个魔法效果会清除，战斗栏火球不会混进魔法盒',async()=>{
  const e=await run(rows('icebomb','fireball','partyBomb','scepter','princessWand','chargeOrb'));
  e.api.toggle();
  assert.equal(e.panel.querySelectorAll('.magic-item').length,4);assert.equal(e.api.get('fireball'),undefined);
  assert.equal(e.api.get('icebomb'),undefined);
  e.api.select('icebomb');assert.equal(e.el('aim'),null);assert.equal(e.sent.length,0);
  e.api.select('fireball');assert.equal(e.el('aim'),null);assert.equal(e.sent.length,0);
  e.api.presence({ticket:'fresh',effects:[fx('scepter',{remaining:2300}),fx('chargeOrb',{remaining:2200}),fx('princessWand',{target:'2002',remaining:1700})]});
  assert.ok(e.el('aura-scepter'));assert.ok(e.el('aura-chargeOrb'));assert.ok(e.peer.querySelector('.magic-aura-princessWand'));
  e.api.receive(fx('partyBomb',{x:350,y:230}));assert.equal(e.el('pop').style.left,'350px');
  e.expire(1700);assert.equal(e.peer.querySelector('.magic-charm'),null);
  e.expire(2200);assert.equal(e.el('aura-chargeOrb'),null);assert.ok(e.el('aura-scepter'));
  e.api.reset();assert.equal(e.el('charm'),null);assert.equal(e.el('pop'),null);assert.equal(e.timers.size,0);
});

test('节庆魔法：同一魔法盒可选择所有非战斗道具，取消不扣，变身无他人按钮，不触发瞬移',async()=>{
  const e=await run(rows(...catalog.map(i=>i.id)));e.api.toggle();
  assert.equal(e.panel.querySelectorAll('.magic-item').length,20);
  assert.ok(e.el('restock').classList.contains('magic-restock-compact'));
  for(const id of ['16044','16050','16051','16052','16053']){
    const prop=e.api.get(id);assert.ok(prop.transform);assert.equal(prop.target,'self');
    e.api.select(id);assert.equal(e.el('aim').querySelectorAll('.magic-target').length,1);
    assert.match(e.el('instruction').querySelector('span').textContent,/点自己变身/);assert.doesNotMatch(e.el('instruction').querySelector('span').textContent,/入口/);
    e.el('cancel').click();assert.equal(e.sent.length,0);
    const shot=fx(id,{account:'1001',remaining:3178});
    e.api.receive(shot);assert.equal(e.me.classList.contains('magic-festival-form'),true);
    const avatar=e.me.querySelector('.magic-festival-art');assert.ok(avatar);
    assert.equal(avatar.style.backgroundImage,'url("'+prop.icon+'")');
    assert.equal(e.peer.querySelector('.magic-festival-art'),null);
    e.expire(3178);assert.equal(e.me.classList.contains('magic-festival-form'),false);
    assert.equal(e.me.querySelector('.magic-charm'),null);
    e.api.presence({ticket:'late',effects:[{...shot,target:'2002',account:'2002',remaining:2231}]});
    assert.ok(e.peer.querySelector('.magic-festival-art'));e.api.clearAvatar(e.peer);
    assert.equal(e.peer.classList.contains('magic-festival-form'),false);assert.equal(e.timers.size,0);
    e.api.receive({...shot,remaining:0});assert.equal(e.el('charm'),null);
  }
  e.api.select('16054');assert.match(e.el('instruction').querySelector('span').textContent,/点场景放花灯/);
  assert.equal(e.el('self'),null);e.el('aim').fire('click',{clientX:240,clientY:144});
  assert.deepEqual(e.sent,[{itemId:'16054',ticket:'late',x:432,y:266}]);
  e.api.reply({ticket:'ack',ok:true});e.api.receive(fx('16054',{x:432,y:266,remaining:4371}));
  const lamp=e.el('lanterns');assert.equal(lamp.children.length,3);assert.equal(lamp.style.left,'432px');
  assert.equal(e.el('fireworks'),null);e.expire(4371);assert.equal(e.el('lanterns'),null);
  e.api.receive(fx('16053',{account:'1001'}));e.root.fire('box:scenechanged');
  assert.equal(e.el('charm'),null);assert.equal(e.me.classList.contains('magic-festival-form'),false);
  assert.equal(e.timers.size,0);
});

test('节庆花灯不套用地图图片的 100% 宽度和负边距，窄落点也可见',()=>{
  const base=file('local-magic.css');
  const rule=base.match(/#mapContainer\s+\.magic-lantern\s*\{([^}]+)\}/);
  assert.match(base,/#mapContainer \.magic-lantern:first-child\{--spread:-\d+px/);
  assert.match(base,/#mapContainer \.magic-lantern:last-child\{--spread:\d+px/);
  assert.ok(rule);assert.match(rule[1],/width:\s*66px/);assert.match(rule[1],/margin:\s*0\b/);
  assert.match(base,/prefers-reduced-motion:\s*reduce\)\s*\{\s*#mapContainer \.magic-lantern\{animation:none/);
});

test('照相机占满第二十格时补货按钮外移；取景不触发魔法瞄准或扣除',async()=>{
  const e=await run(rows(...catalog.map(i=>i.id)));e.api.toggle();
  assert.ok(e.el('restock').classList.contains('magic-restock-outside'));
  const stock=JSON.stringify(e.items);
  e.api.select('16010');assert.equal(e.sent.length,0);assert.equal(e.el('aim'),null);
  const pages=new Set(file('local-game.js').match(/canvas\/moodnote\/index\.html\?v=video-\d+/g));
  assert.equal(pages.size,1,'主游戏各推推入口必须使用同一版本');
  const [page]=pages;
  assert.deepEqual(e.opened,[[page+'#camera','照相机']]);
  assert.equal(stock,JSON.stringify(e.items));assert.equal(e.panel.style.display,'none');
});

test('魔法盒超过二十件后可翻回旧物；香蕉炸弹只选落点，烟花按时清理',async()=>{
  const e=await run(rows(...catalog.map(item=>item.id)));
  e.api.toggle();assert.equal(e.panel.querySelectorAll('.magic-item').length,20);
  e.el('page').click();assert.equal(e.panel.querySelectorAll('.magic-item').length,
    catalog.filter(item=>item.target!=='battle').length-20);
  e.el('page').click();e.api.select('bananaPop');
  e.el('aim').fire('click',{clientX:250,clientY:100});
  assert.deepEqual(e.sent,[{itemId:'bananaPop',ticket:'first',x:452,y:178}]);
  e.api.receive(fx('bananaPop',{target:undefined,x:365,y:296}));
  assert.equal(e.el('bananas').children.length,12);assert.equal(e.el('bananas').style.left,'365px');
  e.expire(1950);assert.equal(e.el('bananas'),null);
});

test('灵音绕 · 六个音符只跟随目标，晚到按剩余秒数显示，离场清空',async()=>{
  const e=await run(rows('16040'));
  e.api.presence({ticket:'fresh',effects:[fx('16040',{remaining:1700,target:'2002'})]});await settle();
  const aura=e.peer.querySelector('.magic-aura-16040');
  assert.equal(aura.children.length,6);assert.ok(aura.children.every(child=>child.classList.contains('magic-note')));
  assert.equal(e.me.querySelector('.magic-aura-16040'),null);
  e.expire(1700);assert.equal(e.peer.querySelector('.magic-aura-16040'),null);
  e.api.receive(fx('16040',{duration:3000}));assert.equal(e.el('charm'),null);
  e.api.receive(fx('16040'));assert.ok(e.el('aura-16040'));
  e.api.reset();assert.equal(e.el('charm'),null);assert.equal(e.timers.size,0);
});
