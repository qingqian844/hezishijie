import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {CATALOG} from './catalog.mjs';
import {mallAward} from './mall-points.mjs';
import {HOME_THEMES} from './home-theme-catalog.mjs';
import {FURNITURE,LIFE_RULES} from './life-catalog.mjs';
import {FARM_SUPPLIES} from './farm-supply-catalog.mjs';
import {supplyCatalog} from './kunta-supplies.mjs';
import {ONLINE_GIFT_RULES} from './online-gift-catalog.mjs';

// 5068 · 117149 gives the scene, four names, November 1–14 and 80%.
// Local replay: floor to whole crystals, map the bottle to the fastest
// tool and reuse the two order costs numerically as provisional quotes.
const bed=FURNITURE.find(v=>v.id==='14394'),growth=FARM_SUPPLIES.find(v=>v.id==='speed-6h');
const supplies=supplyCatalog(),card=supplies.cards.find(v=>v.itemId==='60000003');
const yam=supplies.drinks.find(v=>v.itemId==='60040009');
const offers=[
 ['bed',bed.id,bed.name,bed.price],['growth',growth.id,'急速菠菠生长剂',growth.price],
 ['card',card.itemId,card.name,card.cost],['yam',yam.itemId,yam.name,yam.cost]
].map(([key,itemId,name,listPrice])=>({id:'envoy-nov-'+key,itemId,name,listPrice,price:Math.floor(listPrice*4/5)}));
// 盒报 48 · November 29 through December 12. The archive uses 999999
// for these four prices. As in November, quote their local order costs.
const drop=supplies.cards.find(v=>v.itemId==='60000012');
const honey=supplies.drinks.find(v=>v.itemId==='60040010');
const leaf=supplies.drinks.find(v=>v.itemId==='60040005');
const december=[['card',card],['drop',drop],['honey',honey],['leaf',leaf]]
 .map(([key,{itemId,name,cost:listPrice}])=>({id:'envoy-dec-'+key,itemId,name,listPrice,price:Math.floor(listPrice*4/5)}));
// 2013-01-10 to 01-23, box paper 117/119. Keep each product's own ID,
// duration and mall points. The channel separates retries from full-price sales.
const ice=HOME_THEMES.find(v=>v.id==='local-ice'),lamp=FURNITURE.find(v=>v.id==='14379');
const hats=['10356','10358'].map(id=>CATALOG.find(v=>v.category==='caps'&&v.id===id));
const january=[ice,lamp,...hats].map(item=>({
 id:item.id,itemId:item.id,name:item.name,listPrice:item.price,price:Math.floor(item.price*7/10),
 points:mallAward(item)
}));
const fail=(code,message,status=409)=>{throw new ApiError(status,'SALE_'+code,message);};
const count=n=>Number.isSafeInteger(n)&&n>=0;

export function createEnvoySale({one,transaction,now,getLiveActor,persist,activeTrial,isDeploymentDraining,
 buySaleCard,buySaleGrowth,buySaleTheme,reserved,missionHooks,boxCrystals:wallet}){
 function activeIce(account,time){
  return one("SELECT (SELECT count(*) FROM home_theme_inventory WHERE account=? AND theme_id='local-ice' AND expires_at>?)"+
   " + (SELECT count(*) FROM home_theme_awards WHERE account=? AND theme_id='local-ice' AND expires_at>?) AS n",
   account,time,account,time).n;
 }
 function winterShelf(profile,time){
  const {account,inventory:{caps,furniture}}=profile;
  const owned=new Set(caps.map(c=>String(c[0])));
  const goods=january.map((o,i)=>{
   if(!i)return {...o,stock:activeIce(account,time)};
   if(i===1)return {...o,stock:furniture.filter(row=>row[0]===lamp.id).length};
   const ids=[o.id,...(hats[i-2].aliases??[])];
   return {...o,stock:Number(ids.some(id=>owned.has(id))),listed:ids.some(id=>reserved(account,id))};
  });
  const paid=one("SELECT item_id,crystals_spent,balance_after,wallet_revision FROM box_crystal_shop_receipts "+
   "WHERE account=? AND json_extract(item_json,'$.shopChannel')='envoy-january' ORDER BY wallet_revision DESC LIMIT 1",account);
  const last=paid?{id:paid.item_id,price:paid.crystals_spent,balance:paid.balance_after,revision:paid.wallet_revision}:null;
  return {goods,last};
 }
 function lastPurchase(account,pattern){
  const paid=one("SELECT item_id,crystals_spent,balance_after,wallet_revision FROM box_crystal_shop_receipts "+
   "WHERE account=? AND item_id GLOB ? ORDER BY wallet_revision DESC LIMIT 1",account,pattern);
  return paid?{id:paid.item_id,price:paid.crystals_spent,balance:paid.balance_after,revision:paid.wallet_revision}:null;
 }
 function getEnvoySale(account,ctx){
  const {profile,boxCrystals}=wallet.getBoxCrystals(account),{scene,server,visitOwner,visitTeamId}=profile;
  const sessionId=ctx?.sessionId,live=sessionId&&getLiveActor(account,{sessionId});
  if(!live||live.scene!==scene||live.server!==server||visitOwner||visitTeamId!=null||live.owner||live.teamId!=null)
   fail('ROOM','请等公共场景连接好，再查看密使商城。');
  if(scene!=='4')fail('PLACE','请先前往巴拉布城东。');
  const time=now(),expiresAt=activeTrial(account,time)?.expiresAt??null;
  const state=one('SELECT data FROM kunta_state WHERE account=?',account);
  const farm=one('SELECT data FROM farms WHERE account=?',account);
  const cards=state&&JSON.parse(state.data).cardStock;
  const drinks=id=>profile.inventory.items.filter(row=>row[1]===id).length;
  const stock=[profile.inventory.furniture.filter(row=>row[0]===bed.id).length,
   farm?JSON.parse(farm.data).supplies?.stock?.[growth.id]??0:0,
   cards?.[card.itemId]??0,drinks(yam.itemId)];
  const qty=[stock[2],cards?.[drop.itemId]??0,drinks(honey.itemId),drinks(leaf.itemId)];
  if(!stock.every(count)||!qty.every(count)||qty[0]>supplies.limit||qty[1]>supplies.limit)fail('STOCK','请核对仓库记录。');
  const winter=winterShelf(profile,time);
  const gratitude={goods:december.map((item,i)=>({...item,stock:qty[i]})),last:lastPurchase(account,'envoy-dec-*')};
  const ticket=createHash('sha256').update(JSON.stringify(['nov+dec+jan',account,sessionId,scene,server,expiresAt,
   boxCrystals.revision,stock,!!state,offers,gratitude.goods,winter.goods])).digest('hex').slice(0,32);
  const last=lastPurchase(account,'envoy-nov-*');
  return {profile,boxCrystals,sale:{account,ticket,scene,server,expiresAt,enrolled:!!state,last,winter,gratitude,
   goods:offers.map((item,i)=>({...item,stock:stock[i]}))}};
 }
 function envoySaleAction(account,body,ctx){
  const {action,requestId,itemId,currency,price,ticket,confirmed}=body??{};
  const offer=[...offers,...december,...january].find(item=>item.id===itemId);
  if(action!=='buy'||confirmed!==true||!offer||Object.keys(body).length!==7||typeof ticket!=='string'||
     !/^[0-9a-f]{32}$/.test(ticket)||typeof requestId!=='string'||currency!=='crystals'||!count(price))
   fail('FIELDS','请从密使商城确认商品和盒晶售价。',400);
  return transaction(()=>{
   const {sale}=getEnvoySale(account,ctx);
   let kuntaUpdated;
   const hat=hats.find(h=>h.id===itemId);
   const walletId=requestId.replace(/^([a-f0-9]{8})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{12})$/,'$1-$2-$3-$4-$5');
   const paid=wallet.purchaseBoxCrystalItem(account,{itemId,requestId:walletId,currency,price},{
    resolveItem:()=>({...hat,...offer,currency,purchasable:true,ticket,server:sale.server,
     ...(january.includes(offer)&&{shopChannel:'envoy-january'})}),
    grantItem(profile,item,id,time){
     if(isDeploymentDraining?.())fail('PAUSE','服务器正在更新，请稍后再试。',503);
     if(!sale.expiresAt||sale.expiresAt<=time)fail('EXPIRED','请先到城东海报领取密使体验。');
     if(sale.ticket!==ticket)fail('STALE','余额、仓库或密使体验有变化，请刷新后再确认。');
     const {furniture,items}=profile.inventory;
     if(offer.itemId===ice.id){
      item.expiresAt=buySaleTheme(account,id,walletId,item.price,time);
      item.held=activeIce(account,time);
     }else if(hat){
      const entry=sale.winter.goods.find(g=>g.id===hat.id);
      if(entry.stock)fail('OWNED','已经拥有这顶盒帽。');
      if(entry.listed)fail('LISTED','盒帽还在跳蚤市场托管。');
      if(profile.inventory.caps.length>=10000)fail('FULL','请先整理盒帽栏。');
      profile.inventory.caps.push([hat.id,hat.name,0,'Infinity']);
      missionHooks?.shopPurchased?.(profile,{itemId:hat.id,receiptId:id});
      persist(profile);item.held=1;
     }else if(offer.itemId===bed.id||offer.itemId===lamp.id){
      if(furniture.length>=LIFE_RULES.maxFurniture)fail('FURNITURE','家具仓库已满。');
      furniture.push([offer.itemId,offer.name,0,'Infinity']);
      missionHooks?.homePurchased?.(profile,{itemId:offer.itemId,quantity:1,receiptId:id});
      persist(profile);item.held=furniture.filter(row=>row[0]===offer.itemId).length;
     }else if(offer.itemId===growth.id){
      item.held=buySaleGrowth(account,time);
     }else if(offer.itemId===card.itemId||offer.itemId===drop.itemId){
      const {left,revision}=buySaleCard(account,id,offer.itemId);
      item.held=left;kuntaUpdated={revision};
     }else if([yam.itemId,honey.itemId,leaf.itemId].includes(offer.itemId)){
      if(items.length>=ONLINE_GIFT_RULES.maxItems)fail('FULL','请先给'+offer.name+'留出背包空位。');
      items.push([offer.name,offer.itemId,3]);persist(profile);
      item.held=items.filter(row=>row[1]===offer.itemId).length;
     }else fail('GOODS','请重新选择一件商品。');
    }
   });
   const {item,receipt}=paid;
   if(item.ticket!==ticket||item.server!==sale.server||receipt.crystalsSpent!==price)
    fail('CONFLICT','请核对前一次购买凭据。');
   if(!paid.replayed&&offer.id===ice.id){
    // The home mission checks both the newly written payment and inventory.
    missionHooks?.homeThemePurchased?.(paid.profile,{itemId:ice.id,quantity:1,receiptId:receipt.id});
    persist(paid.profile);
   }
   return {...getEnvoySale(account,ctx),receipt:{...receipt,requestId,action,ticket,held:item.held,
     ...(offer.id===ice.id&&{themeExpiresAt:item.expiresAt})},
    ...(kuntaUpdated?{kuntaUpdated}:{}),replayed:!!paid.replayed};
  });
 }
 return {getEnvoySale,envoySaleAction};
}
