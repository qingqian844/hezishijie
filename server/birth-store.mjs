import {ApiError} from './auth.mjs';

// The caller passes the authenticated session account. Reading never claims a
// certificate; claiming only records its first receipt, without changing birth
// time, profile, wallet or inventory.
export function createBirthStore({db,one,run,transaction,now=Date.now,requireProfile}) {
  if(typeof db?.exec!=='function'||[one,run,transaction,now,requireProfile].some(fn=>typeof fn!=='function'))throw new TypeError('Birth store requires authenticated profile, database and transaction helpers');
  db.exec(`CREATE TABLE IF NOT EXISTS birth_claims(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,claimed_at INTEGER NOT NULL CHECK(claimed_at BETWEEN 0 AND 8640000000000000)) STRICT;`);
  function getBirth(account) {
    const profile=requireProfile(account);
    const row=one('SELECT users.created_at,birth_claims.claimed_at FROM users LEFT JOIN birth_claims ON birth_claims.account=users.account WHERE users.account=?',String(profile.account));
    if(!row)throw new ApiError(404,'ACCOUNT_NOT_FOUND','没有找到自己的账号记录');
    if(!Number.isSafeInteger(row.created_at)||row.created_at<0||row.created_at>8_640_000_000_000_000)throw new ApiError(409,'BIRTH_TIME_UNAVAILABLE','注册时间记录暂不可用');
    return {birth:{owner:{account:String(profile.account),name:profile.name},bornAt:row.created_at,timezone:'Asia/Shanghai',timeRule:'local-registration',claimed:row.claimed_at!==null,claimedAt:row.claimed_at}};
  }
  function claimBirth(account) {
    return transaction(()=>{
      const result=getBirth(account);if(result.birth.claimed)return result;
      const claimedAt=now();
      if(!Number.isSafeInteger(claimedAt)||claimedAt<0||claimedAt>8_640_000_000_000_000)throw new ApiError(409,'BIRTH_CLAIM_TIME_UNAVAILABLE','领取时间记录暂不可用');
      run('INSERT INTO birth_claims(account,claimed_at) VALUES(?,?) ON CONFLICT(account) DO NOTHING',result.birth.owner.account,claimedAt);
      return getBirth(account);
    });
  }
  return {getBirth,claimBirth};
}
