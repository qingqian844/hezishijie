import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {hashPassword} from '../server/auth.mjs';
import {PRIVATE_CHAT_RULES} from '../server/private-chat-store.mjs';

let passwordHash;
async function fixture(t) {
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const directory=mkdtempSync(join(root,'private-chat-')),filename=join(directory,'world.sqlite');
  let time=2000000000000,accountNo=3234566,store=createStore({filename,now:()=>time,accountNumber:()=>String(++accountNo)});const instances=[store];
  passwordHash??=await hashPassword('private-chat-Fixture-12345');
  const user=(name='私聊盒子')=>store.createUser({name,passwordHash}).account;
  const friends=(a,b)=>{const request=store.requestFriend(a,b).request;store.respondFriend(b,request.id,'accept');};
  function inspect(fn) {const db=new DatabaseSync(filename);db.exec('PRAGMA foreign_keys=ON');try{return fn(db);}finally{db.close();}}
  function reopen() {store.close();store=createStore({filename,now:()=>time,accountNumber:()=>String(++accountNo)});instances.push(store);return store;}
  const openSecond=()=>{const instance=createStore({filename,now:()=>time});instances.push(instance);return instance;};
  t.after(()=>{for(const instance of instances)instance.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {get store(){return store;},user,friends,inspect,reopen,openSecond,now:()=>time,advance:ms=>time+=ms};
}
const send=(x,a,b,text='你好',requestId='message-request-01')=>x.store.sendPrivateMessage(a,{recipient:b,text,requestId});

test('private chat permits accepted friends only, including across scenes and when the recipient has no session',async t=>{
  const x=await fixture(t),a=x.user('家里盒子'),b=x.user('车站盒子');
  for(const fn of [()=>send(x,a,b),()=>x.store.getPrivateThread(a,b),()=>x.store.markPrivateRead(a,{peer:b})])assert.throws(fn,{code:'PRIVATE_CHAT_FORBIDDEN'});
  const request=x.store.requestFriend(a,b).request;assert.throws(()=>send(x,a,b),{code:'PRIVATE_CHAT_FORBIDDEN'});x.store.respondFriend(b,request.id,'accept');
  x.store.savePosition(a,{scene:'mushroom1',x:330,y:400});x.store.savePosition(b,{scene:'station',x:610,y:400});
  const result=send(x,a,b,'hi，另一房间的朋友');assert.deepEqual(result.notifyAccounts,[a,b]);assert.equal(result.message.sender.account,a);assert.equal(result.message.recipient.account,b);assert.equal(result.message.readAt,null);assert.equal(result.replayed,false);
  const thread=x.store.getPrivateThread(b,a);assert.equal(thread.messages[0].text,'hi，另一房间的朋友');assert.equal(thread.unread,1);assert.equal(x.store.getPrivateChats(b).unread,1);
  assert.equal(x.inspect(db=>db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n),0);assert.equal(x.store.getProfile(a).scene,'mushroom1');assert.equal(x.store.getProfile(b).scene,'station');
});

test('private text removes control characters, preserves Chinese and emoji, and limits actual Unicode characters',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('中文好友');x.friends(a,b);
  let result=send(x,a,b,' \u0000你\t好\n，朋友😀\u007f\u0080 ','cleaned-message-01');assert.equal(result.message.text,'你好，朋友😀');
  result=send(x,a,b,'😀'.repeat(120),'emoji-boundary-01');assert.equal(Array.from(result.message.text).length,120);
  for(const text of ['', ' \n\u0000\t ', '字'.repeat(121),'😀'.repeat(121),42,'\ud800'])assert.throws(()=>send(x,a,b,text,'invalid-text-request'),{code:'INVALID_PRIVATE_TEXT'});
  assert.equal(x.store.getPrivateThread(b,a).messages.length,2);assert.equal(x.store.getPrivateChats(b).unread,2);
});

test('trusted actor determines sender and every forged sender, target, timestamp, cost or read flag is rejected',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('安全好友');x.friends(a,b);const beforeA=x.store.getProfile(a),beforeB=x.store.getProfile(b);
  for(const extra of [{sender:b},{target:b},{at:0},{cost:0},{coins:9999},{readAt:0},{messageId:100},{account:b},{name:'伪发送者'}])assert.throws(()=>x.store.sendPrivateMessage(a,{recipient:b,text:'真实文本',requestId:'forged-message-01',...extra}),{code:'UNKNOWN_FIELD'});
  for(const requestId of [undefined,'short',' has-spaces ',123,'x'.repeat(81)])assert.throws(()=>x.store.sendPrivateMessage(a,{recipient:b,text:'你好',requestId}),{code:'INVALID_PRIVATE_REQUEST_ID'});
  assert.throws(()=>x.store.getPrivateThread(a,b,{sender:b}),{code:'UNKNOWN_FIELD'});assert.throws(()=>x.store.markPrivateRead(a,{peer:b,sender:b}),{code:'UNKNOWN_FIELD'});assert.throws(()=>send(x,a,a),{code:'PRIVATE_CHAT_SELF'});
  assert.deepEqual(x.store.getProfile(a),beforeA);assert.deepEqual(x.store.getProfile(b),beforeB);assert.equal(x.store.getPrivateThread(a,b).messages.length,0);
});

test('request IDs deduplicate across connections and cannot be reused for different text or a different recipient',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('好友乙'),c=x.user('好友丙');x.friends(a,b);x.friends(a,c);
  const first=send(x,a,b,'第一条','replayed-message-01'),second=x.openSecond().sendPrivateMessage(a,{recipient:b,text:'第一条',requestId:'replayed-message-01'});
  assert.equal(first.message.id,second.message.id);assert.equal(second.replayed,true);assert.deepEqual(second.notifyAccounts,[]);assert.deepEqual(second.revisions,first.revisions);
  assert.throws(()=>send(x,a,b,'另一条','replayed-message-01'),{code:'PRIVATE_CHAT_REQUEST_CONFLICT'});assert.throws(()=>send(x,a,c,'第一条','replayed-message-01'),{code:'PRIVATE_CHAT_REQUEST_CONFLICT'});
  const opposite=send(x,b,a,'回复','replayed-message-01');assert.notEqual(opposite.message.id,first.message.id);assert.equal(x.store.getPrivateThread(a,b).messages.length,2);assert.equal(x.store.getPrivateChats(b).unread,1);
});

test('the conversation retains 40 message bodies, pages in order, counts pruned unread messages and cannot resend a pruned nonce',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('离线好友');x.friends(a,b);const sent=[];
  for(let i=1;i<=45;i++){sent.push(send(x,a,b,'消息'+i,'many-message-'+String(i).padStart(3,'0')));x.advance(1);}
  let thread=x.store.getPrivateThread(b,a);assert.equal(PRIVATE_CHAT_RULES.maxHistory,40);assert.equal(thread.messages.length,40);assert.equal(thread.messages[0].text,'消息6');assert.equal(thread.messages.at(-1).text,'消息45');assert.equal(thread.unread,45);
  let page=x.store.getPrivateThread(b,a,{limit:7}),texts=page.messages.map(message=>message.text);
  while(page.hasMore){page=x.store.getPrivateThread(b,a,{beforeId:page.nextBeforeId,limit:7});texts=[...page.messages.map(message=>message.text),...texts];}
  assert.equal(texts.length,40);assert.deepEqual(texts,Array.from({length:40},(_,i)=>'消息'+(i+6)));
  const replay=send(x,a,b,'消息1','many-message-001');assert.equal(replay.message.id,sent[0].message.id);assert.equal(replay.replayed,true);assert.deepEqual(replay.notifyAccounts,[]);assert.equal(x.store.getPrivateThread(b,a).messages.length,40);assert.equal(x.store.getPrivateChats(b).unread,45);
  const rows=x.inspect(db=>({bodies:db.prepare('SELECT COUNT(*) AS n FROM private_chat_messages').get().n,receipts:db.prepare('SELECT COUNT(*) AS n FROM private_chat_receipts').get().n,receiptColumns:db.prepare('PRAGMA table_info(private_chat_receipts)').all().map(row=>row.name)}));assert.equal(rows.bodies,40);assert.equal(rows.receipts,45);assert.equal(rows.receiptColumns.includes('text'),false);
  const read=x.store.markPrivateRead(b,{peer:a});assert.equal(read.readThroughId,sent.at(-1).message.id);assert.equal(x.store.getPrivateChats(b).unread,0);assert.equal(x.inspect(db=>db.prepare('SELECT COUNT(*) AS n FROM private_chat_receipts WHERE read_at IS NOT NULL').get().n),45);
  assert.equal(send(x,a,b,'消息1','many-message-001').message.readAt,read.readAt);
});

test('summaries expose only the authenticated account conversations and true unread counts',async t=>{
  const x=await fixture(t),a=x.user('摘要主人'),b=x.user('好友乙'),c=x.user('好友丙'),d=x.user('其他账号');x.friends(a,b);x.friends(a,c);x.friends(b,c);
  send(x,a,b,'给乙','summary-ab-01');send(x,c,b,'丙给乙','summary-cb-01');send(x,c,a,'丙给甲','summary-ca-01');const last=send(x,b,a,'乙给甲','summary-ba-01');
  const summary=x.store.getPrivateChats(a);assert.equal(summary.owner.account,a);assert.equal(summary.unread,2);assert.equal(summary.threads.length,2);assert.equal(summary.threads[0].lastMessage.id,last.message.id);assert.deepEqual(summary.threads.map(thread=>thread.unread),[1,1]);
  for(const thread of summary.threads){assert.deepEqual(Object.keys(thread.peer).sort(),['account','name']);assert.notEqual(thread.lastMessage.text,'丙给乙');assert.deepEqual(Object.keys(thread.lastMessage.sender).sort(),['account','name']);}
  assert.equal(x.store.getPrivateChats(d).threads.length,0);assert.throws(()=>x.store.getPrivateThread(d,a),{code:'PRIVATE_CHAT_FORBIDDEN'});
});

test('read cursors only advance, mark inbound messages once and preserve the first read timestamp',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('已读好友');x.friends(a,b);const first=send(x,a,b,'第一条','read-first-01');x.advance(10);const second=send(x,a,b,'第二条','read-second-01');x.advance(10);
  const beforeRevision=x.store.getPrivateChats(b).revision,read=x.store.markPrivateRead(b,{peer:a,throughId:first.message.id});assert.equal(read.changed,true);assert.deepEqual(read.notifyAccounts,[b,a]);assert.equal(read.readAt,x.now());assert.equal(x.store.getPrivateChats(b).revision,beforeRevision+1);assert.equal(x.store.getPrivateChats(b).unread,1);
  let thread=x.store.getPrivateThread(a,b);assert.equal(thread.messages[0].readAt,read.readAt);assert.equal(thread.messages[1].readAt,null);assert.equal(thread.peerReadThroughId,first.message.id);
  x.advance(30);const duplicate=x.store.markPrivateRead(b,{peer:a,throughId:first.message.id});assert.equal(duplicate.changed,false);assert.deepEqual(duplicate.notifyAccounts,[]);assert.equal(duplicate.readAt,read.readAt);assert.equal(x.store.getPrivateChats(b).revision,read.revisions[b]);
  x.store.markPrivateRead(b,{peer:a,throughId:second.message.id});thread=x.store.getPrivateThread(a,b);assert.equal(thread.messages[0].readAt,read.readAt);assert.equal(thread.messages[1].readAt,x.now());assert.equal(x.store.getPrivateChats(b).unread,0);
  const lower=x.store.markPrivateRead(b,{peer:a,throughId:0});assert.equal(lower.readThroughId,second.message.id);assert.equal(lower.changed,false);
});

test('pagination and read receipts reject a cursor from another conversation or an invented future message',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('好友乙'),c=x.user('好友丙');x.friends(a,b);x.friends(a,c);const owned=send(x,a,b,'给乙','cursor-owned-01'),other=send(x,a,c,'给丙','cursor-other-01');
  for(const throughId of [other.message.id,999999])assert.throws(()=>x.store.markPrivateRead(b,{peer:a,throughId}),{code:'PRIVATE_MESSAGE_NOT_FOUND'});
  assert.throws(()=>x.store.getPrivateThread(b,a,{beforeId:other.message.id}),{code:'PRIVATE_MESSAGE_NOT_FOUND'});
  for(const options of [{limit:0},{limit:41},{limit:1.5},{beforeId:-1},{beforeId:'1'}])assert.throws(()=>x.store.getPrivateThread(a,b,options));
  assert.equal(x.store.getPrivateChats(b).unread,1);assert.equal(x.store.getPrivateThread(a,b).messages[0].id,owned.message.id);assert.equal(x.store.getPrivateThread(a,b).messages[0].readAt,null);
});

test('removal or either-direction blocking immediately hides summaries and forbids old thread reads, sends, nonce replay and read receipts',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('关系好友');x.friends(a,b);send(x,a,b,'旧私聊','relationship-message-01');x.store.removeFriend(a,b);
  const denied=()=>{for(const [from,to] of [[a,b],[b,a]]){assert.throws(()=>send(x,from,to,'旧私聊','relationship-message-01'),{code:'PRIVATE_CHAT_FORBIDDEN'});assert.throws(()=>x.store.getPrivateThread(from,to),{code:'PRIVATE_CHAT_FORBIDDEN'});assert.throws(()=>x.store.markPrivateRead(from,{peer:to}),{code:'PRIVATE_CHAT_FORBIDDEN'});assert.equal(x.store.getPrivateChats(from).unread,0);assert.deepEqual(x.store.getPrivateChats(from).threads,[]);}};
  denied();x.friends(a,b);assert.equal(x.store.getPrivateThread(b,a).messages[0].text,'旧私聊');assert.equal(x.store.getPrivateChats(b).unread,1);
  x.store.blockFriend(b,a);denied();x.store.unblockFriend(b,a);denied();x.friends(a,b);x.store.blockFriend(a,b);denied();
});

test('a receipt insertion failure rolls back the message, sequence state and revisions before notification can be returned',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('回滚好友');x.friends(a,b);
  x.inspect(db=>db.exec("CREATE TRIGGER private_chat_test_failure BEFORE INSERT ON private_chat_receipts BEGIN SELECT RAISE(ABORT,'test receipt failure'); END;"));
  assert.throws(()=>send(x,a,b),/test receipt failure/);assert.equal(x.store.getPrivateThread(a,b).messages.length,0);assert.equal(x.store.getPrivateChats(a).revision,0);assert.equal(x.store.getPrivateChats(b).revision,0);assert.equal(x.inspect(db=>db.prepare('SELECT COUNT(*) AS n FROM private_chat_receipts').get().n),0);
  x.inspect(db=>db.exec('DROP TRIGGER private_chat_test_failure'));const result=send(x,a,b);assert.equal(result.message.id,1);assert.deepEqual(result.notifyAccounts,[a,b]);
});

test('a failed second revision write atomically rolls back both send and read receipts',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('版本好友');x.friends(a,b);x.inspect(db=>db.prepare('INSERT INTO private_chat_versions VALUES(?,?)').run(b,Number.MAX_SAFE_INTEGER));
  assert.throws(()=>send(x,a,b),{code:'PRIVATE_CHAT_REVISION_LIMIT'});assert.equal(x.store.getPrivateChats(a).revision,0);assert.equal(x.store.getPrivateThread(a,b).messages.length,0);
  x.inspect(db=>db.prepare('UPDATE private_chat_versions SET revision=0 WHERE account=?').run(b));const sent=send(x,a,b);
  x.inspect(db=>db.prepare('UPDATE private_chat_versions SET revision=? WHERE account=?').run(Number.MAX_SAFE_INTEGER,a));const bRevision=x.store.getPrivateChats(b).revision;
  assert.throws(()=>x.store.markPrivateRead(b,{peer:a}),{code:'PRIVATE_CHAT_REVISION_LIMIT'});assert.equal(x.store.getPrivateChats(b).revision,bRevision);assert.equal(x.store.getPrivateChats(b).unread,1);assert.equal(x.store.getPrivateThread(a,b).messages[0].readAt,null);assert.equal(x.store.getPrivateThread(b,a).readThroughId,0);assert.equal(x.store.getPrivateThread(a,b).messages[0].id,sent.message.id);
});

test('private messages, nonce receipts, unread and read state survive restart without touching profiles, wallets, inventory or old saves',async t=>{
  const x=await fixture(t),a=x.user('重启甲'),b=x.user('重启乙');x.friends(a,b);const beforeA=x.store.getProfile(a),beforeB=x.store.getProfile(b);const first=send(x,a,b,'重启前文本','restart-message-01');x.advance(50);send(x,a,b,'仍未读','restart-message-02');x.store.markPrivateRead(b,{peer:a,throughId:first.message.id});
  const thread=x.store.getPrivateThread(b,a),summary=x.store.getPrivateChats(b);x.reopen();assert.deepEqual(x.store.getPrivateThread(b,a),thread);assert.deepEqual(x.store.getPrivateChats(b),summary);assert.deepEqual(x.store.getProfile(a),beforeA);assert.deepEqual(x.store.getProfile(b),beforeB);
  const replay=send(x,a,b,'重启前文本','restart-message-01');assert.equal(replay.replayed,true);assert.deepEqual(replay.notifyAccounts,[]);assert.equal(replay.message.readAt,x.now());
  assert.equal(x.inspect(db=>db.prepare('SELECT COUNT(*) AS n FROM saves').get().n),0);
});

test('additive private-chat migration never imports sample messages or rewrites existing user JSON and friendship state',async t=>{
  const x=await fixture(t),a=x.user('旧账号甲'),b=x.user('旧账号乙');x.friends(a,b);
  const snapshot=()=>x.inspect(db=>({users:db.prepare('SELECT account,profile,updated_at FROM users ORDER BY account').all(),friends:db.prepare('SELECT * FROM friendships ORDER BY account_low').all()}));
  const before=snapshot();x.inspect(db=>db.exec('DROP TABLE private_chat_messages; DROP TABLE private_chat_receipts; DROP TABLE private_chat_reads; DROP TABLE private_chat_versions;'));x.reopen();assert.deepEqual(snapshot(),before);assert.deepEqual(x.store.getPrivateChats(a).threads,[]);assert.equal(x.store.getPrivateChats(b).unread,0);
});

test('SQLite constraints bind both participants to the conversation and reject self-chat or nonexistent users',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('约束好友'),c=x.user('其他参与者');x.friends(a,b);
  x.inspect(db=>{
    const insert=db.prepare('INSERT INTO private_chat_messages(account_low,account_high,sender,recipient,sender_name,recipient_name,text,request_id,created_at) VALUES(?,?,?,?,?,?,?,?,?)');
    assert.throws(()=>insert.run(a,b,a,c,'甲','丙','错误参与者','sql-constraint-01',x.now()),/CHECK constraint/);
    assert.throws(()=>insert.run(a,a,a,a,'甲','甲','自己','sql-constraint-02',x.now()),/CHECK constraint/);
    assert.throws(()=>insert.run(a,'7654321',a,'7654321','甲','不存在','不存在','sql-constraint-03',x.now()),/FOREIGN KEY constraint/);
  });
  assert.equal(x.store.getPrivateThread(a,b).messages.length,0);
});
