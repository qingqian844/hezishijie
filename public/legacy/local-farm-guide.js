/* Tutorial plots, money and orders are isolated demonstrations.
 * The only inventory effects are the server's one-time lesson awards. */
(function(root){
  'use strict';
  const ART='/legacy/life/';
  // 第一集 32:02–35:24。练习场、货架和订单并非玩家正在经营的农场。
  const COURSES=Object.freeze([
    {id:'sow',name:'播种教程',rewards:['点子草种子 × 6','高速生长剂 × 3'],steps:[
      ['next','欢迎来到盒子农场！我是帮你守护农场的稻草人：灰灰～'],
      ['next','听说你还从来没有经营过农场？'],
      ['next','不过你放心，我会一步一步教你怎样成为一个合格的农场主哦。'],
      ['next','首先，让我们来学习如何播种植物吧！'],
      ['next','想种东西得先有种子，没有种子的话什么都种不出来的。'],
      ['next','种子放在哪里？当然是农场仓库啦。我们快去仓库看看吧！'],
      ['warehouse','点这里打开农场仓库'],
      ['next','哎呀呀，你的仓库空空如也。'],
      ['next','我们去农贸市场里买一些种子吧！'],
      ['market','点这里打开市场'],
      ['next','市场里有很多很多的种子。有的种子要等农场升到一定等级才能购买哦。'],
      ['next','现在我们先买一个棉花种子试试吧。'],
      ['jar','点这里购买棉花种子'],
      ['buy'],['bought'],['closeMarket','点这里关闭市场'],
      ['next','漂亮！你已经成功买到棉花种子啦，让我们去种下它吧。'],
      ['chooseBed','点这里开始播种'],
      ['seed','点这里拿起种子'],
      ['plant','点这里种下棉花种子'],
      ['next','真棒，棉花已经种好啦。接下来就是等植物成熟以后来收获了！'],
      ['finish','对了，为了保护土壤的养分，每个种植盆一天只能播种10次，要注意哦！']
    ]},
    {id:'harvest',name:'收获教程',rewards:['书页花种子 × 6','高速生长剂 × 3'],steps:[
      ['next','又见面啦！经过一段时间的生长，棉花已经成熟啦！'],
      ['next','接下来我们学习一下如何收获植物吧。'],
      ['next','植物的上方有星星标记，就说明植物已经成熟，可以收获啦。'],
      ['next','收获除了能得到农产品，还能获得农场经验。经验积累到一定程度，农场就会升级。'],
      ['next','现在让我们试着收获这棵棉花吧！'],
      ['harvest'],['gain'],
      ['next','恭喜！你的农场升级啦。升级以后可以购买更多的种子，还可以开垦新的种植盆哦。'],
      ['next','不过先别急，去仓库看看刚才收获的棉花吧。'],
      ['level'],['warehouse','点这里打开农场仓库'],
      ['produceTab','点这里查看收获物'],
      ['next','看！一共收获了12个棉花。我们可以卖掉一些，换点金币。'],
      ['produce','点这里选择棉花'],
      ['sell'],['sold'],
      ['next','学会了吧？把农产品卖给有需要的盒子，还能卖个更好的价钱哦！'],
      ['next','另外提醒一下：植物成熟以后，记得早点来收获哦！'],
      ['finish','咦，那边有个怪怪的黑影，难道又是怪博士在捣乱？']
    ]},
    {id:'delivery',name:'收购教程',rewards:['天然营养剂 × 1','满天星种子 × 5'],steps:[
      ['next','怎么了，一副愁眉苦脸的样子。仓库里堆了太多农产品？'],
      ['next','盒子世界里可有很多人都在收购农产品。还等什么，快开上小车去送货吧！'],
      ['truck','点击小车开始送货'],
      ['next','看到没，小妞正在收购棉花呢。快去把棉花卖给她吧！'],
      ['merchant','点击小妞，向她出售棉花'],
      ['next','每个人收购的东西和数量都不一样，想要抓住顾客，就要提前做好准备哦。'],
      ['sell'],
      ['next','出售成功啦！大家收购农产品的时候，出价可是比平常高的哦。'],
      ['next','另外，大家还会送你额外的魔法水晶。你可以用它们让植物增产或召唤蝴蝶。'],
      ['sold','点击关闭界面'],
      ['next','还有更多的顾客在等着你去送货呢！'],
      ['next','每个人收购你的农产品之后，对你的好感度都会增加。'],
      ['next','好感度提升了，就有机会认识更多顾客。'],
      ['finish','甚至还有神秘的大客户哦，加油吧！']
    ]}
  ]);
  const SEEDS=[
    ['棉花','cotton',3,12],['草莓','strawberry',9,16],['土豆','potato',15,21],
    ['水稻','rice',18,24],['苹果','apple',12,28],['西红柿','tomato',15,34],
    ['小麦','wheat',20,42],['甜橙','orange',24,48],['向日葵','sunflower',36,57],
    ['玉米','corn',30,62],['玫瑰','rose',45,79],['糯米','glutinous',9,10]
  ];
  let timer=null;
  // A local completion stamp from an older version is not a reward receipt.
  // Only queue actions the player actually took. Replay of the same milestone
  // on another tab or after a network error is safe on the server.
  const checkpoints={
    sow:['market','buy','plant'],harvest:['harvest','produce','sell'],delivery:['truck','merchant','sell']
  };
  const lessonState=id=>root.BoxFarm?.lessonStatus?.()?.[id];
  function session(row){
    if(typeof root.BoxFarm?.submitLesson!=='function'||lessonState(row.id)?.completed)return null;
    return {row,steps:[],cursor:0,pending:null,finishing:false,actor:account,server:String(currentProfile()?.server??'')};
  }
  function same(run){
    return run&&demo?.run===run&&!!layer&&allowed()&&run.actor===account&&run.server===String(currentProfile()?.server??'');
  }
  function flush(run){
    if(run.pending)return run.pending;
    const drain=async()=>{
      while(same(run)&&run.cursor<run.steps.length){
        const step=run.steps[run.cursor];
        const receipt=await root.BoxFarm.submitLesson(run.row.id,step);
        run.cursor++;
        if(step==='finish')return receipt;
      }
    };
    run.pending=drain().finally(()=>{run.pending=null;});
    return run.pending;
  }
  function rememberStep(action){
    const run=demo.run;
    if(!run||!checkpoints[course.id].includes(action))return;
    run.steps.push(action);
    // Do not stall dialogue during a slow connection. The first unsent
    // checkpoint is retried before the next step or the explicit finish.
    flush(run).catch(()=>{});
  }
  async function finish(){
    const run=demo.run;
    if(!run){complete();return;}
    if(run.finishing)return;
    run.finishing=true;
    const control=layer.querySelector('.fg-next');control.disabled=true;
    const status=layer.querySelector('.fg-speech-status')||node('p','fg-speech-status');
    status.setAttribute('role','status');status.textContent='灰灰正在核对奖励…';
    if(!status.isConnected)layer.append(status);
    try{
      if(run.pending)await run.pending.catch(()=>{});
      if(!same(run))return;
      if(run.steps.at(-1)!=='finish')run.steps.push('finish');
      const receipt=await flush(run);
      if(!same(run))return;
      if(!receipt)throw Error('进度暂未确认，请重试');
      complete(receipt);
    }catch(error){
      if(!same(run))return;
      run.finishing=false;control.disabled=false;control.focus({preventScroll:true});
      status.textContent=(error?.message||'进度尚未确认')+'，点对话框重试';
    }
  }
  let account='',profile=null,owner='',scene='',layer=null,course=null,index=0,demo=null,completed=new Set(),focusBefore=null;
  const $=selector=>document.querySelector(selector);
  const currentProfile=()=>root.BoxAPI?.getProfile?.()||profile;
  const currentScene=()=>String(root.BoxScenes?.current||root.BoxGame?.scene||scene||currentProfile()?.scene||'');
  const allowed=()=>currentScene()==='farm'&&account&&(!currentProfile()?.visitOwner||String(currentProfile().visitOwner)===account)&&String(currentProfile()?.account)===account&&(!owner||owner===account)&&(!root.BoxFarm?.ownerAccount||String(root.BoxFarm.ownerAccount)===account);
  function node(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=String(text);return el;}
  function stop(event){event.stopPropagation();}
  function button(text,className,fn){const el=node('button',className,text);el.type='button';el.addEventListener('click',event=>{event.stopPropagation();if(!el.disabled&&el.isConnected&&allowed())fn();});return el;}
  function icon(slot,className='fg-course-icon'){const el=node('span',className);el.setAttribute('aria-hidden','true');el.style.backgroundPosition=(slot*50)+'% 50%';return el;}
  function readProgress(){completed=new Set();try{const saved=JSON.parse(root.localStorage.getItem('box-farm-guide:'+account)||'[]');if(Array.isArray(saved))for(const value of saved)if(COURSES.some(row=>row.id===value))completed.add(value);}catch{}}
  function saveProgress(){try{root.localStorage.setItem('box-farm-guide:'+account,JSON.stringify([...completed]));}catch{}}
  function clearTimer(){if(timer!==null)root.clearTimeout(timer);timer=null;}
  function close(){
    clearTimer();layer?.remove();layer=null;course=null;index=0;demo=null;
    const focus=focusBefore;focusBefore=null;if(focus?.isConnected)focus.focus({preventScroll:true});
  }
  function returnToMenu(){
    if(!layer)return;
    const last=course?.id;
    clearTimer();course=null;index=0;demo=null;renderMenu(last);
  }
  function begin(id){
    const row=COURSES.find(item=>item.id===id);if(!row||!layer||!allowed())return false;
    clearTimer();course=row;index=0;
    demo={wallet:20000,seeds:0,produce:id==='delivery'?50:0,planted:id==='harvest',ready:id==='harvest',
      run:session(row),drawer:'',window:'',sold:0,level:1,crystals:0,favor:1};
    renderLesson();return true;
  }
  function complete(receipt){
    const row=course,title=row.name;
    completed.add(course.id);saveProgress();returnToMenu();
    if(receipt){
      const labels=row.rewards.filter(label=>receipt.lesson.toolCount||label.includes('种子'));
      const status=layer.querySelector('.fg-reward-status');
      if(status){
        status.dataset.earned='true';
        status.textContent=receipt.replayed?'本课已领过奖励，不重复发放。':
          '已放入农场仓库：'+labels.join('、')+(receipt.lesson.toolCount?'':'（农具已随试用包发放）');
      }
    }
    const banner=node('p','fg-done','恭喜完成'+title);banner.setAttribute('role','status');layer.append(banner);
    timer=root.setTimeout(()=>{timer=null;banner.remove();},1400);
  }
  function sell(){
    if(course.id==='delivery'){
      if(demo.produce<50)return false;
      demo.produce-=50;demo.wallet+=100;demo.sold=50;demo.crystals+=2;demo.favor+=2;
      demo.window='receipt';return true;
    }
    const input=layer.querySelector('.fg-sale-quantity');
    if(!validSale(input?.value)){
      layer.querySelector('.fg-demo-total').textContent='请输入 1 至 '+demo.produce+' 的整数';input?.focus();return false;
    }
    demo.sold=Number(input.value);demo.produce-=demo.sold;demo.wallet+=demo.sold;
    demo.window='sold';return true;
  }
  function validSale(value){return /^[1-9]\d?$/.test(value)&&Number(value)<=demo.produce;}
  function advance(action){
    if(!layer||!course||!allowed()||course.steps[index]?.[0]!==action)return false;
    clearTimer();
    switch(action){
      case 'warehouse': case 'chooseBed': demo.drawer='seeds';break;
      case 'market': demo.drawer='';demo.window='market';break;
      case 'jar': demo.window='buy';break;
      case 'buy': demo.wallet-=12;demo.seeds++;demo.window='bought';break;
      case 'bought': demo.window='market';break;
      case 'closeMarket': case 'level': demo.window='';break;
      case 'plant':
        if(demo.seeds<1||demo.planted)return false;
        demo.seeds--;demo.planted=true;break;
      case 'harvest':
        if(!demo.ready)return false;
        demo.produce=12;demo.ready=false;demo.planted=false;break;
      case 'gain': demo.window='level';demo.level=2;break;
      case 'produceTab': demo.drawer='produce';break;
      case 'produce': demo.window='sale';break;
      case 'truck': demo.window='delivery';break;
      case 'merchant': demo.window='order';break;
      case 'sell': if(!sell())return false;break;
      case 'sold': demo.window=course.id==='delivery'?'delivery':'';break;
      case 'finish': finish();return true;
    }
    rememberStep(action);
    index++;renderLesson();return true;
  }
  function renderMenu(last){
    layer.replaceChildren();layer.classList.remove('fg-teaching');
    const panel=node('section','fg-guide-panel');panel.setAttribute('aria-label','农场攻略');panel.tabIndex=-1;
    panel.append(node('h2','fg-guide-title','农场攻略'));
    const grid=node('div','fg-courses');
    for(let i=0;i<8;i++){
      const row=COURSES[i];
      if(!row){
        const empty=node('div','fg-course fg-course-empty');empty.setAttribute('aria-hidden','true');
        empty.append(node('span','fg-course-head'));grid.append(empty);continue;
      }
      const card=button('','fg-course',()=>begin(row.id));card.dataset.course=row.id;card.setAttribute('aria-label',row.name);
      card.append(node('strong','fg-course-head',row.name),icon(i));
      const tip=node('span','fg-course-tip');tip.id='fg-tip-'+row.id;tip.setAttribute('role','tooltip');
      const state=lessonState(row.id);
      tip.append(node('b','',state?.completed?'已领取':'奖励物品'),...row.rewards.map(label=>node('span','',label)));
      if(state&&root.BoxFarm?.trialClaimed&&!state.toolCount)tip.append(node('span','fg-prepaid','农具已随试用包发放'));
      card.setAttribute('aria-describedby',tip.id);card.append(tip);
      if(state?state.completed:completed.has(row.id))card.append(node('span','fg-completed','已完成'));
      grid.append(card);
    }
    const exit=button('','fg-guide-close',close);exit.setAttribute('aria-label','关闭农场攻略');
    panel.append(grid,exit);
    if(typeof root.BoxFarm?.submitLesson==='function'){
      const status=node('p','fg-reward-status','每课首次完成可获奖励。练习里的余额和收成不带出课堂。');
      status.setAttribute('role','status');panel.append(status);
    }
    layer.append(panel);
    (last?grid.querySelector('[data-course="'+last+'"]'):panel)?.focus({preventScroll:true});
  }
  function avatar(){
    const body=$('#move .box');if(!body?.cloneNode)return null;
    const figure=node('div','fg-player'),copy=body.cloneNode(true);copy.removeAttribute('id');for(const child of copy.querySelectorAll('[id]'))child.removeAttribute('id');for(const child of copy.querySelectorAll('.native-avatar-foot-bank'))child.remove();
    copy.classList.add('fg-player-body');for(const part of copy.querySelectorAll('.native-avatar')){part.dataset.motion='idle';part.dataset.frame='0';}for(const face of copy.querySelectorAll('.spriteFace')){face.style.fill='#fcbf14';face.setAttribute('fill','#fcbf14');}
    const foot=node('img','fg-player-foot');foot.src='/legacy/assets/avatar/idle/foot/1.png';foot.alt='';figure.append(copy,foot,node('span','fg-player-name','我'));return figure;
  }
  function target(action,text,className,label){
    const el=button(text,className,()=>advance(action));
    if(label||text)el.setAttribute('aria-label',label||text);
    el.disabled=action!==course.steps[index][0];
    if(!el.disabled)el.classList.add('fg-target');
    return el;
  }
  function art(path,className){
    const el=node('span',className);el.style.backgroundImage='url("'+path+'")';el.setAttribute('aria-hidden','true');return el;
  }
  function renderLesson(){
    if(!course||!demo||!layer)return;
    const [action,text]=course.steps[index];
    layer.replaceChildren();layer.classList.add('fg-teaching');
    const world=node('div','fg-world');world.dataset.action=action;world.dataset.lesson=course.id;if(demo.drawer)world.classList.add('fg-with-drawer');
    if(!['market','buy','bought'].includes(demo.window))renderField(world,action);
    if(demo.drawer)renderDrawer(world);
    if(['market','buy','bought'].includes(demo.window))renderMarket(world);
    if(['delivery','order','receipt'].includes(demo.window))renderDelivery(world);
    if(['buy','bought','level','sale','sold'].includes(demo.window)){world.append(node('div','fg-panel-shade'));renderPanel(world);}
    if(action==='gain'){
      const gain=target('gain','','fg-gain','查看升级结果');
      gain.append(icon(1,'fg-crop-bundle'),node('strong','','棉花 +12'),node('span','','农场经验 +2'));world.append(gain);
      timer=root.setTimeout(()=>{if(gain.isConnected)advance('gain');},950);
    }else if(action==='next'||action==='finish'){
      const dialogue=button('','fg-dialogue fg-next',()=>advance(action));
      dialogue.setAttribute('aria-label',action==='finish'?'完成教程':'继续');
      dialogue.append(node('span','fg-dialogue-text',text),node('span','fg-mouse'));
      dialogue.setAttribute('aria-describedby','fg-speech');dialogue.children[0].id='fg-speech';world.append(dialogue);
    }else if(text){
      const prompt=node('p','fg-action-prompt',text);prompt.id='fg-hint';prompt.setAttribute('aria-live','polite');
      world.append(prompt);world.querySelector('.fg-target')?.setAttribute('aria-describedby',prompt.id);
    }
    const step=node('p','fg-step',course.name+' · '+(index+1)+'/'+course.steps.length);
    world.append(step,button('返回','fg-back',returnToMenu),button('跳过','fg-skip',returnToMenu));
    layer.append(world);
    world.querySelector('.fg-next,.fg-target')?.focus({preventScroll:true});
  }
  function renderField(world,action){
    const header=node('div','fg-demo-header');
    header.append(node('strong','fg-demo-owner','我　　 的农场'),node('span','fg-demo-level','农场 LV '+String(demo.level).padStart(2,'0')),node('span','fg-demo-kind','教学演示'));
    for(const [id,label,value] of [['sun','阳光',0],['drop','水滴',0],['crystal','魔法水晶',demo.crystals]]){
      const resource=node('span','fg-demo-resource fg-demo-'+id);
      resource.setAttribute('aria-label',label+' '+value);
      resource.append(art(ART+'field/farm-'+id+'.svg','fg-demo-resource-picture'),node('span','',value));header.append(resource);
    }
    world.append(header);
    for(const [i,[x,y]] of [[311,175],[237,211],[409,210],[334,246]].entries()){
      const use=action==='harvest'?'harvest':action==='chooseBed'?'chooseBed':'plant';
      const bed=i===0?target(use,'','fg-demo-plot',{harvest:'收获成熟棉花',chooseBed:'开始播种',plant:'播种到种植盆'}[use]):node('span','fg-empty-plot');
      bed.style.left=x-89+'px';bed.style.top=y-37+'px';bed.append(node('span','fg-plot-picture'));
      if(!i&&demo.planted){
        bed.append(node('span',demo.ready?'fg-cotton fg-mature':'fg-cotton'));
        if(demo.ready)bed.append(art(ART+'field/ready.svg','fg-ready'));
      }
      if(!i&&action==='plant')bed.append(art(jarUrl('cotton'),'fg-held-jar'));
      world.append(bed);
    }
    const figure=avatar();if(figure)world.append(figure);
    const side=[
      ['home','小家','UI/bb_button/home.png'],['task','任务','life/farm-task-badge.png'],['friends','好友','UI/bb_button/maimai.png'],
      ['market','市场','UI/gui/store.svg'],['warehouse','仓库','UI/bb_button/backpack.png'],['tool','合成','UI/bb_button/magic.png']
    ];
    for(const [i,[key,name,path]] of side.entries()){
      const control=target(key,'','fg-side fg-'+key);control.style.top=10+i*62+'px';
      control.setAttribute('aria-label',name);control.append(art('/legacy/'+path,'fg-side-art'),node('span','',name));world.append(control);
    }
    if(course.id==='delivery'){
      const truck=target('truck','','fg-truck','点击小车开始送货');world.append(truck);
    }
  }
  function jarUrl(id){
    if(id==='potato')return ART+'episode2/seed-potato-v1.png';
    if(['cotton','strawberry','rice'].includes(id))return ART+'episode2/seed-ordinary-'+id+'-v1.png';
    return ART+'market/ordinary-'+id+'.svg';
  }
  function cotton(seed=false){return art(seed?jarUrl('cotton'):ART+'episode2/produce-cotton-v1.png','fg-item-icon');}
  function renderDrawer(world){
    const drawer=node('section','fg-drawer'),produce=demo.drawer==='produce',tabs=node('div','fg-tabs');
    for(const label of ['种子','背景','道具','合成剂','收获物']){
      const tab=label==='收获物'?target('produceTab',label,'fg-drawer-tab'):node('span','fg-drawer-tab',label);
      if(label===(produce?'收获物':'种子'))tab.classList.add('fg-current');tabs.append(tab);
    }
    drawer.append(tabs);
    if(produce||course.id==='sow'&&(demo.seeds||demo.planted)){
      const item=target(produce?'produce':'seed','','fg-demo-item',produce?'选择收获的棉花':'选择棉花种子');
      item.append(cotton(!produce),node('span','fg-item-name',produce?'棉花':'棉花种子'),node('b','fg-item-count',produce?demo.produce:demo.seeds));drawer.append(item);
    }
    world.append(drawer);
  }
  function renderMarket(world){
    const panel=node('section','fg-market-panel');
    panel.append(node('h2','fg-market-title','农贸市场'),node('div','fg-market-tabs','种子　　 背景　　 道具　　 合成剂'),
      node('p','fg-wallet','教学余额：'+demo.wallet+'盒币'));
    const grid=node('div','fg-market-grid');
    for(const [name,id,minutes,price] of SEEDS){
      const card=node('div','fg-market-card');
      const jar=target(id==='cotton'?'jar':'locked','','fg-jar','购买'+name+'种子');
      if(id!=='cotton')jar.classList.add('fg-locked');
      jar.append(art(jarUrl(id),'fg-jar-img'));card.append(jar,node('strong','',name+'种子'));
      const tag=node('p','fg-price');tag.append(node('b','',minutes+'分钟'),node('span','',price+' 盒币'));
      card.append(tag);grid.append(card);
    }
    panel.append(grid,target('closeMarket','','fg-market-close','关闭市场'));world.append(panel);
  }
  function renderPanel(world){
    const panel=node('section','fg-window');panel.dataset.type=demo.window;
    const title=(label)=>node('h3','fg-window-title',label),line=label=>node('p','fg-summary',label);
    let confirm=demo.window,label='知道了';
    switch(demo.window){
      case 'buy':
        panel.append(cotton(true),title('棉花种子'),line('成长时间：3 分钟'),line('数量：1'),line('价格：12 盒币'));
        label='购买';break;
      case 'bought':
        panel.append(title('购买成功！'),cotton(true),line('棉花种子 × 1'),line('已经放入农场仓库！'));break;
      case 'level':
        panel.append(title('恭喜！花园升级到 2 级'),node('span','fg-new-plot'),line('可以开启第 5 个种植盆啦！'));break;
      case 'sale':
        panel.append(cotton(),title('出售棉花'),line('现有 '+demo.produce+' 个'),line('出售单价：1 盒币'));
        renderCounter(panel);confirm='sell';label='出售';break;
      case 'sold':
        panel.append(title('出售成功！'),cotton(),line('出售了：棉花 × '+demo.sold),line('共获得：'+demo.sold+' 盒币'));break;
    }
    panel.append(target(confirm,label,'fg-orange fg-accept'));
    if(confirm==='buy'){const cancel=node('button','fg-orange fg-decline','取消');cancel.disabled=true;panel.append(cancel);}
    world.append(panel);
  }
  function renderCounter(panel){
    const row=node('div','fg-sale-counter'),input=node('input','fg-sale-quantity');
    input.type='number';input.min='1';input.max=String(demo.produce);input.step='1';input.value='1';input.setAttribute('aria-label','教学出售数量');
    const total=node('p','fg-demo-total','获得金币：1');total.setAttribute('role','status');
    function update(){total.textContent=validSale(input.value)?'获得金币：'+input.value:'请输入 1 至 '+demo.produce+' 的整数';}
    function set(value){input.value=String(Math.max(1,Math.min(Number.isInteger(value)?value:1,demo.produce)));update();}
    input.addEventListener('input',update);
    row.append(node('label','','请输入出售数量：'),button('−','fg-quantity-step',()=>set(Number(input.value)-1)),input,
      button('+','fg-quantity-step',()=>set(Number(input.value)+1)),button('最大','fg-orange',()=>set(demo.produce)));
    panel.append(row,total);
  }
  function renderDelivery(world){
    const map=node('section','fg-delivery-map'),tabs=node('nav','fg-delivery-tabs');
    for(const name of ['妞妞小庄','城郊','巴拉布城西','巴拉布城东'])tabs.append(node('span','fg-cloud-tab',name));
    const choice=target('merchant','','fg-demo-merchant','向小妞出售棉花');
    if(!demo.sold)choice.append(cotton());
    choice.append(node('span','fg-niu-picture'),node('strong','','小妞'));
    map.append(tabs,node('div','fg-delivery-picture'),choice);world.append(map);
    if(demo.window==='delivery')return;
    const panel=node('section','fg-delivery-order');
    panel.append(node('p','fg-demo-favor','好感度 '+demo.favor));
    if(demo.window==='order'){
      const cancel=node('button','fg-orange fg-order-decline','取消');cancel.disabled=true;
      panel.append(cotton(),node('p','fg-demo-order-name','棉花 × 50'),node('p','fg-demo-order-price','小妞想以 2 盒币/个 的价格收购。'),
        node('p','fg-demo-order-total','出售总数：50　获得金币：100'),target('sell','出售','fg-orange fg-demo-order-sell'),cancel);
    }else{
      panel.append(node('h3','fg-demo-success','出售成功！'),node('p','fg-demo-order-price','好感度：+2'),
        node('p','fg-demo-order-total','获得：100 盒币　魔法水晶 × 2'),target('sold','知道了','fg-orange fg-demo-order-done'));
    }
    world.append(panel);
  }
  function init(options={}){const value=options.profile||currentProfile();if(!value?.account)return false;const next=String(value.account);if(next!==account){close();owner='';account=next;readProgress();}profile=value;scene=String(value.scene||scene);return true;}
  function open(id){if(!init()||!allowed())return false;root.BoxGame?.stop?.();root.BoxFarmDelivery?.close?.();root.BoxFarm?.close?.();if(!layer){focusBefore=document.activeElement;layer=node('section','fg-layer');layer.id='farmGuideLayer';layer.setAttribute('role','dialog');layer.setAttribute('aria-modal','true');layer.setAttribute('aria-label','农场攻略');layer.addEventListener('pointerdown',stop);layer.addEventListener('click',stop);($('#mapContainer')||document.body).append(layer);}if(!id||!begin(id))returnToMenu();return true;}
  function setOwner(value){const next=value?String(value):'';if(next!==owner){owner=next;close();}}
  function sceneChanged(id){scene=String(id||'');if(scene!=='farm')close();}
  function handleHotspot(id){if(!['farmGuide','farmScarecrow','scarecrow'].includes(id))return false;open();return true;}
  root.addEventListener('box:scenechanged',event=>sceneChanged(event.detail?.id));
  root.addEventListener('box:profile',event=>{
    const value=event.detail?.profile||event.detail;
    if(!value?.account)return;
    if(String(value.account)!==account){owner='';init({profile:value});}
    else{
      if(String(profile?.server??'')!==String(value.server??'')||value.visitOwner&&String(value.visitOwner)!==account)close();
      profile=value;
    }
  });
  root.addEventListener('box:logout',()=>{close();owner='';account='';profile=null;completed.clear();});
  root.addEventListener('pagehide',close);
  document.addEventListener('keydown',event=>{
    if(!layer)return;
    if(event.key==='Escape'){
      event.preventDefault();event.stopImmediatePropagation?.();event.stopPropagation();
      if(course)returnToMenu();else close();return;
    }
    if(event.key==='Tab'){
      const all=[...layer.querySelectorAll('button,input')].filter(e=>!e.disabled&&!e.hidden);
      if(!all.length)return;
      const i=all.indexOf(document.activeElement);
      event.preventDefault();event.stopPropagation();
      const dest=i<0?(event.shiftKey?all.length-1:0):(i+(event.shiftKey?-1:1)+all.length)%all.length;
      all[dest].focus({preventScroll:true});
    }
    if(event.key?.startsWith('Arrow'))event.stopPropagation();
  },true);
  root.BoxFarmGuide={init,open,close,setOwner,sceneChanged,handleHotspot,get visible(){return !!layer;},get lesson(){return course?{id:course.id,step:index+1}:null;}};
})(window);
