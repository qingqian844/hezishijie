import {ApiError} from './auth.mjs';

// 7k7k 178142 specifies bamboo and sticky rice, with a double portion
// on weekends. The 6/21–7/4 activity is replayed on 14 claim days (178292).
// The base quantity and nonconsecutive days are local choices.
const DAY=86400000,ZONE=8*3600000;
const seeds=['22000025','22000012'],limit=14;
const fail=(code,message)=>{throw new ApiError(409,code,message);};
export function createFarmPrince({db,run,addSeeds}){
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS farm_prince_seed_days
    ON farm_receipts(actor,json_extract(detail,'$.seedGift.day')) WHERE action='princeSeeds'`);
  const history=db.prepare(`SELECT id,detail FROM farm_receipts WHERE actor=? AND action='princeSeeds'
    ORDER BY created_at DESC LIMIT 15`);
  function current(account,time){
    const day=Math.floor((time+ZONE)/DAY),weekday=(day+4)%7,weekend=weekday===0||weekday===6;
    const claimed=history.all(account),today=claimed.find(row=>JSON.parse(row.detail).seedGift.day===day);
    const count=claimed.length,quantity=weekend?2:1;
    return {today,view:{day,weekend,quantity,items:seeds.map(id=>({id,quantity})),claimed:!!today,count,limit,
      canClaim:!today&&count<limit,nextAt:(day+1)*DAY-ZONE,reconstructed:true}};
  }
  function claim(profile,data,body,time,receiptId){
    const account=profile.account,{today,view}=current(account,time);
    if(body.day!==view.day)fail('PRINCE_DAY','已经换日，请刷新查看今天的种子');
    if(today)return {...JSON.parse(today.detail),replayed:true,receiptId:today.id,message:'今天的种子已入仓，不会重复发放'};
    if(!view.canClaim)fail('PRINCE_FINISHED','本次端午重温的种子已全部领完');
    for(const item of view.items)addSeeds(data,item);
    const saved={seedGift:{day:view.day,number:view.count+1,items:view.items,weekend:view.weekend}};
    run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',receiptId,account,account,'princeSeeds',0,JSON.stringify(saved),time);
    return {...saved,receiptId,replayed:false,message:'糯米、斑竹种子各 '+view.quantity+' 颗已放入仓库'};
  }
  return {claim,view:(account,time)=>current(account,time).view};
}
