(function(root){
 'use strict';
 const items=[
  ['bed','14394','春天藤蔓床','小家家具仓库','件','去小家','home'],
  ['growth','speed-6h','急速菠菠生长剂','农场生长加速 6 小时','瓶','去农场','farm'],
  ['card','60000003','10次双倍经验卡','隐卫背包手动启用','次','隐卫背包','card'],
  ['yam','60040009','山药','道场精力 +45','份','道场行囊','pack']
 ];
 const december=[
  ['card','60000003','10次双倍经验卡','隐卫背包手动启用','次','隐卫背包','card',50],
  ['drop','60000012','10次三倍掉落卡','隐卫背包手动启用','次','隐卫背包','card',80],
  ['honey','60040010','金银花','道场精力 +35','份','道场行囊','pack',18],
  ['leaf','60040005','人参叶','道场精力 +20','份','道场行囊','pack',10]
 ];
 const january=[
  ['snowwall','local-ice','冰冰凉世界','小家背景 · 有效 30 天','份','去小家','home',179,0],
  ['snowlamp','14379','雪人吊灯','小家家具仓库','件','去小家','home',79,0],
  ['princess','10356','雪儿公主','盒帽 · 商城积分 +10','顶','去戴雪儿公主','10356',99,10],
  ['capricorn','10358','摩羯座','盒帽 · 商城积分 +20','顶','去戴摩羯座','10358',199,20]
 ];
 const wallet=root.parent.BoxCrystals,scope=wallet?.capture?.(),owner={};
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 const id=i=>'envoy-nov-'+items[i][0];
 const row=(v,key)=>v.goods.find(g=>g.id===key);
 const shelfFor=v=>tabIndex===2?v.winter:tabIndex===1?v.gratitude:v;
 const combat=g=>['60000003','60000012'].includes(g.itemId);
 let displayed,tabIndex=0;
 function gratitudeGoods(v,p){
  const rows=v.gratitude?.goods;
  if(!Array.isArray(rows)||rows.length!==december.length)return false;
  return december.every(([code,key,name,,,,,price],i)=>{
   const g=rows[i];
   if(g?.id!=='envoy-dec-'+code||g.itemId!==key||g.name!==name||!count(g.stock)||g.listPrice!==price||
      g.price!==Math.floor(price*4/5)||g.points!==undefined||g.listed!==undefined)return false;
   if(i===0)return g.stock===v.goods[2].stock&&g.price===v.goods[2].price&&price===v.goods[2].listPrice;
   return i===1?g.stock<=100&&(v.enrolled||g.stock===0):
    g.stock===p.inventory.items.filter(c=>c[1]===key).length;
  })&&rows[0].stock<=100;
 }
 function winterGoods(s,p){
  if(!Array.isArray(s?.goods)||s.goods.length!==january.length||!Array.isArray(p.inventory.caps))return false;
  return january.every(([,key,name,,,,,price,points],i)=>{
   const g=s.goods[i];
   if(g?.id!==key||g.itemId!==key||g.name!==name||!count(g.stock)||g.listPrice!==price||
      g.price!==Math.floor(price*7/10)||g.points!==points)return false;
   if(i===0)return true;
   if(i===1)return p.inventory.furniture.filter(c=>c[0]===key).length===g.stock;
   return typeof g.listed==='boolean'&&Number(p.inventory.caps.some(c=>String(c[0])===key))===g.stock;
  });
 }
 function goodLast(s,w){
  const last=s.last;
  return last===null||!!last&&row(s,last.id)?.price===last.price&&count(last.price)&&last.price>0&&
   count(last.balance)&&count(last.revision)&&last.revision>0&&last.revision<=w.revision&&
   (last.revision!==w.revision||w.balance===last.balance);
 }
 function verify({sale:v,boxCrystals:w,profile:p,receipt:r,replayed},body,same){
  if(!same(v)||v.scene!=='4'||p.visitOwner||p.visitTeamId!=null||!/^[0-9a-f]{32}$/.test(v.ticket)||
     typeof v.enrolled!=='boolean'||v.expiresAt!==null&&(!count(v.expiresAt)||!v.expiresAt)||
     !count(w?.balance)||!count(w.revision)||!count(w.mallPoints)||!Array.isArray(v.goods)||v.goods.length!==items.length||
     !items.every(([,key,name],i)=>{
      const g=v.goods[i];
      return g?.id===id(i)&&g.itemId===key&&g.name===name&&count(g.stock)&&count(g.listPrice)&&
       g.price===Math.floor(g.listPrice*4/5)&&g.price>0;
     }))return false;
  if(!Array.isArray(p.inventory.furniture)||!Array.isArray(p.inventory.items)||v.goods[0].stock!==p.inventory.furniture.filter(t=>t[0]==='14394').length||
     v.goods[3].stock!==p.inventory.items.filter(t=>t[1]==='60040009').length||!v.enrolled&&v.goods[2].stock||
     !winterGoods(v.winter,p)||!gratitudeGoods(v,p)||![v,v.winter,v.gratitude].every(s=>goodLast(s,w)))return false;
  const revisions=[v,v.winter,v.gratitude].flatMap(s=>s.last?[s.last.revision]:[]);
  if(new Set(revisions).size!==revisions.length)return false;
  if(!body)return !r;
  const shelf=shelfFor(v),prev=displayed,oldShelf=shelfFor(prev.sale);
  const g=row(shelf,body.itemId),old=row(oldShelf,body.itemId),last=shelf.last;
  if(!g||!old||!last||!r||typeof replayed!=='boolean'||r.ticket!==body.ticket||prev.sale.ticket!==body.ticket||
     v.ticket===body.ticket||r.itemId!==body.itemId||r.action!=='buy'||r.kind!=='shopPurchase'||r.currency!=='crystals'||
     r.crystalsSpent!==body.price||r.crystalsSpent!==old.price||!count(r.balanceAfter)||!count(r.walletRevision)||
     r.balanceBefore!==prev.boxCrystals.balance||r.balanceAfter+r.crystalsSpent!==r.balanceBefore||
     r.walletRevision!==prev.boxCrystals.revision+1||r.walletRevision>last.revision||
     (r.mallPointsAwarded??0)!==(g.points??0)||!count(r.createdAt)||
     (g.id==='local-ice'?r.themeExpiresAt!==r.createdAt+30*86400000:r.themeExpiresAt!==undefined)||
     r.held!==old.stock+(combat(g)?10:1)||!count(r.held))return false;
  if(r.walletRevision===last.revision&&(last.price!==r.crystalsSpent||last.id!==r.itemId||last.balance!==r.balanceAfter))return false;
  if(!replayed&&['envoy-dec-honey','envoy-dec-leaf'].includes(g.id)){
   const tonic=p.inventory.items.at(-1);
   if(tonic?.[0]!==g.name||tonic[1]!==g.itemId||tonic[2]!==3)return false;
  }
  return replayed||r.walletRevision===w.revision&&w.balance===r.balanceAfter&&w.mallPoints===prev.boxCrystals.mallPoints+(g.points??0)&&
   g.stock===r.held&&shelf.goods.every((it,i)=>it===g||it.stock===oldShelf.goods[i].stock);
 }
 function draw({$,source,list,nav,note,button,el,check,go,refresh,redisplay}){
  displayed=source;
  const {sale:v,boxCrystals:w,receipt:r,replayed}=source;
  const winter=tabIndex===2,gratitude=tabIndex===1;
  const shop=shelfFor(v),cards=winter?january:gratitude?december:items,active=!!v.expiresAt;
  const travel=to=>()=>go(to,'envoy-sale',true);
  if(scope&&!wallet.accept?.({boxCrystals:w},scope))wallet.refresh?.()?.catch(()=>{});
  const labels=['十一月八折','感恩月八折','两周年七折'];
  labels.forEach((label,i)=>{
   const tab=button(nav,label,()=>{tabIndex=i;redisplay();},'sale-tab '+['november','december','january'][i]);
   tab.setAttribute('aria-pressed',String(tabIndex===i));
  });
  list.setAttribute('aria-label',labels[tabIndex]+'商品');
  list.className=winter?'winter':gratitude?'gratitude':'';
  $('rules').textContent=winter?'2013 年 1 月 10—23 日活动重温　·　原价、积分和期限沿用本机商城，折后舍去小数。':
   gratitude?'2012 年 11 月 29 日至 12 月 12 日活动重温　·　盒晶原价为本机暂定，折后舍去小数。每种卡最多可存 100 次。':
   '2012 年 11 月 1—14 日活动重温　·　卡和山药的盒晶原价为本机暂定，生长剂沿用农场极速款。折后舍去小数。';
  for(const [i,g] of shop.goods.entries()){
   const [key,,,effect,unit,wear,to]=cards[i];
   const needsGuard=combat(g)&&!v.enrolled,full=combat(g)&&g.stock>90,hat=winter&&i>=2;
   const product=el('article',null,key+(g.id===shop.last?.id?' recent':''));
   list.append(product);
   product.append(el('h2',g.name),el('i'),el('span',effect),
    el('small',needsGuard?'先到密道成为隐卫':full?'剩 '+g.stock+' 次，请先用到 90 次':g.listed?'跳蚤市场托管中':(key==='snowwall'?'有效 ':'现有 ')+g.stock+' '+unit),
    el('s','原价 '+g.listPrice+' 盒晶'));
   const confirm=()=>check('购买「'+g.name+'」一份？\n'+effect+'　·　'+(winter?'七':'八')+'折价 '+g.price+' 盒晶\n余额 '+w.balance+' → '+(w.balance-g.price)+' 盒晶',
    {action:'buy',currency:'crystals',itemId:g.id,price:g.price,ticket:v.ticket,confirmed:true},
    hat?'确认后扣除盒晶，盒帽存入背包，可自行佩戴。':'本次只扣盒晶。购入后存入自己的仓库或背包。');
   if(hat&&g.stock&&!g.listed)button(product,wear,travel(to),'accept');
   else button(product,g.price+' 盒晶购买',confirm,'accept',!active||needsGuard||full||g.listed||w.balance<g.price);
  }
  const last=shop.last,bought=r&&row(shop,r.itemId);
  const detail=bought?(replayed?'已核对原收据':'购买成功')+'　'+bought.name+'　'+r.balanceBefore+' → '+r.balanceAfter+' 盒晶':
   last?'最近买到 '+row(shop,last.id).name+'，花费 '+last.price+' 盒晶。':
   winter?'两周年特惠，每次购买一份。':gratitude?'感恩月八折，战斗卡与十一月共用背包。':'十一月狂欢月，八折价每次购买一份。';
  const status=!active?'先去城东海报领取密使体验。':!winter&&!v.enrolled?'到密道成为隐卫后可买战斗卡。':'密使体验中';
  note('现有 '+w.balance+' 盒晶　·　'+(winter?'商城积分 '+w.mallPoints+'　·　':'')+status+'\n'+detail);
  if(!active)button(nav,'城东海报',travel('calendar'),'accept');
  if(!winter&&!v.enrolled)button(nav,'去密道',travel('midao'));
  if(winter){
   if(shop.goods[0].stock||shop.goods[1].stock)button(nav,'去小家',travel('home'),'accept');
  }else if(last){
   const item=cards[shop.goods.findIndex(g=>g.id===last.id)];
   if(v.enrolled||!['pack','card'].includes(item[6]))button(nav,item[5],travel(item[6]),'accept');
  }
  if(wallet?.open)button(nav,'兑换盒晶',()=>wallet.open({owner,onClose:refresh}));
  button(nav,'刷新',refresh,'quiet');button(nav,'返回城东',()=>go(),'quiet');
 }
 root.addEventListener('pagehide',()=>wallet?.close?.({owner}),{once:true});
 root.BoxCounter({path:'/api/envoy-sale',verify,draw,watch:p=>[p.inventory.items,p.inventory.furniture,p.inventory.caps],
  changes:(data,body)=>[id(0),id(3),'envoy-dec-honey','envoy-dec-leaf'].includes(body.itemId)||!!row(data.sale.winter,body.itemId)});
})(window);
