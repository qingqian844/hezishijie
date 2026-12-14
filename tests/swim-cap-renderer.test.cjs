'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const legacy=path.join(__dirname,'../public/legacy'),source=fs.readFileSync(path.join(legacy,'local-inventory.js'),'utf8'),settle=()=>new Promise(setImmediate);
class Element {
  constructor(tag='div') {
    this.tagName=tag;this.children=[];this.attributes={};this.dataset={};this.style={};this.classes=new Set();this.textContent='';this.innerHTML='';
    this.classList={add:(...values)=>values.forEach(value=>this.classes.add(value)),remove:(...values)=>values.forEach(value=>this.classes.delete(value)),contains:value=>this.classes.has(value),toggle:(value,on)=>on?this.classes.add(value):this.classes.delete(value)};
  }
  set className(value){this.classes=new Set(String(value).split(/\s+/).filter(Boolean));}get className(){return [...this.classes].join(' ');}
  set src(value){this.attributes.src=String(value);}get src(){return this.attributes.src;}
  append(...nodes){this.children.push(...nodes);}replaceChildren(...nodes){this.children=nodes;}
  setAttribute(key,value){this.attributes[key]=String(value);}getAttribute(key){return this.attributes[key]??null;}removeAttribute(key){delete this.attributes[key];if(key==='style')this.style={};}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  querySelectorAll(selector){const result=[];for(const child of this.children){if(selector.startsWith('.')?child.classes.has(selector.slice(1)):child.tagName===selector)result.push(child);result.push(...child.querySelectorAll(selector));}return result;}
  addEventListener(){}click(){return this.onclick?.({preventDefault(){},stopPropagation(){}});}
  cloneNode(deep){const clone=new Element(this.tagName);clone.id=this.id;clone.className=this.className;clone.dataset={...this.dataset};clone.style={...this.style};clone.attributes={...this.attributes};clone.innerHTML=this.innerHTML;if(deep)clone.append(...this.children.map(child=>child.cloneNode(true)));return clone;}
}
function avatar(id){
  const sprite=new Element();sprite.id=id;sprite.className='sprite';sprite.style.transform='scale(var(--ds))';sprite.dataset.nativeGeometry='true';
  const top=new Element();top.className='moveTop';const layer=new Element();layer.className='wearBox';const body=new Element('svg');body.className='box';body.innerHTML='<g data-native-skin="source-53px-body"/>';body.style.width='53px';body.style.height='53px';body.style.zIndex='9';top.append(layer,body);
  const bottom=new Element();bottom.className='moveBottom';const foot=new Element();foot.className='foot';foot.style.width='53px';bottom.append(foot);sprite.append(top,bottom);return sprite;
}
function environment(id='swim'){
  const mine=avatar('move'),bp=avatar('bpAvatar'),nodes=new Map([['#bpAvatar',bp]]);
  for(const key of ['#backpackPic','#bpList','#bpPage','#coin','#avatar','#bpPrePage','#bpNextPage','#backpack'])nodes.set(key,new Element());
  const categories=Array.from({length:7},()=>new Element('li')),tabs=['all','vip','normal'].map(filter=>Object.assign(new Element('button'),{dataset:{filter}}));
  const profile={coins:218,outfit:{hat:'default'},inventory:{caps:[[id,'救生圈',0,'Infinity']],transports:[],items:[]}},requests=[],responses=[],prompts=[];
  const context={addEventListener(){},document:{querySelector:key=>nodes.get(key)||null,querySelectorAll:key=>key==='#bpType li'?categories:key==='#backpackPic .bag-tab'?tabs:[],createElement:tag=>new Element(tag),head:new Element()},queueMicrotask,console,CAP_PACKS:{},swal(config){prompts.push(config);return Promise.resolve(responses.shift()??false);},top:{location:{replace(){}}}};
  context.window=context;vm.runInNewContext(source,context);const api=context.BoxInventory;
  api.init({getProfile:()=>profile,renderHat:()=>api.applyHat(mine,profile.outfit.hat),equipHat:value=>new Promise((resolve,reject)=>requests.push({id:value,resolve,reject}))});
  return {api,mine,bp,nodes,profile,requests,responses,prompts};
}

test('lifebuoy asset keeps the recovered NW 71x57 PNG bytes without AI or resizing',()=>{
  const bytes=fs.readFileSync(path.join(legacy,'canvas/mall/assets/wear/swim.png'));
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),'bc75689e5e8c4bf28d6591afbaba082946e450565328c8405022a7de18f4134b');
  assert.equal(bytes.readUInt32BE(16),71);assert.equal(bytes.readUInt32BE(20),57);
});

test('swim and source 10040 preserve original layer registration, floating class and native body across directions',()=>{
  const e=environment(),before=JSON.stringify(e.profile);
  for(const sprite of [e.mine,e.bp,e.mine.cloneNode(true)]){
    if(!sprite.id||sprite!==e.mine&&sprite!==e.bp){sprite.id='peer-1002';sprite.classList.add('remote-avatar');}
    for(const id of ['swim','10040'])for(const direction of [0,1,2,3,4,5,6,7,-1,12]){
      const cfg=e.api.applyHat(sprite,id,direction),layer=sprite.querySelector('.wearBox'),image=layer.querySelector('img'),body=sprite.querySelector('.box');
      assert.equal(cfg.id,id);assert.equal(cfg.src,'canvas/mall/assets/wear/swim.png');assert.equal(layer.style.width,'71px');assert.equal(layer.style.marginTop,'42px');assert.equal(layer.style.marginLeft,'-10px');assert.equal(layer.style.transform,'scale(1)');assert.equal(layer.style.zIndex,'3');assert.equal(image.classList.contains('swimFloat'),true);assert.equal(image.style.transform,'');assert.equal(body.style.visibility,'');assert.equal(body.style.zIndex,'4');assert.equal(body.style.width,'53px');assert.equal(body.style.height,'53px');assert.equal(body.innerHTML,'<g data-native-skin="source-53px-body"/>');assert.equal(sprite.style.transform,'scale(var(--ds))');assert.equal(sprite.querySelector('.foot').style.display,'none');assert.equal(sprite.querySelector('.foot').style.width,'53px');assert.equal(sprite.querySelector('.moveTop').style.paddingBottom,'18px');
    }
  }
  assert.equal(JSON.stringify(e.profile),before);
});

test('switching hats or removing the ring cleans only ring animation and restores prior body stacking on self and clones',()=>{
  const e=environment();e.api.applyHat(e.mine,'swim');const cloned=e.mine.cloneNode(true);cloned.id='peer-1002';cloned.classList.add('remote-avatar');
  for(const sprite of [e.mine,cloned]){
    const body=sprite.querySelector('.box');sprite.classList.add('dancing','greeting','sitting');const poseClass=sprite.className;
    e.api.applyHat(sprite,'10040',6);const image=sprite.querySelector('.wearBox img')||sprite.querySelector('.wearBox').querySelector('img');e.api.applyHat(sprite,'10050',1);
    assert.equal(image.classList.contains('swimFloat'),false);assert.equal(body.style.zIndex,'9');assert.equal(sprite.dataset.nativeSwim,undefined);assert.equal(sprite.dataset.swimBodyZIndex,undefined);assert.equal(sprite.className,poseClass);assert.equal(sprite.querySelector('.wearBox').style.marginTop,'-32px');assert.equal(sprite.querySelector('.moveTop').style.paddingBottom,'');assert.equal(sprite.querySelector('.foot').style.display,'');
    e.api.applyHat(sprite,'swim');e.api.applyHat(sprite,'default');assert.equal(body.style.zIndex,'9');assert.equal(sprite.querySelector('.wearBox').children.length,0);assert.equal(sprite.querySelector('.foot').style.display,'');assert.equal(sprite.className,poseClass);
  }
});

test('owned ring thumbnails and previews use the original PNG and an equipment refusal preserves each exact inventory ID',async()=>{
  for(const id of ['swim','10040']){
    const e=environment(id);await settle();const before=JSON.stringify(e.profile),slot=e.nodes.get('#bpList').children[0];assert.equal(slot.children[0].src,'canvas/mall/assets/wear/swim.png');e.responses.push(true);const clicked=slot.click();await settle();assert.equal(e.requests.length,1);assert.equal(e.requests[0].id,id);assert.equal(e.bp.querySelector('.wearBox').querySelector('img').src,'canvas/mall/assets/wear/swim.png');assert.equal(e.mine.querySelector('.wearBox').children.length,0);e.requests[0].reject(new Error('服务器拒绝装备'));await clicked;await settle();assert.equal(JSON.stringify(e.profile),before);assert.equal(e.bp.querySelector('.wearBox').children.length,0);assert.equal(e.bp.querySelector('.box').style.zIndex,'9');assert.equal(e.mine.querySelector('.wearBox').children.length,0);
  }
});
