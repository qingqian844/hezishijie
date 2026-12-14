import {randomUUID,createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {YINWEI_MISSIONS as M,YINWEI_PRACTICE_RULES as R,yinweiMissionCatalog,defaultMissionAvatar,CHAPTER_BONUS} from './yinwei-mission-catalog.mjs';
import {TOWER_RULES as T} from './tower-catalog.mjs';
import {kuntaLessonReward} from './kunta-catalog.mjs';
import {APPEARANCE_RANGES as ranges,APPEARANCE_COLORS as colors,projectYinweiAppearance} from './yinwei-public-appearance.mjs';
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const progress=()=>({guard:false,wins:0,appearance:false,friendChallenges:0,towerWins:0});
const initial=()=>({version:3,index:0,level:1,progress:progress(),avatar:defaultMissionAvatar(),completed:[],battle:null,revision:0});
function fields(body,allowed){if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!allowed.includes(k)))fail(400,'YINWEI_FIELDS','请求包含不允许修改的字段');}
function token(value){if(typeof value!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(value))fail(400,'YINWEI_REQUEST','操作编号无效');return value;}
function avatarValue(value){
 const all=[...Object.keys(ranges),...colors];fields(value,all);
 if(all.some(k=>!Object.hasOwn(value,k)))fail(400,'YINWEI_APPEARANCE','形象数据不完整');const result={};
 for(const [key,max] of Object.entries(ranges)){if(!Number.isInteger(value[key])||value[key]<0||value[key]>=max)fail(400,'YINWEI_APPEARANCE','形象部件无效');result[key]=value[key];}
 for(const key of colors){if(typeof value[key]!=='string'||value[key].length!==7||!/^#[0-9a-f]{6}$/i.test(value[key]))fail(400,'YINWEI_APPEARANCE','形象颜色无效');result[key]=value[key].toLowerCase();}return result;
}
/** account is the cookie actor. Never expose the mutable internal state or accept
 * old BoxSave wins/level/XP as evidence. All operations run in one transaction. */
export function createYinweiMissionStore({db,one,run,transaction,setSave,now=Date.now,requireProfile,uuid=randomUUID,isKuntaBusy=()=>false,hasKunta=()=>false,onChapterCompleted=()=>{}}={}){
 db.exec('CREATE TABLE IF NOT EXISTS yinwei_mission_state(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,data TEXT NOT NULL CHECK(json_valid(data)),updated_at INTEGER NOT NULL) STRICT;');
 db.exec('CREATE TABLE IF NOT EXISTS yinwei_mission_duel_receipts(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,receipt_id TEXT NOT NULL,duel_id TEXT NOT NULL,recorded_at INTEGER NOT NULL,PRIMARY KEY(account,receipt_id)) STRICT;');
 db.exec('CREATE TABLE IF NOT EXISTS yinwei_mission_tower_receipts(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,receipt_id TEXT NOT NULL,battle_id TEXT NOT NULL,mission_id INTEGER NOT NULL CHECK(mission_id=3),guard_receipt_id TEXT NOT NULL,recorded_at INTEGER NOT NULL,PRIMARY KEY(account,receipt_id),UNIQUE(account,battle_id),UNIQUE(account,mission_id)) STRICT;');
 db.exec('CREATE TABLE IF NOT EXISTS yinwei_chapter_completions(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,mission_id INTEGER NOT NULL,receipt_id TEXT NOT NULL UNIQUE,growth_eligible INTEGER NOT NULL CHECK(growth_eligible IN(0,1)),completed_at INTEGER NOT NULL,PRIMARY KEY(account,mission_id)) STRICT;');
 function projectFriendChallenges(account,data){
  // Old releases capped this JSON counter at one even after accepting more
  // real challenges. Project only already-accepted mission receipts, never
  // all duel history or the saved counter. Completed chapters stay untouched.
  const m=M[data.index];
  if(data.index!==1||!m?.friendChallenge)return;
  if(!data.progress.guard||!Number.isFinite(data.progress.guardAt)){data.progress.friendChallenges=0;return;}
  const exists=one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='yinwei_duel_completions'");
  const accepted=exists?one("SELECT COUNT(DISTINCT m.duel_id) AS n FROM yinwei_mission_duel_receipts m JOIN yinwei_duel_completions c ON c.account=m.account AND c.receipt_id=m.receipt_id AND c.duel_id=m.duel_id WHERE m.account=? AND c.outcome IN('won','lost','draw')",account)?.n:0;
  data.progress.friendChallenges=Math.min(m.friendChallenges,Number(accepted||0));
 }
 const read=account=>{
  const row=one('SELECT data FROM yinwei_mission_state WHERE account=?',account),data=row?JSON.parse(row.data):initial();
  if(data.version<2){
   data.version=2;
   if(data.index===1){data.progress.guard=false;delete data.progress.guardAt;data.progress.friendChallenges=0;if(data.battle?.missionId===2)data.battle=null;}
  }
  if(data.version<3){
   // An unfinished legacy generic two-win section is not tower proof. Preserve
   // every completed section, chapter receipt and already-issued growth.
   if(data.index===2){data.progress=progress();if(data.battle?.missionId===3)data.battle=null;}
   data.version=3;
  }
  projectFriendChallenges(account,data);
  return data;
 };
 const write=(account,data)=>run('INSERT INTO yinwei_mission_state VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at',account,JSON.stringify(data),now());
 const current=data=>M[data.index];
 const ready=data=>{const m=current(data);return !!m&&(!m.guardScene||data.progress.guard)&&data.progress.wins>=m.wins&&(!m.towerTarget||Number(data.progress.towerWins)>=m.towerTarget.wins)&&(!m.appearance||data.progress.appearance)&&(!m.friendChallenge||Number(data.progress.friendChallenges)>=m.friendChallenges);};
 function requireScene(profile){if(!R.allowedScenes.includes(String(profile.scene)))fail(409,'YINWEI_SCENE','请先前往密道或隐卫道场');}
 function expire(data){if(data.battle?.status==='active'&&now()>=data.battle.expiresAt){data.battle.status='expired';data.battle.endedAt=now();data.revision++;return true;}return false;}
 // The normal save wins field-by-field just as it does in cards and duels.
 // Bind edits to the original account, revision and visible look. A concurrent
 // unrelated save is merged at commit time, never overwritten by the editor.
 function wardrobe(account,data) {
  const row=one("SELECT data FROM saves WHERE account=? AND slot='yinwei'",account);
  const avatar=projectYinweiAppearance(row,{data:JSON.stringify({avatar:data.avatar})})||defaultMissionAvatar();
  const fresh=!data.lookSaved&&!projectYinweiAppearance(row,null)&&Object.entries(defaultMissionAvatar()).every(([key,v])=>avatar[key]===v);
  const stamp=createHash('sha256').update(JSON.stringify([account,data.revision,avatar,fresh])).digest('hex');
  return {row,look:{avatar,fresh,stamp}};
 }
 function view(profile,data,extra={}){
  const m=current(data),battle=data.battle?Object.fromEntries(Object.entries(data.battle).filter(([k])=>k!=='receipts')):null;
  return {profile,yinweiMissions:{version:data.version,account:profile.account,revision:data.revision,chapter:R.chapter,level:data.level,activeId:m?.id??null,progress:Object.fromEntries(Object.entries(data.progress).filter(([key])=>key!=='guardReceiptId')),ready:ready(data),completed:data.completed.map(v=>({...v})),avatar:{...data.avatar},battle,missions:M.map((row,index)=>({...row,status:index<data.index?'completed':index===data.index?'active':'locked',unlocked:index<=data.index})),rules:{...R},reward:null,
   ...(setSave?{wardrobe:wardrobe(profile.account,data).look}:{}),
   enrolled:hasKunta(profile.account),chapterBonus:{...CHAPTER_BONUS,available:true},sectionRewards:Object.fromEntries(M.map(m=>[m.id,kuntaLessonReward(m.id)]))},catalog:yinweiMissionCatalog(),serverTime:now(),...extra};
 }
 function getYinweiMissions(account){return transaction(()=>{const profile=requireProfile(account),data=read(account);if(expire(data))write(account,data);return view(profile,data);});}
 function yinweiMissionAction(account,body){
  const allowed={guard:['action','missionId'],appearance:['action','avatar'],wardrobe:['action','avatar','stamp'],startBattle:['action','missionId','weapon','requestId'],turn:['action','battleId','turn','move','requestId'],complete:['action','missionId'],abandon:['action','battleId']};
  if(typeof body?.action!=='string'||!Object.hasOwn(allowed,body.action))fail(400,'YINWEI_ACTION','请选择有效的使命操作');fields(body,allowed[body.action]);
  return transaction(()=>{
   const profile=requireProfile(account),data=read(account);requireScene(profile);expire(data);const m=current(data);let message='',replayed=false,kuntaUpdated=null;
   if(body.action==='appearance'||body.action==='wardrobe'){
    const avatar=avatarValue(body.avatar);
    let previous=data.avatar;
    if(body.action==='wardrobe'){
     if(!setSave||profile.visitOwner||profile.visitTeamId)fail(409,'YINWEI_SCENE','请返回公共道场或密道');
     if(data.battle?.status==='active'||isKuntaBusy(account))fail(409,'YINWEI_BATTLE_ACTIVE','请在战斗结束后再保存形象');
     const {row,look}=wardrobe(account,data);
     if(body.stamp!==look.stamp)fail(409,'YINWEI_LOOK_STALE','形象或使命有更新，请重新打开确认');
     previous=look.avatar;
     const saved=row?JSON.parse(row.data):{};
     if(!saved||typeof saved!=='object'||Array.isArray(saved))fail(409,'YINWEI_SAVE_INVALID','原演练存档异常，暂未覆盖');
     setSave(account,'yinwei',{...saved,avatar,isFirstTime:false});
    }
    const changed=Object.keys(avatar).some(key=>avatar[key]!==previous[key]);
    data.avatar=avatar;data.lookSaved=true;
    if(changed&&m?.appearance)data.progress.appearance=true;
    message=changed?'新形象已保存':'形象没有变化';
   }else if(body.action==='guard'){
    if(!m||body.missionId!==m.id||!m.guardScene)fail(409,'YINWEI_MISSION','当前使命不需要这项操作');
    if(profile.scene!==m.guardScene||(m.towerTarget&&(profile.visitOwner||profile.visitTeamId)))fail(409,'YINWEI_GUARD_SCENE','请先到'+(m.towerTarget?'公共':'')+(m.guardScene==='midao'?'中央车站密道':'隐卫道场')+'找守卫');
    if(!m.towerTarget||!data.progress.guard){data.progress.guard=true;data.progress.guardAt=now();if(m.towerTarget)data.progress.guardReceiptId=uuid();}
    message='铁甲守卫：准备好后，就开始你的试炼吧。';
   }else if(body.action==='startBattle'){
    const requestId=token(body.requestId);if(!['wood','bamboo'].includes(body.weapon))fail(400,'YINWEI_WEAPON','请选择练习武器');
    if(data.battle?.startRequestId===requestId){if(data.battle.missionId!==body.missionId||data.battle.weapon!==body.weapon)fail(409,'YINWEI_REQUEST_CONFLICT','操作编号已用于其他请求');return view(profile,data,{replayed:true,message:'已恢复这场练习'});}
    if(!m||body.missionId!==m.id||!m.wins)fail(409,'YINWEI_MISSION','当前使命没有这项战斗');
    if(ready(data))fail(409,'YINWEI_READY','这项使命已经可以完成');if(m.guardScene&&!data.progress.guard)fail(409,'YINWEI_GUARD_REQUIRED','请先完成守卫交谈');
    if(data.battle?.status==='active'||isKuntaBusy(account))fail(409,'YINWEI_BATTLE_ACTIVE','当前练习还没有结束');
    const hp=32+m.id*3;data.battle={battleId:uuid(),startRequestId:requestId,missionId:m.id,status:'active',weapon:body.weapon,turn:0,playerHp:R.playerHp,playerMaxHp:R.playerHp,enemyHp:hp,enemyMaxHp:hp,enemyName:m.id===1?'地鼠练习偶':m.id===8?'试炼守卫':'试炼木偶',focusUsed:false,defends:0,attacks:0,startedAt:now(),nextTurnAt:now(),expiresAt:now()+R.battleExpiryMs,receipts:[],log:['练习开始，请选择行动。']};message='练习已开始';
   }else if(body.action==='turn'){
    const requestId=token(body.requestId),b=data.battle;if(!b||b.battleId!==body.battleId)fail(404,'YINWEI_BATTLE','这场练习不存在');
    const replay=b.receipts.find(r=>r.requestId===requestId);if(replay){if(replay.turn!==body.turn||replay.move!==body.move)fail(409,'YINWEI_REQUEST_CONFLICT','操作编号已用于其他行动');return view(profile,data,{replayed:true,message:'已恢复行动结果'});}
    if(b.status!=='active')fail(409,'YINWEI_BATTLE_FINISHED','练习已经结束');if(!Number.isInteger(body.turn)||body.turn!==b.turn)fail(409,'YINWEI_TURN','战斗回合已经变化，请刷新');
    if(!['attack','defend','focus'].includes(body.move))fail(400,'YINWEI_MOVE','请选择攻击、格挡或凝神');if(now()<b.nextTurnAt)fail(429,'YINWEI_TURN_FAST','请等待当前行动结束');
    if(body.move==='focus'&&b.focusUsed)fail(409,'YINWEI_FOCUS_USED','每场练习只能凝神一次');
    let line='';if(body.move==='attack'){const hit=b.weapon==='bamboo'?12:10;b.enemyHp=Math.max(0,b.enemyHp-hit);b.attacks++;line='武器攻击造成'+hit+'点伤害。';}
    else if(body.move==='defend'){b.defends++;b.enemyHp=Math.max(0,b.enemyHp-4);line='格挡反击造成4点伤害。';}
    else{b.focusUsed=true;b.playerHp=Math.min(b.playerMaxHp,b.playerHp+14);line='凝神恢复14点体力。';}
    if(b.enemyHp>0){const damage=body.move==='defend'?1:(m?.id===8?8:5);b.playerHp=Math.max(0,b.playerHp-damage);line+=' 对手造成'+damage+'点伤害。';}
    b.receipts.push({requestId,turn:body.turn,move:body.move});b.turn++;b.nextTurnAt=now()+R.minTurnMs;b.log=[...b.log.slice(-5),line];
    if(b.enemyHp<=0||b.playerHp<=0||b.turn>=R.maxTurns){b.status=b.enemyHp<=0?'won':'lost';b.endedAt=now();
     const qualifies=b.status==='won'&&m?.id===b.missionId&&(!m.focus||b.focusUsed)&&(!m.defends||b.defends>=m.defends)&&(!m.weapon||(b.weapon===m.weapon&&b.attacks>0));
     b.qualified=qualifies;if(qualifies)data.progress.wins=Math.min(m.wins,data.progress.wins+1);b.log.push(b.status==='won'?(qualifies?'胜利，已记入本节练习进度。':'胜利；还需按本节目标完成指定行动。'):'本次练习结束，可以再次挑战。');
    }message=line;
   }else if(body.action==='abandon'){
    if(!data.battle||data.battle.battleId!==body.battleId)fail(404,'YINWEI_BATTLE','这场练习不存在');if(data.battle.status==='active'){data.battle.status='abandoned';data.battle.endedAt=now();}message='已结束这场练习';
   }else if(body.action==='complete'){
    if(data.completed.some(row=>row.id===body.missionId))return view(profile,data,{replayed:true,message:'这项使命已经完成'});
    if(!m||body.missionId!==m.id)fail(409,'YINWEI_MISSION','请先完成当前使命');if(!ready(data))fail(409,'YINWEI_NOT_READY','请先完成本节实际操作');
    if(m.towerTarget&&(profile.visitOwner||profile.visitTeamId))fail(409,'YINWEI_SCENE','请先回到公共隐卫场景');
    if(isKuntaBusy(account))fail(409,'YINWEI_BATTLE_ACTIVE','请先结束当前昆塔修炼');
    const completion={id:m.id,receiptId:uuid(),completedAt:now(),reward:null};data.completed.push(completion);
    run('INSERT INTO yinwei_chapter_completions VALUES(?,?,?,?,?)',account,m.id,completion.receiptId,hasKunta(account)?1:0,completion.completedAt);
    const growth=onChapterCompleted(account,completion.receiptId);
    if(growth?.recorded){
     completion.reward=growth.reward??null;
     if(completion.reward?.coinsAdded||completion.reward?.chapterBonus)Object.assign(profile,requireProfile(account));
     kuntaUpdated={account,revision:growth.revision,...(growth.notifyOathMembers?{notifyOathMembers:growth.notifyOathMembers}:{})};
    }
    data.index++;data.level=M[data.index]?.level??10;data.progress=progress();data.battle=null;message=data.index===M.length?'新手试炼全部完成':'已完成 '+m.name;
   }
   data.revision++;write(account,data);return view(profile,data,{message,replayed,...(kuntaUpdated?{kuntaUpdated}:{})});
  });
 }
 // Called only by the authoritative duel settlement within its transaction.
 // Public actions cannot supply this event or select another participant.
 function recordYinweiFriendChallenge(account,event){
  const profile=requireProfile(account),data=read(account);
  if(event?.kind!=='friendChallenge'||event.completed!==true||event.reward!==null||event.scene!=='meditationRoom'||event.server!==profile.server||!['won','lost','draw'].includes(event.outcome))fail(400,'YINWEI_DUEL_RECEIPT','好友挑战回执无效');
  const receipt=one('SELECT * FROM yinwei_duel_completions WHERE duel_id=? AND account=? AND opponent=? AND receipt_id=? AND outcome=?',event.duelId,account,event.opponentAccount,event.receiptId,event.outcome);
  if(!receipt)fail(400,'YINWEI_DUEL_RECEIPT','好友挑战回执无效');
  const match=one('SELECT data FROM yinwei_duels WHERE id=?',event.duelId),startedAt=match?JSON.parse(match.data).startsAt:null;
  if(current(data)?.friendChallenge!==true||!data.progress.guard||!Number.isFinite(data.progress.guardAt)||!Number.isFinite(startedAt)||startedAt<data.progress.guardAt||profile.scene!=='meditationRoom')return {recorded:false};
  const added=run('INSERT OR IGNORE INTO yinwei_mission_duel_receipts VALUES(?,?,?,?)',account,event.receiptId,event.duelId,now());
  if(Number(added.changes)){projectFriendChallenges(account,data);data.revision++;write(account,data);}
  return {recorded:!!Number(added.changes)};
 }
 function isYinweiMissionBusy(account){const b=read(account).battle;return b?.status==='active'&&b.expiresAt>now();}
 // Captured only by authoritative startTower. Timestamps alone cannot prove
 // ordering when guard and battle creation happen in the same millisecond.
 function getYinweiTowerMissionScope(account){
  const profile=requireProfile(account),data=read(account),m=current(data),p=data.progress;
  if(!m?.towerTarget||!p.guard||!Number.isSafeInteger(p.guardAt)||typeof p.guardReceiptId!=='string'||profile.scene!==m.towerTarget.scene||profile.visitOwner||profile.visitTeamId)return null;
  return {version:3,missionId:m.id,guardReceiptId:p.guardReceiptId,guardAt:p.guardAt};
 }
 function recordYinweiTowerVictory(account,battleId){
  const profile=requireProfile(account),data=read(account),m=current(data);
  const receipt=one("SELECT * FROM yinwei_tower_completions WHERE account=? AND battle_id=? AND kind='kuntaTower'",account,battleId),row=one('SELECT data FROM kunta_tower_battles WHERE account=? AND id=?',account,battleId),battle=row?JSON.parse(row.data):null;
  if(!receipt||!battle||battle.kind!=='kuntaTower'||battle.mode!=='tower'||receipt.receipt_id!==battle.receiptId||receipt.rules_version!==T.version||battle.rulesVersion!==T.version||receipt.outcome!==battle.status||receipt.started_at!==battle.startedAt||receipt.completed_at!==battle.endedAt||receipt.target_id!==battle.target?.targetId||receipt.floor!==battle.floor)fail(400,'YINWEI_TOWER_RECEIPT','使命之塔回执无法核对');
  const target=m?.towerTarget,p=data.progress,scope=battle.missionScope;
  if(!target||receipt.outcome!=='won'||receipt.qualified!==1||battle.qualified!==true||battle.enemyHp!==0||battle.attacks<=0||receipt.target_id!==target.targetId||receipt.floor!==target.floor||battle.target?.floor!==target.floor||battle.target?.level!==target.level||battle.target?.scene!==target.scene||battle.scene!==target.scene||profile.scene!==target.scene||profile.server!==battle.server||profile.visitOwner||profile.visitTeamId||!p.guard||!Number.isSafeInteger(p.guardAt)||!scope||scope.version!==3||scope.missionId!==m.id||scope.guardReceiptId!==p.guardReceiptId||scope.guardAt!==p.guardAt||!Number.isSafeInteger(battle.startedAt)||battle.startedAt<p.guardAt)return {recorded:false};
  const added=run('INSERT OR IGNORE INTO yinwei_mission_tower_receipts VALUES(?,?,?,?,?,?)',account,receipt.receipt_id,battleId,m.id,p.guardReceiptId,now());
  if(Number(added.changes)){p.towerWins=Math.min(target.wins,Number(p.towerWins||0)+1);data.revision++;write(account,data);}
  return {recorded:!!Number(added.changes),revision:data.revision};
 }
 return {getYinweiMissions,yinweiMissionAction,yinweiMissionCatalog,recordYinweiFriendChallenge,isYinweiMissionBusy,getYinweiTowerMissionScope,recordYinweiTowerVictory:(account,battleId)=>transaction(()=>recordYinweiTowerVictory(account,battleId))};
}
