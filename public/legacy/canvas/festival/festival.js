// The archive lists five titles and fifteen rewards. Games and layout are
// local. Do not send quantities, balances, step indexes or guessed prizes.
(function(root){
  'use strict';
  const topics=['过腊八喽','准备过大年','合家欢乐','正月闹新春','喜闹元宵'];
  const foods=['红枣','鲜肉','白菜','冬笋','猪蹄'];
  const costumes=[['10360','小小鞭炮'],['10361','红鲤鱼'],['10362','小小财神'],['10363','旺福小蛇'],['10364','炫彩荷花灯'],['10359','福气小棉袄']];
  const directions={find:'选一选 · 不分先后',word:'填一填 · 按空格顺序',sort:'排一排 · 按先后顺序',riddle:'猜一猜 · 单选'};
  let chapter=-1,step=0,special=location.hash==='#special';
  const games=['放鞭炮','鲤鱼跳龙门','挖元宝','拜大年','赏花灯'];
  const toys=['溜溜球','跳跳蛙','七彩风车','橡皮泥','纸飞机'];
  let wheel=location.hash==='#toys'?-2:location.hash==='#familyHat'?2:-1;
  function verify({festival:f,receipt:r,profile,replayed},body,same){
    if(!Array.isArray(f?.lanterns)||f.lanterns.length>8||!f.lanterns.every((n,i,a)=>
      Number.isInteger(n)&&n>=0&&n<8&&(!i||n>a[i-1])))return false;
    if(!Number.isInteger(f?.family?.step)||f.family.step<0||f.family.step>4||!Number.isSafeInteger(f.family.completed)||
      f.family.completed<0||f.family.step===4&&!f.family.completed)return false;
    if(!Number.isInteger(f?.prep?.step)||f.prep.step<0||f.prep.step>8||!Number.isSafeInteger(f.prep.completed)||
      f.prep.completed<0||f.prep.step===8&&f.prep.completed===0)return false;
    if(!Number.isInteger(f?.labaSeq)||f.labaSeq<0||f.labaSeq>11)return false;
    if(!same(f)||f.scene!=='newYearPlaza'||!Array.isArray(f.chapters)||f.chapters.length!==5)return false;
    const seen=new Set();
    for(const [i,c] of f.chapters.entries()){
      if(c?.name!==topics[i]||c.material?.name!==foods[i]||c.material.id!=='710000'+(35+i)||
        !Array.isArray(c.steps)||c.steps.length!==(i===0?3:4))return false;
      for(const [j,s] of c.steps.entries()){
        if(!s?.title||!s.prompt||!Array.isArray(s.choices)||s.choices.length>5||
           new Set(s.choices).size!==s.choices.length||s.choices.some(w=>typeof w!=='string'||!w)||
           !Number.isInteger(s.need)||s.need<1||s.need>3||s.need>=s.choices.length||
           !Object.hasOwn(directions,s.kind)||!(/^[0-9a-f]{32}$/).test(s.ticket)||seen.has(s.ticket)||
           typeof s.done!=='boolean'||s.reward!==(i===0||j!==1)||s.done&&j&&!c.steps[j-1].done)return false;
        seen.add(s.ticket);
      }
    }
    if(f.chapters[2].steps.some((card,i)=>(f.family.completed||i<f.family.step)&&!card.done))return false;
    const pair=f.pair;
    const subset=(list,ids)=>Array.isArray(list)&&list.length<=5&&new Set(list).size===list.length&&list.every(id=>ids.includes(id));
    if(!Number.isSafeInteger(pair?.matches)||pair.matches<0||
      !subset(pair.today,costumes.slice(0,5).map(([id])=>id))||pair.matches<pair.today.length||
      !subset(pair.toys,toys.map((_,i)=>'7100004'+i)))return false;
    if(f.envoyUntil!==null&&(!Number.isSafeInteger(f.envoyUntil)||f.envoyUntil<=0))return false;
    if(!Array.isArray(profile.inventory.caps)||!Array.isArray(f.hats)||f.hats.length!==costumes.length)return false;
    for(const [i,h] of f.hats.entries()){
      const [id,name]=costumes[i];
      if(h?.id!==id||h.name!==name||h.chapter!==(i===5?null:i)||!(/^[0-9a-f]{32}$/).test(h.ticket)||seen.has(h.ticket)||
        !['ready','owned','reserved','claimed','locked'].includes(h.status))return false;
      seen.add(h.ticket);
      if(!/^[0-9a-f]{32}$/.test(h.craft?.ticket)||seen.has(h.craft.ticket))return false;
      const legacy=h.status,make=h.craft.status;
      if(i<5||['owned','claimed'].includes(legacy)){
        if(legacy!==make)return false;
      }else if(f.envoyUntil===null?make!=='locked':!['ready','reserved'].includes(make))return false;
      seen.add(h.craft.ticket);
      const complete=(i===5?f.chapters:[f.chapters[i]]).every(c=>c.steps.every(s=>s.done));
      if(h.status==='ready'&&!complete||h.status==='locked'&&complete||
        (h.status==='owned')!==profile.inventory.caps.some(row=>Array.isArray(row)&&String(row[0])===id))return false;
    }
    if(!body)return true;
    if(body.action==='craftHat'){
      const h=f.hats.find(item=>item.id===body.hatId);
      const stamps=h?.chapter==null?[]:f.chapters[h.chapter].steps.filter(s=>s.reward&&s.done).map(s=>s.ticket);
      if(!h||h.craft.ticket!==body.ticket||r.ticket!==body.ticket||r.hatId!==h.id||
        typeof r.changed!=='boolean'||typeof replayed!=='boolean'||
        !(h.status==='owned'||h.status==='claimed'&&(!r.changed||replayed))||
        !Array.isArray(r.selection)||r.selection.length!==stamps.length||
        !r.selection.every((t,k)=>stamps.includes(t)&&t===body.selection[k]))return false;
      return !r.changed||Number.isSafeInteger(r.revision)&&r.revision<=profile.revision;
    }
    if(body.action==='claimHat'){
      const h=f.hats.find(item=>item.id===body.hatId);
      return h&&h.ticket===body.ticket&&r.ticket===h.ticket&&r.hatId===h.id&&typeof r.changed==='boolean'&&
        (h.status==='owned'||h.status==='claimed'&&(!r.changed||replayed===true));
    }
    const c=f.chapters[chapter],s=c?.steps[step];
    return s&&r.ticket===s.ticket&&r.ticket===body.ticket&&Array.isArray(r.selection)&&r.selection.length===s.need&&
      r.selection.every((n,k)=>body.selection[k]===n)&&typeof r.changed==='boolean'&&typeof r.correct==='boolean'&&
      typeof r.feedback==='string'&&(!r.correct||s.done)&&(!r.changed||r.correct&&s.reward&&
        Number.isSafeInteger(r.revision)&&r.revision<=profile.revision&&
        (replayed===true&&profile.revision>r.revision||
          profile.inventory.items.some(row=>Array.isArray(row)&&row[1]===c.material.id&&row[0]===c.material.name)));
  }

  function ledgerButton(ui,show,from){
    const b=ui.button(ui.list,'福气火柴　'+ui.source.festival.pair.matches,()=>ledger(ui,show,from),'to-ledger');
    b.setAttribute('aria-label','查看互动记录');
  }
  function ledger(ui,show,from){
    const {list,nav,button,go,note,el,$,source:{festival:{pair}}}=ui;
    wheel=-2;
    $('title').textContent='闹新春 · 互动记录';
    $('rules').textContent='本机按北京时间每日刷新　·　福气火柴累计在手册里　·　玩具与拜年答题每天共领一次';
    const head=el('div',null,'pair-total');
    head.append(el('b','福气火柴　'+pair.matches+' 根'),el('b','今日合作　'+pair.today.length+' / 5'),
      el('b','今日玩具　'+pair.toys.length+' / 5'));
    const board=el('div',null,'game-ledger');
    list.replaceChildren(head,board);nav.replaceChildren();
    for(const [i,name] of games.entries()){
      const [id,hat]=costumes[i],got=pair.toys.includes('7100004'+i),played=pair.today.includes(id);
      const tile=button(board,name,()=>studio(ui,show,i),'summary-slot');
      tile.setAttribute('aria-label','查看'+hat);
      tile.append(el('i',null,'hat-frame hat'+id),el('b',played?'已合作':'未合作',played?'got':''),
        el('i',null,'food food-'+i),el('span',toys[i]+(got?' · 已领':''),got?'got':''));
    }
    note('戴帽点同场伙伴，选「闹新春」。每项每天首次完成，双方各得 1 根火柴和 1 盒币。\n对方戴同款或福气小棉袄，自己还可领对应玩具。');
    button(nav,'回广场',()=>go(),'quiet');
    button(nav,'绚丽大变身',()=>studio(ui,show,from??0),'accept');
    button(nav,'家具喜来乐',()=>go('room','spring',true),'album');
    button(nav,'刷新记录',ui.refresh,'quiet');
    button(nav,'新年特辑',()=>{wheel=-1;special=true;list.replaceChildren();nav.replaceChildren();draw({...ui,body:null});},'album');
  }
  function studio(ui,show,index=0,result){
    const {list,nav,source:{festival:{hats,chapters},replayed},button,go,note,el,check,$}=ui;
    const h=hats[index],coat=index===5,recipe=h.craft,status=recipe.status;
    wheel=index;
    $('title').textContent='绚丽大变身';
    $('rules').textContent='原版配方用量待考　·　本机按年货记录打造，不扣背包　·　打造与衣架共用一份盒帽';
    const desk=el('div',null,'atelier'),shelf=el('div',null,'patterns');
    list.replaceChildren(desk);nav.replaceChildren();desk.append(shelf);ledgerButton(ui,show,index);
    const icon=hat=>{const a=el('i',null,'hat-frame hat'+hat.id);a.setAttribute('aria-hidden','true');return a;};
    const names={owned:'已拥有',ready:'能打造',reserved:'托管中',claimed:'已领过',locked:'收集中'};
    for(const [i,item] of hats.entries()){
      const cell=button(shelf,null,()=>studio(ui,show,i),'sketch '+item.craft.status);
      cell.setAttribute('aria-label','查看'+item.name);
      cell.setAttribute('aria-pressed',String(i===index));
      cell.append(icon(item),el('span',item.name));
    }
    const page=el('div',null,'tailor'),tray=el('div',null,'sample'),panel=el('div',null,'formula');
    page.append(tray,panel);desk.append(page);
    const title=el('h2',h.name),turn=el('div',null,'spin'),big=icon(h);
    const podium=el('div',null,'podium');podium.append(big);
    tray.append(title,podium,turn);
    let dir=0;
    const move=d=>{
      dir=(dir+d+8)%8;
      big.style.setProperty('--frame',(dir>4?8-dir:dir)*25+'%');
      big.style.setProperty('--flip',dir>4?'-1':'1');
      facing.textContent=(dir+1)+' / 8';
    };
    button(turn,'左转',()=>move(-1),'spin-key');
    const facing=el('span','1 / 8');turn.append(facing);
    button(turn,'右转',()=>move(1),'spin-key');
    const top=el('h3',coat?'密使专属':'收集'+chapters[index].material.name);
    top.append(el('span',coat&&status==='locked'?'需密使':names[status],'tag '+status));panel.append(top);
    const signed=new Set(),earn=coat?[]:chapters[index].steps.filter(s=>s.reward);
    const available=earn.filter(s=>s.done).length;
    const paper=el('div',null,'passes');
    const intro=coat?'穿上福气小棉袄，可以参加五种新年盒帽互动。':
      status==='owned'?'「'+chapters[index].name+'」的年货记录保留在这里。':
      '在「'+chapters[index].name+'」收集年货，点下方三张小票盖章。';
    panel.append(el('p',intro),paper);
    if(coat){
      paper.append(el('b','福','embroidered'),el('span',status==='locked'?'城东海报可查密使体验':'百搭盒帽'));
    }else{
      for(const s of earn){
        const n=chapters[index].steps.indexOf(s)+1;
        const tile=button(paper,null,()=>{
          if(signed.has(s.ticket))signed.delete(s.ticket);else signed.add(s.ticket);
          tile.setAttribute('aria-pressed',String(signed.has(s.ticket)));update();
        },'stub',!s.done||status!=='ready');
        const label='第'+n+'步';
        tile.append(el('i',null,'food food-'+index),el('b',s.done?label:'未领'));
        tile.setAttribute('aria-label','盖章'+label+foods[index]);
        tile.setAttribute('aria-pressed','false');
      }
    }
    const band=el('div',null,'banner');
    if(coat)band.append(el('b','放鞭炮、跳龙门、挖元宝、拜年、赏花灯'));
    else band.append(el('span','同场 · '+games[index]),el('i',null,'food food-'+index),el('b','互动玩具　'+toys[index]));
    page.append(band);
    button(nav,'回广场',()=>go(),'quiet');
    let make;
    const update=()=>{
      if(!make)return;
      make.disabled=!coat&&signed.size!==earn.length;
      note(coat?'密使有效期内可以免费打造，不用集齐五章。':
        make.disabled?'已盖章 '+signed.size+' / 3　再点已盖章的小票可以撤回。':'三份年货都盖好章啦！打造不会扣除背包里的年货。');
    };
    if(status==='ready'){
      make=button(nav,'打造'+h.name,()=>check('免费打造「'+h.name+'」？',
        {action:'craftHat',ticket:recipe.ticket,hatId:h.id,selection:[...signed]},
        '每款只有一顶，打造和旧衣架都能查到。不扣年货、盒币或盒晶。'),'accept');
      update();
    }else if(status==='locked'){
      button(nav,coat?'去城东看体验':'去收集'+foods[index],
        ()=>coat?go('trial','spring',true):show(index),'accept');
      note(coat?'密使可以免费打造。原衣架保留本机五章纪念奖励。':
        '收集进度 '+available+' / 3　完成有年货标记的步骤后，再来打造。');
    }else if(status==='owned'){
      button(nav,'在背包查看',()=>go(h.id,'spring',true),'accept');
      note((result&&result.changed?(replayed?'已核实，':'打造完成，'):'')+h.name+'已在背包里。戴好后点同场伙伴，选「闹新春」。');
    }else note(status==='reserved'?'这顶盒帽还在跳蚤市场托管中。':'这顶盒帽已领过，不会重复发放。');
    button(nav,'新春衣架',()=>wardrobe(ui,show),'album');
    button(nav,'新年特辑',()=>{wheel=-1;special=true;list.replaceChildren();nav.replaceChildren();draw({...ui,body:null});},'quiet');
  }

  function wardrobe(ui,show,result){
    resetTitle(ui);wheel=-1;special=false;
    const {source,list,nav,note,button,el,go,send}=ui;
    const {hats,chapters}=source.festival;
    list.replaceChildren(el('h2','新春衣架','rack-title'));
    nav.replaceChildren();
    const rack=el('div',null,'rack');list.append(rack);
    for(const [i,h] of hats.entries()){
      const card=el('div',null,'hat-card');
      const art=el('span',null,'hat-frame hat'+h.id);
      art.setAttribute('aria-hidden','true');
      const info=el('div',null,'hat-info'),chapterName=i<5?chapters[i].name:'全部五章';
      info.append(el('strong',h.name),el('small',chapterName));
      card.append(art,info);
      if(h.status==='ready'){
        const claim=button(card,'领取',()=>send({action:'claimHat',hatId:h.id,ticket:h.ticket}),'accept');
        claim.setAttribute('aria-label','领取'+h.name);
      }else if(h.status==='locked'){
        const index=i<5?i:chapters.findIndex(c=>c.steps.some(s=>!s.done));
        const more=button(card,'点灯',()=>show(index),'quiet');
        more.setAttribute('aria-label',i===5?'继续点灯集齐五章':'前往'+chapterName);
      }else{
        card.append(el('b',({owned:'已拥有',reserved:'托管中',claimed:'已领过'})[h.status],'owned'));
      }
      rack.append(card);
    }
    const h=result&&hats.find(h=>h.id===result.hatId);
    note(h?h.name+(h.status==='owned'?'已放入背包，打开「背包 → 盒帽」就能戴。':'已领取过，不会重复发放。'):
      '每章点完灯笼可免费领一顶盒帽，五章集齐再领福气小棉袄。每款只领一次，不扣年货。');
    button(nav,'回广场',()=>go(),'quiet');
    button(nav,'回去点灯',()=>show(chapter,step),'accept').focus();
    button(nav,'绚丽大变身',()=>studio(ui,show),'album');
  }

  function rackButton(ui,show){
    const b=ui.button(ui.nav,'新春衣架',()=>wardrobe(ui,show),'rack-link');
    const n=ui.source.festival.hats.filter(h=>h.status==='ready').length;
    b.setAttribute('aria-label','新春衣架');
    if(n){b.setAttribute('data-ready',String(n));b.title='可领取 '+n+' 款盒帽';b.setAttribute('aria-description',b.title);}
  }

  function edition(ui,show,art){
    const {source,list,nav,note,button,el,go}=ui;
    const {chapters,labaSeq:n,prep,family,lanterns}=source.festival;
    const box=el('section',null,'edition');
    button(box,'绚丽大变身',()=>studio(ui,show),'open-studio').setAttribute('aria-label','绚丽大变身');
    button(nav,'奇妙变变变',()=>go('spells','spring',true),'to-edition back-lights');
    button(box,'家具喜来乐',()=>go('room','spring',true),'open-studio open-room');
    ledgerButton(ui,show);
    box.append(el('h2','新年特辑　·　欢喜闹新年'));
    const board=el('div',null,'spring-pages');
    box.append(board);list.append(box);
    for(const [i,c] of chapters.entries()){
      const first=i===0;
      const choose=()=>first?go('laba','spring',true):i===1?go('prep','spring',true):i===2?go('family','spring',true):i===4?go('lantern','spring',true):show(i);
      const page=button(board,c.name,choose,'spring-page');
      page.setAttribute('aria-label',first?'去上腊八课':c.name);
      page.append(art(i),el('b',first?'食神奶奶':i===1?'张灯结彩':i===2?'团圆饭':i===4?'看花灯':c.material.name),
        el('small',first?'学完 '+Math.ceil(n/2)+' / 6 步':i===1?'进度 '+prep.step+' / 8':i===2?'进度 '+family.step+' / 4':i===4?'看过 '+lanterns.length+' / 8 段':c.steps.filter(s=>s.done).length+' / '+c.steps.length+' 盏灯'));
    }
    note('点「合家欢乐」包饺子、搓汤圆。点「喜闹元宵」看八段灯会故事。');
    button(nav,'回广场',()=>go(),'quiet');
    button(nav,'蛇年运势',()=>go('fortune','spring',true),'daily-rank');
    button(nav,n===11?'看腊八手册':n?'继续腊八课':'跟奶奶过腊八',()=>go('laba','spring',true),'accept');
    button(nav,prep.step===8?'看年夜饭':prep.step?'接着忙年':'开始忙年',()=>go('prep','spring',true),'accept');
    button(nav,'去年货铺',()=>show(0),'album');
    button(nav,'新春衣架',()=>{special=false;wardrobe(ui,show);},'quiet');
  }

  function resetTitle(ui){
    ui.$('title').textContent='欢乐闹新年';
    ui.$('rules').textContent='本地重温 · 五章任选，依次点灯 · 标有年货的步骤仅首次完成发放，不花盒币';
  }

  function draw(ui){
    const {source,body,list,nav,note,button,el,go,send}=ui;
    const {festival:{chapters},receipt}=source;
    const first=c=>Math.max(0,c.steps.findIndex(s=>!s.done));
    if(chapter<0){
      chapter=['#family','#familyHat'].includes(location.hash)?2:location.hash==='#lantern'?4:location.hash==='#food'?1:Math.max(0,chapters.findIndex(c=>c.steps.some(s=>!s.done)));
      step=first(chapters[chapter]);
    }
    const ch=chapters[chapter];
    if(step>0&&!ch.steps[step-1]?.done)step=first(ch);
    const card=ch.steps[step],result=body&&receipt.ticket===card.ticket?receipt:null;
    function show(i,j){
      wheel=-1;special=false;chapter=i;step=j??first(chapters[i]);
      list.replaceChildren();nav.replaceChildren();draw({...ui,body:null});
    }
    if(wheel===-2)return ledger(ui,show);
    if(wheel>=0)return studio(ui,show,wheel,body?.action==='craftHat'?receipt:null);
    resetTitle(ui);
    if(body?.action==='claimHat'){wardrobe(ui,show,receipt);return;}
    const tabs=el('div',null,'seasons');
    list.append(tabs);
    const art=i=>{
      const img=el('i',null,'food food-'+i);img.setAttribute('aria-hidden','true');return img;
    };
    if(special){list.replaceChildren();return edition(ui,show,art);}
    button(nav,'新年特辑',()=>{special=true;list.replaceChildren();nav.replaceChildren();draw({...ui,body:null});},'to-edition');
    if(chapter===2)button(nav,'摆团圆饭',()=>go('family','spring',true),'to-edition back-lights');
    if(chapter===4)button(nav,'看元宵故事',()=>go('lantern','spring',true),'to-edition back-lights');
    for(const [i,c] of chapters.entries()){
      const total=c.steps.filter(s=>s.done).length;
      const b=button(tabs,c.name,()=>show(i),'chapter');
      b.setAttribute('aria-pressed',String(i===chapter));
      b.setAttribute('aria-label',c.name);
      b.append(art(i),el('small',total===c.steps.length?'已集齐':total+' / '+c.steps.length));
    }
    const game=el('div',null,'page'),ladder=el('div',null,'ladder'),puzzle=el('div',null,'puzzle');
    list.append(game);game.append(ladder,puzzle);
    ladder.append(el('strong',ch.name));
    ch.steps.forEach(({title,done},j)=>{
      const locked=j>0&&!ch.steps[j-1].done;
      const b=button(ladder,title,()=>show(chapter,j),'step'+(done?' sealed':''),locked);
      b.setAttribute('aria-label','第'+(j+1)+'步 '+title);
      b.setAttribute('aria-pressed',String(j===step));
      b.append(el('b',String(j+1)));
    });
    const main=el('header',null,'clue'),prize=el('div',null,'prize');
    main.append(el('strong',directions[card.kind]),prize);
    if(card.reward)prize.append(art(chapter),el('span',ch.material.name+(card.done?' · 已领':' ×1')));
    else prize.append(el('span',card.done?'已点亮':'点亮灯笼'));
    puzzle.append(main,el('p',card.prompt,'prompt'));
    const tray=el('div',null,'tray'),choices=el('div',null,'options');
    tray.setAttribute('aria-live','polite');puzzle.append(tray,choices);
    const selected=result?.correct?[...result.selection]:[];
    const pickers=card.choices.map((label,n)=>button(choices,label,()=>{
      const k=selected.indexOf(n);
      if(k!==-1)selected.splice(k,1);
      else if(card.need===1)selected[0]=n;
      else if(selected.length<card.need)selected.push(n);
      else{note('已经选满了。再点已选的牌可以收回。');return;}
      repaint();
    },'choice',!!result?.correct));
    button(nav,'回广场',()=>go(),'quiet');
    let submit,reset;
    function repaint(){
      tray.replaceChildren();
      for(let i=0;i<card.need;i++)tray.append(el('span',card.choices[selected[i]]||'？',selected[i]!=null?'filled':''));
      pickers.forEach((b,i)=>b.setAttribute('aria-pressed',String(selected.includes(i))));
      if(!submit)return;
      submit.disabled=selected.length!==card.need;reset.disabled=selected.length===0;
      note(!submit.disabled?'选好啦，交给年年看看吧！':'选满 '+card.need+' 张，再交给年年。再点一下可以收回。');
    }
    if(result?.correct){
      const nextStep=step+1<ch.steps.length;
      const remaining=chapters.map((_,i)=>(chapter+1+i)%chapters.length).find(i=>chapters[i].steps.some(s=>!s.done))??-1;
      const next=button(nav,nextStep?'下一步':remaining>=0?'下一章':'看年画',()=>{
        if(nextStep)show(chapter,step+1);
        else if(remaining>=0)show(remaining);
        else collection(ui,show,art);
      },'accept');
      button(nav,'再玩一次',()=>show(chapter,step),'quiet');
      const reward=result.changed?ch.material.name+(source.replayed?' · 已核对领取。':' ×1 已入包。'):card.reward?'重温，材料已领。':'灯笼点亮了！';
      note(reward+result.feedback);
      next.focus();
    }else{
      reset=button(nav,'重选',()=>{selected.length=0;repaint();},'quiet');
      submit=button(nav,'交给年年',()=>send({action:'finish',ticket:card.ticket,selection:[...selected]}),'accept');
      pickers[0].focus();
    }
    button(nav,'年画册',()=>collection(ui,show,art),'album');rackButton(ui,show);
    repaint();
    if(result&&!result.correct)note(result.feedback,true);
  }

  function collection(ui,show,art){
    const {source,list,nav,note,button,el,go}=ui;
    const {chapters}=source.festival;
    const all=chapters.every(c=>c.steps.every(s=>s.done));
    const seats=el('div',null,'seats');
    list.replaceChildren(el('h2',all?'花灯齐亮，团团圆圆！':'点亮灯笼，收集年货','scroll'),seats);
    nav.replaceChildren();
    for(const [i,c] of chapters.entries()){
      const count=c.steps.filter(s=>s.done&&s.reward).length,done=c.steps.every(s=>s.done);
      const b=button(seats,c.name,()=>show(i),'print'+(done?' done':''));
      b.append(art(i),el('strong',c.material.name+' '+count+'/3'),el('em',done?'圆满':count?'继续':'去点灯'));
    }
    note('这里记的是每章领过的年货。查看现有数量请打开背包 → 材料 → 公民。');
    button(nav,'回广场',()=>go(),'quiet');button(nav,'返回闯关',()=>show(chapter,step),'accept').focus();
    rackButton(ui,show);
  }

  root.BoxCounter({path:'/api/festival',verify,draw,changes:r=>r.receipt.changed,
    watch:p=>[p.inventory?.items,p.inventory?.caps]});
})(window);
