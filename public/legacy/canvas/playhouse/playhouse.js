// 城东玩乐汇：只选项目；实际场景、入口和费用仍由父页面及游戏决定。
(function(root){
  'use strict';
  const shelves=[
    ['动动脑筋',[
      ['capmatching','盒子连连看','UI/emoji/emoji1.svg','找出相同图案，沿着空隙把它们连起来。'],
      ['point24','24点','world-atlas/assets/characters/baobaotu.png','四张牌各用一次，看看谁先算出 24。'],
      ['sokoban','推箱子','canvas/sokoban/images/box.png','把箱子推到标记上，别堵住回头路。'],
      ['tetris','俄罗斯方块','map/npc/niannian.png','把一整行填满，让方块消失。'],
      ['supperzzle','快餐碰碰碰','canvas/supperzzle/img/uni/0.png','交换相邻的食物，连起三个同样的。'],
      ['zuma','赛特的魔球','UI/item/12044.svg','瞄准球串，让三颗同色的球碰在一起。']
    ]],
    ['同伴乐园',[
      ['draw','一人画大家猜','map/npc/amu.png','同服建房或加入房间，轮流画画猜词。'],
      ['gomoku','对战五子棋','UI/bb_button/kunta.png','电脑、双人同屏或在线开房都能下。'],
      ['puzzle','双人拼图','UI/bb_button/map.png','输入六位房号一起拼，也能单人练习。'],
      ['soccer','多人足球','canvas/soccer/assets/football.png','同服开场，和伙伴组队踢球；也能选单人陪练。'],
      ['tigerCat','虎猫赛跑','canvas/tiger-cat/racer.svg','灵活换步，和两只小猫比一比脚力。'],
      ['studio','白日梦工厂','map/restored/park-cloud.svg','给演员排一出戏，自己放映、留剧照。']
    ]],
    ['巧手工坊',[
      ['catchbaozi','接包子','map/npc/baoyilong.png','看准包子的落点，把它接住。'],
      ['jiaozi','食神饺子会','map/npc/gourmand.png','自己包馅、掌握火候，凑齐一盘再上桌。'],
      ['mailhelper','邮局小帮手','map/npc/emeimei.png','把每张邮局贴纸拖到对应的轮廓里。'],
      ['claw','抓娃娃机','UI/item/16009.svg','看准水果再下爪，看看今天能抓到什么。'],
      ['pinball','弹珠机','canvas/tetris/coin.svg','进入不扣钱，每次投币花 20 盒币。'],
      ['frogjump','蛤蟆跳绳','map/npc/agua.svg','找准绳子甩过来的节奏，和阿瓜一起跳。']
    ]],
    ['四处冒险',[
      ['digTreasure','雪山挖宝','canvas/digTreasure/UI/player.png','带上铲子去挖宝，小心别碰到地雷。'],
      ['antguard','灭蚁小卫士','canvas/antguard/images/hero_full.png','跳上光桥赶走白蚁，别被水追上。'],
      ['rain','人工降雨','map/restored/wetland-rain.svg','干巴巴湿地缺水啦，快来帮忙降场雨。'],
      ['oasis','打败风沙怪','UI/item/oasis-finds.svg','去绿洲找风沙怪，看看需要什么装备。'],
      ['redRun','跑跑小红包','UI/item/16012.svg','换道躲开鞭炮，带着红包跑到终点。'],
      ['parking','倒车游戏','canvas/park_car/sprites/cars/car16_mc.png','看准车位，小心倒车，不要撞到障碍。']
    ]]
  ];
  const host=root.parent,profile=host!==root&&host.BoxAPI?.getProfile?.();
  const target=profile&&{account:profile.account,server:profile.server,scene:profile.scene};
  const main=document.getElementById('list');
  const el=(tag,cls,text)=>{
    const node=document.createElement(tag);node.className=cls;
    if(text!=null)node.textContent=text;
    return node;
  };
  function img(src,cls){
    const node=el('img',cls);node.src=src;node.alt='';node.draggable=false;return node;
  }
  function current(){
    const p=host.BoxAPI?.getProfile?.();
    return target&&target.scene==='4'&&host.BoxScenes?.current==='4'&&
      p?.account===target.account&&p.server===target.server&&p.scene===target.scene;
  }
  let closed=false;
  function close(){
    if(closed)return;
    closed=true;
    host.removeEventListener('box:profile',changed);
    host.removeEventListener('box:scenechanged',changed);
    host.removeEventListener('box:logout',leave);
    root.removeEventListener('pagehide',close);
    main.onkeydown=null;
  }
  function leave(){
    if(closed)return;
    close();host.postMessage({type:'box-world-close-game'},location.origin);
  }
  function changed(){if(!current())leave();}
  root.BoxSceneCounter={close};
  if(!current()||typeof host.BoxGame?.playDestination!=='function'){
    main.textContent='请从巴拉布城东的玩乐汇进入。';return;
  }
  function button(cls,label,click){
    const b=el('button',cls,label);b.type='button';
    b.onclick=()=>{if(!closed&&b.isConnected&&current())click();};return b;
  }
  const header=el('header','banner'),nav=el('nav','aisles'),list=el('section','games');
  const note=el('p','hint'),tabs=[],cards=[];
  let activeTab;
  header.append(img('../../UI/gameIcon_1.png','pad'),el('h1','','玩乐汇'),
    el('p','','巴拉布城东'),button('back','回城东',leave));
  nav.setAttribute('aria-label','挑一种玩法');
  note.setAttribute('role','status');
  main.replaceChildren(header,nav,list,note);
  function open(page){
    activeTab=tabs[page];
    tabs.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===page)));
    const [name,rows]=shelves[page];
    list.setAttribute('aria-label',name);list.replaceChildren();cards.length=0;
    for(const [key,title,art,tip] of rows){
      const room=host.BoxGame.playDestination(key);
      if(!room)continue;
      const b=button('entry',null,()=>{
        if(host.BoxScenes.loading||host.BoxTravel?.active)return;
        close();
        host.postMessage({type:'box-world:journey-go',rule:'playhouse',destination:key,target},location.origin);
      });
      b.setAttribute('aria-label',title+' · '+room.name);
      const action=room.id===target.scene?'在这里玩':'去'+room.name;
      const picture=el('div','picture');
      const icon=img('../../'+art,key==='oasis'?'atlas':'mascot');
      if(key==='oasis'){
        const cut=el('div','mascot monster');
        cut.append(icon);picture.append(img(room.art,'place'),cut);
      }else picture.append(img(room.art,'place'),icon);
      b.append(picture,el('b','',title),el('span','',action+'  ›'));
      const explain=()=>{note.textContent=tip;};
      b.onpointerenter=b.onfocus=explain;
      list.append(b);cards.push(b);
    }
    note.textContent='选一张游戏票就出发。目的地写在票上，想回来就点地图里的巴拉布城东。';
  }
  shelves.forEach(([name],i)=>{
    const b=button('tab',name,()=>open(i));
    tabs.push(b);nav.append(b);
  });
  main.onkeydown=e=>{
    if(closed||e.isComposing)return;
    if(e.key==='Escape'){e.preventDefault();leave();return;}
    const i=tabs.indexOf(e.target),j=cards.indexOf(e.target);
    if(i>=0&&['ArrowLeft','ArrowRight'].includes(e.key)){
      e.preventDefault();const next=(i+(e.key==='ArrowLeft'?-1:1)+tabs.length)%tabs.length;
      open(next);tabs[next].focus();return;
    }
    if(i>=0&&e.key==='ArrowDown'){e.preventDefault();cards[0]?.focus();return;}
    const step={ArrowDown:3,ArrowUp:-3,ArrowLeft:-1,ArrowRight:1};
    if(j<0||!Object.hasOwn(step,e.key))return;
    e.preventDefault();
    if(j<3&&e.key==='ArrowUp')activeTab.focus();
    else cards[j+step[e.key]]?.focus();
  };
  host.addEventListener('box:profile',changed);
  host.addEventListener('box:scenechanged',changed);
  host.addEventListener('box:logout',leave);
  root.addEventListener('pagehide',close,{once:true});
  open(0);tabs[0].focus();
})(window);
