(function(root){
 'use strict';
 const items=[
  ['bed','14394','春天藤蔓床','小家家具仓库','件','去小家','home'],
  ['growth','speed-6h','急速菠菠生长剂','农场生长加速 6 小时','瓶','去农场','farm'],
  ['card','60000003','10次双倍经验卡','隐卫背包手动启用','次','隐卫背包','card'],
  ['yam','60040009','山药','道场精力 +45','份','道场行囊','pack']
 ];
 const wallet=root.parent.BoxCrystals,scope=wallet?.capture?.(),owner={};
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 const id=i=>'envoy-nov-'+items[i][0];
 const row=(v,key)=>v.goods.find(g=>g.id===key);
 let displayed;
 function verify({sale:v,boxCrystals:w,profile:p,receipt:r,replayed},body,same){
  if(!same(v)||v.scene!=='4'||p.visitOwner||p.visitTeamId!=null||!/^[0-9a-f]{32}$/.test(v.ticket)||
     typeof v.enrolled!=='boolean'||v.expiresAt!==null&&(!count(v.expiresAt)||!v.expiresAt)||
     !count(w?.balance)||!count(w.revision)||!count(w.mallPoints)||!Array.isArray(v.goods)||v.goods.length!==items.length||
     !items.every(([,key,name],i)=>{
      const g=v.goods[i];
      return g?.id===id(i)&&g.itemId===key&&g.name===name&&count(g.stock)&&count(g.listPrice)&&
       g.price===Math.floor(g.listPrice*4/5)&&g.price>0;
     }))return false;
  if(!Array.isArray(p.inventory.furniture)||v.goods[0].stock!==p.inventory.furniture.filter(t=>t[0]==='14394').length||
     v.goods[3].stock!==p.inventory.items.filter(t=>t[1]==='60040009').length||!v.enrolled&&v.goods[2].stock)return false;
  const last=v.last;
  if(last!==null&&(!row(v,last?.id)||!count(last.price)||!last.price||!count(last.balance)||!count(last.revision)||
     !last.revision||last.revision>w.revision||last.revision===w.revision&&w.balance!==last.balance))return false;
  if(!body)return !r;
  const g=row(v,body.itemId),prev=displayed,old=prev&&row(prev.sale,body.itemId);
  if(!g||!old||!last||!r||typeof replayed!=='boolean'||r.ticket!==body.ticket||prev.sale.ticket!==body.ticket||
     v.ticket===body.ticket||r.itemId!==body.itemId||r.action!=='buy'||r.kind!=='shopPurchase'||r.currency!=='crystals'||
     r.crystalsSpent!==body.price||r.crystalsSpent!==old.price||!count(r.balanceAfter)||!count(r.walletRevision)||
     r.balanceBefore!==prev.boxCrystals.balance||r.balanceAfter+r.crystalsSpent!==r.balanceBefore||
     r.walletRevision!==prev.boxCrystals.revision+1||r.walletRevision>last.revision||
     r.held!==old.stock+(g.id===id(2)?10:1)||!count(r.held))return false;
  if(r.walletRevision===last.revision&&(last.price!==r.crystalsSpent||last.id!==r.itemId||last.balance!==r.balanceAfter))return false;
  return replayed||r.walletRevision===w.revision&&w.balance===r.balanceAfter&&w.mallPoints===prev.boxCrystals.mallPoints&&
   g.stock===r.held&&v.goods.every((it,i)=>it===g||it.stock===prev.sale.goods[i].stock);
 }
 function draw({source,list,nav,note,button,el,check,go,refresh}){
  displayed=source;
  const {sale:v,boxCrystals:w,receipt:r,replayed}=source;
  const travel=to=>()=>go(to,'envoy-sale',true);
  if(scope&&!wallet.accept?.({boxCrystals:w},scope))wallet.refresh?.()?.catch(()=>{});
  for(const [i,g] of v.goods.entries()){
   const [key,,,effect,unit]=items[i];
   const needsGuard=i===2&&!v.enrolled;
   const product=el('article',null,key+(g.id===v.last?.id?' recent':''));
   list.append(product);
   product.append(el('h2',g.name),el('i'),el('span',effect),
    el('small',needsGuard?'先到密道成为隐卫':'现有 '+g.stock+' '+unit),el('s','原价 '+g.listPrice+' 盒晶'));
   const confirm=()=>check('购买「'+g.name+'」一份？\n'+effect+'　·　八折价 '+g.price+' 盒晶\n余额 '+w.balance+' → '+(w.balance-g.price)+' 盒晶',
    {action:'buy',currency:'crystals',itemId:g.id,price:g.price,ticket:v.ticket,confirmed:true},
    '本次只扣盒晶。购入后存入自己的仓库或背包。');
   button(product,g.price+' 盒晶购买',confirm,'accept',!v.expiresAt||needsGuard||w.balance<g.price);
  }
  const last=v.last,active=!!v.expiresAt;
  const detail=r?(replayed?'已核对原收据':'购买成功')+'　'+row(v,r.itemId).name+'　'+r.balanceBefore+' → '+r.balanceAfter+' 盒晶':
   last?'最近买到 '+row(v,last.id).name+'，花费 '+last.price+' 盒晶。':'十一月狂欢月，八折价每次购买一份。';
  const status=!active?'先去城东海报领取密使体验。':!v.enrolled?'到密道成为隐卫后可买经验卡。':'密使体验中';
  note('现有 '+w.balance+' 盒晶　·　'+status+'\n'+detail);
  if(!active)button(nav,'城东海报',travel('calendar'),'accept');
  if(!v.enrolled)button(nav,'去密道',travel('midao'));
  if(last){
   const item=items[v.goods.findIndex(g=>g.id===last.id)];
   if(v.enrolled||!['pack','card'].includes(item[6]))button(nav,item[5],travel(item[6]),'accept');
  }
  if(wallet?.open)button(nav,'兑换盒晶',()=>wallet.open({owner,onClose:refresh}));
  button(nav,'刷新',refresh,'quiet');button(nav,'返回城东',()=>go(),'quiet');
 }
 root.addEventListener('pagehide',()=>wallet?.close?.({owner}),{once:true});
 root.BoxCounter({path:'/api/envoy-sale',verify,draw,watch:p=>[p.inventory.items,p.inventory.furniture],
  changes:(data,body)=>[id(0),id(3)].includes(body.itemId)});
})(window);
