/* BOX乐园 · 奶泡泡。Artwork, placement and one-per-account replay
   are local. Both items share the regular spirit medicine inventory. */
(function(root){
 'use strict';
 const url='/api/spirits/sundaes';
 const catalog=[['mousse','又一喜慕丝',70],['kaleidoscope','又一喜万花筒',80]];
 const number=n=>Number.isSafeInteger(n)&&n>=0;
 const profile=()=>root.BoxAPI?.getProfile?.();
 const same=(t,p)=>!!p&&t.account===p.account&&p.server===t.server&&p.scene==='2'&&!p.visitOwner&&!p.visitTeamId;
 const park=()=>root.BoxScenes?.current==='2'&&!root.BoxScenes?.loading;
 let view;
 const current=t=>t===view&&park()&&same(t,profile());
 function valid(t,data,body){
  const {sundaes:s,profile:p,receipt:r,serverTime:now}=data||{};
  if(!same(t,s)||!same(t,p)||!number(now)||!number(p.revision)||p.revision<profile().revision||
     s.version!==1||!Array.isArray(s.items)||s.items.length!==2)return false;
  const used=new Set();
  for(const [i,[id,name,effect]] of catalog.entries()){
   const item=s.items[i],a=item?.receipt;
   if(!item||item.id!==id||item.name!==name||item.hp!==effect||item.mp!==effect||!number(item.stock)||
      item.claimed!==(a!==null))return false;
   if(!item.claimed)continue;
   if(!a||a.scene!=='2'||!number(a.server)||!a.server||a.version!==1||a.cost!==0||a.id!==id||a.quantity!==1||
      !number(a.at)||a.at>now||!number(a.before)||!number(a.after)||a.after!==a.before+1||
      typeof a.requestId!=='string'||!a.requestId||used.has(a.requestId))return false;
   used.add(a.requestId);
  }
  if(!body)return true;
  const item=s.items.find(row=>row.id===body.id);
  return item?.claimed&&r&&r.requestId===body.requestId&&r.server===t.server&&r.id===body.id&&
    JSON.stringify(r)===JSON.stringify(item.receipt)&&(data.replayed===true||data.replayed===false&&item.stock===r.after);
 }
 const el=(tag,cls,label)=>{
  const e=document.createElement(tag);e.className=cls;if(label!==undefined)e.textContent=label;return e;
 };
 function close(t=view){
  if(!t||view!==t)return;
  view=null;t.life.abort();t.layer.remove();
  if(t.returnTo?.isConnected)t.returnTo.focus?.({preventScroll:true});
 }
 function button(t,cls,text,fn,disabled=false){
  const b=el('button',cls,text);b.type='button';b.disabled=disabled;
  b.addEventListener('click',()=>{if(current(t)&&b.isConnected&&!b.disabled)fn();});
  return b;
 }
 async function read(t,body){
  if(t.busy||!current(t))return;
  t.busy=true;t.pending=body;t.ask=null;t.notice='';draw(t);
  try{
   if(!body&&root.BoxOnline?.ensureSceneProfile)
    await root.BoxOnline.ensureSceneProfile({isCurrent:()=>current(t),timeoutMs:5000});
   if(!current(t))return;
   const result=await root.BoxAPI.request(url+(body?'/action':''),{method:body?'POST':'GET',body,
    signal:t.life.signal,adoptProfile:false});
   if(!current(t))return;
   if(!valid(t,result,body))throw Error('领取记录暂时对不上，请重读。');
   t.items=result.sundaes.items;t.pending=null;
   if(body){
    const r=result.receipt,item=t.items.find(a=>a.id===r.id);
    t.notice=(result.replayed?'原领取记录　':'已领到 ')+item.name+'　'+r.before+' → '+r.after+' 份';
   }
   root.BoxAPI.adopt(result.profile);
  }catch(e){
   if(!current(t))return;
   if(body&&(!e.status||e.status>=500||e.status===408||e.status===429)){
    t.notice='暂时没收到领取结果，可按原编号查收。';
   }else{
    t.pending=null;t.notice=e.message||'暂时读不到领取记录。';
   }
   t.items=null;
  }finally{t.busy=false;if(current(t))draw(t);}
 }
 function locate(t,id){
  const bag=profile()?.inventory?.spirits?.some(s=>s.location==='bag');
  close(t);
  if(bag)return root.BoxCompanions.openMedicines(id);
  root.BoxGame.handbookAction('inventory');
  root.queueMicrotask(()=>{
   if(!view&&park()&&same(t,profile()))root.BoxInventory?.locateMedicine?.(id);
  });
 }
 function draw(t){
  const box=el('section','sundae-window');
  box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-label','精灵雪糕铺');
  const exit=button(t,'sundae-close','×',()=>close(t));exit.setAttribute('aria-label','关闭雪糕铺');
  box.append(el('h2','','精灵雪糕铺'),exit,el('p','sundae-stamp','BOX 乐园　·　2012 年 7 月 12 日至 10 月 3 日'));
  if(!t.items||t.busy){
   const msg=el('p','sundae-hint',t.busy?'正在核对背包…':t.notice);msg.setAttribute('role','status');box.append(msg);
   if(!t.busy)box.append(button(t,'sundae-read',t.pending?'查收原回执':'重新读取',()=>read(t,t.pending)));
  }else{
   const rows=el('div','sundae-case');
   for(const item of t.items){
    const {id,name,claimed,stock}=item;
    const card=el('section','sundae-card'),img=el('img','sundae-art');
    card.dataset.treat=id;
    img.src='/legacy/UI/spirit-learning/'+id+'.svg';img.alt='';img.draggable=false;
    const tag=el('span','sundae-tag',claimed?'已领过':'免费');
    card.append(tag,img,el('h3','',name),el('p','sundae-effect','体力 +'+item.hp+'　魔法 +'+item.mp));
    if(t.ask===item){
     const ops=el('div','sundae-confirm');
     ops.append(button(t,'sundae-no','再想想',()=>{t.ask=null;draw(t);}),
      button(t,'sundae-yes','确认领取',()=>read(t,{version:1,requestId:root.crypto.randomUUID(),server:t.server,
       action:'claim',confirmed:true,id})));
     card.append(ops);
    }else{
     const b=button(t,claimed?'sundae-bag':'sundae-claim',claimed?(stock?'查看背包 · '+stock+' 份':'已用完'):'免费领取',()=>{
      if(claimed)return locate(t,id);
      t.ask=item;draw(t);
     },!!t.ask||claimed&&!stock);
     b.setAttribute('aria-label',claimed?(stock?'查看':'已用完')+name:'免费领取'+name);
     card.append(b);
    }
    rows.append(card);
   }
   const caption=t.ask?'把一份'+t.ask.name+'放进背包？不会自动使用。':
    t.notice||'雪糕能同时恢复体力和魔法，最多补到精灵自己的上限。';
   const status=el('p','sundae-note',caption);status.setAttribute('role','status');
   box.append(rows,status);
  }
  box.append(el('small','sundae-local','历史活动回看　·　复原版每个账号每种限领一份'));
  t.layer.replaceChildren(box);
  (box.querySelector('.sundae-no')||box.querySelector('.sundae-read')||exit).focus({preventScroll:true});
 }
 function open(){
  const p=profile();
  if(!p?.account||!park()||p.scene!=='2'||p.visitOwner||p.visitTeamId||view&&current(view))return false;
  close();root.BoxGame?.stop?.();
  const t=view={account:p.account,server:p.server,life:new AbortController(),returnTo:document.activeElement,
   layer:el('div','sundae-layer')};
  t.layer.id='spiritSundaes';
  for(const kind of ['pointerdown','touchstart','click'])t.layer.addEventListener(kind,e=>e.stopPropagation());
  t.layer.addEventListener('keydown',e=>{
   e.stopPropagation();
   if(e.key==='Escape'){
    e.preventDefault();
    if(t.ask){t.ask=null;draw(t);}else close(t);
   }
   if(e.key==='Tab'){
    e.preventDefault();
    const all=Array.from(t.layer.querySelectorAll('button:not(:disabled)'));
    const i=all.indexOf(document.activeElement);
    all[(i+all.length+(e.shiftKey?-1:1))%all.length]?.focus();
   }
  });
  document.body.append(t.layer);read(t);return true;
 }
 root.addEventListener('box:profile',()=>{if(view&&!current(view))close();});
 for(const name of ['box:scenechanged','pagehide','box:logout'])root.addEventListener(name,()=>close());
 root.BoxSundaes={open,close:()=>close(),get visible(){return !!view;}};
})(window);
