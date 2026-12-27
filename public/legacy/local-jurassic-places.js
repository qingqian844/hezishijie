/* 2010 夏令营。十处场景及落点是本机路线，只有车站交蛋有明确地点。 */
(function(root){
 'use strict';
 if(root.BoxJurassicPlaces)return;
 const spots=new Map([
  ['1',[681,266]],['2',[641,302]],['3',[289,358]],['4',[316,423]],
  ['5',[737,303]],['6',[220,366]],['7',[687,327]],['matou',[562,217]],
  ['square',[270,429]],['townHall',[375,214]],['treeHouse',[377,224]]
 ]);
 const page=scene=>'canvas/jurassic/index.html?v=video-691#'+(scene==='1'?'camp':'egg');
 const doc=root.document,style=doc.createElement('style');
 style.textContent=`
 #mapContainer>.jurassic-place{position:absolute;z-index:184;cursor:pointer;appearance:none;touch-action:manipulation;
  padding:0;margin:0;border:0;border-radius:48%;box-sizing:border-box;background:transparent;
  filter:drop-shadow(0 3px 2px #532d1977);isolation:isolate}
 #mapContainer>.jurassic-place:before{content:"";position:absolute;inset:0;pointer-events:none;
  background:center/contain no-repeat url('/legacy/UI/item/12114.svg');filter:drop-shadow(0 0 3px #fff8a4)}
 #mapContainer>#jurassicCamp:before{inset:0 1px 20px;background-image:url('/legacy/world-atlas/assets/characters/shandian-youyou.png')}
 #mapContainer>#jurassicCamp span{position:absolute;bottom:0;left:0;right:0;
  font:900 15px/21px "PingFang SC","Microsoft YaHei",sans-serif;white-space:nowrap;
  border:2px solid #70431c;border-radius:13px;background:#ffe685;box-shadow:inset 0 2px #fff8be;color:#63320d}
 #mapContainer>#jurassicEgg:after{content:"";position:absolute;right:4px;top:0;width:15px;height:21px;
  clip-path:polygon(50% 0,64% 38%,100% 50%,64% 62%,50% 100%,36% 62%,0 50%,36% 38%);background:#fff6a1}
 #mapContainer>.jurassic-place:is(:hover,:focus-visible){filter:drop-shadow(0 0 5px #ffff9c) brightness(1.09)}
 #mapContainer>.jurassic-place:focus-visible{outline:3px solid #fff186;box-shadow:0 0 0 5px #315946}
 @media (prefers-reduced-motion:no-preference){
  #mapContainer>#jurassicEgg:after{animation:jurassic-glint 2s ease-in-out infinite alternate}
  @keyframes jurassic-glint{from{transform:scale(.55);opacity:.65}to{transform:scale(1.1);opacity:1}}
 }`;
 doc.head.appendChild(style);
 // Keep legacy doors, labels and other festivals usable even in a scaled stage.
 function place(el,host,scene){
  const size=root.matchMedia?.('(pointer: coarse)')?.matches?76:62;
  const [x,y]=spots.get(scene),[w,h]=scene==='1'?[96,106]:[size,size];
  const frame=host.getBoundingClientRect(),sx=frame.width/(host.offsetWidth||1024)||1,sy=frame.height/(host.offsetHeight||630)||1;
  const taken=[];
  for(const item of host.querySelectorAll('[data-scene-hotspot],.scene-hotspot,.scene-extra,.npcSceneName')){
   if(item===el||item.hidden||item.id?.startsWith('wall-'))continue;
   const r=item.getBoundingClientRect();
   if(!r.width||!r.height||r.width>sx*540||r.height>sy*500)continue;
   taken.push([(r.left-frame.left)/sx,(r.top-frame.top)/sy,(r.right-frame.left)/sx,(r.bottom-frame.top)/sy+(item.dataset?.sceneHotspot?14:0)]);
  }
  const free=(l,t)=>taken.every(([a,b,c,d])=>l+w+4<=a||t+h+4<=b||l>=c+4||t>=d+4);
  let left=x,top=y,best=Infinity;
  if(!free(x,y)){
   for(let l=20;l+w<=1004;l+=8)for(let t=104;t+h<=518;t+=8){
    const score=(l-x)**2+(t-y)**2;
    if(score<best&&free(l,t)){left=l;top=t;best=score;}
   }
  }
  Object.assign(el.style,{width:w+'px',height:h+'px',left:left+'px',top:top+'px'});
 }
 let state=null,marker=null,timer=0,read=null;
 function drop(){marker?.remove();marker=null;}
 function clear(){
  root.clearTimeout(timer);read?.abort();read=null;state=null;drop();
 }
 function actor(){
  const p=root.BoxAPI?.getProfile?.(),n=root.BoxOnline,r=n?.room,s=root.BoxScenes?.current;
  if(!p?.account||!n?.ready||!r||r.server!==p.server||r.scene!==s||r.teamId!=null||r.owner||
     p.scene!==s||p.visitOwner||p.visitTeamId!=null||!spots.has(s)||root.BoxGame?.scene!==s)return null;
  return {scene:s,account:String(p.account),server:p.server,epoch:n.sceneEpoch};
 }
 function same(a,b){
  return !!a&&!!b&&a.account===b.account&&a.scene===b.scene&&a.server===b.server;
 }
 function live(a){
  const b=actor();return state===a&&same(a,b)&&a.epoch===b.epoch;
 }
 function show(a){
  if(marker?.isConnected||!live(a))return;
  const host=doc.getElementById('mapContainer');if(!host)return;
  const station=a.scene==='1',el=doc.createElement('button');
  el.id=station?'jurassicCamp':'jurassicEgg';el.className='scene-hotspot jurassic-place';el.type='button';
  el.title=station?'寻找侏罗纪 · 夏令营营长闪电又又':'寻找侏罗纪 · 发现恐龙蛋，点开后确认拾取';
  el.setAttribute('aria-label',el.title);
  if(station){
   const label=doc.createElement('span');label.textContent='寻找侏罗纪';el.append(label);
  }
  el.addEventListener('click',e=>{
   e.stopPropagation();
   if(marker!==el||!el.isConnected||el.disabled||!live(a)||root.BoxScenes.loading||
      root.BoxTravel?.active||doc.querySelector('#game2 iframe'))return;
   const game=root.BoxGame;
   el.disabled=true;game.stop();
   Promise.resolve(game.openYinweiFrame(page(a.scene),'寻找侏罗纪',a.scene))
    .finally(()=>{if(marker===el)el.disabled=false;});
  });
  place(el,host,a.scene);host.append(el);marker=el;
 }
 function valid(m,a){
  const offset=28800000;
  return same(m,a)&&Number.isSafeInteger(m.now)&&m.year===new Date(m.now+offset).getUTCFullYear()&&
   m.startsAt===Date.UTC(m.year,6,10)-offset&&m.endsAt===Date.UTC(m.year,7,11)-offset&&
   [null,'fern','sun'].includes(m.school)&&typeof m.found==='boolean'&&(!m.found||!!m.school)&&
   m.visible===(!!m.school&&!m.found&&m.now>=m.startsAt&&m.now<m.endsAt);
 }
 function later(a,delay,expire=false){
  timer=root.setTimeout(()=>{if(live(a)){if(expire)drop();sync(true);}},Math.max(1,Math.min(delay,2147483647)));
 }
 async function refresh(a){
  root.clearTimeout(timer);read?.abort();
  const req=read=new AbortController();
  try{
   const data=await root.BoxAPI.request('/api/jurassic?map=1',{adoptProfile:false,signal:req.signal});
   if(read!==req||!live(a))return;
   const m=data?.mark;
   if(!valid(m,a)){drop();later(a,10000);return;}
   if(m.visible){
    const rest=m.endsAt-m.now;show(a);later(a,Math.min(30000,rest),rest<=30000);
   }else{
    drop();
    if(m.school&&m.now<m.startsAt)later(a,m.startsAt-m.now);
   }
  }catch(error){
   if(read===req&&live(a)){
    drop();
    if(![401,403,404].includes(error?.status))later(a,error?.status===429?30000:5000);
   }
  }finally{if(read===req)read=null;}
 }
 function sync(force=false){
  const a=actor();
  if(!a||doc.hidden){clear();return;}
  if(!live(state)){clear();state=a;}
  else if(!force)return;
  if(a.scene==='1')show(state);
  else return refresh(state);
 }
 for(const type of ['box:logout','pagehide','box:scenechanged'])root.addEventListener(type,clear);
 for(const type of ['box:online-count','box:profile'])root.addEventListener(type,()=>sync());
 root.addEventListener('box:jurassic-changed',e=>{if(same(e.detail,actor())){if(e.detail.scene!=='1')drop();sync(true);}});
 root.addEventListener('pageshow',()=>sync());
 doc.addEventListener('visibilitychange',()=>sync(true));
 root.BoxJurassicPlaces={mount:sync,page,route:(from,path,to)=>spots.has(from)&&spots.has(to)&&page(from)===path};
})(window);
