import {randomInt,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {pearlItem,spendPearlItem} from './pearl-store.mjs';
import {MINERALS,MINING_RULES,mineralFor,miningCatalog,selectMiningMineral} from './mining-catalog.mjs';
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const only=(body,keys)=>{if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!keys.includes(key)))fail(400,'UNKNOWN_FIELD','请求包含不允许修改的字段');};
const point=(x,y)=>Number.isSafeInteger(x)&&Number.isSafeInteger(y)&&((x-250)/215)**2+((y-185)/135)**2<=1;
const validId=value=>typeof value==='string'&&/^[0-9a-f-]{36}$/.test(value);
export function createMiningStore({db,one,run,transaction,now=Date.now,requireProfile,persist,getLiveActor=()=>null,draw=max=>randomInt(max)}){
  db.exec(`CREATE TABLE IF NOT EXISTS mining_sessions(id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,started_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,status TEXT NOT NULL CHECK(status IN('active','expired','stopped')),x INTEGER NOT NULL,y INTEGER NOT NULL,from_x INTEGER NOT NULL,from_y INTEGER NOT NULL,moved_at INTEGER NOT NULL,arrival_at INTEGER NOT NULL,energy INTEGER NOT NULL CHECK(energy BETWEEN 0 AND 100),probe_id TEXT NOT NULL,probe_x INTEGER NOT NULL,probe_y INTEGER NOT NULL) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS mining_one_active ON mining_sessions(account) WHERE status='active';
    CREATE TABLE IF NOT EXISTS mining_pearl_uses(
      session_id TEXT PRIMARY KEY REFERENCES mining_sessions(id) ON DELETE CASCADE,
      item TEXT NOT NULL CHECK(item IN ('16013','16014')),duration INTEGER NOT NULL,used_at INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS mining_round_modes(session_id TEXT PRIMARY KEY REFERENCES mining_sessions(id) ON DELETE CASCADE,mode TEXT NOT NULL CHECK(mode='timed-round')) STRICT;
    CREATE TABLE IF NOT EXISTS mining_digs(id TEXT PRIMARY KEY,session_id TEXT NOT NULL REFERENCES mining_sessions(id) ON DELETE CASCADE,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,probe_id TEXT NOT NULL,started_at INTEGER NOT NULL,ready_at INTEGER NOT NULL,finished_at INTEGER,mineral_id TEXT NOT NULL,receipt_id TEXT,probe_x INTEGER NOT NULL,probe_y INTEGER NOT NULL,UNIQUE(session_id,probe_id)) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS mining_one_dig ON mining_digs(session_id) WHERE finished_at IS NULL;
    CREATE INDEX IF NOT EXISTS mining_daily ON mining_digs(account,finished_at);
    CREATE TABLE IF NOT EXISTS mining_sales(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,selection TEXT NOT NULL CHECK(json_valid(selection)),receipt_id TEXT NOT NULL,result TEXT NOT NULL CHECK(json_valid(result)),created_at INTEGER NOT NULL,PRIMARY KEY(account,request_id)) STRICT;`);
  const digColumns=db.prepare('PRAGMA table_info(mining_digs)').all().map(row=>row.name);if(!digColumns.includes('probe_x'))db.exec('ALTER TABLE mining_digs ADD COLUMN probe_x INTEGER NOT NULL DEFAULT 250');if(!digColumns.includes('probe_y'))db.exec('ALTER TABLE mining_digs ADD COLUMN probe_y INTEGER NOT NULL DEFAULT 185');
  const sessionFor=(account,id)=>one('SELECT * FROM mining_sessions WHERE id=? AND account=?',id,account);
  const activeFor=account=>one("SELECT * FROM mining_sessions WHERE account=? AND status='active' ORDER BY started_at DESC",account);
  const pendingFor=id=>one('SELECT * FROM mining_digs WHERE session_id=? AND finished_at IS NULL',id);
  const sessionMode=row=>one('SELECT mode FROM mining_round_modes WHERE session_id=?',row.id)?.mode||(row.expires_at===Number.MAX_SAFE_INTEGER?'energy-manual':'legacy-timed');
  const freePoint=row=>sessionMode(row)!=='legacy-timed';
  const hat=profile=>MINING_RULES.requireHat.includes(String(profile.outfit?.hat))&&profile.inventory.caps.some(row=>MINING_RULES.requireHat.includes(String(row[0])));
  const requireMiner=profile=>{if(!hat(profile))fail(403,'MINING_HAT_REQUIRED','需要穿上银河七号才可以挖矿哦，如果你还没有七号，就去问问矿场门口的组装机吧！');};
  const requireScene=(profile,scene)=>{if(profile.scene!==scene)fail(403,'MINING_SCENE_REQUIRED',scene==='bank'?'请到银行的宝石收购机出售矿石':'请先来到花生星球矿场');};
  function nextProbe(){let x,y;for(let n=0;n<64;n++){x=85+draw(331);y=90+draw(191);if(point(x,y))return {id:randomUUID(),x,y};}return {id:randomUUID(),x:250,y:185};}
  function nextMineral(){return selectMiningMineral(draw);}
  function inventory(profile){const counts=new Map();for(const row of profile.inventory.gems){const mineral=mineralFor(row[0]);if(mineral)counts.set(mineral.id,(counts.get(mineral.id)||0)+1);}return MINERALS.map(row=>({itemId:row.id,quantity:counts.get(row.id)||0}));}
  function daily(account,time){const day=Math.floor(time/86400000)*86400000;let count=one('SELECT COUNT(*) AS total FROM mining_digs WHERE account=? AND finished_at>=?',account,day).total;
    if(one("SELECT name FROM sqlite_master WHERE type='table' AND name='reward_tickets'"))count+=one("SELECT COUNT(*) AS total FROM reward_tickets WHERE account=? AND game_id='dig_mine' AND claimed_at>=?",account,day).total;return count;}
  function view(row,time){if(!row)return null;const dig=pendingFor(row.id),holes=db.prepare('SELECT probe_x AS x,probe_y AS y FROM mining_digs WHERE session_id=? AND finished_at IS NOT NULL ORDER BY started_at').all(row.id),mode=sessionMode(row);return {id:row.id,status:row.status==='active'&&time>=row.expires_at?'expired':row.status,startedAt:row.started_at,expiresAt:row.expires_at===Number.MAX_SAFE_INTEGER?null:row.expires_at,sessionMode:mode,pearlUsed:mode==='timed-round'&&!!one('SELECT 1 FROM mining_pearl_uses WHERE session_id=?',row.id),targetMode:mode==='legacy-timed'?'server-probe':'free-point',energy:row.energy,position:{x:row.x,y:row.y,fromX:row.from_x,fromY:row.from_y,movedAt:row.moved_at,arrivalAt:row.arrival_at},probe:{id:row.probe_id,x:row.probe_x,y:row.probe_y},holes,dig:dig?{id:dig.id,startedAt:dig.started_at,readyAt:dig.ready_at}:null};}
  function response(profile,time,extra={}){return {profile,mining:{owner:{account:profile.account,name:profile.name},inventory:inventory(profile),dailyMined:daily(profile.account,time),active:view(activeFor(profile.account),time)},serverTime:time,...extra};}
  function getMining(account){return response(requireProfile(account),now());}
  // Old timed runs still have their own cost rules. For current recording-
  // based runs refill the exhausted timer, never gate a free new round.
  function refill(profile,session,time,itemId,ctx){
    const {account}=profile;
    const live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||live.scene!==profile.scene||live.server!==profile.server)fail(409,'PEARL_ROOM','请等待矿场连接好再试。');
    requireScene(profile,MINING_RULES.mineScene);requireMiner(profile);
    const item=pearlItem(itemId);
    if(typeof itemId!=='string'||!item?.percent)fail(400,'PEARL_ITEM','请选择白珍珠或黑珍珠。');
    const prior=one('SELECT * FROM mining_pearl_uses WHERE session_id=?',session.id);
    if(prior){
      if(prior.item!==itemId)fail(409,'PEARL_CONFLICT','这一轮已使用另一种珍珠。');
      return response(profile,time,{replayed:true,pearl:{sessionId:session.id,itemId,ms:prior.duration},message:'这一轮已补充过，没有重复消耗。'});
    }
    if(sessionMode(session)!=='timed-round'||session.status!=='active'||time<session.expires_at)
      fail(409,'PEARL_NOT_TIRED','银河七号的体力还没用完哦，不需要补充体力！');
    if(pendingFor(session.id))fail(409,'MINING_UNSETTLED','还有一次开采待确认，请先领取结果。');
    if(profile.inventory.gems.length>=MINING_RULES.maxInventory)fail(409,'MINERAL_INVENTORY_FULL','矿石背包已满，请先去银行出售一些矿石。');
    spendPearlItem(profile,itemId);
    const ms=MINING_RULES.durationMs*item.percent/100;
    run('INSERT INTO mining_pearl_uses VALUES (?,?,?,?)',session.id,itemId,ms,time);
    run('UPDATE mining_sessions SET started_at=?,expires_at=? WHERE id=?',time,time+ms,session.id);
    persist(profile);
    return response(profile,time,{pearl:{sessionId:session.id,itemId,ms},message:'使用'+item.name+'成功，银河七号获得 '+ms/1000+' 秒，继续挖矿吧！'});
  }
  function miningAction(account,body,ctx){
    const fields={start:['action'],pearl:['action','sessionId','itemId'],move:['action','sessionId','x','y'],dig:['action','sessionId','probeId'],finish:['action','sessionId','digId'],stop:['action','sessionId']};
    only(body,['action','sessionId','x','y','probeId','digId','itemId']);if(typeof body.action!=='string'||!Object.hasOwn(fields,body.action))fail(400,'INVALID_MINING_ACTION','请选择采矿操作');only(body,fields[body.action]);
    return transaction(()=>{const profile=requireProfile(account),time=now();
      if(body.action==='start'){
        requireMiner(profile);requireScene(profile,MINING_RULES.mineScene);const active=activeFor(account);
        if(active&&time<active.expires_at)return response(profile,time,{replayed:true,message:'继续这一轮采矿'});
        if(active&&pendingFor(active.id))fail(409,'MINING_UNSETTLED','上一轮还有一次开采待确认，请先领取结果');
        if(profile.inventory.gems.length>=MINING_RULES.maxInventory)fail(409,'MINERAL_INVENTORY_FULL','矿石背包已满，请先去银行出售一些矿石');
        if(active)run("UPDATE mining_sessions SET status='expired' WHERE id=?",active.id);const probe=nextProbe(),id=randomUUID();
        run('INSERT INTO mining_sessions VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',id,account,time,time+MINING_RULES.durationMs,'active',250,260,250,260,time,time,MINING_RULES.energy,probe.id,probe.x,probe.y);run('INSERT INTO mining_round_modes VALUES(?,?)',id,MINING_RULES.sessionMode);persist(profile);
        return response(profile,time,{message:'银河七号开始寻矿，点击矿区选择位置，银河七号到达后开采'});
      }
      if(!validId(body.sessionId))fail(400,'INVALID_MINING_SESSION','请选择自己的采矿记录');const session=sessionFor(account,body.sessionId);if(!session)fail(404,'MINING_NOT_FOUND','没有找到自己的采矿记录');
      if(body.action==='pearl')return refill(profile,session,time,body.itemId,ctx);
      if(body.action==='stop'){if(session.status==='stopped')return response(profile,time,{replayed:true,message:'已停止采矿'});run("UPDATE mining_sessions SET status='stopped' WHERE id=?",session.id);run('DELETE FROM mining_digs WHERE session_id=? AND finished_at IS NULL',session.id);persist(profile);return response(profile,time,{message:'已停止采矿，已得到的矿石保留在背包里'});}
      if(body.action==='finish'){
        if(!validId(body.digId))fail(400,'INVALID_DIG','请选择自己的开采记录');const dig=one('SELECT * FROM mining_digs WHERE id=? AND session_id=? AND account=?',body.digId,session.id,account);if(!dig)fail(404,'DIG_NOT_FOUND','没有找到自己的开采记录');
        const mineral=mineralFor(dig.mineral_id);if(dig.finished_at!==null)return response(profile,time,{replayed:true,outcome:{item:{id:mineral.id,name:mineral.name,quantity:1},receiptId:dig.receipt_id},message:'这次开采已经结算过了'});
        if(session.status==='stopped')fail(409,'MINING_STOPPED','这轮采矿已停止');if(time<dig.ready_at)fail(409,'DIG_NOT_READY','银河七号还在开采，请稍等');
        if(profile.inventory.gems.length>=MINING_RULES.maxInventory)fail(409,'MINERAL_INVENTORY_FULL','矿石背包已满，请先去银行出售一些矿石');
        const receiptId=randomUUID(),probe=nextProbe();profile.inventory.gems.push([mineral.id,mineral.name]);run('UPDATE mining_digs SET finished_at=?,receipt_id=? WHERE id=?',time,receiptId,dig.id);
        run('UPDATE mining_sessions SET probe_id=?,probe_x=?,probe_y=? WHERE id=?',probe.id,probe.x,probe.y,session.id);persist(profile);
        return response(profile,time,{outcome:{item:{id:mineral.id,name:mineral.name,quantity:1},receiptId},message:'恭喜你挖到了一个['+mineral.name+']，请继续努力哦。'});
      }
      requireMiner(profile);requireScene(profile,MINING_RULES.mineScene);if(session.status!=='active'||time>=session.expires_at)fail(409,'MINING_EXPIRED','这一轮采矿时间到啦，休息一下再挖吧');if(pendingFor(session.id))fail(409,'DIG_BUSY','银河七号正在开采，不能移动或重复开采');
      if(body.action==='move'){
        if(!point(body.x,body.y))fail(400,'INVALID_MINING_POSITION','请在棕色矿区内移动');if(time<session.arrival_at)fail(409,'MINER_MOVING','银河七号还没有到达目标位置');
        const duration=Math.ceil(Math.hypot(body.x-session.x,body.y-session.y)/MINING_RULES.moveSpeed*1000),free=freePoint(session),targetId=free&&(body.x!==session.probe_x||body.y!==session.probe_y)?randomUUID():session.probe_id;run('UPDATE mining_sessions SET from_x=x,from_y=y,x=?,y=?,moved_at=?,arrival_at=?,probe_id=?,probe_x=?,probe_y=? WHERE id=?',body.x,body.y,time,time+duration,targetId,free?body.x:session.probe_x,free?body.y:session.probe_y,session.id);return response(profile,time,{message:'银河七号正在移动'});
      }
      if(!validId(body.probeId)||body.probeId!==session.probe_id)fail(409,'PROBE_CHANGED','寻矿标记已变化，请重新选择');if(time<session.arrival_at)fail(409,'MINER_MOVING','银河七号还没有到达矿点');if(Math.hypot(session.x-session.probe_x,session.y-session.probe_y)>30)fail(409,'MINER_TOO_FAR','请先让银河七号走到选中的矿点附近');
      const energyCost=sessionMode(session)==='timed-round'?MINING_RULES.energyCost:MINING_RULES.legacyEnergyCost;if(session.energy<energyCost)fail(409,'MINER_TIRED','银河七号能量不足，休息一下再来吧');if(time+MINING_RULES.digMs>session.expires_at)fail(409,'MINING_ENDING','剩余时间不够完成开采，下一轮再来吧');
      const id=randomUUID(),mineral=nextMineral();run('INSERT INTO mining_digs(id,session_id,account,probe_id,started_at,ready_at,finished_at,mineral_id,receipt_id,probe_x,probe_y) VALUES(?,?,?,?,?,?,NULL,?,NULL,?,?)',id,session.id,account,session.probe_id,time,time+MINING_RULES.digMs,mineral.id,session.probe_x,session.probe_y);run('UPDATE mining_sessions SET energy=energy-? WHERE id=?',energyCost,session.id);return response(profile,time,{message:'正在开采…'});
    });
  }
  function recycleMinerals(account,body){
    only(body,['items','requestId']);if(!validId(body.requestId))fail(400,'INVALID_SALE_REQUEST','出售请求格式无效');if(!Array.isArray(body.items)||!body.items.length||body.items.length>MINING_RULES.maxSaleItems)fail(400,'INVALID_SALE_ITEMS','请选择要出售的矿石');
    const selected=new Map();for(const item of body.items){only(item,['itemId','quantity']);if(typeof item.itemId!=='string')fail(400,'INVALID_MINERAL','请选择支持的矿石');const mineral=mineralFor(item.itemId);if(!mineral)fail(400,'INVALID_MINERAL','请选择支持的矿石');if(!Number.isSafeInteger(item.quantity)||item.quantity<1||item.quantity>MINING_RULES.maxSaleQuantity||selected.has(mineral.id))fail(400,'INVALID_SALE_QUANTITY','矿石出售数量无效');selected.set(mineral.id,item.quantity);}
    const selection=JSON.stringify([...selected].sort(([a],[b])=>a.localeCompare(b)).map(([itemId,quantity])=>({itemId,quantity})));
    return transaction(()=>{const profile=requireProfile(account),time=now(),prior=one('SELECT * FROM mining_sales WHERE account=? AND request_id=?',account,body.requestId);
      if(prior){if(prior.selection!==selection)fail(409,'SALE_REQUEST_REUSED','出售请求已使用，请重新选择');return response(profile,time,{sale:JSON.parse(prior.result),replayed:true,message:'这批矿石已经出售过了'});}
      requireScene(profile,MINING_RULES.bankScene);const counts=new Map(inventory(profile).map(row=>[row.itemId,row.quantity]));let coins=0;for(const [id,quantity]of selected){if((counts.get(id)||0)<quantity)fail(409,'MINERAL_NOT_OWNED','矿石数量不足，请重新读取背包');coins+=mineralFor(id).price*quantity;}
      const remaining=new Map(selected);profile.inventory.gems=profile.inventory.gems.filter(row=>{const id=mineralFor(row[0])?.id,count=remaining.get(id)||0;if(count>0){remaining.set(id,count-1);return false;}return true;});profile.coins+=coins;
      const sale={items:JSON.parse(selection),coins,receiptId:randomUUID()};run('INSERT INTO mining_sales VALUES(?,?,?,?,?,?)',account,body.requestId,selection,sale.receiptId,JSON.stringify(sale),time);persist(profile);return response(profile,time,{sale,message:'出售成功，获得 '+coins+' 盒币'});
    });
  }
  return {miningCatalog,getMining,miningAction,recycleMinerals};
}
