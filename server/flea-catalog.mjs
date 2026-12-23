import {FRUIT,names as fruitNames} from '../public/legacy/canvas/arcade/board.mjs';
import {islandItem} from './island-catalog.mjs';
import {growthItem} from './growth-store.mjs';
import {pearlItem,pearlIcon} from './pearl-store.mjs';
import {magicItem} from './magic-catalog.mjs';
import {isRental} from './quay.mjs';
import {CATALOG} from './catalog.mjs';
import {DREAM_WINGS} from './dream-catalog.mjs';
import {CRAFT_RECIPES} from './craft-catalog.mjs';
import {envoyFurniture} from './video-furniture.mjs';
import {FURNITURE} from './life-catalog.mjs';
import {MINERALS,mineralFor} from './mining-catalog.mjs';
import {existsSync} from 'node:fs';
export const FLEA_RULES=Object.freeze({rulesVersion:'local-flea-market-v1',zones:50,slotsPerZone:20,rentCoins:200,rentStartHour:9,rentEndHour:21,timezone:'Asia/Shanghai',utcOffsetMs:28800000,rentalDuration:null,rentalMode:'until-manual-release',refundCoins:0,transactionFee:0,maxListings:20,maxQuantity:100,maxUnitPrice:1000000,maxBalance:1000000000,capacities:Object.freeze({items:10000,gems:2000,furniture:200,caps:10000,transports:10000}),sourceCategories:Object.freeze(['magic-items','gems','miscellaneous']),localCategories:Object.freeze(['items','gems','furniture','caps','transports']),originalCategoryRestrictions:null,originalSalePrices:null,originalRentalDuration:null,originalTimezone:null,originalListingProtocol:null,originalTransactionFee:null,missionTrigger:'openStall-or-openShelf'});
const aliases=new Map(CATALOG.flatMap(item=>[item.id,...(item.aliases||[])].map(id=>[id,item.id])));for(const [a,b]of [['baozi','10180'],['no7','10020'],['10024','guard']])aliases.set(a,b);
export const fleaItemIdentity=(category,id)=>category==='gems'?(mineralFor(id)?.id??String(id)):['caps','transports'].includes(category)?aliases.get(String(id))??String(id):String(id);
const safeText=value=>typeof value==='string'&&value.length>0&&value.length<=120&&!/[\u0000-\u001f\u007f]/.test(value);
const iconCache=new Map();
function existingIcon(category,itemId,cap,furniture){const key=category+':'+itemId;if(iconCache.has(key))return iconCache.get(key);const ids=[itemId,...(cap?.aliases||[]),...(itemId==='n95'?['N95']:[])],paths=category==='items'?ids.flatMap(id=>['/legacy/UI/item/'+id+'.png','/legacy/UI/magicProps/'+id+'.png']):category==='furniture'?(furniture?.image?[furniture.image]:[]):ids.flatMap(id=>['/legacy/canvas/mall/assets/wear/'+id+'.png','/legacy/canvas/mall/assets/wear/'+id+'.svg','/legacy/canvas/mall/assets/wear/transport/'+id+'-v1.png','/legacy/canvas/mall/assets/wear/custom/'+id+'/s.png']);const icon=paths.find(path=>existsSync(new URL('../public'+path,import.meta.url)))??null;iconCache.set(key,icon);return icon;}
export function fleaItemDescriptor(category,row){
 if(category==='furniture'&&/^1431[789]$/.test(String(row?.[0])))return null;
 if(category==='items'&&['12013','12124','12044','12052','12053','12067','16012','16023','16024','12137','16025'].includes(String(row?.[1])))return null;
 if(category==='caps'&&(row?.[4]==='envoy-shop-v1'||row?.[4]==='envoy-warrior-v1'||row?.[4]==='envoy-witch-v1'||row?.[4]==='cupid-v1'||row?.[4]==='basket-v1'||row?.[4]==='sports-v1'||row?.[4]==='ring-prize-v1'||row?.[4]==='career-v1'||row?.[4]==='festival-v1'||row?.[4]==='tree-v1'||row?.[4]==='club-v1'||row?.[4]==='rally-v1'||row?.[4]==='memory-v1'||row?.[4]==='whisper-special-v1'||isRental(row)||DREAM_WINGS.some(item=>item.id===String(row?.[0]))||['10035','10001','rookie','share','10104','bee','10112','kucha','10026'].includes(String(row?.[0]))))return null;
 if(!FLEA_RULES.localCategories.includes(category)||!Array.isArray(row)||row.length<2||row.length>8||row.some(value=>value!==null&&!['string','number','boolean'].includes(typeof value)))return null;
 const storedId=category==='items'?row[1]:row[0],rawId=typeof storedId==='string'?storedId:Number.isSafeInteger(storedId)&&storedId>=0?String(storedId):null,name=category==='items'?row[0]:row[1];if(!rawId||!/^[A-Za-z0-9_-]{1,80}$/.test(rawId)||!safeText(name))return null;
 const itemId=fleaItemIdentity(category,rawId),mineral=category==='gems'?mineralFor(rawId):null;if(category==='gems'&&!mineral)return null;
 if(category==='furniture'&&envoyFurniture(itemId))return null;
 const furniture=category==='furniture'?FURNITURE.find(item=>item.id===itemId):null;if(category==='furniture'&&!/^14\d{3}$/.test(itemId))return null;
 if(category==='items'&&itemId==='12139')return {category,itemId,name:'蜂蜜',icon:'/legacy/life/yard/honey.svg'};
 if(category==='items'&&itemId==='12108')return {category,itemId,name:'果实',icon:'/legacy/life/yard/fruit.svg'};
 if(category==='items'&&itemId==='16029')return {category,itemId,name:'蜂王卡',icon:'/legacy/UI/item/16029.svg'};
 if(category==='items'&&itemId==='12102')return {category,itemId,name:'星星',icon:'/legacy/UI/item/12102.svg'};
 if(category==='items'&&itemId==='12121')return {category,itemId,name:'密语魔法球',icon:'/legacy/UI/item/12121.svg'};
 if(category==='items'&&FRUIT.includes(itemId))
   return {category,itemId,name:fruitNames[itemId],icon:'/legacy/UI/item/'+itemId+'.svg'};
 const island=category==='items'&&islandItem(itemId);
 if(island)return island.bound?null:{category,itemId,name:island.name,icon:island.icon};
 const growth=category==='items'&&growthItem(itemId);
 if(growth)return {category,itemId,name:growth.name,icon:growth.icon};
 const sea=category==='items'&&pearlItem(itemId);
 if(sea)return {category,itemId,name:sea.name,icon:pearlIcon(itemId)};
 const prop=category==='items'&&magicItem(itemId);
 if(prop?.awardOnly)return null;
 if(prop)return {category,itemId,name:prop.name,icon:'/legacy/'+prop.icon};
 const cap=CATALOG.find(item=>item.id===itemId),craft=CRAFT_RECIPES.find(item=>item.id===itemId);
 return {category,itemId,name:mineral?.name||furniture?.name||cap?.name||craft?.name||(category==='caps'&&itemId==='10318'?'小帮工':name),icon:mineral?.icon||furniture?.image||craft?.icon||existingIcon(category,itemId,cap,furniture)};
}
export const fleaRentOpen=time=>{const within=((time+FLEA_RULES.utcOffsetMs)%86400000+86400000)%86400000;return within>=FLEA_RULES.rentStartHour*3600000&&within<FLEA_RULES.rentEndHour*3600000;};
export const fleaCatalog=()=>structuredClone({rules:FLEA_RULES,rulesVersion:FLEA_RULES.rulesVersion,categories:FLEA_RULES.localCategories,sources:{rent:'MarketModule.as:36-56; 200 coins, 9:00-21:00, one stall, occupied-slot error',open:'Shell checkClickPoint: myFleaBox_wolf.swf and market_fox.swf invoke pitch_0; entering scene/renting/listing/purchase alone does not',categories:'1046 dialogue confirms magic items, gems, miscellaneous; loadUpGoods also receives furniture config, which alone does not establish historical sale restrictions'},reconstructed:['Shanghai timezone adaptation; persistent until manual release; no rent refund; zero transaction fee','seller-defined coin price; inventory custody/quantity limits; actual owned furniture and unequipped caps/transports supported locally','server-specific zones with twenty 1-based slots; one globally active stall per account; synchronous transactions and receipts'],minerals:MINERALS.map(item=>({id:item.id,legacyId:item.legacyId,name:item.name,icon:item.icon}))});
