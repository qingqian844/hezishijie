/* PlayHezi: the five interactive lessons use simulated scenes and example
   purchases. Only the server can credit the one-time completion awards. */
(function(root){
 'use strict';
 const BASE='/legacy/',ART=BASE+'UI/handbook/';
 const ICONS={map:'UI/bb_button/map.png',news:'UI/gui/news.svg',shop:'UI/gui/store.svg',inventory:'UI/bb_button/backpack.png',help:'UI/gui/scroll.png',farm:'map/spirit/seedBaby.png',room:'UI/bb_button/home.png',appearance:'UI/gui/gift.png',spirits:'UI/bb_button/spirit.png',garage:'UI/garage/native-reference/apple-car-v1.png',yinwei:'UI/bb_button/yinwei.png'};
 const card=(id,title,description)=>Object.freeze({id,title,description,icon:BASE+ICONS[id]});
 const CATEGORIES=Object.freeze([
  {id:'newcomer',name:'新蛋上路',icon:BASE+'UI/handbook/entry-1_up.png',cards:[card('map','换场景','打开地图，选择想去的地方。到中央车站搭乘交通工具，还能欣赏沿途的旅行！'),card('news','看盒报','看看盒报，了解盒子世界的故事与消息。'),card('shop','买东西','到盒子商城看看喜欢的物品。购买前请确认价格和自己的盒币。'),card('inventory','戴帽子','打开背包，轻点已有盒帽即可戴上，再点一次可卸下。'),card('help','求帮助','看看操作提示，了解走动、聊天、换场景和使用背包的方法。')]},
  {id:'planting',name:'快乐种植',icon:BASE+ICONS.farm,cards:[card('farm','我的农场','回到自己的农场，选择种子播种，照料作物，成熟后收获。种子培育和蝴蝶也在农场里。')]},
  {id:'dressing',name:'个性装扮',icon:BASE+ICONS.appearance,cards:[card('room','格子屋','回到小家，装扮你的格子屋。'),card('inventory','我的背包','查看已经拥有的盒帽、交通工具和道具。'),card('appearance','个性装扮','打开装扮面板，选择并保存喜欢的外观。'),card('shop','盒子商城','挑选商品，使用账户中的盒币购买。')]},
  {id:'spirits',name:'战斗精灵',icon:BASE+ICONS.spirits,cards:[card('spirits','精灵攻略','先看看精灵攻略，再到精灵小屋孵化精灵、培养成长和参加战斗。')]},
  {id:'racing',name:'跑跑赛车',icon:BASE+ICONS.garage,cards:[card('garage','小车攻略','到车库了解小车训练和比赛，收取设备产出，完成小车任务。')]},
  {id:'yinwei',name:'战斗隐卫',icon:BASE+ICONS.yinwei,cards:[card('yinwei','隐卫道场','进入隐卫道场进行战斗练习。')]}
 ].map(row=>Object.freeze({...row,cards:Object.freeze(row.cards)})));
 const ACTIONS=new Set(CATEGORIES.flatMap(row=>row.cards.map(item=>item.id)));
 const nativeStates=name=>Object.freeze({up:ART+name+'-1_up.png',over:ART+name+'-2_over.png',down:ART+name+'-3_down.png',hitTest:ART+name+'-4_hittest.png'});
 const LESSONS=Object.freeze({map:{title:'换场景',intro:'快速到达想去的地方，用地图准没错！来试试吧！',target:'点这里打开地图',icon:ICONS.map},news:{title:'看盒报',intro:'盒子世界最新活动资讯都在盒报上，快打开来看看吧！',target:'点击这里打开盒报',icon:ICONS.news},shop:{title:'买东西',intro:'盒子商城里有很多漂亮的帽子和有趣的道具，走，逛逛去！',target:'点击这里打开盒子商城',icon:ICONS.shop},inventory:{title:'戴帽子',intro:'背包里装着你发现的各种装备和道具，快打开你的背包看看吧。',target:'点击这里打开背包',icon:ICONS.inventory},help:{title:'求帮助',intro:'小盒子在玩盒子世界的过程中，一定会遇到很多问题，那就让我们一起来学习进入帮助中心吧！',target:'点击进入玩转盒子世界',icon:'UI/handbook/entry-1_up.png'}});
 const FAQ=Object.freeze([{id:'map',title:'怎样换场景？',keywords:'地图 场景 走动 出口',answer:'点击左下方地图，再选择目的地。点击场景出口时，盒子会先走到门口，再进入下一场景。'},{id:'hat',title:'怎样戴上盒帽？',keywords:'帽子 背包 盒帽 装扮',answer:'打开背包，点击已经拥有的盒帽即可戴上。再点同一顶就能卸下。'},{id:'chat',title:'怎样和大家聊天？',keywords:'聊天 发送 消息',answer:'在底部输入文字并发送。同站台、同场景的在线盒子能看到消息；断开连接时需要等重连后再发送。'},{id:'farm',title:'怎样种植作物？',keywords:'农场 种植 种子 浇水 阳光',answer:'在自己的农场选择种子播种；根据作物提示浇水、补充阳光。成熟后点击收获。'}]);
 const assets=Object.freeze({board:ART+'board-v2.png',farmPromo:ART+'farm-promo-v1.png',lessonGuide:ART+'lesson-guide-v1.png',lessonBag:ART+'lesson-bag-v1.png',lessonHat:ART+'lesson-hat-v1.png',lessonAvatar:ART+'lesson-avatar-native.svg',entry:nativeStates('entry'),noticeEntry:nativeStates('entry-notice'),icons:Object.freeze(Object.values(ICONS).map(p=>BASE+p))});
 let settings={},profile={},layer=null,panel=null,category='newcomer',selected='',help=false,busy=false,errorText='',revision=0,focusBefore=null,initialized=false,lesson=null;
 const practiced=new Set();
 const $=s=>document.querySelector(s),make=(tag,cls,text)=>{const node=document.createElement(tag);node.className=cls;if(text!==undefined)node.textContent=String(text);return node;};
 const current=()=>CATEGORIES.find(row=>row.id===category)||CATEGORIES[0];
 function picture(src,cls,alt=''){const node=make('img',cls);node.src=src;node.alt=alt;node.draggable=false;return node;}
 function button(cls,label,fn,disabled=false){const node=make('button',cls,label);node.type='button';node.disabled=disabled;node.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(!node.disabled)fn();});return node;}
 function focusables(){return [...panel.querySelectorAll('button:not(:disabled),[tabindex="0"]')].filter(node=>!node.hidden);}
 function close(){revision++;coaching='';busy=false;lesson=null;layer?.remove();layer=null;panel=null;selected='';help=false;errorText='';if(focusBefore?.isConnected)focusBefore.focus();focusBefore=null;}
 function open(id='newcomer'){
  if(!initialized)init();coaching='';category=CATEGORIES.some(row=>row.id===id)?id:'newcomer';selected='';help=false;busy=false;errorText='';lesson=null;revision++;
  if(!layer){focusBefore=document.activeElement;settings.stopMovement?.();layer=make('div','handbook-layer');layer.id='handbookLayer';panel=make('section','handbook-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','玩转盒子世界');panel.tabIndex=-1;layer.append(panel);($('#mapContainer')||document.body).append(layer);
   layer.onpointerdown=layer.onmousedown=layer.onclick=event=>event.stopPropagation();
   layer.onkeydown=event=>{event.stopPropagation();if(event.key==='Escape'){event.preventDefault();if(lesson)exitLesson();else if(selected||help){selected='';help=false;render();panel.focus();}else close();}else if(event.key==='Tab'){const list=focusables();if(!list.length){event.preventDefault();panel.focus();}else if(event.shiftKey&&(document.activeElement===list[0]||document.activeElement===panel)){event.preventDefault();list.at(-1).focus();}else if(!event.shiftKey&&(document.activeElement===list.at(-1)||document.activeElement===panel)){event.preventDefault();list[0].focus();}}};
  }
  render();panel.focus();return api;
 }
 function choose(id){if(busy||!CATEGORIES.some(row=>row.id===id))return false;category=id;selected='';help=false;lesson=null;errorText='';render();return true;}
 function select(id){if(busy||category!=='newcomer'||!current().cards.some(row=>row.id===id))return false;selected=id;help=false;lesson=null;errorText='';render();panel?.querySelector('.handbook-play')?.focus();return true;}
 function showHelp(){if(busy)return false;if(!layer)open();selected='';help=true;lesson=null;busy=false;errorText='';render();panel.querySelector('.handbook-help-back')?.focus();if(root.BoxScenes?.current==='townHall'&&online())readHelp(++revision,profile.account,profile.server);return true;}
 async function readHelp(token,account,server){
  const live=()=>token===revision&&help&&layer&&root.BoxScenes?.current==='townHall'&&profile.account===account&&profile.server===server;
  try{
   const r=await root.BoxAPI.request('/api/reader/read',{method:'POST',body:{publication:'help',id:'basics'},adoptProfile:false});
   if(live()&&r.advanced&&r.account===account&&r.server===server&&r.profile?.account===account&&r.profile.server===server)root.BoxAPI.adopt(r.profile);
  }catch{if(live()){errorText='阅读进度未确认，连接议事厅后重新打开帮助即可。';render();}}
 }
 function startLesson(id){if(busy||!Object.hasOwn(LESSONS,id))return false;if(!layer)open();coaching='';category='newcomer';selected=id;help=false;errorText='';lesson={id,step:'intro',coins:100,waterballs:0,equipped:false,query:'',answer:''};render();panel.focus();return true;}
 function exitLesson(){if(!lesson||busy)return false;if(stamped(lesson.id))return exitToDirectory();selected=lesson.id;lesson=null;errorText='';render();panel?.querySelector('.handbook-start-lesson')?.focus();return true;}
 const stamped=id=>id==='map'?profile.handbookMapCompleted===true:Array.isArray(profile.handbookPracticed)&&profile.handbookPracticed.includes(id);
 const awards={
   map:['qingteng','竹蜻蜓','canvas/alchemy/assets/items/qingteng.png'],
   news:['bianbiandou','百变豆','canvas/alchemy/assets/items/bianbiandou.png'],
   shop:['spotlight','聚光灯','UI/item/spotlight.svg'],
   inventory:['bubblegum','泡泡糖','UI/item/bubblegum.svg'],
   help:['feather','流星羽毛','canvas/alchemy/assets/items/feather.png']
 };
 const online=()=>profile.account&&typeof root.BoxAPI?.request==='function'&&typeof root.BoxAPI?.adopt==='function';
 function completeLesson(){
   const l=lesson;l.step='complete';
   if(l.ticket&&!l.replay)return practiceRequest(l,true);
   if(!l.replay)practiced.add(l.id);
   render();panel.focus();return true;
 }
 async function practiceRequest(l,finish){
   if(busy||l!==lesson||l.step!==(finish?'complete':'intro'))return false;
   const token=revision,account=profile.account,server=profile.server;
   const current=()=>token===revision&&l===lesson&&profile.account===account&&profile.server===server;
   busy=true;errorText='';render();
   try{
     const body={lesson:l.id,action:finish?'finish':'start'};
     if(finish){
       body.ticket=l.ticket;
       body.target={news:'3',shop:'waterball',inventory:'rookie',help:l.answer}[l.id];
     }
     const r=await root.BoxAPI.request('/api/handbook/practice',{method:'POST',body,adoptProfile:false});
     if(!current())return false;
     if(r?.lesson!==l.id)throw Error('没有收到这次引导的确认，请重试。');
     if(!finish&&!r.completed&&typeof r.ticket==='string'&&r.ticket){
       l.ticket=r.ticket;l.step='scene';return true;
     }
     if(!r.completed||r.profile?.account!==account||r.profile.server!==server||
        !Array.isArray(r.profile.handbookPracticed)||!r.profile.handbookPracticed.includes(l.id))
       throw Error('未能确认这枚完成章。');
     const adopted=root.BoxAPI.adopt(r.profile);
     if(!current())return false;
     if(adopted)onProfile(adopted);
     if(!current()||!stamped(l.id))throw Error('资料已更新，请再试一次。');
     if(!finish){l.replay=true;l.step='scene';return true;}
     if(r.prize&&!r.replayed){
       const {coins,item,quantity}=r.prize;
       if(item!==awards[l.id][0]||!Number.isSafeInteger(coins)||coins<=0||quantity!==10)
         throw Error('请打开背包确认领取结果。');
       l.awarded={coins,quantity};
     }
     l.replay=!l.awarded;
     return true;
   }catch(error){
     if(current()){
       errorText=error.message||'网络中断，请重试。';
       if(['LESSON_EXPIRED','LESSON_SESSION'].includes(error.code)){
         l.step='intro';delete l.ticket;l.coins=100;l.waterballs=0;l.equipped=false;l.answer='';l.query='';
       }
     }
     return false;
   }finally{if(current()){busy=false;render();panel.focus();}}
 }
 function lessonAction(action,value){
   if(!lesson||busy)return false;const l=lesson;
   if(l.id==='map')return mapLessonAction(l,action,value);
   if(action==='next'&&l.step==='intro'){
     if(online())return practiceRequest(l,false);
     l.step='scene';
   }else if(action==='target'&&l.step==='scene')l.step={news:'newspaper',shop:'shop',inventory:'bag',help:'directory'}[l.id];
   else if(action==='visit'&&l.id==='news'&&l.step==='newspaper')return completeLesson();
   else if(action==='select-waterball'&&l.id==='shop'&&l.step==='shop')l.step='confirm';
   else if(action==='cancel-buy'&&l.id==='shop'&&l.step==='confirm')l.step='shop';
   else if(action==='buy'&&l.id==='shop'&&l.step==='confirm'){l.coins=80;l.waterballs=1;l.step='bought';}
   else if(action==='received'&&l.id==='shop'&&l.step==='bought')return completeLesson();
   else if(action==='wear'&&l.id==='inventory'&&l.step==='bag'){l.equipped=true;l.step='worn';}
   else if(action==='close-bag'&&l.id==='inventory'&&l.step==='worn')return completeLesson();
   else if(action==='open-help'&&l.id==='help'&&l.step==='directory')l.step='help';
   else if(action==='search'&&l.id==='help'&&l.step==='help'){l.query=String(value||'').trim().slice(0,40);l.answer='';}
   else if(action==='topic'&&l.id==='help'&&l.step==='help'&&FAQ.some(row=>row.id===value))l.answer=value;
   else if(action==='understood'&&l.id==='help'&&l.step==='help'&&l.answer)return completeLesson();
   else if(action==='next'&&l.step==='complete'&&l.awarded)l.step='reward';
   else if(action==='next'&&l.step==='reward')return exitToDirectory();
   else return false;
   render();panel.focus();return true;
 }
 function appendDemoAvatar(container,equipped=false){const avatar=make('div','handbook-demo-avatar');avatar.append(picture(assets.lessonAvatar,'handbook-demo-box'));if(equipped)avatar.append(picture(assets.lessonHat,'handbook-demo-worn'));container.append(avatar);}
 // A separate training overlay keeps the live user's actual home / map intact.
 let coaching='';
 function promptMap(){
   if(!profile.account||profile.handbookMapCompleted||layer)return false;
   open();coaching='entry';render();panel.querySelector('.hb-intro-open')?.focus();return true;
 }
 function renderPrompt(){
   const entry=coaching==='entry';
   const mask=make('div','hb-coach'+(entry?' hb-coach-entry':''));
   const tap=button('hb-intro-open','',()=>{
     if(entry){coaching='directory';render();panel.querySelector('.hb-intro-open')?.focus();}
     else startLesson('map');
   });
   tap.setAttribute('aria-label',entry?'打开玩转盒子世界手册':'开始换场景引导');
   if(!entry)tap.append(make('span','handbook-card-title','换场景'));
   tap.append(picture(entry?assets.noticeEntry.up:BASE+ICONS.map,'hb-coach-icon'));
   mask.append(tap,make('p','handbook-lesson-hint',entry?'点这里打开玩转盒子世界手册':'先换个场景玩玩'),
     button('handbook-lesson-exit','稍后再学',close));
   panel.append(mask);
 }
 async function mapRequest(l,finish){
   if(busy||lesson!==l)return false;
   const token=revision,account=profile.account,server=profile.server;
   const current=()=>lesson===l&&token===revision&&profile.account===account&&server===profile.server;
   busy=true;errorText='';render();
   try{
     const body=finish?{action:'finish',ticket:l.ticket,target:'3'}:{action:'start'};
     if(typeof root.BoxAPI?.request!=='function')throw Error('连接游戏后再开始引导。');
     const result=await root.BoxAPI.request('/api/handbook/map',{method:'POST',body,adoptProfile:false});
     if(!current())return false;
     if(result.profile){
       if(result.profile.account!==account||result.profile.server!==server)throw Error('账号状态已更新，请重试。');
       const saved=root.BoxAPI.adopt(result.profile);
       if(saved)onProfile(saved);
     }
     if(!current())return false;
     if(!finish&&!result.completed&&result.ticket){l.ticket=result.ticket;l.step='world';}
     else if(result.completed&&result.profile?.handbookMapCompleted){
       if(!stamped('map'))throw Error('请重新确认完成进度。');
       l.awarded=result.prize||null;
       l.step=finish?'arrived':'world';l.replay=!finish;
     }else throw Error('请重新连接后再试。');
     return true;
   }catch(e){
     if(current()){
       errorText=e.message||'连接中断，请再试一次。';
       if(['LESSON_EXPIRED','LESSON_SESSION'].includes(e.code))l.step='scene';
     }
     return false;
   }finally{if(current()){busy=false;render();panel.focus();}}
 }
 function mapLessonAction(l,action,value){
   if(action==='next'&&l.step==='intro')l.step='scene';
   else if(action==='target'&&l.step==='scene'){
     if(profile.handbookMapCompleted){l.replay=true;l.step='world';}
     else return mapRequest(l,false);
   }else if(action==='travel'&&value==='3'&&l.step==='world'){
     if(!l.replay)return mapRequest(l,true);
     l.step='arrived';
   }else if(action==='next'&&l.step==='arrived'){
     if(!l.awarded)return exitToDirectory();
     l.step='reward';
   }else if(action==='next'&&l.step==='reward')l.step='gift';
   else if(action==='next'&&l.step==='gift')return exitToDirectory();
   else return false;
   render();panel.focus();return true;
 }
 function exitToDirectory(){
   lesson=null;selected='';errorText='';render();panel.querySelector('.handbook-card')?.focus();return true;
 }
 function renderMapLesson(l){
   const def=LESSONS.map;
   const next=label=>button('handbook-lesson-next',label,()=>lessonAction('next'));
   panel.className='handbook-panel handbook-teaching hb-training';
   const done=['gift','reward'].includes(l.step);
   if(done){
     // Reuse the live directory behind both award cards, including the completion stamp.
     renderDirectory(true);panel.append(make('div','hb-map-cover'));
   }else{
     const west=l.step==='arrived';
     panel.append(picture(west?'/map/3.jpg':'/map/1.jpg','handbook-lesson-scene'),picture(assets.lessonAvatar,'hb-pupil'+(west?' hb-west':'')),
       make('div','handbook-lesson-shade'),button('handbook-lesson-exit','退出引导',exitLesson,busy),
       make('div','handbook-lesson-mode',busy?'正在确认…':l.replay||profile.handbookMapCompleted?'换场景 · 已完成':'换场景 · 首次完成可获奖励'));
   }
   if(l.step==='intro'||l.step==='gift'){
     const gift=l.step==='gift',intro=make('section','handbook-lesson-intro'+(gift?' hb-gift':''));
     intro.append(picture(assets.lessonGuide,'handbook-lesson-guide'),make('p','handbook-lesson-copy',gift?
       '恭喜你，学会使用手册了。作为鼓励，送你一顶新手专属盒帽！':def.intro),next(gift?'收下盒帽':'下一步'));
     if(gift)intro.append(picture(ART+'rookie.svg','hb-rookie','新手专属盒帽'));
     panel.append(intro);
   }else if(l.step==='scene'){
     const target=button('handbook-lesson-target lesson-target-map','',()=>lessonAction('target'),busy);
     target.setAttribute('aria-label','打开地图');target.append(picture(BASE+ICONS.map,'handbook-target-icon'));
     panel.append(target,make('p','handbook-lesson-hint hb-map-tip',def.target));
   }else if(l.step==='world'){
     const route=button('hb-town','',()=>lessonAction('travel','3'),busy);
     route.setAttribute('aria-label','巴拉布城西');
     panel.append(picture(BASE+'UI/map.png','hb-world'),make('div','handbook-lesson-shade'),route,
       make('p','handbook-lesson-hint hb-town-tip','先去巴拉布城西逛逛吧'));
   }else if(l.step==='arrived'){
     const card=make('div','hb-arrived');
     card.append(make('strong','','成功到达巴拉布城西！'),next(l.awarded?'查看奖励':'返回手册'));panel.append(card);
   }else if(l.step==='reward'){
     renderReward(l,next('继续'));
   }
 }
 function renderReward(l,next){
   const card=make('section','hb-reward');card.setAttribute('aria-live','polite');
   card.append(make('strong','','做得很好！'),make('div','hb-reward-label','奖励：'));
   const prizes=make('div','hb-prizes'),[,name,src]=awards[l.id];
   for(const [path,label,amount] of [['canvas/tetris/coin.svg','盒币',l.awarded.coins],[src,name,l.awarded.quantity]]){
     const prize=make('div','hb-prize');
     prize.append(picture(BASE+path,'hb-prize-icon'),make('strong','','+'+amount),make('span','',label));prizes.append(prize);
   }
   card.append(prizes,next);panel.append(card);
 }
 function renderLesson(){
   if(lesson.id==='map')return renderMapLesson(lesson);
   const l=lesson,definition=LESSONS[l.id];
   const next=label=>button('handbook-lesson-next',label,()=>lessonAction('next'),busy);
   panel.className='handbook-panel handbook-teaching hb-training';
   if(l.step==='reward'||l.step==='directory'){
     renderDirectory(true);panel.append(make('div','hb-map-cover'));
     if(l.step==='reward')renderReward(l,next('返回手册'));
     else panel.append(button('hb-help-target handbook-focus-ring','帮助中心',()=>lessonAction('open-help')),
       make('p','handbook-lesson-hint hb-help-tip','点击这里进入帮助中心'),button('handbook-lesson-exit','退出引导',exitLesson));
     return;
   }
   const west=l.id==='news'&&l.step==='complete';
   const mode=busy?'正在确认…':l.replay?'已完成 · 重温引导不重复发奖':
     online()?'首次完成有奖励 · 示例操作不会扣除盒币或改变装扮':'独立练习 · 不改变你的盒币、背包和任务进度';
   panel.append(picture(west?'/map/3.jpg':'/map/1.jpg','handbook-lesson-scene'),picture(assets.lessonAvatar,'hb-pupil'+(west?' hb-west':'')),
     make('div','handbook-lesson-shade'),button('handbook-lesson-exit','退出引导',exitLesson,busy),make('div','handbook-lesson-mode',mode));
   if(l.step==='intro'){
     const intro=make('section','handbook-lesson-intro');
     intro.append(picture(assets.lessonGuide,'handbook-lesson-guide'),make('p','handbook-lesson-copy',definition.intro),next('下一步'));
     panel.append(intro);return;
   }
   if(l.step==='scene'){
     const target=button('handbook-lesson-target lesson-target-'+l.id,'',()=>lessonAction('target'));
     target.setAttribute('aria-label',definition.title+'引导入口');target.append(picture(BASE+definition.icon,'handbook-target-icon'));
     panel.append(target,make('p','handbook-lesson-hint hb-tip-'+l.id,definition.target));return;
   }
   if(l.step==='complete'){
     const finish=make('section','handbook-lesson-complete');finish.setAttribute('aria-live','polite');
     const hint=busy?'正在确认首次奖励…':errorText?'暂时无法确认，请重试。':l.awarded?'完成章已盖好，奖励已放入背包！':
       l.replay?'已经领过本课奖励，欢迎再来练习。':'你已经学会操作啦！这次是独立练习，没有真实交易或奖励。';
     finish.append(make('h2','','完成“'+definition.title+'”引导！'),make('p','',hint));
     if(errorText&&!busy)finish.append(button('handbook-lesson-return','重新确认',()=>practiceRequest(l,true)));
     if(l.awarded)finish.append(button('handbook-lesson-return','查看奖励',()=>lessonAction('next')));
     else finish.append(button('handbook-lesson-return','返回手册',()=>stamped(l.id)?exitToDirectory():exitLesson(),busy),
       button('handbook-lesson-real',l.id==='help'?'查看操作帮助':'打开真实功能',()=>handleAction(l.id),busy));
     panel.append(finish);return;
   }
   if(l.id==='news')renderNewsLesson();else if(l.id==='shop')renderShopLesson();else if(l.id==='inventory')renderBagLesson();else renderHelpLesson();
 }
 function renderNewsLesson(){
  const news=make('section','handbook-demo-news');news.append(make('h2','','盒报'),make('h3','','巴拉布城西'),make('p','','巴拉布城西有很多活动，快去看看吧！'),picture('/map/3.jpg','handbook-demo-news-scene'),make('p','handbook-demo-notice','教学示例：点“马上去”练习活动入口，完成后可打开真实盒报。'));
  const target=button('handbook-demo-go handbook-focus-ring','马上去',()=>lessonAction('visit'));target.disabled=lesson.step==='complete';news.append(target);panel.append(news);if(lesson.step!=='complete')panel.append(make('p','handbook-lesson-hint','点击这里快速参与最新活动'));
 }
 function renderShopLesson(){
  const shop=make('section','handbook-demo-shop');shop.append(picture(BASE+'canvas/mall/mall.jpg','handbook-demo-shop-bg'));const portrait=make('div','handbook-demo-shop-profile');appendDemoAvatar(portrait);portrait.append(make('span','handbook-demo-me','示例“我”'));shop.append(portrait,make('output','handbook-demo-coins',lesson.coins),make('span','handbook-demo-currency-label','示例盒币'));
  const wear='canvas/mall/assets/wear/';
  // The recorded tutorial only enables the waterball. Prices here are
  // examples from that demonstration, not a second live mall catalog.
  const products=[
    ['双子座','◆ 199',0],['可爱小红帽','◆ 99',1],['外婆帽','513 盒币','UI/handbook/showcase-grandma-v1.png'],
    ['刘备套装','◆ 1199','UI/handbook/showcase-suit-v1.png'],['金牛座','◆ 199',2],['水球','20 盒币','UI/item/waterball.png'],
    ['长鼻子大象','◆ 199',3],['F6直升机','10000 盒币',wear+'f6.png'],['空中一号','◆ 299',wear+'transport/40028-v1.png']
  ];
  const goods=make('div','handbook-demo-goods');
  products.forEach(([name,price,src],i)=>{
    const item=make('div','handbook-demo-product');
    const icon=typeof src==='number'?make('span','handbook-demo-product-icon hb-atlas hb-atlas-'+src):
      picture(BASE+src,'handbook-demo-product-icon');
    const waterball=i===5;
    const buy=button('handbook-demo-buy'+(waterball?' handbook-focus-ring':''),'购买',()=>lessonAction('select-waterball'),!waterball||lesson.step!=='shop');
    buy.setAttribute('aria-label',waterball?'购买水球':name+'（展示）');
    if(waterball)item.className+=' hb-waterball';
    item.append(icon,make('strong','',name),make('span',price.startsWith('◆')?'hb-gem-price':'',price),buy);goods.append(item);
  });
  shop.append(goods);panel.append(shop);
  if(lesson.step==='confirm'){
    const modal=make('section','handbook-demo-confirm');modal.setAttribute('aria-label','示例购买确认');
    modal.append(make('h2','','确定要购买该物品吗？'),picture(BASE+'UI/item/waterball.png','handbook-demo-confirm-icon'),
      make('p','','水球'),make('p','','数量：1'),make('p','','价格：20 盒币'),
      button('handbook-demo-buy-confirm handbook-focus-ring','购买',()=>lessonAction('buy')),
      button('handbook-demo-cancel','取消',()=>lessonAction('cancel-buy')),make('p','handbook-demo-notice','只使用本课示例余额'));
    panel.append(modal);
  }else if(lesson.step==='bought'){
    const receipt=make('section','hb-purchase-success');
    receipt.append(picture(BASE+'canvas/mall/assets/UI/episode2/purchase-success-v2.png','hb-receipt-bg','购买成功！'),
      make('p','','“水球”已经放入示例背包'),button('hb-receipt-ok handbook-focus-ring','知道了',()=>lessonAction('received')));
    panel.append(receipt);
  }else panel.append(make('p','handbook-lesson-hint hb-shop-select','选择水球，再点击“购买”'));
 }
 function renderBagLesson(){
  const bag=make('section','handbook-demo-bag');bag.append(picture(assets.lessonBag,'handbook-demo-bag-bg'));const preview=make('div','handbook-demo-bag-preview');appendDemoAvatar(preview,lesson.equipped);bag.append(preview,make('p','handbook-demo-bag-money','示例盒币：100　盒晶：0'));
  const slots=make('div','handbook-demo-bag-slots');for(let i=0;i<12;i++){if(i===0){const hat=button('handbook-demo-hat handbook-focus-ring','',()=>lessonAction('wear'),lesson.equipped);hat.setAttribute('aria-label','点击示例盒帽戴上');hat.append(picture(assets.lessonHat,'handbook-demo-hat-icon'));slots.append(hat);}else{const empty=make('span','handbook-demo-empty-slot');empty.setAttribute('aria-hidden','true');slots.append(empty);}}bag.append(slots,make('span','handbook-demo-bag-page','1/1'));panel.append(bag);
  if(lesson.step==='worn'){
    bag.append(button('hb-bag-close handbook-focus-ring','关闭示例背包',()=>lessonAction('close-bag')));
    panel.append(make('p','handbook-lesson-hint hb-bag-tip','已经戴上了，关闭背包界面'));
  }else panel.append(make('p','handbook-lesson-hint','点击盒帽，戴上它'));
 }
 function renderHelpLesson(){
  const page=make('section','handbook-demo-help-site');page.append(make('h2','','盒子世界操作帮助'),make('p','handbook-demo-notice','本地帮助练习，可以查找操作说明。'));
  const search=make('form','handbook-demo-search'),input=make('input','handbook-demo-search-input');input.type='search';input.value=lesson.query;input.maxLength=40;input.setAttribute('aria-label','输入操作问题');input.placeholder='试试“地图”“帽子”或“聊天”';const run=button('handbook-demo-search-button','查找',()=>lessonAction('search',input.value));search.onsubmit=event=>{event.preventDefault();lessonAction('search',input.value);};search.append(input,run);page.append(search);
  const found=FAQ.filter(row=>!lesson.query||(row.title+row.keywords+row.answer).includes(lesson.query));const list=make('div','handbook-demo-help-topics');if(!found.length)list.append(make('p','','没有找到相关说明。可以试试“地图”“帽子”“聊天”或“农场”。'));for(const topic of found)list.append(button('handbook-demo-topic',topic.title,()=>lessonAction('topic',topic.id)));page.append(list);
  const answer=FAQ.find(row=>row.id===lesson.answer);if(answer){const detail=make('article','handbook-demo-help-answer');detail.append(make('h3','',answer.title),make('p','',answer.answer),button('handbook-demo-understood','我明白了',()=>lessonAction('understood')));page.append(detail);}panel.append(page);
 }
 async function handleAction(id){
  if(!ACTIONS.has(id)||busy)return false;
  if(id==='help')return showHelp();
  if(typeof settings.onAction!=='function'){errorText='这个入口暂时不可用，请稍后再试。';render();return false;}
  const row=current(),item=row.cards.find(c=>c.id===id)||CATEGORIES.flatMap(c=>c.cards).find(c=>c.id===id),token=revision,account=profile.account;
  busy=true;errorText='';render();
  try{const result=await settings.onAction(id,{category:row.id,card:item.title});if(token!==revision||account!==profile.account)return result!==false;if(result===false){errorText='这个入口暂时不可用，请稍后再试。';return false;}close();return true;}
  catch(error){if(token===revision&&account===profile.account)errorText=error?.message||'打开失败，请重试。';return false;}
  finally{if(token===revision&&account===profile.account){busy=false;render();}}
 }
 function render(){
  if(!panel)return;panel.replaceChildren();panel.className='handbook-panel';if(lesson){renderLesson();const status=make('div','handbook-status',errorText);status.setAttribute('role','status');panel.append(status);return;}
  if(coaching!=='entry')renderDirectory(!!coaching);
  if(coaching)renderPrompt();
 }
 const posters={
   planting:['farm','农场','种出各种奇特作物，享受种植的快乐，还为盒子世界的建设提供各种材料！'],
   dressing:['room','格子屋','装扮属于自己的温馨、个性小家，邀上几个朋友来坐坐、聊聊天吧！更有装扮大赛，喜欢装扮的你，来一决高下吧！'],
   spirits:['spirits','精灵小屋','陪伴你左右，和隐卫并肩作战，对抗盒子世界的邪恶势力！'],
   racing:['garage','跑跑车库','训练小车，参加盒子世界拉力赛，还可以挑战NPC哦！'],
   yinwei:['yinwei','隐卫道场','肩负守护盒子世界的重任，不断修炼，提升能力，勇闯使命之路！']
 };
 const posterPath=id=>ART+id+'-promo-v1.png';
 function renderPoster(){
   const [id,place,description]=posters[category],farm=id==='farm';
   const promo=make('section','handbook-farm-promo');promo.setAttribute('aria-label',current().name+'介绍');
   promo.append(picture(posterPath(id),'handbook-farm-promo-art'));
   promo.append(make('div','handbook-farm-place'+(farm?'':' hb-place'),'玩转地点：\n'+place));
   if(farm)promo.append(make('div','handbook-farm-art-title','盒子世界\n农场'));
   promo.append(make('p','handbook-farm-description',description));
   panel.append(promo,button('handbook-farm-go',busy?'正在打开…':'马上去',()=>handleAction(id),busy));
   if(category==='dressing'){
     const bar=make('div','hb-wardrobe-links');
     for(const item of current().cards.slice(1)){
       bar.append(button('hb-wardrobe-shortcut',item.title,()=>handleAction(item.id),busy));
     }
     panel.append(bar);
   }
 }
 function renderDirectory(background=false){
  panel.append(picture(assets.board,'handbook-board'),make('h1','handbook-heading','玩转 盒子世界'),button('handbook-close','关闭',close));
  const tabs=make('nav','handbook-categories');tabs.setAttribute('aria-label','手册分类');
  for(const [index,row] of CATEGORIES.entries()){const tab=button('handbook-category'+(category===row.id?' selected':''),'',()=>choose(row.id),busy);tab.dataset.category=row.id;tab.setAttribute('aria-current',category===row.id?'page':'false');tab.append(make('span','handbook-number',index+1),picture(row.icon,'handbook-category-icon'),make('span','handbook-category-label',row.name));tabs.append(tab);}panel.append(tabs);
  if(!background)panel.append(button('hb-help-center','帮助中心',showHelp,busy));
  const cards=current().cards;
  if(posters[category])renderPoster();
  else{
  const grid=make('div','handbook-grid');grid.setAttribute('aria-label',current().name);
  for(let index=0;index<12;index++){const row=cards[index];if(!row){const empty=make('div','handbook-empty');empty.setAttribute('aria-hidden','true');grid.append(empty);continue;}
   const entry=button('handbook-card'+(selected===row.id?' selected':''),'',()=>select(row.id),busy);entry.dataset.action=row.id;entry.setAttribute('aria-label',row.title);entry.append(make('span','handbook-card-title',row.title),picture(row.icon,'handbook-card-icon'));if(category==='newcomer'&&stamped(row.id))entry.append(make('span','handbook-practiced hb-completed','已完成'));else if(category==='newcomer'&&practiced.has(row.id))entry.append(make('span','handbook-practiced','已演练'));grid.append(entry);
  }panel.append(grid);
  }
  if(background){for(const control of panel.querySelectorAll('button'))control.disabled=true;return;}
  if(selected&&!posters[category]){const item=cards.find(row=>row.id===selected);if(item){const detail=make('section','handbook-detail');detail.setAttribute('aria-label',item.title+'说明');detail.append(make('h2','',item.title),make('p','',item.description));if(category==='newcomer'&&LESSONS[item.id])detail.append(button('handbook-start-lesson','开始引导',()=>startLesson(item.id),busy));detail.append(button('handbook-play',busy?'正在打开…':item.id==='help'?'查看帮助':'去玩',()=>handleAction(item.id),busy),button('handbook-back','返回目录',()=>{selected='';errorText='';render();},busy));panel.append(detail);}}
  if(help){const sheet=make('section','handbook-help');sheet.setAttribute('aria-label','操作帮助');sheet.append(make('h2','','盒子世界操作小帮手'));
    if(root.BoxGame?.openHelpDesk)sheet.append(button('handbook-letter handbook-ask','在线提问练习',()=>{
      if(help&&sheet.isConnected){close();root.BoxGame.openHelpDesk();}
    }));
    if(typeof settings.onFeedback==='function')sheet.append(button('handbook-letter','盒子信箱',()=>{
      if(help&&sheet.isConnected)settings.onFeedback();
    }));
   for(const [title,body] of [['到处走走','点击场景里的地面，盒子会走到那里；点击出口，走到门口后进入下一个场景。'],['看看地图','点击左下方的地图，选择想去的地方。'],['和大家聊天','在底部输入文字后发送，同一场景的在线盒子能看到消息。连接断开时请稍等重连。'],['换个盒帽','打开背包，点击已拥有的盒帽即可穿戴。购买前请先看清商品使用盒币还是盒晶。'],['丢失盒号或密码','请按登录页「找回密码」的提示联系当前服务器管理员核实身份，不要提供密码或验证码。']]){sheet.append(make('h3','',title),make('p','',body));}
   sheet.append(button('handbook-help-back','返回目录',()=>{help=false;render();}));panel.append(sheet);
  }
  const status=make('div','handbook-status',errorText);status.setAttribute('role',errorText?'alert':'status');status.setAttribute('aria-live','polite');panel.append(status);
 }
 function onProfile(next){if(!next?.account)return;if(profile.account&&next.account!==profile.account){close();practiced.clear();}
  else if(profile.server&&next.server&&profile.server!==next.server)close();
  profile=next;}
 function sceneChanged(){close();}
 function profileEvent(event){onProfile(event.detail);}
 function init(options={}){settings={...settings,...options};if(options.profile)onProfile(options.profile);if(!initialized){initialized=true;root.addEventListener('box:scenechanged',sceneChanged);root.addEventListener('box:profile',profileEvent);root.addEventListener('pagehide',close);}return api;}
 function destroy(){close();if(initialized){root.removeEventListener('box:scenechanged',sceneChanged);root.removeEventListener('box:profile',profileEvent);root.removeEventListener('pagehide',close);}initialized=false;settings={};profile={};practiced.clear();}
 const api={init,open,close,promptMap,choose,select,showHelp,handleAction,onProfile,sceneChanged,destroy,startLesson,lessonAction,exitLesson,assets,categories:CATEGORIES,get visible(){return !!layer;},get category(){return category;},get busy(){return busy;},get lesson(){return lesson?{...lesson}:null;}};
 root.BoxHandbookCore??=api; // A late script may arrive before its stylesheet or after a retry.
 root.BoxHandbook??=root.BoxHandbookCore;
})(window);
