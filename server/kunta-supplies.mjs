// itemList.xml type_60: names, effect families, duration, energy.
// Secret-order costs and the single active slot are local game rules.
// The source 999999 values are placeholders, never real purchase prices.
import {ApiError} from './auth.mjs';
import {ONLINE_GIFT_RULES} from './online-gift-catalog.mjs';

// 7k7k 180704 and 5068 103236 agree on all three locations, five
// pillows and 20 energy. No original item number was found. This is
// kept out of the exchange catalog and the regular profile inventory.
export const PILLOW=Object.freeze({itemId:'july-pillow',name:'西川婴儿塑型枕',energy:20});
const scenes=Object.freeze(['7','6','4']);
export function pillowView(state){
 const record=state.julyPillow;
 if(record&&(!scenes.includes(record.scene)||!Number.isSafeInteger(record.claimedAt)||
   !Number.isSafeInteger(record.left)||record.left<0||record.left>5))
  error('PILLOW_RECORD','请核对七月赠礼记录');
 return {...PILLOW,places:[...scenes],claimedAt:record?.claimedAt??null,scene:record?.scene??null,left:record?.left??0};
}
export function claimPillow(state,body,time){
 if(!scenes.includes(body.scene))error('PILLOW_PLACE','请到干巴巴湿地、吐哈拉沙漠或巴拉布城东领取');
 if(state.julyPillow)error('PILLOW_TAKEN','已经领取过五个塑型枕，请在隐卫背包中查看');
 state.julyPillow={claimedAt:time,scene:body.scene,left:5};
 return {supply:{action:body.action,itemId:PILLOW.itemId,spent:0,...state.julyPillow},message:'已领到五个塑型枕，去道场行囊确认使用。'};
}

export const tonics=Object.freeze([
 ['60040002','小瓶药水',3],['60040001','中瓶药水',5],['60040000','大瓶药水',8],
 ['60040004','露水酸奶',10],['60040003','大旺红枣',15],['60040005','人参叶',20],
 ['60040007','马鞭草',25],['60040006','苦石莲',30],['60040010','金银花',35],
 ['60040011','枸杞',40],['60040009','山药',45],['60040012','番红花',50]
].map(([itemId,name,energy])=>Object.freeze({itemId,name,energy})));

const families=[
 ['双倍经验','xp',2,5,'有经验入账时获得双倍经验，满级不耗次数。'],
 ['三倍经验','xp',3,10,'有经验入账时获得三倍经验，满级不耗次数。'],
 ['双倍掉落','drop',2,4,'获得双倍橡皮筋或副本首胜合成材料，不增加盒币和密令。'],
 ['三倍掉落','drop',3,8,'获得三倍橡皮筋或副本首胜合成材料，不增加盒币和密令。'],
 ['暴击','crit',1,3,'每场第一次普通攻击必定暴击，造成双倍伤害。'],
 ['闪避','evade',1,3,'每场首次受到正数伤害时自动闪避一次。'],
 ['先手','first',1,2,'每场首次普通攻击抢先出手，对方这一招无法反击。']
];
const cards=families.flatMap(([name,effect,factor,price,description],i)=>[1,5,10].map((uses,j)=>({
 itemId:String(60000001+i*3+j),name:uses+'次'+name+'卡',label:name+'卡',effect,factor,uses,cost:price*uses,description
})));
const drinks=tonics.map(t=>({...t,cost:Math.ceil(t.energy/2)}));
const offers=cards.concat(drinks);
export const supplyCatalog=()=>structuredClone({cards,drinks,limit:100});
const error=(code,message,status=409)=>{throw new ApiError(status,'KUNTA_SUPPLY_'+code,message);};
function card(id){return cards.find(c=>c.itemId===id);}
function active(state){
 if(!state.activeCard)return null;
 const c=card(state.activeCard),left=state.cardStock?.[state.activeCard];
 if(!c||!Number.isSafeInteger(left)||left<1||left>100)error('INVALID','请核对战斗卡记录');
 return c;
}
export function supplyView(state){
 const c=active(state);
 return {active:c?{...c,left:state.cardStock[c.itemId]}:null,stock:{...state.cardStock}};
}
// itemList.xml 60000001 · 1 次双倍经验卡。体验只赠一份，和普通兑换共用次数。
export const ENVOY_CARD='60000001';
function stockCard(state,item){
 const bag=state.cardStock??={},n=bag[item.itemId]??0;
 if(!Number.isSafeInteger(n)||n<0||n+item.uses>100)error('LIMIT','这种战斗卡最多累计 100 次');
 return bag[item.itemId]=n+item.uses;
}
export function stockWinterCard(state){
 return stockCard(state,card(ENVOY_CARD));
}
export function stockSaleCard(state,itemId){
 if(itemId!=='60000003'&&itemId!=='60000012')error('INVALID','请核对密使商城战斗卡');
 return stockCard(state,card(itemId));
}
export function claimEnvoyCard(state,body,trial,time){
 if(state.envoyCard)error('TAKEN','已领取过密使经验卡，请查看原记录');
 if(!trial||time>=trial.expiresAt)error('ENVOY','需要有效的密使体验，请先去城东看海报。');
 const item=card(ENVOY_CARD),left=stockCard(state,item);
 state.envoyCard={itemId:item.itemId,claimedAt:time,left};
 return {supply:{action:body.action,...state.envoyCard,spent:0},message:'密使经验卡已入背包，不扣密令。'};
}
export function provision(state,profile,body,persist){
 const {action,itemId}=body,item=offers.find(row=>row.itemId===itemId);
 if(!item)error('ITEM','没有这种补给',400);
 const changing=action==='switchCard';
 const receipt={action,itemId,spent:0};
 if(changing){
  if(!item.uses)error('CARD','精力道具请在道场使用',400);
  if(!state.cardStock?.[itemId])error('EMPTY','这张卡的次数已用完');
  state.activeCard=state.activeCard===itemId?null:itemId;
  receipt.active=active(state)?.itemId??null;
  return {supply:receipt,message:(receipt.active?'已启用':'已暂停')+'：'+item.name};
 }
 if(!Number.isSafeInteger(state.secretOrders)||state.secretOrders<item.cost)error('ORDERS','密令不足，可在训练和闯塔时收集');
 if(item.uses){
  receipt.left=stockCard(state,item);
 }else{
  const bag=profile.inventory.items;
  if(bag.length>=ONLINE_GIFT_RULES.maxItems)error('FULL','请先给精力补给留出背包空位');
  bag.push([item.name,itemId,3]);persist(profile);
  receipt.tonic=true;
 }
 receipt.spent=item.cost;state.secretOrders-=item.cost;
 return {supply:receipt,message:'已用 '+item.cost+' 密令兑换'+item.name+(item.uses?'，请手动启用。':'，可在道场行囊使用。')};
}

// Freeze the chosen card together with the rest of the encounter. Consumption
// is deferred until terminal settlement, including an already-used combat effect
// on an abandoned battle. A duplicate turn never reaches this path twice.
export function freezeCard(state,b){
 const c=active(state);
 if(c)b.card={itemId:c.itemId,effect:c.effect,factor:c.factor,label:c.label,used:false};
}
export function multiplier(b,effect){
 return b.card?.effect===effect?b.card.factor:1;
}
export function settleCard(state,b,result,freeXp=0){
 if(!b.card)return;
 const c=active(state);
 if(!c||c.itemId!==b.card.itemId||c.effect!==b.card.effect||c.factor!==b.card.factor)
  error('CHANGED','战斗卡与开局记录不符');
 if(c.effect==='xp'&&result.xpAdded>freeXp&&!result.envoyXp||c.effect==='drop'&&(result.bandsAdded>0||result.material?.quantity>0))
  b.card.used=true;
 if(!b.card.used)return;
 const left=--state.cardStock[c.itemId];
 if(!left){delete state.cardStock[c.itemId];state.activeCard=null;}
 result.cardUsed={itemId:c.itemId,left};
}
