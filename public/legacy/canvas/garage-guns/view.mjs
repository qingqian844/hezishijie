import {fromStorage,validReply} from './orders.mjs?v=video-784';

const memo=new Map();
let active=null;
// A separate desk keeps the old free palette and the one-shot warehouse
// independent. Buying never chooses a car, fitting never spends crystals.
export function openGuns({root,owner,server,instanceId,here,market}){
 if(!here())return;
 active?.();
 const doc=root.document,service=root.BoxCrystals,growth=root.BoxGarageGrowth,entry=root.BoxGarageEntry;
 const node=(tag,cls='',value='')=>{
  const el=doc.createElement(tag);el.className=cls;el.textContent=String(value);return el;
 };
 const host=doc.querySelector('#mapContainer')||doc.body,layer=node('div'),panel=node('section');
 const key='garage-gun-market-v1/'+owner,exchangeOwner={},previous=doc.activeElement;
 let result=null,tab=instanceId?'stock':'shop',shade='cocoa',chosen='',number=0;
 let confirmation=null,pending=null,receipt=null,missing=false,busy=false,warning='',exchanging=false;
 let controller=null;
 const readStored=()=>{
  let raw=memo.get(key);
  try{raw=root.sessionStorage.getItem(key)||raw;}catch{}
  return fromStorage(raw,owner);
 };
 const store=b=>{
  pending=b;
  const raw=JSON.stringify(b);
  if(b)memo.set(key,raw);else memo.delete(key);
  try{if(b)root.sessionStorage.setItem(key,raw);else root.sessionStorage.removeItem(key);}catch{}
 };
 const live=()=>active===close&&layer.isConnected&&here();
 const choice=kind=>result.guns.paints.find(p=>p.id===kind);
 const name=id=>id==='wild'?'百变':choice(id)?.name||'原画';
 const unit=id=>result.guns.inventory.find(row=>row.kind===id);
 const total=()=>result.guns.inventory.reduce((sum,u)=>sum+u.quantity,0);
 const current=()=>result.garage.cars[number-1];
 const stop=event=>event.stopPropagation();
 function button(label,fn,cls='',off=false){
  const b=node('button',cls,label);
  b.type='button';b.disabled=!!off||busy&&cls!=='ggClose';
  b.onclick=event=>{stop(event);if(live()&&b.isConnected&&!b.disabled&&!exchanging)fn();};
  return b;
 }
 function close(){
  if(active!==close)return;
  active=null;
  controller?.abort();controller=null;
  for(const ev of ['box:logout','box:scenechange','pagehide'])root.removeEventListener(ev,close);
  root.removeEventListener('box:profile',sync);
  if(exchanging)service?.close?.({owner:exchangeOwner});
  layer.remove();
  if(previous?.isConnected)previous.focus();
 }
 function sync(){if(!here())close();}
 function refreshChoices(){
  const {guns:g,garage}=result;
  if(!unit(chosen))chosen=unit('wild')?'wild':g.inventory[0]?.kind||'';
  if(!g.cars.includes(number)){
   const i=garage.cars.findIndex(c=>c.instanceId===(instanceId||garage.selectedCarId));
   number=g.cars.includes(i+1)?i+1:g.cars[0]||0;
  }
 }
 async function send(action,fields={}){
  if(!live()||busy)return;
  const body={action,owner,server,...fields},scope=service?.capture?.();
  const write=action==='gunBuy'||action==='gunUse';
  let release;
  if(write){
   const prior=readStored();
   if(prior){pending=prior;confirmation=null;return render();}
   if(!fromStorage(JSON.stringify(body),owner)){warning='确认内容有变化，请重新选择。';confirmation=null;return render();}
   if(action==='gunBuy'){
    release=service?.reserveOperation?.(body.requestId,scope);
    if(!release){confirmation=null;warning='请先完成当前盒晶操作，再刷新货架。';return render();}
   }
   store(body);
  }
  busy=true;missing=false;confirmation=null;warning='';render();
  controller=new root.AbortController();
  try{
   const data=await root.BoxAPI.request('/api/garage/action',{method:'POST',body,adoptProfile:false,signal:controller.signal});
   if(!live())return;
   if(!validReply(data,{owner,server,action,pending}))throw Error('回单内容有变化，需重新核对。');
   result=data;
   service?.accept?.({boxCrystals:data.boxCrystals},scope);
   growth?.onWorkshopUpdate?.(data);
   if(pending){
    const r=data.gunReceipt;
    if(!r)missing=true;
    else{
     store(null);
     if(r.action==='gunClose')warning='空单已关闭，迟到的请求也不会扣款或消耗喷枪。';
     else{
      receipt=r;
      if(r.action==='gunBuy'){tab='stock';chosen=r.kind;}
      else{tab='stock';number=r.number;}
     }
    }
   }
   refreshChoices();
  }catch(error){
   if(!live())return;
   const rejected=error?.status>=400&&error.status<500&&error.code&&error.code!=='GARAGE_GUN_CONFLICT';
   if(write&&rejected)store(null);
   warning=pending?'暂未核实结果。请查原单，不要另买或再喷。':rejected?error.message:'未能核对喷枪资料，请重新读取。';
   if(!pending)result=null;
  }finally{
   controller=null;release?.();busy=false;if(live())render();
  }
 }
 function change(next){
  tab=next;confirmation=null;receipt=null;warning='';render();
 }
 function exchange(){
  if(!service?.open||exchanging||busy)return;
  exchanging=true;
  const ok=service.open({owner:exchangeOwner,onClose:()=>{
   exchanging=false;if(live())send('gunOpen');
  }});
  if(ok===false)exchanging=false;
 }
 function model(kind){
  const gun=node('span','ggGun');
  gun.setAttribute('aria-hidden','true');
  gun.style.setProperty('--tone',kind==='wild'?'#b878eb':entry.swatch(kind));
  gun.dataset.shade=kind;
  for(const cls of ['ggMist','ggTrigger','ggGrip','ggTip','ggReservoir','ggBarrel','ggCap'])
   gun.append(node('i',cls));
  return gun;
 }
 function cardTitle(text){return node('h3','ggHead',text);}
 const copy=text=>node('p','ggCopy',text);
 const note=text=>node('p','ggNote',text);
 const actions=(...controls)=>{const bar=node('div','ggActions');bar.append(...controls);return bar;};
 function art(car,id,label){
  const image=node('img','ggAuto');
  image.src=car.image;image.alt=label+' · '+car.name;image.draggable=false;
  if(id)image.dataset.paint=id;
  return entry.dressCar(image,car.charmId);
 }
 function swatches(rows,selection,select,buy){
  const rack=node('div','ggRack');
  rack.dataset.size=String(rows.length);
  for(const row of rows){
   const id=row.id||row.kind,qty=unit(id)?.quantity||0,caption=name(id);
   const tile=button('',()=>{
    select(id);render();
    panel.querySelector('.ggItem[aria-pressed=true]')?.focus();
   },'ggItem');
   tile.dataset.kind=id;tile.setAttribute('aria-pressed',String(selection===id));
   tile.setAttribute('aria-label',caption+'喷枪'+(buy?' · 39 盒晶':' · 库存 '+qty+' 把'));
   tile.append(model(id),node('b','',caption),node('small','',buy?'39 盒晶':'× '+qty));
   rack.append(tile);
  }
  return rack;
 }
 function freeCar(){
  const eligible=c=>!!c&&(['appleCar','41000001'].includes(c.id)||c.image.includes('/classic/'));
  if(eligible(current()))return current();
  if(tab==='stock')return null;
  return result.guns.cars.map(i=>result.garage.cars[i-1]).find(eligible);
 }
 function free(){
  const car=freeCar();if(!car)return;close();growth.openFreePaint(car.instanceId);
 }
 function alternatives(id){
  const r=choice(id)?.races;
  if(r===null)return '可可棕是本机补定的第十色，旧九色里没有。';
  if(!r||result.guns.races>=r)return '苹果车、经典车可用旧喷枪免费喷这种颜色。';
  return '旧喷枪完赛 '+r+' 场好友 PK 后可免费喷，现已完成 '+result.guns.races+' 场。';
 }
 function shop(body){
  const left=node('section','ggStock'),right=node('section','ggShow');
  const row=choice(shade),wallet=result.boxCrystals;
  left.append(cardTitle('十色任选 · 每把只用一次'),
   swatches(result.guns.paints,shade,id=>{shade=id;warning='';},true),
   note('2012 年 8 月 3 日市场版重温 · 色名、色值及灰色计入十色按本机设定。'));
  right.append(model(shade),cardTitle(row.name+'喷枪'),copy('39 本机盒晶  /  把'),
   note(alternatives(shade)),note(wallet.balance<39?'还差 '+(39-wallet.balance)+' 盒晶，先兑换再购买。':'买好后先入仓，再由你选车喷涂。'));
  right.append(actions(button('免费九色',free,'ggPlain',!freeCar()||!growth?.openFreePaint),
   button(wallet.balance<39?'兑换盒晶':'预览购买',()=>{
    if(wallet.balance<39)return exchange();
    confirmation={action:'gunBuy',kind:shade,currency:'crystals',price:39,
     walletRevision:wallet.revision,balance:wallet.balance};
    render();
   },'ggGo',!result.guns.cars.length)));
  if(!result.guns.cars.length)right.append(note('先回车库领取一辆赛车。'));
  body.append(left,right);
 }
 function comparison(car,kind,dest){
  const pair=node('div','ggPair');
  for(const [id,caption] of [[car.paintId||'','当前'],[kind,'预览']]){
   const side=node('div','ggSide');
   if(id==='wild')side.append(node('div','ggMystery','?'));
   else side.append(art(car,id,caption));
   side.append(node('b','',id==='wild'?'确认后随机揭色':caption+' · '+name(id)));pair.append(side);
  }
  dest.append(pair);
 }
 function stock(body){
  const left=node('section','ggBox'),right=node('section','ggFit'),{guns:g}=result;
  const rows=[...g.inventory].sort((a,b)=>Number(b.kind==='wild')-Number(a.kind==='wild'));
  left.append(cardTitle('仓库 · 共 '+total()+' 把'));
  if(rows.length){
   left.append(swatches(rows,chosen,id=>{chosen=id;warning='';},false));
  }else left.append(model('wild'),copy('还没有喷枪'),note('购买指定颜色，或与好友完成一场赛车 PK。'));
  const how=node('div','ggOdds');
  how.append(node('b','','百变喷枪 · 好友 PK'),note('双方完赛都能抽。胜、负、平局均按本机 25%，对方车库等级更高时 50%。'));
  left.append(how);
  const car=current();
  if(!chosen||!car){
   right.append(cardTitle('先领喷枪，再选赛车'),copy('仓库里的喷枪可以留到下次用。'),
    actions(button('去逛货架',()=>change('shop'),'ggGo'),
     button('去找好友',()=>{close();growth.openGarageFriends();},'ggPlain',!growth?.openGarageFriends)));
  }else{
   const same=chosen===car.paintId;
   function skip(delta){
    const list=g.cars;number=list[(list.indexOf(number)+delta+list.length)%list.length];
    warning='';render();
   }
   right.append(actions(button('上一辆',()=>skip(-1),'ggArrow',g.cars.length<2),
    cardTitle('第 '+number+' 辆 · '+car.name),button('下一辆',()=>skip(1),'ggArrow',g.cars.length<2)));
   comparison(car,chosen,right);
   right.append(note(same?'车身已经是这种颜色，不用消耗。':chosen==='wild'?'本机十色等概率。抽到当前颜色也消耗一把。':'只改这辆车的颜色，出赛选择和车饰都保留。'),
    actions(button('免费九色',free,'ggPlain',!freeCar()||!growth?.openFreePaint),
     button('选好车了',()=>{
      confirmation={action:'gunUse',kind:chosen,unitId:unit(chosen).unitId,number,
       instanceId:car.instanceId,carId:car.id,previousPaintId:car.paintId||'',version:car.paintVersion??0};
      render();
     },'ggGo',same)));
  }
  body.append(left,right);
 }
 function makeId(){
  return service?.uuid?.()||root.crypto?.randomUUID?.();
 }
 function confirm(body){
  const b=confirmation,buy=b.action==='gunBuy',car=current();
  const left=node('section','ggVerify'),right=node('section','ggConfirm');
  left.append(cardTitle(buy?'购买预览':'喷涂预览'));
  if(buy){
   left.append(model(b.kind),copy(name(b.kind)+'喷枪 × 1'),note(alternatives(b.kind)));
   right.append(cardTitle('确定买入仓库吗？'),copy('39 本机盒晶'),note('余额 '+b.balance+' → '+(b.balance-39)+' 盒晶'),
    note('只入库，不自动喷漆，也不永久解锁颜色。'));
  }else{
   comparison(car,b.kind,left);
   left.append(copy('第 '+b.number+' 辆 · '+car.name));
   right.append(cardTitle('要用掉这把喷枪吗？'),copy(name(b.kind)+'喷枪 × 1'),
    note(b.kind==='wild'?'本机从十色中等概率抽一种，即使同色也消耗，不重抽。':'确认后车身改为'+name(b.kind)+'，原涂装会被替换。'),
    note('不再扣盒晶。改色不会返还已用的喷枪。'));
  }
  right.append(actions(button('取消',()=>{confirmation=null;render();},'ggPlain'),
   button(buy?'确认购买':'确认使用',()=>send(b.action,{...b,confirmed:true,requestId:makeId()}),'ggGo')));
  body.append(left,right);
 }
 function record(row,buy){
  const block=node('section','ggRecord');
  block.append(cardTitle(buy?'买入仓库':'已用喷枪'));
  if(!row){block.append(copy(buy?'还没有购买记录':'还没有喷涂记录'));return block;}
  block.append(model(row.kind),copy(name(row.kind)+'喷枪 × 1'));
  if(buy)block.append(note('花费 39 本机盒晶 · 当时余额 '+row.balance+' → '+row.balanceAfter));
  else block.append(note('第 '+row.number+' 辆 '+row.carName+' · '+name(row.previousPaintId)+' → '+name(row.paintId)));
  block.append(note(row.server+' 号站台 · 原单尾号 '+row.requestId.slice(-8)));
  return block;
 }
 function history(body){
  body.append(record(result.guns.lastBuy,true),record(result.guns.lastUse,false));
 }
 function done(body){
  const r=receipt,buy=r.action==='gunBuy',old=r.server!==server;
  body.append(record(r,buy));
  const block=node('section','ggConfirm'),qty=unit(r.kind)?.quantity||0;
  block.append(cardTitle(buy?'入库已核实':'喷涂已核实'),
   copy(buy?'仓库现有同色 '+qty+' 把':'本次喷出 · '+name(r.paintId)));
  if(!buy){
   const car=result.garage.cars.find(c=>c.instanceId===r.instanceId);
   if(car&&car.id===r.carId){
    block.append(art(car,car.paintId||'','目前车色'),note('目前车色 · '+name(car.paintId)));
   }else block.append(note('这辆赛车已不在车库里。'));
  }
  if(old)block.append(note('这是 '+r.server+' 号站台的原单，现已转到 '+server+' 号站台。'));
  block.append(actions(button('十色货架',()=>change('shop'),'ggPlain'),
   button(buy&&qty?'入仓选车':'查看仓库',()=>change('stock'),'ggGo')));
  body.append(block);
 }
 function waiting(body){
  const block=node('section','ggWait');
  block.append(cardTitle(busy?'正在核对…':pending?'核对原单':'暂时无法读取'),
   copy(pending?(pending.action==='gunBuy'?'购买':'使用')+' · '+pending.server+' 号站台 · 尾号 '+pending.requestId.slice(-8):'喷枪市场与仓库'));
  if(!busy&&pending){
   block.append(note(missing?'还没有这张回单。关闭空单可阻止迟到的请求。':'查原单不会重新购买、消耗或抽色。'));
   const key={requestId:pending.requestId},bar=actions(button('查原单',()=>send('gunCheck',key),'ggGo'));
   if(missing)bar.append(button('关闭空单',()=>send('gunClose',key),'ggPlain'));
   block.append(bar);
  }else if(!busy)block.append(actions(button('重新读取',()=>send('gunOpen'),'ggGo')));
  body.append(block);
 }
 function render(){
  if(!live())return;
  const lock=!!(pending||confirmation||busy),g=result?.guns;
  panel.replaceChildren();
  const head=node('header','ggTop'),tabs=node('nav','ggTabs'),wallet=node('div','ggWallet');
  const mark=node('div','ggTitle');
  mark.append(node('small','','车库市场  /  08.03'),node('h2','','喷枪工坊'));
  head.append(mark,tabs,wallet);
  tabs.setAttribute('aria-label','喷枪工坊');
  for(const [id,label] of [['shop','十色货架'],['stock','我的仓库'],['records','上次回单']]){
   const b=button(label,()=>change(id),'ggTab',lock||!g);
   b.setAttribute('aria-pressed',String(tab===id&&!receipt));
   tabs.append(b);
  }
  wallet.append(node('small','','本机盒晶'),node('strong','',pending?.action==='gunBuy'?'待核':result?.boxCrystals?.balance??'—'));
  const body=node('div','ggBody'),foot=node('footer','ggBottom');
  const mode=lock&&!confirmation||!g?'pending':receipt?'done':confirmation?'confirm':tab;
  body.dataset.mode=mode;
  if(mode==='pending')waiting(body);
  else if(mode==='done')done(body);
  else if(mode==='confirm')confirm(body);
  else if(mode==='records')history(body);
  else if(mode==='stock')stock(body);
  else shop(body);
  let text=mode==='records'?'各列保留最后一笔，回单只读，不会重扣。':
   mode==='shop'?'单次染色不会解锁旧喷枪的好友 PK 三色。':
   mode==='stock'?'百变喷枪不出售。好友赛胜负两方各抽一次。':
   mode==='confirm'?'请核对这次选择。取消不会扣款或消耗喷枪。':
   mode==='done'?'上次回单中可按原站台查看明细。':'只在自己的车库里操作。';
  const line=node('p','ggStatus',warning||text);line.setAttribute('role',warning?'alert':'status');
  foot.append(button('返回市场',()=>{close();market();},'ggBack',!!confirmation),line,
   button('刷新仓库',()=>send('gunOpen'),'ggBack',lock||!g));
  const exit=button('关闭',close,'ggClose');exit.setAttribute('aria-label','关闭');exit.title='关闭喷枪工坊';
  panel.append(head,body,foot,exit);
  panel.focus({preventScroll:true});
 }
 layer.id='garageGunLayer';
 panel.tabIndex=-1;panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');
 panel.setAttribute('aria-label','喷枪工坊');
 layer.append(panel);host.append(layer);
 layer.onpointerdown=layer.onmousedown=layer.onclick=stop;
 layer.onkeydown=event=>{
  stop(event);
  if(event.key==='Escape'){event.preventDefault();if(confirmation){confirmation=null;render();}else close();}
  if(event.key==='Tab'){
   const list=[...panel.querySelectorAll('button:enabled')],i=list.indexOf(doc.activeElement);
   if(list.length&&(i<0||event.shiftKey&&i===0||!event.shiftKey&&i===list.length-1)){
    event.preventDefault();list[event.shiftKey?list.length-1:0].focus();
   }
  }
 };
 for(const ev of ['box:logout','box:scenechange','pagehide'])root.addEventListener(ev,close);
 root.addEventListener('box:profile',sync);
 root.BoxGame?.stop?.();active=close;
 pending=readStored();
 if(pending)send('gunCheck',{requestId:pending.requestId});
 else send('gunOpen');
}
