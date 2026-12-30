/* Central Station departures use the user-selected reference vehicle shapes.
 * Destination choreography remains reconstructed where no recording exists. */
(() => {
  'use strict';
  const travel=window.BoxTravel;
  if(!travel)return;
  const art='/legacy/UI/travel/restored/';
  const routes={
    '2': ['cup-shuttle-v1.png',2650],
    '3': ['steam-train-v2.png',2500],
    '4': ['steam-train-v2.png',2450],
    '5': ['station-train-v1.png',2750],
    '6': ['ostrich-shuttle-v1.png',2800],
    '7': ['frog-bus-v1.png',2750],
    '8': ['jellyfish-shuttle-rebuild-v1.png',2900],
    '9': ['timedoor-shuttle-rebuild-v1.png',2850],
    '10': ['box-rocket-v1.png',3000],
    dinosaur: ['/legacy/canvas/mall/assets/wear/custom/meiying_b/e.png',1700],
    deepSea: ['jellyfish-shuttle-rebuild-v1.png',2920],
    boxSchool: ['steam-train-v2.png',2550],
    illusionSwamp: ['frog-bus-v1.png',2800],
    gravelDesert: ['ostrich-shuttle-v1.png',2750],
    jurassicForest: ['frog-bus-v1.png',2880],
    lightyear: ['timedoor-shuttle-rebuild-v1.png',2850],
    blackHole: ['box-rocket-v1.png',2750]
  };
  for(const [id,[file,duration]] of Object.entries(routes)){
    const vehicleSrc=file.startsWith('/')?file:art+file;
    travel.profiles[id]={duration:duration+800,inPlace:true,waitForAssets:true,vehicleSrc,assets:[vehicleSrc],backdrop:window.BoxScenes.assetFor(id),fallbackSrc:'/legacy/UI/travel/source/loading.jpg'};
  }
  travel.resolve=target=>travel.profiles[target]?target:'default';
})();

// 旧盒报：取票机升级为向导。只把已开通的陆路站点串成一圈；
// 每一站由玩家确认，沿用正常旅行的预载、换图校验及房间同步。
(() => {
  'use strict';
  const stops=[
    ['2','去游戏大棚挑战虎猫赛跑，也可以到赛车场学开车。'],
    ['3','去包子铺学做菜，或者到咖啡馆跟好友比一局 24 点。'],
    ['4','到邮局寄信，去盒子书屋读故事，或是到广场给家园树捉虫。'],
    ['5','在农舍合成套餐，逛逛跳蚤市场，或到牧场看一看。'],
    ['6','小心雷区！去绿洲找七大大，金字塔里还有赛特的魔球。'],
    ['7','给心情面包机投一条留言。看见那面镜子了吗？试试走进去！'],
    ['9','找木人桩练内功、硬功和轻功，或从堂花名册回到堂驻地。']
  ];
  const scene=()=>window.BoxScenes.current;
  const title=id=>window.BoxScenes.scenes[id].name;
  function identity(){
    const p=window.BoxAPI.getProfile();
    return p?.account&&p.server?JSON.stringify([p.account,p.server]):null;
  }
  let panel=null;
  function current(node){
    return node===panel&&node.dataset.stop===scene()&&node.owner===identity();
  }
  function close(restore=false){
    const old=panel;
    if(!old)return;
    panel=null;old.remove();
    if(restore)document.getElementById(old.dataset.stop==='1'?'stationGuide':'openMap')?.focus();
  }
  function tag(parent,type,copy,cls){
    const el=document.createElement(type);
    if(copy)el.textContent=copy;
    if(cls)el.className=cls;
    parent.append(el);return el;
  }
  function action(parent,label,fn,cls){
    const host=panel,b=tag(parent,'button',label,cls);
    b.type='button';
    b.onclick=()=>{
      if(current(host)&&!window.BoxTravel.active&&host.contains(b))fn();
    };
    return b;
  }
  function create(stop,label){
    close();const owner=identity();
    if(!owner||scene()!==stop||window.BoxTravel.active)return;
    const host=panel=tag(document.getElementById('mapContainer'),'section','','station-guide');
    host.id='stationGuidePanel';host.owner=owner;host.dataset.stop=stop;
    host.tabIndex=-1;host.setAttribute('role','region');host.setAttribute('aria-label',label);
    host.onclick=host.onmousedown=host.onpointerdown=e=>e.stopPropagation();
    host.onkeydown=e=>{
      e.stopPropagation();
      if(e.key==='Escape'&&current(host)){e.preventDefault();close(true);}
    };
    return host;
  }
  function depart(i,tour){
    const [target]=stops[i],owner=panel.owner;
    close();
    if(!tour)return window.BoxGame.travelTo(target);
    window.BoxGame.travelTo(target,{
      sightseeing:true,
      beforeCommit:()=>owner===identity(),
      onReady:()=>{if(owner===identity()&&scene()===target)arrive(i);}
    });
  }
  function arrive(i){
    const [id,copy]=stops[i],next=stops[i+1];
    const host=create(id,'观光车 · '+title(id));
    if(!host)return;
    const info=tag(host,'div');
    tag(info,'strong','观光车　'+(i+1)+' / '+stops.length+'　'+title(id));
    tag(info,'span',next?'下一站　'+title(next[0]):'终点站');
    tag(info,'p',copy);
    action(host,'下车',()=>close(true));
    if(next)action(host,'下一站',()=>depart(i+1,true),'sg-go');
    else action(host,'返回车站',()=>{close();window.BoxGame.travelTo('1');},'sg-go');
    host.focus();
  }
  function open(){
    if(scene()!=='1'||window.BoxTravel.active)return;
    const host=create('1','盒子向导');
    if(!host)return;
    const top=tag(host,'header');
    tag(top,'strong','盒子向导');
    tag(top,'span','中央车站　/　免费车票');
    action(top,'小灰猪的信',()=>{close();window.onSceneHotspot('wishLetter');});
    action(top,'关闭',()=>close(true));
    const list=tag(host,'nav'),ticket=tag(host,'div','','sg-ticket'),bottom=tag(host,'footer');
    function choose(i){
      const [id,copy]=stops[i];
      for(const [k,b] of Array.from(list.children).entries())b.setAttribute('aria-pressed',String(i===k));
      ticket.replaceChildren();
      tag(ticket,'strong','中央车站　→　'+title(id));
      tag(ticket,'p',copy);
      action(ticket,'取票去'+title(id),()=>depart(i,false),'sg-go');
    }
    stops.forEach(([id],i)=>action(list,title(id),()=>choose(i)));choose(0);
    action(bottom,'新手指南',()=>{close();window.BoxHandbook.open('newcomer');});
    action(bottom,'小交警',()=>{close();window.BoxGame.openMedals('traffic');});
    tag(bottom,'span','全程七站 · 随时下车');
    action(bottom,'乘观光车',()=>depart(0,true),'sg-go');
    host.focus();
  }
  window.addEventListener('box:profile',()=>{if(panel&&!current(panel))close();});
  for(const type of ['pagehide','box:logout','box:scenechanged'])window.addEventListener(type,()=>close());
  window.BoxStationGuide={open,close};
})();
