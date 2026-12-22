// Friendly practice is against a projection of a host's public training
// partner. Only the visitor's existing single-player fight consumes HP/MP.
import {ApiError} from './auth.mjs';
import {spiritStats} from './spirit-catalog.mjs';
import {displaySlots} from './spirit-visits.mjs';
import {requireNursery} from './spirit-challenge.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
export function createFriendPractice({unity,visits,uuid,getLiveActor,now}){
  function options(profile,data,time){
    const account=profile.account;
    if(!unity||!visits||profile.scene!=='spiritRoom')return {};
    if(profile.visitOwner&&profile.visitOwner!==account){
      try{return {practiceRivals:visits.spiritDisplayFor(account,profile.visitOwner).filter(r=>r.challenge)};}
      catch(error){if(error.status===403||error.status===404)return {practiceRivals:[]};throw error;}
    }
    if(!data.training.length||profile.visitOwner!==account)return {};
    const week=unity.period('friendship',time);
    if(week===null)return {};
    const door=visits.spiritDoor(account);
    const slots=displaySlots(profile).map(row=>row.instanceId);
    const remaining=Object.fromEntries(slots.map(id=>[id,visits.practiceRemaining(account,id,time)]));
    return {practice:{week,door:door.revision,enabled:door.enabled,slots,remaining}};
  }

  // Training owes its owner XP until collected, including after the short
  // timer ends. Sharing it is optional and never extends the timer.
  function share(profile,data,session,body){
    const {account,server}=profile;
    requireNursery(profile,session?.sessionId&&getLiveActor(account,session),server);
    if(typeof body.instanceId!=='string'||!Number.isSafeInteger(body.startedAt)||typeof body.enabled!=='boolean'||
       !Number.isSafeInteger(body.week)||!Number.isSafeInteger(body.door)||
       !(body.previous===null||typeof body.previous==='string'))
      fail(400,'PRACTICE_FIELDS','请重新选择正在培养的精灵。');
    const time=now();
    if(unity?.period('friendship',time)==null)fail(409,'PRACTICE_TIME','请在周四或周五开放陪练。');
    const {practice}=options(profile,data,time);
    if(!practice)fail(409,'PRACTICE_CHANGED','培养进度已变化，请重新选择。');
    if(!practice.enabled)fail(409,'PRACTICE_DOOR','请先在自己小屋的拜访簿中开放拜访。');
    const task=data.training.find(row=>row.instanceId===body.instanceId&&row.startedAt===body.startedAt);
    if(!task||!practice.slots.includes(body.instanceId)||practice.week!==body.week||practice.door!==body.door)
      fail(409,'PRACTICE_CHANGED','展台或培养进度已变化，请重新选择。');
    const old=task.practice;
    const current=old?.week===practice.week&&old.door===practice.door?old.id:null;
    if(current!==body.previous||!!current===body.enabled)fail(409,'PRACTICE_CHANGED','陪练状态已经变化，请刷新。');
    if(!body.enabled){delete task.practice;return '已停止陪练';}
    task.practice={week:practice.week,door:practice.door,id:uuid()};
    return '已在好友展台开放陪练，领取经验后结束';
  }

  function check(profile,session,source,time,opening=false){
    const {account,server}=profile,{owner,challenge}=source;
    const actor=session?.sessionId&&getLiveActor(account,session);
    if(!actor||actor.scene!=='spiritRoom'||profile.scene!=='spiritRoom'||actor.server!==server||
       source.server!==server||profile.visitOwner!==owner||actor.owner!==owner||owner===account||
       actor.teamId!=null||profile.visitTeamId!=null)
      fail(409,'PRACTICE_ROOM','请到原站台的好友精灵小屋再挑战。');
    if(actor.spiritInteraction)fail(409,'SPIRIT_BUSY','请先结束精灵互动。');
    const week=unity?.slot(account,'friendship',time);
    if(week==null||week!==source.week)fail(409,'PRACTICE_TIME','请在报名后，于周四或周五参加友谊PK赛。');
    return visits.practiceRival(account,owner,source.approval??challenge,time,opening);
  }
  function open(profile,session,row,body,time){
    if(typeof body.owner!=='string'||!/^[1-9]\d{6}$/.test(body.owner)||typeof body.challenge!=='string'||
       !body.challenge||body.challenge.length>80)fail(400,'PRACTICE_FIELDS','请选择展台上的陪练精灵。');
    if(row.location!=='bag')fail(409,'SPIRIT_NOT_IN_BAG','请选择自己背包里的精灵。');
    const friendship={owner:body.owner,challenge:body.challenge,week:unity?.slot(profile.account,'friendship',time),server:profile.server};
    const entry=check(profile,session,friendship,time,true);
    const {id,name,level,evolution,appearance}=entry.rival;
    Object.assign(friendship,{approval:entry.id,day:entry.day,attempt:entry.attempt});
    const stats=spiritStats(id,level,evolution);
    return {friendship,enemy:{id,name,level,evolution,...(appearance&&{appearance}),stats,hp:stats.maxHp,mp:stats.maxMp}};
  }
  function win(account,fight,gain){
    if(fight.endedAt<fight.startedAt||unity.slot(account,'friendship',fight.endedAt)!==fight.friendship.week)return;
    const sports=unity.award(account,'friendship',fight.fightId,fight.endedAt,10);
    // Only starts that actually consumed a slot earn practice XP. Older
    // in-flight Olympic matches keep the original ring-only outcome.
    fight.reward=fight.friendship.attempt?{sports,xp:50,levels:gain(50)}:{sports};
  }
  return {options,share,open,check,win};
}
