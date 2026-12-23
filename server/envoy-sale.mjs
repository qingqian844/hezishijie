import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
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
const fail=(code,message,status=409)=>{throw new ApiError(status,'SALE_'+code,message);};
const count=n=>Number.isSafeInteger(n)&&n>=0;

export function createEnvoySale({one,transaction,now,getLiveActor,persist,activeTrial,isDeploymentDraining,
 buySaleCard,buySaleGrowth,missionHooks,boxCrystals:wallet}){
 function getEnvoySale(account,ctx){
  const {profile,boxCrystals}=wallet.getBoxCrystals(account),{scene,server,visitOwner,visitTeamId}=profile;
  const sessionId=ctx?.sessionId,live=sessionId&&getLiveActor(account,{sessionId});
  if(!live||live.scene!==scene||live.server!==server||visitOwner||visitTeamId!=null||live.owner||live.teamId!=null)
   fail('ROOM','请等公共场景连接好，再查看密使商城。');
  if(scene!=='4')fail('PLACE','请先前往巴拉布城东。');
  const time=now(),expiresAt=activeTrial(account,time)?.expiresAt??null;
  const state=one('SELECT data FROM kunta_state WHERE account=?',account);
  const farm=one('SELECT data FROM farms WHERE account=?',account);
  const stock=[profile.inventory.furniture.filter(row=>row[0]===bed.id).length,
   farm?JSON.parse(farm.data).supplies?.stock?.[growth.id]??0:0,
   state?JSON.parse(state.data).cardStock?.[card.itemId]??0:0,
   profile.inventory.items.filter(row=>row[1]===yam.itemId).length];
  if(!stock.every(count))fail('STOCK','请核对仓库记录。');
  const ticket=createHash('sha256').update(JSON.stringify(['nov',account,sessionId,scene,server,expiresAt,
   boxCrystals.revision,stock,!!state,offers])).digest('hex').slice(0,32);
  const latest=one("SELECT item_json,crystals_spent,balance_after,wallet_revision FROM box_crystal_shop_receipts WHERE account=? AND item_id GLOB 'envoy-nov-*' ORDER BY wallet_revision DESC LIMIT 1",account);
  const last=latest?{id:JSON.parse(latest.item_json).id,price:latest.crystals_spent,balance:latest.balance_after,revision:latest.wallet_revision}:null;
  return {profile,boxCrystals,sale:{account,ticket,scene,server,expiresAt,enrolled:!!state,last,
   goods:offers.map((item,i)=>({...item,stock:stock[i]}))}};
 }
 function envoySaleAction(account,body,ctx){
  const {action,requestId,itemId,currency,price,ticket,confirmed}=body??{};
  const offer=offers.find(item=>item.id===itemId);
  if(action!=='buy'||confirmed!==true||!offer||Object.keys(body).length!==7||typeof ticket!=='string'||
     !/^[0-9a-f]{32}$/.test(ticket)||typeof requestId!=='string'||currency!=='crystals'||!count(price))
   fail('FIELDS','请从密使商城确认商品和盒晶售价。',400);
  return transaction(()=>{
   const {sale}=getEnvoySale(account,ctx);
   let kuntaUpdated;
   const walletId=requestId.replace(/^([a-f0-9]{8})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{12})$/,'$1-$2-$3-$4-$5');
   const paid=wallet.purchaseBoxCrystalItem(account,{itemId,requestId:walletId,currency,price},{
    resolveItem:()=>({...offer,currency,purchasable:true,ticket,server:sale.server}),
    grantItem(profile,item,id){
     if(isDeploymentDraining?.())fail('PAUSE','服务器正在更新，请稍后再试。',503);
     if(!sale.expiresAt||sale.expiresAt<=now())fail('EXPIRED','请先到城东海报领取密使体验。');
     if(sale.ticket!==ticket)fail('STALE','余额、仓库或密使体验有变化，请刷新后再确认。');
     const {furniture,items}=profile.inventory;
     if(offer.itemId===bed.id){
      if(furniture.length>=LIFE_RULES.maxFurniture)fail('FURNITURE','家具仓库已满。');
      furniture.push([bed.id,bed.name,0,'Infinity']);
      missionHooks?.homePurchased?.(profile,{itemId:bed.id,quantity:1,receiptId:id});
      persist(profile);item.held=furniture.filter(row=>row[0]===bed.id).length;
     }else if(offer.itemId===growth.id){
      item.held=buySaleGrowth(account,now());
     }else if(offer.itemId===card.itemId){
      const {left,revision}=buySaleCard(account,id);
      item.held=left;kuntaUpdated={revision};
     }else if(offer.itemId===yam.itemId){
      if(items.length>=ONLINE_GIFT_RULES.maxItems)fail('FULL','请先给山药留出背包空位。');
      items.push([yam.name,yam.itemId,3]);persist(profile);
      item.held=items.filter(row=>row[1]===yam.itemId).length;
     }else fail('GOODS','请重新选择一件商品。');
    }
   });
   const {item,receipt}=paid;
   if(item.ticket!==ticket||item.server!==sale.server||receipt.crystalsSpent!==price)
    fail('CONFLICT','请核对前一次购买凭据。');
   return {...getEnvoySale(account,ctx),receipt:{...receipt,requestId,action,ticket,held:item.held},
    ...(kuntaUpdated?{kuntaUpdated}:{}),replayed:!!paid.replayed};
  });
 }
 return {getEnvoySale,envoySaleAction};
}
