const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {clone,settle,avatar,canonical,packet,battle,setup}=require('./helpers/auth-kunta-fixture.cjs');
const actions=e=>e.requests.filter(req=>req.options.method==='POST');
const reads=e=>e.requests.filter(req=>req.url==='/api/kunta');
const hint=(e,revision,account=e.profile.account)=>e.emit('box:kunta-updated',{type:'kunta-updated',account,revision});
const nonce=body=>assert.match(body.requestId,/^[A-Za-z0-9_-]{8,80}$/);
async function refresh(e,value){const pending=e.api.refresh(),req=e.requests.at(-1);e.ack(req,value);await pending;await settle();return req;}

test('authenticated boot uses server Kunta and citizen data without profile adoption, local statistics or save uploads',async()=>{
  const dto=await canonical(),e=setup();await e.boot(packet(dto));assert.equal(e.api.state.level,1);assert.match(e.get('.ak-bio').textContent,/公民：Lv7/);assert.match(e.get('.social-card-combat').textContent,/昆塔 Lv1/);assert.match(e.get('.social-card-combat').textContent,/力量：6/);assert.doesNotMatch(e.app.textContent,/999999/);assert.equal(e.all('.social-card-slot').length,12);assert.equal(e.all('.kunta-main-slot').length,2);
  assert.deepEqual(e.requests.map(req=>req.url),['/api/players/1234567/public','/api/kunta/catalog','/api/kunta']);assert.ok(e.requests.every(req=>req.options.adoptProfile===false));assert.equal(actions(e).length,0);assert.equal(e.saveAccess,0);assert.equal(e.profile.coins,2718);assert.equal(e.profile.revision,88);assert.ok(e.draws.every(draw=>JSON.stringify(draw.value)===JSON.stringify(avatar)));
});

test('enrollment is explicit and sends only revision plus secure operation id, without inventing equipment while awaiting authority',async()=>{
  const e=setup({scene:'midao'});await e.boot(packet(null));assert.equal(e.api.state,null);assert.match(e.get('.social-card-combat').textContent,/力量：—/);const enroll=e.button('成为隐卫');enroll.click();enroll.click();assert.equal(actions(e).length,1);const body=clone(actions(e)[0].options.body);assert.deepEqual(Object.keys(body).sort(),['action','expectedRevision','requestId']);assert.equal(body.action,'enroll');assert.equal(body.expectedRevision,0);nonce(body);assert.equal(e.api.state,null);
  e.ack(actions(e)[0],packet(await canonical({revision:1}),{message:'隐卫登记已保存'}));await settle();assert.equal(e.api.state.revision,1);assert.match(e.get('.ak-status').textContent,/登记已保存/);assert.equal(e.saveAccess,0);assert.equal(e.profile.coins,2718);
});

test('locked auxiliary UI names its required level and never opens the bag or submits an equip request',async()=>{
  const e=setup();await e.boot(packet(await canonical()));const locked=e.all('.social-card-slot')[2];assert.match(locked.getAttribute('aria-label'),/Lv8/);locked.click();assert.match(e.get('.ak-status').textContent,/Lv8/);assert.equal(e.get('.ak-dialog'),null);assert.equal(actions(e).length,0);
});

test('canonical item types restrict bag entries and equip only an owned instance into the chosen compatible slot',async()=>{
  const e=setup();await e.boot(packet(await canonical()));e.get('.kunta-main-talisman').click();assert.equal(e.all('.ak-bag-item').length,1);assert.equal(e.all('.ak-bag-item')[0].dataset.instanceId,'owned-instance-2');assert.ok(e.button('卸下'));e.button('×').click();
  e.all('.social-card-slot')[0].click();assert.deepEqual(e.all('.ak-bag-item').map(item=>item.dataset.instanceId),['owned-instance-3','owned-instance-4']);assert.ok(e.button('辅助位 1'));assert.equal(e.button('辅助位 2'),undefined);assert.equal(e.button('装备主武器'),undefined);e.button('辅助位 1').click();const req=actions(e)[0],body=clone(req.options.body);nonce(body);assert.deepEqual(Object.keys(body).sort(),['action','expectedRevision','instanceId','requestId','slot']);assert.equal(body.action,'equip');assert.equal(body.slot,0);assert.equal(body.instanceId,'owned-instance-3');assert.equal(body.expectedRevision,3);assert.equal(e.api.state.loadout.auxiliary[0],null);
  e.ack(req,packet(await canonical({revision:4,loadout:{weapon:'owned-instance-1',talisman:'owned-instance-2',auxiliary:['owned-instance-3',...Array(11).fill(null)]}})));await settle();assert.equal(e.api.state.loadout.auxiliary[0].instanceId,'owned-instance-3');assert.match(e.all('.social-card-slot')[0].getAttribute('aria-label'),/体力护符/);assert.equal(e.saveAccess,0);
});

test('level-gated and combat-busy equipment cannot be locally equipped, and unequip submits the exact authoritative slot',async()=>{
  const dto=await canonical();dto.bag[4].levelReq=8;const e=setup();await e.boot(packet(dto));e.get('.kunta-main-weapon').click();e.all('.ak-bag-item').find(item=>item.dataset.instanceId==='owned-instance-5').click();assert.equal(e.button('装备主武器').disabled,true);e.button('装备主武器').click();assert.equal(actions(e).length,0);e.all('.ak-bag-item').find(item=>item.dataset.instanceId==='owned-instance-1').click();e.button('卸下').click();const req=actions(e)[0];assert.deepEqual(Object.keys(clone(req.options.body)).sort(),['action','expectedRevision','requestId','slot']);assert.equal(req.options.body.slot,'weapon');
  const busy=setup();await busy.boot(packet(await canonical({busy:true})));busy.get('.kunta-main-weapon').click();assert.equal(busy.button('卸下').disabled,true);busy.button('卸下').click();assert.equal(actions(busy).length,0);
});

test('network ambiguity retries exactly the same operation id and claims, while blocking alternative writes or navigation',async()=>{
  const e=setup();await e.boot(packet(await canonical()));e.get('.kunta-main-weapon').click();e.button('卸下').click();const first=actions(e)[0],body=clone(first.options.body);first.reject(Error('连接已断开'));await settle();assert.match(e.get('.ak-status').textContent,/断开/);assert.equal(e.button('昆塔背包').disabled,true);assert.equal(e.button('道场修炼').disabled,true);assert.equal(e.button('好友对战').disabled,true);e.button('重试刚才的操作').click();assert.equal(actions(e).length,2);assert.deepEqual(clone(actions(e)[1].options.body),body);assert.equal(e.messages.length,0);assert.equal(e.replacements.length,0);
  e.ack(actions(e)[1],packet(await canonical({revision:4,loadout:{weapon:null,talisman:'owned-instance-2',auxiliary:Array(12).fill(null)}}),{replayed:true,message:'装备已卸下'}));await settle();assert.equal(e.button('重试刚才的操作'),undefined);assert.equal(e.api.state.loadout.weapon,null);e.get('.kunta-main-weapon').click();e.button('装备主武器').click();assert.notEqual(actions(e).at(-1).options.body.requestId,body.requestId);assert.equal(e.saveAccess,0);
});

test('definite failed action preserves authoritative equipment and does not create a retry or optimistic statistics',async()=>{
  const e=setup();await e.boot(packet(await canonical()));e.get('.kunta-main-weapon').click();e.button('卸下').click();actions(e)[0].reject(Object.assign(Error('这件装备不属于当前账号'),{status:403}));await settle();assert.equal(e.api.state.revision,3);assert.equal(e.api.state.loadout.weapon.instanceId,'owned-instance-1');assert.equal(e.button('重试刚才的操作'),undefined);assert.match(e.get('.ak-status').textContent,/不属于当前账号/);assert.equal(e.saveAccess,0);
});

test('revision conflict allows a fresh server read before resubmitting equipment with the current expectedRevision',async()=>{
  const e=setup();await e.boot(packet(await canonical()));e.get('.kunta-main-weapon').click();e.button('卸下').click();const stale=actions(e)[0];stale.reject(Object.assign(Error('昆塔状态已经变化，请刷新后再操作'),{status:409}));await settle();assert.equal(e.api.state.revision,3);assert.equal(e.button('重试刚才的操作'),undefined);let read=e.requests.at(-1);if(read.url!=='/api/kunta'){const reload=e.button('重新读取');assert.ok(reload,'409 must expose a reload or automatically read current authority');reload.click();read=e.requests.at(-1);}assert.equal(read.url,'/api/kunta');e.ack(read,packet(await canonical({revision:10})));await settle();assert.equal(e.api.state.revision,10);e.get('.kunta-main-weapon').click();e.button('卸下').click();const current=actions(e).at(-1);assert.equal(current.options.body.expectedRevision,10);assert.notEqual(current.options.body.requestId,stale.options.body.requestId);assert.equal(e.saveAccess,0);
});

test('practice turns use server battle id and turn, and timer expiry enables controls without calculating HP, wins or XP',async()=>{
  const e=setup();await e.boot(packet(await canonical()));e.button('道场修炼').click();e.button('开始修炼').click();const start=actions(e)[0];assert.deepEqual(Object.keys(clone(start.options.body)).sort(),['action','expectedRevision','requestId']);assert.equal(start.options.body.action,'startPractice');nonce(start.options.body);e.ack(start,packet(await canonical({revision:4,practice:battle({nextTurnAt:100400}),busy:true})));await settle();assert.equal(e.button('武器攻击').disabled,true);assert.equal(e.timerCount,1);e.advance(420);await settle();assert.equal(e.button('武器攻击').disabled,false);assert.equal(e.api.state.practice.enemyHp,40);assert.equal(e.api.state.xp,0);e.button('武器攻击').click();const turn=actions(e)[1];assert.deepEqual(Object.keys(clone(turn.options.body)).sort(),['action','battleId','move','requestId','turn']);assert.equal(turn.options.body.battleId,'practice-server-id-0001');assert.equal(turn.options.body.turn,0);assert.equal(turn.options.body.move,'attack');nonce(turn.options.body);assert.equal(e.api.state.practice.enemyHp,40);
  e.ack(turn,packet(await canonical({revision:5,practice:battle({turn:1,playerHp:55,enemyHp:30,nextTurnAt:100800,attacks:1}),busy:true}),{serverTime:100420}));await settle();assert.equal(e.api.state.practice.enemyHp,30);assert.match(e.get('.ak-arena').textContent,/55 \/ 60/);assert.match(e.get('.ak-arena').textContent,/30 \/ 40/);assert.equal(e.profile.coins,2718);assert.equal(e.saveAccess,0);
});

test('focus use and abandoned battle remain server facts, and abandonment sends no reward or XP claims',async()=>{
  const e=setup();await e.boot(packet(await canonical({practice:battle({focusUsed:true}),busy:true})));e.button('道场修炼').click();assert.equal(e.button('凝神').disabled,true);e.button('凝神').click();assert.equal(actions(e).length,0);e.button('结束修炼').click();const req=actions(e)[0];assert.deepEqual(Object.keys(clone(req.options.body)).sort(),['action','battleId','requestId']);assert.equal(req.options.body.action,'abandon');e.ack(req,packet(await canonical({revision:4,practice:battle({status:'abandoned',endedAt:100100,receipt:{id:'receipt-real-0001',kind:'kuntaPractice',outcome:'abandoned',qualified:false}})})));await settle();assert.match(e.get('.ak-result').textContent,/已结束/);assert.equal(e.api.state.xp,0);assert.equal(e.button('武器攻击'),undefined);assert.equal(e.timerCount,0);
});

test('account, server, scene, logout and iframe shutdown discard pending writes and all late response drawing',async()=>{
  const triggers={account:e=>e.update({account:'8888888'}),server:e=>e.update({server:2}),scene:e=>e.update({scene:'coffeeroom'}),logout:e=>e.emit('box:logout'),hostShutdown:e=>e.emit('pagehide'),frameShutdown:e=>e.context.emit('pagehide')};
  for(const [label,leave]of Object.entries(triggers)){const e=setup();await e.boot(packet(await canonical({practice:battle({nextTurnAt:100400}),busy:true})));e.button('道场修炼').click();e.button('结束修炼').click();const req=actions(e)[0],draws=e.draws.length;leave(e);assert.equal(e.api.state,null,label);assert.equal(e.app.children.length,0,label);assert.equal(e.timerCount,0,label);e.ack(req,packet(await canonical({revision:40,totalXp:125})));await settle();assert.equal(e.app.children.length,0,label);assert.equal(e.draws.length,draws,label);assert.equal(actions(e).length,1,label);assert.equal(e.saveAccess,0,label);}
});

test('leaving during boot prevents late public art or canonical state from rendering under another scope',async()=>{
  for(const patch of [{account:'8888888'},{server:2},{scene:'coffeeroom'}]){const e=setup(),own=e.requests.find(req=>req.url.startsWith('/api/players/')),cat=e.requests.find(req=>req.url==='/api/kunta/catalog');e.update(patch);e.ack(own,{user:{account:'1234567',name:'过期盒子',kuntaAppearance:{...avatar,boxColor:'#fedcba'}}});e.ack(cat,{rules:{}});await settle();assert.equal(e.app.children.length,0);assert.equal(e.draws.length,0);assert.equal(e.requests.length,2);}
});

test('malformed, foreign and older Kunta replies do not replace accepted equipment or draw supplied foreign appearances',async()=>{
  const e=setup();await e.boot(packet(await canonical()));const revision=e.api.state.revision;await refresh(e,packet(await canonical({account:'8888888',revision:99,totalXp:125}),{user:{account:'8888888',kuntaAppearance:{...avatar,boxColor:'#fedcba'}}}));assert.equal(e.api.state.revision,revision);assert.match(e.get('.ak-status').textContent,/不属于当前账号/);assert.ok(e.draws.every(draw=>draw.value.boxColor!=='#fedcba'));
  await refresh(e,packet(await canonical({revision:1,totalXp:125})));assert.equal(e.api.state.revision,revision);assert.equal(e.api.state.level,1);await refresh(e,{kunta:await canonical({revision:99,totalXp:125}),serverTime:'untrusted'});assert.equal(e.api.state.revision,revision);assert.equal(e.api.state.level,1);assert.equal(e.saveAccess,0);
});

test('public appearance must match the signed-in actor and failed public read uses only the authenticated canonical Kunta art',async()=>{
  for(const options of [{user:{account:'8888888',name:'其他盒子',kuntaAppearance:{...avatar,boxColor:'#fedcba'}}},{publicError:Error('public unavailable')}]){const e=setup();await e.boot(packet(await canonical()),options);assert.ok(e.draws.length>0);assert.ok(e.draws.every(draw=>JSON.stringify(draw.value)===JSON.stringify(avatar)));assert.doesNotMatch(e.app.textContent,/其他盒子/);assert.match(e.app.textContent,/当前盒子/);assert.equal(e.saveAccess,0);}
});

test('missing secure operation identifiers produces a local notice and no permissive or untracked mutation',async()=>{
  const e=setup({nonceUnavailable:true,scene:'midao'});await e.boot(packet(null));assert.doesNotThrow(()=>e.button('成为隐卫').click());await settle();assert.equal(actions(e).length,0);assert.match(e.get('.ak-status').textContent,/操作编号|安全|安全随机/);assert.equal(e.saveAccess,0);
});

test('HTTP-compatible cryptographic random bytes provide a valid operation id when randomUUID is unavailable',async()=>{
  const e=setup({secureRandomOnly:true,scene:'midao'});await e.boot(packet(null));assert.doesNotThrow(()=>e.button('成为隐卫').click());await settle();assert.equal(actions(e).length,1);nonce(actions(e)[0].options.body);assert.equal(actions(e)[0].options.body.action,'enroll');assert.equal(e.saveAccess,0);
});

test('scene departure event invalidates a pending read before asynchronous profile adoption catches up',async()=>{
  const e=setup();await e.boot(packet(await canonical()));const pending=e.api.refresh(),req=e.requests.at(-1),draws=e.draws.length;e.emit('box:scenechanged',{id:'coffeeroom'});assert.equal(e.app.children.length,0);assert.equal(e.api.state,null);e.ack(req,packet(await canonical({revision:40,totalXp:125})));await pending;await settle();assert.equal(e.app.children.length,0);assert.equal(e.draws.length,draws);assert.equal(actions(e).length,0);
});

test('completed practice receipt displays only server-persisted XP and item awards and a later GET never grants a local reward',async()=>{
  const dto=await canonical(),receipt={id:'receipt-server-won-0001',kind:'kuntaPractice',outcome:'won',qualified:true,xpAdded:25,itemsGranted:[clone(dto.bag[2])]},e=setup();await e.boot(packet(await canonical({revision:6,totalXp:25,practice:battle({status:'won',enemyHp:0,attacks:4,endedAt:100400,receipt})})));e.button('道场修炼').click();assert.match(e.get('.ak-dialog').textContent,/修炼胜利/);assert.match(e.get('.ak-dialog').textContent,/获得经验 25/);assert.match(e.get('.ak-dialog').textContent,/新装备|体力护符/);assert.equal(e.api.state.xp,25);assert.equal(actions(e).length,0);assert.equal(e.profile.coins,2718);assert.equal(e.saveAccess,0);
  await refresh(e,packet(await canonical({revision:6,totalXp:25,practice:battle({status:'won',enemyHp:0,attacks:4,endedAt:100400,receipt})}),{growth:{xpAdded:999999}}));assert.equal(e.api.state.xp,25);assert.match(e.get('.ak-dialog').textContent,/获得经验 25/);assert.doesNotMatch(e.get('.ak-dialog').textContent,/999999/);assert.equal(actions(e).length,0);assert.equal(e.saveAccess,0);
});

test('navigation carries only whitelisted local scenes and views and closing clears the authenticated projection',async()=>{
  const e=setup({scene:'midao'});await e.boot(packet(await canonical()));e.button('道场修炼').click();e.button('好友对战').click();assert.deepEqual(e.messages.map(row=>row.data),[{type:'box-world:yinwei-mission-nav',scene:'meditationRoom',view:'kunta',combatMode:'kunta'},{type:'box-world:yinwei-mission-nav',scene:'meditationRoom',view:'duels',combatMode:'kunta'}]);assert.ok(e.messages.every(row=>row.origin==='http://localhost:3210'));e.button('隐卫使命').click();e.button('私人演练').click();assert.deepEqual(e.replacements,['index.html?view=missions','index.html?view=private']);e.button('关闭').click();assert.equal(e.messages.at(-1).data.type,'box-world-close-game');assert.equal(e.app.children.length,0);assert.equal(e.api.state,null);assert.equal(e.timerCount,0);
});

test('an update during the initial GET rejects its captured older snapshot and reads the committed revision once',async()=>{
  const e=setup();e.ack(e.requests.find(req=>req.url.startsWith('/api/players/')),{user:{account:e.profile.account,name:'服务器盒子',kuntaAppearance:avatar}});e.ack(e.requests.find(req=>req.url==='/api/kunta/catalog'),{rules:{}});await settle();
  const initial=reads(e)[0],old=await canonical({revision:3,totalXp:25});old.avatar={...avatar,boxColor:'#fedcba'};hint(e,4);hint(e,4);assert.equal(reads(e).length,1);
  e.ack(initial,packet(old));await settle();assert.equal(e.api.state,null);assert.equal(reads(e).length,2);assert.ok(e.draws.every(draw=>draw.value.boxColor!=='#fedcba'));assert.equal(e.button('成为隐卫'),undefined);
  e.ack(reads(e)[1],packet(await canonical({revision:4,totalXp:75})));await settle();assert.equal(e.api.state.revision,4);assert.equal(e.api.state.xp,75);assert.equal(reads(e).length,2);assert.equal(actions(e).length,0);assert.equal(e.saveAccess,0);assert.ok(e.requests.every(req=>req.options.adoptProfile===false));
});

test('hints arriving during a refresh coalesce to the highest revision and never draw its newer-but-stale response',async()=>{
  const e=setup();await e.boot(packet(await canonical({revision:3})));const pending=e.api.refresh(),captured=reads(e).at(-1),old=await canonical({revision:4,totalXp:25});old.avatar={...avatar,boxColor:'#fedcba'};
  hint(e,4);hint(e,6);hint(e,5);hint(e,6);assert.equal(reads(e).length,2);e.ack(captured,packet(old));await settle();assert.equal(e.api.state.revision,3);assert.equal(e.api.state.xp,0);assert.equal(reads(e).length,3);assert.ok(e.draws.every(draw=>draw.value.boxColor!=='#fedcba'));
  e.ack(reads(e).at(-1),packet(await canonical({revision:6,totalXp:125})));assert.equal(await pending,true);await settle();assert.equal(e.api.state.revision,6);assert.equal(e.api.state.totalXp,125);assert.equal(e.api.state.xp,25);assert.equal(reads(e).length,3);assert.equal(actions(e).length,0);assert.equal(e.saveAccess,0);
});

test('foreign, malformed, equal and older hints cannot replace the current actor or create a refresh loop',async()=>{
  const e=setup();await e.boot(packet(await canonical()));for(const revision of [3,2,-1,4.5,'4',NaN,Infinity,Number.MAX_SAFE_INTEGER+1,undefined])hint(e,revision);hint(e,99,'8888888');e.emit('box:kunta-updated',{});assert.equal(reads(e).length,1);
  const pending=e.api.refresh(),req=reads(e).at(-1);hint(e,99,'8888888');hint(e,3);e.ack(req,packet(await canonical({revision:4,totalXp:25})));await pending;await settle();assert.equal(e.api.state.revision,4);assert.equal(reads(e).length,2);hint(e,4);hint(e,3);assert.equal(reads(e).length,2);assert.equal(e.saveAccess,0);
});

test('hints survive an ambiguous write and its exact nonce retry before a later authoritative read replaces equipment',async()=>{
  const e=setup();await e.boot(packet(await canonical()));e.get('.kunta-main-weapon').click();e.button('卸下').click();const first=actions(e)[0],body=clone(first.options.body);hint(e,4);first.reject(Error('连接已断开'));await settle();assert.equal(e.api.state.revision,3);assert.equal(reads(e).length,1);assert.ok(e.button('重试刚才的操作'));
  hint(e,5);assert.equal(await e.api.refresh(),false);assert.equal(reads(e).length,1);assert.equal(e.button('昆塔背包').disabled,true);assert.equal(e.button('好友对战').disabled,true);e.button('重试刚才的操作').click();assert.deepEqual(clone(actions(e)[1].options.body),body);hint(e,6);assert.equal(reads(e).length,1);
  const loadout={weapon:null,talisman:'owned-instance-2',auxiliary:Array(12).fill(null)};e.ack(actions(e)[1],packet(await canonical({revision:4,loadout}),{replayed:true,message:'装备已卸下'}));await settle();assert.equal(e.api.state.revision,3);assert.equal(e.api.state.loadout.weapon.instanceId,'owned-instance-1');assert.equal(e.button('重试刚才的操作'),undefined);assert.equal(reads(e).length,2);
  e.ack(reads(e).at(-1),packet(await canonical({revision:6,loadout})));await settle();assert.equal(e.api.state.revision,6);assert.equal(e.api.state.loadout.weapon,null);assert.equal(actions(e).length,2);assert.deepEqual(clone(actions(e)[1].options.body),body);assert.equal(reads(e).length,2);assert.equal(e.messages.length,0);assert.equal(e.replacements.length,0);assert.equal(e.saveAccess,0);
});

test('a confirmed write satisfying the pending hint requires no follow-up read and no duplicate write',async()=>{
  const e=setup();await e.boot(packet(await canonical()));e.get('.kunta-main-weapon').click();e.button('卸下').click();hint(e,4);hint(e,4);e.ack(actions(e)[0],packet(await canonical({revision:4,loadout:{weapon:null,talisman:'owned-instance-2',auxiliary:Array(12).fill(null)}})));await settle();assert.equal(e.api.state.revision,4);assert.equal(e.api.state.loadout.weapon,null);assert.equal(reads(e).length,1);assert.equal(actions(e).length,1);assert.equal(e.button('重试刚才的操作'),undefined);assert.equal(e.saveAccess,0);
});

test('a hint during a failed read or definite failed action still gets one scoped follow-up without inventing a retry body',async()=>{
  const read=setup();await read.boot(packet(await canonical()));const pending=read.api.refresh();hint(read,4);reads(read).at(-1).reject(Error('读取连接已断开'));await settle();assert.equal(reads(read).length,3);assert.equal(read.api.state.revision,3);read.ack(reads(read).at(-1),packet(await canonical({revision:4})));assert.equal(await pending,true);await settle();assert.equal(read.api.state.revision,4);assert.equal(read.get('.ak-status').textContent,'');assert.equal(reads(read).length,3);
  const write=setup();await write.boot(packet(await canonical()));write.get('.kunta-main-weapon').click();write.button('卸下').click();hint(write,4);actions(write)[0].reject(Object.assign(Error('当前装备已变化'),{status:409}));await settle();assert.equal(write.button('重试刚才的操作'),undefined);assert.equal(reads(write).length,2);write.ack(reads(write).at(-1),packet(await canonical({revision:4})));await settle();assert.equal(write.api.state.revision,4);assert.equal(write.get('.ak-status').textContent,'');assert.equal(actions(write).length,1);assert.equal(reads(write).length,2);assert.equal(write.saveAccess,0);
});

test('repeated stale replies stop after one follow-up, preserve the hint floor and allow an explicit fresh read',async()=>{
  const e=setup();await e.boot(packet(await canonical()));hint(e,5);e.ack(reads(e).at(-1),packet(await canonical({revision:4,totalXp:25})));await settle();assert.equal(reads(e).length,3);assert.equal(e.api.state.revision,3);hint(e,7);e.ack(reads(e).at(-1),packet(await canonical({revision:6,totalXp:75})));await settle();await settle();assert.equal(reads(e).length,3);assert.equal(e.api.state.revision,3);assert.match(e.get('.ak-status').textContent,/同步/);assert.ok(e.button('重新读取'));assert.equal(e.get('.kunta-main-weapon').disabled,true);hint(e,7);assert.equal(reads(e).length,3);
  e.button('道场修炼').click();assert.equal(e.button('开始修炼').disabled,true);e.button('开始修炼').click();assert.equal(actions(e).length,0);e.button('重新读取').click();assert.equal(reads(e).length,4);e.ack(reads(e).at(-1),packet(await canonical({revision:7,totalXp:125})));await settle();assert.equal(e.api.state.revision,7);assert.equal(reads(e).length,4);assert.equal(e.button('开始修炼').disabled,false);assert.equal(e.button('重新读取'),undefined);assert.equal(e.get('.ak-status').textContent,'');assert.equal(e.saveAccess,0);
});

test('queued and in-flight follow-up reads cannot outlive logout, close, account, server, scene or iframe instance',async()=>{
  const triggers={account:e=>e.update({account:'8888888'}),server:e=>e.update({server:2}),scene:e=>e.update({scene:'coffeeroom'}),sceneEvent:e=>e.emit('box:scenechanged',{id:'coffeeroom'}),logout:e=>e.emit('box:logout'),close:e=>e.api.close(),hostShutdown:e=>e.emit('pagehide'),frameShutdown:e=>e.context.emit('pagehide')};
  for(const phase of ['captured','follow-up'])for(const [label,leave]of Object.entries(triggers)){
    const e=setup();await e.boot(packet(await canonical()));const pending=e.api.refresh();hint(e,4);if(phase==='follow-up'){e.ack(reads(e).at(-1),packet(await canonical()));await settle();assert.equal(reads(e).length,3,phase+' '+label);}const req=reads(e).at(-1),count=e.requests.length,draws=e.draws.length;leave(e);assert.equal(e.api.state,null,phase+' '+label);assert.equal(e.app.children.length,0,phase+' '+label);assert.equal(e.timerCount,0,phase+' '+label);
    e.ack(req,packet(await canonical({revision:4,totalXp:125})));await pending;await settle();hint(e,5,'1234567');assert.equal(e.api.state,null,phase+' '+label);assert.equal(e.app.children.length,0,phase+' '+label);assert.equal(e.draws.length,draws,phase+' '+label);assert.equal(e.requests.length,count,phase+' '+label);assert.equal(actions(e).length,0,phase+' '+label);assert.equal(e.saveAccess,0,phase+' '+label);
  }
});

test('reopening in the same host creates a fresh instance that a closed instance response or listener cannot overwrite',async()=>{
  const e=setup();await e.boot(packet(await canonical()));const old=e.api,pending=old.refresh(),late=reads(e).at(-1);hint(e,4);old.close();const bootAt=e.requests.length;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/legacy/canvas/yinwei/kunta.js'),'utf8'),e.context);const current=e.context.BoxAuthKunta;assert.notEqual(current,old);for(const req of e.requests.slice(bootAt))e.ack(req,req.url==='/api/kunta/catalog'?{rules:{}}:{user:{account:e.profile.account,name:'新实例盒子',kuntaAppearance:avatar}});await settle();e.ack(reads(e).at(-1),packet(await canonical({revision:4,totalXp:75})));await settle();assert.equal(current.state.revision,4);assert.match(e.app.textContent,/新实例盒子/);const draws=e.draws.length,count=e.requests.length;
  const stale=await canonical({revision:99,totalXp:300});stale.avatar={...avatar,boxColor:'#fedcba'};e.ack(late,packet(stale));await pending;await settle();assert.equal(old.state,null);assert.equal(current.state.revision,4);assert.equal(e.draws.length,draws);assert.equal(e.requests.length,count);hint(e,5);assert.equal(e.requests.length,count+1);e.ack(reads(e).at(-1),packet(await canonical({revision:5,totalXp:125})));await settle();assert.equal(current.state.revision,5);assert.equal(old.state,null);assert.ok(e.draws.every(draw=>draw.value.boxColor!=='#fedcba'));assert.equal(actions(e).length,0);assert.equal(e.saveAccess,0);
});

test('practice copy explains attack qualification, daily XP quota and lifetime first three equipment awards',async()=>{
  const e=setup();await e.boot(packet(await canonical()));e.button('道场修炼').click();assert.match(e.get('.ak-dialog').textContent,/至少使用一次武器攻击/);assert.match(e.get('.ak-dialog').textContent,/每天前 5 场合格胜利/);assert.match(e.get('.ak-dialog').textContent,/25 点昆塔经验/);e.button('×').click();e.button('修炼说明').click();assert.match(e.get('.ak-dialog').textContent,/至少使用一次武器攻击/);assert.match(e.get('.ak-dialog').textContent,/每天前 5 场合格胜利/);assert.match(e.get('.ak-dialog').textContent,/终身前三次合格胜利/);assert.match(e.get('.ak-dialog').textContent,/体力护符、修炼竹剑和敏捷护符/);assert.equal(actions(e).length,0);assert.equal(e.saveAccess,0);
});

test('zero-XP victory explains only the authoritative qualification, quota or maximum-level reason',async()=>{
  for(const [patch,totalXp,reason,absent] of [
    [{qualified:false,attacks:0,xpQuotaUsed:false},0,/未使用武器攻击.*不计入合格胜利/,/今日经验次数已用完|已达最高等级/],
    [{qualified:true,attacks:4,xpQuotaUsed:false},125,/今日经验次数已用完/,/未使用武器攻击|已达最高等级/],
    [{qualified:true,attacks:4,xpQuotaUsed:true},13875,/已达最高等级.*不再增加经验/,/未使用武器攻击|今日经验次数已用完/]
  ]){
    const receipt={id:'receipt-server-zero-0001',kind:'kuntaPractice',outcome:'won',qualified:patch.qualified,xpAdded:0,itemsGranted:[]},growth={kind:'kuntaPracticeGrowth',qualified:patch.qualified,xpQuotaUsed:patch.xpQuotaUsed,xpAdded:0,itemsGranted:[],economicReward:null},e=setup();
    await e.boot(packet(await canonical({totalXp,practice:battle({status:'won',enemyHp:0,attacks:patch.attacks,qualified:patch.qualified,endedAt:100400,receipt,growth})})));e.button('道场修炼').click();const copy=e.get('.ak-dialog').textContent;assert.match(copy,/修炼胜利/);assert.match(copy,/获得经验 0/);assert.match(copy,reason);assert.doesNotMatch(copy,absent);assert.equal(e.api.state.totalXp,totalXp);assert.equal(actions(e).length,0);assert.equal(e.profile.coins,2718);assert.equal(e.saveAccess,0);
  }
});

test('authenticated journey shows maximum level instead of a null XP denominator and preserves ordinary XP',async()=>{
  const e=setup();await e.boot(packet(await canonical({totalXp:13875})));assert.match(e.get('.ak-journey').textContent,/已达最高等级/);assert.doesNotMatch(e.get('.ak-journey').textContent,/null|经验：0 \/ /);assert.match(e.get('.ak-journey').textContent,/合格胜利/);const normal=setup();await normal.boot(packet(await canonical({totalXp:125})));assert.match(normal.get('.ak-journey').textContent,/经验：25 \/ 125/);assert.equal(actions(e).length,0);assert.equal(actions(normal).length,0);
});

test('authenticated card PK delegate navigates the equipment duel route only with current settled state',async()=>{
  const capture=e=>{let options;const original=e.context.BoxKuntaCard.render;e.context.BoxKuntaCard.render=(...args)=>{options=args[3];return original(...args);};return ()=>options.onDuel;};
  const unknown=setup(),unknownDelegate=capture(unknown);await unknown.boot(packet(null));unknownDelegate()();assert.equal(unknown.messages.length,0);
  const e=setup(),delegate=capture(e);await e.boot(packet(await canonical()));const pk=delegate();assert.equal(typeof pk,'function');pk();assert.deepEqual(e.messages.map(row=>row.data),[{type:'box-world:yinwei-mission-nav',scene:'meditationRoom',view:'duels',combatMode:'kunta'}]);
  e.get('.kunta-main-weapon').click();e.button('卸下').click();pk();assert.equal(e.messages.length,1,'pending write blocks a captured sidebar callback');actions(e)[0].reject(Error('连接已断开'));await settle();pk();assert.equal(e.messages.length,1,'uncertain original nonce blocks navigation');hint(e,4);pk();assert.equal(e.messages.length,1);e.api.close();pk();assert.equal(e.messages.length,1,'closed instance cannot navigate');
  const updating=setup(),updatedDelegate=capture(updating);await updating.boot(packet(await canonical()));const beforeHint=updatedDelegate();hint(updating,5);beforeHint();assert.equal(updating.messages.length,0,'a pending authoritative revision cannot be bypassed by a previously captured callback');assert.equal(actions(updating).length,0);
});

const redBag=()=>setup({search:'?view=bag',scene:'tower1F'});
async function withSupplies(extra={}){
 const dto=await canonical();dto.secretOrders=31;dto.completedLessons=3;
 dto.dojo={energy:80,maxEnergy:100,bands:3,mud:2,tonics:[{name:'人参叶',itemId:'60040005',energy:20,quantity:5}]};
 return Object.assign(dto,extra);
}
test('red bag opens the equipment book, reuses actual stats and filters only owned records',async()=>{
 const e=redBag(),dto=await withSupplies();
 await e.boot(packet(dto));
 assert.equal(e.get('.ak-inventory').getAttribute('aria-label'),'隐卫背包');
 assert.equal(e.all('.social-card-slot').length,12);assert.equal(e.all('.ak-pocket-cell').length,20);
 assert.equal(e.all('.occupied').length,8);assert.equal(e.all('.empty').length,12);
 assert.equal(e.get('.energy').title,'精力：80');assert.equal(e.get('.orders').title,'密令：31');
 assert.equal(e.get('.kunta-lesson-count').textContent,'3');
 assert.ok(e.button('上一页').disabled);assert.ok(e.button('下一页').disabled);
 e.button('材料').click();assert.equal(e.all('.occupied').length,2);
 e.button('橡皮筋 × 3').click();assert.match(e.get('.ak-dialog').textContent,/闯塔/);
 e.button('×').click();e.button('密使').click();assert.equal(e.all('.occupied').length,0);
 e.button('全部').click();e.button('武器').click();assert.equal(e.all('.occupied').length,2);
 e.button('法宝和法具').click();assert.equal(e.all('.occupied').length,3);
 e.button('恢复精力').click();assert.equal(e.all('.occupied').length,1);e.button('人参叶 × 5').click();
 assert.match(e.get('.ak-dialog').textContent,/20 点精力/);e.button('去道场行囊').click();
 assert.deepEqual(e.messages.map(m=>m.data),[{type:'box-world:yinwei-mission-nav',scene:'meditationRoom',view:'pack',combatMode:'kunta'}]);
 assert.equal(actions(e).length,0);assert.equal(e.saveAccess,0);
});
test('red bag holds the original request through connection loss, adopts only server gear, and visits the actual dojo',async()=>{
 const e=redBag();await e.boot(packet(await withSupplies()));
 e.button('修炼竹剑 × 1').click();assert.match(e.get('.ak-dialog').textContent,/修炼竹剑 · Lv1/);
 e.button('装备主武器').click();const req=actions(e)[0],body=clone(req.options.body);
 assert.deepEqual(body,{action:'equip',instanceId:'owned-instance-5',slot:'weapon',expectedRevision:3,requestId:body.requestId});
 req.reject(Error('响应中断'));await settle();
 assert.equal(e.button('去道场').disabled,true);assert.equal(e.button('关闭').disabled,true);
 assert.equal(e.api.state.loadout.weapon.name,'修炼木剑');e.button('重试刚才的操作').click();
 assert.deepEqual(clone(actions(e)[1].options.body),body);
 e.ack(actions(e)[1],packet(await canonical({revision:4,loadout:{weapon:'owned-instance-5',talisman:'owned-instance-2',auxiliary:Array(12).fill(null)}}),{replayed:true}));
 await settle();e.button('×').click();
 assert.ok(e.button('修炼竹剑 × 1 · 已装备'));assert.ok(e.button('主武器：修炼竹剑'));
 e.button('辅助装备 3：昆塔 Lv8 开放').click();assert.match(e.get('.ak-status').textContent,/Lv8/);assert.equal(e.get('.ak-dialog'),null);
 e.button('去道场').click();assert.equal(e.messages[0].data.view,'room');assert.equal(e.messages[0].data.scene,'meditationRoom');
 assert.equal(e.saveAccess,0);assert.equal(actions(e).length,2);
});
test('book pages clamp after a newer inventory read and the card links back into the same book',async()=>{
 const e=redBag(),dto=await withSupplies();
 for(let i=0;i<17;i++)dto.bag.push({...dto.bag[0],name:'长剑'+i,instanceId:'fixture-long-'+i,equippedSlot:null});
 await e.boot(packet(dto));assert.equal(e.all('.occupied').length,20);
 e.button('下一页').click();assert.equal(e.all('.occupied').length,5);assert.ok(e.button('下一页').disabled);
 const stale=e.button('长剑16 × 1');
 const read=e.api.refresh();e.ack(reads(e).at(-1),packet(await canonical({revision:4})));await read;await settle();
 assert.equal(e.all('.occupied').length,5);assert.ok(e.button('上一页').disabled);
 stale.click();assert.equal(e.get('.ak-dialog'),null);
 e.button('我的昆塔').click();assert.ok(e.get('.ak-journey'));e.button('昆塔背包').click();assert.ok(e.get('.ak-inventory'));
 assert.equal(e.saveAccess,0);assert.equal(actions(e).length,0);
});
test('book entry for a non-member preserves the guard requirement and never invents owned gear',async()=>{
 const e=redBag();await e.boot(packet(null,{enrollment:{eligible:false}}));
 assert.equal(e.get('.ak-inventory'),null);assert.equal(e.get('.ak-pocket-cell'),null);e.button('前往密道').click();
 assert.equal(e.messages[0].data.scene,'midao');assert.equal(actions(e).length,0);
});

test('bag: five relic shelves and weapon forge, two-step local confirmation, exact inventory refresh and wearable icons',async()=>{
 const {kuntaCatalog}=await import('../server/kunta-catalog.mjs');
 const catalog=kuntaCatalog(),dto=await canonical(),e=redBag();
 dto.relicStock={'64000001':2,'64000003':3};dto.dojo={energy:90,bands:2,mud:0};
 await e.boot(packet(dto),{catalog});assert.ok(e.button('糖果纸 × 3'));
 e.button('法宝合成').click();assert.equal(e.all('.ak-shelf').length,6);
 for(const group of catalog.relics.groups){
  e.button(group).click();assert.equal(e.all('.ak-pattern').length,9);
  for(const b of e.all('.ak-pattern'))assert.match(b.querySelector('img').src,/\/assets\/relics\/610200\d\d\.svg$/);
 }
 e.button('年味小吃').click();e.button('配方：噼里啪啦').click();assert.match(e.app.textContent,/第\s*2\s*章主线/);
 assert.equal(e.button('合成法宝'),undefined);
 e.button('配方：嘎嘣花生').click();e.button('合成法宝').click();assert.equal(actions(e).length,0);
 e.button('取消').click();assert.equal(actions(e).length,0);e.button('合成法宝').click();e.button('确认扣料合成').click();
 const req=actions(e)[0],body=clone(req.options.body);
 assert.equal(body.itemId,'relic:61020000');assert.equal(body.action,'craftRelic');
 assert.deepEqual(Object.keys(body).sort(),['action','expectedRevision','itemId','requestId','scene','server']);
 req.reject(Error('连接中断'));await settle();e.button('重试刚才的操作').click();assert.deepEqual(clone(actions(e)[1].options.body),body);
 const instanceId='made-instance-01234',next=clone(dto);next.revision++;next.relicStock['64000001']=0;next.dojo.bands=0;
 next.bag.push({...catalog.items.find(i=>i.itemId===body.itemId),instanceId,equippedSlot:null});
 e.ack(actions(e)[1],packet(next,{crafted:{instanceId,itemId:body.itemId},replayed:true}));await settle();
 e.button('查看装备').click();assert.ok(e.button('辅助位 1'));e.button('×').click();
 assert.ok(e.button('嘎嘣花生 × 1'));assert.equal(e.saveAccess,0);
});

test('supplies are confirmed, retried, then armed or paused from authoritative card stock',async()=>{
 const {kuntaCatalog}=await import('../server/kunta-catalog.mjs');
 const e=redBag(),catalog=kuntaCatalog(),dto=await canonical();
 dto.secretOrders=35;dto.dojo={energy:100,tonics:[]};dto.supplies={stock:{},active:null};
 await e.boot(packet(dto),{catalog});e.button('补给站').click();
 for(const [name,n] of [['经验与掉落',12],['精力补给',12],['对战加成',9]]){
  e.button(name).click();assert.equal(e.all('.ak-supply-row').length,n);
 }
 e.button('查看1次暴击卡').click();e.button('3 密令兑换').click();assert.equal(actions(e).length,0);
 e.button('返回').click();assert.equal(actions(e).length,0);e.button('3 密令兑换').click();e.button('确认扣 3 密令').click();
 const req=actions(e)[0],body=clone(req.options.body);
 assert.deepEqual(body,{action:'exchangeSupply',itemId:'60000013',scene:'tower1F',server:1,expectedRevision:3,requestId:body.requestId});
 req.reject(Error('中断'));await settle();e.button('重试刚才的操作').click();assert.deepEqual(clone(actions(e)[1].options.body),body);
 const next=clone(dto);next.revision++;next.secretOrders-=3;next.supplies.stock['60000013']=1;
 e.ack(actions(e)[1],packet(next,{supply:{itemId:body.itemId,action:body.action,spent:3},replayed:true}));await settle();
 e.button('我持有的').click();assert.equal(e.all('.ak-supply-row').length,1);e.button('启用此卡').click();
 assert.equal(actions(e)[2].options.body.action,'switchCard');next.revision++;
 next.supplies.active={...catalog.supplies.cards[12],left:1};
 e.ack(actions(e)[2],packet(next,{supply:{itemId:body.itemId,action:'switchCard'}}));await settle();
 assert.match(e.app.textContent,/已启用：暴击卡/);assert.ok(e.button('暂停使用'));assert.equal(e.saveAccess,0);
});

test('昆塔秘籍 · 只在正确场景和背包读取后打开修炼或配方，不代扣精力或合成，刷新不重开',async()=>{
 const {kuntaCatalog}=await import('../server/kunta-catalog.mjs');
 const dto=await canonical();dto.relicStock={'64000001':2,'64000003':3};dto.dojo={energy:90,bands:2,mud:0};
 for(const [hash,search,scene,dialog] of [['#practice','','meditationRoom','道场修炼'],['#forge','?view=bag','meditationRoom','隐卫法宝合成'],
  ['#practice','','9',null],['#forge','','meditationRoom',null],['#practice','?view=bag','meditationRoom',null]]){
  const e=setup({scene,search,hash});await e.boot(packet(dto),{catalog:kuntaCatalog()});
  if(dialog){
   assert.equal(e.get('.ak-dialog')?.getAttribute('aria-label'),dialog);
   if(hash==='#practice'){assert.ok(e.button('开始修炼'));assert.match(e.get('.ak-dialog').textContent,/消耗 5 点精力.*修炼木偶/);}else assert.equal(e.all('.ak-shelf').length,6);
   e.get('.ak-dialog-close').click();await refresh(e,packet(dto));
  }
  assert.equal(e.get('.ak-dialog'),null);assert.equal(e.saveAccess,0);assert.equal(actions(e).length,0);
 }
});

test('隐卫背包 · 空面具栏提示三个挑战地点，佩戴只提交当前装备，卸下还原',async()=>{
 const e=redBag(),dto=await canonical();
 await e.boot(packet(dto));
 e.button('面具').click();assert.match(e.get('.ak-mask-tip').textContent,/张梁.*张角.*张宝/);
 const {masks}=await import('../server/kunta-masks.mjs');
 const row={...masks[1],instanceId:'new-test-mask',equippedSlot:null};
 const next=clone(dto);next.revision++;next.bag.push(row);
 await refresh(e,packet(next));
 assert.equal(e.get('.ak-mask-tip'),null);assert.equal(e.all('.occupied').length,1);
 e.button('程志远面具 × 1').click();assert.equal(e.all('.ak-bag-item').length,1);
 assert.equal(e.button('卸下'),undefined);e.button('戴上面具').click();
 const req=actions(e)[0],body=req.options.body;
 assert.equal(body.slot,'mask');assert.equal(body.instanceId,row.instanceId);
 assert.equal(body.action,'equip');assert.equal(body.expectedRevision,next.revision);
 next.revision++;row.equippedSlot='mask';next.loadout.mask=clone(row);
 e.ack(req,packet(next));await settle();
 assert.ok(e.button('面具：程志远面具'));e.button('卸下').click();
 const remove=actions(e)[1].options.body;assert.equal(remove.action,'unequip');assert.equal(remove.slot,'mask');
 assert.equal(e.saveAccess,0);
});

test('本人从蓝签选择装备回到同一个装备槽，选择和查看都不直接写入存档',async()=>{
  const e=setup();await e.boot(packet(await canonical()));
  const count=e.requests.length;
  e.get('.kunta-read-case').click();const pick=e.button('挑选主法宝装备');
  e.all('.kunta-page')[1].click();pick.emit('click');assert.equal(e.get('.ak-mask'),null);
  assert.equal(e.button('挑选辅助 3装备'),undefined);
  e.all('.kunta-page')[0].click();e.button('挑选主法宝装备').click();
  assert.equal(e.get('.kunta-leaf'),null);assert.equal(e.all('.ak-bag-item').length,1);
  assert.match(e.get('.ak-detail').textContent,/修炼符/);assert.ok(e.button('卸下'));
  e.get('.ak-dialog-close').click();
  e.get('.kunta-read-shield').click();assert.match(e.get('.kunta-readout').textContent,/本级经验 0 \/ 100/);
  e.button('返回昆塔名片').click();assert.equal(e.requests.length,count);assert.equal(actions(e).length,0);assert.equal(e.messages.length,0);
});

test('隐卫背包密使分类只显示已实际获得的专属装备，保留佩戴和卸下入口',async()=>{
 const e=redBag(),dto=await canonical();
 const {envoyMask,masks}=await import('../server/kunta-masks.mjs');
 dto.bag.push({...masks[0],instanceId:'regular-mask',equippedSlot:null});
 await e.boot(packet(dto));e.button('密使').click();e.button('面具').click();
 assert.match(e.get('.ak-mask-tip').textContent,/张飞面具/);assert.equal(e.all('.occupied').length,0);
 const next=clone(dto);next.revision++;next.bag.push({...envoyMask,instanceId:'envoy-mask',equippedSlot:null});
 await refresh(e,packet(next));
 assert.equal(e.all('.occupied').length,1);e.button('张飞面具 × 1').click();
 assert.equal(e.all('.ak-bag-item').length,1);assert.match(e.get('.ak-detail').textContent,/体验到期后仍可佩戴/);
 assert.ok(e.button('戴上面具'));e.button('×').click();e.button('全部').click();
 assert.equal(e.all('.occupied').length,2);assert.equal(actions(e).length,0);
});

test('隐卫补给站 · 从密使礼包直达，领卡需要确认，断线和错单只重试同一请求，领取后亲自启用',async()=>{
 const {kuntaCatalog}=await import('../server/kunta-catalog.mjs'),catalog=kuntaCatalog(),dto=await canonical();
 const e=setup({scene:'4',search:'?view=bag',hash:'#envoy-card'}),itemId='60000001';
 dto.secretOrders=0;dto.dojo={energy:100,tonics:[]};dto.supplies={stock:{},active:null};
 dto.envoyCard={itemId,claimed:null,available:true};
 await e.boot(packet(dto),{catalog});
 assert.match(e.get('.ak-dialog').textContent,/密使的隐卫礼物/);
 e.button('免费领卡').click();e.button('再想想').click();assert.equal(actions(e).length,0);
 e.button('免费领卡').click();const yes=e.button('确定领取');yes.click();yes.click();
 assert.equal(actions(e).length,1);
 const req=actions(e)[0],body=clone(req.options.body);
 assert.deepEqual(body,{action:'claimEnvoyCard',itemId,scene:'4',server:1,confirmed:true,expectedRevision:3,requestId:body.requestId});
 req.reject(Error('中断'));await settle();e.button('重试刚才的操作').click();
 assert.deepEqual(clone(actions(e)[1].options.body),body);
 const claimed={itemId,left:1,claimedAt:1000},next=clone(dto);next.revision++;next.supplies.stock[itemId]=1;
 next.envoyCard={itemId,claimed,available:false};
 const supply={...claimed,action:body.action,spent:0};
 e.ack(actions(e)[1],packet(next,{supply:{...supply,spent:5}}));await settle();
 assert.equal(e.button('启用此卡'),undefined);
 e.button('重试刚才的操作').click();assert.deepEqual(clone(actions(e)[2].options.body),body);
 e.ack(actions(e)[2],packet(next,{supply,replayed:true}));await settle();
 assert.match(e.get('.ak-dialog').textContent,/已领取.*当前剩 1 次/);
 assert.equal(actions(e).length,3);e.button('启用此卡').click();
 assert.equal(actions(e)[3].options.body.action,'switchCard');
 next.revision++;next.supplies.active={...catalog.supplies.cards[0],left:1};
 e.ack(actions(e)[3],packet(next,{supply:{action:'switchCard',itemId}}));await settle();
 e.button('查看持卡').click();assert.equal(e.all('.ak-supply-row').length,1);
 assert.match(e.app.textContent,/已启用：双倍经验卡/);
 e.button('密使领卡').click();assert.ok(e.button('暂停使用'));assert.equal(e.saveAccess,0);
});

test('宝箱材料 · 按当前持有材料和昆塔等级查找可合成配方，不自动合成',async()=>{
 const {kuntaCatalog}=await import('../server/kunta-catalog.mjs'),catalog=kuntaCatalog();
 const dto=await canonical({totalXp:697});dto.relicStock={'64000006':3,'64000003':3};
 dto.dojo={energy:24,bands:2,mud:1};
 const panel=async hash=>{
  const e=setup({scene:'illusionSwamp',search:'?view=bag',hash});await e.boot(packet(dto),{catalog});return e;
 };
 const e=await panel('#forge-64000006');
 assert.match(e.get('.ak-recipe').textContent,/幽灵糖果.*五色叶/);assert.ok(e.button('合成法宝'));
 assert.equal(actions(e).length,0);assert.equal(e.saveAccess,0);
 for(const hash of ['#forge-64000008','#forge-64000006junk','#forge-61020000']){
  const other=await panel(hash);assert.equal(other.get('.ak-recipe'),null);
 }
});

test('七月赠礼 · 点击地点只带路，确认领五个，重读时取当前余量，不进入密令商店',async()=>{
 const {kuntaCatalog}=await import('../server/kunta-catalog.mjs'),catalog=kuntaCatalog(),dto=await canonical();
 const itemId='july-pillow',name='西川婴儿塑型枕';
 dto.dojo={energy:64,maxEnergy:100,tonics:[]};dto.supplies={stock:{},active:null};
 dto.pillow={itemId,name,energy:20,left:0,claimedAt:null,places:['7','6','4'],scene:null};
 const open=async scene=>{
  const e=setup({scene,search:'?view=bag',hash:'#pillow'});await e.boot(packet(dto),{catalog});return e;
 };
 const far=await open('1');assert.equal(far.button('领取塑型枕').disabled,true);
 far.button('干巴巴湿地').click();
 assert.equal(far.messages[0].data.rule,'pillow');assert.equal(far.messages[0].data.destination,'7');
 assert.equal(far.messages[0].data.target.scene,'1');assert.equal(actions(far).length,0);
 const e=await open('7');e.button('领取塑型枕').click();e.button('再想想').click();
 assert.equal(actions(e).length,0);e.button('领取塑型枕').click();
 const yes=e.button('确定领取');yes.click();yes.click();
 assert.equal(actions(e).length,1);const req=actions(e)[0],body=clone(req.options.body);
 assert.deepEqual(body,{action:'claimPillow',itemId,scene:'7',server:1,confirmed:true,expectedRevision:3,requestId:body.requestId});
 const after=clone(dto);after.revision=6;
 Object.assign(after.pillow,{left:3,claimedAt:1000,scene:'7'});
 after.dojo.tonics=[{itemId,name,quantity:3,energy:20}];
 const supply={itemId,action:body.action,left:5,claimedAt:1000,scene:'7',spent:0};
 e.ack(req,packet(after,{supply}));await settle();
 assert.equal(e.button('去道场行囊'),undefined);
 e.button('重试刚才的操作').click();assert.deepEqual(clone(actions(e)[1].options.body),body);
 e.ack(actions(e)[1],packet(after,{supply,replayed:true}));await settle();
 assert.match(e.get('.ak-supply-info').textContent,/剩余 3 个/);
 assert.equal(e.button('领取塑型枕'),undefined);
 e.button('精力补给').click();assert.equal(e.button('查看'+name),undefined);
 e.button('我持有的').click();e.button('查看'+name).click();
 assert.doesNotMatch(e.get('.ak-supply-info').textContent,/密令兑换/);
 e.button('去行囊').click();assert.equal(e.messages[0].data.view,'pack');assert.equal(actions(e).length,2);
});

test('女巫扫把 · 查看和取消不扣料，断线、错配方和旧回执重试同一笔',async()=>{
 const {kuntaCatalog}=await import('../server/kunta-catalog.mjs');
 const catalog=kuntaCatalog(),dto=await canonical(),itemId='local:witch-broom';
 dto.relicStock={'64000001':5,'64000002':1};dto.forgedWeapons=[];
 const e=setup({search:'?view=bag',scene:'tower1F',hash:'#weapon-broom'});
 await e.boot(packet(dto),{catalog});
 assert.match(e.get('.ak-recipe').textContent,/女巫扫把/);
 assert.equal(e.all('.ak-pattern').length,8);
 e.button('合成武器').click();e.button('取消').click();assert.equal(actions(e).length,0);
 e.button('合成武器').click();e.button('确认扣料合成').click();
 const req=actions(e)[0],body=clone(req.options.body);
 assert.equal(body.action,'craftWeapon');assert.equal(body.itemId,itemId);assert.equal(body.confirmed,true);
 assert.equal(body.instanceId,null);assert.equal(body.expectedRevision,dto.revision);
 req.reject(Error('中断'));await settle();
 const next=clone(dto),instanceId='new-witch-instance-1';
 next.bag.push({...catalog.items.find(i=>i.itemId===itemId),instanceId,equippedSlot:null});
 next.revision++;next.forgedWeapons=[itemId];next.relicStock={'64000001':3,'64000002':0};
 const crafted={itemId,instanceId,reforged:false,costs:[['64000001',2],['64000002',1]],scene:body.scene,server:body.server};
 for(const patch of [{reforged:true},{scene:'1'},{costs:[]},{itemId:'relic:61020008'},{instanceId:'wrong'},{server:0},{}]){
  e.button('重试刚才的操作').click();
  const retry=actions(e).at(-1);assert.deepEqual(clone(retry.options.body),body);
  e.ack(retry,packet(next,{crafted:{...crafted,...patch},replayed:true}));await settle();
 }
 assert.ok(e.button('查看装备'));assert.equal(e.button('合成武器'),undefined);
 e.button('查看武器勋章').click();
 assert.equal(e.messages.at(-1).data.destination,'weapon');
 assert.equal(e.saveAccess,0);
});
