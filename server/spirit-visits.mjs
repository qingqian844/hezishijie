// 2015-02-07 12:34:45: six blue plinths, 拜访 and 足迹. The permission
// switch and the last-visit rule are local, not a reconstruction of rewards.
import {ApiError} from './auth.mjs';
import {SPIRIT_BY_ID,SPIRIT_RULES,spiritForm} from './spirit-catalog.mjs';
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};

export function displaySlots(profile){
  const rows=profile.inventory?.spirits;
  if(!Array.isArray(rows))return [];
  return rows.filter(row=>row?.location==='storage'&&SPIRIT_BY_ID.has(row.id)).slice(0,6);
}
export function displaySpirits(profile){
  return displaySlots(profile).map(row=>{
    const evolution=row.evolution===1?1:0;
    const level=Number.isSafeInteger(row.level)&&row.level>0&&row.level<=SPIRIT_RULES.maxLevel?row.level:null;
    return {id:row.id,name:spiritForm(row.id,evolution).name,element:SPIRIT_BY_ID.get(row.id).element,level,evolution,...(evolution===1&&row.appearance===2?{appearance:2}:{})};
  });
}

export function createSpiritVisits({unity,db,one,run,all,now,transaction,requireProfile,getLiveActor,resolveVisit}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS spirit_room_doors(
      owner TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
      enabled INTEGER NOT NULL CHECK(enabled IN(0,1)),
      revision INTEGER NOT NULL CHECK(revision>0)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS spirit_footprints(
      owner TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      visitor TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      visited_at INTEGER NOT NULL,PRIMARY KEY(owner,visitor),CHECK(owner<>visitor)
    ) STRICT;
  `);
  function door(owner){
    const row=one('SELECT enabled,revision FROM spirit_room_doors WHERE owner=?',owner);
    return {enabled:row?.enabled===1,revision:row?.revision??0};
  }
  function here(account,context){
    const actor=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId}),p=requireProfile(account);
    if(!actor||actor.scene!=='spiritRoom'||actor.owner!==account||p.scene!==actor.scene||p.server!==actor.server||p.visitOwner!==account)
      fail(409,'SPIRIT_ROOM','请先回到自己的精灵小屋。');
  }
  function book(account){
    // Only current friends; removed and blocked relationships do not
    // reappear as old footprints even after a new friendship is made.
    const friends=all(`SELECT u.account,json_extract(u.profile,'$.name') AS name,
      coalesce(d.enabled,0) AS enabled,v.visited_at AS visitedAt
      FROM (SELECT account_high AS peer FROM friendships WHERE account_low=?
        UNION ALL SELECT account_low AS peer FROM friendships WHERE account_high=?) f
      JOIN users u ON u.account=f.peer
      LEFT JOIN spirit_room_doors d ON d.owner=f.peer
      LEFT JOIN spirit_footprints v ON v.visitor=f.peer AND v.owner=?
      WHERE NOT EXISTS (SELECT 1 FROM social_blocks WHERE
        (actor=? AND target=f.peer) OR (actor=f.peer AND target=?))
      ORDER BY enabled DESC,u.account`,account,account,account,account,account)
      .map(row=>({...row,enabled:row.enabled===1}));
    return {account,...door(account),friends};
  }
  function getSpiritVisits(account,context){
    here(account,context);return book(account);
  }
  function changeSpiritDoor(account,body,context){
    return transaction(()=>{
      here(account,context);
      if(typeof body.enabled!=='boolean'||!Number.isSafeInteger(body.revision)||body.revision<0)
        fail(400,'SPIRIT_DOOR','请选择是否允许好友拜访。');
      const current=door(account);
      if(body.revision!==current.revision||body.enabled===current.enabled)
        fail(409,'SPIRIT_DOOR_STALE','开门状态已变化，请刷新后再试。');
      run(`INSERT INTO spirit_room_doors VALUES(?,?,1)
        ON CONFLICT(owner) DO UPDATE SET enabled=excluded.enabled,revision=revision+1`,account,Number(body.enabled));
      return book(account);
    });
  }
  function recordSpiritVisit(visitor,owner){
    if(!owner||owner===visitor)return;
    resolveVisit(visitor,owner,'spiritRoom');
    run(`INSERT INTO spirit_footprints VALUES(?,?,?) ON CONFLICT(owner,visitor)
      DO UPDATE SET visited_at=excluded.visited_at`,owner,visitor,now());
  }
  function forget(a,b){
    run('DELETE FROM spirit_footprints WHERE (owner=? AND visitor=?) OR (owner=? AND visitor=?)',a,b,b,a);
  }
  function spiritDisplayFor(visitor,owner){
    const visit=resolveVisit(visitor,owner,'spiritRoom');
    if(!visit.readOnly)return [];
    const profile=requireProfile(visit.ownerAccount),rows=displaySpirits(profile);
    const week=unity?.slot(visitor,'friendship',now());
    if(week==null||!rows.length)return rows;
    // Never send a host instance id, training clock, HP, trait or bag.
    // A new door revision also retires any previous invitation.
    const saved=one('SELECT data FROM spirit_state WHERE account=?',visit.ownerAccount);
    const tasks=saved?JSON.parse(saved.data).training:[],revision=door(visit.ownerAccount).revision;
    displaySlots(profile).forEach((row,i)=>{
      const invite=tasks?.find(t=>t.instanceId===row.instanceId)?.practice;
      if(invite?.week===week&&invite.door===revision&&rows[i].level&&invite.id)rows[i].challenge=invite.id;
    });
    return rows;
  }
  return {isOpen:owner=>door(owner).enabled,forget,methods:{spiritDoor:door,getSpiritVisits,changeSpiritDoor,recordSpiritVisit,spiritDisplayFor}};
}
