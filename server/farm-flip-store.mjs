import {createHash,randomInt,randomUUID} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {FARM_FLIP_RULES as R,FARM_FLIP_REWARDS as REWARDS,farmFlipCatalog,farmFlipDay} from './farm-flip-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const ownScene=p=>p.scene===R.scene&&(!p.visitOwner||p.visitOwner===p.account);
// These methods own the transaction; life-store supplies its current readers
// and writers. Chance, seed stock, receipt and profile version commit together.
export function createFarmFlipStore({db,one,run,transaction,now=Date.now,requireProfile,persist,readFarm,saveFarm,farmView,randomIndex=randomInt}){
  if(typeof randomIndex!=='function')throw new TypeError('Farm flip requires server RNG');
  db.exec(`CREATE TABLE IF NOT EXISTS farm_flip_reveals(
    id TEXT PRIMARY KEY REFERENCES farm_receipts(id),account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL CHECK(length(request_id) BETWEEN 8 AND 80),request_hash TEXT NOT NULL CHECK(length(request_hash)=64),
    day TEXT NOT NULL CHECK(length(day)=10),card_index INTEGER NOT NULL CHECK(card_index BETWEEN 0 AND 8),
    prize_index INTEGER NOT NULL CHECK(prize_index BETWEEN 0 AND 4),crop_id TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK(quantity=2),created_at INTEGER NOT NULL CHECK(created_at BETWEEN 0 AND 253402271999999),
    CHECK(crop_id=CASE prize_index WHEN 0 THEN '22000001' WHEN 1 THEN '22000002' WHEN 2 THEN '22000004' WHEN 3 THEN '22000005' WHEN 4 THEN '22000027' END),
    CHECK(strftime('%Y-%m-%d',created_at/1000,'unixepoch','+8 hours') IS NOT NULL AND day=strftime('%Y-%m-%d',created_at/1000,'unixepoch','+8 hours')),
    UNIQUE(account,request_id),UNIQUE(account,day)) STRICT;
    CREATE TRIGGER IF NOT EXISTS farm_flip_receipt_guard BEFORE INSERT ON farm_flip_reveals
    WHEN NOT EXISTS(SELECT 1 FROM farm_receipts r WHERE r.id=NEW.id AND r.actor=NEW.account AND r.owner=NEW.account
      AND r.action='flip' AND r.crystal_delta=0 AND r.created_at=NEW.created_at
      AND json_extract(r.detail,'$.requestId')=NEW.request_id AND json_extract(r.detail,'$.result.requestId')=NEW.request_id
      AND json_extract(r.detail,'$.result.receiptId')=NEW.id AND json_extract(r.detail,'$.result.day')=NEW.day
      AND json_extract(r.detail,'$.result.cardIndex')=NEW.card_index
      AND json_extract(r.detail,'$.result.reward.cropId')=NEW.crop_id AND json_extract(r.detail,'$.result.reward.quantity')=NEW.quantity
      AND json_extract(r.detail,'$.result.createdAt')=NEW.created_at)
    BEGIN SELECT RAISE(ABORT,'farm flip receipt mismatch'); END;`);
  function checkedTime(){const time=now();try{farmFlipDay(time);}catch{fail(409,'FARM_FLIP_TIME_INVALID','服务器时间无效');}return time;}
  function capacity(farm){
    if(!farm.seeds||typeof farm.seeds!=='object'||Array.isArray(farm.seeds))fail(409,'FARM_DATA_INVALID','农场种子库存资料无效');
    for(const item of REWARDS){const n=Object.hasOwn(farm.seeds,item.cropId)?farm.seeds[item.cropId]:0;if(!Number.isSafeInteger(n)||n<0||n>R.maxSeedInventory)fail(409,'FARM_DATA_INVALID','农场种子库存资料无效');}
    return REWARDS.every(item=>(farm.seeds[item.cropId]??0)+item.quantity<=R.maxSeedInventory);
  }
  function result(row){return {cardIndex:row.card_index,reward:{...REWARDS[row.prize_index]},receiptId:row.id,requestId:row.request_id,day:row.day,createdAt:row.created_at};}
  function view(profile,farm,time){
    const day=farmFlipDay(time),row=one('SELECT * FROM farm_flip_reveals WHERE account=? AND day=?',profile.account,day),lastResult=row?result(row):null;
    const accessible=ownScene(profile),capacityAvailable=capacity(farm);
    return {owner:{account:profile.account,name:profile.name},day,limit:R.dailyFreeLimit,remaining:row?0:1,boardId:`farm-flip:${profile.account}:${day}`,
      cards:Array.from({length:R.cardCount},(_,cardIndex)=>row?.card_index===cardIndex?{cardIndex,reward:{...lastResult.reward}}:null),
      lastResult,accessible,capacityAvailable,canReveal:accessible&&capacityAvailable&&!row,rules:R};
  }
  function response(profile,farm,time,extra={}){return {profile,farm:farmView(profile,farm,time),farmFlip:view(profile,farm,time),serverTime:time,...extra};}
  function getFarmFlip(account){return transaction(()=>{const profile=requireProfile(requireAccount(account)),time=checkedTime(),farm=readFarm(profile.account,time);return response(profile,farm,time);});}
  function revealFarmFlip(account,body){
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['cardIndex','requestId'].includes(key)))fail(400,'UNKNOWN_FIELD','翻牌请求包含不允许修改的字段');
    if(!Number.isSafeInteger(body.cardIndex)||body.cardIndex<0||body.cardIndex>=R.cardCount)fail(400,'INVALID_FLIP_CARD','请选择九个格子中的一个');
    if(typeof body.requestId!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(body.requestId))fail(400,'INVALID_FLIP_REQUEST','翻牌请求编号无效');
    const actor=requireAccount(account),hash=createHash('sha256').update(JSON.stringify({cardIndex:body.cardIndex})).digest('hex');
    return transaction(()=>{
      const profile=requireProfile(actor),time=checkedTime(),day=farmFlipDay(time),farm=readFarm(actor,time);
      const prior=one('SELECT * FROM farm_flip_reveals WHERE account=? AND request_id=?',actor,body.requestId);
      if(prior){if(prior.request_hash!==hash)fail(409,'FLIP_REQUEST_CONFLICT','这个编号已经用于另一个格子');return response(profile,farm,time,{result:result(prior),receiptId:prior.id,requestId:prior.request_id,replayed:true,message:'已返回原翻牌结果'});}
      if(!ownScene(profile))fail(403,'FARM_FLIP_SCENE_REQUIRED','请回到自己的农场翻牌');
      if(one('SELECT 1 FROM farm_flip_reveals WHERE account=? AND day=?',actor,day))fail(409,'FARM_FLIP_DAILY_LIMIT','今天的免费翻牌机会已用完，明天再来吧');
      if(!capacity(farm))fail(409,'SEED_CAPACITY','种子仓库已满，请先使用一些种子再翻牌');
      const prizeIndex=randomIndex(REWARDS.length);if(!Number.isSafeInteger(prizeIndex)||prizeIndex<0||prizeIndex>=REWARDS.length)fail(409,'FARM_FLIP_RANDOM_INVALID','翻牌暂时无法完成，请重试');
      const reward={...REWARDS[prizeIndex]},id=randomUUID(),revealed={cardIndex:body.cardIndex,reward,receiptId:id,requestId:body.requestId,day,createdAt:time};
      farm.seeds[reward.cropId]=(farm.seeds[reward.cropId]??0)+reward.quantity;
      run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',id,actor,actor,'flip',0,JSON.stringify({result:revealed,requestId:body.requestId}),time);
      run('INSERT INTO farm_flip_reveals VALUES(?,?,?,?,?,?,?,?,?,?)',id,actor,body.requestId,hash,day,body.cardIndex,prizeIndex,reward.cropId,reward.quantity,time);
      persist(profile);saveFarm(actor,farm,time);
      return response(profile,farm,time,{result:revealed,receiptId:id,requestId:body.requestId,replayed:false,message:`${reward.name}种子 +${reward.quantity}，已放入种子仓库`});
    });
  }
  return {farmFlipCatalog,getFarmFlip,revealFarmFlip};
}
