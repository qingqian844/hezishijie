'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const legacy=path.join(__dirname,'../public/legacy'),source=fs.readFileSync(path.join(legacy,'local-inventory.js'),'utf8');
class Element{
  constructor(tag='div'){this.tagName=tag;this.children=[];this.dataset={};this.attributes={};this.style={};this.classes=new Set();this.classChanges=[];this.innerHTML='';this.classList={add:(...v)=>v.forEach(x=>this.setClass(x,true)),remove:(...v)=>v.forEach(x=>this.setClass(x,false)),contains:x=>this.classes.has(x),toggle:(x,on)=>this.setClass(x,!!on)};}
  setClass(name,on){if(this.classes.has(name)!==on){this.classChanges.push([name,on]);if(on)this.classes.add(name);else this.classes.delete(name);}}
  set className(value){this.classes=new Set(String(value).split(/\s+/).filter(Boolean));}get className(){return [...this.classes].join(' ');}
  set src(value){this.attributes.src=String(value);}get src(){return this.attributes.src;}
  append(...nodes){this.children.push(...nodes);}replaceChildren(...nodes){this.children=nodes;}
  getAttribute(key){return this.attributes[key]??null;}removeAttribute(key){delete this.attributes[key];if(key==='style')this.style={};}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  querySelectorAll(selector){const list=[];for(const child of this.children){if(selector.startsWith('.')?child.classes.has(selector.slice(1)):child.tagName===selector)list.push(child);list.push(...child.querySelectorAll(selector));}return list;}
  cloneNode(deep){const clone=new Element(this.tagName);clone.id=this.id;clone.className=this.className;clone.dataset={...this.dataset};clone.style={...this.style};clone.attributes={...this.attributes};clone.innerHTML=this.innerHTML;if(deep)clone.append(...this.children.map(child=>child.cloneNode(true)));return clone;}
}
function fixture(){
  const context={document:{querySelector(){return null;},createElement:tag=>new Element(tag)},CAP_PACKS:{}};context.window=context;vm.runInNewContext(source,context);
  const sprite=new Element();sprite.id='move';sprite.className='sprite';sprite.style.transform='scale(var(--ds))';sprite.dataset.nativeGeometry='true';
  const top=new Element();top.className='moveTop';const layer=new Element();layer.className='wearBox';const body=new Element('svg');body.className='box';body.innerHTML='<g data-native-skin="53px-original"/>';body.style.zIndex='9';body.style.width='53px';top.append(layer,body);
  const bottom=new Element();bottom.className='moveBottom';const foot=new Element();foot.className='foot';bottom.append(foot);sprite.append(top,bottom);
  return {api:context.BoxInventory,sprite,top,bottom,body,layer,foot};
}
const registrations={
  space:[['space.png',50,-5,0,false],['space-ld.png',60,-5,-5,true],['space-l.png',60,-5,-5,true],['space-lt.png',60,-5,-5,true],['cap/space-t.png',46,-15,3,false],['space-lt.png',60,-5,-5,false],['space-l.png',60,-5,-5,false],['space-ld.png',60,-5,-5,false]],
  shark:[['shark.png',94,-45,-22,false],['cap/shark-ld.gif',80,-19,-21,true],['cap/shark-l.png',85,-10,-24,true],['cap/shark-lt.png',70,-5,-10,true],['cap/shark-t.png',85,-15,-19,false],['cap/shark-lt.png',70,-5,-5,false],['cap/shark-l.png',85,-10,-10,false],['cap/shark-ld.gif',80,-18,-5,false]]
};
test('all ten source PNG/GIF files retain the native NW bytes and provenance hashes',()=>{
  const art=path.join(__dirname,'../art-source/map-entry-hats'),full=path.join(art,'assets-provenance.json');
  const manifest=JSON.parse(fs.readFileSync(fs.existsSync(full)?full:path.join(__dirname,'fixtures/map-entry-hats.json'),'utf8').replace(/^\uFEFF/,''));assert.equal(manifest.length,10);
  for(const item of manifest){const bytes=fs.readFileSync(path.join(legacy,'canvas/mall/assets/wear',item.file));if(fs.existsSync(full))assert.deepEqual(bytes,fs.readFileSync(path.join(art,'native-inputs/wear',item.file)));assert.equal(bytes.length,item.bytes);assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),item.sha256);assert.ok(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||bytes.subarray(0,6).toString()==='GIF89a');}
  assert.equal(manifest.find(item=>item.file==='space.png').sha256,'73bfed864cd5e4ea5a69334031c15a93daa007fcc7f7995619cc8667d09f4691');assert.equal(manifest.find(item=>item.file==='shark.png').sha256,'8f1c06fa5a406d9fbe7786138dcba32f337c4f6aeb72f5604f38dfc568137756');
});
test('source aliases preserve each NW direction registration and original native body geometry',()=>{
  const e=fixture();
  for(const [canonical,alias] of [['space','10007'],['shark','10033']])for(const id of [canonical,alias])for(let dir=0;dir<8;dir++){
    const [file,width,top,left,mirror]=registrations[canonical][dir],cfg=e.api.applyHat(e.sprite,id,dir),img=e.layer.querySelector('img');
    assert.equal(cfg.id,id);assert.equal(img.src,'canvas/mall/assets/wear/'+file);assert.equal(e.layer.style.width,width+'px');assert.equal(e.layer.style.marginTop,top+'px');assert.equal(e.layer.style.marginLeft,left+'px');assert.equal(img.style.transform,mirror?'scaleX(-1)':'');assert.equal(e.foot.style.display,'none');assert.equal(e.body.style.visibility,canonical==='space'?'hidden':'');assert.equal(e.body.style.width,'53px');assert.equal(e.body.innerHTML,'<g data-native-skin="53px-original"/>');assert.equal(e.sprite.style.transform,'scale(var(--ds))');
  }
  assert.equal(e.api.describeHat('10007',-1).src,e.api.describeHat('space',7).src);assert.equal(e.api.describeHat('10033',9).src,e.api.describeHat('shark',1).src);
});
test('turns retain motion and image nodes; changing hats cleans only its own classes and restores stacking',()=>{
  const e=fixture();e.sprite.classList.add('dancing','greeting','sitting');const poses=e.sprite.className;
  for(const id of ['space','10007','shark','10033']){
    e.api.applyHat(e.sprite,id,0);const image=e.layer.querySelector('img'),changes=e.top.classChanges.length+e.bottom.classChanges.length;
    for(let dir=0;dir<8;dir++)e.api.applyHat(e.sprite,id,dir);
    assert.equal(e.layer.querySelector('img'),image);assert.equal(e.top.classChanges.length+e.bottom.classChanges.length,changes);assert.equal(e.sprite.className,poses);
  }
  e.api.applyHat(e.sprite,'space');e.api.applyHat(e.sprite,'swim');assert.equal(e.top.classList.contains('spaceFloat'),false);assert.equal(e.bottom.classList.contains('spfFix'),false);assert.equal(e.sprite.dataset.nativeSceneHat,undefined);assert.equal(e.body.style.zIndex,'4');
  e.api.applyHat(e.sprite,'shark');assert.equal(e.body.style.zIndex,'3');assert.equal(e.top.classList.contains('diveFloat'),true);e.api.applyHat(e.sprite,'teacup');assert.equal(e.sprite.dataset.nativeSceneHat,undefined);assert.equal(e.sprite.dataset.nativeTransport,'teacup-nw');assert.equal(e.top.classList.contains('diveFloat'),true);
  e.api.applyHat(e.sprite,'default');assert.equal(e.top.classList.contains('diveFloat'),false);assert.equal(e.bottom.classList.contains('dfFix'),false);assert.equal(e.body.style.zIndex,'9');assert.equal(e.body.style.visibility,'');assert.equal(e.foot.style.display,'');assert.equal(e.layer.children.length,0);assert.equal(e.sprite.className,poses);
});
test('static avatar clones clear copied floating classes while remote avatars use the same native art',()=>{
  const e=fixture();e.api.applyHat(e.sprite,'space',4);
  for(const id of ['space','10007','shark','10033']){
    const clone=e.sprite.cloneNode(true);clone.id='';clone.classList.add('social-card-avatar');e.api.applyHat(clone,id,2);assert.equal(clone.dataset.nativeSceneHat,undefined);assert.equal(clone.querySelector('.moveTop').classList.contains('spaceFloat'),false);assert.equal(clone.querySelector('.moveTop').classList.contains('diveFloat'),false);assert.equal(clone.querySelector('.moveBottom').classList.contains('spfFix'),false);assert.equal(clone.querySelector('.box').style.zIndex,'9');
    clone.id='peer-1002';clone.classList.add('remote-avatar');const cfg=e.api.applyHat(clone,id,2);assert.equal(cfg.src,e.api.describeHat(id,2).src);assert.equal(clone.dataset.nativeSceneHat,id==='space'||id==='10007'?'space-nw':'shark-nw');
  }
  assert.equal(e.sprite.dataset.nativeSceneHat,'space-nw');assert.equal(e.top.classList.contains('spaceFloat'),true);
});
