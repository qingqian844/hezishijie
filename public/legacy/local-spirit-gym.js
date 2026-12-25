/* The same workout can be opened from the dumbbell, its cushion, or
   the pet's growth sheet. Only the server can start or settle it. */
(function(root){
 'use strict';
 const api='/api/spirits/gym',plans=[10,60,240],minute=60000;
 const profile=()=>root.BoxAPI?.getProfile?.();
 const same=(t,p)=>p&&t.account===p.account&&t.server===p.server;
 const home=p=>p?.account&&root.BoxScenes?.current==='spiritRoom'&&
   (root.BoxSocial?.ownerForScene?.('spiritRoom')||p.visitOwner||p.account)===p.account;
 const num=n=>Number.isSafeInteger(n)&&n>=0,key=v=>typeof v==='string'&&v.length>0;
 const mat=n=>Number.isInteger(n)&&n>0&&n<=4;
 const now=t=>t.at+Math.max(0,root.performance.now()-t.since);
 const time=ms=>{
  const sec=Math.max(0,Math.ceil(ms/1000)),part=n=>String(n).padStart(2,'0');
  return [Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(part).join(':');
 };
 const duration=n=>n<60?n+' 分钟':n/60+' 小时';
 const label=w=>w.slot+' 号 · '+w.name;
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const entry=(t,n=t.slot)=>t.data.active.find(w=>w.slot===n);
 const pet=(t,id)=>t.data.pets.find(s=>s.instanceId===id);
 const stamp=(t,r)=>{t.data=r.gym;t.at=r.serverTime;t.since=root.performance.now();};
 let room=null,current=null;
 const present=t=>same(t,profile())&&home(profile());
 const here=t=>current===t&&present(t);
 function timer(w,at){
  const n=w.uses??0,step=w.minutes*12000,when=w.startedAt+(5-n)*step;
  return num(n)&&n<=5&&num(w.readyAt)&&
   (n===0?w.lastBoostAt===undefined&&w.readyAt===when:
    num(w.lastBoostAt)&&w.lastBoostAt>=w.startedAt&&w.lastBoostAt<when+step&&
    w.lastBoostAt<=at&&w.readyAt===Math.max(w.lastBoostAt,when));
 }
 function validStock(stock,time){
  const r=stock?.lastDrop;
  return num(stock?.quantity)&&(r===null?stock.quantity===0:
   key(r?.id)&&num(r.at)&&r.at<=time&&num(r.before)&&r.after===r.before+1&&stock.quantity<=r.after&&
    (r.source==='treasure'||r.source==='tower'&&num(r.floor)&&r.floor>=1&&r.floor<=7));
 }
 function workout(w,at){
  return w&&key(w.workoutId)&&key(w.instanceId)&&key(w.id)&&key(w.name)&&mat(w.slot)&&num(w.startedAt)&&
    w.startedAt<=at&&plans.includes(w.minutes)&&timer(w,at)&&
    w.xp===w.minutes*5&&num(w.before)&&num(w.levelBefore)&&w.levelBefore>0;
 }
 function receipt(r,at){
  const w=r?.workout;
  return workout(w,at)&&r.version===1&&num(r.server)&&key(r.requestId)&&num(r.at)&&r.at>=w.startedAt&&r.at<=at&&
   (r.action==='boost'?r.at===w.lastBoostAt&&num(r.item?.after)&&r.item.before===r.item.after+1&&
    r.item.previous===w.startedAt+(6-w.uses)*w.minutes*12000&&r.item.saved===r.item.previous-w.readyAt&&r.item.saved>0:
    r.action==='start'?r.at===w.startedAt&&!w.uses:r.action==='finish'?r.at>=w.readyAt:r.action==='recall'&&r.at<w.readyAt)&&
   r.earned===(r.action==='finish'?w.xp:0)&&r.after===w.before+r.earned&&num(r.level)&&
   r.level>=w.levelBefore&&r.level<=34&&(r.earned||r.level===w.levelBefore);
 }
 function valid(t,result,b){
  const p=result?.profile,m=result?.gym,time=result?.serverTime;
  if(!same(t,p)||!same(t,m)||p.scene!=='spiritRoom'||m.scene!==p.scene||p.visitOwner!==p.account||
     !num(p.revision)||p.revision<profile().revision||!num(time)||!validStock(m.items,time)||m.version!==1||![2,4].includes(m.limit)||
     !Array.isArray(m.plans)||m.plans.length!==3||!m.plans.every((v,i)=>v?.minutes===plans[i]&&v.xp===v.minutes*5)||
     !Array.isArray(p.inventory?.spirits)||!Array.isArray(m.pets)||!Array.isArray(m.active)||m.active.length>4||
     !m.pets.every(s=>{
      const row=p.inventory.spirits.find(v=>v.instanceId===s?.instanceId);
      return row&&key(s.instanceId)&&key(s.name)&&s.name===row.name&&s.id===row.id&&num(s.xp)&&s.xp===row.xp&&
        s.level===row.level&&num(s.level)&&s.full===(s.level>=34)&&s.location===row.location&&['storage','bag'].includes(s.location)&&
        s.following===(s.instanceId===p.spiritInstance)&&typeof s.preferred==='boolean'&&typeof s.busy==='boolean'&&
        /^\/legacy\/(?:map\/spirit|UI\/companions(?:\/(?:evolution|classic|episode1))?)\/[\w-]+\.(png|svg)$/.test(s.image);
     })||new Set(m.pets.map(s=>s.instanceId)).size!==m.pets.length)return false;
  if(!m.active.every(w=>{
   const s=m.pets.find(row=>row.instanceId===w?.instanceId);
   return workout(w,time)&&s?.busy&&!s.following&&!s.preferred&&s.location==='storage'&&s.id===w.id&&s.name===w.name&&
    s.xp===w.before&&s.level===w.levelBefore;
  })||['slot','workoutId','instanceId'].some(k=>new Set(m.active.map(w=>w[k])).size!==m.active.length)||
    m.last!==null&&!receipt(m.last,time))return false;
  if(!b)return result.receipt===undefined;
  const r=result.receipt,w=r?.workout;
  if(!receipt(r,time)||b.requestId!==r.requestId||b.server!==r.server||b.action!==r.action||
     typeof result.replayed!=='boolean'||(b.action==='start'?(b.minutes!==w.minutes||b.instanceId!==w.instanceId||
      b.slot!==w.slot||b.expectedXp!==w.before):b.workoutId!==w.workoutId))return false;
  if(b.action==='boost'&&(r.item.before!==b.quantity||r.item.previous!==b.readyAt||w.uses!==b.uses+1))return false;
  if(result.replayed)return true;
  if(!equal(r,m.last))return false;
  if(b.action==='boost'){
   const prev=entry(t);
   return prev?.workoutId===w.workoutId&&prev.instanceId===w.instanceId&&prev.slot===w.slot&&
     prev.startedAt===w.startedAt&&prev.minutes===w.minutes&&prev.readyAt===r.item.previous&&
     t.data.items.quantity===r.item.before&&m.items.quantity===r.item.after&&
     m.active.some(v=>equal(v,w));
  }
  if(b.action==='start')return m.active.some(v=>equal(v,w));
  const s=m.pets.find(v=>v.instanceId===w.instanceId);
  return equal(entry(t),w)&&s&&!s.busy&&s.id===w.id&&s.location==='storage'&&s.level===r.level&&s.xp===r.after;
 }
 function el(tag,cls,text){
  const n=document.createElement(tag);n.className=cls;if(text!==undefined)n.textContent=text;return n;
 }
 function art(s){
  const n=el('img','gym-art');n.src=s.image;n.alt='';n.draggable=false;return n;
 }
 function weights(){
  const n=el('i','gym-weight');n.setAttribute('aria-hidden','true');n.append(el('i',''),el('i',''));return n;
 }
 function button(t,cls,text,fn,disabled=false){
  const b=el('button',cls,text);b.type='button';b.disabled=disabled;
  b.addEventListener('click',()=>{
   if(here(t)&&b.isConnected&&!b.disabled&&(!t.ask||cls==='gym-ok'||cls==='gym-back'))fn();
  });
  return b;
 }
 function paintMats(t){
  if(!t.data||room!==t)return;
  t.mats.forEach((b,i)=>{
   const w=entry(t,i+1),ready=w&&w.readyAt<=now(t);
   const k=w?w.workoutId+':'+ready:'empty';
   b.hidden=!w&&i>=t.data.limit;
   if(b.dataset.task!==k){
    b.dataset.task=k;b.replaceChildren();
    b.title=w?label(w)+(ready?' · 领取经验':' · 锻炼中'):(i+1)+' 号坐垫 · 选择精灵';
    b.setAttribute('aria-label',b.title);
    if(w)b.append(el('span',ready?'gym-done':'',ready?'领经验':''));
    else b.append(el('i','gym-plus','+'));
   }
   if(w&&!ready)b.lastChild.textContent=time(w.readyAt-now(t));
  });
 }
 // Keep a single on-scene portrait. Reserve occupied pads before filling
 // the other positions with stored companions in inventory order.
 function arrange(p,items){
  if(!room?.data||!same(room,p))return;
  const pads=Array(6).fill(null),used=new Set();
  for(const w of room.data.active){
   const row=items.find(s=>s.instanceId===w.instanceId);
   if(row){pads[w.slot-1]={row,index:w.slot-1,training:true};used.add(row);}
  }
  for(const row of items){
   const index=pads.indexOf(null);if(index<0)break;
   if(!used.has(row))pads[index]={row,index};
  }
  return pads.filter(Boolean);
 }
 function attach(control){
  const p=profile();
  if(!p?.account)return;
  const t=room={account:p.account,server:p.server,mats:[],life:new AbortController()};
  const bell=control('gym-door','精灵锻炼',()=>open());
  bell.append(weights(),el('span','','精灵锻炼'));
  [[669,279],[799,279],[689,384],[833,384]].forEach(([x,y],i)=>{
   const b=control('gym-seat',(i+1)+' 号坐垫 · 选择精灵',()=>open(i+1));
   b.style.left=x+'px';b.style.top=y+'px';b.hidden=i>=2;b.append(el('i','gym-plus','+'));t.mats.push(b);
  });
  async function read(){
   const live=()=>t===room&&present(t)&&!t.data&&!current;
   try{
    if(!live()||t.reading||root.BoxOnline&&!root.BoxOnline.ready)return;
    t.reading=true;
    await root.BoxOnline?.ensureSceneProfile?.({isCurrent:live,timeoutMs:5000});
    if(!live())return;
    const r=await root.BoxAPI.request(api,{method:'GET',adoptProfile:false,signal:t.life.signal});
    if(live()&&valid(t,r)){stamp(t,r);paintMats(t);root.BoxSceneCompanions?.refresh();}
   }catch{/* The dumbbell can also read the current occupants. */}
   finally{t.reading=false;}
  }
  root.addEventListener('box:room-ready',read);
  Promise.resolve().then(read);
  const timer=root.setInterval(()=>paintMats(t),1000);
  return ()=>{root.removeEventListener('box:room-ready',read);t.life.abort();root.clearInterval(timer);if(room===t)room=null;};
 }
 function close(t=current){
  if(!t||t!==current)return;
  current=null;t.life.abort();root.clearInterval(t.timer);t.layer.remove();
  if(t.restore?.isConnected)t.restore.focus?.({preventScroll:true});
 }
 function message(r){
  const w=r.workout;
  if(r.action==='start')return label(w)+'开始锻炼，离线也会计时。';
  if(r.action==='boost')return w.name+'已加速 '+w.uses+'/5 次，道具剩 '+r.item.after+' 个。'+
    (w.readyAt===r.at?'可以领取经验了。':'');
  if(r.action==='recall')return w.name+'已提前回仓，未获得经验。';
  return w.name+'回到仓库，经验 +'+r.earned+'，现在是 LV'+r.level+'。';
 }
 async function request(t,b){
  if(!here(t)||t.busy)return;
  t.ask=null;t.busy=true;t.pending=b;t.message='';draw(t);
  try{
   if(!b)await root.BoxOnline?.ensureSceneProfile?.({isCurrent:()=>here(t),timeoutMs:5000});
   if(!here(t))return;
   const result=await root.BoxAPI.request(api+(b?'/action':''),{method:b?'POST':'GET',body:b,
     signal:t.life.signal,adoptProfile:false});
   if(!here(t))return;
   if(!valid(t,result,b))throw Error('锻炼单与坐垫不符，请重读。');
   stamp(t,result);
   if(room&&same(room,result.profile)){stamp(room,result);paintMats(room);}
   t.pending=null;t.selected=null;t.page=0;t.plan=null;
   const m=t.data;
   if(!t.slot||t.slot>m.limit&&!entry(t)){
    t.slot=m.active.find(w=>w.readyAt<=result.serverTime)?.slot||m.active[0]?.slot||1;
   }
   if(b)t.message=(result.replayed?'原回执 · ':'')+message(result.receipt);
   root.BoxAPI.adopt(result.profile);root.BoxSceneCompanions?.refresh();
   if(b)root.BoxCompanions?.refresh?.();
  }catch(error){
   if(!here(t))return;
   if(b&&(!error.status||error.status>=500||[408,429].includes(error.status))){
    t.message='尚未查到锻炼结果，请查收原回执。';
   }else{t.message=error.message||'还没连上精灵小屋。';t.pending=null;t.data=null;}
  }finally{t.busy=false;if(here(t))draw(t);}
 }
 function choose(t,i){
  t.slot=i;t.selected=null;t.plan=null;t.message='';t.page=0;draw(t);
 }
 function rail(t,box){
  const m=t.data,list=el('section','gym-rail');
  list.append(el('h3','',(m.limit===4?'密使':'普通')+'坐垫　'+m.active.length+' / '+m.limit));
  for(let i=1;i<=4;i++){
   const w=entry(t,i),open=i<=m.limit&&m.active.length<m.limit;
   const b=button(t,'gym-mat','',()=>choose(t,i),!w&&!open);
   b.dataset.slot=String(i);b.setAttribute('aria-pressed',String(i===t.slot));
   const s=w?pet(t,w.instanceId):i===t.slot&&pet(t,t.selected);
   const icon=el('span','gym-pad');
   if(s)icon.append(art(s));else icon.append(el('i','',open?'+':'★'));
   const text=el('span','gym-mat-info'),info=el('small','');
   text.append(el('strong','',i+' 号 · '+(s?s.name:i>m.limit?'密使专用':'空坐垫')),info);
   if(w){
    info.dataset.ready=String(w.readyAt);
    info.textContent=w.readyAt<=now(t)?'领取经验':time(w.readyAt-now(t));
   }else info.textContent=s?'准备锻炼':i>m.limit?'暂未开放':open?'选择精灵':'名额已满';
   b.append(icon,text);list.append(b);
  }
  box.append(list);
 }
 function select(t,panel){
  const m=t.data,all=m.pets,pages=Math.ceil(all.length/6);
  const last=m.last,finished=last&&last.action!=='start'&&pet(t,last.workout.instanceId);
  panel.append(el('h3','','坐垫 '+t.slot+'　选一只精灵'));
  if(!all.length){
   panel.append(el('p','gym-empty','还没有可选的精灵。可以去孵化箱看看。'),
    button(t,'gym-primary','去孵化箱',()=>{close(t);root.BoxCompanions.openIncubator();}));return;
  }
  const grid=el('div','gym-grid');
  for(const s of all.slice(t.page*6,t.page*6+6)){
   const w=m.active.find(v=>v.instanceId===s.instanceId);
   const b=button(t,'gym-pet','',()=>{
    if(w)return choose(t,w.slot);
    t.selected=s.instanceId;t.plan=null;t.message='';draw(t);
   },!w&&(s.busy||s.full||m.active.length>=m.limit));
   b.append(art(s),el('strong','',s.name),el('small','','LV'+s.level+' · '+
    (w?w.slot+'号坐垫':s.full?'满级':s.busy?'忙碌':s.location==='bag'?'背包':'仓库')));
   grid.append(b);
  }
  const nav=el('div','gym-nav');
  if(pages>1)nav.append(button(t,'gym-prev','上一页',()=>{t.page--;draw(t);},t.page===0),
    el('span','',(t.page+1)+' / '+pages),button(t,'gym-next','下一页',()=>{t.page++;draw(t);},t.page+1>=pages));
  if(finished?.location==='storage'&&!finished.busy)
   nav.append(button(t,'gym-storage','去仓库携带',()=>{close(t);root.BoxCompanions.openTreasuryStorage(finished.instanceId);}));
  if(!nav.children.length)nav.append(el('p','','训练时可以离开小屋或下线。'));
  panel.append(grid,nav);
 }
 function detail(t,panel,s,w){
  const hero=el('div','gym-hero'),info=el('div','');
  info.append(el('h3','',s.name+'　LV'+s.level),el('p','','已有 '+s.xp+' 经验 · '+(s.location==='bag'?'随身背包':'精灵仓库')));
  hero.append(art(s),info);panel.append(hero);
  if(!w){
   if(!t.plan){
    panel.append(el('p','gym-invite','精灵已选好，点「锻炼」挑选时长。'),
     button(t,'gym-primary gym-train','锻炼',()=>{t.plan=10;draw(t);}),
     button(t,'gym-other','换一只',()=>{t.selected=null;draw(t);}));
    return;
   }
   const items=el('div','gym-options');
   for(const plan of t.data.plans){
    const b=button(t,'gym-plan','',()=>{t.plan=plan.minutes;draw(t);});
    b.dataset.minutes=String(plan.minutes);b.setAttribute('aria-pressed',String(plan.minutes===t.plan));
    b.append(el('strong','',duration(plan.minutes)),el('small','','+'+plan.xp+' 经验'));items.append(b);
   }
   panel.append(items,el('p','gym-rules','离线也计时。结束后到仓库重新携带。'),
    button(t,'gym-primary gym-start','开始锻炼',()=>ask(t,'start',s)),
    button(t,'gym-other','换一只',()=>{t.selected=null;t.plan=null;draw(t);}));
   return;
  }
  const ready=now(t)>=w.readyAt,used=w.uses??0,stock=t.data.items.quantity;
  const item=el('div','gym-boost-row');
  item.append(el('span','',ready?'锻炼完成，领取后到仓库携带。':'游戏道具「兴奋剂」× '+stock+'　已用 '+used+'/5 次'));
  if(!ready)item.append(button(t,'gym-boost','加速',()=>ask(t,'boost',s,w),!stock||used>=5));
  const meter=el('div','gym-meter'),bar=el('div','gym-bar'),remaining=el('b','gym-clock');
  meter.append(bar);
  panel.append(el('h3','gym-heading',duration(w.minutes)+' · '+w.xp+' 经验'),meter,remaining,
    item,
    button(t,'gym-primary gym-settle',ready?'领取经验':'马上收回',()=>ask(t,ready?'finish':'recall',s,w)),
    button(t,'gym-practice','查看培养',()=>{close(t);root.BoxCompanions.openGrowth(s.instanceId);}));
  t.progress=()=>{
   const left=w.readyAt-now(t);
   remaining.textContent=left<=0?'已完成':time(left);
   bar.style.width=Math.min(100,100*(1-left/(w.minutes*minute)))+'%';
  };
  t.progress();
 }
 function ask(t,action,s,w){
  const {instanceId,xp,location,following,preferred}=s;
  const detail=w?{workoutId:w.workoutId}:{instanceId,location,following,preferred,expectedXp:xp,minutes:t.plan,slot:t.slot};
  if(action==='boost'){
   Object.assign(detail,{uses:w.uses??0,quantity:t.data.items.quantity,readyAt:w.readyAt});
   const saved=Math.max(0,Math.min(w.readyAt-now(t),w.minutes*12000));
   t.ask={action,s,detail,text:'消耗 1 个锻炼道具，最多缩短 '+time(saved)+'。这是本次第 '+(detail.uses+1)+' 次加速。'};
   draw(t);return;
  }
  const reward=t.data.plans.find(p=>p.minutes===t.plan)?.xp;
  t.ask={action,s,detail,text:action==='start'?'在 '+t.slot+' 号坐垫锻炼 '+duration(t.plan)+'，完成可获 '+reward+' 经验。':
    action==='finish'?'已完成 '+duration(w.minutes)+'的锻炼，领取 '+w.xp+' 经验。':'锻炼还没结束，现在收回将获得 0 经验。'};
  draw(t);
 }
 function confirm(t,box){
  const {action,detail,s,text}=t.ask;
  const cover=el('div','gym-cover'),panel=el('section','gym-confirm');
  panel.setAttribute('role','alertdialog');panel.setAttribute('aria-label','核对锻炼单');
  const tips=action==='boost'?'本机每次缩短原时长的五分之一，最多五次。已结束不消耗，提前收回不返还。':action==='start'?'开始后进仓，提前收回没有经验。'+(s.following||s.preferred?'同时取消这只精灵的'+
    [s.following&&'跟随',s.preferred&&'首选'].filter(Boolean).join('和')+'。':''):'精灵回到仓库，需重新携带。';
  const cancel=button(t,'gym-back','再想想',()=>{t.ask=null;draw(t);});
  panel.append(art(s),el('h3','',s.name),el('p','',text),el('p','gym-rules',tips),cancel,
   button(t,'gym-ok',action==='boost'?'确认加速':action==='start'?'确认锻炼':action==='recall'?'确认收回':'确认领取',
    ()=>request(t,{version:1,server:t.server,confirmed:true,requestId:root.crypto.randomUUID(),action,...detail})));
  cover.append(panel);box.append(cover);cancel.focus?.();
 }
 function draw(t){
  if(!here(t))return;
  const box=el('section','gym-window'),head=el('div','gym-head');
  box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-label','精灵锻炼');
  head.append(weights(),el('h2','','精灵锻炼'),
   button(t,'gym-read','重读坐垫',()=>request(t),t.busy||!!t.pending),
   button(t,'gym-close','回小屋',()=>close(t)));
  box.append(head);t.layer.replaceChildren(box);t.progress=null;
  if(t.busy||!t.data||t.pending){
   const wait=el('div','gym-wait');
   wait.append(el('p','',t.busy?'正在核对锻炼单…':t.message));
   if(!t.busy)wait.append(button(t,'gym-retry',t.pending?'查收原回执':'重新读取',()=>request(t,t.pending)));
   box.append(wait);return;
  }
  const body=el('div','gym-body'),panel=el('section','gym-paper'),w=entry(t);
  rail(t,body);
  if(w||t.selected)detail(t,panel,pet(t,w?w.instanceId:t.selected),w);else select(t,panel);
  const status=el('div','gym-status',t.message||'普通玩家可同时锻炼两只精灵，密使可同时锻炼四只。');
  status.setAttribute('aria-live','polite');
  body.append(panel);box.append(body,status,el('p','gym-notes',w?'试炼之塔每层胜利、每日草地寻宝首奖各得一个锻炼道具。掉落数量与加速幅度为本机配置。':
    '道具 × '+t.data.items.quantity+'　·　四小时档见玩家记录，其他时长与各档经验为本机配置。'));
  const clocks=Array.from(box.querySelectorAll('[data-ready]')).filter(n=>Number(n.dataset.ready)>now(t));
  t.update=()=>{
   if(!t.ask&&clocks.some(n=>Number(n.dataset.ready)<=now(t)))return draw(t);
   clocks.forEach(n=>{n.textContent=time(Number(n.dataset.ready)-now(t));});t.progress?.();
  };
  if(t.ask)confirm(t,box);
 }
 function open(slot){
  const p=profile();if(!home(p)||current&&here(current))return false;
  close();root.BoxGame?.stop?.();root.BoxCompanions?.close?.();root.BoxClassroom?.close?.();
  root.BoxBrewing?.close?.();root.BoxTimedEvents?.close?.();
  const t=current={slot:mat(slot)?slot:0,account:p.account,server:p.server,
   restore:document.activeElement,life:new AbortController(),layer:el('div','gym-overlay')};
  t.layer.id='spiritGym';document.body.append(t.layer);
  for(const type of ['pointerdown','touchstart','click'])t.layer.addEventListener(type,e=>e.stopPropagation());
  t.layer.addEventListener('keydown',e=>{
   e.stopPropagation();
   if(e.key==='Escape'){
    e.preventDefault();if(t.ask){t.ask=null;draw(t);}else close(t);
   }else if(e.key==='Tab'){
    const scope=t.layer.querySelector('.gym-confirm')||t.layer;
    const row=Array.from(scope.querySelectorAll('button:not(:disabled):not([hidden])'));
    const i=row.indexOf(document.activeElement);
    e.preventDefault();row[(i+(e.shiftKey?-1:1)+row.length)%row.length]?.focus();
   }
  });
  t.timer=root.setInterval(()=>{
   if(!here(t))close(t);else if(!t.busy&&t.data&&!t.pending)t.update?.();
  },250);
  request(t);return true;
 }
 root.addEventListener('box:profile',()=>{if(current&&!here(current))close();});
 for(const type of ['box:scenechanged','pagehide','box:logout'])root.addEventListener(type,()=>close());
 root.BoxSpiritGym={open,attach,arrange,close:()=>close(),get visible(){return !!current;}};
})(window);
