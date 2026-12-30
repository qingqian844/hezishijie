import {ApiError} from './auth.mjs';
import {PROFESSION_COURSES,PROFESSION_RULES} from './profession-catalog.mjs';
import {STATION_INTERACTION_RULES as rules} from './station-interaction-store.mjs';

// Box News 51 describes filled gauges and a temporary double harvest. Here the
// five steps, action groups, opt-in timer and scope (field materials) are local.
const day=86400000,offset=PROFESSION_RULES.vitality.dayOffsetHours*3600000;
const duration=30*60000;
const types={football:'sport',chef:'care',angel:'care',gamer:'skill',racer:'sport'};
const groups=new Map([
  ...['tickle','repair','clean','pray','bless'].map(key=>[key,'care']),
  ...['draw','ask','inspect','study','admire'].map(key=>[key,'skill']),
  ...['search','tease','pick','trim','entertain'].map(key=>[key,'sport'])
]);
const full=daily=>daily.sport===5&&daily.skill===5&&daily.care===5;
const fail=(code,message,status=409)=>{throw new ApiError(status,'ACTIVITY_'+code,message);};
const receipt=row=>({action:'boost',owner:row.account,dayStart:row.day_start,requestId:row.request_id,
  startedAt:row.started_at,expiresAt:row.expires_at});

export function lessonGauges(db,account,dayStart,time){
  const daily={sport:0,skill:0,care:0};
  for(const row of db.prepare(`SELECT course_id,COUNT(*) AS n FROM profession_sessions
    WHERE account=? AND status='completed' AND ended_at>=? AND ended_at<=? GROUP BY course_id`)
    .all(account,dayStart,time)){
    const kind=types[PROFESSION_COURSES.find(c=>c.id===row.course_id)?.professionId];
    if(kind)daily[kind]=Math.min(5,daily[kind]+row.n);
  }
  return daily;
}

export function createCitizenActivity({db,usage,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS citizen_activity_boosts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    day_start INTEGER NOT NULL,request_id TEXT NOT NULL,
    started_at INTEGER NOT NULL CHECK(started_at>=day_start),
    expires_at INTEGER NOT NULL CHECK(expires_at>started_at AND expires_at<=day_start+${day}),
    PRIMARY KEY(account,day_start), UNIQUE(account,request_id)
  ) STRICT`);
  const lookup=db.prepare('SELECT * FROM citizen_activity_boosts WHERE account=? AND request_id=?');
  const today=db.prepare('SELECT * FROM citizen_activity_boosts WHERE account=? AND day_start=?');
  const insert=db.prepare('INSERT INTO citizen_activity_boosts(account,day_start,request_id,started_at,expires_at) VALUES(?,?,?,?,?)');

  function read(profile,time,quota=usage(profile.account,time)){
    const {account}=profile,dayStart=Math.floor((time+offset)/day)*day-offset;
    const daily=lessonGauges(db,account,dayStart,time);
    // Reuse only the three actual material ledgers. No client score, extra
    // item or task event can generate a second point for the same interaction.
    for(const table of ['station_interaction_receipts','wetland_bottle_receipts','field_interaction_receipts']){
      for(const row of db.prepare('SELECT action,COUNT(*) AS n FROM '+table+
        ' WHERE account=? AND created_at>=? AND created_at<=? GROUP BY action').all(account,dayStart,time)){
        const kind=groups.get(row.action);
        if(kind)daily[kind]=Math.min(5,daily[kind]+row.n);
      }
    }
    const row=today.get(account,dayStart);
    const roomForTwo=Array.isArray(profile.inventory?.items)&&profile.inventory.items.length+2<=rules.maxItems;
    const interactionsLeft=Math.max(0,rules.maxPerDay-quota.dailyUsed);
    return {dayStart,resetAt:dayStart+day,daily,active:!!row&&row.started_at<=time&&time<row.expires_at,
      ready:!row&&full(daily)&&roomForTwo&&interactionsLeft>0,
      startedAt:row?.started_at??null,expiresAt:row?.expires_at??null,requestId:row?.request_id??null,
      interactionsLeft,interactionsResetAt:quota.dayResetsAt,roomForTwo};
  }

  function boost(profile,time,b){
    const {account}=profile,{dayStart,requestId}=b;
    if(typeof b.owner!=='string'||b.confirmed!==true||!Number.isSafeInteger(dayStart)||
       typeof requestId!=='string'||requestId.length!==36||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(requestId))
      fail('FORM','请先确认本日的双倍时段。',400);
    if(b.owner!==account)fail('OWNER','请回到原来的盒号。');
    const old=lookup.get(account,requestId);
    if(old){
      if(old.day_start!==dayStart)fail('CONFLICT','这个编号已经用于其他日期。');
      return {receipt:receipt(old),replayed:true};
    }
    if(isDeploymentDraining())fail('PAUSE','正在更新，请稍后再试。',503);
    const v=read(profile,time);
    if(dayStart!==v.dayStart)fail('DATE','日期已变，请重看今日三球。');
    if(v.requestId)fail('USED','今天已经开启过双倍取材啦。');
    if(!full(v.daily))fail('LOW','先把德智体三个球都集满吧。');
    if(!v.interactionsLeft)fail('LIMIT','本轮互动次数已用完。');
    if(!v.roomForTwo)fail('FULL','请先给材料留出两个空位。');
    insert.run(account,dayStart,requestId,time,Math.min(time+duration,v.resetAt));
    return {receipt:receipt(today.get(account,dayStart)),replayed:false};
  }

  function gain(profile,time,action,quota){
    const kind=groups.get(action);
    if(!kind)return null;
    const v=read(profile,time,quota);
    if(v.active&&!v.roomForTwo)throw new ApiError(409,'STATION_INVENTORY_FULL','双倍取材需要两个空位。');
    return {kind,gained:v.daily[kind]<5?1:0,doubled:v.active};
  }
  return {read,gain,boost};
}
