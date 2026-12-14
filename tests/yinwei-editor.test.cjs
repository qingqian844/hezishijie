const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const directory=path.resolve(__dirname,'../public/legacy/canvas/yinwei'),html=fs.readFileSync(path.join(directory,'index.html'),'utf8'),source=fs.readFileSync(path.join(directory,'yinwei.js'),'utf8'),css=fs.readFileSync(path.join(directory,'yinwei.css'),'utf8');
const copy=value=>JSON.parse(JSON.stringify(value));
function recorder(){
  const operations=[];return new Proxy({operations},{get(target,key){if(key in target)return target[key];return (...args)=>operations.push([key,...args]);},set(target,key,value){target[key]=value;operations.push(['set',key,value]);return true;}});
}
class Element{
  constructor(tag='div',attrs={}){
    this.tagName=tag.toUpperCase();this.attrs={...attrs};this.children=[];this.style={};this.listeners={};this.width=Number(attrs.width)||92;this.height=Number(attrs.height)||78;this.context=recorder();this._html='';
    const classes=new Set((attrs.class||'').split(/\s+/).filter(Boolean));this.classList={add:n=>classes.add(n),remove:n=>classes.delete(n),contains:n=>classes.has(n),toggle(n,force){if(force===undefined)force=!classes.has(n);force?classes.add(n):classes.delete(n);return force;}};
  }
  set className(value){this.attrs.class=value;}
  get className(){return this.attrs.class||'';}
  setAttribute(key,value){this.attrs[key]=String(value);}
  getAttribute(key){return this.attrs[key]??null;}
  appendChild(node){node.parentElement=this;this.children.push(node);return node;}
  set innerHTML(value){
    this._html=value;this.children=[];let current=this;const tokens=String(value).match(/<[^>]+>/g)||[];
    for(const token of tokens){if(token.startsWith('</')){current=current.parentElement||this;continue;}const opening=token.match(/^<([\w-]+)/);if(!opening)continue;
      const attrs={};for(const match of token.matchAll(/([\w-]+)="([^"]*)"/g))attrs[match[1]]=match[2];const node=current.appendChild(new Element(opening[1],attrs));
      if(!['input','img','br'].includes(opening[1])&&!token.endsWith('/>'))current=node;
    }
  }
  get innerHTML(){return this._html;}
  matches(selector){
    return selector.split(',').some(raw=>{const query=raw.trim();if(query.startsWith('.'))return this.className.split(/\s+/).includes(query.slice(1));
      const attribute=query.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/);if(attribute)return Object.hasOwn(this.attrs,attribute[1])&&(attribute[2]===undefined||this.attrs[attribute[1]]===attribute[2]);
      return query.toLowerCase()===this.tagName.toLowerCase();});
  }
  closest(selector){for(let node=this;node;node=node.parentElement)if(node.matches(selector))return node;return null;}
  querySelectorAll(selector){const matches=[];for(const child of this.children){if(child.matches(selector))matches.push(child);matches.push(...child.querySelectorAll(selector));}return matches;}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  addEventListener(name,fn){(this.listeners[name]??=[]).push(fn);}
  getContext(){assert.equal(this.tagName,'CANVAS','native guard images must never receive canvas rendering');return this.context;}
}
function fixture(options={}){
  const elements=new Map(),events={},writes=[],saves=new Map(),loads=[],sessions=[],statuses=[],replacements=[];let profile={account:'7110001',name:'编辑盒子甲',coins:2381,inventory:{caps:[],items:[]}};
  for(const match of html.matchAll(/<([\w-]+)\b([^>]*\bid="([^"]+)"[^>]*)>/g)){const attrs={};for(const a of match[2].matchAll(/([\w-]+)="([^"]*)"/g))attrs[a[1]]=a[2];elements.set(match[3],new Element(match[1],attrs));}
  const el=id=>{assert.ok(elements.has(id),'missing real page element '+id);return elements.get(id);};
  el('pm-color-popup').appendChild(el('pm-color-hex'));el('pm-color-popup').appendChild(el('pm-color-palette'));el('pm-color-popup').appendChild(el('pm-color-close'));
  const document={readyState:'loading',getElementById:el,createElement:tag=>new Element(tag),addEventListener:(name,fn)=>(events[name]??=[]).push(fn),querySelector:selector=>[...elements.values()].find(e=>e.matches(selector))||null,querySelectorAll:selector=>[...elements.values()].filter(e=>e.matches(selector))};
  const BoxAPI={getProfile:()=>profile,requireSession:async()=>{sessions.push(profile.account);if(options.sessionError)throw options.sessionError;return profile;}},BoxSave={load:async slot=>{loads.push(slot);if(options.loadError)throw options.loadError;return copy(saves.get(profile.account+':'+slot)??null);},write:async(slot,data)=>{writes.push({account:profile.account,slot,data:copy(data)});if(options.saveError)throw options.saveError;saves.set(profile.account+':'+slot,copy(data));},flush:async()=>{},status:message=>statuses.push(message)};
  const window={BoxAPI,BoxYinweiDuels:options.duels,BoxYinweiMissions:options.missions,location:{origin:'http://localhost',search:options.search||'',replace:url=>replacements.push(url)}};window.parent=options.parent||window;
  const context=vm.createContext({console,document,BoxAPI,BoxSave,window,Image:class{set src(value){this.url=value;this.onload?.();}},Math,Date,Set,URL,URLSearchParams,setTimeout:options.schedule||(()=>1),clearTimeout(){},setInterval:()=>1,clearInterval(){},localStorage:{getItem(){throw Error('editor must not read shared wallet storage');},setItem(){throw Error('editor must not write shared wallet storage');}}});
  vm.runInContext(fs.readFileSync(path.join(directory,'../../local-kunta-appearance.js'),'utf8'),context);
  const instrumented=source.replace(/if \(document\.readyState === 'loading'\)[\s\S]*?else boot\(\);/,"globalThis.editor={Store,Render,Views,PARTS,COLORS,COLOR_PALETTE,bind,boot,challengeFriend};");assert.notEqual(instrumented,source);vm.runInContext(instrumented,context);
  const api=context.editor;api.Store.state=api.Store.defaults();api.Store.state.bag=api.Store.defaultBag();
  function click(target){const event={target};for(let node=target;node;node=node.parentElement){node.onclick?.(event);for(const fn of node.listeners.click||[])fn(event);}for(const fn of events.click||[])fn(event);}
  function input(target,value){target.value=value;for(const fn of target.listeners.input||[])fn({target});}
  const prepare=()=>{api.Views.renderPapermaker();api.bind();};
  return {api,el,elements,events,writes,saves,loads,sessions,statuses,replacements,BoxAPI,BoxSave,click,input,prepare,profile:()=>profile,account:value=>{profile={...profile,...value};}};
}

test('the source categories are seven labels with five real part selectors and two compact color controls',()=>{
  const x=fixture();x.prepare();assert.deepEqual(copy(x.api.PARTS.map(p=>p.label)),['装备','眉毛','嘴巴','眼睛','妆饰']);assert.deepEqual(copy(x.api.COLORS.map(c=>c.label)),['装备颜色','盒子颜色']);
  const rows=x.el('pm-grid').children;assert.equal(rows.length,5);assert.equal(rows.filter(row=>row.getAttribute('data-key')==='eye').length,1);assert.equal(rows.filter(row=>row.getAttribute('data-key')==='blush').length,1);assert.equal(x.el('pm-colors').querySelectorAll('[data-color-key]').length,2);
  assert.equal(x.el('pm-colors').querySelectorAll('input').length,0);assert.equal(x.el('pm-color-popup').classList.contains('hidden'),true);assert.match(css,/\.pm-row\[data-key=eye\][^}]*grid-row:3/);assert.match(css,/\.pm-colors\s*\{[^}]*position:absolute[^}]*grid-template-rows:repeat\(2,44px\)/);
});

test('the eye arrows really change the full preview and part canvas and wrap eleven supported eye styles',()=>{
  const x=fixture();x.prepare();const row=x.el('pm-grid').children.find(row=>row.getAttribute('data-key')==='eye'),canvas=row.querySelector('canvas'),original=JSON.stringify(canvas.context.operations),oldAvatar=copy(x.api.Store.state.avatar);
  x.click(row.querySelectorAll('.pm-arrow')[1]);assert.equal(x.api.Store.state.avatar.eye,1);assert.notEqual(JSON.stringify(canvas.context.operations),original);assert.ok(x.el('pm-canvas').context.operations.some(op=>op[0]==='arc'));
  assert.equal(x.writes.at(-1).slot,'yinwei');assert.equal(x.writes.at(-1).data.avatar.eye,1);for(let i=0;i<10;i++)x.click(row.querySelectorAll('.pm-arrow')[1]);assert.equal(x.api.Store.state.avatar.eye,0);x.click(row.querySelectorAll('.pm-arrow')[0]);assert.equal(x.api.Store.state.avatar.eye,10);
  for(const key of Object.keys(oldAvatar).filter(k=>k!=='eye'))assert.equal(x.api.Store.state.avatar[key],oldAvatar[key]);
});

test('the adornment selector changes face makeup rather than renaming an inert slot or erasing saved accessories',()=>{
  const x=fixture();x.api.Store.state.avatar.deco=4;x.prepare();const row=x.el('pm-grid').children.find(r=>r.getAttribute('data-key')==='blush'),before=copy(x.api.Store.state);
  x.click(row.querySelectorAll('.pm-arrow')[1]);assert.equal(x.api.Store.state.avatar.blush,2);assert.equal(x.api.Store.state.avatar.deco,4);assert.equal(x.writes.at(-1).data.avatar.blush,2);
  assert.equal(x.api.Store.state.trainingPoints,before.trainingPoints);assert.equal(x.api.Store.state.diamond,before.diamond);assert.deepEqual(copy(x.api.Store.state.bag),before.bag);
});

test('small previews render only their actual parts and eleven eye/nine makeup render paths are visually distinct',()=>{
  const x=fixture(),r=x.api.Render,avatar=x.api.Store.defaultAvatar(),calls=[];
  const partKeys=['shadow','spring','hairBack','box','hairFront','brow','eye','mouth','blush','deco'],originals={};for(const key of partKeys){originals[key]=r[key];r[key]=()=>calls.push(key);}r.partTo(new Element('canvas'),avatar,'eye');assert.deepEqual(calls,['eye']);calls.length=0;r.partTo(new Element('canvas'),avatar,'hair');assert.deepEqual(calls,['hairBack','hairFront']);for(const key of partKeys)r[key]=originals[key];
  const eyes=new Set(),makeup=new Set();for(let eye=0;eye<11;eye++){const c=new Element('canvas');r.partTo(c,{...avatar,eye},'eye');eyes.add(JSON.stringify(c.context.operations));}for(let blush=0;blush<9;blush++){const c=new Element('canvas');r.partTo(c,{...avatar,blush},'blush');makeup.add(JSON.stringify(c.context.operations));}assert.equal(eyes.size,11);assert.equal(makeup.size,9);
});

test('both compact color controls open the grid and HEX input changes the selected real layer with account-scoped saves',()=>{
  const x=fixture();x.prepare();const before=copy(x.api.Store.state),wallet=copy(x.profile()),controls=x.el('pm-colors').querySelectorAll('[data-color-key]');
  x.click(controls[0].querySelector('.color-preview'));assert.equal(x.api.Views.activeColor,'hairColor');assert.equal(x.el('pm-color-popup').classList.contains('hidden'),false);assert.equal(controls[0].getAttribute('aria-expanded'),'true');
  x.input(x.el('pm-color-hex'),'#F088CC');assert.equal(x.api.Store.state.avatar.hairColor,'#f088cc');assert.equal(x.api.Store.state.avatar.boxColor,before.avatar.boxColor);assert.equal(controls[0].querySelector('.color-preview').style.background,'#f088cc');
  x.click(controls[1]);assert.equal(x.api.Views.activeColor,'boxColor');const swatch=x.el('pm-color-palette').querySelectorAll('[data-hex]')[57];x.click(swatch);assert.equal(x.api.Store.state.avatar.boxColor,swatch.getAttribute('data-hex'));assert.equal(x.writes.at(-1).account,'7110001');assert.equal(x.writes.at(-1).slot,'yinwei');
  assert.deepEqual(x.profile(),wallet);assert.equal(x.api.Store.state.trainingPoints,before.trainingPoints);assert.equal(x.api.Store.state.diamond,before.diamond);assert.equal(x.api.Store.state.exp,before.exp);
});

test('invalid HEX, unsupported avatar fields and forged part counts cannot change wallet or unrelated saved state',()=>{
  const x=fixture();x.prepare();const before=copy(x.api.Store.state);for(const value of ['bad','#fff','#GGGGGG','"><script>'])x.api.Views.setColor('boxColor',value);x.api.Views.setColor('trainingPoints','#ffffff');x.api.Views.setColor('skinColor','#ffffff');x.api.Views.turnPart('trainingPoints',1,999);x.api.Views.turnPart('eye',0,999);
  assert.deepEqual(copy(x.api.Store.state),before);assert.equal(x.writes.length,0);x.api.Store.state.avatar.eye=10;x.api.Views.turnPart('eye',1,999);assert.equal(x.api.Store.state.avatar.eye,0);
});

test('the palette closes on Escape, outside click and next-screen navigation without losing its last selected color',()=>{
  const x=fixture();x.prepare();const button=x.el('pm-colors').querySelector('[data-color-key]');x.click(button);let prevented=false;for(const handler of x.events.keydown)handler({key:'Escape',preventDefault(){prevented=true;}});assert.equal(prevented,true);assert.equal(x.api.Views.activeColor,null);
  x.click(button);x.input(x.el('pm-color-hex'),'#abcdef');x.click(x.el('pm-canvas'));assert.equal(x.el('pm-color-popup').classList.contains('hidden'),true);assert.equal(x.api.Store.state.avatar.hairColor,'#abcdef');
  x.click(button);x.api.Views.go('midao');assert.equal(x.api.Views.activeColor,null);assert.equal(button.getAttribute('aria-expanded'),'false');assert.equal(x.api.Store.state.avatar.hairColor,'#abcdef');
});

test('BoxSave continues to isolate edited appearance by real account and preserves existing point/equipment state',async()=>{
  const x=fixture();x.prepare();x.api.Store.state.trainingPoints=873;x.api.Store.state.avatar.eye=3;x.api.Store.state.avatar.deco=5;await x.api.Store.save();
  x.account({account:'7110002',name:'编辑盒子乙'});await x.api.Store.load();assert.equal(x.api.Store.state.avatar.eye,0);assert.equal(x.api.Store.state.trainingPoints,1200);x.api.Store.state.avatar.eye=5;await x.api.Store.save();
  x.account({account:'7110001',name:'编辑盒子甲'});await x.api.Store.load();assert.equal(x.api.Store.state.avatar.eye,3);assert.equal(x.api.Store.state.avatar.deco,5);assert.equal(x.api.Store.state.trainingPoints,873);assert.equal(x.saves.get('7110002:yinwei').avatar.eye,5);assert.equal(x.profile().coins,2381);
});

test('whole guard and portrait use the actual transparent original at a working public path without gray-paper rendering',()=>{
  const x=fixture();for(const id of ['npc-cv','npc-portrait-cv']){const img=x.el(id);assert.equal(img.tagName,'IMG');assert.equal(img.getAttribute('src'),'/legacy/map/npc/ironGuard.png');assert.equal(img.width,278);assert.equal(img.height,214);}
  const png=fs.readFileSync(path.resolve(directory,'../../map/npc/ironGuard.png'));assert.equal(png.readUInt32BE(16),278);assert.equal(png.readUInt32BE(20),214);assert.equal(png[25],6);
  x.api.Views.startGuide();assert.equal(x.el('screen-midao').classList.contains('active'),true);assert.equal(x.el('guide-confirm').classList.contains('hidden'),false);assert.equal(source.includes('NPC_AVATAR'),false);assert.match(css,/\.npc-holder img[^}]*height:auto/);assert.match(css,/\.npc-portrait img[^}]*height:auto/);
});

test('friend challenge startup uses the parent authenticated profile and request bridge while loading existing battle art',async()=>{
  let duelOptions,missionOptions,opened=0;const calls=[],routes=[],profile={account:'7110001',server:2,scene:'meditationRoom'};
  const parent={BoxAPI:{getProfile:()=>profile,request:async(path,options)=>{calls.push({path,options:copy(options)});return {};}}};
  const x=fixture({parent,search:'?view=duels',duels:{init:options=>duelOptions=options,open:()=>opened++,onRoute:name=>routes.push(name)},missions:{init:options=>missionOptions=options}});
  await x.api.boot();assert.equal(duelOptions.eventTarget,parent);assert.equal(duelOptions.getProfile(),profile);
  await duelOptions.request('/api/yinwei/duels',{adoptProfile:true});assert.deepEqual(calls,[{path:'/api/yinwei/duels',options:{adoptProfile:false}}]);
  assert.deepEqual(copy(await duelOptions.prepareAssets('temple')),['assets/episode2/arena-temple-v1.png','assets/episode2/battle-hud-v1.png','assets/episode2/defeat-tears-v1.png']);
  assert.equal(duelOptions.getView(),'prepare');assert.equal(x.el('guide-confirm').classList.contains('hidden'),true);assert.equal(opened,1);
  missionOptions.challenge();assert.equal(opened,2);x.click(x.el('prep-challenge'));assert.equal(opened,3);assert.equal(x.writes.length,0);
  x.api.Views.go('profile');assert.equal(routes.at(-1),'profile');
});

test('authority missions and duel boot authenticate without loading or saving a private simulation and retain the live parent request bridge',async()=>{
  for(const [view,mode]of [['missions',null],['duels','standard'],['duels','kunta']]){
    const initialized=[],opened=[],requests=[],messages=[],profile={account:'7110001',server:2,scene:'meditationRoom'},parent={BoxAPI:{getProfile:()=>profile,request:async(path,options)=>{requests.push({path,options:copy(options)});return {ok:true};}},postMessage:(message,origin)=>messages.push({message:copy(message),origin})};
    const x=fixture({parent,search:'?view='+view+(mode==='kunta'?'&combatMode=kunta':''),loadError:Error('private save unavailable'),saveError:Error('private save denied'),duels:{init:value=>initialized.push(['duels',value]),open:options=>opened.push(['duels',copy(options)]),onRoute(){}},missions:{init:value=>initialized.push(['missions',value]),open:()=>opened.push(['missions'])}});x.api.Store.state=null;await x.api.boot();
    assert.deepEqual(x.sessions,['7110001']);assert.deepEqual(x.loads,[]);assert.deepEqual(x.writes,[]);assert.deepEqual(x.statuses,[]);assert.equal(x.api.Store.state,null);assert.equal(initialized.length,2);const bridge=initialized.find(([name])=>name==='duels')[1];assert.equal(bridge.eventTarget,parent);assert.equal(bridge.getProfile(),profile);await bridge.request('/api/yinwei/duels',{method:'GET',adoptProfile:true});assert.deepEqual(requests,[{path:'/api/yinwei/duels',options:{method:'GET',adoptProfile:false}}]);profile.server=3;assert.equal(bridge.getProfile().server,3);assert.equal(x.el('topbar').classList.contains('hidden'),true);assert.equal(x.el('guide-confirm').classList.contains('hidden'),true);assert.deepEqual(opened,view==='missions'?[['missions']]:[['duels',{combatMode:mode}]]);const beforeLeave=copy(profile);bridge.leaveBattle();assert.deepEqual(messages,[{message:{type:'box-world-close-game'},origin:'http://localhost'}]);assert.deepEqual(x.replacements,[]);assert.deepEqual(profile,beforeLeave);assert.deepEqual(x.writes,[]);
  }
});

test('failed private save cannot block authority initialization, while private boot still reads its account save and guide',async()=>{
  const privatePage=fixture({search:'?view=private'});await privatePage.api.boot();assert.deepEqual(privatePage.loads,['yinwei']);assert.deepEqual(privatePage.sessions,[]);assert.equal(privatePage.api.Views.current,'midao');assert.equal(privatePage.el('screen-midao').classList.contains('active'),true);assert.equal(privatePage.el('guide-confirm').classList.contains('hidden'),false);assert.match(privatePage.statuses[0],/私人演练/);
  let initialized=0,opened=0;const denied=fixture({search:'?view=private',loadError:Error('save unavailable'),duels:{init:()=>initialized++,open:()=>opened++,onRoute(){}}});await denied.api.boot();assert.deepEqual(denied.loads,['yinwei']);assert.equal(initialized,0);assert.equal(opened,0);
  const authority=fixture({search:'?view=missions',loadError:Error('save unavailable'),saveError:Error('save denied'),duels:{init:()=>initialized++,onRoute(){}},missions:{init(){},open:()=>opened++}});await authority.api.boot();assert.equal(initialized,1);assert.equal(opened,1);assert.deepEqual(authority.loads,[]);assert.deepEqual(authority.writes,[]);
});

test('friend challenge in another scene requests only the trusted dojo route and does not open a local simulated battle',async()=>{
  const messages=[];let opened=0;const parent={BoxAPI:{getProfile:()=>({account:'7110001',server:2,scene:'midao'})},postMessage:(message,origin)=>messages.push({message:copy(message),origin})};
  const x=fixture({parent,duels:{init(){},open:()=>opened++,onRoute(){}}});await x.api.boot();x.click(x.el('prep-challenge'));
  assert.deepEqual(messages,[{message:{type:'box-world:yinwei-mission-nav',scene:'meditationRoom',view:'duels'},origin:'http://localhost'}]);assert.equal(opened,0);assert.equal(x.api.Views.current,'midao');assert.equal(x.writes.length,0);
});

test('a failed appearance save keeps the editor and first-time guide state while duplicate submissions remain blocked',async()=>{
  const x=fixture();x.prepare();x.api.Views.go('papermaker');const avatar=copy(x.api.Store.state.avatar);let reject,writes=0;
  x.BoxSave.write=()=>{writes++;return new Promise((resolve,fail)=>reject=fail);};
  const saving=x.api.Views.finishPapermaker();assert.equal(x.el('pm-next').disabled,true);assert.equal(x.api.Views.current,'papermaker');await x.api.Views.finishPapermaker();assert.equal(writes,1);
  reject(Error('network unavailable'));await saving;assert.equal(x.api.Views.current,'papermaker');assert.equal(x.api.Store.state.isFirstTime,true);assert.deepEqual(copy(x.api.Store.state.avatar),avatar);assert.equal(x.el('pm-next').disabled,false);assert.equal(x.el('toast').textContent,'形象未保存，请检查网络后重试');
});

function wardrobeFixture(options={}){
  const closed=[],parent={postMessage:m=>closed.push(copy(m))};
  const x=fixture({parent,schedule:options.schedule,search:'?view=appearance'+(options.intro?'&intro=1':''),saveError:Error('must not write a private simulation')});
  x.account({scene:'meditationRoom',server:1});const account=x.profile().account;
  const rev=options.revision??8,stamp='c'.repeat(64),avatar={...copy(x.api.Store.defaultAvatar()),...options.avatar};
  const fresh=options.fresh??true;
  const packet=(look,revision)=>({profile:{...x.profile(),account},yinweiMissions:{account,wardrobe:look,revision}});
  const calls=[];
  x.BoxAPI.request=async(path,opt)=>{
    calls.push({path,...copy(opt)});
    if(path==='/api/yinwei/missions')return packet({fresh,stamp,avatar},rev);
    assert.equal(path,'/api/yinwei/missions/action');
    if(options.commit)return options.commit(opt);
    return packet({fresh:false,stamp:'d'.repeat(64),avatar:copy(opt.body.avatar)},rev+1);
  };
  return Object.assign(x,{stamp,avatar,calls,closed});
}
test('public dojo opens the guard and 29 outfit previews, then records one confirmed look and opens all six lessons',async()=>{
  const x=wardrobeFixture();await x.api.boot();
  const v=x.api.Views,d=x.api.Store.state;
  assert.equal(v.current,'papermaker');assert.equal(x.el('pm-workshop').classList.contains('hidden'),true);
  assert.match(x.el('pm-guard-text').textContent,/我是铁甲守卫/);
  x.click(x.el('pm-guard'));assert.equal(x.el('pm-workshop').classList.contains('hidden'),false);
  assert.equal(d.avatar.hair,8);assert.equal(d.avatar.boxColor,'#ffffff');
  const palette=x.api.COLOR_PALETTE;assert.equal(new Set(palette).size,216);
  assert.deepEqual(copy(palette.slice(-3)),['#ff99ff','#ffccff','#ffffff']);
  const found=new Set();
  const canvas=x.el('pm-canvas');const forward=x.el('pm-grid').children[0].querySelectorAll('.pm-arrow')[1];
  for(let i=0;i<29;i++){
    canvas.context.operations.length=0;x.click(forward);
    assert.equal(d.avatar.hair,(9+i)%29);
    assert.ok(canvas.context.operations.every(op=>op.every(v=>typeof v!=='number'||Number.isFinite(v))));
    found.add(JSON.stringify(canvas.context.operations));
  }
  assert.equal(found.size,29);
  for(const key of ['eye','brow','mouth','blush']){
    const start=d.avatar[key],count=x.api.PARTS.find(p=>p.key===key).count,seen=new Set();
    for(let i=0;i<count;i++){v.turnPart(key,1);seen.add(d.avatar[key]);}
    assert.equal(seen.size,count);assert.equal(d.avatar[key],start);
  }
  x.click(x.el('pm-preset'));
  assert.equal(d.avatar.hair,27);assert.equal(d.avatar.eye,10);assert.equal(d.avatar.mouth,9);assert.equal(d.avatar.brow,4);
  assert.equal(d.avatar.boxColor,'#ffccff');assert.equal(d.avatar.hairColor,'#ff99ff');
  assert.equal(x.calls.length,1);
  const before=copy(d.avatar),save=v.finishPapermaker();await v.finishPapermaker();
  x.click(forward);v.setColor('boxColor','#000000');assert.deepEqual(copy(d.avatar),before);
  await save;
  assert.deepEqual(x.calls[1],{path:'/api/yinwei/missions/action',method:'POST',adoptProfile:false,body:{action:'wardrobe',stamp:x.stamp,avatar:before}});
  assert.equal(x.calls.length,2);assert.deepEqual(x.loads,[]);assert.deepEqual(x.writes,[]);
  assert.match(x.el('pm-guard-text').textContent,/下面开始我们的隐卫教程/);
  x.click(x.el('pm-guard'));assert.equal(v.current,'lessons');assert.equal(x.el('lesson-menu-cards').children.length,6);
  assert.equal(x.el('lesson-point').classList.contains('hidden'),false);
  x.click(x.el('lesson-point'));assert.equal(v.current,'lesson');assert.equal(x.el('lesson-title').textContent,'战斗基础');
  x.click(x.el('lesson-skip'));assert.equal(v.current,'lessons');assert.equal(x.el('lesson-point').classList.contains('hidden'),true);
  assert.deepEqual(x.writes,[]);assert.equal(x.calls.length,2);
  x.click(x.el('lessons-back'));await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(x.closed,[{type:'box-world-close-game'}]);
});
test('a returning user sees their real look; preview, cancel, failure and stale response do not autosave or enter a lesson',async()=>{
  const x=wardrobeFixture({fresh:false,avatar:{hair:28,eye:7,deco:5}});
  await x.api.boot();assert.deepEqual(copy(x.api.Store.state.avatar),x.avatar);
  assert.equal(x.el('pm-workshop').classList.contains('hidden'),false);
  x.api.Views.setColor('hairColor','#abcdef');x.click(x.el('pm-preset'));
  assert.equal(x.api.Store.state.avatar.deco,5);x.click(x.el('pm-exit'));await new Promise(r=>setImmediate(r));
  assert.equal(x.calls.length,1);assert.deepEqual(x.writes,[]);assert.equal(x.closed.length,1);
  let reject,send;
  const y=wardrobeFixture({commit:()=>new Promise((yes,no)=>{send=yes;reject=no;})});
  await y.api.boot();y.click(y.el('pm-guard'));y.click(y.el('pm-preset'));
  const v=y.api.Views,attempt=v.finishPapermaker();reject(Error('offline'));await attempt;
  assert.equal(y.el('pm-next').disabled,false);assert.equal(y.api.Store.state.avatar.hair,27);
  const second=v.finishPapermaker();y.account({account:'7110002'});
  send({yinweiMissions:{account:'7110001',revision:9,wardrobe:{fresh:false,avatar:y.api.Store.state.avatar}}});await second;
  assert.ok(v.draft);assert.equal(v.current,'papermaker');assert.deepEqual(y.writes,[]);
  await v.finishPapermaker();assert.equal(y.calls.length,3);
});

test('guard introduction is a skippable preview for the first outfit only, with no direct saves or stale callbacks',async()=>{
  for(const early of [true,false]){
    const timers=[];
    const x=wardrobeFixture({intro:true,schedule:(fn,ms)=>{timers.push({fn,ms});return timers.length;}});
    await x.api.boot();
    const board=x.el('guard-intro'),skip=x.el('guard-skip');
    assert.equal(board.classList.contains('hidden'),false);
    assert.match(x.el('guard-frame').src,/guard-trail/);
    assert.equal(x.el('pm-guard').classList.contains('hidden'),true);
    const old=skip.onclick,advance=timers.find(t=>t.ms===2350).fn;
    if(early){x.click(skip);advance();}
    else {
      advance();assert.match(x.el('guard-frame').src,/guard-comic/);
      assert.equal(board.classList.contains('comic-page'),true);
      timers.find(t=>t.ms===4750).fn();
    }
    assert.equal(board.classList.contains('hidden'),true);
    assert.match(x.el('pm-guard-text').textContent,/铁甲守卫/);
    x.click(x.el('pm-guard'));old();advance();
    assert.equal(x.el('pm-workshop').classList.contains('hidden'),false);
    assert.equal(x.calls.length,1);assert.equal(x.writes.length,0);
  }
  const y=wardrobeFixture({fresh:false,intro:true});await y.api.boot();
  assert.equal(y.el('guard-intro').classList.contains('hidden'),true);
  assert.equal(y.el('pm-workshop').classList.contains('hidden'),false);
  const z=wardrobeFixture({intro:true});await z.api.boot();
  const old=z.el('guard-skip').onclick;
  await z.el('pm-exit').onclick();old();
  assert.equal(z.el('guard-intro').classList.contains('hidden'),true);
  assert.equal(z.el('pm-guard').classList.contains('hidden'),true);
  assert.equal(z.writes.length,0);
});
