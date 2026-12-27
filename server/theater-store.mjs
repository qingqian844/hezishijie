import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {THEATER_STORIES,THEATER_RULES,theaterCatalog} from './theater-catalog.mjs';
import {createSharedTheaterStore,isSharedTheaterAction} from './theater-shared-store.mjs';
import {createTheaterInviteStore} from './theater-invite-store.mjs';
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const storyFor=id=>THEATER_STORIES.find(s=>s.id===id)||fail(404,'THEATER_STORY_NOT_FOUND','没有找到这个故事');
const only=(body,allowed)=>{if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!allowed.includes(k)))fail(400,'UNKNOWN_FIELD','请求包含不允许修改的字段');};
const cuesFor=story=>story.acts.flatMap((act,actIndex)=>act.cues.map(cue=>({...cue,act:actIndex,sceneId:act.sceneId})));
export function createTheaterStore({otterHooks,db,one,run,transaction,now=Date.now,requireProfile,persist,missionHooks={},resolveVisit,projectFollowingSpirit}){
  db.exec(`CREATE TABLE IF NOT EXISTS theater_sessions(id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,story_id TEXT NOT NULL,role_id TEXT NOT NULL,cue_index INTEGER NOT NULL CHECK(cue_index>=0),started_at INTEGER NOT NULL,ready_at INTEGER NOT NULL,status TEXT NOT NULL CHECK(status IN('performing','completed','cancelled')),ended_at INTEGER,receipt_id TEXT) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS theater_one_active ON theater_sessions(account) WHERE status='performing';
    CREATE INDEX IF NOT EXISTS theater_owner_history ON theater_sessions(account,started_at);`);
  const activeFor=account=>one("SELECT * FROM theater_sessions WHERE account=? AND status='performing'",account);
  const shared=createSharedTheaterStore({otterHooks,db,one,run,transaction,now,requireProfile,persist,missionHooks,resolveVisit,projectFollowingSpirit,hasSoloActive:account=>!!activeFor(account)});
  const requireStage=profile=>{if(!['home','homeEarly','story1act1'].includes(profile.scene))fail(409,'THEATER_SCENE','请先到小家院子的百盒汇剧场');};
  function sessionView(row,time){if(!row)return null;const story=storyFor(row.story_id),cues=cuesFor(story),cue=cues[row.cue_index];return {id:row.id,storyId:row.story_id,roleId:row.role_id,cueIndex:row.cue_index,totalCues:cues.length,act:cue?.act??story.acts.length-1,cue:cue||null,startedAt:row.started_at,readyAt:row.ready_at,ready:time>=row.ready_at,status:row.status,receiptId:row.receipt_id};}
  function response(profile,time,extra={},roomState={}){return {profile,theater:{owner:{account:profile.account,name:profile.name},active:sessionView(activeFor(profile.account),time),...roomState},serverTime:time,...extra};}
  function getTheater(account){return transaction(()=>{requireProfile(account);const time=now(),roomState=shared.view(account,time);return response(requireProfile(account),time,{},roomState);});}
  function theaterAction(account,body){
    if(body&&typeof body==='object'&&isSharedTheaterAction(body.action))return transaction(()=>{requireProfile(account);const time=now(),extra=shared.mutate(account,body,time),roomState=shared.view(account,time);return response(requireProfile(account),time,extra,roomState);});
    const fields={start:['action','storyId','roleId'],advance:['action','sessionId','cueId'],finish:['action','sessionId'],stop:['action','sessionId']};only(body,['action','storyId','roleId','sessionId','cueId']);if(!Object.hasOwn(fields,body.action))fail(400,'THEATER_ACTION','请选择有效的剧场操作');only(body,fields[body.action]);
    return transaction(()=>{
      const time=now();requireProfile(account);shared.view(account,time);const profile=requireProfile(account);
      if(body.action==='start'){
        requireStage(profile);const story=storyFor(body.storyId);if(!story.roles.some(r=>r.id===body.roleId))fail(400,'THEATER_ROLE','请选择故事里的角色');
        if(shared.active(account))fail(409,'THEATER_BUSY','请先退出当前演出房间');
        const active=activeFor(account);if(active){if(active.story_id!==story.id||active.role_id!==body.roleId)fail(409,'THEATER_BUSY','请先完成或退出当前演出');return response(profile,time,{session:sessionView(active,time),replayed:true,message:'继续当前演出'});}
        const id=randomUUID(),cue=cuesFor(story)[0];run('INSERT INTO theater_sessions VALUES(?,?,?,?,?,?,?,?,NULL,NULL)',id,account,story.id,body.roleId,0,time,time+cue.durationMs,'performing');
        otterHooks?.show(account,story.id,id);
        persist(profile);return response(profile,time,{session:sessionView(activeFor(account),time),message:'演出开始了'});
      }
      if(typeof body.sessionId!=='string'||body.sessionId.length>80)fail(400,'THEATER_SESSION','请选择自己的演出记录');const row=one('SELECT * FROM theater_sessions WHERE id=? AND account=?',body.sessionId,account);if(!row)fail(404,'THEATER_SESSION_NOT_FOUND','没有找到自己的演出记录');
      if(body.action==='stop'){
        if(row.status==='completed')return response(profile,time,{replayed:true,session:sessionView(row,time),message:'这场演出已经谢幕'});
        if(row.status==='cancelled')return response(profile,time,{replayed:true,message:'已退出演出'});
        run("UPDATE theater_sessions SET status='cancelled',ended_at=? WHERE id=?",time,row.id);persist(profile);return response(profile,time,{message:'已退出演出'});
      }
      if(row.status==='cancelled')fail(409,'THEATER_CANCELLED','演出已经退出，请重新开始');
      if(row.status==='completed'){
        if(body.action==='finish')return response(profile,time,{session:sessionView(row,time),replayed:true,receiptId:row.receipt_id,message:'这场演出已经谢幕'});
        fail(409,'THEATER_COMPLETED','这场演出已经谢幕');
      }
      requireStage(profile);const cues=cuesFor(storyFor(row.story_id)),cue=cues[row.cue_index];
      if(body.action==='advance'){
        if(!cue||body.cueId!==cue.id)fail(409,'THEATER_CUE','台词进度已经变化，请重新读取');if(time<row.ready_at)fail(409,'THEATER_NOT_READY','请等这句台词演完');
        otterHooks?.cue(profile,row.id);
        const next=row.cue_index+1;run('UPDATE theater_sessions SET cue_index=?,ready_at=? WHERE id=?',next,time+(cues[next]?.durationMs??THEATER_RULES.cueDurationMs),row.id);persist(profile);return response(profile,time,{message:cue.roleId===row.role_id?'你的台词演完了':'继续演出'});
      }
      if(cue)fail(409,'THEATER_INCOMPLETE','请演完全部幕次后再谢幕');if(time<row.ready_at)fail(409,'THEATER_NOT_READY','请等谢幕准备完成');
      const receiptId=randomUUID();run("UPDATE theater_sessions SET status='completed',ended_at=?,receipt_id=? WHERE id=?",time,receiptId,row.id);
      otterHooks?.show(account,row.story_id,row.id,true);
      missionHooks.gameSettled?.(profile,{gameId:'theater',roundId:receiptId,score:cues.length,completed:true});persist(profile);
      const finished=one('SELECT * FROM theater_sessions WHERE id=?',row.id);return response(profile,time,{session:sessionView(finished,time),receiptId:receiptId,message:'演出完成，谢谢你的参与！'});
    });
  }
  const invitations=createTheaterInviteStore({db,one,run,transaction,now,requireProfile,persist,resolveVisit,shared,hasSoloActive:account=>!!activeFor(account),theaterState:(account,time)=>{const state=shared.view(account,time),profile=requireProfile(account);return {owner:{account:profile.account,name:profile.name},active:sessionView(activeFor(account),time),...state};}});
  return {theaterCatalog,getTheater,theaterAction,...invitations};
}
