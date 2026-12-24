import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {rewardHome,recordHomeLevel} from './home-growth.mjs';
import {HOME_THEMES,HOME_THEME_RULES as RULES} from './home-theme-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const byId=id=>HOME_THEMES.find(item=>item.id===id);
function fields(body,allowed) {
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!allowed.includes(key)))fail(400,'UNKNOWN_FIELD','请求包含不允许修改的字段');
}
function roomId(value=RULES.defaultRoom) {
  if(!RULES.rooms.includes(value))fail(400,'INVALID_HOME_ROOM','只能在自己的房间里装修');
  return value;
}
function quantity(value=1) {
  if(!Number.isSafeInteger(value)||value<1||value>RULES.maxQuantity)fail(400,'INVALID_QUANTITY',`数量必须是 1 至 ${RULES.maxQuantity} 的整数`);
  return value;
}
function requestId(value) {
  if(value===undefined)return randomUUID();
  if(typeof value!=='string'||! /^[A-Za-z0-9_-]{8,80}$/.test(value))fail(400,'INVALID_REQUEST_ID','购买请求编号无效');
  return value;
}

// Additive tables deliberately leave legacy profiles, homes.data, farm state,
// permanent furniture and mission progress untouched. A prize is a separate
// copy, never a zero-priced purchase. No client-settable grant or ownership.
export function createHomeThemeStore({db,one,run,transaction,now,requireProfile,persist,missionHooks,purchaseBoxCrystalItem}) {
  const schema=`CREATE TABLE IF NOT EXISTS home_theme_purchases(
    id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,theme_id TEXT NOT NULL,quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 99),
    currency TEXT NOT NULL CHECK(currency IN ('coins','crystals')),cost INTEGER NOT NULL CHECK(cost>0),
    purchased_at INTEGER NOT NULL CHECK(purchased_at>=0),expires_at INTEGER NOT NULL CHECK(expires_at>purchased_at),
    UNIQUE(account,request_id)) STRICT;
    CREATE TABLE IF NOT EXISTS home_theme_inventory(
    id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    purchase_id TEXT NOT NULL REFERENCES home_theme_purchases(id) ON DELETE CASCADE,theme_id TEXT NOT NULL,
    purchased_at INTEGER NOT NULL CHECK(purchased_at>=0),expires_at INTEGER NOT NULL CHECK(expires_at>purchased_at),
    UNIQUE(id,account)) STRICT;
    CREATE INDEX IF NOT EXISTS home_theme_inventory_owner ON home_theme_inventory(account,expires_at);
    CREATE TABLE IF NOT EXISTS home_theme_equipment(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,room TEXT NOT NULL,
    instance_id TEXT NOT NULL UNIQUE,equipped_at INTEGER NOT NULL,
    PRIMARY KEY(account,room),FOREIGN KEY(instance_id,account) REFERENCES home_theme_inventory(id,account) ON DELETE CASCADE) STRICT;`;
  transaction(()=>{
    // r28's CHECK constrained receipts to coins. Rebuild *only* these three
    // related tables, in one transaction, leaving FK enforcement on. Rename
    // children as well, or SQLite would rebind them to the temporary parent.
    const old=one("SELECT sql FROM sqlite_master WHERE type='table' AND name='home_theme_purchases'");
    const migrate=old&&/CHECK\s*\(\s*currency\s*=\s*'coins'\s*\)/i.test(old.sql);
    const tables=['home_theme_purchases','home_theme_inventory','home_theme_equipment'];
    if(migrate){
      db.exec('DROP INDEX IF EXISTS home_theme_inventory_owner');
      for(const table of [...tables].reverse())db.exec(`ALTER TABLE ${table} RENAME TO ${table}_coins_v1`);
    }
    db.exec(schema);
    if(migrate){
      for(const table of tables){
        db.exec(`INSERT INTO ${table} SELECT * FROM ${table}_coins_v1 ORDER BY rowid`);
        if(one(`PRAGMA foreign_key_check(${table})`))throw Error('家装数据校验失败：'+table);
      }
      for(const table of [...tables].reverse())db.exec(`DROP TABLE ${table}_coins_v1`);
    }
    db.exec(`CREATE TABLE IF NOT EXISTS home_theme_awards(
      id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      theme_id TEXT NOT NULL CHECK(theme_id='local-ice'),purchased_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL CHECK(expires_at>purchased_at),room TEXT,
      UNIQUE(account,room)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS home_theme_renewals(
      id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      request_id TEXT NOT NULL,instance_id TEXT NOT NULL,cost INTEGER NOT NULL CHECK(cost>0),
      renewed_at INTEGER NOT NULL,expires_at INTEGER NOT NULL CHECK(expires_at>renewed_at),
      UNIQUE(account,request_id),FOREIGN KEY(instance_id,account) REFERENCES home_theme_inventory(id,account) ON DELETE CASCADE
    ) STRICT;`);
    // 已装过的旧墙面不能通过收回再挂领取一次新奖励。没有历史日期的存档
    // 只标记已知的使用记录，不改旧余额、房间或好友动态。
    if(!one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='home_theme_first_use'")){
      db.exec(`CREATE TABLE home_theme_first_use(
        account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
        theme_id TEXT NOT NULL, PRIMARY KEY(account,theme_id)
      ) STRICT;
      INSERT INTO home_theme_first_use(account,theme_id)
        SELECT DISTINCT i.account,i.theme_id FROM home_theme_equipment e
        JOIN home_theme_inventory i ON i.account=e.account AND i.id=e.instance_id
        UNION SELECT account,theme_id FROM home_theme_awards WHERE room IS NOT NULL;`);
    }
  });

  function getHomeThemes(account,time=now()) {
    const copies=db.prepare(`SELECT id,theme_id,purchased_at,expires_at,NULL AS prize_room,0 AS gift,rowid AS serial
        FROM home_theme_inventory WHERE account=?
      UNION ALL SELECT id,theme_id,purchased_at,expires_at,room,1,rowid FROM home_theme_awards WHERE account=?
      ORDER BY purchased_at DESC,gift DESC,serial DESC`).all(account,account);
    const equipment=db.prepare('SELECT room,instance_id FROM home_theme_equipment WHERE account=?').all(account);
    const activeThemes=Object.fromEntries(RULES.rooms.map(room=>[room,null]));
    const themeInventory=copies.map(row=>{
      const item=byId(row.theme_id),expired=time>=row.expires_at;
      const selected=equipment.find(record=>record.instance_id===row.id&&RULES.rooms.includes(record.room));
      const status=expired?'expired':item?'owned':'unavailable',room=status==='owned'?(row.gift?row.prize_room:selected?.room??null):null;
      const copy={id:row.id,themeId:row.theme_id,name:item?.name??'历史家装',purchasedAt:row.purchased_at,expiresAt:row.expires_at,status,remainingMs:Math.max(0,row.expires_at-time),room};
      if(row.gift)copy.gift='champion';
      if(room)activeThemes[room]={...copy,sceneImage:item.sceneImage};
      return copy;
    });
    return {themeInventory,activeThemes};
  }
  function receiptView(row) {
    return {id:row.id,requestId:row.request_id,themeId:row.theme_id,quantity:row.quantity,currency:row.currency,cost:row.cost,purchasedAt:row.purchased_at,expiresAt:row.expires_at};
  }
  function checkCapacity(account,time,amount) {
    const count=one(`SELECT (SELECT count(*) FROM home_theme_inventory WHERE account=? AND expires_at>?) +
      (SELECT count(*) FROM home_theme_awards WHERE account=? AND expires_at>?) AS count`,account,time,account,time).count;
    if(count+amount>RULES.maxOwned)fail(409,'HOME_THEME_CAPACITY','有效家装仓库已满');
  }
  function insertPurchase(account,id,key,item,amount,cost,time) {
    const expiresAt=time+item.durationMs;
    if(!Number.isSafeInteger(time)||time<0||!Number.isSafeInteger(expiresAt))fail(409,'HOME_THEME_TIME_INVALID','服务器时间无效');
    checkCapacity(account,time,amount);
    run('INSERT INTO home_theme_purchases VALUES(?,?,?,?,?,?,?,?,?)',id,account,key,item.id,amount,item.currency,cost,time,expiresAt);
    for(let i=0;i<amount;i++)run('INSERT INTO home_theme_inventory VALUES(?,?,?,?,?,?)',randomUUID(),account,id,item.id,time,expiresAt);
    return expiresAt;
  }
  // One ordinary, timed wallpaper copy. Its payment and catalogue price
  // come from the anniversary till, separate from the Olympic award table.
  function buySaleTheme(account,id,key,cost,time) {
    if(!db.isTransaction)throw Error('周年家装必须与购买同时入账');
    const item=byId('local-ice');
    if(one('SELECT id FROM home_theme_renewals WHERE account=? AND request_id=?',account,key)||
       one('SELECT id FROM home_theme_purchases WHERE account=? AND request_id=?',account,key))
      fail(409,'HOME_THEME_REQUEST_CONFLICT','该单号已经用于另一笔家装操作。');
    return insertPurchase(account,id,key,item,1,cost,time);
  }
  function grantSportsTheme(account,time) {
    if(!db.isTransaction)throw Error('冠军家装必须随领奖事务发放');
    checkCapacity(account,time,1);
    const item=byId('local-ice'),id=randomUUID();
    run('INSERT INTO home_theme_awards VALUES(?,?,?,?,?,NULL)',id,account,item.id,time,time+item.durationMs);
    return id;
  }
  function renew(account,body,profile,time) {
    const key=requestId(body.requestId);
    if(!body.requestId)fail(400,'INVALID_REQUEST_ID','请重新确认续期');
    const duplicate=one('SELECT * FROM home_theme_renewals WHERE account=? AND request_id=?',account,key);
    if(duplicate){
      if(duplicate.instance_id!==body.instanceId)fail(409,'HOME_THEME_REQUEST_CONFLICT','续期编号已用于另一件家装');
      return {profile,serverTime:time,receiptId:duplicate.id,replayed:true,message:'这笔续期已经完成'};
    }
    if(one('SELECT id FROM home_theme_purchases WHERE account=? AND request_id=?',account,key))
      fail(409,'HOME_THEME_REQUEST_CONFLICT','这个编号已用于购买家装');
    const copy=one('SELECT * FROM home_theme_inventory WHERE id=? AND account=?',body.instanceId,account);
    if(!copy)fail(404,'HOME_THEME_NOT_OWNED','你还没有拥有这份家装');
    const item=byId(copy.theme_id),cost=item?.renewPrice;
    if(!cost||item.currency!=='coins')fail(409,'HOME_THEME_RENEW_UNAVAILABLE','这份家装暂不支持续期');
    if(body.price!==cost||body.expiresAt!==copy.expires_at)fail(409,'HOME_THEME_QUOTE_CHANGED','有效期或价格有变化，请刷新仓库');
    if(!Number.isSafeInteger(time)||time<copy.purchased_at)fail(409,'HOME_THEME_TIME_INVALID','服务器时间无效');
    const expired=time>=copy.expires_at;
    if(expired)checkCapacity(account,time,1);
    const expiresAt=Math.max(copy.expires_at,time)+item.durationMs;
    if(!Number.isSafeInteger(expiresAt))fail(409,'HOME_THEME_TIME_INVALID','续期时间超出范围');
    if(profile.coins<cost)fail(409,'INSUFFICIENT_FUNDS','盒币不足');
    // Reviving an expired copy must not silently replace a room's wallpaper.
    if(expired)run('DELETE FROM home_theme_equipment WHERE account=? AND instance_id=?',account,copy.id);
    const id=randomUUID();
    run('INSERT INTO home_theme_renewals VALUES(?,?,?,?,?,?,?)',id,account,key,copy.id,cost,time,expiresAt);
    run('UPDATE home_theme_inventory SET expires_at=? WHERE id=? AND account=?',expiresAt,copy.id,account);
    profile.coins-=cost;persist(profile);
    return {profile,receiptId:id,serverTime:time,message:item.name+'已续期 '+item.durationDays+' 天'};
  }
  function homeThemeAction(account,body) {
    const action=body?.action;
    if(!['buyTheme','equipTheme','unequipTheme','renewTheme'].includes(action))fail(400,'INVALID_HOME_ACTION','请选择家装操作');
    const item=action==='buyTheme'?byId(body.itemId):null,premium=item?.currency==='crystals';
    fields(body,{
      buyTheme:['action','itemId','quantity','requestId',...(premium?['currency','price']:[])],
      equipTheme:['action','instanceId','room'],unequipTheme:['action','room'],
      renewTheme:['action','instanceId','requestId','price','expiresAt']
    }[action]);
    if(action==='buyTheme'&&!item)fail(404,'HOME_THEME_NOT_FOUND','家装商品不存在');
    const amount=action==='buyTheme'?quantity(body.quantity):0;
    const rawKey=action==='buyTheme'?requestId(body.requestId):null,key=premium?rawKey.toLowerCase():rawKey;
    const room=['buyTheme','renewTheme'].includes(action)?null:roomId(body.room);
    if(premium&&(!purchaseBoxCrystalItem||amount!==1||!body.requestId))fail(400,'INVALID_PREMIUM_THEME','盒晶墙面每次只能购买一份，请重新确认');
    if(['equipTheme','renewTheme'].includes(action)&&(typeof body.instanceId!=='string'||body.instanceId.length>80))fail(400,'INVALID_THEME_INSTANCE','请选择自己拥有的家装');
    return transaction(()=>{
      const profile=requireProfile(account),time=now();let purchaseReceipt,message,homeReward;
      if(action==='renewTheme')return renew(account,body,profile,time);
      if(action==='buyTheme') {
        if(one('SELECT id FROM home_theme_renewals WHERE account=? AND request_id=?',account,key))
          fail(409,'HOME_THEME_REQUEST_CONFLICT','这个编号已用于家装续期');
        const duplicate=one('SELECT * FROM home_theme_purchases WHERE account=? AND request_id=?',account,key);
        if(duplicate) {
          if(duplicate.theme_id!==item.id||duplicate.quantity!==amount)fail(409,'HOME_THEME_REQUEST_CONFLICT','这个购买编号已经用于另一笔购买');
          if(!premium)return {profile,purchaseReceipt:receiptView(duplicate),receiptId:duplicate.id,serverTime:time,message:'这笔购买已经完成',replayed:true};
        }
        const cost=item.price*amount;
        const grant=id=>insertPurchase(account,id,key,item,amount,cost,time);
        let id=randomUUID(),wallet;
        if(premium){
          // Share the mall payment ledger and its UUID namespace. The surrounding
          // transaction also covers the stock grant, mission and profile write.
          const paid=purchaseBoxCrystalItem(account,{requestId:key,itemId:item.id,currency:body.currency,price:body.price},{
            resolveItem:()=>({...item,purchasable:true}),grantItem:(_profile,_item,receiptId)=>grant(receiptId)
          });
          id=paid.receipt.id;wallet=paid.boxCrystals;
          if(paid.replayed){
            if(!duplicate||duplicate.id!==id)fail(409,'HOME_THEME_REQUEST_CONFLICT','家装购买记录不匹配');
            return {profile,purchaseReceipt:receiptView(duplicate),receiptId:id,boxCrystals:wallet,serverTime:time,message:'这笔购买已经完成',replayed:true};
          }
        }else{
          if(profile.coins<cost)fail(409,'INSUFFICIENT_FUNDS','盒币不足');
          grant(id);profile.coins-=cost;
        }
        missionHooks?.homeThemePurchased?.(profile,{itemId:item.id,quantity:amount,receiptId:id});
        persist(profile);
        purchaseReceipt=receiptView(one('SELECT * FROM home_theme_purchases WHERE id=?',id));
        message=`购买了 ${amount} 份${item.name}，有效期 ${item.durationDays} 天`;
        return {profile,purchaseReceipt,receiptId:id,...(wallet?{boxCrystals:wallet}:{}),serverTime:time,message};
      } else if(action==='equipTheme') {
        const copy=one(`SELECT id,theme_id,expires_at,0 AS gift FROM home_theme_inventory WHERE id=? AND account=?
          UNION ALL SELECT id,theme_id,expires_at,1 FROM home_theme_awards WHERE id=? AND account=?`,
          body.instanceId,account,body.instanceId,account);
        if(!copy)fail(404,'HOME_THEME_NOT_OWNED','你还没有拥有这份家装');
        const theme=byId(copy.theme_id);
        if(!theme)fail(409,'HOME_THEME_UNAVAILABLE','这份家装暂不可用');
        if(time>=copy.expires_at)fail(409,'HOME_THEME_EXPIRED','这份家装已经到期，请重新购买');
        run('UPDATE home_theme_awards SET room=NULL WHERE account=? AND room=?',account,room);
        run('DELETE FROM home_theme_equipment WHERE account=? AND room=?',account,room);
        if(copy.gift){
          run('UPDATE home_theme_awards SET room=? WHERE account=? AND id=?',room,account,copy.id);
        }else{
          run('DELETE FROM home_theme_equipment WHERE account=? AND instance_id=?',account,copy.id);
          run('INSERT INTO home_theme_equipment VALUES(?,?,?,?)',account,room,copy.id,time);
        }
        // 第三集 03:21 可见绿叶 +150。本地按款式而非副本计一次，
        // 记录与实际换墙同一事务，续期、换房间、重复回包都不再发放。
        const first=run('INSERT INTO home_theme_first_use(account,theme_id) VALUES(?,?) ON CONFLICT DO NOTHING',account,theme.id);
        if(first.changes&&profile.scene===room&&(!profile.visitOwner||profile.visitOwner===account)){
          homeReward=rewardHome(profile,{leaf:150});
          recordHomeLevel(run,profile,homeReward,time);
        }
        persist(profile);message=`已使用${theme.name}`;
      } else {
        run('UPDATE home_theme_awards SET room=NULL WHERE account=? AND room=?',account,room);
        run('DELETE FROM home_theme_equipment WHERE account=? AND room=?',account,room);persist(profile);message='已恢复默认房间装扮';
      }
      return {profile,serverTime:time,message,...(homeReward?{homeReward}:{})};
    });
  }
  return {getHomeThemes,homeThemeAction,grantSportsTheme,buySaleTheme};
}
