import {ApiError} from './auth.mjs';

// Friendship gifts only belong to the visiting actor. Existing receipts are
// the ledger; never turn a prefetch or a repeated visit into another grant.
const dayMs=86400000;
const crystals=1,limit=5;
export function createFarmFriendGifts({db,one,rules}){
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS farm_gift_per_visit_day
    ON farm_receipts(actor,owner,CAST(created_at / 86400000 AS INTEGER)) WHERE action='friendGift'`);
  function view(profile,owner,data,time){
    if(profile.account===owner||profile.scene!=='farm'||profile.visitOwner!==owner)return null;
    const day=Math.floor(time/dayMs),from=day*dayMs,until=from+dayMs;
    const row=one(`SELECT count(*) AS used,count(CASE WHEN owner=? THEN 1 END) AS claimed
      FROM farm_receipts WHERE action='friendGift' AND actor=? AND created_at>=? AND created_at<?`,owner,profile.account,from,until);
    const remaining=Math.max(0,limit-row.used),full=data.magicCrystals+crystals>rules.maxCrystals;
    return {owner,day,resetAt:until,limit,remaining,crystals,full,claimed:row.claimed>0,
      available:!row.claimed&&remaining>0&&!full,reconstructed:true};
  }
  function check(profile,owner,data,time,day){
    const gift=view(profile,owner,data,time);
    if(!gift)throw new ApiError(403,'FARM_VISIT_REQUIRED','请到这位好友的农场领取友谊礼包');
    if(!Number.isSafeInteger(day)||day!==gift.day)throw new ApiError(409,'FARM_GIFT_DAY','礼包已换新，请查看今天的礼包');
    if(gift.claimed)throw new ApiError(409,'FARM_GIFT_CLAIMED','今天已领过这位好友的礼包');
    if(!gift.remaining)throw new ApiError(409,'FARM_GIFT_LIMIT','今天的友谊礼包已领完');
    if(gift.full)throw new ApiError(409,'CRYSTAL_CAPACITY','魔法水晶已满，花掉一点再来吧');
    return {owner,day,crystals};
  }
  return {view,check};
}
