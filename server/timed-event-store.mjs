import {createHash,randomUUID} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {TIMED_EVENT_RULES as R,TIMED_EVENTS,timedEventCatalog,timedEventDay} from './timed-event-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const E=TIMED_EVENTS[0];
/** Session actor, stored scene, server clock and persistent inventory are the
 * only authorities. This free claim never uses the ordinary five-coin shop price.
 */
export function createTimedEventStore({db,one,run,transaction,now=Date.now,requireProfile,persist}){
  db.exec(`CREATE TABLE IF NOT EXISTS timed_event_claims(
    id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    event_id TEXT NOT NULL CHECK(event_id='local-desert-ice-daily'),
    day TEXT NOT NULL CHECK(length(day)=10 AND date(day) IS NOT NULL AND date(day)=day),
    request_id TEXT NOT NULL CHECK(length(request_id) BETWEEN 8 AND 80),request_hash TEXT NOT NULL CHECK(length(request_hash)=64),
    scene TEXT NOT NULL CHECK(scene='6'),item_id TEXT NOT NULL CHECK(item_id='12113'),quantity INTEGER NOT NULL CHECK(quantity=200),
    claimed_at INTEGER NOT NULL CHECK(claimed_at>=0),
    CHECK(date(claimed_at/1000,'unixepoch','+8 hours')=day),
    CHECK((claimed_at+28800000)%86400000>=54000000 AND (claimed_at+28800000)%86400000<57600000),
    UNIQUE(account,request_id),UNIQUE(account,event_id,day)) STRICT;`);
  const profile=account=>requireProfile(requireAccount(account));
  function clock(){const time=now();try{timedEventDay(time);}catch{fail(409,'TIMED_EVENT_TIME_INVALID','服务器时间无效');}return time;}
  function inventory(p){if(!p.inventory||!Array.isArray(p.inventory.items))fail(409,'TIMED_EVENT_INVENTORY_INVALID','背包状态无效，请重新登录');return p.inventory.items;}
  function receipt(row){return {id:row.id,requestId:row.request_id,eventId:row.event_id,day:row.day,scene:row.scene,item:{id:row.item_id,name:E.item.name,quantity:row.quantity},claimedAt:row.claimed_at};}
  function state(p,time){
    const day=timedEventDay(time),dayStart=Math.floor((time+R.utcOffsetMs)/R.dayMs)*R.dayMs-R.utcOffsetMs,windowStart=dayStart+E.startHour*3600000,windowEnd=dayStart+E.endHour*3600000,
      row=one('SELECT * FROM timed_event_claims WHERE account=? AND event_id=? AND day=?',p.account,E.id,day),items=inventory(p),owned=items.filter(item=>Array.isArray(item)&&String(item[1])===E.item.id).length,
      active=time>=windowStart&&time<windowEnd,inScene=p.scene===E.scene&&!p.visitOwner,hasCapacity=items.length+E.item.quantity<=R.maxItems;
    let blockedReason=null,message='可以领取冰弹';
    if(row){blockedReason='TIMED_EVENT_ALREADY_CLAIMED';message='今天已经领取过冰弹，明天再来吧';}
    else if(!inScene){blockedReason='TIMED_EVENT_SCENE_REQUIRED';message='请前往吐哈拉沙漠领取冰弹';}
    else if(!active){blockedReason='TIMED_EVENT_CLOSED';message='每天15:00至16:00可以领取冰弹';}
    else if(!hasCapacity){blockedReason='TIMED_EVENT_INVENTORY_FULL';message='背包空间不足，请先整理背包';}
    return {profile:p,serverTime:time,timedEvents:{day,timezone:R.timezone,rules:R,events:[{...E,windowStart,windowEnd,active,inScene,claimed:!!row,canClaim:!blockedReason,blockedReason,message,
      owned,remainingMs:time<windowStart?windowStart-time:active?windowEnd-time:0,claim:row?receipt(row):null}]}};
  }
  const getTimedEvents=account=>transaction(()=>state(profile(account),clock()));
  function claimTimedEvent(account,body){
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['eventId','requestId'].includes(k)))fail(400,'UNKNOWN_FIELD','活动请求包含不允许修改的字段');
    if(body.eventId!==E.id)fail(400,'INVALID_TIMED_EVENT','活动不存在');
    if(typeof body.requestId!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(body.requestId))fail(400,'INVALID_TIMED_EVENT_REQUEST','操作编号无效，请重试');
    const hash=createHash('sha256').update(JSON.stringify({eventId:body.eventId})).digest('hex');
    return transaction(()=>{
      const p=profile(account),time=clock(),previous=one('SELECT * FROM timed_event_claims WHERE account=? AND request_id=?',p.account,body.requestId);
      if(previous){if(previous.request_hash!==hash)fail(409,'TIMED_EVENT_REQUEST_CONFLICT','这个操作编号已用于另一项操作');return {...state(p,time),receipt:receipt(previous),replayed:true,message:'已返回原领取结果'};}
      const response=state(p,time),event=response.timedEvents.events[0];if(event.blockedReason)fail(event.blockedReason==='TIMED_EVENT_SCENE_REQUIRED'?403:409,event.blockedReason,event.message);
      const id=randomUUID();run('INSERT INTO timed_event_claims VALUES(?,?,?,?,?,?,?,?,?,?)',id,p.account,E.id,response.timedEvents.day,body.requestId,hash,E.scene,E.item.id,E.item.quantity,time);
      const items=inventory(p);for(let i=0;i<E.item.quantity;i++)items.push([E.item.name,E.item.id]);persist(p);
      const row=one('SELECT * FROM timed_event_claims WHERE id=?',id);
      return {...state(p,time),receipt:receipt(row),replayed:false,message:'获得冰弹200个，已放入背包中。'};
    });
  }
  return {timedEventCatalog,getTimedEvents,claimTimedEvent};
}
