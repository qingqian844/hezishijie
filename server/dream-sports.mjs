// August 2012: each player's own and friends' pops share a daily counter.
// Use additional shared event bubbles after ordinary growth stops. They do
// not change a garden's height, ordinary sequence or UTC growth allowance.
import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {DREAM_RULES as R} from './dream-catalog.mjs';

const day=86400000,zone=8*3600000;
const start=time=>Math.floor((time+zone)/day)*day-zone;
const value=n=>n<=30?1:n<=60?2:n<=100?3:5;
const fail=(code,message)=>{throw new ApiError(409,'DREAM_'+code,message);};
export function createDreamSports({db,diamonds,getLiveActor}){
  if(!diamonds)return null;
  db.exec(`CREATE TABLE IF NOT EXISTS dream_event_bubbles(
      owner TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
      week INTEGER NOT NULL,next_at INTEGER NOT NULL,bubble_id TEXT,expires_at INTEGER
    ) STRICT;
    CREATE TABLE IF NOT EXISTS dream_event_results(
      receipt TEXT PRIMARY KEY REFERENCES dream_receipts(id) ON DELETE CASCADE,
      actor TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      day INTEGER NOT NULL,ordinal INTEGER NOT NULL CHECK(ordinal>0),
      bubble_id TEXT NOT NULL UNIQUE,detail TEXT NOT NULL CHECK(json_valid(detail)),
      UNIQUE(actor,day,ordinal)
    ) STRICT;`);
  const latest=db.prepare('SELECT detail FROM dream_event_results WHERE actor=? AND day=? ORDER BY ordinal DESC LIMIT 1');
  const prior=db.prepare(`SELECT e.detail FROM dream_event_results e JOIN dream_receipts r ON r.id=e.receipt
    WHERE e.actor=? AND r.owner=? AND e.bubble_id=?`);
  const save=db.prepare('INSERT INTO dream_event_results VALUES(?,?,?,?,?,?)');
  const garden=db.prepare('SELECT * FROM dream_event_bubbles WHERE owner=? AND week=?');
  const plant=db.prepare(`INSERT INTO dream_event_bubbles VALUES(?,?,?,?,?) ON CONFLICT(owner) DO UPDATE SET
    week=excluded.week,next_at=excluded.next_at,bubble_id=excluded.bubble_id,expires_at=excluded.expires_at`);
  const remove=db.prepare('DELETE FROM dream_event_bubbles WHERE owner=?');
  function here(p,owner,ctx){
    const live=ctx?.sessionId&&getLiveActor?.(p.account,{sessionId:ctx.sessionId});
    return live&&['home','homeEarly'].includes(p.scene)&&live.server===p.server&&live.scene===p.scene&&
      live.owner===owner&&(p.visitOwner||p.account)===owner&&live.teamId==null&&p.visitTeamId==null;
  }
  function event(p,owner,ctx,time,required=false){
    const week=diamonds.slot(p.account,'bubbles',time);
    if(week==null)return null;
    if(!here(p,owner,ctx)){
      if(required)fail('EVENT_ROOM','请先到这座小家院子，等房间连好再扎泡泡。');
      return null;
    }
    const today=start(time),row=latest.get(p.account,today),last=row&&JSON.parse(row.detail);
    const count=last?.ordinal??0;
    return {week,day:today,resetAt:today+day,count,next:value(count+1),wings:count<100,...(last&&{last})};
  }
  function show(dream,p,ctx,time){
    const owner=dream.owner.account,info=event(p,owner,ctx,time);
    if(!info)return;
    dream.viewer.bubbles=info;
    if(!dream.planted||dream.popsRemaining>0)return;
    // One extra bubble per vine, shared between all eligible visitors.
    // Its clock cannot take the place of a regular bubble at the UTC reset.
    const row=garden.get(owner,info.week);
    if(!row)plant.run(owner,info.week,time+R.bubbleIntervalMs,null,null);
    const expiresAt=row?.expires_at;
    let id=row?.bubble_id;
    if(row&&(!id||time>=expiresAt)&&time>=row.next_at){
      id=randomUUID();plant.run(owner,info.week,time+R.bubbleIntervalMs,id,time+R.bubbleLifetimeMs);
    }
    info.extra=true;
    if(id){
      const expiry=id===row.bubble_id?expiresAt:time+R.bubbleLifetimeMs;
      dream.bubble={id,createdAt:expiry-R.bubbleLifetimeMs,expiresAt:expiry};
      dream.viewer.canPop=true;dream.nextBubbleAt=null;
    }else dream.nextBubbleAt=row?.next_at??time+R.bubbleIntervalMs;
  }
  function replay(p,owner,ctx,bubbleId){
    const row=prior.get(p.account,owner,bubbleId);
    if(!row)return null;
    if(!here(p,owner,ctx))fail('EVENT_ROOM','请回到这座小家院子查看原收据。');
    const sports=JSON.parse(row.detail);
    return {sports,receiptId:sports.source,replayed:true,dreamValueEarned:sports.earned,message:'已返回原来的扎泡泡结果。'};
  }
  function consume(owner,info,time,id){
    const row=garden.get(owner,info.week);
    if(!row?.bubble_id||row.bubble_id!==id||time>=row.expires_at)
      fail('BUBBLE_GONE','这个泡泡已经消失，稍后再来看看吧');
    plant.run(owner,info.week,time+R.bubbleIntervalMs,null,null);
  }
  function award(account,info,time,receipt,bubbleId,earned,extra){
    const result=diamonds.award(account,'bubbles',receipt,time,info.next);
    if(!result||result.week!==info.week)fail('EVENT_CHANGED','赛程有变化，请重新读取梦想之藤。');
    const sports={...result,bubbleId,ordinal:info.count+1,day:info.day,earned,extra};
    save.run(receipt,account,info.day,sports.ordinal,bubbleId,JSON.stringify(sports));
    return sports;
  }
  return {event,show,replay,consume,award,clear:owner=>remove.run(owner)};
}
