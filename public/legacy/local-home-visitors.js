/* Episode 2 visitor book. Only the owner reads the five visitors and
 * activities. Guest notes load separately and never disclose those records. */
(function(root){
 'use strict';
 const ART='/legacy/UI/home-visitors/board-v3.png',SCENES=new Set(['home','homeEarly','farm','mushroom1','garden1','bear1','strawberry1']);
 const HEADER='/legacy/UI/home-visitors/header-no-title-v1.png',FLOWER='/legacy/UI/home-visitors/flower-v1.png',TITLE='/legacy/UI/home-visitors/title-v1.png',FLOWER_X=[242,366,490,616,740],FLOWER_Y=90;
 const $=s=>document.querySelector(s),make=(tag,cls,text)=>{const e=document.createElement(tag);e.className=cls;if(text!==undefined)e.textContent=String(text);return e;};
 let notes=null,guestOwner='';
 let layer=null,panel=null,state=null,travelling=false,pending=false,errorText='',requestVersion=0,focusBefore=null,initialized=false,settings={},activeAccount='',activeStation=null,read=null,entries=new Set();
 const identity=()=>String(root.BoxAPI?.getProfile?.()?.account||'');
 function atOwnPlace(){const p=root.BoxAPI?.getProfile?.(),scene=root.BoxScenes?.current||root.BoxGame?.currentScene||p?.scene,host=root.BoxSocial?.owner?.account||p?.visitOwner||p?.account;return !!p?.account&&SCENES.has(scene)&&String(host)===String(p.account);}
 function control(cls,label,fn,disabled=false){const e=make('button',cls,label);e.type='button';e.disabled=disabled;e.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(e.isConnected&&!e.disabled)fn();});return e;}
 function validUser(u){return u&&/^[1-9]\d{6}$/.test(u.account)&&typeof u.name==='string'&&u.name.length>0&&u.name.length<=24&&u.outfit&&typeof u.outfit.hat==='string'&&u.outfit.hat.length<=80&&(u.skin===null||typeof u.skin==='string');}
 const stamp=n=>Number.isSafeInteger(n)&&n>=0&&n<=8640000000000000;
 function validPage(p,size){return p&&p.pageSize===size&&Number.isSafeInteger(p.total)&&p.total>=0&&p.pages===Math.max(1,Math.ceil(p.total/size))&&Number.isInteger(p.page)&&p.page>=1&&p.page<=p.pages&&Array.isArray(p.items)&&p.items.length<=size;}
 function validActivity(r){
  if(!r||!Number.isSafeInteger(r.id)||r.id<=0||!validUser(r.visitor)||!stamp(r.visitedAt))return false;
  if(r.canVisit!==undefined&&typeof r.canVisit!=='boolean')return false;
  if(r.type==='visit')return r.level===undefined&&(r.sharedCoins===undefined||r.sharedCoins===1);
  if(r.sharedCoins!==undefined)return false;
  if(r.type==='level')return Number.isInteger(r.level)&&r.level>=2&&r.level<=100;
  return r.type==='water'&&r.level===undefined;
 }
 function valid(data,account){
  const s=data?.homeVisitors;
  return s?.owner?.account===account&&stamp(data.serverTime)&&validPage(s.visitors,5)&&validPage(s.activity,7)&&
   s.visitors.items.every(r=>validUser(r.visitor)&&stamp(r.lastVisitedAt)&&Number.isSafeInteger(r.visits)&&r.visits>=1)&&
   s.activity.items.every(validActivity)&&(notes?root.BoxHomeNotes.valid(s.messages,account,account):
    s.messages?.total===0&&s.messages.writable===false&&Array.isArray(s.messages.items)&&s.messages.items.length===0);
 }
 function timeLabel(time){const parts=Object.fromEntries(new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(time)).map(p=>[p.type,p.value]));return parts.year+'-'+parts.month+'-'+parts.day+' '+parts.hour+':'+parts.minute+':'+parts.second;}
 let portraitBank=null,portraitBankRequest=null;
 function loadPortraitBank(){
  if(portraitBank)return Promise.resolve(portraitBank);
  if(!portraitBankRequest)portraitBankRequest=root.fetch('/legacy/avatar-directions.json',{credentials:'same-origin'}).then(response=>{if(!response.ok)throw Error('Avatar unavailable');return response.json();}).then(value=>{
   if(!Array.isArray(value)||value.length!==8||value.some(row=>typeof row!=='string'||!row.includes('native-avatar')||!row.includes('native-avatar-foot-bank')))throw Error('Invalid avatar bank');
   portraitBank=value;return value;
  }).catch(error=>{portraitBankRequest=null;throw error;});
  return portraitBankRequest;
 }
 function fitPortrait(avatar,holder,cfg){
  const width=holder.clientWidth||90,height=holder.clientHeight||114;
  let left=0,right=53,top=0,bottom=53;
  if(cfg&&Number.isFinite(cfg.width)&&cfg.width>0){
   const image=avatar.querySelector('.wearBox img'),w=cfg.width,h=Number.isFinite(cfg.height)&&cfg.height>0?cfg.height:image?.naturalWidth>0&&image.naturalHeight>0?w*image.naturalHeight/image.naturalWidth:w;
   const zoom=Number.isFinite(cfg.scale)&&cfg.scale>0?cfg.scale:1,x=(cfg.left||0)+(w-w*zoom)/2,y=(cfg.top||0)+(h-h*zoom)/2;
   left=Math.min(left,x);right=Math.max(right,x+w*zoom);top=Math.min(top,y);bottom=Math.max(bottom,y+h*zoom);
  }
  const sink=Number.isFinite(cfg?.sourceSink)?cfg.sourceSink:0;top+=sink;bottom+=sink;
  const scale=Math.min(1.1,width/(right-left),height/(bottom-top));
  avatar.style.setProperty('--home-visitors-scale',String(scale));
  avatar.style.left=((width-(right-left)*scale)/2-left*scale)+'px';avatar.style.top=(height-bottom*scale)+'px';
 }
 function portrait(user,holder){
  if(!user.skin||typeof document.createElementNS!=='function'||typeof root.fetch!=='function')return;
  // A live backpack also contains seated SVG wear and native foot state outside
  // wearBox. Start from the original body bank, never from the owner's node.
  const avatar=make('div','sprite wear home-visitors-avatar'),top=make('div','moveTop'),wear=make('div','wearBox'),foot=make('div','foot'),box=document.createElementNS('http://www.w3.org/2000/svg','svg');
  avatar.dataset.dir='3';avatar.setAttribute('aria-hidden','true');box.setAttribute('class','box');box.setAttribute('viewBox','0 0 53 53');
  top.append(wear,box,foot);avatar.append(top);holder.append(avatar);
  const account=identity(),live=()=>!!layer?.contains(avatar)&&identity()===account&&atOwnPlace();let drawn=false;
  function paint(){
   if(!drawn||!live())return;
   const cfg=root.BoxInventory?.applyHat?.(avatar,user.outfit.hat,0,user.outfit.paint||'factory');fitPortrait(avatar,holder,cfg);
   const image=wear.querySelector('img');image?.addEventListener('load',()=>{if(live())fitPortrait(avatar,holder,cfg);},{once:true});
   root.BoxAvatarGeometry?.refresh?.();
  }
  loadPortraitBank().then(bank=>{
   if(!live())return;box.innerHTML=bank[3];box.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));
   const skin=/^(#[\da-f]{3,8}|lightblue|lightgreen|pink|orange|yellow|red|blue|green|purple|white|black)$/i.test(user.skin)?user.skin:'lightblue';
   box.querySelectorAll('.spriteFace,.spriteMouth,.native-avatar-skin').forEach(node=>{node.style.fill=skin;});drawn=true;paint();
  }).catch(()=>{});
  Promise.resolve(root.BoxInventory?.ready).then(paint,()=>{});
 }
 function showTime(row){const tip=make('span','home-visitors-tooltip',timeLabel(row.lastVisitedAt).replace(' ','\n')+'来访');tip.setAttribute('role','tooltip');return tip;}
 const pieces=[{"name":"top-rail","url":"/legacy/UI/home-visitors/board-v3.png","raw":[94,208,1524,225],"target":[66,151,882,10.0],"size":[1618,972],"uniform":false,"clip":null,"opacity":null},{"name":"spine","url":"/legacy/UI/home-visitors/board-v3.png","raw":[634,215,665,901],"target":[409,151,18,423.00000000000006],"size":[1618,972],"uniform":false,"clip":null,"opacity":null},{"name":"left","url":"/legacy/UI/home-visitors/paper-empty-v1.png","raw":[93,225,633,891],"target":[66,161,343,408.0],"size":[1618,972],"uniform":false,"clip":null,"opacity":null},{"name":"right","url":"/legacy/UI/home-visitors/paper-empty-v1.png","raw":[666,226,1525,890],"target":[426,160,522,409.0],"size":[1618,972],"uniform":false,"clip":null,"opacity":null},{"name":"activity-title","url":"/legacy/UI/home-visitors/board-v3.png","raw":[273,240,431,294],"target":[179.9281045751634,163.3921568627451,84.6797385620915,28.941176470588236],"size":[1618,972],"uniform":true,"clip":null,"opacity":null},{"name":"messages-title","url":"/legacy/UI/home-visitors/board-v3.png","raw":[1020,238,1173,295],"target":[627.4081632653061,163.87755102040816,81.18367346938776,30.244897959183675],"size":[1618,972],"uniform":true,"clip":null,"opacity":null},{"name":"star-0","url":"/legacy/UI/home-visitors/star-outline-v1.png","raw":[315,335,939,919],"target":[78.5,213.57692307692307,18,16.846153846153847],"size":[1254,1254],"uniform":true,"clip":null,"opacity":0.65},{"name":"star-1","url":"/legacy/UI/home-visitors/star-outline-v1.png","raw":[315,335,939,919],"target":[78.5,256.5769230769231,18,16.846153846153847],"size":[1254,1254],"uniform":true,"clip":null,"opacity":0.65},{"name":"star-2","url":"/legacy/UI/home-visitors/star-outline-v1.png","raw":[315,335,939,919],"target":[78.5,299.5769230769231,18,16.846153846153847],"size":[1254,1254],"uniform":true,"clip":null,"opacity":0.65},{"name":"star-3","url":"/legacy/UI/home-visitors/star-outline-v1.png","raw":[315,335,939,919],"target":[78.5,343.5769230769231,18,16.846153846153847],"size":[1254,1254],"uniform":true,"clip":null,"opacity":0.65},{"name":"star-4","url":"/legacy/UI/home-visitors/star-outline-v1.png","raw":[315,335,939,919],"target":[78.5,386.5769230769231,18,16.846153846153847],"size":[1254,1254],"uniform":true,"clip":null,"opacity":0.65},{"name":"star-5","url":"/legacy/UI/home-visitors/star-outline-v1.png","raw":[315,335,939,919],"target":[78.5,429.5769230769231,18,16.846153846153847],"size":[1254,1254],"uniform":true,"clip":null,"opacity":0.65},{"name":"star-6","url":"/legacy/UI/home-visitors/star-outline-v1.png","raw":[315,335,939,919],"target":[78.5,473.1769230769231,18,16.846153846153847],"size":[1254,1254],"uniform":true,"clip":null,"opacity":0.65},{"name":"message-arrow","url":"/legacy/UI/home-visitors/empty-message-v1.png","raw":[61,99,209,334],"target":[473.15,238,44.52,77.0],"size":[1514,1039],"uniform":false,"clip":null,"opacity":0.35},{"name":"message-line1","url":"/legacy/UI/home-visitors/empty-message-v1.png","raw":[259,252,946,373],"target":[530.77,291.38,192.05,33.825400291120815],"size":[1514,1039],"uniform":true,"clip":null,"opacity":0.35},{"name":"message-line2","url":"/legacy/UI/home-visitors/empty-message-v1.png","raw":[109,570,1476,786],"target":[485.37,357,419.91,66.3500804681785],"size":[1514,1039],"uniform":true,"clip":"polygon(0% 43.31087584215592%,100% 43.31087584215592%,100% 68.22714148219443%,0% 79.88450433108758%)","opacity":0.35},{"name":"message-line3","url":"/legacy/UI/home-visitors/empty-message-v1.png","raw":[378,747,1291,898],"target":[555.21,400.75,269.75,44.61363636363637],"size":[1514,1039],"uniform":true,"clip":"polygon(0% 79.88450433108758%,100% 68.22714148219443%,100% 100%,0% 100%)","opacity":0.35}];
 const BOOK_ART=[...new Set([ART,HEADER,FLOWER,TITLE,...pieces.map(piece=>piece.url)])];
 function decoratePaper(){
  for(const cfg of pieces){
   if(cfg.name.startsWith('message-')&&(state?.messages.total||!state))continue;
   const frame=make('span','home-visitors-paper-piece home-visitors-paper-'+cfg.name),image=make('img','home-visitors-paper-sprite');frame.setAttribute('aria-hidden','true');
   const [x,y,w,h]=cfg.target,[left,top,right,bottom]=cfg.raw,sx=w/(right-left),sy=h/(bottom-top);
   Object.assign(frame.style,{left:(x-21)+'px',top:(y-18)+'px',width:w+'px',height:h+'px'});if(cfg.opacity!==null)frame.style.opacity=String(cfg.opacity);
   image.src=cfg.url;image.alt='';image.draggable=false;Object.assign(image.style,{left:(-left*sx)+'px',top:(-top*sy)+'px',width:(cfg.size[0]*sx)+'px',height:(cfg.size[1]*sy)+'px'});if(cfg.clip)image.style.clipPath=cfg.clip;frame.append(image);panel.append(frame);
  }
  for(const y of [255.2,298.6,341.5,384.6,428.1,470.9,514.4]){const line=make('span','home-visitors-paper-divider');line.style.top=(y-18)+'px';line.setAttribute('aria-hidden','true');panel.append(line);}
  for(const x of [374.5,915]){const arrow=make('span','home-visitors-paper-scroll'),stem=make('span','home-visitors-paper-scroll-stem');arrow.style.left=(x-21)+'px';arrow.setAttribute('aria-hidden','true');arrow.append(stem);panel.append(arrow);}
 }
 async function revisit(row,button){
  const account=identity(),target=row.visitor.account,station=root.BoxAPI?.getProfile?.()?.server;
  if(!button.isConnected||!row.canVisit||pending||notes?.blocked||!layer||!atOwnPlace()||account!==activeAccount||
     account===target||!state?.activity.items.includes(row))return;
  const version=++requestVersion;
  const isCurrent=()=>version===requestVersion&&account===identity()&&station===root.BoxAPI?.getProfile?.()?.server&&
    !!layer&&travelling&&atOwnPlace();
  pending=travelling=true;errorText='';render();
  let ok=false;
  try{ok=await root.BoxSocial?.visit?.(target,'home',{station,isCurrent});}
  catch{/* A revoked friendship is not an invitation to reveal room details. */}
  if(version===requestVersion&&layer){
   if(ok)close();
   else{pending=travelling=false;errorText='暂时不能拜访，请刷新好友动态。';render();}
  }
  // Navigation closes this panel. Show the destination vine only after a
  // successful room change; leave the actual watering to a separate click.
  if(ok&&row.type==='water'&&!layer&&identity()===account&&root.BoxScenes?.current==='home'&&
     station===root.BoxAPI?.getProfile?.()?.server&&root.BoxSocial?.owner?.account===target)root.BoxDream?.open?.(target);
 }
 function eventLine(row){
  const line=make('p','home-visitors-event'),name=control('home-visitors-name',row.visitor.name,
    ()=>viewCard(row.visitor,name),pending);
  const water=row.type==='water',gift=row.sharedCoins===1,stamp=timeLabel(row.visitedAt);
  name.title=row.visitor.name;line.title=stamp;
  const description=row.type==='level'?'小家升级到 LV'+row.level+'！':water?'来帮忙灌溉你的梦想啦，':
    gift?'来拜访，拾取 2 盒币压岁钱，':'来拜访了小家';
  const first=make('span','home-visitors-story'),second=make('span','home-visitors-actions');
  first.append(name,make('span','',description));
  if(gift||water)second.append(make('span','',water?'你也去帮忙吧！':'1 盒币分享给你啦！'));
  if(row.canVisit&&row.type!=='level'&&row.visitor.account!==activeAccount){
   const label=water?'灌溉梦想':'去回访',link=control('home-visitors-visit','['+label+']',()=>revisit(row,link),pending);
   link.setAttribute('aria-label',label+'：'+row.visitor.name);second.append(link);
  }
  const date=make('time','home-visitors-date',stamp.slice(5,16));date.setAttribute('aria-label',stamp);second.append(date);
  line.append(first,second);return line;
 }
 // The recording shows a paper "小家动态" load card. Count the seven
 // pieces of the book and the server reply, not a timer or made-up progress.
 function loadingCard(){
  if(root.BoxLoading?.paperCard){root.BoxLoading.paperCard(panel,'小家动态',close,'小家动态');return;}
  panel.append(control('home-visitors-retry','正在读取访客记录… 取消',close));
 }
 function viewCard(visitor,trigger){
  if(!layer||layer.inert||pending||notes?.blocked||!trigger.isConnected||!atOwnPlace()||identity()!==activeAccount)return;
  // Touch input does not always focus the clicked button. It is the return
  // point for the nested public card, including after paging.
  trigger.focus({preventScroll:true});root.BoxSocial?.openCard?.(visitor.account);
 }
 function render(){
  if(!panel)return;panel.replaceChildren();panel.setAttribute('aria-busy',String(pending));
  if(pending&&!state){loadingCard();return;}
  const image=make('img','home-visitors-art home-visitors-body');image.src=ART;image.alt='访客木书，动态与留言';image.draggable=false;const header=make('img','home-visitors-art home-visitors-header');header.src=HEADER;header.alt='';header.draggable=false;header.setAttribute('aria-hidden','true');panel.append(image,header);decoratePaper();for(let i=0;i<2;i++){const frame=make('span','home-visitors-title-frame home-visitors-title-'+i),title=make('img','home-visitors-title');frame.setAttribute('aria-hidden','true');title.src=TITLE;title.alt='';title.draggable=false;frame.append(title);panel.append(frame);}
  const visitors=state?.visitors,activity=state?.activity;
  for(let i=0;i<5;i++){
   const row=visitors?.items[i],slot=make('div','home-visitors-slot');slot.style.left=(FLOWER_X[i]-21)+'px';slot.style.top=(FLOWER_Y-18)+'px';const decoration=make('span','home-visitors-flower-frame'),flower=make('img','home-visitors-flower');flower.src=FLOWER;flower.alt='';flower.draggable=false;decoration.setAttribute('aria-hidden','true');decoration.append(flower);slot.append(decoration);
   if(row){const face=control('home-visitors-person','',()=>viewCard(row.visitor,face),pending);face.setAttribute('aria-label',row.visitor.name+'，'+timeLabel(row.lastVisitedAt)+'来访');face.append(make('span','home-visitors-label',row.visitor.name),showTime(row));const holder=make('span','home-visitors-portrait');face.append(holder);portrait(row.visitor,holder);slot.append(face);}
   else slot.append(make('span','home-visitors-none',errorText&&!state?'':'无'));
   panel.append(slot);
  }
  panel.append(control('home-visitors-left','',()=>turn('visitors',-1),pending||!visitors||visitors.page<=1),control('home-visitors-right','',()=>turn('visitors',1),pending||!visitors||visitors.page>=visitors.pages));
  panel.querySelector('.home-visitors-left').setAttribute('aria-label','上一页访客');panel.querySelector('.home-visitors-right').setAttribute('aria-label','下一页访客');
  const rows=make('div','home-visitors-activity');
  for(const row of activity?.items||[])rows.append(eventLine(row));
  if(!pending&&state&&!activity.items.length)rows.append(make('p','home-visitors-empty','还没有朋友来访，快去认识一些朋友吧！'));panel.append(rows);
  const up=control('home-visitors-up','',()=>turn('activity',-1),pending||!activity||activity.page<=1),down=control('home-visitors-down','',()=>turn('activity',1),pending||!activity||activity.page>=activity.pages);up.setAttribute('aria-label','上一页动态');down.setAttribute('aria-label','下一页动态');panel.append(up,down);
  const message=make('div','home-visitors-messages');message.setAttribute('aria-label','留言');panel.append(message);
  if(!notes)message.append(make('span','home-visitors-sr-only','留言板为空'));
  const exit=control('home-visitors-close','',close);exit.setAttribute('aria-label','关闭访客板');panel.append(exit);
  const status=make('p','home-visitors-status',travelling?'正在拜访…':pending?'正在读取访客记录…':errorText||'');status.setAttribute('role',errorText?'alert':'status');if(errorText)status.append(control('home-visitors-retry','重试',()=>refresh()));panel.append(status);
  const pages=make('span','home-visitors-pages',state?'访客 '+visitors.page+'/'+visitors.pages+'　动态 '+activity.page+'/'+activity.pages:'');panel.append(pages);
  notes?.mount(errorText?null:state?.messages,pending);
 }
 async function refresh(options={}){
  if(guestOwner||notes?.blocked||travelling||!layer||!atOwnPlace()||!root.BoxAPI?.request||layer.inert)return false;
  if(activeAccount!==identity()||activeStation!==root.BoxAPI.getProfile()?.server){close();return false;}
  const account=identity(),version=++requestVersion,page=options.page??state?.visitors.page??1,activityPage=options.activityPage??state?.activity.page??1;
  const current=()=>version===requestVersion&&!!layer&&account===identity()&&activeStation===root.BoxAPI.getProfile()?.server&&atOwnPlace();
  read?.abort();const job=read=typeof root.AbortController==='function'?new root.AbortController():null;
  pending=true;errorText='';render();
  const meter=panel.querySelector('.box-paper-meter');
  const assets=meter&&job&&root.BoxLoading?.decodeArtwork&&root.Image?.prototype?.decode?BOOK_ART:[];
  let finished=0;
  function advance(){
   if(!current()||!meter||!meter.isConnected)return;
   const n=Math.round(100*(++finished)/(assets.length+1));
   meter.textContent=n+'%';meter.setAttribute('aria-valuenow',String(n));
  }
  try{
   const url='/api/home/visitors?page='+page+'&activityPage='+activityPage+(notes?'&messagePage='+(options.messagePage??state?.messages.page??1):'');
   const records=root.BoxAPI.request(url,{adoptProfile:false,signal:job?.signal}).then(data=>{
    if(!valid(data,account))throw Error('访客资料暂时无法确认，请重试');
    advance();return data.homeVisitors;
   });
   const [book]=await Promise.all([records,...assets.map(url=>root.BoxLoading.decodeArtwork(url,job.signal,'访客木书图案未载入，请重试。').then(advance))]);
   if(!current())return false;
   state=book;return true;
  }catch(error){
   job?.abort();if(current())errorText=error?.message||'访客记录读取失败';return false;
  }finally{
   if(current()){
    read=null;pending=false;render();
    if(errorText)panel.querySelector('.home-visitors-retry')?.focus({preventScroll:true});
    else if(!panel.contains(document.activeElement))panel.focus({preventScroll:true});
   }
  }
 }
 function turn(kind,direction){if(pending||!state||![-1,1].includes(direction))return false;const p=kind==='visitors'?state.visitors:kind==='activity'?state.activity:null;if(!p||p.page+direction<1||p.page+direction>p.pages)return false;return refresh(kind==='visitors'?{page:p.page+direction}:{activityPage:p.page+direction});}
 function close(){
  notes?.dismiss();notes=null;guestOwner='';
  requestVersion++;read?.abort();read=null;
  if(layer?.inert)root.BoxSocial?.closeCard?.();
  layer?.remove();layer=panel=null;state=null;pending=travelling=false;errorText='';activeAccount='';activeStation=null;
  if(focusBefore?.isConnected)focusBefore.focus({preventScroll:true});focusBefore=null;
 }
 function guestHere(){
  const p=root.BoxAPI?.getProfile?.(),scene=root.BoxScenes?.current;
  return !!root.BoxHomeNotes&&!!p?.account&&['home','homeEarly'].includes(scene)&&scene===p.scene&&
   p.visitOwner&&p.visitOwner!==p.account&&root.BoxSocial?.owner?.account===p.visitOwner?p.visitOwner:'';
 }
 function updateEntries(){
  const who=guestHere();
  for(const entry of entries){
   if(!entry.isConnected){entries.delete(entry);continue;}
   const guest=entry.className==='home-notes-entry';
   entry.hidden=guest?!who:!atOwnPlace();
  }
  if(layer&&(guestOwner?guestOwner!==who:!atOwnPlace()))close();
 }
 function accountChanged(){
  if(activeAccount&&(activeAccount!==identity()||activeStation!==root.BoxAPI?.getProfile?.()?.server))close();
  updateEntries();
 }
 function notesChanged(){if(layer&&notes&&!travelling)notes.changed();}
 function resumeNotes(){notes?.finish();}
 function init(options={}){
  settings={...settings,...options};
  if(!initialized){
   initialized=true;
   root.addEventListener('box:scenechanged',()=>{close();updateEntries();});
   root.addEventListener('box:profile',accountChanged);
   root.addEventListener('box:room-ready',updateEntries);
   root.addEventListener('box:social',e=>{
    if(e.detail?.type==='visit-revoked')close();
    else if(e.detail?.type==='social-changed'&&layer&&notes)notesChanged();
   });
   root.addEventListener('pagehide',close);root.addEventListener('box:logout',close);
  }
  return api;
 }
 function mount(who){
  root.BoxGame?.closePanels?.();root.BoxGame?.stop?.();
  if(root.BoxPrivateChat?.visible)root.BoxPrivateChat.close?.();
  activeAccount=identity();activeStation=root.BoxAPI?.getProfile?.()?.server;
  const account=activeAccount,server=activeStation,scene=root.BoxScenes?.current;
  guestOwner=who;focusBefore=document.activeElement;
  layer=make('div','home-visitors-layer');
  const current=panel=make('section',who?'home-visitors-panel home-notes-guest':'home-visitors-panel');
  panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label',who?'小家留言板':'访客');
  panel.tabIndex=-1;layer.append(panel);(settings.container||$('#mapContainer')||document.body).append(layer);
  for(const event of ['pointerdown','mousedown','click'])layer.addEventListener(event,e=>e.stopPropagation());
  layer.addEventListener('keydown',e=>{
   e.stopPropagation();
   if(e.key==='Escape'){e.preventDefault();if(!notes?.escape())close();}
   else if(e.key==='Tab'){
    const buttons=[...panel.querySelectorAll('button:not(:disabled),textarea:not(:disabled)')];
    if(!buttons.length)return;
    e.preventDefault();
    const i=buttons.indexOf(document.activeElement);
    buttons[e.shiftKey?(i<=0?buttons.length-1:i-1):(i+1)%buttons.length]?.focus();
   }
  });
  notes=root.BoxHomeNotes?.create({panel,make,control,timeLabel,actor:account,owner:who||account,scene,server,
    active:()=>current===panel&&identity()===account&&root.BoxAPI.getProfile()?.server===server&&
      (who?guestHere()===who:atOwnPlace()),
    onChange:messagePage=>refresh({messagePage}),showCard:viewCard,close});
  panel.focus({preventScroll:true});
 }
 function open(options={}){
  init(options);if(!atOwnPlace())return false;
  if(layer)return refresh();mount('');return refresh();
 }
 function openGuest(){
  const who=guestHere();
  if(!who||layer)return false;
  mount(who);
  const exit=control('home-notes-close','×',close);
  exit.setAttribute('aria-label','关闭留言板');
  panel.append(make('div','home-visitors-messages'),exit);
  return notes.load();
 }
 function mountEntry(options={}){
  init(options);
  const container=options.container||$('#mapContainer')||document.body,entry=control('home-visitors-entry','',()=>open());
  entry.setAttribute('aria-label','访客');
  const guest=control('home-notes-entry','留言',openGuest);
  guest.setAttribute('aria-label','给房主留言');
  container.append(entry,guest);entries.add(entry);entries.add(guest);updateEntries();return entry;
 }
 const api={init,mountEntry,open,openGuest,close,refresh,turn,notesChanged,resumeNotes,
  assets:Object.freeze({board:ART,header:HEADER,flower:FLOWER,title:TITLE}),
  get visible(){return !!layer;},get state(){return state?JSON.parse(JSON.stringify(state)):null;}};
 root.BoxHomeVisitors=api;
})(window);
