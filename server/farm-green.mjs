import {ApiError} from './auth.mjs';

// 2013-06-20 announcement (7k7k 587982) gives the crop, leaves, a hat
// and the closing day. The hat ID is inferred from config.xml. In this
// replay three distinct harvests fill the card. They keep their produce.
const cropId='22000043',hatId='10368',name='绿色精灵帽',need=3;
const zone=8*3600000;
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const fail=(code,text,status=409)=>{throw new ApiError(status,'FARM_GREEN_'+code,text);};
export const GREEN_ACTIONS={greenHat:['action','server','cropId','quantity','confirmed','requestId']};
function season(time){
  const day=new Date(time+zone);
  return day.getUTCFullYear()>=2013&&day.getUTCMonth()===5&&day.getUTCDate()>=20&&day.getUTCDate()<=26;
}

export function createFarmGreen({db,run,requireFarmRoom,isDeploymentDraining}){
  // Count only the leaves actually issued by this build. Old clown harvests
  // stay untouched, even after an update or a replay of a sports receipt.
  const issued="action='harvest' AND json_type(detail,'$.greenLeaf')='object'";
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS farm_green_plant
    ON farm_receipts(actor,json_extract(detail,'$.greenLeaf.plot'),json_extract(detail,'$.greenLeaf.plantedAt'))
    WHERE ${issued};
    CREATE UNIQUE INDEX IF NOT EXISTS farm_green_hat ON farm_receipts(actor) WHERE action='greenHat';`);
  const earned=db.prepare(`SELECT count(*) AS n FROM farm_receipts WHERE actor=? AND ${issued}`);
  const plant=db.prepare(`SELECT id,detail FROM farm_receipts WHERE actor=? AND ${issued}
    AND json_extract(detail,'$.greenLeaf.plot')=? AND json_extract(detail,'$.greenLeaf.plantedAt')=?`);
  const gift=db.prepare("SELECT id,detail FROM farm_receipts WHERE actor=? AND action='greenHat'");
  const owns=profile=>profile.inventory.caps.some(item=>String(item[0])===hatId);
  function view(profile,time){
    const row=gift.get(profile.account);
    return {active:season(time),cropId,hatId,name,need,owned:owns(profile),inferred:true,
      leaves:row?0:earned.get(profile.account).n,redeemed:row?JSON.parse(row.detail).greenHat.at:null};
  }
  function pick(profile,context,body,plot,time){
    if(plot.cropId!==cropId||!season(time))return;
    const before=earned.get(profile.account).n;
    if(before>=need||owns(profile)||gift.get(profile.account))return;
    requireFarmRoom(profile,context,'收集小绿叶','FARM_GREEN_ROOM');
    if(body.cropId!==cropId||body.plantedAt!==plot.plantedAt)fail('PLANT','请重新确认这株七彩小丑。');
    return {plot:plot.id,plantedAt:plot.plantedAt,cropId,at:time,before,after:before+1};
  }
  function exchange(profile,context,body,time,receiptId){
    const {account,server}=profile,{requestId}=body;
    requireFarmRoom(profile,context,'兑换绿色精灵帽','FARM_GREEN_ROOM');
    if(body.confirmed!==true||body.quantity!==need||body.cropId!==cropId||
       !Number.isSafeInteger(body.server)||typeof requestId!=='string'||!uuid.test(requestId))
      fail('FORM','请确认用三片小绿叶换一顶帽子。',400);
    if(body.server!==server)fail('STATION','换站后请重新查看。');
    const old=gift.get(account);
    if(old){
      const detail=JSON.parse(old.detail);
      if(detail.requestId!==requestId)fail('TAKEN','绿色精灵帽已经兑换过了。');
      if(detail.greenHat.server!==server)fail('STATION','请在原站台核对收据。');
      return {...detail,receiptId:old.id,replayed:true,message:'已核对原收据，没有重复兑换。'};
    }
    if(isDeploymentDraining?.())fail('PAUSED','农场正在整理，请稍后再来。',503);
    if(owns(profile))fail('OWNED','背包里已经有绿色精灵帽了。');
    if(earned.get(account).n!==need)fail('SHORT','三片小绿叶还没集齐。');
    if(profile.inventory.caps.length>=10000)fail('FULL','请先整理盒帽栏。');
    profile.inventory.caps.push([hatId,name,0,'Infinity']);
    const detail={requestId,greenHat:{requestId,server,cropId,hatId,name,at:time,before:need,after:0}};
    run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',receiptId,account,account,'greenHat',0,JSON.stringify(detail),time);
    return {...detail,receiptId,replayed:false,message:'绿色精灵帽已放进背包。'};
  }
  return {view,pick,exchange,previous:(...args)=>plant.get(...args)};
}
