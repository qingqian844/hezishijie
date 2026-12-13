(function(root){
  'use strict';
  function createLoginWelcomeMotion(window,options={}){
    const document=window.document,stage=options.stage||document?.getElementById('loginWelcome');
    if(!stage)return {replay:()=>false,destroy(){},snapshot:()=>({status:'absent'})};
    const art=options.art||window.BoxLoginWelcomeArt;
    const numeric=value=>Number.isFinite(Number(value))?Number(value):0;
    const stageWidth=Number(options.stageWidth)>0?Number(options.stageWidth):1024;
    const frameValid=(frame,sheet)=>frame&&[frame.x,frame.y,frame.width,frame.height,frame.footY].every(Number.isFinite)&&frame.x>=0&&frame.y>=0&&frame.width>0&&frame.height>0&&frame.x+frame.width<=sheet.width&&frame.y+frame.height<=sheet.height&&frame.footY>0&&frame.footY<=frame.height;
    const members=Array.from(stage.querySelectorAll('.welcome-actor')).map(actor=>{
      const sheet=art?.sheets?.[actor.dataset.sheet],width=numeric(actor.dataset.width),left=numeric(actor.dataset.left),ground=numeric(actor.dataset.ground);
      const valid=!!sheet&&typeof sheet.src==='string'&&sheet.src.length>0&&sheet.width>0&&sheet.height>0&&(sheet.scaleWidth===undefined||Number.isFinite(sheet.scaleWidth)&&sheet.scaleWidth>0)&&sheet.frames?.length>=4&&sheet.frames.every(frame=>frameValid(frame,sheet))&&width>0;
      const scale=valid?width/(sheet.scaleWidth||sheet.frames[0].width):0;
      const height=valid?Math.max(...sheet.frames.map(frame=>frame.height))*scale:0;
      const maxWidth=valid?Math.max(...sheet.frames.map(frame=>frame.width))*scale:width;
      const leftDistance=Math.max(0,left+(width+maxWidth)/2+28),rightDistance=Math.max(0,stageWidth+28-left+(maxWidth-width)/2);
      const side=leftDistance<rightDistance?-1:leftDistance>rightDistance?1:actor.dataset.side==='right'?1:-1;
      const distance=side<0?leftDistance:rightDistance,start=Math.max(0,numeric(actor.dataset.order))*60,travel=distance*1500/210;
      actor.style.left=left+'px';actor.style.width=width+'px';actor.style.height=height+'px';actor.style.top=(ground-height)+'px';
      return {actor,sheet,width,left,ground,height,scale,valid,side,distance,start,travel,end:start+travel,holder:actor.dataset.holder==='true',sprite:actor.querySelector('.welcome-sprite'),col:0,x:side*distance};
    });
    const banner=stage.querySelector('.welcome-banner'),replay=document.getElementById('loginWelcomeReplay');
    const themeButton=document.getElementById('loginTheme'),form=document.getElementById('loginContainer');
    const themeKey='box-world-login-theme';
    let music=false;
    function applyTheme(){
      if(!themeButton||!form)return;
      form.dataset.loginTheme=music?'music':'plaza';
      const submit=document.getElementById('loginBtn'),title=form.querySelector('.login-welcome-title');
      if(submit)submit.value=music?'开始':'';
      if(title)title.textContent=music?'盒子世界 · 欢乐音乐周':'欢迎回家';
      themeButton.textContent=music?'切换到欢迎回家':'切换到欢乐音乐周';
      if(music)cancel();else resume();
    }
    function switchTheme(){
      music=!music;applyTheme();
      try{window.localStorage.setItem(themeKey,music?'music':'plaza');}catch{}
    }
    const motion=window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const raiseAt=Math.max(0,...members.map(member=>member.end))+350,raiseDuration=900,duration=raiseAt+raiseDuration;
    const assets=new Map(),assetRetryDelays=[500,1500];
    for(const member of members)if(member.valid&&!assets.has(member.sheet.src))assets.set(member.sheet.src,{src:member.sheet.src,state:'pending'});
    for(const image of stage.querySelectorAll('img')){const src=image.getAttribute('src');if(!src)continue;if(!assets.has(src))assets.set(src,{src,state:'pending',image,element:image});else if(!assets.get(src).image){assets.get(src).image=image;assets.get(src).element=image;}}
    const bannerAsset=banner&&assets.get(banner.getAttribute('src'));
    let elapsed=0,last=null,raf=0,assetTimer=0,ready=false,artReady=false,fallback=false,suspended=false,destroyed=false,bannerPositioned=false;
    const clamp=value=>Math.max(0,Math.min(1,value));
    const smooth=value=>{const p=clamp(value);return p*p*(3-2*p);};
    function finalGrip(member){
      const frame=member?.sheet?.frames?.[3],hand=frame?.hand;
      if(!member?.valid||!hand||!Number.isFinite(hand.x)||!Number.isFinite(hand.y))return null;
      const x=member.left+(member.width-frame.width*member.scale)/2+hand.x*member.scale,y=member.ground-frame.footY*member.scale+hand.y*member.scale;
      return Number.isFinite(x)&&Number.isFinite(y)?{x,y}:null;
    }
    function positionBanner(){
      bannerPositioned=false;if(!banner)return;
      const holders=members.filter(member=>member.holder),left=finalGrip(holders.find(member=>member.actor.dataset.side==='left')),right=finalGrip(holders.find(member=>member.actor.dataset.side==='right'));
      if(holders.length!==2||!left||!right||right.x<=left.x){banner.dataset.layout='unavailable';return;}
      const width=(right.x-left.x)/(0.963-0.037),height=width/3;
      banner.style.left=(left.x-0.037*width)+'px';banner.style.width=width+'px';banner.style.height=height+'px';banner.style.top=((left.y+right.y)/2-0.232*height)+'px';
      banner.style.transformOrigin='50% 23.2%';banner.dataset.layout='anchored';bannerPositioned=true;
    }
    function bannerVisibility(time){
      if(!banner)return;const src=banner.getAttribute('src');banner.style.visibility=bannerPositioned&&time>=raiseAt&&(!fallback||!src||bannerAsset?.state==='ready')?'visible':'hidden';
    }
    function pose(member,col){
      const {actor,sheet,sprite,scale,width,height}=member;member.col=col;actor.dataset.pose=['idle','leftstep','rightstep','raised'][col];
      if(!member.valid||!sprite)return;
      const frame=sheet.frames[col];
      sprite.style.backgroundImage='url("'+(assets.get(sheet.src)?.loadedSrc||sheet.src)+'")';sprite.style.backgroundSize=(sheet.width*scale)+'px '+(sheet.height*scale)+'px';
      sprite.style.backgroundPosition=(-frame.x*scale)+'px '+(-frame.y*scale)+'px';
      sprite.style.width=(frame.width*scale)+'px';sprite.style.height=(frame.height*scale)+'px';
      sprite.style.left=((width-frame.width*scale)/2)+'px';sprite.style.top=(height-frame.footY*scale)+'px';
    }
    function render(time){
      stage.dataset.phase=time<raiseAt?'arriving':time<duration?'raising':'welcome';
      for(const member of members){
        const local=time-member.start,progress=member.travel?smooth(local/member.travel):1;
        member.x=Number((member.side*(1-progress)*member.distance).toFixed(3));
        member.actor.style.transform='translateX('+member.x.toFixed(3)+'px)';member.actor.style.opacity=local<0?'0':'1';
        const walking=local>0&&member.x!==0;
        pose(member,member.holder&&time>=raiseAt?3:walking?1+Math.floor(local/200)%2:0);
      }
      if(banner){banner.style.opacity=String(clamp((time-raiseAt)/250));banner.style.transform='scaleY('+(0.12+0.88*smooth((time-raiseAt)/raiseDuration)).toFixed(4)+')';bannerVisibility(time);}
    }
    function cancel(){if(raf)window.cancelAnimationFrame(raf);raf=0;last=null;}
    function tick(timestamp){
      raf=0;if(destroyed||suspended||music||document.hidden)return;
      if(last!==null)elapsed=Math.min(duration,elapsed+Math.max(0,timestamp-last));
      last=last===null?timestamp:Math.max(last,timestamp);render(elapsed);
      if(elapsed<duration)raf=window.requestAnimationFrame(tick);else last=null;
    }
    function resume(){if(ready&&!music&&!destroyed&&!fallback&&!suspended&&!document.hidden&&!raf&&elapsed<duration)raf=window.requestAnimationFrame(tick);}
    function clearAssetTimer(){if(assetTimer)window.clearTimeout(assetTimer);assetTimer=0;}
    function clearAssetListeners(asset){if(asset.handlers){asset.image.removeEventListener('load',asset.handlers.load);asset.image.removeEventListener('error',asset.handlers.error);delete asset.handlers;}}
    function clearAssetRetry(asset){if(asset.retryTimer)window.clearTimeout(asset.retryTimer);asset.retryTimer=0;}
    function clearAssets(){clearAssetTimer();for(const asset of assets.values()){clearAssetRetry(asset);clearAssetListeners(asset);}}
    function show(){stage.style.visibility='visible';for(const member of members)member.actor.style.visibility=member.valid&&(!fallback||assets.get(member.sheet.src)?.state==='ready')?'visible':'hidden';bannerVisibility(elapsed);}
    function replayState(){if(replay)replay.disabled=!!motion?.matches||fallback;}
    function finishStatic(state){cancel();if(state==='fallback')clearAssetTimer();else clearAssets();ready=true;fallback=state==='fallback';elapsed=duration;stage.dataset.artState=state;render(elapsed);show();replayState();}
    function failed(){if(!destroyed&&!fallback&&!ready)finishStatic('fallback');}
    function loaded(){
      if(destroyed)return;
      if(fallback){
        if(members.length&&members.every(member=>member.valid&&member.sprite)&&[...assets.values()].every(asset=>asset.state==='ready')){artReady=true;finishStatic('ready');}
        else{render(elapsed);show();}
        return;
      }
      if(ready)return;
      if([...assets.values()].some(asset=>asset.state!=='ready'))return;
      ready=true;artReady=true;clearAssets();stage.dataset.artState='ready';show();resume();
    }
    function retrySource(src,attempt){
      const hashAt=src.indexOf('#'),address=hashAt<0?src:src.slice(0,hashAt),hash=hashAt<0?'':src.slice(hashAt);
      return address+(address.includes('?')?'&':'?')+'welcomeRetry='+attempt+hash;
    }
    function requestAsset(asset,image,src){
      clearAssetListeners(asset);asset.image=image;asset.state='pending';
      const current=()=>!destroyed&&asset.image===image&&asset.state==='pending';
      const load=()=>{
        if(!current())return;asset.state='ready';asset.loadedSrc=src;clearAssetListeners(asset);clearAssetRetry(asset);
        if(asset.element&&asset.element!==image)asset.element.src=src;
        loaded();
      };
      const error=()=>{
        if(!current())return;asset.state='failed';clearAssetListeners(asset);failed();
        const attempt=asset.attempt||0;
        if(attempt>=assetRetryDelays.length)return;
        asset.retryTimer=window.setTimeout(()=>{
          asset.retryTimer=0;if(destroyed||asset.state!=='failed')return;
          asset.attempt=attempt+1;requestAsset(asset,new window.Image(),retrySource(asset.src,asset.attempt));
        },assetRetryDelays[attempt]);
      };
      asset.handlers={load,error};image.addEventListener('load',load);image.addEventListener('error',error);
      if(!image.getAttribute||image.getAttribute('src')!==src)image.src=src;
      if(image.complete){if(image.naturalWidth>0)load();else error();}
    }
    function loadAssets(){
      if(destroyed||ready||assetTimer)return;
      stage.dataset.artState='loading';stage.style.visibility='hidden';
      if(!members.length||members.some(member=>!member.valid||!member.sprite)){failed();if(!members.length)return;}
      for(const asset of assets.values()){
        if(destroyed)break;
        requestAsset(asset,asset.image||new window.Image(),asset.src);
      }
      if(!ready)assetTimer=window.setTimeout(failed,2500);
      loaded();
    }
    function restart(){
      if(destroyed||fallback)return false;
      cancel();positionBanner();elapsed=motion?.matches?duration:0;render(elapsed);
      if(motion?.matches)finishStatic('reduced');
      else if(!artReady){ready=false;loadAssets();}else{ready=true;show();resume();}
      return true;
    }
    function visibility(){cancel();if(!document.hidden)resume();}
    function preference(){
      cancel();if(motion?.matches){if(fallback){elapsed=duration;render(elapsed);}else finishStatic('reduced');}else resume();replayState();
    }
    function hide(event){cancel();suspended=true;if(!event.persisted)destroy();}
    function pageShow(event){if(event.persisted&&!destroyed){suspended=false;resume();}}
    function destroy(){
      if(destroyed)return;destroyed=true;cancel();clearAssets();
      document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',hide);window.removeEventListener('pageshow',pageShow);
      themeButton?.removeEventListener('click',switchTheme);
      motion?.removeEventListener?.('change',preference);replay?.removeEventListener('click',restart);
    }
    document.addEventListener('visibilitychange',visibility);window.addEventListener('pagehide',hide);window.addEventListener('pageshow',pageShow);
    if(themeButton&&form){
      try{music=window.localStorage.getItem(themeKey)==='music';}catch{}
      applyTheme();themeButton.addEventListener('click',switchTheme);
    }
    motion?.addEventListener?.('change',preference);replay?.addEventListener('click',restart);replayState();restart();
    return {replay:restart,destroy,snapshot(){return {elapsed,duration,raiseAt,status:destroyed?'destroyed':fallback?'fallback':!ready?'loading':elapsed===duration?'complete':'running',phase:stage.dataset.phase,members:members.map(member=>{
      const frame=member.sheet?.frames?.[member.col],hand=frame?.hand;
      return {sheet:member.actor.dataset.sheet,pose:member.actor.dataset.pose,x:member.x,ground:member.ground,hand:hand?{x:member.left+member.x+(member.width-frame.width*member.scale)/2+hand.x*member.scale,y:member.ground-frame.footY*member.scale+hand.y*member.scale}:null};
    })};}};
  }
  if(typeof module==='object'&&module.exports)module.exports={createLoginWelcomeMotion};
  else if(root?.document)createLoginWelcomeMotion(root);
})(typeof window!=='undefined'?window:globalThis);
