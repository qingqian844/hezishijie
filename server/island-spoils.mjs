// The guide 5068 hzsj/zl/17581 names two task drops. Choose once at
// victory, independently of coins or fill stones. No global loot inventory.
import {initFossilTasks} from './island-fossil-tasks.mjs';
import {fail,give} from './island-inventory.mjs';

export function initSpoils(db){
  initFossilTasks(db);
  db.exec(`CREATE TABLE IF NOT EXISTS island_stones(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE, event_id TEXT NOT NULL,
    PRIMARY KEY(account,event_id)) STRICT;
    CREATE TABLE IF NOT EXISTS island_spoils(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      event_id TEXT NOT NULL, item TEXT NOT NULL CHECK(item IN ('12079','12110','12111')),
      won_at INTEGER NOT NULL, PRIMARY KEY(account,event_id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS island_spoils_order ON island_spoils(account,won_at,event_id);`);
}

export function recordSpoil(one,run,account,eventId,camp,at){
  const piece=camp==='konglong'?'12090':camp==='tuzhu'?'12091':'';
  const active=piece&&one('SELECT 1 FROM island_fossil_tasks WHERE account=? AND piece=? AND ticket IS NOT NULL',account,piece);
  const item=active?(piece==='12090'?'12110':'12111'):'12079';
  run('INSERT INTO island_spoils VALUES(?,?,?,?)',account,eventId,item,at);
}

// Missing classification means this is a pre-migration victory. Keep the
// two original local stones for that order only, even after changing camps.
const unclaimed=`SELECT w.event_id AS eventId,d.item FROM world_battle_awards w
  LEFT JOIN island_spoils d ON d.account=w.account AND d.event_id=w.event_id
  WHERE w.account=? AND w.kind='boss' AND NOT EXISTS (
    SELECT 1 FROM island_stones s WHERE s.account=w.account AND s.event_id=w.event_id)`;
export function outstanding(one,account,eventId){
  return eventId===undefined?
    one(unclaimed+' ORDER BY w.day,d.won_at,w.event_id LIMIT 1',account):
    one(unclaimed+' AND w.event_id=?',account,eventId);
}

export function claimSpoil(one,run,p,eventId,item){
  const row=outstanding(one,p.account,eventId);
  if(!row)fail('VICTORY','这场巨蚊兽还没有可领取的战利品，或已经领取。');
  if(!row.item||row.item!==item)fail('SPOIL','战利品不符，请刷新后再领取。');
  give(p.inventory.items,row.item);
  run('INSERT INTO island_stones VALUES(?,?)',p.account,eventId);
  return row.item;
}
