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
export function sportsClock(time){
  const week=Math.floor((time+offset)/SPORTS_WEEK)*SPORTS_WEEK-offset;
  const current=events.find(row=>time<week+day*row.to);
  return {week,current:current.id,closes:week+day*current.to};
}
// No sale price exists in the source for pattern furnishings. Use the size of
// the finished piece as a local value tier, never as a price or a sale offer.
export const craftRibbons=piece=>8+2*Math.floor(piece.width*piece.height/9000);
export const raceRibbons=place=>[26,22,18,14,10][place-1];
export const mirrorRibbons=level=>level+5;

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
  const mine=db.prepare(`SELECT kind,ribbons,plays FROM sports_scores WHERE account=? AND week=?`);
  const ahead=db.prepare('SELECT count(*) AS n FROM sports_scores WHERE week=? AND kind=? AND ribbons>?');
  const totals=db.prepare(`SELECT m.team,s.kind,SUM(s.ribbons) AS points FROM sports_scores s
    JOIN sports_members m ON m.account=s.account WHERE s.week=? GROUP BY m.team,s.kind`);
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
  function table(account,week,time){
    const sums=totals.all(week),personal=mine.all(account,week);
    const teamsById=new Map(teams.map(({id})=>[id,{id,cups:[0,0,0],points:0}]));
    const matches=events.map(({id,name,days,place,from,to})=>{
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
      const me={points:p?.ribbons??0,plays:p?.plays??0,rank:p?1+ahead.get(week,id,p.ribbons).n:null};
      return {id,name,days,place,start,end,state,rows,me};
    });
    const board=ranked([...teamsById.values()],podium);
    for(const row of board)if(!row.cups.some(Boolean))row.rank=null;
    const finished=time>=week+SPORTS_WEEK;
    return {week,ends:week+SPORTS_WEEK,finished,matches,board,
      winners:finished?board.filter(r=>r.rank===1).map(r=>r.id):[]};
  }
  function standings(account,time){
    const {week,current,closes}=sportsClock(time);
    return {time,current,closes,now:table(account,week,time),last:table(account,week-SPORTS_WEEK,time)};
  }
  return {slot,award,standings,table};
}
