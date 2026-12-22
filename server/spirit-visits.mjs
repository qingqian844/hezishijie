// 2015-02-07 12:34:45: six blue plinths, 拜访 and 足迹. The permission
// switch and the last-visit rule are local, not a reconstruction of rewards.
import {sportsClock} from './sports-season.mjs';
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
    CREATE TABLE IF NOT EXISTS spirit_practice_days(
      owner TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      instance_id TEXT NOT NULL,day TEXT NOT NULL,entries INTEGER NOT NULL CHECK(entries BETWEEN 1 AND 2),
      PRIMARY KEY(owner,instance_id,day)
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
  // 7k7k 504474: each training spirit may be challenged twice a day.
  // The account, not an invitation, owns the pet and its daily allowance.
  const practiceDay=time=>new Date(time+8*3600000).toISOString().slice(0,10);
  function practiceRemaining(owner,id,time){
    const used=one('SELECT entries FROM spirit_practice_days WHERE owner=? AND instance_id=? AND day=?',owner,id,practiceDay(time));
    return 2-(used?.entries||0);
  }
  function projection(visitor,owner,time){
    const visit=resolveVisit(visitor,owner,'spiritRoom'),offers=[];
    if(!visit.readOnly)return {rows:[],offers};
    const profile=requireProfile(visit.ownerAccount),rows=displaySpirits(profile);
    if(!unity||!rows.length)return {rows,offers};
    const {week}=sportsClock(time);
    const contest=unity.slot(visitor,'friendship',time)===week;
    // Never send a host instance id, training clock, HP, trait or bag.
    // A new door revision also retires any previous invitation.
    const saved=one('SELECT data FROM spirit_state WHERE account=?',visit.ownerAccount);
    const tasks=saved?JSON.parse(saved.data).training:[],revision=door(visit.ownerAccount).revision;
    displaySlots(profile).forEach((row,i)=>{
      const invite=tasks?.find(t=>t.instanceId===row.instanceId)?.practice;
      if(invite?.week!==week||(!contest&&!invite.allFriends)||invite.door!==revision||!rows[i].level||!invite.id)return;
      const remaining=practiceRemaining(owner,row.instanceId,time);
      const challenge=invite.id+':'+practiceDay(time)+':'+remaining+(contest?'':':pk');
      Object.assign(rows[i],{challenge,remaining,...(!contest?{ordinary:true}:{})});
      offers.push({rival:rows[i],id:invite.id,instanceId:row.instanceId});
    });
    return {rows,offers};
  }
  function spiritDisplayFor(visitor,owner){
    return projection(visitor,owner,now()).rows;
  }
  function practiceRival(visitor,owner,challenge,time,opening){
    const {offers}=projection(visitor,owner,time);
    const offer=offers.find(p=>opening?p.rival.challenge===challenge:p.id===challenge);
    if(!offer&&opening&&unity?.slot(visitor,'friendship',time)==null&&!challenge.endsWith(':pk'))
      fail(409,'PRACTICE_TIME','本次陪练仅对赛期内已报名的好友开放。');
    if(!offer)fail(409,'PRACTICE_CLOSED','陪练或次数有变化，请重新查看好友展台。');
    if(!opening)return offer.rival;
    if(!offer.rival.remaining)fail(409,'PRACTICE_LIMIT','这只精灵今天已接受两次挑战。');
    const changed=run(`INSERT INTO spirit_practice_days(owner,instance_id,day,entries) VALUES(?,?,?,1)
      ON CONFLICT(owner,instance_id,day) DO UPDATE SET entries=entries+1 WHERE entries<2`,
      owner,offer.instanceId,practiceDay(time));
    if(changed.changes!==1)fail(409,'PRACTICE_LIMIT','这只精灵今天已接受两次挑战。');
    return {rival:offer.rival,id:offer.id,day:practiceDay(time),attempt:3-offer.rival.remaining};
  }
  return {practiceRival,practiceRemaining,isOpen:owner=>door(owner).enabled,forget,methods:{spiritDoor:door,getSpiritVisits,changeSpiritDoor,recordSpiritVisit,spiritDisplayFor}};
}
