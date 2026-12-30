// First season dates were 12–18 July 2012, not a permanent calendar.
// Play that Thu–Wed programme again each Beijing week. A Thursday is also
// the Unix epoch, so the boundaries need no locale or host timezone.
const day=86400000,offset=8*3600000;
export const SPORTS_WEEK=7*day;
export const events=Object.freeze([
  {id:'craft',name:'疯狂打造',place:'格子屋',days:'周四、周五',from:0,to:2},
  {id:'race',name:'勇往直前',place:'跑跑车库',days:'周六、周日',from:2,to:4},
  {id:'mirror',name:'精灵大作战',place:'镜像世界',days:'周一至周三',from:4,to:7}
].map(Object.freeze));
const happyEvents=Object.freeze([
  {id:'harvest',name:'勤劳农场主',place:'盒子农场',days:'周四、周五',from:0,to:2},
  {id:'endurance',name:'我是耐力王',place:'隐卫道场',days:'周六、周日',from:2,to:4},
  {id:'research',name:'能工巧匠',place:'好友车库',days:'周一至周三',from:4,to:7}
].map(Object.freeze));
const unityEvents=Object.freeze([
  {id:'friendship',name:'友谊PK赛',place:'好友精灵小屋',days:'周四、周五',from:0,to:2},
  {id:'delivery',name:'送货小行家',place:'农产宅急送',days:'周六、周日',from:2,to:4},
  {id:'tower',name:'隐卫的使命',place:'使命之塔',days:'周一至周三',from:4,to:7}
].map(Object.freeze));
const diamondEvents=Object.freeze([
  {id:'training',name:'勤学苦练',place:'跑跑车库',days:'周四、周五',from:0,to:2},
  {id:'treasure',name:'寻宝之旅',place:'精灵小屋',days:'周六、周日',from:2,to:4},
  {id:'bubbles',name:'梦想爆爆',place:'小家院子',days:'周一至周三',from:4,to:7}
].map(Object.freeze));
// 5068 109834 and 109832: 10–11 and 12–13 August 2012. Retain the
// Thu–Wed week used by the other standings. Forum guide 397308 confirms
// the last title. Tue/Wed and one wing per unit are local replay rules.
const wingEvents=Object.freeze([
  {id:'rush',name:'隐卫冲冲冲',place:'道场与使命之塔',days:'周五、周六',from:1,to:3},
  {id:'course',name:'勇闯试炼场',place:'精灵小屋',days:'周日、周一',from:3,to:5},
  {id:'pollen',name:'花粉大采集',place:'农场 · 蝴蝶之家',days:'周二、周三',from:5,to:7}
].map(Object.freeze));
export function sportsClock(time,programme=events){
  const week=Math.floor((time+offset)/SPORTS_WEEK)*SPORTS_WEEK-offset;
  const current=programme.find(row=>time>=week+day*row.from&&time<week+day*row.to);
  const next=current?null:programme.find(row=>time<week+day*row.from);
  return {week,current:current?.id??null,closes:current?week+day*current.to:next?week+day*next.from:week+SPORTS_WEEK};
}
// No sale price exists in the source for pattern furnishings. Use the size of
// the finished piece as a local value tier, never as a price or a sale offer.
export const craftRibbons=piece=>8+2*Math.floor(piece.width*piece.height/9000);
export const raceRibbons=place=>[26,22,18,14,10][place-1];
export const mirrorRibbons=level=>level+5;
export function towerRings(level,target){
  if(![level,target].every(n=>Number.isSafeInteger(n)&&n>0))throw Error('Invalid tower levels');
  return level>target?10:20*(1+target-level);
}

const podium=(a,b)=>b.cups[0]-a.cups[0]||b.cups[1]-a.cups[1]||b.cups[2]-a.cups[2];
function ranked(rows,compare){
  rows.sort(compare);
  let place=1;
  for(const [i,row] of rows.entries()){
    if(i&&compare(row,rows[i-1]))place=i+1;
    row.rank=place;
  }
  return rows;
}

// 7k7k 500648 describes the gold/silver/bronze tiebreak. Our five
// replay schedules share a Beijing week. Only cups are comparable;
// the trophy is shared with the first season. Raw currencies never mix.
export function sportsCupStandings(teams,seasons){
  function combine(key){
    const sets=seasons.map(season=>season[key]);
    const {week,ends,finished}=sets[0];
    const tally=new Map(teams.map(({id})=>[id,{id,cups:[0,0,0]}]));
    let closed=0,total=0;
    for(const set of sets){
      if(set.week!==week||set.ends!==ends||set.finished!==finished)throw Error('Mismatched sports weeks');
      total+=set.matches.length;
      closed+=set.matches.filter(match=>match.state==='closed').length;
      for(const row of set.board){
        const {cups}=tally.get(row.id);
        for(let i=0;i<3;i++)cups[i]+=row.cups[i];
      }
    }
    const board=ranked([...tally.values()],podium);
    for(const row of board)if(!row.cups.some(Boolean))row.rank=null;
    return {week,ends,finished,closed,total,board,winners:finished?board.filter(r=>r.rank===1).map(r=>r.id):[]};
  }
  return {now:combine('now'),last:combine('last')};
}

export function createSeason(db,teams,membership){
  db.exec(`CREATE TABLE IF NOT EXISTS sports_scores(
    account TEXT NOT NULL REFERENCES sports_members(account) ON DELETE CASCADE,
    week INTEGER NOT NULL,kind TEXT NOT NULL CHECK(kind IN('race','craft','mirror')),
    ribbons INTEGER NOT NULL CHECK(ribbons>0),plays INTEGER NOT NULL CHECK(plays>0),
    PRIMARY KEY(account,week,kind)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS sports_scores_by_stage ON sports_scores(week,kind,ribbons DESC);`);
  const save=db.prepare(`INSERT INTO sports_scores(account,week,kind,ribbons,plays) VALUES (?,?,?,?,1)
    ON CONFLICT(account,week,kind) DO UPDATE SET ribbons=ribbons+excluded.ribbons,plays=plays+1
    RETURNING ribbons,plays`);
  const mine=db.prepare(`SELECT kind,ribbons AS points,plays FROM sports_scores WHERE account=? AND week=?`);
  const ahead=db.prepare('SELECT count(*) AS n FROM sports_scores WHERE week=? AND kind=? AND ribbons>?');
  const totals=db.prepare(`SELECT m.team,s.kind,SUM(s.ribbons) AS points FROM sports_scores s
    JOIN sports_members m ON m.account=s.account WHERE s.week=? GROUP BY m.team,s.kind`);
  const happy=createHappySeason(db,teams,membership);
  const unity=createLedger(db,teams,membership,3);
  const diamonds=createLedger(db,teams,membership,4);
  const wings=createWingSeason(db,teams,membership);
  function slot(account,kind,time){
    const {current,week}=sportsClock(time);
    if(kind!==current)return null;
    const m=membership.get(account);
    return m&&m.joined<=time?week:null;
  }
  function award(account,kind,started,ended,week,amount){
    if(!Number.isSafeInteger(week)||ended<started||slot(account,kind,started)!==week||
       slot(account,kind,ended)!==week)return null;
    if(!Number.isSafeInteger(amount)||amount<1)throw Error('Invalid sports result');
    const {ribbons,plays}=save.get(account,week,kind,amount);
    return {itemId:'60011',kind,week,amount,total:ribbons,plays};
  }
  return {slot,award,happy,unity,diamonds,wings,...scoreboard(teams,events,{mine,ahead,totals})};
}

// One row per settled action. A business receipt, never a browser request,
// identifies the source. No writes to the first season or its prize ledger.
function createLedger(db,teams,membership,season){
  // Table names are fixed here. No identifiers or programme come from clients.
  const [table,programme,itemId]={
    2:['sports_hearts',happyEvents,'60012'],
    3:['sports_rings',unityEvents,'60013'],
    4:['sports_diamonds',diamondEvents,'60014'],
    5:['sports_wings',wingEvents,'60015']
  }[season];
  db.exec(`CREATE TABLE IF NOT EXISTS ${table}(
    account TEXT NOT NULL REFERENCES sports_members(account) ON DELETE CASCADE,
    week INTEGER NOT NULL, kind TEXT NOT NULL, source TEXT NOT NULL,
    points INTEGER NOT NULL CHECK(points>0), created_at INTEGER NOT NULL,
    PRIMARY KEY(kind,source)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS ${table}_week ON ${table}(week,kind,account,points);
  CREATE INDEX IF NOT EXISTS ${table}_member ON ${table}(account,week,kind,points);`);
  const insert=db.prepare(`INSERT INTO ${table}(account,week,kind,source,points,created_at) VALUES(?,?,?,?,?,?)`);
  const mine=db.prepare(`SELECT kind,SUM(points) AS points,count(*) AS plays FROM ${table}
    WHERE account=? AND week=? GROUP BY kind`);
  const ahead=db.prepare(`SELECT count(*) AS n FROM (SELECT account FROM ${table}
    WHERE week=? AND kind=? GROUP BY account HAVING SUM(points)>?)`);
  const totals=db.prepare(`SELECT m.team,s.kind,SUM(s.points) AS points FROM ${table} s
    JOIN sports_members m ON m.account=s.account WHERE s.week=? GROUP BY m.team,s.kind`);
  const scores=scoreboard(teams,programme,{mine,ahead,totals});
  function period(kind,time){
    const {current,week}=sportsClock(time,programme);
    return current!==null&&kind===current?week:null;
  }
  function slot(account,kind,time){
    return membership.get(account)?.joined<=time?period(kind,time):null;
  }
  function award(account,kind,source,time,amount){
    const week=slot(account,kind,time);
    if(week===null)return null;
    if(!Number.isSafeInteger(amount)||amount<1||!source)throw Error('Invalid sports result');
    insert.run(account,week,kind,source,amount,time);
    const {points:total,plays}=mine.all(account,week).find(row=>row.kind===kind);
    return {itemId,kind,week,source,amount,total,plays};
  }
  const standings=(account,time)=>({season,itemId,...scores.standings(account,time)});
  return {slot,period,award,standings};
}

// 119 XP => 11.9 wings. Record integer tenths throughout SQL aggregation
// and ranking. Convert to displayed wings only at the API boundary.
function createWingSeason(db,teams,membership){
  const ledger=createLedger(db,teams,membership,5);
  function award(account,kind,source,started,ended,week,tenths){
    if(!Number.isSafeInteger(week)||!Number.isSafeInteger(started)||!Number.isSafeInteger(ended)||
       ended<started||ledger.slot(account,kind,started)!==week||ledger.slot(account,kind,ended)!==week||
       !tenths)return null;
    const score=ledger.award(account,kind,source,ended,tenths);
    return {...score,amount:score.amount/10,total:score.total/10};
  }
  function rush(account,source,started,ended,week,xp){
    return award(account,'rush',source,started,ended,week,xp);
  }
  function standings(account,time){
    const rows=ledger.standings(account,time);
    for(const set of [rows.now,rows.last]){
      for(const m of set.matches){
        m.me.points/=10;
        for(const squad of m.rows)squad.points/=10;
      }
      for(const squad of set.board)squad.points/=10;
    }
    return rows;
  }
  function course(account,fight){
    const {wingWeek,stage}=fight.course;
    if(!Number.isSafeInteger(wingWeek)||fight.status!=='won'||stage!==fight.reward?.stage)return null;
    return award(account,'course','course:'+fight.fightId,fight.startedAt,fight.endedAt,wingWeek,stage*200);
  }
  function pollenSlot(account,sent,eligible){
    // Legacy rows lack an ordering marker. A timestamp tie alone cannot
    // prove the player was already signed up at departure.
    if(eligible===null)return membership.get(account)?.joined<sent?ledger.period('pollen',sent):null;
    return eligible===1?ledger.slot(account,'pollen',sent):null;
  }
  function pollen(account,id,sent,time,gains){
    const week=ledger.slot(account,'pollen',sent);
    const units=Object.values(gains).reduce((sum,n)=>sum+n,0);
    return award(account,'pollen','pollen:'+id,sent,time,week,units*10);
  }
  const collection=db.prepare("SELECT coalesce(sum(points),0) AS points,count(*) AS plays FROM sports_wings WHERE account=? AND week=? AND kind='pollen'");
  function farm(account,time){
    const week=ledger.slot(account,'pollen',time);
    if(week===null)return {};
    const {points,plays}=collection.get(account,week);
    return {wings:{week,total:points/10,plays}};
  }
  // Day boundaries come from the same local replay schedule as settlement.
  // Arrival exactly at the end is too late, even if the player collects immediately.
  function pollenWindow(account,time,duration){
    const {week}=sportsClock(time,wingEvents);
    const event=wingEvents.find(row=>row.id==='pollen');
    const opensAt=week+event.from*day,closesAt=week+event.to*day;
    return {week,opensAt,closesAt,sendBefore:closesAt-duration,joined:membership.get(account)?.joined<=time};
  }
  return {slot:ledger.slot,standings,rush,course,pollenSlot,pollen,pollenWindow,farm};
}

function createHappySeason(db,teams,membership){
  const ledger=createLedger(db,teams,membership,2),{slot,award}=ledger;
  db.exec(`CREATE TABLE IF NOT EXISTS sports_endurance(
    account TEXT NOT NULL REFERENCES sports_members(account) ON DELETE CASCADE,
    week INTEGER NOT NULL, streak INTEGER NOT NULL CHECK(streak>=0), PRIMARY KEY(account,week)
  ) STRICT;`);
  const readStreak=db.prepare('SELECT streak FROM sports_endurance WHERE account=? AND week=?');
  const saveStreak=db.prepare(`INSERT INTO sports_endurance(account,week,streak) VALUES(?,?,?)
    ON CONFLICT(account,week) DO UPDATE SET streak=excluded.streak`);
  const streakFor=(account,week)=>readStreak.get(account,week)?.streak??0;
  // Called only for a new two-sided Kunta completion, inside its transaction.
  // Lock both membership and levels when the invitation is accepted.
  function endurance(account,{duelId,outcome,acceptedAt,completedAt,settledAt,level,rival}){
    const kind='endurance',week=slot(account,kind,acceptedAt);
    if(week===null||acceptedAt>completedAt||completedAt>settledAt||
       slot(account,kind,completedAt)!==week||slot(account,kind,settledAt)!==week)return null;
    if(outcome!=='won'){
      saveStreak.run(account,week,0);
      return null;
    }
    if(![level,rival].every(n=>Number.isSafeInteger(n)&&n>0))throw Error('Invalid duel levels');
    const gap=level-rival;
    // Local rule: a win over a lower level preserves the existing streak,
    // but uses the base 10 points, without a streak multiplier.
    const streak=streakFor(account,week)+(gap>0?0:1);
    const amount=gap>0?Math.max(1,10-gap):10*streak;
    saveStreak.run(account,week,streak);
    return {...award(account,kind,duelId,completedAt,amount),streak};
  }
  function standings(account,time){
    const result=ledger.standings(account,time);
    for(const week of [result.now,result.last]){
      week.matches.find(m=>m.id==='endurance').me.streak=streakFor(account,week.week);
    }
    return result;
  }
  return {slot,award,standings,endurance};
}

function scoreboard(teams,programme,{mine,ahead,totals}){
  function table(account,week,time){
    const sums=totals.all(week),personal=mine.all(account,week);
    const teamsById=new Map(teams.map(({id})=>[id,{id,cups:[0,0,0],points:0}]));
    const matches=programme.map(({id,name,days,place,from,to})=>{
      const start=week+from*day,end=week+to*day;
      const state=time>=end?'closed':time>=start?'live':'waiting';
      const rows=teams.map(({id:team})=>({id:team,points:sums.find(s=>s.team===team&&s.kind===id)?.points??0}));
      ranked(rows,(a,b)=>b.points-a.points);
      for(const row of rows){
        const info=teamsById.get(row.id);info.points+=row.points;
        if(!row.points)row.rank=null;
        if(state==='closed'&&row.rank&&row.rank<=3)info.cups[row.rank-1]++;
      }
      const p=personal.find(r=>r.kind===id);
      const me={points:p?.points??0,plays:p?.plays??0,rank:p?1+ahead.get(week,id,p.points).n:null};
      return {id,name,days,place,start,end,state,rows,me};
    });
    const board=ranked([...teamsById.values()],podium);
    for(const row of board)if(!row.cups.some(Boolean))row.rank=null;
    const finished=time>=week+SPORTS_WEEK;
    return {week,ends:week+SPORTS_WEEK,finished,matches,board,
      winners:finished?board.filter(r=>r.rank===1).map(r=>r.id):[]};
  }
  function standings(account,time){
    const {week,current,closes}=sportsClock(time,programme);
    return {time,current,closes,now:table(account,week,time),last:table(account,week-SPORTS_WEEK,time)};
  }
  return {standings,table};
}
