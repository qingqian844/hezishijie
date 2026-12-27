import {ApiError} from './auth.mjs';

// 7k7k 173493、173897 的活动期为 2012 年 5 月 24 日至 6 月 6 日。
// 普通品种和从首次领取起连续 14 个北京自然日，是本机重温选择。
const seedId='22000023',version=1,days=14,zone=8*3600000,span=86400000;
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const fail=(code,message,status=409)=>{throw new ApiError(status,'PUMPKIN_'+code,message);};
export const PUMPKIN_ACTIONS={pumpkinSeeds:['action','owner','server','day','seedId','quantity','offerVersion','confirmed','requestId']};

export function createPumpkinBasket({db,run,addSeeds,requireFarmRoom,isDeploymentDraining}){
  // 按角色记录首次成功领取的日期。换站、换场景和中途缺席都不重置日期。
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS pumpkin_seed_day ON farm_receipts(actor,json_extract(detail,'$.pumpkinGift.day')) WHERE action='pumpkinSeeds';"+
    "CREATE UNIQUE INDEX IF NOT EXISTS pumpkin_seed_order ON farm_receipts(actor,json_extract(detail,'$.requestId')) WHERE action='pumpkinSeeds';");
  const history=db.prepare("SELECT count(*) AS count,min(json_extract(detail,'$.pumpkinGift.day')) AS startDay,"+
    "max(json_extract(detail,'$.pumpkinGift.day')) AS lastDay FROM farm_receipts WHERE actor=? AND action='pumpkinSeeds'");
  const receipt=db.prepare("SELECT id,detail FROM farm_receipts WHERE actor=? AND action='pumpkinSeeds' AND json_extract(detail,'$.requestId')=?");
  function view(account,time){
    const {count,startDay,lastDay}=history.get(account),day=Math.floor((time+zone)/span);
    const weekday=(day+4)%7,quantity=weekday===0||weekday===6?4:2;
    const expired=startDay!==null&&day>=startDay+days;
    return {version,seedId,quantity,day,nextAt:(day+1)*span-zone,days,count,startDay,lastDay,expired,
      claimed:lastDay===day,canClaim:!expired&&(lastDay===null||lastDay<day),reconstructed:true};
  }
  function claim(profile,context,data,body,time,receiptId){
    const {account,server}=profile,{requestId,day,quantity,offerVersion}=body;
    requireFarmRoom(profile,context,'领取小灰猪送的南瓜种子','PUMPKIN_ROOM');
    if(body.owner!==account||body.seedId!==seedId||body.confirmed!==true||!Number.isSafeInteger(day)||day<0||
       !Number.isSafeInteger(body.server)||!Number.isSafeInteger(offerVersion)||!Number.isSafeInteger(quantity)||
       typeof requestId!=='string'||!uuid.test(requestId))
      fail('FORM','请在自己的农场重新确认种子和数量。',400);
    if(body.server!==server)fail('STATION','已换站，请重新打开南瓜篮。');

    // 先查原单，跨午夜或活动结束后仍能找回回执，仓库返回当前实际库存。
    const old=receipt.get(account,requestId);
    if(old){
      const detail=JSON.parse(old.detail),r=detail.pumpkinGift;
      if(r.server!==server||r.seedId!==body.seedId||r.quantity!==quantity||r.day!==day||r.version!==offerVersion)
        fail('ORDER','领取内容与原单不同，请重新查看南瓜篮。');
      return {...detail,receiptId:old.id,replayed:true,message:'已核对领取记录，没有重复发放。'};
    }
    if(isDeploymentDraining?.())fail('PAUSED','农场正在整理，请稍后再来。',503);
    const v=view(account,time);
    if(day!==v.day||offerVersion!==version||quantity!==v.quantity||v.lastDay!==null&&v.lastDay>day)
      fail('REFRESH','日期或领取数量有变化，请重新确认。');
    if(v.expired)fail('ENDED','本次南瓜篮重温已经结束。');
    if(v.claimed)fail('CLAIMED','今天已领过南瓜种子，请到仓库查看。');
    const before=data.seeds[seedId]??0;
    addSeeds(data,{id:seedId,quantity});
    const detail={requestId,pumpkinGift:{server,day,version,seedId,quantity,startDay:v.startDay??day,
      number:v.count+1,before,after:data.seeds[seedId],at:time}};
    run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',receiptId,account,account,'pumpkinSeeds',0,JSON.stringify(detail),time);
    return {...detail,receiptId,replayed:false,message:quantity+' 颗南瓜种子已放入仓库。'};
  }
  return {view,claim};
}
