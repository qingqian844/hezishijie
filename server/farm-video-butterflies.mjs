import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {butterflyKind,butterflyHouse} from './farm-pollen-store.mjs';

// 交接录像第 2 集 25:46、25:49。价签可见，没有录下扣款或花粉结算。
// 仅列八个价格。蝶种、花粉与密使临时位仍取原同一份状态。
const kinds=Object.freeze([
 ['blue',6],['pieris',40],['apollo',10],
 ['swallowtail',65],['pearl',20],['tiger',120],
 ['ring',30],['morpho',150]
].map(([id,cost])=>Object.freeze({id,name:butterflyKind(id).name,cost})));
// 一、三级沿用本机前两位。第 2 集六级号显示后两位需十五、二十五级，未补造高等级经验。
const levels=Object.freeze([1,3,15,25]);
const fail=(code,message,status=409)=>{throw new ApiError(status,'BUTTERFLY_'+code,message);};
const conflict=()=>fail('CONFLICT','这张召唤单的版本、蝶种或报价不同，请核对原单。');
const validTicket=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const validServer=v=>Number.isSafeInteger(v)&&v>=1&&v<=120;
const price=id=>kinds.find(k=>k.id===id)?.cost;
const fields=['action','account','server','kind','ticket','unitPrice','confirmed','requestId'];
export function videoButterflyOrder(body,account){
 if(!body||Array.isArray(body)||Object.keys(body).length!==fields.length||!fields.every(k=>Object.hasOwn(body,k))||
    body.action!=='summonVideoButterfly'||body.confirmed!==true||body.account!==account||
    !validServer(body.server)||!validTicket(body.ticket)||typeof body.requestId!=='string'||
    typeof body.kind!=='string'||!Number.isSafeInteger(body.unitPrice)||price(body.kind)!==body.unitPrice)
  fail('REQUEST','请按录像价签重新确认本人的蝶种与魔法水晶。',400);
 return body;
}
export function videoHouse(profile,data,time,level,trial,maxLevel){
 const house=butterflyHouse(data,level,trial,time);
 const {fastSlot,envoySlots=0,envoyUntil=null}=house;
 const regularCapacity=Math.max(fastSlot,levels.filter(v=>level>=v).length);
 const capacity=regularCapacity+envoySlots;
 const overflow=Math.max(0,data.butterflies.length-capacity);
 // 只核画面上的报价与余位。相同余额下已有蝴蝶不同，也需要重新选定。
 const ticket=createHash('sha256').update(JSON.stringify([
  'video',profile.account,profile.server,level,fastSlot,envoyUntil,data.magicCrystals,
  data.butterflies.map(b=>[b?.id,b?.kind,b?.createdAt]),kinds,levels
 ])).digest('hex');
 return {levels,maxLevel,fastSlot,regularCapacity,envoySlots,envoyUntil,capacity,overflow,kinds,ticket};
}
export function checkVideoPrice(order,profile,house,paused){
 if(order.server!==profile.server)fail('ROOM','已经换站，请回自家农场核对录像价签。');
 if(paused)fail('PAUSE','正在更新蝴蝶之家，请稍后再试。',503);
 if(order.ticket!==house.ticket)fail('CHANGED','蝶位、余额或报价已变化，请重新查看录像价签。');
}
export function checkVideoReceipt(row,saved,account,kind,requestId,order){
 if(saved?.mode!=='video'||saved.butterfly?.kind!==kind)conflict();
 const validId=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
 const {butterfly:b,ticket,cost,before,after,server}=saved;
 if(row.owner!==account||!validId(row.id)||!validId(b.id)||!Number.isSafeInteger(row.created_at)||
    row.created_at<0||b.createdAt!==row.created_at||saved.requestId!==requestId||
    !validTicket(ticket)||!validServer(server)||!Number.isSafeInteger(cost)||cost!==price(kind)||
    row.crystal_delta!==-cost||!Number.isSafeInteger(before)||!Number.isSafeInteger(after)||
    after<0||before-after!==cost)fail('RECEIPT','录像召唤单需要核对，请勿重复召唤。');
 if(order&&(ticket!==order.ticket||order.unitPrice!==cost||server!==order.server))conflict();
 return {receiptId:row.id,butterfly:{id:b.id,kind,createdAt:b.createdAt},cost,before,after,saleServer:server};
}
