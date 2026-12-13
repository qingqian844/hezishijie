import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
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
// permanent furniture and mission progress untouched. Only a committed purchase
// can create an owned copy; there is no client-settable pending/owned flag.
export function createHomeThemeStore({db,one,run,transaction,now,requireProfile,persist,missionHooks}) {
  db.exec(`CREATE TABLE IF NOT EXISTS home_theme_purchases(
    id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,theme_id TEXT NOT NULL,quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 99),
    currency TEXT NOT NULL CHECK(currency='coins'),cost INTEGER NOT NULL CHECK(cost>0),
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
    PRIMARY KEY(account,room),FOREIGN KEY(instance_id,account) REFERENCES home_theme_inventory(id,account) ON DELETE CASCADE) STRICT;`);

  function getHomeThemes(account,time=now()) {
    const copies=db.prepare('SELECT * FROM home_theme_inventory WHERE account=? ORDER BY purchased_at DESC,rowid DESC').all(account);
    const equipment=db.prepare('SELECT room,instance_id FROM home_theme_equipment WHERE account=?').all(account);
    const activeThemes=Object.fromEntries(RULES.rooms.map(room=>[room,null]));
    const themeInventory=copies.map(row=>{
      const item=byId(row.theme_id),expired=time>=row.expires_at;
      const selected=equipment.find(record=>record.instance_id===row.id&&RULES.rooms.includes(record.room));
      const status=expired?'expired':item?'owned':'unavailable',room=status==='owned'?selected?.room??null:null;
      const copy={id:row.id,themeId:row.theme_id,name:item?.name??'历史家装',purchasedAt:row.purchased_at,expiresAt:row.expires_at,status,remainingMs:Math.max(0,row.expires_at-time),room};
      if(room)activeThemes[room]={...copy,sceneImage:item.sceneImage};
      return copy;
    });
    return {themeInventory,activeThemes};
  }
  function receiptView(row) {
    return {id:row.id,requestId:row.request_id,themeId:row.theme_id,quantity:row.quantity,currency:row.currency,cost:row.cost,purchasedAt:row.purchased_at,expiresAt:row.expires_at};
  }
  function homeThemeAction(account,body) {
    const action=body?.action;
    if(!['buyTheme','equipTheme','unequipTheme'].includes(action))fail(400,'INVALID_HOME_ACTION','请选择家装操作');
    fields(body,{buyTheme:['action','itemId','quantity','requestId'],equipTheme:['action','instanceId','room'],unequipTheme:['action','room']}[action]);
    const item=action==='buyTheme'?byId(body.itemId):null;
    if(action==='buyTheme'&&!item)fail(404,'HOME_THEME_NOT_FOUND','家装商品不存在');
    const amount=action==='buyTheme'?quantity(body.quantity):0,key=action==='buyTheme'?requestId(body.requestId):null;
    const room=action==='buyTheme'?null:roomId(body.room);
    if(action==='equipTheme'&&(typeof body.instanceId!=='string'||body.instanceId.length>80))fail(400,'INVALID_THEME_INSTANCE','请选择自己拥有的家装');
    return transaction(()=>{
      const profile=requireProfile(account),time=now();let purchaseReceipt,message;
      if(action==='buyTheme') {
        const duplicate=one('SELECT * FROM home_theme_purchases WHERE account=? AND request_id=?',account,key);
        if(duplicate) {
          if(duplicate.theme_id!==item.id||duplicate.quantity!==amount)fail(409,'HOME_THEME_REQUEST_CONFLICT','这个购买编号已经用于另一笔购买');
          return {profile,purchaseReceipt:receiptView(duplicate),receiptId:duplicate.id,serverTime:time,message:'这笔购买已经完成',replayed:true};
        }
        const count=one('SELECT COUNT(*) AS count FROM home_theme_inventory WHERE account=? AND expires_at>?',account,time).count;
        if(count+amount>RULES.maxOwned)fail(409,'HOME_THEME_CAPACITY','有效家装仓库已满');
        const cost=item.price*amount;
        if(profile.coins<cost)fail(409,'INSUFFICIENT_FUNDS','盒币不足');
        const expiresAt=time+item.durationMs;
        if(!Number.isSafeInteger(time)||time<0||!Number.isSafeInteger(expiresAt))fail(409,'HOME_THEME_TIME_INVALID','服务器时间无效');
        const id=randomUUID();
        run('INSERT INTO home_theme_purchases VALUES(?,?,?,?,?,?,?,?,?)',id,account,key,item.id,amount,item.currency,cost,time,expiresAt);
        for(let i=0;i<amount;i++)run('INSERT INTO home_theme_inventory VALUES(?,?,?,?,?,?)',randomUUID(),account,id,item.id,time,expiresAt);
        profile.coins-=cost;
        missionHooks?.homeThemePurchased?.(profile,{itemId:item.id,quantity:amount,receiptId:id});
        persist(profile);
        purchaseReceipt=receiptView(one('SELECT * FROM home_theme_purchases WHERE id=?',id));
        message=`购买了 ${amount} 份${item.name}，有效期 ${item.durationDays} 天`;
      } else if(action==='equipTheme') {
        const copy=one('SELECT * FROM home_theme_inventory WHERE id=? AND account=?',body.instanceId,account);
        if(!copy)fail(404,'HOME_THEME_NOT_OWNED','你还没有拥有这份家装');
        const theme=byId(copy.theme_id);
        if(!theme)fail(409,'HOME_THEME_UNAVAILABLE','这份家装暂不可用');
        if(time>=copy.expires_at)fail(409,'HOME_THEME_EXPIRED','这份家装已经到期，请重新购买');
        run('DELETE FROM home_theme_equipment WHERE account=? AND instance_id=?',account,copy.id);
        run('INSERT INTO home_theme_equipment VALUES(?,?,?,?) ON CONFLICT(account,room) DO UPDATE SET instance_id=excluded.instance_id,equipped_at=excluded.equipped_at',account,room,copy.id,time);
        persist(profile);message=`已使用${theme.name}`;
      } else {
        run('DELETE FROM home_theme_equipment WHERE account=? AND room=?',account,room);persist(profile);message='已恢复默认房间装扮';
      }
      return {profile,...(purchaseReceipt?{purchaseReceipt,receiptId:purchaseReceipt.id}:{}),serverTime:time,message};
    });
  }
  return {getHomeThemes,homeThemeAction};
}
