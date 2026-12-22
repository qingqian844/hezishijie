import {ApiError} from './auth.mjs';
import {followedInstance,spiritLevel} from './spirit-catalog.mjs';

// 7k7k, July 27 2012 (504474): both friends' followers gain equal XP.
// Amount, daily limit per unordered pair and requiring both gestures are local.
const xp=10;
const dayAt=time=>new Date(time+8*3600000).toISOString().slice(0,10);
const ordered=(a,b)=>a<b?[a,b]:[b,a];
const changed=()=>{throw new ApiError(409,'SPIRIT_MEET_CHANGED','联谊条件已变，请重新邀请。');};

export function createSpiritMeet({db,one,run,transaction,now,requireProfile,persist,getLiveActor,visits,spiritAvailable,enrich}){
  db.exec(`CREATE TABLE IF NOT EXISTS spirit_meet_results(
    pair_id TEXT PRIMARY KEY,day TEXT NOT NULL,completed_at INTEGER NOT NULL,
    account_low TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    account_high TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    instance_low TEXT NOT NULL,instance_high TEXT NOT NULL,xp INTEGER NOT NULL CHECK(xp=10),
    CHECK(account_low<account_high),UNIQUE(day,account_low,account_high)
  ) STRICT`);
  function spiritMeetOffer(a,b,time=now()){
    const [lo,hi]=ordered(a,b);
    if(!visits||lo===hi||!one('SELECT 1 FROM friendships WHERE account_low=? AND account_high=?',lo,hi)||
       visits.isSocialBlocked(lo,hi))return null;
    const day=dayAt(time);
    const claimed=one('SELECT 1 FROM spirit_meet_results WHERE day=? AND account_low=? AND account_high=?',day,lo,hi);
    return {day,xp:claimed?0:xp};
  }

  // Called by the room only after both choices have been locked. No public
  // action or client-supplied amount can create a receipt.
  function settleSpiritMeet(pairId,seats,day){
    return transaction(()=>{
      const time=now(),[a,b]=seats,offer=spiritMeetOffer(a.account,b.account,time);
      if(!offer||offer.day!==day||offer.xp!==xp)changed();
      let room;
      const result=seats.map(({account,sessionId,instanceId,level})=>{
        const live=sessionId&&getLiveActor(account,{sessionId});
        const profile=requireProfile(account),pet=followedInstance(profile);
        if(!live||live.server!==profile.server||live.scene!==profile.scene||
            (live.owner&&live.owner!==(profile.visitOwner||account))||(live.teamId!=null&&live.teamId!==profile.visitTeamId)||
            !pet||pet.instanceId!==instanceId||!spiritAvailable(account,instanceId)||pet.level!==level||
            !Number.isSafeInteger(pet.xp)||pet.xp<0||!Number.isSafeInteger(pet.xp+xp)||level!==spiritLevel(pet.xp))changed();
        if(room&&(room.server!==live.server||room.scene!==live.scene||room.owner!==live.owner||room.teamId!==live.teamId))changed();
        room=live;
        pet.xp+=xp;enrich(pet);
        return {profile,reward:{xp,fromLevel:level,level:pet.level}};
      });
      const [lo,hi]=a.account<b.account?[a,b]:[b,a];
      const receipt=run(`INSERT INTO spirit_meet_results(pair_id,day,completed_at,account_low,account_high,instance_low,instance_high,xp)
        VALUES(?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`,pairId,day,time,lo.account,hi.account,lo.instanceId,hi.instanceId,xp);
      if(receipt.changes!==1)changed();
      for(const r of result)persist(r.profile);
      return result;
    });
  }
  return {spiritMeetOffer,settleSpiritMeet};
}
