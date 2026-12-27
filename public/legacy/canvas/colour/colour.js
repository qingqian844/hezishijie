// Two chapters in one notebook. Only the pictures in this frame change colour.
(function(root){
  'use strict';
  const places={peanutplanet:'花生星球',treeHouse:'魔法树屋',mouth:'龙嘴',townHall:'议事厅','6':'吐哈拉沙漠'};
  const pages=[
    {action:'rune',tab:'刻字',place:'peanutplanet',title:'宝石里藏着字',
      text:'怪博士对着光转了转新发现的宝石。咦，石头里有几行小字，提到了一本魔法书！他立刻派兔子怪和大眼小鬼去找。',
      cue:'书藏在魔法树屋。谁能说服 Panda 神把它借出来？',label:'追到魔法树屋'},
    {action:'borrow',tab:'借书',place:'treeHouse',title:'市长的长耳朵',
      text:'来借书的“市长”刚转过身，一对长耳朵就冒了出来。兔子怪扮成市长，连看守魔法书的 Panda 神也给骗过了！',
      cue:'怪博士逼魔法书说出了一个能让颜色消失的法子。',label:'翻到龙嘴那一页'},
    {action:'fade',tab:'褪色',place:'mouth',title:'第十个夜晚',
      text:'龙嘴的火炉一直烧着。怪博士把十颗宝石熬了整整十天十夜。炉里冒出最后一团烟，红的、绿的、蓝的全都变成了灰色……',
      cue:'这是怪博士的十颗宝石。读完这一章，你的背包一颗也不会少。',label:'看世界褪色'},
    {action:'panda',tab:'药水',place:'treeHouse',title:'Panda 神的七彩药水',
      away:'连树叶也变成灰的了！回魔法树屋，请 Panda 神看看水晶球里还能不能找到颜色。',
      text:'Panda 神捧起水晶球，递来一小瓶炫彩药水。它能让颜色回来，可惜只能维持三天。要彻底解咒，得先找回那本书。',
      cue:'听说市长借走了书。去议事厅跟他核实一下。',label:'记下药水的时效'},
    {action:'mayor',tab:'市长',place:'townHall',title:'没借过的书',
      away:'去巴拉布城东的议事厅，问市长那天去过魔法树屋没有。',
      text:'“魔法书？我从没找 Panda 神借过呀！”市长翻遍了桌上的文件，连一张借条也没有。',
      cue:'那天走进树屋的又是谁？再去看一眼水晶球。',label:'记下市长的回答'},
    {action:'crystal',tab:'水晶球',place:'treeHouse',title:'水晶球里的背影',
      away:'带着市长的回答回魔法树屋，请 Panda 神再看一回那天的情景。',
      search:'Panda 神轻轻擦去球上的雾。有人抱着书往门外走，影子怎么跟市长不大一样？',
      text:'水晶球亮了起来。门口那对长耳朵晃了晃，假市长露出了真面目。原来是兔子怪！',
      cue:'菠菜想起吐哈拉沙漠里有位知道先生。一起去打听书的下落吧。',label:'认出兔子怪'},
    {action:'teacher',tab:'线索',place:'6',title:'沙漠里有东西在动',
      away:'和菠菜一起去吐哈拉沙漠，问问知道先生见没见过魔法书。',
      text:'知道先生指向沙丘。“风停了，沙子却还在动。我在金字塔旁边看见一本自己会挪地方的书。”',
      cue:'留在沙漠里，看看塔旁的沙地。先别进金字塔！',label:'记下金字塔的线索'},
    {action:'book',tab:'找书',place:'6',title:'会动的魔法书',
      away:'回到吐哈拉沙漠。书就在金字塔旁边的沙地上。',
      search:'书页翻动的声音从沙丘那头传来。点一下画里那本想逃走的书，问问它该怎么解咒。',
      text:'魔法书翻到一幅宝石图。解咒要用十二种宝石，Panda 神备好的那一份里，只缺一颗尖晶石。',
      cue:'找到尖晶石，就能和菠菜去龙嘴生火了。',label:'记下解咒配方'},
    {action:'brew',tab:'提炼',place:'mouth',title:'还差一颗尖晶石',
      away:'和菠菜在龙嘴碰头，凑齐配方，就能提炼出让颜色回来的药水。',
      text:'菠菜守在热气腾腾的锅边。最后一格是空的，大小正好放一颗尖晶石。',
      cue:'本机设定允许使用旧库存。确定提炼时，只从你的背包取一颗尖晶石。',label:'放入尖晶石'},
    {place:'mouth',title:'颜色回来啦！',
      text:'尖晶石在锅里划出一道蓝光。先是远处的天空，接着是眼前的树叶，最后，连菠菜头顶的小叶子也绿了！'}
  ];
  const end=pages.length-1,brew=end-1;
  const uint=n=>Number.isSafeInteger(n)&&n>=0;
  const validCost=c=>c?.id==='12033'&&c.count===1&&uint(c.after)&&uint(c.before)&&c.before===c.after+1;
  const spinel=row=>Array.isArray(row)&&['12033','6',12033,6].includes(row[0]);
  function verify({profile:p,story:s,receipt:r,replayed},body,same){
    if(!same(s)||!uint(s.step)||s.step>end||s.done!==(s.step===end)||
       (p.colourStory?.step??0)!==s.step||typeof s.ticket!=='string'||!/^[0-9a-f]{32}$/.test(s.ticket)||
       !uint(s.held)||!Array.isArray(p.inventory.gems)||p.inventory.gems.filter(spinel).length!==s.held||
       (s.done?!validCost(s.cost):s.cost!==null)||!Array.isArray(s.history)||s.history.length!==s.step||
       !s.history.every((h,i)=>h?.action===pages[i].action&&typeof h.scene==='string'&&h.scene&&
         (i<3||h.scene===pages[i].place)&&uint(h.server)&&uint(h.at)))return false;
    if(!body)return true;
    const h=s.history[body.step];
    if(!h||typeof replayed!=='boolean'||r.ticket!==body.ticket||s.ticket===body.ticket||
       r.step!==body.step+1||!replayed&&r.step!==s.step||r.at!==h.at||h.scene!==s.scene||
       h.server!==s.server||r.scene!==s.scene||r.server!==s.server)return false;
    // A recheck can return an old receipt alongside newer progress or stock.
    return body.action!=='brew'?r.cost===null:
      validCost(r.cost)&&r.cost.before===expected&&r.cost.before===s.cost.before&&(replayed||s.held===r.cost.after);
  }

  const art={
    rune:'../dig_mine/assets/item/3.png',spinel:'../dig_mine/assets/item/6.png',
    panda:'../../map/npc/panda.png',mayor:'../../world-atlas/assets/characters/mayor-classic.png',
    rabbit:'../../UI/tower/bunny.svg',ball:'../casebook/oracle.svg',potion:'../cupid/bottle.svg',
    teacher:'../help-desk/teacher.svg',spinach:'../summer/spinach.svg',book:'book.svg',pot:'pot.svg'
  };
  // A trip only opens the next scene or its usual entrance. It never writes a step.
  function trip(scene,p,missing){
    if(missing){
      if(scene==='peanutmine')return ['回矿场挖矿','点任一矿堆挖矿。找到尖晶石后，再从剧情任务翻开手记。'];
      if(scene==='peanutplanet')return ['去矿场入口','戴上银河七号再进矿场。缺零件时，查看剧情任务里的《银河七号》。'];
      return ['去花生星球','戴太空头盔去梦乡，再上花生星球。头盔在城西盒子商城领取，进矿场还要换上银河七号。'];
    }
    if(scene==='matou')return ['回码头乘船','戴上救生圈，选哒哒号去恐龙岛。到海滩后上岛，再从沉睡器变身。'];
    if(scene==='beach')return ['上恐龙岛','上岛后用沉睡器变身，再去恐龙丛林挑战登顶。'];
    if(scene==='dinosaur')return [['zztest','10110'].includes(p.outfit?.hat)?'去恐龙丛林':'去沉睡器变身',
      '在沉睡器变身后，进入恐龙丛林，点龙嘴入口挑战登顶。'];
    if(scene==='forest')return ['挑战登上龙嘴','成功登顶后重新打开手记，找菠菜确认提炼。'];
    if(scene==='tribe'||scene==='stonehenge')return ['返回上岛路线','原路返回，再从恐龙岛去丛林挑战登顶。'];
    return ['去码头乘船','从城东码头乘哒哒号，记得戴救生圈。上岛后用沉睡器变身，再去恐龙丛林登顶。'];
  }

  let review=null,examined=null,expected=null;
  function draw({$,source,body,scene,list,nav,note,button,el,go,check,send,refresh,redisplay}){
    const {story:s,profile:p}=source;
    const reviewing=uint(review)&&review<s.step;
    const n=reviewing?review:s.step,page=pages[n],{place,action}=page;
    const finale=n===end,first=n<3,missing=n===brew&&!reviewing&&!s.held;
    const blocked=!!p.visitOwner||p.visitTeamId!=null||scene==='dada'||scene==='divingroom';
    const away=!first&&!finale&&!reviewing&&scene!==place;
    const search=page.search&&!reviewing&&!away&&!blocked&&examined!==s.ticket;
    const grey=n>=3&&n<end||reviewing&&action==='fade';

    function show(i){
      review=i<s.step?i:null;
      examined=null;redisplay();
    }
    function pic(parent,key,cls){
      const img=el('img',null,cls);img.alt='';img.src=art[key];parent.append(img);
    }
    function investigate(key,label,cls){
      const b=button(stage,label,()=>{examined=s.ticket;redisplay();},'find '+cls);
      pic(b,key,'object');
    }
    $('counts').textContent=s.done?'两章已读完':'已记 '+s.step+' / '+end;
    const route=el('nav',null,'route');
    route.setAttribute('aria-label','选择已记录的线索回顾');
    pages.slice(0,end).forEach(({tab},i)=>{
      const b=button(route,(i+1)+' '+tab,()=>show(i),
        i===n?'here':i<s.step?'read':'',i>s.step);
      if(i===n)b.setAttribute('aria-current','step');
      if(i<s.step)b.setAttribute('aria-label','回顾'+tab);
    });
    const spread=el('article',null,'spread'),stage=el('figure',null,'stage '+(action||'finale'));
    const picture=el('div',null,'picture'+(grey?' grey':'')+
      (grey&&(body?.action==='fade'||action==='fade')?' fading':''));
    const map=el('img',null,'map');
    map.src='/map/'+place+'.jpg';map.alt='';picture.append(map);stage.append(picture);
    stage.append(el('figcaption',places[place]));
    const text=el('section',null,'story');
    spread.append(stage,text);list.append(route,spread);

    switch(action){
      case 'rune':
        pic(picture,'rune','stone');
        picture.append(el('b','魔法书','runic'));
        break;
      case 'borrow':
        pic(picture,'panda','left');pic(picture,'mayor','right');pic(picture,'book','parcel');
        break;
      case 'fade':
        pic(picture,'pot','cauldron');
        break;
      case 'panda':
        pic(picture,'panda','left');pic(stage,'potion','bottle');
        break;
      case 'mayor':
        pic(picture,'mayor','middle');
        break;
      case 'crystal':
        pic(picture,'panda','left');
        if(search)investigate('ball','看水晶球','orb');
        else if(reviewing||!away&&!blocked){pic(stage,'ball','glass');pic(stage,'rabbit','truth');}
        break;
      case 'teacher':
        pic(picture,'spinach','left');pic(picture,'teacher','right');
        break;
      case 'book':
        pic(picture,'spinach','left');
        if(search)investigate('book','找到魔法书','pages');
        else if(reviewing||!away&&!blocked)pic(stage,'book','found');
        break;
      default:
        pic(picture,'spinach','left');pic(picture,'pot','stew');
        if(!finale)pic(stage,'spinel','gem'+(missing?' absent':''));
    }

    const status=reviewing?'回顾':finale?'尾声':blocked?'暂停':first?'手记':away?'下一站':'在场';
    text.append(el('b',(first?'第一章 · 黑白的盒子世界':'第二章 · Panda 神的七彩药水')+'  /  '+status,'chapter'));
    const title=missing?'先找一颗尖晶石':n===brew&&s.held&&!reviewing?'和菠菜一起提炼':page.title;
    text.append(el('h2',title),el('p',missing?'配方需要十二种宝石，Panda 神只缺一颗尖晶石。花生星球的矿场里能挖到它。':
      away?page.away:search?page.search:page.text));
    if(n===brew||finale){
      const count=reviewing||finale?'提炼时用掉 1 颗尖晶石 · '+s.cost.before+' → '+s.cost.after+' 颗':
        '尖晶石 · 持有 '+s.held+' 颗 / 需要 1 颗';
      const stock=el('b',count,'stock');pic(stock,'spinel','icon');text.append(stock);
    }

    function cue(line){text.append(el('p',line,'cue'));}
    function travel(id,label){button(nav,label,()=>go(id,'colour',true),'accept');}
    if(reviewing){
      cue(n===brew?'这页记录的是当时的用量。重温不会再扣宝石。':page.cue);
      note('回顾第 '+(n+1)+' 幕 · 只翻书，不改动存档。');
      if(n+1<s.step)button(nav,'下一幕',()=>show(n+1));
      button(nav,s.done?'回到结局':'继续故事',()=>show(s.step),'accept');
    }else if(finale){
      cue('两章故事已经读完。上方的九枚书签都能点开，随时可以回顾。');
      note('世界恢复了颜色！'+(source.replayed?'已核对原收据，没有再次扣除。':''));
      button(nav,'从头回顾',()=>show(0));button(nav,'重看复色',redisplay,'accept');
    }else if(blocked){
      cue('回到公共场景，再从任务书翻开这一页。');
      note(scene==='dada'?'先下船，再继续调查。':scene==='divingroom'?'请先从舱门退房。':'作客期间只能回顾手记。');
    }else if(n===brew&&(missing||away)){
      const [label,guide]=trip(scene,p,missing);cue(guide);
      note('本机设定 · 旧库存可用。到龙嘴确认提炼时，才会扣 1 颗尖晶石。');
      travel(missing?'mine':'mouth',label);
    }else if(away){
      cue('到达'+places[place]+'后，继续这一页。');
      note(n===3?'第一章读完了。三天是故事中的药效，手记不会过期。':'点下方按钮出发，到场后再确认线索。');
      travel(place,'去'+places[place]);
    }else if(search){
      cue(n===5?'点画里的水晶球，把影子看清楚。':'在金字塔旁找书，不用进入金字塔。');
      note('先看看画里的线索，确认后才会记入手记。');
    }else{
      cue(page.cue);
      const data={action,step:n,ticket:s.ticket,confirmed:true};
      if(n===brew){
        note('到达龙嘴 · 点“放入尖晶石”核对用量，取消后背包不变。');
        button(nav,page.label,()=>{
          expected=s.held;
          check('确定和菠菜一起提炼吗？\n本机设定 · 可用旧库存，消耗 1 颗尖晶石。\n背包里的尖晶石将从 '+s.held+' 颗变为 '+(s.held-1)+' 颗。',
            {...data,itemId:'12033',quantity:1},'按“再想想”或 Esc 取消，不会扣除宝石。');
        },'accept');
      }else{
        note(first?'按下绿色按钮记录本幕 · 第一章不扣宝石。':n===3?'三天只是故事中的药效，手记不会过期。':'按下绿色按钮记下线索 · 随时可从任务书续读。');
        const accept=button(nav,page.label,()=>send(data),'accept');
        if(page.search)accept.focus();
      }
    }
    if(!reviewing&&!finale)button(nav,'刷新',refresh,'quiet');
    button(nav,'返回场景',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/colour-story',verify,draw,
    watch:p=>[p.colourStory,p.visitOwner,p.visitTeamId,p.outfit?.hat,p.inventory?.gems,
      p.colourStory?.step===brew?p.revision:null]});
})(window);
