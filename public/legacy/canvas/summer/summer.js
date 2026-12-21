(function(root){
  'use strict';
  const entry=location.hash.slice(1);
  const story='rings';
  const icons={spinach:'spinach.svg',mayor:'../../map/npc/mayor.png',rings:'rings.svg',
    tao:'../../map/npc/shopkeeper.png',pail:'pail.svg',gift:'../../UI/item/magic-tangyuan.svg'};
  // action, area, room, hotspot, sign caption, destination, prompt, at location, accept
  const steps=[
    ['meet','3','coffee','spinach','咖啡馆','菠菜',
      '菠菜和米诺在咖啡馆讨论夏季争霸赛。别的星球早就开始准备啦，咱们的比赛怎么还没有消息？',
      '米诺在旧相册里找到一张赛场的照片，上面有五圈亮光。都说市长见过它，要不要一起去问问？','和菠菜出发'],
    ['ask','4','townHall','mayor','议事厅','巴拉布市长',
      '去巴拉布城东的议事厅。和市长聊聊，选「五彩环的秘密」，问问相片里那五道亮光。',
      '那是我们以前比赛用的五彩环。怪博士抽走了里面的能量，我把它放在太空站。你能替我去看看吗？','记下五彩环的线索'],
    ['find','10','spaceStation','rings','太空站','蒙尘的五彩环',
      '从梦乡到太空站，在仪器旁找一找。戴好太空头盔再出发，路上可别摘下来！',
      '星轨仪底下还有一块小铜牌，刻着「夏季争霸赛」。环上都是灰，难怪认不出它的颜色。','检查铜牌'],
    ['borrow','6','termitarium','tao','蚂蚁商城','淘店长',
      '到吐哈拉沙漠的白蚁窝，点蚂蚁商城，选「借清洁工具」。不用花盒币，淘店长会帮忙。',
      '用硬刷子可不行！去城西二楼的 DIY 创意工厂，我在工作台脚边的红桶里留了一块软布。','问清工具的位置'],
    ['pail','3','factory','pail','创意工厂','红色水桶',
      '到巴拉布城西的 DIY 创意工厂，看看大桌子脚边的红色水桶。也可以从盒子商城上楼。',
      '水桶里有块干净的抹布，拧一拧，正好擦亮五彩环。用完记得把它放回去。','带上湿抹布'],
    ['wipe','10','spaceStation','rings','太空站','五彩环',
      '回到梦乡的太空站，点五彩环。用湿布把每一道星轨擦亮，看看它原来的颜色！',
      '点一下蒙灰的色环，擦亮五道星轨。']
  ];
  const facets=[['蓝','#20abf6'],['绿','#64bf3c'],['黄','#ffcf24'],['红','#f56753'],['紫','#bd80ed']];
  const stamp=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
  function verify({profile:p,summer:v,receipt:r,replayed},body,same){
    const book=v?.books?.[story],saved=p.summerStories?.[story];
    if(!same(v)||!book||!stamp(book.ticket)||typeof v.helmet!=='boolean'||
      !Number.isSafeInteger(v.dumplings)||v.dumplings<0||
      !Number.isInteger(book.step)||book.step<0||book.step>steps.length||
      book.done!==(book.step===steps.length)||book.step!==(saved?.step??0)||
      !Number.isInteger(book.marks)||book.marks<0||book.marks>31||book.marks!==(saved?.marks??0)||
      book.step<5&&book.marks!==0||book.done!==(book.marks===31))return false;
    if(!body)return !r;
    return typeof replayed==='boolean'&&r.story===story&&body.story===story&&r.ticket===body.ticket&&
      r.after===book.ticket&&r.after!==r.ticket&&r.changed===true&&r.step===book.step&&r.marks===book.marks&&
      (r.action==='wipe'?r.step>=5&&r.facet===body.facet&&!!(r.marks&(1<<r.facet)):steps[r.step-1]?.[0]===r.action)&&
      (book.done?r.reward?.id==='16044'&&r.reward.count===1:!r.reward);
  }
  function draw({source:{summer:v},scene,list,nav,note,el,button,go,send}){
    const {step,ticket,marks,done}=v.books[story];
    const path=el('div',null,'track');
    steps.forEach(([, , , ,label],i)=>{
      const stop=el('span',null,i<step?'done':i===step?'current':'');
      stop.append(el('i',i<step?'✓':i+1),el('b',label));path.append(stop);
    });
    const card=el('article'),art=el('div',null,'souvenir'),memo=el('section',null,'memo');
    card.append(art,memo);list.append(path,card);
    const picture=(key,caption)=>{
      const img=el('img');img.src=icons[key];img.alt='';
      art.append(img,el('strong',caption));
    };
    const travel=to=>go(to,'summer',true);
    if(done){
      picture('rings','星轨仪 · 已清洁');
      memo.append(el('h2','五道光，全都回来啦！'),el('p','米诺把抹布送回创意工厂。菠菜在旧照片旁画上了一道新星轨，还给你留了一份甜甜的谢礼。'));
      const gift=el('div','魔法汤圆 × 1　已领取','souvenir-gift'),img=el('img');
      img.src=icons.gift;img.alt='';gift.prepend(img);memo.append(gift);
      note('当前背包：魔法汤圆 × '+v.dumplings+'　·　仅自己变身，使用时才消耗。');
      if(v.dumplings)button(nav,'去背包找汤圆',()=>travel('gift'),'accept');
      button(nav,'找地瓜看纪念家具',()=>travel('yambean'));
    }else{
      const [action,area,room,key,where,who,hint,copy,label]=steps[step];
      const here=scene===room&&entry===key,needHelmet=room==='spaceStation'&&!v.helmet;
      const onSite=here&&!needHelmet;
      const confirm=facet=>send({story,action,ticket,...(facet===undefined?{}:{facet})});
      const mark=room==='spaceStation'&&action==='wipe';
      picture(key,who);
      const cleaned=facets.filter((_,i)=>marks&(1<<i)).length;
      if(room==='spaceStation'){
        art.className+=' device'+(marks?' polishing':' dusty');
        art.style.setProperty('--colour',String(.1+.18*cleaned));
      }
      memo.append(el('h2',(onSite?who:where)+' · '+(step+1)+' / '+steps.length),el('p',onSite?copy:hint));
      if(onSite&&mark){
        const palette=el('div',null,'palette');
        facets.forEach(([color,ink],i)=>{
          const clean=!!(marks&(1<<i));
          const ring=button(palette,clean?'✓':color,()=>confirm(i),clean?'clean':'dust',clean);
          ring.style.setProperty('--ink',ink);
          ring.setAttribute('aria-label',clean?color+'环已擦亮':'擦亮'+color+'环');
        });
        memo.append(palette);
        note('已擦亮 '+cleaned+' / 5　·　离开会保留进度，最后一色擦亮后自动收下谢礼。');
      }else if(onSite){
        note('点击下方按钮继续，离开后可以从任务书接着玩。');
        button(nav,label,()=>confirm(),'accept');
      }else{
        const town={3:'巴拉布城西',4:'巴拉布城东',6:'吐哈拉沙漠',10:'梦乡'}[area];
        const from={3:'城西',4:'城东',6:'沙漠',10:'梦乡'}[area];
        const at={spinach:'找菠菜',mayor:'找市长',rings:'查看五彩环',tao:'打开蚂蚁商城',pail:'查看红色水桶'}[key];
        const door=key==='tao'?'白蚁窝':where;
        note(needHelmet?'头盔可以在城西盒子商城左侧展台免费领取。':town+'　→　'+door+'　→　'+who);
        button(nav,needHelmet?'准备太空头盔':scene===room?at:scene===area?'进入'+door:'从'+from+'出发',()=>travel(key),'accept');
      }
    }
    button(nav,'返回场景',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/summer',draw,verify,watch:p=>[p.summerStories?.[story],p.outfit?.hat,p.inventory?.items,p.inventory?.caps]});
})(window);
