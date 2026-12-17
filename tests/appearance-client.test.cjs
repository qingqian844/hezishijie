const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const appearanceSource=fs.readFileSync(path.join(__dirname,'../public/legacy/local-appearance.js'),'utf8');
const apiSource=fs.readFileSync(path.join(__dirname,'../public/legacy/local-api.js'),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const catalog={skinColors:[
  {id:'amber',name:'琥珀黄',color:'#FFBF0C'},
  {id:'cherry',name:'樱桃粉',color:'#FFC2E2'},
  {id:'spinel',name:'尖晶蓝',color:'lightblue'},
  {id:'glass',name:'琉璃色',color:'rgba(255, 255, 255, 0.3)'}
],skinCosts:{standard:100,custom:2000,customGem:'12'}};
function account(overrides={}){
  return {account:'1012121',name:'Appearance test',skin:'lightblue',coins:3000,bankCoins:87,outfit:{hat:'n95'},inventory:{caps:[['n95','帽子']],transports:[],gems:[['12','炫彩石',0,'Infinity'],['9','樱桃石',0,'Infinity']]},...overrides};
}
function setup(initial=account()){
  const events={},requests=[],confirmations=[],storage=new Map(),painted=[];
  const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
  function matches(node,selector){
    selector=selector.trim();
    if(selector.includes(':not(:disabled)')){if(node.disabled)return false;selector=selector.replace(':not(:disabled)','');}
    if(selector.includes(':disabled')){if(!node.disabled)return false;selector=selector.replace(':disabled','');}
    if(selector.startsWith('#'))return node.id===selector.slice(1);
    if(selector.startsWith('.'))return node.className.split(/\s+/).includes(selector.slice(1));
    const attribute=/^\[([^=\]]+)(?:=["']?([^"'\]]+)["']?)?\]$/.exec(selector);
    if(attribute){const value=node.getAttribute(attribute[1]);return value!==null&&(attribute[2]===undefined||value===attribute[2]);}
    return node.tagName.toLowerCase()===selector;
  }
  class Event{
    constructor(type,options={}){Object.assign(this,options);this.type=type;this.bubbles=options.bubbles!==false;this.defaultPrevented=false;this.propagationStopped=false;}
    preventDefault(){this.defaultPrevented=true;}
    stopPropagation(){this.propagationStopped=true;}
    stopImmediatePropagation(){this.propagationStopped=true;this.immediateStopped=true;}
  }
  class Style{
    constructor(){this._cssText='';}
    set cssText(value){for(const key of Object.keys(this))delete this[key];this._cssText=String(value);}
    get cssText(){return this._cssText;}
    setProperty(key,value){this[key]=String(value);}
    removeProperty(key){delete this[key];}
  }
  class Element{
    constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.parentNode=null;this.attributes={};this.dataset={};this.style=new Style();this.events={};this.className='';this.id='';this.disabled=false;this.hidden=false;this._text='';this.tabIndex=-1;this.classList={add:(...names)=>{this.className=[...new Set([...this.className.split(/\s+/),...names])].filter(Boolean).join(' ');},remove:(...names)=>{this.className=this.className.split(/\s+/).filter(name=>!names.includes(name)).join(' ');},contains:name=>this.className.split(/\s+/).includes(name)};}
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}
    set textContent(value){this._text=String(value);this.children.forEach(child=>{child.parentNode=null;});this.children=[];}
    get isConnected(){return this===body||!!this.parentNode?.isConnected;}
    append(...children){for(const child of children){if(child.parentNode)child.remove();child.parentNode=this;this.children.push(child);}}
    appendChild(child){this.append(child);return child;}
    replaceChildren(...children){this.children.forEach(child=>{child.parentNode=null;});this.children=[];this._text='';this.append(...children);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;}
    setAttribute(name,value){this.attributes[name]=String(value);if(name==='id')this.id=String(value);if(name==='tabindex')this.tabIndex=Number(value);}
    getAttribute(name){if(name==='id')return this.id||null;if(name==='tabindex')return this.tabIndex>=0?String(this.tabIndex):null;return this.attributes[name]??null;}
    removeAttribute(name){delete this.attributes[name];if(name==='id')this.id='';}
    addEventListener(type,fn){(this.events[type]??=[]).push(fn);}
    removeEventListener(type,fn){this.events[type]=(this.events[type]||[]).filter(listener=>listener!==fn);}
    querySelectorAll(selector){const choices=selector.split(',');return descendants(this).filter(child=>choices.some(choice=>matches(child,choice)));}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    focus(){if(this.isConnected)document.activeElement=this;}
    cloneNode(deep){const clone=new Element(this.tagName);clone.className=this.className;clone.id=this.id;clone._text=this._text;clone.attributes={...this.attributes};clone.dataset={...this.dataset};Object.assign(clone.style,this.style);clone.disabled=this.disabled;clone.tabIndex=this.tabIndex;if(deep)this.children.forEach(child=>clone.append(child.cloneNode(true)));return clone;}
    dispatchEvent(event){
      if(!event.target)event.target=this;
      for(let current=this;current;current=event.bubbles?current.parentNode:null){
        event.currentTarget=current;
        current['on'+event.type]?.(event);
        for(const fn of current.events[event.type]||[]){fn(event);if(event.immediateStopped)break;}
        if(event.propagationStopped)break;
      }
      if(event.bubbles&&!event.propagationStopped){for(const fn of document.events[event.type]||[])fn(event);if(!event.propagationStopped)context.dispatchEvent(event);}
      return !event.defaultPrevented;
    }
    click(){if(!this.disabled)this.dispatchEvent(new Event('click'));}
  }
  const body=new Element('body'),map=new Element(),trigger=new Element('button'),avatar=new Element(),face=new Element('path'),mouth=new Element('path'),name=new Element('div');
  map.id='mapContainer';trigger.id='appearanceOpener';avatar.id='move';avatar.className='sprite moving spring';avatar.style.left='512px';avatar.dataset.dir='5';
  face.id='liveFace';face.className='spriteFace';face.style.fill=initial.skin;mouth.className='spriteMouth';mouth.style.fill=initial.skin;name.className='name';name.textContent=initial.name;avatar.append(face,mouth,name);map.append(avatar);body.append(map,trigger);
  const document={body,activeElement:trigger,events:{},createElement:tag=>new Element(tag),getElementById:id=>[body,...descendants(body)].find(node=>node.id===id)||null,querySelector:selector=>body.querySelector(selector),addEventListener(type,fn){(this.events[type]??=[]).push(fn);},removeEventListener(type,fn){this.events[type]=(this.events[type]||[]).filter(listener=>listener!==fn);}};
  const context={document,console,setTimeout,clearTimeout,AbortController,CustomEvent:Event,Event,
    localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,String(value)),removeItem:key=>storage.delete(key)},location:{origin:'http://appearance.test'},
    BoxInventory:{applyHat(copy,hat){assert.notEqual(copy,avatar);copy.dataset.hat=hat;painted.push({copy,hat});}},
    fetch:(url,options)=>new Promise((resolve,reject)=>{const request={url:String(url),options,resolve,reject,settled:false};requests.push(request);options.signal?.addEventListener('abort',()=>{if(!request.settled){request.settled=true;reject(Error('Aborted'));}});}),
    swal:options=>new Promise(resolve=>confirmations.push({options,resolve,settled:false})),
    addEventListener(type,fn){(events[type]??=[]).push(fn);},removeEventListener(type,fn){events[type]=(events[type]||[]).filter(listener=>listener!==fn);},
    dispatchEvent(event){for(const fn of events[event.type]||[])fn(event);return !event.defaultPrevented;}};
  context.window=context;context.parent=context;
  vm.runInNewContext(apiSource,context);context.BoxAPI.adopt(initial);vm.runInNewContext(appearanceSource,context);
  const api=context.BoxAppearance,get=id=>document.getElementById(id);
  function reply(request,data,status=200){assert.ok(request&&!request.settled);request.settled=true;request.resolve({ok:status>=200&&status<300,status,json:async()=>data});}
  function confirm(index,answer){const dialog=confirmations[index];assert.ok(dialog&&!dialog.settled);dialog.settled=true;dialog.resolve(answer);}
  const posts=()=>requests.filter(request=>request.options.method==='POST');
  async function open(value=catalog){const promise=api.open();const request=requests.at(-1);assert.equal(request.url,'/api/catalog');reply(request,value);await promise;return get('appearanceLayer');}
  function mineral(id){return get('appearanceLayer').querySelectorAll('button').find(button=>button.dataset.gem===String(id));}
  function custom(color){const input=get('appearanceCustom');if(input.disabled)return;input.value=color;input.dispatchEvent(new Event('input'));}
  async function dispose(){for(const dialog of confirmations)if(!dialog.settled){dialog.settled=true;dialog.resolve(false);}for(const request of requests)if(!request.settled){request.settled=true;request.reject(Error('Test cleanup'));}await settle();api.close();}
  return {api,context,document,requests,confirmations,storage,painted,get,open,reply,confirm,posts,mineral,custom,dispose,trigger,avatar,face,get profile(){return context.BoxAPI.getProfile();},event:(type,options)=>new Event(type,options)};
}

test('catalog and portrait use the current API profile; previews do not mutate the avatar, wallet or inventory',async t=>{
  const initial=account({coins:3287});const e=setup(initial);t.after(e.dispose);
  e.storage.set('box-world-profile',JSON.stringify(account({account:'stale',coins:0,skin:'#111111'})));
  await e.open();assert.equal(e.get('appearanceCoins').textContent,'盒币：3287');assert.equal(e.get('appearancePortraitAvatar').querySelector('.spriteFace').style.fill,'lightblue');
  const before=JSON.stringify(initial);e.mineral('9').click();
  assert.equal(e.get('appearanceAvatar').querySelector('.spriteFace').style.fill,'#FFC2E2');assert.equal(e.get('appearanceAvatar').dataset.hat,'default');assert.equal(e.get('appearancePortraitAvatar').dataset.hat,'n95');
  assert.equal(e.profile,initial);assert.equal(JSON.stringify(e.profile),before);assert.equal(e.face.style.fill,'lightblue');assert.equal(e.avatar.className,'sprite moving spring');assert.equal(e.avatar.id,'move');assert.equal(e.face.id,'liveFace');assert.equal(e.posts().length,0);
});

test('restoring a preview and declining confirmation make no appearance API request',async t=>{
  const initial=account(),e=setup(initial);t.after(e.dispose);await e.open();e.mineral('8').click();e.get('appearanceRestore').click();
  assert.equal(e.get('appearanceAvatar').querySelector('.spriteFace').style.fill,initial.skin);assert.equal(e.get('appearanceApply').disabled,true);assert.equal(e.posts().length,0);
  e.mineral('9').click();e.get('appearanceApply').click();assert.equal(e.confirmations.length,1);e.confirm(0,false);await settle();
  assert.equal(e.posts().length,0);assert.equal(e.profile,initial);assert.equal(e.get('appearanceAvatar').querySelector('.spriteFace').style.fill,initial.skin);assert.equal(e.get('appearanceCustom').disabled,false);
});

test('same colour, insufficient coins and missing rainbow stone cannot submit',async t=>{
  for(const spec of [
    {profile:account({skin:'LIGHTBLUE'}),select:e=>e.mineral('6').click()},
    {profile:account({coins:99}),select:e=>e.mineral('9').click()},
    {profile:account({inventory:{gems:[],caps:[],transports:[]}}),select:e=>e.custom('#123456')}
  ]){
    const e=setup(spec.profile);try{await e.open();spec.select(e);assert.equal(e.get('appearanceApply').disabled,true);e.get('appearanceApply').click();await settle();assert.equal(e.confirmations.length,0);assert.equal(e.posts().length,0);assert.equal(e.profile,spec.profile);}finally{await e.dispose();}
  }
});

test('a custom hex equal to the existing CSS named colour is not a paid change',async t=>{
  const e=setup();t.after(e.dispose);await e.open();e.custom('#ADD8E6');assert.equal(e.get('appearanceApply').disabled,true);e.get('appearanceApply').click();assert.equal(e.confirmations.length,0);assert.equal(e.posts().length,0);
});

test('confirmation freezes repeated submissions and sends at most one appearance mutation',async t=>{
  const e=setup();t.after(e.dispose);await e.open();e.mineral('9').click();e.get('appearanceApply').click();e.get('appearanceApply').click();
  assert.equal(e.confirmations.length,1);assert.equal(e.get('appearanceApply').disabled,true);assert.equal(e.get('appearanceCustom').disabled,true);
  e.confirm(0,true);await settle();assert.equal(e.posts().length,1);assert.deepEqual(JSON.parse(e.posts()[0].options.body),{mode:'standard',color:'#FFC2E2'});
  const result=account({skin:'#FFC2E2',coins:2900});e.reply(e.posts()[0],{profile:result,appearance:{changed:true,price:100,gemUsed:false}});await settle();assert.equal(e.profile,result);
});

test('confirmation rechecks the latest account after coins or stones change in another action',async t=>{
  const e=setup();t.after(e.dispose);await e.open();e.custom('#123456');e.get('appearanceApply').click();
  const depleted=account({coins:100,inventory:{gems:[],caps:[],transports:[]}});e.context.BoxAPI.adopt(depleted);e.confirm(0,true);await settle();
  assert.equal(e.posts().length,0);assert.equal(e.profile,depleted);assert.equal(e.get('appearanceCustom').disabled,false);assert.equal(e.get('appearanceCoins').textContent,'盒币：100');
});

test('failed saving does not fake success or stay busy; retry adopts the exact returned server profile',async t=>{
  const initial=account(),e=setup(initial);t.after(e.dispose);await e.open();e.mineral('9').click();e.get('appearanceApply').click();e.confirm(0,true);await settle();
  assert.equal(e.profile,initial);e.reply(e.posts()[0],{message:'服务器没有批准变色'},409);await settle();
  assert.equal(e.profile,initial);assert.equal(e.get('appearanceStatus').textContent,'服务器没有批准变色');assert.equal(e.get('appearanceCustom').disabled,false);assert.equal(e.get('appearanceClose').disabled,false);assert.equal(e.face.style.fill,initial.skin);
  e.mineral('8').click();assert.equal(e.get('appearanceApply').disabled,false);e.get('appearanceApply').click();e.confirm(1,true);await settle();
  const authoritative=account({skin:'#FFBF0C',coins:3333,bankCoins:444,inventory:{gems:[['12','炫彩石',0,'Infinity']],caps:[],transports:[]}});
  e.reply(e.posts()[1],{profile:authoritative,appearance:{changed:true,price:100,gemUsed:false}});await settle();
  assert.equal(e.profile,authoritative);assert.equal(e.get('appearanceCoins').textContent,'盒币：3333');assert.equal(e.get('appearancePortraitAvatar').querySelector('.spriteFace').style.fill,authoritative.skin);assert.match(e.get('appearanceStatus').textContent,/成功/);assert.equal(e.get('appearanceApply').disabled,true);assert.equal(e.get('appearanceCustom').disabled,false);
});

test('dialog traps keyboard focus, blocks movement and pointer events, and restores focus when dismissed',async t=>{
  const e=setup();t.after(e.dispose);await e.open();let movement=0,pointers=0;e.context.addEventListener('keydown',()=>movement++);e.context.addEventListener('pointerdown',()=>pointers++);
  const first=e.get('appearanceClose'),last=e.get('appearanceRestore');last.focus();const tab=e.event('keydown',{key:'Tab'});last.dispatchEvent(tab);assert.equal(e.document.activeElement,first);assert.equal(tab.defaultPrevented,true);
  first.focus();first.dispatchEvent(e.event('keydown',{key:'Tab',shiftKey:true}));assert.equal(e.document.activeElement,last);
  e.get('appearanceCustom').focus();e.get('appearanceCustom').dispatchEvent(e.event('keydown',{key:'ArrowRight'}));e.get('appearanceCustom').dispatchEvent(e.event('pointerdown'));assert.equal(movement,0);assert.equal(pointers,0);
  const layer=e.get('appearanceLayer');layer.dispatchEvent(e.event('keydown',{key:'Escape'}));assert.equal(e.get('appearanceLayer'),null);assert.equal(layer.isConnected,false);assert.equal(e.document.activeElement,e.trigger);assert.equal(e.posts().length,0);
});

test('scene changes remove a pending saving dialog and its late reply never recreates scene nodes',async t=>{
  const e=setup();t.after(e.dispose);await e.open();e.mineral('9').click();e.get('appearanceApply').click();e.confirm(0,true);await settle();const layer=e.get('appearanceLayer');
  e.context.dispatchEvent(e.event('box:scenechanged',{detail:{id:'5'}}));assert.equal(e.get('appearanceLayer'),null);assert.equal(layer.isConnected,false);
  const authoritative=account({skin:'#FFC2E2',coins:2900});e.reply(e.posts()[0],{profile:authoritative,appearance:{changed:true}});await settle();assert.equal(e.profile,authoritative);assert.equal(e.get('appearanceLayer'),null);assert.equal(e.posts().length,1);
});

test('a superseded catalog success or failure cannot overwrite the reopened dialog',async t=>{
  for(const staleFails of [false,true]){
    const e=setup();try{
      const oldOpen=e.api.open(),oldRequest=e.requests[0];e.api.close();const newOpen=e.api.open(),newRequest=e.requests[1];
      const fresh={...catalog,skinColors:catalog.skinColors.map(row=>row.id==='amber'?{...row,color:'#112233',name:'新目录颜色'}:row)};e.reply(newRequest,fresh);await newOpen;
      if(staleFails)e.reply(oldRequest,{message:'旧目录请求失败'},503);else e.reply(oldRequest,catalog);await oldOpen;
      assert.doesNotMatch(e.get('appearanceStatus').textContent,/无法|失败/);e.mineral('8').click();assert.equal(e.get('appearanceName').textContent,'新目录颜色');assert.equal(e.get('appearanceAvatar').querySelector('.spriteFace').style.fill,'#112233');assert.equal(e.posts().length,0);
    }finally{await e.dispose();}
  }
});

test('换色试戴使用正面的盒头，清掉复制来的帽层和脸窗，不改变行走方向',async t=>{
  const e=setup();t.after(e.dispose);
  const front=e.avatar.cloneNode(true);front.id='bpAvatar';
  front.querySelector('.spriteFace').classList.add('front');
  front.querySelector('.spriteFace').setAttribute('data-head-clip','1');
  front.querySelector('.spriteFace').setAttribute('clip-path','url(#last-hat)');
  const mount=e.document.createElement('g');mount.className='native-avatar-wear-layer';
  front.append(mount);e.document.body.append(front);
  await e.open();
  for(const id of ['appearancePortraitAvatar','appearanceAvatar']){
    const doll=e.get(id);
    assert.equal(doll.dataset.dir,'3');
    assert.ok(doll.querySelector('.front'));
    assert.equal(doll.querySelector('.front').getAttribute('clip-path'),null);
    assert.equal(doll.querySelector('.native-avatar-wear-layer'),null);
  }
  assert.equal(e.avatar.dataset.dir,'5');
  assert.equal(front.querySelector('.front').getAttribute('clip-path'),'url(#last-hat)');
  assert.equal(front.querySelector('.native-avatar-wear-layer'),mount);
});
