import test from 'node:test';
import {fixtureChallenge} from './helpers/fixture-challenge.mjs';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {WebSocket} from 'ws';
import {createGameServer} from '../server/index.mjs';
import {POSTAL_VERSION} from '../server/postal-catalog.mjs';

// Production HTTP/WS factories and isolated SQLite. Only the model response and
// clock are controlled; no route interception or fabricated moderation result.
const pause=ms=>new Promise(done=>setTimeout(done,ms));
const allow=()=>({verdict:'allow',category:'none',confidence:1,evidence:[]});
const violation=text=>({verdict:'violation',category:'severe_abuse',confidence:1,evidence:[Array.from(text).slice(0,2).join('')]});
const isSample=job=>job.text.startsWith('违规');
async function until(check,label='condition',timeout=5000){const end=Date.now()+timeout;while(Date.now()<end){const value=await check();if(value)return value;await pause(10);}assert.fail('Timed out waiting for '+label);}
function controlled(predicate=isSample){
  const calls=[];
  const provider=(job,{signal,review})=>{
    if(!predicate(job))return allow();
    return new Promise((resolve,reject)=>{const call={job,review,done:false,aborted:false,resolve:value=>{call.done=true;resolve(value);}};calls.push(call);signal.addEventListener('abort',()=>{call.aborted=true;call.done=true;reject(Error('isolated provider cancelled'));},{once:true});});
  };
  async function finish(id,review,value){const call=await until(()=>calls.find(c=>c.job.id===id&&c.review===review&&!c.done),'provider review '+review);call.resolve(value??violation(call.job.text));return call;}
  return {calls,provider,finish};
}
async function fixture(t,{provider=job=>isSample(job)?violation(job.text):allow(),apiOptions={},moderation={}}={}){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const directory=mkdtempSync(join(root,'moderation-integration-')),dataFile=join(directory,'world.sqlite');
  let time=Date.UTC(2026,9,9,4),sequence=0,game,origin;const sockets=[],challenge=fixtureChallenge();
  const start=async nextProvider=>{game=await createGameServer({dataFile,now:()=>time,secureCookies:false,captchaVerifier:challenge,apiOptions:{trustProxy:false,rateLimits:false,...apiOptions},moderation:{provider:nextProvider,pollMs:10,timeoutMs:3000,retryBaseMs:1000,concurrency:2,...moderation}});await game.listen(0,'127.0.0.1');origin='http://127.0.0.1:'+game.server.address().port;};
  await start(provider);
  function inspect(fn){const db=new DatabaseSync(dataFile);try{return fn(db);}finally{db.close();}}
  const rows=sql=>inspect(db=>db.prepare(sql).all());
  const job=id=>inspect(db=>db.prepare('SELECT * FROM moderation_jobs WHERE id=?').get(id));
  async function api(path,actor,{body,method=body===undefined?'GET':'POST',headers={}}={}){
    const response=await fetch(origin+path,{method,headers:{...(actor?{Cookie:actor.cookie}:{}),...(actor?.ip?{'X-Forwarded-For':actor.ip}:{}),...(!['GET','HEAD'].includes(method)?{Origin:origin}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:response.status,body:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0],retryAfter:response.headers.get('retry-after')};
  }
  async function register(name,ip){const password='Moderation-isolated-only-12345',r=await api('/api/register',null,{body:{name,password,confirmPassword:password,captcha:challenge.issue(time)},headers:ip?{'X-Forwarded-For':ip}:{}});assert.equal(r.status,201,r.body.code);return {account:r.body.profile.account,cookie:r.cookie,ip};}
  async function friends(a,b){const r=await api('/api/friends/request',a,{body:{target:b.account}});assert.equal(r.status,200);assert.equal((await api('/api/friends/respond',b,{body:{requestId:r.body.request.id,decision:'accept'}})).status,200);}
  async function connect(actor,{joinScene='coffee2',server=1}={}){
    const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:actor.cookie,...(actor.ip?{'X-Forwarded-For':actor.ip}:{})}}),packets=[];sockets.push(ws);ws.on('error',()=>{});ws.on('message',raw=>packets.push(JSON.parse(raw.toString())));
    const channel={ws,packets,send:p=>ws.send(JSON.stringify(p)),wait:(type,predicate=()=>true,from=0)=>until(()=>packets.slice(from).find(p=>p.type===type&&predicate(p)),'WS '+type),async join(scene=joinScene,station=server){const from=packets.length;channel.send({type:'join',scene,server:station});return channel.wait('presence',p=>p.self.scene===scene&&p.self.server===station,from);}};
    await channel.wait('ready');const status=await channel.wait('moderation-status');assert.equal(status.account,actor.account);await channel.join();return channel;
  }
  async function deniedWs(actor){
    return new Promise((resolveResult,reject)=>{const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:actor.cookie,...(actor.ip?{'X-Forwarded-For':actor.ip}:{})}});sockets.push(ws);const timer=setTimeout(()=>{ws.terminate();reject(Error('WS rejection timeout'));},5000);ws.on('error',()=>{});ws.once('unexpected-response',(_req,res)=>{clearTimeout(timer);res.resume();ws.terminate();resolveResult(res.statusCode);});ws.once('open',()=>{clearTimeout(timer);ws.terminate();reject(Error('banned WS unexpectedly opened'));});});
  }
  async function close(){for(const ws of sockets)if(ws.readyState!==WebSocket.CLOSED)ws.terminate();game.server.closeAllConnections();await game.close();}
  t.after(async()=>{await close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));assert.ok(target.split(sep).at(-1).startsWith('moderation-integration-'));rmSync(target,{recursive:true,force:true});});
  return {get game(){return game;},api,register,friends,connect,deniedWs,inspect,rows,job,nonce:()=>`moderation-integration-${++sequence}`,advance:ms=>time+=ms,status:actor=>api('/api/moderation/status',actor),async restart(nextProvider=provider){await close();await start(nextProvider);}};
}

test('public chat is delivered while pending; two independent reviews commit one sender penalty and retract its exact room message',async t=>{
  const model=controlled(),x=await fixture(t,{provider:model.provider}),a=await x.register('审核甲'),b=await x.register('审核乙'),aa=await x.connect(a,{server:2}),bb=await x.connect(b,{server:2});
  const from=bb.packets.length;aa.send({type:'chat',text:' 违规公开文本 ',account:b.account,name:'伪造身份'});const chat=await bb.wait('chat',p=>p.text==='违规公开文本',from);assert.equal(chat.account,a.account);
  const first=await until(()=>model.calls.find(c=>c.job.channel==='chat'),'pending public review');assert.equal(first.job.account,a.account);assert.equal(first.job.eventId,chat.id);assert.equal(x.job(first.job.id).state,'leased');assert.equal((await x.status(a)).body.violations,0);
  await model.finish(first.job.id,1);await until(()=>model.calls.find(c=>c.job.id===first.job.id&&c.review===2),'independent second review');assert.equal((await x.status(a)).body.violations,0,'one model result never punishes');
  await model.finish(first.job.id,2);const punishment=await aa.wait('moderation',p=>p.violations===1);assert.equal(punishment.account,a.account);assert.equal(punishment.mutedUntil-punishment.serverTime,5*60000);
  const retract=await bb.wait('chat-retracted',p=>p.id===chat.id);assert.equal(retract.account,a.account);assert.equal(retract.scene,'coffee2');assert.equal(retract.server,2);assert.equal(retract.owner,'');
  assert.equal((await x.status(b)).body.violations,0);assert.equal(x.rows('SELECT * FROM moderation_violations').length,1);assert.equal(x.job(first.job.id).text,null,'completed jobs remove original text');
});

test('a late public-chat decision retracts the original room and server after the sender changes rooms, without leaking into the new room',async t=>{
  const model=controlled(),x=await fixture(t,{provider:model.provider}),a=await x.register('跨场景甲'),b=await x.register('原房旁观者'),c=await x.register('新房旁观者'),aa=await x.connect(a,{server:2}),bb=await x.connect(b,{server:2}),cc=await x.connect(c,{joinScene:'1',server:1});
  aa.send({type:'chat',text:'违规原房文本'});const chat=await bb.wait('chat',p=>p.account===a.account),pending=await until(()=>model.calls.find(c=>c.job.channel==='chat'),'original room pending review');
  await aa.join('1',1);const newOwn=aa.packets.length,newPeer=cc.packets.length;await model.finish(pending.job.id,1);await model.finish(pending.job.id,2);const retract=await bb.wait('chat-retracted',p=>p.id===chat.id);assert.equal(retract.server,2);assert.equal(retract.scene,'coffee2');await aa.wait('moderation',p=>p.violations===1);
  cc.send({type:'chat',text:'新房正常问候'});await aa.wait('chat',p=>p.account===c.account&&p.text==='新房正常问候',newOwn);await cc.wait('chat',p=>p.account===c.account&&p.text==='新房正常问候',newPeer);
  assert.equal(aa.packets.slice(newOwn).some(p=>p.type==='chat-retracted'&&p.id===chat.id),false);assert.equal(cc.packets.slice(newPeer).some(p=>p.type==='chat-retracted'&&p.id===chat.id),false);assert.equal(x.game.store.getModerationStatus(c.account).violations,0);
});

test('HTTP and WS share the same trusted proxy-chain boundary and never attribute text to a forged left prefix',async t=>{
  const model=controlled(),x=await fixture(t,{provider:model.provider,apiOptions:{trustProxy:true}}),a=await x.register('真实代理链','198.51.100.66, 203.0.113.12, 127.0.0.1'),aa=await x.connect(a);
  aa.send({type:'chat',text:'违规代理链公聊'});await aa.wait('chat',p=>p.account===a.account);assert.equal((await x.api('/api/profile',a,{method:'PATCH',body:{name:'违规代理昵称'}})).status,200);
  await until(()=>x.rows('SELECT * FROM moderation_jobs').length===3,'HTTP and WS durable jobs');
  const jobs=x.rows('SELECT * FROM moderation_jobs');assert.ok(jobs.length>=3);for(const job of jobs){assert.equal(job.ip,'203.0.113.12');assert.equal(job.ip_segment,'203.0.113.0/24');assert.equal(job.account,a.account);}
  assert.equal((await x.status(a)).body.violations,0);assert.equal(x.rows('SELECT * FROM moderation_ip_bans').length,0);
});

test('late moderation of a replaced nickname punishes the original account while preserving the new nickname, wallet and later settings',async t=>{
  const model=controlled(),x=await fixture(t,{provider:model.provider}),a=await x.register('改名盒子');
  assert.equal((await x.api('/api/profile',a,{method:'PATCH',body:{name:'违规昵称'}})).status,200);const pending=await until(()=>model.calls.find(c=>c.job.channel==='nickname'),'nickname review');
  assert.equal((await x.api('/api/profile',a,{method:'PATCH',body:{name:'新的好名字',sound:false}})).status,200);assert.equal((await x.api('/api/bank',a,{body:{action:'deposit',amount:17}})).status,200);
  x.game.store.savePosition(a.account,{scene:'mail',server:3,x:530,y:420,direction:2});const before=x.game.store.getProfile(a.account);
  await model.finish(pending.job.id,1);await model.finish(pending.job.id,2);await until(()=>x.game.store.getModerationStatus(a.account).violations===1,'old nickname penalty');
  const after=(await x.api('/api/session',a)).body.profile;assert.equal(after.name,'新的好名字');assert.equal(after.sound,false);assert.equal(after.coins,before.coins);assert.equal(after.bankCoins,17);assert.equal(after.scene,'mail');assert.equal(after.server,3);assert.equal(after.x,530);assert.deepEqual(after.inventory,before.inventory);
});

test('private chat and postal replay use one durable job each and asynchronous retraction updates real recipient history',async t=>{
  const model=controlled(),x=await fixture(t,{provider:model.provider}),a=await x.register('消息甲'),b=await x.register('消息乙');await x.friends(a,b);x.game.store.savePosition(a.account,{scene:'mail',server:1});
  const privateBody={recipient:b.account,text:'违规私聊文本',requestId:x.nonce()},p=await x.api('/api/private-chats/send',a,{body:privateBody});assert.equal(p.status,200,p.body.code);assert.equal((await x.api('/api/private-chats/send',a,{body:privateBody})).body.replayed,true);
  const postalBody={recipient:b.account,text:'违规邮局文本',requestId:x.nonce(),version:POSTAL_VERSION},letter=await x.api('/api/postal/send',a,{body:postalBody});assert.equal(letter.status,200,letter.body.code);assert.equal((await x.api('/api/postal/send',a,{body:postalBody})).body.postalSend.replayed,true);
  const jobs=await until(()=>{const found=x.rows("SELECT * FROM moderation_jobs WHERE channel IN('privateChat','postal')");return found.length===2&&found;},'message jobs');assert.equal(new Set(jobs.map(j=>j.channel)).size,2);
  for(const j of jobs){await model.finish(j.id,1);await model.finish(j.id,2);await until(()=>x.job(j.id).state==='violation','durable message retraction');}
  const thread=await x.api('/api/private-chats/thread?peer='+a.account,b);assert.equal(thread.body.messages.length,1);assert.equal(thread.body.messages[0].id,p.body.message.id);assert.equal(thread.body.messages[0].text,'[内容已撤回]');
  const saved=await x.api('/api/postal/letters/'+encodeURIComponent(letter.body.letter.id),b);assert.equal(saved.body.letter.text,'[内容已撤回]');assert.equal(x.rows('SELECT * FROM moderation_violations').length,2);assert.equal(x.game.store.getModerationStatus(b.account).violations,0);
});

async function preparePublishing(x,a,b,c){
  await x.friends(a,b);await x.friends(a,c);await x.friends(b,c);for(const actor of [a,b,c])x.game.store.savePosition(actor.account,{scene:'ranch',server:1});
  const oath=(actor,body)=>x.api('/api/oaths/action',actor,{body:{requestId:x.nonce(),...body}});const lobby=await oath(a,{action:'create'});assert.equal(lobby.status,200);const lobbyId=lobby.body.oath.lobby.id;
  for(const actor of [b,c]){const invited=await oath(a,{action:'invite',lobbyId,recipient:actor.account});assert.equal(invited.status,200);const inbox=await x.api('/api/oaths',actor);assert.equal((await oath(actor,{action:'join',invitationId:inbox.body.oath.invitations[0].id})).status,200);}
  for(const actor of [a,b,c])assert.equal((await oath(actor,{action:'ready',lobbyId})).status,200);const formed=await oath(a,{action:'form',lobbyId});assert.equal(formed.status,200);
  const team=await x.api('/api/teams/action',a,{body:{action:'create',name:'审核测试堂',announcement:'友好公告'}});assert.equal(team.status,200);
  const catalog=await x.api('/api/life/catalog',a),item=catalog.body.furniture.find(item=>item.price===Math.min(...catalog.body.furniture.map(row=>row.price)));assert.equal((await x.api('/api/home/action',a,{body:{action:'buy',itemId:item.id,quantity:2}})).status,200);
  x.game.store.savePosition(a.account,{scene:'shichang01',server:1});const flea=await x.api('/api/flea?zone=1',a),rent=await x.api('/api/flea/action',a,{body:{action:'rent',zone:1,slot:1,requestId:x.nonce(),expectedVersion:flea.body.flea.version}});assert.equal(rent.status,200,rent.body.code);
  x.game.store.savePosition(a.account,{scene:'home',server:1,visitOwner:a.account});const theater=await x.api('/api/theater/action',a,{body:{action:'roomJoin',storyId:'red-riding-hood',roleId:'10223'}});assert.equal(theater.status,200);
  return {groupId:formed.body.oath.group.id,itemId:item.id,stallId:rent.body.stall.stallId,fleaVersion:rent.body.flea.version,roomId:theater.body.theater.room.id};
}

test('every real publishing channel durably audits the normalized committed value, while legitimate gameplay text remains allowed',async t=>{
  const reviewed=[],x=await fixture(t,{provider:job=>{reviewed.push(job);return allow();}}),a=await x.register('正常展示甲'),b=await x.register('正常展示乙'),c=await x.register('正常展示丙'),p=await preparePublishing(x,a,b,c);
  assert.equal((await x.api('/api/profile',a,{method:'PATCH',body:{name:'正常展示新昵称'}})).status,200);
  const privateMessage=await x.api('/api/private-chats/send',a,{body:{recipient:b.account,text:'  私聊\u0001问候  ',requestId:x.nonce()}});assert.equal(privateMessage.status,200);assert.equal(privateMessage.body.message.text,'私聊问候');
  x.game.store.savePosition(a.account,{scene:'mail',server:1});const letter=await x.api('/api/postal/send',a,{body:{recipient:b.account,text:'  正常第一行\r\n第二行  ',requestId:x.nonce(),version:POSTAL_VERSION}});assert.equal(letter.status,200);assert.equal(letter.body.letter.text,'正常第一行\n第二行');
  const gift=await x.api('/api/home/gift',a,{body:{recipient:b.account,itemId:p.itemId,quantity:1,message:'  友善礼物寄语  '}});assert.equal(gift.status,200);assert.equal(gift.body.gift.message,'友善礼物寄语');
  const announcement=await x.api('/api/teams/action',a,{body:{action:'announcement',text:'  正常堂公告  '}});assert.equal(announcement.status,200);assert.equal(announcement.body.team.announcement,'正常堂公告');
  x.game.store.savePosition(a.account,{scene:'ranch',server:1,visitOwner:''});const oath=await x.api('/api/oaths/action',a,{body:{action:'rename',groupId:p.groupId,name:'  友好结义  ',requestId:x.nonce()}});assert.equal(oath.status,200,oath.body.code);assert.equal(oath.body.oath.group.name,'友好结义');
  const dream=await x.api('/api/dream/action',a,{body:{action:'plant',text:'  我的梦想是画画  ',confirmed:true}});assert.equal(dream.status,200);assert.equal(dream.body.dream.text,'我的梦想是画画');
  x.game.store.savePosition(a.account,{scene:'shichang01',server:1});const sign=await x.api('/api/flea/action',a,{body:{action:'setSign',zone:1,stallId:p.stallId,sign:'  正常摊位招牌  ',requestId:x.nonce(),expectedVersion:p.fleaVersion}});assert.equal(sign.status,200);assert.equal(sign.body.stall.sign,'正常摊位招牌');
  x.game.store.savePosition(a.account,{scene:'home',server:1,visitOwner:a.account});assert.equal((await x.api('/api/theater/action',a,{body:{action:'roomStart',roomId:p.roomId}})).status,200);const speech=await x.api('/api/theater/action',a,{body:{action:'roomSpeak',roomId:p.roomId,text:'  正常演出台词  '}});assert.equal(speech.status,200,speech.body.code);
  const aa=await x.connect(a),bb=await x.connect(b);aa.send({type:'chat',text:'  正常公开问候  '});const chat=await bb.wait('chat',packet=>packet.account===a.account);assert.equal(chat.text,'正常公开问候');
  await until(()=>{const queue=x.game.store.getModerationQueueStatus();return queue.pending===0&&queue.leased===0;},'all accepted channel reviews');
  const channels=x.rows('SELECT DISTINCT channel FROM moderation_jobs').map(row=>row.channel).sort();assert.deepEqual(channels,['nickname','chat','privateChat','postal','homeGift','teamName','teamAnnouncement','oathName','dreamText','fleaSign','theaterSpeech'].sort());
  for(const [channel,text] of [['nickname','正常展示新昵称'],['privateChat','私聊问候'],['postal','正常第一行\n第二行'],['homeGift','友善礼物寄语'],['teamAnnouncement','正常堂公告'],['oathName','友好结义'],['dreamText','我的梦想是画画'],['fleaSign','正常摊位招牌'],['theaterSpeech','正常演出台词'],['chat','正常公开问候']])assert.ok(reviewed.some(job=>job.account===a.account&&job.channel===channel&&job.text===text),channel+' reviews saved value');
  assert.equal((await x.status(a)).body.violations,0);assert.equal(x.rows('SELECT * FROM moderation_violations').length,0);assert.equal((await x.api('/api/home/inbox',b)).body.gifts[0].message,'友善礼物寄语');
});

test('a real mute blocks every publishing API and WS chat before side effects while reads, movement and nontext gameplay remain usable',async t=>{
  const x=await fixture(t),a=await x.register('禁言甲'),b=await x.register('禁言乙'),c=await x.register('禁言丙'),p=await preparePublishing(x,a,b,c),aa=await x.connect(a),bb=await x.connect(b);
  aa.send({type:'chat',text:'违规禁言样本'});await aa.wait('moderation',packet=>packet.violations===1);
  const bodies=[
    ['/api/profile',{name:'想绕过禁言'},'PATCH'],
    ['/api/private-chats/send',{recipient:b.account,text:'想绕过禁言',requestId:x.nonce()}],
    ['/api/postal/send',{recipient:b.account,text:'想绕过禁言',version:POSTAL_VERSION,requestId:x.nonce()}],
    ['/api/home/gift',{recipient:b.account,itemId:p.itemId,quantity:1,message:'想绕过禁言'}],
    ['/api/teams/action',{action:'create',name:'新堂名称',announcement:'新公告'}],
    ['/api/teams/action',{action:'announcement',text:'想绕过禁言'}],
    ['/api/oaths/action',{action:'rename',groupId:p.groupId,name:'绕过禁言',requestId:x.nonce()}],
    ['/api/dream/action',{action:'plant',text:'想绕过禁言',confirmed:true}],
    ['/api/flea/action',{action:'setSign',zone:1,stallId:p.stallId,sign:'想绕过禁言',expectedVersion:p.fleaVersion,requestId:x.nonce()}],
    ['/api/theater/action',{action:'roomSpeak',roomId:p.roomId,text:'想绕过禁言'}],
  ];
  const profile=x.game.store.getProfile(a.account),other=x.game.store.getProfile(b.account),tables=['private_chat_messages','postal_letters','home_gifts','teams','oath_groups','dream_gardens','flea_stalls','theater_room_members','moderation_jobs'],before=Object.fromEntries(tables.map(table=>[table,x.rows('SELECT * FROM '+table)]));
  for(const [path,body,method='POST'] of bodies){const r=await x.api(path,a,{body,method});assert.equal(r.status,403,path);assert.equal(r.body.code,'MODERATION_MUTED',path);assert.ok(Number(r.retryAfter)>0,path);}
  const from=bb.packets.length,own=aa.packets.length;aa.send({type:'chat',text:'再试一次'});await aa.wait('error',packet=>packet.code==='MODERATION_MUTED',own);assert.equal(bb.packets.slice(from).some(packet=>packet.type==='chat'&&packet.text==='再试一次'),false);
  assert.deepEqual(x.game.store.getProfile(a.account),profile);assert.deepEqual(x.game.store.getProfile(b.account),other);
  for(const table of tables){if(table==='moderation_jobs')assert.equal(x.rows('SELECT * FROM '+table).length,before[table].length);else assert.deepEqual(x.rows('SELECT * FROM '+table),before[table],table);}
  assert.equal((await x.api('/api/session',a)).status,200);assert.equal((await x.api('/api/profile',a,{method:'PATCH',body:{sound:false}})).status,200);assert.equal((await x.api('/api/bank',a,{body:{action:'deposit',amount:1}})).status,200);
  aa.send({type:'move',x:522,y:405,direction:1,moving:true});assert.equal((await bb.wait('move',packet=>packet.account===a.account&&packet.x===522,from)).x,522);
  x.advance(5*60000+1);assert.equal((await x.api('/api/profile',a,{method:'PATCH',body:{name:'恢复正常昵称'}})).status,200);
});

for(const [label,mode,expected] of [
  ['timeout','timeout','PROVIDER_TIMEOUT'],['malformed JSON','badJson','PROVIDER_BAD_JSON'],['low confidence','low','LOW_CONFIDENCE'],['independent disagreement','disagree','REVIEW_DISAGREEMENT'],
])test('provider '+label+' keeps the accepted public message pending without punishment or text loss',async t=>{
  let aborted=false;const provider=(job,{signal,review})=>{if(!isSample(job))return allow();if(mode==='timeout')return new Promise((_,reject)=>signal.addEventListener('abort',()=>{aborted=true;reject(Error('isolated timeout'));},{once:true}));if(mode==='badJson')return '{not-json';if(mode==='low')return {...violation(job.text),confidence:0.7};return review===1?violation(job.text):allow();};
  const x=await fixture(t,{provider,moderation:{timeoutMs:40}}),a=await x.register('失败仍安全'),b=await x.register('失败旁观者'),aa=await x.connect(a),bb=await x.connect(b);aa.send({type:'chat',text:'违规等待审核'});const chat=await bb.wait('chat',p=>p.account===a.account);
  const pending=await until(()=>x.rows("SELECT * FROM moderation_jobs WHERE channel='chat'").find(row=>row.state==='pending'&&row.last_error===expected),'retry after '+label);assert.equal(pending.event_id,chat.id);assert.equal(pending.text,'违规等待审核');assert.equal(pending.attempts,1);assert.equal((await x.status(a)).body.violations,0);assert.equal(x.rows('SELECT * FROM moderation_violations').length,0);assert.equal(bb.packets.some(p=>p.type==='chat-retracted'),false);if(mode==='timeout')assert.equal(aborted,true);
});

test('closing a server releases a pending lease; reopening the same database resumes review and does not repeat an already committed strike',async t=>{
  const model=controlled(),x=await fixture(t,{provider:model.provider}),a=await x.register('重启审核甲'),b=await x.register('重启审核乙'),aa=await x.connect(a),bb=await x.connect(b);aa.send({type:'chat',text:'违规重启样本'});const chat=await bb.wait('chat',p=>p.account===a.account),pending=await until(()=>model.calls.find(c=>c.job.channel==='chat'),'leased before shutdown');
  assert.equal(x.job(pending.job.id).event_id,chat.id);const resumed=[];await x.restart((job,{review})=>{resumed.push({id:job.id,review});return isSample(job)?violation(job.text):allow();});await until(()=>x.job(pending.job.id).state==='violation','recovered durable lease');assert.equal(pending.aborted,true);assert.equal((await x.status(a)).body.violations,1);assert.deepEqual(resumed.filter(c=>c.id===pending.job.id).map(c=>c.review),[1,2]);
  const again=await x.connect(a),notice=again.packets.find(p=>p.type==='moderation-status');assert.equal(notice.violations,1);assert.ok(notice.mutedUntil>notice.serverTime);await x.restart(()=>assert.fail('completed moderation jobs must not be reviewed after restart'));assert.equal((await x.status(a)).body.violations,1);assert.equal(x.rows('SELECT * FROM moderation_violations').length,1);
});

for(const [family,aIp,bIp,outsideIp] of [
  ['IPv4','203.0.113.24','203.0.113.255','203.0.114.24'],
  ['IPv6','2001:db8:1234:5678::24','2001:db8:1234:5678:ffff:ffff:ffff:ffff','2001:db8:1234:5679::24'],
])test(family+' repeated real violations ban only the trusted source prefix across HTTP, WS and restart',async t=>{
  const x=await fixture(t,{apiOptions:{trustProxy:true}}),a=await x.register('网段甲',aIp),b=await x.register('网段乙',bIp),c=await x.register('相邻网段',outsideIp),aa=await x.connect(a),bb=await x.connect(b),cc=await x.connect(c);
  for(let strike=1;strike<=3;strike++){aa.send({type:'chat',text:'违规网段样本'+strike});await until(()=>x.game.store.getModerationStatus(a.account,aIp).violations===strike,'strike '+strike);if(strike<3)x.advance((strike===1?5*60000:60*60000)+1);}
  assert.equal(x.game.store.getModerationStatus(b.account,bIp).violations,0);assert.equal((await x.api('/api/session',b)).status,403);assert.equal((await x.api('/api/session',b)).body.code,'MODERATION_IP_BANNED');assert.equal(await x.deniedWs(b),403);assert.equal((await x.api('/api/session',c)).status,200);assert.equal(cc.ws.readyState,WebSocket.OPEN);
  await until(()=>bb.ws.readyState===WebSocket.CLOSED,'same-prefix connected player removed');const jobs=x.rows("SELECT * FROM moderation_jobs WHERE channel='chat'");assert.equal(jobs.length,3);assert.equal(jobs[0].ip_segment,jobs[2].ip_segment);assert.equal(x.rows('SELECT * FROM moderation_ip_bans').length,1);
  await x.restart();assert.equal((await x.api('/api/session',b)).status,403);assert.equal(await x.deniedWs(b),403);assert.equal((await x.api('/api/session',c)).status,200);x.advance(24*60*60000+1);assert.equal((await x.api('/api/session',b)).status,200);await x.connect(b);
});

for(const [label,apiOptions] of [['disabled',{trustProxy:false}],['untrusted socket',{trustProxy:true,trustedProxyCidrs:['10.99.0.1/32']}]])test('forged XFF under '+label+' cannot redirect moderation attribution or evade a real socket-prefix ban',async t=>{
  const x=await fixture(t,{apiOptions}),a=await x.register('转发伪造甲','198.51.100.10'),b=await x.register('转发伪造乙','198.51.101.11'),aa=await x.connect(a);await x.connect(b);
  for(let strike=1;strike<=3;strike++){aa.send({type:'chat',text:'违规代理样本'+strike});await until(()=>x.game.store.getModerationStatus(a.account).violations===strike,'untrusted strike '+strike);if(strike<3)x.advance((strike===1?5*60000:60*60000)+1);}
  for(const job of x.rows("SELECT * FROM moderation_jobs WHERE channel='chat'")){assert.equal(job.ip,'127.0.0.1');assert.equal(job.ip_segment,'127.0.0.0/24');assert.equal(job.account,a.account);}
  assert.equal(x.game.store.getModerationStatus(b.account).violations,0);assert.equal((await x.api('/api/session',a,{headers:{'X-Forwarded-For':'203.0.114.1'}})).status,403);assert.equal((await x.api('/api/session',b)).status,403);assert.equal(await x.deniedWs({...b,ip:'203.0.114.2'}),403);assert.equal(x.game.store.assertIpAllowed('198.51.100.10').allowed,true,'forged foreign prefix is never banned');
});
