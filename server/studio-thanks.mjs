// 2012-10-25 至 11-07 收稿，官方盒报 11-14 00:01 公布，22 日发帽。
// 截稿次日到公示前投票、一人一稿一票、28 日重温和换稿方式是本机约定。
import {addMagicStack,magicCount,magicItem} from './magic-catalog.mjs';
import {ApiError} from './auth.mjs';
import {randomBytes} from 'node:crypto';
import {checkHatName} from './studio-sketches.mjs';
import {cutHat,keepsake} from './studio-hat-picture.mjs';

const day=86400000,zone=28800000,open=y=>Date.UTC(y,9,25)-zone;
export function thanksRound(t){
  const y=new Date(t+zone).getUTCFullYear(),year=t<open(y)?y-1:y;
  const turn=Math.min(12,Math.floor((t-open(year))/(28*day))),start=open(year)+turn*28*day;
  return {start,end:start+14*day,resultsAt:start+20*day+60000,hatAt:start+28*day,
    next:turn===12?open(year+1):start+28*day,annual:turn===0};
}

// 2012 年 11 月 14 日盒报公布 1、2、3、9 名。后两档没有可核的物品表。
export function thanksPlace(place){
  if(!Number.isInteger(place)||place<1||place>15)return null;
  if(place===1)return {grade:'特等奖',coins:5000,quantity:5};
  if(place<=3)return {grade:'一等奖',coins:4000,quantity:10};
  return {grade:place<=6?'二等奖':'三等奖',coins:0,quantity:0};
}
// The archive does not specify a tie-break. To avoid repeated draws, take
// the earlier last vote, then the submission order. A blank ballot wins nothing.
export function closeThanks(db,period,time){
  const r=thanksRound(period);
  if(r.start!==period||time<r.resultsAt)return false;
  const created=db.prepare('INSERT INTO studio_thanks_publications(period,published) VALUES(?,?) ON CONFLICT DO NOTHING').run(period,time);
  if(!created.changes)return true;
  const rows=db.prepare(`SELECT w.id,w.account,count(*) AS ballots
    FROM studio_thanks h JOIN studio_works w ON h.work_id=w.id
    JOIN studio_thanks_votes v ON v.work_id=h.work_id AND v.period=h.period
    WHERE h.period=? AND w.channel='paint' AND w.state='approved'
    AND w.submitted_at>=? AND w.submitted_at<? AND v.voted_at>=? AND v.voted_at<? AND v.voter<>w.account
    GROUP BY w.id ORDER BY ballots DESC,MAX(v.voted_at),w.submitted_at,w.rowid LIMIT 15`)
    .all(period,r.start,r.end,r.end,r.resultsAt);
  const add=db.prepare('INSERT INTO studio_thanks_places(work_id,author,period,place,ballots) VALUES(?,?,?,?,?)');
  rows.forEach((row,i)=>add.run(row.id,row.account,period,i+1,row.ballots));
  return true;
}

const fail=(key,message,status=409)=>{throw new ApiError(status,'STUDIO_THANKS_'+key,message);};
// WebKit can keep using an already-decoded image even with no-store. A
// keepsake therefore gets a new display key. Its original receipt never changes.
const newPrint=()=>'thx_'+randomBytes(12).toString('hex');
export function retireThanksPrint(db,id,p){
  const award=db.prepare(`SELECT h.hat_id FROM studio_thanks_hats h
    JOIN studio_thanks_places a ON a.work_id=h.work_id AND a.author=?
    WHERE h.work_id=? AND h.picture IS NOT NULL`).get(p.account,id);
  if(!award)return false;
  const cap=p.inventory.caps.find(row=>row[0]===award.hat_id&&row[4]==='thanks-v1');
  if(!cap)return false;
  cap[0]=newPrint();
  if(p.outfit?.hat===award.hat_id)p.outfit={...p.outfit,hat:'default'};
  db.prepare('UPDATE studio_thanks_hats SET picture=NULL,hat_id=? WHERE work_id=?').run(cap[0],id);
  return true;
}

export function createThanksContest({db,one,run,isDeploymentDraining,persist}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS studio_thanks(
      work_id TEXT PRIMARY KEY REFERENCES studio_works(id) ON DELETE CASCADE,
      period INTEGER NOT NULL,hat_name TEXT NOT NULL CHECK(length(hat_name) BETWEEN 1 AND 12),
      UNIQUE(work_id,period)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS studio_thanks_period ON studio_thanks(period);
    CREATE TABLE IF NOT EXISTS studio_thanks_votes(
      period INTEGER NOT NULL,voter TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      work_id TEXT NOT NULL,voted_at INTEGER NOT NULL,
      PRIMARY KEY(period,voter),FOREIGN KEY(work_id,period) REFERENCES studio_thanks(work_id,period) ON DELETE CASCADE
    ) STRICT;
    CREATE INDEX IF NOT EXISTS studio_thanks_count ON studio_thanks_votes(work_id);
    CREATE TABLE IF NOT EXISTS studio_thanks_publications(
      period INTEGER PRIMARY KEY, published INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS studio_thanks_places(
      work_id TEXT PRIMARY KEY REFERENCES studio_works(id) ON DELETE CASCADE,
      author TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      period INTEGER NOT NULL REFERENCES studio_thanks_publications(period) ON DELETE CASCADE,
      place INTEGER NOT NULL CHECK(place BETWEEN 1 AND 15),ballots INTEGER NOT NULL CHECK(ballots>0),
      receipt TEXT CHECK(receipt IS NULL OR json_valid(receipt)),
      UNIQUE(author,period),UNIQUE(period,place)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS studio_thanks_hats(
      work_id TEXT PRIMARY KEY REFERENCES studio_thanks_places(work_id) ON DELETE CASCADE,
      hat_id TEXT NOT NULL UNIQUE,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
      picture BLOB CHECK(picture IS NULL OR length(picture)<=200000)
    ) STRICT;
    CREATE TRIGGER IF NOT EXISTS studio_thanks_remove_picture AFTER UPDATE OF state ON studio_works
      WHEN NEW.state IN ('withdrawn','rejected') BEGIN
        UPDATE studio_thanks_hats SET picture=NULL WHERE work_id=NEW.id;
      END;
    CREATE TRIGGER IF NOT EXISTS studio_thanks_unlist AFTER UPDATE OF state ON studio_works
      WHEN NEW.state IN ('withdrawn','rejected') BEGIN
        DELETE FROM studio_thanks_votes WHERE work_id=NEW.id;
      END;
  `);
  function writable(){
    if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
  }
  const announced=period=>one('SELECT 1 FROM studio_thanks_publications WHERE period=?',period);
  function finish(period,time){
    if(time<thanksRound(period).resultsAt)return false;
    if(announced(period))return true;
    return !isDeploymentDraining?.()&&closeThanks(db,period,time);
  }
  function honors(time){
    // No live ballot or draft can appear in the winners' gallery, even during a restart.
    const through=time-20*day-60000;
    if(!isDeploymentDraining?.()){
      const ready=db.prepare(`SELECT DISTINCT h.period FROM studio_thanks h WHERE h.period<=?
        AND NOT EXISTS(SELECT 1 FROM studio_thanks_publications p WHERE p.period=h.period)`).all(through);
      for(const {period} of ready)closeThanks(db,period,time);
    }
    return through;
  }
  function beforeWithdrawal(id,time){
    const entry=one('SELECT period FROM studio_thanks WHERE work_id=?',id);
    if(!entry)return;
    writable();finish(entry.period,time);
  }
  const placing=(id,author,period)=>one('SELECT place,ballots,receipt FROM studio_thanks_places WHERE work_id=? AND author=? AND period=?',id,author,period);
  function result(row,account,time){
    if(row.state!=='approved'||!finish(row.thanks_period,time))return {};
    const win=placing(row.id,row.account,row.thanks_period);
    if(!win)return {announced:true,place:null};
    const claimable=win.place<=3&&account===row.account;
    return {announced:true,place:win.place,votes:win.ballots,...thanksPlace(win.place),
      ...(claimable?{claimed:win.receipt!==null}:{}),
      ...(claimable&&win.place===1?{hatId:one('SELECT hat_id FROM studio_thanks_hats WHERE work_id=?',row.id)?.hat_id??null}:{})};
  }
  const scepter=magicItem('scepter');
  function claim(row,p,body,time){
    const {period,id}=body;
    if(!row||row.thanks_period!==period||row.state!=='approved'||row.channel!=='paint'||row.account!==p.account)
      fail('ENTRY','请从我的作品打开已展出的感恩盒帽。');
    if(time<thanksRound(period).resultsAt)fail('EARLY','本期投票尚未结束。');
    if(!finish(period,time))fail('PAUSE','正在更新，请稍后再试。',503);
    const prize=placing(id,p.account,period),award=thanksPlace(prize?.place);
    if(!award?.quantity)fail('PRIZE','这件作品没有可领取的盒币或魔法权杖。');
    if(prize.receipt!==null)return {receipt:JSON.parse(prize.receipt),replayed:true};
    writable();
    const coinsBefore=p.coins,items=p.inventory.items;
    if(!Number.isSafeInteger(coinsBefore)||coinsBefore<0||coinsBefore>1_000_000_000-award.coins)
      fail('LIMIT','盒币余额将超出上限，请先留出空间。');
    addMagicStack(items,scepter,award.quantity,()=>fail('FULL','请给魔法权杖留出背包空间。'));
    p.coins+=award.coins;
    const receipt={id,period,place:prize.place,votes:prize.ballots,...award,prop:scepter.id,
      claimedAt:time,station:p.server,coinsBefore,coinsAfter:p.coins,owned:magicCount(items,scepter.id)};
    if(run('UPDATE studio_thanks_places SET receipt=? WHERE work_id=? AND author=? AND period=? AND receipt IS NULL',
        JSON.stringify(receipt),id,p.account,period).changes!==1)fail('STATE','本期结果已更新，请重新打开。');
    persist(p);
    return {receipt,replayed:false};
  }
  function claimHat(row,p,body,time){
    const {period,id}=body;
    if(!row||row.thanks_period!==period||row.state!=='approved'||row.channel!=='paint'||row.account!==p.account)
      fail('ENTRY','请从我的作品打开已展出的感恩盒帽。');
    if(time<thanksRound(period).hatAt)fail('WAIT','自创盒帽还没到发放日期。');
    if(!finish(period,time))fail('PAUSE','正在更新，请稍后再试。',503);
    const prize=placing(id,p.account,period);
    if(prize?.place!==1)fail('HAT','只有特等奖作品可以制成自创盒帽。');
    const paid=one('SELECT receipt FROM studio_thanks_hats WHERE work_id=?',id);
    if(paid)return {receipt:JSON.parse(paid.receipt),replayed:true};
    writable();
    if(p.inventory.caps.length>=10000)fail('FULL','请先给自创盒帽留出一个空位。');
    const hatId=newPrint();
    const receipt={id,period,place:1,hatId,station:p.server,claimedAt:time};
    const print=cutHat(JSON.parse(row.content));
    run('INSERT INTO studio_thanks_hats(work_id,hat_id,receipt,picture) VALUES(?,?,?,?)',
      id,hatId,JSON.stringify(receipt),print);
    p.inventory.caps.push([hatId,checkHatName(row.thanks_name),0,'Infinity','thanks-v1']);
    persist(p);
    return {receipt,replayed:false};
  }

  // Resolve a cap without returning an author, artwork key, original strokes or a receipt.
  function picture(account,hat){
    const row=one(`SELECT h.picture FROM studio_thanks_hats h
      JOIN studio_thanks_places a ON a.work_id=h.work_id AND a.place=1
      JOIN studio_works w ON w.id=a.work_id AND w.account=a.author
      WHERE h.hat_id=? AND w.channel='paint' AND w.state='approved' AND NOT EXISTS(
        SELECT 1 FROM social_blocks b WHERE (b.actor=? AND b.target=w.account)
        OR (b.actor=w.account AND b.target=?))`,hat,account,account);
    return row?.picture??keepsake;
  }
  function enter(id,account,period,hatName,time){
    const r=thanksRound(time);
    if(period!==r.start||time>=r.end||announced(period))fail('CLOSED','本期已截稿，画纸仍在。请先查看感恩盒帽赛的日期。');
    writable();
    if(one("SELECT 1 FROM studio_thanks h JOIN studio_works w ON w.id=h.work_id "+
        "WHERE w.account=? AND h.period=? AND w.state IN ('pending','approved')",account,period))
      fail('ENTERED','本期已参加。截稿前可从我的作品撤回原稿，再提交新画。');
    run('INSERT INTO studio_thanks(work_id,period,hat_name) VALUES(?,?,?)',id,period,hatName);
  }
  const choice=(period,account)=>one('SELECT work_id,voted_at FROM studio_thanks_votes WHERE period=? AND voter=?',period,account);
  function details(row,account,time){
    if(row.thanks_period===null)return {};
    const r=thanksRound(row.thanks_period),live=row.state==='approved';
    const votes=live?one('SELECT count(*) n FROM studio_thanks_votes WHERE work_id=?',row.id).n:0;
    const selected=choice(r.start,account)?.work_id;
    const ballot=!selected?'open':selected===row.id?'here':'used';
    return {topic:'thanks',hatName:row.thanks_name,thanks:{...r,serverTime:time,votes,ballot,...result(row,account,time)}};
  }
  function vote(row,account,period,time){
    if(!row||row.thanks_period!==period)fail('ENTRY','请重新打开本期已经展出的感恩盒帽。');
    if(row.account===account)fail('OWN','请把票留给其他小画家。');
    const r=thanksRound(period),previous=choice(period,account);
    if(previous?.work_id===row.id)
      return {replayed:true,receipt:{id:row.id,period,votedAt:previous.voted_at}};
    if(time<r.end||time>=r.resultsAt||announced(period))fail('TIME','请在截稿后、公布前投票。');
    if(previous)fail('USED','本期已经投过票了。');
    writable();
    run('INSERT INTO studio_thanks_votes(period,voter,work_id,voted_at) VALUES(?,?,?,?)',period,account,row.id,time);
    return {replayed:false,receipt:{id:row.id,period,votedAt:time}};
  }
  return {enter,details,vote,honors,beforeWithdrawal,claim,claimHat,picture};
}
