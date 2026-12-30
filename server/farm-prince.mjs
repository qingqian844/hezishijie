import {LIFE_RULES,PRINCE_SOFA} from './life-catalog.mjs';
import {SPIRIT_SPECIES} from './spirit-catalog.mjs';
import {takeProduce} from './farm-rice.mjs';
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
    spendHarvest(data);
    const egg=grantPrinceEgg(profile,body.speciesId);
    const saved={princeEgg:{id:egg.id,eggId:egg.eggId,materials,claimedAt:time,version:1}};
    run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',receiptId,profile.account,profile.account,'princeEgg',0,JSON.stringify(saved),time);
    return {...saved,receiptId,replayed:false,message:'兑换成功，精灵蛋已送入孵化箱，等你开始孵化'};
  }
  function spendHarvest(data){
    for(const {id,quantity} of materials){
      const n=data.produce[id]??0;
      if(!Number.isSafeInteger(n)||n<quantity)fail('PRINCE_MATERIALS','请先在农场收获足够的糯米和竹材');
    }
    for(const {id,quantity} of materials)takeProduce(data,id,quantity);
  }
  // 7k7k 178292 specifies one date with the extra gift. Linking that
  // gift to the pumpkin coach in 178164 is a local reconstruction.
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS farm_prince_gift ON farm_receipts(actor) WHERE action='princeGift'`);
  function priorGift(account){
    const row=one("SELECT id,detail FROM farm_receipts WHERE actor=? AND action='princeGift'",account);
    return row&&{receiptId:row.id,...JSON.parse(row.detail)};
  }
  function dates(profile){
    const story=profile.summerStories?.duanwu;
    return story?.step===7&&story.marks===3&&story.dates===1?1:0;
  }
  function giftOffer(profile){
    const stock=profile.inventory.furniture;
    return {version:1,materials,dates:dates(profile),requiredDates:1,sofa:PRINCE_SOFA,space:stock.length<LIFE_RULES.maxFurniture,
      owned:stock.some(row=>row?.[0]===PRINCE_SOFA.id),claimed:priorGift(profile.account)?.princeGift??null};
  }
  function gift(profile,data,body,time,receiptId){
    if(body.confirmed!==true||body.offerVersion!==1)
      throw new ApiError(400,'PRINCE_GIFT_CONFIRM','请重新核对礼物和材料');
    const prior=priorGift(profile.account);
    if(prior)return {...prior,replayed:true,message:'已核对礼物记录，没有重复扣料或发放家具'};
    const stock=profile.inventory.furniture;
    if(stock.some(row=>row?.[0]===PRINCE_SOFA.id))fail('PRINCE_GIFT_OWNED','已经拥有南瓜车沙发啦');
    if(stock.length>=LIFE_RULES.maxFurniture)fail('PRINCE_GIFT_FULL','家具仓库已满，请先腾出一个位置');
    if(!dates(profile))fail('PRINCE_DATE','去找食神奶奶完成快乐过端午，带一颗蜜枣回来吧');
    spendHarvest(data);
    profile.summerStories.duanwu.dates=0;
    stock.push([PRINCE_SOFA.id,PRINCE_SOFA.name,0,'Infinity']);
    const saved={princeGift:{id:PRINCE_SOFA.id,version:1,dates:1,materials,claimedAt:time}};
    run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',receiptId,profile.account,profile.account,'princeGift',0,JSON.stringify(saved),time);
    return {...saved,receiptId,replayed:false,message:'南瓜车沙发已放入小家的家具仓库'};
  }
  return {claim,exchange,gift,view:(profile,time)=>({...current(profile.account,time).view,gift:giftOffer(profile),
    ...(princeEggStatus?{egg:offer(profile)}:{})})};
}
