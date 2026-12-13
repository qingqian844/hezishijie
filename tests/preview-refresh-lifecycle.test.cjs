'use strict';
// Controlled DOM/Promise lifecycle regression against the real two sources.
// No browser, server, synthetic UI acceptance or production request is claimed.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {Node}=require('./helpers/native-geometry-harness.cjs');
const candidate=path.resolve(path.join(__dirname,'..')),legacy=path.join(candidate,'public/legacy');
const override=process.env.HAT_PREVIEW_SOURCE_DIR?path.resolve(process.env.HAT_PREVIEW_SOURCE_DIR):null;
const read=name=>fs.readFileSync(path.join(override&&['local-inventory.js','local-hat-directions.js'].includes(name)?override:legacy,name),'utf8');
class InventoryNode extends Node{append(...nodes){nodes.forEach(node=>this.appendChild(node));}}
function fixture(){
  const html=new InventoryNode('html');html.connected=true;
  const create=(tag,classes='',id)=>{const node=new InventoryNode(tag,classes);if(id)node.setAttribute('id',id);return node;};
  const list=html.appendChild(create('div','','bpList')),avatar=html.appendChild(create('div','','avatar')),sprite=avatar.appendChild(create('div','sprite wear','bpAvatar'));
  const top=sprite.appendChild(create('div','moveTop')),hat=top.appendChild(create('div','wearBox'));top.appendChild(create('svg','box'));top.appendChild(create('div','foot'));
  const document={querySelector:selector=>html.querySelector(selector),querySelectorAll:selector=>html.querySelectorAll(selector),createElement:tag=>create(tag)};
  const profile={account:'7000001',coins:10,outfit:{hat:'10084'},inventory:{caps:[['10084','已穿戴帽',0,'Infinity'],['10050','试戴帽',0,'Infinity']]}};
  const prompts=[],images=[],requests=[],pending=[],refreshCalls=[];let geometryRefreshes=0;
  const root={document,swal:config=>new Promise(resolve=>prompts.push({config,resolve})),fetch:(url,options)=>{requests.push({url,options});return new Promise((resolve,reject)=>pending.push({resolve,reject}));},BoxAvatarGeometry:{refresh:()=>geometryRefreshes++}};
  root.Image=class{constructor(){this.complete=false;this.naturalWidth=0;this.naturalHeight=0;images.push(this);}set src(value){this.url=value;}loaded(width,height){this.complete=true;this.naturalWidth=width;this.naturalHeight=height;this.onload?.();}failed(){this.complete=true;this.onerror?.();}};
  const context={window:root,document,Promise,console};
  for(const file of ['canvas/mall/cap-packs.js','local-crystal-wearables.js'])vm.runInNewContext(read(file),context);
  const inventory=read('local-inventory.js').replace('const api = {init,','window.__previewTest={configure:settings=>{options=settings;initialized=true;}}; const api = {init,');
  vm.runInNewContext(inventory,context);
  root.__previewTest.configure({getProfile:()=>profile,equipHat:async id=>{profile.outfit={hat:id};return true;}});
  const realRefresh=root.BoxInventory.refresh;root.BoxInventory.refresh=settings=>{refreshCalls.push(settings);return realRefresh(settings);};
  const original=root.BoxInventory.describeHat('10050',0);
  const bank={schemaVersion:1,coordinateSystem:'host-53',registration:[26.5,56],sourceType:'local-direction-reconstruction',aliases:{},hats:{'10050':{directions:Array.from({length:8},()=>JSON.parse(JSON.stringify(original)))}}};
  const tick=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
  root.BoxInventory.refresh();
  return {root,profile,list,sprite,hat,prompts,images,requests,pending,refreshCalls,bank,tick,geometryCount:()=>geometryRefreshes,
    async inspect(){const button=list.children.find(node=>node.title==='试戴帽');assert.ok(button,'normal inventory slot exists');button.onclick({stopPropagation(){}});await tick();assert.equal(prompts.length,1);assert.equal(hat.dataset.localHat,'10050');},
    async loadBank(){vm.runInNewContext(read('local-hat-directions.js'),context);await tick();assert.equal(requests.length,1);pending[0].resolve({ok:true,json:async()=>bank});assert.equal(await root.BoxHatDirections.ready,true);await tick();},
    async finishImage(ok=true){const image=images.find(node=>node.url===original.src);assert.ok(image,'first source image was requested');if(ok)image.loaded(original.imageFrame.sourceWidth,original.imageFrame.sourceHeight);else image.failed();await tick();}
  };
}

test('bank completion and first image completion retain an open inspect preview; cancel restores the worn hat',async()=>{
  const f=fixture();assert.equal(f.hat.dataset.localHat,'10084');await f.inspect();
  await f.loadBank();assert.equal(f.hat.dataset.localHat,'10050','JSON notify must retain the selected try-on');
  await f.finishImage();assert.equal(f.hat.dataset.localHat,'10050','PNG notify must retain the selected try-on');
  assert.ok(f.geometryCount()>=2,'geometry still refreshes for the selected source');
  assert.ok(f.refreshCalls.slice(1).every(options=>options?.preservePreview===true),'only async direction notifications opt into preservation');
  f.prompts[0].resolve(false);await f.tick();assert.equal(f.hat.dataset.localHat,'10084');assert.equal(f.profile.outfit.hat,'10084');
});

test('failed first image also preserves inspect until a real confirm equips and restores the new worn hat',async()=>{
  const f=fixture();await f.inspect();await f.loadBank();await f.finishImage(false);
  assert.equal(f.hat.dataset.localHat,'10050');assert.equal(f.profile.outfit.hat,'10084');
  f.prompts[0].resolve(true);await f.tick();assert.equal(f.profile.outfit.hat,'10050');assert.equal(f.hat.dataset.localHat,'10050');
});

test('default refresh and explicit preservePreview false retain the existing restore-worn semantics',()=>{
  const f=fixture();f.root.BoxInventory.applyHat(f.sprite,'10050',0);f.root.BoxInventory.refresh({preservePreview:true});assert.equal(f.hat.dataset.localHat,'10050');
  f.root.BoxInventory.refresh();assert.equal(f.hat.dataset.localHat,'10084');
  f.root.BoxInventory.applyHat(f.sprite,'10050',0);f.root.BoxInventory.refresh({preservePreview:false});assert.equal(f.hat.dataset.localHat,'10084');
});
