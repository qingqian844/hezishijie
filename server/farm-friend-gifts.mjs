import {ApiError} from './auth.mjs';
import {VISIT_TOOLS,visitToolsFull,grantVisitTools} from './farm-supply-store.mjs';

// Friendship gifts only belong to the visiting actor. Existing receipts are
// the ledger; never turn a prefetch or a repeated visit into another grant.
const dayMs=86400000;
// 5068 109839 lists the two items, 10 farm XP and ten visits per day.
// Keep the existing 08:00 Beijing reset and count old gifts against the day.
const xp=10,limit=10;
export function createFarmFriendGifts({db,one,getLiveActor}){
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS farm_gift_per_visit_day
    ON farm_receipts(actor,owner,CAST(created_at / 86400000 AS INTEGER)) WHERE action='friendGift'`);
  function view(profile,owner,data,time){
    if(profile.account===owner||profile.scene!=='farm'||profile.visitOwner!==owner||profile.visitTeamId!=null)return null;
    const day=Math.floor(time/dayMs),from=day*dayMs,until=from+dayMs;
    const row=one(`SELECT count(*) AS used,count(CASE WHEN owner=? THEN 1 END) AS claimed
      FROM farm_receipts WHERE action='friendGift' AND actor=? AND created_at>=? AND created_at<?`,owner,profile.account,from,until);
    const remaining=Math.max(0,limit-row.used),full=visitToolsFull(data);
    return {owner,day,resetAt:until,limit,remaining,xp,items:VISIT_TOOLS,full,claimed:row.claimed>0,
      available:!row.claimed&&remaining>0&&!full,reconstructed:true};
  }
  function grant(profile,owner,data,time,day,context){
    const gift=view(profile,owner,data,time);
    if(!gift)throw new ApiError(403,'FARM_VISIT_REQUIRED','请到这位好友的农场领取友谊礼包');
    if(!Number.isSafeInteger(day)||day!==gift.day)throw new ApiError(409,'FARM_GIFT_DAY','礼包已换新，请查看今天的礼包');
    if(gift.claimed)throw new ApiError(409,'FARM_GIFT_CLAIMED','今天已领过这位好友的礼包');
    if(!gift.remaining)throw new ApiError(409,'FARM_GIFT_LIMIT','今天的友谊礼包已领完');
    const actor=context?.sessionId&&getLiveActor?.(profile.account,{sessionId:context.sessionId});
    if(actor?.scene!=='farm'||actor.owner!==owner||actor.server!==profile.server||actor.teamId!=null)
      throw new ApiError(409,'FARM_VISIT_ROOM','请到这位好友的农场，等场景同步后再领取');
    if(gift.full)throw new ApiError(409,'FARM_SUPPLY_CAPACITY','农具仓库已满，请先使用一些免费药剂');
    const before=data.xp;
    if(!Number.isSafeInteger(before)||before<0||before+xp>1000000000)
      throw new ApiError(409,'FARM_XP_LIMIT','农场经验达到上限');
    const stock=grantVisitTools(data);
    data.xp+=xp;
    return {owner,day,xp,items:VISIT_TOOLS,before,after:data.xp,stock};
  }
  return {view,grant};
}
