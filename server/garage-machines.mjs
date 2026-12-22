import {ApiError} from './auth.mjs';
import {GARAGE_RULES as R,GARAGE_TIRE,garageBuildingLevel} from './garage-catalog.mjs';

// The ten groups and one-way replacement come from the June 2012 guide.
// Only the basic toolbox and normal tire have an existing recorded path.
// Other names, gates, prices, intervals and output amounts are local.
const groups=[
 ['fire','消防','灭火器',1,300,1,6,1],
 ['repair','维修','工具箱',1,0,1,4,1],
 ['tire','轮胎','轮胎',2,800,5,12,3],
 ['rest','休闲','休息椅',2,450,2,9,2],
 ['power','能源','充电站',2,600,2,12,2],
 ['check','检测','检测仪',3,700,3,16,3],
 ['air','充气','充气泵',3,750,3,18,3],
 ['wash','洗车','洗车器',4,900,4,24,4],
 ['lift','起重','升降台',4,1000,4,26,5],
 ['paint','喷漆','喷漆枪',5,1200,5,32,6]
];
const basicToolbox={id:'simpleToolbox',name:'简易工具箱',level:1,price:0,intervalMs:R.equipmentMs,energy:R.equipmentEnergy,garageXp:R.equipmentGarageXp};
export const MACHINES=Object.freeze(groups.map(([kind,label,noun,level,price,mins,energy,xp])=>{
 const tiers=[1,2,3].map(tier=>{
  const base=tier===1&&(kind==='repair'?basicToolbox:kind==='tire'?GARAGE_TIRE:null);
  const offer=base||{
   id:'garage-'+kind+'-'+tier,name:['简易','精良','豪华'][tier-1]+noun,
   level:level+[0,1,4][tier-1],price:price+[0,550,1300][tier-1],intervalMs:mins*60000,
   energy:energy*[1,2,3][tier-1],garageXp:xp+[0,1,3][tier-1]
  };
  return Object.freeze({...offer,kind,tier,legacy:!!base,resource:'machine',amount:1,
   currency:'energy',priceProvenance:'local-machines-v1'});
 });
 return Object.freeze({kind,label,tiers:Object.freeze(tiers)});
}));
const catalog=MACHINES.flatMap(group=>group.tiers);
export const machineOffer=id=>catalog.find(s=>s.id===id&&!s.legacy);
const current=(data,k)=>k==='repair'?data.equipment:k==='tire'?data.tire:data.machines?.[k];
const fail=(code,msg)=>{throw new ApiError(409,'GARAGE_MACHINE_'+code,msg);};

export function machineView(data,device){
 return Object.fromEntries(MACHINES.flatMap(({kind})=>{
  const row=current(data,kind);
  const spec=row&&machineOffer(row.id);
  const view=spec?{...device(row),energy:spec.energy,garageXp:spec.garageXp,intervalMs:spec.intervalMs}:device(row);
  return row?[[kind,view]]:[];
 }));
}

export function buyMachine({profile,body,data,time,receiptId,rulesVersion}){
 const offer=machineOffer(body.offerId);
 if(!offer)throw new ApiError(400,'GARAGE_MACHINE_ITEM','请选择可购买的设备');
 const previous=current(data,offer.kind),tier=previous?catalog.find(s=>s.id===previous.id)?.tier:0;
 if((previous?.id??null)!==body.previousId||offer.tier!==tier+1)
  fail('CHANGED','这类设备已变化，请重新查看下一档');
 if(garageBuildingLevel(data)<offer.level)fail('LEVEL','需要车库 LV'+offer.level);
 if(previous&&time>=previous.readyAt)fail('COLLECT','旧设备还有产出，请先收取再换新');
 const energyBefore=data.energy;
 if(energyBefore!==body.expectedEnergy)fail('BALANCE','能量已变化，请核对最新余额再购买');
 if(energyBefore<offer.price)fail('ENERGY','车库能量不足，先去收取设备产出吧');
 data.energy-=offer.price;
 // Switching an active machine preserves time already spent on the cycle.
 const row={id:offer.id,name:offer.name,installedAt:time,readyAt:previous?.readyAt??time+offer.intervalMs};
 if(offer.kind==='repair')data.equipment=row;
 else if(offer.kind==='tire')data.tire=row;
 else (data.machines??={})[offer.kind]=row;
 return {receiptId,account:profile.account,requestId:body.requestId,marketReceiptId:body.marketReceiptId,
  offerId:offer.id,quantity:1,currency:'energy',unitPrice:offer.price,totalPrice:offer.price,
  energyBefore,energyAfter:data.energy,previousId:previous?.id??null,resource:offer.resource,
  unitAmount:1,amount:1,resourceBefore:tier,resourceAfter:offer.tier,readyAt:row.readyAt,
  createdAt:time,rulesVersion,priceProvenance:offer.priceProvenance,missionMode:'purchase',reward:null};
}

// Called only after both the new installation and market purchase exist in
// the transaction. A device consumes energy, it never increases a wallet.
export function validMachinePayment(data,detail,offer){
 const row=current(data,offer.kind),previous=catalog.find(s=>s.kind===offer.kind&&s.tier===offer.tier-1);
 return detail.currency==='energy'&&detail.quantity===1&&detail.resourceAfter===offer.tier&&
  detail.previousId===(previous?.id??null)&&Number.isSafeInteger(detail.energyBefore)&&
  detail.energyBefore>=offer.price&&detail.energyBefore<=R.maxResource&&
  detail.energyAfter===detail.energyBefore-offer.price&&data.energy===detail.energyAfter&&
  row?.id===offer.id&&row.installedAt===detail.createdAt&&row.readyAt===detail.readyAt&&
  row.readyAt>row.installedAt&&garageBuildingLevel(data)>=offer.level;
}

export function collectMachine(data,body,time,random,recordProduction){
 const offer=machineOffer(body.deviceId);
 if(!offer||!Number.isSafeInteger(body.readyAt))throw new ApiError(400,'GARAGE_MACHINE_ITEM','请选择设备与产出时间');
 const row=current(data,offer.kind);
 if(row?.id!==offer.id||row.readyAt!==body.readyAt)fail('CHANGED','设备或产出已经变化，请刷新后查看');
 if(time<row.readyAt)fail('WAIT','设备还在运转');
 if(data.wrenches<1)fail('WRENCH','至少要有一把扳手才能收取，收取时不扣除');
 if(data.energy+offer.energy>R.maxResource)fail('FULL','能量已满，请先使用一些能量');
 const wrenches=data.wrenches<R.maxResource&&random(0,8)===0?1:0;
 data.energy+=offer.energy;data.xp+=offer.garageXp;data.wrenches+=wrenches;
 row.readyAt=time+offer.intervalMs;
 // The two starter tasks track their equipment family through replacements.
 recordProduction(data,offer.kind==='repair'?basicToolbox.id:offer.kind==='tire'?GARAGE_TIRE.id:offer.id);
 return {equipmentId:offer.id,energy:offer.energy,garageXp:offer.garageXp,wrenches,
  previousReadyAt:body.readyAt,readyAt:row.readyAt};
}
