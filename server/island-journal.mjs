import {outstanding,claimSpoil} from './island-spoils.mjs';
import {fossilActions,checkFossil,createFossilTasks} from './island-fossil-tasks.mjs';
import {fossils,fieldTrips,tradePosts,relicHat,islandItem} from './island-catalog.mjs';
import {mineralFor,MINING_RULES} from './mining-catalog.mjs';
import {count,take,give,receiveMaterial,fail,invalid} from './island-inventory.mjs';

export const journalFields=new Map([
  ...fossilActions,['spoils',['server','eventId','item']],
  ['trade',['post']],['revive',['piece']],['potion',['item']],['open',[]],['seaChest',['departure','server']]
]);
const pop=id=>fossils.find(a=>a.piece===id);
const kiosk=key=>tradePosts.find(a=>a.key===key);
export function journalRoom(body){
  const {action,piece,item,post,departure,server}=body;
  if(action==='spoils'){
    if(!Number.isSafeInteger(server)||server<1||typeof body.eventId!=='string'||
       !/^[0-9a-f-]{36}$/.test(body.eventId)||!['12079','12110','12111'].includes(item))invalid();
    return 'stonehenge';
  }
  if(fossilActions.has(action)){checkFossil(body);return 'stonehenge';}
  if(action==='seaChest'){
    if(!Number.isSafeInteger(departure)||departure<=0||!Number.isSafeInteger(server)||server<=0)invalid();
    return 'beach';
  }
  if(action==='trade')return kiosk(post)?.room||invalid();
  if(action==='revive')return pop(piece)?'stonehenge':invalid();
  if(action==='potion')return ['12077','12078'].includes(item)?'stonehenge':invalid();
  if(action==='open')return 'beach';
  invalid();
}

export function islandJournal({db,one,run,now,transaction,getLiveActor,requireProfile,persist}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS island_awakening(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE, piece TEXT NOT NULL,
      awakened_at INTEGER NOT NULL, PRIMARY KEY(account,piece)) STRICT;
    CREATE TABLE IF NOT EXISTS island_mushrooms(
      account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE, period INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS island_dada(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,server INTEGER NOT NULL,
      departure INTEGER NOT NULL,potion INTEGER NOT NULL DEFAULT 0,opened INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(account,server,departure)) STRICT;
    CREATE INDEX IF NOT EXISTS island_unopened ON island_dada(account,departure) WHERE opened=0;
    CREATE TABLE IF NOT EXISTS island_treasure(
      account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE, opened_at INTEGER NOT NULL) STRICT;`);
  const tasks=createFossilTasks(db,one);
  const own=p=>p.inventory.caps.some(r=>String(r?.[0])===relicHat.id);
  const opened=p=>own(p)||!!one('SELECT 1 FROM island_treasure WHERE account=?',p.account);
  function harvest(account){
    const t=now(),period=Math.floor(t/600000),picked=one('SELECT period FROM island_mushrooms WHERE account=?',account)?.period;
    const ready=t%600000<300000&&!(picked>=period);
    return {period,ready,seconds:Math.ceil(((ready?300000:600000)-t%600000)/1000)};
  }
  // 仅由同一航次的第 60 声有效汽笛触发，不从 HTTP 或客户端接收胜负。
  function settleDada(server,departure,riders){
    return transaction(()=>{
      const rewards=[];
      for(const {account,sessionId} of riders){
        const live=sessionId&&getLiveActor(account,{sessionId});
        if(!live||live.scene!=='dada'||live.server!==server)continue;
        const p=requireProfile(account);
        if(p.server!==server||p.scene!=='dada'||p.visitOwner||p.visitTeamId)continue;
        const row=run('INSERT OR IGNORE INTO island_dada(account,server,departure) VALUES(?,?,?)',account,server,departure);
        if(!row.changes)continue;
        const potion=receiveMaterial(p,'12127');
        if(potion){
          run('UPDATE island_dada SET potion=1 WHERE account=? AND server=? AND departure=?',account,server,departure);
          persist(p);
        }
        rewards.push({profile:p,potion});
      }
      return rewards;
    });
  }
  const chest=account=>one('SELECT departure,server,potion FROM island_dada WHERE account=? AND opened=0 ORDER BY departure,server LIMIT 1',account);
  function info(p,open){
    const pending=outstanding(one,p.account);
    const seen=db.prepare('SELECT piece FROM island_awakening WHERE account=?').all(p.account).map(r=>r.piece);
    const trips=fieldTrips.map(a=>{
      const r=open.find(t=>t.game===a.key);
      return {...a,saved:r?{id:r.round,board:JSON.parse(r.board)}:null};
    });
    return {trips,seaChest:chest(p.account)||null,posts:tradePosts,hat:relicHat,opened:opened(p),victory:!!pending,
      spoils:pending?.item?pending:null,
      mushroom:harvest(p.account),fossils:tasks.describe(p.account,fossils).map(f=>({...f,awakened:seen.includes(f.piece)}))};
  }
  function perform(p,receipt){
    const {account}=p,bag=p.inventory.items;
    const {action,post,piece,item,at}=receipt;
    if(fossilActions.has(action))return tasks.act(p,receipt);
    if(action==='spoils'){
      if(receipt.server!==p.server||p.visitOwner||p.visitTeamId)fail('ROOM','请回到原站台的巨石阵。');
      receipt.rewards=[claimSpoil(one,run,p,receipt.eventId,item)];
      receipt.changed=true;return;
    }else if(action==='potion'){
      const price=islandItem(item).price;
      if(p.coins<price)fail('COINS','随身盒币不够，请先到银行取款。');
      p.coins-=price;receipt.coins=-price;
      receipt.rewards=[item];
    }else if(action==='trade'){
      const row=kiosk(post);
      if(row.cost)take(bag,row.cost);
      receipt.rewards=[row.reward];
      if(post==='stones'){
        const event=outstanding(one,account);
        if(!event)fail('VICTORY','还没有可领取的巨蚊兽胜场。');
        if(event.item)fail('SPOIL','请刷新图鉴，确认本场战利品后再领。');
        run('INSERT INTO island_stones VALUES(?,?)',account,event.eventId);
        receipt.rewards.push('12111');
      }else if(post==='fungus'){
        const h=harvest(account);
        if(!h.ready)fail('MUSHROOM','这次的仙菇已经没有了，请等下一轮。');
        run(`INSERT INTO island_mushrooms VALUES(?,?) ON CONFLICT(account)
          DO UPDATE SET period=excluded.period`,account,h.period);
      }
    }else if(action==='revive'){
      tasks.awaken(p,receipt);
      const f=pop(piece);
      // Do not spend an extra mushroom on a confirmation from an old client.
      // Original orders have already been looked up by request id.
      if((receipt.needs!==undefined||piece==='12088'||piece==='12089')&&
          JSON.stringify(receipt.needs)!==JSON.stringify(f.needs))
        fail('RECIPE','复活材料已变化，请重新打开图鉴，核对后再确认。');
      for(const id of f.needs)take(bag,id);
      run('INSERT OR IGNORE INTO island_awakening VALUES(?,?,?)',account,piece,at);
      receipt.rewards=[piece];
    }else if(action==='seaChest'){
      const pending=chest(account);
      if(!pending||pending.departure!==receipt.departure||pending.server!==receipt.server||p.visitTeamId||p.visitOwner)
        fail('SEA_CHEST','这份海上宝藏已领或已更换，请刷新再看。');
      const gems=p.inventory.gems;
      if(!Array.isArray(gems)||gems.length+2>MINING_RULES.maxInventory)fail('FULL','请先腾出两个矿石空位，宝藏会为你保留。');
      // 宝石种类、数量为本地规则，与藏宝图碎片和龙骨神王盒帽互不影响。
      receipt.gems=['12036','12037'].map(id=>mineralFor(id).name);
      gems.push(['12036',receipt.gems[0]],['12037',receipt.gems[1]]);
      if(!pending.potion)receipt.rewards=['12127'];
      run('UPDATE island_dada SET opened=1,potion=1 WHERE account=? AND server=? AND departure=?',account,receipt.server,receipt.departure);
    }else if(action==='open'){
      if(opened(p))fail('OPENED','龙骨神王已经领过啦。');
      if(p.inventory.caps.length>=10000)fail('FULL','请先整理盒帽。');
      for(const f of fossils)take(bag,f.piece);
      p.inventory.caps.push([relicHat.id,relicHat.name,0,'Infinity']);
      run('INSERT INTO island_treasure VALUES(?,?)',account,at);
      receipt.hat=relicHat.id;
    }else invalid();
    for(const reward of receipt.rewards||[])give(bag,reward);
    receipt.changed=true;
  }
  return {info,perform,settleDada};
}
