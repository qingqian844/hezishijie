/* All bread, including imported history, uses the shared server wall. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const press=location.hash==='#press'&&window.parent!==window;
const pressCamera=location.hash==='#press-camera'&&window.parent!==window;
const puzzle=location.hash==='#puzzle'&&window.parent!==window;
let owner=null,closed=false,mode=puzzle||press||location.hash==='#mine'?'mine':'all',mood=1,viewer=null,wall=null,cursor=null,back=[],epoch=0,read=0,revision=-1,busy=false,pending=null;
let serverTime=Date.now(),clockAt=Date.now(),activeRead=null,navPending=false,observedAccount=null;
let badges=null,ranking=null,album=null,photoId=null,drawingId=null,sketchRequest=null,review=null,displaying=null;
const nodes=new Map(),controllers=new Set();
const integer=(v,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=min&&v<=max?v:null;
const face=v=>{v=integer(v,1,10)||1;return '/legacy/UI/emoji/emoji'+v+(v>7?'.gif':'.svg');};
const message=t=>{$('hint').textContent=t;};
const status=t=>{$('wallStatus').textContent=t;};
const valid=()=>!closed&&owner&&BoxAPI.getProfile()?.account===owner;
const tabs={all:['publicTab','全服面包墙'],today:['todayTab','全服今日面包墙'],mine:['mineTab','我的面包机']};
$('draftBtn').hidden=!puzzle&&(location.hash!=='#mine'||window.parent===window);
if(puzzle)$('draftBtn').textContent='带入推推卡';
const canShare=()=>valid()&&!!viewer?.canBake&&!busy&&!pending&&!navPending;
function copyTo(id,source){
 const canvas=$(id);
 canvas.width=drawingId?720:536;canvas.height=drawingId?540:372;
 const ctx=canvas.getContext('2d');
 ctx.clearRect(0,0,canvas.width,canvas.height);
 if(source)ctx.drawImage(source,0,0,canvas.width,canvas.height);
}
function cancelReview(){
 review=null;
 $('shareCheck').close();copyTo('checkPaper',null);$('shareText').textContent='';
}
function changePicture(id,paper,drawing=false){
 cancelReview();
 drawingId=drawing?id:null;photoId=drawing?null:id;
 $('draftPaper').setAttribute('aria-label',drawing?'准备分享的涂鸦':'准备分享的旅行照');
 copyTo('draftPaper',paper);
 $('toaster').hidden=!!id;$('photoDraft').hidden=!id;
 $('machineTip').textContent=drawingId?'已选涂鸦 · 发布后全服可见':id?'已选旅行照 · 发布后全服可见':'选个表情，写句今天';
}
function attach(id,paper){
 if(!canShare()||!id)return false;
 changePicture(id,paper);controls();message('配图已放好，写下心情再确认发布。');
 return true;
}
$('removePhoto').onclick=()=>{
 if(!valid()||pending||busy)return;
 message(drawingId?'已取消配图，画室里的原画还在。':'已取消配图，相册里的原照还在。');changePicture(null);controls();
};
function closeDrawings(){
 sketchRequest?.abort();sketchRequest=null;$('drawGrid').replaceChildren();
 $('drawings').close();controls();
}
$('drawBack').onclick=closeDrawings;
$('drawings').oncancel=e=>{e.preventDefault();closeDrawings();};
async function openDrawings(wanted=''){
 if(!canShare()||review||sketchRequest||window.parent===window)return;
 const direct=!!wanted,job=sketchRequest=new AbortController(),hint=$('drawHint');
 controls();
 const live=()=>sketchRequest===job&&valid()&&(direct||$('drawings').open);
 if(!direct){hint.textContent='正在取画…';$('drawings').showModal();}
 const note=value=>{if(direct)message(value);else hint.textContent=value;};
 function pick(id,paper){
  if(!live()||!canShare()||review)return;
  changePicture(id,paper,true);closeDrawings();controls();
  message('涂鸦已放进草稿。写下心情，确认后才会发到全服。');$('text').focus();
 }
 try{
  const data=await request('/api/mood-bread/drawings',undefined,job);
  if(!live())return;
  if(data.account!==owner){stop('登录账号已变化，请重新打开面包机。');return;}
  if(!canShare()){note('今天已烤过面包，明天再来吧。');return;}
  if(direct){
   const art=data.drawings.find(d=>d.id===wanted);
   if(art)pick(art.id,window.BoxStrokes.paper(art.lines,'我的涂鸦'));
   else note('这张涂鸦已不可用。可以从「我的涂鸦」另选。');
   return;
  }
  note(data.drawings.length?'选一张放进草稿，替换已有配图。确认发布后全服可见。':'还没有已展示的涂鸦。去画室投稿，通过审核后就能在这里配图啦！');
  for(const [i,art] of data.drawings.entries()){
   const b=document.createElement('button'),paper=window.BoxStrokes.paper(art.lines,'涂鸦 '+(i+1));
   b.type='button';b.setAttribute('aria-label','选用涂鸦 '+(i+1));paper.setAttribute('aria-hidden','true');
   b.append(paper,'选用第 '+(i+1)+' 张');b.onclick=()=>pick(art.id,paper);$('drawGrid').append(b);
  }
 }catch(e){
  if(!live())return;
  if(e.status===401)stop('登录已失效，请重新登录。');
  else note('暂时没有取到画，请从「我的涂鸦」重试。');
 }finally{if(direct&&sketchRequest===job){sketchRequest=null;controls();}}
}
$('openDrawings').onclick=()=>openDrawings();
function clearPrint(){
 displaying=null;$('publicPaper').replaceChildren();$('wallCaption').textContent=$('wallStory').textContent='';
 $('printWall').close();
}
$('closePrint').onclick=clearPrint;
$('printWall').oncancel=e=>{e.preventDefault();clearPrint();};
async function viewPrint(p,n){
 if(!valid()||(!p.photo&&!p.drawing)||!n.el.isConnected||$('printWall').open)return;
 const job=displaying={card:n};
 const current=()=>valid()&&displaying===job&&$('printWall').open;
 const paper=$('publicPaper');
 $('closePrint').textContent=p.drawing?'收起涂鸦':'收起旅行照';
 $('wallCaption').textContent=n.who.textContent+(p.drawing?'的涂鸦':'的旅行照 · '+p.photo.date);
 $('wallStory').textContent=n.txt.textContent;
 paper.textContent=p.drawing?'正在取画…':'正在冲洗照片…';$('printWall').showModal();
 try{
  if(p.drawing){
   const result=await request('/api/mood-bread/drawing?postId='+n.id);
   if(!current())return;
   if(result.account!==owner){stop('登录账号已变化，请重新打开面包机。');return;}
   if(result.postId!==n.id)throw Error();
   const c=window.BoxStrokes.paper(result.lines,'涂鸦原图');c.className='drawing';paper.replaceChildren(c);return;
  }
  const {printPhoto}=await import('./print.js?v=video-196');
  if(!current())return;
  const result=await printPhoto({...p.photo,takenAt:Date.parse(p.photo.date+'T00:00:00+08:00')});
  if(!current())return;
  result.setAttribute('aria-label','旅行照原图');
  paper.replaceChildren(result);
 }catch(e){
  if(!current())return;
  if(e.status===401){stop('登录已失效，请重新登录。');return;}
  paper.textContent=p.drawing?'暂时看不到这张涂鸦，请刷新面包墙。':'暂时无法冲洗这张旅行照，请稍后再试。';
 }
}
function controls(){
 album?.refresh();
 $('openDrawings').disabled=!canShare()||!!sketchRequest;
 if($('drawings').open&&!viewer?.canBake)closeDrawings();
 if(review&&!canShare())cancelReview();
 $('removePhoto').disabled=busy||closed||!!pending;
 $('openTuitui').disabled=$('openRanks').disabled=$('openAlbum').disabled=$('openCamera').disabled=closed||!owner||busy||!!pending||!!sketchRequest;
 $('bake').disabled=!!sketchRequest||closed||!owner||busy||navPending||!viewer||pending?.action==='like'||(!viewer.canBake&&pending?.action!=='bake');
 $('bake').textContent=busy?'正在提交…':pending?.action==='bake'?'重试发布':viewer&&!viewer.canBake?'今天已烤':photoId||drawingId||puzzle||press?'发布预览':'烤一片';
 $('text').disabled=closed||busy||!!pending;
 $('retryAction').hidden=closed||pending?.action!=='like';$('retryAction').disabled=busy||navPending;
 $('moods').querySelectorAll('button').forEach(b=>{b.disabled=closed||busy||!!pending;});
 $('prev').disabled=closed||busy||navPending||!back.length;
 $('next').disabled=closed||busy||navPending||!wall?.nextCursor;
 $('latest').disabled=closed||busy||navPending;
 for(const [key,[id]] of Object.entries(tabs)){
  const button=$(id);button.disabled=closed||busy;
  button.setAttribute('aria-selected',String(mode===key));button.tabIndex=mode===key?0:-1;
 }
 $('feed').setAttribute('aria-labelledby',tabs[mode][0]);$('wallTitle').textContent=tabs[mode][1];
 $('draftBtn').disabled=closed||!owner||busy||!!pending||!viewer?.canBake||!!$('text').value;
 nodes.forEach(n=>{n.like.disabled=closed||busy||navPending||!!pending&&pending.postId!==n.id;});
}
function stop(reason){if(closed)return;closed=true;badges?.destroy();ranking?.close();album?.destroy();closeDrawings();changePicture(null);clearPrint();$('text').value='';epoch++;read++;controllers.forEach(c=>c.abort());controllers.clear();clearInterval(timer);nodes.clear();$('feed').replaceChildren();$('count').textContent='';status(reason||'页面已关闭');controls();}
function errorText(e){return ({MOOD_BREAD_TODAY_DONE:'今天已经烤过一片啦，明天再来。',MOOD_BREAD_TEXT:'请写下 1～40 个字的心情。',MOOD_BREAD_NOT_FOUND:'这片面包已不可见，请刷新面包墙。',MOOD_BREAD_REQUEST_REUSED:'请求内容已变化，请重新打开面包机。'})[e.code]||e.message||'连接失败，请稍后重试。';}
function nonce(){if(window.crypto?.randomUUID)return crypto.randomUUID();if(!window.crypto?.getRandomValues)throw Error('浏览器不支持安全发布，请升级浏览器。');return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');}
async function request(path,options,controller){const c=controller||new AbortController();controllers.add(c);try{return await BoxAPI.request(path,{...options,signal:c.signal,adoptProfile:false});}finally{controllers.delete(c);}}
function age(at){const ms=Math.max(0,serverTime+Date.now()-clockAt-at);return ms<60000?'刚刚':ms<3600000?Math.floor(ms/60000)+' 分钟前':ms<86400000?Math.floor(ms/3600000)+' 小时前':Math.floor(ms/86400000)+' 天前';}
function card(){
 const el=document.createElement('article'),img=document.createElement('img'),who=document.createElement('div'),txt=document.createElement('div'),meta=document.createElement('div'),time=document.createElement('span'),like=document.createElement('button');
 el.className='toast';img.className='face';img.alt='';who.className='who';txt.className='txt';meta.className='meta';like.className='like';like.type='button';const view=document.createElement('button');
 view.type='button';view.className='viewPrint';view.textContent='看旅行照';
 el.append(img,who,txt,view,meta);meta.append(time,like);return {el,img,who,txt,view,time,like};
}
function render(items){
 const feed=$('feed'),scroll=feed.scrollTop,wanted=new Set(),ordered=[];
 items.forEach(p=>{
  if(!p||typeof p!=='object')return;const id=integer(p.id,1);if(id===null)return;
  const key='public:'+id;if(wanted.has(key))return;wanted.add(key);let n=nodes.get(key);if(!n){n=card();nodes.set(key,n);}
  n.id=id;n.el.className='toast'+(p.isMine?' mine':'');const src=face(p.mood);if(n.img.getAttribute('src')!==src)n.img.src=src;
  n.who.textContent=String(p.author?.name||'小盒子')+(p.isMine?'（我）':'');n.txt.textContent=typeof p.text==='string'?p.text:'';
  n.view.hidden=!p.photo&&!p.drawing;
  n.view.classList.toggle('drawing',!!p.drawing);
  n.view.textContent=p.drawing?'看涂鸦':'看旅行照';
  n.view.setAttribute('aria-label','查看'+n.who.textContent+(p.drawing?'的涂鸦':'的旅行照'));
  n.view.onclick=p.photo||p.drawing?()=>viewPrint(p,n):null;
  if(n.view.hidden&&displaying?.card===n)clearPrint();
  const at=p.createdAt;n.time.textContent=mode==='mine'&&typeof p.dayKey==='string'?p.dayKey:integer(at)!==null?age(at):'';n.time.title=typeof p.dayKey==='string'?p.dayKey:'';
  {const count=integer(p.likeCount)||0;n.like.textContent=(p.likedByMe?'♥ ':'♡ ')+count;n.like.className='like'+(p.likedByMe?' liked':'');n.like.setAttribute('aria-label',(p.likedByMe?'取消点赞':'点赞')+'，'+count+' 人点赞');n.like.setAttribute('aria-pressed',String(!!p.likedByMe));n.like.onclick=()=>act({action:'like',postId:p.id,liked:!p.likedByMe});}
  ordered.push(n.el);
 });
 nodes.forEach((n,key)=>{if(!wanted.has(key)){if(displaying?.card===n)clearPrint();n.el.remove();nodes.delete(key);}});feed.querySelectorAll('.empty').forEach(el=>el.remove());
 ordered.forEach((el,i)=>{if(feed.children[i]!==el)feed.insertBefore(el,feed.children[i]||null);});
 if(!ordered.length){const e=document.createElement('div');e.className='empty';e.textContent=mode==='mine'?'你还没有烤过面包。发布后，在这里也能翻看。':mode==='today'?'今天还没有面包，来烤第一片吧。':'面包墙还没有内容，来烤第一片吧。';feed.append(e);}feed.scrollTop=scroll;controls();
}
function accept(data){
 if(!valid()){if(!closed)stop('登录已变化，请重新打开面包机。');return false;}if(!data?.viewer||data.viewer.account!==owner){stop('登录账号已变化，请重新打开面包机。');return false;}
 const rev=data.wall?data.wall.revision:data.revision;if(integer(rev)===null||rev<revision)return false;revision=rev;viewer=data.viewer;
 if(integer(data.serverTime)!==null){serverTime=data.serverTime;clockAt=Date.now();}controls();return true;
}
async function load(foreground){
 if(!valid())return false;if(activeRead){if(!foreground)return false;activeRead.abort();}const c=new AbortController();activeRead=c;const token=++read,pageEpoch=epoch,requested=cursor,requestedMode=mode;if(foreground){navPending=true;controls();status('正在读取全服面包墙…');}
 try{
  const data=await request('/api/mood-bread?scope='+requestedMode+(requested?'&cursor='+encodeURIComponent(requested):''),undefined,c);if(closed||pageEpoch!==epoch||token!==read)return;
  if(!data.wall||data.wall.scope!==requestedMode||!Array.isArray(data.wall.items)||!accept(data))return false;wall=data.wall;render(wall.items);$('count').textContent=(integer(wall.total)||0)+' 片';
  status((mode==='mine'?'只列出我发布的面包':mode==='today'?(wall.dayKey||''):'含往期面包')+' · 全服共享 · 每 20 秒自动更新'+(cursor?' · 正在查看较早面包':''));
  if(pending?.action==='bake'&&viewer.todayPostId){pending=null;changePicture(null);message('今天的面包已提交，不能重复发布。');controls();}return true;
 }catch(e){if(closed||pageEpoch!==epoch||token!==read)return false;if(['MOOD_BREAD_DAY_CHANGED','MOOD_BREAD_CURSOR_CHANGED'].includes(e.code)&&requested){cursor=null;back=[];epoch++;activeRead=null;return load(true);}if(e.status===401){stop('登录已失效，请重新登录。');return false;}status('面包墙暂未更新：'+errorText(e));return false;}finally{if(activeRead===c){activeRead=null;navPending=false;controls();}}
}
async function navigate(nextCursor,nextBack){
 if(closed||busy||navPending)return;const oldCursor=cursor,oldBack=back;cursor=nextCursor;back=nextBack;const navigationEpoch=++epoch;
 if(await load(true)!==true&&!closed&&epoch===navigationEpoch){cursor=oldCursor;back=oldBack;epoch++;controls();}
}
async function act(body){
 if(!valid()||busy||navPending)return;if(pending){if(pending.action!==body.action||(body.action==='like'&&pending.postId!==body.postId)){message('上次操作结果待确认，请先重试原操作。');return;}body=pending;}
 else{if(body.action==='bake'&&viewer&&!viewer.canBake)return;try{body={...body,requestId:nonce()};}catch(e){message(errorText(e));return;}pending=body;}
 const actionEpoch=epoch;busy=true;read++;if(activeRead){activeRead.abort();activeRead=null;}navPending=false;controls();
 try{
  const profile=await BoxAPI.refresh();if(closed)return;if(!profile||profile.account!==owner){stop('登录账号已变化，请重新打开面包机。');return;}
  const result=await request('/api/mood-bread/action',{method:'POST',body});if(closed||!valid()||!accept(result))return;pending=null;
  if(body.action==='bake'){changePicture(null);$('text').value='';$('loaf').classList.remove('baked');void $('loaf').offsetWidth;$('loaf').classList.add('baked');message(result.visibility==='visible'?'烤好啦！这片面包已挂到全服面包墙。':'这片面包已提交，当前不可见。');}else message('点赞已更新。');
  if(actionEpoch===epoch){if(body.action==='bake'){cursor=null;back=[];epoch++;$('feed').scrollTop=0;}await load(false);}
 }catch(e){if(closed)return;if(e.status===401){stop('登录已失效，请重新登录。');return;}if(e.status&&e.status<500){pending=null;message(errorText(e));await load(false);}else message('结果待确认，请重试原操作；重复请求不会重复发布或点赞。');}
 finally{busy=false;controls();}
}
async function select(nextMode){
 if(closed||busy||!Object.hasOwn(tabs,nextMode)||mode===nextMode)return;clearPrint();mode=nextMode;epoch++;read++;if(activeRead){activeRead.abort();activeRead=null;}navPending=false;nodes.clear();$('feed').replaceChildren();cursor=null;back=[];wall=null;$('count').textContent='';$('feed').scrollTop=0;controls();
 return load(true);
}
for(let m=1;m<=10;m++){const button=document.createElement('button'),img=document.createElement('img');button.type='button';button.setAttribute('aria-label','心情 '+m);button.dataset.mood=String(m);img.src=face(m);img.alt='';button.append(img);if(m===1)button.className='on';button.onclick=()=>{mood=m;$('moods').querySelectorAll('button').forEach(b=>{b.className=Number(b.dataset.mood)===mood?'on':'';});$('loafFace').src=face(mood);};$('moods').append(button);}
$('bake').onclick=()=>{
 if(pending?.action==='bake'){act(pending);return;}
 if(!canShare()||review||sketchRequest)return;
 const text=$('text').value.trim();
 if(!text||Array.from(text).length>40){message('请写下 1～40 个字的心情。');return;}
 if(!photoId&&!drawingId&&!puzzle&&!press){act({action:'bake',text,mood});return;}
 review={action:'bake',text,mood,...photoId?{photoId}:drawingId?{drawingId}:{}};
 $('checkTitle').textContent=drawingId?'要把这张涂鸦和心情一起发到全服吗？':photoId?'要把这张旅行照和心情一起发到全服吗？':'要把这张推推卡发到全服吗？';
 $('checkPaper').hidden=!photoId&&!drawingId;
 $('checkPaper').setAttribute('aria-label',drawingId?'发布前确认涂鸦':'发布前确认照片');
 $('checkCopy').textContent=drawingId?'使用今天的面包名额。撤回画室原作后，面包上也会收起这张图，文字保留。':photoId?'使用今天的面包名额，不再消耗相机。相册里的其他照片不会公开。':'使用今天的面包名额。只发布上面的文字和你选的表情。';
 if(photoId||drawingId)copyTo('checkPaper',$('draftPaper'));
 $('shareText').textContent=text;$('shareCheck').showModal();
};
$('keepDraft').onclick=cancelReview;
$('shareCheck').oncancel=e=>{e.preventDefault();cancelReview();};
$('shareNow').onclick=()=>{
 const body=review;
 if(!body||!$('shareCheck').open||!canShare())return;
 cancelReview();act(body);
};
$('retryAction').onclick=()=>{if(pending)act(pending);};
for(const [key,[id]] of Object.entries(tabs)){
 const button=$(id);button.setAttribute('aria-controls','feed');
 button.onclick=()=>select(key);
 button.onkeydown=e=>{
  const keys=Object.keys(tabs),i=keys.indexOf(key);
  const next=({ArrowLeft:(i+keys.length-1)%keys.length,ArrowRight:(i+1)%keys.length,Home:0,End:keys.length-1})[e.key];
  if(!Number.isInteger(next))return;
  e.preventDefault();$(tabs[keys[next]][0]).focus();select(keys[next]);
 };
}
$('text').oninput=controls;
// The originating game never supplies text, artwork, player names or a score.
async function fillCard(){
 if(!canShare()||$('text').value||review)return;
 try{
  const {account,scene,server,book}=await request('/api/puzzle');
  if(!canShare()||$('text').value||review)return;
  if(account!==owner||scene!=='gamehall'||server!==BoxAPI.getProfile()?.server||
     typeof book?.card!=='string'||!book.card||Array.from(book.card).length>40){
   message('还没有可用的推推卡。');return;
  }
  $('text').value=book.card;controls();
  message('推推卡是可编辑的草稿，确认发布后全服可见。');
 }catch(e){if(canShare()&&!$('text').value)message('暂时没读到推推卡，可以重新带入。');}
}
$('draftBtn').onclick=()=>{
 if(!valid()||$('draftBtn').disabled||$('text').value)return;
 if(puzzle)return fillCard();
 let value='';
 try{value=window.parent.BoxGame?.breadDraft?.(window,owner);}catch{}
 if(typeof value!=='string'||!value){message('聊天框里还没有草稿。也可以直接写下心情。');return;}
 $('text').value=value;controls();$('text').focus();
 message('已复制草稿，还没有发布。确认发布后全服可见。');
};
$('latest').onclick=()=>navigate(null,[]);$('next').onclick=()=>{if(wall?.nextCursor)navigate(wall.nextCursor,back.concat([cursor||wall.cursor]));};$('prev').onclick=()=>{if(back.length)navigate(back[back.length-1],back.slice(0,-1));};
function closeApp(){stop();if(window.parent!==window)window.parent.postMessage({type:'box-world-close-game'},location.origin);}
$('closeBtn').onclick=closeApp;window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('tuitui').open&&!$('gameRanks').open&&!$('studio').open&&!$('printWall').open&&!$('drawings').open&&!$('shareCheck').open)closeApp();});window.addEventListener('pagehide',()=>stop());
function identity(account){if(!account||owner&&account!==owner||observedAccount&&account!==observedAccount){stop('账号已变化，请重新打开面包机。');return;}observedAccount=account;}
window.addEventListener('box:profile',e=>identity(e.detail?.account));
window.addEventListener('storage',e=>{if(e.key===null){stop('登录已变化，请重新打开面包机。');return;}if(e.key==='box-world-profile'){try{identity(JSON.parse(e.newValue)?.account);}catch(_){stop('登录已变化，请重新打开面包机。');}}});
document.addEventListener('visibilitychange',()=>{if(!closed&&!busy&&!document.hidden)load(false);});
const timer=setInterval(()=>{if(!closed&&!busy&&!document.hidden)load(false);},20000);
async function openPhoto(mode){
 if(!valid()||busy||pending||window.parent===window)return;
 try{
  const {createAlbum}=await import('./album.js?v=video-196');
  if(!valid()||busy||pending||$('gameRanks').open)return;
  album??=createAlbum({owner,valid,request,nonce,closeApp,stop,canShare,attach});
  if(pressCamera){
   $('backBread').textContent='回通讯手册';
   $('backBread').onclick=()=>{if(!$('backBread').disabled)closeApp();};
  }
  album.show(mode);
 }catch{message('相册暂时打不开，请稍后重试。');}
}
$('openCamera').onclick=()=>openPhoto('shoot');
$('openAlbum').onclick=()=>openPhoto('album');
function openTuitui(recruit=false){
 if(!valid()||busy||pending||window.parent===window||$('tuitui').open)return;
 if(!window.BoxTuitui||!$('tuitui').showModal){message('暂时无法打开推推勋章，请稍后重试。');return;}
 badges??=window.BoxTuitui.book({dialog:$('tuitui'),request,valid,nonce,profile:()=>BoxAPI.getProfile(),
   minigames(target){
     const host=window.parent,p=host.BoxAPI?.getProfile?.(),room=host.BoxOnline?.room;
     if(!valid()||busy||pending||sketchRequest||navPending||host===window||!host.BoxOnline?.ready||
        !target||p?.account!==owner||target.account!==owner||p.scene!==target.scene||p.server!==target.server||
        host.BoxScenes?.current!==p.scene||room?.scene!==p.scene||room.server!==p.server)return false;
     host.postMessage({type:'box-world:journey-go',rule:'mini-rank',destination:'league',target},location.origin);
     return true;
   }
 });
 badges.open(recruit);
}
$('openTuitui').onclick=()=>openTuitui();
$('openRanks').onclick=()=>{
 if(!valid()||busy||pending||window.parent===window||$('gameRanks').open)return;
 if(!window.BoxScoreboard||!$('gameRanks').showModal){message('排行榜暂时打不开，请稍后重试。');return;}
 ranking=window.BoxScoreboard.show($('gameRanks'));
 const rules=$('gameRanks').querySelector?.('.league-rule');
 if(rules)rules.textContent='此处只查排名。想挑战六项、领勋章，请从「推推勋章」进入「推推小游戏」。';
};
$('albumNav').hidden=window.parent===window;
message('所有面包全服可见，往期内容也在墙上；每天可以新烤一片。');controls();
BoxAPI.requireSession().then(p=>{if(closed)return;if(!p?.account)throw Error('请先登录');owner=p.account;controls();if(pressCamera||location.hash==='#camera')openPhoto('shoot');
 return load(true).then(ok=>{
  if(ok&&valid()&&location.hash==='#junior')return openTuitui('junior');
  if(ok&&valid()&&location.hash==='#recruit')return openTuitui(true);
  if(ok&&valid()&&/^#drawing-[a-f0-9-]{36}$/.test(location.hash)&&window.parent!==window){
   if(viewer?.canBake)return openDrawings(location.hash.slice(9));
   message('今天已烤过面包啦，明天再来分享涂鸦。');
  }
  if(press&&ok&&valid()&&BoxAPI.getProfile().pressTrail===10){
   if(!viewer?.canBake){message('今天已经烤过面包，采访照仍在手册里。');return;}
   if(canShare()&&!$('text').value&&!review){
    $('text').value='土鱼沟告急！四站采访已完成。@盒子世界 @辅导员点点';
    controls();message('这是可编辑的草稿。照片需自己选，确认后才会公开。');
   }
  }
  if(puzzle&&ok&&valid()){
   if(viewer?.canBake)return fillCard();
   message('今天已经烤过面包啦，明天再来发推推卡。');
  }
 });}).catch(e=>{if(!closed)stop(errorText(e));});
})();
