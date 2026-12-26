import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {POSTAL_VERSION} from '../server/postal-catalog.mjs';
import {MISSIONS,CITIZEN_LEVEL_XP} from '../server/mission-catalog.mjs';

async function fixture(t,{rateLimits=false,failNotification=false,getLiveActor}={}){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const directory=mkdtempSync(join(root,'postal-api-')),filename=join(directory,'world.sqlite');let time=2000000000000,id=7334500;
  const store=createStore({filename,getLiveActor,now:()=>time,accountNumber:()=>String(++id)}),db=new DatabaseSync(filename),notifications=[],social=[],profiles=[];
  const api=createApi({store,rateLimits,now:()=>time,onPostal:async event=>{notifications.push(event);if(failNotification)throw Error('isolated notification failure');},onSocial:accounts=>social.push(accounts),onProfile:profile=>profiles.push(profile.account)});
  const server=createServer((req,res)=>api(req,res).then(handled=>{if(!handled){res.writeHead(404);res.end();}}));server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
  const user=(name='邮局测试盒')=>{const profile=store.createUser({name,passwordHash:'scrypt$isolated-not-login-fixture'});store.savePosition(profile.account,{scene:'mail',server:1,visitOwner:''});return {account:profile.account,cookie:'box_session='+store.createSession(profile.account).token};};
  const friends=(a,b)=>{const request=store.requestFriend(a.account,b.account).request;store.respondFriend(b.account,request.id,'accept');};
  async function request(path,actor,{body,method=body?'POST':'GET',headers={}}={}){const response=await fetch(origin+path,{method,headers:{...(actor?{Cookie:actor.cookie}:{}),...(!['GET','HEAD'].includes(method)?{Origin:origin}:{}),...(body?{'Content-Type':'application/json'}:{}),...headers},body:body?JSON.stringify(body):undefined});return {status:response.status,body:await response.json(),headers:response.headers};}
  function prepare(actor){const index=MISSIONS.findIndex(m=>m.id==='1027'),profile=store.getProfile(actor.account);profile.citizen={...profile.citizen,xp:CITIZEN_LEVEL_XP[14]};db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),actor.account);const data={version:1,activeId:null,step:0,dialogueIndex:0,points:{},claimed:MISSIONS.slice(0,index).map(m=>m.id),acceptedAt:null,readyAt:null,tutorial:{moved:false,changedScene:false,acknowledged:false}};db.prepare('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data').run(actor.account,JSON.stringify(data),time);store.missionAction(actor.account,{action:'accept',missionId:'1027'});}
  t.after(async()=>{server.closeAllConnections();await new Promise(done=>server.close(done));db.close();store.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {store,db,user,friends,request,prepare,notifications,social,profiles,advance:ms=>time+=ms};
}
const body=(recipient,text='真实文字信',requestId='postal-api-request-01')=>({recipient:recipient.account,text,requestId,version:POSTAL_VERSION});

test('real cookie API authenticates catalog, keeps send same-origin, validates method and refuses forged actors',async t=>{
  const x=await fixture(t),a=x.user('邮局甲'),b=x.user('邮局乙');assert.equal((await x.request('/api/postal/catalog')).status,401);assert.equal((await x.request('/api/postal/send',a,{body:body(b),headers:{Origin:'https://outside.invalid'}})).status,403);assert.equal((await x.request('/api/postal/send',a,{body:body(b)})).status,403);x.friends(a,b);
  assert.equal((await x.request('/api/postal/send',a,{body:{...body(b),sender:b.account}})).body.code,'POSTAL_FIELDS');assert.equal((await x.request('/api/postal/send',a,{method:'GET'})).status,405);const result=await x.request('/api/postal/send',a,{body:body(b)});assert.equal(result.status,200);assert.equal(result.body.owner.account,a.account);assert.equal(result.body.letter.sender.account,a.account);assert.equal(result.body.letter.recipient.account,b.account);assert.equal('notifyAccounts' in result.body,false);assert.equal(result.body.profile.account,a.account);assert.equal('recipientProfile' in result.body,false);assert.equal(result.headers.get('cache-control'),'no-store');assert.deepEqual(x.notifications[0].accounts,[a.account,b.account]);assert.equal(x.social.length,0);
});

test('encoded opaque IDs and cursors round-trip through authenticated HTTP without exposing a third account',async t=>{
  const x=await fixture(t),a=x.user('甲盒'),b=x.user('乙盒'),c=x.user('丙盒');x.friends(a,b);const sent=[];for(let i=0;i<3;i++)sent.push((await x.request('/api/postal/send',a,{body:body(b,'信件 '+i,'encoded-request-0'+i)})).body.letter);const encoded=encodeURIComponent(sent[2].id),detail=await x.request('/api/postal/letters/'+encoded,b);assert.equal(detail.status,200);assert.equal(detail.body.letter.text,'信件 2');assert.equal((await x.request('/api/postal/letters/'+sent[2].id,a)).status,200);assert.equal((await x.request('/api/postal/letters/'+encoded,c)).status,404);assert.equal((await x.request('/api/postal/letters/'+encoded)).status,401);
  const page=await x.request('/api/postal/letters?folder=inbox&limit=1',b);assert.equal(page.body.letters[0].id,sent[2].id);assert.equal(page.body.nextBefore,sent[2].id);const second=await x.request('/api/postal/letters?folder=inbox&limit=1&before='+encodeURIComponent(page.body.nextBefore),b);assert.equal(second.body.letters[0].id,sent[1].id);assert.equal((await x.request('/api/postal/letters?folder=inbox&before='+encoded,c)).status,404);assert.equal((await x.request('/api/postal/letters?folder=sent&before='+encoded,b)).status,404);assert.equal((await x.request('/api/postal/letters?folder=inbox&before=&limit=20',b)).status,200);
});

test('all postal endpoints reject unknown or duplicate query fields and malformed folder, size and body values',async t=>{
  const x=await fixture(t),a=x.user('甲盒'),b=x.user('乙盒');x.friends(a,b);const sent=(await x.request('/api/postal/send',a,{body:body(b)})).body.letter;
  for(const path of ['/api/postal/catalog?owner='+b.account,'/api/postal/letters?folder=inbox&owner='+b.account,'/api/postal/letters?folder=inbox&folder=sent','/api/postal/letters?folder=inbox&limit=1&limit=2','/api/postal/letters/'+encodeURIComponent(sent.id)+'?text=1'])assert.equal((await x.request(path,a)).body.code,'POSTAL_FIELDS');
  for(const value of ['0','21','-1','1.5','1e1','abc'])assert.equal((await x.request('/api/postal/letters?folder=inbox&limit='+value,a)).body.code,'POSTAL_LIMIT');assert.equal((await x.request('/api/postal/letters?folder=all',a)).body.code,'POSTAL_FOLDER');assert.equal((await x.request('/api/postal/letters',a)).body.code,'POSTAL_FOLDER');assert.equal((await x.request('/api/postal/send?version=x',a,{body:body(b)})).body.code,'POSTAL_FIELDS');assert.equal((await x.request('/api/postal/read?recipient=x',b,{body:{id:sent.id}})).body.code,'POSTAL_FIELDS');assert.equal((await x.request('/api/postal/read',b,{body:{id:sent.id,readAt:1}})).body.code,'POSTAL_FIELDS');assert.equal((await x.request('/api/postal/send',a,{body:{...body(b),version:'old'}})).body.code,'POSTAL_VERSION');
});

test('letters and read acknowledgement remain private across scenes and after friend removal, with read-only GET semantics',async t=>{
  const x=await fixture(t),a=x.user('甲盒'),b=x.user('乙盒'),c=x.user('丙盒');x.friends(a,b);const sent=(await x.request('/api/postal/send',a,{body:body(b,'<script>原样纯文字</script>😀')})).body.letter;x.store.removeFriend(a.account,b.account);x.store.savePosition(b.account,{scene:'book'});x.store.savePosition(a.account,{scene:'home'});const before=x.store.getProfile(b.account);
  assert.equal((await x.request('/api/postal/letters?folder=inbox',b)).body.unreadCount,1);assert.equal((await x.request('/api/postal/letters/'+encodeURIComponent(sent.id),b)).body.letter.readAt,null);assert.equal((await x.request('/api/postal/read',a,{body:{id:sent.id}})).body.code,'POSTAL_READ_FORBIDDEN');assert.equal((await x.request('/api/postal/read',c,{body:{id:sent.id}})).status,404);assert.equal((await x.request('/api/postal/letters?folder=inbox',c)).body.total,0);
  const read=await x.request('/api/postal/read',b,{body:{id:sent.id}});assert.equal(read.status,200);assert.equal(read.body.changed,true);assert.equal(read.body.unreadCount,0);assert.ok(Number.isSafeInteger(read.body.letter.readAt));assert.equal('notifyAccounts' in read.body,false);assert.equal('profile' in read.body,false);assert.deepEqual(x.store.getProfile(b.account),before);assert.equal((await x.request('/api/postal/read',b,{body:{id:sent.id}})).body.changed,false);assert.equal(x.notifications.length,2);assert.equal(x.notifications[1].type,'postal-read');assert.deepEqual(x.notifications[1].accounts,[a.account,b.account]);assert.equal(x.social.length,0);
});

test('HTTP quota replay is exempt, conflict is exact and first delivery remains successful after a lost notification',async t=>{
  const x=await fixture(t,{rateLimits:true,failNotification:true}),a=x.user('甲盒'),b=x.user('乙盒');x.friends(a,b);for(let i=0;i<5;i++){const sent=await x.request('/api/postal/send',a,{body:body(b,'消息 '+i,'quota-api-request-0'+i)});assert.equal(sent.status,200);}const denied=await x.request('/api/postal/send',a,{body:body(b,'第六封','quota-api-request-06')});assert.equal(denied.status,429);assert.equal(denied.body.code,'POSTAL_RATE_LIMIT');assert.equal(denied.headers.get('retry-after'),'60');const replay=await x.request('/api/postal/send',a,{body:body(b,'消息 0','quota-api-request-00')});assert.equal(replay.status,200);assert.equal(replay.body.postalSend.replayed,true);assert.equal(x.notifications.length,5);assert.equal((await x.request('/api/postal/send',a,{body:body(b,'另一篇','quota-api-request-00')})).body.code,'POSTAL_REQUEST_CONFLICT');assert.equal((await x.request('/api/postal/letters?folder=inbox',b)).body.total,5);
});

test('public mail empty-owner receipt matches the client scope; ordinary sending has no reward or profile change',async t=>{
  const x=await fixture(t),a=x.user('甲盒'),b=x.user('乙盒');x.friends(a,b);const adopted=x.store.getProfile(a.account),other=x.store.getProfile(b.account);assert.equal(adopted.visitOwner,'');const result=await x.request('/api/postal/send',a,{body:body(b)});assert.equal(result.status,200);assert.equal(result.body.postalSend.context.visitOwner,String(adopted.visitOwner||adopted.account));assert.deepEqual(result.body.profile,adopted);assert.equal(result.body.postalSend.taskAdvanced,false);assert.equal(result.body.missions.active,null);assert.deepEqual(x.store.getProfile(b.account),other);const replay=await x.request('/api/postal/send',a,{body:body(b)});assert.equal(replay.body.postalSend.replayed,true);assert.equal(replay.body.postalSend.receiptId,result.body.postalSend.receiptId);assert.equal(replay.body.postalSend.context.visitOwner,a.account);
});

test('authenticated real-source 1027 dialogues and actual send advance once, with no public event shortcut or automatic prize',async t=>{
  const x=await fixture(t),a=x.user('任务甲'),b=x.user('任务乙');x.friends(a,b);x.prepare(a);const noPoint=await x.request('/api/postal/catalog',a);assert.equal(noPoint.status,200);assert.equal(x.store.getMissions(a.account).missions.active.step,1);assert.equal((await x.request('/api/missions/action',a,{body:{action:'event',event:'postPack_1',receiptId:'fake'}})).status,400);
  const dialogue=await x.request('/api/missions/action',a,{body:{action:'dialogue',missionId:'1027',step:1,dialogueIndex:0}});assert.equal(dialogue.body.missions.active.step,2);const before=x.store.getProfile(a.account),other=x.store.getProfile(b.account);const sent=await x.request('/api/postal/send',a,{body:body(b)});assert.equal(sent.status,200);assert.equal(sent.body.postalSend.taskAdvanced,true);assert.equal(sent.body.missions.active.step,3);assert.equal(sent.body.missions.active.status,'active');assert.equal(sent.body.profile.coins,before.coins);assert.deepEqual(sent.body.profile.citizen,before.citizen);assert.deepEqual(sent.body.profile.inventory,before.inventory);assert.deepEqual(x.store.getProfile(b.account),other);const revision=sent.body.profile.revision;const replay=await x.request('/api/postal/send',a,{body:body(b)});assert.equal(replay.body.postalSend.taskAdvanced,false);assert.equal(replay.body.profile.revision,revision);assert.equal(x.db.prepare("SELECT count(*) n FROM mission_receipts WHERE account=? AND kind='mailSent'").get(a.account).n,1);
  assert.equal((await x.request('/api/missions/action',a,{body:{action:'claim',missionId:'1027'}})).body.code,'MISSION_INCOMPLETE');const end=await x.request('/api/missions/action',a,{body:{action:'dialogue',missionId:'1027',step:3,dialogueIndex:0}});assert.equal(end.body.missions.active.status,'ready');const claim=await x.request('/api/missions/action',a,{body:{action:'claim',missionId:'1027'}});assert.equal(claim.body.reward.coins,200);assert.equal(claim.body.reward.honor,2200);assert.equal(x.db.prepare('SELECT count(*) n FROM postal_letters').get().n,1);
});

test('friend revocation, scene change and logout immediately block new HTTP sends without leaking saved mailbox data',async t=>{
  const x=await fixture(t),a=x.user('甲盒'),b=x.user('乙盒');x.friends(a,b);x.store.savePosition(a.account,{scene:'station'});assert.equal((await x.request('/api/postal/send',a,{body:body(b)})).body.code,'POSTAL_SCENE');x.store.savePosition(a.account,{scene:'mail'});x.store.blockFriend(b.account,a.account);assert.equal((await x.request('/api/postal/catalog',a)).body.friends.length,0);assert.equal((await x.request('/api/postal/send',a,{body:body(b)})).body.code,'POSTAL_FORBIDDEN');assert.equal(x.db.prepare('SELECT count(*) n FROM postal_letters').get().n,0);assert.equal((await x.request('/api/logout',a,{body:{}})).status,200);assert.equal((await x.request('/api/postal/catalog',a)).status,401);assert.equal((await x.request('/api/postal/letters?folder=sent',a)).status,401);
});

test('邮局食材 · 只通知对应的两位盒子，发送回执不含收件者档案，重投不再扣发',async t=>{
  let online=false;
  const x=await fixture(t,{getLiveActor:(a,ctx)=>online&&ctx?.sessionId?{server:1,scene:'mail'}:null});
  const a=x.user('果子盒'),b=x.user('菠菜盒');x.friends(a,b);
  const profile=x.store.getProfile(a.account);profile.inventory.items.push(['木木龙果','12043',3,1]);
  x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),a.account);
  const data={recipient:b.account,requestId:'postal-ingredient-0001',stock:1,id:'12043',version:POSTAL_VERSION,server:1,confirmed:true};
  const path='/api/postal/ingredients/send',send=(who,body=data)=>x.request(path,who,{body});
  assert.equal((await send(null)).status,401);
  assert.equal((await send(a)).body.code,'POSTAL_SCENE');
  online=true;
  assert.equal((await send(a,{...data,sender:b.account})).body.code,'POSTAL_FIELDS');
  assert.equal((await x.request('/api/postal/send',a,{body:data})).body.code,'POSTAL_FIELDS');
  const sent=await send(a);assert.equal(sent.status,200);
  assert.equal(sent.body.letter.ingredient,'12043');assert.equal(sent.body.profile.account,a.account);
  assert.equal('recipientProfile' in sent.body,false);assert.equal('notifyAccounts' in sent.body,false);
  assert.deepEqual(x.profiles.sort(),[a.account,b.account].sort());
  assert.equal(x.notifications[0].type,'postal-letter');
  const retry=await send(a);assert.equal(retry.body.postalSend.replayed,true);assert.equal(x.notifications.length,1);
  const inbox=(await x.request('/api/postal/letters?folder=inbox',b)).body;
  assert.equal(inbox.letters[0].ingredient,'12043');assert.equal(inbox.letters[0].stock,undefined);
  assert.equal(inbox.unreadCount,1);assert.equal((await x.request('/api/postal/catalog',b)).body.ingredients[2].quantity,1);
});

test('感恩卡 · 经过普通信件的投递渠道，核对当前邮局、好友、回信和通知',async t=>{
  let online=false;
  const x=await fixture(t,{getLiveActor:(who,ctx)=>online&&ctx?.sessionId?{server:1,scene:'mail'}:null});
  const a=x.user('纸船'),b=x.user('折扇'),c=x.user('一枚叶子');x.friends(a,b);
  const data={recipient:b.account,requestId:'card-one-postal-0001',version:POSTAL_VERSION,server:1,
    greeting:'teacher',text:'谢谢你把窗边的位置留给我。',confirmed:true};
  const post=(who,patch={})=>x.request('/api/postal/send',who,{body:{...data,...patch}});
  assert.equal((await post(null)).status,401);
  assert.equal((await post(a)).body.code,'POSTAL_SCENE');
  online=true;
  assert.equal((await post(a,{address:'不使用地址'})).body.code,'POSTAL_FIELDS');
  assert.equal((await post(a,{recipient:c.account})).body.code,'POSTAL_FORBIDDEN');
  const r=await post(a);assert.equal(r.status,200);
  assert.equal(r.body.letter.greeting,'teacher');assert.equal(r.body.postalSend.greeting,'teacher');
  assert.equal(r.body.recipientProfile,undefined);assert.equal(r.body.notifyAccounts,undefined);
  assert.equal(x.notifications[0].type,'postal-letter');assert.deepEqual(x.notifications[0].accounts.sort(),[a.account,b.account].sort());
  assert.equal((await post(a)).body.postalSend.replayed,true);assert.equal(x.notifications.length,1);
  const letter='/api/postal/letters/'+encodeURIComponent(r.body.letter.id);
  assert.equal((await x.request(letter,c)).status,404);
  assert.equal((await x.request(letter,b)).body.letter.text,data.text);
  const read=await x.request('/api/postal/read',b,{body:{id:r.body.letter.id}});
  assert.equal(read.body.unreadCount,0);assert.equal(read.body.letter.greeting,data.greeting);
});
