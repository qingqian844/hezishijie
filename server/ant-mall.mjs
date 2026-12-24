import {createHash} from 'node:crypto';
import {CATALOG} from './catalog.mjs';
import {mallAward} from './mall-points.mjs';
import {fail} from './island-inventory.mjs';

// 7k7k 173488/173489: the Gemini offer. 5068 109841: the four summer
// hats, including the lotus parasol on 10 August. The two offers are separate.
const summer=['10162','ice','10160','10161'];
const goods=new Map(['10243','10245',...summer].map(id=>[id,CATALOG.find(h=>h.id===id&&h.category==='caps')]));
// 7k7k 178291, 21–27 June 2012 inclusive. Repeat by Shanghai calendar
// date in the local replay; the full price applies outside these seven days.
function princeSaleEnd(time){
 const offset=8*3600000,d=new Date(time+offset);
 if(d.getUTCMonth()!==5||d.getUTCDate()<21||d.getUTCDate()>27)return null;
 return Date.UTC(d.getUTCFullYear(),5,28)-offset;
}
export const isAntHat=id=>goods.has(id);
export function createAntMall({wallet,activeTrial,reserved,shopPurchased,isDeploymentDraining}){
 function quote(p,time){
  const {account,server}=p;
  const boxCrystals=wallet().getBoxCrystals(account).boxCrystals;
  const caps=new Set(p.inventory.caps.map(row=>String(row[0])));
  function offer(id){
   const hat=goods.get(id);
   const expiresAt=id==='10243'?(activeTrial(account,time)?.expiresAt??null):
    id==='10245'?princeSaleEnd(time):null;
   const owned=caps.has(id)||!!hat.aliases?.some(alias=>caps.has(alias));
   const listed=!!reserved(account,id);
   const price=expiresAt?Math.floor(hat.price*(id==='10245'?9:8)/10):hat.price;
   const ticket=createHash('sha256').update(JSON.stringify(['termitarium',account,server,id,price,
     owned,listed,expiresAt,boxCrystals.revision])).digest('hex').slice(0,32);
   return {id,name:hat.name,listPrice:hat.price,points:mallAward(hat),price,expiresAt,owned,listed,ticket};
  }
  return {boxCrystals,gemini:offer('10243'),prince:offer('10245'),summerHats:summer.map(offer)};
 }
 function buy(p,r,live){
  if(!live||live.owner||live.teamId!=null||p.visitOwner||p.visitTeamId!=null||p.server!==r.server)
   fail('ROOM','请回到原站台的白蚁窝。');
  if(isDeploymentDraining?.())fail('PAUSE','服务器正在更新，请稍后再试。',503);
  const {gemini,prince,summerHats}=quote(p,r.at),hat=goods.get(r.item);
  const g=[gemini,prince,...summerHats].find(row=>row.id===r.item);
  if(!hat||!g)fail('QUOTE','请重新打开盒帽柜。');
  if(g.ticket!==r.ticket||g.price!==r.price)fail('QUOTE','优惠、帽子或余额有变化，请刷新后再确认。');
  if(g.owned||g.listed)fail('OWNED',g.owned?'你已经拥有'+g.name+'了。':g.name+'还在跳蚤市场托管。');
  if(p.inventory.caps.length>=10000)fail('FULL','请先整理盒帽栏。');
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
 return {quote,buy};
}
