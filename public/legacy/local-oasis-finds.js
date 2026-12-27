/* 珊珊环保问答第 12 题。沿用七大大旧货铺的七件道具，点位和次数为本机重温。 */
(function(root){
 'use strict';
 if(root.BoxOasisFinds)return;
 const scene='oasis',path='/api/oasis/finds',period=86400000;
 const names=['可乐铝罐','蹦羊骷髅','长征水壶','沙车飞轮','补丁彩袜','仙人刺球','沙蜥尸骸'];
 const ids=names.map((_,i)=>String(12045+i)),memory=new Map();
 const requestKeys=['action','owner','scene','server','day','id','ticket','confirmed','requestId'];
 const receiptKeys=[...requestKeys,'at','name','quantity','before','after'];
 const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
 const agrees=(x,y,keys)=>keys.every(k=>x[k]===y[k]);
 const nat=n=>Number.isSafeInteger(n)&&n>=0;
 const station=n=>nat(n)&&n>=1&&n<=120;
 const hex=s=>typeof s==='string'&&/^[0-9a-f]{32}$/.test(s);
 const number=id=>hex(id)||typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
 const item=id=>names[ids.indexOf(id)];
 const time=n=>nat(n)&&n<253402272000000;
 const when=n=>new Date(n+28800000).toISOString().slice(0,16).replace('T',' ').replaceAll('-','/');
 function order(r,owner){
  return r?.action==='pickup'&&r.owner===owner&&r.scene===scene&&station(r.server)&&r.confirmed===true&&
   nat(r.day)&&!!item(r.id)&&hex(r.ticket)&&number(r.requestId);
 }
 function receipt(r,owner){
  return exact(r,receiptKeys)&&order(r,owner)&&r.name===item(r.id)&&time(r.at)&&Math.floor(r.at/period)===r.day&&
   r.quantity===1&&nat(r.before)&&r.after===r.before+1&&r.after<=10000;
 }
 function valid(v,owner,server){
  if(!exact(v,['account','scene','server','now','day','resetAt','radius','full','ticket','rows'])||
     v.account!==owner||v.scene!==scene||v.server!==server||!time(v.now)||v.day!==Math.floor(v.now/period)||
     v.resetAt!==(v.day+1)*period||v.radius!==48||typeof v.full!=='boolean'||!hex(v.ticket)||
     !Array.isArray(v.rows)||v.rows.length!==ids.length)return false;
  const seen=new Set();
  return ids.every((id,i)=>{
   const b=v.rows[i],r=b?.picked;
   if(!exact(b,['id','name','price','x','y','held','picked'])||b.id!==id||b.name!==names[i]||b.price!==12||
      !nat(b.x)||b.x<30||b.x>994||!nat(b.y)||b.y<220||b.y>545||!nat(b.held)||
      v.rows.slice(0,i).some(a=>Math.abs(a.x-b.x)<62&&Math.abs(a.y-b.y)<62))return false;
   if(r===null)return true;
   if(!receipt(r,owner)||r.id!==id||r.day!==v.day||seen.has(r.requestId))return false;
   seen.add(r.requestId);return true;
  });
 }
 // 七大大收普通道具行及老背包的两列记录，不把叠放或特殊标记的物品当作旧货。
 function bagMatches(p,v){
  const bag=p?.inventory?.items;
  if(p?.account!==v.account||p.scene!==scene||p.server!==v.server||p.visitOwner||p.visitTeamId!=null||
     !nat(p.revision)||!Array.isArray(bag)||v.full!==(bag.length>=10000))return false;
  const counts=ids.map(()=>0);
  for(const b of bag){
   if(!Array.isArray(b)||!(b.length===2||b.length===3&&b[2]===3)||typeof b[1]!=='string'&&!Number.isSafeInteger(b[1]))continue;
   const i=ids.indexOf(String(b[1]));if(i>=0)counts[i]++;
  }
  return v.rows.every((row,i)=>counts[i]===row.held);
 }
 function verified(d,b,check){
  const {finds:v,receipt:r,profile:p,replayed}=d;
  if(!bagMatches(p,v)||typeof replayed!=='boolean')return false;
  if(r===null)return check&&!replayed&&!v.rows.some(q=>q.picked?.requestId===b.requestId);
  if(!receipt(r,b.owner)||!agrees(r,b,requestKeys)||check&&!replayed)return false;
  const row=v.rows[ids.indexOf(r.id)];
  if(v.day===r.day&&(!row.picked||!agrees(row.picked,r,receiptKeys)))return false;
  return replayed||r.at===v.now&&r.ticket===v.ticket&&r.server===v.server&&r.after===row.held&&
   p.inventory.items.some(i=>Array.isArray(i)&&i.length===3&&i[1]===r.id&&i[0]===r.name&&i[2]===3);
 }
 function nonce(){
  if(root.crypto.randomUUID)return root.crypto.randomUUID();
  return Array.from(root.crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
 }
 function el(tag,cls,caption){
  const n=document.createElement(tag);if(cls)n.className=cls;if(caption!==undefined)n.textContent=caption;return n;
 }
 function picture(id){
  const i=ids.indexOf(id),node=el('i','find-picture');
  node.style.backgroundPosition=[0,100/3,200/3,100][i%4]+'% '+(i<4?0:100)+'%';
  node.setAttribute('aria-hidden','true');return node;
 }
 const errors={
  FORM:'这次拾取没有提交成功。',ROOM:'请回到绿洲，等待站台同步。',STALE:'日期或站台已变，请重读后再捡。',
  FAR:'还没有走到这件旧货旁。请重新点选并等脚步停稳。',TAKEN:'这一件已经捡过了，请查看清单。',
  FULL:'道具背包已满，先腾出一个空位。',CONFLICT:'旧货记录不符，请核对。',DATA:'记录不全，请稍后重读。',PAUSE:'站台正在更新，请稍后再试。'
 };
 const guide='从绿洲回吐哈拉沙漠，去火焰山找七大大，点「卖旧货」。每件 12 盒币。';
 const rule='本机重温 · 每人每种每日可拾 1 件，北京时间 08:00 刷新，换站共用。';
 let mounted=null;
 function mount(){
  mounted?.dispose();
  const map=document.getElementById('mapContainer'),api=root.BoxAPI,get=()=>api?.getProfile?.(),account=get()?.account;
  if(!map||!api||typeof account!=='string'||!/^[1-9]\d{6}$/.test(account)||root.BoxScenes?.current!==scene)return;
  const key='oasis-find:pending:'+account,off=[],field=el('div','oasis-field'),spots=el('div','oasis-spots');
  let disposed=false,view=null,context=null,walk=null,task=null,overlay=null,dialog=null,mode='',timer=0;
  let lastFocus=null,lastRead=0,notice='',pending=memory.get(account);
  const own=()=>!disposed&&root.BoxAPI===api&&get()?.account===account&&root.BoxScenes?.current===scene;
  const clock=()=>root.performance.now();
  function scope(){
   const p=get(),n=root.BoxOnline,r=n?.room;
   return own()&&p.scene===scene&&station(p.server)&&!p.visitOwner&&p.visitTeamId==null&&n?.ready&&
    r?.scene===scene&&r.server===p.server&&!r.owner&&r.teamId==null?p.server+':'+n.sceneEpoch:null;
  }
  const fresh=()=>!!view&&context===scope()&&!!context&&clock()-lastRead<view.resetAt-view.now;
  function store(body){
   pending=body;
   if(body)memory.set(account,body);else memory.delete(account);
   try{
    if(body)root.sessionStorage.setItem(key,JSON.stringify(body));
    else root.sessionStorage.removeItem(key);
   }catch{}
  }
  if(!pending)try{
   const b=JSON.parse(root.sessionStorage.getItem(key));
   if(exact(b,requestKeys)&&order(b,account))pending=b;
  }catch{}
  function listen(target,name,fn,capture=false){
   target.addEventListener(name,fn,capture);off.push(()=>target.removeEventListener(name,fn,capture));
  }
  function button(area,id,label,action,cls=''){
   const b=el('button',cls,label);b.id=id;b.type='button';
   b.addEventListener('click',event=>{
    event.stopPropagation();
    if(!own()||b.disabled||event.detail>1||!(overlay?.contains(b)||field.contains(b)&&!overlay))return;
    action(b);
   });
   area.append(b);return b;
  }
  const info=button(field,'oasisFindsInfo','拾旧货',openList,'find-info scene-hotspot');
  const line=el('span','find-notice');line.setAttribute('role','status');
  field.id='oasisFinds';field.append(spots,line);map.append(field);
  field.addEventListener('pointerdown',e=>e.stopPropagation());
  function paint(){
   if(disposed)return;
   spots.replaceChildren();
   const synced=fresh(),count=synced?view.rows.filter(q=>q.picked).length:0;
   const title=pending?'核对旧货':synced?'拾旧货　'+count+'/7':task?'查看旧货…':context?'重读旧货':'拾旧货 · 等待';
   info.textContent=title;info.setAttribute('aria-label',title);
   line.textContent=walk?'正在走向'+item(walk.id)+'，到达后再确认。':notice;
   line.hidden=!line.textContent;
   if(!synced||pending)return;
   for(const q of view.rows){
    if(q.picked)continue;
    const b=button(spots,'oasisFind'+q.id,'',btn=>go(q.id,btn),'scene-hotspot find-spot');
    b.dataset.id=q.id;b.title='走近'+q.name;b.setAttribute('aria-label',b.title);
    b.style.left=(q.x-31)+'px';b.style.top=(q.y-31)+'px';b.append(picture(q.id));
   }
  }
  function stopWalk(){
   const trip=walk;walk=null;trip?.motion?.cancel?.();
  }
  function abort(){
   const t=task;task=null;t?.controller.abort();
  }
  function close(focus=false){
   const wasOpen=!!overlay;
   if(wasOpen||walk){
    abort();stopWalk();overlay?.remove();overlay=dialog=null;mode='';notice='';paint();
   }
   if(focus&&wasOpen&&own()){
    const target=document.getElementById(lastFocus)||info;target.focus?.({preventScroll:true});
   }
  }
  function dispose(){
   if(disposed)return;disposed=true;
   for(const remove of off)remove();
   root.clearTimeout(timer);abort();stopWalk();overlay?.remove();field.remove();
   if(mounted===unit)mounted=null;
  }
  function panel(step,title){
   mode=step;
   if(!overlay){
    overlay=el('div','oasis-sheet');overlay.id='oasisFindsLayer';
    dialog=el('section','find-dialog');dialog.tabIndex=-1;
    dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-labelledby','oasisFindsTitle');
    overlay.append(dialog);map.append(overlay);
    for(const name of ['pointerdown','click'])overlay.addEventListener(name,event=>event.stopPropagation());
    overlay.addEventListener('keydown',e=>{
     e.stopPropagation();
     if(e.key==='Escape'){e.preventDefault();close(true);return;}
     if(e.key!=='Tab')return;
     const a=[...dialog.querySelectorAll('button')].filter(b=>!b.disabled);
     const i=a.indexOf(document.activeElement);
     e.preventDefault();if(a.length)a[(i<0?(e.shiftKey?a.length-1:0):(i+(e.shiftKey?-1:1)+a.length)%a.length)].focus();
    });
   }
   dialog.replaceChildren();dialog.dataset.page=step;
   const bar=el('header'),h=el('h2','',title);h.id='oasisFindsTitle';
   bar.append(h);
   const b=button(bar,'oasisFindsClose','×',()=>close(true),'find-close');b.setAttribute('aria-label','关闭旧货窗口');
   dialog.append(bar);dialog.focus?.({preventScroll:true});
  }
  function band(text){dialog.append(el('p','find-note',text));}
  function row(){
   const out=el('div','find-actions');dialog.append(out);return out;
  }
  function piece(id,text,small){
   const card=el('div','find-piece'),labels=el('div');
   labels.append(el('h3','',item(id)),el('b','',text),el('span','',small));
   card.append(picture(id),labels);dialog.append(card);
  }
  function list(){
   const count=view.rows.filter(q=>q.picked).length;
   panel('list','绿洲拾旧货　'+count+' / 7');
   band(rule);
   const grid=el('div','find-grid');
   for(const q of view.rows){
    const b=button(grid,'findRow'+q.id,'',()=>q.picked?showReceipt(q.picked):go(q.id,info),'find-row');
    b.append(picture(q.id),el('b','',q.name),el('span','','可卖 '+q.held+' 件'),el('strong','',q.picked?'看回单':'走近'));
    b.dataset.picked=String(!!q.picked);
   }
   dialog.append(grid);
   band(guide);
   const bar=row();button(bar,'findReload','重读清单',openList);
   button(bar,'findBack','回绿洲',()=>close(true),'main');
  }
  function preview(id){
   const q=view.rows[ids.indexOf(id)];
   if(q.picked)return showReceipt(q.picked);
   panel('confirm',view.full?'背包已满':'把这件旧货捡起来吗？');
   piece(id,'可卖 '+q.held+' 件',view.full?'请先为旧货留一个空位。':'确认后，道具背包增加 1 件。');
   band(rule);band('绿洲里这七种旧货可随时捡，不用戴帽。捡拾不计打怪和小家打扫次数。');
   const bar=row();button(bar,'findCancel',view.full?'返回':'先不捡',()=>close(true));
   if(!view.full)button(bar,'findAccept','确认拾取',()=>submit(id),'main');
  }
  function showReceipt(r,justPicked=false){
   panel('receipt',justPicked?'这件已放入背包':r.day===view.day?'今日拾取回单':'找到了原来的回单');
   const held=view.rows[ids.indexOf(r.id)].held;
   piece(r.id,'拾取时 '+r.before+' → '+r.after+' 件　·　现可卖 '+held+' 件',
     '第 '+r.server+' 站　'+when(r.at)+' 北京时间');
   band('背包 → 道具 → 普通。卖出不会恢复当天次数。');band(guide);
   const bar=row();button(bar,'findList','查看清单',openList);
   button(bar,'findBack','回绿洲',()=>close(true),'main');
  }
  function problem(reason,missing=false){
   panel('problem',pending?'核对这次拾取':'绿洲拾旧货');
   if(pending)piece(pending.id,'第 '+pending.server+' 站的申请','只查原单，不会自动补捡。');
   band(reason);
   const bar=row();button(bar,'findBack','回绿洲',()=>close(true));
   if(missing)button(bar,'findFresh','重读清单',()=>{store(null);openList();});
   if(pending)button(bar,'findCheck','只查原单',()=>request('check'),'main');
   else button(bar,'findReload','重读清单',openList,'main');
  }

  function openList(){
   root.BoxGame?.closePanels?.();root.BoxGame?.stop?.();
   lastFocus=info.id;
   if(pending)return problem('上次的回信还未核对。');
   if(!scope())return problem(errors.ROOM);
   void request('list');
  }
  function go(id,origin){
   if(pending||!fresh())return openList();
   if(walk?.id===id)return;
   lastFocus=origin.id;
   const q=view.rows[ids.indexOf(id)];
   if(q.picked)return showReceipt(q.picked);
   root.BoxGame.closePanels();
   const token=walk={id,scope:scope(),day:view.day};
   const same=()=>walk===token&&context===token.scope&&scope()===context&&own();
   notice='';paint();
   token.motion=root.BoxGame.moveTo(q.x-25,q.y-65,false,{onArrival:async()=>{
    if(!same()||token.checking)return;
    token.checking=true;
    let synced=false;
    try{synced=await root.BoxOnline.flushMovement({wait:true});}catch{}
    if(!same())return;
    walk=null;paint();
    if(!synced)return problem('脚步未同步，请重新点选这件旧货。');
    // 背包可能刚有风沙怪掉落。走到实物后重读，仍需本人确认。
    void request('prepare',token);
   }});
   if(!token.motion&&same()&&!token.checking){
    walk=null;notice='没能走到，请再点一次。';paint();
   }
  }
  function submit(id){
   if(!fresh()||pending||task||view.full||view.rows[ids.indexOf(id)].picked)return openList();
   let requestId;
   try{requestId=nonce();}catch{}
   if(!number(requestId))return problem('本次未能创建单号。请稍后重试。');
   store({action:'pickup',owner:account,scene,server:view.server,day:view.day,id,ticket:view.ticket,confirmed:true,requestId});
   void request('pickup');
  }
  function clearView(){
   root.clearTimeout(timer);view=null;notice='';
  }
  function expire(){
   if(!view||!own())return;
   if(scope()!==context)return sync();
   if(fresh())return schedule();
   if(task)return;
   stopWalk();clearView();paint();
   if(overlay&&mode!=='receipt'&&!pending)return problem('已到北京时间 08:00，请重读新一天的清单。');
   if(!pending&&scope())void request('map');
  }
  function schedule(){
   root.clearTimeout(timer);
   timer=root.setTimeout(expire,Math.max(10,view.resetAt-view.now-(clock()-lastRead)));
  }
  function failed(silent,msg){
   clearView();notice=silent?'旧货未同步。点上方牌子重读。':'';paint();
   if(!silent)problem(msg);
  }
  async function request(kind,trip){
   if(!own())return;
   const current=scope(),silent=kind==='map',write=kind==='pickup'||kind==='check';
   if(!current||current!==context){
    if(!silent)problem(errors.ROOM);
    sync();return;
   }
   if(write&&!pending)return;
   abort();
   const op=task={kind,controller:new AbortController()};
   const body=kind==='check'?{action:'check',requestId:pending.requestId}:write?pending:null;
   if(!silent){
    panel('wait',write?'正在核对…':'查看绿洲旧货…');
    band(write?'关窗后可点「核对旧货」查看结果。':'只查看，不会自动拾取。');
   }
   notice='';paint();
   let d,error;
   try{
    d=await api.request(path+(write?'/action':''),{adoptProfile:false,signal:op.controller.signal,
      ...(write?{method:'POST',body}:{})});
   }catch(e){error=e;}
   if(op!==task)return;
   task=null;
   if(!own())return dispose();
   if(scope()!==current)return sync();
   if(error){
    const prefix='OASIS_FIND_',code=typeof error.code==='string'&&error.code.startsWith(prefix)?error.code.slice(prefix.length):'';
    const known=Object.hasOwn(errors,code);
    if(kind==='pickup'&&known&&(error.status===400||error.status===409))store(null);
    return failed(silent,known?errors[code]:'未收到完整回信。请等站台连接后再核对。');
   }
   if(!exact(d,write?['finds','profile','receipt','replayed']:['finds'])||!valid(d.finds,account,get().server)||
      write&&!verified(d,pending,kind==='check'))return failed(silent,'回信与旧货或背包记录不符。请重新核对。');
   view=d.finds;lastRead=clock();schedule();
   if(write){
    const matched=d.receipt;
    // 核单读回最新背包。旧单的 after 只作历史展示，绝不据此回写。
    if(d.profile.revision>=get().revision)api.adopt(d.profile);
    if(!own()||current!==scope())return sync();
    if(!matched){
     paint();return problem('暂未查到这笔拾取。如有迟到的回信，以重读后的清单为准。',true);
    }
    store(null);paint();return showReceipt(matched,!d.replayed);
   }
   paint();
   if(kind==='list')list();
   if(kind==='prepare'){
    if(trip.day!==view.day)return problem('拾取日期已变。请先重读清单，再选一次旧货。');
    preview(trip.id);
   }
  }
  function sync(){
   if(disposed)return;
   if(!own())return dispose();
   const next=scope();
   if(next===context)return;
   const showing=!!overlay;
   close();abort();clearView();context=next;paint();
   if(showing)problem(next?'站台已变化，请重新核对。':errors.ROOM);
   if(next&&!pending&&!showing)void request('map');
  }
  function interrupt(e){
   if(!walk||field.contains(e.target))return;
   if(e.type==='pointerdown'||['ArrowLeft','ArrowUp','ArrowDown','ArrowRight','w','a','s','d','Escape'].includes(e.key)){
    stopWalk();paint();
   }
  }
  const unit={dispose,close,get visible(){return !!overlay;}};
  mounted=unit;
  for(const e of ['box:room-ready','box:online-count','box:profile'])listen(root,e,sync);
  for(const e of ['box:logout','pagehide'])listen(root,e,dispose);
  listen(document,'pointerdown',interrupt,true);listen(document,'keydown',interrupt,true);
  listen(document,'visibilitychange',()=>{if(!document.hidden){sync();if(view&&!fresh())expire();}});
  // applyScene 早于房间同步。等本次入场的账号、地图与站台都吻合再读。
  paint();Promise.resolve().then(sync);
  return dispose;
 }
 root.BoxOasisFinds=Object.freeze({mount,close:()=>mounted?.close(),get visible(){return !!mounted?.visible;}});
})(window);
