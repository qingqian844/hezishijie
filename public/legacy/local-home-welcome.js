/* The recording's parrot welcome view. Time and visitor counts are server
   records; no client event grants happiness, currency, or mission credit. */
(function(root){
 'use strict';
 let layer=null,version=0,checkedAccount='',pending=false,acknowledging=false,returnFocus=null;
 const make=(tag,cls,text)=>{const el=document.createElement(tag);el.className=cls;if(text!==undefined)el.textContent=String(text);return el;};
 function atOwnHome(){const scene=root.BoxScenes?.current||root.BoxGame?.currentScene;const account=root.BoxAPI?.getProfile?.()?.account;return !!account&&['home','homeEarly'].includes(scene)&&(!root.BoxSocial?.owner||root.BoxSocial.owner.account===account);}
 function close(){version++;layer?.remove();layer=null;acknowledging=false;if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});returnFocus=null;}
 async function acknowledge(){
  if(acknowledging||!layer)return;acknowledging=true;const current=version;
  layer.querySelectorAll('button').forEach(el=>el.disabled=true);
  try{await root.BoxAPI.request('/api/home/welcome/acknowledge',{method:'POST',body:{},adoptProfile:false});if(current===version)close();}
  catch(error){if(current===version&&layer){acknowledging=false;layer.querySelectorAll('button').forEach(el=>el.disabled=false);layer.querySelector('.home-welcome-status').textContent=error.message||'暂时无法确认，请重试。';}}
 }
 function render(welcome){
  root.BoxGame?.stop?.();returnFocus=document.activeElement;layer=make('div','home-welcome-layer');layer.id='homeWelcomeLayer';
  const panel=make('section','home-welcome-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','欢迎回家');panel.tabIndex=-1;
  panel.append(make('h2','home-welcome-title','欢迎回家！'));
  const away=make('p','home-welcome-away');
  if(welcome.firstVisit)away.textContent='离开时间暂未记录';
  else{const minutes=Math.floor(welcome.awayMs/60000),parts=[Math.floor(minutes/1440),Math.floor(minutes/60)%24,minutes%60];away.append(make('span','','你已离开 '));parts.forEach((n,i)=>{away.append(make('strong','home-welcome-digit',String(n).padStart(2,'0')),make('span','',[' 天 ',' 小时 ',' 分钟'][i]));});}
  const visitors=make('p','home-welcome-visitors');visitors.append(make('span','','有 '),make('strong','home-welcome-digit',String(welcome.visitors).padStart(4,'0')),make('span','',' 位朋友来拜访过你'));
  panel.append(away,visitors,make('p','home-welcome-message','今天你想做些什么呢？打扫小家，照顾院子，带着精灵出去散步。快快行动吧！'));
  const ok=make('button','home-welcome-ok','知道了');ok.type='button';ok.onclick=acknowledge;
  const exit=make('button','home-welcome-close','');exit.type='button';exit.setAttribute('aria-label','关闭欢迎回家');exit.onclick=acknowledge;
  panel.append(ok,exit,make('p','home-welcome-status',''));layer.append(panel);
  layer.onpointerdown=e=>e.stopPropagation();layer.onclick=e=>e.stopPropagation();layer.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();acknowledge();}if(e.key==='Tab'){e.preventDefault();(document.activeElement===ok?exit:ok).focus();}};
  (document.querySelector('#mapContainer')||document.body).append(layer);ok.focus({preventScroll:true});
 }
 async function inspect(){
  if(!atOwnHome()||pending||layer)return;
  const account=String(root.BoxAPI.getProfile().account);if(checkedAccount===account)return;
  const current=++version;pending=true;
  try{const data=await root.BoxAPI.request('/api/home/welcome',{adoptProfile:false});if(current!==version||!atOwnHome()||String(root.BoxAPI.getProfile()?.account)!==account)return;
   const w=data.welcome;if(!w||!Number.isSafeInteger(w.awayMs)||w.awayMs<0||!Number.isSafeInteger(w.visitors)||w.visitors<0||typeof w.acknowledged!=='boolean')throw Error('回家资料尚未完整载入');
   checkedAccount=account;if(!w.acknowledged)render(w);
  }catch{ /* A welcome read cannot prevent the house or other game features. */ }
  finally{pending=false;}
 }
 root.addEventListener('box:scenechanged',()=>{if(!atOwnHome())close();else inspect();});
 root.addEventListener('pagehide',()=>{checkedAccount='';close();});
 root.BoxHomeWelcome={inspect,close,get pending(){return pending;},get visible(){return !!layer;}};
})(window);
