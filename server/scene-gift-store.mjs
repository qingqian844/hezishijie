import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {onlineGiftDay} from './online-gift-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const own=(p,scene)=>p.scene===scene&&(!p.visitOwner||p.visitOwner===p.account);
const isBoard=scene=>scene==='farm'||scene==='garage';

// Ordinary gifts visible in EP1 31:32, 35:15 and EP2 21:59. Repeat the
// last observed tier after that; no invented VIP or escalating entitlement.
function rewards(scene,days){
  if(scene==='garage')return [{id:'energy',quantity:500},{id:'wrenches',quantity:1}];
  const seeds=[{id:'22000001',quantity:2}];
  if(days>=2)seeds.push({id:'22000005',quantity:2});
  return seeds;
}

export function createSceneGiftStore({db,one,run,transaction,now,requireProfile,persist,grantSignInSeeds,grantGarageGift}){
  db.exec(`CREATE TABLE IF NOT EXISTS scene_gift_days(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    scene TEXT NOT NULL CHECK(scene IN ('farm','garage')),
    day TEXT NOT NULL, streak INTEGER NOT NULL CHECK(streak>0),
    request_id TEXT, receipt TEXT CHECK(receipt IS NULL OR json_valid(receipt)),
    CHECK((request_id IS NULL)=(receipt IS NULL)),
    PRIMARY KEY(account,scene,day), UNIQUE(account,request_id)
  ) STRICT;`);
  const record=(account,scene,day)=>one('SELECT * FROM scene_gift_days WHERE account=? AND scene=? AND day=?',account,scene,day);
  // Called inside savePosition. Reading a board, visiting a friend, signing
  // in or claiming a different gift must not add scene-entry days.
  function observeSceneEntry(p){
    if(!isBoard(p.scene)||!own(p,p.scene))return;
    const time=now(),day=onlineGiftDay(time);
    if(record(p.account,p.scene,day))return;
    const previous=time>=86400000?record(p.account,p.scene,onlineGiftDay(time-86400000)):null;
    run('INSERT INTO scene_gift_days(account,scene,day,streak) VALUES(?,?,?,?)',p.account,p.scene,day,(previous?.streak??0)+1);
  }
  function view(p,scene,time){
    if(!isBoard(scene))fail(400,'SCENE_GIFT_INVALID','没有这个礼包');
    const day=onlineGiftDay(time),row=record(p.account,scene,day),inScene=own(p,scene);
    const claimed=!!row?.receipt,streakDays=row?.streak??0;
    return {profile:p,serverTime:time,sceneGifts:{
      scene,day,timezone:'Asia/Shanghai',revision:claimed?2:row?1:0,streakDays,inScene,
      claimed,canClaim:!!row&&inScene&&!claimed,claimId:claimed?JSON.parse(row.receipt).id:null,
      today:rewards(scene,streakDays),tomorrow:rewards(scene,streakDays+1)
    }};
  }
  const getSceneGifts=(account,scene)=>view(requireProfile(account),scene,now());

  function claimSceneGift(account,scene,body){
    if(!isBoard(scene))fail(400,'SCENE_GIFT_INVALID','没有这个礼包');
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>k!=='requestId'&&k!=='day'))
      fail(400,'UNKNOWN_FIELD','礼包请求包含不允许修改的字段');
    const {requestId,day}=body;
    if(typeof requestId!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(requestId)||typeof day!=='string'||!/^\d{4}-\d\d-\d\d$/.test(day))
      fail(400,'SCENE_GIFT_REQUEST','请重新打开礼包面板');
    return transaction(()=>{
      const p=requireProfile(account),time=now(),prior=one('SELECT scene,day,receipt FROM scene_gift_days WHERE account=? AND request_id=?',p.account,requestId);
      if(prior){
        if(prior.scene!==scene||prior.day!==day)fail(409,'SCENE_GIFT_CONFLICT','操作编号已用于另一份礼包');
        return {...view(p,scene,time),receipt:JSON.parse(prior.receipt),replayed:true};
      }
      if(day!==onlineGiftDay(time))fail(409,'SCENE_GIFT_NEW_DAY','已跨天，请重新进入场景');
      const row=record(p.account,scene,day);
      if(!own(p,scene)||!row)fail(409,'SCENE_GIFT_ENTRY','请先进入自己的'+(scene==='farm'?'农场':'车库'));
      if(row.receipt)fail(409,'SCENE_GIFT_CLAIMED','这份礼包今天已领取');
      const items=rewards(scene,row.streak),receipt={id:randomUUID(),requestId,scene,day,claimedAt:time,items};
      if(scene==='farm')for(const item of items)grantSignInSeeds(p.account,item,time);
      else grantGarageGift(p.account,items);
      persist(p);
      run('UPDATE scene_gift_days SET request_id=?,receipt=? WHERE account=? AND scene=? AND day=?',requestId,JSON.stringify(receipt),p.account,scene,day);
      return {...view(p,scene,time),receipt,replayed:false};
    });
  }
  return {observeSceneEntry,getSceneGifts,claimSceneGift};
}
