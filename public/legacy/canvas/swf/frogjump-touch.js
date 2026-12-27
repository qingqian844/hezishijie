// Only the wetland game uses Space to jump. Leave pointer input on the original
// stage alone so Start, the instructions and Replay stay directly tappable.
(function(root){
  'use strict';
  if(new URLSearchParams(root.location.search).get('game')!=='frogjump')return;
  if(!(root.navigator.maxTouchPoints>0||root.matchMedia?.('(any-pointer: coarse)').matches))return;
  const player=document.querySelector('#stage ruffle-player');
  if(!player)return;
  const pad=document.createElement('button');
  pad.type='button';pad.id='jumpPad';pad.textContent='跳';
  pad.setAttribute('aria-label','起跳（空格键）');
  let held=null;
  function send(target,type){
    target.dispatchEvent(new KeyboardEvent(type,{code:'Space',key:' ',keyCode:32,which:32,
      bubbles:true,composed:true,cancelable:true}));
  }
  function release(event){
    if(!held||event?.pointerId!=null&&event.pointerId!==held.id)return;
    const press=held;held=null;
    root.clearTimeout(press.timer);
    pad.classList.remove('pressed');
    send(press.target,'keyup');
  }
  function jump(id){
    if(held||document.hidden||!player.isConnected)return;
    const target=player.shadowRoot?.activeElement||player;
    held={id,target,timer:root.setTimeout(release,180)};
    pad.classList.add('pressed');
    send(target,'keydown');
  }
  pad.addEventListener('pointerdown',event=>{
    if(event.button!==0||!event.isPrimary)return;
    event.preventDefault();
    if(held)return;
    pad.setPointerCapture?.(event.pointerId);
    jump(event.pointerId);
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])pad.addEventListener(name,release);
  pad.addEventListener('click',event=>{if(event.detail===0)jump(null);});
  root.addEventListener('blur',release);
  root.addEventListener('pagehide',release);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)release();});
  document.body.append(pad);
})(window);
