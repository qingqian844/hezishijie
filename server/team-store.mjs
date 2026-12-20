import {randomUUID} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {TEAM_RULES as R,teamCatalog,teamCapacity} from './team-catalog.mjs';
import {createTeamGrowthStore,TEAM_GROWTH_RULES} from './team-growth-store.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
function fields(body,keys){if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!keys.includes(key)))fail(400,'UNKNOWN_FIELD','请求包含不允许修改的字段');}
function positiveId(value){if(!Number.isSafeInteger(value)||value<1)fail(400,'INVALID_TEAM_ID','请选择有效的堂或申请');return value;}
function text(value,max,minimum,label){if(typeof value!=='string')fail(400,'INVALID_TEAM_TEXT',label+'格式不正确');const s=value.normalize('NFC').trim();if(Array.from(s).length<minimum||Array.from(s).length>max||/[\u0000-\u0008\u000b-\u001f\u007f]/.test(s))fail(400,'INVALID_TEAM_TEXT',label+'需要'+minimum+'至'+max+'个字');return s;}
const identity=profile=>({account:String(profile.account),name:String(profile.name)});

/** All account arguments come from authenticated cookies. resolveTeamRoom is
 * read-only and may run inside the realtime server's existing transaction.
 * GET /api/teams/catalog; GET /api/teams?query=&page=; GET /api/teams/:id;
 * POST /api/teams/action. No arbitrary growth/award/battle update route exists. */
export function createTeamStore({db,one,run,transaction,now=Date.now,requireProfile,persist,getPresence,getLiveActor,getBattleRecord}){
  let growth=null;
  db.exec(`CREATE TABLE IF NOT EXISTS teams(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,name_key TEXT NOT NULL,owner TEXT NOT NULL REFERENCES users(account),announcement TEXT NOT NULL,active INTEGER NOT NULL CHECK(active IN(0,1)),created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS team_active_name ON teams(name_key) WHERE active=1;
    CREATE UNIQUE INDEX IF NOT EXISTS team_active_owner ON teams(owner) WHERE active=1;
    CREATE TABLE IF NOT EXISTS team_members(account TEXT PRIMARY KEY REFERENCES users(account),team_id INTEGER NOT NULL REFERENCES teams(id),role TEXT NOT NULL CHECK(role IN('owner','member')),joined_at INTEGER NOT NULL) STRICT;
    CREATE INDEX IF NOT EXISTS team_member_group ON team_members(team_id);
    CREATE TABLE IF NOT EXISTS team_requests(id INTEGER PRIMARY KEY AUTOINCREMENT,team_id INTEGER NOT NULL REFERENCES teams(id),account TEXT NOT NULL REFERENCES users(account),state TEXT NOT NULL CHECK(state IN('pending','accepted','rejected','cancelled')),created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS team_request_pending ON team_requests(team_id,account) WHERE state='pending';
    CREATE INDEX IF NOT EXISTS team_pending_group ON team_requests(team_id,state);
    CREATE TABLE IF NOT EXISTS team_receipts(id TEXT PRIMARY KEY,actor TEXT NOT NULL REFERENCES users(account),team_id INTEGER NOT NULL REFERENCES teams(id),action TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),created_at INTEGER NOT NULL) STRICT;`);
  const all=(sql,...args)=>db.prepare(sql).all(...args);
  const actor=account=>requireProfile(requireAccount(account));
  const membership=account=>one('SELECT m.*,t.name FROM team_members m JOIN teams t ON t.id=m.team_id WHERE m.account=? AND t.active=1',account);
  const find=id=>{const team=one('SELECT * FROM teams WHERE id=? AND active=1',positiveId(id));if(!team)fail(404,'TEAM_NOT_FOUND','这个堂不存在或已经解散');return team;};
  const count=id=>Number(one('SELECT count(*) AS count FROM team_members WHERE team_id=?',id).count);
  function ownerTeam(account){const member=membership(account);if(!member||member.role!=='owner')fail(403,'TEAM_OWNER_REQUIRED','只有堂主可以进行这个操作');return find(member.team_id);}
  function officerTeam(account){const m=membership(account);if(!m||!growth?.canTeamOfficer(account))fail(403,'TEAM_OWNER_REQUIRED','只有堂主或已授权副堂主可以进行这个操作');return find(m.team_id);}
  function pending(account){return all("SELECT r.*,t.name FROM team_requests r JOIN teams t ON t.id=r.team_id WHERE r.account=? AND r.state='pending' AND t.active=1 ORDER BY r.created_at,r.id",account).map(row=>({id:row.id,teamId:row.team_id,teamName:row.name,state:row.state,createdAt:row.created_at}));}
  const capacity=id=>teamCapacity(growth.teamGrowthSummary(null,id).level);
  function summary(account,team){
    const stats=growth.teamGrowthSummary(account,team.id),memberCount=count(team.id),maxMembers=teamCapacity(stats.level);
    const member=membership(account),request=one("SELECT id FROM team_requests WHERE team_id=? AND account=? AND state='pending'",team.id,account);return {id:team.id,name:team.name,emblem:Array.from(team.name)[0],owner:identity(actor(team.owner)),memberCount,maxMembers,announcement:team.announcement,createdAt:team.created_at,
    ...stats,battle:getBattleRecord?.(team.id)??{wins:0,losses:0,draws:0,winRate:0},
    relation:member?.team_id===team.id?member.role:request?'pending':'none',requestId:request?.id||null,
    canApply:!member&&!request&&memberCount<maxMembers,canVisit:true,room:{scene:'tang',owner:team.owner,teamId:team.id,roomKey:'team:'+team.id}};}
  function detail(account,team){const result=summary(account,team);result.members=all('SELECT * FROM team_members WHERE team_id=? ORDER BY CASE role WHEN \'owner\' THEN 0 ELSE 1 END,joined_at,account',team.id).map(row=>({...identity(actor(row.account)),role:row.role,joinedAt:row.joined_at}));
    result.members=result.members.map(m=>({...m,rank:growth?.getTeamRank(m.account)||m.role}));
    if(team.owner===account||membership(account)?.team_id===team.id&&growth?.canTeamOfficer(account))result.applications=all("SELECT * FROM team_requests WHERE team_id=? AND state='pending' ORDER BY created_at,id",team.id).map(row=>({id:row.id,applicant:identity(actor(row.account)),state:row.state,createdAt:row.created_at}));return result;}
  function mine(account){const row=membership(account);return row?{id:row.team_id,name:row.name,role:row.role}:null;}
  function getTeams(account,{query='',page=1}={}){actor(account);const q=text(query,24,0,'堂名');if(!Number.isSafeInteger(page)||page<1||page>100000)fail(400,'INVALID_TEAM_PAGE','页码不正确');const key=q.toLowerCase(),total=Number(one('SELECT count(*) AS count FROM teams WHERE active=1 AND instr(name_key,?)>0',key).count),pages=Math.ceil(total/R.pageSize),current=Math.min(page,Math.max(1,pages));
    return {teams:all('SELECT * FROM teams WHERE active=1 AND instr(name_key,?)>0 ORDER BY id LIMIT ? OFFSET ?',key,R.pageSize,(current-1)*R.pageSize).map(row=>summary(account,row)),page:current,pages,pageSize:R.pageSize,total,query:q,membership:mine(account),outgoing:pending(account),serverTime:now()};}
  function getTeam(account,id){actor(account);return {team:detail(account,find(id)),membership:mine(account),outgoing:pending(account),serverTime:now()};}
  // 驻地可供访客参观，堂巨蚊洞只供本堂成员。离堂、解散、原堂主再建堂不能继承旧洞。
  function canEnterTeamDen(account,owner,teamId){
    return Number.isSafeInteger(teamId)&&teamId>0&&!!owner&&!!one(
      'SELECT 1 FROM teams t JOIN team_members m ON m.team_id=t.id WHERE t.id=? AND t.owner=? AND t.active=1 AND m.account=?',
      teamId,owner,account);
  }
  function resolveTeamRoom(account,ownerAccount,expectedTeamId,scene='tang'){actor(account);if(expectedTeamId!==undefined)positiveId(expectedTeamId);const owner=requireAccount(ownerAccount),team=one('SELECT * FROM teams WHERE owner=? AND active=1',owner);if(!team||(expectedTeamId!==undefined&&team.id!==expectedTeamId))fail(403,'TEAM_ROOM_UNAVAILABLE','这个堂驻地已经关闭，请重新选择');
    if(scene==='hmos'&&!canEnterTeamDen(account,owner,team.id))fail(403,'TEAM_DEN_MEMBER','请从本堂驻地进入，只有本堂成员能进堂巨蚊洞。');
    return {ownerAccount:owner,owner:identity(actor(owner)),teamId:team.id,teamName:team.name,scene:'tang',roomKey:'team:'+team.id,canVisit:true};}
  function getTeamRoom(account,options={}){
    fields(options,['owner','teamId']);const profile=actor(account),owner=options.owner===undefined?(['tang','hmos'].includes(profile.scene)?profile.visitOwner:undefined):options.owner;
    if(typeof owner!=='string'||!owner)fail(400,'TEAM_ROOM_REQUIRED','请先选择要进入的堂驻地');
    const expected=options.teamId??(options.owner===undefined&&Number.isSafeInteger(profile.visitTeamId)?profile.visitTeamId:undefined),room=resolveTeamRoom(account,owner,expected,profile.scene==='hmos'&&profile.visitOwner===owner&&profile.visitTeamId===expected?'hmos':'tang');
    return {room:{scene:'tang',owner:room.ownerAccount,teamId:room.teamId,roomKey:room.roomKey,name:room.teamName},serverTime:now()};
  }
  function syncProfile(account,updated){growth?.onTeamMembershipChanged(account);const profile=updated||actor(account);profile.team=mine(account);persist(profile);return profile;}
  function receipt(account,team,action,extra,time){const id=randomUUID();run('INSERT INTO team_receipts VALUES(?,?,?,?,?,?)',id,account,team,action,JSON.stringify(extra),time);return id;}
  function teamAction(account,body){
    const map={create:['action','name','announcement'],apply:['action','teamId'],cancel:['action','requestId'],respond:['action','requestId','decision'],announcement:['action','text'],leave:['action'],kick:['action','target'],buyDisbandToken:['action'],disband:['action','confirmed']};
    fields(body,['action','name','announcement','teamId','requestId','decision','text','target','confirmed']);if(!Object.hasOwn(map,body.action))fail(400,'INVALID_TEAM_ACTION','请选择堂操作');fields(body,map[body.action]);
    return transaction(()=>{const profile=actor(account),time=now();let team,request,extra={},message='',notify=new Set([account]),changed=new Set([account]),replayed=false;
      if(body.action==='create'){
        const name=text(body.name,R.maxNameLength,2,'堂名'),announcement=text(body.announcement??'',R.maxAnnouncementLength,0,'堂公告');if(/[\r\n\t]/.test(name))fail(400,'INVALID_TEAM_TEXT','堂名不能换行');
        if(membership(account))fail(409,'TEAM_ALREADY_MEMBER','已经有自己的堂了，请先退出');if(one('SELECT 1 FROM teams WHERE active=1 AND name_key=?',name.toLowerCase()))fail(409,'TEAM_NAME_TAKEN','这个堂名已经有人使用');
        const result=run('INSERT INTO teams(name,name_key,owner,announcement,active,created_at,updated_at) VALUES(?,?,?,?,1,?,?)',name,name.toLowerCase(),account,announcement,time,time);team=find(Number(result.lastInsertRowid));run("INSERT INTO team_members VALUES(?,?,'owner',?)",account,team.id,time);run("UPDATE team_requests SET state='cancelled',updated_at=? WHERE account=? AND state='pending'",time,account);message='堂创建成功，快邀请其他盒子加入吧！';
      }else if(body.action==='apply'){
        team=find(body.teamId);if(membership(account))fail(409,'TEAM_ALREADY_MEMBER','已经加入了一个堂');request=one("SELECT * FROM team_requests WHERE team_id=? AND account=? AND state='pending'",team.id,account);
        if(request){replayed=true;message='申请成功，请耐心等待！';}
        else {if(count(team.id)>=capacity(team.id))fail(409,'TEAM_FULL','堂成员已经满了');if(pending(account).length>=R.maxPendingPerAccount||Number(one("SELECT count(*) AS n FROM team_requests WHERE team_id=? AND state='pending'",team.id).n)>=R.maxPendingPerTeam)fail(429,'TEAM_REQUEST_LIMIT','待处理的申请已满，请稍后再试');
          const result=run("INSERT INTO team_requests(team_id,account,state,created_at,updated_at) VALUES(?,?,'pending',?,?)",team.id,account,time,time);request=one('SELECT * FROM team_requests WHERE id=?',Number(result.lastInsertRowid));message='申请成功，请耐心等待！';notify.add(team.owner);}
      }else if(body.action==='cancel'){
        request=one('SELECT * FROM team_requests WHERE id=? AND account=?',positiveId(body.requestId),account);if(!request)fail(404,'TEAM_REQUEST_NOT_FOUND','没有找到这条申请');team=find(request.team_id);if(request.state==='cancelled')replayed=true;else if(request.state!=='pending')fail(409,'TEAM_REQUEST_HANDLED','申请已经处理');else run("UPDATE team_requests SET state='cancelled',updated_at=? WHERE id=?",time,request.id);message='已经取消申请';notify.add(team.owner);
      }else if(body.action==='respond'){
        team=officerTeam(account);if(!['accept','reject'].includes(body.decision))fail(400,'INVALID_TEAM_DECISION','请选择同意或拒绝');request=one('SELECT * FROM team_requests WHERE id=? AND team_id=?',positiveId(body.requestId),team.id);if(!request)fail(404,'TEAM_REQUEST_NOT_FOUND','没有找到这条申请');const wanted=body.decision==='accept'?'accepted':'rejected';
        if(request.state===wanted)replayed=true;else if(request.state!=='pending')fail(409,'TEAM_REQUEST_HANDLED','申请已经处理');else {if(body.decision==='accept'){if(membership(request.account))fail(409,'TEAM_ALREADY_MEMBER','对方已经加入了另一个堂');if(count(team.id)>=capacity(team.id))fail(409,'TEAM_FULL','堂成员已经满了');run("INSERT INTO team_members VALUES(?,?,'member',?)",request.account,team.id,time);run("UPDATE team_requests SET state='cancelled',updated_at=? WHERE account=? AND id<>? AND state='pending'",time,request.account,request.id);changed.add(request.account);}
          run('UPDATE team_requests SET state=?,updated_at=? WHERE id=?',wanted,time,request.id);notify.add(request.account);}
        message=body.decision==='accept'?'已同意加入本堂':'已拒绝这次申请';
      }else if(body.action==='announcement'){
        team=officerTeam(account);run('UPDATE teams SET announcement=?,updated_at=? WHERE id=?',text(body.text,R.maxAnnouncementLength,0,'堂公告'),time,team.id);message='堂公告已保存';
      }else if(body.action==='leave'){
        const member=membership(account);if(!member)fail(409,'TEAM_NOT_MEMBER','你还没有加入堂');if(member.role==='owner')fail(409,'TEAM_OWNER_CANNOT_LEAVE','堂主需要先解散堂');team=find(member.team_id);run('DELETE FROM team_members WHERE account=?',account);notify.add(team.owner);message='已退出这个堂';
      }else if(body.action==='kick'){
        team=ownerTeam(account);const target=requireAccount(body.target);if(target===account)fail(400,'TEAM_OWNER_CANNOT_KICK_SELF','不能移除自己');const member=membership(target);if(!member||member.team_id!==team.id)fail(404,'TEAM_MEMBER_NOT_FOUND','这位盒子不是本堂成员');run('DELETE FROM team_members WHERE account=?',target);changed.add(target);notify.add(target);message='已移除这位成员';
      }else if(body.action==='buyDisbandToken'){
        team=ownerTeam(account);profile.inventory.items??=[];const existing=profile.inventory.items.some(row=>Array.isArray(row)&&String(row[1])===R.disbandItemId);
        if(existing){replayed=true;message='你已经有散堂令了';}else{if(profile.coins<R.disbandItemPrice)fail(409,'INSUFFICIENT_FUNDS','盒币不足，散堂令需要1盒币');profile.coins-=R.disbandItemPrice;profile.inventory.items.push([R.disbandItemName,R.disbandItemId,3]);extra.cost=R.disbandItemPrice;extra.item={id:R.disbandItemId,name:R.disbandItemName,quantity:1};message='花费1盒币购买了散堂令';}
      }else{
        team=ownerTeam(account);if(body.confirmed!==true)fail(400,'TEAM_DISBAND_CONFIRMATION','解散后不能恢复，请先确认');const tokenIndex=profile.inventory.items?.findIndex(row=>Array.isArray(row)&&String(row[1])===R.disbandItemId)??-1;if(tokenIndex<0)fail(409,'DISBAND_TOKEN_REQUIRED','解散堂需要一枚散堂令，可以用1盒币购买');profile.inventory.items.splice(tokenIndex,1);extra.consumed={id:R.disbandItemId,name:R.disbandItemName,quantity:1};
        for(const row of all('SELECT account FROM team_members WHERE team_id=?',team.id)){changed.add(row.account);notify.add(row.account);}for(const row of all("SELECT account FROM team_requests WHERE team_id=? AND state='pending'",team.id))notify.add(row.account);
        run('UPDATE teams SET active=0,updated_at=? WHERE id=?',time,team.id);run('DELETE FROM team_members WHERE team_id=?',team.id);run("UPDATE team_requests SET state='cancelled',updated_at=? WHERE team_id=? AND state='pending'",time,team.id);message='这个堂已解散，驻地已经关闭';extra.revokedRoom={scene:'tang',owner:team.owner,teamId:team.id};
      }
      if(request)extra.request={id:request.id,teamId:request.team_id,state:one('SELECT state FROM team_requests WHERE id=?',request.id).state};
      const receiptId=replayed?null:receipt(account,team.id,body.action,{requestId:request?.id||null,...extra},time);let own=profile;if(!replayed)for(const who of changed){const saved=syncProfile(who,who===account?profile:undefined);if(who===account)own=saved;}
      const active=one('SELECT * FROM teams WHERE id=? AND active=1',team.id);return {profile:own,team:active?detail(account,active):null,membership:mine(account),outgoing:pending(account),serverTime:time,receiptId,replayed,message,notifyAccounts:[...notify],...extra};
    });
  }
  growth=createTeamGrowthStore({db,one,run,transaction,now,requireProfile,persist,getMembership:membership,getTeamRow:find,getPresence,getLiveActor});
  const currentCatalog=()=>{const c=teamCatalog();return {...c,growthRules:TEAM_GROWTH_RULES,rules:{...c.rules,reconstructed:c.rules.reconstructed.map(line=>line.includes('堂主可修改公告')?line.replace('堂主可修改公告、移除成员','堂主可任免官职和移除成员，堂主及授权副堂主可审批申请、修改公告'):line)},ruleNotice:c.ruleNotice+' 堂成长、官职及盒币俸禄现采用local-team-growth-v1本地重建规则；原服务端升级价格、俸禄道具和战斗表未取得，完整差异见growthRules。'};};
  return {...growth,teamCatalog:currentCatalog,getTeams,getTeam,teamAction,resolveTeamRoom,getTeamRoom,canEnterTeamDen};
}
