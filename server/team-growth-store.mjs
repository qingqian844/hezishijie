import {createHash,randomUUID} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {TEAM_GROWTH_RULES as R,TEAM_RELICS,TEAM_RANK_NAMES} from './team-growth-catalog.mjs';
import {createTeamOnlineContributionStore} from './team-online-contribution-store.mjs';
export {TEAM_GROWTH_RULES,TEAM_RELICS,TEAM_RANK_NAMES} from './team-growth-catalog.mjs';
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v);
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
function fields(value,allowed){if(!plain(value)||Object.keys(value).length!==allowed.length||Object.keys(value).some(k=>!allowed.includes(k)))fail(400,'TEAM_GROWTH_FIELDS','请求包含不允许的字段');}
function positive(value){if(!Number.isSafeInteger(value)||value<1)fail(400,'INVALID_TEAM_ID','请选择有效的堂');return value;}

export function createTeamGrowthStore({db,one,run,transaction,now=Date.now,requireProfile,persist,getMembership,getTeamRow,getPresence,getLiveActor}={}){
  db.exec(`CREATE TABLE IF NOT EXISTS team_growth_state(team_id INTEGER PRIMARY KEY REFERENCES teams(id),data TEXT NOT NULL CHECK(json_valid(data)),updated_at INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS team_growth_members(account TEXT PRIMARY KEY REFERENCES users(account),team_id INTEGER NOT NULL REFERENCES teams(id),joined_at INTEGER NOT NULL,rank TEXT NOT NULL CHECK(rank IN('member','guard','elder','deputy')),contribution INTEGER NOT NULL CHECK(contribution>=0),day TEXT NOT NULL,day_contribution INTEGER NOT NULL CHECK(day_contribution BETWEEN 0 AND 10)) STRICT;
    CREATE TABLE IF NOT EXISTS team_growth_receipts(account TEXT NOT NULL REFERENCES users(account),request_id TEXT NOT NULL,team_id INTEGER NOT NULL REFERENCES teams(id),action TEXT NOT NULL,body_hash TEXT NOT NULL,result TEXT NOT NULL CHECK(json_valid(result)),created_at INTEGER NOT NULL,PRIMARY KEY(account,request_id)) STRICT;
    CREATE TABLE IF NOT EXISTS team_growth_salary(account TEXT NOT NULL REFERENCES users(account),day TEXT NOT NULL,team_id INTEGER NOT NULL REFERENCES teams(id),result TEXT NOT NULL CHECK(json_valid(result)),PRIMARY KEY(account,day)) STRICT;
    CREATE TABLE IF NOT EXISTS team_chat_messages(id INTEGER PRIMARY KEY AUTOINCREMENT,team_id INTEGER NOT NULL REFERENCES teams(id),sender TEXT NOT NULL REFERENCES users(account),sender_name TEXT NOT NULL,text TEXT NOT NULL,original_hash TEXT NOT NULL,request_id TEXT NOT NULL,created_at INTEGER NOT NULL,retracted INTEGER NOT NULL CHECK(retracted IN(0,1)),UNIQUE(sender,request_id)) STRICT;
    CREATE INDEX IF NOT EXISTS team_chat_history ON team_chat_messages(team_id,id);
    CREATE TABLE IF NOT EXISTS team_chat_reads(account TEXT NOT NULL REFERENCES users(account),team_id INTEGER NOT NULL REFERENCES teams(id),joined_at INTEGER NOT NULL,through_id INTEGER NOT NULL CHECK(through_id>=0),updated_at INTEGER NOT NULL,PRIMARY KEY(account,team_id)) STRICT;
    CREATE TABLE IF NOT EXISTS team_chat_versions(team_id INTEGER PRIMARY KEY REFERENCES teams(id),revision INTEGER NOT NULL CHECK(revision>=0)) STRICT;
    CREATE TABLE IF NOT EXISTS team_growth_contribution_days(account TEXT NOT NULL REFERENCES users(account),day TEXT NOT NULL,granted INTEGER NOT NULL CHECK(granted BETWEEN 0 AND 10),PRIMARY KEY(account,day)) STRICT;
    INSERT OR IGNORE INTO team_growth_contribution_days SELECT account,day,day_contribution FROM team_growth_members;`);
  const online=createTeamOnlineContributionStore({db,one,run,transaction,now,requireProfile,getMembership,getPresence,getLiveActor});
  const all=(q,...args)=>db.prepare(q).all(...args);
  function clock(){const t=now();if(!Number.isSafeInteger(t)||t<0||t>253402271999999)fail(503,'TEAM_GROWTH_CLOCK','堂时钟暂不可用');return t;}
  const day=t=>new Date(t+28800000).toISOString().slice(0,10);
  function actor(account){const p=requireProfile(requireAccount(account));if(p?.account!==account)fail(403,'TEAM_GROWTH_ACCOUNT','只能操作本人');return p;}
  function member(account,teamId){actor(account);const m=getMembership(account);if(!m||teamId!==undefined&&m.team_id!==positive(teamId))fail(403,'TEAM_MEMBERSHIP_REQUIRED','你已不是这个堂的成员');return {membership:m,team:getTeamRow(m.team_id)};}
  const initial=()=>({version:R.version,revision:0,gold:0,level:1,badgeLevel:1,relicLevel:1,relicXp:0,relicKind:''});
  const read=id=>{const row=one('SELECT data FROM team_growth_state WHERE team_id=?',id);return row?JSON.parse(row.data):initial();};
  function write(id,state,time){if(!Number.isSafeInteger(state.revision)||state.revision>=Number.MAX_SAFE_INTEGER)fail(409,'TEAM_GROWTH_REVISION','堂版本已达到上限');state.revision++;run('INSERT INTO team_growth_state VALUES(?,?,?) ON CONFLICT(team_id) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at',id,JSON.stringify(state),time);}
  function memberState(m,time){const row=one('SELECT * FROM team_growth_members WHERE account=?',m.account),used=one('SELECT granted FROM team_growth_contribution_days WHERE account=? AND day=?',m.account,day(time))?.granted||0;return row&&row.team_id===m.team_id&&row.joined_at===m.joined_at?{...row,day_contribution:Math.max(used,row.day===day(time)?row.day_contribution:0),day:day(time)}:{account:m.account,team_id:m.team_id,joined_at:m.joined_at,rank:'member',contribution:0,day:day(time),day_contribution:used};}
  function writeMember(s){run('INSERT INTO team_growth_members VALUES(?,?,?,?,?,?,?) ON CONFLICT(account) DO UPDATE SET team_id=excluded.team_id,joined_at=excluded.joined_at,rank=excluded.rank,contribution=excluded.contribution,day=excluded.day,day_contribution=excluded.day_contribution',s.account,s.team_id,s.joined_at,s.rank,s.contribution,s.day,s.day_contribution);}
  function rankOf(account){const m=getMembership(account);return !m?null:m.role==='owner'?'owner':memberState(m,clock()).rank;}
  const canOfficer=account=>['owner','deputy'].includes(rankOf(account));
  const recipients=id=>all('SELECT account FROM team_members WHERE team_id=? ORDER BY account',id).map(m=>m.account);
  function inResidence(p,m,team){return p.scene==='tang'&&p.visitTeamId===m.team_id&&p.visitOwner===team.owner&&Number.isSafeInteger(p.server)&&p.server>=1&&p.server<=120;}
  function growthView(account,time=clock()){
    const m=getMembership(account);if(!m)return null;
    const team=getTeamRow(m.team_id),state=read(m.team_id),own=memberState(m,time),rank=m.role==='owner'?'owner':own.rank;
    return {teamId:m.team_id,teamName:team.name,...state,rules:R,relics:TEAM_RELICS,rank,rankName:TEAM_RANK_NAMES[rank],contribution:own.contribution,dailyContribution:own.day_contribution,
      costs:{level:state.level>=R.maxLevel?null:state.level*R.levelGoldPerLevel,badge:state.badgeLevel>=R.maxBadgeLevel?null:state.badgeLevel*R.badgeCoinsPerLevel,relic:state.relicLevel>=R.maxRelicLevel?null:state.relicLevel*R.relicGoldPerLevel,relicXp:state.relicLevel*R.relicXpPerLevel},
      salary:{day:day(time),claimed:!!one('SELECT 1 FROM team_growth_salary WHERE account=? AND day=?',account,day(time)),coins:R.salaryMultipliers[rank]*state.level*state.badgeLevel,items:[],itemRulesRecovered:false},
      permissions:{owner:rank==='owner',officer:['owner','deputy'].includes(rank),inResidence:inResidence(actor(account),m,team)},
      members:all('SELECT * FROM team_members WHERE team_id=? ORDER BY joined_at,account',m.team_id).map(row=>{const p=actor(row.account),r=rankOf(row.account);return {account:p.account,name:p.name,rank:r,rankName:TEAM_RANK_NAMES[r],contribution:memberState(row,time).contribution};}),combatRelicIntegrated:false,onlineContribution:online.getTeamOnlineContribution(account)};
  }
  function getTeamGrowth(account){const p=actor(account),time=clock();return {profile:p,growth:growthView(account,time),serverTime:time};}
  function teamGrowthAction(account,body){
    const extra={donate:['amount'],upLevel:[],upBadge:[],upRelic:[],setRelic:['kind'],setRank:['target','rank'],salary:[]};
    if(!plain(body)||!Object.hasOwn(extra,body.action))fail(400,'TEAM_GROWTH_ACTION','请选择堂成长操作');
    const keys=['action','version','requestId','teamId','expectedRevision',...extra[body.action]];fields(body,keys);positive(body.teamId);
    if(body.version!==R.version||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0)fail(409,'TEAM_GROWTH_VERSION','堂规则或版本已更新，请重新读取');
    if(!uuid(body.requestId))fail(400,'TEAM_GROWTH_REQUEST','操作编号无效');
    const canonical=Object.fromEntries(keys.map(k=>[k,body[k]])),bodyHash=hash(canonical);
    return transaction(()=>{
      const profile=structuredClone(actor(account)),time=clock(),old=one('SELECT * FROM team_growth_receipts WHERE account=? AND request_id=?',account,body.requestId);
      if(old){if(old.body_hash!==bodyHash)fail(409,'TEAM_GROWTH_REQUEST_CONFLICT','此编号已用于其他操作');return {profile,growth:growthView(account,time),operation:JSON.parse(old.result),replayed:true,notifyAccounts:[],serverTime:time};}
      const {membership:m,team}=member(account,body.teamId),state=read(m.team_id),own=memberState(m,time),rank=m.role==='owner'?'owner':own.rank;
      if(!inResidence(profile,m,team))fail(409,'TEAM_RESIDENCE_REQUIRED','请先进入本堂驻地操作');
      if(state.revision!==body.expectedRevision)fail(409,'TEAM_GROWTH_REVISION','堂资料已更新，请重新读取');
      if(['upLevel','upRelic','setRelic','setRank'].includes(body.action)&&rank!=='owner')fail(403,'TEAM_OWNER_REQUIRED','只有堂主可以进行这个操作');
      const before={coins:profile.coins,inventory:JSON.stringify(profile.inventory),bank:profile.bankCoins},effect={coins:0,gold:0};
      if(body.action==='donate'){
        if(!Number.isSafeInteger(body.amount)||body.amount<R.minDonation||body.amount>R.maxDonation||body.amount%100)fail(400,'TEAM_DONATION','捐赠需100至10000盒币，且为100的整数倍');
        if(profile.coins<body.amount)fail(409,'INSUFFICIENT_FUNDS','盒币不足');const gold=body.amount/R.coinsPerGold,contribution=Math.min(R.maxDailyContribution-own.day_contribution,Math.floor(body.amount/R.coinsPerContribution));
        profile.coins-=body.amount;state.gold+=gold;state.relicXp+=gold;own.contribution+=contribution;own.day_contribution+=contribution;writeMember(own);run('INSERT INTO team_growth_contribution_days VALUES(?,?,?) ON CONFLICT(account,day) DO UPDATE SET granted=excluded.granted',account,day(time),own.day_contribution);Object.assign(effect,{coins:-body.amount,gold,contribution});
      }else if(body.action==='upLevel'||body.action==='upRelic'){
        const key=body.action==='upLevel'?'level':'relicLevel',cap=key==='level'?R.maxLevel:R.maxRelicLevel,cost=state[key]*(key==='level'?R.levelGoldPerLevel:R.relicGoldPerLevel);
        if(state[key]>=cap)fail(409,'TEAM_GROWTH_MAX','已经达到最高等级');if(state.gold<cost)fail(409,'TEAM_GOLD_REQUIRED','堂金币不足');
        if(key==='relicLevel'&&(!state.relicKind||state.relicXp<state.relicLevel*R.relicXpPerLevel))fail(409,'TEAM_RELIC_GROWTH','请先选定堂器并通过捐赠积累成长');
        state.gold-=cost;if(key==='relicLevel')state.relicXp-=state.relicLevel*R.relicXpPerLevel;state[key]++;Object.assign(effect,{gold:-cost,level:state[key]});
      }else if(body.action==='upBadge'){
        if(state.badgeLevel>=R.maxBadgeLevel)fail(409,'TEAM_GROWTH_MAX','堂徽已经满级');const cost=state.badgeLevel*R.badgeCoinsPerLevel;if(profile.coins<cost)fail(409,'INSUFFICIENT_FUNDS','升级堂徽所需盒币不足');profile.coins-=cost;state.badgeLevel++;Object.assign(effect,{coins:-cost,level:state.badgeLevel});
      }else if(body.action==='setRelic'){
        if(state.relicKind)fail(409,'TEAM_RELIC_SET','堂器已选定，不能更换');if(!TEAM_RELICS.some(r=>r.id===body.kind))fail(400,'TEAM_RELIC_KIND','请选择有效的堂器');state.relicKind=body.kind;effect.kind=body.kind;
      }else if(body.action==='setRank'){
        requireAccount(body.target);if(!['member','guard','elder','deputy'].includes(body.rank))fail(400,'TEAM_RANK','请选择有效官职');const target=member(body.target,m.team_id).membership;if(target.role==='owner')fail(403,'TEAM_OWNER_RANK','不能改变堂主官职');const targetState=memberState(target,time);targetState.rank=body.rank;writeMember(targetState);Object.assign(effect,{target:body.target,rank:body.rank});
      }else{
        const today=day(time);if(one('SELECT 1 FROM team_growth_salary WHERE account=? AND day=?',account,today))fail(409,'TEAM_SALARY_CLAIMED','今天的俸禄已经领取');const coins=R.salaryMultipliers[rank]*state.level*state.badgeLevel;profile.coins+=coins;effect.coins=coins;effect.items=[];effect.day=today;
      }
      if(!Number.isSafeInteger(profile.coins)||profile.coins<0||profile.coins>R.maxBalance||!Number.isSafeInteger(state.gold)||state.gold<0||state.gold>R.maxBalance)fail(409,'TEAM_GROWTH_BALANCE','余额已达到上限');
      write(m.team_id,state,time);
      const operation={id:randomUUID(),requestId:body.requestId,action:body.action,version:R.version,teamId:m.team_id,revision:state.revision,effect,createdAt:time};
      if(body.action==='salary')run('INSERT INTO team_growth_salary VALUES(?,?,?,?)',account,effect.day,m.team_id,JSON.stringify(operation));
      run('INSERT INTO team_growth_receipts VALUES(?,?,?,?,?,?,?)',account,body.requestId,m.team_id,body.action,bodyHash,JSON.stringify(operation),time);
      persist(profile);if(JSON.stringify(profile.inventory)!==before.inventory||profile.bankCoins!==before.bank)throw Error('Team growth must preserve inventory and bank');
      return {profile,growth:growthView(account,time),operation,replayed:false,notifyAccounts:recipients(m.team_id),serverTime:time};
    });
  }
  function teamSummary(account,teamId){
    const s=read(teamId),relic=TEAM_RELICS.find(item=>item.id===s.relicKind);
    return {level:s.level,experience:s.relicXp,experienceRequired:s.relicLevel*R.relicXpPerLevel,
      growthAvailable:true,badgeLevel:s.badgeLevel,relicLevel:s.relicLevel,
      relicKind:relic?.id||'',relicName:relic?.name||'',relicMaxed:s.relicLevel>=R.maxRelicLevel};
  }
  function onTeamMembershipChanged(account){const m=getMembership(account),row=one('SELECT * FROM team_growth_members WHERE account=?',account);if(!m||row&&(m.team_id!==row.team_id||m.joined_at!==row.joined_at)){run('DELETE FROM team_growth_members WHERE account=?',account);run('DELETE FROM team_chat_reads WHERE account=?',account);}}
  function chatVersion(teamId){return one('SELECT revision FROM team_chat_versions WHERE team_id=?',teamId)?.revision||0;}
  function bump(teamId){const current=chatVersion(teamId);if(current>=Number.MAX_SAFE_INTEGER)fail(409,'TEAM_CHAT_REVISION','堂群聊版本已达到上限');run('INSERT INTO team_chat_versions VALUES(?,1) ON CONFLICT(team_id) DO UPDATE SET revision=revision+1',teamId);return current+1;}
  function chatMessage(row){return {id:row.id,teamId:row.team_id,sender:{account:row.sender,name:row.sender_name},text:row.text,createdAt:row.created_at,retracted:!!row.retracted,requestId:row.request_id};}
  function chatMeta(account,m){const cursor=one('SELECT * FROM team_chat_reads WHERE account=? AND team_id=?',account,m.team_id),through=cursor?.joined_at===m.joined_at?cursor.through_id:0;return {throughId:through,unread:one('SELECT count(*) n FROM team_chat_messages WHERE team_id=? AND sender<>? AND id>? AND created_at>=?',m.team_id,account,through,m.joined_at).n};}
  // Only the membership of the signed-in player is projected into 唛唛.
  // Looking at the notebook must not mark messages read or expose history.
  function teamChatSummary(account){
    const current=getMembership(account);
    if(!current)return null;
    return {id:current.team_id,name:current.name,unread:chatMeta(account,current).unread};
  }
  function getTeamChat(account,options={}){
    if(!plain(options)||Object.keys(options).some(k=>!['teamId','beforeId','limit'].includes(k)))fail(400,'TEAM_CHAT_FIELDS','群聊查询包含不允许的字段');
    const {membership:m,team}=member(account,options.teamId),limit=options.limit??R.chatHistory,before=options.beforeId;
    if(!Number.isSafeInteger(limit)||limit<1||limit>R.chatHistory||before!==undefined&&(!Number.isSafeInteger(before)||before<1))fail(400,'TEAM_CHAT_PAGE','群聊页码无效');
    const rows=all('SELECT * FROM team_chat_messages WHERE team_id=? AND created_at>=? AND id<? ORDER BY id DESC LIMIT ?',m.team_id,m.joined_at,before??Number.MAX_SAFE_INTEGER,limit).reverse();
    return {owner:{account},team:{id:team.id,name:team.name},messages:rows.map(chatMessage),revision:chatVersion(m.team_id),...chatMeta(account,m),serverTime:clock(),members:recipients(m.team_id).map(a=>({account:a,name:actor(a).name,rank:rankOf(a)}))};
  }
  function sendTeamChat(account,body){
    fields(body,['teamId','requestId','text']);positive(body.teamId);if(!uuid(body.requestId))fail(400,'TEAM_CHAT_REQUEST','发送编号无效');
    if(typeof body.text!=='string'||body.text.length>2048)fail(400,'TEAM_CHAT_TEXT','堂群消息需要1至120个字');const text=body.text.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f]/g,'').trim();if(!text||Array.from(text).length>R.chatMaxLength||/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(text))fail(400,'TEAM_CHAT_TEXT','堂群消息需要1至120个字');
    return transaction(()=>{
      const {membership:m}=member(account,body.teamId),p=actor(account),time=clock(),originalHash=hash({teamId:m.team_id,text}),old=one('SELECT * FROM team_chat_messages WHERE sender=? AND request_id=?',account,body.requestId);
      if(old){if(old.original_hash!==originalHash)fail(409,'TEAM_CHAT_REQUEST_CONFLICT','发送编号已用于其他消息');return {message:chatMessage(old),replayed:true,revision:chatVersion(m.team_id),notifyAccounts:[],serverTime:time};}
      const last=one('SELECT max(created_at) t FROM team_chat_messages WHERE sender=?',account)?.t;if(last!==null&&last!==undefined&&time-last<R.chatMinIntervalMs)fail(429,'TEAM_CHAT_FAST','消息发送过快，请稍候');
      if(one('SELECT count(*) n FROM team_chat_messages WHERE sender=? AND created_at>?',account,time-60000).n>=R.chatPerMinute)fail(429,'TEAM_CHAT_LIMIT','这一分钟堂群消息过多，请稍候');
      const result=run('INSERT INTO team_chat_messages(team_id,sender,sender_name,text,original_hash,request_id,created_at,retracted) VALUES(?,?,?,?,?,?,?,0)',m.team_id,account,p.name,text,originalHash,body.requestId,time),row=one('SELECT * FROM team_chat_messages WHERE id=?',Number(result.lastInsertRowid));
      return {message:chatMessage(row),replayed:false,revision:bump(m.team_id),notifyAccounts:recipients(m.team_id),serverTime:time};
    });
  }
  function markTeamChatRead(account,body){fields(body,['teamId','throughId']);positive(body.teamId);if(!Number.isSafeInteger(body.throughId)||body.throughId<0)fail(400,'TEAM_CHAT_CURSOR','已读位置无效');return transaction(()=>{const {membership:m}=member(account,body.teamId);if(body.throughId&&!one('SELECT 1 FROM team_chat_messages WHERE id=? AND team_id=? AND created_at>=?',body.throughId,m.team_id,m.joined_at))fail(404,'TEAM_CHAT_MESSAGE','这条消息不属于当前堂会话');const through=Math.max(chatMeta(account,m).throughId,body.throughId),time=clock();run('INSERT INTO team_chat_reads VALUES(?,?,?,?,?) ON CONFLICT(account,team_id) DO UPDATE SET joined_at=excluded.joined_at,through_id=excluded.through_id,updated_at=excluded.updated_at',account,m.team_id,m.joined_at,through,time);return {teamId:m.team_id,...chatMeta(account,m),serverTime:time};});}
  function retractTeamChat(job){const c=job?.context;if(c?.field!=='teamChat'||!Number.isSafeInteger(c.id)||!Number.isSafeInteger(c.teamId))return {profiles:[],notifyAccounts:[]};const row=one('SELECT * FROM team_chat_messages WHERE id=? AND team_id=? AND sender=? AND text=?',c.id,c.teamId,job.account,job.text);if(!row)return {profiles:[],notifyAccounts:[]};run("UPDATE team_chat_messages SET text='[内容已撤回]',retracted=1 WHERE id=?",row.id);bump(row.team_id);return {profiles:[],notifyAccounts:[...new Set([job.account,...recipients(row.team_id)])]};}
  return {...online,getTeamGrowth,teamGrowthAction,teamChatSummary,getTeamChat,sendTeamChat,markTeamChatRead,retractTeamChat,teamGrowthSummary:teamSummary,getTeamRank:rankOf,canTeamOfficer:canOfficer,onTeamMembershipChanged};
}
