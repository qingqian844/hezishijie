(function(root){
  'use strict';
  const entry=location.hash.slice(1),story='mirage';
  const pictures={cave:'../summer/spinach.svg',tao:'../../map/npc/shopkeeper.png',
    crystal:'../dig_mine/assets/item/12.png',bird:'../../world-atlas/assets/characters/jiujiu.png',lens:'lens.svg'};
  // 2012-08-02 的任务路线。对白、观察镜和答题由本地手记补写。
  const route=[
    ['listen','9','cave','听故事','昆塔山洞','菠菜听见了一个秘密',
      '长老刚刚说，晴天站在恐龙岛的龙嘴上，能看见海面上方飘着一座城！我们去看看吧。出发前，先去请淘店长帮忙。',
      '从地图去昆塔山洞，在木人桩左边找菠菜。','听长老讲故事'],
    ['prepare','mall','tao','找店长','盒子商城','淘店长的玻璃柜',
      '想看海上的奇景？带上这套探险装备吧。还需要一颗炫彩石。穿上银河七号，去花生星球挖矿就有机会找到。',
      '进巴拉布城西的盒子商城，找淘店长，选「恐龙岛的蜃景」。','问清需要的矿石'],
    ['exchange','mall','tao','换装备','炫彩石','把炫彩石交给淘店长',
      '一颗炫彩石换一套探险装备。装备会收进这本手记。背包里已有炫彩石的话，就可以直接交换。',
      '戴太空头盔去梦乡，点花生星球。穿银河七号进矿场挖矿。带炫彩石回城西找淘店长。','用 1 颗炫彩石交换'],
    ['observe','mouth','lens','看蜃景','恐龙岛 · 龙嘴','海天之间的影子',
      '远处有什么东西在晃动。把镜头对准海面，慢慢调清楚。岸上的石头和海上的影子，哪一个更高？',
      '城东码头乘哒哒号登岛。在沉睡器变身，进恐龙丛林挑战「登上龙嘴」。登顶后点海上的观察镜。','记下看到的景象'],
    ['explain','book','bird','问啾啾','盒子书屋','啾啾翻开了自然图鉴',
      '远处的景物发出的光穿过冷热不同的空气，方向会发生变化。我们看见的城好像悬在海面上，这就是海市蜃楼！',
      '从巴拉布城东进盒子书屋，点啾啾，选「恐龙岛的蜃景」。','把答案记下来'],
    ['report','9','cave','回山洞','昆塔山洞','长老等着你的答案',
      '你和菠菜都看到了吗？海面上有座忽隐忽现的城，岸边却找不到城门。啾啾说这种奇景叫什么呢？',
      '回昆塔山洞找菠菜，和长老说说这次探险。','回答长老']
  ];
  const ticket=t=>typeof t==='string'&&/^[a-f0-9]{32}$/.test(t);
  function verify({profile:p,summer:v,receipt:r,replayed},b,same){
    const info=v?.books?.mirage,saved=p.summerStories?.mirage;
    if(!same(v)||!ticket(info?.ticket)||!Array.isArray(p.inventory?.gems))return false;
    const {step,done,marks,equipped,rainbowStones}=info;
    if(!Number.isSafeInteger(step)||step<0||step>route.length||step!==(saved?.step??0)||
      marks!==0||(saved?.marks??0)!==0||done!==(step===route.length)||equipped!==(step>=3)||
      rainbowStones!==p.inventory.gems.filter(row=>Array.isArray(row)&&['12','12027'].includes(String(row[0]))).length)return false;
    if(!b)return !r;
    if(!r||typeof replayed!=='boolean'||b.story!==story||r.story!==story||r.ticket!==b.ticket||
      r.after!==info.ticket||r.after===b.ticket||r.step!==step||r.marks!==marks||r.changed!==true||
      r.answer!==b.answer||r.reward||r.action!==route[step-1]?.[0])return false;
    return b.action==='exchange'?b.answer==='crystal'&&r.cost?.id==='12027'&&r.cost.count===1&&r.equipment===true:
      !r.cost&&!r.equipment;
  }
  let focused=false;
  function draw({source,body,scene,list,nav,note,button,el,go,check,send,redisplay}){
    const {step,done,ticket,equipped,rainbowStones:n}=source.summer.books.mirage;
    const path=el('ol',null,'route');
    for(const [index,row] of route.entries()){
      const mark=el('li',null,index<step?'done':index===step?'on':'');
      mark.append(el('i',index<step?'✓':index+1),el('span',row[3]));path.append(mark);
    }
    const [action,room,key,,place,title,line,hint,label]=route[step]||[];
    const here=!done&&room===scene&&entry===key;
    const looking=here&&key==='lens',searching=step===2&&!n;
    const picture=(src,alt='')=>{const img=el('img');img.src=pictures[src];img.alt=alt;return img;};
    const sheet=el('div',null,'sheet');
    const visual=el('figure',null,'visual'+(looking&&!focused?' blur':'')+(step===2?' gem':''));
    const copy=el('article');
    const icon=done?'lens':step===2?'crystal':key;
    visual.append(picture(icon),el('figcaption',done?'手记已完成':place));
    const kit=el('div',null,'kit');
    kit.append(picture(equipped?'lens':'crystal'),el('span',equipped?'探险装备已收好':'炫彩石 × '+n));
    const seen='一座城出现在海平线上方，塔尖清晰，底下却透着天空的颜色。快把这幅景象记下来，去问问啾啾！';
    const recap='出发时，长老说海上有一座城。我们登上龙嘴，看见浮在空中的影子，又从啾啾的图鉴里找到了它的名字。';
    copy.append(el('h2',done?'龙嘴的海市蜃楼':title),el('p',done?recap:looking&&focused?seen:here?line:hint),kit);
    sheet.append(visual,copy);list.append(path,sheet);
    const travel=(to,text)=>button(nav,text,()=>go(to,story,true),'accept');
    const move=answer=>({story,action,ticket,...(answer?{answer}:{})});
    const clue=[
      '下一站 · 昆塔山洞的木人桩左边',
      '下一站 · 巴拉布城西 → 盒子商城 → 淘店长',
      '',
      '已有装备，到了龙嘴记得点观察镜。',
      '下一站 · 巴拉布城东 → 盒子书屋 → 啾啾',
      '最后一站 · 回到昆塔山洞'
    ];
    if(done)note('探险结束。你把海市蜃楼的秘密告诉了长老。');
    else if(scene==='dada'||scene==='divingroom')note('请先回到陆地，进度会留在手记里。');
    else if(here&&action==='report'){
      note('答错可以再想想，不会消耗物品。');
      for(const [answer,text] of [['tide','涨潮'],['mirage','海市蜃楼'],['fog','海雾']]){
        button(nav,text,()=>{
          if(answer!=='mirage'){
            note(answer==='tide'?'潮水涨落会改变水位。再想想，为什么会看见远处的城？':'雾气遮住了景色，啾啾说的却是一座悬空的城。再想想。');
            return;
          }
          send(move(answer));
        });
      }
    }else if(step===2){
      if(!here&&n)travel('tao','找淘店长');
      if(here&&n)button(nav,label,()=>check('交出 1 颗炫彩石，换取探险装备？',
        move('crystal'),'确认后扣除一颗炫彩石，剩余 '+(n-1)+' 颗。'),'accept');
      if(searching)travel('mine',scene==='peanutmine'?'回到矿场':scene==='peanutplanet'?'前往矿场':'去梦乡找矿石');
      note(searching?'还缺 1 颗炫彩石。找到后回盒子商城，点淘店长继续。':'现有 '+n+' 颗炫彩石，确认后才扣除 1 颗。');
    }else if(looking&&!focused){
      button(nav,'转动镜圈调焦',()=>{focused=true;redisplay();},'accept');
      note('镜头里有些模糊，调焦看看。');
    }else if(here){
      button(nav,label,()=>send(move()),'accept');
      note(looking?'看到悬在海面上的城了吗？':'线索已找到 · '+place);
    }else{
      const samePlace=room===scene;
      if(step===3&&!samePlace){
        const ready=['zztest','10110'].includes(source.profile.outfit?.hat);
        travel('island',({beach:'从海滩上岛',dinosaur:ready?'前往恐龙丛林':'找沉睡器',
          stonehenge:'回到海滩',tribe:'回恐龙岛',forest:'挑战登上龙嘴',matou:'回码头候船'})[scene]||'去城东码头');
      }else travel(key,({cave:'去找菠菜',tao:'找淘店长',lens:'观察蜃景',bird:'去找啾啾'})[key]);
      note(clue[step]);
    }
    if(body?.action==='exchange')note((source.replayed?'已核对原收据，未重复扣除。':'已换到探险装备。')+'炫彩石 −1，剩余 '+n+' 颗。');
    button(nav,'返回场景',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/summer',draw,verify,watch:p=>[p.summerStories?.mirage,p.inventory?.gems,p.outfit?.hat]});
})(window);
