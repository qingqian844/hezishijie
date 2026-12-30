/* Original avatar.swf body vectors and hats share one observable action clock.
   Only the source foot GIF remains independent for original dance morphs. */
(function(root){
  'use strict';
  const states=new WeakMap(),active=new Set();
  const parts=['stroke','color','foot'];
  const sitParts=['foot','color','out'],svgNS='http://www.w3.org/2000/svg';
  let sequence=Date.now(),sitBankPromise=null,poseBankPromise=null,sitObserver=null;
  // 盒报 103 提到摩羯座的舞蹈星图。沿用原舞点，星图及 96 帧时长为本机示意。
  function hideChart(state){
    const chart=state?.chart;if(!chart)return;
    state.chart=null;chart.observer?.disconnect();clearTimeout(chart.timer);chart.node?.remove();
  }
  function prepareChart(sprite,state){
    if(state.kind!=='dance'||(sprite.id!=='move'&&!sprite.classList.contains('remote-avatar')))return;
    const wear=sprite.querySelector('.wearBox');
    if(wear?.dataset.localHat!=='10358')return;
    const chart=state.chart={wear,epoch:root.BoxOnline?.sceneEpoch};
    // Repainting the same hat is harmless, but removing and re-donning it
    // between two animation frames still ends this particular performance.
    if(root.MutationObserver){
      chart.observer=new root.MutationObserver(changes=>{
        if(wear.dataset.localHat!=='10358'||changes.some(row=>row.oldValue!=='10358'))hideChart(state);
      });
      chart.observer.observe(wear,{attributes:true,attributeOldValue:true,attributeFilter:['data-local-hat']});
    }
  }
  function showChart(sprite,state){
    const chart=state.chart;if(!chart)return;
    const node=chart.node=document.createElement('span'),pos=root.getComputedStyle(sprite);
    node.className='capricorn-chart';node.setAttribute('role','img');
    node.setAttribute('aria-label','摩羯座 · 羊头鱼尾星图（本机示意）');
    node.textContent='摩羯座星图 · 本机示意';
    // The 1024 × 630 stage scales around the feet (25,65). In the back
    // row place the sky beside the dancer, clear of the hat and top HUD.
    const x=parseFloat(pos.left),y=parseFloat(pos.top),beside=y<270;
    node.style.left=(beside?(x<487?93:-263):Math.max(40-x,Math.min(-85,764-x)))+'px';
    node.style.top=(beside?Math.max(75-y,-60):-214)+'px';
    node.style.setProperty('--chart-time',chart.duration+'ms');
    sprite.appendChild(node);
    chart.timer=setTimeout(()=>hideChart(state),chart.duration);
  }
  for(const event of ['box:scenechanged','box:logout']){
    root.addEventListener(event,()=>{for(const sprite of active)hideChart(states.get(sprite));});
  }
  function stop(sprite){
    if(!sprite)return;
    const state=states.get(sprite);
    if(state){
      states.delete(sprite);clearTimeout(state.timer);hideChart(state);
      if(state.raf)root.cancelAnimationFrame(state.raf);
      for(const cancel of state.cancelLoads)cancel();
      state.cancelLoads.length=0;
    }
    active.delete(sprite);
    sprite.querySelectorAll('.native-dance-animation,.native-greet-animation,.native-action-body-animation,.native-sit-body-animation,.native-sit-foot-animation,.capricorn-chart').forEach(node=>node.remove());
    sprite.classList.remove('dancing','greeting','sitting');
  }
  function tint(sprite,skin){
    const state=states.get(sprite);
    if(state)state.skin=skin||'lightblue';
    sprite?.querySelectorAll('.native-sit-body-animation .native-avatar-skin,.native-action-body-animation .native-avatar-skin').forEach(node=>{node.style.fill=state?.skin||skin||'lightblue';});
  }
  function load(url,state){
    return new Promise(resolve=>{
      const image=new Image();let settled=false;
      function finish(ok){
        if(settled)return;settled=true;image.onload=image.onerror=null;resolve(ok);
      }
      state.cancelLoads.push(()=>finish(false));
      image.onload=()=>finish(true);image.onerror=()=>finish(false);image.src=url;
    });
  }
  function cancellable(promise,state){
    return new Promise(resolve=>{state.cancelLoads.push(()=>resolve(null));promise.then(resolve,()=>resolve(null));});
  }
  function validAnchors(value){return Array.isArray(value)&&value.length===3&&value.every(point=>Array.isArray(point)&&point.length===2&&point.every(Number.isFinite));}
  function validClip(value){return typeof value==='string'&&value.startsWith('M')&&/^[MLZ\d.,+\-\sEe]+$/.test(value);}
  function freezeAnchors(value){value.forEach(Object.freeze);return Object.freeze(value);}
  function loadPoseBank(){
    if(!poseBankPromise)poseBankPromise=root.fetch('/legacy/UI/avatar/native/action-poses.json',{credentials:'same-origin'}).then(response=>{
      if(!response.ok)throw new Error('Native action poses unavailable');return response.json();
    }).then(bank=>{
      if(bank?.schemaVersion!==1||bank.sourceFrameRate!==12||bank.registration?.[0]!==26.5||bank.registration?.[1]!==56||!bank.shapes||bank.sit?.length!==8)throw new Error('Invalid native action pose bank');
      for(const [key,markup] of Object.entries(bank.shapes))if(!/^(color|out)\d+$/.test(key)||typeof markup!=='string'||!/<path(?:\s|>)/.test(markup)||/<\/?[A-Za-z_][\w.-]*:/.test(markup)||[...markup.matchAll(/<\/?\s*([A-Za-z_][\w:.-]*)/g)].some(match=>!['g','path'].includes(match[1])))throw new Error('Invalid native body shape');
      for(const [kind,count] of [['greet',77],['dance',246]]){
        const entry=bank.actions?.[kind];
        if(entry?.direction!==3||entry.frameMs!==80||entry.loop!==true||entry.frames?.length!==count)throw new Error('Incomplete native action clock');
        for(const frame of entry.frames){
          if(!validAnchors(frame.anchors)||!validClip(frame.bodyClip))throw new Error('Invalid native action head pose');freezeAnchors(frame.anchors);
          for(const part of ['color','out'])if(!Array.isArray(frame[part])||!frame[part].length||frame[part].some(place=>!bank.shapes[place.shape]||!place.shape.startsWith(part)||!Array.isArray(place.matrix)||place.matrix.length!==6||!place.matrix.every(Number.isFinite)))throw new Error('Invalid native action placement');
        }
      }
      for(let direction=0;direction<8;direction++){
        const entry=bank.sit.find(row=>row.direction===direction);
        if(entry?.anchors?.length!==(direction===3?17:23)||entry.anchors.some(points=>!validAnchors(points))||entry.bodyClips?.length!==entry.anchors.length||entry.bodyClips.some(value=>!validClip(value)))throw new Error('Incomplete native sitting head poses');entry.anchors.forEach(freezeAnchors);
      }
      return bank;
    }).catch(error=>{poseBankPromise=null;throw error;});return poseBankPromise;
  }
  function mountAction(sprite,state){
    const box=sprite.querySelector('.box');if(!box)return false;
    const previous=state.nodes;
    if(previous?.body.parentNode===box&&previous.foot.parentNode===sprite&&previous.color.isConnected&&previous.out.isConnected)return true;
    previous?.body.remove();previous?.foot.remove();
    const body=sitLayer('svg','native-action-body-animation native-'+state.kind+'-body-animation');body.setAttribute('viewBox','0 0 53 53');body.setAttribute('aria-hidden','true');
    const registration=sitLayer('g','native-action-registration');registration.setAttribute('transform','translate('+state.bank.registration.join(' ')+')');
    const color=sitLayer('g','native-action-color-frame'),out=sitLayer('g','native-action-out-frame');registration.appendChild(color);registration.appendChild(out);body.appendChild(registration);
    const foot=document.createElement('div');foot.className=state.kind+'GifAni gifAni native-'+state.kind+'-animation';foot.setAttribute('aria-hidden','true');
    // Empty source-sized spacers keep the original foot registration while
    // explicitly suppressing both old body GIF background images.
    parts.forEach(part=>{const node=document.createElement('div');node.className='gif'+part[0].toUpperCase()+part.slice(1);node.style.backgroundImage=part==='foot'?'url("'+state.footUrl+'")':'none';foot.appendChild(node);});
    box.appendChild(body);sprite.appendChild(foot);state.nodes={body,foot,color,out};state.frameIndex=-1;sprite.classList.add(state.kind==='greet'?'greeting':'dancing');return true;
  }
  function drawAction(sprite,state,time=Date.now()){
    if(states.get(sprite)!==state)return false;
    if(!sprite.isConnected||!mountAction(sprite,state)){stop(sprite);return false;}
    const chart=state.chart;
    if(chart&&(!chart.wear.isConnected||chart.wear.dataset.localHat!=='10358'||
        chart.epoch!==root.BoxOnline?.sceneEpoch||sprite.classList.contains('moving')||
        time-state.startedAt>=chart.duration))hideChart(state);
    const index=Math.floor(Math.max(0,time-state.startedAt)/state.entry.frameMs)%state.entry.frames.length;
    if(state.frameIndex!==index){
      const frame=state.entry.frames[index];
      for(const part of ['color','out'])state.nodes[part].innerHTML=frame[part].map(place=>'<g transform="matrix('+place.matrix.join(' ')+')">'+state.bank.shapes[place.shape]+'</g>').join('');
      state.frameIndex=index;state.nodes.body.dataset.frame=String(index);tint(sprite,state.skin);
    }
    return true;
  }
  function animateAction(sprite,state){
    if(state.raf||states.get(sprite)!==state)return;
    state.raf=root.requestAnimationFrame(()=>{state.raf=0;if(drawAction(sprite,state))animateAction(sprite,state);});
  }
  async function play(sprite,skin,kind){
    if(!sprite)return false;stop(sprite);
    const state={kind,direction:3,skin:skin||'lightblue',cancelLoads:[],timer:null,raf:0,bank:null,nodes:null,frameIndex:-1};
    prepareChart(sprite,state);
    state.footUrl='/legacy/wear/avatar/gifAni/foot_'+kind+'.gif?'+kind+'='+ ++sequence;
    states.set(sprite,state);active.add(sprite);watchSits();
    const [bank,footReady]=await Promise.all([cancellable(loadPoseBank(),state),load(state.footUrl,state)]);
    if(states.get(sprite)!==state)return false;state.cancelLoads.length=0;
    if(!bank||!footReady||!sprite.isConnected){stop(sprite);return false;}
    state.bank=bank;state.entry=bank.actions[kind];state.startedAt=Date.now();
    if(state.chart)state.chart.duration=96*state.entry.frameMs;
    if(!drawAction(sprite,state))return false;showChart(sprite,state);animateAction(sprite,state);
    state.timer=setTimeout(()=>{if(states.get(sprite)===state)stop(sprite);},600000);return true;
  }
  function dance(sprite,skin){return play(sprite,skin,'dance');}
  function greet(sprite,skin){return play(sprite,skin,'greet');}
  function loadSitBank(){
    if(!sitBankPromise)sitBankPromise=root.fetch('/legacy/UI/avatar/native/sit-directions.json',{credentials:'same-origin'}).then(response=>{
      if(!response.ok)throw new Error('Native sit bank unavailable');
      return response.json();
    }).then(bank=>{
      // Do not hide standing geometry until all eight three-layer timelines
      // are ready. The source registration is shared with standing/walking.
      if(bank?.schemaVersion!==1||bank.frameRate!==12||bank.registration?.[0]!==26.5||bank.registration?.[1]!==56||bank.directions?.length!==8)throw new Error('Invalid native sit bank');
      for(let direction=0;direction<8;direction++){
        const entry=bank.directions.find(row=>row.direction===direction);
        if(!entry||sitParts.some(part=>!Array.isArray(entry.layers?.[part]?.frames)||entry.layers[part].frames.length!==(direction===3&&part!=='foot'?17:23)||entry.layers[part].frames.some(frame=>typeof frame!=='string'||!frame)))throw new Error('Incomplete native sit timeline');
      }
      return bank;
    }).catch(error=>{sitBankPromise=null;throw error;});
    return sitBankPromise;
  }
  function sitLayer(tag,cls){
    const node=document.createElementNS(svgNS,tag);node.setAttribute('class',cls);return node;
  }
  function mountSit(sprite,state){
    const box=sprite.querySelector('.box'),foot=sprite.querySelector('.foot');
    if(!box||!foot)return false;
    const previous=state.nodes;
    if(previous?.body.parentNode===box&&previous.foot.parentNode===foot&&previous.color.isConnected&&previous.out.isConnected&&previous.footFrame.isConnected)return true;
    previous?.body.remove();previous?.foot.remove();
    const body=sitLayer('svg','native-sit-body-animation'),footer=sitLayer('svg','native-sit-foot-animation');
    for(const node of [body,footer]){node.setAttribute('viewBox','0 0 53 53');node.setAttribute('aria-hidden','true');}
    const registration='translate('+state.bank.registration.join(' ')+')';
    const bodyRoot=sitLayer('g','native-sit-registration'),footRoot=sitLayer('g','native-sit-registration');
    bodyRoot.setAttribute('transform',registration);footRoot.setAttribute('transform',registration);
    const color=sitLayer('g','native-sit-color-frame'),out=sitLayer('g','native-sit-out-frame'),footFrame=sitLayer('g','native-sit-foot-frame');
    bodyRoot.appendChild(color);bodyRoot.appendChild(out);footRoot.appendChild(footFrame);
    body.appendChild(bodyRoot);footer.appendChild(footRoot);
    // Keep existing body banks and the foot placeholder in flow. Outfit body
    // visibility, names and selection rings keep their established anchors.
    box.appendChild(body);foot.appendChild(footer);
    state.nodes={body,foot:footer,color,out,footFrame};state.frameIndex=-1;
    sprite.classList.add('sitting');
    return true;
  }
  function drawSit(sprite,state,time=Date.now()){
    if(states.get(sprite)!==state)return false;
    if(!sprite.isConnected){stop(sprite);return false;}
    if(!mountSit(sprite,state)){stop(sprite);return false;}
    const elapsed=Math.max(0,time-state.startedAt),frame=Math.floor(elapsed*state.bank.frameRate/1000);
    let unfinished=false,changed=false;
    for(const part of sitParts){
      const frames=state.entry.layers[part].frames,index=Math.min(frame,frames.length-1),node=state.nodes[part==='foot'?'footFrame':part];
      if(node.dataset.frame!==String(index)){node.innerHTML=frames[index];node.dataset.frame=String(index);changed=true;}
      if(index<frames.length-1)unfinished=true;
    }
    state.frameIndex=Math.min(frame,state.headEntry.anchors.length-1);state.nodes.body.dataset.frame=String(state.frameIndex);
    if(changed)tint(sprite,state.skin);
    return unfinished;
  }
  function animateSit(sprite,state){
    if(state.raf||states.get(sprite)!==state)return;
    state.raf=root.requestAnimationFrame(()=>{
      state.raf=0;
      if(drawSit(sprite,state))animateSit(sprite,state);
    });
  }
  function watchSits(){
    if(sitObserver||!root.MutationObserver||!document.documentElement)return;
    sitObserver=new root.MutationObserver(()=>{
      for(const sprite of [...active]){
        const state=states.get(sprite);
        if(!sprite.isConnected){stop(sprite);continue;}
        if(state?.bank){if(state.kind==='sit'){if(drawSit(sprite,state))animateSit(sprite,state);}else if(drawAction(sprite,state))animateAction(sprite,state);}
      }
      // Realtime clones carry DOM nodes, never the owner's WeakMap state.
      document.querySelectorAll('.sprite.sitting,.sprite.dancing,.sprite.greeting').forEach(sprite=>{if(!states.has(sprite))stop(sprite);});
    });
    sitObserver.observe(document.documentElement,{subtree:true,childList:true});
  }
  function sit(sprite,skin,direction,options={}){
    if(!sprite)return Promise.resolve(false);
    const requested=Number(direction),current=Number(sprite.dataset.dir);
    const dir=Number.isInteger(requested)&&requested>=0&&requested<8?requested:Number.isInteger(current)&&current>=0&&current<8?current:3;
    const startedAt=Number.isFinite(options.startedAt)?options.startedAt:Date.now(),previous=states.get(sprite);
    if(previous?.kind==='sit'&&previous.direction===dir&&previous.startedAt===startedAt){
      tint(sprite,skin);if(previous.bank&&drawSit(sprite,previous))animateSit(sprite,previous);return states.get(sprite)===previous?previous.promise:Promise.resolve(false);
    }
    stop(sprite);
    const state={kind:'sit',direction:dir,startedAt,skin:skin||'lightblue',cancelLoads:[],timer:null,raf:0,bank:null,nodes:null};
    states.set(sprite,state);active.add(sprite);watchSits();
    sprite.dataset.dir=String(dir);sprite.classList.remove('moving','walkani');
    // Cancellation settles this performance immediately; the shared bank can
    // finish caching for a later avatar without reviving this state.
    state.promise=new Promise(resolve=>{
      state.cancelLoads.push(()=>resolve(null));Promise.all([loadSitBank(),loadPoseBank()]).then(resolve,()=>resolve(null));
    }).then(banks=>{
      if(states.get(sprite)!==state)return false;
      state.cancelLoads.length=0;
      if(!banks||!sprite.isConnected){stop(sprite);return false;}
      state.bank=banks[0];state.entry=state.bank.directions.find(row=>row.direction===dir);state.headEntry=banks[1].sit.find(row=>row.direction===dir);
      if(drawSit(sprite,state))animateSit(sprite,state);
      return states.get(sprite)===state;
    });
    return state.promise;
  }
  function getPose(sprite){
    const state=states.get(sprite);
    if(state?.kind==='sit'&&!sprite.isConnected){stop(sprite);return null;}
    return state?.kind==='sit'?Object.freeze({kind:'sit',direction:state.direction,startedAt:state.startedAt}):null;
  }
  // time uses Date.now() epoch milliseconds; rendering first guarantees the
  // returned head points and displayed body are the same frame even when the
  // geometry renderer's RAF callback runs before this action's RAF callback.
  function getHeadPose(sprite,time=Date.now()){
    const state=states.get(sprite);if(!state?.bank)return null;
    if(!Number.isFinite(time))time=Date.now();
    if(state.kind==='sit')drawSit(sprite,state,time);else drawAction(sprite,state,time);
    if(states.get(sprite)!==state||state.frameIndex<0)return null;
    const anchors=state.kind==='sit'?state.headEntry.anchors[state.frameIndex]:state.entry.frames[state.frameIndex].anchors;
    const bodyClip=state.kind==='sit'?state.headEntry.bodyClips[state.frameIndex]:state.entry.frames[state.frameIndex].bodyClip;
    return Object.freeze({kind:state.kind,headSettled:state.kind==='sit'&&state.frameIndex===state.headEntry.anchors.length-1,direction:state.direction,frameIndex:state.frameIndex,anchors,bodyClip,startedAt:state.startedAt,registration:Object.freeze([26.5,56])});
  }
  root.addEventListener('pagehide',()=>{for(const sprite of [...active])stop(sprite);sitObserver?.disconnect();sitObserver=null;});
  root.BoxAvatarActions={dance,greet,sit,getPose,getHeadPose,stop,tint};
})(window);
