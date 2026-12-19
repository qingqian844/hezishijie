// app_1102 is a house book, not a public feed. Unlike the five portraits,
// notes have two readers: their author and the owner of this particular home.
import {createHash} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';

const pageSize=4,locations=new Set(['home','homeEarly','farm','mushroom1','garden1','bear1','strawberry1']);
const fail=(code,message,status=400)=>{throw new ApiError(status,'HOME_NOTE_'+code,message);};
function pageNumber(page=1){
  if(typeof page==='string'&&/^[1-9]\d{0,6}$/.test(page))page=Number(page);
  if(!Number.isSafeInteger(page)||page<1||page>1000000)fail('PAGE','请选择有效的留言页码。');
  return page;
}
function noteText(value){
  if(typeof value!=='string'||value.length>96||/[\p{Cc}\p{Cs}<>]|[\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/u.test(value))
    fail('TEXT','请用普通文字留言，不能填写标记。');
  const text=value.trim().normalize('NFC');
  if(!text||Array.from(text).length>48||!/[^\s\p{M}]/u.test(text)||/(?:https?:|www\.|[0-9]{7,}|[\w.+-]+@[\w.-]+\.)/i.test(text))
    fail('TEXT','请写 1～48 个字，不要留下联系方式或网址。');
  return text;
}
function parse(body){
  if(!body||typeof body!=='object'||Array.isArray(body)||!['post','remove'].includes(body.action)||
    !Number.isSafeInteger(body.server)||!locations.has(body.scene))fail('FIELDS','请从小家留言板操作。');
  const {action,owner,scene,server}=body;
  requireAccount(owner);
  const fields=action==='post'?['text','requestId']:['id'];
  if(Object.keys(body).some(k=>!['action','owner','scene','server',...fields].includes(k)))fail('FIELDS','留言含有多余字段。');
  if(action==='remove'){
    if(!Number.isSafeInteger(body.id)||body.id<1)fail('ID','请选择留言。');
    return {action,owner,scene,server,id:body.id};
  }
  const {requestId}=body;
  if(typeof requestId!=='string'||!/^[-_a-zA-Z0-9]{12,80}$/.test(requestId))fail('REQUEST','请重新打开留言板。');
  return {action,owner,scene,server,requestId,text:noteText(body.text)};
}
export function createHomeNotes({db,one,run,now,transaction,requireProfile,getLiveActor,resolveVisit}){
  db.exec(`CREATE TABLE IF NOT EXISTS home_notes(
    id INTEGER PRIMARY KEY AUTOINCREMENT,owner TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    author TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
    fingerprint TEXT NOT NULL,body TEXT,posted INTEGER NOT NULL,retired INTEGER NOT NULL DEFAULT 0,
    CHECK(owner<>author),UNIQUE(author,request_id)) STRICT;
    CREATE INDEX IF NOT EXISTS home_notes_owner ON home_notes(owner,id DESC) WHERE body IS NOT NULL;
    CREATE INDEX IF NOT EXISTS home_notes_author ON home_notes(author,owner,id DESC) WHERE body IS NOT NULL;
    CREATE TRIGGER IF NOT EXISTS home_notes_detach AFTER DELETE ON friendships BEGIN
      UPDATE home_notes SET retired=1,body=NULL WHERE (owner=OLD.account_low AND author=OLD.account_high)
        OR (owner=OLD.account_high AND author=OLD.account_low);
    END;
    CREATE INDEX IF NOT EXISTS home_notes_daily ON home_notes(author,posted);`);
  function place(account,owner,context,expected){
    const p=requireProfile(account),live=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
    if(!live||!locations.has(p.scene)||live.scene!==p.scene||live.server!==p.server||live.owner!==owner||
      (p.visitOwner||account)!==owner||expected&&(p.scene!==expected.scene||p.server!==expected.server)||
      account!==owner&&!['home','homeEarly'].includes(p.scene))
      fail('SCENE','请等小家连接好再操作。',409);
    const host=resolveVisit(account,owner,p.scene).owner;
    return {owner:{account:owner,name:host.name},account,scene:p.scene,server:p.server};
  }
  // A new friendship starts a new correspondence. Never expose another
  // visitor's message count, which would also disclose who else was here.
  function page(owner,viewer,index){
    const mine=viewer===owner,requested=pageNumber(index);
    const source=` FROM home_notes n JOIN users u ON u.account=n.author
      JOIN friendships f ON f.account_low=min(n.author,n.owner) AND f.account_high=max(n.author,n.owner)
      WHERE n.owner=? AND n.body IS NOT NULL AND n.retired=0 AND f.created_at<=n.posted`+(mine?'':' AND n.author=?')+
      ` AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE
          (b.actor=n.owner AND b.target=n.author) OR (b.target=n.owner AND b.actor=n.author))`;
    const args=mine?[owner]:[owner,viewer];
    const total=one('SELECT count(*) AS n'+source,...args).n,pages=Math.max(1,Math.ceil(total/pageSize)),current=Math.min(requested,pages);
    const items=db.prepare("SELECT n.id,n.author,n.body,n.posted,json_extract(u.profile,'$.name') AS name"+source+
        ' ORDER BY n.id DESC LIMIT ? OFFSET ?').all(...args,pageSize,(current-1)*pageSize)
      .map(r=>({id:r.id,sentAt:r.posted,author:{account:r.author,name:r.name},text:r.body}));
    return {writable:!mine,total,items,page:current,pageSize,pages};
  }
  function getHomeNotes(account,owner,index,context){
    if(!owner||requireAccount(owner)===account)fail('OWNER','请从好友的院子里打开留言板。');
    return transaction(()=>({...place(account,owner,context),messages:page(owner,account,index)}));
  }
  function homeNoteAction(account,body,context){
    const op=parse(body),{owner}=op;
    return transaction(()=>{
      const target=place(account,owner,context,op);
      if(op.action==='remove'){
        const row=one('SELECT author,body FROM home_notes WHERE id=? AND owner=? AND retired=0',op.id,owner);
        if(!row||account!==owner&&account!==row.author)fail('MISSING','找不到这条留言。',404);
        const removed=run('UPDATE home_notes SET body=NULL WHERE id=? AND owner=? AND body IS NOT NULL',op.id,owner).changes>0;
        const peer=account===owner?row.author:owner;
        return {...target,id:op.id,removed:true,replayed:!removed,notifyAccounts:removed?[peer]:[]};
      }
      if(account===owner)fail('OWNER','到好友的小家才能给他留言。',403);
      const fingerprint=createHash('sha256').update(JSON.stringify([owner,op.text])).digest('hex');
      const prior=one('SELECT id,fingerprint,body,retired FROM home_notes WHERE author=? AND request_id=?',account,op.requestId);
      if(prior){
        if(prior.fingerprint!==fingerprint)fail('REUSE','同一次留言不能更换内容或房主。',409);
        return {...target,id:prior.id,removed:!!prior.retired||prior.body===null,replayed:true};
      }
      const time=now(),start=Math.floor((time+28800000)/86400000)*86400000-28800000;
      if(one('SELECT count(*) n FROM home_notes WHERE author=? AND posted>=?',account,start).n>=20)
        fail('LIMIT','今天已写了 20 条留言，明天再来吧。',409);
      if(one('SELECT 1 FROM home_notes WHERE author=? AND owner=? AND posted>=? AND fingerprint=? AND body IS NOT NULL AND retired=0',account,owner,start,fingerprint))
        fail('DUPLICATE','今天已经留过这句话啦。',409);
      const id=Number(run('INSERT INTO home_notes(owner,author,request_id,fingerprint,body,posted) VALUES(?,?,?,?,?,?)',
        owner,account,op.requestId,fingerprint,op.text,time).lastInsertRowid);
      return {...target,id,text:op.text,replayed:false,notifyAccounts:[owner]};
    });
  }
  return {getHomeNotes,homeNoteAction,ownerPage:(account,index)=>page(account,account,index)};
}
