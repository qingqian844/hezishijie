import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

const day=86400000,offset=8*3600000,validity=7*day,quota=5;
const seal=(...values)=>createHash('sha256').update(JSON.stringify(values)).digest('hex').slice(0,32);
const fail=(code,message,status=409)=>{throw new ApiError(status,'RALLY_MAIL_'+code,message);};
const keyPattern=/^[a-f0-9]{32}$/;
function parse(body){
  const {action,key,ticket,requestId}=body||{};
  if(!body||Array.isArray(body)||Object.keys(body).length!==4||!['invite','accept','decline'].includes(action)||
    typeof key!=='string'||!keyPattern.test(key)||typeof ticket!=='string'||!keyPattern.test(ticket)||
    typeof requestId!=='string'||!/^[-_a-zA-Z0-9]{12,80}$/.test(requestId))
    fail('FIELDS','请从好友名单或邀请册选择。',400);
  return {action,key,ticket,requestId};
}
const visible=`NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.actor=? AND b.target=u.account)
   AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.target=? AND b.actor=u.account)`;
// A real invitation is a separate record. A copied letter, a deleted friendship
// or a retracted letter cannot cause a side change, even with an old dialog open.
export function pendingInvites(db,who,time){
  return db.prepare(`SELECT i.token AS key,c.side,json_extract(u.profile,'$.name') AS name,
    i.created+? AS expires FROM rally_invitations i
    JOIN users u ON u.account=i.sender JOIN rally_camp c ON c.account=i.sender
    JOIN friendships f ON f.account_low=min(i.sender,i.recipient) AND f.account_high=max(i.sender,i.recipient)
    JOIN postal_letters l ON l.id=i.letter AND l.text=i.message
    WHERE i.recipient=? AND i.status='pending' AND i.created>? AND ${visible}
    ORDER BY i.created DESC,i.token LIMIT 500`).all(validity,who,time-validity,who,who).map(r=>({...r}));
}

export function createRallyMailStore({db,one,run,requireProfile,transaction,now,getLiveActor,deliverRallyLetter}){
  db.exec(`CREATE TABLE IF NOT EXISTS rally_invitations(
    token TEXT PRIMARY KEY, sender TEXT NOT NULL REFERENCES rally_camp(account) ON DELETE CASCADE,
    recipient TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    letter TEXT NOT NULL UNIQUE REFERENCES postal_letters(id) ON DELETE CASCADE,
    message TEXT NOT NULL,created INTEGER NOT NULL,
    status TEXT NOT NULL CHECK(status IN('pending','lost','accepted')),CHECK(sender<>recipient)
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS rally_welcome ON rally_invitations(recipient) WHERE status='accepted';
  CREATE INDEX IF NOT EXISTS rally_outbox ON rally_invitations(sender,created);
  CREATE INDEX IF NOT EXISTS rally_inbox ON rally_invitations(recipient,status,created);
  CREATE INDEX IF NOT EXISTS rally_invite_ranks ON rally_invitations(sender) WHERE status='accepted';
  CREATE TABLE IF NOT EXISTS rally_mail_state(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    serial INTEGER NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt))
  ) STRICT;
  CREATE TRIGGER IF NOT EXISTS rally_cancel_invitations AFTER DELETE ON friendships BEGIN
    UPDATE rally_invitations SET status='lost' WHERE status='pending' AND (
      (sender=OLD.account_low AND recipient=OLD.account_high) OR (recipient=OLD.account_low AND sender=OLD.account_high)
    );
  END;`);
  const friends=db.prepare(`WITH peers(other,since) AS (
    SELECT account_high,created_at FROM friendships WHERE account_low=? UNION ALL
    SELECT account_low,created_at FROM friendships WHERE account_high=?
  ) SELECT u.account,json_extract(u.profile,'$.name') AS name,peers.since,
    EXISTS(SELECT 1 FROM rally_invitations i WHERE sender=? AND i.recipient=u.account AND created>?) AS sent
    FROM peers JOIN users u ON u.account=peers.other WHERE ${visible}
    AND NOT EXISTS(SELECT 1 FROM rally_camp c WHERE c.account=u.account)
    ORDER BY sent ASC,name,u.account LIMIT 500`);
  const leaders=db.prepare(`SELECT json_extract(u.profile,'$.name') AS name,c.side,r.n AS count,u.account=? AS mine
    FROM (SELECT sender,count(*) n,max(created) reached FROM rally_invitations WHERE status='accepted' GROUP BY sender) r
    JOIN users u ON u.account=r.sender JOIN rally_camp c ON c.account=r.sender
    WHERE ${visible} ORDER BY n DESC,reached ASC,u.account ASC LIMIT 10`);
  function owner(who,ctx){
    const p=requireProfile(who),a=ctx?.sessionId&&getLiveActor(who,{sessionId:ctx.sessionId});
    if(!a||a.server!==p.server||a.scene!==p.scene||(a.owner||'')!==(p.visitOwner||'')||
      (a.teamId??null)!==(p.visitTeamId??null))fail('SCENE','请等场景同步后重开邀请册。');
    return p;
  }
  function read(p,time,serial){
    const {account,server,scene}=p;
    const side=one('SELECT side FROM rally_camp WHERE account=?',account)?.side||0;
    const start=Math.floor((time+offset)/day)*day-offset;
    const remaining=side?Math.max(0,quota-one('SELECT count(*) AS n FROM rally_invitations WHERE sender=? AND created>=?',account,start).n):0;
    const contacts=side?friends.all(account,account,account,time-validity,account,account):[];
    const invites=side?[]:pendingInvites(db,account,time);
    const score=side?one("SELECT count(*) AS n FROM rally_invitations WHERE sender=? AND status='accepted'",account).n:0;
    const rows=contacts.map(r=>({key:seal('friend',account,r.account,r.since),name:r.name,sent:!!r.sent}));
    const ticket=seal('rally-mail',account,server,scene,p.visitOwner,p.visitTeamId,serial,side);
    const mail={account,server,scene,side,remaining,score,invites,ticket,friends:rows,
      leaders:leaders.all(account,account,account).map(r=>({...r,mine:!!r.mine}))};
    return {contacts,mail};
  }
  const saved=who=>one('SELECT * FROM rally_mail_state WHERE account=?',who)||{serial:0};
  function getRallyMail(who,ctx){
    const profile=owner(who,ctx);
    return {profile,mail:read(profile,now(),saved(who).serial).mail};
  }
  function rallyMailAction(who,body,ctx){
    const input=parse(body),{action,key,requestId,ticket}=input;
    return transaction(()=>{
      const profile=owner(who,ctx),time=now(),state=saved(who);
      const {contacts,mail}=read(profile,time,state.serial);
      const last=state.receipt&&JSON.parse(state.receipt);
      if(last?.requestId===requestId){
        if(last.ticket!==ticket||last.action!==action||last.key!==key||last.after!==mail.ticket)
          fail('CONFLICT','邀请状态已更新，请刷新确认。');
        return {profile,mail,receipt:last,replayed:true};
      }
      if(mail.ticket!==ticket)fail('STALE','场景或队伍已变化，请重新打开。');
      let delivery,side=mail.side;
      if(action==='invite'){
        if(!side)fail('SIDE','请先到中央车站选队。');
        const index=mail.friends.findIndex(f=>f.key===key);
        if(index<0||mail.friends[index].sent)fail('FRIEND','请重新选择未邀请过的好友。');
        if(!mail.remaining)fail('QUOTA','今天已发出 5 封邀请。',429);
        const recipient=requireProfile(contacts[index].account);
        const token=randomUUID().replaceAll('-','');
        delivery=deliverRallyLetter(profile,recipient,side,token,time);
        run(`INSERT INTO rally_invitations(token,sender,recipient,letter,message,created,status)
          VALUES(?,?,?,?,?,?,'pending')`,token,who,recipient.account,delivery.letter.id,delivery.letter.text,time);
      }else{
        const invite=mail.invites.find(i=>i.key===key);
        if(side||!invite)fail('MISSING','邀请已经失效，请刷新确认。');
        if(action==='accept'){
          if(profile.scene!=='1')fail('STATION','请先到中央车站确认报名。');
          side=invite.side;
          run("INSERT INTO rally_camp(account,side,carrying,ready,delivered,serial,receipt) VALUES(?,?,0,0,0,1,'{}')",who,side);
          run("UPDATE rally_invitations SET status=CASE WHEN token=? THEN 'accepted' ELSE 'lost' END WHERE recipient=? AND status='pending'",key,who);
        }else run("UPDATE rally_invitations SET status='lost' WHERE token=? AND recipient=?",key,who);
      }
      const serial=state.serial+1,next=read(profile,time,serial).mail;
      const receipt={...input,changed:false,after:next.ticket,side};
      run(`INSERT INTO rally_mail_state VALUES(?,?,?)
        ON CONFLICT(account) DO UPDATE SET serial=excluded.serial,receipt=excluded.receipt`,who,serial,JSON.stringify(receipt));
      return {profile,mail:next,receipt,replayed:false,...(delivery?{delivery}:{})};
    });
  }
  return {getRallyMail,rallyMailAction};
}
