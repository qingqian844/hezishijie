// app_007: authenticated box, target box, required text, manual review.
// A report is not an automatic moderation verdict. No general chat archive.
import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

const reject=(status,code,message)=>{throw new ApiError(status,code,message);};
const hash=s=>createHash('sha256').update(s).digest('hex');
const RECEIVED='举报成功，等待工作人员处理！';
const HOUR=3600000;

export function createPlayerReports({db,one,run,transaction,now,requireProfile}){
  db.exec("CREATE TABLE IF NOT EXISTS player_reports ("+
    "id TEXT PRIMARY KEY, reporter TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,"+
    "target TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE, request_id TEXT NOT NULL, digest TEXT NOT NULL,"+
    "description TEXT, evidence TEXT CHECK(evidence IS NULL OR json_valid(evidence)), created_at INTEGER NOT NULL, reviewed_at INTEGER,"+
    "UNIQUE(reporter,request_id), CHECK(reporter<>target),"+
    "CHECK((reviewed_at IS NULL AND description IS NOT NULL) OR (reviewed_at IS NOT NULL AND description IS NULL AND evidence IS NULL))) STRICT;"+
    "CREATE INDEX IF NOT EXISTS player_reports_actor ON player_reports(reporter,created_at);"+
    "CREATE INDEX IF NOT EXISTS player_reports_queue ON player_reports(reviewed_at,created_at);");

  function reportPlayer(account,{target,description,requestId,messageId},getEvidence){
    if(typeof target!=='string'||!/^[1-9]\d{6}$/.test(target)||target===account)
      reject(400,'REPORT_TARGET','请选择其他盒子。');
    if(typeof requestId!=='string'||!/^[\w-]{12,80}$/.test(requestId)||
        messageId!==undefined&&(typeof messageId!=='string'||!/^[0-9a-f-]{36}$/.test(messageId)))
      reject(400,'REPORT_FORMAT','举报信息无效，请重新打开。');
    if(typeof description!=='string'||!description.replace(/[\s\p{Cf}\p{M}]/gu,''))
      reject(400,'REPORT_EMPTY','举报内容不能为空!');
    const text=description.trim();
    if([...text].length>200||/[\p{Cs}\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(text))
      reject(400,'REPORT_TEXT','请用 200 字以内的普通文字说明。');
    const digest=hash(JSON.stringify([target,messageId||null,text]));
    return transaction(()=>{
      const at=now(),prior=one('SELECT digest FROM player_reports WHERE reporter=? AND request_id=?',account,requestId);
      if(prior){
        if(digest!==prior.digest)reject(409,'REPORT_CHANGED','请重新提交修改后的举报。');
        return {message:RECEIVED,replayed:true};
      }
      // Only a current card, or a message the player actually received. A
      // later block must not prevent reporting an already delivered message.
      requireProfile(account);
      if((!messageId&&one('SELECT 1 FROM social_blocks WHERE (actor=? AND target=?) OR (actor=? AND target=?)',account,target,target,account))||
          !one('SELECT 1 FROM users WHERE account=?',target))
        reject(403,'REPORT_UNAVAILABLE','当前无法举报这个盒子。');
      if(one('SELECT 1 FROM player_reports WHERE reporter=? AND digest=? AND created_at>?',account,digest,at-600000))
        return {message:RECEIVED,replayed:true};
      const counts=one('SELECT count(*) AS total, count(*) FILTER(WHERE target=? AND created_at>?) AS recent FROM player_reports WHERE reporter=? AND created_at>?',target,at-HOUR,account,at-24*HOUR);
      if(counts.total>=10||counts.recent>=3)reject(429,'REPORT_LIMIT','近期已提交多份举报，请稍后再试。');
      let evidence=null;
      if(messageId){
        const row=getEvidence?.(messageId);
        if(!row||row.id!==messageId||row.account!==target||typeof row.text!=='string')
          reject(409,'REPORT_EXPIRED','这条消息已撤回或过期，请从名片提交说明。');
        evidence=JSON.stringify({id:row.id,text:row.text,scene:row.scene,server:row.server,at:row.at});
      }
      // Reviewed rows exist only for bounded retry and quota accounting.
      run('DELETE FROM player_reports WHERE reviewed_at IS NOT NULL AND reviewed_at<?',at-24*HOUR);
      run('INSERT INTO player_reports(id,reporter,target,request_id,digest,description,evidence,created_at) VALUES(?,?,?,?,?,?,?,?)',
        randomUUID(),account,target,requestId,digest,text,evidence,at);
      return {message:RECEIVED,replayed:false};
    });
  }
  return {reportPlayer};
}
