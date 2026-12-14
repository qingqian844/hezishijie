/* The recording's parrot welcome view. Time and visitor counts are server
   records; no client event grants happiness, currency, or mission credit. */
(function(root){
 'use strict';
 let layer=null,version=0,checkedAccount='',pending='',acknowledging=false,returnFocus=null;
 const make=(tag,cls,text)=>{const el=document.createElement(tag);el.className=cls;if(text!==undefined)el.textContent=String(text);return el;};
 function atOwnHome(){
  const scene=root.BoxScenes?.current||root.BoxGame?.currentScene;
  const profile=root.BoxAPI?.getProfile?.();
  if(!profile?.account||!['home','homeEarly'].includes(scene))return false;
  const owner=root.BoxSocial?.ownerForScene?.(scene)||root.BoxSocial?.owner?.account||profile.visitOwner||profile.account;
  return String(owner)===String(profile.account);
 }
 function digits(value,count){
  const number=make('strong','home-welcome-digit');
  for(const digit of String(value).padStart(count,'0'))number.append(make('i','',digit));
  return number;
 }
 function matches(account){return atOwnHome()&&String(root.BoxAPI.getProfile().account)===account;}
 function close(){version++;pending='';layer?.remove();layer=null;acknowledging=false;if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});returnFocus=null;}
 async function acknowledge(){
  if(acknowledging||!layer)return;
  if(!matches(checkedAccount)){close();return;}
  acknowledging=true;const current=version;
  layer.querySelectorAll('button').forEach(el=>el.disabled=true);
  try{await root.BoxAPI.request('/api/home/welcome/acknowledge',{method:'POST',body:{},adoptProfile:false});if(current===version)close();}
  catch(error){if(current===version&&layer){acknowledging=false;layer.querySelectorAll('button').forEach(el=>el.disabled=false);layer.querySelector('.home-welcome-status').textContent=error.message||'暂时无法确认，请重试。';}}
 }
 function render(welcome){
  root.BoxGame?.stop?.();returnFocus=document.activeElement;layer=make('div','home-welcome-layer');layer.id='homeWelcomeLayer';
  const panel=make('section','home-welcome-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','欢迎回家');panel.tabIndex=-1;
  panel.append(make('h2','home-welcome-title','欢迎回家！'));
  const away=make('p','home-welcome-away');
  if(welcome.firstVisit)away.textContent='第一次回到小家';
  else{
   const minutes=Math.floor(welcome.awayMs/60000);
   const parts=[Math.floor(minutes/1440),Math.floor(minutes/60)%24,minutes%60];
   away.append(make('span','','你已离开'));
   parts.forEach((n,i)=>away.append(digits(n,2),make('span','',['天','小时','分钟'][i])));
   if(parts[0]>99)away.classList.add('home-welcome-long');
  }
  const visitors=make('p','home-welcome-visitors');
  visitors.append(make('span','','有'),digits(welcome.visitors,4),make('span','','位朋友来拜访过你'));
  const nickname=root.BoxAPI.getProfile()?.name;
  const greeting=make('p','home-welcome-message');
  greeting.append(make('span','home-welcome-nick',typeof nickname==='string'&&nickname.trim()?nickname:'小盒子'),
    make('span','','，用你的爱心、勤劳和快乐，跟盒子世界的朋友们开始每天的新生活吧！'));
  panel.append(away,visitors,greeting);
  const ok=make('button','home-welcome-ok','知道了');ok.type='button';ok.onclick=acknowledge;
  const exit=make('button','home-welcome-close','');exit.type='button';exit.setAttribute('aria-label','关闭欢迎回家');exit.onclick=acknowledge;
  const status=make('p','home-welcome-status','');status.setAttribute('role','status');
  panel.append(ok,exit,status);layer.append(panel);
  layer.onpointerdown=e=>e.stopPropagation();layer.onclick=e=>e.stopPropagation();layer.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();acknowledge();}if(e.key==='Tab'){e.preventDefault();(document.activeElement===ok?exit:ok).focus();}};
  (document.querySelector('#mapContainer')||document.body).append(layer);ok.focus({preventScroll:true});
 }
 async function inspect(){
  if(!atOwnHome()){if(pending||layer)close();return;}
  const account=String(root.BoxAPI.getProfile().account);
  if((pending&&pending!==account)||(layer&&checkedAccount!==account))close();
  if(checkedAccount===account||pending||layer)return;
  const current=++version;pending=account;
  try{
   const data=await root.BoxAPI.request('/api/home/welcome',{adoptProfile:false});
   if(current!==version||!matches(account))return;
   const w=data.welcome;if(!w||!Number.isSafeInteger(w.awayMs)||w.awayMs<0||!Number.isSafeInteger(w.visitors)||w.visitors<0||typeof w.acknowledged!=='boolean')throw Error('回家资料尚未完整载入');
   checkedAccount=account;if(!w.acknowledged)render(w);
  }catch{ /* A welcome read cannot prevent the house or other game features. */ }
  finally{if(current===version)pending='';}
 }
 function reset(){checkedAccount='';close();}
 root.addEventListener('box:scenechanged',inspect);
 root.addEventListener('box:profile',()=>{
  const actor=pending||checkedAccount;
  if(actor&&String(root.BoxAPI?.getProfile?.()?.account)!==actor)reset();
 });
 root.addEventListener('pagehide',reset);
 root.addEventListener('box:logout',reset);
 root.BoxHomeWelcome={inspect,close,get pending(){return !!pending;},get visible(){return !!layer;}};
})(window);
