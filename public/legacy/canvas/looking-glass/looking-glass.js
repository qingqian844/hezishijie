(function(root){
  'use strict';
  const entry=location.hash.slice(1);
  const {chapters,active}=root.BoxGlass;
  let showing;
  const portraits={米诺:'../../UI/spirit-learning/mino-v1.svg',菠菜:'../summer/spinach.svg',
    奶泡:'../../map/npc/restored/park-snack.svg',
    巴拉布市长:'../../world-atlas/assets/characters/mayor-classic.png','Panda 神':'../../map/npc/panda.png',
    啾啾:'../../world-atlas/assets/characters/jiujiu.png',铁甲守卫:'../../map/npc/ironGuard.png',
    小帅菇:'../../UI/expeditions/mushroom.svg'};
  // 7k7k 530049、5068 115026 给出了相遇顺序。途中落点、对白和调查题为本地补写。
  const strange=[
    ['wish','tribe','拾镜','米诺','土著部落的闪光',
      '草丛里有一面镜子！米诺捧起它，说想一下子就到花生星球。记一记，米诺想去哪里？',
      '去恐龙岛的土著部落，找一面缀着金边的镜子。没有魅影可以从城东码头租泳帽，乘哒哒号登岛。',
      [['中央车站','station'],['花生星球','peanut'],['太空站','space']]],
    ['consult','coffee','找菠菜','菠菜','镜子说了什么？',
      '米诺问谁最聪明，它说是我。它还对米诺说，只要我消失，她就最聪明了！这面镜子在挑拨我们，快去找她。',
      '米诺许完愿，一转眼就不见了。去巴拉布城西的咖啡馆，点小镜子，问问菠菜听见了什么。','和菠菜一起出发'],
    ['greet','10','遇见奶泡','奶泡','路上的熟面孔',
      '快看，是奶泡。菠菜举起双手用力挥了挥，你也来和她打声招呼吧！',
      '戴好太空头盔，去梦乡。路上有个眼熟的小盒子，点镜子和她打个招呼。','奶泡，你好！'],
    ['call','peanutplanet','找米诺','米诺','米诺就在眼前',
      '她站在那儿，低头看着手里的东西。你和菠菜从后面赶上来，快喊喊她。',
      '奶泡径直走开了，连头也没回。去花生星球找米诺，点小镜子试着喊她。','米诺，等一等！'],
    ['compare','1','车站调查','目击记录','还有人这样吗？',
      '车站里有人低着头，有人正在争吵。翻看两次打招呼的记录，奶泡和米诺有什么相同的反应？',
      '米诺也没理你和菠菜。回中央车站点小镜子，看一看别的小盒子怎么样了。',
      [['都挥了手','wave'],['都没回应','silent'],['都跟来了','follow']]]
  ];
  // 5068 115590。把途中查看口袋和对照镜子的过程放在上一章的相遇点。
  const pocket=[
    ['brief','townHall','委托','巴拉布市长','市长的紧急委托',
      '昨天还手拉手的好朋友，今天一句话没说完就吵了起来。这几天来找我评理的小盒子越来越多，快请菠菜一起去查一查！',
      '到巴拉布城东的议事厅点小镜子，问问巴拉布市长最近发生了什么。','接下调查委托'],
    ['shadow','coffee','线索','菠菜','她一直护着口袋',
      '我一直留意着米诺。她每走几步就摸一摸口袋，刚才那儿还闪了一道紫光！我们跟上去，看看到底是什么。',
      '到巴拉布城西的咖啡馆，点小镜子听菠菜说说他的新发现。','跟上米诺'],
    ['inspect','peanutplanet','口袋','米诺','紫光从哪里来？',
      '米诺放下小背包，三只口袋排在一起。找出那道紫光，点开口袋看看里面藏着什么。',
      '戴好太空头盔，去花生星球找到米诺，点小镜子再查一查她的口袋。',
      [['星星口袋','star'],['月亮口袋','moon'],['花朵口袋','flower']]],
    ['match','10','奶泡','奶泡','第二面小镜子',
      '奶泡抬手整理帽子，袖口也滑出一面镜子。看，紫色的反光，金边上的小星花，和米诺那一面一模一样！',
      '月亮口袋里藏着一面小镜子！记住它的紫光和金边星花，回梦乡找奶泡，看看她身上有没有相同的东西。','记下两面镜子'],
    ['crowd','1','人群','车站见闻','一路闪过的紫光',
      '刚才争吵的小盒子们纷纷掏出一样东西。有的藏在背包里，有的挂在腰带上，紫光一闪一闪。米诺和奶泡也带着它。那是什么？',
      '奶泡也有一面相同的小镜子。回中央车站，点镜子再观察一下其他人的随身物品。',
      [['车票','ticket'],['小镜子','glass'],['指南针','compass']]],
    ['decode','treeHouse','查书','Panda 神','书里的镜子',
      '我把记载魔镜的那一页找出来了。书上只有一面能说话的魔镜。你们见到的小镜子却有这么多！你们见到的，和书里写的一样吗？',
      '奇怪的小盒子们身上都有这种镜子。去干巴巴湿地的魔法树屋，请 Panda 神翻开魔法书。',
      [['完全相同','same'],['和记载不同','different']]]
  ];
  // 5068 116271、117144。用剧情转场呈现「次日」，未找到现实冷却时长。
  const secret=[
    ['trace','6','大小眼','大小眼','是谁做的小镜子？',
      '兔子怪偷偷造出了那些镜子。每次开工，它都得先弄到仙菇。要让它停工，咱们得先守住什么？',
      '去吐哈拉沙漠，点金边小镜子。大小眼知道谁在制作小镜子。',
      [['水晶','stone'],['仙菇','mushroom'],['星星','star']]],
    ['plan','book','啾啾','啾啾','派谁去守仙菇？',
      '龙嘴那边可得有人看着。我想到了！潜水客栈的小帅菇是木系精灵，它一定愿意帮忙。快去问问它吧。',
      '得让兔子怪拿不到仙菇。去巴拉布城东的盒子书屋，请啾啾出个主意。','记下小帅菇的住处'],
    ['invite','inn','请帮手','小帅菇','龙嘴的新守卫',
      '看守仙菇的事就交给我！不过，去龙嘴的路可远了。能帮我准备五份米当老当干粮吗？',
      '到城东码头租一顶鲨鱼帽，戴好后去马里亚纳的潜水客栈，点镜子请小帅菇出马。','答应准备干粮'],
    ['supply','inn','干粮','小帅菇','五份米当老',
      '米当老带来了吗？装进背包我就出发，绝不让兔子怪再拿走一棵仙菇！',
      '在咖啡馆二楼点「快餐对对碰」，交换相邻格凑成三个，点「收好食材」。攒满五份后，从手册回潜水客栈找小帅菇。','交付五份米当老'],
    ['learn','midao','守卫','铁甲守卫','从哪儿找回真魔镜？',
      '菠菜要找魔镜母体？它在怪博士手里！明天怪博士会去包一笼那里吃包子。先去赛车场问松鼠，它认得那条路。',
      '小帅菇已经带着干粮去龙嘴了。怎样才能让大家清醒过来？从中央车站进密道找铁甲守卫。','记下明天的去向'],
    ['track','raceTrack','松鼠','松鼠','赛车场的目击者',
      '怪博士老来这边转悠，听说他明天要去吃早饭。还记得铁甲守卫提过的包一笼在哪儿吗？',
      '去 BOX 乐园的赛车场，请松鼠帮忙确认怪博士的去向。',
      [['咖啡馆','cafe'],['包子铺','buns'],['潜水客栈','inn']]],
    ['recover','baozipu','取镜','菠菜','次日清晨 · 包子铺',
      '包一笼端出了热包子。怪博士放下了手里的魔镜，跟我一起把它拿回来吧！',
      '次日一早，和菠菜去巴拉布城西的包子铺，向怪博士取回魔镜母体。','一起取回魔镜母体']
  ];
  const stories={strange,pocket,secret};
  let expectedLeft;
  const endings={
    secret:['沉默的魔镜母体','你和菠菜拿到了魔镜母体。可是，无论怎么呼唤，镜子里都没有声音。看来还得请教 Panda 神。','第三章调查完成 · 小帅菇已去龙嘴，魔镜母体记在调查簿里。'],
    strange:['车站里的怪事','不止米诺和奶泡。车站里好几个小盒子也像变了个人，有人还为了一点小事吵了起来。究竟发生了什么？',
      '第一章调查完成 · 你和菠菜记下了中央车站的变化。'],
    pocket:['一面，还是许多面？','Panda 神合上书。小盒子手里的镜子和书里写的不同。是谁造出了那么多面小镜子？菠菜想到了怪博士，还得继续找证据。','第二章调查完成 · 还得查一查，怪博士和这些镜子有什么关系。']
  };
  const valid=t=>typeof t==='string'&&/^[a-f0-9]{32}$/.test(t);
  function verify({profile:p,summer:v,receipt:r,replayed},b,same){
    if(!same(v))return false;
    let ready=true;
    for(const {key,scenes} of chapters){
      const saved=p.summerStories?.[key],state=v.books?.[key];
      if(!valid(state?.ticket))return false;
      const {step,marks,done}=state;
      if(!Number.isSafeInteger(step)||step<0||step>scenes.length||step!==(saved?.step??0)||
        marks!==0||(saved?.marks??0)!==0||done!==(step===scenes.length)||!ready&&step!==0)return false;
      if(key==='secret'){
        const f=state.rations;
        if(step===3?f?.id!=='12060'||f.name!=='米当老'||!Number.isSafeInteger(f.n)||f.n<0:f!==undefined)return false;
      }
      ready=ready&&done;
    }
    if(!b)return !r;
    const story=b.story,state=v.books[story];
    if(!Object.hasOwn(stories,story)||!state)return false;
    const {step,marks}=state,task=stories[story][step-1];
    if(story==='secret'&&b.action==='supply'){
      const row=r?.exchange?.[0];
      if(!Array.isArray(r?.exchange)||r.exchange.length!==1||row?.id!=='12060'||row.count!==5||
        !Number.isSafeInteger(row.left)||row.left<0||row.left!==expectedLeft)return false;
    }else if(r?.exchange!==undefined)return false;
    return !!task&&!!r&&typeof replayed==='boolean'&&r.story===story&&r.ticket===b.ticket&&
      r.after===state.ticket&&r.after!==r.ticket&&task[0]===b.action&&task[1]===v.scene&&
      r.answer===b.answer&&r.step===step&&r.marks===marks&&r.changed===true&&r.reward===undefined;
  }
  function draw({$,source,scene,list,nav,note,button,el,go,send,redisplay,check,refresh}){
    const books=source.summer.books,current=active(books)?.chapter||chapters.at(-1);
    if(!showing||showing!==current.key&&!books[showing].done)showing=current.key;
    const story=showing,route=stories[story],index=chapters.findIndex(c=>c.key===story);
    const chapter=chapters[index],{step,done,ticket}=books[story];
    $('title').textContent=chapter.title;
    $('volume').textContent='魔镜任务　'+'壹贰叁肆'[index];
    const [action,room,,speaker,title,line,hint,control]=route[Math.min(step,route.length-1)];
    const here=!done&&scene===room&&entry==='clue';
    const path=el('ol');
    for(const [i,row] of route.entries()){
      const item=el('li',null,i<step?'past':i===step?'now':'');
      item.append(el('b',i<step?'✓':i+1),el('span',row[2]));path.append(item);
    }
    const image=(src,style)=>{const pic=el('img',null,style);pic.src=src;pic.alt='';return pic;};
    const page=el('div',null,'page'),card=el('figure'),copy=el('article');
    card.append(image('mirror.svg'));
    if(portraits[speaker])card.append(image(portraits[speaker],'character'));
    card.append(el('figcaption',speaker));
    const [endTitle,endLine,summary]=endings[story];
    copy.append(el('h2',done?endTitle:title),el('p',done?endLine:here?line:hint));
    page.append(card,copy);list.append(path,page);
    const move={story,action,ticket};
    const turn=(n,label,style)=>button(nav,label,()=>{showing=chapters[n].key;redisplay();},style);
    if(done){
      note(summary);
      if(chapters[index+1])turn(index+1,'翻到下一章','accept');
    }
    else if(['dada','divingroom'].includes(scene))note('请先结束航行或潜水，进度已记在手册里。');
    else if(action==='supply'){
      const {n}=books.secret.rations;
      const bag=el('div',null,'rations'),food=image('../supperzzle/img/uni/1.png');
      bag.append(food,el('b','已收好 · 米当老　'+n+' / 5'));copy.append(bag);
      if(n<5){
        note('还差 '+(5-n)+' 份。先到咖啡馆上二楼，点「快餐对对碰 · 收食材」。');
        const label=scene==='coffee2'?'打开快餐对对碰':scene==='coffee'?'上咖啡馆二楼':'去咖啡馆';
        button(nav,label,()=>go('pantry',story,true),'accept');
        button(nav,'刷新数量',refresh);
      }else if(here){
        note('只用食材柜里的五份。未收好的棋盘可以继续玩。');
        button(nav,control,()=>{
          expectedLeft=n-5;
          check('把五份米当老交给小帅菇，送它去龙嘴看守仙菇？',{...move,answer:'food'},
            '食材柜里的米当老将从 '+n+' 份变成 '+expectedLeft+' 份。');
        },'accept');
      }else{
        note('干粮准备好了。戴上鲨鱼帽，回潜水客栈点小镜子。');
        button(nav,scene===room?'查看现场':'给小帅菇送干粮',()=>go(room,story,true),'accept');
      }
    }else if(here&&Array.isArray(control)){
      const choices=el('div');
      if(action==='compare'){
        const records=el('div');
        for(const [name,detail] of [['奶泡','梦乡 · 你和菠菜挥手打招呼，奶泡没回头。'],['米诺','花生星球 · 喊了米诺的名字，她一直没有答话。']]){
          button(records,'回看'+name,()=>note(detail),'quiet');
        }
        copy.append(records);
      }
      if(action==='inspect')choices.className='pockets';
      for(const [label,answer] of control){
        const pick=button(choices,label,()=>send({...move,answer}),action==='inspect'?'pocket '+answer:'');
        if(action==='inspect')pick.setAttribute('aria-label',label+(answer==='moon'?'，缝隙里透出紫光':''));
      }
      copy.append(choices);note('点选一条线索，把答案记进调查簿。');
    }else if(here){
      note('正在调查 · '+speaker);
      button(nav,control,()=>send(move),'accept');
    }else{
      const voyage={matou:'从码头乘船',beach:'从海滩上岛',dinosaur:'进土著部落',forest:'回恐龙岛',mouth:'回到丛林',stonehenge:'回恐龙岛'};
      const label=scene===room?'查看现场':room==='tribe'?(voyage[scene]||'出发去恐龙岛'):chapter.scenes[step][2];
      note(room==='tribe'&&scene==='matou'?'先点码头的泳帽租用并戴好，再乘哒哒号。':'到达后点金边小镜子，调查下一条线索。');
      button(nav,label,()=>go(room,story,true),'accept');
    }
    if(story==='secret'&&source.receipt?.action==='supply'){
      note((source.replayed?'核对原单，没有重复扣除。':'小帅菇收下了五份干粮。')+'米当老剩 '+source.receipt.exchange[0].left+' 份。');
    }
    if(index>0&&(!here||done))turn(index-1,'上章记录','quiet');
    button(nav,'返回场景',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/summer',draw,verify,watch:p=>[...chapters.map(c=>p.summerStories?.[c.key]),p.outfit?.hat]});
})(window);
