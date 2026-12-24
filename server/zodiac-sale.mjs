// Box paper 246 and 251: all twelve zodiac hats, 60% of the original
// list price in the mall. The date of withdrawal is not known. Replay
// the April 25 update week annually, without stacking existing discounts.
const ids=Object.freeze(['10238','10240','10243','10246','10252','10259',
 '10264','10268','10354','10358','10365','10236']);
const offset=8*3600000;
export function zodiacShow(time){
 const year=new Date(time+offset).getUTCFullYear();
 const start=Date.UTC(year,3,25)-offset,end=Date.UTC(year,4,2)-offset;
 return {ids,serverTime:time,active:time>=start&&time<end,
  changeAt:time<start?start:time<end?end:Date.UTC(year+1,3,25)-offset};
}
export function zodiacPrice(item,show){
 if(!show.active||item?.category!=='caps'||!ids.includes(item.id))return item;
 const originalPrice=item.originalPrice??item.price;
 return {...item,price:Math.floor(originalPrice*3/5),originalPrice,discountLabel:'6折',zodiacUntil:show.changeAt};
}
