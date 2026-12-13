/* Delayed scene commits only. Navigation owns scene/profile changes; artwork
 * and target groups are configured through profiles and resolve by the host. */
(function(root){
  'use strict';
  const document=root.document;
  const restored={garage:'/map/restored/garage-v3.png',farm:'/map/restored/farm-v2.png',spiritRoom:'/map/restored/spiritRoom-v2.png',tower1F:'/map/restored/tower1F-v2.png'};
  const profiles={default:{duration:2000,preloadTimeout:12000,fallbackSrc:'/legacy/UI/travel/source/loading.jpg'}};
  const inputEvents=['pointerdown','pointerup','click','dblclick','mousedown','mouseup','touchstart','touchend','wheel','keydown','keyup'];
  let job=null;
  const now=()=>root.performance?.now?.()??Date.now();
  const currentScene=()=>String(root.BoxScenes?.current??root.BoxGame?.currentScene??root.BoxGame?.scene??'');
  function make(tag,id,className){const el=document.createElement(tag);if(id)el.id=id;el.className=className;return el;}
  function screenReaderOnly(el){el.classList.add('travel-sr-only');el.style.cssText='position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0';}
  function updateAnchor(trip){
    const avatar=document.getElementById('move');trip.anchor=null;
    if(!avatar)return;
    const style=root.getComputedStyle?.(avatar)||avatar.style,left=parseFloat(style.left),top=parseFloat(style.top);
    if(!Number.isFinite(left)||!Number.isFinite(top))return;
    trip.anchor={x:left+25,y:top+65};
    trip.layer.style.setProperty('--travel-anchor-x',trip.anchor.x+'px');trip.layer.style.setProperty('--travel-anchor-y',trip.anchor.y+'px');
  }
  function emit(type,detail){root.dispatchEvent(new root.CustomEvent(type,{detail}));}
  function details(trip,committed,reason,error){return {target:trip.target,origin:trip.origin,profile:trip.profile,committed,reason,...(error?{error}:{} )};}
  function finish(trip,committed,reason,error){
    if(job!==trip)return;
    const restoreFocus=document.activeElement===trip.layer||trip.layer.contains(document.activeElement);
    job=null;
    root.clearTimeout(trip.durationTimer);root.clearTimeout(trip.timeoutTimer);root.clearInterval(trip.progressTimer);
    trip.stageTimers.forEach(timer=>root.clearTimeout(timer));trip.stageTimers.clear();
    trip.cancelLoads.forEach(cancel=>cancel());trip.cancelLoads.clear();
    trip.off.forEach(off=>off());trip.vehicle.onerror=null;trip.layer.remove();
    if(!trip.wasBusyClass)trip.container.classList.remove('travel-active');
    if(trip.previousBusy===null)trip.container.removeAttribute('aria-busy');else trip.container.setAttribute('aria-busy',trip.previousBusy);
    if(reason!=='pagehide'&&trip.focus?.isConnected&&restoreFocus)trip.focus.focus();
    const result=details(trip,committed,reason,error);
    try{trip.options.onFinish?.(result);}catch(cause){root.console?.error?.('Travel finish callback failed',cause);}
    emit('box:travelfinish',result);
  }
  function cancel(reason='cancelled'){
    // A synchronous scene commit has already crossed its navigation boundary.
    if(!job||job.committing)return false;
    finish(job,false,String(reason));return true;
  }
  function progress(trip,value){
    if(job!==trip)return;
    const amount=Math.max(0,Math.min(100,Math.round(value)));
    trip.bar.setAttribute('aria-valuenow',String(amount));trip.fill.style.width=amount+'%';trip.value.textContent=amount+'%';
  }
  function configuredStages(value){
    if(value===undefined||value===null)return null;
    if(typeof value!=='object'||Array.isArray(value))throw new TypeError('Invalid travel stages');
    const stages={};
    for(const key of ['enter','open','depart','close','leave']){
      if(!Number.isFinite(value[key])||value[key]<0||value[key]>60000)throw new TypeError('Invalid travel stage timing');
      stages[key]=value[key];
    }
    if(stages.enter>stages.open||stages.open>stages.depart||stages.depart+stages.close+stages.leave>60000)throw new TypeError('Invalid travel stage order');
    return Object.freeze(stages);
  }
  function stageTimer(trip,delay,callback){
    const timer=root.setTimeout(()=>{
      trip.stageTimers.delete(timer);
      if(job!==trip)return;
      if(currentScene()!==trip.origin){finish(trip,false,'scenechanged');return;}
      callback();
    },delay);
    trip.stageTimers.add(timer);return timer;
  }
  function beginDeparture(trip){
    if(job!==trip||trip.departureStarted)return;
    if(currentScene()!==trip.origin){finish(trip,false,'scenechanged');return;}
    trip.departureStarted=true;trip.layer.classList.remove('travel-door-open');trip.layer.dataset.stage='closing';
    stageTimer(trip,trip.stages.close,()=>{
      trip.layer.dataset.stage='departing';
      stageTimer(trip,trip.stages.leave,()=>{trip.elapsed=true;attemptCommit(trip);});
    });
  }
  function beginStages(trip){
    const stages=trip.stages;trip.layer.dataset.stage='arriving';
    for(const key of ['enter','close','leave'])trip.layer.style.setProperty('--travel-'+key+'-duration',stages[key]+'ms');
    stageTimer(trip,stages.enter,()=>{trip.layer.dataset.stage='boarding';});
    stageTimer(trip,stages.open,()=>{trip.layer.classList.add('travel-door-open');});
    stageTimer(trip,stages.depart,()=>beginDeparture(trip));
  }
  function beginMotion(trip,duration){
    if(job!==trip)return;
    if(!trip.motionStarted){
      trip.motionStarted=true;
      if(trip.waitForAssets)trip.started=now();
      if(trip.inPlace)updateAnchor(trip);
      trip.layer.dataset.phase='travel';delete trip.layer.dataset.waiting;
      const start=trip.waitForAssets?20:0;progress(trip,start);
      trip.progressTimer=root.setInterval(()=>progress(trip,Math.min(trip.stages&&!trip.elapsed?95:trip.preloaded?100:95,duration?start+((now()-trip.started)/duration)*(100-start):95)),40);
      if(trip.stages)beginStages(trip);
      else trip.durationTimer=root.setTimeout(()=>{trip.elapsed=true;if(!trip.preloaded)trip.layer.dataset.waiting='true';attemptCommit(trip);},duration);
    }
    if(trip.preloaded&&!trip.readyCalled){
      trip.readyCalled=true;
      try{
        const result=trip.options.onReady?.({target:trip.target,origin:trip.origin,profile:trip.profile,duration,started:trip.started,anchor:trip.anchor||null,inPlace:trip.inPlace,staged:!!trip.stages,stages:trip.stages});
        // Readiness callbacks may report an asynchronous failure, but their
        // completion never delays the fixed animation or scene transition.
        if(result&&typeof result.then==='function')Promise.resolve(result).catch(error=>{if(job===trip)finish(trip,false,'ready-error',error);});
      }
      catch(error){finish(trip,false,'ready-error',error);}
    }
  }
  function attemptCommit(trip){
    if(job!==trip||!trip.elapsed||!trip.preloaded||trip.committing)return;
    if(currentScene()!==trip.origin){finish(trip,false,'scenechanged');return;}
    trip.committing=true;progress(trip,100);
    let result;
    try{result=trip.options.commit(trip.target,{origin:trip.origin,profile:trip.profile});}
    catch(error){finish(trip,false,'commit-error',error);return;}
    Promise.resolve(result).then(value=>{
      if(job===trip)finish(trip,value!==false,value===false?'commit-failed':'completed');
    },error=>finish(trip,false,'commit-error',error));
  }
  function preload(trip,src){
    return new Promise((resolve,reject)=>{
      const image=new root.Image();let ended=false,decoding=false;
      function done(ok,error){
        if(ended)return;ended=true;image.onload=null;image.onerror=null;trip.cancelLoads.delete(abort);
        if(ok&&job===trip){trip.loadedAssets++;if(trip.waitForAssets&&!trip.motionStarted)progress(trip,20*trip.loadedAssets/trip.assetTotal);}
        if(error){if(!trip.preloadError)trip.preloadError=error;reject(error);}else resolve(ok);
      }
      const abort=()=>done(false);
      trip.cancelLoads.add(abort);
      image.onerror=()=>done(false,new Error('场景资源加载失败：'+src));
      image.onload=()=>{
        if(ended||decoding)return;decoding=true;
        if(!image.naturalWidth){done(false,new Error('场景资源为空：'+src));return;}
        if(typeof image.decode==='function')Promise.resolve().then(()=>image.decode()).then(()=>done(true),error=>done(false,error));
        else done(true);
      };
      image.src=src;
      if(image.complete&&image.naturalWidth)image.onload();
    });
  }
  function requiredAssets(target,scene,config){
    const primary=root.BoxScenes?.assetFor?.(target)||(/^shichang\d{2}$/.test(target)?'/map/fleaZone.jpg':restored[target]||'/map/'+target+'.jpg');
    const extras=typeof config.assets==='function'?config.assets(target,scene):config.assets??[];
    if(typeof primary!=='string'||!primary||!Array.isArray(extras)||extras.some(src=>typeof src!=='string'||!src))throw new TypeError('Invalid travel preload assets');
    const vehicle=config.waitForAssets===true?(config.vehicleSrc||config.fallbackSrc):null;
    if(vehicle&&typeof vehicle!=='string')throw new TypeError('Invalid travel vehicle asset');
    return [...new Set([primary,...extras,...(vehicle?[vehicle]:[])])];
  }
  function travel(target,options={}){
    if(job||!['string','number'].includes(typeof target)||!options||typeof options.commit!=='function')return false;
    target=String(target);
    const scenes=root.BoxScenes?.scenes,container=document.getElementById('mapContainer'),origin=currentScene();
    if(!/^[A-Za-z0-9_-]{1,64}$/.test(target)||!scenes||!Object.prototype.hasOwnProperty.call(scenes,target)||target===origin||!container)return false;
    const scene=scenes[target];let selected,config,assets,stages;
    try{
      selected=api.resolve(target,{origin,scene});
      config={...profiles.default,...(typeof selected==='string'?profiles[selected]:selected)};
      stages=configuredStages(config.stages);
      // Staged motion begins only after the destination and vehicle decode.
      if(stages)config.waitForAssets=true;
      assets=requiredAssets(target,scene,config);
    }catch{return false;}
    const duration=Number.isFinite(config.duration)?Math.max(0,Math.min(60000,config.duration)):2000;
    const timeout=Number.isFinite(config.preloadTimeout)?Math.max(1,Math.min(60000,config.preloadTimeout)):12000;
    const layer=make('section','travelTransition','travel-transition');
    layer.dataset.target=target;layer.dataset.profile=typeof selected==='string'?selected:'default';
    layer.dataset.phase=config.waitForAssets===true?'loading':'travel';
    layer.style.cssText='position:absolute;inset:0;width:1024px;height:630px;z-index:2000;pointer-events:auto';
    if(config.inPlace===true){layer.classList.add('travel-in-place');layer.style.background='transparent';}
    layer.style.setProperty('--travel-duration',duration+'ms');layer.tabIndex=-1;
    if(config.backdrop)layer.style.setProperty('--travel-backdrop','url("'+String(config.backdrop).replace(/["\\\n\r]/g,'')+'")');
    layer.setAttribute('role','dialog');layer.setAttribute('aria-modal','true');layer.setAttribute('aria-label','场景旅行');
    const stars=make('div',null,'travel-stars');stars.setAttribute('aria-hidden','true');
    stars.hidden=config.inPlace===true;
    if(config.backgroundSrc)stars.style.backgroundImage='url("'+String(config.backgroundSrc).replace(/["\\\n\r]/g,'')+'")';
    const vehicleLayer=make('div',null,'travel-vehicle-layer'),vehicle=make('img','travelVehicle','travel-vehicle');
    vehicle.alt='';vehicle.draggable=false;vehicleLayer.setAttribute('aria-hidden','true');
    const vehicleSrc=config.vehicleSrc||config.fallbackSrc;
    if(vehicleSrc){vehicle.src=vehicleSrc;vehicle.onerror=()=>{if(config.fallbackSrc&&vehicleSrc!==config.fallbackSrc&&!vehicle.dataset.fallback){vehicle.dataset.fallback='true';vehicle.src=config.fallbackSrc;}else vehicle.hidden=true;};}
    else vehicle.hidden=true;
    vehicleLayer.appendChild(vehicle);
    const title=make('h2','travelTitle','travel-title');title.textContent=config.title||'正在前往'+(scene.name||target);
    const bar=make('div','travelProgress','travel-progress'),track=make('div',null,'travel-progress-track'),fill=make('div','travelProgressFill','travel-progress-fill'),value=make('span','travelProgressValue','travel-progress-value');
    bar.setAttribute('role','progressbar');bar.setAttribute('aria-label','旅行进度');bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax','100');
    if(config.inPlace===true){screenReaderOnly(title);screenReaderOnly(bar);}
    track.appendChild(fill);bar.append(track,value);layer.append(stars,vehicleLayer,title,bar);
    const trip={target,origin,profile:layer.dataset.profile,options,container,layer,vehicle,bar,fill,value,focus:document.activeElement,previousBusy:container.getAttribute('aria-busy'),wasBusyClass:container.classList.contains('travel-active'),off:[],cancelLoads:new Set(),stageTimers:new Set(),stages,started:now(),inPlace:config.inPlace===true,waitForAssets:config.waitForAssets===true,assetTotal:assets.length,loadedAssets:0,motionStarted:false,readyCalled:false,elapsed:false,preloaded:false,committing:false,departureStarted:false};
    if(trip.inPlace)updateAnchor(trip);
    job=trip;container.classList.add('travel-active');container.setAttribute('aria-busy','true');container.appendChild(layer);
    const listen=(type,fn,settings)=>{root.addEventListener(type,fn,settings);trip.off.push(()=>root.removeEventListener(type,fn,settings));};
    const block=event=>{if(job!==trip)return;event.preventDefault();event.stopImmediatePropagation();};
    inputEvents.forEach(type=>listen(type,block,{capture:true,passive:false}));
    listen('box:scenechanged',event=>{
      if(job!==trip)return;
      if(trip.committing&&String(event.detail?.id)===trip.target)return;
      finish(trip,false,'scenechanged');
    });
    listen('pagehide',()=>finish(trip,false,'pagehide'));
    progress(trip,0);layer.focus();
    try{options.onStart?.({target,origin,profile:trip.profile});}
    catch(error){finish(trip,false,'start-error',error);return true;}
    if(job!==trip)return true;
    emit('box:travelstart',{target,origin,profile:trip.profile});
    if(job!==trip)return true;
    if(!trip.waitForAssets)beginMotion(trip,duration);
    trip.timeoutTimer=root.setTimeout(()=>finish(trip,false,'timeout',new Error('场景资源加载超时')),timeout);
    Promise.all([...assets.map(src=>preload(trip,src)),...(root.BoxScenes?.prepare?[root.BoxScenes.prepare(target).then(()=>true)]:[])]).then(results=>{
      if(job!==trip)return;
      if(results.some(ok=>!ok)){finish(trip,false,'preload-error',trip.preloadError);return;}
      trip.preloaded=true;root.clearTimeout(trip.timeoutTimer);
      if(trip.waitForAssets&&currentScene()!==trip.origin){finish(trip,false,'scenechanged');return;}
      beginMotion(trip,duration);
      attemptCommit(trip);
    },error=>finish(trip,false,'preload-error',error));
    return true;
  }
  const api={travel,cancel,profiles,resolve(target){return Object.prototype.hasOwnProperty.call(profiles,target)?target:'default';},get active(){return !!job;}};
  root.BoxTravel=api;
})(globalThis);
