import {createHash,randomInt,randomUUID} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {FARM_FLIP_RULES as R,FARM_FLIP_REWARDS as REWARDS,farmFlipCatalog,farmFlipDay} from './farm-flip-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const seeds=REWARDS.filter(r=>r.cropId),paper=REWARDS.find(r=>r.materialId==='31000001');
const paperFits=n=>Number.isSafeInteger(n+paper.quantity);
const ownScene=p=>p.scene===R.scene&&(!p.visitOwner||p.visitOwner===p.account);
// These methods own the transaction; life-store supplies its current readers
// and writers. Chance, stock, receipt and profile version commit together.
export function createFarmFlipStore({readHome,grantMaterials,activeTrial=()=>null,db,one,run,transaction,now=Date.now,requireProfile,persist,readFarm,saveFarm,farmView,purchaseBoxCrystalItem,getBoxCrystals,randomIndex=randomInt}){
  if(typeof randomIndex!=='function')throw new TypeError('Farm flip requires server RNG');
  // The original account/day primary rule stays in place for free reveals.
  // A trial turn references today's first receipt. A paid credit is independent of both.
  db.exec(`CREATE TABLE IF NOT EXISTS farm_flip_chances(
    id TEXT PRIMARY KEY REFERENCES box_crystal_shop_receipts(id),account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL CHECK(length(request_id)=36),after_id TEXT NOT NULL REFERENCES farm_receipts(id),
    day TEXT NOT NULL CHECK(length(day)=10),created_at INTEGER NOT NULL CHECK(created_at BETWEEN 0 AND 253402271999999),
    UNIQUE(account,request_id),UNIQUE(after_id)) STRICT;
    CREATE TRIGGER IF NOT EXISTS farm_flip_chance_guard BEFORE INSERT ON farm_flip_chances
    WHEN NOT EXISTS(SELECT 1 FROM box_crystal_shop_receipts p JOIN farm_receipts r ON r.id=NEW.after_id
      WHERE p.id=NEW.id AND p.account=NEW.account AND p.request_id=NEW.request_id
        AND p.item_id='farm-flip:'||NEW.after_id AND p.crystals_spent=8
        AND p.created_at=NEW.created_at AND r.actor=p.account AND r.owner=p.account
        AND r.action='flip' AND json_extract(r.detail,'$.result.day')=NEW.day
        AND NEW.day=strftime('%Y-%m-%d',NEW.created_at/1000,'unixepoch','+8 hours'))
    BEGIN SELECT RAISE(ABORT,'farm flip payment mismatch'); END;`);
  // Rebuild only the legacy seed-only indexes. Source receipts, payment
  // credits and inventories stay in place. Copy free before dependent trial
  // rows, then retire the old indexes in reverse order, all or nothing.
  transaction(()=>{
    const legacy=['farm_flip_reveals','farm_flip_bonus_reveals','farm_flip_trial_reveals']
      .filter(table=>one("SELECT 1 FROM pragma_table_info(?) WHERE name='crop_id'",table));
    if(legacy.length){
      db.exec('DROP TRIGGER IF EXISTS farm_flip_receipt_guard; DROP TRIGGER IF EXISTS farm_flip_bonus_guard; DROP TRIGGER IF EXISTS farm_flip_trial_guard;');
      for(const table of legacy)db.exec(`ALTER TABLE ${table} RENAME TO ${table}_v3`);
    }
    for(const kind of ['free','paid','trial'])install(kind);
    for(const table of legacy)db.exec(`INSERT INTO ${table} SELECT * FROM ${table}_v3 ORDER BY rowid`);
    for(const table of legacy.reverse())db.exec(`DROP TABLE ${table}_v3`);
  });
  function install(kind){
    const paid=kind==='paid',trial=kind==='trial';
    const table=paid?'farm_flip_bonus_reveals':trial?'farm_flip_trial_reveals':'farm_flip_reveals';
    db.exec(`CREATE TABLE IF NOT EXISTS ${table}(
    id TEXT PRIMARY KEY REFERENCES farm_receipts(id),account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL CHECK(length(request_id) BETWEEN 8 AND 80),request_hash TEXT NOT NULL CHECK(length(request_hash)=64),
    day TEXT NOT NULL CHECK(length(day)=10),card_index INTEGER NOT NULL CHECK(card_index BETWEEN 0 AND 8),
    prize_index INTEGER NOT NULL CHECK(prize_index BETWEEN 0 AND 5),prize_id TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK(quantity=CASE WHEN prize_index=5 THEN 3 ELSE 2 END),created_at INTEGER NOT NULL CHECK(created_at BETWEEN 0 AND 253402271999999),
    ${paid?'chance_id TEXT NOT NULL UNIQUE REFERENCES farm_flip_chances(id),':''}
    ${trial?'trial_after TEXT NOT NULL UNIQUE REFERENCES farm_flip_reveals(id),':''}
    CHECK(prize_id=CASE prize_index WHEN 0 THEN '22000001' WHEN 1 THEN '22000002' WHEN 2 THEN '22000004' WHEN 3 THEN '22000005' WHEN 4 THEN '22000027' WHEN 5 THEN '31000001' END),
    CHECK(strftime('%Y-%m-%d',created_at/1000,'unixepoch','+8 hours') IS NOT NULL AND day=strftime('%Y-%m-%d',created_at/1000,'unixepoch','+8 hours')),
    ${paid?'':'UNIQUE(account,day),'}
    UNIQUE(account,request_id)) STRICT;
    CREATE TRIGGER IF NOT EXISTS ${paid?'farm_flip_bonus_guard':trial?'farm_flip_trial_guard':'farm_flip_receipt_guard'} BEFORE INSERT ON ${table}
    WHEN ${paid?`NOT EXISTS(SELECT 1 FROM farm_flip_chances c WHERE c.id=NEW.chance_id AND c.account=NEW.account AND c.created_at<=NEW.created_at)
      OR EXISTS(SELECT 1 FROM farm_flip_reveals WHERE account=NEW.account AND request_id=NEW.request_id)
      OR `:trial?`NOT EXISTS(SELECT 1 FROM farm_flip_reveals f WHERE f.id=NEW.trial_after AND f.account=NEW.account
        AND f.day=NEW.day AND f.created_at<=NEW.created_at)
      OR EXISTS(SELECT 1 FROM farm_flip_reveals WHERE account=NEW.account AND request_id=NEW.request_id)
      OR EXISTS(SELECT 1 FROM farm_flip_bonus_reveals WHERE account=NEW.account AND request_id=NEW.request_id)
      OR `:''}NOT EXISTS(SELECT 1 FROM farm_receipts r WHERE r.id=NEW.id AND r.actor=NEW.account AND r.owner=NEW.account
      AND r.action='flip' AND r.crystal_delta=0 AND r.created_at=NEW.created_at
      AND json_extract(r.detail,'$.requestId')=NEW.request_id AND json_extract(r.detail,'$.result.requestId')=NEW.request_id
      AND json_extract(r.detail,'$.result.receiptId')=NEW.id AND json_extract(r.detail,'$.result.day')=NEW.day
      AND json_extract(r.detail,'$.result.cardIndex')=NEW.card_index
      AND json_extract(r.detail,'$.result.reward.quantity')=NEW.quantity
      AND CASE WHEN NEW.prize_index=5 THEN
          json_extract(r.detail,'$.result.reward.materialId')=NEW.prize_id AND json_type(r.detail,'$.result.reward.cropId') IS NULL
        ELSE json_extract(r.detail,'$.result.reward.cropId')=NEW.prize_id AND json_type(r.detail,'$.result.reward.materialId') IS NULL END
      AND json_extract(r.detail,'$.result.createdAt')=NEW.created_at
      AND json_extract(r.detail,'$.result.trialAfterId') IS ${trial?'NEW.trial_after':'NULL'}
      AND json_extract(r.detail,'$.result.chanceId') IS ${paid?'NEW.chance_id':'NULL'})
    BEGIN SELECT RAISE(ABORT,'farm flip receipt mismatch'); END;`);
  }
  function checkedTime(){const time=now();try{farmFlipDay(time);}catch{fail(409,'FARM_FLIP_TIME_INVALID','服务器时间无效');}return time;}
  function capacity(farm){
    if(!farm.seeds||typeof farm.seeds!=='object'||Array.isArray(farm.seeds))fail(409,'FARM_DATA_INVALID','农场种子库存资料无效');
    for(const item of seeds){const n=Object.hasOwn(farm.seeds,item.cropId)?farm.seeds[item.cropId]:0;if(!Number.isSafeInteger(n)||n<0||n>R.maxSeedInventory)fail(409,'FARM_DATA_INVALID','农场种子库存资料无效');}
    return seeds.every(item=>(farm.seeds[item.cropId]??0)+item.quantity<=R.maxSeedInventory);
  }
  function requireCapacity(board){
    if(!paperFits(board.paperStock))fail(409,'MATERIAL_CAPACITY','格子屋放不下 3 张纸板，请先整理材料仓库');
    if(!board.capacityAvailable)fail(409,'SEED_CAPACITY','种子仓库已满，请先使用一些种子再翻牌');
  }
  const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value);
  const byNonce=(actor,id)=>one('SELECT * FROM farm_flip_reveals WHERE account=? AND request_id=?',actor,id)
    ||one('SELECT * FROM farm_flip_bonus_reveals WHERE account=? AND request_id=?',actor,id)
    ||one('SELECT * FROM farm_flip_trial_reveals WHERE account=? AND request_id=?',actor,id);
  function result(row){
    return {cardIndex:row.card_index,reward:{...REWARDS[row.prize_index]},receiptId:row.id,requestId:row.request_id,
      day:row.day,createdAt:row.created_at,...(row.trial_after?{trialAfterId:row.trial_after}:{}),...(row.chance_id?{chanceId:row.chance_id}:{})};
  }
  function purchase(row){
    return {requestId:row.request_id,chanceId:row.id,afterId:row.after_id,day:row.day,price:R.paid.advertisedPrice,
      currency:R.paid.currency,createdAt:row.created_at};
  }
  function view(profile,farm,time){
    const actor=profile.account,day=farmFlipDay(time);
    const free=one('SELECT * FROM farm_flip_reveals WHERE account=? AND day=?',actor,day);
    const purchased=one(`SELECT c.* FROM farm_flip_chances c JOIN box_crystal_shop_receipts p ON p.id=c.id
      WHERE c.account=? ORDER BY p.wallet_revision DESC LIMIT 1`,actor);
    const spent=purchased&&one('SELECT * FROM farm_flip_bonus_reveals WHERE chance_id=?',purchased.id);
    // Free, trial, then purchased. Activating a trial after a paid turn
    // still gives the second free turn, without replacing a saved credit.
    const trial=activeTrial(actor,time);
    const second=free&&one('SELECT * FROM farm_flip_trial_reveals WHERE trial_after=?',free.id);
    const trialAfterId=trial&&free&&!second?free.id:null;
    const paidReady=!!(purchased&&!spent),active=free&&!trialAfterId&&paidReady?purchased.id:null;
    const limit=trial?R.envoy.advertisedDailyLimit:R.dailyFreeLimit;
    const remaining=!free?limit:trialAfterId||active?1:0;
    let last=second||free;
    if(free&&spent?.day===day){
      const latest=second&&one('SELECT id FROM farm_receipts WHERE id IN (?,?) ORDER BY rowid DESC LIMIT 1',second.id,spent.id);
      if(!latest||latest.id===spent.id)last=spent;
    }
    const materials=readHome(actor).workshop?.quantities;
    const paperStock=materials&&Object.hasOwn(materials,paper.materialId)?materials[paper.materialId]:0;
    if(!Number.isSafeInteger(paperStock)||paperStock<0)fail(409,'FARM_DATA_INVALID','格子屋纸板库存资料无效');
    const shown=remaining?null:last,lastGrant=last?result(last):null;
    const lastResult=shown?lastGrant:null,accessible=ownScene(profile),capacityAvailable=capacity(farm)&&paperFits(paperStock);
    const canUse=accessible&&capacityAvailable;
    const board=active||trialAfterId&&'trial:'+trialAfterId||actor+':'+day+(shown?.chance_id?':'+shown.chance_id:'');
    return {owner:{account:actor,name:profile.name},day,limit,remaining,boardId:'farm-flip:'+board,
      trialAfterId,trialUntil:trial?.expiresAt??null,
      cards:Array.from({length:R.cardCount},(_,cardIndex)=>shown?.card_index===cardIndex?{cardIndex,reward:{...lastResult.reward}}:null),
      lastResult,lastGrant,accessible,paperStock,capacityAvailable,canReveal:canUse&&remaining>0,rules:R,
      lastPurchase:purchased?purchase(purchased):null,chanceId:active,paidReady,
      canBuy:canUse&&!!shown&&!paidReady&&typeof purchaseBoxCrystalItem==='function'&&typeof getBoxCrystals==='function'};
  }
  function response(profile,farm,time,extra={}){
    const state=view(profile,farm,time);
    const wallet=getBoxCrystals?.(profile.account)?.boxCrystals;
    return {profile,farm:farmView(profile,farm,time),farmFlip:state,serverTime:time,...(wallet?{boxCrystals:wallet}:{}),...extra};
  }
  function getFarmFlip(account){
    return transaction(()=>{
      const profile=requireProfile(requireAccount(account)),time=checkedTime(),farm=readFarm(profile.account,time);
      return response(profile,farm,time);
    });
  }

  // The recording shows the 8-crystal confirmation but not the actual debit.
  // Reuse the wallet transaction; bind each offer to the most recent exhausted board.
  function buyFarmFlipChance(account,body){
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['requestId','afterId','currency','price'].includes(key)))fail(400,'UNKNOWN_FIELD','购买请求包含不允许的字段');
    if(!uuid(body.requestId)||!uuid(body.afterId))fail(400,'INVALID_FLIP_REQUEST','购买编号无效，请重新打开格子');
    if(body.currency!==R.paid.currency||body.price!==R.paid.advertisedPrice)fail(409,'FLIP_PRICE_CHANGED','翻牌价格已更新，请重新读取');
    const actor=requireAccount(account),{afterId,requestId}=body;
    return transaction(()=>{
      const profile=requireProfile(actor),time=checkedTime(),farm=readFarm(actor,time);
      const prior=one('SELECT * FROM farm_flip_chances WHERE account=? AND request_id=?',actor,requestId);
      if(prior){
        if(prior.after_id!==afterId)fail(409,'FLIP_REQUEST_CONFLICT','此编号已用于另一轮翻牌');
        return response(profile,farm,time,{purchase:purchase(prior),replayed:true});
      }
      if(byNonce(actor,requestId))fail(409,'FLIP_REQUEST_CONFLICT','此编号已用于翻牌');
      if(!ownScene(profile))fail(403,'FARM_FLIP_SCENE_REQUIRED','请回到自己的农场翻牌');
      const board=view(profile,farm,time);
      requireCapacity(board);
      if(!board.canBuy||board.lastResult?.receiptId!==afterId)fail(409,'FLIP_BOARD_CHANGED','请先使用当前翻牌机会，或重新读取格子');
      const itemId='farm-flip:'+afterId,price=R.paid.advertisedPrice,currency='crystals';
      const paid=purchaseBoxCrystalItem(actor,{itemId,requestId,currency,price},{
        resolveItem:()=>({id:itemId,name:'幸运格子额外机会',currency,price,purchasable:true}),grantItem:()=>{}
      });
      const receipt=paid.receipt;
      if(paid.replayed||receipt?.itemId!==itemId||receipt.requestId!==requestId||receipt.crystalsSpent!==price||
          !uuid(receipt.id)||farmFlipDay(receipt.createdAt)!==board.day)fail(409,'FLIP_BOARD_CHANGED','翻牌资料已更新，请重试');
      run('INSERT INTO farm_flip_chances(id,account,request_id,after_id,day,created_at) VALUES(?,?,?,?,?,?)',
        receipt.id,actor,requestId,afterId,board.day,receipt.createdAt);
      persist(profile);
      const saved=one('SELECT * FROM farm_flip_chances WHERE id=?',receipt.id);
      return response(profile,farm,receipt.createdAt,{purchase:purchase(saved),replayed:false});
    });
  }

  function revealFarmFlip(account,body){
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['cardIndex','requestId','chanceId','trialAfterId'].includes(key)))fail(400,'UNKNOWN_FIELD','翻牌请求包含不允许修改的字段');
    if(!Number.isSafeInteger(body.cardIndex)||body.cardIndex<0||body.cardIndex>=R.cardCount)fail(400,'INVALID_FLIP_CARD','请选择九个格子中的一个');
    if(typeof body.requestId!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(body.requestId)||
       ('chanceId' in body&&!uuid(body.chanceId))||('trialAfterId' in body&&(!uuid(body.trialAfterId)||'chanceId' in body)))fail(400,'INVALID_FLIP_REQUEST','翻牌请求编号无效');
    const actor=requireAccount(account),{requestId,cardIndex,chanceId,trialAfterId}=body;
    const hash=createHash('sha256').update(JSON.stringify({cardIndex,chanceId,trialAfterId})).digest('hex');
    return transaction(()=>{
      const profile=requireProfile(actor),time=checkedTime(),day=farmFlipDay(time),farm=readFarm(actor,time);
      const prior=byNonce(actor,requestId);
      if(prior){
        if(prior.request_hash!==hash)fail(409,'FLIP_REQUEST_CONFLICT','这个编号已经用于另一个格子');
        return response(profile,farm,time,{result:result(prior),receiptId:prior.id,requestId,replayed:true,message:'已返回原翻牌结果'});
      }
      if(one('SELECT 1 FROM farm_flip_chances WHERE account=? AND request_id=?',actor,requestId))fail(409,'FLIP_REQUEST_CONFLICT','此编号已用于购买');
      if(!ownScene(profile))fail(403,'FARM_FLIP_SCENE_REQUIRED','请回到自己的农场翻牌');
      const board=view(profile,farm,time);
      if((trialAfterId??null)!==board.trialAfterId)fail(409,'FLIP_BOARD_CHANGED','密使机会已变更，请重新读取格子');
      if(!chanceId&&(!board.remaining||board.chanceId))fail(409,'FARM_FLIP_DAILY_LIMIT','今天的免费翻牌机会已用完，请重新读取');
      if(chanceId&&board.chanceId!==chanceId)fail(409,'FLIP_BOARD_CHANGED','这次机会已变更，请重新读取');
      requireCapacity(board);
      const prizeIndex=randomIndex(REWARDS.length);if(!Number.isSafeInteger(prizeIndex)||prizeIndex<0||prizeIndex>=REWARDS.length)fail(409,'FARM_FLIP_RANDOM_INVALID','翻牌暂时无法完成，请重试');
      const reward={...REWARDS[prizeIndex]},id=randomUUID(),revealed={cardIndex,reward,receiptId:id,requestId,day,createdAt:time,...(trialAfterId?{trialAfterId}:{}),...(chanceId?{chanceId}:{})};
      if(reward.materialId)grantMaterials(actor,[{id:reward.materialId,quantity:reward.quantity}],time);
      else farm.seeds[reward.cropId]=(farm.seeds[reward.cropId]??0)+reward.quantity;
      run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',id,actor,actor,'flip',0,JSON.stringify({result:revealed,requestId}),time);
      const params=[id,actor,requestId,hash,day,cardIndex,prizeIndex,reward.cropId??reward.materialId,reward.quantity,time];
      if(chanceId)run('INSERT INTO farm_flip_bonus_reveals VALUES(?,?,?,?,?,?,?,?,?,?,?)',...params,chanceId);
      else if(trialAfterId)run('INSERT INTO farm_flip_trial_reveals VALUES(?,?,?,?,?,?,?,?,?,?,?)',...params,trialAfterId);
      else run('INSERT INTO farm_flip_reveals VALUES(?,?,?,?,?,?,?,?,?,?)',...params);
      persist(profile);saveFarm(actor,farm,time);
      return response(profile,farm,time,{result:revealed,receiptId:id,requestId,replayed:false,message:reward.materialId?'纸板 +3，已放入格子屋材料仓库':reward.name+'种子 +'+reward.quantity+'，已放入种子仓库'});
    });
  }
  return {farmFlipCatalog,getFarmFlip,revealFarmFlip,buyFarmFlipChance};
}
