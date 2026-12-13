import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';

const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const SERVER_TIME=1760000000000,VERSION='local-postal-letter-v1',NOW=SERVER_TIME;
const letterId=n=>'postal-letter:00000000-0000-4000-8000-'+String(n).padStart(12,'0');

// Reuse the existing controlled DOM/clock fixtures. All assertions run the
// production controllers; no fixture duplicates their moderation decisions.
function fixture(testFile,start,end,bindings={}){
  const text=read('tests/'+testFile),from=text.indexOf(start),to=text.indexOf(end,from);
  assert.ok(from>=0&&to>from,'fixture boundaries exist: '+testFile);
  const context={console,vm,fs,assert,randomUUID,settle,AbortController,AbortSignal,flush:settle,...bindings};
  vm.runInNewContext(text.slice(from,to)+'\nthis.createFixture='+start.match(/function (\w+)/)[1]+';',context);
  return context.createFixture;
}
const onlineFixture=fixture('native-sit-online-client.test.mjs','function environment(','\nconst pose=',{source:read('public/legacy/local-online.js')});
function online(){
  const e=onlineFixture(),events=[],received=[];
  e.context.BoxAPI={getProfile:()=>e.context.BoxGame.profile,adopt(){throw Error('moderation must not adopt profile');}};
  e.context.dispatchEvent=event=>{events.push(event);e.handlers.get(event.type)?.(event);};
  const ownMessage=e.mine.querySelector('.msg'),ownText={textContent:''};ownMessage.querySelector=()=>ownText;
  e.context.BoxGame.receiveChat=packet=>{received.push(packet);if(packet.account==='1001'){ownText.textContent=packet.text;ownMessage.style.display='block';}};
  return {...e,events,received,ownMessage,notice:()=>e.children.find(el=>el.id==='onlineStatus'&&!el.removed),peerMessage:account=>e.peer(account)?.querySelector('.msg')};
}
const penalty=(patch={})=>({type:'moderation',account:'1001',channel:'chat',eventId:'moderation-'+randomUUID(),action:'muted',violations:1,mutedUntil:SERVER_TIME+300000,ipBanUntil:0,serverTime:SERVER_TIME,message:'第1次违规，禁言5分钟。',...patch});
const status=(patch={})=>({violations:0,mutedUntil:0,ipBanUntil:0,serverTime:SERVER_TIME,...patch});

test('asynchronous review arrives while joining, persists through presence, and never adopts an unsolicited profile',()=>{
  const e=online();e.api.start({profile:e.context.BoxGame.profile});const socket=e.sockets.at(-1);
  socket.receive(penalty({channel:'nickname',nicknameChanged:true,message:'昵称已由服务器调整，禁言5分钟。',profile:{account:'1001',coins:999999}}));
  assert.equal(e.api.ready,false);assert.equal(e.api.moderation.violations,1);assert.match(e.notice().textContent,/昵称已由服务器调整/);
  socket.readyState=1;socket.receive({type:'ready',account:'1001'});e.presence(socket);
  assert.equal(e.api.ready,true);assert.match(e.notice().textContent,/禁言5分钟/);assert.equal(e.events.filter(event=>event.type==='box:moderation').length,1);
  e.api.close();
});

test('public chat paints only after server echo and a moderation rejection never creates a new bubble',()=>{
  const e=online(),socket=e.connected();assert.equal(e.api.sendChat('先发后审'),true);assert.equal(e.received.length,0);
  socket.receive({type:'error',code:'MODERATION_MUTED',message:'你正在禁言中。'});assert.equal(e.received.length,0);assert.notEqual(e.ownMessage.style.display,'block');assert.match(e.notice().textContent,/禁言/);
  socket.receive({type:'chat',id:'allowed-message',account:'1001',text:'真实服务器回传',...e.room});assert.equal(e.received.length,1);assert.equal(e.ownMessage.style.display,'block');
  e.api.close();
});

test('first mute, second mute and network ban use actual server deadlines and ignore duplicate or late penalties',()=>{
  const e=online(),socket=e.connected(),first=penalty();socket.receive(first);socket.receive(first);
  assert.equal(e.events.filter(event=>event.type==='box:moderation').length,1);
  socket.receive(penalty({violations:2,serverTime:SERVER_TIME+1000,mutedUntil:SERVER_TIME+3601000,message:'第2次违规，禁言1小时。'}));
  assert.equal(e.api.moderation.violations,2);assert.match(e.notice().textContent,/1小时/);
  socket.receive(penalty({action:'ip-banned',violations:3,serverTime:SERVER_TIME+2000,mutedUntil:SERVER_TIME+3601000,ipBanUntil:SERVER_TIME+86402000,message:'第3次违规，网络封禁24小时。'}));
  const before=e.notice().textContent;assert.equal(e.api.moderation.violations,3);assert.match(before,/24小时/);
  socket.receive(penalty({eventId:'late-first-event'}));assert.equal(e.api.moderation.violations,3);assert.equal(e.notice().textContent,before);
  e.api.close();assert.equal(e.timers.size,0);
});

test('a shared-network ban can notify an innocent account without assigning it three violations',()=>{
  const e=online(),socket=e.connected();socket.receive(penalty({action:'ip-banned',violations:0,mutedUntil:0,ipBanUntil:SERVER_TIME+86400000,message:'当前网络段已被封禁24小时。'}));
  assert.equal(e.api.moderation.violations,0);assert.match(e.notice().textContent,/网络段/);assert.doesNotMatch(e.notice().textContent,/第3次|第三次|你违规/);e.api.close();
  const f=online(),other=f.connected();other.receive(penalty({violations:2}));other.receive(penalty({action:'ip-banned',violations:0,serverTime:SERVER_TIME+1,mutedUntil:0,ipBanUntil:SERVER_TIME+86400000,message:'当前网络段已被封禁24小时。'}));
  assert.equal(f.api.moderation.violations,2,'a network-only notice does not overwrite the existing own-account counter');assert.equal(f.api.moderation.ipBanUntil,SERVER_TIME+86400000);f.api.close();
});

test('WS 4003 preserves the last network notice and prevents reconnect timers, visibility retries and stale socket packets',async()=>{
  const e=online(),requests=[];e.context.fetch=async url=>{requests.push(url);return {ok:true,status:200,json:async()=>Array(8).fill('<path/>')};};const socket=e.connected(),oldReceive=socket.onmessage;
  socket.receive(penalty({action:'ip-banned',violations:0,mutedUntil:0,ipBanUntil:SERVER_TIME+86400000,message:'当前网络段封禁24小时，请稍后重新登录。'}));const notice=e.notice().textContent;socket.readyState=3;await socket.onclose({code:4003});
  assert.equal(e.api.ready,false);assert.equal(e.notice().textContent,notice);assert.equal(e.intervals.size,0);assert.equal(e.timers.size,1,'only the existing penalty-expiry timer remains');assert.equal(requests.includes('/api/session'),false);
  e.handlers.get('document:visibilitychange')();assert.equal(e.sockets.length,1);assert.equal(e.api.sendChat('不应重连'),false);assert.equal(e.notice().textContent,notice);
  oldReceive({data:JSON.stringify(penalty({violations:1,serverTime:SERVER_TIME+1,message:'过期socket通知'}))});assert.equal(e.notice().textContent,notice);
  e.api.close();assert.equal(e.timers.size,0);e.api.start({profile:e.context.BoxGame.profile});assert.equal(e.sockets.length,2,'a fresh login lifecycle may connect again');e.api.close();
});

test('WS 4003 without a preceding penalty still displays a Chinese network-ban notice and does not retry',async()=>{
  const e=online(),socket=e.connected();socket.readyState=3;await socket.onclose({code:4003});assert.match(e.notice().textContent,/网络连接已被封禁/);assert.equal(e.timers.size,0);e.handlers.get('document:visibilitychange')();assert.equal(e.sockets.length,1);e.api.close();
});

test('malformed, wrong-account and unsupported-channel controls never show a penalty',()=>{
  const e=online(),socket=e.connected();
  for(const patch of [{account:'1002'},{eventId:''},{eventId:null,id:null},{eventId:100},{channel:'unrecognized'},{action:'deleted'},{violations:0},{violations:1.2},{mutedUntil:SERVER_TIME},{mutedUntil:null},{ipBanUntil:-1},{serverTime:'1760000000000'},{serverTime:Infinity},{nicknameChanged:{name:'forged'}}])socket.receive(penalty(patch));
  assert.equal(e.api.moderation,null);assert.equal(e.events.filter(event=>event.type==='box:moderation').length,0);assert.equal(e.notice().textContent,'');e.api.close();
});

test('all approved text channels can notify; message text remains literal DOM content',()=>{
  for(const channel of ['chat','privateChat','postal','nickname','homeGift','teamName','teamAnnouncement','oathName','dreamText','fleaSign','theaterSpeech']){
    const e=online(),socket=e.connected();socket.receive(penalty({channel,message:'审核通知 <img src=x onerror=alert(1)>'}));
    assert.equal(e.api.moderation.violations,1,channel);assert.equal(e.notice().textContent,'审核通知 <img src=x onerror=alert(1)>');assert.equal(e.notice().innerHTML,'');e.api.close();
  }
});

test('status snapshots recover remaining duration with a skewed client clock, and expire the hint without deciding server permission',()=>{
  const e=online(),socket=e.connected(),localNow=e.now;
  socket.receive({type:'moderation-status',account:'1001',...status({violations:1,mutedUntil:SERVER_TIME+300000})});
  assert.match(e.notice().textContent,/剩余约5分钟/);assert.equal(e.api.sendChat('服务器仍作权限判断'),true);
  e.context.BoxScenes.current='coffee';e.handlers.get('box:scenechanged')();assert.equal(e.api.ready,false);
  e.presence(socket,{self:e.player('1001',{scene:'coffee'})});assert.match(e.notice().textContent,/5分钟/);
  e.setNow(localNow+300000);for(const fn of [...e.timers.values()])fn();assert.equal(e.notice().hidden,true);
  assert.equal(e.api.applyModerationStatus(status({serverTime:SERVER_TIME+400000,violations:1}),'1001'),true);assert.equal(e.api.moderation.mutedUntil,0);e.api.close();
});

test('late HTTP snapshots and obsolete socket handlers cannot put a penalty on another account',()=>{
  const e=online(),socket=e.connected(),oldReceive=socket.onmessage;socket.receive(penalty());
  assert.equal(e.api.applyModerationStatus(status({serverTime:SERVER_TIME-1}),'1001'),false);assert.equal(e.api.applyModerationStatus(status(),'1002'),false);
  e.context.BoxGame.profile={...e.context.BoxGame.profile,account:'1003'};e.handlers.get('box:profile')({detail:e.context.BoxGame.profile});
  assert.equal(e.api.moderation,null);assert.equal(e.api.ready,false);assert.equal(e.timers.size,0);
  e.api.start({profile:e.context.BoxGame.profile});oldReceive({data:JSON.stringify(penalty())});assert.equal(e.api.moderation,null);
  assert.equal(e.api.applyModerationStatus(status({violations:1,mutedUntil:SERVER_TIME+300000}),'1001'),false);e.api.close();
});

test('room and message IDs retract only the matching remote bubble and ignore a late deleted-message echo',()=>{
  const e=online(),socket=e.connected({players:[e.player('1002')]}),msg=e.peerMessage('1002'),span={textContent:''};msg.querySelector=()=>span;
  const chat={type:'chat',account:'1002',text:'第一条',id:'old-message',...e.room},retract={type:'chat-retracted',account:'1002',id:'old-message',...e.room};socket.receive(chat);
  socket.receive({...chat,id:'new-message',text:'后来的合规消息'});socket.receive(retract);assert.equal(msg.style.display,'block');assert.equal(span.textContent,'后来的合规消息');
  for(const patch of [{owner:'other-owner'},{scene:'home'},{server:2},{account:'another-account'}])socket.receive({...retract,id:'new-message',...patch});
  assert.equal(msg.style.display,'block');socket.receive({...retract,id:'new-message'});assert.equal(msg.style.display,'none');const events=e.events.filter(event=>event.type==='box:chat-retracted').length;
  socket.receive({...retract,id:'new-message'});assert.equal(e.events.filter(event=>event.type==='box:chat-retracted').length,events);
  const delivered=e.received.length;socket.receive(chat);socket.receive({...chat,id:'new-message'});assert.equal(e.received.length,delivered);e.api.close();
});

test('own bubble retracts by its current ID and an old-room deletion cannot hide a new message',()=>{
  const e=online(),socket=e.connected(),chat={type:'chat',account:'1001',text:'自己的话',id:'own-old',...e.room};socket.receive(chat);socket.receive({...chat,id:'own-new'});
  socket.receive({type:'chat-retracted',account:'1001',id:'own-old',...e.room});assert.equal(e.ownMessage.style.display,'block');
  socket.receive({type:'chat-retracted',account:'1001',id:'own-new',...e.room,owner:'someone'});assert.equal(e.ownMessage.style.display,'block');
  socket.receive({type:'chat-retracted',account:'1001',id:'own-new',...e.room});assert.equal(e.ownMessage.style.display,'none');e.api.close();
});

const gameFixture=fixture('game-profile.test.mjs','function setup(','\nfunction position(',{source:read('public/legacy/local-game.js'),travelSource:read('public/legacy/local-travel.js'),routesSource:read('public/legacy/local-travel-routes.js')});
const retractGame=(e,packet)=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('box:chat-retracted',{detail:{...packet,type:'chat-retracted'}}));
test('the real public history removes one exact ID and room while preserving later same-text rows and own bubble',()=>{
  const e=gameFixture(),game=e.ctx.BoxGame,base={account:'1001',name:'本人',text:'相同正文',server:3,scene:'coffee2',owner:''};
  game.receiveChat({...base,id:'first'});game.receiveChat({...base,id:'second'});assert.equal(e.node('#chatRecord ul').children[0].dataset.messageId,'first');
  retractGame(e,{...base,id:'second',owner:'1002'});assert.equal(e.node('#move .msg').style.display,'block');assert.equal(game.transcript.length,2);
  for(const patch of [{account:'1002'},{server:2},{scene:'home'},{owner:'1002'}])retractGame(e,{...base,id:'first',...patch});assert.equal(game.transcript.length,2);
  retractGame(e,{...base,id:'first'});assert.equal(game.transcript.length,1);assert.equal(e.node('#chatRecord ul').children[0].dataset.messageId,'second');assert.equal(e.node('#move .msg').style.display,'block');
  game.receiveChat({...base,id:'first'});assert.equal(game.transcript.length,1,'withdrawn IDs remain deduplicated');retractGame(e,{...base,id:'second'});assert.equal(game.transcript.length,0);assert.equal(e.node('#move .msg').style.display,'none');
});

test('history pruning keeps ID records aligned with the public transcript',()=>{
  const e=gameFixture(),game=e.ctx.BoxGame,base={account:'1002',name:'好友',server:3,scene:'coffee2',owner:''};
  for(let n=0;n<202;n++)game.receiveChat({...base,id:'history-'+n,text:'消息'+n});assert.equal(game.transcript.length,200);
  retractGame(e,{...base,id:'history-0'});assert.equal(game.transcript.length,200);retractGame(e,{...base,id:'history-2'});assert.equal(game.transcript.length,199);assert.equal(game.transcript[0],'消息3');assert.equal(e.node('#chatRecord ul').children[0].dataset.messageId,'history-3');
});

const privateFixture=fixture('private-chat-client.test.mjs','function environment(','\nconst message=',{source:read('public/legacy/local-private-chat.js')});
for(const code of ['MODERATION_MUTED','MODERATION_IP_BANNED'])test('private-chat '+code+' 403 retains its thread, draft and retry ID without painting a sent message',async()=>{
  const e=privateFixture();await e.init();await e.open();e.type('请保留草稿');e.enter();const first=e.requests.at(-1);
  first.reject(Object.assign(Error('违规禁言中，请稍后再发送。'),{status:403,code}));await settle();
  assert.equal(e.api.visible,true);assert.equal(e.get('.pc-input').value,'请保留草稿');assert.match(e.get('.pc-status').textContent,/违规禁言/);assert.equal(e.get('.pc-log').querySelectorAll('.pc-message').length,0);
  e.enter();assert.equal(e.requests.at(-1).options.body.requestId,first.options.body.requestId);assert.equal(e.api.peers.length,1);
});

const postalFixture=fixture('postal-client.test.mjs','function setup(','\ntest(',{source:read('public/legacy/local-postal.js'),VERSION,NOW,id:letterId});
test('postal moderation refusal shows the server error, preserves the draft and retries the same receipt ID',async()=>{
  const e=postalFixture();await e.compose();e.draft('保留真正的信件');e.button('寄出信件').click();const first=e.requests.at(-1);
  first.reject(Object.assign(Error('违规禁言中，暂时不能寄信。'),{status:403,code:'MODERATION_MUTED'}));await settle();
  assert.equal(e.api.visible,true);assert.equal(e.get('.postal-text').value,'保留真正的信件');assert.match(e.get('.postal-status').textContent,/暂时不能寄信/);assert.equal(e.refreshes,0);
  e.button('重试投递').click();assert.equal(e.requests.at(-1).options.body.requestId,first.options.body.requestId);assert.equal(e.requests.at(-1).options.adoptProfile,false);
});

test('private and postal withdrawal controls are recipient-only, deduplicated, and delivered between room snapshots',()=>{
  const e=online(),calls=[];e.context.BoxPrivateChat={onRealtime:packet=>calls.push(['private',packet])};e.context.BoxPost={onRealtime:packet=>calls.push(['postal',packet])};
  e.api.start({profile:e.context.BoxGame.profile});const socket=e.sockets.at(-1),packet={type:'moderation-retracted',account:'1001',channel:'privateChat',eventId:'withdrawal-1',context:{id:1,peer:'1002'}};
  socket.receive({...packet,account:'1002'});socket.receive({...packet,eventId:''});assert.equal(calls.length,0);
  socket.receive(packet);socket.receive(packet);assert.equal(calls.length,2);assert.equal(e.events.filter(event=>event.type==='box:moderation-retracted').length,1);
  e.api.close();socket.receive({...packet,eventId:'late'});assert.equal(calls.length,2);
});

const privateMessage=(id,sender='1001',recipient='1002',text='原消息',requestId='saved-'+id)=>({id,sender:{account:sender,name:'寄信人'},recipient:{account:recipient,name:'收信人'},text,requestId,createdAt:SERVER_TIME+id,readAt:null});
const withdrawPrivate=(e,id=1,patch={})=>e.api.onRealtime({type:'moderation-retracted',account:'1001',channel:'privateChat',eventId:'private-withdrawal-'+id,context:{id,peer:'1002'},...patch});
test('private withdrawal replaces only that message, preserves drafts and read receipts, and cannot be overwritten by stale records',async()=>{
  const e=privateFixture(),first=privateMessage(1,'1001','1002','需要撤回的原文'),second=privateMessage(2,'1002','1001','另一条仍保留');await e.init();await e.open('1002',[first,second]);e.type('尚未发送的草稿');
  withdrawPrivate(e);const reload=e.requests.at(-1);assert.match(reload.url,/private-chats\/thread/);assert.equal(e.get('.pc-input').value,'尚未发送的草稿');assert.doesNotMatch(e.get('.pc-log').textContent,/需要撤回的原文/);assert.match(e.get('.pc-log').textContent,/内容已撤回/);
  const redacted={...first,text:'[内容已撤回]',readAt:SERVER_TIME+500};reload.resolve({peer:{account:'1002',name:'真实好友'},messages:[redacted,second],revision:1,readThroughId:2,peerReadThroughId:0});await settle();assert.match(e.get('.pc-status').textContent,/已因违规撤回/);assert.equal(e.get('.pc-read').textContent,'已读');
  e.api.onRealtime({type:'private-chat-message',peer:'1002',revision:1,message:first});assert.doesNotMatch(e.get('.pc-log').textContent,/需要撤回的原文/);assert.match(e.get('.pc-log').textContent,/另一条仍保留/);assert.equal(e.get('.pc-input').value,'尚未发送的草稿');
  const count=e.requests.length;withdrawPrivate(e);withdrawPrivate(e,1,{account:'1003'});withdrawPrivate(e,3,{context:{id:3,peer:'1001'}});assert.equal(e.requests.length,count);
});

test('a withdrawn private send retains its delivery acknowledgement and draft when the HTTP response arrives late',async()=>{
  const e=privateFixture();await e.init();await e.open();e.type('待审核正文');e.enter();const send=e.requests.at(-1),message=privateMessage(1,'1001','1002','待审核正文',send.options.body.requestId);
  e.api.onRealtime({type:'private-chat-message',peer:'1002',revision:1,message});withdrawPrivate(e);const reload=e.requests.at(-1);
  send.resolve({message,revisions:{1001:1}});await settle();assert.match(e.get('.pc-log').textContent,/内容已撤回/);assert.doesNotMatch(e.get('.pc-log').textContent,/待审核正文/);assert.equal(e.get('.pc-input').value,'待审核正文');assert.match(e.get('.pc-status').textContent,/草稿已保留/);
  reload.resolve({peer:{account:'1002',name:'真实好友'},messages:[{...message,text:'[内容已撤回]'}],revision:2,readThroughId:1,peerReadThroughId:0});await settle();assert.equal(e.api.visible,true);
});

test('a recipient withdrawal removes its original notification and a late reload cannot resurrect an old account',async()=>{
  const e=privateFixture();await e.init();e.api.onRealtime({type:'private-chat-message',peer:'1002',revision:1,message:privateMessage(1,'1002','1001','通知中的原文')});assert.match(e.get('.pc-toast').textContent,/通知中的原文/);
  withdrawPrivate(e);const reload=e.requests.at(-1);assert.equal(e.get('.pc-toast'),null);e.profile({account:'1003',name:'新账号',revision:1});
  reload.resolve({peer:{account:'1002',name:'旧好友'},messages:[privateMessage(1,'1002','1001','迟到原文')],revision:1,readThroughId:1});await settle();assert.equal(e.api.visible,false);assert.equal(e.api.peers.length,0);assert.equal(e.get('.pc-toast'),null);
});

const withdrawPostal=(e,id=letterId(1),patch={})=>e.api.onRealtime({type:'moderation-retracted',account:e.profile.account,channel:'postal',eventId:'postal-withdrawal-'+id,context:{id,peer:'7654321'},...patch});
test('postal withdrawal refreshes canonical rows and keeps their IDs and read state while suppressing a stale original preview',async()=>{
  const e=postalFixture(),letter=e.letter(1,{text:'信件原文',readAt:NOW-1000});await e.compose();e.draft('未寄出的信件草稿');await e.inbox([letter]);
  assert.equal(withdrawPostal(e),true);const reload=e.requests.at(-1);reload.resolve(e.list('inbox',[letter]));await settle();assert.match(e.document.body.textContent,/内容已撤回/);assert.doesNotMatch(e.document.body.textContent,/信件原文/);assert.match(e.get('.postal-status').textContent,/已因违规撤回/);
  assert.ok(e.button('阅读信件 '+letter.id));assert.match(e.document.body.textContent,/已读/);const count=e.requests.length;assert.equal(withdrawPostal(e),false);assert.equal(e.requests.length,count);
  assert.equal(e.api.openCompose(),true);e.requests.at(-1).resolve(e.catalog());await settle();assert.equal(e.get('.postal-text').value,'未寄出的信件草稿');
});

test('postal withdrawal cancels an obsolete body read and late original responses cannot restore it',async()=>{
  const e=postalFixture();await e.inbox();e.button('阅读信件 '+letterId(1)).click();const old=e.requests.at(-1);assert.equal(withdrawPostal(e),true);const fresh=e.requests.at(-1);assert.equal(old.options.signal.aborted,true);
  old.resolve(e.common({letter:e.letter(1,{text:'不应复活的原文'})}));await settle();assert.equal(e.api.busy,true);assert.doesNotMatch(e.document.body.textContent,/不应复活的原文/);
  fresh.resolve(e.common({letter:e.letter(1,{text:'[内容已撤回]',readAt:NOW-1000})}));await settle();assert.equal(e.api.busy,false);assert.equal(e.get('.postal-letter-text').textContent,'[内容已撤回]');assert.match(e.get('.postal-status').textContent,/已因违规撤回/);
  const count=e.requests.length;assert.equal(withdrawPostal(e,letterId(2),{account:'7654321'}),false);assert.equal(e.requests.length,count);e.api.close();assert.equal(withdrawPostal(e,letterId(2)),false);
});

test('postal review during a pending accepted send preserves its real receipt, mission refresh and draft without restoring the text',async()=>{
  const e=postalFixture();await e.compose();e.draft('已投递但需要撤回的内容');e.button('寄出信件').click();const sending=e.requests.at(-1);
  assert.equal(withdrawPostal(e,letterId(90)),true);assert.equal(e.api.busy,true);sending.resolve(e.sent(sending));await settle();assert.equal(e.api.busy,false);assert.equal(e.get('.postal-text').value,'已投递但需要撤回的内容');assert.match(e.get('.postal-status').textContent,/信件已投递，内容已因违规撤回/);assert.equal(e.refreshes,1);
});
