// The archive lists five titles and fifteen rewards. Games and layout are
// local. Do not send quantities, balances, step indexes or guessed prizes.
(function(root){
  'use strict';
  const topics=['过腊八喽','准备过大年','合家欢乐','正月闹新春','喜闹元宵'];
  const foods=['红枣','鲜肉','白菜','冬笋','猪蹄'];
  const directions={find:'选一选 · 不分先后',word:'填一填 · 按空格顺序',sort:'排一排 · 按先后顺序',riddle:'猜一猜 · 单选'};
  let chapter=-1,step=0;
  function verify({festival:f,receipt:r,profile,replayed},body,same){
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
    if(!body)return true;
    const c=f.chapters[chapter],s=c?.steps[step];
    return s&&r.ticket===s.ticket&&r.ticket===body.ticket&&Array.isArray(r.selection)&&r.selection.length===s.need&&
      r.selection.every((n,k)=>body.selection[k]===n)&&typeof r.changed==='boolean'&&typeof r.correct==='boolean'&&
      typeof r.feedback==='string'&&(!r.correct||s.done)&&(!r.changed||r.correct&&s.reward&&
        Number.isSafeInteger(r.revision)&&r.revision<=profile.revision&&
        (replayed===true&&profile.revision>r.revision||
          profile.inventory.items.some(row=>Array.isArray(row)&&row[1]===c.material.id&&row[0]===c.material.name)));
  }

  function draw(ui){
    const {source,body,list,nav,note,button,el,go,send}=ui;
    const {festival:{chapters},receipt}=source;
    const first=c=>Math.max(0,c.steps.findIndex(s=>!s.done));
    if(chapter<0){
      chapter=Math.max(0,chapters.findIndex(c=>c.steps.some(s=>!s.done)));
      step=first(chapters[chapter]);
    }
    const ch=chapters[chapter];
    if(step>0&&!ch.steps[step-1]?.done)step=first(ch);
    const card=ch.steps[step],result=body&&receipt.ticket===card.ticket?receipt:null;
    function show(i,j){
      chapter=i;step=j??first(chapters[i]);
      list.replaceChildren();nav.replaceChildren();draw({...ui,body:null});
    }
    const tabs=el('div',null,'seasons');
    list.append(tabs);
    const art=i=>{
      const img=el('i',null,'food food-'+i);img.setAttribute('aria-hidden','true');return img;
    };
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
    button(nav,'年画册',()=>collection(ui,show,art),'album');
    repaint();
    if(result&&!result.correct)note(result.feedback,true);
  }

  function collection({source,list,nav,note,button,el,go},show,art){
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
  }

  root.BoxCounter({path:'/api/festival',verify,draw,changes:r=>r.receipt.changed});
})(window);
