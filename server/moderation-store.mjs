import {createHash,randomUUID} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {normalizeModerationIp,moderationIpSegment} from './moderation-ip.mjs';

export const MODERATION_POLICY_VERSION='game-text-ai-v1';
export const MODERATION_CONFIDENCE=0.95;
export const MODERATION_CHANNELS=Object.freeze(['nickname','chat','privateChat','postal','homeGift','teamName','teamAnnouncement','oathName','dreamText','fleaSign','theaterSpeech']);
export const MODERATION_CATEGORIES=Object.freeze(['severe_abuse','threat','sexual_obscenity','scam_illegal_solicitation','hate_discrimination']);
export const moderationTextHash=text=>createHash('sha256').update(text,'utf8').digest('hex');
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value)&&[Object.prototype,null].includes(Object.getPrototypeOf(value));
function keys(value,allowed,required=allowed){if(!plain(value)||Object.keys(value).some(key=>!allowed.includes(key))||required.some(key=>!Object.hasOwn(value,key)))fail(400,'MODERATION_FIELDS','审核数据格式无效');}

export function validateModerationDecision(text,value){
  if(typeof value==='string'){if(Buffer.byteLength(value)>8192)fail(400,'MODERATION_DECISION','审核结果格式无效');try{value=JSON.parse(value);}catch{fail(400,'MODERATION_DECISION','审核结果格式无效');}}
  if(!plain(value)||Object.keys(value).sort().join(',')!=='category,confidence,evidence,verdict'||!['allow','violation'].includes(value.verdict)||typeof value.confidence!=='number'||!Number.isFinite(value.confidence)||value.confidence<0||value.confidence>1||!Array.isArray(value.evidence)||value.evidence.length>3)fail(400,'MODERATION_DECISION','审核结果格式无效');
  if(value.verdict==='allow'){if(value.category!=='none'||value.evidence.length)fail(400,'MODERATION_DECISION','审核结果格式无效');}
  else if(!MODERATION_CATEGORIES.includes(value.category)||!value.evidence.length||value.evidence.some(quote=>typeof quote!=='string'||quote!==quote.trim()||Array.from(quote).length<2||!text.includes(quote)))fail(400,'MODERATION_DECISION','审核证据须来自实际文本');
  return {verdict:value.verdict,category:value.category,confidence:value.confidence,evidence:[...new Set(value.evidence)]};
}
function review(text,decision,confirmation){
  const first=validateModerationDecision(text,decision);if(first.verdict==='allow')return first;
  const second=validateModerationDecision(text,confirmation);
  if(first.confidence<MODERATION_CONFIDENCE||second.confidence<MODERATION_CONFIDENCE||second.verdict!=='violation'||first.category!==second.category)fail(409,'MODERATION_REVIEW','审核尚待确认');
  return {...first,confidence:Math.min(first.confidence,second.confidence),confirmationEvidence:second.evidence};
}
function safeContext(value={}){
  // This is trusted server metadata, never a profile, provider config or model
  // prompt. JSON bounds also prevent accidental secrets/body snapshots.
  const allowed=['messageId','letterId','giftId','teamId','groupId','storyId','signId','roomId','speechId','chatId','id','recipient','peer','owner','scene','server','visitOwner','profileRevision','field','sourceId','requestId','plantedAt','speechAt'];
  keys(value,allowed,[]);for(const child of Object.values(value))if(child!==null&&!(typeof child==='string'&&child.length<=200||typeof child==='number'&&Number.isSafeInteger(child)&&child>=0||typeof child==='boolean'))fail(400,'MODERATION_CONTEXT','审核上下文无效');
  return JSON.stringify(Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b))));
}
function callback(fn){return typeof fn==='function'&&fn.constructor.name!=='AsyncFunction';}
const duration=[0,5*60000,60*60000,24*60*60000];

export function createModerationStore({db,now=Date.now,getProfile,persist,transaction,onViolation,isHistoricalContent}={}){
  if(!db||![now,getProfile,transaction].every(callback)||persist!==undefined&&!callback(persist)||onViolation!==undefined&&!callback(onViolation)||isHistoricalContent!==undefined&&!callback(isHistoricalContent))throw new TypeError('Moderation requires synchronous trusted storage callbacks');
  const channels=MODERATION_CHANNELS.map(value=>"'"+value+"'").join(','),categories=MODERATION_CATEGORIES.map(value=>"'"+value+"'").join(',');
  db.exec(`CREATE TABLE IF NOT EXISTS moderation_jobs(
    id INTEGER PRIMARY KEY AUTOINCREMENT,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,channel TEXT NOT NULL CHECK(channel IN (${channels})),
    event_id TEXT NOT NULL,text TEXT,text_hash TEXT NOT NULL CHECK(length(text_hash)=64),policy_version TEXT NOT NULL,ip TEXT,ip_segment TEXT,context TEXT NOT NULL CHECK(json_valid(context)),
    state TEXT NOT NULL CHECK(state IN ('pending','leased','allowed','violation')),attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0),available_at INTEGER NOT NULL CHECK(available_at>=0),created_at INTEGER NOT NULL CHECK(created_at>=0),updated_at INTEGER NOT NULL CHECK(updated_at>=0),completed_at INTEGER,
    worker_id TEXT,lease_token TEXT,lease_until INTEGER,completion_token TEXT,result_json TEXT CHECK(result_json IS NULL OR json_valid(result_json)),last_error TEXT,
    UNIQUE(account,channel,event_id),CHECK(text IS NULL OR length(text) BETWEEN 1 AND 2000),CHECK(state IN ('allowed','violation') OR text IS NOT NULL)) STRICT;
    CREATE INDEX IF NOT EXISTS moderation_pending ON moderation_jobs(state,available_at,lease_until,id);
    CREATE TABLE IF NOT EXISTS moderation_allow_cache(policy_version TEXT NOT NULL,channel TEXT NOT NULL,text_hash TEXT NOT NULL CHECK(length(text_hash)=64),confidence REAL NOT NULL CHECK(confidence BETWEEN 0 AND 1),reviewed_at INTEGER NOT NULL CHECK(reviewed_at>=0),PRIMARY KEY(policy_version,channel,text_hash)) STRICT;
    CREATE TABLE IF NOT EXISTS moderation_accounts(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,violation_count INTEGER NOT NULL CHECK(violation_count>=0),muted_until INTEGER NOT NULL CHECK(muted_until>=0),ip_banned_until INTEGER NOT NULL CHECK(ip_banned_until>=0),last_violation_at INTEGER) STRICT;
    CREATE TABLE IF NOT EXISTS moderation_ip_bans(segment TEXT PRIMARY KEY,banned_until INTEGER NOT NULL CHECK(banned_until>=0),updated_at INTEGER NOT NULL CHECK(updated_at>=0)) STRICT;
    CREATE TABLE IF NOT EXISTS moderation_violations(job_id INTEGER PRIMARY KEY REFERENCES moderation_jobs(id) ON DELETE CASCADE,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,event_id TEXT NOT NULL,category TEXT NOT NULL CHECK(category IN (${categories})),confidence REAL NOT NULL CHECK(confidence BETWEEN 0 AND 1),text_hash TEXT NOT NULL CHECK(length(text_hash)=64),evidence_json TEXT NOT NULL CHECK(json_valid(evidence_json)),ip_segment TEXT,created_at INTEGER NOT NULL CHECK(created_at>=0),strike INTEGER NOT NULL CHECK(strike>0),muted_until INTEGER NOT NULL CHECK(muted_until>=0),ip_banned_until INTEGER NOT NULL CHECK(ip_banned_until>=0)) STRICT;`);
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  function time(){const at=now();if(!Number.isSafeInteger(at)||at<0)fail(409,'MODERATION_TIME','服务器时间无效');return at;}
  function user(account){requireAccount(account);const profile=getProfile(account);if(!profile)fail(404,'ACCOUNT_NOT_FOUND','账号不存在');return profile;}
  function status(account,at=time()){const row=one('SELECT * FROM moderation_accounts WHERE account=?',account);return {account,violationCount:row?.violation_count??0,mutedUntil:row?.muted_until??0,ipBannedUntil:row?.ip_banned_until??0,muted:(row?.muted_until??0)>at,ipBanned:(row?.ip_banned_until??0)>at,lastViolationAt:row?.last_violation_at??null,serverTime:at};}
  function getModerationStatus(account,ip){user(account);const at=time(),current=status(account,at),segment=moderationIpSegment(ip),networkUntil=segment?one('SELECT banned_until FROM moderation_ip_bans WHERE segment=?',segment)?.banned_until??0:0;return {account,violations:current.violationCount,mutedUntil:current.mutedUntil,ipBanUntil:Math.max(current.ipBannedUntil,networkUntil),serverTime:at};}
  function blocked(code,until,at){const error=new ApiError(403,code,code==='MODERATION_MUTED'?'你当前处于禁言中，请稍后再试':'当前网络处于临时封禁中，请稍后再试');error.until=until;error.retryAfter=Math.max(1,Math.ceil((until-at)/1000));throw error;}
  function assertIpAllowed(ip){const at=time(),segment=moderationIpSegment(ip),until=segment?one('SELECT banned_until FROM moderation_ip_bans WHERE segment=?',segment)?.banned_until??0:0;if(until>at)blocked('MODERATION_IP_BANNED',until,at);return {allowed:true,serverTime:at};}
  function assertCanSpeak(account,ip){user(account);assertIpAllowed(ip);const current=status(account);if(current.ipBanned)blocked('MODERATION_IP_BANNED',current.ipBannedUntil,current.serverTime);if(current.muted)blocked('MODERATION_MUTED',current.mutedUntil,current.serverTime);return getModerationStatus(account,ip);}
  function job(row){return {id:row.id,account:row.account,channel:row.channel,text:row.text,textHash:row.text_hash,eventId:row.event_id,ip:row.ip,ipSegment:row.ip_segment,context:JSON.parse(row.context),policyVersion:row.policy_version,state:row.state,attempts:row.attempts,createdAt:row.created_at,availableAt:row.available_at,workerId:row.worker_id,leaseToken:row.lease_token,leaseUntil:row.lease_until};}
  function replacement(result,currentJob){if(!onViolation)return {};const before=getProfile(currentJob.account)?.name,out=onViolation(result,currentJob);if(out&&typeof out.then==='function')throw new TypeError('Moderation replacement must complete synchronously');if(result.staleNickname&&getProfile(currentJob.account)?.name!==before)fail(409,'MODERATION_STALE_NICKNAME','旧昵称审核不能修改新昵称');return plain(out)?out:{};}
  function historicalContent(currentJob){if(!isHistoricalContent)return false;const result=isHistoricalContent(currentJob);if(result&&typeof result.then==='function')throw new TypeError('Historical moderation check must complete synchronously');return result===true;}
  function enqueueModeration(input){
    keys(input,['account','channel','text','eventId','ip','context'],['account','channel','text','eventId']);const {account,channel,text}=input;requireAccount(account);
    if(!MODERATION_CHANNELS.includes(channel)||typeof text!=='string'||!text.trim()||Array.from(text).length>2000||Buffer.byteLength(text)>12000||/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/.test(text)||Array.from(text).some(point=>point.length===1&&point.charCodeAt(0)>=0xd800&&point.charCodeAt(0)<=0xdfff))fail(400,'MODERATION_TEXT','审核须使用真实已接受的文本');
    if(typeof input.eventId!=='string'||!/^[A-Za-z0-9_.:-]{1,160}$/.test(input.eventId))fail(400,'MODERATION_EVENT','审核事件编号无效');
    const hash=moderationTextHash(text),event=channel==='nickname'?'nickname:'+hash:input.eventId,context=safeContext(input.context),ip=normalizeModerationIp(input.ip),segment=moderationIpSegment(ip);
    return transaction(()=>{const profile=user(account),at=time(),previous=one('SELECT * FROM moderation_jobs WHERE account=? AND channel=? AND event_id=?',account,channel,event);
      if(previous){if(previous.text_hash!==hash)fail(409,'MODERATION_EVENT_CONFLICT','审核事件内容不一致');let extras={};if(channel==='nickname'&&previous.state==='violation'&&profile.name===text){const result={...JSON.parse(previous.result_json),replayed:true,applied:false,staleNickname:false,serverTime:at};extras=replacement(result,{...job(previous),text});}return {id:previous.id,account,channel,eventId:event,state:previous.state,replayed:true,cached:previous.state==='allowed',serverTime:at,...extras};}
      const cached=one('SELECT confidence FROM moderation_allow_cache WHERE policy_version=? AND channel=? AND text_hash=?',MODERATION_POLICY_VERSION,channel,hash),state=cached?'allowed':'pending',result=cached?JSON.stringify({id:null,account,channel,context:JSON.parse(context),verdict:'allow',applied:false,cached:true,serverTime:at}):null;
      const id=Number(run('INSERT INTO moderation_jobs(account,channel,event_id,text,text_hash,policy_version,ip,ip_segment,context,state,available_at,created_at,updated_at,completed_at,result_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',account,channel,event,cached?null:text,hash,MODERATION_POLICY_VERSION,ip,segment,context,state,at,at,at,cached?at:null,result).lastInsertRowid);
      return {id,account,channel,eventId:event,state,replayed:false,cached:!!cached,serverTime:at};
    });
  }
  function nextModerationJob({workerId,leaseMs=60000}={}){
    if(typeof workerId!=='string'||!/^[A-Za-z0-9_.:-]{1,100}$/.test(workerId)||!Number.isSafeInteger(leaseMs)||leaseMs<1000||leaseMs>300000)throw new TypeError('Invalid moderation worker lease');
    return transaction(()=>{const at=time(),row=one("SELECT * FROM moderation_jobs WHERE (state='pending' AND available_at<=?) OR (state='leased' AND lease_until<=?) ORDER BY available_at,id LIMIT 1",at,at);if(!row)return null;if(row.attempts>=Number.MAX_SAFE_INTEGER)fail(409,'MODERATION_ATTEMPTS','审核次数达到上限');const token=randomUUID();run("UPDATE moderation_jobs SET state='leased',worker_id=?,lease_token=?,lease_until=?,attempts=attempts+1,updated_at=? WHERE id=?",workerId,token,at+leaseMs,at,row.id);return job(one('SELECT * FROM moderation_jobs WHERE id=?',row.id));});
  }
  function leased(id,token,at){if(!Number.isSafeInteger(id)||id<1||typeof token!=='string')fail(409,'MODERATION_LEASE','审核任务已变化');const row=one('SELECT * FROM moderation_jobs WHERE id=?',id);if(!row)fail(409,'MODERATION_LEASE','审核任务已变化');if(['allowed','violation'].includes(row.state)&&row.completion_token===token)return {row,completed:true};if(row.state!=='leased'||row.lease_token!==token||row.lease_until<=at)fail(409,'MODERATION_LEASE','审核任务已变化');return {row,completed:false};}
  function completeModerationJob({id,leaseToken,decision,confirmation}={}){
    return transaction(()=>{const at=time(),claim=leased(id,leaseToken,at),row=claim.row;if(claim.completed)return {...JSON.parse(row.result_json),replayed:true,applied:false,serverTime:at};const checked=review(row.text,decision,confirmation),currentJob=job(row),profile=user(row.account),historical=historicalContent(currentJob);let result={id,account:row.account,channel:row.channel,context:currentJob.context,verdict:checked.verdict,applied:false,replayed:false,staleNickname:row.channel==='nickname'&&profile.name!==row.text,penalty:null,serverTime:at},extras={};
      if(checked.verdict==='allow'){if(checked.confidence>=MODERATION_CONFIDENCE)run('INSERT INTO moderation_allow_cache VALUES(?,?,?,?,?) ON CONFLICT(policy_version,channel,text_hash) DO UPDATE SET confidence=MAX(confidence,excluded.confidence),reviewed_at=excluded.reviewed_at',MODERATION_POLICY_VERSION,row.channel,row.text_hash,checked.confidence,at);}
      else if(historical){
        // A trusted, durably linked import still gets withdrawn. It cannot
        // reconstruct an old IP or retrospectively consume today's strikes.
        result={...result,applied:true,historical:true,category:checked.category,confidence:checked.confidence,evidence:{primary:checked.evidence,confirmation:checked.confirmationEvidence}};extras=replacement({...result,profile},currentJob);
      }
      else {const before=status(row.account,at);if(before.violationCount>=Number.MAX_SAFE_INTEGER)fail(409,'MODERATION_COUNT','违规次数达到上限');const count=before.violationCount+1,level=Math.min(3,count),span=duration[level];let mutedUntil=before.mutedUntil,ipBannedUntil=before.ipBannedUntil,segmentUntil=0;
        if(level<3)mutedUntil=Math.max(mutedUntil,at+span);else {ipBannedUntil=Math.max(ipBannedUntil,at+span);mutedUntil=Math.max(mutedUntil,ipBannedUntil);if(row.ip_segment){segmentUntil=Math.max(one('SELECT banned_until FROM moderation_ip_bans WHERE segment=?',row.ip_segment)?.banned_until??0,at+span);run('INSERT INTO moderation_ip_bans VALUES(?,?,?) ON CONFLICT(segment) DO UPDATE SET banned_until=excluded.banned_until,updated_at=excluded.updated_at',row.ip_segment,segmentUntil,at);}}
        if(![mutedUntil,ipBannedUntil,segmentUntil].every(Number.isSafeInteger))fail(409,'MODERATION_TIME','处罚时间达到上限');run('INSERT INTO moderation_accounts VALUES(?,?,?,?,?) ON CONFLICT(account) DO UPDATE SET violation_count=excluded.violation_count,muted_until=excluded.muted_until,ip_banned_until=excluded.ip_banned_until,last_violation_at=excluded.last_violation_at',row.account,count,mutedUntil,ipBannedUntil,at);
        run('INSERT INTO moderation_violations VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',id,row.account,row.event_id,checked.category,checked.confidence,row.text_hash,JSON.stringify({primary:checked.evidence,confirmation:checked.confirmationEvidence}),row.ip_segment,at,count,mutedUntil,Math.max(ipBannedUntil,segmentUntil));
        result={...result,applied:true,penalty:{strike:count,kind:level<3?'mute':'ipBan',durationMs:span,mutedUntil,ipBanUntil:Math.max(ipBannedUntil,segmentUntil),segmentBanApplied:!!segmentUntil},...getModerationStatus(row.account,row.ip)};extras=replacement({...result,profile},currentJob);
      }
      run('UPDATE moderation_jobs SET state=?,text=NULL,completed_at=?,updated_at=?,worker_id=NULL,lease_token=NULL,lease_until=NULL,completion_token=?,result_json=?,last_error=NULL WHERE id=?',checked.verdict==='allow'?'allowed':'violation',at,at,leaseToken,JSON.stringify(result),id);return {...result,...extras};
    });
  }
  function retryModerationJob({id,leaseToken,errorCode='PROVIDER_UNAVAILABLE',retryAfterMs=2000,maxAttempts=8}={}){
    const codes=['PROVIDER_TIMEOUT','PROVIDER_UNAVAILABLE','PROVIDER_BAD_JSON','PROVIDER_HTTP','PROVIDER_LIMIT','LOW_CONFIDENCE','REVIEW_DISAGREEMENT','WORKER_SHUTDOWN','REPLACEMENT_FAILED'];if(!codes.includes(errorCode)||!Number.isSafeInteger(retryAfterMs)||retryAfterMs<0||retryAfterMs>86400000||!Number.isSafeInteger(maxAttempts)||maxAttempts<1||maxAttempts>100)throw new TypeError('Invalid moderation retry');return transaction(()=>{const at=time(),claim=leased(id,leaseToken,at);if(claim.completed)return {id,replayed:true,state:claim.row.state};const parked=claim.row.attempts>=maxAttempts;run("UPDATE moderation_jobs SET state='pending',available_at=?,updated_at=?,worker_id=NULL,lease_token=NULL,lease_until=NULL,last_error=? WHERE id=?",parked?Number.MAX_SAFE_INTEGER:at+retryAfterMs,at,parked?'UNRESOLVED:'+errorCode:errorCode,id);return {id,state:parked?'unresolved':'pending',replayed:false,serverTime:at};});
  }
  function resumeUnresolvedModeration({limit=100}={}){if(!Number.isSafeInteger(limit)||limit<1||limit>1000)throw new TypeError('Invalid moderation resume limit');return transaction(()=>{const at=time();return {resumed:Number(run("UPDATE moderation_jobs SET available_at=?,updated_at=?,last_error=NULL WHERE id IN (SELECT id FROM moderation_jobs WHERE state='pending' AND last_error LIKE 'UNRESOLVED:%' ORDER BY id LIMIT ?)",at,at,limit).changes),serverTime:at};});}
  function releaseModerationJobs(workerId){if(typeof workerId!=='string')throw new TypeError('Invalid moderation worker');return transaction(()=>{const at=time();return {released:Number(run("UPDATE moderation_jobs SET state='pending',available_at=MIN(available_at,?),updated_at=?,worker_id=NULL,lease_token=NULL,lease_until=NULL,last_error='WORKER_SHUTDOWN' WHERE state='leased' AND worker_id=?",at,at,workerId).changes),serverTime:at};});}
  function getModerationQueueStatus(){const counts={pending:0,leased:0,allowed:0,violation:0,unresolved:0};for(const row of db.prepare("SELECT CASE WHEN state='pending' AND last_error LIKE 'UNRESOLVED:%' THEN 'unresolved' ELSE state END AS state,count(*) AS count FROM moderation_jobs GROUP BY 1").all())counts[row.state]=row.count;return {...counts,serverTime:time()};}
  return {enqueueModeration,getModerationStatus,assertCanSpeak,assertIpAllowed,nextModerationJob,completeModerationJob,retryModerationJob,releaseModerationJobs,resumeUnresolvedModeration,getModerationQueueStatus};
}
