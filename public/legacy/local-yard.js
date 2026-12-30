/* Yard collectibles in episodes 1–3. Drawing lives below the players; only the
 * matching hit areas receive pointer events. The server awards every pickup. */
(function(root){
  'use strict';
  const doc=root.document;
  const profile=()=>root.BoxAPI?.getProfile?.();
  const scene=()=>root.BoxScenes?.current||root.BoxGame?.currentScene;
  const host=()=>root.BoxSocial?.ownerForScene?.('home')||root.BoxSocial?.owner?.account||profile()?.account;
  const make=(tag,cls,text)=>{
    const node=doc.createElement(tag);
    node.className=cls;
    if(text!=null)node.textContent=String(text);
    return node;
  };
  const icons={leaf:['leaf','小家经验'],love:['heart','爱心'],happiness:['joy','快乐'],redFlowers:['petal','红花'],coins:['yuan','盒币']};
  const mineSpots=[[61,188],[820,417]],guestSpots=[[411,281],[656,193],[516,388]];
  let active=null,initialized=false,fx=null;
  const current=s=>!!s&&active===s&&scene()==='home'&&profile()?.account===s.actor&&s.owner===host()&&s.server===profile()?.server;
  function effects(){
    if(fx)return fx;
    const map=doc.getElementById('mapContainer');
    if(!map)return null;
    fx=make('div','yard-receipts');
    fx.setAttribute('role','status');
    fx.setAttribute('aria-live','polite');
    map.append(fx);
    return fx;
  }
  function transient(node,duration){
    const container=effects();
    if(!container)return;
    container.append(node);
    root.setTimeout(()=>node.remove(),duration);
  }
  function reward(items,duration=2850){
    for(const [key,n] of Object.entries(items||{})){
      if(!Object.hasOwn(icons,key)||!Number.isSafeInteger(n)||n<1)continue;
      const [icon,title]=icons[key],node=make('div','yard-reward');
      node.setAttribute('aria-label',title+' +'+n);
      node.append(make('i','yard-icon yr-'+icon),make('strong','','+'+n));
      transient(node,duration);
    }
  }
  // 只在本次从乐翻翻出发后提示。打扫仍由原院子结算，这里只读取真实任务进度。
  let completedWatch=null;
  async function showSweepProgress(s){
    const watch=root.BoxGame?.sweepBoard;
    if(!watch||completedWatch===watch||!current(s)||watch.account!==s.actor||watch.server!==s.server||s.owner===s.actor)return;
    try{
      const {record:v}=await root.BoxAPI.request('/api/box-record',{method:'GET',signal:s.controller.signal,adoptProfile:false});
      const n=v?.progress?.sweep;
      if(root.BoxGame?.sweepBoard!==watch||!current(s)||v?.account!==s.actor||v.scene!=='home'||v.server!==s.server||
         v.goals?.sweep!==100||!Number.isSafeInteger(n)||n<1||n>100||v.step!==(n===100?4:3))return;
      if(n===100)completedWatch=watch;
      const text='乐翻翻 · 打扫好友小家 '+n+' / 100'+(n===100?'　第三关通过！':'');
      transient(make('div','yard-sweep-score',text),4100);
    }catch{/* 失去回执时到 BOX 乐园查看，不补交打扫。 */}
  }
  // 已在好友家授粉。任务数只读乐翻翻的已入账进度，不从蜂蜜数量推算。
  async function showPollenProgress(s,p,button){
    const watch=root.BoxGame?.pollenBoard,revision=p.revision;
    const valid=()=>visible(s,p)&&p.revision===revision&&p.page==='result'&&
      root.BoxGame?.pollenBoard===watch&&s.owner!==s.actor&&watch.account===s.actor&&watch.server===s.server;
    if(!watch||!valid())return;
    try{
      const {record:v}=await root.BoxAPI.request('/api/box-record',{signal:p.controller.signal,adoptProfile:false});
      if(!valid())return;
      const n=v?.progress?.pollen;
      if(v?.account!==s.actor||v.scene!=='home'||v.server!==s.server||v.goals?.pollen!==200||
          !Number.isInteger(n)||n<1||n>200||v.step!==(n===200?6:5))return;
      status(p,'乐翻翻 · 授粉 '+n+' / 200'+(n===200?'　可以领奖了！':''));
      button('回乐翻翻',()=>{
        if(!valid())return;
        close();root.BoxGame?.backToRecord?.(watch,s.owner);
      });
    }catch{/* 不重发授粉，重新进乐翻翻仍可查进度。 */}
  }
  function afterWelcome(s,items){
    if(!current(s))return;
    if(root.BoxHomeWelcome?.visible||root.BoxHomeWelcome?.pending||
       doc.getElementById('game2')?.querySelector('iframe[src*="/summer-pets/paradise.html"]')){
      s.delay=root.setTimeout(()=>afterWelcome(s,items),200);return;
    }
    s.delay=0;
    reward(items);
  }
  // The first visit may grant yard experience after the welcome card.
  // Wait only for that visit, not unrelated future garden requests.
  async function afterEntry(){
    const s=active;
    if(!s)return;
    await s.entry;
    while(current(s)&&(s.delay||fx?.querySelector('.yard-reward')||
          root.BoxHomeWelcome?.visible||root.BoxHomeWelcome?.pending))
      await new Promise(resolve=>root.setTimeout(resolve,100));
  }
  function openEnvelope(s,items){
    const paper=make('div','yard-fortune');
    paper.setAttribute('aria-label',s.actor===s.owner?'压岁钱':'拾取 2 盒币压岁钱，分享给房主 1 盒币');
    for(let j=-2;j<=2;j++){
      const coin=make('i','yard-icon yr-yuan');
      coin.style.setProperty('--dx',j*42+'px');
      coin.style.setProperty('--dy',Math.abs(j)*15+'px');
      paper.append(coin);
    }
    if(s.actor!==s.owner)paper.append(make('span','','分享给房主 1 盒币'));
    paper.append(make('b',''));
    transient(paper,4200);
    reward(items,4200);
  }
  function spot(s,key,label,x,y,w,h,handle){
    const art=make('span','yard-pickup yr-'+key),control=make('button','yard-target yt-'+key);
    art.setAttribute('aria-hidden','true');
    for(const el of [art,control])Object.assign(el.style,{left:x-w/2+'px',top:y-h/2+'px',width:w+'px',height:h+'px'});
    control.type='button';control.title=label;control.setAttribute('aria-label',label);
    for(const type of ['pointerdown','pointerup','mousedown','mouseup','keydown','keyup','dblclick'])control.addEventListener(type,e=>e.stopPropagation());
    for(const type of ['pointerenter','focus'])control.addEventListener(type,()=>art.classList.add('lit'));
    for(const type of ['pointerleave','blur'])control.addEventListener(type,()=>art.classList.remove('lit'));
    control.addEventListener('click',event=>{
      event.stopPropagation();
      if(!current(s)||control.disabled||!control.isConnected)return;
      root.BoxGame?.stop?.();handle(control);
    });
    s.layer.append(art,control);
    return art;
  }
  const shareId='canvas/mall/assets/wear/custom/share/s.png',beeId='life/yard/bee.png';
  const flowerId=level=>'life/yard-flower/hua_'+level+'.png';
  function flowerLevel(g){
    const n=g?.level;
    return Number.isInteger(n)&&n>=0&&n<=5?n:0;
  }
  const blueFlower=g=>g?.blue===true&&flowerLevel(g)>0;
  // Local recolouring of hua_1…5. Pick only pink pixels (R > G and B > G).
  // Composite atop the supplied silhouette to retain its alpha and green leaves.
  function bluePetals(s,node){
    node.classList.add('yr-blue');
    if(!doc.createElementNS)return node;
    if(!s.ink){
      const svg=(name,attrs)=>{
        const n=doc.createElementNS('http://www.w3.org/2000/svg',name);
        for(const [key,value] of Object.entries(attrs))n.setAttribute(key,value);
        return n;
      };
      const ink=svg('svg',{height:0,width:0,'aria-hidden':true,focusable:false});
      ink.style.position='absolute';ink.style.pointerEvents='none';
      const filter=svg('filter',{id:'yardBluePetals','color-interpolation-filters':'sRGB'});
      filter.append(
        svg('feColorMatrix',{result:'warm',values:'1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  14 -14 0 0 0'}),
        svg('feColorMatrix',{in:'SourceGraphic',values:'.04 .83 .06 0 0  .43 .52 .05 0 0  1 0 0 0 0  0 -18 18 0 0'}),
        svg('feComposite',{in2:'warm',operator:'in'}),
        svg('feComposite',{in2:'SourceGraphic',operator:'atop'}));
      ink.append(filter);s.layer.parentNode.append(ink);s.ink=ink;
    }
    node.style.filter='url(#yardBluePetals)';
    return node;
  }
  function flowerPicture(s,level,cls='',blue=blueFlower(s.yard.garden)){
    const img=picture(flowerId(level),cls,level?(blue?'蓝色花儿（本机调色）':'果丁丁')+' LV '+level:'花苞');
    return blue&&level?bluePetals(s,img):img;
  }
  function gardenSpots(s,g){
    const self=g.self,own=s.owner===s.actor,level=flowerLevel(g);
    const yard=s.layer.parentNode;
    yard?.classList.add('yr-growing');
    // Retain the old static flower as a fallback if the API or yard module
    // is unavailable. Only start the sprouting animation on arrival / upgrade.
    const blue=blueFlower(g),name=blue?'蓝色花儿':'果丁丁';
    const flower=spot(s,'flower',level?name+' LV '+level:'小花的愿望',level?947:911,level?216:244,level?143:125,level?182:126,el=>open(s,'flower',el));
    if(s.lastLevel!==level&&level)flower.classList.add('yr-bloom');
    s.lastLevel=level;
    if(level){
      flower.append(make('i','yr-stem'));
      const bloom=make('i','yr-blossom');bloom.style.backgroundImage='url('+flowerId(level)+')';
      if(blue)bluePetals(s,bloom);
      flower.append(bloom,make('strong',blue?'yr-blue-tag':'','LV'+level+' · '+name));
      if(own&&self.fruit>0)flower.append(make('b','yr-fruit',self.fruit));
    }else{
      flower.append(make('i','yr-bud'),make('i','yr-thought'));
    }
    spot(s,'guide','小花攻略',874,314,43,45,el=>open(s,'guide',el));
    spot(s,'hive','蜂巢储物柜',779,99,84,114,el=>open(s,'hive',el));
    if(!own||!self.share){
      const label=own?'领取分享使者套装':g.exchanged?'查看礼物盒':'交换礼物盒';
      const gift=spot(s,'sharebox',label,489,334,68,63,el=>open(s,'share',el));
      if(g.exchanged)gift.classList.add('yr-done');
    }
  }
  function picture(src,cls,alt=''){
    const image=make('img',cls);
    image.src=src;image.alt=alt;image.draggable=false;return image;
  }
  function control(text,handler,cls='yr-cta'){
    const el=make('button',cls,text);el.type='button';
    el.addEventListener('click',e=>{e.stopPropagation();if(!el.disabled&&el.isConnected)handler(el);});
    return el;
  }
  function close(){
    const p=active?.popup;
    if(!p)return;
    active.popup=null;p.layer.remove();p.controller.abort();
    if(p.focus?.isConnected)p.focus.focus({preventScroll:true});
  }
  function visible(s,p){return !!p&&current(s)&&p===s.popup;}
  function open(s,page,focus,peer=null){
    if(!current(s)||!s.yard?.garden)return;
    root.BoxGame?.closePanels?.();close();root.BoxGame?.stop?.();
    if(!current(s))return;
    const layer=make('div','yr-overlay'),box=make('section','yr-window');
    const p=s.popup={layer,box,focus,peer,page,controller:new AbortController()};
    for(const type of ['pointerdown','pointerup','mousedown','mouseup','click','dblclick','keyup','wheel'])layer.addEventListener(type,e=>e.stopPropagation());
    layer.addEventListener('keydown',e=>{
      e.stopPropagation();
      if(e.key==='Escape'){e.preventDefault();close();}
      if(e.key==='Tab'){
        const choices=[...box.querySelectorAll('button')].filter(el=>!el.disabled);
        const first=choices[0],last=choices.at(-1);
        if(e.shiftKey&&doc.activeElement===first||!e.shiftKey&&doc.activeElement===last){
          e.preventDefault();(e.shiftKey?last:first)?.focus({preventScroll:true});
        }
      }
    });
    layer.addEventListener('click',e=>{if(e.target===layer)close();});
    box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.tabIndex=-1;
    layer.append(box);s.layer.parentNode.append(layer);
    pageView(s,p,page);
  }
  function openExchange(account,name){
    if(!root.BoxYard.canExchange||!account||account===active.actor)return;
    open(active,'share',null,{account,name});
  }
  function status(p,message){
    const msg=make('p','yr-status',message);
    msg.setAttribute('role','status');p.footer.replaceChildren(msg);
  }
  function submit(s,p,el,action,fields={}){
    if(!visible(s,p)||p.pending)return;
    p.pending=true;
    for(const button of p.box.querySelectorAll('button'))if(!button.classList.contains('yr-close'))button.disabled=true;
    el.disabled=false;
    schedule(s,el,action,fields,(data,error)=>{
      if(!visible(s,p))return;
      p.pending=false;
      if(error){pageView(s,p,p.page);status(p,error.message||'稍后再试吧');return;}
      if(!data){status(p,'小家资料有变化，请重新打开');return;}
      if(action==='appleWish'||action==='appleGift'){
        p.appleAsk='';p.appleFocus=null;pageView(s,p,'apple');
        status(p,data.replayed?'已经核对原记录，没有重复领取。':action==='appleWish'?'平安果和今天的爱心已收到。':'圣诞大礼包已送到小家。');
      }else if(action==='claimShare'||action==='claimBee'){
        p.prize=action;pageView(s,p,'claimed');
      }else{
        p.result={action,text:data.message};pageView(s,p,'result');
      }
    },p);
  }
  async function wear(s,p,el,id){
    if(!visible(s,p)||p.pending||!id)return;
    const page=p.page;
    p.pending=true;
    for(const button of p.box.querySelectorAll('button'))if(!button.classList.contains('yr-close'))button.disabled=true;
    try{
      const ok=await root.BoxGame?.equipHat?.(id);
      if(!visible(s,p))return;
      if(!ok||String(profile()?.outfit?.hat)!==id)throw Error('还没戴好，请再试一次');
      p.pending=false;
      pageView(s,p,page==='claimed'?(p.prize==='claimShare'?'share':'hive'):page);
      status(p,id===s.yard.garden.self.share?'分享使者已穿好！':'小蜜蜂帽已戴好！');
    }catch(error){
      if(visible(s,p)){p.pending=false;pageView(s,p,page);status(p,error.message);}
    }
  }
  function weedView(s,p,content,actions){
    const field=s.yard.weeds,own=s.actor===s.owner;
    const text=message=>content.append(make('p','',message));
    function rank(){
      p.pending=true;
      schedule(s,rankBtn,'weedRank',{},(result,error)=>{
        if(!visible(s,p))return;
        p.pending=false;
        if(error||!Array.isArray(result?.ranking)){status(p,error?.message||'排行板正在更新。');return;}
        p.ranking=result.ranking;pageView(s,p,'weedRank');
      },p);
    }
    const rankBtn=control('锄草排行板',rank,'yr-light');
    if(p.page==='weedRank'){
      text('今日好友榜 · 今天你已锄 '+field.count+' 丛草');
      const list=make('ol','yr-weeds-top');
      for(const row of p.ranking||[]){
        const item=make('li',row.mine?'yr-mine':'');
        item.append(make('strong','',row.name+(row.mine?'（我）':'')),make('b','',row.total+' 丛'));
        list.append(item);
      }
      if(list.children.length)content.append(list);
      else text('还没有人上榜，快去朋友家锄草吧！');
      text('只统计自己和当前好友，展示前五名。');
      actions.append(control('返回草地',()=>pageView(s,p,'weeds'),'yr-light'));
      return;
    }
    if(own){
      text('去好友家点草丛，留下小花，拔掉杂草。');
      text('忘忧草、快乐草、幸运草都能放进食材柜，去农舍做一份多宝锅锅吧！');
      actions.append(control('找朋友',()=>{close();root.BoxSocial?.open?.();}));
    }else{
      const grid=make('div','yr-grass-grid');
      text('留下小花，点掉杂草！今天已锄 '+field.count+' / '+field.limit+' 丛。');
      field.cells.forEach((kind,i)=>{
        const label=kind<0?'已拔':kind===3?'小花':'杂草';
        const tile=control('',el=>{
          if(!visible(s,p)||p.pending)return;
          if(kind===3){status(p,'这是朋友的小花，留着它吧！');return;}
          p.pending=true;
          schedule(s,el,'weed',{cell:i},(result,error)=>{
            if(!visible(s,p))return;
            p.pending=false;
            pageView(s,p,'weeds');
            status(p,error?.message||result?.message||'请重新查看草地。');
            p.box.querySelectorAll('.yr-tuft')[i]?.focus?.({preventScroll:true});
          },p);
        },'yr-tuft '+(kind<0?'empty':kind===3?'bloom':'grass'));
        tile.setAttribute('aria-label',(i+1)+' 号地 · '+label);
        tile.disabled=kind<0||field.count>=field.limit;
        tile.append(make('span','',kind===3?'✿':kind<0?'✓':''),make('i',''),make('b','',label));
        grid.append(tile);
      });
      content.append(grid);
      text(field.count>=field.limit?'今天辛苦啦，明天再来吧！':field.cells.some(n=>n>=0&&n<3)?
        '三种草都能在农舍加工多宝锅锅。':'草地收拾好啦，去农舍做多宝锅锅吧！');
    }
    actions.append(rankBtn);
  }
  const blessings={peace:'平平安安',friends:'友谊长久',family:'全家快乐',dream:'梦想成真'};
  const applePresents={appleWish:{love:1},appleGift:{leaf:20,happiness:2,redFlowers:1}};
  const appleDay=time=>Math.floor((time+28800000)/86400000);
  function appleReward(raw,action){
    const expected=applePresents[action];
    return !!raw&&Object.keys(raw).length===Object.keys(expected).length&&
      Object.entries(expected).every(([k,v])=>raw[k]===v);
  }
  function appleCalendar(y){
    const a=y?.apple;
    if(!a||!Number.isSafeInteger(a.season)||a.season<2012||a.need!==5||
       a.first!==Date.UTC(a.season,11,20)/86400000||a.last!==Date.UTC(a.season+1,0,9)/86400000||
       !Number.isSafeInteger(y.day)||y.day<a.first||y.day>a.last||
       !Array.isArray(a.days)||a.days.length>21||
       !appleReward(a.presents?.appleWish,'appleWish')||!appleReward(a.presents?.appleGift,'appleGift'))return false;
    const ok=(r,action)=>typeof r?.id==='string'&&!!r.id&&r.action===action&&r.season===a.season&&
      Number.isSafeInteger(r.server)&&r.server>0&&Number.isSafeInteger(r.at)&&appleDay(r.at)===r.day&&
      r.day>=a.first&&r.day<=y.day&&appleReward(r.reward,action);
    return a.days.every((r,i)=>ok(r,'appleWish')&&r.count===i+1&&typeof r.wish==='string'&&Object.hasOwn(blessings,r.wish)&&
      (i===0||r.day>a.days[i-1].day))&&(a.gift===null||ok(a.gift,'appleGift')&&a.gift.wish===null&&
      a.gift.count>=a.need&&a.gift.count===a.days.filter(r=>r.at<=a.gift.at).length);
  }
  function appleReceipt(s,data,action,day,fields){
    const {yard:y,profile:user,appleReceipt:r,serverTime:at,replayed}=data;
    if(!appleCalendar(y)||!r||y.day!==day||y.viewer!==s.actor||y.owner?.account!==s.actor||
       user?.account!==s.actor||user.scene!=='home'||(user.visitOwner||user.account)!==s.actor||
       user.server!==s.server||fields.server!==s.server||!Number.isSafeInteger(at)||appleDay(at)!==day||
       typeof replayed!=='boolean'||r.season!==fields.season||r.wish!==(fields.wish??null))return false;
    const row=action==='appleGift'?y.apple.gift:y.apple.days.find(v=>v.day===day);
    if(!row||!['id','action','server','season','day','count','wish','at'].every(k=>r[k]===row[k])||
       !appleReward(r.reward,action))return false;
    if(replayed)return data.homeReward===undefined;
    return r.server===s.server&&r.day===day&&r.at===at&&appleReward(data.homeReward,action);
  }
  function appleLabel(day){
    const date=new Date(day*86400000);
    return date.getUTCMonth()+1+'月'+date.getUTCDate()+'日';
  }
  function appleView(s,p,content,actions){
    const y=s.yard,a=y.apple;
    if(s.actor!==s.owner||!appleCalendar(y)){
      content.append(make('p','','今年的平安果活动已经结束。'));actions.append(control('回到院子',close));return;
    }
    const today=a.days.find(v=>v.day===y.day),count=a.days.length;
    const repaint=()=>pageView(s,p,'apple'),valid=()=>visible(s,p)&&!p.pending&&s.yard.day===y.day;
    const button=(t,fn,cls)=>control(t,el=>{if(valid())fn(el);},cls);
    const top=make('div','yr-apple-date');
    top.append(make('b','',appleLabel(y.day)),make('span','','12 月 20 日至次年 1 月 9 日'),make('strong','','平安果 × '+count));
    const body=make('div','yr-apple-body'),days=make('div','yr-apple-grid'),right=make('section','yr-apple-wishes');
    const focus=a.days.find(v=>v.day===p.appleFocus)||today;
    for(let i=a.first;i<=a.last;i++){
      const r=a.days.find(row=>row.day===i),d=new Date(i*86400000),n=d.getUTCDate();
      const tile=r?button('',()=>{p.appleFocus=i;p.appleAsk='';repaint();},'yr-apple-cell filled'):make('div','yr-apple-cell');
      const text=appleLabel(i)+(r?'　'+blessings[r.wish]:i===y.day?'　今天':'');
      tile.setAttribute('aria-label',text);tile.title=text;
      if(i===y.day)tile.classList.add('today');
      if(r&&r===focus)tile.classList.add('selected');
      tile.append(make('b','',i===a.first||n===1?d.getUTCMonth()+1+'/'+n:n));
      if(r)tile.append(make('i',''));
      else if(i===y.day)tile.append(make('span','','今天'));
      days.append(tile);
    }
    const calendar=make('section','yr-apple-calendar');
    const note=focus?appleLabel(focus.day)+'　'+blessings[focus.wish]+'　·　爱心 +1':'每天许一次愿，收下平安果和圣诞礼物';
    calendar.append(days,make('div','yr-apple-history',note));
    const gift=!!a.gift,ready=count>=a.need&&!gift;
    function ask(value){p.appleAsk=value;p.appleFocus=null;repaint();}
    function confirm(label,action,extra){
      actions.append(button('再想想',()=>ask(''),'yr-light'),button(label,el=>submit(s,p,el,action,
        {server:s.server,season:a.season,confirmed:true,...extra})));
    }
    if(p.appleAsk==='gift'&&ready){
      right.append(make('h3','','圣诞大礼包'),make('i','yr-apple-present'),make('p','','集满五天啦！'),make('b','','领取后保留平安果'));
      confirm('确认领大礼包','appleGift',{});
    }else if(!today&&Object.hasOwn(blessings,p.appleAsk)){
      right.append(make('h3','','今天的祝福'),make('i','yr-apple-large'),make('strong','',blessings[p.appleAsk]),
        make('p','','平安果 × 1　爱心 +1'));
      confirm('确认许愿','appleWish',{wish:p.appleAsk});
    }else{
      if(today){
        right.append(make('h3','','今天已许愿'),make('i','yr-apple-large'),make('strong','',blessings[today.wish]),
          make('p','',y.day===a.last?'愿祝福陪你一整年！':'明天再来看看吧！'));
      }else{
        right.append(make('h3','','选一句祝福'));
        for(const [k,title] of Object.entries(blessings))right.append(button(title,()=>ask(k),'yr-apple-option'));
      }
      const t=gift?'已领圣诞大礼包':ready?'领取圣诞大礼包':'再收 '+(a.need-count)+' 天领大礼包';
      actions.append(ready?button(t,()=>ask('gift')):make('strong','yr-apple-count',t),button('回到院子',close,'yr-light'));
    }
    body.append(calendar,right);
    content.append(top,body,make('p','yr-apple-note','本地礼物　每天爱心 +1　·　集满 5 天另领小家经验 +20、快乐 +2、红花 +1'));
  }
  function pageView(s,p,page){
    if(!visible(s,p))return;
    const garden=s.yard.garden,self=garden.self,own=s.owner===s.actor,level=flowerLevel(garden);
    const box=p.box,peer=p.peer||s.yard.owner,target=peer.account!==s.actor,blue=blueFlower(garden);
    p.page=page;p.revision=(p.revision||0)+1;
    const title={apple:'平安果的祝福',weeds:own?'好友锄草':'帮朋友锄草',weedRank:'锄草排行板',share:'分享使者',claimed:'系统提示',result:'系统提示',flower:'我的小花',hive:own?'蜂巢储物柜':'我的蜂巢储物柜',
      guide:'小花攻略',records:'授粉记录',ranking:'勤劳蜜蜂榜'}[page];
    box.className='yr-window yr-page-'+page;
    box.setAttribute('aria-label',title);
    const exit=control('×',close,'yr-close');exit.setAttribute('aria-label','关闭'+title);
    const heading=make('h2','',title),content=make('div','yr-content'),actions=make('div','yr-actions');
    const footer=p.footer=make('div','yr-footer');
    box.replaceChildren(exit,heading,content,actions,footer);
    const to=name=>()=>pageView(s,p,name);
    const text=value=>content.append(make('p','',value));
    const button=(label,fn,cls)=>actions.append(control(label,fn,cls));
    const goHome=()=>{close();root.BoxSocial?.goHome?.();};
    const friends=()=>{close();root.BoxSocial?.open?.();};
    const wardrobe=(id,label,claim)=>{
      if(!id)button('领取'+label,own?el=>submit(s,p,el,claim):goHome);
      else if(profile()?.outfit?.hat!==id)button((claim==='claimBee'?'戴上':'穿上')+label,el=>wear(s,p,el,id));
      else return true;
      return false;
    };
    const collect=()=>{
      const list=profile()?.inventory?.items;
      const space=Array.isArray(list)?Math.max(0,10000-list.length):100;
      const count=Math.min(100,self.fruit,space);
      if(!count){text('背包已满，整理出道具空位再摘吧。');return;}
      if(count<self.fruit)text('每次最多摘 100 颗，按背包空位入包，剩下的留在花上。');
      button('摘果实 ×'+count,el=>submit(s,p,el,'harvest',{harvested:self.harvested}));
    };
    if(page==='apple'){
      appleView(s,p,content,actions);
    }else if(page==='weeds'||page==='weedRank'){
      weedView(s,p,content,actions);
    }else if(page==='share'){
      if(!self.share&&own&&!target){
        text('想得到幸福种子，让我们的小家变得更美丽吗？');
        text('穿上分享使者，点击伙伴们交换礼物盒，得到幸福种子，让小家开花。');
        button('领取分享使者套装',el=>submit(s,p,el,'claimShare'));
      }else if(!self.share){
        text('先到自己的小家，点门边的蓝色礼盒，免费领取分享使者套装。');
        button('回家领套装',goHome);
      }else{
        text(target?'和'+peer.name+'交换礼物盒':'穿上分享使者，到朋友的小家点蓝色礼盒，或点击同院好友名片。');
        const done=target&&peer.account===s.owner&&garden.exchanged;
        text(done?'今天已经交换过啦，明天再来吧！':target?'交换后各得 1 颗幸福种子，双方的装扮都会保留。':'已有幸福种子 '+self.seeds+' 颗。');
        if(!done&&self.giftsLeft&&wardrobe(self.share,'分享使者套装','claimShare')){
          if(target)button('交换礼物盒',el=>submit(s,p,el,'exchange',{partner:peer.account}));
          else button('找朋友',friends);
        }else if(!self.giftsLeft)text('今天的礼物已送完。');
        if(own&&self.seeds)button('去种花',to('flower'),'yr-light');
        if(!own)button('回我的小家',goHome,'yr-light');
      }
      box.append(picture('life/yard/sharebox.svg','yr-present'));
    }else if(page==='claimed'){
      const share=p.prize==='claimShare';
      const row=make('div','yr-claim-pictures');
      row.append(picture(share?shareId:beeId,'',share?'分享使者套装':'小蜜蜂帽'),make('span','','→'),picture('UI/bb_button/backpack.png','','背包'));
      content.append(row);
      text(share?'戴分享使者交换礼物盒，交换越多，就能得到更多的幸福种子！':'戴上小蜜蜂，去朋友小家，为花授粉啦！');
      button('确定',close,'yr-light');
      button(share?'穿上分享使者套装':'戴上小蜜蜂帽',el=>wear(s,p,el,share?self.share:self.bee));
    }else if(page==='result'){
      const {action,text:message}=p.result;
      const src={exchange:'life/yard/seed.svg',pollinate:'life/yard/honey.svg',harvest:'life/yard/fruit.svg'}[action];
      content.append(action==='nurture'?flowerPicture(s,level,'yr-earned'):picture(src,'yr-earned'));text(message);
      if(action==='pollinate')text((blue?'':'房主新结 1 颗果实。')+'我的背包现有蜂蜜 '+self.honey+' 罐。');
      if(action==='harvest')text('花上还剩 '+self.fruit+' 颗果实。');
      if(action==='nurture'&&blue)text('蓝色花儿开放了！授粉时密使体验仍生效，就能结 2 颗果实。');
      button('确定',close,'yr-light');
      if(action==='harvest'||action==='nurture')button('查看小花',to('flower'));
      if(action==='exchange')button(own?'去种花':'回家种花',own?to('flower'):goHome);
      if(action==='pollinate'){
        button('查看蜂巢',to('hive'));
        showPollenProgress(s,p,button);
      }
    }else if(page==='guide'){
      const stages=make('div','yr-stages');
      for(let i=0;i<=5;i++)stages.append(flowerPicture(s,i));
      content.append(stages);
      text('① 穿分享使者，去好友家交换礼盒，或点同场分享使者「换礼」。每对每天一次，最多 10 次。');
      text('② 回家点花苞。每用 1 颗种子升一级，最高 LV5。');
      text('③ 在自家蜂巢领小蜜蜂帽。戴好去好友家给花授粉，得 1 罐蜂蜜。每天每家一次，最多帮 10 家。');
      content.append(make('p','yr-rule','本机重温 · 成功授粉时，若房主的密使体验仍有效，蓝色花儿结 2 颗，普通花结 1 颗。原果实保留，摘取不再翻倍。'));
      button('分享使者',to('share'));button('蜂巢储物柜',to('hive'),'yr-light');
      if(root.BoxGame?.openMedals)button('荣誉墙',()=>{close();root.BoxGame.openMedals();},'yr-light');
    }else if(page==='flower'){
      heading.textContent=own?'我的小花':s.yard.owner.name+'的小花';
      box.setAttribute('aria-label',heading.textContent);exit.setAttribute('aria-label','关闭'+heading.textContent);
      const summary=make('div','yr-flower-summary'+(blue?' yr-dew':''));
      const detail=make('div','yr-flower-card');
      detail.append(make('b','',level?(blue?'蓝色花儿':'果丁丁')+'  LV '+level:'花苞'));
      if(level){
        detail.append(make('strong','',blue?'密使蓝花 · 每次结 2 颗':'普通花 · 每次结 1 颗'),
          make('p','',own?'体验到期，已结的果实仍可摘。':'每次成功授粉可得 1 罐蜂蜜。'));
      }else detail.append(make('p','','开花后才能请好友授粉。'));
      summary.append(flowerPicture(s,level),detail);
      content.append(summary);
      if(level)content.append(make('p','yr-rule',(blue?'蓝花为本机调色。':'')+'本机按成功授粉时房主的密使体验结算，摘取不再翻倍。'));
      if(own){
        text('幸福种子 '+self.seeds+' 颗　·　可摘果实 '+self.fruit+' 颗');
        if(level<5&&self.seeds)button('种下 1 颗幸福种子',el=>submit(s,p,el,'nurture',{level}));
        else if(level<5){
          text('交换礼物盒，让小花快快长大。');
          button('分享使者',to('share'));
        }else text('我的小花长大了，请好友来授粉吧！');
        if(self.fruit)collect();
      }else if(!level){
        text('花儿还没开，和小伙伴交换礼物盒吧。');button('分享使者',to('share'));
      }else if(garden.pollinated||!self.pollenLeft){
        text(garden.pollinated?'今天已经帮这朵小花授过粉了！':'今天已经帮过 10 位好友啦！');
        button('查看蜂巢',to('hive'));
      }else if(!self.bee){
        text('到自家的蜂巢储物柜领取小蜜蜂帽，再来帮忙吧。');button('回我的小家',goHome);
      }else if(wardrobe(self.bee,'小蜜蜂帽','claimBee')){
        text('今天还可帮 '+self.pollenLeft+' 家授粉。');button('为小花授粉',el=>submit(s,p,el,'pollinate'));
      }else text('戴上小蜜蜂帽才能为朋友的小花授粉。');
      button('小花攻略',to('guide'),'yr-light');
      button('刷新小花',el=>checkFlower(s,p,el),'yr-light');
    }else if(page==='hive'){
      const shelf=make('div','yr-shelf');
      for(const [icon,label,n] of [['honey','背包蜂蜜',self.honey],['seed','幸福种子',self.seeds],['fruit','待摘果实',self.fruit]]){
        const cell=make('div','');
        cell.append(picture('life/yard/'+icon+'.svg',''),make('strong','',n),make('span','',label));
        shelf.append(cell);
      }
      content.append(shelf);
      text('累计授粉 '+self.pollen+' 次　·　交换礼物盒 '+self.presents+' 次');
      const links=make('div','yr-links');
      links.append(control('授粉记录',to('records'),'yr-light'),control('勤劳蜜蜂榜',to('ranking'),'yr-light'),control('小花攻略',to('guide'),'yr-light'));
      if(root.BoxGame?.openBeeKing)links.append(control('蜂王卡',()=>{
        if(!visible(s,p))return;
        close();root.BoxGame.openBeeKing('hive');
      },'yr-light'));
      content.append(links);
      if(!own&&!self.bee)button('回家领小蜜蜂帽',goHome);
      else if(wardrobe(self.bee,'小蜜蜂帽','claimBee'))button('找朋友',friends);
      if(own&&self.fruit)collect();
      else if(own)button('我的小花',to('flower'),'yr-light');
      else button('查看小花',to('flower'),'yr-light');
    }else{
      button('返回蜂巢',to('hive'),'yr-light');book(s,p,content);
    }
    box.focus({preventScroll:true});
  }
  async function book(s,p,content){
    const revision=p.revision,ranking=p.page==='ranking';
    content.append(make('p','','正在查看蜂巢…'));
    try{
      const data=await root.BoxAPI.request('/api/yard/hive',{adoptProfile:false,signal:p.controller.signal});
      if(!visible(s,p)||revision!==p.revision)return;
      const hive=data.hive,rows=ranking?hive?.ranking:hive?.records;
      if(hive?.viewer!==s.actor||!Array.isArray(rows))throw Error('蜂巢记录暂时无法查看');
      content.replaceChildren(make('p','',ranking?'自己和好友的累计授粉次数':'最近 30 条授粉和礼物交换 · 北京时间'));
      if(!rows.length)content.append(make('p','yr-empty',ranking?'快戴上小蜜蜂帽，去朋友的小家授粉吧！':'暂时没有记录。'));
      const list=make('ol','yr-book');
      list.tabIndex=0;
      for(const row of rows){
        const line=make('li','');
        if(ranking){
          line.append(make('span','',row.name),make('strong','',row.pollen+' 次'));
        }else{
          const stamp=new Date(row.at+8*3600000);
          const label=Number.isFinite(stamp.getTime())?stamp.toISOString().slice(5,16).replace('T',' '):'';
          const text=row.kind==='exchange'?'和'+row.name+'交换了礼物盒':row.kind==='helping'?'我为'+row.name+'授了粉':row.name+'帮我授了粉';
          line.append(make('time','',label),make('span','',text));
        }
        list.append(line);
      }
      content.append(list);
    }catch(error){
      if(visible(s,p)&&revision===p.revision)content.replaceChildren(make('p','',error.message));
    }
  }
  function render(s){
    const yard=s.yard,own=s.actor===s.owner;
    const stamp=JSON.stringify([yard.day,yard.hearts,yard.envelope,yard.dirty,yard.garden,yard.apple,!!yard.weeds]);
    if(stamp===s.stamp)return;
    s.stamp=stamp;s.layer.replaceChildren();
    if(yard.garden)gardenSpots(s,yard.garden);
    if(own&&yard.garden&&appleCalendar(yard)){
      const fruit=spot(s,'apple','平安果的祝福',393,244,88,92,el=>open(s,'apple',el));
      const box=yard.apple;
      fruit.append(make('i',''),make('b','',box.days.length>=box.need&&!box.gift?'领大礼包':'平安果'));
    }
    if(yard.garden&&yard.weeds){
      const text=own?'锄草排行':'帮忙锄草';
      const tuft=spot(s,'weeds',text,221,445,93,63,el=>open(s,'weeds',el));
      tuft.append(make('b','',text));
    }
    if(yard.dirty)spot(s,'litter','打扫院子',488,466,94,55,el=>schedule(s,el,'start'));
    if(yard.envelope)spot(s,'packet','打开压岁钱红包',724,411,46,35,el=>schedule(s,el,'envelope'));
    const hearts=own?mineSpots:guestSpots;
    for(const slot of yard.hearts){
      if(!Number.isInteger(slot)||!hearts[slot])continue;
      spot(s,'heart','拾取爱心 '+(slot+1),...hearts[slot],58,54,el=>schedule(s,el,'heart',{slot}));
    }
  }
  function accept(s,data){
    if(!current(s))return false;
    let y=data?.yard;
    if(y?.viewer!==s.actor||y?.owner?.account!==s.owner||!Array.isArray(y.hearts)||!Number.isSafeInteger(y.day)||
        (data.profile&&data.profile.account!==s.actor))throw Error('小家资料不匹配');
    if((s.yard?.garden||y.garden)&&(!y.garden?.self||!Number.isInteger(y.garden.level)||y.garden.level<0||y.garden.level>5))
      throw Error('小花资料不完整，请稍后再试');
    if(y.weeds&&(!Array.isArray(y.weeds.cells)||y.weeds.cells.length!==(s.actor===s.owner?0:9)||
       y.weeds.cells.some(v=>!Number.isInteger(v)||v< -1||v>3)||!Number.isSafeInteger(y.weeds.count)||!Number.isSafeInteger(y.weeds.limit)))
      throw Error('草地资料不完整，请稍后再试');
    // A missing holiday calendar must not block regular garden interactions.
    if(y.apple!==undefined&&(s.owner!==s.actor||!appleCalendar(y)))y={...y,apple:undefined};
    const appleChanged=s.yard?.day!==y.day||JSON.stringify(s.yard?.apple)!==JSON.stringify(y.apple);
    const grassChanged=JSON.stringify(s.yard?.weeds)!==JSON.stringify(y.weeds);
    const changed=JSON.stringify(s.yard?.garden)!==JSON.stringify(y.garden);
    s.yard=y;
    if(data.profile)root.BoxAPI.adopt(data.profile);
    if(!current(s))return false;
    render(s);
    const p=s.popup;
    if(p?.focus?.classList.contains('yt-flower')&&!p.focus.isConnected)p.focus=s.layer.querySelector('.yt-flower');
    if(p?.page==='apple'&&appleChanged){p.appleAsk='';p.appleFocus=null;}
    if(p&&(changed||appleChanged&&p.page==='apple'||grassChanged&&p.page==='weeds')&&y.garden&&!p.pending&&!['claimed','result'].includes(p.page))pageView(s,p,p.page);
    root.BoxCitizenHud?.render?.();
    return true;
  }
  async function checkFlower(s,p,el){
    if(!visible(s,p)||p.pending||el.disabled)return;
    if(s.queued)return status(p,'请等院子里的操作完成。');
    el.disabled=true;status(p,'正在查看花色与果实…');
    const ok=await refresh(s,true);
    el.disabled=false;
    if(!visible(s,p)||p.page!=='flower'||p.pending)return;
    if(!ok){if(el.isConnected)status(p,'没有收到最新记录，请稍后刷新小花。');return;}
    if(el.isConnected)pageView(s,p,'flower');
    status(p,'已刷新小花。新果实按授粉成功时的状态结算。');
  }
  function gardenResult(s,data,action,more,day){
    if(!['nurture','harvest','pollinate'].includes(action))return true;
    const g=data?.yard?.garden,self=g?.self,own=s.owner===s.actor,p=data?.profile;
    if(!self||data.yard.day!==day||typeof data.message!=='string'||!data.message||
       p&&(p.scene!=='home'||p.server!==s.server||(p.visitOwner||p.account)!==s.owner))return false;
    if(action==='nurture')return own&&g.level===more.level+1;
    const items=p?.inventory?.items;
    if(action==='pollinate')return !own&&flowerLevel(g)>0&&g.pollinated===true&&
      Number.isSafeInteger(self.honey)&&self.honey>0&&(!p||Array.isArray(items)&&items.at(-1)?.[1]==='12139');
    const n=self.harvested-more.harvested;
    return own&&Number.isSafeInteger(self.harvested)&&Number.isSafeInteger(self.fruit)&&self.fruit>=0&&
      Number.isSafeInteger(n)&&n>0&&n<=100&&Array.isArray(items)&&items.length>=n&&
      items.slice(-n).every(row=>row?.[1]==='12108');
  }
  async function act(s,action,more={},popup){
    const day=s.yard.day;
    await root.BoxOnline.ensureSceneProfile({isCurrent:()=>current(s),timeoutMs:5000,signal:s.controller.signal});
    if(!current(s)||popup&&!visible(s,popup))return;
    const data=await root.BoxAPI.request('/api/yard/action',{method:'POST',body:{owner:s.owner,day,action,...more},
      adoptProfile:false,signal:s.controller.signal});
    if(!current(s))return;
    if((action==='appleWish'||action==='appleGift')&&!appleReceipt(s,data,action,day,more))
      throw Error('正在核对平安果回执，请稍后查看日历。');
    if(!gardenResult(s,data,action,more,day))throw Error('正在核对小花记录，请稍后刷新。');
    if(!accept(s,data))return;
    if(action==='start'){
      const sweep=data.sweep;
      if(!sweep?.ticket||!Number.isInteger(sweep.remainingMs)||sweep.remainingMs<0||sweep.remainingMs>3000)throw Error('请重新拿起扫帚');
      const broom=make('div','yard-sweeping');
      broom.style.setProperty('--duration',sweep.remainingMs+'ms');broom.setAttribute('role','status');
      broom.setAttribute('aria-label','打扫中');broom.append(make('i','yr-sweep'),make('span',''));
      s.layer.append(broom);
      try{
        await new Promise(resolve=>{
          s.finish=resolve;
          s.timeout=root.setTimeout(resolve,sweep.remainingMs+75);
        });
        if(current(s))await act(s,'sweep',{ticket:sweep.ticket});
      }finally{broom.remove();s.finish=null;}
    }else if(data.homeReward){
      if(action==='enter')afterWelcome(s,data.homeReward);
      else if(action==='envelope')openEnvelope(s,data.homeReward);
      else reward(data.homeReward);
      if(action==='sweep')showSweepProgress(s);
    }
    return data;
  }
  function denied(s,error){
    if(error?.code==='VISIT_FORBIDDEN'||error?.code==='HOME_LOCKED'||error?.status===401){
      if(active===s)reset();return true;
    }
    return false;
  }
  // Serialize distinct taps (including a pair of quick hearts). Never replay
  // mutations on an uncertain connection. Re-read authoritative state instead.
  function schedule(s,el,action,more,done,popup){
    if(el.disabled)return;
    el.disabled=true;s.read++;s.queued++;
    s.chain=s.chain.then(async()=>{
      if(!current(s))return;
      try{
        if(popup&&!visible(s,popup))return;
        const data=await act(s,action,more,popup);done?.(data);
      }
      catch(error){
        if(current(s)&&!denied(s,error)){
          s.refresh=true;
          if(done)done(null,error);
          else transient(make('div','yard-message',error?.message||'请再试一次'),3000);
        }
      }finally{
        el.disabled=false;s.queued--;
        if(current(s)&&!s.queued&&s.refresh){s.refresh=false;refresh(s);}
      }
    });
  }
  async function refresh(s,readOnly=false){
    if(!current(s))return;
    if(s.queued){s.refresh=true;return;}
    const version=++s.read;
    try{
      const data=await root.BoxAPI.request('/api/yard?owner='+encodeURIComponent(s.owner),
        {adoptProfile:false,signal:s.controller.signal});
      if(version!==s.read||!accept(s,data))return;
      if(!readOnly&&s.yard.eligible){
        s.queued++;
        s.chain=s.chain.then(()=>current(s)&&act(s,'enter')).catch(error=>{
          if(current(s))denied(s,error);
        }).finally(()=>{s.queued--;});
      }
      return true;
    }catch(error){
      if(version===s.read&&current(s))denied(s,error);
    }
  }
  function reset(){
    close();
    const old=active;active=null;
    fx?.remove();fx=null;
    if(!old)return;
    root.clearInterval(old.interval);root.clearTimeout(old.timeout);root.clearTimeout(old.delay);
    old.controller.abort();old.finish?.();old.ink?.remove();old.layer.parentNode?.classList.remove('yr-growing');old.layer.remove();
    root.BoxCitizenHud?.render?.();
  }
  function mount(){
    reset();
    const container=doc.getElementById('mapContainer'),p=profile();
    if(scene()!=='home'||!p?.account||!container||!root.BoxOnline?.ensureSceneProfile)return;
    const s=active={actor:p.account,server:p.server,owner:host(),layer:make('div','yard-pickups'),
      chain:Promise.resolve(),read:0,queued:0,controller:new AbortController()};
    container.append(s.layer);
    s.entry=refresh(s).then(()=>s.chain);
    s.interval=root.setInterval(()=>{if(!doc.hidden&&current(s))refresh(s);},15000);
  }
  function init(){
    if(initialized)return;
    initialized=true;
    root.addEventListener('box:scenechanged',mount);
    doc.addEventListener('visibilitychange',()=>{
      if(!doc.hidden&&current(active)&&active.yard?.garden&&!active.queued)refresh(active,true);
    });
    root.addEventListener('box:profile',()=>{if(active&&!current(active))reset();});
    root.addEventListener('box:social',e=>{
      if(e.detail?.type==='visit-revoked'&&active&&active.actor!==active.owner)reset();
      else if(e.detail?.type==='social-changed'&&active)refresh(active);
    });
    root.addEventListener('pagehide',reset);root.addEventListener('box:logout',reset);
    mount();
  }
  root.BoxYard=Object.freeze({init,reward,close,openExchange,afterEntry,
    refreshGifts(){if(current(active))refresh(active);},openGuide:()=>open(active,'guide'),
    get canExchange(){return current(active)&&!!active.yard?.garden?.self?.share&&profile()?.outfit?.hat===active.yard.garden.self.share;},
    get growth(){return current(active)?active.yard?.owner:null;}});
})(window);
