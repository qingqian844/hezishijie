(function(root){
  'use strict';
  const doc=root.document,online=()=>root.BoxOnline,me=()=>root.BoxAPI?.getProfile?.();
  const wears=()=>['share','10104'].includes(String(me()?.outfit?.hat||''));
  const festive=()=>me()?.outfit?.hat==='10357';
  const terms='两人都能收到小彩虹、毛绒球和金丝球，各 1 份。';
  let state=null,timer,toast,toastTimer;
  function make(tag,css,copy){
    const el=doc.createElement(tag);el.className=css;
    if(copy)el.textContent=copy;return el;
  }
  function reset(focus=false){
    const old=state;state=null;
    clearTimeout(timer);clearTimeout(toastTimer);
    toast?.remove();old?.box.remove();
    if(focus&&doc.body.contains(old?.hit))old.hit.focus({preventScroll:true});
  }
  function notice(text,holiday=false){
    clearTimeout(toastTimer);toast?.remove();
    toast=make('p',holiday?'live-gift-msg winter-reply':'live-gift-msg',text);toast.setAttribute('role','status');
    doc.body.append(toast);toastTimer=setTimeout(()=>toast?.remove(),4200);
  }
  function present(v){
    return state===v&&v.account===me()?.account&&online()?.ready&&v.epoch===online().sceneEpoch&&
      v.scene===root.BoxScenes?.current&&v.server===me()?.server;
  }
  function send(body){
    if(online()?.liveGift?.(body))return true;
    reset();notice('场景连接已断开，请重新选择伙伴。');return false;
  }
  function close(v){
    if(!present(v))return;
    if(v.id&&!v.sent)send({op:v.guest?'decline':'cancel',id:v.id});
    reset(true);
  }
  function panel(title,copy,hit,guest=false,holiday=false){
    reset();
    const box=make('section','live-gift'+(guest?' incoming':'')+(holiday?' festive':''));
    const note=make('p','live-gift-detail'),bar=make('div','live-gift-bar');
    const v=state={box,bar,note,hit,guest,holiday,epoch:online().sceneEpoch,scene:root.BoxScenes?.current,
      account:me()?.account,server:me()?.server};
    box.setAttribute('role','dialog');box.setAttribute('aria-label',title);
    box.append(make('h2','',title),make('p','live-gift-text',copy),note,bar);
    for(const event of ['click','mousedown','pointerdown'])box.addEventListener(event,e=>e.stopPropagation());
    box.addEventListener('keydown',e=>{
      e.stopPropagation();if(e.key==='Escape'&&!v.sent){e.preventDefault();close(v);}
    });
    doc.body.append(box);return v;
  }
  function button(v,text,fn,primary=false){
    const el=make('button',primary?'gift-primary':'',text);el.type='button';
    el.addEventListener('click',e=>{e.stopPropagation();if(!v.sent&&present(v))fn();});
    v.bar.append(el);return el;
  }
  function wait(v){
    v.sent=true;v.bar.replaceChildren();v.note.textContent='等候服务器确认…';clearTimeout(timer);
    timer=setTimeout(()=>{
      if(!present(v))return;
      const accepted=!!v.id;reset();
      notice(accepted?(v.holiday?'请回中央车站的圣诞树下核对材料。':'尚未收到结果，请在小院核对幸福种子。'):'未收到邀请回执，请稍后再试。');
    },7500);
  }
  function ask(peer){
    if(!peer.current())return;
    if(state?.id||state?.sent)return notice('请先完成当前邀请。');
    if(peer.skill==='圣诞快乐'){
      if(!festive())return notice('请先戴好欢乐圣诞帽。');
      const v=panel('圣诞快乐','邀请 '+peer.name+' 一起过圣诞吗？',peer.hit,false,true);
      v.note.textContent='12 月 20 日至次年 1 月 9 日。对方同意后，'+terms+'本地重温每天最多 3 次。';
      const start=button(v,'发出邀请',()=>{
        if(!peer.current()||!festive()){reset();return notice('装扮或场景变了，请重新邀请。');}
        if(send({op:'christmas',target:peer.target}))wait(v);
      },true);
      button(v,'算了',()=>close(v));start.focus({preventScroll:true});
      return;
    }
    const ready=wears();
    const v=panel('交换礼物盒',ready?'向 '+peer.name+' 递出礼物盒？':'先穿好分享使者套装吧！',peer.hit);
    v.note.textContent=ready?'对方同意后各得 1 颗幸福种子。每对每天一次，每人每天至多 10 颗。':'回到自己的小院，打开蓝色礼盒领取并穿上套装。';
    const start=button(v,ready?'递出礼物盒':'回家领套装',()=>{
      if(!ready){reset();root.BoxSocial?.goHome?.();return;}
      if(!peer.current()||!wears()){reset();return notice('装备或场景变了，请重新选择伙伴。');}
      if(send({op:'invite',target:peer.target}))wait(v);
    },true);
    button(v,'算了',()=>close(v));start.focus({preventScroll:true});
  }
  function receive(packet,arrived=Date.now()){
    const {id,phase,message}=packet;
    if(!online()?.ready||packet.account!==me()?.account||packet.scene!==root.BoxScenes?.current||packet.server!==me()?.server)return;
    if(phase==='error'){
      if(state?.sent&&!state.id)reset();
      return notice(message||'交换未完成。');
    }
    if(typeof id!=='string'||!/^[0-9a-f-]{36}$/.test(id))return;
    if(phase==='end'||phase==='done'){
      if(state?.id!==id)return;
      const holiday=state.holiday;reset(true);notice(message,holiday);
      if(phase==='done'){
        if(holiday)root.dispatchEvent(new CustomEvent('box:stockings'));
        else root.BoxYard?.refreshGifts?.();
      }
      return;
    }
    if(phase!=='invite'||!['guest','host'].includes(packet.role)||typeof packet.name!=='string'||
      !Number.isSafeInteger(packet.expiresAt)||!Number.isSafeInteger(packet.serverTime)||state?.id===id)return;
    const guest=packet.role==='guest',deadline=arrived+Math.min(20000,packet.expiresAt-packet.serverTime);
    const holiday=packet.holiday===true,ready=()=>holiday?guest||festive():wears();
    if(!ready()||deadline<=Date.now()||state?.id||(!guest&&(!state?.sent||holiday!==state.holiday))){
      if(!state?.id&&state?.sent)reset();
      send({op:'cancel',id});return;
    }
    const text=guest?packet.name+(holiday?' 邀请你一起过圣诞。':' 想和你交换礼物盒。'):'等候 '+packet.name+' 的答复…';
    const v=panel(holiday?'圣诞快乐':'交换礼物盒',text,guest?null:state?.hit,guest,holiday);
    v.id=id;
    if(guest)button(v,holiday?'一起过圣诞':'同意交换',()=>{
      if(Date.now()>=deadline||!ready())return close(v);
      if(send({op:'accept',id}))wait(v);
    },true);
    const back=button(v,guest?'这次不了':'取消邀请',()=>close(v));
    // No focus grab when a player is typing or interacting with a different panel.
    if(!guest)back.focus({preventScroll:true});
    function tick(){
      if(!present(v)||v.sent)return;
      const seconds=Math.ceil((deadline-Date.now())/1000);
      if(seconds<=0){reset(true);return notice('20 秒内未能确认，邀请已过期。');}
      v.note.textContent='还剩 '+seconds+' 秒 · '+(holiday?terms+'本地每天限 3 次。':'交换后各得 1 颗幸福种子。');
      timer=setTimeout(tick,350);
    }
    tick();
  }
  root.addEventListener('box:scenechanged',()=>{if(state&&!present(state))reset();});
  root.addEventListener('box:logout',()=>reset());root.addEventListener('pagehide',()=>reset());
  root.BoxLiveGifts=Object.freeze({ask,receive,reset});
})(globalThis);
