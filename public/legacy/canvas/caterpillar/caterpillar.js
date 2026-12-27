// 2012-05-17 两章共用手记。角色、花和树叶图只作插画，任务物品单独记录。
(function(root){
  'use strict';
  const names={ballRoom:'章鱼歌舞城',4:'巴拉布城东',treeHouse:'魔法树屋',mouth:'恐龙岛 · 龙嘴',
    5:'妞妞小庄',ranch:'牧场',mall:'盒子商城'};
  const pages=[
    ['announce','ballRoom','选美','咪咪美人鱼的邀请','“夏天到啦！我想办一场选美大赛，让大家都能上台。你能帮我把消息传出去吗？”',
      '帮咪咪宣传这场比赛。这里的宣传只发生在故事里。','帮咪咪宣传'],
    ['meet','4','城东','谁在抹眼泪？','“我也想参加选美。可是，我要怎么才能变漂亮呢？”城东的毛毛虫揉了揉眼睛。',
      '去干巴巴湿地的魔法树屋，问问 Panda 神有没有办法。','答应帮忙'],
    ['panda','treeHouse','配方','赶得上比赛吗？','Panda 神说，“毛毛虫会自己蜕变，可时间说不准。要是有跳跃花，我就能做一份快速成长剂。”',
      '去恐龙岛的龙嘴找跳跃花。这份成长剂由 Panda 神来做。','记下跳跃花'],
    ['flower','mouth','采花','龙嘴的跳跃花','找到啦！把这朵花带回魔法树屋，毛毛虫就在等它呢。',
      '这朵跳跃花只用于给毛毛虫做快速成长剂。','摘下跳跃花'],
    ['giveFlower','treeHouse','交花','一份快速成长剂','Panda 神伸出手。“花找到了？给我吧，做好就让毛毛虫喝下去。”',
      '交出刚摘的跳跃花，读完第一章。','把花交给 Panda 神'],
    ['nest','treeHouse','做窝','毛毛虫的蜕变','毛毛虫喝下了快速成长剂。Panda 神说，“还得找树叶给它做个窝。去妞妞小庄问问克拉妈妈吧！”',
      '第一章已完成。留在树屋，听完第二章的请求。','去帮它做窝'],
    ['kela','5','妈妈','克拉妈妈的主意','“去牧场找找吧！每次进去能带回一片。集齐五片树叶，就能去找 Panda 神做窝啦。”',
      '从妞妞小庄进牧场。每次只取一片，离开再回来，才能找下一片。','记下牧场的位置'],
    ...Array.from({length:5},(_,i)=>['leaf','ranch','树叶','第 '+(i+1)+' 片树叶',
      '这片叶子正合适！'+(i===4?'带上它，做窝的树叶就凑齐啦。':'把它铺进窝里，毛毛虫就能睡得更舒服。'),
      i===4?'带齐五片，回魔法树屋找 Panda 神。':'收下后先回小庄，再进牧场找下一片。','收下这片叶']),
    ['giveLeaves','treeHouse','交叶','五片叶子铺的小窝','Panda 神数了数，“一、二、三、四、五，刚好！等窝做好，我会把毛毛虫送去请克拉妈妈照看。”',
      '把五片树叶交给 Panda 神。接下来的几天只在故事里度过。','交出五片树叶'],
    ['visit','5','蜕变','几天后……','一双翅膀在妞妞小庄展开。“是我呀！可惜我自己还没看见这对翅膀的样子。”',
      '去城西盒子商城找淘店长，给毛毛虫小姐带一面镜子。','记下镜子的心愿'],
    ['buy','mall','买镜','淘店长的镜子','“给毛毛虫小姐照一照新翅膀？这面镜子卖 50 盒币。”',
      '本机只开放盒币购买。原攻略还提到尖晶石，兑换数量待确认。','买镜子 · 50 盒币'],
    ['mirror','5','送镜','让她看一看','“能让我照照镜子吗？我真想看看，翅膀展开时是什么样子！”',
      '本机安排在妞妞小庄交镜。递给毛毛虫小姐，陪她去参加选美。','递出镜子'],
    ['end','5','','选美大赛第一名！','毛毛虫小姐望着镜子，轻轻展开了翅膀。她走上选美的舞台，拿到了第一名！',
      '毛毛虫的故事结束了。点上面的书签，可以重看遇见她的那一天。']
  ];
  const end=pages.length-1;
  const uint=n=>Number.isSafeInteger(n)&&n>=0;
  const cost=c=>c?.currency==='coins'&&c.price===50&&uint(c.before)&&uint(c.after)&&c.before===c.after+50;
  function verify({profile:p,story:s,receipt:r,replayed},body,same){
    if(!same(s)||!uint(p.coins)||!uint(s.step)||s.step>end||s.done!==(s.step===end)||
       p.inventory?.caps!=null&&!Array.isArray(p.inventory.caps)||
       (p.caterpillar?.step??0)!==s.step||typeof s.ticket!=='string'||!/^[0-9a-f]{32}$/.test(s.ticket)||
       s.flower!==(s.step===4)||s.mirror!==(s.step===15)||s.leaves!==(s.step>=8&&s.step<=12?s.step-7:0)||
       typeof s.leafReady!=='boolean'||s.leafReady&&(s.scene!=='ranch'||pages[s.step][0]!=='leaf')||
       (s.step<15?s.cost!==null:!cost(s.cost))||!Array.isArray(s.history)||s.history.length!==s.step||
       !s.history.every((h,i)=>h?.action===pages[i][0]&&h.scene===pages[i][1]&&uint(h.at)&&uint(h.server)&&h.server>0))return false;
    if(!body)return r==null&&replayed!==true;
    const h=s.history[body.step];
    if(!h||!r||typeof replayed!=='boolean'||r.ticket!==body.ticket||r.ticket===s.ticket||
       r.step!==body.step+1||r.action!==h.action||r.at!==h.at||r.scene!==h.scene||r.server!==h.server||
       !replayed&&(r.step!==s.step||r.scene!==s.scene||r.server!==s.server||body.action==='leaf'&&s.leafReady))return false;
    // 旧单保留原始收支，重读时余额、站台和后续进度都可能已变。
    return body.action==='buy'?cost(r.cost)&&r.cost.before===body.balance&&r.cost.before===s.cost?.before&&
      (replayed||p.coins===r.cost.after):r.cost===null;
  }

  const images={mimi:'../../world-atlas/assets/characters/mermaid-mimi.png',panda:'../../map/npc/panda.png',
    kela:'../../map/npc/kela.png',tao:'../../map/npc/shopkeeper.png',worm:'../../UI/missions/worm.svg',
    leaf:'../../life/field/green/leaf.svg',flower:'../teachers-day/flower.svg'};
  const shark=id=>['shark','10033'].includes(String(id));
  const geared=p=>shark(p.outfit?.hat)&&p.inventory?.caps?.some(row=>shark(row?.[0]));
  function toward(scene,p,place){
    if(place==='ballRoom'){
      if(!geared(p))return ['8','找鲨鱼帽','先到城东码头借鲨鱼帽，戴好后再进马里亚纳。歌舞城里的咪咪美人鱼正在筹备选美。'];
      return scene==='8'?['ballRoom','去歌舞城','进章鱼歌舞城，找咪咪美人鱼。']:['8','去马里亚纳','戴着鲨鱼帽去马里亚纳，再进章鱼歌舞城。'];
    }
    if(place==='ranch'){
      if(scene==='5')return ['ranch','进入牧场','从小庄进牧场后，点图里的树叶。每次进去只能取一片。'];
      return ['5','回妞妞小庄','先回妞妞小庄，再从小庄进入牧场。刷新或换站不会多一片，断线后请从小庄重新进场。'];
    }
    if(place==='mouth'){
      if(scene==='matou')return ['mouth','回码头乘船','戴救生圈，点哒哒号去恐龙岛。从海滩上岛，找到沉睡器。'];
      if(scene==='beach')return ['mouth','上恐龙岛','上岛后去沉睡器变身，再进恐龙丛林。'];
      if(scene==='dinosaur')return ['mouth',['zztest','10110'].includes(String(p.outfit?.hat))?'去恐龙丛林':'去沉睡器变身','变身后进恐龙丛林，挑战登上龙嘴。'];
      if(scene==='forest')return ['mouth','挑战登上龙嘴','点龙嘴入口，成功登顶后，从剧情任务书再打开这一页采花。'];
      if(['stonehenge','tribe'].includes(scene))return ['mouth','返回上岛路线','先回恐龙岛，再进恐龙丛林挑战登顶。'];
      return ['mouth','去码头乘船','去城东码头戴救生圈，乘哒哒号到恐龙岛。上岛后用沉睡器变身，去丛林挑战登顶。'];
    }
    return [place,'去'+names[place],({4:'选美的消息传到了城东，那里有一只毛毛虫正在哭。',
      treeHouse:'回到干巴巴湿地的魔法树屋，和 Panda 神说说话。',5:'到妞妞小庄后，继续这一页故事。',mall:'去巴拉布城西的盒子商城找淘店长。镜子要花 50 盒币，购买前可以再想想。'})[place]];
  }

  let review=null,found=null;
  function draw({$,source,body,scene,list,nav,note,button,el,go,check,send,refresh,redisplay}){
    const {story:s,profile:p}=source;
    const reading=uint(review)&&review<s.step,n=reading?review:s.step;
    const [action,place,,title,line,clue,label]=pages[n];
    const finish=n===end,leaf=action==='leaf',buy=action==='buy';
    const blocked=!!p.visitOwner||p.visitTeamId!=null||scene==='dada'||scene==='divingroom';
    const travel=!finish&&!reading&&(scene!==place||n===0&&!geared(p)||leaf&&!s.leafReady);
    const picking=(leaf||n===3)&&!reading&&!blocked&&!travel&&found!==s;
    const show=i=>{review=i<s.step?i:null;found=null;redisplay();};
    function image(parent,key,cls){
      const img=el('img',null,cls);img.src=images[key];img.alt='';parent.append(img);
    }
    $('counts').textContent=s.done?'两章已读完':'已记录 '+s.step+' / '+end;
    const tabs=el('nav',null,'tabs');
    tabs.setAttribute('aria-label','已记录的情节可以回顾');
    for(const i of [0,1,2,3,4,5,6,7,12,13,14,15]){
      const tab=pages[i][2],current=n===i||leaf&&i===7;
      const b=button(tabs,tab,()=>show(i),current?'current':i<s.step?'read':'',i>s.step);
      if(current)b.setAttribute('aria-current','step');
      if(i<s.step)b.setAttribute('aria-label','回顾'+tab);
    }
    const spread=el('article',null,'spread'),stage=el('figure',null,'stage '+action),text=el('section',null,'words');
    list.append(tabs,spread);spread.append(stage,text);
    const map=el('img',null,'map');map.alt='';
    map.src=place==='ranch'?'/map/restored/ranch-oath-clean-v1.png':'/map/'+place+'.jpg';
    stage.append(map,el('figcaption',names[place]));
    const speaker=({announce:'mimi',meet:'worm',panda:'panda',giveFlower:'panda',nest:'panda',kela:'kela',giveLeaves:'panda',buy:'tao'})[action];
    if(speaker)image(stage,speaker,'portrait '+speaker);
    if(picking){
      const target=button(stage,leaf?'找树叶':'找跳跃花',()=>{found=s;redisplay();},'find spot'+n);
      image(target,action,'target');
    }else if((leaf||n===3)&&(!travel||reading))image(stage,action,'picked');
    if(n===4)image(stage,'flower','parcel');
    if(n===5)image(stage,'worm','parcel');
    if(n===13&&!travel||n>=15)stage.append(el('span',null,'wings'));
    if(n>=14){
      const glass=el('span',null,'mirror');
      if(finish||n===15&&reading)glass.append(el('span',null,'reflection'));
      stage.append(glass);
    }
    if(leaf||n===12){
      const amount=leaf?n-7+Number(reading):5;
      const tray=el('div',null,'tray');
      for(let i=0;i<5;i++)image(tray,'leaf',i<amount?'kept':'empty');
      tray.append(el('b',amount+' / 5'));stage.append(tray);
    }
    text.append(el('b',(reading?'回顾 · ':'')+(n<5?'第一章 · 快速成长剂':'第二章 · 毛毛虫的蜕变'),'chapter'),el('h2',title));
    const cue=line=>text.append(el('p',line,'cue'));
    const stock=line=>text.append(el('b',line,'stock'));
    if(n>=14&&s.cost)stock('购镜收据 · '+s.cost.before+' → '+s.cost.after+' 盒币');
    else if(buy)stock('现有 '+p.coins+' 盒币 · 需 50 盒币');
    if(leaf)stock('树叶 · 已收 '+(n-7+Number(reading))+' / 5 片');
    if(!reading&&s.flower)stock('已带上跳跃花');
    if(!reading&&s.mirror)stock('已带上镜子');
    if(!reading&&!finish&&blocked){
      text.append(el('p','已记录的故事可以随时回顾。'));
      cue('回到公共场景，再打开剧情任务书继续。');
      note(scene==='dada'?'先下船，再继续故事。':scene==='divingroom'?'请先从舱门退房。':'作客期间只能回顾。');
    }else if(travel){
      const [destination,where,directions]=toward(scene,p,place);
      text.append(el('p',directions));
      cue(n===13?'“几天后”是故事里的时间，现在就可以去看它。':n===15?'本机安排在小庄交镜，不再支付盒币。':
        n===3?'登顶以后，在这里点一下跳跃花。':leaf?'每次进场只能收一片，手册会记住已收下的树叶。':'到场后再和故事里的伙伴见面。');
      note(n===15?'镜子已买好，带回小庄给毛毛虫小姐吧。':'点下方按钮出发，途中可以从剧情任务书重新打开这一页。');
      button(nav,where,()=>go(destination,'caterpillar',true),'accept');
    }else if(picking){
      text.append(el('p',leaf?'看看牧场，这次的树叶躲在哪儿？':'找找看，哪一朵是 Panda 神要的跳跃花？'));
      cue('先点左边画面里的'+(leaf?'树叶':'花')+'，再按下方的按钮收下它。');
      note('点画面只会找到它，确认后才记进手册。');
    }else{
      text.append(el('p',line));cue(clue);
      if(reading){
        note('在 '+s.history[n].server+' 号站台记录 · 回顾时不会重复收取道具或盒币。');
        if(n+1<s.step)button(nav,'下一幕',()=>show(n+1));
        button(nav,s.done?'回到结局':'继续故事',()=>show(s.step),'accept');
      }else if(finish){
        note('两章已完成 · 选美冠军是毛毛虫小姐。');
        button(nav,'从头回顾',()=>show(0),'accept');
      }else{
        const data={action,step:n,ticket:s.ticket,confirmed:true};
        if(buy){
          note(p.coins<50?'还差 '+(50-p.coins)+' 盒币，攒够后再来找淘店长。':'购买前可查看余额变化，并随时取消。');
          button(nav,label,()=>check('确定向淘店长买一面镜子吗？\n将支付 50 盒币，余额从 '+p.coins+' 变为 '+(p.coins-50)+' 盒币。\n镜子只用于本故事，交镜时不再扣费。',
            {...data,currency:'coins',price:50,balance:p.coins},'按“再想想”或 Esc 取消，余额不会改变。'),'accept',p.coins<50);
        }else{
          note(n===5?'第二章从这一页开始。':n===15?'交镜不再扣费。':'点下方绿色按钮记录这一步。');
          const accept=button(nav,label,()=>send(data),'accept');
          if(found===s)accept.focus();
        }
      }
    }
    if(!reading&&body&&source.replayed)note('原收据已核对，没有重复记录或扣费。');
    if(!reading&&!finish)button(nav,'刷新',refresh,'quiet');
    button(nav,'返回场景',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/caterpillar',verify,draw,
    watch:p=>[p.caterpillar?.step,p.visitOwner,p.visitTeamId,p.coins,p.outfit?.hat,
      p.caterpillar?.step===14?p.revision:null,p.caterpillar?.step?null:p.inventory?.caps]});
})(window);
