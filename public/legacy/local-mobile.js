(function(root,factory){
  'use strict';
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else{root.BoxMobile=api;api.redirectStandalone();}
})(typeof window==='undefined'?globalThis:window,function(root){
  'use strict';
  const STAGE={width:1024,height:630},PAD=8,GAP=8;
  let controller=null;
  function portraitOrientation(){
    // Forced mobile previews on desktop follow their window, not the monitor.
    if(isPhone(root,false)){
      const type=root.screen?.orientation?.type;
      if(type?.startsWith('portrait'))return true;
      if(type?.startsWith('landscape'))return false;
      if(typeof root.orientation==='number'&&Number.isFinite(root.orientation))return Math.abs(root.orientation)%180===0;
    }
    return root.innerHeight>root.innerWidth;
  }
  function isPhone(environment=root,allowOverride=true){
    try{if(allowOverride&&new URLSearchParams(environment.location?.search||'').get('mobile')==='1')return true;}catch(_){}
    const nav=environment.navigator||{},screen=environment.screen||{};
    const small=Math.min(Number(screen.width)||Number(environment.innerWidth)||9999,Number(screen.height)||Number(environment.innerHeight)||9999)<=600;
    const coarse=!!environment.matchMedia?.('(pointer: coarse)').matches;
    return nav.userAgentData?.mobile===true||/iPhone|iPod|Windows Phone|Android[^\n]*Mobile/i.test(nav.userAgent||'')||(small&&coarse&&Number(nav.maxTouchPoints)>0);
  }
  function layout(options){
    const width=Math.max(1,Number(options.width)||1),height=Math.max(1,Number(options.height)||1),insets=options.insets||{};
    const left=Math.max(0,Number(insets.left)||0),right=Math.max(0,Number(insets.right)||0),top=Math.max(0,Number(insets.top)||0),bottom=Math.max(0,Number(insets.bottom)||0);
    const usableWidth=Math.max(1,width-left-right),usableHeight=Math.max(1,height-top-bottom);
    const rotated=options.portrait===undefined?height>width:!!options.portrait;
    const logicalWidth=rotated?usableHeight:usableWidth,logicalHeight=rotated?usableWidth:usableHeight;
    const controlsHeight=Math.max(0,Number(options.controlsHeight)||0);
    const contentWidth=Math.max(1,logicalWidth-PAD*2),contentHeight=Math.max(1,logicalHeight-PAD*2-controlsHeight-(controlsHeight?GAP:0));
    const scale=Math.min(1,contentWidth/STAGE.width,contentHeight/STAGE.height);
    const centerX=left+usableWidth/2,centerY=top+usableHeight/2,controlOffset=(controlsHeight+(controlsHeight?GAP:0))/2;
    return {rotated,scale,logicalWidth,logicalHeight,stageWidth:STAGE.width*scale,stageHeight:STAGE.height*scale,
      centerX,centerY,stageCenterX:centerX+(rotated?controlOffset:0),stageCenterY:centerY-(rotated?0:controlOffset),usableWidth,usableHeight,controlsHeight};
  }
  // Browser event dispatch into the outer iframe performs this inverse itself;
  // these helpers document the geometry without transforming the game document.
  function stageToViewport(point,geometry){
    const x=(point.x-STAGE.width/2)*geometry.scale,y=(point.y-STAGE.height/2)*geometry.scale;
    return geometry.rotated?{x:geometry.stageCenterX-y,y:geometry.stageCenterY+x}:{x:geometry.stageCenterX+x,y:geometry.stageCenterY+y};
  }
  function viewportToStage(point,geometry){
    const dx=point.x-geometry.stageCenterX,dy=point.y-geometry.stageCenterY;
    return geometry.rotated?{x:STAGE.width/2+dy/geometry.scale,y:STAGE.height/2-dx/geometry.scale}:{x:STAGE.width/2+dx/geometry.scale,y:STAGE.height/2+dy/geometry.scale};
  }
  function promoteNestedShell(){
    if(!root.document||root.self===root.top||!/(?:^|\/)index\.html$/.test(root.location.pathname))return false;
    return navigate(root.location.href);
  }
  // Keep the fullscreen host alive. Only our marked, same-origin application
  // iframe may ask its host to replace the child page.
  function navigate(address){
    try{
      const target=new URL(address,root.location.href),directory=new URL('./',root.location.href);
      if(target.origin!==root.location.origin||new URL('./',target).pathname!==directory.pathname)return false;
      const match=/(?:^|\/)(login|server|game|index)\.html$/.exec(target.pathname);
      if(!match)return false;
      if(root.self!==root.top){
        if(root.parent!==root.top||root.frameElement?.dataset.boxMobileFrame!=='1'||root.parent.location.origin!==root.location.origin)return false;
        return root.parent.BoxMobile?.navigate(target.href)===true;
      }
      if(!controller)return false;
      controller.route(target,match[1]);return true;
    }catch(_){return false;}
  }
  function redirectStandalone(){
    if(!root.document)return false;
    if(promoteNestedShell())return true;
    if(root.self!==root.top||!isPhone())return false;
    const match=/(?:^|\/)(login|server|game)\.html$/.exec(root.location.pathname);
    if(!match)return false;
    const target=new URL('mobile.html',root.location.href),current=new URL(root.location.href);
    target.search=current.search;target.searchParams.set('view',match[1]);target.hash=current.hash;
    root.location.replace(target.href);return true;
  }
  function loadStyles(document){
    let link=document.getElementById('box-mobile-css');if(link)return link;
    link=document.createElement('link');link.id='box-mobile-css';link.rel='stylesheet';link.href='local-mobile.css';document.head.appendChild(link);return link;
  }
  async function fullscreen(target){
    return controller?.toggleFullscreen(target)||false;
  }
  function mount(options={}){
    const document=root.document;
    if(!document||(!options.force&&!isPhone())||root.self!==root.top)return null;
    if(controller)return controller;
    const frame=options.frame||document.querySelector('#gameWrapper iframe'),wrapper=options.wrapper||document.getElementById('gameWrapper'),controls=options.controls||document.getElementById('videoControl');
    if(!frame||!wrapper)return null;
    const viewport=document.createElement('div'),panel=document.createElement('div'),safe=document.createElement('div');
    viewport.id='box-mobile-viewport';panel.id='box-mobile-panel';safe.className='box-mobile-safe-area';safe.setAttribute('aria-hidden','true');
    document.documentElement.classList.add('box-mobile-active');
    frame.dataset.boxMobileFrame='1';frame.setAttribute('width',String(STAGE.width));frame.setAttribute('height',String(STAGE.height));
    panel.appendChild(wrapper);if(controls)panel.appendChild(controls);viewport.appendChild(panel);viewport.appendChild(safe);document.body.appendChild(viewport);
    const notice=options.disclaimer||document.getElementById('disclaimer');
    if(notice&&controls){
      const details=document.createElement('details'),summary=document.createElement('summary'),text=document.createElement('div');
      details.className='box-mobile-notice';summary.textContent='版权说明';text.className='box-mobile-notice-text';
      details.appendChild(summary);text.appendChild(notice);details.appendChild(text);(controls.querySelector('p')||controls).appendChild(details);
    }
    const exit=document.createElement('button');exit.id='box-mobile-fullscreen-exit';exit.type='button';exit.hidden=true;panel.appendChild(exit);
    const link=loadStyles(document);let queued=false,lastPortrait=portraitOrientation(),childState=null;
    let fullscreenWanted=false,cssFullscreen=false,nativeEntering=null,nativeLeaving=null,nativeWasOurs=false,fullscreenIntent=0,nativeOwnerIntent=0;
    const nativeElement=()=>document.fullscreenElement||document.webkitFullscreenElement||document.webkitCurrentFullScreenElement||null;
    const nativeActive=()=>nativeElement()===viewport;
    const fullscreenMode=()=>nativeActive()?'native':cssFullscreen?'css':'none';
    function paintFullscreen(){
      const mode=fullscreenMode(),active=mode!=='none',button=document.getElementById('fullscreen');
      viewport.dataset.fullscreen=active?'1':'0';viewport.dataset.fullscreenMode=mode;
      const text=mode==='css'?'退出大屏':'退出全屏';exit.hidden=!active;exit.textContent=text;exit.setAttribute('aria-label',text);
      if(button){button.textContent=active?text:'横屏全屏';button.setAttribute('aria-pressed',String(active));}
      return active;
    }
    function leaveNative(){
      if(nativeLeaving?.ownerIntent===nativeOwnerIntent)return nativeLeaving.promise;
      if(!nativeActive())return Promise.resolve(false);
      const leave=document.exitFullscreen||document.webkitExitFullscreen||document.webkitCancelFullScreen;
      if(typeof leave!=='function'){paintFullscreen();schedule();return Promise.resolve(true);}
      // Request/exit methods run in the click handler itself, before any await.
      let result;try{result=leave.call(document);}catch(_){paintFullscreen();schedule();return Promise.resolve(nativeActive());}
      const operation={ownerIntent:nativeOwnerIntent,promise:null};
      operation.promise=Promise.resolve(result).catch(()=>{}).then(()=>nativeActive()).finally(()=>{if(nativeLeaving===operation)nativeLeaving=null;paintFullscreen();schedule();});
      nativeLeaving=operation;return operation.promise;
    }
    function exitFullscreen(){
      fullscreenIntent++;fullscreenWanted=false;cssFullscreen=false;paintFullscreen();schedule();
      // An in-flight native entry cannot be canceled. Its settlement/event will
      // honor this latest intent and leave, rather than revive an old click.
      if(nativeActive())return leaveNative();
      if(nativeEntering)return nativeEntering.then(()=>!fullscreenWanted&&nativeActive()?leaveNative():fullscreenMode()!=='none');
      return leaveNative();
    }
    function nativeChanged(){
      const active=nativeActive();
      const previous=nativeWasOurs;nativeWasOurs=active;
      if(active){nativeOwnerIntent=fullscreenIntent;cssFullscreen=false;if(!fullscreenWanted)leaveNative();}
      // A preceding programmatic exit can report its null state after a newer
      // click has already requested entry. Only the current native owner (or
      // an actual wanted exit) may clear that latest explicit intent.
      else if(previous&&(!fullscreenWanted||nativeOwnerIntent===fullscreenIntent)){fullscreenWanted=false;cssFullscreen=false;}
      paintFullscreen();schedule();
    }
    function toggleFullscreen(target){
      if(target!==viewport)return Promise.resolve(false);
      if(fullscreenWanted||fullscreenMode()!=='none')return exitFullscreen();
      fullscreenIntent++;fullscreenWanted=true;
      if(nativeEntering)return nativeEntering;
      const enter=target.requestFullscreen||target.webkitRequestFullscreen||target.webkitRequestFullScreen;
      if(typeof enter!=='function'){
        cssFullscreen=true;paintFullscreen();fit();return Promise.resolve(true);
      }
      // The CSS mode is also the fallback for a policy-rejected native request.
      // It fills the available browser viewport; it cannot hide browser chrome.
      let request;try{request=enter.call(target,{navigationUI:'hide'});}catch(_){request=Promise.reject();}
      nativeEntering=Promise.resolve(request).catch(()=>{}).then(async()=>{
        if(!fullscreenWanted){cssFullscreen=false;if(nativeActive())await leaveNative();return false;}
        if(nativeActive()){
          cssFullscreen=false;nativeWasOurs=true;nativeOwnerIntent=fullscreenIntent;
          // Orientation lock is optional; a rejected lock never undoes entry.
          try{if(typeof root.screen?.orientation?.lock==='function')Promise.resolve(root.screen.orientation.lock('landscape')).catch(()=>{});}catch(_){}
        }else cssFullscreen=true;
        return fullscreenMode()!=='none';
      }).finally(()=>{nativeEntering=null;paintFullscreen();schedule();});
      return nativeEntering;
    }
    exit.addEventListener('click',exitFullscreen);
    document.addEventListener('keydown',event=>{if(event.key==='Escape'&&cssFullscreen){event.preventDefault();exitFullscreen();}});
    function watchEditors(chain){
      const current=childState;if(!current?.valid())return;
      const wanted=new Set(chain.map(link=>link.document));
      for(const [doc,binding]of current.editors)if(!wanted.has(doc)){binding.remove();current.editors.delete(doc);}
      for(let index=0;index<chain.length;index++){
        const doc=chain[index].document;if(current.editors.has(doc))continue;
        const links=chain.slice(0,index+1),binding={remove(){doc.removeEventListener('focusin',changed);doc.removeEventListener('focusout',changed);}};
        const changed=()=>{try{if(!current.valid()||current.editors.get(doc)!==binding)return;let parent=current.childDocument;for(const link of links){if(link.frame.ownerDocument!==parent||link.frame.isConnected===false||link.frame.contentDocument!==link.document)return;parent=link.document;}schedule();}catch(_){/* A replaced nested document is no longer an editor here. */}};
        doc.addEventListener('focusin',changed);doc.addEventListener('focusout',changed);current.editors.set(doc,binding);
      }
    }
    // 调节画笔粗细时不用弹键盘，WebKit 仍可能滚动画板外框。
    function editing(){
      const chain=[];
      try{
        const selector='input:not([type="button"]):not([type="submit"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]),textarea,[contenteditable="true"]';
        const outer=document.activeElement;
        if(outer&&outer!==frame&&outer!==document.body&&outer!==document.documentElement)return !!(outer.isContentEditable||outer.matches?.(selector));
        let current=frame.contentDocument;const seen=new Set();
        while(current){
          if(seen.has(current))return true;seen.add(current);
          const active=current.activeElement;if(!active)return false;
          if(active.isContentEditable||active.matches?.(selector))return true;
          if(active.tagName?.toUpperCase()!=='IFRAME')return false;
          current=active.contentDocument;if(!current)return true;chain.push({frame:active,document:current});
        }
        return false;
      }catch(_){return true;}finally{watchEditors(chain);}
    }
    function clearChild(){const previous=childState;childState=null;if(previous){for(const remove of previous.remove){try{remove();}catch(_){/* WindowProxy may already point at an inaccessible document. */}}for(const binding of previous.editors.values()){try{binding.remove();}catch(_){}}previous.editors.clear();}}
    function restoreFrameOrigin(typing){
      const current=childState,zoom=root.visualViewport?.scale;
      // A fixed canvas can retain Safari's focus-induced document scroll after
      // blur. Never fight an active editor, pinch pan or an uncertain scale.
      if(!current?.valid()||typing||root.visualViewport&&(!Number.isFinite(zoom)||Math.abs(zoom-1)>0.01))return;
      try{
        // A focus jump to the right-hand friend menu can scroll the scaled
        // iframe's wrapper even when both documents are still at (0, 0).
        // Correct only this outer clip, without moving a list or an editor.
        if(wrapper.scrollLeft)wrapper.scrollLeft=0;
        if(wrapper.scrollTop)wrapper.scrollTop=0;
        // Safari can retain focus-induced layout scroll in the shell as well
        // as its transformed app iframe. Both owned roots need the same guard.
        // Nested documents and chat/log/list scrollers remain private to them.
        for(const [view,doc]of [[root,document],[current.child,current.childDocument]]){
          const scrollers=[...new Set([doc.scrollingElement,doc.documentElement,doc.body].filter(Boolean))],moved=value=>Number.isFinite(value)&&value!==0;
          if(!moved(view.scrollX)&&!moved(view.scrollY)&&!scrollers.some(value=>moved(value.scrollLeft)||moved(value.scrollTop)))continue;
          view.scrollTo?.(0,0);
          for(const value of scrollers){if(value.scrollLeft)value.scrollLeft=0;if(value.scrollTop)value.scrollTop=0;}
        }
      }catch(_){/* A navigating or inaccessible child must not be manipulated. */}
    }
    function fit(){
      queued=false;
      const typing=editing();restoreFrameOrigin(typing);
      const visual=root.visualViewport,positive=(value,fallback)=>Number.isFinite(value)&&value>0?value:fallback;
      const physicalWidth=positive(visual?.width,positive(root.innerWidth,1)),physicalHeight=positive(visual?.height,positive(root.innerHeight,1));
      const offsetLeft=Number.isFinite(visual?.offsetLeft)?visual.offsetLeft:0,offsetTop=Number.isFinite(visual?.offsetTop)?visual.offsetTop:0;
      const style=root.getComputedStyle(safe),insets={left:parseFloat(style.paddingLeft)||0,right:parseFloat(style.paddingRight)||0,top:parseFloat(style.paddingTop)||0,bottom:parseFloat(style.paddingBottom)||0};
      // Keyboard viewport shrink must not turn a portrait phone into a logical
      // landscape screen. Keep the pre-focus orientation while typing.
      const portrait=typing?lastPortrait:portraitOrientation();lastPortrait=portrait;
      let geometry=layout({width:physicalWidth,height:physicalHeight,insets,portrait});
      viewport.style.left=offsetLeft+'px';viewport.style.top=offsetTop+'px';viewport.style.width=physicalWidth+'px';viewport.style.height=physicalHeight+'px';
      panel.style.width=geometry.logicalWidth+'px';panel.style.height=geometry.logicalHeight+'px';panel.style.left=geometry.centerX+'px';panel.style.top=geometry.centerY+'px';panel.style.transform='translate(-50%,-50%)'+(portrait?' rotate(90deg)':'');
      const active=paintFullscreen();
      geometry=layout({width:physicalWidth,height:physicalHeight,insets,portrait,controlsHeight:active?0:controls?.offsetHeight||0});
      geometry.stageCenterX+=offsetLeft;geometry.stageCenterY+=offsetTop;
      wrapper.style.width=geometry.stageWidth+'px';wrapper.style.height=geometry.stageHeight+'px';
      frame.style.width=STAGE.width+'px';frame.style.height=STAGE.height+'px';frame.style.position='static';frame.style.transformOrigin='0 0';frame.style.transform='scale('+geometry.scale+')';
      viewport.dataset.orientation=portrait?'portrait-fallback':'landscape';viewport.dataset.scale=String(geometry.scale);controller.geometry=geometry;
    }
    function schedule(){if(!queued){queued=true;root.requestAnimationFrame(fit);}}
    function frameReady(){
      clearChild();
      try{
        const child=frame.contentWindow,childDocument=frame.contentDocument;
        if(child&&child.location.origin===root.location.origin&&/(?:^|\/)index\.html$/.test(child.location.pathname)&&navigate(child.location.href))return;
        if(child&&childDocument&&child.location.origin===root.location.origin){
          const current={child,childDocument,remove:[],editors:new Map(),valid(){try{return childState===current&&frame.contentWindow===child&&frame.contentDocument===childDocument&&child.location.origin===root.location.origin;}catch(_){return false;}}};childState=current;
          const changed=()=>{if(current.valid())schedule();};
          const listen=(target,type)=>{target.addEventListener(type,changed);current.remove.push(()=>target.removeEventListener(type,changed));};
          const style=childDocument.createElement('style');style.dataset.boxMobileChild='1';style.textContent='html,body{margin:0!important;padding:0!important;overflow:hidden!important;scroll-behavior:auto!important}@supports(overflow:clip){html,body{overflow:clip!important}}#loginContainer{margin:0!important;border:0!important}button,input[type=button],input[type=submit],[role=button],summary{touch-action:manipulation}input[type=text],input[type=number],input[type=password],textarea{font-size:16px!important}';childDocument.head.appendChild(style);
          listen(wrapper,'scroll');listen(childDocument,'focusin');listen(childDocument,'focusout');listen(childDocument,'scroll');listen(child,'scroll');listen(child,'pageshow');
        }
      }catch(_){/* This shell embeds same-origin application pages only. */}
      schedule();
    }
    function route(target,page){
      const view=page==='index'?(target.searchParams.has('login')?'login':target.searchParams.has('select')?'server':['login','server','game'].includes(target.searchParams.get('view'))?target.searchParams.get('view'):'game'):page;
      const outer=new URL(root.location.href);
      for(const key of ['view','select','login','scene'])outer.searchParams.delete(key);
      for(const [key,value] of target.searchParams)if(!['view','select','login'].includes(key))outer.searchParams.set(key,value);
      outer.searchParams.set('view',view);outer.hash=target.hash||outer.hash;
      const child=new URL(view+'.html',root.location.href);child.search=outer.search;child.hash=outer.hash;
      for(const key of ['view','select','login'])child.searchParams.delete(key);
      root.history.replaceState(null,'',outer.pathname+outer.search+outer.hash);
      if(frame.src===child.href){schedule();return;}
      options.onNavigate?.(view);
      clearChild();frame.src=child.href;schedule();
    }
    controller={frame,wrapper,viewport,panel,fit,schedule,route,fullscreen:()=>fullscreen(viewport),toggleFullscreen,get fullscreenMode(){return fullscreenMode();},geometry:null};
    frame.addEventListener('load',frameReady);root.addEventListener('resize',schedule);root.addEventListener('scroll',schedule);root.addEventListener('pageshow',schedule);root.addEventListener('orientationchange',()=>{
      lastPortrait=portraitOrientation();
      schedule();
    });
    root.visualViewport?.addEventListener('resize',schedule);root.visualViewport?.addEventListener('scroll',schedule);root.visualViewport?.addEventListener('scrollend',schedule);document.addEventListener('fullscreenchange',nativeChanged);document.addEventListener('webkitfullscreenchange',nativeChanged);link.addEventListener('load',schedule);
    if(typeof root.ResizeObserver==='function'&&controls)new root.ResizeObserver(schedule).observe(controls);
    fit();if(frame.contentDocument?.readyState==='complete')frameReady();return controller;
  }
  function startWrapper(){
    const document=root.document,params=new URLSearchParams(root.location.search),view=params.get('view');
    const page=['login','server','game'].includes(view)?view:'login',target=new URL(page+'.html',root.location.href);
    target.search=root.location.search;target.searchParams.delete('view');target.hash=root.location.hash;
    // The explicit mobile.html route also permits layout preview in a desktop
    // browser. Ordinary desktop pages remain unchanged unless mobile=1 is set.
    const frame=document.querySelector('#gameWrapper iframe'),mobile=mount({frame,force:true});
    document.getElementById('fullscreen')?.addEventListener('click',()=>mobile?.fullscreen());document.getElementById('mobileHome')?.addEventListener('click',()=>navigate('login.html'));
    navigate(target.href);return mobile;
  }
  return {isPhone,layout,stageToViewport,viewportToStage,redirectStandalone,promoteNestedShell,navigate,mount,startWrapper,STAGE};
});
