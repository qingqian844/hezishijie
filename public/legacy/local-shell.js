(() => {
'use strict';
if(window.BoxMobile?.promoteNestedShell())return;
const frame=document.querySelector('iframe');
const wrapper=document.querySelector('#gameWrapper');
const query=new URLSearchParams(location.search);
let navigationVersion=0,currentView='',countsPage=null,pendingFrame=false;
function paintCount(value){const count=document.querySelector('#online_box b');if(count)count.textContent=value===null?'—':String(value);}
function validCounts(value){
  if(!value||typeof value.pageToken!=='string'||!value.pageToken||!Number.isSafeInteger(value.sequence)||value.sequence<0)return false;
  if(value.connected===false)return value.total===null&&value.online===null;
  return value.connected===true&&Number.isSafeInteger(value.server)&&value.server>=1&&value.server<=120&&
    Number.isSafeInteger(value.total)&&value.total>=0&&Number.isSafeInteger(value.online)&&value.online>=0&&value.online<=value.total;
}
function currentCounts(){
  if(currentView!=='game'||countsPage===null)return null;
  try{
    const child=frame.contentWindow;
    if(child?.location.origin!==location.origin||!/(?:^|\/)game\.html$/.test(child.location.pathname))return null;
    const value=child.BoxOnline?.counts;return validCounts(value)&&value.pageToken===countsPage?value:null;
  }catch(_){return null;}
}
function viewChanged(view){
  navigationVersion++;currentView=view;countsPage=null;pendingFrame=true;
  document.querySelector('#online_box').hidden=view!=='game';
  document.querySelector('#logout').hidden=view==='login';
  paintCount(null);
}
const mobile=window.BoxMobile?.mount({frame,wrapper,force:/(?:^|\/)mobile\.html$/.test(location.pathname),onNavigate:viewChanged})||null;
const view=query.has('login')?'login':query.has('select')?'server':['login','server','game'].includes(query.get('view'))?query.get('view'):/(?:^|\/)mobile\.html$/.test(location.pathname)?'login':'game';
viewChanged(view);
const initialVersion=navigationVersion;
function enterInitial(){
  if(navigationVersion!==initialVersion)return;
  const address=new URL(view+'.html',location.href);address.search=location.search;address.hash=location.hash;
  for(const key of ['view','select','login'])address.searchParams.delete(key);
  if(!mobile||!window.BoxMobile.navigate(address.href))frame.src=address.href;
}
if(mobile&&view==='login')enterInitial();
else BoxAPI.requireSession().then(enterInitial).catch(e=>{if(e.status!==401){document.querySelector('#online_box').textContent=e.message;}});
frame.addEventListener('load',()=>{
  countsPage=null;paintCount(null);
  try{
    const child=frame.contentWindow,match=child?.location.origin===location.origin&&/(?:^|\/)(login|server|game)\.html$/.exec(child.location.pathname);
    if(!match||pendingFrame&&new URL(frame.src,location.href).href!==child.location.href)return;
    pendingFrame=false;currentView=match[1];
    document.querySelector('#online_box').hidden=currentView!=='game';document.querySelector('#logout').hidden=currentView==='login';
    const value=child.BoxOnline?.counts;if(currentView==='game'&&validCounts(value))countsPage=value.pageToken;
    paintCount(countsPage!==null&&value.connected?value.total:null);
  }catch(_){}
});
window.addEventListener('message',e=>{
  if(e.origin!==location.origin||e.source!==frame.contentWindow||e.data?.type!=='box-world:online-count')return;
  const value=currentCounts(),message=e.data;
  // WindowProxy survives iframe navigation. Match the current document and its
  // latest update as well, so queued old-page or pre-disconnect counts cannot win.
  if(!value||!validCounts(message)||message.pageToken!==value.pageToken||message.sequence!==value.sequence||message.connected!==value.connected||message.server!==value.server||message.total!==value.total||message.online!==value.online)return;
  paintCount(value.connected?value.total:null);
});
document.querySelector('#logout').onclick=async()=>{try{await BoxAPI.request('/api/logout',{method:'POST',body:{}});if(!window.BoxMobile?.navigate('login.html'))location.href='login.html';}catch(e){alert(e.message);}};
function zoom(scale){if(mobile){mobile.fit();return;}wrapper.style.width=1024*scale+'px';wrapper.style.height=630*scale+'px';frame.style.transform='scale('+scale+')';}
document.querySelector('#zoomIn').onclick=()=>zoom(1.2);
document.querySelector('#zoomOut').onclick=()=>zoom(1);
const fullscreen=async()=>{if(mobile){await mobile.fullscreen();return;}try{if(document.fullscreenElement)await document.exitFullscreen();else await wrapper.requestFullscreen();}catch(_){}};
document.querySelector('#fullscreen').onclick=fullscreen;
if(mobile)document.querySelector('#fullscreen').textContent='横屏全屏';
function fitFullscreen(){if(mobile){mobile.fit();return;}if(document.fullscreenElement){const scale=Math.min(innerWidth/1024,innerHeight/630);frame.style.transform=`translate(-50%,-50%) scale(${scale})`;}else zoom(1);}
document.addEventListener('fullscreenchange',fitFullscreen);window.addEventListener('resize',()=>{if(document.fullscreenElement)fitFullscreen();});
document.addEventListener('keydown',e=>{if(e.key==='F11'){e.preventDefault();fullscreen();}});
const close=document.querySelector('#disclaimer .close');
if(close){close.onclick=()=>{const notice=close.closest('.box-mobile-notice');if(notice)notice.remove();else document.querySelector('#disclaimer')?.remove();mobile?.schedule();};close.onkeydown=e=>{if(e.key==='Enter')e.target.click();};}
})();
