import {fossils,fieldTrips,tradePosts,relicHat,islandItem} from './island-catalog.mjs';
import {count,take,give,fail,invalid} from './island-inventory.mjs';

export const journalFields=new Map([
  ['trade',['post']],['revive',['piece']],['potion',['item']],['open',[]]
]);
const pop=id=>fossils.find(a=>a.piece===id);
const kiosk=key=>tradePosts.find(a=>a.key===key);
export function journalRoom({action,piece,item,post}){
  if(action==='trade')return kiosk(post)?.room||invalid();
  if(action==='revive')return pop(piece)?'stonehenge':invalid();
  if(action==='potion')return ['12077','12078'].includes(item)?'stonehenge':invalid();
  if(action==='open')return 'beach';
  invalid();
}

export function islandJournal({db,one,run,now}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS island_awakening(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE, piece TEXT NOT NULL,
      awakened_at INTEGER NOT NULL, PRIMARY KEY(account,piece)) STRICT;
    CREATE TABLE IF NOT EXISTS island_stones(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE, event_id TEXT NOT NULL,
      PRIMARY KEY(account,event_id)) STRICT;
    CREATE TABLE IF NOT EXISTS island_mushrooms(
      account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE, period INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS island_treasure(
      account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE, opened_at INTEGER NOT NULL) STRICT;`);
  const own=p=>p.inventory.caps.some(r=>String(r?.[0])===relicHat.id);
  const opened=p=>own(p)||!!one('SELECT 1 FROM island_treasure WHERE account=?',p.account);
  function nextVictory(account){
    // The battle module already records every eligible participant, including
    // wins after the daily coin cap. Redemption never replays its settlement.
    return one(`SELECT w.event_id FROM world_battle_awards w
      WHERE w.account=? AND w.kind='boss' AND NOT EXISTS (
        SELECT 1 FROM island_stones s WHERE s.account=w.account AND s.event_id=w.event_id)
      ORDER BY w.day,w.event_id LIMIT 1`,account);
  }
  function harvest(account){
    const t=now(),period=Math.floor(t/600000),picked=one('SELECT period FROM island_mushrooms WHERE account=?',account)?.period;
    const ready=t%600000<300000&&!(picked>=period);
    return {period,ready,seconds:Math.ceil(((ready?300000:600000)-t%600000)/1000)};
  }
  function info(p,open){
    const seen=db.prepare('SELECT piece FROM island_awakening WHERE account=?').all(p.account).map(r=>r.piece);
    const trips=fieldTrips.map(a=>{
      const r=open.find(t=>t.game===a.key);
      return {...a,saved:r?{id:r.round,board:JSON.parse(r.board)}:null};
    });
    return {trips,posts:tradePosts,hat:relicHat,opened:opened(p),victory:!!nextVictory(p.account),
      mushroom:harvest(p.account),fossils:fossils.map(f=>({...f,awakened:seen.includes(f.piece)}))};
  }
  function perform(p,receipt){
    const {account}=p,bag=p.inventory.items;
    const {action,post,piece,item,at}=receipt;
    if(action==='potion'){
      const price=islandItem(item).price;
      if(p.coins<price)fail('COINS','随身盒币不够，请先到银行取款。');
      p.coins-=price;receipt.coins=-price;
      receipt.rewards=[item];
    }else if(action==='trade'){
      const row=kiosk(post);
      if(row.cost)take(bag,row.cost);
      receipt.rewards=[row.reward];
      if(post==='stones'){
        const event=nextVictory(account);
        if(!event)fail('VICTORY','还没有可领取的巨蚊兽胜场。');
        run('INSERT INTO island_stones VALUES(?,?)',account,event.event_id);
        receipt.rewards.push('12111');
      }else if(post==='fungus'){
        const h=harvest(account);
        if(!h.ready)fail('MUSHROOM','这次的仙菇已经没有了，请等下一轮。');
        run(`INSERT INTO island_mushrooms VALUES(?,?) ON CONFLICT(account)
          DO UPDATE SET period=excluded.period`,account,h.period);
      }
    }else if(action==='revive'){
      if(!one('SELECT camp FROM world_battle_camps WHERE account=?',account))fail('CAMP','请先点巨石阵左下的头骨选择阵营。');
      const f=pop(piece);
      for(const id of f.needs)take(bag,id);
      run('INSERT OR IGNORE INTO island_awakening VALUES(?,?,?)',account,piece,at);
      receipt.rewards=[piece];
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
  return {info,perform};
}
