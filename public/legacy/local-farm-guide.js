/* Independent teaching demonstrations: no farm actions, wallet writes or
 * mission events. Tutorial samples are confined to this local state machine. */
(function(root){
  'use strict';
  const ART='/legacy/life/';
  const COURSES=Object.freeze([
    {id:'sow',name:'播种教程',steps:[
      ['next','欢迎来到盒子农场！我是帮你守护农场的稻草人：灰灰。'],
      ['next','我会一步一步教你怎样成为一个合格的农场主。'],
      ['warehouse','种子放在哪？当然是农场仓库啦。点这里打开仓库。'],
      ['market','仓库里还没有种子，我们先去市场买一瓶棉花种子。'],
      ['buy','棉花种子需要3分钟成长，一瓶12盒币。点击购买。'],
      ['seed','种子已经放入演示仓库。选择棉花种子，再播种到种植盆。'],
      ['plant','点击亮起的种植盆，种下棉花种子。'],
      ['next','每个种植盆一天只能播种10次，要保护土壤里的养分。'],
      ['care','浇水、洒下阳光，帮助植物成长。点击照料按钮看一看。'],
      ['finish','看，棉花长出来了！播种教程完成，可以去学习收获啦。']
    ]},
    {id:'harvest',name:'收获教程',steps:[
      ['next','种下的棉花已经成熟，接下来我们来学习收获和出售。'],
      ['harvest','点击成熟的棉花，将它收入农场仓库。'],
      ['next','恭喜演示花园升级到2级！继续照料植物，就能开辟更多种植盆。'],
      ['warehouse','收获物放在仓库里。点击仓库，看看刚刚收获的棉花。'],
      ['produce','选择仓库中的棉花，看看可以出售多少。'],
      ['sell','演示仓库有12个棉花，商店单价1盒币。选择数量后点击出售。'],
      ['finish','出售完成！还可以把农产品送给需要它的商人，收购价格会更高。']
    ]},
    {id:'delivery',name:'收购教程',steps:[
      ['next','怎么了，一副愁眉苦脸的样子，仓库里堆了太多的农产品？'],
      ['truck','把农产品卖给需要它的盒子吧！点击小车，开始送货。'],
      ['merchant','点击小妞，向她出售棉花。'],
      ['sell','小妞正在收购棉花，50个一批，每个2盒币。点击出售试试看。'],
      ['next','示范出售成功！商人收购你的农产品之后，对你的好感度会增加。'],
      ['next','好感度达到一定程度，商人还可能送你礼物。回到自己的农场练习吧！'],
      ['finish','恭喜你完成收购教程！']
    ]}
  ]);
  let account='',profile=null,owner='',scene='',layer=null,course=null,index=0,demo=null,completed=new Set(),focusBefore=null;
  const $=selector=>document.querySelector(selector);
  const currentProfile=()=>root.BoxAPI?.getProfile?.()||profile;
  const currentScene=()=>String(root.BoxScenes?.current||root.BoxGame?.scene||scene||currentProfile()?.scene||'');
  const allowed=()=>currentScene()==='farm'&&account&&String(currentProfile()?.account)===account&&(!owner||owner===account)&&(!root.BoxFarm?.ownerAccount||String(root.BoxFarm.ownerAccount)===account);
  function node(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=String(text);return el;}
  function stop(event){event.stopPropagation();}
  function button(text,className,fn){const el=node('button',className,text);el.type='button';el.addEventListener('click',event=>{event.stopPropagation();if(!el.disabled)fn();});return el;}
  function icon(slot,className='fg-course-icon'){const el=node('span',className);el.setAttribute('aria-hidden','true');el.style.backgroundPosition=(slot*50)+'% 50%';return el;}
  function readProgress(){completed=new Set();try{const saved=JSON.parse(root.localStorage.getItem('box-farm-guide:'+account)||'[]');if(Array.isArray(saved))for(const value of saved)if(COURSES.some(row=>row.id===value))completed.add(value);}catch{}}
  function saveProgress(){try{root.localStorage.setItem('box-farm-guide:'+account,JSON.stringify([...completed]));}catch{}}
  function close(){layer?.remove();layer=null;course=null;index=0;demo=null;const focus=focusBefore;focusBefore=null;if(focus?.isConnected)focus.focus({preventScroll:true});}
  function returnToMenu(){if(!layer)return;course=null;index=0;demo=null;renderMenu();}
  function begin(id){const row=COURSES.find(item=>item.id===id);if(!row||!layer||!allowed())return false;course=row;index=0;demo={wallet:20000,seeds:0,produce:id==='delivery'?50:0,planted:id==='harvest',ready:id==='harvest',drawer:'',window:'',sold:0,level:1,quantity:1};renderLesson();return true;}
  function advance(action){
    if(!course||!layer||!allowed()||course.steps[index]?.[0]!==action)return false;
    if(action==='warehouse')demo.drawer=course.id==='sow'?'seeds':'produce';
    if(action==='market')demo.window='market';
    if(action==='buy'){demo.wallet-=12;demo.seeds++;demo.window='';demo.drawer='seeds';}
    if(action==='seed')demo.drawer='';
    if(action==='plant'){if(demo.seeds<1||demo.planted)return false;demo.seeds--;demo.planted=true;}
    if(action==='care')demo.ready=true;
    if(action==='harvest'){if(!demo.ready)return false;demo.produce=12;demo.ready=false;demo.planted=false;demo.level=2;}
    if(action==='produce')demo.window='sale';
    if(action==='truck')demo.window='delivery';
    if(action==='merchant')demo.window='order';
    if(action==='sell'){
      if(course.id==='delivery'){if(demo.produce<50)return false;demo.produce-=50;demo.wallet+=100;demo.sold=50;demo.window='';}
      else{const input=layer.querySelector('.fg-sale-quantity');const quantity=Number(input?.value);if(!Number.isInteger(quantity)||quantity<1||quantity>demo.produce)return false;demo.produce-=quantity;demo.wallet+=quantity;demo.sold=quantity;demo.window='';}
    }
    if(action==='finish'){completed.add(course.id);saveProgress();returnToMenu();return true;}
    index++;renderLesson();return true;
  }
  function renderMenu(){
    layer.replaceChildren();layer.classList.remove('fg-teaching');const panel=node('section','fg-guide-panel');panel.setAttribute('aria-label','农场攻略');panel.append(node('h2','fg-guide-title','农场攻略'));
    const grid=node('div','fg-courses');
    for(let i=0;i<8;i++){
      const row=COURSES[i];if(!row){const empty=node('div','fg-course fg-course-empty');empty.setAttribute('aria-hidden','true');empty.append(node('span','fg-course-head'));grid.append(empty);continue;}
      const card=button('','fg-course',()=>begin(row.id));card.dataset.course=row.id;card.setAttribute('aria-label',row.name);card.append(node('strong','fg-course-head',row.name),icon(i));
      if(completed.has(row.id))card.append(node('span','fg-completed','已完成'));grid.append(card);
    }
    const exit=button('','fg-guide-close',close);exit.setAttribute('aria-label','关闭农场攻略');panel.append(grid,exit);layer.append(panel);panel.focus({preventScroll:true});
  }
  function avatar(){
    const body=$('#move .box');if(!body?.cloneNode)return null;
    const figure=node('div','fg-player'),copy=body.cloneNode(true);copy.removeAttribute('id');for(const child of copy.querySelectorAll('[id]'))child.removeAttribute('id');for(const child of copy.querySelectorAll('.native-avatar-foot-bank'))child.remove();
    copy.classList.add('fg-player-body');for(const part of copy.querySelectorAll('.native-avatar')){part.dataset.motion='idle';part.dataset.frame='0';}for(const face of copy.querySelectorAll('.spriteFace')){face.style.fill='#fcbf14';face.setAttribute('fill','#fcbf14');}
    const foot=node('img','fg-player-foot');foot.src='/legacy/assets/avatar/idle/foot/1.png';foot.alt='';figure.append(copy,foot,node('span','fg-player-name','我'));return figure;
  }
  function highlight(control){control.classList.add('fg-target');return control;}
  function renderLesson(){
    if(!course||!demo||!layer)return;const [action,text]=course.steps[index];layer.replaceChildren();layer.classList.add('fg-teaching');
    const world=node('div','fg-world'),header=node('div','fg-demo-header');header.append(node('strong','fg-demo-owner','我的农场'),node('span','fg-demo-level','LV '+String(demo.level).padStart(2,'0')),node('span','fg-demo-kind','教学演示'));
    for(const [name,slot] of [['sun',1],['water',0]]){const resource=node('span','fg-demo-resource fg-demo-'+name),image=node('span','fg-demo-resource-picture');image.style.backgroundPosition=(slot*50)+'% 50%';resource.append(image,node('span','','0'));header.append(resource);}
    for(const [x,y] of [[230,214],[402,214],[316,258],[488,258],[402,302]]){const bed=node('span','fg-empty-plot');bed.style.left=x+'px';bed.style.top=y+'px';world.append(bed);}
    if(!['next','finish'].includes(action))world.append(node('div','fg-demo-shade'));
    const returnButton=button('返回','fg-back',returnToMenu),skipButton=button('跳过','fg-skip',returnToMenu);world.append(header,returnButton,skipButton);
    const figure=avatar();if(figure)world.append(figure);
    const warehouse=button('仓库','fg-side fg-warehouse',()=>advance('warehouse'));warehouse.disabled=action!=='warehouse';if(action==='warehouse')highlight(warehouse);world.append(warehouse);
    const market=button('市场','fg-side fg-market',()=>advance('market'));market.disabled=action!=='market';if(action==='market')highlight(market);world.append(market);
    const plot=button('','fg-demo-plot',()=>advance(action==='harvest'?'harvest':'plant'));plot.setAttribute('aria-label',action==='harvest'?'收获成熟棉花':'播种到种植盆');plot.disabled=!['plant','harvest'].includes(action);plot.append(node('span','fg-plot-picture'));
    if(demo.planted){const plant=node('span','fg-cotton');plant.style.backgroundPosition='33.333333% '+(demo.ready?'100%':'0%');plot.append(plant);if(demo.ready)plot.append(node('span','fg-ready','可以收获'));}if(['plant','harvest'].includes(action))highlight(plot);world.append(plot);
    if(action==='care'){const care=highlight(button('浇水 · 阳光','fg-care',()=>advance('care')));world.append(care);}
    if(action==='truck'){const truck=highlight(button('','fg-truck',()=>advance('truck')));truck.setAttribute('aria-label','点击小车开始送货');truck.append(icon(2,'fg-truck-picture'));world.append(truck);}
    if(demo.drawer)renderDrawer(world,action);
    if(demo.window==='market')renderMarket(world);
    if(demo.window==='sale')renderSale(world);
    if(demo.window==='delivery')renderDelivery(world);
    if(demo.window==='order')renderOrder(world);
    if(['next','finish'].includes(action)){const dialogue=node('section','fg-dialogue');dialogue.setAttribute('aria-live','polite');dialogue.append(node('p','fg-dialogue-text',text),button(action==='finish'?'完成教程':'继续','fg-next',()=>advance(action)));world.append(dialogue);}
    else{const prompt=node('p','fg-action-prompt',text);prompt.dataset.action=action;prompt.setAttribute('aria-live','polite');world.append(prompt);}
    const step=node('p','fg-step',course.name+' '+(index+1)+'/'+course.steps.length);world.append(step);layer.append(world);
  }
  function renderDrawer(world,action){
    const drawer=node('section','fg-drawer');drawer.append(node('strong','fg-drawer-tab',demo.drawer==='seeds'?'种子':'收获物'));
    if(demo.drawer==='seeds'&&demo.seeds){const seed=button('','fg-demo-item',()=>advance('seed'));seed.setAttribute('aria-label','选择棉花种子');seed.disabled=action!=='seed';seed.append(icon(0,'fg-item-icon'),node('span','','棉花种子 × '+demo.seeds));if(action==='seed')highlight(seed);drawer.append(seed);}
    else if(demo.drawer==='produce'&&demo.produce){const crop=button('','fg-demo-item',()=>advance('produce'));crop.setAttribute('aria-label','选择收获的棉花');crop.disabled=action!=='produce';crop.append(icon(1,'fg-item-icon'),node('span','','棉花 × '+demo.produce));if(action==='produce')highlight(crop);drawer.append(crop);}
    else drawer.append(node('p','fg-drawer-empty','仓库里还没有种子'));world.append(drawer);
  }
  function windowPanel(title){const panel=node('section','fg-window');panel.append(node('h3','fg-window-title',title));return panel;}
  function renderMarket(world){const panel=windowPanel('棉花种子');panel.append(icon(0,'fg-detail-icon'),node('p','fg-growing-time','成长时间：3分钟'),node('p','fg-buy-amount','数量：1'),node('p','fg-buy-price','价格：12盒币'),node('p','fg-wallet','教学余额：'+demo.wallet+'盒币'));panel.append(highlight(button('购买','fg-orange',()=>advance('buy'))));world.append(panel);}
  function renderSale(world){
    const panel=windowPanel('出售棉花');panel.append(icon(1,'fg-detail-icon'),node('p','','现有 '+demo.produce+' 个'),node('p','','出售单价：1盒币'));
    const row=node('div','fg-sale-counter'),input=node('input','fg-sale-quantity');input.type='number';input.min='1';input.max=String(demo.produce);input.step='1';input.value=String(Math.min(demo.quantity,demo.produce));input.setAttribute('aria-label','教学出售数量');
    function set(value){demo.quantity=Math.max(1,Math.min(Number.isInteger(value)?value:1,demo.produce));input.value=String(demo.quantity);total.textContent='获得金币：'+demo.quantity;}
    row.append(button('−','fg-quantity-step',()=>set(Number(input.value)-1)),input,button('+','fg-quantity-step',()=>set(Number(input.value)+1)),button('最大','fg-orange',()=>set(demo.produce)));
    const total=node('p','fg-demo-total','获得金币：'+input.value);input.addEventListener('change',()=>set(Number(input.value)));panel.append(row,total,highlight(button('出售','fg-orange',()=>advance('sell'))));world.append(panel);
  }
  function renderDelivery(world){
    const map=node('section','fg-delivery-map');const tabs=node('nav','fg-delivery-tabs');for(const name of ['妞妞小庄','城郊','巴拉布城西','巴拉布城东'])tabs.append(node('span','fg-cloud-tab',name));map.append(tabs,node('div','fg-delivery-picture'));
    const choice=highlight(button('','fg-demo-merchant',()=>advance('merchant')));choice.setAttribute('aria-label','向小妞出售棉花');choice.append(node('span','fg-niu-picture'),node('strong','','小妞'));map.append(choice);world.append(map);
  }
  function renderOrder(world){
    const panel=node('section','fg-delivery-order');panel.append(node('p','fg-demo-favor','好感度 1'),node('div','fg-demo-order-cotton'),node('p','fg-demo-order-name','棉花×50'),node('p','fg-demo-order-price','小妞希望以 2 盒币/个的价格进行收购。'),node('p','fg-demo-order-count','1 × 50'),node('p','fg-demo-order-total','出售总数：50　获得金币：100'));
    const sale=highlight(button('出售','fg-orange fg-demo-order-sell',()=>advance('sell')));panel.append(sale);world.append(panel);
  }
  function init(options={}){const value=options.profile||currentProfile();if(!value?.account)return false;const next=String(value.account);if(next!==account){close();owner='';account=next;readProgress();}profile=value;scene=String(value.scene||scene);return true;}
  function open(id){if(!init()||!allowed())return false;root.BoxGame?.stop?.();root.BoxFarmDelivery?.close?.();root.BoxFarm?.close?.();if(!layer){focusBefore=document.activeElement;layer=node('section','fg-layer');layer.id='farmGuideLayer';layer.setAttribute('role','dialog');layer.setAttribute('aria-modal','true');layer.setAttribute('aria-label','农场攻略');layer.addEventListener('pointerdown',stop);layer.addEventListener('click',stop);($('#mapContainer')||document.body).append(layer);}if(!id||!begin(id))returnToMenu();return true;}
  function setOwner(value){const next=value?String(value):'';if(next!==owner){owner=next;close();}}
  function sceneChanged(id){scene=String(id||'');if(scene!=='farm')close();}
  function handleHotspot(id){if(!['farmGuide','farmScarecrow','scarecrow'].includes(id))return false;open();return true;}
  root.addEventListener('box:scenechanged',event=>sceneChanged(event.detail?.id));
  root.addEventListener('box:profile',event=>{const value=event.detail?.profile||event.detail;if(value?.account&&String(value.account)!==account){owner='';init({profile:value});}});
  root.addEventListener('pagehide',close);
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&layer){event.stopPropagation();if(course)returnToMenu();else close();}});
  root.BoxFarmGuide={init,open,close,setOwner,sceneChanged,handleHotspot,get visible(){return !!layer;},get lesson(){return course?{id:course.id,step:index+1}:null;}};
})(window);
