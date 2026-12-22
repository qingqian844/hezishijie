import {SPIRIT_SPECIES} from './spirit-catalog.mjs';
import {ApiError} from './auth.mjs';

// 7k7k 178142 specifies bamboo and sticky rice, with a double portion
// on weekends. The 6/21–7/4 activity is replayed on 14 claim days (178292).
// The base quantity and nonconsecutive days are local choices.
const DAY=86400000,ZONE=8*3600000;
const seeds=['22000025','22000012'],limit=14;
const fail=(code,message)=>{throw new ApiError(409,code,message);};
// 7k7k 178164 names eggs. The chosen four species, one redemption per
// account and the two units of each harvested material are local rules.
const choices=Object.freeze(SPIRIT_SPECIES.map(({id,name,element})=>Object.freeze({id,name,element})));
const materials=Object.freeze(seeds.map(id=>Object.freeze({id,quantity:2})));
export function createFarmPrince({db,one,run,addSeeds,grantPrinceEgg,princeEggStatus}){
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
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS farm_prince_egg ON farm_receipts(actor) WHERE action='princeEgg'`);
  function priorEgg(account){
    const row=one("SELECT id,detail FROM farm_receipts WHERE actor=? AND action='princeEgg'",account);
    return row&&{receiptId:row.id,...JSON.parse(row.detail)};
  }
  function offer(profile){
    const claimed=priorEgg(profile.account)?.princeEgg??null;
    return {version:1,materials,choices,claimed,...princeEggStatus(profile,claimed?.eggId)};
  }
  function exchange(profile,data,body,time,receiptId){
    if(body.confirmed!==true||body.offerVersion!==1||!choices.some(c=>c.id===body.speciesId))
      throw new ApiError(400,'PRINCE_EGG_CHOICE','请重新确认想要的精灵蛋和材料');
    const prior=priorEgg(profile.account);
    if(prior){
      if(prior.princeEgg.id!==body.speciesId)fail('PRINCE_EGG_CLAIMED','已经选过精灵蛋啦');
      return {...prior,replayed:true,message:'已核对兑换记录，没有重复扣料或发蛋'};
    }
    for(const {id,quantity} of materials){
      const n=data.produce[id]??0;
      if(!Number.isSafeInteger(n)||n<quantity)fail('PRINCE_MATERIALS','请先在农场收获足够的糯米和竹材');
    }
    const egg=grantPrinceEgg(profile,body.speciesId);
    for(const {id,quantity} of materials)data.produce[id]-=quantity;
    const saved={princeEgg:{id:egg.id,eggId:egg.eggId,materials,claimedAt:time,version:1}};
    run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',receiptId,profile.account,profile.account,'princeEgg',0,JSON.stringify(saved),time);
    return {...saved,receiptId,replayed:false,message:'兑换成功，精灵蛋已送入孵化箱，等你开始孵化'};
  }
  return {claim,exchange,view:(profile,time)=>({...current(profile.account,time).view,
    ...(princeEggStatus?{egg:offer(profile)}:{})})};
}
