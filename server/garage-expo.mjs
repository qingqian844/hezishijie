import {ApiError} from './auth.mjs';

// May 8, 2013, issues 256/257/260. The annual replay and rounding once
// per order are local. Equipment and research are separate from these tabs.
const hour=3600000,offset=8*hour;
export function garageExpo(time){
 if(!Number.isSafeInteger(time))return null;
 const year=new Date(time+offset).getUTCFullYear();
 const start=Date.UTC(year,4,9)-offset,end=Date.UTC(year,4,23)-offset;
 return year>=2013&&start<=time&&time<end?{year,start,end,percent:80,version:1}:null;
}
export function expoQuote(base,count,expo){
 const original=base.price*count;
 if(!expo)return {offer:base,total:original};
 const total=Math.ceil(original*4/5),price=Math.ceil(base.price*4/5);
 return {offer:{...base,listPrice:base.price,price},total,
  receipt:{version:1,year:expo.year,percent:80,listPrice:base.price,original,saved:original-total}};
}
export function expoCatalog(book,time){
 const expo=garageExpo(time);
 if(!expo)return book;
 const price=row=>expoQuote(row,1,expo).offer;
 return {...book,expo,offers:book.offers.map(price),parkingCards:book.parkingCards.map(price),
  snowEntry:price(book.snowEntry),showcase:book.showcase.map(price)};
}
function changed(){
 throw new ApiError(409,'GARAGE_EXPO_QUOTE','车展价格已变化，请重新打开车车商城核对。');
}
export function marketQuote(base,body,open,time,station){
 const expo=garageExpo(time);
 if(!base||(expo?.year??0)!==(open.expoYear??0)||time<open.createdAt)changed();
 const quote=expoQuote(base,body.quantity??1,expo);
 if(body.action==='buyMarket'){
  if(!expo?Object.hasOwn(body,'expoYear'):body.expoYear!==expo.year||body.server!==station||
    body.confirmed!==true||body.totalPrice!==quote.total)changed();
 }else if(expo&&body.price!==quote.total)changed();
 return quote;
}
export function verifyMarketQuote(base,opening,detail,machine){
 if(!base)return null;
 const expo=machine?null:garageExpo(detail.createdAt),q=expoQuote(base,detail.quantity,expo);
 if(!machine&&(opening.expoYear??0)!==(expo?.year??0))return null;
 if(expo){
  if(expo.year!==garageExpo(opening.createdAt)?.year||!detail.expo||
     Object.entries(q.receipt).some(([key,n])=>detail.expo[key]!==n))return null;
 }else if(detail.expo!==undefined)return null;
 return q;
}
