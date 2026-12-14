// Episode 1, 51:44–51:52: one guard levels, three friends share XP at
// the ranch. The amount, timing, cap and protection against chains are
// local rules. All calls share the parent oath / Kunta write transaction.
import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {OATH_RULES as R} from './oath-catalog.mjs';
import {KUNTA_RULES as K} from './kunta-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
export function createOathRewards({db,one,run,clock,myGroup,groupRows,bump,atRanch,needGroup,grantXp}){
  // Keep the checked action column of older oath_action_receipts intact.
  // Each gift row doubles as its own permanent, recipient-bound receipt.
  db.exec(`CREATE TABLE IF NOT EXISTS oath_experience_gifts(
    id TEXT PRIMARY KEY,group_id TEXT NOT NULL REFERENCES oath_groups(id),
    earner TEXT NOT NULL,recipient TEXT NOT NULL,level INTEGER NOT NULL CHECK(level>1),
    xp INTEGER NOT NULL CHECK(xp>0),created_at INTEGER NOT NULL CHECK(created_at>=0),
    request_id TEXT,claimed_at INTEGER,receipt TEXT CHECK(receipt IS NULL OR json_valid(receipt)),
    FOREIGN KEY(group_id,earner) REFERENCES oath_group_members(group_id,account) ON DELETE CASCADE,
    FOREIGN KEY(group_id,recipient) REFERENCES oath_group_members(group_id,account) ON DELETE CASCADE,
    UNIQUE(earner,level,recipient),UNIQUE(recipient,request_id),
    CHECK((request_id IS NULL AND claimed_at IS NULL AND receipt IS NULL) OR
      (request_id IS NOT NULL AND claimed_at IS NOT NULL AND receipt IS NOT NULL))) STRICT;
    CREATE INDEX IF NOT EXISTS oath_pending_gifts ON oath_experience_gifts(recipient,group_id,created_at) WHERE claimed_at IS NULL;`);

  function issue(earner,from,to){
    if(!Number.isInteger(from)||!Number.isInteger(to)||from<1||to<=from||to>K.maxLevel)return [];
    const group=myGroup(earner);if(!group)return [];
    const members=groupRows(group.id).map(row=>row.account);
    if(members.length!==R.members||!members.includes(earner))return [];
    const time=clock();
    for(let level=from+1;level<=to;level++)for(const recipient of members){
      run('INSERT INTO oath_experience_gifts(id,group_id,earner,recipient,level,xp,created_at) VALUES(?,?,?,?,?,?,?)',
        randomUUID(),group.id,earner,recipient,level,R.experiencePerLevel,time);
    }
    bump(members);
    return members;
  }
  function pending(account,groupId){
    return db.prepare(`SELECT id,earner,level,xp,created_at AS createdAt FROM oath_experience_gifts
      WHERE recipient=? AND group_id=? AND claimed_at IS NULL ORDER BY created_at,level,id`).all(account,groupId);
  }
  const prior=(account,nonce)=>one('SELECT group_id,id,receipt FROM oath_experience_gifts WHERE recipient=? AND request_id=?',account,nonce);
  function claim(p,{groupId,giftId},requestId,previous,time){
    if(previous){
      if(previous.id!==giftId||previous.group_id!==groupId)fail(409,'OATH_REQUEST_CONFLICT','这个操作编号已经用于另一项操作');
      return {receipt:JSON.parse(previous.receipt),message:'已返回领取回执，经验不会重复发放',notifyAccounts:[],replayed:true};
    }
    atRanch(p);needGroup(p.account,groupId);
    const gift=one('SELECT xp,claimed_at FROM oath_experience_gifts WHERE id=? AND group_id=? AND recipient=?',giftId,groupId,p.account);
    if(!gift)fail(404,'OATH_GIFT_UNKNOWN','没有找到这份结义经验');
    if(gift.claimed_at!==null)fail(409,'OATH_GIFT_TAKEN','已经领取过这份结义经验');
    if(!grantXp)fail(503,'OATH_XP_UNAVAILABLE','结义经验暂时无法领取');
    const {revision,xpAdded,level}=grantXp(p.account,giftId,gift.xp);
    const receipt={id:randomUUID(),action:'claimExperience',groupId,giftId,requestId,xpAdded,level};
    const changed=run(`UPDATE oath_experience_gifts SET request_id=?,claimed_at=?,receipt=?
      WHERE recipient=? AND id=? AND claimed_at IS NULL`,requestId,time,JSON.stringify(receipt),p.account,giftId);
    if(changed.changes!==1)fail(409,'OATH_GIFT_TAKEN','已经领取过这份结义经验');
    const members=groupRows(groupId).map(row=>row.account);
    bump(members);
    return {receipt,kuntaUpdated:{account:p.account,revision},message:'已领取 '+xpAdded+' 点隐卫经验，当前 Lv'+level,
      notifyAccounts:members,replayed:false};
  }
  return {issue,pending,prior,claim};
}
