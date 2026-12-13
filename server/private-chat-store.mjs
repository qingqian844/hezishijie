import {createHash} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';

// PriChatModule.as has MAX_LOG_LENGTH=40. Accepted-friend permission, durable
// offline delivery, paging, read receipts and retry handling are local rules.
export const PRIVATE_CHAT_RULES=Object.freeze({maxHistory:40,maxTextLength:120,reconstructed:true});
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const pair=(a,b)=>a<b?[a,b]:[b,a];
const identity=p=>({account:p.account,name:p.name});
function fields(body,allowed) {
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!allowed.includes(key)))fail(400,'UNKNOWN_FIELD','请求包含不允许修改的字段');
}
function messageId(value,allowZero=false) {
  if(!Number.isSafeInteger(value)||value<(allowZero?0:1))fail(400,'INVALID_PRIVATE_MESSAGE','私聊消息编号无效');
  return value;
}
function cleanText(value) {
  if(typeof value!=='string'||value.length>2048)fail(400,'INVALID_PRIVATE_TEXT','私聊内容必须是 1 至 120 个字');
  const text=value.replace(/[\u0000-\u001f\u007f-\u009f]/g,'').trim(),points=Array.from(text);
  if(!points.length||points.length>PRIVATE_CHAT_RULES.maxTextLength||points.some(point=>point.length===1&&point.charCodeAt(0)>=0xd800&&point.charCodeAt(0)<=0xdfff))fail(400,'INVALID_PRIVATE_TEXT','私聊内容必须是 1 至 120 个字');
  return text;
}
function nonce(value) {
  if(typeof value!=='string'||! /^[A-Za-z0-9_-]{8,80}$/.test(value))fail(400,'INVALID_PRIVATE_REQUEST_ID','私聊发送编号无效');
  return value;
}
const textHash=text=>createHash('sha256').update(text,'utf8').digest('hex');

export function createPrivateChatStore({db,one,run,transaction,now=Date.now,requireProfile}) {
  db.exec(`CREATE TABLE IF NOT EXISTS private_chat_messages(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_low TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    account_high TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    sender TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    recipient TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    sender_name TEXT NOT NULL,recipient_name TEXT NOT NULL,text TEXT NOT NULL CHECK(length(text) BETWEEN 1 AND 120),
    request_id TEXT NOT NULL,created_at INTEGER NOT NULL CHECK(created_at>=0),read_at INTEGER CHECK(read_at IS NULL OR read_at>=created_at),
    UNIQUE(sender,request_id),CHECK(account_low<account_high),
    CHECK((sender=account_low AND recipient=account_high) OR (sender=account_high AND recipient=account_low))) STRICT;
    CREATE INDEX IF NOT EXISTS private_chat_pair ON private_chat_messages(account_low,account_high,id);
    CREATE TABLE IF NOT EXISTS private_chat_receipts(
    sender TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
    message_id INTEGER NOT NULL UNIQUE CHECK(message_id>0),recipient TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    account_low TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,account_high TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    text_hash TEXT NOT NULL CHECK(length(text_hash)=64),sender_name TEXT NOT NULL,recipient_name TEXT NOT NULL,
    created_at INTEGER NOT NULL CHECK(created_at>=0),read_at INTEGER CHECK(read_at IS NULL OR read_at>=created_at),
    PRIMARY KEY(sender,request_id),CHECK(account_low<account_high),
    CHECK((sender=account_low AND recipient=account_high) OR (sender=account_high AND recipient=account_low))) STRICT;
    CREATE INDEX IF NOT EXISTS private_chat_unread ON private_chat_receipts(recipient,sender,read_at,message_id);
    CREATE TABLE IF NOT EXISTS private_chat_reads(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,peer TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    through_id INTEGER NOT NULL CHECK(through_id>=0),read_at INTEGER NOT NULL CHECK(read_at>=0),
    PRIMARY KEY(account,peer),CHECK(account<>peer)) STRICT;
    CREATE TABLE IF NOT EXISTS private_chat_versions(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,revision INTEGER NOT NULL CHECK(revision>=0)) STRICT;`);
  const all=(sql,...args)=>db.prepare(sql).all(...args);
  const revision=account=>one('SELECT revision FROM private_chat_versions WHERE account=?',account)?.revision??0;
  function bump(accounts) {
    return Object.fromEntries([...new Set(accounts)].map(account=>{
      if(revision(account)>=Number.MAX_SAFE_INTEGER)fail(409,'PRIVATE_CHAT_REVISION_LIMIT','私聊状态版本已达到上限');
      run('INSERT INTO private_chat_versions VALUES(?,1) ON CONFLICT(account) DO UPDATE SET revision=revision+1',account);
      return [account,revision(account)];
    }));
  }
  function actor(value) {return identity(requireProfile(requireAccount(value)));}
  function permitted(account,peer) {
    const [low,high]=pair(account,peer);
    return !one('SELECT 1 FROM social_blocks WHERE (actor=? AND target=?) OR (actor=? AND target=?)',account,peer,peer,account)&&!!one('SELECT 1 FROM friendships WHERE account_low=? AND account_high=?',low,high);
  }
  function participants(account,peer) {
    const self=actor(account),other=actor(peer);
    if(self.account===other.account)fail(400,'PRIVATE_CHAT_SELF','不能给自己发送私聊');
    if(!permitted(self.account,other.account))fail(403,'PRIVATE_CHAT_FORBIDDEN','只有双方没有屏蔽的已接受好友可以私聊');
    return {self,other,pair:pair(self.account,other.account)};
  }
  function publicMessage(row,text=row.text) {
    return {id:row.id??row.message_id,sender:{account:row.sender,name:row.sender_name},recipient:{account:row.recipient,name:row.recipient_name},text,createdAt:row.created_at,readAt:row.read_at,requestId:row.request_id};
  }
  const unread=(account,peer)=>one('SELECT COUNT(*) AS count FROM private_chat_receipts WHERE recipient=? AND sender=? AND read_at IS NULL',account,peer).count;
  const cursor=(account,peer)=>one('SELECT through_id,read_at FROM private_chat_reads WHERE account=? AND peer=?',account,peer)??{through_id:0,read_at:null};
  function threadState(account,peer) {
    return {unread:unread(account,peer),readThroughId:cursor(account,peer).through_id,peerReadThroughId:cursor(peer,account).through_id};
  }
  function checkCursor(low,high,value) {
    if(!one('SELECT 1 FROM private_chat_receipts WHERE account_low=? AND account_high=? AND message_id=?',low,high,value))fail(404,'PRIVATE_MESSAGE_NOT_FOUND','这条消息不属于当前好友会话');
  }
  function getPrivateChats(account) {
    return transaction(()=>{
      const self=actor(account),peers=all('SELECT DISTINCT CASE WHEN sender=? THEN recipient ELSE sender END AS peer FROM private_chat_messages WHERE sender=? OR recipient=?',self.account,self.account,self.account);
      const threads=peers.filter(row=>permitted(self.account,row.peer)).map(({peer})=>{
        const [low,high]=pair(self.account,peer),last=one('SELECT * FROM private_chat_messages WHERE account_low=? AND account_high=? ORDER BY id DESC LIMIT 1',low,high);
        return {peer:actor(peer),lastMessage:publicMessage(last),historyCount:one('SELECT COUNT(*) AS count FROM private_chat_messages WHERE account_low=? AND account_high=?',low,high).count,...threadState(self.account,peer)};
      }).sort((a,b)=>b.lastMessage.id-a.lastMessage.id);
      return {owner:self,threads,unread:threads.reduce((sum,thread)=>sum+thread.unread,0),revision:revision(self.account),limit:PRIVATE_CHAT_RULES.maxHistory,serverTime:now()};
    });
  }
  function getPrivateThread(account,peer,options={}) {
    fields(options,['beforeId','limit']);
    const size=options.limit??PRIVATE_CHAT_RULES.maxHistory;
    if(!Number.isSafeInteger(size)||size<1||size>PRIVATE_CHAT_RULES.maxHistory)fail(400,'INVALID_PRIVATE_PAGE','每页最多显示 40 条私聊');
    if(options.beforeId!==undefined)messageId(options.beforeId);
    return transaction(()=>{
      const {self,other,pair:[low,high]}=participants(account,peer);
      if(options.beforeId!==undefined)checkCursor(low,high,options.beforeId);
      const rows=options.beforeId===undefined?all('SELECT * FROM private_chat_messages WHERE account_low=? AND account_high=? ORDER BY id DESC LIMIT ?',low,high,size+1):all('SELECT * FROM private_chat_messages WHERE account_low=? AND account_high=? AND id<? ORDER BY id DESC LIMIT ?',low,high,options.beforeId,size+1);
      const hasMore=rows.length>size,messages=rows.slice(0,size).reverse().map(row=>publicMessage(row));
      return {peer:other,messages,hasMore,nextBeforeId:hasMore?messages[0].id:null,...threadState(self.account,other.account),revision:revision(self.account),limit:PRIVATE_CHAT_RULES.maxHistory,pageSize:size,serverTime:now()};
    });
  }
  function sendPrivateMessage(account,body) {
    fields(body,['recipient','text','requestId']);const text=cleanText(body.text),key=nonce(body.requestId),hash=textHash(text);
    return transaction(()=>{
      const {self,other,pair:[low,high]}=participants(account,body.recipient),time=now();
      const previous=one('SELECT * FROM private_chat_receipts WHERE sender=? AND request_id=?',self.account,key);
      if(previous) {
        if(previous.recipient!==other.account||previous.text_hash!==hash)fail(409,'PRIVATE_CHAT_REQUEST_CONFLICT','这个发送编号已经用于另一条私聊');
        return {message:publicMessage(previous,text),replayed:true,notifyAccounts:[],revisions:{[self.account]:revision(self.account),[other.account]:revision(other.account)},serverTime:time};
      }
      if(!Number.isSafeInteger(time)||time<0)fail(409,'PRIVATE_CHAT_TIME_INVALID','服务器时间无效');
      const inserted=run('INSERT INTO private_chat_messages(account_low,account_high,sender,recipient,sender_name,recipient_name,text,request_id,created_at,read_at) VALUES(?,?,?,?,?,?,?,?,?,NULL)',low,high,self.account,other.account,self.name,other.name,text,key,time),id=Number(inserted.lastInsertRowid);
      if(!Number.isSafeInteger(id))fail(409,'PRIVATE_CHAT_MESSAGE_LIMIT','私聊消息编号已达到上限');
      run('INSERT INTO private_chat_receipts VALUES(?,?,?,?,?,?,?,?,?,?,NULL)',self.account,key,id,other.account,low,high,hash,self.name,other.name,time);
      run('DELETE FROM private_chat_messages WHERE account_low=? AND account_high=? AND id NOT IN (SELECT id FROM private_chat_messages WHERE account_low=? AND account_high=? ORDER BY id DESC LIMIT ?)',low,high,low,high,PRIVATE_CHAT_RULES.maxHistory);
      const revisions=bump([self.account,other.account]);
      return {message:publicMessage(one('SELECT * FROM private_chat_messages WHERE id=?',id)),replayed:false,notifyAccounts:[self.account,other.account],revisions,serverTime:time};
    });
  }
  function markPrivateRead(account,body) {
    fields(body,['peer','throughId']);if(body.throughId!==undefined)messageId(body.throughId,true);
    return transaction(()=>{
      const {self,other,pair:[low,high]}=participants(account,body.peer),previous=cursor(self.account,other.account),latest=one('SELECT MAX(message_id) AS id FROM private_chat_receipts WHERE account_low=? AND account_high=?',low,high).id??0;
      const through=body.throughId??latest;
      if(through)checkCursor(low,high,through);
      if(through<=previous.through_id)return {peer:other,readThroughId:previous.through_id,readAt:previous.read_at,changed:false,notifyAccounts:[],revisions:{[self.account]:revision(self.account),[other.account]:revision(other.account)},serverTime:now()};
      const time=now();if(!Number.isSafeInteger(time)||time<0)fail(409,'PRIVATE_CHAT_TIME_INVALID','服务器时间无效');
      const updated=Number(run('UPDATE private_chat_receipts SET read_at=? WHERE recipient=? AND sender=? AND message_id<=? AND read_at IS NULL',time,self.account,other.account,through).changes);
      run('UPDATE private_chat_messages SET read_at=? WHERE recipient=? AND sender=? AND id<=? AND read_at IS NULL',time,self.account,other.account,through);
      run('INSERT INTO private_chat_reads VALUES(?,?,?,?) ON CONFLICT(account,peer) DO UPDATE SET through_id=excluded.through_id,read_at=excluded.read_at',self.account,other.account,through,time);
      const notifyAccounts=updated?[self.account,other.account]:[self.account],revisions=bump(notifyAccounts);
      return {peer:other,readThroughId:through,readAt:time,changed:true,notifyAccounts,revisions,serverTime:time};
    });
  }
  return {getPrivateChats,getPrivateThread,sendPrivateMessage,markPrivateRead};
}
