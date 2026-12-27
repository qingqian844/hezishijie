import {createHash} from 'node:crypto';
import {CATALOG} from './catalog.mjs';
import {hatMasks,generals,mayGenerals} from './three-masks.mjs';
import {magicCount,magicItem} from './magic-catalog.mjs';
import {mallAward} from './mall-points.mjs';
import {fail} from './island-inventory.mjs';

// 7k7k 173488/173489: the Gemini offer. 5068 109841: the four summer
// hats, including the lotus parasol on 10 August. The two offers are separate.
const summer=['10162','ice','10160','10161'];
// 5068 news/115587 identifies eight hats, Oct 11–17 and 20% off.
// 5068 gl/115583 explicitly names Pisces through Libra. Keep the existing
// Gemini record for both its May feature and the October shelf.
const otherStars=['10236','10238','10240','10246','10252','10259','10264'];
// 5068 gl/116279 and handoff config.xml items 10268–70. Keep the
// community prices for Scorpio and Wolf. Only the missing Hunter hat
// takes the handoff value as a local coin price, without a discount.
const octoberIds=['10268','10270','10269'];
// 2012-11-14 盒报 and the handoff entry 10353. Use the same coin item as community page three.
const goods=new Map(['10353','10268','10270','10243','10245','10244',...otherStars,...summer].map(id=>[id,CATALOG.find(h=>h.id===id&&h.category==='caps')]));
// 5068 105152 identifies the five sports hats and the 20% reduction.
// Use the handoff price field as a local coin baseline, with no new points.
// The article has no end date, so the recreation is available year round.
const sports=[
 ['10211','糖果沙包',140],['10056','橄榄先锋',500],['10013','南包王',600],
 ['10006','跑跑摩托',400],['10149','帅气小贝',249]
].map(([id,name,price])=>({id,name,price,currency:'coins',category:'caps'}));
// 5068 111320 lists all five school hats. Pencil already has a
// community purchase path, artwork and item identity. Only this shelf
// has the school discount, never the ordinary community shop.
const school=[
 ['10210','钢笔帽',140],['10209','疯狂卷笔刀',140],['10212','顶顶棒',140],['10208','强力橡皮擦',140]
].map(([id,name,price])=>({id,name,price,currency:'coins',category:'caps'}));
school.push(CATALOG.find(h=>h.id==='10168'&&h.category==='caps'));
// 5068 110785 lists the preceding week. Keep the existing page-six
// crystal SKU and its inventory identity, not the raw XML price, for 10016.
const girls=[
 ['10065','小甜甜',300],['10052','红粉佳人',600],['10049','小红阿拉',400],['10219','小红帽',400]
].map(([id,name,price])=>({id,name,price,currency:'coins',category:'caps'}));
girls.push(CATALOG.find(h=>h.id==='10016'&&h.category==='caps'));
// 7k7k 180690 lists the five colours for the 5–11 July opening sale.
// Use their individual item IDs and the common price in the handoff.
const lights=[
 ['10091','彩灯小蓝'],['10090','彩灯小黄'],['10089','彩灯小红'],['10088','彩灯小绿'],['10087','彩灯小紫']
].map(([id,name])=>({id,name,price:400,currency:'coins',category:'caps'}));
// 7k7k 171807, May 17 only. Both use the local community shop
// baseline of Diao Chan. Keep her original inventory identity.
const baseline=CATALOG.find(h=>h.id==='diaochan'&&h.category==='caps').price;
const outfit=({id,name,bonuses})=>({id,name,price:baseline,currency:'coins',category:'caps',bonuses});
const masks=hatMasks.map(outfit),heroes=generals.map(outfit);
// Official May 28 and 30 notices. Liu Bei is already on the generals
// shelf. Both ways of visiting the counter share one quote and one hat.
const mayDates=new Map([
 ['10163',28],['liubei',28],['huangzhong',28],
 ['10083',30],['taishici',30],['10105',30]
]);
const mayItems=[...mayDates.keys()].filter(id=>id!=='liubei').map(id=>{
 const mask=mayGenerals.find(m=>m.id===id);
 return mask?outfit(mask):CATALOG.find(h=>h.id===id&&h.category==='caps');
});
function mayEnd(id,time){
 const day=mayDates.get(id);
 if(!day)return null;
 const date=new Date(time+8*3600000);
 return date.getUTCMonth()===4&&date.getUTCDate()===day&&date.getUTCHours()===19?
   Date.UTC(date.getUTCFullYear(),4,day,12):null;
}
// 原论坛 400086、7k7k 528982 和交接包 config.xml 10263。
// 2012 年 9 月 20 日当天直售 100 盒币。沿用本机商城每年同日重温，其余日期按原价。
const dental={id:'10263',name:'利牙八哥',price:920,offerPrice:100,currency:'coins',category:'caps'};
const offers=new Map();
for(const [shelf,hats,month,first,days=7] of [
 ['dental',[dental],9,20,1],
 ['theater',[{id:'10269',name:'猎人帽',price:1000,currency:'coins',category:'caps'}]],
 ['masks',masks,5,17,1],['heroes',heroes],['may',mayItems],['lights',lights,7,5],['girls',girls,8,16],['school',school,8,23],['sport',sports]
]){
 for(const hat of hats){
  goods.set(hat.id,hat);
  offers.set(hat.id,{shelf,month,first,days});
 }
}
// Replay each dated offer on its Shanghai calendar dates, including
// the prince's separate 10% reduction (7k7k 178291, 21–27 June).
function saleEnd(time,{month,first,days=7}){
 const offset=8*3600000,d=new Date(time+offset);
 if(d.getUTCMonth()!==month-1||d.getUTCDate()<first||d.getUTCDate()>=first+days)return null;
 return Date.UTC(d.getUTCFullYear(),month-1,first+days)-offset;
}
export function coinHatInfo(id){
 const hat=goods.get(id);
 if(hat?.currency!=='coins'||id==='10168')return null;
 if(id==='10353')return {name:hat.name,icon:'/legacy/assets/wear/community/10353-v1.png'};
 const {shelf}=offers.get(id);
 if(shelf==='theater')return {name:hat.name,icon:'/legacy/life/episode2/theater-hunter-cap-v1.png'};
 if(shelf==='may')return {name:hat.name,icon:'/legacy/canvas/island/generals/'+id+'-0.svg'};
 if(hat.bonuses)return {name:hat.name,icon:'/legacy/canvas/mall/assets/wear/custom/'+id+'/s.png'};
 return {name:hat.name,icon:'/legacy/canvas/island/'+shelf+'/'+hat.id+'-0.svg'};
}
export const isAntHat=(id,currency)=>goods.has(id)&&goods.get(id)?.currency===currency;
// The dated notices confirm 199 -> 179 on May 31 and nine-tenths
// through June 3. Use only these four days for the local anniversary.
function princessEnd(time){
 const year=new Date(time+8*3600000).getUTCFullYear();
 const end=Date.UTC(year,5,4)-8*3600000;
 return time>=end-4*86400000&&time<end?end:null;
}
function wandOffer(p){
 const {id,name,price,currency}=magicItem('princessWand');
 const count=magicCount(p.inventory.items,id);
 const ticket=createHash('sha256').update(JSON.stringify(
  ['termitarium',p.account,p.server,id,price,currency,p.coins,count])).digest('hex').slice(0,32);
 return {id,name,price,currency,count,ticket};
}
export function createAntMall({wallet,activeTrial,reserved,shopPurchased,isDeploymentDraining,buyMagic}){
 function quote(p,time){
  const {account,server}=p;
  const boxCrystals=wallet().getBoxCrystals(account).boxCrystals;
  const caps=new Set(p.inventory.caps.map(row=>String(row[0])));
  // 7k7k 173488 also lists the Three Kingdoms masks. Apply the
  // same envoy period as Gemini, using just the lower of two offers.
  const trialEnd=activeTrial(account,time)?.expiresAt??null;
  const october=saleEnd(time,{month:10,first:11});
  function offer(id){
   const hat=goods.get(id),event=offers.get(id);
   const special=mayEnd(id,time);
   const star=id==='10243'||otherStars.includes(id);
   const expiresAt=star&&october?october:special??(id==='10243'||hat.bonuses&&trialEnd?trialEnd:
    id==='10244'?princessEnd(time):id==='10245'?saleEnd(time,{month:6,first:21}):event?.month?saleEnd(time,event):null);
   const owned=caps.has(id)||!!hat.aliases?.some(alias=>caps.has(alias));
   const listed=!!reserved(account,id);
   const coins=hat.currency==='coins';
   const discount=expiresAt||event?.shelf==='sport';
   // The elephant has a regular community price of 179 on a 199 list
   // price. Apply the six-tenths rate once to the full list price.
   const listPrice=star||event?.shelf==='may'?hat.originalPrice??hat.price:hat.price;
   const rate=special?6:id==='10244'||id==='10245'||event?.shelf==='masks'&&!trialEnd?9:8;
   const price=discount?(hat.offerPrice??Math.floor(listPrice*rate/10)):hat.price;
   const ticket=createHash('sha256').update(JSON.stringify(['termitarium',account,server,id,price,
     owned,listed,expiresAt,coins?['coins',p.coins]:boxCrystals.revision])).digest('hex').slice(0,32);
   return {id,name:hat.name,currency:hat.currency,listPrice,points:mallAward(hat),price,expiresAt,owned,listed,ticket,
    ...(hat.bonuses&&{bonuses:{...hat.bonuses}})};
  }
  return {boxCrystals,antTrialUntil:trialEnd,otherStars:otherStars.map(offer),octoberHats:octoberIds.map(offer),
   dentalHat:offer(dental.id),candle:offer('10353'),gemini:offer('10243'),prince:offer('10245'),princess:offer('10244'),wand:wandOffer(p),
   summerHats:summer.map(offer),sportsHats:sports.map(h=>offer(h.id)),
   schoolHats:school.map(h=>offer(h.id)),girlsHats:girls.map(h=>offer(h.id)),
   lightHats:lights.map(h=>offer(h.id)),maskHats:masks.map(h=>offer(h.id)),
   heroHats:heroes.map(h=>offer(h.id)),mayHats:mayItems.map(h=>offer(h.id)),antQuotedAt:time};
 }
 function requireShop(p,r,live){
  if(!live||live.owner||live.teamId!=null||p.visitOwner||p.visitTeamId!=null||p.server!==r.server)
   fail('ROOM','请回到原站台的白蚁窝。');
  if(isDeploymentDraining?.())fail('PAUSE','服务器正在更新，请稍后再试。',503);
 }
 function buyWand(p,r,live){
  requireShop(p,r,live);
  const item=wandOffer(p);
  if(r.ticket!==item.ticket||r.price!==item.price||r.currency!==item.currency||r.item!==item.id)
   fail('QUOTE','魔法棒数量或余额已变，请刷新后再确认。');
  // Keep the original magic purchase ledger, inventory stack and mission
  // hooks inside the island transaction. buyMagic already saves the profile.
  const paid=buyMagic(p.account,{itemId:item.id,quantity:1,price:item.price,currency:item.currency,requestId:r.requestId});
  if(paid.replayed)fail('CONFLICT','请从原柜台核对这笔魔法棒收据。');
  Object.assign(r,{changed:true,payment:paid.receipt,coins:-item.price,balanceBefore:p.coins,
   balanceAfter:paid.profile.coins,countBefore:item.count,countAfter:magicCount(paid.profile.inventory.items,item.id)});
  return paid.profile;
 }
 function buy(p,r,live){
  requireShop(p,r,live);
  const {dentalHat,candle,gemini,otherStars,octoberHats,prince,princess,summerHats,sportsHats,schoolHats,girlsHats,lightHats,maskHats,heroHats,mayHats}=quote(p,r.at),hat=goods.get(r.item);
  const g=[dentalHat,candle,gemini,...otherStars,...octoberHats,prince,princess,...summerHats,...sportsHats,...schoolHats,...girlsHats,...lightHats,...maskHats,...heroHats,...mayHats].find(row=>row.id===r.item);
  if(!hat||!g||g.currency!==r.currency)fail('QUOTE','请重新打开盒帽柜。');
  if(g.ticket!==r.ticket||g.price!==r.price)fail('QUOTE','优惠、帽子或余额有变化，请刷新后再确认。');
  if(g.owned||g.listed)fail('OWNED',g.owned?'你已经拥有'+g.name+'了。':g.name+'还在跳蚤市场托管。');
  if(p.inventory.caps.length>=10000)fail('FULL','请先整理盒帽栏。');
  if(hat.currency==='coins'){
   const balanceBefore=p.coins;
   if(!Number.isSafeInteger(balanceBefore)||balanceBefore<g.price)fail('FUNDS','盒币不足，先去赚些盒币吧。');
   p.coins-=g.price;
   p.inventory.caps.push([g.id,g.name,0,'Infinity']);
   shopPurchased(p,{itemId:g.id,receiptId:'ant-coins-'+r.requestId});
   Object.assign(r,{changed:true,expiresAt:g.expiresAt,coins:-g.price,payment:{
    kind:'antHatCoins',currency:'coins',itemId:g.id,requestId:r.requestId,
    balanceBefore,balanceAfter:p.coins,coinsSpent:g.price
   }});
   return;
  }
  const requestId=r.requestId.replace(/^([a-f0-9]{8})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{12})$/,'$1-$2-$3-$4-$5');
  const paid=wallet().purchaseBoxCrystalItem(p.account,{itemId:g.id,currency:'crystals',price:g.price,requestId},{
   resolveItem:()=>({...hat,price:g.price,shopChannel:'ant-mall'}),
   grantItem:(_,item,id)=>{
    p.inventory.caps.push([item.id,item.name,0,'Infinity']);
    shopPurchased(p,{itemId:item.id,receiptId:id});
   }
  });
  // The outer island transaction saves the profile and serves all retries.
  if(paid.replayed)fail('CONFLICT','请核对原来的盒帽收据。');
  Object.assign(r,{changed:true,payment:paid.receipt,expiresAt:g.expiresAt});
 }
 return {quote,buy,buyWand};
}
