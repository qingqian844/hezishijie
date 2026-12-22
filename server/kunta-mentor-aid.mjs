// 5068 109846 and 113933, 7k7k 532277. The daily claim and scaling
// come from the guides. One first strike in the tower and its power are local.
import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
export const AID_FIELDS=['action','expectedRevision','requestId','server','day','seat','target','masterRevision','confirmed'];
const fail=message=>{throw new ApiError(409,'KUNTA_MENTOR_AID',message);};
export const validAidId=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
export function validateAid(body){
 if(!Number.isSafeInteger(body.day)||typeof body.target!=='string'||!/^[1-9]\d{6}$/.test(body.target)||
    !Number.isSafeInteger(body.masterRevision)||body.masterRevision<0||body.confirmed!==true||
    typeof body.seat!=='string'||!body.seat.startsWith('held-')||!validAidId(body.seat.slice(5))||
    !Number.isSafeInteger(body.server)||body.server<1)
  throw new ApiError(400,'KUNTA_MENTOR_FIELDS','请重新确认师父与领取日期。');
}
const skill='师父驾到';
const powerOf=teacher=>Math.min(60,teacher.strength+Math.floor(teacher.level/2));
export function createMentorAid({db,one,run,now,day,project,requireHere,mentors,blocked}){
 db.exec(`CREATE TABLE IF NOT EXISTS kunta_mentor_aid(
  pupil TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,earned_day INTEGER NOT NULL,
  bond TEXT NOT NULL,id TEXT NOT NULL UNIQUE,power INTEGER NOT NULL CHECK(power BETWEEN 1 AND 60),
  level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 31),claimed_at INTEGER NOT NULL,
  battle_id TEXT UNIQUE,PRIMARY KEY(pupil,earned_day)
 ) STRICT;`);
 const receipt=(pupil,today)=>one('SELECT * FROM kunta_mentor_aid WHERE pupil=? AND earned_day=?',pupil,today);
 function offer(pupil,today,seat,teacher){
  const prior=receipt(pupil,today);
  if(!prior)return {status:'available',skill,level:teacher.level,power:powerOf(teacher)};
  return prior.bond===seat.slice(5)?{status:prior.battle_id?'used':'ready',skill,power:prior.power,level:prior.level}:
   {status:'changed',skill};
 }
 function claim(profile,body){
  requireHere(profile);
  const {account:pupil}=profile,{target:master,seat}=body,time=now(),today=day(time);
  if(today!==body.day||profile.server!==body.server||mentors.held(master,pupil)!==seat||blocked(pupil,master))
   fail('师门或日期已经变化，请重新确认。');
  if(receipt(pupil,today))fail('今天已经领过师父驾到了。');
  const teacher=project(master);
  if(!teacher||body.masterRevision!==teacher.revision)fail('师父的战力已变化，请重新确认。');
  const id=randomUUID(),power=powerOf(teacher),level=teacher.level;
  run('INSERT INTO kunta_mentor_aid VALUES(?,?,?,?,?,?,?,NULL)',pupil,today,seat.slice(5),id,power,level,time);
  return {aidClaim:{id,day:today,skill,power,level,seat,master,pupil},message:'已领取师父驾到。'};
 }
 function available(pupil,time){
  const d=day(time),claim=receipt(pupil,d);
  if(!claim||claim.battle_id)return null;
  const link=mentors.row(pupil);
  if(!link?.master||link.bond!==claim.bond||blocked(pupil,link.master))return null;
  return {id:claim.id,day:d,skill,power:claim.power,level:claim.level};
 }
 function attach(pupil,b,id){
  const aid=available(pupil,b.startedAt);
  if(!aid||aid.id!==id)fail('助战已使用、过期或师门变化，请重新备战。');
  const effect=run('UPDATE kunta_mentor_aid SET battle_id=? WHERE id=? AND battle_id IS NULL',b.id,id);
  if(Number(effect.changes)!==1)fail('助战已使用，请重新备战。');
  b.mentorAid={...aid,used:false};
  b.log.push('已带入师父驾到，首次武器攻击加 '+aid.power+' 点。');
 }
 return {claim,offer,available,attach};
}
