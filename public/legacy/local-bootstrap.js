(function(){
  'use strict';
  var profile=null,missionHint=null,initialized=false,pending=null;
  function loadGame(){
    return new Promise(function(resolve,reject){
      var script=document.createElement('script'),timer=setTimeout(function(){finish(new Error('游戏程序载入超时'));},60000);
      function finish(error){clearTimeout(timer);script.onload=script.onerror=null;if(error){script.remove();reject(error);}else resolve();}
      script.src='local-game.js?v=video-377';script.onload=function(){finish(window.BoxGame?null:new Error('游戏程序未能启动'));};
      script.onerror=function(){finish(new Error('游戏程序载入失败'));};document.body.appendChild(script);
    });
  }
  // Only private homes need the garden artwork and interactions. Keep the
  // main preload small and never block scene entry on an optional prop.
  var yardStyle=null,yardScript=null;
  function loadYard(){
    if(!['home','mushroom1','garden1','bear1','strawberry1'].includes(window.BoxScenes?.current))return;
    function ready(){if(yardStyle?.sheet&&window.BoxYard){
      window.removeEventListener('box:scenechanged',loadYard);
      window.BoxYard.init();
    }}
    if(!yardStyle){
      yardStyle=document.createElement('link');yardStyle.rel='stylesheet';yardStyle.href='local-yard.css?v=video-127';
      yardStyle.onload=ready;yardStyle.onerror=()=>{yardStyle.remove();yardStyle=null;};
      document.head.appendChild(yardStyle);
    }
    if(!yardScript){
      yardScript=document.createElement('script');yardScript.src='local-yard.js?v=video-190';
      yardScript.onload=ready;yardScript.onerror=()=>{yardScript.remove();yardScript=null;};
      document.body.appendChild(yardScript);
    }
  }
  function firstSceneReady(){
    var image=document.getElementById('mapPic');
    if(!window.BoxScenes?.current||!image?.getAttribute('src'))return Promise.reject(new Error('场景尚未准备好'));
    if(image.complete&&!image.naturalWidth){
      var retryURL=new URL(image.getAttribute('src'),document.baseURI);
      retryURL.searchParams.set('loadingRetry',String(Date.now()));image.src=retryURL.href;
    }
    return new Promise(function(resolve,reject){
      var timer=setTimeout(function(){finish(new Error('场景图片载入超时'));},60000),settled=false,generation=0,observer=null;
      function finish(error){if(settled)return;settled=true;clearTimeout(timer);observer?.disconnect();image.removeEventListener('load',loaded);image.removeEventListener('error',failed);window.removeEventListener('pagehide',aborted);error?reject(error):resolve();}
      function changed(){generation++;if(!settled&&image.complete)loaded();}
      function current(token,src){
        if(settled)return false;
        // A cached replacement may complete before its mutation callback runs.
        if(observer?.takeRecords().length){changed();return false;}
        return token===generation&&src===image.getAttribute('src')&&image.complete;
      }
      function loaded(){
        if(settled||!image.complete)return;
        var token=++generation,src=image.getAttribute('src');
        if(!image.naturalWidth){failed();return;}
        if(typeof image.decode==='function')image.decode().then(function(){if(current(token,src))finish();},function(){if(current(token,src))failed();});
        else finish();
      }
      function failed(){finish(new Error('场景图片载入失败'));}
      function aborted(){finish(new Error('页面已关闭'));}
      if(typeof window.MutationObserver==='function'){
        observer=new window.MutationObserver(changed);observer.observe(image,{attributes:true,attributeFilter:['src']});
      }
      image.addEventListener('load',loaded);image.addEventListener('error',failed);window.addEventListener('pagehide',aborted,{once:true});
      if(image.complete)loaded();
    });
  }
  function initialize(){
    window.BoxMissions?.init({profile:profile,missionHint,getProfile:()=>window.BoxGame.profile,onNavigate:id=>window.BoxScenes.load(id)});
    window.BoxTheater?.init({profile:profile,closePanels:()=>window.BoxGame.closePanels(),stop:()=>window.BoxGame.stop()});window.BoxTimedEvents?.init({profile:profile});
    window.BoxKnowledge?.init({openBoard:()=>window.BoxGame.openKnowledgeBoard(),openMoon:()=>window.BoxGame.openMoonTrail(),getProfile:()=>BoxAPI.getProfile(),loadQuestion:()=>BoxAPI.request('/api/knowledge'),submitAnswer:body=>BoxAPI.request('/api/knowledge/answer',{method:'POST',body}),stopMovement:()=>{window.BoxGame.closePanels();window.BoxGame.stop();},container:document.getElementById('mapContainer')});
    window.BoxKnowledge?.mountEntry(document.getElementById('mapContainer'));
    window.BoxPost?.init({profile:profile,closePanels:()=>window.BoxGame.closePanels(),stop:()=>window.BoxGame.stop(),container:document.getElementById('mapContainer')});
    window.BoxSpiritLearning?.init({profile:profile,stopMovement:()=>{window.BoxGame.closePanels();window.BoxGame.stop();}});
    window.BoxSpiritChat?.init({stopMovement:()=>window.BoxGame.stop()});
    // Preparation alone must not start listeners or read a different scene.
    // After the first matching commit the module handles subsequent changes.
    function enterField(){
      const field=window.BoxStationInteractions;
      if(!field?.supports(window.BoxScenes?.current))return;
      field.init({container:document.getElementById('mapContainer')});
      window.removeEventListener('box:scenechanged',enterField);
    }
    window.addEventListener('box:scenechanged',enterField);
    enterField();
    window.BoxGarageGrowth?.init({profile:profile,applyProfile:p=>BoxAPI.adopt(p),onOpenTransport:()=>window.BoxCompanions.openGarage(),stopMovement:()=>window.BoxGame.stop()});
    window.BoxGaragePK?.init({profile:profile});
    window.BoxGarageWorkshop?.init({profile:profile});
    function enterMarket(){
      if(!/^shichang(?:0[1-9]|[1-4]\d|50)?$/.test(window.BoxScenes?.current||profile.scene))return;
      window.BoxFleaMarket?.init({profile:window.BoxAPI?.getProfile?.()||profile,closePanels:()=>window.BoxGame.closePanels(),stopMovement:()=>window.BoxGame.stop()});
    }
    window.addEventListener('box:scenechanged',enterMarket);
    enterMarket();
    // Script preloads can outlive a cancelled trip. Only start each desk
    // on the first committed visit and use that visit's current profile.
    function firstVisit(rooms,key,options){
      function enter(){
        const api=window[key];
        if(!api?.init||!rooms.includes(window.BoxScenes?.current))return;
        window.removeEventListener('box:scenechanged',enter);
        // Catalogues are optional prefetch. Opening the desk retries them
        // and displays errors; nothing is written on entry.
        Promise.resolve(api.init({...options,profile:window.BoxAPI?.getProfile?.()||profile})).catch(()=>{});
      }
      window.addEventListener('box:scenechanged',enter);
      enter();
    }
    firstVisit(['home','homeEarly'],'BoxDream');
    firstVisit(['ranch'],'BoxOath');
    firstVisit(['5'],'BoxBirth',{getRecord:()=>BoxAPI.request('/api/citizen/birth',{method:'GET',adoptProfile:false}),closePanels:()=>window.BoxGame.closePanels(),stop:()=>window.BoxGame.stop(),container:document.getElementById('mapContainer')});
    firstVisit(['10','peanutplanet'],'BoxGalaxyParts');
    firstVisit(['bank','peanutmine','10'],'BoxMining');
    window.BoxCraft?.init({closePanels:()=>window.BoxGame.closePanels(),stop:()=>window.BoxGame.stop(),container:document.getElementById('mapContainer')});
    window.BoxHomeVisitors?.mountEntry({container:document.getElementById('mapContainer')});
    window.BoxCinema?.init({openArchive:()=>window.BoxGame.openNewsArchive(),closePanels:()=>window.BoxGame.closePanels(),stop:()=>window.BoxGame.stop()});
    window.BoxOnline.start({profile:profile});window.addEventListener('box:scenechanged',loadYard);loadYard();initialized=true;
  }
  async function boot(){
    if(!window.BoxGame){
      profile=await BoxAPI.requireSession();
      const citizen=await BoxAPI.request('/api/missions');profile=citizen.profile;missionHint=citizen.missions;
      await window.BoxSocial?.init({profile:profile});await window.BoxPrivateChat?.init({profile:profile});
      window.BoxTeams?.init({onVisit:async room=>{window.BoxGame?.stop();return await window.BoxScenes.navigate(room.scene);}});
      if(['tang','hmos'].includes(profile.scene)){
        try{await window.BoxTeams.restoreRoom(profile,{enter:false});}
        catch{profile={...profile,scene:'home',visitOwner:profile.account};delete profile.visitTeamId;BoxAPI.adopt(profile);}
      }
      if(window.BoxSceneLoading?.prepareStyles)await window.BoxSceneLoading.prepareStyles(profile.scene);
      await loadGame();
    }
    if(!initialized)initialize();
    await firstSceneReady();
  }
  function prepare(){
    if(!pending)pending=boot().catch(function(error){pending=null;if(error.status===401){error.code='AUTH_REQUIRED';if(!window.BoxMobile?.navigate('/legacy/login.html'))window.top.location.replace('/legacy/login.html');}throw error;});
    return pending;
  }
  var fallback=document.getElementById('gameBootFallback');
  if(!window.BoxLoading){
    fallback.textContent='加载程序暂时不可用，请刷新后重试。';fallback.setAttribute('role','alert');
    var retry=document.createElement('button');retry.textContent='重新载入';retry.onclick=function(){location.reload();};
    var login=document.createElement('a');login.href='login.html';login.target='_top';login.textContent='返回登录';login.onclick=function(event){if(window.BoxMobile?.navigate('/legacy/login.html'))event.preventDefault();};fallback.append(retry,login);return;
  }
  // Authentication begins immediately, including when a protected preload fails.
  // The cover and retries share this work instead of starting duplicate sockets.
  prepare().catch(function(){});fallback.hidden=true;
  // The document has already loaded its scripts/styles. Do not refetch the
  // whole login preload here; this cover waits for actual startup and map decode.
  window.BoxLoading.run({container:document.body,assets:[],prepare:prepare,
    onComplete:function(){document.body.classList.remove('box-game-booting');fallback.remove();window.BoxMusicWeek?.start();}
  }).catch(function(){fallback.hidden=false;fallback.textContent='加载程序暂时不可用，请刷新后重试。';});
})();
