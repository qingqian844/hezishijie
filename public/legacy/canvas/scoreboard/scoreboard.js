/* One read-only ranking view, also usable without a travel button inside a game. */
(function(root){
  'use strict';
  const menu={
    catchbaozi:['接包子','包子铺','baozipu','个','../../map/npc/baoyilong.png','看准落点，接住包子。只计盒币版。'],
    digTreasure:['雪山挖宝','冰淇淋雪山','snowMount','分','../digTreasure/item/donut.png','拿起小铲子，挖宝时可要躲开地雷。'],
    mailhelper:['邮局小帮手','邮局','mail','件','../../map/npc/emeimei.png','把贴纸拖到相同的图案上。只计贴对的件数。'],
    zuma:['赛特的魔球','金字塔','pyramid','分',null,'连起三颗同色球！这里比较的是单关分数。'],
    antguard:['灭蚁小卫士','白蚁窝','termitarium','分','../antguard/images/hero_full.png','跳上光桥，瞄准白蚁，别让水追上你。'],
    supperzzle:['快餐碰碰碰','咖啡馆2楼','coffee2','份','../supperzzle/img/uni/0.png','交换相邻食物，连成三个。只计盒币版。'],
    jiaozi:['食神饺子会','农舍','nongshe','分','../../map/npc/gourmand.png','选对馅，掌握好火候，再给食神奶奶端上整盘饺子。']
  };
  const ids=Object.keys(menu);
  const num=n=>Number.isSafeInteger(n)&&n>0;
  function valid(data,who){
    return data?.account===who.account&&data.server===who.server&&data.scene===who.scene&&
      Array.isArray(data.games)&&data.games.length===ids.length&&data.games.every((g,i)=>{
        if(g?.id!==ids[i]||!Array.isArray(g.rows)||g.rows.length>10||
          g.best!==null&&(!num(g.best?.score)||!num(g.best.place)))return false;
        const own=g.rows.filter(r=>r?.mine);
        if(g.best?.place<=10?own.length!==1:own.length||g.best&&g.rows.length<10)return false;
        if(g.best?.place>10&&g.best.score>g.rows[9].score)return false;
        return g.rows.every((r,k)=>r?.place===k+1&&typeof r.name==='string'&&r.name.length>0&&r.name.length<=24&&
          num(r.score)&&(!k||r.score<=g.rows[k-1].score)&&typeof r.mine==='boolean'&&
          (!r.mine||r.score===g.best.score&&r.place===g.best.place));
      });
  }
  function el(tag,cls,text){
    const v=document.createElement(tag);v.className=cls;
    if(text!=null)v.textContent=text;return v;
  }
  function image(src,cls){
    const node=el('img',cls);node.alt='';node.src=src;return node;
  }
  function mount(panel,{initial,exit,travel}){
    const host=root.parent,start=host!==root&&host.BoxAPI?.getProfile?.();
    const target=start&&{account:start.account,server:start.server,scene:start.scene};
    const controller=new AbortController(),buttons=new Map();
    let id=Object.hasOwn(menu,initial)?initial:ids[0],state=null,busy=false,closed=false;
    function current(){
      const actor=host.BoxAPI?.getProfile?.();
      return !closed&&target&&actor?.account===target.account&&actor.server===target.server&&
        actor.scene===target.scene&&host.BoxScenes?.current===target.scene;
    }
    function close(){
      if(closed)return;
      closed=true;state=null;controller.abort();
      root.removeEventListener('pagehide',close);
      host.removeEventListener('box:profile',changed);
      host.removeEventListener('box:logout',leave);
      host.removeEventListener('box:scenechanged',changed);
      panel.onkeydown=null;panel.replaceChildren();
    }
    function leave(){if(!closed){close();exit();}}
    function changed(){if(!current())leave();}
    function button(cls,label,run){
      const b=el('button',cls,label);b.type='button';
      b.onclick=()=>{if(!closed&&!b.disabled&&b.isConnected)run();};return b;
    }
    function choose(next){
      if(!current()||busy||!state)return;
      id=next;
      for(const [key,b] of buttons)b.setAttribute('aria-pressed',key===id?'true':'false');
      const [label,place,scene,unit,,tip]=menu[id];
      const {rows,best}=state.games.find(entry=>entry.id===id);
      const head=el('div','league-head');
      head.append(image('../../../map/'+scene+'.jpg','league-landscape'),el('h2','',label),el('span','',place));
      const table=el('ol','league-ranks');
      table.setAttribute('aria-label',label+' · 本服前十');
      for(const row of rows){
        const line=el('li',row.mine?'league-me':'');
        line.append(el('i','',row.place),el('b','',row.name),el('small','',row.mine?'我':''),el('strong','',row.score+' '+unit));
        table.append(line);
      }
      if(!rows.length){
        const empty=el('div','league-empty');
        empty.append(image('../../UI/gameIcon_1.png',''),el('strong','','还没有人上榜'),el('p','',tip));
        detail.replaceChildren(head,empty);
      }else detail.replaceChildren(head,table);
      const own=el('div','league-own');
      own.append(el('span','','我的最佳'),el('strong','',best?best.score+' '+unit+'　·　第 '+best.place+' 名':'还没有成绩'));
      if(travel&&!['dada','divingroom'].includes(target.scene)){
        own.append(button('league-play',target.scene===scene?'开始挑战':'去'+place+'挑战',()=>{
          if(!current()||busy||!state)return;
          travel(id,target);
        }));
      }
      detail.append(own);
      note.textContent=rows.length?tip:'在'+place+'完成游戏，结算得分后就能点亮一颗星。';
    }
    function draw(){
      const earned=state.games.filter(g=>g.best).length;
      count.textContent='我的星星 '+earned+' / '+ids.length;
      mark.textContent='第 '+target.server+' 服 · 前十名';
      for(const g of state.games){
        const [name,,,unit,art]=menu[g.id],b=button('league-pick',null,()=>choose(g.id));
        const score=g.best?g.best.score+' '+unit:'未上榜';
        b.setAttribute('aria-label',name+'，'+score);
        b.append(art?image(art,'league-icon'):el('i','league-orbs'),el('b','',name),el('small','',score),
          el('span',g.best?'lit':'','★'));
        buttons.set(g.id,b);nav.append(b);
      }
      choose(id);buttons.get(id).focus();
    }
    async function read(){
      if(busy||closed)return;
      if(!current()){note.textContent='请从游戏场景进入排行榜。';back.focus();return;}
      busy=true;state=null;reload.disabled=true;nav.replaceChildren();buttons.clear();
      count.textContent='我的星星';mark.textContent='本服前十名';note.textContent='';
      detail.replaceChildren(el('p','league-empty','正在读取本服成绩…'));
      try{
        const data=await root.BoxAPI.request('/api/scoreboard',{signal:controller.signal,adoptProfile:false});
        if(!current()){leave();return;}
        if(!valid(data,target))throw Error('成绩没有核对上，请刷新后重试。');
        state=data;
      }catch(e){
        if(!current()){leave();return;}
        detail.replaceChildren(el('p','league-empty',e.message||'暂时看不到成绩，请稍后再试。'));
        reload.disabled=false;reload.focus();
      }finally{busy=false;reload.disabled=false;}
      if(state&&current())draw();
    }
    const bar=el('header','league-bar'),title=el('h1','','小游戏风云榜'),mark=el('b','league-mark'),count=el('b','league-count');
    const reload=button('league-reload','刷新',read),back=button('league-back','返回',leave);
    const nav=el('nav','league-games'),detail=el('section','league-detail'),note=el('p','league-note');
    note.setAttribute('role','status');nav.setAttribute('aria-label','游戏项目');
    bar.append(title,mark,count,reload,back);
    panel.replaceChildren(bar,nav,detail,note,el('p','league-rule','每人每项只记最高成绩，同分按先后排名。星星只作纪念，不兑换奖励。'));
    panel.onkeydown=e=>{
      if(e.isComposing)return;
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();leave();return;}
      const k=ids.findIndex(key=>buttons.get(key)===e.target);
      if(k<0||!['ArrowDown','ArrowUp'].includes(e.key))return;
      e.preventDefault();const next=ids[(k+(e.key==='ArrowDown'?1:-1)+ids.length)%ids.length];
      choose(next);buttons.get(next)?.focus();
    };
    host.addEventListener('box:profile',changed);
    host.addEventListener('box:logout',leave);
    host.addEventListener('box:scenechanged',changed);
    root.addEventListener('pagehide',close,{once:true});
    read();return {close};
  }
  // 只读弹窗：不切换场景或打开对局，保留推推草稿和本局结算画面。
  function show(panel,initial){
    if(panel.open)return;
    panel.showModal();
    let done=false;
    function exit(){
      if(done)return;
      done=true;session.close();panel.oncancel=panel.onclose=null;
      if(panel.open)panel.close();
    }
    const session=mount(panel,{initial,exit});
    panel.oncancel=e=>{e.preventDefault();exit();};
    // close 事件可能在玩家重新打开同一个对话框后才派发。
    panel.onclose=()=>{if(!panel.open)exit();};
    return {close:exit};
  }
  root.BoxScoreboard={mount,show};
  const main=document.getElementById('leagueMain');
  if(main)root.BoxSceneCounter=mount(main,{
    exit:()=>root.parent.postMessage({type:'box-world-close-game'},location.origin),
    travel:(destination,target)=>root.parent.postMessage({type:'box-world:journey-go',rule:'scoreboard',destination,target},location.origin)
  });
})(window);
