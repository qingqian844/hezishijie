import {randomUUID,createHash} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {THEATER_STORIES} from './theater-catalog.mjs';

// The recording establishes an invitation affordance, not the old protocol.
export const THEATER_INVITE_RULES=Object.freeze({source:'local-theater-invite-v1',ttlMs:60000,maxPerMinute:5,maxPending:5,historyLimit:50,reservesRole:false});
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const uuid='[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
const invitationId=new RegExp('^theater-invite:'+uuid+'$'),roomId=new RegExp('^'+uuid+'$');
const fields={invite:['action','roomId','roleId','target','requestId'],accept:['action','invitationId','requestId'],reject:['action','invitationId','requestId'],cancel:['action','invitationId','requestId']};
function validate(body){
  if(!body||typeof body!=='object'||Array.isArray(body)||![Object.prototype,null].includes(Object.getPrototypeOf(body))||!Object.hasOwn(fields,body.action))fail(400,'THEATER_INVITE_ACTION','请选择有效的邀请操作');
  if(Object.keys(body).some(key=>!fields[body.action].includes(key)))fail(400,'UNKNOWN_FIELD','邀请包含不允许的字段');
  if(typeof body.requestId!=='string'||! /^[A-Za-z0-9_-]{8,80}$/.test(body.requestId))fail(400,'THEATER_INVITE_REQUEST','邀请请求编号无效');
  if(body.action==='invite'){
    if(typeof body.roomId!=='string'||!roomId.test(body.roomId)||typeof body.roleId!=='string'||body.roleId.length>40)fail(400,'THEATER_INVITE_ROOM','请选择当前演出里的空角');
    requireAccount(body.target);
  }else if(typeof body.invitationId!=='string'||!invitationId.test(body.invitationId))fail(400,'THEATER_INVITE_ID','请选择自己的邀请');
  return createHash('sha256').update(JSON.stringify(body.action==='invite'?[body.action,body.roomId,body.roleId,body.target]:[body.action,body.invitationId])).digest('hex');
}

export function createTheaterInviteStore({db,one,run,transaction,now=Date.now,requireProfile,persist,resolveVisit,shared,hasSoloActive=()=>false,theaterState}){
  db.exec(`CREATE TABLE IF NOT EXISTS theater_invitations(id TEXT PRIMARY KEY,sender TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,recipient TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,owner TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 120),room_id TEXT NOT NULL REFERENCES theater_rooms(id) ON DELETE CASCADE,story_id TEXT NOT NULL,role_id TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN('pending','accepted','rejected','cancelled','expired','invalidated')),created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,source TEXT NOT NULL,accepted_at INTEGER,CHECK(sender<>recipient),CHECK(expires_at>created_at)) STRICT;
    CREATE INDEX IF NOT EXISTS theater_invite_incoming ON theater_invitations(recipient,created_at);
    CREATE INDEX IF NOT EXISTS theater_invite_outgoing ON theater_invitations(sender,created_at);
    CREATE TABLE IF NOT EXISTS theater_invitation_actions(id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,body_hash TEXT NOT NULL,invitation_id TEXT NOT NULL REFERENCES theater_invitations(id) ON DELETE CASCADE,action TEXT NOT NULL CHECK(action IN('invite','accept','reject','cancel')),created_at INTEGER NOT NULL,UNIQUE(account,request_id)) STRICT;
    CREATE TABLE IF NOT EXISTS theater_invitation_versions(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,revision INTEGER NOT NULL CHECK(revision>=0)) STRICT;`);
  const all=(sql,...args)=>db.prepare(sql).all(...args);
  const identity=account=>{const p=requireProfile(account);return {account:p.account,name:p.name};};
  const rowFor=id=>one('SELECT * FROM theater_invitations WHERE id=?',id);
  const member=account=>one('SELECT * FROM theater_room_members WHERE account=? AND left_at IS NULL',account);
  function friend(a,b){
    const [low,high]=a<b?[a,b]:[b,a];
    if(a===b||!one('SELECT 1 FROM friendships WHERE account_low=? AND account_high=?',low,high)||one('SELECT 1 FROM social_blocks WHERE (actor=? AND target=?) OR (actor=? AND target=?)',a,b,b,a))fail(403,'THEATER_INVITE_FRIEND','只能邀请已同意且未屏蔽的好友');
  }
  function visit(account,owner){
    if(account!==owner)friend(account,owner);
    if(!resolveVisit&&account!==owner)fail(403,'VISIT_FORBIDDEN','当前没有院子访问许可');
    const resolved=resolveVisit?.(account,owner,'home');
    if(resolved&&resolved.ownerAccount!==owner)fail(403,'VISIT_FORBIDDEN','院子访问许可已经变化');
  }
  function eligible(row,time){
    if(row.source!==THEATER_INVITE_RULES.source||time>=row.expires_at)fail(409,'THEATER_INVITE_EXPIRED','邀请已经失效，请重新邀请');
    const room=one('SELECT * FROM theater_rooms WHERE id=?',row.room_id);
    if(!room||room.phase!=='lobby'||room.server!==row.server||room.owner!==row.owner||room.story_id!==row.story_id)fail(409,'THEATER_INVITE_UNAVAILABLE','这场演出已变化，请重新邀请');
    const story=THEATER_STORIES.find(story=>story.id===row.story_id);
    if(!story?.roles.some(role=>role.id===row.role_id))fail(409,'THEATER_INVITE_UNAVAILABLE','这个角色已变化');
    const sender=requireProfile(row.sender),recipient=requireProfile(row.recipient),actor=member(row.sender);
    const senderOwner=sender.scene==='story1act1'?sender.account:(sender.visitOwner||sender.account);
    if(!actor||actor.room_id!==room.id||!['home','homeEarly','story1act1'].includes(sender.scene)||senderOwner!==room.owner||sender.server!==room.server)fail(409,'THEATER_INVITE_UNAVAILABLE','邀请者已离开这场演出');
    if(recipient.server!==room.server)fail(409,'THEATER_INVITE_SERVER','请在同一个站台接受邀请');
    friend(row.sender,row.recipient);visit(row.sender,room.owner);visit(row.recipient,room.owner);
    if(hasSoloActive(row.recipient)||shared.active(row.recipient))fail(409,'THEATER_BUSY','请先退出自己当前的演出');
    if(one('SELECT 1 FROM theater_room_members WHERE room_id=? AND role_id=? AND left_at IS NULL',room.id,row.role_id))fail(409,'THEATER_ROLE_TAKEN','这个角色已经有小盒子扮演了');
    return room;
  }
  function bump(row){for(const account of new Set([row.sender,row.recipient]))run('INSERT INTO theater_invitation_versions VALUES(?,1) ON CONFLICT(account) DO UPDATE SET revision=revision+1',account);}
  function terminal(row,status,time){run("UPDATE theater_invitations SET status=?,updated_at=? WHERE id=? AND status='pending'",status,time,row.id);bump(row);}
  function sweep(account,time){
    shared.sweep(time);
    for(const row of all("SELECT * FROM theater_invitations WHERE status='pending' AND (sender=? OR recipient=?)",account,account)){
      if(time>=row.expires_at){terminal(row,'expired',time);continue;}
      try{eligible(row,time);}catch(error){if(!(error instanceof ApiError))throw error;terminal(row,'invalidated',time);}
    }
  }
  function publicInvitation(row){
    const story=THEATER_STORIES.find(story=>story.id===row.story_id),role=story?.roles.find(role=>role.id===row.role_id);
    return {id:row.id,sender:identity(row.sender),recipient:identity(row.recipient),owner:identity(row.owner),server:row.server,roomId:row.room_id,storyId:row.story_id,storyTitle:story?.title||'',roleId:row.role_id,roleName:role?.name||'',status:row.status,createdAt:row.created_at,expiresAt:row.expires_at};
  }
  function response(account,time,extra={},includeTheater=false){
    const theater=includeTheater?theaterState(account,time):null,profile=requireProfile(account);
    return {profile,serverTime:time,invitations:{owner:identity(account),revision:one('SELECT revision FROM theater_invitation_versions WHERE account=?',account)?.revision||0,incoming:all('SELECT * FROM theater_invitations WHERE recipient=? ORDER BY created_at DESC,id DESC LIMIT ?',account,THEATER_INVITE_RULES.historyLimit).map(publicInvitation),outgoing:all('SELECT * FROM theater_invitations WHERE sender=? ORDER BY created_at DESC,id DESC LIMIT ?',account,THEATER_INVITE_RULES.historyLimit).map(publicInvitation),rules:THEATER_INVITE_RULES},...(includeTheater?{theater}:{}),...extra};
  }
  function getTheaterInvitations(account){return transaction(()=>{requireProfile(account);const time=now();sweep(account,time);return response(account,time);});}
  function theaterInvitationAction(account,body){
    const hash=validate(body);
    return transaction(()=>{
      requireProfile(account);const time=now();sweep(account,time);
      const previous=one('SELECT * FROM theater_invitation_actions WHERE account=? AND request_id=?',account,body.requestId);
      if(previous){
        if(previous.body_hash!==hash)fail(409,'THEATER_INVITE_REQUEST_CONFLICT','这个请求编号已经用于其他邀请操作');
        const row=rowFor(previous.invitation_id);return response(account,time,{invitation:publicInvitation(row),requestId:body.requestId,receiptId:previous.id,replayed:true,message:'这次邀请操作已经处理',notifyAccounts:[]},previous.action==='accept');
      }
      let row,changed=true;
      if(body.action==='invite'){
        if(account===body.target)fail(400,'THEATER_INVITE_SELF','请邀请另一位好友');
        const room=one('SELECT * FROM theater_rooms WHERE id=?',body.roomId);if(!room)fail(404,'THEATER_ROOM_NOT_FOUND','没有找到自己的演出房间');
        row={sender:account,recipient:body.target,owner:room.owner,server:room.server,room_id:room.id,story_id:room.story_id,role_id:body.roleId,source:THEATER_INVITE_RULES.source,expires_at:time+THEATER_INVITE_RULES.ttlMs};eligible(row,time);
        if(one("SELECT 1 FROM theater_invitations WHERE sender=? AND recipient=? AND room_id=? AND status='pending' AND expires_at>?",account,body.target,room.id,time))fail(409,'THEATER_INVITE_PENDING','已经邀请这位好友，请等对方处理');
        if(one('SELECT COUNT(*) AS n FROM theater_invitations WHERE sender=? AND created_at>?',account,time-60000).n>=THEATER_INVITE_RULES.maxPerMinute||one("SELECT COUNT(*) AS n FROM theater_invitations WHERE sender=? AND status='pending' AND expires_at>?",account,time).n>=THEATER_INVITE_RULES.maxPending)fail(429,'THEATER_INVITE_RATE','邀请太快了，请稍后再试');
        const id='theater-invite:'+randomUUID();run("INSERT INTO theater_invitations VALUES(?,?,?,?,?,?,?,?,'pending',?,?,?,?,NULL)",id,account,body.target,room.owner,room.server,room.id,room.story_id,body.roleId,time,time+THEATER_INVITE_RULES.ttlMs,time,THEATER_INVITE_RULES.source);
        row=rowFor(id);bump(row);
      }else{
        row=rowFor(body.invitationId);
        const permitted=body.action==='cancel'?row?.sender===account:row?.recipient===account;
        if(!permitted)fail(404,'THEATER_INVITE_NOT_FOUND','没有找到自己的邀请');
        const wanted={accept:'accepted',reject:'rejected',cancel:'cancelled'}[body.action];
        if(row.status!==wanted){
          if(row.status!=='pending')fail(409,'THEATER_INVITE_HANDLED','邀请已经处理或失效');
          if(body.action==='accept'){
            eligible(row,time);const profile=requireProfile(account);
            // Position and membership commit together; no role is reserved by send.
            profile.scene='home';profile.visitOwner=row.owner===account?'':row.owner;delete profile.visitTeamId;profile.x=790;profile.y=425;
            persist(profile);shared.joinInvitation(account,row,time);
            run("UPDATE theater_invitations SET status='accepted',accepted_at=?,updated_at=? WHERE id=?",time,time,row.id);bump(row);
          }else terminal(row,wanted,time);
          row=rowFor(row.id);
        }else changed=false;
      }
      const receiptId='theater-invite-receipt:'+randomUUID();run('INSERT INTO theater_invitation_actions VALUES(?,?,?,?,?,?,?)',receiptId,account,body.requestId,hash,row.id,body.action,time);
      return response(account,time,{invitation:publicInvitation(row),requestId:body.requestId,receiptId,replayed:!changed,message:changed?{invite:'邀请已经发给好友',accept:'已接受邀请，进入这场演出',reject:'已谢绝邀请',cancel:'邀请已撤回'}[body.action]:'这次邀请操作已经处理',notifyAccounts:changed?[row.sender,row.recipient]:[]},body.action==='accept');
    });
  }
  return {getTheaterInvitations,theaterInvitationAction};
}
