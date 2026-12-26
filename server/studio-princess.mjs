import {ApiError} from './auth.mjs';
import {magicItem,magicCount,addMagicStack} from './magic-catalog.mjs';
import {princessRound,princessMark} from './princess-round.mjs';

const fail=(code,text,status=409)=>{throw new ApiError(status,'STUDIO_PRINCESS_'+code,text);};
const wand=magicItem('princessWand');
export function createPrincessContest({db,run,persist,isDeploymentDraining}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS studio_princess(
      work_id TEXT PRIMARY KEY REFERENCES studio_works(id) ON DELETE CASCADE,
      period INTEGER NOT NULL,marker TEXT NOT NULL CHECK(marker='【参赛】')
    ) STRICT;
    CREATE TABLE IF NOT EXISTS studio_princess_awards(
      work_id TEXT PRIMARY KEY REFERENCES studio_works(id) ON DELETE CASCADE,
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      period INTEGER NOT NULL,selected_at INTEGER NOT NULL,
      receipt TEXT CHECK(receipt IS NULL OR json_valid(receipt)),UNIQUE(account,period)
    ) STRICT;
    CREATE TRIGGER IF NOT EXISTS studio_princess_cancel AFTER UPDATE OF state ON studio_works
      WHEN NEW.state IN ('withdrawn','rejected') BEGIN
        DELETE FROM studio_princess_awards WHERE work_id=NEW.id AND receipt IS NULL;
      END;
  `);
  const writes=()=>{if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);};
  function enter(id,body,time){
    const round=princessRound(time);
    if(body.period!==round.start||time>=round.end)fail('CLOSED','本期已截稿，画纸仍在。请先查看十月涂鸦赛的日期。');
    writes();
    run('INSERT INTO studio_princess VALUES(?,?,?)',id,round.start,princessMark);
  }
  function details(row,mine,time){
    if(row.entry_period===null)return {};
    const round=princessRound(row.entry_period),out=time>=round.awardsAt;
    const won=out&&row.state==='approved'&&row.selected_at!==null&&row.selected_at<=time;
    return {topic:'princess',contest:{...round,announced:out,won,
      ...(mine&&won?{claimed:row.princess_receipt!==null}:{})}};
  }
  function claim(row,p,b,time){
    if(!row||row.entry_period===null||row.entry_period!==b.period||row.account!==p.account||
       row.channel!=='paint'||row.state!=='approved')fail('ENTRY','请打开自己已展示的参赛画稿。');
    const r=princessRound(row.entry_period);
    if(time<r.awardsAt)fail('EARLY','还没有到本期的颁奖时间。');
    if(row.selected_at===null||row.selected_at>time)fail('AWARD','这幅画暂无奖品。');
    if(p.server!==r.station)fail('STATION','请从 33 号站台进入盒子书屋画室领取。');
    if(row.princess_receipt!==null)return {receipt:JSON.parse(row.princess_receipt),replayed:true};
    writes();
    const coinsBefore=p.coins,items=p.inventory.items;
    if(!Number.isSafeInteger(coinsBefore)||coinsBefore<0||coinsBefore>1_000_000_000-r.coins)
      fail('LIMIT','盒币余额将超出上限，请留出空间。');
    addMagicStack(items,wand,r.quantity,()=>fail('FULL','请给公主魔法棒留出道具空间。'));
    p.coins+=r.coins;
    const receipt={id:row.id,period:r.start,claimedAt:time,station:r.station,coins:r.coins,coinsBefore,coinsAfter:p.coins,
      prop:wand.id,quantity:r.quantity,owned:magicCount(items,wand.id)};
    const saved=run('UPDATE studio_princess_awards SET receipt=? WHERE work_id=? AND account=? AND period=? AND receipt IS NULL',
      JSON.stringify(receipt),row.id,p.account,r.start);
    if(saved.changes!==1)fail('STATE','本期结果已变化，请重新打开。');
    persist(p);
    return {receipt,replayed:false};
  }
  return {enter,claim,details};
}
