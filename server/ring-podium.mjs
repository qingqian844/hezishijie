// The 2012 event names three daily prizes. Count wins on all three
// platforms, including successful offline defenses. Never substitute the
// weekly streak here: the latter can span midnight or reset on Friday.
const dayMs=86400000;
const prizes=[
  {id:'10257',name:'擂台金腰带帽'},
  {id:'10256',name:'擂台银腰带帽'},
  {id:'10255',name:'擂台铜腰带帽'}
];
export const isBelt=id=>prizes.some(item=>item.id===id);

export function createRingPodium({db,blocked,reserved,persist,fail}){
  db.exec(`CREATE TABLE IF NOT EXISTS ring_daily_scores(
    server INTEGER NOT NULL,day INTEGER NOT NULL,
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    wins INTEGER NOT NULL CHECK(wins>0),reached INTEGER NOT NULL,PRIMARY KEY(server,day,account)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS ring_daily_top ON ring_daily_scores(server,day,wins DESC,reached,account);
  CREATE TABLE IF NOT EXISTS ring_belts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    day INTEGER NOT NULL,server INTEGER NOT NULL,position INTEGER NOT NULL CHECK(position BETWEEN 1 AND 3),
    hat TEXT NOT NULL,granted INTEGER NOT NULL,PRIMARY KEY(account,day),UNIQUE(server,day,position)
  ) STRICT`);
  const win=db.prepare(`INSERT INTO ring_daily_scores VALUES(?,?,?,1,?)
    ON CONFLICT(server,day,account) DO UPDATE SET wins=wins+1,reached=excluded.reached`);
  const podium=db.prepare(`SELECT s.account,json_extract(u.profile,'$.name') AS name,s.wins
    FROM ring_daily_scores s JOIN users u USING(account) WHERE s.server=? AND s.day=?
    ORDER BY s.wins DESC,s.reached,s.account LIMIT 3`);
  const own=db.prepare('SELECT wins FROM ring_daily_scores WHERE server=? AND day=? AND account=?');
  const paid=db.prepare('SELECT hat FROM ring_belts WHERE account=? AND day=?');
  const occupied=db.prepare('SELECT 1 FROM ring_belts WHERE server=? AND day=? AND position=?');
  const grant=db.prepare('INSERT INTO ring_belts VALUES(?,?,?,?,?,?)');
  function record(server,today,winner,time){
    if(winner)win.run(server,today,winner,time);
  }
  function read(p,today,issue){
    const {account,server}=p;
    function scores(day){
      // Filter only after computing the real places. A hidden victor leaves
      // a gap, never a better place or a different prize for the next player.
      const rows=podium.all(server,day).map(row=>blocked(account,row.account)?null:
        {name:row.name,wins:row.wins,mine:row.account===account});
      return {day,rows,wins:own.get(server,day,account)?.wins??0};
    }
    const current=scores(today),previous=scores(today-dayMs);
    const index=previous.rows.findIndex(row=>row?.mine),prize=prizes[index];
    let award=null;
    if(prize){
      const position=index+1,day=previous.day;
      const status=paid.get(account,day)?'claimed':
        occupied.get(server,day,position)?'closed':
        p.inventory.caps.some(row=>String(row[0])===prize.id)?'owned':
        reserved(account,prize.id)?'reserved':'available';
      award={...prize,position,status,ticket:status==='available'?
        issue('belt',day,position,prize.id,previous.wins):null};
    }
    return {current,previous,award};
  }
  function claim(p,daily,key,time){
    const {award,previous}=daily;
    if(!award||award.id!==key||award.status!=='available')fail('PRIZE','请查看昨日擂台日榜的领奖状态。');
    const rows=p.inventory.caps;
    if(rows.length>=10000)fail('FULL','背包已满，先给腰带帽留出一个位置吧。');
    grant.run(p.account,previous.day,p.server,award.position,key,time);
    rows.push([key,award.name,0,'Infinity','ring-prize-v1']);
    persist(p);
    return {id:key,name:award.name,position:award.position,day:previous.day};
  }
  return {record,read,claim};
}
