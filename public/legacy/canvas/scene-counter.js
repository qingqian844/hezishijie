/* Shared shell for small, server-confirmed scene panels. The iframe never
   changes accounts, follows the player to another scene, or adopts an
   unconfirmed profile. Render callbacks get a fresh view for every reply. */
(function(root){
  'use strict';
  root.BoxCounter=function({path,draw,verify,changes,receiptCheck,onLoad,onReject,keepWhileSending=false,watch=p=>p.inventory?.items}){
    const host=root.parent,start=host!==root&&host.BoxAPI?.getProfile?.();
    const anchor=start&&{account:start.account,server:start.server,scene:start.scene};
    const $=id=>document.getElementById(id),list=$('list'),nav=$('nav'),hint=$('hint');
    const controller=new AbortController();
    let closed=false,pending=false,confirming=false,source=null,queued=false,awaitingReceipt=false;
    const same=p=>!!anchor&&p?.account===anchor.account&&p?.server===anchor.server&&p?.scene===anchor.scene;
    const relevant=()=>!closed&&same(host.BoxAPI?.getProfile?.())&&host.BoxScenes?.current===anchor.scene;
    function el(tag,text,cls){
      const node=document.createElement(tag);if(cls)node.className=cls;
      if(text!=null)node.textContent=text;return node;
    }
    function button(box,label,fn,cls,disabled=false){
      const b=el('button',label,cls);
      b.type='button';b.disabled=disabled;
      b.onclick=()=>{if(!pending&&!closed&&!b.disabled&&b.isConnected&&relevant())fn();};
      box.append(b);return b;
    }
    function note(value,error=false){hint.textContent=value;hint.className=error?'error':'';}
    function close(){
      if(closed)return;
      closed=true;controller.abort();
      root.removeEventListener('keydown',keys);
      host.removeEventListener('box:profile',changed);
      host.removeEventListener('box:scenechanged',changed);
      host.removeEventListener('box:logout',close);
    }
    function go(destination,rule,scoped=false){
      const travel=destination&&relevant();close();
      if(host!==root)host.postMessage(travel?{type:'box-world:journey-go',rule,destination,...(scoped?{target:anchor}:{})}:{type:'box-world-close-game'},location.origin);
    }
    function changed(){
      if(!relevant()){go();return;}
      const p=host.BoxAPI.getProfile();
      // A live balance update can arrive just after a lost purchase reply.
      // Keep the original request available until the user checks or refreshes.
      if(awaitingReceipt||!source||p.revision<=source.profile.revision||JSON.stringify(watch(p))===JSON.stringify(watch(source.profile)))return;
      if(pending||confirming)queued=true;else load();
    }
    function keys(e){
      if(e.key!=='Escape')return;
      e.preventDefault();if(confirming&&!pending)render();else go();
    }
    function send(body){
      const requestId=root.crypto.randomUUID?.()||Array.from(root.crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
      return load({...body,requestId});
    }
    function check(copy,body,caption='确认后才会扣除道具。'){
      if(!relevant())return;
      confirming=true;nav.replaceChildren();
      const box=el('div',copy+'\n','check');
      const yes=button(box,'确定',()=>send(body),'accept');
      button(box,'再想想',()=>render(),'quiet');
      list.replaceChildren(box);note(caption);yes.focus();
    }
    // Optional read-only updates for multiplayer cards. Leave visible controls and
    // confirmations alone. A newer action or page invalidates the old response.
    let polling=false;
    async function poll(snapshot,compare){
      if(polling||awaitingReceipt||pending||confirming||source!==snapshot||!relevant())return;
      polling=true;
      try{
        const data=await root.BoxAPI.request(path,{method:'GET',signal:controller.signal,adoptProfile:false});
        if(awaitingReceipt||pending||confirming||source!==snapshot||!relevant())return;
        if(!same(data?.profile)||!Number.isSafeInteger(data.profile.revision)||!Array.isArray(data.profile.inventory?.items)||
          !verify(data,undefined,same))throw Error('进度未核对上');
        if(compare(data)){source=data;render();}
        return true;
      }catch{
        if(!pending&&!confirming&&source===snapshot&&relevant())return false;
      }finally{polling=false;}
    }
    async function load(body,keep){
      if(!relevant()||pending)return;
      queued=false;pending=true;confirming=false;awaitingReceipt=false;
      if(!body||!keepWhileSending){
        note(body?'正在核对背包和收据…':'正在查看背包…');
        list.replaceChildren();nav.replaceChildren();
      }
      try{
        onLoad?.(body);
        const data=await root.BoxAPI.request(path+(body?'/action':''),{
          method:body?'POST':'GET',signal:controller.signal,body,adoptProfile:false
        });
        if(!relevant())return;
        if(!same(data?.profile)||!Number.isSafeInteger(data.profile.revision)||!Array.isArray(data.profile.inventory?.items)||
          body&&(body.requestId!==data.receipt?.requestId||body.action!==data.receipt?.action)||!verify(data,body,same))
          throw Error('收据没有核对上，请重新读取。');
        source=data;queued=false;
        if(host.BoxAPI.getProfile().revision>data.profile.revision)changed();
        else if(body&&(!changes||changes(data,body)))host.BoxAPI.adopt(data.profile);
        if(relevant())render(body,keep);
      }catch(e){
        queued=false;
        if(!relevant())return;
        onReject?.(e,body);
        note(e.message||'请检查连接。',true);
        awaitingReceipt=!!body&&(!e.status||e.status>=500);
        const lookup=awaitingReceipt&&receiptCheck?.(body);
        list.replaceChildren(el('p',awaitingReceipt?(lookup?.note||'结果待确认。查收同一张收据不会重复扣除。'):'本次没有确认，请刷新后再试。','check'));
        nav.replaceChildren();if(awaitingReceipt)button(nav,'核对收据',()=>load(lookup?.readOnly?undefined:lookup?.body||body));
        button(nav,'刷新',()=>load());button(nav,'返回',()=>go(),'quiet');
      }finally{
        pending=false;if(queued&&!confirming&&relevant())load(undefined,hint.textContent);
      }
    }
    function render(body,keep){
      confirming=false;
      if(queued&&!pending)return load();
      list.replaceChildren();nav.replaceChildren();
      const snapshot=source;
      draw({$,source,body,scene:anchor.scene,list,nav,note,button,el,go,check,send,
        // Only a panel's designated read-only receipt check may reuse an old key.
        lookup:b=>{const q=receiptCheck?.(b)?.body;if(q?.check===true&&q.requestId)return load(q);},
        refresh:()=>load(),poll:compare=>poll(snapshot,compare),redisplay:()=>render()});
      if(keep)note(keep);
    }
    root.BoxSceneCounter={close};
    root.addEventListener('pagehide',close,{once:true});
    if(!relevant()){note('请从游戏场景或背包进入。',true);return;}
    root.addEventListener('keydown',keys);
    host.addEventListener('box:profile',changed);
    host.addEventListener('box:scenechanged',changed);host.addEventListener('box:logout',close);
    load();
  };
})(window);
