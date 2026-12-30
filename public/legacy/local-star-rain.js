/* Star rain, July–August 2013. The two maps share a server clock and one
 * collection. Registration is inert until the map has actually been entered. */
(function(root){
 'use strict';
 if(root.BoxStarRain)return;
 const names={'4':'巴拉布城东','5':'妞妞小庄',square:'盒子广场'};
 const pins={'4':'eastStarRain','5':'villageStarRain',square:'starHatStand'};
 const points={'4':[[191,120],[281,116],[581,135],[849,138],[980,322]],
               '5':[[231,137],[451,124],[667,145],[679,425],[270,502]]};
 const hats=['10369','10370'],titles=['奶泡泡盒帽','嘎嘎的盒帽'];
 const star='UI/item/yellowStar.svg',clock=()=>performance.now();
 const api=()=>root.BoxAPI,profile=()=>api()?.getProfile?.();
 const integer=n=>Number.isSafeInteger(n)&&n>=0;
 const ticket=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
 const day=t=>Math.floor((t+8*3600000)/86400000);
 const rows=p=>p?.inventory?.items?.filter(r=>r[1]==='yellowStar')||[];
 const owns=(p,id)=>p?.inventory?.caps?.some(r=>r[0]===id);
 const time=t=>new Date(t+8*3600000).toISOString().slice(11,16);
 let active;
 function node(tag,cls='',text){
  const el=document.createElement(tag);
  if(cls)el.className=cls;
  if(text!==undefined)el.textContent=text;
  return el;
 }
 function image(src,cls=''){
  const el=node('img',cls);el.src=src;el.alt='';el.draggable=false;return el;
 }
 function stop(el){
  for(const kind of ['pointerdown','mousedown','touchstart','click','dblclick'])
   el.addEventListener(kind,e=>e.stopPropagation());
 }
 function current(t){
  return active===t&&t&&profile()?.account===t.account&&profile().server===t.server&&root.BoxScenes.current===t.scene;
 }
 function click(t,label,fn,cls='',disabled=false){
  const b=node('button',cls,label);b.type='button';b.disabled=disabled;
  b.addEventListener('click',e=>{
   e.stopPropagation();
   if(current(t)&&b.isConnected&&!b.disabled)fn();
  });
  return b;
 }
 function validReceipt(r){
  return !!r&&typeof r.requestId==='string'&&ticket(r.ticket)&&integer(r.before)&&integer(r.after)&&
   integer(r.server)&&r.server>0&&integer(r.at)&&r.before+r.delta===r.after&&(
    r.action==='pick'&&['4','5'].includes(r.scene)&&r.delta===1&&integer(r.spot)&&r.spot<5&&
     integer(r.wave)&&r.wave<=r.at&&r.at<r.wave+12000||
    r.action==='exchange'&&r.scene==='square'&&hats.includes(r.item)&&r.confirmed===true&&r.balance===r.before&&r.delta===-100);
 }
 function valid(t,r){
  if(!r||r.account!==t.account||r.scene!==t.scene||r.server!==t.server||!integer(r.time)||!integer(r.next)||r.next<=r.time||
     !integer(r.balance)||r.balance>1000000||!integer(r.revision)||typeof r.season!=='boolean'||
     r.last!==undefined&&!validReceipt(r.last)||!Array.isArray(r.offers)||r.offers.length!==hats.length)return false;
  if(!r.offers.every((o,i)=>o?.item===hats[i]&&o.name===titles[i]&&o.price===100&&
    typeof o.owned==='boolean'&&typeof o.listed==='boolean'&&
    (!o.receipt||validReceipt(o.receipt)&&o.receipt.action==='exchange'&&o.receipt.item===o.item)&&
    (r.scene==='square'&&!o.owned&&!o.listed&&!o.receipt&&r.balance>=o.price?ticket(o.ticket):o.ticket===undefined)))return false;
  if(r.wave===undefined)return r.start===undefined&&r.drops===undefined&&r.expires===undefined;
  if(!integer(r.start)||!integer(r.wave)||r.end!==r.start+3600000||r.start>r.wave||r.wave>r.time||
     r.time>=r.wave+12000||r.time>=r.end)return false;
  if(t.scene==='square')return r.drops===undefined;
  return r.expires===r.wave+12000&&Array.isArray(r.drops)&&r.drops.length===5&&r.drops.every((d,i)=>
   d?.spot===i&&(d.receipt?validReceipt(d.receipt)&&d.receipt.action==='pick'&&d.receipt.spot===i&&
    d.receipt.wave===r.wave&&d.ticket===undefined:ticket(d.ticket)));
 }
 function matches(body,r){
  return validReceipt(r)&&Object.keys(body).every(k=>body[k]===r[k]);
 }
 function synced(t,p,r){
  return p?.account===t.account&&p.server===t.server&&p.scene===t.scene&&integer(p.revision)&&p.revision>=r.revision&&
   rows(p).length===(r.balance?1:0)&&(rows(p)[0]?.[3]??0)===r.balance&&
   r.offers.every(o=>owns(p,o.item)===o.owned);
 }
 function latest(r,q){
  return q.action==='exchange'?r.offers.find(o=>o.item===q.item)?.receipt:
   r.wave===q.wave?r.drops?.[q.spot]?.receipt:r.last;
 }
 function close(t=active){
  if(!t?.layer)return;
  t.layer.remove();t.layer=null;t.ask=null;
  if(t.scene==='square')clearTimeout(t.timer);
  if(t.returnTo?.isConnected)t.returnTo.focus();
  t.returnTo=null;
 }
 function dispose(t){
  if(t!==active)return;
  active=null;close(t);t.life.abort();
  clearTimeout(t.timer);clearTimeout(t.fade);
  t.field?.remove();t.alert?.remove();
 }
 const remaining=(t,r)=>r.expires-r.time-(clock()-t.received);
 function later(t,ms){
  clearTimeout(t.timer);
  t.timer=setTimeout(()=>{
   if(!current(t))return;
   if(document.hidden){t.hidden=true;return;}
   if(t.busy||t.pending||t.ask)return;
   read(t);
  },Math.max(100,ms));
 }
 function announce(t,text,problem=false){
  t.note=text;t.error=problem;
  clearTimeout(t.fade);
  if(t.layer||!text){t.alert.hidden=true;return;}
  t.alert.textContent=text;t.alert.hidden=false;
  if(!problem)t.fade=setTimeout(()=>{t.alert.hidden=true;},1850);
 }
 function paintField(t){
  const r=t.rain;
  t.pin.dataset.raining=r?.drops?'yes':'no';
  t.pin.dataset.total=r?String(r.balance):'';
  t.pin.textContent=t.scene==='square'?'盒帽兑换':r?.drops?'摘星星':'星星雨';
  if(!t.field)return;
  if(!r?.drops||t.pending||remaining(t,r)<=0){
   t.field.replaceChildren();t.wave=null;return;
  }
  if(t.wave!==r.wave){
   t.field.replaceChildren();t.wave=r.wave;
   for(const d of r.drops){
    if(d.receipt)continue;
    const b=click(t,'',()=>pick(t,r.wave,d.spot),'star-drop');
    b.dataset.spot=d.spot;b.setAttribute('aria-label','拾取黄星星 '+(d.spot+1));
    const [x,y]=points[t.scene][d.spot];
    b.style.left=(x-38)+'px';b.style.top=(y-38)+'px';
    b.style.setProperty('--fall',(-y-50)+'px');
    b.style.setProperty('--delay',Math.max(0,Math.round(d.spot*310-(r.time-r.wave)))+'ms');
    if(r.time-r.wave>3200)b.classList.add('landed');
    b.append(image(star));stop(b);t.field.append(b);
   }
  }
  for(const el of Array.from(t.field.children)){
   if(r.drops[Number(el.dataset.spot)].receipt)el.remove();else el.disabled=t.busy;
  }
 }
 async function read(t,tries=0){
  if(!current(t)||t.busy)return;
  t.busy=true;clearTimeout(t.timer);
  if(t.layer&&!t.rain&&!t.pending)draw(t);
  let again=0;
  try{
   const {rain:r}=await api().request('/api/star-rain',{adoptProfile:false,signal:t.life.signal});
   if(!current(t))return;
   if(!valid(t,r))throw Error('星星雨记录有变化，请重读。');
   t.received=clock();
   if(t.pending||(rows(profile())[0]?.[3]??0)!==r.balance||
      r.offers.some(o=>o.owned!==owns(profile(),o.item))){
    const {profile:p}=await api().request('/api/session',{adoptProfile:false,signal:t.life.signal});
    if(!current(t))return;
    if(!synced(t,p,r))throw Error('背包有变化，请重新核对。');
    api().adopt(p);
   }
   if(!current(t))return;
   t.rain=r;t.error=false;t.note='';
   if(t.pending){
    const q=t.pending,row=latest(r,q);
    t.pending=null;
    if(matches(q,row))saved(t,row);
    else announce(t,'已重读背包，未核实这笔操作。没有再次提交。',true);
   }
  }catch(e){
   if(!current(t))return;
   t.rain=null;
   if(tries<5&&(e.code==='STAR_RAIN_ROOM'||!tries))again=300+tries*240;
   else announce(t,e.message||'请重读黄星星记录。',true);
  }finally{
   t.busy=false;
   if(current(t)){
    paintField(t);draw(t);
    if(again)t.timer=setTimeout(()=>read(t,tries+1),again);
    else schedule(t);
   }
  }
 }
 function schedule(t){
  const r=t.rain;
  if(!r||t.pending)return;
  if(t.scene!=='square')later(t,(r.expires??r.next)-r.time-(clock()-t.received)+80);
  else if(t.layer&&!t.ask)later(t,(r.end??r.next)-r.time-(clock()-t.received)+80);
 }
 function saved(t,r){
  if(r.action==='pick')announce(t,'黄星星 +1　已收集 '+t.rain.balance+' 颗');
  else{
   announce(t,'已兑换到'+titles[hats.indexOf(r.item)]+'，请到背包试戴。');
  }
 }
 async function write(t,body){
  if(t.busy||t.pending||!current(t))return;
  t.busy=true;clearTimeout(t.timer);
  t.ask=null;t.note='';t.error=false;paintField(t);draw(t);
  try{
   const result=await api().request('/api/star-rain/action',{method:'POST',body,adoptProfile:false,signal:t.life.signal});
   if(!current(t))return;
   const {rain:r,receipt,profile:p,replayed}=result;
   if(!valid(t,r)||!matches(body,receipt)||typeof replayed!=='boolean'||!synced(t,p,r)||
     !replayed&&(receipt.after!==r.balance||!matches(body,r.last)||!matches(body,latest(r,body)))||
     body.action==='exchange'&&!owns(p,body.item))throw Error('回单需要核对。');
   api().adopt(p);
   if(!current(t))return;
   t.received=clock();t.rain=r;saved(t,receipt);
  }catch(e){
   if(!current(t))return;
   t.rain=null;
   if(!e.status||e.status>=500||e.status===408){
    t.pending=body;announce(t,'回单尚未收到，点摊位核对记录。',true);
   }else announce(t,e.message||'请重读星星雨。',true);
   if(!t.layer)open(false);
  }finally{
   t.busy=false;
   if(current(t)){paintField(t);draw(t);schedule(t);}
  }
 }
 function order(t,action,ticket){
  return {action,ticket,requestId:root.crypto.randomUUID(),scene:t.scene,server:t.server};
 }
 function pick(t,wave,spot){
  if(t.layer||t.busy||t.pending||t.rain?.wave!==wave)return;
  if(remaining(t,t.rain)<=0)return read(t);
  const drop=t.rain.drops[spot];
  if(!drop.ticket)return;
  root.BoxGame.stop();
  write(t,{...order(t,'pick',drop.ticket),spot,wave});
 }
 function bag(t,id){
  close(t);root.BoxGame.handbookAction('inventory');
  root.queueMicrotask(()=>{
   if(!current(t)||t.layer)return;
   if(id)root.BoxInventory.locateHat([id]);else root.BoxInventory.locateItem('yellowStar');
  });
 }
 function card(t,o){
  const c=node('article','rain-hat');
  c.append(image('UI/star-rain/'+o.item+'-0.svg'),node('h3','',o.name),node('p','','100 颗黄星星'));
  const label=o.owned?'去试戴':o.listed?'寄售中':o.receipt?'已兑换':!o.ticket?'还差 '+(100-t.rain.balance)+' 颗':'兑换盒帽';
  const b=click(t,label,()=>{
   if(o.owned)return bag(t,o.item);
   if(!o.ticket||t.busy||t.pending||!t.rain.offers.includes(o))return;
   t.ask=o;draw(t);
  },o.owned?'rain-owned':'rain-gold',t.busy||!o.owned&&!o.ticket);
  b.setAttribute('aria-label',label+' · '+o.name);
  c.append(b);return c;
 }
 function forecast(t,body){
  const r=t.rain,shop=t.scene==='square';
  const p=node('div','rain-info');
  p.append(image('UI/star-rain/cloud.svg'),node('h3','',r.drops?'星星雨来啦！':'星星雨预报'));
  p.append(node('p','','16:00–17:00　19:00–20:00'),
   node('p','',r.start!==undefined?'本场 '+time(r.end)+' 结束，点落下的星星拾取。':
    (day(r.next)>day(r.time)?'明天 ':'下一场 ')+time(r.next)+' 开始，记得来摘星星！'));
  body.append(p);
  if(shop){
   const list=node('div','rain-shelf');
   for(const row of r.offers)list.append(card(t,row));
   body.append(list);
  }else{
   const guide=node('div','rain-guide');
   guide.append(node('h3','','在'+names[t.scene]+'收集黄星星'),
    node('p','','每颗星星只能捡一次，去另一张地图也算同一场。'),
    node('p','','收集 100 颗，到盒子广场兑换一顶盒帽。'));
   if(r.drops){
    const n=r.drops.filter(d=>d.receipt).length;
    const row=node('div','rain-progress');
    for(let i=0;i<5;i++)row.append(image(star,i<n?'':'empty'));
    row.append(node('span','',n===5?'本阵收齐，稍等下一阵。':'这一阵已摘 '+n+' 颗'));
    guide.append(row);
   }
   body.append(guide);
  }
 }
 function draw(t){
  if(!t.layer)return;
  const r=t.rain,box=node('section','rain-panel'),shop=t.scene==='square';
  const h=shop?'盒帽兑换中心':'摘星星';
  box.setAttribute('role','dialog');box.setAttribute('aria-label',h);
  box.setAttribute('aria-modal','true');box.tabIndex=-1;
  const head=node('header');
  const x=click(t,'×',()=>close(t),'rain-close');
  x.setAttribute('aria-label','关闭星星雨');
  const count=click(t,'黄星星 '+(r?r.balance:'…'),()=>bag(t),'rain-count',!r?.balance||t.busy||!!t.ask);
  count.prepend(image(star));count.title='在背包里查看';
  head.append(count,node('h2','',h),x);box.append(head);
  const body=node('div','rain-body'),buttons=node('footer');
  const message=node('div','rain-note'+(t.error?' rain-error':''),t.note);
  message.setAttribute('role',t.error?'alert':'status');
  if(t.busy&&!r){
   body.append(node('h3','rain-wait',t.pending?'正在核对记录…':'正在查看黄星星…'));
  }else if(!r||t.pending){
   body.append(image('UI/star-rain/cloud.svg','rain-read'),node('h3','',t.pending?'请核对黄星星记录':'暂时没有读到预报'),
    node('p','',t.pending?'只查原单和背包，不会再次提交。':'请等人物进入场景后重试。'));
   buttons.append(click(t,t.pending?'核对记录':'重新读取',()=>read(t),'rain-gold'));
  }else if(t.ask){
   const o=t.ask;
   const prompt=node('div','rain-confirm');
   prompt.append(image('UI/star-rain/'+o.item+'-0.svg'),node('h3','','确定兑换「'+o.name+'」吗？'),
    node('p','','花费 100 颗黄星星　剩余 '+(r.balance-100)+' 颗'),node('p','','也可到书屋或咖啡馆二楼找柠檬娃娃免费领。'));
   body.append(prompt);
   buttons.append(click(t,'再想想',()=>{t.ask=null;draw(t);schedule(t);}),
    click(t,'确认兑换',()=>{
     if(t.ask!==o||!o.ticket||t.rain!==r)return;
     write(t,{...order(t,'exchange',o.ticket),item:o.item,balance:r.balance,confirmed:true});
    },'rain-gold'));
  }else{
   forecast(t,body);
   for(const id of ['4','5','square']){
    if(id===t.scene)continue;
    const label=id==='square'?'去盒帽兑换':'去'+names[id];
    buttons.append(click(t,label,()=>root.BoxGame.visitStarRain(id),'',t.busy));
   }
   if(!shop)buttons.append(click(t,r.drops?'继续摘星星':'返回场景',()=>close(t),'rain-gold',t.busy));
   if(!t.note)message.textContent=shop?'本机重温 · 书屋和咖啡馆二楼还可免费领这两顶帽子。':r.season?'暑期重温 · 北京时间 · 黄星星与龙虎星星分别收集':
     '本机每日重温 · 北京时间 · 黄星星与龙虎星星分别收集';
  }
  box.append(body,message,buttons);
  t.layer.replaceChildren(box);
  (t.ask?buttons.firstElementChild:box)?.focus();
 }
 function open(refresh=true){
  const t=active;
  if(!current(t))return false;
  if(t.layer)return true;
  root.BoxGame.stop();t.alert.hidden=true;
  t.returnTo=document.activeElement;t.layer=node('div');t.layer.id='starRainPanel';stop(t.layer);
  t.layer.addEventListener('keydown',e=>{
   e.stopPropagation();
   if(e.key==='Escape'){
    e.preventDefault();
    if(t.ask){t.ask=null;draw(t);schedule(t);}else close(t);
   }
   if(e.key==='Tab'){
    const all=Array.from(t.layer.querySelectorAll('button:enabled'));
    const i=all.indexOf(document.activeElement);e.preventDefault();
    all[i<0?(e.shiftKey?all.length-1:0):(i+all.length+(e.shiftKey?-1:1))%all.length]?.focus();
   }
  });
  document.body.append(t.layer);
  draw(t);
  if(refresh&&!t.pending&&!t.busy)read(t);
  return true;
 }
 function mount(scene){
  if(active)dispose(active);
  const pin=document.getElementById(pins[scene]),p=profile(),map=document.getElementById('mapContainer');
  if(!pin||!p?.account||!map)return;
  const t=active={scene,account:p.account,server:p.server,pin,life:new AbortController(),note:'',busy:false};
  t.alert=node('div','rain-toast');t.alert.hidden=true;t.alert.setAttribute('role','status');map.append(t.alert);
  if(scene!=='square'){
   t.field=node('div','rain-field');map.append(t.field);
  }
  t.timer=setTimeout(()=>read(t),180);
  return ()=>dispose(t);
 }
 root.addEventListener('box:profile',()=>{
  if(active&&!current(active))dispose(active);
 });
 document.addEventListener('visibilitychange',()=>{
  const t=active;
  if(!document.hidden&&t?.hidden&&current(t)){
   t.hidden=false;if(!t.pending&&!t.busy&&!t.ask)read(t);
  }
 });
 for(const name of ['pagehide','box:logout'])root.addEventListener(name,()=>{if(active)dispose(active);});
 root.BoxStarRain={mount,open,close:()=>close(),get visible(){return !!active?.layer;}};
})(window);
