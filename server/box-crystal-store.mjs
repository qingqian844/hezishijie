import {createHash,randomUUID} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {mallAward} from './mall-points.mjs';

const MAX_BALANCE=1_000_000_000;
const RULES=Object.freeze({initialBalance:0,coinsPerCrystal:1000,towerSkipCost:2,singlePlayerOnly:true});
const SOURCE_KIND='kuntaTowerSkip';
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
function fields(input,allowed){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!allowed.includes(key)))fail(400,'BOX_CRYSTAL_INPUT','盒晶请求包含不允许修改的字段');
 return input;
}
function uuid(value,code){
 if(typeof value!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value))fail(400,code,'盒晶操作编号无效，请重新载入');
 return value.toLowerCase();
}
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** Local, authoritative box crystals. Existing accounts have zero until their
 * first exchange; no profile/farm/practice currency is imported or rewritten.
 * All callbacks are synchronous. An enclosing battle transaction must let any
 * error propagate, so its outcome, mission and this debit roll back together.
 */
export function createBoxCrystalStore({db,one,run,transaction,now=Date.now,requireProfile,persist}){
 const exchangeSchema=name=>`CREATE TABLE IF NOT EXISTS ${name}(
  id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  request_id TEXT NOT NULL CHECK(length(request_id)=36),request_hash TEXT NOT NULL CHECK(length(request_hash)=64),
  quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 10000000),
  coins_per_crystal INTEGER NOT NULL CHECK(coins_per_crystal IN (100,1000)),
  coins_spent INTEGER NOT NULL CHECK(coins_spent=quantity*coins_per_crystal AND coins_spent<=1000000000),
  crystals_added INTEGER NOT NULL CHECK(crystals_added=quantity),
  balance_before INTEGER NOT NULL CHECK(balance_before BETWEEN 0 AND 1000000000),
  balance_after INTEGER NOT NULL CHECK(balance_after=balance_before+crystals_added AND balance_after<=1000000000),
  wallet_revision INTEGER NOT NULL CHECK(wallet_revision BETWEEN 1 AND 9007199254740991),
  created_at INTEGER NOT NULL CHECK(created_at BETWEEN 0 AND 9007199254740991),UNIQUE(account,request_id)) STRICT;`;
 // DDL, historical ledger copy and cross-table request guards must commit as
 // one startup migration. An interrupted/erroring migration leaves the old
 // CHECK(quantity*100) ledger and its triggers intact for a safe retry.
 transaction(()=>{
 db.exec(`CREATE TABLE IF NOT EXISTS box_crystal_wallets(
  account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
  balance INTEGER NOT NULL CHECK(balance BETWEEN 0 AND 1000000000),
  revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),
  created_at INTEGER NOT NULL CHECK(created_at BETWEEN 0 AND 9007199254740991),
  updated_at INTEGER NOT NULL CHECK(updated_at BETWEEN created_at AND 9007199254740991)) STRICT;
 ${exchangeSchema('box_crystal_exchange_receipts')}
 CREATE TABLE IF NOT EXISTS box_crystal_spend_receipts(
  id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  request_id TEXT NOT NULL CHECK(length(request_id)=36),request_hash TEXT NOT NULL CHECK(length(request_hash)=64),
  source_kind TEXT NOT NULL CHECK(source_kind='kuntaTowerSkip'),source_id TEXT NOT NULL CHECK(length(source_id)=36),
  amount INTEGER NOT NULL CHECK(amount=2),
  balance_before INTEGER NOT NULL CHECK(balance_before BETWEEN amount AND 1000000000),
  balance_after INTEGER NOT NULL CHECK(balance_after=balance_before-amount AND balance_after>=0),
  wallet_revision INTEGER NOT NULL CHECK(wallet_revision BETWEEN 1 AND 9007199254740991),
  created_at INTEGER NOT NULL CHECK(created_at BETWEEN 0 AND 9007199254740991),
  UNIQUE(account,request_id),UNIQUE(account,source_id)) STRICT;
 CREATE TABLE IF NOT EXISTS box_crystal_shop_receipts(
  id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  request_id TEXT NOT NULL CHECK(length(request_id)=36),request_hash TEXT NOT NULL CHECK(length(request_hash)=64),
  item_id TEXT NOT NULL CHECK(length(item_id) BETWEEN 1 AND 120),
  item_json TEXT NOT NULL CHECK(json_valid(item_json) AND json_extract(item_json,'$.id')=item_id),
  crystals_spent INTEGER NOT NULL CHECK(crystals_spent BETWEEN 1 AND 1000000000),
  balance_before INTEGER NOT NULL CHECK(balance_before BETWEEN crystals_spent AND 1000000000),
  balance_after INTEGER NOT NULL CHECK(balance_after=balance_before-crystals_spent AND balance_after>=0),
  wallet_revision INTEGER NOT NULL CHECK(wallet_revision BETWEEN 1 AND 9007199254740991),
  created_at INTEGER NOT NULL CHECK(created_at BETWEEN 0 AND 9007199254740991),UNIQUE(account,request_id)) STRICT;`);
 const oldColumns=['id','account','request_id','request_hash','quantity','coins_spent','crystals_added','balance_before','balance_after','wallet_revision','created_at'];
 const columns=db.prepare('PRAGMA table_info(box_crystal_exchange_receipts)').all().map(row=>row.name);
 const migrated=columns.includes('coins_per_crystal'),expected=migrated?[...oldColumns,'coins_per_crystal']:oldColumns;
 if(columns.length!==expected.length||columns.some(name=>!expected.includes(name)))throw new Error('Unsupported box crystal exchange receipt schema');
 if(!migrated){
  if(one("SELECT 1 FROM sqlite_schema WHERE name='box_crystal_exchange_receipts_rate_v2'"))throw new Error('Box crystal migration target already exists');
  db.exec(`DROP TRIGGER IF EXISTS box_crystal_exchange_request_unique;
   DROP TRIGGER IF EXISTS box_crystal_spend_request_unique;
   ${exchangeSchema('box_crystal_exchange_receipts_rate_v2')}
   INSERT INTO box_crystal_exchange_receipts_rate_v2(${oldColumns.join(',')},coins_per_crystal)
    SELECT ${oldColumns.join(',')},100 FROM box_crystal_exchange_receipts;
   DROP TABLE box_crystal_exchange_receipts;
   ALTER TABLE box_crystal_exchange_receipts_rate_v2 RENAME TO box_crystal_exchange_receipts;`);
 }
 db.exec(`CREATE TRIGGER IF NOT EXISTS box_crystal_exchange_request_unique BEFORE INSERT ON box_crystal_exchange_receipts
 WHEN EXISTS(SELECT 1 FROM box_crystal_spend_receipts WHERE account=NEW.account AND request_id=NEW.request_id)
 BEGIN SELECT RAISE(ABORT,'box crystal request already used'); END;
 CREATE TRIGGER IF NOT EXISTS box_crystal_spend_request_unique BEFORE INSERT ON box_crystal_spend_receipts
 WHEN EXISTS(SELECT 1 FROM box_crystal_exchange_receipts WHERE account=NEW.account AND request_id=NEW.request_id)
 BEGIN SELECT RAISE(ABORT,'box crystal request already used'); END;
 CREATE TRIGGER IF NOT EXISTS box_crystal_exchange_current_rate BEFORE INSERT ON box_crystal_exchange_receipts
 WHEN NEW.coins_per_crystal<>1000
 BEGIN SELECT RAISE(ABORT,'new box crystal exchange requires current rate'); END;
 CREATE TRIGGER IF NOT EXISTS box_crystal_shop_request_unique BEFORE INSERT ON box_crystal_shop_receipts
 WHEN EXISTS(SELECT 1 FROM box_crystal_exchange_receipts WHERE account=NEW.account AND request_id=NEW.request_id)
 OR EXISTS(SELECT 1 FROM box_crystal_spend_receipts WHERE account=NEW.account AND request_id=NEW.request_id)
 BEGIN SELECT RAISE(ABORT,'box crystal request already used'); END;
 CREATE TRIGGER IF NOT EXISTS box_crystal_exchange_shop_request_unique BEFORE INSERT ON box_crystal_exchange_receipts
 WHEN EXISTS(SELECT 1 FROM box_crystal_shop_receipts WHERE account=NEW.account AND request_id=NEW.request_id)
 BEGIN SELECT RAISE(ABORT,'box crystal request already used'); END;
 CREATE TRIGGER IF NOT EXISTS box_crystal_spend_shop_request_unique BEFORE INSERT ON box_crystal_spend_receipts
 WHEN EXISTS(SELECT 1 FROM box_crystal_shop_receipts WHERE account=NEW.account AND request_id=NEW.request_id)
 BEGIN SELECT RAISE(ABORT,'box crystal request already used'); END;`);
 // 旧版本的商城回执已经存有完整商品快照。仅首次建表时回填，不读
 // 今日价格，不根据当前持有的装扮/道具猜消费，也不改动历史订单。
 if(!one("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='mall_point_awards'")){
  db.exec(`CREATE TABLE mall_point_awards(
    receipt_id TEXT PRIMARY KEY REFERENCES box_crystal_shop_receipts(id) ON DELETE CASCADE,
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    points INTEGER NOT NULL CHECK(points BETWEEN 1 AND 100)
  ) STRICT;
  CREATE INDEX mall_point_awards_account ON mall_point_awards(account,points);`);
  for(const row of db.prepare('SELECT id,account,item_json FROM box_crystal_shop_receipts').iterate())
   award(row.account,row.id,JSON.parse(row.item_json));
 }
 });

 function actor(account){return requireProfile(requireAccount(account));}
 function clock(){const time=now();if(!Number.isSafeInteger(time)||time<0||!Number.isFinite(new Date(time).getTime()))fail(409,'BOX_CRYSTAL_TIME','服务器时间无效，请稍后再试');return time;}
 function wallet(account){
  const row=one('SELECT * FROM box_crystal_wallets WHERE account=?',account);
  if(row&&(!Number.isSafeInteger(row.balance)||row.balance<0||row.balance>MAX_BALANCE||!Number.isSafeInteger(row.revision)||row.revision<1||!Number.isSafeInteger(row.created_at)||row.created_at<0||!Number.isSafeInteger(row.updated_at)||row.updated_at<row.created_at))fail(409,'BOX_CRYSTAL_STATE','盒晶账户状态无效，请稍后再试');
  return row;
 }
 function award(account,id,item){
  const points=mallAward(item);
  if(points)run('INSERT INTO mall_point_awards(receipt_id,account,points) VALUES(?,?,?)',id,account,points);
 }
 function view(account){
  const row=wallet(account);
  const {points}=one('SELECT COALESCE(SUM(points),0) AS points FROM mall_point_awards WHERE account=?',account);
  return {balance:row?.balance??0,revision:row?.revision??0,mallPoints:points,rules:{...RULES}};
 }
 const response=account=>({boxCrystals:view(account),profile:actor(account)});
 function writeWallet(account,row,balance,time){
  if(!Number.isSafeInteger(balance)||balance<0||balance>MAX_BALANCE)fail(409,'BOX_CRYSTAL_BALANCE_LIMIT','盒晶余额超出允许范围');
  if(row?.revision>=Number.MAX_SAFE_INTEGER)fail(409,'BOX_CRYSTAL_REVISION_LIMIT','盒晶账户版本已达到上限');
  if(row&&time<row.updated_at)fail(409,'BOX_CRYSTAL_TIME','服务器时间无效，请稍后再试');
  const revision=(row?.revision??0)+1;
  if(row){const updated=run('UPDATE box_crystal_wallets SET balance=?,revision=?,updated_at=? WHERE account=? AND revision=?',balance,revision,time,account,row.revision);if(updated.changes!==1)fail(409,'BOX_CRYSTAL_CONFLICT','盒晶账户已更新，请重新载入');}
  else run('INSERT INTO box_crystal_wallets(account,balance,revision,created_at,updated_at) VALUES(?,?,?,?,?)',account,balance,revision,time,time);
  return revision;
 }
 function exchangeReceipt(row){return {id:row.id,requestId:row.request_id,kind:'exchange',quantity:row.quantity,coinsPerCrystal:row.coins_per_crystal,coinsSpent:row.coins_spent,crystalsAdded:row.crystals_added,balanceBefore:row.balance_before,balanceAfter:row.balance_after,walletRevision:row.wallet_revision,createdAt:row.created_at};}
 function spendReceipt(row){return {id:row.id,requestId:row.request_id,kind:'spend',sourceKind:row.source_kind,sourceId:row.source_id,amount:row.amount,balanceBefore:row.balance_before,balanceAfter:row.balance_after,walletRevision:row.wallet_revision,createdAt:row.created_at};}
 function shopReceipt(row){
  const award=one('SELECT points FROM mall_point_awards WHERE receipt_id=?',row.id);
  return {id:row.id,requestId:row.request_id,kind:'shopPurchase',itemId:row.item_id,currency:'crystals',crystalsSpent:row.crystals_spent,
   balanceBefore:row.balance_before,balanceAfter:row.balance_after,walletRevision:row.wallet_revision,createdAt:row.created_at,
   ...(award?{mallPointsAwarded:award.points}:{})};
 }
 const reused=()=>fail(409,'BOX_CRYSTAL_REQUEST_REUSED','同一操作编号不能用于不同的盒晶交易');
 function getBoxCrystals(account){return transaction(()=>{actor(account);return response(account);});}
 function exchangeBoxCrystals(account,input){
  fields(input,['requestId','quantity','coinsPerCrystal']);
  const requestId=uuid(input.requestId,'BOX_CRYSTAL_REQUEST_ID'),quantity=input.quantity;
  if(!Number.isSafeInteger(quantity)||quantity<=0)fail(400,'BOX_CRYSTAL_QUANTITY','请输入有效的正整数盒晶数量');
  const requestHash=hash({quantity});
  return transaction(()=>{
   const profile=actor(account);account=profile.account;
   if(one('SELECT id FROM box_crystal_shop_receipts WHERE account=? AND request_id=?',account,requestId))reused();
   if(one('SELECT id FROM box_crystal_spend_receipts WHERE account=? AND request_id=?',account,requestId))reused();
   const prior=one('SELECT * FROM box_crystal_exchange_receipts WHERE account=? AND request_id=?',account,requestId);
   if(prior){if(prior.request_hash!==requestHash)reused();return {...response(account),receipt:exchangeReceipt(prior),replayed:true};}
   // Historical requests retain their original hash({quantity}) and price.
   // Only a new transaction needs the explicit fresh quote; an already-open
   // 100-coin client must never silently pay ten times its displayed amount.
   if(input.coinsPerCrystal!==RULES.coinsPerCrystal)fail(409,'BOX_CRYSTAL_RATE_CHANGED','盒晶兑换汇率已更新为1000盒币=1盒晶，请刷新页面后重试');
   const cost=quantity*RULES.coinsPerCrystal;
   if(!Number.isSafeInteger(cost)||cost>MAX_BALANCE)fail(400,'BOX_CRYSTAL_QUANTITY','请输入有效的正整数盒晶数量');
   if(!Number.isSafeInteger(profile.coins)||profile.coins<0||profile.coins>MAX_BALANCE)fail(409,'BOX_CRYSTAL_COINS_STATE','盒币账户状态无效，请稍后再试');
   if(profile.coins<cost)fail(409,'BOX_CRYSTAL_COINS_INSUFFICIENT','盒币不足，无法兑换这些盒晶');
   const row=wallet(account),before=row?.balance??0,time=clock(),after=before+quantity;
   const revision=writeWallet(account,row,after,time),id=randomUUID();
   profile.coins-=cost;persist(profile);
   run('INSERT INTO box_crystal_exchange_receipts(id,account,request_id,request_hash,quantity,coins_per_crystal,coins_spent,crystals_added,balance_before,balance_after,wallet_revision,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',id,account,requestId,requestHash,quantity,RULES.coinsPerCrystal,cost,quantity,before,after,revision,time);
   const receipt=exchangeReceipt(one('SELECT * FROM box_crystal_exchange_receipts WHERE id=?',id));
   return {...response(account),receipt};
  });
 }
 /** Trusted shop callbacks resolve the server catalog and grant inventory plus
  * mission progress synchronously inside this payment transaction. The item
  * snapshot and permanent receipt let an unknown-result retry return its exact
  * purchase even after ownership or catalog pricing has changed.
  */
 function purchaseBoxCrystalItem(account,input,{resolveItem,grantItem}){
  fields(input,['itemId','requestId','currency','price']);
  const requestId=uuid(input.requestId,'BOX_CRYSTAL_REQUEST_ID');
  if(typeof input.itemId!=='string'||input.itemId.length<1||input.itemId.length>120)fail(400,'BOX_CRYSTAL_INPUT','请选择有效的商城商品');
  return transaction(()=>{
   const profile=actor(account);account=profile.account;
   if(one('SELECT id FROM box_crystal_exchange_receipts WHERE account=? AND request_id=?',account,requestId)||one('SELECT id FROM box_crystal_spend_receipts WHERE account=? AND request_id=?',account,requestId))reused();
   const prior=one('SELECT * FROM box_crystal_shop_receipts WHERE account=? AND request_id=?',account,requestId);
   // Quote and debit at the same instant, even at a promotion boundary.
   const time=prior?.created_at??clock(),item=resolveItem(input.itemId,time);
   if(prior){
    const original=JSON.parse(prior.item_json),canonical=item?.id??(original.aliases?.includes(input.itemId)?prior.item_id:input.itemId);
    if(original.shopChannel!==item?.shopChannel||prior.item_id!==canonical||prior.request_hash!==hash({itemId:canonical}))reused();
    return {...response(account),item:original,receipt:shopReceipt(prior),replayed:true};
   }
   if(!item)fail(404,'ITEM_NOT_FOUND','商品不存在');
   if(item.purchasable!==true||item.currency!=='crystals'||!Number.isSafeInteger(item.price)||item.price<=0||item.price>MAX_BALANCE)fail(409,'ITEM_PREVIEW_ONLY','这件商品目前仅能预览');
   if(input.currency!=='crystals'||input.price!==item.price)fail(409,'BOX_CRYSTAL_SHOP_PRICE_CHANGED','商品盒晶价格已更新，请刷新商城后重试');
   const row=wallet(account),before=row?.balance??0;
   if(before<item.price)fail(409,'BOX_CRYSTAL_INSUFFICIENT','盒晶不足，请先兑换盒晶');
   const after=before-item.price,revision=writeWallet(account,row,after,time),id=randomUUID();
   grantItem(profile,item,id,time);
   run('INSERT INTO box_crystal_shop_receipts(id,account,request_id,request_hash,item_id,item_json,crystals_spent,balance_before,balance_after,wallet_revision,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',id,account,requestId,hash({itemId:item.id}),item.id,JSON.stringify(item),item.price,before,after,revision,time);
   award(account,id,item);
   return {...response(account),item,receipt:shopReceipt(one('SELECT * FROM box_crystal_shop_receipts WHERE id=?',id))};
  });
 }
 /** Trusted battle hook only: ownership, single-player scope and battle state
  * are checked by kunta-store, never inferred from a client-supplied source ID.
  * No profile is persisted here, avoiding stale copies of combat rewards.
  */
 function spendBoxCrystals(input){
  fields(input,['account','amount','sourceId','requestId']);
  if(input.amount!==RULES.towerSkipCost)fail(400,'BOX_CRYSTAL_SPEND_AMOUNT','每次单人跳过固定消耗2盒晶');
  const account=requireAccount(input.account),requestId=uuid(input.requestId,'BOX_CRYSTAL_REQUEST_ID'),sourceId=uuid(input.sourceId,'BOX_CRYSTAL_SOURCE_ID');
  const requestHash=hash({amount:RULES.towerSkipCost,sourceKind:SOURCE_KIND,sourceId});
  return transaction(()=>{
   actor(account);
   if(one('SELECT id FROM box_crystal_shop_receipts WHERE account=? AND request_id=?',account,requestId))reused();
   if(one('SELECT id FROM box_crystal_exchange_receipts WHERE account=? AND request_id=?',account,requestId))reused();
   const prior=one('SELECT * FROM box_crystal_spend_receipts WHERE account=? AND request_id=?',account,requestId);
   if(prior){if(prior.request_hash!==requestHash)reused();return {boxCrystals:view(account),receipt:spendReceipt(prior),replayed:true};}
   if(one('SELECT id FROM box_crystal_spend_receipts WHERE account=? AND source_id=?',account,sourceId))fail(409,'BOX_CRYSTAL_SOURCE_SPENT','这场战斗已经消耗过盒晶，请重新载入战斗结果');
   const row=wallet(account),before=row?.balance??0;
   if(before<RULES.towerSkipCost)fail(409,'BOX_CRYSTAL_INSUFFICIENT','盒晶不足，每次单人跳过需要2盒晶');
   const time=clock(),after=before-RULES.towerSkipCost,revision=writeWallet(account,row,after,time),id=randomUUID();
   run('INSERT INTO box_crystal_spend_receipts(id,account,request_id,request_hash,source_kind,source_id,amount,balance_before,balance_after,wallet_revision,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',id,account,requestId,requestHash,SOURCE_KIND,sourceId,RULES.towerSkipCost,before,after,revision,time);
   return {boxCrystals:view(account),receipt:spendReceipt(one('SELECT * FROM box_crystal_spend_receipts WHERE id=?',id))};
  });
 }
 // Only injected into the sports cashier. The caller holds the transaction
 // and persists its unique (account, week, event) receipt before commit.
 function creditSports(account,amount){
  if(!db.isTransaction||!Number.isSafeInteger(amount)||amount<1||amount>100)throw Error('Invalid sports credit');
  const row=wallet(account),balanceBefore=row?.balance??0,balanceAfter=balanceBefore+amount;
  const walletRevision=writeWallet(account,row,balanceAfter,clock());
  return {balanceBefore,balanceAfter,walletRevision,boxCrystals:view(account)};
 }
 return {getBoxCrystals,exchangeBoxCrystals,spendBoxCrystals,purchaseBoxCrystalItem,creditSports};
}
