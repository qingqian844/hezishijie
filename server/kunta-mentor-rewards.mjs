// Per-pupil growth is documented (5068 109846). Ten new Kunta XP
// per coin, carried fractions, and manual collection are local rules.
import {ApiError} from './auth.mjs';
export const PAY_FIELDS=['action','requestId','expectedRevision','day','server','confirmed','expectedXp','expectedPaid'];
const unit=10;
const fail=message=>{throw new ApiError(409,'KUNTA_MENTOR_REWARD',message);};
const count=n=>Number.isSafeInteger(n)&&n>=0;
export function validateMentorReward(body){
 if(!Number.isSafeInteger(body.day)||!Number.isSafeInteger(body.server)||body.server<1||body.confirmed!==true||
    !count(body.expectedXp)||!count(body.expectedPaid))
  throw new ApiError(400,'KUNTA_MENTOR_FIELDS','请先确认师父奖励明细。');
}
export function createMentorRewards({db,one,all,run,day,now,requireHere,persist}){
 // Freeze the final increment exactly once, including replacement and
 // social block. Past pupils need no name, profile or live lookup.
 db.exec(`CREATE TABLE IF NOT EXISTS kunta_master_rewards(
  master TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
  closed_xp INTEGER NOT NULL DEFAULT 0 CHECK(closed_xp>=0),
  paid INTEGER NOT NULL DEFAULT 0 CHECK(paid>=0)
 ) STRICT;
 CREATE TRIGGER IF NOT EXISTS kunta_finish_mentorship AFTER UPDATE OF master,bond ON kunta_mentors
 WHEN OLD.master IS NOT NULL AND (NEW.master IS NOT OLD.master OR NEW.bond<>OLD.bond)
   AND EXISTS(SELECT 1 FROM users WHERE account=OLD.master)
 BEGIN
  INSERT INTO kunta_master_rewards(master,closed_xp)
   SELECT OLD.master,max(0,json_extract(data,'$.totalXp')-OLD.start_xp) FROM kunta_state WHERE account=OLD.pupil
   ON CONFLICT(master) DO UPDATE SET closed_xp=closed_xp+excluded.closed_xp;
 END;`);
 function tally(master,students){
  const bill=one('SELECT closed_xp,paid FROM kunta_master_rewards WHERE master=?',master);
  const past=bill?.closed_xp??0,paid=bill?.paid??0;
  const rows=all(`SELECT m.pupil,max(0,json_extract(k.data,'$.totalXp')-m.start_xp) AS gain
    FROM kunta_mentors m JOIN kunta_state k ON k.account=m.pupil WHERE m.master=?`,master);
  let xp=past;
  for(const {pupil,gain} of rows){
   if(!count(gain))fail('徒弟的经验需要重新核对。');
   xp+=gain;
   const member=students?.find(s=>s.account===pupil&&s.apprenticeship);
   if(member)member.growthXp=gain;
  }
  if(!count(xp)||!count(paid))fail('请重新读取师父奖励。');
  return {unit,xp,past,paid,available:Math.max(0,Math.floor(xp/unit)-paid)};
 }
 function claim(profile,body){
  requireHere(profile);
  const {account,coins:before}=profile;
  if(body.server!==profile.server||body.day!==day(now()))fail('站台或日期已变化，请重新确认。');
  const {xp,paid,available}=tally(account);
  if(body.expectedXp!==xp||body.expectedPaid!==paid)fail('徒弟成长或奖励发生了变化，请重新查看。');
  if(!available)fail('当前没有可领取的师父奖励。');
  if(!count(before)||before>1e9-available)fail('请先到银行存一些盒币。');
  run(`INSERT INTO kunta_master_rewards(master,paid) VALUES(?,?)
   ON CONFLICT(master) DO UPDATE SET paid=excluded.paid`,account,paid+available);
  profile.coins+=available;
  persist(profile);
  return {mentorReward:{master:account,requestId:body.requestId,xp,paid,unit,before,coins:available,after:profile.coins},
   message:'师父奖励已放入钱包。'};
 }
 return {claim,tally};
}
