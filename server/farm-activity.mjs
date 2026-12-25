// Installed after both stores exist. If a player removes and re-adds a friend
// in one clock tick, timestamps alone cannot tell the friendships apart.
// Save two cursors on acceptance. Keep old friendships on their existing
// timestamp policy. Removing the pair deletes its cursors as well.
export function installActivityStarts(db){
  db.exec(`CREATE TABLE IF NOT EXISTS farm_activity_starts(
    account_low TEXT NOT NULL,account_high TEXT NOT NULL,
    last_receipt INTEGER NOT NULL,last_level INTEGER NOT NULL,
    PRIMARY KEY(account_low,account_high),
    FOREIGN KEY(account_low,account_high) REFERENCES friendships(account_low,account_high) ON DELETE CASCADE
  ) STRICT;
  CREATE TRIGGER IF NOT EXISTS start_farm_activity AFTER INSERT ON friendships BEGIN
    INSERT INTO farm_activity_starts VALUES(NEW.account_low,NEW.account_high,
      coalesce((SELECT max(rowid) FROM farm_receipts),0),coalesce((SELECT max(rowid) FROM farm_level_events),0));
  END;`);
}

// The 2012-05-17 announcement names three categories. Openings and visits
// already have receipts. Keep a separate record only for actual level changes.
export function createFarmActivity({db,run,levelFor,now,requireProfile,requireFarmRoom}){
  db.exec(`CREATE TABLE IF NOT EXISTS farm_level_events(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    level INTEGER NOT NULL CHECK(level>=2),created_at INTEGER NOT NULL,
    PRIMARY KEY(account,level)) STRICT;
    CREATE INDEX IF NOT EXISTS farm_activity_by_actor ON farm_receipts(actor,created_at DESC)
      WHERE action IN ('friendGift','butterfly','closeWater');
    CREATE INDEX IF NOT EXISTS farm_care_by_actor ON farm_receipts(actor,created_at DESC)
      WHERE action IN ('friendWater','friendSun');
    CREATE INDEX IF NOT EXISTS farm_care_by_owner ON farm_receipts(owner,created_at DESC)
      WHERE action IN ('friendWater','friendSun');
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
    recent??=db.prepare(`WITH circle(peer,since,lastReceipt,lastLevel) AS (
        SELECT :me,0,0,0
        UNION ALL
        SELECT CASE WHEN f.account_low=:me THEN f.account_high ELSE f.account_low END,
          f.created_at,coalesce(s.last_receipt,0),coalesce(s.last_level,0)
        FROM friendships f LEFT JOIN farm_activity_starts s USING(account_low,account_high)
        WHERE f.account_low=:me OR f.account_high=:me
      ), events(kind,peer,direction,value,at,seq,care) AS (
        SELECT 'level',e.account,'growth',e.level,e.created_at,e.rowid,NULL
        FROM circle c JOIN farm_level_events e ON e.account=c.peer AND e.created_at>=c.since
        WHERE e.created_at>c.since OR e.rowid>c.lastLevel
        UNION ALL
        SELECT r.action,r.actor,'growth',json_extract(r.detail,'$.expansion.plot')+1,r.created_at,r.rowid,NULL
        FROM circle c JOIN farm_receipts r ON r.actor=c.peer AND r.created_at>=c.since
        WHERE r.action='openPlot' AND r.actor=r.owner AND json_type(r.detail,'$.expansion.plot')='integer'
          AND (r.created_at>c.since OR r.rowid>c.lastReceipt)
        UNION ALL
        SELECT r.action,r.actor,'incoming',NULL,r.created_at,r.rowid,json_extract(r.detail,'$.friendCare')
        FROM farm_receipts r JOIN circle c ON c.peer=r.actor AND r.created_at>=c.since
        WHERE r.owner=:me AND r.actor<>:me AND (r.created_at>c.since OR r.rowid>c.lastReceipt)
          AND (r.action IN ('friendGift','butterfly','closeWater') OR r.action IN ('friendWater','friendSun'))
        UNION ALL
        SELECT r.action,r.owner,'outgoing',NULL,r.created_at,r.rowid,json_extract(r.detail,'$.friendCare')
        FROM farm_receipts r JOIN circle c ON c.peer=r.owner AND r.created_at>=c.since
        WHERE r.actor=:me AND r.owner<>:me AND (r.created_at>c.since OR r.rowid>c.lastReceipt)
          AND (r.action IN ('friendGift','butterfly','closeWater') OR r.action IN ('friendWater','friendSun'))
      ), page AS (
        SELECT * FROM events WHERE at<=:now ORDER BY at DESC,kind='level' DESC,seq DESC LIMIT 20
      )
      SELECT kind,direction,value,at,CASE WHEN peer=:me THEN NULL ELSE json_extract(u.profile,'$.name') END AS name,
        json_extract(care,'$.plot') AS plot,json_extract(care,'$.cropId') AS cropId,
        CASE WHEN direction='incoming' THEN json_extract(care,'$.plantedAt') END AS plantedAt
      FROM page JOIN users u ON u.account=peer ORDER BY at DESC,kind='level' DESC,seq DESC`);
    const events=recent.all({me:account,now:serverTime}).map(({plot,cropId,plantedAt,...event})=>{
      if(event.kind==='friendWater'||event.kind==='friendSun'){
        event.value=plot+1;
        event.cropId=cropId;
        if(event.direction==='incoming')event.plantedAt=plantedAt;
      }
      return event;
    });
    return {serverTime,events};
  }
  return {remember,saved,getFarmActivity};
}
