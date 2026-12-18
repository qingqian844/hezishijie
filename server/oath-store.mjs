import {createHash,randomUUID} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {publicOutfit} from './transport-rules.mjs';
import {OATH_RULES as R,oathCatalog,oathProtectedUntil} from './oath-catalog.mjs';
import {createOathRewards} from './oath-rewards.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const pair=(a,b)=>a<b?[a,b]:[b,a];
const actionKeys=Object.freeze({create:[],claimExperience:['groupId','giftId'],invite:['lobbyId','recipient'],join:['invitationId'],decline:['invitationId'],ready:['lobbyId'],leaveLobby:['lobbyId'],form:['lobbyId'],rename:['groupId','name'],buyToken:['quantity'],dissolve:['groupId','useToken']});
function id(value){if(typeof value!=='string'||! /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value))fail(400,'INVALID_OATH_ID','结义记录编号无效');return value.toLowerCase();}
function nonce(value){if(typeof value!=='string'||! /^[A-Za-z0-9_-]{8,80}$/.test(value))fail(400,'INVALID_OATH_REQUEST','操作编号无效，请重试');return value;}
function groupName(value){
  if(typeof value!=='string'||value.length>128||/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(value))fail(400,'INVALID_OATH_NAME','结义名须为1至12个字');
  const name=value.trim(),points=Array.from(name);if(!points.length||points.length>R.nameMaxLength||points.some(p=>p.length===1&&/[\ud800-\udfff]/.test(p)))fail(400,'INVALID_OATH_NAME','结义名须为1至12个字');return name;
}
function normalize(body){
  if(!body||typeof body!=='object'||Array.isArray(body)||!Object.hasOwn(actionKeys,body.action))fail(400,'INVALID_OATH_ACTION','结义操作无效');
  if(Object.keys(body).some(key=>!['action','requestId',...actionKeys[body.action]].includes(key)))fail(400,'UNKNOWN_FIELD','结义请求包含不允许修改的字段');
  const result={action:body.action};
  for(const key of actionKeys[body.action]){
    if(key.endsWith('Id'))result[key]=id(body[key]);
    else if(key==='recipient')result[key]=requireAccount(body[key]);
    else if(key==='name')result[key]=groupName(body[key]);
    else if(key==='quantity'){const quantity=body[key]??1;if(!Number.isSafeInteger(quantity)||quantity<1||quantity>R.maxQuantity)fail(400,'INVALID_OATH_QUANTITY','购买数量须为1至99的整数');result[key]=quantity;}
    else {if(body[key]!==undefined&&typeof body[key]!=='boolean')fail(400,'INVALID_OATH_CONFIRMATION','请确认是否使用令牌');result[key]=body[key]??false;}
  }
  return {requestId:nonce(body.requestId),data:result,hash:createHash('sha256').update(JSON.stringify(result)).digest('hex')};
}

/** Only session accounts enter these methods. Inject the shared synchronous
 * transaction/persist helpers; never expose mission hooks as client actions.
 * Notifications contain account IDs, not another member's private profile.
 */
export function createOathStore({db,one,run,transaction,now=Date.now,requireProfile,persist,missionHooks,grantXp,getPublicKunta=()=>null}){
  db.exec(`CREATE TABLE IF NOT EXISTS oath_lobbies(
    id TEXT PRIMARY KEY,host TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,server INTEGER NOT NULL CHECK(server>0),
    state TEXT NOT NULL CHECK(state IN ('waiting','formed','cancelled','expired')),created_at INTEGER NOT NULL CHECK(created_at>=0),
    expires_at INTEGER NOT NULL CHECK(expires_at=created_at+30000),ended_at INTEGER CHECK(ended_at IS NULL OR ended_at>=created_at)) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS oath_lobby_host ON oath_lobbies(host) WHERE state='waiting';
    CREATE TABLE IF NOT EXISTS oath_lobby_members(
    lobby_id TEXT NOT NULL REFERENCES oath_lobbies(id) ON DELETE CASCADE,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    slot INTEGER NOT NULL CHECK(slot BETWEEN 0 AND 2),ready INTEGER NOT NULL CHECK(ready IN (0,1)),joined_at INTEGER NOT NULL CHECK(joined_at>=0),
    left_at INTEGER CHECK(left_at IS NULL OR left_at>=joined_at),PRIMARY KEY(lobby_id,account)) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS oath_lobby_one_account ON oath_lobby_members(account) WHERE left_at IS NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS oath_lobby_one_slot ON oath_lobby_members(lobby_id,slot) WHERE left_at IS NULL;
    CREATE TABLE IF NOT EXISTS oath_invitations(
    id TEXT PRIMARY KEY,lobby_id TEXT NOT NULL REFERENCES oath_lobbies(id) ON DELETE CASCADE,
    sender TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,recipient TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    state TEXT NOT NULL CHECK(state IN ('pending','accepted','declined','cancelled','expired')),created_at INTEGER NOT NULL CHECK(created_at>=0),
    updated_at INTEGER NOT NULL CHECK(updated_at>=created_at),CHECK(sender<>recipient)) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS oath_one_pending_invite ON oath_invitations(lobby_id,recipient) WHERE state='pending';
    CREATE INDEX IF NOT EXISTS oath_invite_recipient ON oath_invitations(recipient,state);
    CREATE TABLE IF NOT EXISTS oath_groups(
    id TEXT PRIMARY KEY,lobby_id TEXT NOT NULL UNIQUE REFERENCES oath_lobbies(id),name TEXT NOT NULL CHECK(length(name)<=12),
    title TEXT NOT NULL,created_at INTEGER NOT NULL CHECK(created_at>=0),protected_until INTEGER NOT NULL CHECK(protected_until>created_at),
    active INTEGER NOT NULL CHECK(active IN (0,1)),dissolved_at INTEGER CHECK(dissolved_at IS NULL OR dissolved_at>=created_at)) STRICT;
    CREATE TABLE IF NOT EXISTS oath_group_members(
    group_id TEXT NOT NULL REFERENCES oath_groups(id) ON DELETE CASCADE,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    slot INTEGER NOT NULL CHECK(slot BETWEEN 0 AND 2),joined_at INTEGER NOT NULL CHECK(joined_at>=0),
    left_at INTEGER CHECK(left_at IS NULL OR left_at>=joined_at),PRIMARY KEY(group_id,account),UNIQUE(group_id,slot)) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS oath_group_one_account ON oath_group_members(account) WHERE left_at IS NULL;
    CREATE TABLE IF NOT EXISTS oath_action_receipts(
    id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
    action TEXT NOT NULL CHECK(action IN ('create','invite','join','decline','ready','leaveLobby','form','rename','buyToken','dissolve')),
    request_hash TEXT NOT NULL CHECK(length(request_hash)=64),detail TEXT NOT NULL CHECK(json_valid(detail)),
    created_at INTEGER NOT NULL CHECK(created_at>=0),UNIQUE(account,request_id)) STRICT;
    CREATE TABLE IF NOT EXISTS oath_formations(
    id TEXT PRIMARY KEY REFERENCES oath_action_receipts(id),group_id TEXT NOT NULL UNIQUE REFERENCES oath_groups(id),
    lobby_id TEXT NOT NULL UNIQUE REFERENCES oath_lobbies(id),host TEXT NOT NULL REFERENCES users(account),created_at INTEGER NOT NULL CHECK(created_at>=0)) STRICT;
    CREATE TABLE IF NOT EXISTS oath_token_purchases(
    id TEXT PRIMARY KEY REFERENCES oath_action_receipts(id),account TEXT NOT NULL REFERENCES users(account),item_id TEXT NOT NULL CHECK(item_id='12129'),
    quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 99),unit_price INTEGER NOT NULL CHECK(unit_price=5000),
    coins INTEGER NOT NULL CHECK(coins=quantity*unit_price),created_at INTEGER NOT NULL CHECK(created_at>=0)) STRICT;
    CREATE TABLE IF NOT EXISTS oath_dissolutions(
    id TEXT PRIMARY KEY REFERENCES oath_action_receipts(id),group_id TEXT NOT NULL UNIQUE REFERENCES oath_groups(id),account TEXT NOT NULL REFERENCES users(account),
    token_quantity INTEGER NOT NULL CHECK(token_quantity IN (0,1)),protected INTEGER NOT NULL CHECK(protected IN (0,1)),
    created_at INTEGER NOT NULL CHECK(created_at>=0),CHECK(protected=0 OR token_quantity=1)) STRICT;
    CREATE TABLE IF NOT EXISTS oath_titles(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,group_id TEXT NOT NULL REFERENCES oath_groups(id),title TEXT NOT NULL,
    granted_at INTEGER NOT NULL CHECK(granted_at>=0),updated_at INTEGER NOT NULL CHECK(updated_at>=granted_at),
    revoked_at INTEGER CHECK(revoked_at IS NULL OR revoked_at>=granted_at),PRIMARY KEY(account,group_id)) STRICT;
    CREATE TABLE IF NOT EXISTS oath_versions(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,revision INTEGER NOT NULL CHECK(revision BETWEEN 0 AND 9007199254740991)) STRICT;`);
  const all=(sql,...args)=>db.prepare(sql).all(...args);
  const memberRows=lobbyId=>all('SELECT * FROM oath_lobby_members WHERE lobby_id=? AND left_at IS NULL ORDER BY slot',lobbyId);
  const groupRows=groupId=>all('SELECT * FROM oath_group_members WHERE group_id=? AND left_at IS NULL ORDER BY slot',groupId);
  const myGroup=account=>one('SELECT g.* FROM oath_groups g JOIN oath_group_members m ON m.group_id=g.id WHERE m.account=? AND m.left_at IS NULL AND g.active=1',account);
  const myLobby=(account,time)=>one("SELECT l.* FROM oath_lobbies l JOIN oath_lobby_members m ON m.lobby_id=l.id WHERE m.account=? AND m.left_at IS NULL AND l.state='waiting' AND l.expires_at>?",account,time);
  const revision=account=>one('SELECT revision FROM oath_versions WHERE account=?',account)?.revision??0;
  function bump(accounts){for(const account of new Set(accounts)){if(revision(account)>=Number.MAX_SAFE_INTEGER)fail(409,'OATH_REVISION_LIMIT','结义状态版本已达到上限');run('INSERT INTO oath_versions VALUES(?,1) ON CONFLICT(account) DO UPDATE SET revision=revision+1',account);}}
  function clock(){const time=now();if(!Number.isSafeInteger(time)||time<0||!Number.isFinite(new Date(time).getTime()))fail(409,'OATH_TIME_INVALID','服务器时间无效');return time;}
  function profile(account){return requireProfile(requireAccount(account));}
  const identity=p=>{
    const {hat:cap,...colour}=publicOutfit(p);
    return {account:p.account,name:p.name,skin:p.skin,cap,...colour};
  };
  function friends(a,b){if(a===b)return false;const [low,high]=pair(a,b);return !!one('SELECT 1 FROM friendships WHERE account_low=? AND account_high=?',low,high)&&!one('SELECT 1 FROM social_blocks WHERE (actor=? AND target=?) OR (actor=? AND target=?)',a,b,b,a);}
  function atRanch(p,server=p.server){if(p.scene!==R.scene||p.visitOwner||p.server!==server)fail(403,'OATH_SCENE_REQUIRED','请在同一站台的牧场参与结义');}
  function available(account,time){if(myGroup(account))fail(409,'OATH_ALREADY_MEMBER','已经拥有结义关系，请先处理当前关系');if(myLobby(account,time))fail(409,'OATH_LOBBY_BUSY','已经加入了一个结义等待房间');}
  function validateFriends(accounts){for(let i=0;i<accounts.length;i++)for(let j=i+1;j<accounts.length;j++)if(!friends(accounts[i],accounts[j]))fail(403,'OATH_FRIENDS_REQUIRED','参与结义的三人须互为已接受且未屏蔽的好友');}
  function endLobby(lobby,time,state,notify){
    for(const row of memberRows(lobby.id))notify.add(row.account);
    for(const row of all("SELECT recipient FROM oath_invitations WHERE lobby_id=? AND state='pending'",lobby.id))notify.add(row.recipient);
    run('UPDATE oath_lobbies SET state=?,ended_at=? WHERE id=?',state,time,lobby.id);
    run('UPDATE oath_lobby_members SET left_at=? WHERE lobby_id=? AND left_at IS NULL',time,lobby.id);
    run("UPDATE oath_invitations SET state=?,updated_at=? WHERE lobby_id=? AND state='pending'",state==='expired'?'expired':'cancelled',time,lobby.id);
  }
  function expire(time){const changed=new Set();for(const lobby of all("SELECT * FROM oath_lobbies WHERE state='waiting' AND expires_at<=?",time))endLobby(lobby,time,'expired',changed);if(changed.size)bump(changed);}
  function needLobby(account,lobbyId,time,{host=false}={}){
    const lobby=one('SELECT * FROM oath_lobbies WHERE id=?',lobbyId);
    const member=one('SELECT * FROM oath_lobby_members WHERE lobby_id=? AND account=?',lobbyId,account);
    if(!lobby||!member)fail(403,'OATH_LOBBY_FORBIDDEN','你不属于这个结义等待房间');
    if(lobby.state!=='waiting'||time>=lobby.expires_at)fail(409,'OATH_LOBBY_EXPIRED','结义等待已结束，请重新发起');
    if(member.left_at!==null)fail(403,'OATH_LOBBY_FORBIDDEN','你已退出这个结义等待房间');
    if(host&&lobby.host!==account)fail(403,'OATH_HOST_REQUIRED','只有发起者可以邀请或发起结义');return lobby;
  }
  function needGroup(account,groupId){const group=myGroup(account);if(!group||group.id!==groupId)fail(403,'OATH_GROUP_FORBIDDEN','你不属于这个结义关系');return group;}
  function tokenCount(p){return (p.inventory?.items??[]).filter(row=>Array.isArray(row)&&String(row[1])===R.token.id).length;}
  function canForm(p,lobby,time){const rows=memberRows(lobby.id);if(!rows.some(row=>row.account===p.account)||rows.length!==3||rows.some(row=>!row.ready))return false;
    const ps=rows.map(row=>profile(row.account));return ps.every(other=>other.scene===R.scene&&!other.visitOwner&&other.server===lobby.server&&!myGroup(other.account))&&ps.every((other,i)=>ps.slice(i+1).every(next=>friends(other.account,next.account)))&&time<lobby.expires_at;
  }
  const gifts=createOathRewards({db,one,run,clock,myGroup,groupRows,bump,atRanch,needGroup,grantXp});
  function guardMember(account){
    const member=identity(profile(account)),guard=getPublicKunta(account);
    if(guard)member.guard={level:guard.level,avatar:guard.avatar,
      stamina:guard.stamina,strength:guard.strength,agility:guard.agility};
    return member;
  }
  function state(p,time){
    const group=myGroup(p.account),lobby=myLobby(p.account,time),tokenOwned=tokenCount(p),inRanch=p.scene===R.scene&&!p.visitOwner;
    const invitations=all("SELECT i.*,l.expires_at FROM oath_invitations i JOIN oath_lobbies l ON l.id=i.lobby_id WHERE i.recipient=? AND i.state='pending' AND l.state='waiting' AND l.expires_at>? ORDER BY i.created_at,i.id",p.account,time)
      .filter(row=>friends(p.account,row.sender)).map(row=>({id:row.id,lobbyId:row.lobby_id,host:identity(profile(row.sender)),expiresAt:row.expires_at}));
    const rows=lobby?memberRows(lobby.id):[],pending=lobby?one("SELECT count(*) AS n FROM oath_invitations WHERE lobby_id=? AND state='pending'",lobby.id).n:0;
    const candidates=inRanch&&!group?all('SELECT CASE WHEN account_low=? THEN account_high ELSE account_low END AS account FROM friendships WHERE account_low=? OR account_high=? ORDER BY account',p.account,p.account,p.account)
      .map(row=>profile(row.account)).filter(other=>friends(p.account,other.account)&&other.scene===R.scene&&!other.visitOwner&&other.server===p.server&&!myGroup(other.account)&&!myLobby(other.account,time)&&!one("SELECT 1 FROM oath_invitations WHERE lobby_id=? AND recipient=? AND state='pending'",lobby?.id??'',other.account))
      .filter(other=>rows.every(row=>friends(row.account,other.account))).map(identity):[];
    return {profile:p,serverTime:time,oath:{revision:revision(p.account),rules:R,tokenOwned,group:group?{id:group.id,lobbyId:group.lobby_id,name:group.name,title:group.title,createdAt:group.created_at,protectedUntil:group.protected_until,
      experienceGifts:gifts.pending(p.account,group.id),
      members:groupRows(group.id).map(row=>guardMember(row.account)),canRename:inRanch,canDissolve:inRanch&&(time>=group.protected_until||tokenOwned>0),requiresToken:time<group.protected_until}:null,
      lobby:lobby?{id:lobby.id,host:identity(profile(lobby.host)),expiresAt:lobby.expires_at,members:rows.map(row=>({...guardMember(row.account),ready:!!row.ready,slot:row.slot})),canInvite:inRanch&&p.server===lobby.server&&lobby.host===p.account&&rows.length+pending<3,
        canReady:inRanch&&p.server===lobby.server&&!rows.find(row=>row.account===p.account)?.ready,canForm:canForm(p,lobby,time)}:null,invitations,candidates}};
  }
  function getOaths(account){return transaction(()=>{const p=profile(account),time=clock();expire(time);return state(p,time);});}
  function oathAction(account,body){
    const {requestId,data,hash}=normalize(body);
    return transaction(()=>{
      let p=profile(account);const time=clock(),previous=one('SELECT * FROM oath_action_receipts WHERE account=? AND request_id=?',p.account,requestId);
      const previousClaim=gifts.prior(p.account,requestId);
      if(data.action==='claimExperience'&&!previous){
        const result=gifts.claim(p,data,requestId,previousClaim,time);
        return {...state(p,time),...result};
      }
      if(previousClaim||data.action==='claimExperience')fail(409,'OATH_REQUEST_CONFLICT','这个操作编号已经用于另一项操作');
      if(previous){if(previous.request_hash!==hash)fail(409,'OATH_REQUEST_CONFLICT','这个操作编号已经用于另一项操作');expire(time);const detail=JSON.parse(previous.detail),response=state(p,time);
        return {...response,receipt:{id:previous.id,requestId,action:previous.action,...detail},replayed:true,message:'已返回原操作结果',notifyAccounts:[],...(detail.formation&&response.oath.group?.id===detail.groupId?{formation:detail.formation}:{})};}
      // Deadline checks precede cleanup so an expired member gets a precise
      // rejection. A failed action does not leave expiry or evidence fragments.
      if(['ready','form','invite','leaveLobby'].includes(data.action))needLobby(p.account,data.lobbyId,time,{host:data.action==='invite'});
      if(!['decline','leaveLobby'].includes(data.action))atRanch(p);
      expire(time);
      const receiptId=randomUUID(),notify=new Set([p.account]),changed=new Map(),detail={};let message='操作已完成';
      run('INSERT INTO oath_action_receipts VALUES(?,?,?,?,?,?,?)',receiptId,p.account,requestId,data.action,hash,'{}',time);
      if(data.action==='create'){
        available(p.account,time);const lobbyId=randomUUID();run("INSERT INTO oath_lobbies VALUES(?,?,?,'waiting',?,?,NULL)",lobbyId,p.account,p.server,time,time+R.waitMs);run('INSERT INTO oath_lobby_members VALUES(?,?,0,0,?,NULL)',lobbyId,p.account,time);detail.lobbyId=lobbyId;message='等待你的朋友加入……';
      }else if(data.action==='invite'){
        const lobby=needLobby(p.account,data.lobbyId,time,{host:true}),other=profile(data.recipient),rows=memberRows(lobby.id);atRanch(other,lobby.server);available(other.account,time);validateFriends([...rows.map(row=>row.account),other.account]);
        if(one("SELECT 1 FROM oath_invitations WHERE lobby_id=? AND recipient=? AND state='pending'",lobby.id,other.account))fail(409,'OATH_ALREADY_INVITED','已邀请这位朋友，请等待答复');
        if(rows.length+one("SELECT count(*) AS n FROM oath_invitations WHERE lobby_id=? AND state='pending'",lobby.id).n>=3)fail(409,'OATH_LOBBY_FULL','三人结义名额已满');
        if(one("SELECT count(*) AS n FROM oath_invitations WHERE recipient=? AND state='pending'",other.account).n>=R.maxIncomingInvitations)fail(429,'OATH_INVITATION_LIMIT','这位朋友的待处理邀请已满');
        const invitationId=randomUUID();run("INSERT INTO oath_invitations VALUES(?,?,?,?,'pending',?,?)",invitationId,lobby.id,p.account,other.account,time,time);Object.assign(detail,{lobbyId:lobby.id,invitationId});notify.add(other.account);message='已邀请朋友加入';
      }else if(['join','decline'].includes(data.action)){
        const invitation=one('SELECT * FROM oath_invitations WHERE id=? AND recipient=?',data.invitationId,p.account);
        if(!invitation)fail(403,'OATH_INVITATION_FORBIDDEN','这条结义邀请不属于你');
        const lobby=one('SELECT * FROM oath_lobbies WHERE id=?',invitation.lobby_id);
        if(!lobby||lobby.state!=='waiting'||time>=lobby.expires_at)fail(409,'OATH_INVITATION_EXPIRED','这次结义邀请已过期');
        if(invitation.state!=='pending')fail(409,'OATH_INVITATION_HANDLED','这次结义邀请已经处理');
        if(data.action==='join'){
          atRanch(p,lobby.server);available(p.account,time);const rows=memberRows(lobby.id);if(rows.length>=3)fail(409,'OATH_LOBBY_FULL','三人结义名额已满');
          validateFriends([...rows.map(row=>row.account),p.account]);for(const row of rows)atRanch(profile(row.account),lobby.server);
          const slot=[0,1,2].find(value=>!rows.some(row=>row.slot===value));run('INSERT INTO oath_lobby_members VALUES(?,?,?,0,?,NULL) ON CONFLICT(lobby_id,account) DO UPDATE SET slot=excluded.slot,ready=0,joined_at=excluded.joined_at,left_at=NULL',lobby.id,p.account,slot,time);for(const row of rows)notify.add(row.account);
          for(const otherInvite of all("SELECT sender FROM oath_invitations WHERE recipient=? AND state='pending' AND id<>?",p.account,invitation.id))notify.add(otherInvite.sender);
          run("UPDATE oath_invitations SET state='cancelled',updated_at=? WHERE recipient=? AND state='pending' AND id<>?",time,p.account,invitation.id);message='已加入结义等待';
        }else message='已谢绝这次结义邀请';
        run('UPDATE oath_invitations SET state=?,updated_at=? WHERE id=?',data.action==='join'?'accepted':'declined',time,invitation.id);Object.assign(detail,{lobbyId:lobby.id,invitationId:invitation.id});notify.add(lobby.host);
      }else if(data.action==='ready'){
        const lobby=needLobby(p.account,data.lobbyId,time);atRanch(p,lobby.server);const rows=memberRows(lobby.id);validateFriends(rows.map(row=>row.account));
        run('UPDATE oath_lobby_members SET ready=1 WHERE lobby_id=? AND account=? AND left_at IS NULL',lobby.id,p.account);detail.lobbyId=lobby.id;for(const row of rows)notify.add(row.account);message='已确定结义';
      }else if(data.action==='leaveLobby'){
        const lobby=needLobby(p.account,data.lobbyId,time);detail.lobbyId=lobby.id;
        if(lobby.host===p.account)endLobby(lobby,time,'cancelled',notify);
        else {for(const row of memberRows(lobby.id))notify.add(row.account);run('UPDATE oath_lobby_members SET left_at=? WHERE lobby_id=? AND account=?',time,lobby.id,p.account);run("UPDATE oath_invitations SET state='cancelled',updated_at=? WHERE lobby_id=? AND recipient=? AND state='accepted'",time,lobby.id,p.account);}
        message='已退出结义等待';
      }else if(data.action==='form'){
        const lobby=needLobby(p.account,data.lobbyId,time),rows=memberRows(lobby.id);
        if(rows.length!==3||rows.some(row=>!row.ready))fail(409,'OATH_NOT_READY','需要三位真实朋友各自确认结义');
        const ps=rows.map(row=>profile(row.account));validateFriends(ps.map(other=>other.account));for(const other of ps){atRanch(other,lobby.server);if(myGroup(other.account))fail(409,'OATH_ALREADY_MEMBER','一位参与者已有其他结义关系');}
        const groupId=randomUUID(),protectedUntil=oathProtectedUntil(time),title=R.source.initialTitle;run('INSERT INTO oath_groups VALUES(?,?,?, ?,?,?,1,NULL)',groupId,lobby.id,'',title,time,protectedUntil);
        for(const row of rows){run('INSERT INTO oath_group_members VALUES(?,?,?,?,NULL)',groupId,row.account,row.slot,time);run('INSERT INTO oath_titles VALUES(?,?,?,?,?,NULL)',row.account,groupId,title,time,time);}
        run('INSERT INTO oath_formations VALUES(?,?,?,?,?)',receiptId,groupId,lobby.id,lobby.host,time);endLobby(lobby,time,'formed',notify);
        for(const other of ps){other.oath={groupId,name:'',title,protectedUntil};changed.set(other.account,other);}
        Object.assign(detail,{groupId,lobbyId:lobby.id,formation:{receiptId,groupId,createdAt:time}});message='结义成功，获得桃园结义称号';
      }else if(data.action==='rename'){
        const group=needGroup(p.account,data.groupId),title=R.source.renamedTitlePrefix+data.name;run('UPDATE oath_groups SET name=?,title=? WHERE id=?',data.name,title,group.id);
        for(const row of groupRows(group.id)){const other=row.account===p.account?p:profile(row.account);other.oath={equipped:other.oath?.groupId===group.id&&other.oath.equipped===true,groupId:group.id,name:data.name,title,protectedUntil:group.protected_until};changed.set(other.account,other);notify.add(row.account);run('UPDATE oath_titles SET title=?,updated_at=? WHERE account=? AND group_id=? AND revoked_at IS NULL',title,time,row.account,group.id);}
        detail.groupId=group.id;message='结义名已保存，三位成员称号已同步';
      }else if(data.action==='buyToken'){
        if(!myGroup(p.account))fail(409,'OATH_NOT_MEMBER','请先建立结义关系');p.inventory.items??=[];
        if(p.inventory.items.length+data.quantity>R.maxItems||tokenCount(p)+data.quantity>R.maxTokens)fail(409,'OATH_INVENTORY_FULL','道具背包或令牌数量已达上限');
        const cost=R.token.price*data.quantity;if(!Number.isSafeInteger(p.coins)||p.coins<cost)fail(409,'INSUFFICIENT_FUNDS','盒币不足，割袍断义令牌每枚需要5000盒币');
        p.coins-=cost;for(let i=0;i<data.quantity;i++)p.inventory.items.push([R.token.name,R.token.id,3]);changed.set(p.account,p);Object.assign(detail,{cost,item:{id:R.token.id,name:R.token.name,quantity:data.quantity}});message=`已花费${cost}盒币购买${data.quantity}枚割袍断义令牌`;
        run('INSERT INTO oath_token_purchases VALUES(?,?,?,?,?,?,?)',receiptId,p.account,R.token.id,data.quantity,R.token.price,cost,time);
      }else{
        const group=needGroup(p.account,data.groupId),protectedNow=time<group.protected_until;
        if(protectedNow&&!data.useToken)fail(409,'OATH_TOKEN_REQUIRED','三个月保护期内解除关系需要割袍断义令牌');
        if(data.useToken){const index=p.inventory?.items?.findIndex(row=>Array.isArray(row)&&String(row[1])===R.token.id)??-1;if(index<0)fail(409,'OATH_TOKEN_REQUIRED','你没有割袍断义令牌，请先购买');p.inventory.items.splice(index,1);detail.consumed={id:R.token.id,name:R.token.name,quantity:1};}
        for(const row of groupRows(group.id)){const other=row.account===p.account?p:profile(row.account);if(other.oath?.groupId===group.id)delete other.oath;changed.set(other.account,other);notify.add(row.account);}
        run('UPDATE oath_groups SET active=0,dissolved_at=? WHERE id=?',time,group.id);run('UPDATE oath_group_members SET left_at=? WHERE group_id=? AND left_at IS NULL',time,group.id);run('UPDATE oath_titles SET revoked_at=?,updated_at=? WHERE group_id=? AND revoked_at IS NULL',time,time,group.id);detail.groupId=group.id;message='已解除三人的结义关系';
        run('INSERT INTO oath_dissolutions VALUES(?,?,?,?,?,?)',receiptId,group.id,p.account,data.useToken?1:0,protectedNow?1:0,time);
      }
      run('UPDATE oath_action_receipts SET detail=? WHERE id=?',JSON.stringify(detail),receiptId);
      if(data.action==='form'&&missionHooks?.specialAction)for(const [who,other] of changed){const targetAccount=[...changed.keys()].find(value=>value!==who);missionHooks.specialAction(other,{action:'oath',success:true,targetAccount,receiptId});}
      for(const [who,other] of changed){persist(other);if(who===p.account)p=other;}
      bump(notify);
      return {...state(p,time),receipt:{id:receiptId,requestId,action:data.action,...detail},replayed:false,message,notifyAccounts:[...notify],...(detail.formation?{formation:detail.formation}:{})};
    });
  }
  return {oathCatalog,getOaths,oathAction,issueOathGifts:gifts.issue};
}
