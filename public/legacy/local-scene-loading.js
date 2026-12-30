/* Prepare and retain decoded room artwork before the synchronous scene commit. */
(function(root){
  'use strict';
  const inputs=['pointerdown','pointerup','click','dblclick','mousedown','mouseup','touchstart','touchend','wheel','keydown','keyup'];
  // Keep per-scene CSS in the original cascade slots. The dock and the
  // cabin share one request, as do the mine and the sales counter.
  const styles=new Map();
  const marketRooms=['shichang',...Array.from({length:50},(_,n)=>'shichang'+String(n+1).padStart(2,'0'))];
  const shrines=['spriteTrial','trialFire','trialWater','trialWood','trialThunder','trialCave'];
  const mirrorRooms=['mirrorWest','mirrorPark','mirrorEast','mirrorWetland','mirrorBeach','reverseBlackHole','mirrorOasis','mirrorDitch','mirrorVolcano'];
  const galaxyRooms=['10','peanutplanet','gamehall','coffee','ranch','inn','colaShip','spaceStation'];
  const fieldRooms=['1','5','6','7','10','ballRoom','book','treeHouse','peanutplanet','gamehall','stonehenge','nongshe','pyramid','square','beach'];
  const groups=[
    {rooms:['4','5','square'],id:'starRain',title:'星星雨',files:['local-star-rain.css?v=video-503']},
    {rooms:fieldRooms,id:'field',title:'物件互动',files:['local-station-interactions.css?v=video-704']},
    {rooms:['spiritRoom',...shrines],id:'sanctuary',title:'精灵试炼',files:['local-sanctuary.css?v=video-710']},
    {rooms:mirrorRooms,id:'mirror',title:'反转世界',files:['local-mirror.css?v=video-282']},
    {rooms:['towerHall',...Array.from({length:8},(_,i)=>'tower'+(2+i)+'F')],id:'tower',title:'使命之塔',files:['local-tower.css?v=video-362']},
    {rooms:marketRooms,id:'flea',title:'跳蚤市场',files:['local-flea.css?v=video-229']},
    {rooms:marketRooms,id:'fleaMarket',title:'摊位',files:['local-flea-market.css?v=video-229']},
    {rooms:['ranch'],id:'oath',title:'桃园结义',files:['local-oath.css?v=video-43']},
    {rooms:['home','homeEarly'],id:'dream',title:'梦想之藤',files:['local-dream.css?v=video-713']},
    {rooms:['home','homeEarly'],id:'welcome',title:'欢迎回家',files:['local-home-welcome.css?v=video-59']},
    {rooms:['home','homeEarly','farm','mushroom1','garden1','bear1','strawberry1'],id:'visitors',title:'访客',files:['local-home-visitors.css?v=video-219']},
    {rooms:['book'],id:'library',title:'图书馆',files:['local-library.css?v=video-237']},
    {rooms:['home','homeEarly','mushroom1','garden1','bear1','strawberry1'],id:'home',title:'小家',files:['local-home.css?v=video-671']},
    {rooms:['2'],id:'sundaes',title:'精灵雪糕铺',files:['local-spirit-sundaes.css?v=video-371']},
    {rooms:['spiritRoom'],id:'gym',title:'精灵锻炼',files:['local-spirit-gym.css?v=video-577']},
    {rooms:['spiritRoom'],id:'classroom',title:'精灵教室',files:['local-spirit-classroom.css?v=video-575']},
    {rooms:['farm','spiritRoom'],id:'brewing',title:'精灵配方',files:['local-spirit-brewing.css?v=video-585']},
    {rooms:['farm'],id:'farm',title:'农场',files:['local-farm.css?v=video-711','local-farm-flip.css?v=video-714','local-farm-guide.css?v=video-36','local-farm-delivery.css?v=video-392']},
    {rooms:['dinosaur'],id:'islandSleep',title:'沉睡器',files:['local-island-sleep.css?v=video-453']},
    {rooms:['matou','dada'],id:'voyage',title:'航海',files:['local-voyage.css?v=video-98']},
    {rooms:['8','6','beach','snowMount','tribe','volcano','dinosaur','ditch','stonehenge','boomzone','hmos','mosNest',...Array.from({length:12},(_,i)=>'mos'+String(i+1).padStart(2,'0'))],id:'worldBattle',title:'场景活动',files:['local-world-battles.css?v=video-542']},
    {rooms:['7','square','volcano','ditch','beach','blackHole','boxSchool','illusionSwamp','gravelDesert','deepSea','lightyear','midao','meditationRoom','leitai','jurassicForest','6','pyramid','termitarium'],id:'expeditions',title:'隐卫探险',files:['local-expeditions.css?v=video-431']},
    {rooms:['8','ditch','inn','divingroom','colaShip','ballRoom'],id:'dive',title:'海底世界',files:['local-dive.css?v=video-697']},
    {rooms:['5'],id:'birth',title:'出生证',files:['local-birth-certificate.css?v=video-84']},
    {rooms:['oasis'],id:'oasisFinds',title:'绿洲拾旧货',files:['local-oasis-finds.css?v=video-709']},
    {rooms:galaxyRooms,id:'galaxyParts',title:'银河七号',files:['local-galaxy-parts.css?v=video-52']},
    {rooms:['peanutmine','bank'],id:'mining',title:'矿石',files:['local-mining.css?v=video-134']},
    // The bag can show the collection without travelling or loading the
    // workshop/PK panels. The three links keep their individual cascade slots.
    {rooms:['garage','garageInventory'],id:'garageGrowth',title:'我的赛车',files:['local-garage-growth.css?v=video-687']},
    {rooms:['garage'],id:'garagePK',title:'赛车对战',files:['local-garage-pk.css?v=video-573']},
    {rooms:['garage'],id:'garageWorkshop',title:'车库市场',files:['local-garage-workshop.css?v=video-529']}
  ];
  function prepareStyles(scene){return Promise.all(styleJobs(scene));}
  // First login, prepared travel and ordinary walks share this boundary.
  // A scene module only registers its mount function. It cannot start an
  // activity until applyScene commits the destination (which may be cancelled).
  const activities=new Map([
    ...shrines.map(id=>[id,['local-sanctuary.js?v=video-575','BoxSanctuary','精灵试炼']]),
    ...mirrorRooms.map(id=>[id,['local-mirror.js?v=video-282','BoxMirror','精灵回声']]),
    ['oasis',['local-oasis-finds.js?v=video-708','BoxOasisFinds','绿洲拾旧货']],
    ['lightyear',['local-lightyear.js?v=video-225','BoxLightyear','星印册']],
    ['book',['local-library.js?v=video-237','BoxLibrary','图书角']],
    ['newYearPlaza',['local-plaza.js?v=video-105','BoxPlaza','烟火大会']]
  ]),scripts=new Map();
  function initFarm(module){
    const profile=root.BoxAPI?.getProfile?.();
    module.init({profile,stopMovement:()=>{root.BoxGame.closePanels();root.BoxGame.stop();},onReward:()=>root.BoxFarm.refresh()});
    // Visiting someone else's farm may have been selected before this script arrived.
    module.setOwner?.(root.BoxFarm?.ownerAccount||'');
  }
  function styleJobs(scene){
    const jobs=groups.filter(g=>g.rooms.includes(scene)).flatMap(loadGroup);
    if(groups.some(g=>g.id==='home'&&g.rooms.includes(scene))&&root.document.getElementById('springWallsAnchor'))
      jobs.push(loadActivity('local-spring-walls.js?v=video-602','BoxSpringWalls','春日背景','tour'));
    if(marketRooms.includes(scene)&&root.document.getElementById('fleaStylesAnchor'))jobs.push(
      loadActivity('local-flea.js?v=video-229','BoxFlea','跳蚤市场','sceneChanged'),
      loadActivity('local-flea-market.js?v=video-229','BoxFleaMarket','摊位','init')
    );
    if(fieldRooms.includes(scene)&&root.document.getElementById('fieldStylesAnchor')){
      jobs.push(loadActivity('local-station-interactions.js?v=video-704','BoxStationInteractions','物件互动','init'));
    }
    if(groups.some(g=>g.id==='worldBattle'&&g.rooms.includes(scene))&&root.document.getElementById('worldBattleStylesAnchor'))
      jobs.push(loadActivity('local-world-battles.js?v=video-542','LocalWorldBattles','世界战斗','configure'));
    if((scene==='matou'||scene==='dada')&&root.document.getElementById('voyageStylesAnchor'))
      jobs.push(loadActivity('local-voyage.js?v=video-533','BoxVoyage','哒哒号','receive'));
    if(scene==='dinosaur'&&root.document.getElementById('islandSleepStylesAnchor'))
      jobs.push(loadActivity('local-island-sleep.js?v=video-453','BoxIslandSleep','沉睡器','open'));
    if(['4','5','square'].includes(scene)&&root.document.getElementById('starRainStylesAnchor'))
      jobs.push(loadActivity('local-star-rain.js?v=video-504','BoxStarRain','星星雨'));
    if(scene==='2'&&root.document.getElementById('sundaesStylesAnchor'))
      jobs.push(loadActivity('local-spirit-sundaes.js?v=video-371','BoxSundaes','精灵雪糕铺','open'));
    if(scene==='spiritRoom'&&root.document.getElementById('gymStylesAnchor'))
      jobs.push(loadActivity('local-spirit-gym.js?v=video-577','BoxSpiritGym','精灵锻炼','open'));
    if(scene==='spiritRoom'&&root.document.getElementById('classroomStylesAnchor'))
      jobs.push(loadActivity('local-spirit-classroom.js?v=video-575','BoxClassroom','精灵教室','open'));
    if((scene==='farm'||scene==='spiritRoom')&&root.document.getElementById('brewingStylesAnchor'))
      jobs.push(loadActivity('local-spirit-brewing.js?v=video-585','BoxBrewing','精灵配方','open'));
    if((scene==='garage'||scene==='garageInventory')&&root.document.getElementById('garageActivitiesAnchor')){
      jobs.push(loadActivity('local-garage-growth.js?v=video-687','BoxGarageGrowth','我的赛车','init'));
      if(scene==='garage')jobs.push(
        loadActivity('local-garage-pk.js?v=video-573','BoxGaragePK','赛车对战','init'),
        loadActivity('local-garage-workshop.js?v=video-529','BoxGarageWorkshop','车库市场','init')
      );
    }
    if(scene==='farm'&&root.document.getElementById('farmActivitiesAnchor')){
      // The catalogue art is already available to the inventory. Do not
      // install farm input/listeners or shop logic before the first visit.
      const core=root.BoxFarm?Promise.resolve():Promise.all([
        loadActivity('local-farm-supplies.js?v=video-536','createFarmSupplies','农场工具',null),
        loadActivity('local-farm-prince.js?v=video-398','createFarmPrince','王子的使命',null),
        loadActivity('local-farm-center.js?v=video-711','createFarmSeedCenter','种子培育中心',null),
        loadActivity('local-farm-pollen.js?v=video-692','createFarmPollen','蝴蝶之家',null),
        loadActivity('local-farm-talent.js?v=video-528','createFarmTalent','达人种子大兑换',null),
        loadActivity('local-farm-fortune.js?v=video-531','createFarmFortune','财气到',null),
        loadActivity('local-farm-yam.js?v=video-571','createFarmYam','迷路的地瓜',null),
        loadActivity('local-farm-green.js?v=video-588','createFarmGreen','绿色小能手',null),
        loadActivity('local-farm-deer.js?v=video-536','createFarmDeer','麋鹿的心愿',null)
      ]).then(()=>loadActivity('local-farm.js?v=video-711','BoxFarm','农场','init'));
      const add=(src,key,title)=>Promise.all([loadActivity(src,key,title,'init'),core]).then(()=>initFarm(root[key]));
      jobs.push(add('local-farm-guide.js?v=video-36','BoxFarmGuide','农场攻略'),
        add('local-farm-delivery.js?v=video-392','BoxFarmDelivery','农场送货'),
        add('local-farm-flip.js?v=video-714','BoxFarmFlip','幸运格子'));
    }
    if(root.document.getElementById('homeNotesAnchor')&&groups.some(g=>g.id==='visitors'&&g.rooms.includes(scene)))
      jobs.push(loadActivity('local-home-notes.js?v=video-219','BoxHomeNotes','小家留言板','create'));
    if(root.document.getElementById('lifeActivitiesAnchor')){
      if(scene==='ranch')jobs.push(loadActivity('local-oath.js?v=video-238','BoxOath','桃园结义','init'));
      if(scene==='home'||scene==='homeEarly')jobs.push(loadActivity('local-dream.js?v=video-713','BoxDream','梦想之藤','init'));
    }
    if(root.document.getElementById('sceneCountersAnchor')){
      if(scene==='5')jobs.push(loadActivity('local-birth-certificate.js?v=video-212','BoxBirth','出生证','init'));
      if(galaxyRooms.includes(scene))jobs.push(loadActivity('local-galaxy-parts.js?v=video-473','BoxGalaxyParts','银河七号','init'));
      if(['bank','peanutmine','10'].includes(scene))jobs.push(loadActivity('local-mining.js?v=video-307','BoxMining','矿场','init'));
    }
    if(activities.has(scene))jobs.push(loadActivity(...activities.get(scene)));
    return jobs;
  }
  function loadActivity(src,key,name,method='mount'){
    const available=()=>method===null?typeof root[key]==='function':typeof root[key]?.[method]==='function';
    if(available())return Promise.resolve();
    if(scripts.has(src))return scripts.get(src);
    const script=root.document.createElement('script');
    const ready=new Promise((resolve,reject)=>{
      const timer=root.setTimeout(()=>finish(false),20000);
      function finish(ok){
        root.clearTimeout(timer);script.onload=script.onerror=null;
        if(ok&&available())return resolve();
        scripts.delete(src);script.remove();reject(new Error(name+'载入失败，请重试'));
      }
      script.onload=()=>finish(true);script.onerror=()=>finish(false);
    });
    scripts.set(src,ready);script.src=src;root.document.head.appendChild(script);
    return ready;
  }
  function loadGroup(group){
    const anchor=root.document.getElementById(group.id+'StylesAnchor');
    if(!anchor)return []; // other standalone hosts have their own CSS
    return group.files.map((href,i)=>{
      if(styles.has(href))return styles.get(href);
      const link=root.document.createElement('link');
      link.href=href;link.rel='stylesheet';link.dataset.sheetGroup=group.id;link.dataset.sheetIndex=String(i);
      const ready=new Promise((resolve,reject)=>{
        const timer=root.setTimeout(()=>finish(false),20000);
        function finish(ok){
          root.clearTimeout(timer);link.onload=link.onerror=null;
          if(ok)return resolve();
          link.remove();styles.delete(href);
          reject(new Error(group.title+'样式载入失败，请重试'));
        }
        link.onload=()=>finish(true);link.onerror=()=>finish(false);
      });
      styles.set(href,ready);
      const later=[...root.document.head.querySelectorAll('link[data-sheet-group]')]
        .find(other=>other.dataset.sheetGroup===group.id&&Number(other.dataset.sheetIndex)>i);
      root.document.head.insertBefore(link,later||anchor);
      return ready;
    });
  }
  function create(options){
    const cache=new Map(),document=root.document;
    let job=null,hidden=false,sequence=0;
    const context=()=>{const p=root.BoxAPI?.getProfile?.()||root.BoxGame?.profile;return {account:String(p?.account||''),server:String(p?.server??''),scene:String(options.current())};};
    const valid=trip=>!hidden&&job===trip&&JSON.stringify(context())===JSON.stringify(trip.context);
    function prune(){
      // Six decoded backgrounds, at most 48 MiB; pending loads are not evicted.
      let bytes=[...cache.values()].reduce((n,e)=>n+(e.bytes||0),0);
      for(const [src,e] of cache){if(cache.size<=6&&bytes<=48*1024*1024)break;if(!e.ready||job?.assets.includes(src)||e.url&&document.getElementById('mapPic')?.getAttribute('src')===e.url)continue;cache.delete(src);if(e.url)root.URL.revokeObjectURL(e.url);bytes-=e.bytes;}
    }
    function image(src){
      let entry=cache.get(src);
      if(entry){cache.delete(src);cache.set(src,entry);return entry;}
      const img=new root.Image();img.decoding='async';img.fetchPriority='auto';
      entry={img,ready:false,bytes:0};cache.set(src,entry);
      entry.promise=new Promise((resolve,reject)=>{
        const controller=root.AbortController?new root.AbortController():null;
        const timer=root.setTimeout(()=>{controller?.abort();done(new Error('场景图片载入超时'));},20000);let settled=false;
        function done(error){if(settled)return;settled=true;root.clearTimeout(timer);img.onload=img.onerror=null;if(error){if(cache.get(src)===entry)cache.delete(src);if(entry.url)root.URL.revokeObjectURL(entry.url);reject(error);}else{entry.ready=true;entry.bytes=(img.naturalWidth||0)*(img.naturalHeight||0)*4;resolve(img);prune();}}
        img.onerror=()=>done(new Error('场景图片载入失败'));
        img.onload=()=>{if(!img.naturalWidth){done(new Error('场景图片载入失败'));return;}if(typeof img.decode==='function')Promise.resolve().then(()=>img.decode()).then(()=>done(),done);else done();};
        // HTTP no-cache pages can otherwise revalidate the same image twice.
        // Keep its fetched bytes and decoded image under the same local URL.
        if(root.fetch&&root.URL?.createObjectURL)root.fetch(src,{signal:controller?.signal}).then(response=>{if(!response.ok)throw new Error('场景图片载入失败');return response.blob();}).then(blob=>{if(settled)return;entry.url=root.URL.createObjectURL(blob);img.src=entry.url;},done);
        else img.src=src;
      });
      return entry;
    }
    function imageJobs(assets){return [...new Set(assets.filter(Boolean))].map(src=>image(src).promise);}
    function prepare(assets){return Promise.all(imageJobs(assets));}
    function updateProgress(trip){
      if(job===trip&&trip.layer?.dataset.state!=='error')trip.cover?.progress(trip.done,trip.total);
    }
    function close(trip,result){
      if(job!==trip)return;
      job=null;root.clearTimeout(trip.showTimer);trip.off.forEach(off=>off());trip.cover?.dispose();trip.layer?.remove();
      if(trip.previousBusy===null)trip.container?.removeAttribute('aria-busy');else trip.container?.setAttribute('aria-busy',trip.previousBusy);
      trip.resolve(result);prune();
    }
    function cancel(){if(!job||job.committing)return false;close(job,false);return true;}
    function show(trip,error){
      if(!valid(trip))return;
      if(!trip.layer){
        const layer=document.createElement('section');layer.id='sceneLoading';layer.className='scene-loading';layer.setAttribute('role','status');layer.setAttribute('aria-live','polite');
        trip.layer=layer;trip.container.appendChild(layer);
        try{trip.cover=root.BoxLoading?.mountScene?.(layer,options.name(trip.target));}
        catch{layer.replaceChildren();} // Never lose retry/cancel if decoration fails.
        if(!trip.cover){
          const panel=document.createElement('div');panel.className='scene-loading-panel';
          const name=document.createElement('strong');name.textContent='正在前往'+options.name(trip.target);
          const track=document.createElement('div');track.className='scene-loading-track';track.setAttribute('aria-hidden','true');track.appendChild(document.createElement('span'));
          const message=document.createElement('p');message.className='scene-loading-message';message.textContent='正在准备场景，请稍候…';
          panel.append(name,track,message);layer.appendChild(panel);trip.panel=panel;trip.message=message;
        }else updateProgress(trip);
      }
      if(error){
        trip.layer.dataset.state='error';
        const retry=()=>{
          if(job!==trip||trip.layer.dataset.state!=='error')return;
          trip.panel?.querySelectorAll('button').forEach(b=>b.remove());
          delete trip.layer.dataset.state;
          if(trip.message)trip.message.textContent='正在准备场景，请稍候…';
          run(trip);
        };
        const back=()=>{if(job===trip&&trip.layer.dataset.state==='error')cancel();};
        if(trip.cover){trip.cover.fail(retry,back);return;}
        trip.message.textContent='场景暂时未能载入，请重试。';
        for(const [label,action] of [['重试',retry],['取消',back]]){
          const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=action;trip.panel.appendChild(b);
        }
      }
    }
    const painted=()=>new Promise(resolve=>{if(root.requestAnimationFrame)root.requestAnimationFrame(()=>root.requestAnimationFrame(resolve));else root.setTimeout(resolve,0);});
    async function run(trip){
      // Count actual unique decoded images, required sheets and the last
      // mapPic handoff. A retry owns new counters, not old promise callbacks.
      const attempt=trip.attempt={};trip.done=trip.total=0;
      try{
        const pending=[...imageJobs(trip.assets),...styleJobs(trip.target)];
        trip.total=pending.length+1;updateProgress(trip);
        await Promise.all(pending.map(p=>p.then(()=>{
          if(trip.attempt===attempt&&job===trip){trip.done++;updateProgress(trip);}
        })));
        if(!valid(trip)){if(job===trip)close(trip,false);return;}
        if(trip.layer)await painted();
        if(!valid(trip)){if(job===trip)close(trip,false);return;}
        if(trip.options.beforeCommit?.()===false){close(trip,false);return;}
        trip.committing=true;
        const committed=options.commit(trip.target)!==false;
        // The same URL is already decoded and retained; keep the original mapPic
        // element and its load listeners. Cover commit until its real decode ends.
        const pic=document.getElementById('mapPic');
        if(committed&&pic&&typeof pic.decode==='function')await pic.decode();
        if(job!==trip)return;
        if(committed){trip.done++;updateProgress(trip);}
        close(trip,committed);
        const current=context();
        if(committed&&!hidden&&current.account===trip.context.account&&current.server===trip.context.server&&current.scene===trip.target)trip.options.onReady?.();
      }catch(error){
        trip.attempt=null;
        if(job!==trip)return;
        if(trip.committing){close(trip,false);return;}
        if(!valid(trip)){close(trip,false);return;}
        show(trip,error);
      }
    }
    function start(id,settings={}){
      if(hidden||job?.committing||!options.assets(id))return false;
      cancel();
      const assets=options.assets(id),container=document.getElementById('mapContainer');if(!container)return false;
      let resolve;const promise=new Promise(r=>resolve=r);
      const trip={id:++sequence,target:id,assets,options:settings,context:context(),container,off:[],resolve,promise,previousBusy:container.getAttribute('aria-busy')};job=trip;
      container.setAttribute('aria-busy','true');
      root.BoxGame?.closePanels?.();root.BoxGame?.stop?.();
      for(const type of inputs){const block=event=>{if(job!==trip||trip.layer?.contains(event.target))return;event.preventDefault();event.stopImmediatePropagation();};root.addEventListener(type,block,{capture:true,passive:false});trip.off.push(()=>root.removeEventListener(type,block,{capture:true}));}
      trip.showTimer=root.setTimeout(()=>show(trip),100);run(trip);return promise;
    }
    function abandon(){if(job){const trip=job;trip.committing=false;close(trip,false);}}
    root.addEventListener('box:scenechanged',()=>{if(job&&(!job.committing||String(options.current())!==job.target))abandon();});
    root.addEventListener('box:profile',()=>{if(!job)return;const value=context();if(value.account!==job.context.account||value.server!==job.context.server)abandon();else if(!job.committing&&!valid(job))cancel();});
    root.addEventListener('box:logout',()=>{if(job){const trip=job;trip.committing=false;close(trip,false);}});
    root.addEventListener('pagehide',()=>{hidden=true;if(job){const trip=job;trip.committing=false;close(trip,false);}});
    root.addEventListener('pageshow',()=>{hidden=false;});
    return {start,prepare,cancel,sourceFor(src){return cache.get(src)?.ready?cache.get(src).url||src:src;},get active(){return !!job;},get ready(){return job?.promise||Promise.resolve(true);}};
  }
  function preparePartyProps(){
    if(!root.document.getElementById('partyPropsStylesAnchor'))throw Error('派对道具样式未就绪');
    return Promise.all([
      ...loadGroup({id:'partyProps',title:'派对道具',files:['local-party-props.css?v=video-686']}),
      loadActivity('local-party-props.js?v=video-686','BoxPartyProps','派对道具')
    ]);
  }
  function prepareRoomFair(){
    return Promise.all([
      ...loadGroup({id:'roomFair',title:'装扮大赛',files:['local-room-fair.css?v=video-603']}),
      loadActivity('local-room-fair.js?v=video-603','BoxRoomFair','装扮大赛','open')
    ]);
  }
  function prepareHandbook(){
    if(!root.document.getElementById('handbookStylesAnchor'))throw Error('手册样式入口缺失');
    return Promise.all([
      ...loadGroup({id:'handbook',title:'玩转盒子世界',files:['local-handbook.css?v=video-587']}),
      loadActivity('local-handbook.js?v=video-676','BoxHandbookCore','玩转盒子世界','init')
    ]);
  }
  function prepareFurniture(){
    return Promise.all([
      ...loadGroup({id:'craftFurniture',title:'家具配方',files:['local-craft-furniture.css?v=video-589']}),
      loadActivity('local-craft-furniture.js?v=video-589','BoxCraftFurniture','家具配方','init')
    ]);
  }
  function prepareProfessions(){
    return Promise.all([
      ...loadGroup({id:'profession',title:'盒子职业',files:['local-professions.css?v=video-719']}),
      loadActivity('local-professions.js?v=video-719','BoxProfessions','盒子职业','open')
    ]);
  }
  function prepareLiveGifts(){
    return Promise.all([
      ...loadGroup({id:'giftPair',title:'交换礼物盒',files:['local-live-gifts.css?v=video-716']}),
      loadActivity('local-live-gifts.js?v=video-716','BoxLiveGifts','交换礼物盒','receive')
    ]);
  }
  function prepareKnights(){
    return Promise.all([
      ...loadGroup({id:'knights',title:'铁腕骑士',files:['local-knights.css?v=video-169']}),
      loadActivity('local-knights.js?v=video-169','BoxKnights','铁腕骑士','open')
    ]);
  }
  function prepareHatSkills(){
    return Promise.all([
      ...loadGroup({id:'hatSkills',title:'盒帽技能',files:['local-hat-skills.css?v=video-164']}),
      loadActivity('local-hat-skills.js?v=video-164','BoxHatSkills','盒帽技能','open')
    ]);
  }
  function preparePumpkinBasket(){
    return loadActivity('local-farm-pumpkin.js?v=video-664','createPumpkinBasket','南瓜篮',null);
  }
  function prepareFarmNeighbors(){
    return loadActivity('local-farm-neighbors.js?v=video-400','BoxFarmNeighbors','农场邻居','open');
  }
  const prepareHomeInbox=()=>loadActivity('local-home-inbox.js?v=video-671','BoxHomeInbox','礼物箱','create');
  function prepareCourseGifts(){
    return Promise.all([
      ...loadGroup({id:'sanctuary',title:'通关加赠',files:['local-course-gifts.css?v=video-710']}),
      loadActivity('local-course-gifts.js?v=video-710','BoxCourseGifts','通关加赠','open')
    ]);
  }
  root.BoxSceneLoading={create,prepareCourseGifts,prepareDream:()=>loadActivity('local-dream-places.js?v=video-695','BoxDreamPlaces','梦乡惊现怪兽'),prepareJurassic:()=>loadActivity('local-jurassic-places.js?v=video-691','BoxJurassicPlaces','寻找侏罗纪'),prepareHomeInbox,prepareStyles,preparePumpkinBasket,prepareFarmNeighbors,prepareGarageFriends:()=>loadActivity('local-garage-friends.js?v=video-685','BoxGarageFriends','车库好友','open'),prepareRoomFair,prepareHandbook,prepareFurniture,prepareProfessions,preparePartyProps,prepareHatSkills,prepareKnights,prepareLiveGifts};
})(typeof window==='undefined'?globalThis:window);
