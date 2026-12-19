const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-home-visitors.js'),'utf8');
const loadingSource=fs.readFileSync(path.join(__dirname,'../public/legacy/local-loading.js'),'utf8');
function setup(){
 const descendants=n=>n.children.flatMap(c=>[c,...descendants(c)]),matches=(n,s)=>s[0]==='.'?n.className.split(/\s+/).includes(s.slice(1)):s[0]==='#'?n.id===s.slice(1):s==='button:not(:disabled)'?n.tagName==='button'&&!n.disabled:n.tagName===s;
 class Element{constructor(tag='div'){this.tagName=tag;this.children=[];this.parent=null;this.className='';this.style={};this.attributes={};this.events={};this.disabled=false;this.isConnected=false;this._text='';}connect(v){this.isConnected=v;this.children.forEach(c=>c.connect(v));}append(...ns){for(const n of ns){n.parent=this;n.connect(this.isConnected);this.children.push(n);}}replaceChildren(...ns){for(const c of this.children){c.connect(false);c.parent=null;}this.children=[];this._text='';this.append(...ns);}remove(){if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this);this.parent=null;this.connect(false);}set textContent(v){this.replaceChildren();this._text=String(v);}get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}setAttribute(k,v){this.attributes[k]=String(v);}getAttribute(k){return this.attributes[k]??null;}addEventListener(k,f){(this.events[k]??=[]).push(f);}querySelectorAll(s){return descendants(this).filter(n=>s.split(',').some(p=>matches(n,p)));}querySelector(s){return this.querySelectorAll(s)[0]||null;}contains(e){return descendants(this).includes(e);}focus(){document.activeElement=this;}click(){if(!this.disabled)for(const fn of this.events.click||[])fn({preventDefault(){},stopPropagation(){}});}}
 const body=new Element('body');body.connect(true);const map=new Element(),opener=new Element('button'),warehouse=new Element();map.id='mapContainer';warehouse.className='home-warehouse';map.append(warehouse);body.append(map,opener);const document={body,activeElement:opener,createElement:t=>new Element(t),querySelector:s=>body.querySelector(s)};
 let profile={account:'1000001',scene:'home',revision:1,coins:3000},host='1000001',scene='home',stops=0,panelCloses=0;const requests=[],cards=[],listeners=new Map(),visibilityAtPanelClose=[];
 const emit=(n,detail)=>{for(const fn of listeners.get(n)||[])fn({detail});};const context={document,console,Promise,Intl,Date,Set,addEventListener:(n,f)=>{if(!listeners.has(n))listeners.set(n,new Set());listeners.get(n).add(f);},BoxAPI:{getProfile:()=>profile,request(url,options){return new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}));}},BoxGame:{stop(){stops++;},closePanels(){panelCloses++;warehouse.hidden=true;visibilityAtPanelClose.push(context.BoxHomeVisitors.visible);context.BoxHomeVisitors.close();}},BoxScenes:{get current(){return scene;}},BoxSocial:{get owner(){return {account:host};},openCard:a=>cards.push(a)},localStorage:{setItem(){throw Error('no client authority');},getItem(){throw Error('no local authority');}}};context.window=context;vm.runInNewContext(loadingSource,context);vm.runInNewContext(source,context);const api=context.BoxHomeVisitors,entry=api.mountEntry({container:map});
 function packet({total=0,activityTotal=0,page=1,activityPage=1,account=profile.account,name='真实朋友'}={}){const people=Array.from({length:Math.min(5,Math.max(0,total-(page-1)*5))},(_,i)=>({visitor:{account:String(1000002+(page-1)*5+i),name,skin:'pink',outfit:{hat:'default'}},lastVisitedAt:1791345000000-i,visits:2}));return {homeVisitors:{owner:{account,name:'我的小家'},visitors:{page,pageSize:5,total,pages:Math.max(1,Math.ceil(total/5)),items:people},activity:{page:activityPage,pageSize:7,total:activityTotal,pages:Math.max(1,Math.ceil(activityTotal/7)),items:Array.from({length:Math.min(7,Math.max(0,activityTotal-(activityPage-1)*7))},(_,i)=>({id:20-(activityPage-1)*7-i,type:'visit',visitor:{account:'1000002',name,skin:'pink',outfit:{hat:'default'}},visitedAt:1791345000000-i}))},messages:{total:0,items:[],writable:false}},serverTime:1791345000000};}
 return {context,api,entry,requests,cards,packet,opener,warehouse,visibilityAtPanelClose,profile:()=>profile,all:s=>body.querySelectorAll(s),get:s=>body.querySelector(s),emit,get stops(){return stops;},get panelCloses(){return panelCloses;},setAccount(a){profile={...profile,account:a};host=a;emit('box:profile',profile);},scene(value,owner=profile.account){scene=value;host=owner;emit('box:scenechanged');},async load(p){const job=api.open();requests.at(-1).resolve(p||packet());await job;}};
}

test('first open closes another panel before creating the book, tolerates its own close hook, and repeated open only refreshes',async()=>{
 const e=setup();assert.notEqual(e.warehouse.hidden,true);const first=e.api.open();assert.equal(e.warehouse.hidden,true);assert.equal(e.panelCloses,1);assert.deepEqual(e.visibilityAtPanelClose,[false]);assert.equal(e.api.visible,true);assert.equal(e.all('.home-visitors-layer').length,1);e.requests[0].resolve(e.packet({total:1,activityTotal:1}));assert.equal(await first,true);assert.equal(e.api.state.visitors.total,1);
 const again=e.api.open();assert.equal(e.panelCloses,1);assert.equal(e.stops,1);assert.equal(e.all('.home-visitors-layer').length,1);e.requests[1].resolve(e.packet({total:2,activityTotal:2}));assert.equal(await again,true);assert.equal(e.api.state.visitors.total,2);
});
test('own home entry reads one authenticated server page, shows five empty slots, and cannot grant money or messages',async()=>{
 const e=setup(),before=JSON.stringify(e.profile());assert.equal(e.entry.hidden,false);await e.load();assert.equal(e.requests.length,1);assert.equal(e.requests[0].url,'/api/home/visitors?page=1&activityPage=1');assert.equal(e.requests[0].options.adoptProfile,false);assert.equal(e.requests[0].options.method,undefined);assert.equal(e.all('.home-visitors-slot').length,5);assert.equal(e.all('.home-visitors-none').length,5);assert.equal(e.all('.home-visitors-event').length,0);assert.match(e.get('.home-visitors-empty').textContent,/还没有朋友来访/);assert.equal(JSON.stringify(e.profile()),before);assert.equal(e.stops,1);
});
test('true server names and times are plain text and visitors open their actual public card',async()=>{
 const e=setup(),name='<img src=x onerror=evil>';await e.load(e.packet({total:2,activityTotal:2,name}));assert.equal(e.all('.home-visitors-person').length,2);assert.equal(e.all('.home-visitors-event').length,2);assert.ok(e.get('.home-visitors-person').textContent.includes(name));assert.ok(e.get('.home-visitors-tooltip').textContent.includes('2026'));e.get('.home-visitors-person').click();assert.deepEqual(e.cards,['1000002']);assert.equal(e.get('.home-visitors-messages').textContent,'留言板为空');
});
test('visitor and activity paging request independent pages and wait for real server rows',async()=>{
 const e=setup();await e.load(e.packet({total:8,activityTotal:16}));const job=e.api.turn('visitors',1);assert.equal(e.requests.at(-1).url,'/api/home/visitors?page=2&activityPage=1');assert.equal(e.api.turn('activity',1),false);e.requests.at(-1).resolve(e.packet({total:8,activityTotal:16,page:2}));await job;assert.equal(e.all('.home-visitors-person').length,3);
 const next=e.api.turn('activity',1);assert.equal(e.requests.at(-1).url,'/api/home/visitors?page=2&activityPage=2');e.requests.at(-1).resolve(e.packet({total:8,activityTotal:16,page:2,activityPage:2}));await next;assert.equal(e.api.state.activity.page,2);assert.equal(e.api.state.visitors.page,2);assert.equal(e.api.turn('visitors',1),false);
});
test('entry is hidden and open is refused in another house or an unrelated scene',()=>{
 const e=setup();e.scene('home','1000002');assert.equal(e.entry.hidden,true);assert.equal(e.api.open(),false);e.scene('coffee2');assert.equal(e.entry.hidden,true);assert.equal(e.api.open(),false);assert.equal(e.requests.length,0);e.scene('farm');assert.equal(e.entry.hidden,false);
});
test('closing during a read restores focus and discards a late response',async()=>{
 const e=setup(),job=e.api.open();e.api.close();e.requests[0].resolve(e.packet({total:1,activityTotal:1}));await job;assert.equal(e.api.visible,false);assert.equal(e.api.state,null);assert.equal(e.get('.home-visitors-person'),null);assert.equal(e.opener.isConnected,true);
});
test('account switching even during initial load closes the old book and never adopts foreign history',async()=>{
 const e=setup(),job=e.api.open();e.setAccount('1000003');assert.equal(e.api.visible,false);e.requests[0].resolve(e.packet({total:1,activityTotal:1,account:'1000001'}));await job;assert.equal(e.api.state,null);assert.equal(e.profile().account,'1000003');
});
test('foreign owner malformed records and fabricated messages are refused without a successful state',async()=>{
 for(const corrupt of [p=>p.homeVisitors.owner.account='1000002',p=>p.homeVisitors.activity.items.push({type:'dice',rewardCoins:100}),p=>p.homeVisitors.messages.items.push({text:'invented'}),p=>p.homeVisitors.visitors.pageSize=20]){const e=setup(),job=e.api.open(),p=e.packet();corrupt(p);e.requests[0].resolve(p);assert.equal(await job,false);assert.equal(e.api.state,null);assert.match(e.get('.home-visitors-status').textContent,/无法确认/);}
});
test('network errors expose retry, a fresh read wins over late older pages, and scene departure closes',async()=>{
 const e=setup(),job=e.api.open();e.requests[0].reject(Error('网络中断'));await job;assert.match(e.get('.home-visitors-status').textContent,/网络中断/);assert.ok(e.get('.home-visitors-retry'));
 const old=e.api.refresh(),latest=e.api.refresh();e.requests[2].resolve(e.packet({total:2,activityTotal:2}));await latest;e.requests[1].resolve(e.packet({total:1,activityTotal:1}));await old;assert.equal(e.api.state.visitors.total,2);e.scene('1');assert.equal(e.api.visible,false);
});
test('Escape closes through the modal key handler and all requests stay read-only',async()=>{
 const e=setup();await e.load();let prevented=false;for(const fn of e.get('.home-visitors-layer').events.keydown)fn({key:'Escape',stopPropagation(){},preventDefault(){prevented=true;}});assert.equal(prevented,true);assert.equal(e.api.visible,false);assert.ok(e.requests.every(r=>!r.options.body&&(!r.options.method||r.options.method==='GET')));
});

test('episode 2 activity lines show authentic amounts, crossings and a guarded return trip, never auto-water',async()=>{
 const e=setup(),p=e.packet({activityTotal:4}),[level,gift,water]=p.homeVisitors.activity.items;
 Object.assign(level,{type:'level',level:4,canVisit:true});
 Object.assign(gift,{sharedCoins:1,canVisit:true});Object.assign(water,{type:'water',canVisit:true});
 await e.load(p);
 assert.equal(e.all('.home-visitors-person').length,0);
 const rows=e.all('.home-visitors-event');assert.equal(rows.length,4);
 assert.match(rows[0].textContent,/小家升级到 LV4/);assert.match(rows[1].textContent,/拾取 2 盒币压岁钱，1 盒币分享/);
 assert.match(rows[2].textContent,/来帮忙灌溉你的梦想啦/);
 const visits=e.all('.home-visitors-visit');assert.equal(visits.length,2);assert.match(visits[0].textContent,/回访/);
 const actions=[];e.context.BoxDream={open(target){actions.push('vine:'+target);}};
 e.context.BoxSocial.visit=async(target,scene,opts)=>{
  actions.push(scene+':'+target+':'+opts.isCurrent());e.scene(scene,target);return true;
 };
 visits[1].click();visits[1].click();await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(actions,['home:1000002:true','vine:1000002']);
 assert.equal(e.api.visible,false);assert.equal(e.requests.length,1);
});
test('a closed board cancels delayed return trips; a refusal leaves a retry instead of opening the wrong vine',async()=>{
 for(const cancel of [false,true]){
  const e=setup(),p=e.packet({activityTotal:1});
  Object.assign(p.homeVisitors.activity.items[0],{type:'water',canVisit:true});
  let current,finish,opened=0;e.context.BoxDream={open(){opened++;}};
  e.context.BoxSocial.visit=(_a,_s,opts)=>{current=opts.isCurrent;return new Promise(r=>{finish=r;});};
  await e.load(p);const link=e.get('.home-visitors-visit');link.click();assert.ok(current());
  if(cancel){e.setAccount('1000003');assert.equal(current(),false);}
  finish(false);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(e.api.visible,!cancel);assert.equal(opened,0);
  if(!cancel){assert.match(e.get('.home-visitors-status').textContent,/暂时不能拜访/);assert.ok(e.get('.home-visitors-retry'));}
 }
});
test('malformed rewards cannot masquerade as another kind of home activity',async()=>{
 for(const bad of [{type:'level',level:101},{type:'water',sharedCoins:1},{sharedCoins:100},{canVisit:1},{type:'level',level:1.5}]){
  const e=setup(),p=e.packet({activityTotal:1});Object.assign(p.homeVisitors.activity.items[0],bad);
  await e.load(p);assert.equal(e.api.state,null);assert.equal(e.get('.home-visitors-visit'),null);
 }
});

function withArtwork(){
 const e=setup(),images=[];
 e.context.AbortController=AbortController;
 e.context.setTimeout=setTimeout;e.context.clearTimeout=clearTimeout;
 e.context.Image=class{
  decode(){return new Promise((resolve,reject)=>images.push({url:this.src,resolve,reject}));}
 };
 return {...e,images};
}
const nextFrame=()=>new Promise(resolve=>setImmediate(resolve));

test('第二集 00:38 小家动态：只按木书素材解码和真实访客响应计算进度，翻页不重读素材',async()=>{
 const e=withArtwork(),job=e.api.open(),meter=e.get('.box-paper-meter');
 assert.equal(meter.textContent,'0%');assert.equal(meter.getAttribute('aria-label'),'小家动态');
 assert.equal(e.get('.home-visitors-body'),null);
 assert.equal(e.get('.home-visitors-person'),null);
 assert.equal(e.all('.box-paper-dot').length,6);
 assert.equal(new Set(e.images.map(row=>row.url)).size,7);
 for(const im of e.images)assert.ok(fs.existsSync(path.join(__dirname,'../public',im.url)),im.url);
 for(const im of e.images.slice(0,5))im.resolve();
 await nextFrame();assert.equal(meter.textContent,'63%');assert.equal(meter.getAttribute('aria-valuenow'),'63');
 for(const im of e.images.slice(5))im.resolve();
 await nextFrame();assert.equal(meter.textContent,'88%');assert.equal(e.api.state,null);
 assert.equal(e.requests.length,1);assert.equal(e.requests[0].options.adoptProfile,false);
 e.requests[0].resolve(e.packet({total:6,activityTotal:8}));
 assert.equal(await job,true);assert.equal(meter.textContent,'100%');assert.equal(meter.isConnected,false);
 assert.equal(e.all('.home-visitors-person').length,5);
 const next=e.api.turn('activity',1);
 assert.equal(e.get('.box-paper-meter'),null);assert.equal(e.images.length,7);
 assert.equal(e.all('.home-visitors-person').length,5);
 e.requests[1].resolve(e.packet({total:6,activityTotal:8,activityPage:2}));
 assert.equal(await next,true);assert.equal(e.api.state.activity.page,2);
 e.get('.home-visitors-name').click();assert.equal(e.context.document.activeElement,e.get('.home-visitors-name'));
 assert.deepEqual(e.cards,['1000002']);assert.equal(e.profile().coins,3000);
});

test('取消、断图、旧响应和换号不能覆盖重试后的访客板',async()=>{
 for(const reason of ['cancel','error','account']){
  const e=withArtwork(),job=e.api.open(),meter=e.get('.box-paper-meter');
  if(reason==='error')e.images[1].reject(Error('失效的图片'));
  if(reason==='cancel')e.get('.box-paper-cancel').click();
  if(reason==='account')e.setAccount('1000008');
  assert.equal(await job,false);assert.ok(e.requests[0].options.signal.aborted);
  if(reason==='error'){
   const retry=e.get('.home-visitors-retry');assert.equal(e.context.document.activeElement,retry);
   assert.match(e.get('.home-visitors-status').textContent,/图案未载入/);
   assert.equal(e.get('.home-visitors-none').textContent,'');
  }else{
   assert.equal(e.api.visible,false);assert.equal(e.context.document.activeElement,e.opener);
  }
  const next=e.api.open();e.requests[1].resolve(e.packet({total:2,name:'本次来访'}));
  await nextFrame();assert.equal(e.get('.box-paper-meter').textContent,'13%');
  for(const im of e.images.slice(7))im.resolve();
  assert.ok(await next);assert.equal(e.api.state.visitors.items[0].visitor.name,'本次来访');
  e.requests[0].resolve(e.packet({total:1,name:'上一次'}));
  for(const im of e.images.slice(0,7))im.resolve();
  await nextFrame();assert.equal(meter.textContent,'0%');assert.equal(e.api.state.visitors.total,2);
  e.api.close();
 }
});

test('第二集 00:40：访客木书 < 扫地回执 < 玩家名片，回执不挡点击，读条不露出木书虚线',()=>{
 const css=name=>fs.readFileSync(path.join(__dirname,'../public/legacy/local-'+name+'.css'),'utf8');
 const rules=css('home-visitors');
 const z=(sheet,selector)=>{
  const body=sheet.split(selector+'{')[1]?.split('}')[0];
  assert.ok(body,selector);return Number(body.match(/z-index:\s*(\d+)/)?.[1]);
 };
 const receipt=z(rules,'#mapContainer:has(> .home-visitors-layer) > .yard-receipts');
 assert.ok(z(rules,'.home-visitors-layer')<receipt);
 assert.ok(receipt<z(css('social'),'.social-card-overlay'));
 assert.match(css('yard'),/\.yard-receipts\{[^}]*pointer-events:none/);
 assert.match(rules,/\.home-visitors-panel\[aria-busy="true"\]::after\{display:none\}/);
});

function withNotes(){
 const e=setup(),id='1000002';
 e.context.AbortController=AbortController;e.context.crypto=require('node:crypto').webcrypto;
 e.profile().server=1;
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/legacy/local-home-notes.js'),'utf8'),e.context);
 const row=(n,sender=id)=>({id:n,author:{account:sender,name:'蓝星'},text:'问候'+n,sentAt:1777345000000});
 const page=(writable,total,index=1)=>({writable,total,page:index,pages:Math.max(1,Math.ceil(total/4)),pageSize:4,
  items:Array.from({length:Math.max(0,Math.min(total-4*(index-1),4))},(_,i)=>row(total-4*(index-1)-i,writable?'1000001':id))});
 const book=(total,index=1)=>{const p=e.packet();p.homeVisitors.messages=page(false,total,index);return p;};
 const guest=(total,index=1)=>({account:'1000001',owner:{account:id,name:'蓝星'},scene:'home',server:1,messages:page(true,total,index)});
 const enter=()=>{e.profile().visitOwner=id;e.scene('home',id);};
 const reply=async data=>{e.requests.at(-1).resolve(data);await nextFrame();};
 return {...e,book,guest,enter,reply};
}
test('右页按真实留言分页，姓名可看名片，移除须确认，来信提醒不重写旧记录',async()=>{
 const e=withNotes(),first=e.book(5);
 first.homeVisitors.messages.items[0].text='<b>只作为文字</b>';
 await e.load(first);
 assert.equal(e.requests[0].url,'/api/home/visitors?page=1&activityPage=1&messagePage=1');
 assert.equal(e.all('.hn-row').length,4);assert.equal(e.get('.home-visitors-paper-message-line1'),null);
 assert.equal(e.get('.hn-copy').textContent,'<b>只作为文字</b>');
 e.get('.hn-author').click();assert.deepEqual(e.cards,['1000002']);
 e.get('.hn-next').click();assert.match(e.requests.at(-1).url,/messagePage=2$/);
 await e.reply(e.book(5,2));assert.equal(e.get('.hn-copy').textContent,'问候1');
 e.get('.hn-remove').click();e.api.notesChanged();assert.equal(e.requests.length,2);
 e.get('.hn-primary').click();
 assert.deepEqual({...e.requests.at(-1).options.body},{action:'remove',id:1,server:1,scene:'home',owner:'1000001'});
 await e.reply({...e.guest(0),owner:{account:'1000001',name:'小家'},id:1,removed:true});
 assert.match(e.requests.at(-1).url,/messagePage=2$/);
 await e.reply(e.book(4));assert.equal(e.get('.hn-page').textContent,'1 / 1');
 e.api.notesChanged();await e.reply(e.book(0));
 assert.equal(e.get('.hn-row'),null);assert.ok(e.get('.home-visitors-paper-message-line1'));
 e.api.close();e.api.notesChanged();assert.equal(e.requests.length,5);
});
test('来访者只能打开自己的留言，手动确认后写入，重试用同一编号，撤回与离场不会把旧稿发给下一个人',async()=>{
 const e=withNotes();e.enter();
 assert.equal(e.entry.hidden,true);assert.equal(e.get('.home-notes-entry').hidden,false);
 e.get('.home-notes-entry').click();assert.equal(e.requests[0].url,'/api/home/notes?owner=1000002&page=1');
 await e.reply(e.guest(0));
 assert.equal(e.get('.home-visitors-activity'),null);
 const input=e.get('.hn-input');input.value=' 风车好漂亮 ';input.events.input[0]();
 e.get('.hn-primary').click();assert.equal(e.get('.hn-preview').textContent,'风车好漂亮');assert.equal(e.requests.length,1);
 e.get('.hn-btn').click();assert.equal(e.get('.hn-input').value,' 风车好漂亮 ');
 e.get('.hn-primary').click();const post=e.get('.hn-primary');post.click();post.click();assert.equal(e.requests.length,2);
 const body=e.requests[1].options.body;
 assert.equal(body.action,'post');assert.equal(body.owner,'1000002');assert.equal(body.text,'风车好漂亮');
 e.requests[1].reject(Error('连接中断'));await nextFrame();
 e.get('.hn-primary').click();e.get('.hn-primary').click();
 assert.deepEqual(e.requests.at(-1).options.body,body);
 await e.reply({...e.guest(0),id:1});assert.ok(e.requests.at(-1).url.endsWith('page=1'));
 await e.reply(e.guest(1));assert.equal(e.get('.hn-input').value,'');assert.equal(e.get('.hn-row').isConnected,true);
 e.get('.hn-remove').click();e.get('.hn-primary').click();assert.equal(e.requests.at(-1).options.body.action,'remove');
 e.scene('1');await e.reply({...e.guest(0),removed:true,id:1});
 assert.equal(e.api.visible,false);assert.equal(e.requests.length,5);
});
test('留言页拒绝别的房主、其他访客或过期的来访记录，切号、关闭和场景撤销立即清空',async()=>{
 for(const change of [v=>v.owner.account='1000003',v=>v.messages.items[0].author.account='1000003',v=>v.account='1000003',v=>v.server=2]){
  const e=withNotes();e.enter();e.api.openGuest();const data=e.guest(1);change(data);await e.reply(data);
  assert.equal(e.get('.hn-copy'),null);assert.match(e.get('.hn-status').textContent,/无法确认/);
  e.get('.hn-btn').click();e.emit('box:social',{type:'visit-revoked'});await e.reply(e.guest(1));assert.equal(e.api.visible,false);
 }
 const e=withNotes();e.enter();e.api.openGuest();e.setAccount('1000003');await e.reply(e.guest(1));assert.equal(e.get('.hn-row'),null);
});

test('房主刷新失败即隐藏旧留言；房主移除后收起访客端旧送达提示，保留编辑中的新稿',async()=>{
 const e=withNotes();e.api.open();await e.reply(e.book(1));assert.ok(e.get('.hn-copy'));
 e.api.notesChanged();e.requests.at(-1).reject(Error('重读中断'));await nextFrame();
 assert.equal(e.get('.hn-copy'),null);assert.ok(e.get('.home-visitors-retry'));
 e.get('.home-visitors-retry').click();await e.reply(e.book(0));assert.equal(e.get('.hn-copy'),null);
 const v=withNotes();v.enter();v.api.openGuest();await v.reply(v.guest(0));
 const type=text=>{const input=v.get('.hn-input');input.value=text;input.events.input[0]();};
 type('好漂亮');v.get('.hn-primary').click();v.get('.hn-primary').click();
 await v.reply({...v.guest(0),id:1});await v.reply(v.guest(1));
 assert.match(v.get('.hn-status').textContent,/已送到/);
 v.api.notesChanged();await v.reply(v.guest(0));assert.equal(v.get('.hn-status').textContent,'');
 type('小草');v.api.notesChanged();type('小草长高啦');await v.reply(v.guest(0));
 assert.equal(v.get('.hn-input').value,'小草长高啦');
});
