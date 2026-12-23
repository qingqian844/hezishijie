import {createHash} from 'node:crypto';
import {CATALOG} from './catalog.mjs';
import {mallAward} from './mall-points.mjs';
import {fail} from './island-inventory.mjs';

// 7k7k · 173488 and 173489, May 24. This replay uses the current shop's
// crystal price and starred points. No other shelf inherits this discount.
const hat=CATALOG.find(h=>h.id==='10243'&&h.category==='caps');
const points=mallAward(hat);
export function createAntMall({wallet,activeTrial,reserved,shopPurchased,isDeploymentDraining}){
 function quote(p,time){
  const {account,server}=p;
  const boxCrystals=wallet().getBoxCrystals(account).boxCrystals;
  const expiresAt=activeTrial(account,time)?.expiresAt??null;
  const owned=p.inventory.caps.some(row=>String(row[0])===hat.id);
  const listed=!!reserved(account,hat.id);
  const price=expiresAt?Math.floor(hat.price*4/5):hat.price;
  const ticket=createHash('sha256').update(JSON.stringify(['termitarium',account,server,hat.id,price,
    owned,listed,expiresAt,boxCrystals.revision])).digest('hex').slice(0,32);
  return {boxCrystals,gemini:{id:hat.id,name:hat.name,listPrice:hat.price,points,price,expiresAt,owned,listed,ticket}};
 }
 function buy(p,r,live){
  if(!live||live.owner||live.teamId!=null||p.visitOwner||p.visitTeamId!=null||p.server!==r.server)
   fail('ROOM','请回到原站台的白蚁窝。');
  if(isDeploymentDraining?.())fail('PAUSE','服务器正在更新，请稍后再试。',503);
  const {gemini:g}=quote(p,r.at);
  if(g.ticket!==r.ticket||g.price!==r.price)fail('QUOTE','体验、帽子或余额有变化，请刷新后再确认。');
  if(g.owned||g.listed)fail('OWNED',g.owned?'你已经拥有双子座了。':'双子座还在跳蚤市场托管。');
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
  if(paid.replayed)fail('CONFLICT','请核对原来的双子座收据。');
  Object.assign(r,{changed:true,payment:paid.receipt,expiresAt:g.expiresAt});
 }
 return {quote,buy};
}
