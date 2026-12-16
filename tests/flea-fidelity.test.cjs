const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../public/legacy/local-flea.js'), 'utf8');
const root = path.join(__dirname, '../public');
const settle = () => new Promise(resolve => setImmediate(resolve));
function setup() {
  const requests = [], navigations = [], prompts = [], handlers = {}, timers = new Map(), frames = new Map();
  let identifier = 0, delayed = false, failures = 0;
  const waiting = [];
  const drawing = {scale(){},clearRect(){},drawImage(){},beginPath(){},arc(){},fill(){},moveTo(){},lineTo(){},stroke(){},fillRect(){},createRadialGradient:() => ({addColorStop(){}})};
  class Element {
    constructor(tag = 'div') {this.tagName=tag;this.children=[];this.style={};this.dataset={};this.attributes={};this.classes=new Set();this.classList={add:(...v)=>v.forEach(x=>this.classes.add(x)),remove:(...v)=>v.forEach(x=>this.classes.delete(x))};}
    append(...children) {children.forEach(child=>{this.children.push(child);child.parent=this;});}
    setAttribute(k,v) {this.attributes[k]=String(v);}
    getAttribute(k) {return this.attributes[k];}
    getContext() {return drawing;}
    remove() {if(this.parent)this.parent.children=this.parent.children.filter(child=>child!==this);this.parent=null;}
    click() {return this.onclick?.({stopPropagation(){}});}
  }
  const container = new Element(); container.id='mapContainer';
  function find(id, start=container) {if(start.id===id)return start;for(const child of start.children){const result=find(id,child);if(result)return result;}return null;}
  function queryClass(name, start=container) {let found=[];if((start.className||'').split(' ').includes(name))found.push(start);start.children.forEach(child=>found.push(...queryClass(name,child)));return found;}
  const document = {hidden:false,getElementById:find,createElement:tag=>new Element(tag)};
  class Image {
    set src(value) {this.value=value;if(failures){failures--;queueMicrotask(()=>this.onerror());}else queueMicrotask(()=>this.onload());}
    get src() {return this.value;}
  }
  const context = {document,Image,console,devicePixelRatio:1,fetch(url, options){
    requests.push({url, options});
    const result=()=>({ok:true,redirected:false,json:async()=>JSON.parse(fs.readFileSync(path.join(root,url.slice(1)),'utf8'))});
    if(delayed)return new Promise(resolve=>waiting.push(()=>resolve(result())));return Promise.resolve(result());
  },setTimeout(fn){const id=++identifier;timers.set(id,fn);return id;},clearTimeout(id){timers.delete(id);},
    requestAnimationFrame(fn){const id=++identifier;frames.set(id,fn);return id;},cancelAnimationFrame(id){frames.delete(id);},
    swal(config){prompts.push(config);return Promise.resolve(false);},BoxScenes:{load:id=>navigations.push(id)},
    addEventListener:(name,handler)=>{handlers[name]=handler;}
  };
  context.window=context;vm.runInNewContext(source,context);
  return {api:context.BoxFlea,context,container,find,queryClass,requests,navigations,prompts,handlers,timers,frames,
    setDelayed:value=>{delayed=value;},release:()=>waiting.splice(0).forEach(fn=>fn()),failImages:value=>{failures=value;}};
}

test('50 source islands keep clickable centres above the toolbar, with two star layers and district navigation', async () => {
  const e=setup();await e.api.sceneChanged('shichang');
  assert.equal(e.queryClass('flea-is').length,50);assert.ok(e.find('fleaStars'));assert.ok(e.find('fleaStarsFg'));assert.ok(e.container.classes.has('fleaPicker'));
  const island=e.find('fleaIs50');assert.equal(island.style.left,'907.5px');
  for(const button of e.queryClass('flea-is')) {
    const centreY=parseFloat(button.style.top)+parseFloat(button.style.height)/2;
    assert.ok(centreY+12<555,`${button.id} must remain clickable throughout its drift above the toolbar`);
  }
  assert.equal(island.getAttribute('aria-label'),'跳蚤市场50号厅');island.click();assert.equal(e.navigations[0],'shichang50');
  e.find('fleaLandTag').click();assert.equal(e.navigations[1],'5');
  assert.deepEqual(e.requests.map(x=>x.url),['/map/flea/zones.json']);assert.equal(e.frames.size,1);assert.equal(e.timers.size,1);
});

test('all 50 halls show the source 20 stalls and return to the district map', async () => {
  const e=setup();
  for(let i=1;i<=50;i++){
    const id='shichang'+String(i).padStart(2,'0');await e.api.sceneChanged(id);
    assert.equal(e.queryClass('fz-slot').length,20);assert.equal(e.find('fleaZoneBanner').textContent,'跳蚤市场'+String(i).padStart(2,'0')+'号厅');
  }
  assert.equal(e.requests.length,2,'metadata is cached across halls');assert.equal(e.find('fleaZoneBack').style.top,'495px');
  e.find('fleaZoneBack').click();assert.equal(e.navigations[0],'shichang');
  e.queryClass('fz-slot')[0].click();assert.match(e.prompts[0].text,/暂未开放/);
  assert.ok(e.requests.every(x=>x.url.startsWith('/map/flea/')&&!x.url.includes('php')));
  await e.api.sceneChanged('shichang51');assert.equal(e.find('fleaZone'),null);
});

test('source notices accurately describe unopened transactions without remote credentials or fake success', async () => {
  const e=setup();await e.api.sceneChanged('shichang');e.find('fleaNotice').click();e.find('fleaBooth').click();
  assert.match(e.prompts[0].text,/50 个号厅/);assert.match(e.prompts[0].text,/交易结算暂未开放/);assert.match(e.prompts[1].text,/登记暂未开放/);
  assert.equal(e.requests.length,1);assert.doesNotMatch(source,/localStorage|loginToken|api\.php|zone\.php|fleaZoneSetLedger/);
});

test('leaving during a pending asset request prevents a stale picker and removes running work', async () => {
  const e=setup();e.setDelayed(true);const opening=e.api.sceneChanged('shichang');await settle();
  e.api.stop();e.release();await opening;assert.equal(e.find('fleaMap'),null);assert.ok(!e.container.classes.has('fleaPicker'));assert.equal(e.frames.size,0);
  e.setDelayed(false);await e.api.sceneChanged('shichang');assert.ok(e.find('fleaMap'));e.api.stop();
  assert.equal(e.find('fleaMap'),null);assert.equal(e.frames.size,0);assert.equal(e.timers.size,0);
});

test('failed artwork offers retry and return; successful retry builds exactly one picker', async () => {
  const e=setup();e.failImages(1);await e.api.sceneChanged('shichang');
  const error=e.find('fleaError');assert.ok(error);assert.equal(e.find('fleaMap'),null);
  error.children[2].click();assert.equal(e.navigations[0],'5');
  error.children[1].click();await settle();assert.ok(e.find('fleaMap'));assert.equal(e.find('fleaError'),null);assert.equal(e.queryClass('flea-is').length,50);
});

test('market guide marks my actual island, offers a vacant hall and ignores delayed directions after exit',async()=>{
  for(const mode of ['mine','full','other','free','stale']){
    const e=setup(),p={account:'qa',server:1,scene:'shichang'},mine={zone:50,slot:20,server:mode==='other'?2:1};
    const zones=Array.from({length:50},(_,i)=>({zone:i+1,used:i===49&&mode!=='full'?2:20}));
    let resolve;
    Object.assign(e.context,{BoxFleaMarket:{},AbortController,BoxAPI:{getProfile:()=>p,request:async(url,opts)=>{
      assert.equal(url,'/api/flea/directory');assert.equal(opts.adoptProfile,false);
      return {...p,zones,ownStall:['full','free'].includes(mode)?null:mine};
    }},swal:opts=>{e.prompts.push(opts);return mode==='stale'?new Promise(r=>{resolve=r;}):Promise.resolve(true);}});
    await e.api.sceneChanged('shichang');await settle();
    assert.equal(e.queryClass('flea-mine').length,['mine','stale'].includes(mode)?1:0);
    assert.match(e.find('fleaIs01').getAttribute('aria-label'),/已租 20\/20/);
    const trip=e.find('fleaBooth').click();
    if(mode==='stale'){e.api.stop();resolve(true);}
    await trip;
    assert.deepEqual(e.navigations,['free','mine'].includes(mode)?['shichang50']:[]);
    assert.match(e.prompts[0].text,mode==='other'?/切换服务器/:mode==='full'?/租满/:/50/);
  }
});
test('a failed directory can be retried and a late response cannot mark a new map',async()=>{
  const e=setup(),p={account:'qa',server:1,scene:'shichang'};
  let n=0,finish,signal;
  Object.assign(e.context,{BoxFleaMarket:{},AbortController,BoxAPI:{getProfile:()=>p,request:async(url,opts)=>{
    if(++n===1)throw Error('offline');
    signal=opts.signal;return new Promise(r=>{finish=r;});
  }}});
  await e.api.sceneChanged('shichang');await settle();assert.match(e.find('fleaHint').textContent,/重试/);
  const guide=e.find('fleaBooth').click();e.api.stop();assert.ok(signal.aborted);
  finish({...p,zones:[],ownStall:{server:1,zone:1,slot:1}});await guide;
  assert.equal(e.queryClass('flea-mine').length,0);assert.equal(e.prompts.length,0);
});
