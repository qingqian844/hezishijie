// 蜂蜜的诱惑。地瓜只看本人的任务进度，蜂蜜的库存和好友家授粉仍由原有玩法管理。
(function(root){
  'use strict';
  const actions=['enroll','agree','finish'];
  const privateRooms=new Set(['home','homeEarly','farm','garage','spiritRoom','strawberry1','bear1','garden1',
    'mushroom1','story1act1','tang','hmos','spriteTrial','trialFire','trialWater','trialWood','trialThunder','trialCave']);
  const confined=scene=>scene==='dada'||scene==='divingroom';
  const available=scene=>!!scene&&typeof scene==='string'&&!confined(scene)&&!privateRooms.has(scene);
  const self=p=>!p.visitOwner&&p.visitTeamId==null;
  const bee=id=>['10112','bee'].includes(String(id));
  const cap=p=>String(p.inventory.caps.find(row=>Array.isArray(row)&&bee(row[0]))?.[0]||'');
  const uint=n=>Number.isSafeInteger(n)&&n>=0;
  const stock=p=>p.inventory.items.reduce((count,row)=>{
    if(!Array.isArray(row)||String(row[1])!=='12139')return count;
    const n=row[3]===undefined?1:row[3];
    return count+(uint(n)&&n<=1000000?n:0);
  },0);
  const day=86400000,offset=8*3600000;
  const date=ms=>new Date(ms).toISOString().slice(0,16).replace('T',' ');
  function verify({profile:p,honey:h,receipt:r,replayed},body,same){
    if(!same(h)||!uint(h.step)||h.step>3||(p.honeyStory?.step??0)!==h.step||
       typeof h.ticket!=='string'||!/^[0-9a-f]{32}$/.test(h.ticket)||
       !uint(h.day)||h.day>100000000||h.goal!==100||h.dailyLimit!==10||!uint(h.today)||h.today>10||
       !uint(h.progress)||h.progress>100||h.step<2&&h.progress!==0||h.step===3&&h.progress!==100||
       h.ready!==(h.step===2&&h.progress===100)||h.done!==(h.step===3)||
       !uint(h.stock)||stock(p)!==h.stock||!Array.isArray(p.inventory.caps)||h.bee!==cap(p)||
       h.wearing!==(!!h.bee&&bee(p.outfit?.hat))||
       !Array.isArray(h.history)||h.history.length!==h.step||
       !h.history.every((row,i)=>row?.action===actions[i]&&uint(row.server)&&row.server>0&&
         uint(row.at)&&row.at<=100000000*day-offset&&(i?row.scene==='square':available(row.scene))))return false;
    if(!body)return r==null&&replayed!==true;
    const row=h.history[body.step];
    if(!row||!r||r.step!==body.step+1||r.action!==row.action||r.ticket!==body.ticket||
       r.ticket===h.ticket||r.scene!==row.scene||r.at!==row.at||r.server!==row.server||typeof replayed!=='boolean')return false;
    // 查旧单仍保留当前场景、累计进度和现有背包，不把旧的数字带回去。
    return replayed||r.step===h.step&&r.server===h.server&&r.scene===h.scene&&self(p)&&
      (r.action!=='agree'||h.progress===0);
  }

  let history=false;
  function draw({$,source,body,scene,list,nav,note,button,el,go,send,refresh,redisplay}){
    const {honey:h,profile:p}=source;
    const talking=location.hash==='#yambean'&&scene==='square'&&self(p);
    const collecting=h.step===2&&!h.ready,full=h.today===h.dailyLimit;
    const visiting=scene==='home'&&p.visitOwner&&p.visitOwner!==p.account;
    const checked=body&&source.replayed;
    history=history&&h.step>0;
    $('counts').textContent=history?'我的记录':h.ready?'可以回报地瓜':['等你接取','已接取','采蜜中','已完成'][h.step];
    const route=el('ol',null,'route'),now=h.done?4:h.ready?3:h.step;
    for(const [i,label] of ['任务书接取','找地瓜','帮好友授粉','回广场'].entries()){
      const tab=el('li',(i<now?'✓ ':i+1+' ')+label,i<now?'past':i===now?'now':'');
      if(i===now)tab.setAttribute('aria-current','step');
      route.append(tab);
    }
    const spread=el('article',null,'spread'),picture=el('figure',null,'picture'),text=el('section',null,'words');
    list.append(route,spread);spread.append(picture,text);
    function art(src,cls,alt=''){
      const image=el('img',null,cls);image.src=src;image.alt=alt;picture.append(image);
    }
    const yard=collecting&&h.wearing;
    art(yard?'/map/restored/home-yard-flower-clean-v1.png':'/map/square.jpg','map');
    picture.append(el('figcaption',yard?'好友小家 · 果丁丁':'盒子广场 · '+(collecting?'蜜蜂孵化器':'地瓜')));
    if(yard){
      art('../../life/yard-flower/hua_5.png','flower');
      art('../../life/yard/bee.png','flying');
    }else if(collecting){
      art('../../UI/collection-native/bee-hatcher.png','machine');
      art('../../life/yard/bee.png','flying');
    }else{
      art('../../map/npc/yambean.png','yambean');
      art('../../life/yard/honey.svg','jar');
    }
    const bottom=el('div',null,'meter'),bar=el('progress');
    bar.max=100;bar.value=h.progress;bar.setAttribute('aria-label','答应地瓜后新采的蜂蜜');
    bottom.append(el('b','新采 '+h.progress+' / 100 瓶'),bar);picture.append(bottom);

    const headline=s=>text.append(el('h2',s));
    const line=s=>text.append(el('p',s));
    const detail=s=>text.append(el('p',s,'detail'));
    const travel=(label,to,cls='accept')=>button(nav,label,()=>go(to,'honey',true),cls);
    const confirm=label=>button(nav,label,()=>send({action:actions[h.step],step:h.step,ticket:h.ticket,confirmed:true}),'accept');
    const toggle=()=>{history=!history;redisplay();};
    if(history){
      headline('我的采蜜记录');
      for(const [i,row] of h.history.entries()){
        const stamp=el('p',null,'stamp');
        stamp.append(el('b',['接取任务','答应地瓜','完成任务'][i]),
          el('span',date(row.at+offset)+' · '+row.server+' 号站'));
        text.append(stamp);
      }
      detail('时间按北京时区显示。授粉明细可以在自家蜂巢的“授粉记录”里查看。');
      note('查看记录不会重复接取或完成任务。');
      button(nav,'返回任务',toggle,'accept');
    }else{
      if(h.done){
        headline('一百瓶，集齐啦！');
        line('地瓜看完了你的采蜜记录。“谢谢你，帮小伙伴的花儿结出了这么多果实！”');
        detail('完成时间 '+date(h.history[2].at+offset)+'（北京时间）。这次回报未扣除蜂蜜，记录可以随时回看。');
        note('本机暂定完成一轮后只回顾，原版奖励仍待核实。');
      }else if(confined(scene)){
        headline('等到岸再继续吧');
        line('手册会记住进度。离开这里后，从任务书的“每日任务”再打开这一页。');
        note(scene==='dada'?'请先下船。':'请先从潜水客栈的舱门退房。');
      }else if(h.step===0){
        headline('地瓜想尝尝花蜜');
        line('到盒子广场找地瓜，变成小蜜蜂，帮朋友家的花儿授粉。每次成功都能采到一瓶蜂蜜。');
        detail('答应地瓜后才开始计数，集满 100 瓶回广场找他。每天最多帮 10 家，至少要 10 天。');
        if(available(scene)&&self(p)){
          note('先接下任务，再到盒子广场答应地瓜。接取不会改变正在做的公民任务。');
          confirm('接取任务');
        }else note('请先回公共场景，再从任务书的“每日任务”接取。');
      }else if(h.step===1){
        if(talking){
          headline('地瓜的请求');
          line('“朋友家的小花开啦！你愿意去帮忙授粉，采满一百瓶蜂蜜后回来告诉我吗？”');
          detail('本机暂定从答应这一刻开始，跨日累计。之前的授粉、背包里的蜂蜜和买来的蜂蜜都不计入。');
          note('答应后开始记录。完成时只核对新采数量，不收走蜂蜜。');
          confirm('答应地瓜');
        }else{
          headline('先去找地瓜');
          line('地瓜在盒子广场等你。和他聊聊，选“蜂蜜的诱惑”，再答应他的请求。');
          detail('还没答应地瓜。现在授粉会照常获得蜂蜜，但不会计入这次任务。');
          note('在广场对话里点“答应地瓜”后才开始记录。');
          travel('去找地瓜','yambean');
        }
      }else if(h.ready){
        headline('集齐了 100 瓶蜂蜜');
        if(talking){
          line('“你真的帮小伙伴们授粉一百次了！能让我看看你的采蜜记录吗？”');
          detail('本机暂定只向地瓜回报记录，完成不扣库存。原奖励待考，暂不发放。');
          note('背包里的蜂蜜可以另作他用，不影响任务完成。');
          confirm('向地瓜回报');
        }else{
          line('回到盒子广场找地瓜，选“蜂蜜的诱惑”，告诉他已经采够啦。');
          detail('按新采次数完成，背包现有数量可以少于 100 瓶。');
          note('在地瓜面前确认回报后，才能完成这次任务。');
          travel('去找地瓜','yambean');
        }
      }else if(full){
        headline('今天已帮满 10 家');
        line('果丁丁结出了果实，小蜜蜂也该歇一歇了。换站不会增加次数。');
        detail('还差 '+(100-h.progress)+' 瓶。按北京时间过了零点再点“刷新”，已记下的进度会保留。');
        note('当天次数包含答应地瓜之前的授粉。');
      }else if(!h.wearing){
        headline('先变成小蜜蜂');
        line('到盒子广场，亲手点一下图里这样的“蜜蜂孵化器”，戴好小蜜蜂帽。');
        detail(h.bee?'背包里已经有小蜜蜂帽，也可以从盒帽栏戴上。':'还可以在自家的蜂巢储物柜领取小蜜蜂帽。');
        note('戴好后从“每日任务”重开手册，就能去找朋友了。');
        travel('去找蜜蜂孵化器','bee');
      }else{
        headline('还差 '+(100-h.progress)+' 瓶蜂蜜');
        line(visiting?'回到朋友的院子，找已经开花的果丁丁，点“为小花授粉”。':
          '在“默认好友”里点好友头像打开名片，选“拜访小家”。找到开花的果丁丁，点“为小花授粉”。');
        detail('每天每家一次，最多帮 10 家。每次只记一瓶，蓝花也一样。用掉蜂蜜不会减少任务进度。');
        note('当天还可以帮 '+(10-h.today)+' 家。成功后重开每日任务查看记录。');
        if(visiting)button(nav,'回院子授粉',()=>go(),'accept');
        travel('找朋友','friends',visiting?'quiet':'accept');
      }
      if(checked)note('原收据已核对，未重复记账。');
      if(h.step)button(nav,'查看记录',toggle);
      button(nav,'刷新',refresh,'quiet');
    }
    const stats=el('div',null,'stats');
    stats.append(el('b','背包蜂蜜 '+h.stock+' 瓶'),el('span',date(h.day*day).slice(5,10)+' · 当天授粉 '+h.today+' / 10 家'));
    text.append(stats);
    button(nav,'返回场景',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/honey-story',verify,draw,
    watch:p=>[p.honeyStory?.step,p.visitOwner,p.visitTeamId,p.outfit?.hat,p.inventory?.caps,p.inventory?.items]});
})(window);
