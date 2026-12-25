import {createAugustLogin} from './august-login.mjs';
import {randomUUID} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {ONLINE_GIFT_RULES as R,ONLINE_GIFT_TIERS,DAILY_SIGN_IN,onlineGiftCatalog,onlineGiftDay} from './online-gift-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
/** Internal presence observations must come from the authenticated current WS,
 * never from a HTTP payload or client clock. One account has one verified lease.
 * Persisted totals survive a restart; a fresh boot epoch discards an old lease.
 */
export function createOnlineGiftStore({db,one,run,transaction,now=Date.now,requireProfile,persist,grantSignInSeeds,getLiveActor,grantGrowth,grantNutrition,isDeploymentDraining,sceneGiftProgress}){
  const bootEpoch=randomUUID();let closed=false;
  db.exec(`CREATE TABLE IF NOT EXISTS online_gift_days(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    day TEXT NOT NULL CHECK(length(day)=10 AND date(day) IS NOT NULL AND date(day)=day),
    online_ms INTEGER NOT NULL CHECK(online_ms BETWEEN 0 AND 86400000),
    first_connected_at INTEGER NOT NULL CHECK(first_connected_at>=0),
    last_observed_at INTEGER NOT NULL CHECK(last_observed_at>=first_connected_at),
    revision INTEGER NOT NULL CHECK(revision BETWEEN 0 AND 9007199254740991),PRIMARY KEY(account,day)) STRICT;
    CREATE TABLE IF NOT EXISTS online_gift_leases(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    last_observed_at INTEGER NOT NULL CHECK(last_observed_at>=0),
    online INTEGER NOT NULL CHECK(online IN (0,1)),boot_epoch TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS online_gift_claims(
    id TEXT PRIMARY KEY,account TEXT NOT NULL,day TEXT NOT NULL,tier_id TEXT NOT NULL,request_id TEXT NOT NULL,
    receipt TEXT NOT NULL CHECK(json_valid(receipt)),UNIQUE(account,day,tier_id),UNIQUE(account,request_id),
    FOREIGN KEY(account,day) REFERENCES online_gift_days(account,day) ON DELETE CASCADE) STRICT;`);
  const {board,augustLoginAction}=createAugustLogin({db,transaction,now,requireProfile,getLiveActor,persist,grantGrowth,grantNutrition,isDeploymentDraining,view});
  function clock(){const time=now();try{onlineGiftDay(time);}catch{fail(409,'ONLINE_GIFT_TIME_INVALID','服务器时间无效');}return time;}
  const profile=account=>requireProfile(requireAccount(account));
  function touchDay(account,time,credit=0,firstTime=time){
    const day=onlineGiftDay(time),old=one('SELECT * FROM online_gift_days WHERE account=? AND day=?',account,day);
    if(old){
      if(old.online_ms+credit>R.dayMs||old.revision>=Number.MAX_SAFE_INTEGER)fail(409,'ONLINE_GIFT_PROGRESS_LIMIT','在线进度已达到上限');
      if(credit||time>old.last_observed_at)run('UPDATE online_gift_days SET online_ms=online_ms+?,last_observed_at=max(last_observed_at,?),revision=revision+1 WHERE account=? AND day=?',credit,time,account,day);
    }else run('INSERT INTO online_gift_days VALUES(?,?,?,?,?,0)',account,day,credit,firstTime,time);
  }
  function creditInterval(account,start,end){
    let cursor=start;
    while(cursor<end){
      const localDayIndex=Math.floor((cursor+R.utcOffsetMs)/R.dayMs),boundary=(localDayIndex+1)*R.dayMs-R.utcOffsetMs,next=Math.min(end,boundary);
      // The last millisecond names the day owning this half-open interval. This
      // assigns no part of yesterday's interval to today's zero-length instant.
      touchDay(account,next-1,next-cursor,cursor);cursor=next;
    }
  }
  function recordOnlinePresence(account,online=true){
    if(closed)fail(409,'ONLINE_GIFT_STORE_CLOSED','在线计时已停止');
    if(typeof online!=='boolean')fail(400,'INVALID_ONLINE_PRESENCE','在线状态无效');
    return transaction(()=>{
      const p=profile(account),time=clock(),previous=one('SELECT * FROM online_gift_leases WHERE account=?',p.account);let addedMs=0;
      // A backwards clock must not rewind the anchor and credit the same span
      // again when the clock recovers. Disconnect still invalidates that lease.
      if(previous&&time<previous.last_observed_at){
        if(!online)run('UPDATE online_gift_leases SET online=0 WHERE account=?',p.account);
        return {account:p.account,day:onlineGiftDay(time),addedMs:0,online,clockIgnored:true};
      }
      if(previous?.online&&previous.boot_epoch===bootEpoch){
        const gap=time-previous.last_observed_at;
        if(gap<=R.maxVerifiedGapMs){addedMs=gap;creditInterval(p.account,previous.last_observed_at,time);}
      }
      if(online)touchDay(p.account,time);
      run('INSERT INTO online_gift_leases VALUES(?,?,?,?) ON CONFLICT(account) DO UPDATE SET last_observed_at=excluded.last_observed_at,online=excluded.online,boot_epoch=excluded.boot_epoch',p.account,time,Number(online),bootEpoch);
      return {account:p.account,day:onlineGiftDay(time),addedMs,online};
    });
  }
  function streak(account,day){
    let cursor=Date.parse(day+'T12:00:00.000+08:00'),count=0;
    while(cursor>=0&&one('SELECT 1 FROM online_gift_days WHERE account=? AND day=?',account,onlineGiftDay(cursor))){count++;cursor-=R.dayMs;}
    return count;
  }
  function view(p,time){
    const day=onlineGiftDay(time),row=one('SELECT * FROM online_gift_days WHERE account=? AND day=?',p.account,day);
    const onlineMs=row?.online_ms??0,claims=new Map(db.prepare('SELECT tier_id,id FROM online_gift_claims WHERE account=? AND day=?').all(p.account,day).map(c=>[c.tier_id,c.id]));
    function progress(tier){
      const reached=!!row&&onlineMs>=tier.requiredOnlineMs,claimed=claims.has(tier.id);
      return {...tier,remainingMs:Math.min(tier.intervalMs,Math.max(0,tier.requiredOnlineMs-onlineMs)),reached,claimed,
        canClaim:reached&&!claimed,status:claimed?'claimed':reached?'available':'waiting',claimId:claims.get(tier.id)??null};
    }
    return {profile:p,serverTime:time,onlineGifts:{day,timezone:R.timezone,revision:row?.revision??0,onlineMs,streakDays:streak(p.account,day),rules:R,
      ...(sceneGiftProgress&&{sceneGifts:sceneGiftProgress(p.account,day)}),
      tiers:ONLINE_GIFT_TIERS.map(progress),daily:progress(DAILY_SIGN_IN),august:board(p.account,time)}};
  }
  const getOnlineGifts=account=>transaction(()=>view(profile(account),clock()));
  function claimOnlineGift(account,body){
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['tierId','requestId','day'].includes(k)))fail(400,'UNKNOWN_FIELD','礼包请求包含不允许修改的字段');
    const {tierId,requestId,day}=body,tier=[...ONLINE_GIFT_TIERS,DAILY_SIGN_IN].find(t=>t.id===tierId);
    if(!tier)fail(400,'INVALID_ONLINE_GIFT','在线礼包无效');
    if(typeof requestId!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(requestId))fail(400,'INVALID_ONLINE_GIFT_REQUEST','操作编号无效，请重试');
    if(typeof day!=='string'||!/^\d{4}-\d\d-\d\d$/.test(day))fail(400,'INVALID_ONLINE_GIFT_DAY','请重新打开礼包面板');
    return transaction(()=>{
      const p=profile(account),time=clock(),prior=one('SELECT * FROM online_gift_claims WHERE account=? AND request_id=?',p.account,requestId);
      if(prior){
        if(prior.day!==day||prior.tier_id!==tierId)fail(409,'ONLINE_GIFT_REQUEST_CONFLICT','操作编号已用于另一份礼包');
        return {...view(p,time),receipt:JSON.parse(prior.receipt),replayed:true};
      }
      if(day!==onlineGiftDay(time))fail(409,'ONLINE_GIFT_NEW_DAY','日期已更新，请重新领取');
      const row=one('SELECT * FROM online_gift_days WHERE account=? AND day=?',p.account,day);
      if(!row||row.online_ms<tier.requiredOnlineMs)fail(409,'ONLINE_GIFT_NOT_READY',row?'在线时长还不够哦':'请先进入游戏，等待连线成功');
      if(one('SELECT 1 FROM online_gift_claims WHERE account=? AND day=? AND tier_id=?',p.account,day,tierId))fail(409,'ONLINE_GIFT_CLAIMED','这份礼包今天已领取');
      if(row.revision>=Number.MAX_SAFE_INTEGER)fail(409,'ONLINE_GIFT_PROGRESS_LIMIT','在线进度已达到上限');
      const reward=tier.reward,receipt={id:randomUUID(),requestId,tierId,day,claimedAt:time,reward};
      if(tier===DAILY_SIGN_IN){
        const {seed,item}=reward;
        if(p.inventory.items.length+item.quantity>R.maxItems)fail(409,'ONLINE_GIFT_BAG_FULL','背包已满，整理后再来领取吧');
        // One transaction: a full farm or bag must never consume today's claim.
        grantSignInSeeds(p.account,seed,time);
        for(let i=0;i<item.quantity;i++)p.inventory.items.push([item.name,item.id,3]);
      }else p.coins+=reward.coins;
      persist(p);
      run('INSERT INTO online_gift_claims(id,account,day,tier_id,request_id,receipt) VALUES(?,?,?,?,?,?)',receipt.id,p.account,day,tierId,requestId,JSON.stringify(receipt));
      run('UPDATE online_gift_days SET revision=revision+1 WHERE account=? AND day=?',p.account,day);
      return {...view(p,time),receipt,replayed:false};
    });
  }
  function closeOnlinePresence(){
    if(closed)return;
    transaction(()=>run('UPDATE online_gift_leases SET online=0 WHERE boot_epoch=?',bootEpoch));closed=true;
  }
  return {augustLoginAction,onlineGiftCatalog,getOnlineGifts,claimOnlineGift,recordOnlinePresence,closeOnlinePresence};
}
