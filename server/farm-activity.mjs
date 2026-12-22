// The 2012-05-17 announcement names three categories. Openings and visits
// already have receipts. Keep a separate record only for actual level changes.
export function createFarmActivity({db,run,levelFor,now,requireProfile,requireFarmRoom}){
  db.exec(`CREATE TABLE IF NOT EXISTS farm_level_events(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    level INTEGER NOT NULL CHECK(level>=2),created_at INTEGER NOT NULL,
    PRIMARY KEY(account,level)) STRICT;
    CREATE INDEX IF NOT EXISTS farm_activity_by_actor ON farm_receipts(actor,created_at DESC)
      WHERE action IN ('friendGift','butterfly','closeWater');
    CREATE INDEX IF NOT EXISTS farm_activity_openings ON farm_receipts(actor,created_at DESC)
      WHERE action='openPlot';
    CREATE INDEX IF NOT EXISTS farm_activity_by_owner ON farm_receipts(owner,created_at DESC)
      WHERE action IN ('friendGift','butterfly','closeWater');`);
  const levels=new WeakMap();
  function remember(farm){levels.set(farm,levelFor(farm.xp));}
  function saved(account,farm,time){
    const level=levelFor(farm.xp),before=levels.get(farm);
    if(before!==undefined&&level>before){
      run('INSERT INTO farm_level_events VALUES(?,?,?) ON CONFLICT(account,level) DO NOTHING',account,level,time);
      levels.set(farm,level);
    }
  }
  // Friendship is checked on every read. A visitor and host see each other,
  // never interactions between their friends or before the current friendship.
  let recent;
  function getFarmActivity(account,context){
    requireFarmRoom(requireProfile(account),context,'查看农场动态','FARM_ACTIVITY_ROOM');
    const serverTime=now();
    recent??=db.prepare(`WITH circle(peer,since) AS (
        SELECT :me,0
        UNION ALL SELECT account_low,created_at FROM friendships WHERE account_high=:me
        UNION ALL SELECT account_high,created_at FROM friendships WHERE account_low=:me
      ), events(kind,peer,direction,value,at,seq) AS (
        SELECT 'level',e.account,'growth',e.level,e.created_at,e.rowid
        FROM circle c JOIN farm_level_events e ON e.account=c.peer AND e.created_at>=c.since
        UNION ALL
        SELECT r.action,r.actor,'growth',json_extract(r.detail,'$.expansion.plot')+1,r.created_at,r.rowid
        FROM circle c JOIN farm_receipts r ON r.actor=c.peer AND r.created_at>=c.since
        WHERE r.action='openPlot' AND r.actor=r.owner AND json_type(r.detail,'$.expansion.plot')='integer'
        UNION ALL
        SELECT r.action,r.actor,'incoming',NULL,r.created_at,r.rowid
        FROM farm_receipts r JOIN circle c ON c.peer=r.actor AND r.created_at>=c.since
        WHERE r.owner=:me AND r.actor<>:me AND r.action IN ('friendGift','butterfly','closeWater')
        UNION ALL
        SELECT r.action,r.owner,'outgoing',NULL,r.created_at,r.rowid
        FROM farm_receipts r JOIN circle c ON c.peer=r.owner AND r.created_at>=c.since
        WHERE r.actor=:me AND r.owner<>:me AND r.action IN ('friendGift','butterfly','closeWater')
      ), page AS (
        SELECT * FROM events WHERE at<=:now ORDER BY at DESC,kind='level' DESC,seq DESC LIMIT 20
      )
      SELECT kind,direction,value,at,CASE WHEN peer=:me THEN NULL ELSE json_extract(u.profile,'$.name') END AS name
      FROM page JOIN users u ON u.account=peer ORDER BY at DESC,kind='level' DESC,seq DESC`);
    return {serverTime,events:recent.all({me:account,now:serverTime})};
  }
  return {remember,saved,getFarmActivity};
}
