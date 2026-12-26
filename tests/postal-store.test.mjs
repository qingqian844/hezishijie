import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {POSTAL_VERSION,POSTAL_RULES,postalContentHash} from '../server/postal-catalog.mjs';
import {MISSIONS,CITIZEN_LEVEL_XP} from '../server/mission-catalog.mjs';

function fixture(t,getLiveActor){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const directory=mkdtempSync(join(root,'postal-')),filename=join(directory,'world.sqlite');
  const offset=480*60000;let time=Math.floor((2000000000000+offset)/86400000)*86400000-offset+3600000,accountNo=7234500;
  let store=createStore({filename,getLiveActor,now:()=>time,accountNumber:()=>String(++accountNo)}),db=new DatabaseSync(filename);db.exec('PRAGMA foreign_keys=ON');const instances=[store];
  const user=(name='邮局盒子')=>{const account=store.createUser({name,passwordHash:'scrypt$isolated-not-login-fixture'}).account;store.savePosition(account,{scene:'mail',server:1,visitOwner:''});return account;};
  const friends=(a,b)=>{const request=store.requestFriend(a,b).request;store.respondFriend(b,request.id,'accept');};
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  function prepare(account,id='1027'){
    // Only level and earlier claimed tasks are fixture prerequisites. Accepting
    // this task and answering each original dialogue use the actual store.
    const index=MISSIONS.findIndex(m=>m.id===id),mission=MISSIONS[index],profile=store.getProfile(account);profile.citizen={...profile.citizen,xp:CITIZEN_LEVEL_XP[mission.level-1]};profile.scene=mission.steps[0].sceneIds[0];run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(profile),account);
    const data={version:1,activeId:null,step:0,dialogueIndex:0,points:{},claimed:MISSIONS.slice(0,index).map(m=>m.id),acceptedAt:null,readyAt:null,tutorial:{moved:false,changedScene:false,acknowledged:false}};
    run('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at',account,JSON.stringify(data),time);
    return store.missionAction(account,{action:'accept',missionId:id});
  }
  const talk=account=>{const active=store.getMissions(account).missions.active;return store.missionAction(account,{action:'dialogue',missionId:active.id,step:active.step,dialogueIndex:active.dialogueIndex});};
  const snapshot=()=>JSON.stringify(Object.fromEntries(['users','mission_progress','mission_receipts','postal_letters','postal_send_receipts','postal_versions','postal_ingredients','postal_greetings'].map(table=>[table,db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()])));
  const reopen=()=>{db.close();store.close();store=createStore({filename,getLiveActor,now:()=>time,accountNumber:()=>String(++accountNo)});instances.push(store);db=new DatabaseSync(filename);db.exec('PRAGMA foreign_keys=ON');return store;};
  const openSecond=()=>{const second=createStore({filename,getLiveActor,now:()=>time});instances.push(second);return second;};
  t.after(()=>{db.close();for(const instance of instances)instance.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {get store(){return store;},get db(){return db;},user,friends,one,run,prepare,talk,snapshot,reopen,openSecond,now:()=>time,advance:ms=>time+=ms,setTime:value=>time=value};
}
const body=(recipient,text='你好，朋友',requestId='postal-request-0001')=>({recipient,text,requestId,version:POSTAL_VERSION});
const send=(x,a,b,text,requestId)=>x.store.sendPostalLetter(a,body(b,text,requestId));
const economic=profile=>Object.fromEntries(['coins','bankCoins','citizen','inventory','outfit','spirit','movementSpeed'].map(key=>[key,profile[key]]));

test('catalog is authenticated, authoritative, read only and contains accepted unblocked friends only',t=>{
  const x=fixture(t),a=x.user('写信盒'),b=x.user('已接受'),c=x.user('申请中'),d=x.user('已屏蔽');x.friends(a,b);x.store.requestFriend(a,c);x.friends(a,d);x.store.blockFriend(d,a);
  const saved=x.snapshot(),catalog=x.store.postalCatalog(a);assert.deepEqual(catalog.owner,{account:a,name:'写信盒'});assert.deepEqual(catalog.friends,[{account:b,name:'已接受'}]);assert.equal(catalog.revision,0);assert.equal(catalog.unreadCount,0);assert.equal(catalog.version,POSTAL_VERSION);assert.equal(catalog.rules.reconstructed,true);assert.equal(catalog.rules.attachments,false);assert.equal(catalog.rules.dayTimeZone,'Asia/Shanghai');assert.equal(x.snapshot(),saved);
  assert.throws(()=>x.store.postalCatalog('7999999'),{code:'ACCOUNT_NOT_FOUND'});assert.ok(Object.isFrozen(POSTAL_RULES));
});

test('fresh sending requires the mail scene and an accepted unblocked friend, without creating rejected letters',t=>{
  const x=fixture(t),a=x.user(),b=x.user('好友');const saved=x.snapshot();assert.throws(()=>send(x,a,b),{code:'POSTAL_FORBIDDEN'});x.store.requestFriend(a,b);assert.throws(()=>send(x,a,b),{code:'POSTAL_FORBIDDEN'});assert.equal(x.one('SELECT count(*) n FROM postal_letters').n,0);
  const pending=x.store.getFriends(b).incoming[0];x.store.respondFriend(b,pending.id,'accept');x.store.savePosition(a,{scene:'station'});assert.throws(()=>send(x,a,b),{code:'POSTAL_SCENE'});x.store.savePosition(a,{scene:'mail'});
  assert.throws(()=>send(x,a,a),{code:'POSTAL_SELF'});assert.notEqual(x.snapshot(),saved);assert.equal(send(x,a,b).letter.sender.account,a);x.store.removeFriend(a,b);assert.throws(()=>send(x,a,b,'删好友后','postal-request-0002'),{code:'POSTAL_FORBIDDEN'});
  x.friends(a,b);x.store.blockFriend(b,a);assert.throws(()=>send(x,a,b,'屏蔽后','postal-request-0003'),{code:'POSTAL_FORBIDDEN'});assert.equal(x.one('SELECT count(*) n FROM postal_letters').n,1);
});

test('offline delivery persists plain text without modifying either profile, wallet, inventory or save',t=>{
  const x=fixture(t),a=x.user('写信甲'),b=x.user('收信乙');x.friends(a,b);x.store.savePosition(b,{scene:'home',server:2,visitOwner:b});const beforeA=x.store.getProfile(a),beforeB=x.store.getProfile(b);
  x.run('INSERT INTO saves VALUES(?,?,?,?)',a,'fixture-only',JSON.stringify({value:'keep'}),x.now());const saved=x.one('SELECT * FROM saves WHERE account=?',a);const sent=send(x,a,b,'<img src=x onerror=evil()>\n离线😀');assert.equal(sent.letter.text,'<img src=x onerror=evil()>\n离线😀');assert.equal(sent.letter.readAt,null);assert.match(sent.letter.id,/^postal-letter:[a-f0-9-]{36}$/);assert.match(sent.postalSend.receiptId,/^postal-send:[a-f0-9-]{36}$/);assert.equal(sent.postalSend.contentHash,postalContentHash(sent.letter.text));assert.equal(sent.postalSend.context.visitOwner,a);assert.equal(sent.profile.visitOwner,'');assert.equal(sent.postalSend.taskAdvanced,false);
  assert.deepEqual(x.store.getProfile(a),beforeA);assert.deepEqual(x.store.getProfile(b),beforeB);assert.deepEqual(x.one('SELECT * FROM saves WHERE account=?',a),saved);assert.equal(x.one('SELECT count(*) n FROM sessions').n,0);assert.equal(x.store.postalCatalog(b).unreadCount,1);
  x.reopen();assert.equal(x.store.getPostalLetter(b,sent.letter.id).letter.text,sent.letter.text);assert.equal(x.store.getPostalLetters(b,{folder:'inbox'}).total,1);assert.deepEqual(x.store.getProfile(a),beforeA);assert.deepEqual(x.store.getProfile(b),beforeB);
});

test('only participants see a letter; detail and list GET do not mark it read, while only recipient may acknowledge it',t=>{
  const x=fixture(t),a=x.user(),b=x.user('收信人'),c=x.user('旁观人');x.friends(a,b);const sent=send(x,a,b);x.store.savePosition(a,{scene:'book'});x.store.savePosition(b,{scene:'station'});const saved=x.snapshot();
  assert.equal(x.store.getPostalLetter(a,sent.letter.id).letter.text,'你好，朋友');assert.equal(x.store.getPostalLetter(b,sent.letter.id).letter.readAt,null);assert.equal(x.store.getPostalLetters(b,{folder:'inbox'}).unreadCount,1);assert.equal(x.store.getPostalLetters(c,{folder:'inbox'}).total,0);assert.throws(()=>x.store.getPostalLetter(c,sent.letter.id),{code:'POSTAL_LETTER'});assert.throws(()=>x.store.markPostalRead(c,{id:sent.letter.id}),{code:'POSTAL_LETTER'});assert.throws(()=>x.store.markPostalRead(a,{id:sent.letter.id}),{code:'POSTAL_READ_FORBIDDEN'});assert.equal(x.snapshot(),saved);
  x.advance(15);const read=x.store.markPostalRead(b,{id:sent.letter.id});assert.equal(read.changed,true);assert.equal(read.letter.readAt,x.now());assert.equal(read.unreadCount,0);assert.equal(read.revision,2);assert.equal(x.store.postalCatalog(a).revision,2);const committed=x.snapshot();assert.equal(x.store.markPostalRead(b,{id:sent.letter.id}).changed,false);assert.equal(x.snapshot(),committed);
});

test('mail revisions are independent per account and remain separate from authoritative profile revisions',t=>{
  const x=fixture(t),a=x.user(),b=x.user('好友乙'),c=x.user('好友丙');x.friends(a,b);x.friends(a,c);const profileA=x.store.getProfile(a),profileB=x.store.getProfile(b),profileC=x.store.getProfile(c);
  const ab=send(x,a,b),ac=send(x,a,c,'给丙','postal-request-0002');assert.equal(ab.revision,1);assert.equal(ac.revision,2);assert.equal(x.store.postalCatalog(b).revision,1);assert.equal(x.store.postalCatalog(c).revision,1);x.store.markPostalRead(b,{id:ab.letter.id});assert.equal(x.store.postalCatalog(a).revision,3);assert.equal(x.store.postalCatalog(b).revision,2);assert.equal(x.store.postalCatalog(c).revision,1);
  assert.deepEqual(x.store.getProfile(a),profileA);assert.deepEqual(x.store.getProfile(b),profileB);assert.deepEqual(x.store.getProfile(c),profileC);
});

test('sender scoped request IDs deduplicate across connections and restart, with conflicting text or recipient rejected',t=>{
  const x=fixture(t),a=x.user(),b=x.user('好友乙'),c=x.user('好友丙');x.friends(a,b);x.friends(a,c);const first=send(x,a,b,' 原文\r\n第二行 ','same-postal-request');const second=x.openSecond().sendPostalLetter(a,body(b,'原文\n第二行','same-postal-request'));assert.equal(second.postalSend.replayed,true);assert.equal(second.letter.id,first.letter.id);assert.deepEqual(second.notifyAccounts,[]);const saved=x.snapshot();
  assert.throws(()=>send(x,a,b,'另一篇','same-postal-request'),{code:'POSTAL_REQUEST_CONFLICT'});assert.throws(()=>send(x,a,c,'原文\n第二行','same-postal-request'),{code:'POSTAL_REQUEST_CONFLICT'});assert.equal(x.snapshot(),saved);const reverse=send(x,b,a,'回信','same-postal-request');assert.notEqual(reverse.letter.id,first.letter.id);x.reopen();const replay=send(x,a,b,'原文\n第二行','same-postal-request');assert.equal(replay.postalSend.receiptId,first.postalSend.receiptId);assert.equal(replay.postalSend.replayed,true);assert.equal(replay.postalSend.taskAdvanced,false);assert.equal(x.one('SELECT count(*) n FROM postal_letters').n,2);
});

test('old committed delivery can be replayed offscene after friendship revocation, but cannot create a new letter',t=>{
  const x=fixture(t),a=x.user(),b=x.user('旧好友');x.friends(a,b);const first=send(x,a,b);x.store.blockFriend(b,a);x.store.savePosition(a,{scene:'home'});const saved=x.snapshot(),replay=send(x,a,b);assert.equal(replay.letter.id,first.letter.id);assert.equal(replay.postalSend.replayed,true);assert.equal(replay.postalSend.context.scene,'mail');assert.equal(replay.postalSend.taskAdvanced,false);assert.equal(x.snapshot(),saved);assert.throws(()=>send(x,a,b,'新信','postal-request-0002'),{code:'POSTAL_SCENE'});
  x.store.savePosition(a,{scene:'mail'});assert.throws(()=>send(x,a,b,'新信','postal-request-0002'),{code:'POSTAL_FORBIDDEN'});assert.equal(x.store.getPostalLetter(b,first.letter.id).letter.text,'你好，朋友');assert.equal(x.store.markPostalRead(b,{id:first.letter.id}).changed,true);
});

test('text normalization counts Unicode code points, keeps line breaks and tabs, and rejects malformed or forged fields',t=>{
  const x=fixture(t),a=x.user(),b=x.user('好友');x.friends(a,b);assert.equal(send(x,a,b,' \r\n你好\t朋友\r下一行 ','normalized-request').letter.text,'你好\t朋友\n下一行');assert.equal(Array.from(send(x,a,b,'😀'.repeat(500),'unicode-boundary-01').letter.text).length,500);const saved=x.snapshot();
  for(const value of ['', ' \n\t ', '😀'.repeat(501),123,'\ud800','a\u0000b','a\u0080b'])assert.throws(()=>send(x,a,b,value,'invalid-text-request'),{code:'POSTAL_TEXT'});
  for(const extra of [{sender:b},{account:b},{createdAt:1},{readAt:1},{coins:200},{receiptId:'fake'},{attachment:'gift'}])assert.throws(()=>x.store.sendPostalLetter(a,{...body(b),...extra}),{code:'POSTAL_FIELDS'});
  for(const value of [undefined,42,'short',' has space request ','x'.repeat(81)])assert.throws(()=>x.store.sendPostalLetter(a,{...body(b),requestId:value}),{code:'POSTAL_REQUEST_ID'});
  assert.throws(()=>x.store.sendPostalLetter(a,{...body(b),version:'old-version'}),{code:'POSTAL_VERSION'});assert.throws(()=>x.store.getPostalLetters(a,{folder:'inbox',owner:b}),{code:'POSTAL_FIELDS'});assert.throws(()=>x.store.markPostalRead(a,{id:'fake',recipient:b}),{code:'POSTAL_FIELDS'});assert.equal(x.snapshot(),saved);
});

test('the rolling minute quota accepts five new letters, replays without charging and rolls back the rejected sixth',t=>{
  const x=fixture(t),a=x.user(),b=x.user('好友');x.friends(a,b);const sent=[];for(let i=0;i<5;i++)sent.push(send(x,a,b,'分钟 '+i,'minute-request-'+String(i).padStart(2,'0')));const saved=x.snapshot();assert.throws(()=>send(x,a,b,'第六封','minute-request-06'),e=>e.code==='POSTAL_RATE_LIMIT'&&e.status===429&&e.retryAfter===60);assert.equal(x.snapshot(),saved);assert.equal(send(x,a,b,'分钟 0','minute-request-00').postalSend.replayed,true);assert.equal(x.snapshot(),saved);x.advance(60000);assert.equal(send(x,a,b,'新窗口','minute-request-06').postalSend.replayed,false);assert.equal(x.store.getPostalLetters(b,{folder:'inbox'}).total,6);
});

test('the versioned Shanghai calendar-day quota persists 100 deliveries and resumes only after the next local midnight',t=>{
  const x=fixture(t),a=x.user(),b=x.user('好友');x.friends(a,b);for(let i=0;i<100;i++){if(i&&i%5===0)x.advance(60000);send(x,a,b,'当天 '+i,'daily-request-'+String(i).padStart(3,'0'));}x.advance(60000);const saved=x.snapshot();assert.throws(()=>send(x,a,b,'第101封','daily-request-101'),e=>e.code==='POSTAL_RATE_LIMIT'&&e.retryAfter>60);assert.equal(x.snapshot(),saved);assert.equal(send(x,a,b,'当天 0','daily-request-000').postalSend.replayed,true);x.reopen();assert.throws(()=>send(x,a,b,'第101封','daily-request-101'),{code:'POSTAL_RATE_LIMIT'});
  const offset=480*60000,nextDay=(Math.floor((x.now()+offset)/86400000)+1)*86400000-offset;x.setTime(nextDay-1);assert.throws(()=>send(x,a,b,'第101封','daily-request-101'),e=>e.retryAfter===1);x.advance(1);assert.equal(send(x,a,b,'新的一天','daily-request-101').postalSend.replayed,false);assert.equal(x.store.getPostalLetters(b,{folder:'inbox'}).total,101);
});

test('opaque own-folder cursors page stable send order even at equal timestamps, without revealing other accounts or folders',t=>{
  const x=fixture(t),a=x.user(),b=x.user('好友乙'),c=x.user('好友丙');x.friends(a,b);const sent=[];for(let i=0;i<25;i++){if(i&&i%5===0)x.advance(60000);sent.push(send(x,a,b,'信 '+i,'paged-request-'+String(i).padStart(3,'0')).letter.id);}const first=x.store.getPostalLetters(b,{folder:'inbox'});assert.equal(first.total,25);assert.equal(first.letters.length,20);assert.equal(first.hasMore,true);assert.equal(first.nextBefore,sent[5]);assert.equal(first.letters[0].id,sent[24]);assert.equal('text' in first.letters[0],false);const second=x.store.getPostalLetters(b,{folder:'inbox',before:first.nextBefore});assert.equal(second.letters.length,5);assert.equal(second.hasMore,false);assert.equal(second.nextBefore,null);assert.equal(second.letters.at(-1).id,sent[0]);
  assert.throws(()=>x.store.getPostalLetters(c,{folder:'inbox',before:first.nextBefore}),{code:'POSTAL_LETTER'});assert.throws(()=>x.store.getPostalLetters(b,{folder:'sent',before:first.nextBefore}),{code:'POSTAL_LETTER'});for(const limit of [0,21,1.5,'1'])assert.throws(()=>x.store.getPostalLetters(b,{folder:'inbox',limit}),{code:'POSTAL_LIMIT'});assert.throws(()=>x.store.getPostalLetters(b,{folder:'all'}),{code:'POSTAL_FOLDER'});
});

test('postal, profile and current-step mission writes share one transaction, including failure during final profile persistence',t=>{
  const x=fixture(t),a=x.user(),b=x.user('好友');x.friends(a,b);x.prepare(a);x.talk(a);const before=x.snapshot();x.db.exec("CREATE TRIGGER postal_fail_profile BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'injected postal persistence failure'); END;");assert.throws(()=>send(x,a,b),/injected postal persistence failure/);assert.equal(x.snapshot(),before);x.db.exec('DROP TRIGGER postal_fail_profile');const accepted=send(x,a,b);assert.equal(accepted.postalSend.replayed,false);assert.equal(accepted.postalSend.taskAdvanced,true);assert.equal(x.one('SELECT count(*) n FROM postal_letters').n,1);assert.equal(x.one('SELECT count(*) n FROM postal_send_receipts').n,1);assert.equal(x.one('SELECT count(*) n FROM mission_receipts WHERE account=?',a).n,1);
});

test('recipient revision overflow and clock regression roll back partial writes and never mark a letter read',t=>{
  const x=fixture(t),a=x.user(),b=x.user('好友');x.friends(a,b);x.run('INSERT INTO postal_versions VALUES(?,?)',b,Number.MAX_SAFE_INTEGER);const saved=x.snapshot();assert.throws(()=>send(x,a,b),{code:'POSTAL_REVISION_LIMIT'});assert.equal(x.snapshot(),saved);x.run('UPDATE postal_versions SET revision=0 WHERE account=?',b);const sent=send(x,a,b);x.setTime(sent.letter.createdAt-1);const before=x.snapshot();assert.throws(()=>x.store.markPostalRead(b,{id:sent.letter.id}),{code:'POSTAL_TIME'});assert.equal(x.snapshot(),before);
});

test('1027 advances only after an actual step-two delivery, leaves money untouched, and keeps final dialogue and explicit claim',t=>{
  const x=fixture(t),a=x.user('任务甲'),b=x.user('任务乙');x.friends(a,b);x.prepare(a);x.prepare(b);assert.equal(x.store.getMissions(a).missions.active.step,1);x.talk(a);assert.equal(x.store.getMissions(a).missions.active.step,2);const before=x.store.getProfile(a),other=x.store.getProfile(b),sent=send(x,a,b);assert.equal(sent.postalSend.taskAdvanced,true);assert.equal(sent.missions.active.step,3);assert.equal(sent.missions.active.dialogueIndex,0);assert.equal(sent.missions.active.status,'active');assert.deepEqual(economic(sent.profile),economic(before));assert.deepEqual(x.store.getProfile(b),other);assert.equal(x.store.getMissions(b).missions.active.step,1);assert.equal(x.one('SELECT count(*) n FROM mission_receipts WHERE account=? AND kind=?',a,'mailSent').n,1);
  const current=x.snapshot();assert.equal(send(x,a,b).postalSend.replayed,true);assert.equal(x.snapshot(),current);assert.throws(()=>x.store.missionAction(a,{action:'claim',missionId:'1027'}),{code:'MISSION_INCOMPLETE'});const third=send(x,a,b,'任务步骤已过','postal-request-0002');assert.equal(third.postalSend.taskAdvanced,false);assert.equal(x.one('SELECT count(*) n FROM mission_receipts WHERE account=?',a).n,1);assert.deepEqual(economic(x.store.getProfile(a)),economic(before));
  assert.equal(x.talk(a).missions.active.status,'ready');const preclaim=x.store.getProfile(a),claimed=x.store.missionAction(a,{action:'claim',missionId:'1027'});assert.equal(claimed.reward.coins,200);assert.equal(claimed.reward.honor,2200);assert.equal(claimed.profile.coins,preclaim.coins+200);assert.equal(claimed.profile.citizen.xp,preclaim.citizen.xp+2200);assert.throws(()=>x.store.missionAction(a,{action:'claim',missionId:'1027'}),{code:'MISSION_ALREADY_CLAIMED'});
});

test('opening postal lists, early sending, replay and prior-task receipts cannot grant future 1027 credit',t=>{
  const x=fixture(t),a=x.user(),b=x.user('好友');x.friends(a,b);const early=send(x,a,b,'先寄一封','early-postal-request');x.prepare(a);const beforeTalk=send(x,a,b,'未答对白','step-one-postal-request');assert.equal(beforeTalk.postalSend.taskAdvanced,false);x.talk(a);const saved=x.snapshot();x.store.postalCatalog(a);x.store.getPostalLetters(a,{folder:'sent'});x.store.getPostalLetter(a,early.letter.id);assert.equal(x.snapshot(),saved);assert.equal(send(x,a,b,'先寄一封','early-postal-request').postalSend.taskAdvanced,false);assert.equal(send(x,a,b,'未答对白','step-one-postal-request').postalSend.taskAdvanced,false);assert.equal(x.store.recordTrustedAction(a,'mailSent',{receiptId:early.postalSend.receiptId}).changed,false);assert.equal(x.store.recordTrustedAction(a,'mailSent',{receiptId:beforeTalk.postalSend.receiptId}).changed,false);assert.equal(x.store.getMissions(a).missions.active.step,2);assert.equal(x.one('SELECT count(*) n FROM mission_receipts WHERE account=?',a).n,0);assert.equal(send(x,a,b,'现在才寄','actual-step-two-request').postalSend.taskAdvanced,true);
});

test('generic mailSent, fabricated, cross-account, different-room and modified-body receipt evidence is rejected',t=>{
  const x=fixture(t),a=x.user(),b=x.user('好友');x.friends(a,b);x.prepare(a);x.talk(a);const initial=x.snapshot();assert.throws(()=>x.store.recordTrustedAction(a,'specialAction',{action:'mailSent',success:true,targetAccount:b,receiptId:'fake'}),{code:'MISSION_EVIDENCE'});assert.throws(()=>x.store.recordTrustedAction(a,'mailSent',{receiptId:'fake'}),{code:'MISSION_EVIDENCE'});assert.equal(x.snapshot(),initial);const sent=send(x,a,b);assert.throws(()=>x.store.recordTrustedAction(b,'mailSent',{receiptId:sent.postalSend.receiptId}),{code:'MISSION_EVIDENCE'});assert.throws(()=>x.store.recordTrustedAction(a,'mailSent',{receiptId:sent.postalSend.receiptId,success:true}),{code:'MISSION_FIELDS'});
  x.store.savePosition(a,{server:2});assert.throws(()=>x.store.recordTrustedAction(a,'mailSent',{receiptId:sent.postalSend.receiptId}),{code:'MISSION_EVIDENCE'});x.store.savePosition(a,{server:1,scene:'home'});assert.throws(()=>x.store.recordTrustedAction(a,'mailSent',{receiptId:sent.postalSend.receiptId}),{code:'MISSION_EVIDENCE'});x.store.savePosition(a,{scene:'mail'});x.run('UPDATE postal_letters SET text=? WHERE id=?','被改过的正文',sent.letter.id);const changed=x.snapshot();assert.throws(()=>x.store.recordTrustedAction(a,'mailSent',{receiptId:sent.postalSend.receiptId}),{code:'MISSION_EVIDENCE'});assert.equal(x.snapshot(),changed);
});

test('postal send never satisfies 1028 book reading or 1030 MOOK reading',t=>{
  const x=fixture(t),a=x.user(),b=x.user('好友');x.friends(a,b);for(const task of ['1028','1030']){x.prepare(a,task);while(x.store.getMissions(a).missions.active.step===1)x.talk(a);const before=x.store.getMissions(a).missions.active;x.store.savePosition(a,{scene:'mail'});const result=send(x,a,b,'不是阅读 '+task,'other-task-request-'+task);assert.equal(result.postalSend.taskAdvanced,false);assert.equal(result.missions.active.id,task);assert.equal(result.missions.active.step,before.step);assert.equal(x.one('SELECT count(*) n FROM mission_receipts WHERE account=?',a).n,0);}
});

test('小纸条的未读数跨重启保留，投递重试、读信重试不重复增减',t=>{
  const x=fixture(t),a=x.user('小纸条甲'),b=x.user('小纸条乙');x.friends(a,b);
  const mail=()=>x.store.getPostalNotice(b);
  assert.deepEqual(mail(),{account:b,revision:0,unreadCount:0});
  const first=send(x,a,b);
  assert.equal(send(x,a,b).postalSend.replayed,true);
  assert.deepEqual(mail(),{account:b,revision:1,unreadCount:1});
  assert.deepEqual(x.store.getPostalNotice(a),{account:a,revision:1,unreadCount:0});
  x.reopen();assert.deepEqual(mail(),{account:b,revision:1,unreadCount:1});
  x.store.getPostalLetter(b,first.letter.id);assert.equal(mail().unreadCount,1);
  for(let i=0;i<2;i++)x.store.markPostalRead(b,{id:first.letter.id});
  assert.deepEqual(mail(),{account:b,revision:2,unreadCount:0});
});

function parcelOffice(t,bag=[['小力菠菜','xiaolibocai',3,2],['菠菜',12041,3,3]]){
  const ctx={sessionId:'current'},room={scene:'mail',server:1};
  const x=fixture(t,(who,scope)=>who===a&&scope?.sessionId===ctx.sessionId?room:null);
  const a=x.user('小青菜'),b=x.user('小鱼'),c=x.user('果子');x.friends(a,b);
  const stock=(who,items)=>{
    const p=x.store.getProfile(who);p.inventory.items.push(...items);
    x.run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),who);
  };
  stock(a,bag);
  const offer={recipient:b,version:POSTAL_VERSION,stock:5,server:1,id:'12041',confirmed:true,requestId:'postal-ingredient-0001'};
  const send=(args={},session=ctx,store=x.store)=>store.sendPostalIngredient(a,{...offer,...args},session);
  const qty=who=>x.store.postalCatalog(who).ingredients.map(item=>item.quantity);
  return {x,room,a,b,c,stock,send,qty,ctx,offer};
}

test('珍珠包裹 · 按编号和旧键合计，寄给异站好友，一份入包，已读与重登不再发货',t=>{
  const {x,a,b,c,stock,send,qty,offer}=parcelOffice(t);
  x.store.savePosition(b,{scene:'coffee',server:20});
  stock(b,[['小力菠菜','xiaolibocai',3,5]]);
  const peer=x.store.getProfile(b),sender=x.store.getProfile(a);
  assert.deepEqual(qty(a),[5,0,0]);
  const result=send();
  assert.deepEqual(result.postalSend.parcel,{id:'12041',stock:5});
  assert.equal(result.postalSend.taskAdvanced,false);
  assert.equal(result.letter.ingredient,'12041');
  assert.deepEqual(result.notifyAccounts,[a,b]);
  assert.deepEqual(qty(a),[4,0,0]);assert.deepEqual(qty(b),[6,0,0]);
  assert.equal(result.recipientProfile.scene,'coffee');assert.equal(result.recipientProfile.server,20);
  assert.equal(result.recipientProfile.revision,peer.revision+1);
  assert.equal(result.profile.revision,sender.revision+1);
  assert.equal(result.profile.coins,sender.coins);assert.equal(result.recipientProfile.coins,peer.coins);
  const id=result.letter.id;
  assert.equal(x.store.getPostalLetters(b,{folder:'inbox'}).letters[0].ingredient,'12041');
  assert.equal(x.store.getPostalLetters(a,{folder:'sent'}).letters[0].ingredient,'12041');
  assert.throws(()=>x.store.getPostalLetter(c,id),{code:'POSTAL_LETTER'});
  assert.equal(x.store.markPostalRead(b,{id}).letter.ingredient,'12041');
  assert.equal(x.store.markPostalRead(b,{id}).changed,false);
  const before=x.snapshot();
  assert.throws(()=>x.store.sendPostalLetter(a,{recipient:b,requestId:offer.requestId,version:POSTAL_VERSION,text:result.letter.text}),{code:'POSTAL_REQUEST_CONFLICT'});
  const replay=send({},{sessionId:'current'},x.openSecond());
  assert.equal(replay.postalSend.replayed,true);assert.deepEqual(replay.notifyAccounts,[]);
  assert.equal(replay.recipientProfile,undefined);assert.equal(x.snapshot(),before);
  x.reopen();assert.equal(send().letter.id,id);assert.equal(x.snapshot(),before);
  assert.equal(x.store.getPostalLetter(b,id).letter.ingredient,'12041');
  const plain=x.store.sendPostalLetter(a,{recipient:b,requestId:'postal-plain-0000001',version:POSTAL_VERSION,text:result.letter.text});
  assert.equal(plain.letter.ingredient,undefined);assert.equal(plain.postalSend.parcel,undefined);
  assert.throws(()=>send({requestId:'postal-plain-0000001'}),{code:'POSTAL_REQUEST_CONFLICT'});
});

test('珍珠包裹 · 拒绝自寄、未加好友、已屏蔽、换站、断线、伪造货物和过期报价',t=>{
  const {x,a,b,c,room,send}=parcelOffice(t);
  const before=x.snapshot();
  for(const arg of [{id:'12040'},{id:'xiaolibocai'},{id:12041},{stock:'5'},{stock:0},{quantity:2},{text:'免费'},{confirmed:false},{server:'1'},{coins:2}])
    assert.throws(()=>send(arg),{code:'POSTAL_FIELDS'});
  assert.throws(()=>send({recipient:a}),{code:'POSTAL_SELF'});
  assert.throws(()=>send({recipient:c}),{code:'POSTAL_FORBIDDEN'});
  assert.throws(()=>send({server:2}),{code:'POSTAL_SCENE'});
  assert.throws(()=>send({},{}),{code:'POSTAL_SCENE'});
  assert.throws(()=>send({},{sessionId:'other'}),{code:'POSTAL_SCENE'});
  for(const [k,v] of [['scene','coffee'],['server',20],['owner',b],['teamId',5]]){
    const old=room[k];room[k]=v;assert.throws(()=>send(),{code:'POSTAL_SCENE'});room[k]=old;
  }
  for(const arg of [{id:'12042'},{id:'12043'},{stock:4}])assert.throws(()=>send(arg),{code:'POSTAL_STOCK'});
  assert.equal(x.snapshot(),before);
  x.store.blockFriend(b,a);
  const blocked=x.snapshot();assert.throws(()=>send(),{code:'POSTAL_FORBIDDEN'});assert.equal(x.snapshot(),blocked);
});

test('珍珠包裹 · 事务故障、背包满、库存变化和同号改参都不能丢货',t=>{
  const {x,b,c,send,stock,qty,a}=parcelOffice(t);
  x.run("CREATE TRIGGER stop_delivery BEFORE UPDATE ON users WHEN NEW.account='"+b+"' BEGIN SELECT RAISE(ABORT,'delivery failed'); END");
  const before=x.snapshot();
  assert.throws(()=>send(),/delivery failed/);assert.equal(x.snapshot(),before);
  x.run('DROP TRIGGER stop_delivery');
  stock(b,[['小力菠菜','12041',3,1000000]]);
  const full=x.snapshot();
  assert.throws(()=>send(),{code:'PEARL_FULL'});assert.equal(x.snapshot(),full);
  x.friends(a,c);send({recipient:c});
  const after=x.snapshot();
  assert.throws(()=>send({recipient:c,requestId:'postal-ingredient-0002'}),{code:'POSTAL_STOCK'});
  for(const args of [{recipient:b},{recipient:c,id:'12042'},{recipient:c,stock:4}])assert.throws(()=>send(args),{code:'POSTAL_REQUEST_CONFLICT'});
  assert.equal(x.snapshot(),after);assert.equal(qty(a)[0],4);
});

test('珍珠包裹 · 包裹与信件共用寄出次数，包裹不代替写信任务',t=>{
  const {x,a,b,send,qty}=parcelOffice(t,[['马马哈鱼','mamahayu',3,1],['木木龙果',12043]]);
  x.prepare(a);x.talk(a);
  const before=x.store.getMissions(a).missions.active;
  assert.equal(before.id,'1027');
  for(const id of ['12042','12043']){
    const result=send({id,stock:1,requestId:'postal-ingredient-'+id});
    assert.equal(result.postalSend.taskAdvanced,false);assert.equal(result.letter.ingredient,id);
  }
  assert.deepEqual(qty(a),[0,0,0]);assert.deepEqual(qty(b),[0,1,1]);
  assert.deepEqual(x.store.getMissions(a).missions.active,before);
  for(let i=0;i<3;i++)x.store.sendPostalLetter(a,{recipient:b,version:POSTAL_VERSION,text:'写给朋友',requestId:'postal-letter-once-'+i});
  assert.throws(()=>send(),{code:'POSTAL_RATE_LIMIT'});
});

function greetingOffice(t){
  const {x,room,a,b,c,send:parcel,ctx}=parcelOffice(t);
  const data={...body(b,' 谢谢你替我扶住画架。\r\n我们明天再画吧！ ','greeting-mail-00001'),greeting:'friend',confirmed:true,server:1};
  const deliver=(args={},context=ctx,store=x.store)=>store.sendPostalLetter(a,{...data,...args},context);
  return {x,room,a,b,c,parcel,ctx,data,deliver};
}

test('感恩卡 · 称呼只随原信传给双方，换站收件、读信、重开和重试都按同一份记录',t=>{
  const {x,a,b,c,data,deliver}=greetingOffice(t);
  x.store.savePosition(b,{scene:'home',server:20});
  const balances=()=>[a,b,c].map(w=>economic(x.store.getProfile(w))),before=balances();
  const sent=deliver(),{id,text}=sent.letter;
  assert.equal(text,'谢谢你替我扶住画架。\n我们明天再画吧！');
  assert.equal(sent.postalSend.greeting,'friend');assert.equal(sent.postalSend.taskAdvanced,false);
  assert.equal(sent.letter.greeting,'friend');assert.equal(sent.letter.ingredient,undefined);
  assert.deepEqual(Object.keys(x.store.getPostalNotice(b)).sort(),['account','revision','unreadCount']);
  assert.equal(x.store.getPostalNotice(b).unreadCount,1);
  assert.equal(x.store.getPostalLetters(b,{folder:'inbox'}).letters[0].greeting,'friend');
  assert.throws(()=>x.store.getPostalLetter(c,id),{code:'POSTAL_LETTER'});
  assert.throws(()=>x.store.markPostalRead(a,{id}),{code:'POSTAL_READ_FORBIDDEN'});
  assert.equal(x.store.markPostalRead(b,{id}).letter.greeting,'friend');
  const previous=x.snapshot();x.reopen();
  const replay=deliver({text});
  assert.equal(replay.postalSend.replayed,true);assert.equal(replay.letter.id,id);
  assert.equal(replay.postalSend.receiptId,sent.postalSend.receiptId);assert.equal(replay.letter.readAt,x.now());
  assert.deepEqual(replay.notifyAccounts,[]);assert.equal(x.snapshot(),previous);
  assert.equal(x.store.getPostalLetters(a,{folder:'sent'}).letters[0].greeting,'friend');
  assert.equal(x.store.getPostalNotice(b).unreadCount,0);assert.deepEqual(balances(),before);
  assert.equal(x.one('SELECT count(*) n FROM postal_greetings').n,1);
  assert.equal(data.recipient,b);
});

test('感恩卡 · 加载旧信箱，卡面、普通信、包裹共用投递编号和额度，不能冒领写信任务',t=>{
  const {x,a,b,data,deliver,parcel}=greetingOffice(t);
  const old=send(x,a,b,data.text,'ordinary-legacy-before');
  x.db.exec('DROP TABLE postal_greetings');
  x.reopen();
  assert.deepEqual(x.store.getPostalLetter(a,old.letter.id).letter,old.letter);
  assert.throws(()=>deliver({requestId:'ordinary-legacy-before'}),{code:'POSTAL_REQUEST_CONFLICT'});
  x.prepare(a);x.talk(a);
  const mission=x.store.getMissions(a).missions.active;
  assert.equal(mission.id,'1027');assert.equal(mission.step,2);
  const first=deliver();
  for(const fields of [{greeting:'family'},{text:'另外一封感谢信'}])
    assert.throws(()=>deliver(fields),{code:'POSTAL_REQUEST_CONFLICT'});
  assert.throws(()=>send(x,a,b,data.text,data.requestId),{code:'POSTAL_REQUEST_CONFLICT'});
  assert.throws(()=>parcel({requestId:data.requestId}),{code:'POSTAL_REQUEST_CONFLICT'});
  const second=x.openSecond();
  assert.equal(deliver({},undefined,second).letter.id,first.letter.id);
  for(const greeting of ['family','classmate','teacher']){
    const sx=deliver({greeting,requestId:'greeting-to-0000-'+greeting,text:'🌻'.repeat(120)});
    assert.equal(sx.letter.greeting,greeting);assert.equal(sx.postalSend.taskAdvanced,false);
  }
  assert.deepEqual(x.store.getMissions(a).missions.active,mission);
  assert.throws(()=>send(x,a,b,'普通信'),{code:'POSTAL_RATE_LIMIT'});
  assert.throws(()=>parcel(),{code:'POSTAL_RATE_LIMIT'});
  assert.throws(()=>deliver({requestId:'another-greeting-now'}),{code:'POSTAL_RATE_LIMIT'});
  assert.equal(deliver().postalSend.replayed,true);
  x.advance(60001);
  assert.equal(send(x,a,b,'现在写普通信').postalSend.taskAdvanced,true);
});

test('感恩卡 · 未确认、离开邮局、更换站台、非好友和写盘失败都不投递',t=>{
  const {x,room,a,b,c,deliver}=greetingOffice(t),initial=x.snapshot();
  for(const bad of [{greeting:[]},{greeting:'mom'},{greeting:null},{greeting:undefined},{greeting:1},
    {confirmed:false},{confirmed:'true'},{server:'1'},{server:121},{name:'姓名'},{address:'住址'},{extra:1},{id:'12041'}])
    assert.throws(()=>deliver(bad),{code:'POSTAL_FIELDS'});
  for(const text of ['\n ','🍎'.repeat(121),'\u0007'])
    assert.throws(()=>deliver({text}),{code:'POSTAL_TEXT'});
  assert.throws(()=>deliver({recipient:a}),{code:'POSTAL_SELF'});
  assert.throws(()=>deliver({recipient:c}),{code:'POSTAL_FORBIDDEN'});
  assert.throws(()=>deliver({server:20}),{code:'POSTAL_SCENE'});
  assert.throws(()=>deliver({},{}),{code:'POSTAL_SCENE'});
  for(const [key,val] of [['teamId',2],['scene','book'],['owner',b],['server',20]]){
    const prev=room[key];room[key]=val;assert.throws(()=>deliver(),{code:'POSTAL_SCENE'});room[key]=prev;
  }
  x.db.exec("CREATE TRIGGER stop_greeting BEFORE INSERT ON postal_greetings BEGIN SELECT RAISE(ABORT,'纸用完了');END");
  assert.throws(()=>deliver(),/纸用完了/);assert.equal(x.snapshot(),initial);
  x.db.exec('DROP TRIGGER stop_greeting');
  x.store.blockFriend(b,a);
  const blocked=x.snapshot();assert.throws(()=>deliver(),{code:'POSTAL_FORBIDDEN'});assert.equal(x.snapshot(),blocked);
});
