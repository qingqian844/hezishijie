import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

// 1019/newDartMsg and app_2006 establish the two boards, not the old
// posting rules. These are temporary messages, not durable hall chat.
const day=86400000,quota=20,limit=24;
const fail=(code,msg,status=409)=>{throw new ApiError(status,'DART_'+code,msg);};
const hash=(...values)=>createHash('sha256').update(JSON.stringify(values)).digest('hex').slice(0,32);
function parse(input){
  const {action,ticket,requestId,pin}=input||{};
  if(!input||Array.isArray(input)||!['post','withdraw'].includes(action)||
    Object.keys(input).length!==(action==='post'?5:3)||typeof requestId!=='string'||!/^[-_a-zA-Z0-9]{12,80}$/.test(requestId)||
    typeof ticket!=='string'||!/^[0-9a-f]{32}$/.test(ticket))
    fail('FIELDS','请从飞镖靶上操作。',400);
  if(action==='withdraw')return {action,ticket,requestId};
  if(!Number.isInteger(pin)||pin<1||pin>6)fail('PIN','请选一支彩镖。',400);
  if(typeof input.text!=='string'||input.text.length>80||/[\p{Cc}\p{Cs}<>]|[\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/u.test(input.text))
    fail('TEXT','请写一句普通文字，不要添加标记。',400);
  const text=input.text.trim().normalize('NFC');
  if(!text||Array.from(text).length>40||!/[^\s\p{M}]/u.test(text)||/(?:https?:|www\.|[0-9]{7,}|[\w.+-]+@[\w.-]+\.)/i.test(text))
    fail('TEXT','写 1 到 40 个字吧，不要公布联系方式或网址。',400);
  return {action,ticket,requestId,text,pin};
}
export function createDartStore({db,one,run,transaction,now,requireProfile,getLiveActor}){
  db.exec(`CREATE TABLE IF NOT EXISTS dart_notes(
    id TEXT PRIMARY KEY,author TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    server INTEGER NOT NULL,hall INTEGER NOT NULL,pin INTEGER NOT NULL CHECK(pin BETWEEN 1 AND 6),
    body TEXT,posted INTEGER NOT NULL
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS dart_owned ON dart_notes(author,server,hall) WHERE body IS NOT NULL;
  CREATE INDEX IF NOT EXISTS dart_wall ON dart_notes(server,hall,posted DESC,id DESC) WHERE body IS NOT NULL;
  CREATE INDEX IF NOT EXISTS dart_daily ON dart_notes(author,posted);
  CREATE TRIGGER IF NOT EXISTS dart_member_leaves AFTER DELETE ON team_members BEGIN
    UPDATE dart_notes SET body=NULL WHERE hall=OLD.team_id AND author=OLD.account AND body IS NOT NULL;
  END;
  CREATE INDEX IF NOT EXISTS dart_expired ON dart_notes(posted);
  CREATE TABLE IF NOT EXISTS dart_state(
    author TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    serial INTEGER NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt))
  ) STRICT;`);
  const visible=db.prepare(`SELECT n.id,n.pin,n.body AS text,n.posted,
    json_extract(u.profile,'$.name') AS name,n.author=? AS mine
    FROM dart_notes n JOIN users u ON u.account=n.author
    WHERE n.server=? AND n.hall=? AND n.body IS NOT NULL AND n.posted>?
      AND (n.hall=0 OR EXISTS(SELECT 1 FROM team_members m WHERE m.account=n.author AND m.team_id=n.hall))
      AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.actor=? AND b.target=n.author)
      AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.target=? AND b.actor=n.author)
    ORDER BY mine DESC,n.posted DESC,n.id DESC LIMIT ?`);
  function position(account,context){
    const profile=requireProfile(account),live=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
    const {server,scene,visitOwner,visitTeamId}=profile;
    if(!live||live.server!==server||live.scene!==scene||!['square','tang'].includes(scene)||
       (live.owner||'')!==(visitOwner||'')||(live.teamId??null)!==(visitTeamId??null))
      fail('SCENE','请回到飞镖靶前，等场景连接后再试。');
    const hall=scene==='tang'?visitTeamId:0;
    if(scene==='tang'&&(!Number.isSafeInteger(hall)||!visitOwner||!one(
      'SELECT 1 FROM teams t JOIN team_members m ON m.team_id=t.id WHERE t.id=? AND t.owner=? AND t.active=1 AND m.account=?',hall,visitOwner,account)))
      fail('MEMBER','堂内飞镖只给本堂成员传话。广场的飞镖靶可以公开留言。',403);
    const previous=one('SELECT serial,receipt FROM dart_state WHERE author=?',account);
    return {profile,server,scene,account,hall,serial:previous?.serial||0,last:previous&&JSON.parse(previous.receipt),time:now()};
  }
  function board(s){
    const {account,server,scene,hall,serial,time}=s;
    const notes=visible.all(account,server,hall,time-day,account,account,limit).map(r=>({...r,mine:!!r.mine}));
    const since=Math.floor((time+28800000)/day)*day-28800000;
    const count=one('SELECT count(*) n FROM dart_notes WHERE author=? AND posted>=?',account,since).n;
    const ticket=hash('dart',account,server,scene,hall,serial,notes.find(n=>n.mine)?.id||'');
    return {account,server,scene,hall,ticket,notes,serverTime:time,remaining:Math.max(0,quota-count)};
  }
  function getDart(account,context){
    const s=position(account,context);return {profile:s.profile,board:board(s)};
  }
  function dartAction(account,body,context){
    const c=parse(body);
    return transaction(()=>{
      const s=position(account,context),{time,profile,last,hall,server}=s,before=board(s);
      const proof=hash(server,hall,c);
      if(last?.requestId===c.requestId){
        if(last.proof!==proof)fail('REQUEST','这支飞镖已经用过，请刷新。');
        return {profile,board:before,receipt:last.receipt,replayed:true};
      }
      if(c.ticket!==before.ticket)fail('STALE','你的飞镖已变更，请刷新留言板。');
      let id=before.notes.find(n=>n.mine)?.id;
      if(c.action==='post'){
        if(!before.remaining)fail('LIMIT','今天已投满 20 支镖了，明天再来吧。',429);
        const latest=one('SELECT max(posted) t FROM dart_notes WHERE author=?',account).t;
        if(latest!==null&&time-latest<5000)fail('WAIT','请隔 5 秒再投。',429);
        run('UPDATE dart_notes SET body=NULL WHERE author=? AND server=? AND hall=? AND body IS NOT NULL',account,server,hall);
        // Keep receipts separate: an expired message cannot be resurrected by a retry.
        run('DELETE FROM dart_notes WHERE id IN (SELECT id FROM dart_notes WHERE posted<=? ORDER BY posted LIMIT 64)',time-day);
        id=randomUUID();
        run('INSERT INTO dart_notes(id,author,server,hall,pin,body,posted) VALUES(?,?,?,?,?,?,?)',id,account,server,hall,c.pin,c.text,time);
      }else{
        if(!id)fail('EMPTY','你在这块靶上没有留言。');
        run('UPDATE dart_notes SET body=NULL WHERE id=? AND author=? AND server=? AND hall=?',id,account,server,hall);
      }
      s.serial++;
      const next=board(s),receipt={requestId:c.requestId,action:c.action,ticket:c.ticket,id,changed:false};
      run('INSERT INTO dart_state(author,serial,receipt) VALUES(?,?,?) ON CONFLICT(author) DO UPDATE SET serial=excluded.serial,receipt=excluded.receipt',
        account,s.serial,JSON.stringify({proof,requestId:c.requestId,receipt}));
      return {profile,board:next,receipt,replayed:false};
    });
  }
  return {getDart,dartAction};
}
