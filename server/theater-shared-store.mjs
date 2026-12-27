import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {THEATER_STORIES} from './theater-catalog.mjs';
import {THEATER_OBSERVED_OPENING} from './theater-observed-v4.mjs';
import {THEATER_PARTICIPATION_POLICY as PARTICIPATION} from './theater-participation-policy.mjs';

// Saved frames establish tree -> wolf -> red -> wolf; durations remain local.
export const THEATER_SHARED_RULES=Object.freeze({scope:'profile-server-yard-owner',leaseMs:60000,pollMs:1000,walkSpeed:220,curtainMs:2000,timelineVersion:4,sharedTimelineReconstructed:true,scriptRecovered:false,emptyRoles:'npc',readyRequired:'present-actors',lateJoin:false,participationCost:0,independentRewards:false,participation:PARTICIPATION});
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const stories=id=>THEATER_STORIES.find(row=>row.id===id)||fail(404,'THEATER_STORY_NOT_FOUND','没有找到这个故事');
const own=(object,key)=>Object.hasOwn(object,key);
const fields={roomJoin:['action','storyId','roleId'],roomReady:['action','roomId','ready'],roomStart:['action','roomId'],roomMove:['action','roomId','x','y'],roomSpeak:['action','roomId','text'],roomPose:['action','roomId','pose'],roomAct:['action','roomId','cueId'],roomLeave:['action','roomId','intent','membershipId']};
export const isSharedTheaterAction=action=>typeof action==='string'&&own(fields,action);
function check(body){if(!body||typeof body!=='object'||Array.isArray(body)||![Object.prototype,null].includes(Object.getPrototypeOf(body))||!own(body,'action')||!isSharedTheaterAction(body.action))fail(400,'THEATER_ACTION','请选择有效的剧场操作');if(Object.keys(body).some(key=>!fields[body.action].includes(key)))fail(400,'UNKNOWN_FIELD','请求包含不允许修改的字段');}
const observedRedOpening=Object.freeze([
  {id:'1022-tree-opening-observed',roleId:'10223',text:'我们的故事开始了~~',textSource:'episode2/continuous/0009-13m34s.jpg (confirmed core; punctuation normalized)',durationMs:8000},
  {id:'1022-wolf-hunger-observed',roleId:'10220',text:'没有吃到香喷喷的肉，肚子饿得咕噜咕噜叫~~~',textSource:'episode2/continuous/0010-13m54s.jpg (confirmed excerpt; opening/day count omitted; punctuation normalized)',durationMs:24000},
  {id:'1022-red-entry-observed',roleId:'10219',text:null,textSource:'episode2/continuous/0011-14m14s.jpg (role observed; dialogue obscured)',durationMs:20000},
  {id:'1022-wolf-return-observed',roleId:'10220',text:null,textSource:'episode2/continuous/0012-14m34s.jpg (role observed; no readable dialogue)',durationMs:49000},
]);
export function sharedTheaterTimeline(story,version=THEATER_SHARED_RULES.timelineVersion){
  if(version>=4&&story.id==='red-riding-hood'){
    let offset=0;return story.acts.flatMap((act,actIndex)=>(actIndex===0?THEATER_OBSERVED_OPENING:act.cues).map(cue=>{
      const durationMs=actIndex===0?cue.durationMs:10000;
      const value={...cue,act:actIndex,sceneId:act.sceneId,durationMs,offsetMs:offset};offset+=durationMs;return value;
    }));
  }
  let offset=0;return story.acts.flatMap((act,actIndex)=>{
    const redOpening=story.id==='red-riding-hood'&&actIndex===0,observed=redOpening&&version>=2;
    return (observed?observedRedOpening:act.cues).map((cue,index)=>{
      const opening=redOpening&&!observed&&index===0,durationMs=observed?cue.durationMs:redOpening?[8000,65000,12000,8000,8000][index]:10000;
      const confirmedRed=observed&&version>=3&&cue.id==='1022-red-entry-observed';
      const value={...cue,...(opening?{text:'我们的故事开始了~~'}:{}),...(confirmedRed?{text:'外婆生病了，让我去看看她。'}:{}),textSource:confirmedRed?'outputs/youku-episode2/full/0875-coarse.png (confirmed excerpt; earlier sentence omitted; punctuation normalized; nominal timestamp unreliable for cue timings)':observed?cue.textSource:opening?'episode2/continuous/0009-13m34s.jpg (punctuation normalized)':'local-reconstruction',act:actIndex,sceneId:act.sceneId,durationMs,offsetMs:offset};offset+=durationMs;return value;
    });
  });
}
function point(member,time){const duration=member.walk_until-member.walk_at,part=duration>0?Math.max(0,Math.min(1,(time-member.walk_at)/duration)):1;return {x:member.from_x+(member.x-member.from_x)*part,y:member.from_y+(member.y-member.from_y)*part,moving:part<1};}
function npcPosition(story,role,time,version=THEATER_SHARED_RULES.timelineVersion){
  if(story.id==='red-riding-hood'&&version>=4){
    // Local interpolation between directly seen entry/return positions. The
    // source's exact paths and speeds remain unrecovered.
    if(role==='10220'){const part=Math.max(0,Math.min(1,(time-19000)/31500));return {x:552+277*part,y:372-32*part,moving:time>19000&&time<50500};}
    if(role==='10219'){const part=Math.max(0,Math.min(1,(time-50500)/13000));return {x:61+527*part,y:398-part,moving:time>50500&&time<63500};}
    if(role==='10223')return {x:541,y:404};
  }
  if(story.id==='red-riding-hood'&&version>=2){
    // Source foot points, with authored interpolation around the 20/40/60s samples.
    if(role==='10220'){const part=Math.max(0,Math.min(1,(time-20000)/40000));return {x:552+277*part,y:372-32*part,moving:time>20000&&time<60000};}
    if(role==='10219'){const part=Math.max(0,Math.min(1,(time-40000)/20000));return {x:61+527*part,y:398-part,moving:time>40000&&time<60000};}
    if(role==='10223')return {x:541,y:404};
  }
  if(story.id==='red-riding-hood'&&role==='10220'){const part=Math.max(0,Math.min(1,(time-10000)/40000));return {x:560+280*part,y:400-30*part};}if(story.id==='red-riding-hood'&&role==='10223')return {x:530,y:415};if(story.id==='red-riding-hood'&&role==='10219')return {x:590,y:415};const index=story.roles.findIndex(row=>row.id===role);return {x:350+index*125,y:405+(index%2)*25};
}
function actorEntrance(story,role,count){
  if(story.id==='red-riding-hood'&&count>1){
    // Real players are all visible from the first frame. Stage the wolf
    // beside the tree, and leave room for the red hood and grandmother.
    if(role==='10220')return {x:390,y:394};
    if(role==='10219')return {x:132,y:398};
    if(role==='10222')return {x:259,y:423};
  }
  return npcPosition(story,role,0);
}
function npcPath(story,role,room){
  if(room.phase!=='performing'||room.timeline_version<2||story.id!=='red-riding-hood')return null;
  if(room.timeline_version>=4){
    if(role==='10220')return {from:{x:552,y:372},to:{x:829,y:340},startedAt:room.started_at+19000,endsAt:room.started_at+50500};
    if(role==='10219')return {from:{x:61,y:398},to:{x:588,y:397},startedAt:room.started_at+50500,endsAt:room.started_at+63500};
    return null;
  }
  if(role==='10220')return {from:{x:552,y:372},to:{x:829,y:340},startedAt:room.started_at+20000,endsAt:room.started_at+60000};
  if(role==='10219')return {from:{x:61,y:398},to:{x:588,y:397},startedAt:room.started_at+40000,endsAt:room.started_at+60000};
  return null;
}

export function createSharedTheaterStore({otterHooks,db,one,run,transaction,now=Date.now,requireProfile,persist,missionHooks={},resolveVisit,projectFollowingSpirit=()=>null,hasSoloActive=()=>false}){
  db.exec(`CREATE TABLE IF NOT EXISTS theater_rooms(id TEXT PRIMARY KEY,server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 120),owner TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,story_id TEXT NOT NULL,phase TEXT NOT NULL CHECK(phase IN('lobby','performing','completed','cancelled')),created_at INTEGER NOT NULL,started_at INTEGER,cue_index INTEGER NOT NULL DEFAULT 0 CHECK(cue_index>=0),ended_at INTEGER,receipt_id TEXT) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS theater_live_yard ON theater_rooms(server,owner) WHERE phase IN('lobby','performing');
    CREATE TABLE IF NOT EXISTS theater_room_members(room_id TEXT NOT NULL REFERENCES theater_rooms(id) ON DELETE CASCADE,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,role_id TEXT NOT NULL,ready INTEGER NOT NULL CHECK(ready IN(0,1)),joined_at INTEGER NOT NULL,last_seen INTEGER NOT NULL,left_at INTEGER,x REAL NOT NULL,y REAL NOT NULL,from_x REAL NOT NULL,from_y REAL NOT NULL,walk_at INTEGER NOT NULL,walk_until INTEGER NOT NULL,pose TEXT NOT NULL,speech TEXT NOT NULL DEFAULT '',speech_at INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(room_id,account)) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS theater_role_occupied ON theater_room_members(room_id,role_id) WHERE left_at IS NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS theater_actor_room ON theater_room_members(account) WHERE left_at IS NULL;
    CREATE TABLE IF NOT EXISTS theater_room_participations(room_id TEXT NOT NULL REFERENCES theater_rooms(id) ON DELETE CASCADE,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,eligible INTEGER NOT NULL CHECK(eligible IN(0,1)),receipt_id TEXT UNIQUE,settled_at INTEGER,PRIMARY KEY(room_id,account)) STRICT;`);
  // Existing in-progress shows retain their original cue IDs and clock after a restart.
  transaction(()=>{
    const addVersion='ALTER TABLE theater_rooms ADD COLUMN timeline_version INTEGER NOT NULL DEFAULT 1 CHECK(timeline_version IN(1,2,3,4))';
    if(!db.prepare('PRAGMA table_info(theater_rooms)').all().some(column=>column.name==='timeline_version'))db.exec(addVersion);
    else {
      const schema=one("SELECT sql FROM sqlite_schema WHERE type='table' AND name='theater_rooms'").sql;
      const constraint=schema.match(/CHECK\s*\(\s*timeline_version\s+IN\s*\(([^)]*)\)\s*\)/i);
      if(constraint&&!constraint[1].split(',').map(value=>Number(value.trim())).includes(4)){
        // Replace only the version constraint; preserve all live room clocks,
        // child rows, role uniqueness and existing cue versions.
        db.exec(`CREATE TEMP TABLE theater_timeline_versions_v4 AS SELECT id,timeline_version FROM theater_rooms;
          ALTER TABLE theater_rooms DROP COLUMN timeline_version;
          ${addVersion};
          UPDATE theater_rooms SET timeline_version=(SELECT timeline_version FROM theater_timeline_versions_v4 WHERE id=theater_rooms.id);
          DROP TABLE theater_timeline_versions_v4;`);
      }
    }
    if(!db.prepare('PRAGMA table_info(theater_room_members)').all().some(column=>column.name==='membership_id'))db.exec("ALTER TABLE theater_room_members ADD COLUMN membership_id TEXT NOT NULL DEFAULT ''");
    for(const member of db.prepare("SELECT m.room_id,m.account FROM theater_room_members m JOIN theater_rooms r ON r.id=m.room_id WHERE r.timeline_version>=4 AND m.membership_id='' ").all())run('UPDATE theater_room_members SET membership_id=? WHERE room_id=? AND account=? AND membership_id=\'\'',randomUUID(),member.room_id,member.account);
    const columns=new Set(db.prepare('PRAGMA table_info(theater_room_participations)').all().map(row=>row.name));
    for(const [name,definition] of [
      ['mission_context',"TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(mission_context))"],
      ['rules_version',"TEXT NOT NULL DEFAULT ''"],
      ['result_kind',"TEXT NOT NULL DEFAULT '' CHECK(result_kind IN('','participated','completed'))"],
    ])if(!columns.has(name))db.exec('ALTER TABLE theater_room_participations ADD COLUMN '+name+' '+definition);
  });
  const all=(sql,...args)=>db.prepare(sql).all(...args);
  const members=id=>all('SELECT * FROM theater_room_members WHERE room_id=? AND left_at IS NULL ORDER BY joined_at,account',id);
  const currentMember=account=>one('SELECT * FROM theater_room_members WHERE account=? AND left_at IS NULL',account);
  function context(profile,strict=true){
    const validScene=['home','homeEarly','story1act1'].includes(profile.scene),server=profile.server;
    if(!validScene||!Number.isInteger(server)||server<1||server>120){if(strict)fail(409,'THEATER_SCENE','请先到小家院子的百盒汇剧场');return null;}
    const owner=profile.scene==='story1act1'?profile.account:(profile.visitOwner||profile.account);
    try{if(owner!==profile.account&&!resolveVisit)fail(403,'VISIT_FORBIDDEN','请先获得好友院子的访问许可');const visit=resolveVisit?.(profile.account,owner,profile.scene==='story1act1'?'home':profile.scene);if(visit&&visit.ownerAccount!==owner)fail(403,'VISIT_FORBIDDEN','院子访问许可已经变化');const ownerProfile=requireProfile(owner);return {server,owner,name:ownerProfile.name};}catch(error){if(strict)throw error;return null;}
  }
  function release(member,time){run('UPDATE theater_room_members SET left_at=?,speech=\'\' WHERE room_id=? AND account=? AND left_at IS NULL',time,member.room_id,member.account);run('UPDATE theater_room_participations SET eligible=0 WHERE room_id=? AND account=? AND receipt_id IS NULL',member.room_id,member.account);}
  function sweep(time){
    for(const member of all('SELECT * FROM theater_room_members WHERE left_at IS NULL')){
      const room=one('SELECT * FROM theater_rooms WHERE id=?',member.room_id);let scope=null;try{scope=context(requireProfile(member.account),false);}catch{}
      if(time>=member.last_seen+THEATER_SHARED_RULES.leaseMs||!scope||scope.server!==room.server||scope.owner!==room.owner)release(member,time);
    }
    for(const room of all("SELECT * FROM theater_rooms WHERE phase IN('lobby','performing')"))if(!members(room.id).length)run("UPDATE theater_rooms SET phase='cancelled',ended_at=? WHERE id=?",time,room.id);
  }
  function participationContext(account){
    const exists=one("SELECT name FROM sqlite_schema WHERE type='table' AND name='mission_progress'");
    const data=exists&&one('SELECT data FROM mission_progress WHERE account=?',account);
    if(!data)return {};const value=JSON.parse(data.data);
    return {activeId:value.activeId,step:value.step,dialogueIndex:value.dialogueIndex,acceptedAt:value.acceptedAt};
  }
  function settleParticipation(room,participation,profile,time,kind){
    if(participation.receipt_id)return null;
    const typed=room.timeline_version>=4&&participation.rules_version===PARTICIPATION.version;
    const receiptId=(typed?'theater-participation:':'')+randomUUID();
    run('UPDATE theater_room_participations SET receipt_id=?,settled_at=?,result_kind=? WHERE room_id=? AND account=? AND receipt_id IS NULL',receiptId,time,kind,room.id,profile.account);
    let outcome;
    if(kind==='completed'&&profile.account===room.owner)otterHooks?.show(profile.account,room.story_id,room.id,true);
    if(typed&&missionHooks.theaterParticipated)outcome=missionHooks.theaterParticipated(profile,{receiptId});
    else if(kind==='completed')outcome=missionHooks.gameSettled?.(profile,{gameId:'theater',roundId:receiptId,score:sharedTheaterTimeline(stories(room.story_id),room.timeline_version).length,completed:true});
    if(outcome&&typeof outcome.then==='function')throw new TypeError('Theater participation must settle in its SQLite transaction');
    persist(profile);return {id:receiptId,kind,missionChanged:outcome?.changed===true};
  }
  function advance(room,time){
    if(room?.phase!=='performing')return room;const timeline=sharedTheaterTimeline(stories(room.story_id),room.timeline_version);const elapsed=Math.max(0,time-room.started_at),index=timeline.findIndex(cue=>elapsed<cue.offsetMs+cue.durationMs),next=index<0?timeline.length:index;
    if(next>room.cue_index)run('UPDATE theater_rooms SET cue_index=? WHERE id=?',next,room.id);
    const end=timeline.at(-1).offsetMs+timeline.at(-1).durationMs+THEATER_SHARED_RULES.curtainMs;
    if(elapsed>=end){
      const roomReceipt=randomUUID();run("UPDATE theater_rooms SET phase='completed',cue_index=?,ended_at=?,receipt_id=? WHERE id=? AND phase='performing'",timeline.length,room.started_at+end,roomReceipt,room.id);
      for(const participation of all('SELECT * FROM theater_room_participations WHERE room_id=? AND eligible=1 AND receipt_id IS NULL ORDER BY account',room.id)){
        // Lease and current authorized location are checked before this transaction settles.
        if(!one('SELECT account FROM theater_room_members WHERE room_id=? AND account=? AND left_at IS NULL',room.id,participation.account))continue;
        const profile=requireProfile(participation.account);settleParticipation(room,participation,profile,time,'completed');
      }
    }
    return one('SELECT * FROM theater_rooms WHERE id=?',room.id);
  }
  function roomView(room,account,time){
    if(!room)return null;const story=stories(room.story_id),cast=members(room.id),timeline=sharedTheaterTimeline(story,room.timeline_version),cue=room.phase==='performing'?timeline[room.cue_index]||null:null,elapsed=room.started_at===null?0:Math.max(0,time-room.started_at);
    const actors=cast.map(member=>{const profile=requireProfile(member.account),spirit=projectFollowingSpirit(account,profile);return {account:member.account,name:profile.name,skin:profile.skin,followingSpirit:spirit?{instanceId:spirit.instanceId,id:spirit.id,name:spirit.name,...(spirit.evolutionStage===1?{evolutionStage:1}:{}),...(spirit.appearance===2?{appearance:2}:{})}:null,roleId:member.role_id,ready:!!member.ready,position:point(member,time),path:{from:{x:member.from_x,y:member.from_y},to:{x:member.x,y:member.y},startedAt:member.walk_at,endsAt:member.walk_until},pose:member.pose,text:time-member.speech_at<8000?member.speech:'',speechAt:member.speech_at};});
    const npcs=story.roles.filter(role=>!cast.some(member=>member.role_id===role.id)).map(role=>{const first=timeline.find(line=>line.roleId===role.id),visible=room.phase==='performing'&&(elapsed>=first.offsetMs||(room.timeline_version===1&&story.id==='red-riding-hood'&&role.id==='10219'&&elapsed>=50000));return {roleId:role.id,visible,position:npcPosition(story,role.id,elapsed,room.timeline_version),path:npcPath(story,role.id,room),pose:cue?.roleId===role.id?'perform':'stand'};});
    const mine=cast.find(member=>member.account===account),participation=one('SELECT * FROM theater_room_participations WHERE room_id=? AND account=?',room.id,account);
    return {id:room.id,server:room.server,owner:{account:room.owner,name:requireProfile(room.owner).name},storyId:room.story_id,phase:room.phase,timelineVersion:room.timeline_version,startedAt:room.started_at,cueIndex:room.cue_index,totalCues:timeline.length,act:cue?.act??story.acts.length-1,cue,readyAt:cue?room.started_at+cue.offsetMs+cue.durationMs:null,endsAt:room.started_at===null?null:room.started_at+timeline.at(-1).offsetMs+timeline.at(-1).durationMs+THEATER_SHARED_RULES.curtainMs,actors,npcs,mine:mine?{account:mine.account,roleId:mine.role_id,ready:!!mine.ready,...(room.timeline_version>=4?{membershipId:mine.membership_id}:{})}:null,receiptId:participation?.receipt_id||null,roomReceiptId:room.receipt_id,timelineReconstructed:true};
  }
  function view(account,time,{heartbeat=true}={}){
    sweep(time);const profile=requireProfile(account),scope=context(profile,false);let member=currentMember(account);
    if(member&&heartbeat)run('UPDATE theater_room_members SET last_seen=? WHERE room_id=? AND account=?',time,member.room_id,account);
    let room=member?one('SELECT * FROM theater_rooms WHERE id=?',member.room_id):scope?one("SELECT * FROM theater_rooms WHERE server=? AND owner=? AND phase IN('lobby','performing')",scope.server,scope.owner):null;
    room=advance(room,time);return {room:roomView(room,account,time),sharedRules:THEATER_SHARED_RULES};
  }
  function assertMember(account,id,time,{phase}={}){
    if(typeof id!=='string'||id.length>80)fail(400,'THEATER_ROOM','请选择自己的演出房间');
    const member=one('SELECT * FROM theater_room_members WHERE room_id=? AND account=? AND left_at IS NULL',id,account);if(!member)fail(404,'THEATER_ROOM_NOT_FOUND','没有找到自己的演出房间');
    const room=advance(one('SELECT * FROM theater_rooms WHERE id=?',id),time);if(phase&&room.phase!==phase)fail(409,'THEATER_ROOM_PHASE','演出阶段已经变化，请重新读取');run('UPDATE theater_room_members SET last_seen=? WHERE room_id=? AND account=?',time,id,account);return {room,member};
  }
  function mutate(account,body,time){
    check(body);
    // A delayed leave belongs to the captured membership, before any room clock
    // or lease cleanup can produce effects for a later join in the same room.
    if(body.action==='roomLeave'){
      if(own(body,'intent')&&!['exit','cleanup'].includes(body.intent))fail(400,'THEATER_EXIT_INTENT','请选择有效的退出操作');
      if(typeof body.roomId!=='string'||body.roomId.length>80)fail(400,'THEATER_ROOM','请选择自己的演出房间');
      const member=one('SELECT * FROM theater_room_members WHERE room_id=? AND account=?',body.roomId,account);if(!member)fail(404,'THEATER_ROOM_NOT_FOUND','没有找到自己的演出房间');
      const room=one('SELECT timeline_version FROM theater_rooms WHERE id=?',body.roomId);
      if(room.timeline_version>=4&&(!member.membership_id||body.membershipId!==member.membership_id))fail(409,'THEATER_MEMBERSHIP_CHANGED','参演角色已经变化，请重新读取剧场');
    }
    sweep(time);const profile=requireProfile(account);
    if(body.action==='roomLeave'){
      if(own(body,'intent')&&!['exit','cleanup'].includes(body.intent))fail(400,'THEATER_EXIT_INTENT','请选择有效的退出操作');
      if(typeof body.roomId!=='string'||body.roomId.length>80)fail(400,'THEATER_ROOM','请选择自己的演出房间');
      const member=one('SELECT * FROM theater_room_members WHERE room_id=? AND account=?',body.roomId,account);if(!member)fail(404,'THEATER_ROOM_NOT_FOUND','没有找到自己的演出房间');
      let participationReceipt=null;
      if(member.left_at===null){
        const room=advance(one('SELECT * FROM theater_rooms WHERE id=?',body.roomId),time),scope=context(profile,false);
        const participation=one('SELECT * FROM theater_room_participations WHERE room_id=? AND account=?',room.id,account);
        // Cleanup remains permissive enough to release stale roles. A task
        // receipt, however, needs current authorization and a live start.
        if(body.intent==='exit'&&room.timeline_version>=4&&room.phase==='performing'&&scope&&scope.server===room.server&&scope.owner===room.owner
          &&participation?.eligible===1&&!participation.receipt_id&&participation.rules_version===PARTICIPATION.version
          &&time<member.last_seen+THEATER_SHARED_RULES.leaseMs&&Number.isSafeInteger(room.started_at)&&time-room.started_at>=PARTICIPATION.minimumMs){
          participationReceipt=settleParticipation(room,participation,profile,time,'participated');
        }
        release(member,time);
      }
      sweep(time);return {message:'已退出角色，空角由舞台演员接替',...(participationReceipt?{participationReceipt}:{}),...(member.left_at!==null?{replayed:true}:{})};
    }
    const scope=context(profile);
    if(body.action==='roomJoin'){
      const story=stories(body.storyId);if(!story.roles.some(role=>role.id===body.roleId))fail(400,'THEATER_ROLE','请选择故事里的角色');if(hasSoloActive(account))fail(409,'THEATER_BUSY','请先完成或退出当前演出');
      let existing=currentMember(account);if(existing){const old=one('SELECT * FROM theater_rooms WHERE id=?',existing.room_id);if(old.phase==='completed'){release(existing,time);existing=null;}else if(old.server!==scope.server||old.owner!==scope.owner||old.story_id!==story.id)fail(409,'THEATER_BUSY','请先退出当前演出房间');}
      let room=one("SELECT * FROM theater_rooms WHERE server=? AND owner=? AND phase IN('lobby','performing')",scope.server,scope.owner);
      if(room&&room.story_id!==story.id)fail(409,'THEATER_ROOM_STORY','院子正在准备另一部剧目');if(room?.phase==='performing'){if(existing?.role_id===body.roleId)return {replayed:true,message:'继续当前演出'};fail(409,'THEATER_STARTED','演出已经开始，请等谢幕后参演');}
      if(!room){const id=randomUUID();run("INSERT INTO theater_rooms(id,server,owner,story_id,phase,created_at,timeline_version) VALUES(?,?,?,?,'lobby',?,?)",id,scope.server,scope.owner,story.id,time,THEATER_SHARED_RULES.timelineVersion);room=one('SELECT * FROM theater_rooms WHERE id=?',id);}
      const occupant=one('SELECT account FROM theater_room_members WHERE room_id=? AND role_id=? AND left_at IS NULL',room.id,body.roleId);if(occupant&&occupant.account!==account)fail(409,'THEATER_ROLE_TAKEN','这个角色已经有小盒子扮演了');
      if(existing?.role_id===body.roleId){run('UPDATE theater_room_members SET last_seen=? WHERE room_id=? AND account=?',time,room.id,account);return {replayed:true,message:'已经参演这个角色'};}
      run(`INSERT INTO theater_room_members(room_id,account,role_id,ready,joined_at,last_seen,left_at,x,y,from_x,from_y,walk_at,walk_until,pose,speech,speech_at,membership_id) VALUES(?,?,?,1,?,?,NULL,790,425,790,425,?,?,'stand','',0,?) ON CONFLICT(room_id,account) DO UPDATE SET role_id=excluded.role_id,ready=1,joined_at=excluded.joined_at,last_seen=excluded.last_seen,left_at=NULL,x=790,y=425,from_x=790,from_y=425,walk_at=excluded.walk_at,walk_until=excluded.walk_until,pose='stand',speech='',speech_at=0,membership_id=excluded.membership_id`,room.id,account,body.roleId,time,time,time,time,room.timeline_version>=4?randomUUID():'');return {message:'已参演'+story.roles.find(role=>role.id===body.roleId).name};
    }
    const {room,member}=assertMember(account,body.roomId,time);if(room.server!==scope.server||room.owner!==scope.owner)fail(403,'THEATER_ROOM_SCOPE','请回到这场演出的院子');
    if(body.action==='roomReady'){if(room.phase!=='lobby')fail(409,'THEATER_ROOM_PHASE','演出已经开始');if(typeof body.ready!=='boolean')fail(400,'THEATER_READY','请选择准备状态');run('UPDATE theater_room_members SET ready=? WHERE room_id=? AND account=?',Number(body.ready),room.id,account);return {message:body.ready?'准备好了':'暂时取消准备'};}
    if(body.action==='roomStart'){
      if(room.phase==='performing')return {replayed:true,message:'演出已经开始'};
      if(room.phase!=='lobby')fail(409,'THEATER_ROOM_PHASE','请重新选择故事');
      const cast=members(room.id);
      if(cast.some(actor=>!actor.ready))fail(409,'THEATER_NOT_READY','请等已参演的小盒子准备好');
      run("UPDATE theater_rooms SET phase='performing',started_at=?,cue_index=0,timeline_version=? WHERE id=?",time,THEATER_SHARED_RULES.timelineVersion,room.id);
      const story=stories(room.story_id);
      for(const actor of cast){
        if(actor.account===room.owner)otterHooks?.show(actor.account,story.id,room.id);
        const pos=actorEntrance(story,actor.role_id,cast.length);
        run('UPDATE theater_room_members SET x=?,y=?,from_x=?,from_y=?,walk_at=?,walk_until=?,pose=\'stand\',speech=\'\',membership_id=? WHERE room_id=? AND account=?',pos.x,pos.y,pos.x,pos.y,time,time,actor.membership_id||randomUUID(),room.id,actor.account);
        run('INSERT INTO theater_room_participations(room_id,account,eligible,mission_context,rules_version) VALUES(?,?,1,?,?)',room.id,actor.account,JSON.stringify(participationContext(actor.account)),PARTICIPATION.version);
      }
      return {message:'演出开始了，空角由舞台演员接替'};
    }
    if(room.phase!=='performing')fail(409,'THEATER_ROOM_PHASE','请先开始演出');
    if(body.action==='roomMove'){
      if(!Number.isFinite(body.x)||!Number.isFinite(body.y)||body.x<95||body.x>940||body.y<310||body.y>500)fail(400,'THEATER_POSITION','请选择舞台内的位置');const from=point(member,time),duration=Math.ceil(Math.hypot(body.x-from.x,body.y-from.y)/THEATER_SHARED_RULES.walkSpeed*1000);run("UPDATE theater_room_members SET x=?,y=?,from_x=?,from_y=?,walk_at=?,walk_until=?,pose='stand' WHERE room_id=? AND account=?",body.x,body.y,from.x,from.y,time,time+duration,room.id,account);return {message:'正在走向舞台位置'};
    }
    if(body.action==='roomPose'){if(!['stand','wave','dance'].includes(body.pose))fail(400,'THEATER_POSE','请选择舞台动作');const at=point(member,time);run('UPDATE theater_room_members SET pose=?,x=?,y=?,from_x=?,from_y=?,walk_at=?,walk_until=? WHERE room_id=? AND account=?',body.pose,at.x,at.y,at.x,at.y,time,time,room.id,account);return {message:'舞台动作已同步'};}
    let text;
    if(body.action==='roomAct'){const cue=sharedTheaterTimeline(stories(room.story_id),room.timeline_version)[room.cue_index];if(!cue||cue.id!==body.cueId||cue.roleId!==member.role_id)fail(409,'THEATER_CUE','现在还没有轮到你的台词');if(!cue.text)fail(409,'THEATER_NO_FIXED_LINE','请在下方输入框说出你的台词');text=cue.text;}
    else {text=body.text;if(typeof text!=='string'||text.trim().length<1||text.length>27||/[\u0000-\u001f\u007f]/.test(text))fail(400,'THEATER_TEXT','台词请输入1到27个字');text=text.trim();}
    run('UPDATE theater_room_members SET speech=?,speech_at=?,pose=\'wave\' WHERE room_id=? AND account=?',text,time,room.id,account);return {message:'台词已经送到这场演出'};
  }
  function read(account){return transaction(()=>view(account,now()));}
  function action(account,body){return transaction(()=>{const time=now(),extra=mutate(account,body,time);return {...view(account,time),...extra};});}
  function active(account){const member=currentMember(account);if(!member)return false;return ['lobby','performing'].includes(one('SELECT phase FROM theater_rooms WHERE id=?',member.room_id)?.phase);}
  function joinInvitation(account,invitation,time){
    sweep(time);const scope=context(requireProfile(account)),room=one('SELECT * FROM theater_rooms WHERE id=?',invitation.room_id);
    if(!room||room.phase!=='lobby'||room.id!==invitation.room_id||room.server!==scope.server||room.owner!==scope.owner||room.story_id!==invitation.story_id)fail(409,'THEATER_INVITE_UNAVAILABLE','这场演出已经变化');
    if(hasSoloActive(account)||active(account))fail(409,'THEATER_BUSY','请先退出自己当前的演出');
    return mutate(account,{action:'roomJoin',storyId:room.story_id,roleId:invitation.role_id},time);
  }
  return {view,mutate,read,action,active,sweep,joinInvitation};
}
