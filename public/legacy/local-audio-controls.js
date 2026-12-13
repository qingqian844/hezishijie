/* Draft: background-music level only; BoxAudio remains the sole media owner. */
(function(){
  'use strict';
  const host=document.getElementById('soundControl'),audio=window.BoxAudio;
  if(!host||!audio||typeof audio.setVolume!=='function'||host.querySelector('.box-volume-toggle'))return;
  const button=document.createElement('button'),panel=document.createElement('section'),heading=document.createElement('label'),range=document.createElement('input'),percent=document.createElement('output'),hint=document.createElement('p'),close=document.createElement('button');
  button.type='button';button.className='box-volume-toggle';button.textContent='音量';button.title='背景音乐音量';button.setAttribute('aria-label','背景音乐音量');button.setAttribute('aria-expanded','false');button.setAttribute('aria-controls','boxBgmVolumePanel');
  panel.id='boxBgmVolumePanel';panel.className='box-volume-panel';panel.hidden=true;panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','false');panel.setAttribute('aria-labelledby','boxBgmVolumeLabel');
  heading.id='boxBgmVolumeLabel';heading.htmlFor='boxBgmVolume';heading.textContent='背景音乐';
  range.id='boxBgmVolume';range.className='box-volume-range';range.type='range';range.min='0';range.max='100';range.step='1';
  percent.className='box-volume-percent';percent.setAttribute('for',range.id);percent.setAttribute('aria-hidden','true');
  hint.className='box-volume-hint';hint.id='boxBgmVolumeHint';range.setAttribute('aria-describedby',hint.id);
  close.type='button';close.className='box-volume-close';close.textContent='×';close.setAttribute('aria-label','关闭背景音乐音量');
  panel.append(heading,percent,close,range,hint);host.append(button,panel);
  let disposed=false,eventWindow=window;
  // Listen to the actual existing owner. A same-origin bridge must not create
  // another player or timer merely to refresh this small control.
  try{for(let current=window;;current=current.parent){if(current.BoxAudio?._isOwner){eventWindow=current;break;}if(current===current.parent)break;}}catch(_){}
  function text(node,value){if(node.textContent!==value)node.textContent=value;}
  function render(){
    if(disposed)return;const state=audio.state||{},value=Number.isFinite(audio.volume)?audio.volume:state.volume;
    const level=Math.round(Math.max(0,Math.min(1,Number.isFinite(value)?value:1))*100);
    if(range.value!==String(level))range.value=String(level);range.setAttribute('aria-valuetext',level+'%');text(percent,level+'%');
    text(hint,state.muted?'声音已关闭，调节音量不会自动打开声音。':'仅调整背景音乐，音效仍由原声音开关控制。');
  }
  function hide(restoreFocus){if(panel.hidden)return;panel.hidden=true;button.setAttribute('aria-expanded','false');if(restoreFocus)button.focus({preventScroll:true});}
  function toggle(){if(panel.hidden){render();panel.hidden=false;button.setAttribute('aria-expanded','true');range.focus({preventScroll:true});}else hide(true);}
  function input(){audio.setVolume(Number(range.value)/100);render();}
  function outside(event){if(!host.contains(event.target))hide(false);}
  function key(event){if(!panel.hidden&&event.key==='Escape'&&!event.isComposing){event.preventDefault();event.stopPropagation();hide(true);}}
  function localPointer(event){event.stopPropagation();}
  function localKey(event){event.stopPropagation();}
  function ownerChanged(){render();if(audio.state?.game)hide(false);}
  function blurred(){hide(false);}
  function sceneChanged(){hide(false);}
  function closed(){destroy();}
  function destroy(){
    if(disposed)return;disposed=true;button.removeEventListener('click',toggle);close.removeEventListener('click',closePanel);range.removeEventListener('input',input);
    host.removeEventListener('pointerdown',localPointer);host.removeEventListener('click',localPointer);host.removeEventListener('keydown',localKey);
    document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',key,true);
    eventWindow.removeEventListener('box-audio-state',ownerChanged);window.removeEventListener('focus',render);window.removeEventListener('blur',blurred);window.removeEventListener('box:scenechanged',sceneChanged);window.removeEventListener('box:logout',sceneChanged);window.removeEventListener('pagehide',closed);button.remove();panel.remove();
  }
  function closePanel(){hide(true);}
  button.addEventListener('click',toggle);close.addEventListener('click',closePanel);range.addEventListener('input',input);
  host.addEventListener('pointerdown',localPointer);host.addEventListener('click',localPointer);host.addEventListener('keydown',localKey);
  document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',key,true);
  eventWindow.addEventListener('box-audio-state',ownerChanged);window.addEventListener('focus',render);window.addEventListener('blur',blurred);window.addEventListener('box:scenechanged',sceneChanged);window.addEventListener('box:logout',sceneChanged);window.addEventListener('pagehide',closed,{once:true});render();
})();
