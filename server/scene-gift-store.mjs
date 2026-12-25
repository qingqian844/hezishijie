import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {createSpiritState} from './spirit-state.mjs';
import {grantMedicines} from './spirit-medicines.mjs';
import {onlineGiftDay} from './online-gift-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const nursery='spiritRoom';
const own=(p,scene)=>p.scene===scene&&(p.visitOwner===p.account||scene!==nursery&&!p.visitOwner);
const isBoard=scene=>scene==='farm'||scene==='garage'||scene===nursery;
const roomName=scene=>scene===nursery?'精灵小屋':scene==='farm'?'农场':'车库';
const calendar=scene=>scene===nursery?'spirit_gift_days':'scene_gift_days';

// July 27 confirms better garage gifts on consecutive visits and a
// higher envoy tier. Only day one's ordinary amounts are visible in
// EP1 31:32. The three-day scale and all envoy amounts are local.
function garageRewards(days,premium=false){
  const count=Math.max(1,Math.min(3,days));
  return [{id:'energy',quantity:premium?1000:500},{id:'wrenches',quantity:premium?count+1:count}];
}

function rewards(scene,days){
  // The guide identifies battle supplies, but not which bottles or counts.
  if(scene===nursery)return [{id:'spring',quantity:days>=3?2:1},...(days>=2?[{id:'leaf',quantity:1}]:[])];
  if(scene==='garage')return garageRewards(days);
  const seeds=[{id:'22000001',quantity:2}];
  if(days>=2)seeds.push({id:'22000005',quantity:2});
  return seeds;
}

// The 2012-06-07 guide confirms a separate envoy gift, but no quantities.
// Start with a familiar farm seed. The three-day scale is local.
const envoyRewards=(scene,days)=>scene==='garage'?garageRewards(days,true):scene===nursery?
  [{id:'berry',quantity:1},...(days>=2?[{id:'vitality',quantity:1}]:[])]:
  [{id:'22000022',quantity:Math.max(1,Math.min(3,days))}];
export function createSceneGiftStore({db,one,run,transaction,now,requireProfile,persist,grantSignInSeeds,grantGarageGift,
 getLiveActor,activeTrial}){
  const spirit=createSpiritState({db,one,run,now});
  // Preserve the original farm/garage CHECK constraint on existing saves.
  for(const table of ['scene_gift_days','spirit_gift_days'])db.exec(`CREATE TABLE IF NOT EXISTS ${table}(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    scene TEXT NOT NULL CHECK(scene IN (${table==='spirit_gift_days'?"'spiritRoom'":"'farm','garage'"})),
    day TEXT NOT NULL, streak INTEGER NOT NULL CHECK(streak>0),
    request_id TEXT, receipt TEXT CHECK(receipt IS NULL OR json_valid(receipt)),
    CHECK((request_id IS NULL)=(receipt IS NULL)),
    PRIMARY KEY(account,scene,day), UNIQUE(account,request_id)
  ) STRICT;`);
  db.exec(`CREATE TABLE IF NOT EXISTS scene_envoy_gifts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,scene TEXT NOT NULL,
    day TEXT NOT NULL,request_id TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,scene,day),UNIQUE(account,request_id)
  ) STRICT;`);
  const extra=(account,scene,day)=>one('SELECT * FROM scene_envoy_gifts WHERE account=? AND scene=? AND day=?',account,scene,day);
  const record=(account,scene,day)=>one(`SELECT * FROM ${calendar(scene)} WHERE account=? AND scene=? AND day=?`,account,scene,day);
  // The daily panel can show ordinary claims without entering a room,
  // paying a second reward, or looking up somebody else's home.
  function sceneGiftProgress(account,day){
    return Object.fromEntries(['farm',nursery,'garage'].map(scene=>{
      const row=record(account,scene,day);
      return [scene,{streakDays:row?.streak??0,claimed:!!row?.receipt}];
    }));
  }
  // Called inside savePosition. Reading a board, visiting a friend, signing
  // in or claiming a different gift must not add scene-entry days.
  function observeSceneEntry(p){
    if(!isBoard(p.scene)||!own(p,p.scene))return;
    const time=now(),day=onlineGiftDay(time);
    if(record(p.account,p.scene,day))return;
    const previous=time>=86400000?record(p.account,p.scene,onlineGiftDay(time-86400000)):null;
    run(`INSERT INTO ${calendar(p.scene)}(account,scene,day,streak) VALUES(?,?,?,?)`,p.account,p.scene,day,(previous?.streak??0)+1);
  }
  function view(p,scene,time){
    if(!isBoard(scene))fail(400,'SCENE_GIFT_INVALID','没有这个礼包');
    const day=onlineGiftDay(time),row=record(p.account,scene,day),inScene=own(p,scene);
    const paid=row?.receipt?JSON.parse(row.receipt):null,claimed=!!paid,streakDays=row?.streak??0;
    const expiresAt=activeTrial(p.account,time)?.expiresAt??null,gift=extra(p.account,scene,day);
    const bonus=gift?JSON.parse(gift.receipt):null;
    return {profile:p,serverTime:time,sceneGifts:{
      envoy:{expiresAt,claimed:!!bonus,claimId:bonus?.id??null,
        canClaim:!!row&&inScene&&expiresAt!==null&&!bonus,
        today:bonus?.items??envoyRewards(scene,streakDays),tomorrow:envoyRewards(scene,streakDays+1)},
      scene,day,timezone:'Asia/Shanghai',revision:claimed?2:row?1:0,streakDays,inScene,
      claimed,canClaim:!!row&&inScene&&!claimed,claimId:paid?.id??null,
      // Older saves paid just one wrench even on the third visit.
      today:paid?.items??rewards(scene,streakDays),tomorrow:rewards(scene,streakDays+1)
    }};
  }
  const getSceneGifts=(account,scene)=>view(requireProfile(account),scene,now());

  function claimSceneGift(account,scene,body,context){
    if(!isBoard(scene))fail(400,'SCENE_GIFT_INVALID','没有这个礼包');
    const premium=body?.tier==='envoy';
    const scoped=premium||scene===nursery;
    const allowed=['requestId','day',...(premium?['tier']:[]),...(scoped?['server']:[])];
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!allowed.includes(k))||
       scoped&&(!Number.isSafeInteger(body.server)||body.server<1))
      fail(400,'UNKNOWN_FIELD','礼包请求包含不允许修改的字段');
    const {requestId,day}=body;
    if(typeof requestId!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(requestId)||typeof day!=='string'||!/^\d{4}-\d\d-\d\d$/.test(day))
      fail(400,'SCENE_GIFT_REQUEST','请重新打开礼包面板');
    return transaction(()=>{
      const p=requireProfile(account),time=now();
      if(scoped){
        const live=context?.sessionId&&getLiveActor(account,context);
        if(!own(p,scene)||!live||live.scene!==scene||p.server!==body.server||live.server!==p.server||
          (scene===nursery?live.owner!==account:live.owner&&live.owner!==account)||p.visitTeamId||live.teamId)
          fail(409,'SCENE_GIFT_ENTRY','请先回到自己的'+roomName(scene)+'并等候场景连接。');
      }
      const prior=one(`SELECT scene,day,receipt,0 AS envoy FROM scene_gift_days WHERE account=? AND request_id=?
        UNION ALL SELECT scene,day,receipt,0 AS envoy FROM spirit_gift_days WHERE account=? AND request_id=?
        UNION ALL SELECT scene,day,receipt,1 AS envoy FROM scene_envoy_gifts WHERE account=? AND request_id=?`,
        p.account,requestId,p.account,requestId,p.account,requestId);
      if(prior){
        if(prior.scene!==scene||prior.day!==day||!!prior.envoy!==premium||
           scoped&&JSON.parse(prior.receipt).server!==body.server)fail(409,'SCENE_GIFT_CONFLICT','操作编号已用于另一份礼包');
        return {...view(p,scene,time),receipt:JSON.parse(prior.receipt),replayed:true};
      }
      if(day!==onlineGiftDay(time))fail(409,'SCENE_GIFT_NEW_DAY','已跨天，请重新进入场景');
      const row=record(p.account,scene,day);
      if(!own(p,scene)||!row)fail(409,'SCENE_GIFT_ENTRY','请先进入自己的'+roomName(scene));
      if(premium?extra(p.account,scene,day):row.receipt)fail(409,'SCENE_GIFT_CLAIMED','这份礼包今天已领取');
      if(premium&&!activeTrial(p.account,time))fail(409,'SCENE_GIFT_ENVOY','当前没有生效的密使体验。');
      const items=(premium?envoyRewards:rewards)(scene,row.streak);
      const receipt={id:randomUUID(),requestId,scene,day,claimedAt:time,items,...(premium?{tier:'envoy'}:{}),...(scoped?{server:p.server}:{})};
      if(scene==='farm')for(const item of items)grantSignInSeeds(p.account,item,time);
      else if(scene===nursery){
        const data=spirit.read(p.account);
        grantMedicines(data,items.map(({id,quantity})=>({id,count:quantity})));
        spirit.write(p.account,data);
      }else grantGarageGift(p.account,items);
      persist(p);
      if(premium)run('INSERT INTO scene_envoy_gifts VALUES(?,?,?,?,?)',p.account,scene,day,requestId,JSON.stringify(receipt));
      else run(`UPDATE ${calendar(scene)} SET request_id=?,receipt=? WHERE account=? AND scene=? AND day=?`,requestId,JSON.stringify(receipt),p.account,scene,day);
      return {...view(p,scene,time),receipt,replayed:false};
    });
  }
  return {observeSceneEntry,sceneGiftProgress,getSceneGifts,claimSceneGift};
}
