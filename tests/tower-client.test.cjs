const test=require('node:test'),assert=require('node:assert/strict');
const {clone,settle,avatar,ids,canonical,packet,catalog,battle,receipt,setup,dom}=require('./helpers/tower-client-fixture.cjs');
const actions=e=>e.requests.filter(req=>req.options.method==='POST');
const reads=e=>e.requests.filter(req=>req.url==='/api/kunta');
const findButton=(e,expression)=>e.all('button').find(button=>expression.test(button.textContent)||expression.test(button.getAttribute('aria-label')||''));
const requireButton=(e,expression)=>{const button=findButton(e,expression);assert.ok(button,'Missing control '+expression+' in '+e.app.textContent);return button;};
const startControl=/^战斗$/;
const start=e=>requireButton(e,startControl).click();
const bambooControl=e=>e.get('.tw-panel').querySelectorAll('button').find(button=>button.textContent==='修炼竹剑');
const nonce=body=>assert.match(body.requestId,/^[A-Za-z0-9_-]{8,80}$/);
async function refresh(e,value){const pending=e.api.refresh(),req=e.requests.at(-1);assert.equal(req.url,'/api/kunta');e.ack(req,value);await pending;await settle();return req;}
async function active(e,{targetId=1000,patch={},revision=4}={}){const dto=await canonical({revision}),b=await battle(dto,targetId,patch);await e.boot(packet({...dto,tower:b,busy:true}));return b;}
const preservedWorld=e=>({coins:e.profile.coins,bankCoins:e.profile.bankCoins,inventory:clone(e.profile.inventory),progress:clone(e.profile.progress)});

test('each source target remains fixed while authority supplies owned equipment and current stats',async()=>{
 const expected=[[1000,2],[1001,4],[1002,6],[1003,8],[1004,10]];
 for(const [targetId,level]of expected){const dto=await canonical(),e=setup({search:'?target='+targetId});await e.boot(packet(dto));assert.equal(e.api.targetId,targetId);assert.equal(e.api.state.account,'1234567');assert.equal(e.api.state.level,1);assert.equal(e.api.state.loadout.weapon.instanceId,ids[0]);assert.equal(e.api.state.loadout.talisman.instanceId,ids[1]);assert.match(e.app.textContent,new RegExp('Lv\\.?\\s*'+level));assert.doesNotMatch(e.app.textContent,/999999|unowned-counterfeit/);assert.equal(e.get('.tw-slots').querySelectorAll('button').length,12);assert.equal(e.all('.tw-main-slot').length,2);assert.equal(actions(e).length,0);assert.equal(e.saveAccess,0);assert.ok(e.requests.every(req=>req.options.adoptProfile===false));}
});

test('an accepted typed Lv2 win forwards only the backend mission revision hint without client progress or chapter completion',async()=>{
 const e=setup(),b=await active(e),world=preservedWorld(e);requireButton(e,/^武器攻击$/).click();const req=actions(e)[0],ended={...b,turn:1,status:'won',enemyHp:0,qualified:true,endedAt:100400};ended.receipt=receipt(ended);e.ack(req,packet(await canonical({revision:5,tower:ended}),{yinweiMissionsUpdated:{account:'1234567',revision:9},replayed:true}));await settle();assert.deepEqual(e.messages.map(row=>row.data),[{type:'box-world:yinwei-missions-updated',account:'1234567',revision:9}]);assert.equal(e.messages[0].origin,'http://localhost:3210');assert.equal(e.api.state.tower.status,'won');assert.equal(e.api.state.chapterCount,0);assert.equal(e.api.state.xp,0);assert.deepEqual(preservedWorld(e),world);assert.equal(actions(e).length,1);assert.ok(e.requests.every(req=>!req.url.includes('/missions')));assert.equal(e.saveAccess,0);
});
test('missing or foreign hints, non-Lv2 targets and unqualified or invalid receipts cannot announce mission progress',async()=>{
 for(const row of [
  {hint:undefined},{hint:{account:'8888888',revision:9}},{hint:{account:'1234567',revision:'9'}},{targetId:1001,hint:{account:'1234567',revision:9}},{qualified:false,hint:{account:'1234567',revision:9}},{receiptPatch:{kind:'kuntaPractice'},hint:{account:'1234567',revision:9}},{depart:true,hint:{account:'1234567',revision:9}}
 ]){const targetId=row.targetId||1000,e=setup({search:'?target='+targetId}),b=await active(e,{targetId});requireButton(e,/^武器攻击$/).click();const req=actions(e)[0],ended={...b,turn:1,status:'won',enemyHp:0,qualified:row.qualified!==false,endedAt:100400};ended.receipt=receipt(ended,row.receiptPatch||{});if(row.depart)e.update({scene:'towerHall'});e.ack(req,packet(await canonical({revision:5,tower:ended}),{yinweiMissionsUpdated:row.hint}));await settle();assert.equal(e.messages.length,0,JSON.stringify(row));assert.equal(e.saveAccess,0);assert.equal(actions(e).length,1);}
});

test('missing, duplicate, malformed and out-of-directory URL targets cannot create a battle',async()=>{
 for(const search of ['', '?target=999','?target=1005','?target=1000&target=1001','?target=1e3','?target=1000.0','?target=-1000','?target=1000%2F..','?targetId=1000']){const e=setup({search});await e.boot(packet(await canonical()));assert.ok(e.api.targetId===null||e.api.targetId===undefined,search);const button=findButton(e,startControl);if(button){assert.equal(button.disabled,true,search);button.click();}assert.equal(actions(e).length,0,search);assert.equal(e.saveAccess,0,search);}
});

test('catalog target identity must agree with the fixed source directory before preparation can start',async()=>{
 for(const patch of [{receiverId:1001},{level:20},{floor:2},{scene:'meditationRoom'},{fightType:1},{yinweiBagType:1}]){const cat=await catalog();Object.assign(cat.tower.targets.find(target=>target.targetId===1000),patch);const e=setup();await e.boot(packet(await canonical()),{catalog:cat});const button=findButton(e,startControl);if(button){assert.equal(button.disabled,true,JSON.stringify(patch));button.click();}assert.equal(actions(e).length,0,JSON.stringify(patch));assert.match(e.app.textContent,/来源|核对|目标|读取|匹配/);}
});

test('equipment actions identify one server-owned item and canonical revision, with no optimistic equip',async()=>{
 const dto=await canonical(),e=setup();await e.boot(packet(dto));requireButton(e,/^主武器：/).click();const bamboo=bambooControl(e);assert.ok(bamboo);bamboo.click();requireButton(e,/^装备主武器$/).click();const req=actions(e)[0],body=clone(req.options.body);nonce(body);assert.deepEqual(Object.keys(body).sort(),['action','expectedRevision','instanceId','requestId','slot']);assert.equal(body.action,'equip');assert.equal(body.slot,'weapon');assert.equal(body.instanceId,ids[4]);assert.equal(body.expectedRevision,3);assert.equal(e.api.state.loadout.weapon.instanceId,ids[0]);
 const updated=await canonical({revision:4,loadout:{weapon:ids[4],talisman:ids[1],auxiliary:Array(12).fill(null)}});e.ack(req,packet(updated));await settle();assert.equal(e.api.state.loadout.weapon.instanceId,ids[4]);assert.equal(e.api.state.stats.total.strength,8);assert.equal(e.saveAccess,0);
});

test('start freezes the selected target through a revision and nonce, never client enemy or equipment claims',async()=>{
 const dto=await canonical(),e=setup({search:'?target=1001'});await e.boot(packet(dto));const world=preservedWorld(e),button=requireButton(e,startControl);button.click();button.click();assert.equal(actions(e).length,1);const req=actions(e)[0],body=clone(req.options.body);nonce(body);assert.deepEqual(Object.keys(body).sort(),['action','expectedRevision','requestId','targetId']);assert.deepEqual({...body,requestId:null},{action:'startTower',targetId:1001,expectedRevision:3,requestId:null});assert.equal(e.api.state.tower,null);
 const b=await battle(dto,1001);e.ack(req,packet(await canonical({revision:4,tower:b,busy:true})));await settle();assert.equal(e.api.state.tower.target.targetId,1001);assert.deepEqual(e.api.state.tower.ownedLoadout,dto.loadout);assert.deepEqual(e.api.state.tower.combat,dto.combat);assert.deepEqual(preservedWorld(e),world);assert.equal(e.saveAccess,0);
});

test('turn and abandonment use the server battle id, fixed target and current turn without local HP changes',async()=>{
 const e=setup(),b=await active(e,{patch:{nextTurnAt:100400}});assert.equal(requireButton(e,/^武器攻击$/).disabled,true);assert.equal(e.timerCount,1);e.advance(420);await settle();assert.equal(requireButton(e,/^武器攻击$/).disabled,false);requireButton(e,/^武器攻击$/).click();const req=actions(e)[0],body=clone(req.options.body);nonce(body);assert.deepEqual(Object.keys(body).sort(),['action','battleId','move','requestId','targetId','turn']);assert.equal(body.action,'towerTurn');assert.equal(body.battleId,b.id);assert.equal(body.targetId,1000);assert.equal(body.turn,0);assert.equal(body.move,'attack');assert.equal(e.api.state.tower.enemyHp,b.enemyHp);
 const next={...b,turn:1,enemyHp:12,playerHp:55,nextTurnAt:100820,attacks:1};e.ack(req,packet(await canonical({revision:5,tower:next,busy:true}),{serverTime:100420}));await settle();assert.equal(e.api.state.tower.enemyHp,12);assert.equal(e.api.state.tower.playerHp,55);requireButton(e,/^返回塔层$/).click();const abandon=clone(actions(e)[1].options.body);assert.deepEqual(Object.keys(abandon).sort(),['action','battleId','requestId','targetId']);assert.equal(abandon.action,'abandonTower');assert.equal(abandon.targetId,1000);assert.equal(abandon.battleId,b.id);assert.equal(e.messages.length,0);const ended={...next,status:'abandoned',endedAt:100500};ended.receipt=receipt(ended);e.ack(actions(e)[1],packet(await canonical({revision:6,tower:ended})));await settle();assert.equal(e.api.state,null);assert.deepEqual(e.messages.map(row=>row.data),[{type:'box-world-close-game'}]);assert.equal(e.saveAccess,0);
});

test('an uncertain request retries identical claims and nonce while alternate writes and returns are blocked',async()=>{
 const e=setup();await e.boot(packet(await canonical()));start(e);const first=actions(e)[0],body=clone(first.options.body);first.reject(Error('网络断开，结果未知'));await settle();const retry=requireButton(e,/^重试刚才的操作$/);const startButton=findButton(e,startControl);if(startButton){assert.equal(startButton.disabled,true);startButton.click();}const back=findButton(e,/^返回塔层$/);if(back){assert.equal(back.disabled,true);back.click();}assert.equal(actions(e).length,1);assert.equal(e.messages.length,0);retry.click();assert.equal(actions(e).length,2);assert.deepEqual(clone(actions(e)[1].options.body),body);
 const dto=await canonical({revision:4}),b=await battle(dto);e.ack(actions(e)[1],packet({...dto,tower:b,busy:true},{replayed:true}));await settle();assert.equal(findButton(e,/^重试刚才的操作$/),undefined);assert.equal(e.api.state.tower.id,b.id);assert.equal(e.saveAccess,0);
});

test('a definite conflict does not retain a stale nonce and resubmission uses refreshed authority revision',async()=>{
 const e=setup();await e.boot(packet(await canonical()));start(e);const first=actions(e)[0];first.reject(Object.assign(Error('昆塔状态已经变化，请刷新'),{status:409,code:'KUNTA_REVISION'}));await settle();assert.equal(findButton(e,/^重试刚才的操作$/),undefined);let req=e.requests.at(-1);if(req.url!=='/api/kunta'){requireButton(e,/^重新读取$/).click();req=e.requests.at(-1);}assert.equal(req.url,'/api/kunta');e.ack(req,packet(await canonical({revision:12})));await settle();start(e);const next=clone(actions(e).at(-1).options.body);assert.equal(next.expectedRevision,12);assert.notEqual(next.requestId,first.options.body.requestId);assert.equal(e.saveAccess,0);
});

test('scope departure invalidates pending writes, timers, stale controls and late replies',async()=>{
 const triggers={account:e=>e.update({account:'8888888'}),server:e=>e.update({server:2}),scene:e=>e.update({scene:'towerHall'}),sceneEvent:e=>e.emit('box:scenechanged',{id:'towerHall'}),logout:e=>e.emit('box:logout'),hostPagehide:e=>e.emit('pagehide'),framePagehide:e=>e.context.emit('pagehide')};
 for(const [label,leave]of Object.entries(triggers)){const e=setup(),b=await active(e,{patch:{nextTurnAt:100400}}),stale=requireButton(e,/^返回塔层$/);stale.click();const req=actions(e)[0],drawCount=e.draws.length;leave(e);assert.equal(e.api.state,null,label);assert.equal(e.app.children.length,0,label);assert.equal(e.timerCount,0,label);stale.emit('click');e.ack(req,packet(await canonical({revision:40,tower:{...b,status:'won',enemyHp:0}})));await settle();assert.equal(e.app.children.length,0,label);assert.equal(e.draws.length,drawCount,label);assert.equal(actions(e).length,1,label);assert.equal(e.saveAccess,0,label);}
});

test('departure during bootstrap rejects late catalog and public artwork before authenticated projection',async()=>{
 for(const patch of [{account:'8888888'},{server:2},{scene:'towerHall'}]){const e=setup();await settle();const before=e.requests.length;e.update(patch);await e.boot(packet(await canonical()),{user:{account:'1234567',name:'过期盒子',kuntaAppearance:{...avatar,boxColor:'#fedcba'}}});assert.equal(e.app.children.length,0);assert.equal(e.draws.length,0);assert.equal(reads(e).length,0);assert.equal(e.requests.length,before);assert.equal(actions(e).length,0);}
});

test('foreign, malformed and older snapshots cannot change gear, target or supplied appearance',async()=>{
 const e=setup();await e.boot(packet(await canonical()));await refresh(e,packet(await canonical({account:'8888888',revision:20,totalXp:125})));assert.equal(e.api.state.revision,3);assert.equal(e.api.targetId,1000);
 await refresh(e,packet(await canonical({revision:1,totalXp:125})));assert.equal(e.api.state.revision,3);assert.equal(e.api.state.level,1);await refresh(e,packet(await canonical({revision:30,totalXp:125}),{serverTime:'untrusted'}));assert.equal(e.api.state.revision,3);assert.equal(e.saveAccess,0);
});

test('another target is only resumed by explicit user choice and keeps its saved battle and target ids',async()=>{
 const e=setup({search:'?target=1000'}),dto=await canonical({revision:4}),other=await battle(dto,1001);await e.boot(packet({...dto,tower:other,busy:true}));assert.equal(e.api.targetId,1000);const attack=findButton(e,/^武器攻击$/);if(attack){assert.equal(attack.disabled,true);attack.click();}const begin=findButton(e,startControl);if(begin){assert.equal(begin.disabled,true);begin.click();}assert.equal(actions(e).length,0);assert.match(e.app.textContent,/当前战斗|结束后再挑战|Lv4/);requireButton(e,/^继续当前战斗$/).click();assert.equal(e.api.targetId,1001);assert.equal(e.api.state.tower.id,other.id);assert.equal(actions(e).length,0);assert.ok(findButton(e,/^继续战斗$/));requireButton(e,/^武器攻击$/).click();assert.equal(actions(e)[0].options.body.targetId,1001);assert.equal(actions(e)[0].options.body.battleId,other.id);assert.equal(actions(e)[0].options.body.turn,other.turn);assert.equal(e.saveAccess,0);
});

test('accepted tower settlement comes from one typed matching server receipt and cannot itself grant world or mission credit',async()=>{
 const dto=await canonical({revision:6,totalXp:75}),b=await battle(dto,1000,{status:'won',enemyHp:0,attacks:4,endedAt:100400,qualified:true});b.receipt=receipt(b);b.growth={kind:'kuntaTowerSettlement',xpAdded:0,worldCoins:0,itemsGranted:[]};const e=setup(),world=preservedWorld(e);await e.boot(packet({...dto,tower:b},{growth:{xpAdded:999999,worldCoins:999999,itemsGranted:[{name:'伪奖励'}]}}));assert.equal(e.api.state.xp,75);assert.equal(e.api.state.chapterCount,0);requireButton(e,/^查看上次结果$/).click();assert.match(e.app.textContent,/胜利|获胜/);assert.doesNotMatch(e.app.textContent,/999999|伪奖励/);assert.equal(actions(e).length,0);await refresh(e,packet({...dto,tower:b}));assert.equal(e.api.state.xp,75);assert.equal(e.api.state.chapterCount,0);assert.deepEqual(preservedWorld(e),world);assert.equal(e.saveAccess,0);assert.ok(e.requests.every(req=>!req.url.includes('/missions')&&!req.url.includes('/coin')));
});

test('a foreign-kind, mismatched or unverifiable nonzero-reward receipt is not accepted as tower settlement',async()=>{
 for(const patch of [{kind:'kuntaPractice'},{id:''},{battleId:'foreign-battle-id'},{targetId:1001},{floor:2},{returnScene:'coffeeroom'},{outcome:'lost'},{xpAdded:25},{worldCoins:50},{economicReward:{coins:0}},{itemsGranted:[{itemId:'local:bamboo'}]}]){const e=setup(),dto=await canonical({revision:6}),b=await battle(dto,1000,{status:'won',enemyHp:0,endedAt:100400,qualified:true});b.receipt=receipt(b,patch);await e.boot(packet({...dto,tower:b}));assert.equal(e.api.state,null,JSON.stringify(patch));assert.equal(findButton(e,/^查看上次结果$/),undefined);assert.doesNotMatch(e.app.textContent,/战斗胜利|本场记录已由服务器保存|获得经验 25|获得盒币 50/);assert.equal(actions(e).length,0);assert.equal(e.saveAccess,0);}
});

test('return and close send only a local close signal for the current floor and invalidate the projection',async()=>{
 const e=setup({search:'?target=1000&returnScene=coffeeroom&scene=https%3A%2F%2Fevil.invalid'});await e.boot(packet(await canonical()));requireButton(e,/^返回塔层$/).click();assert.equal(e.api.state,null);assert.equal(e.app.children.length,0);assert.equal(e.timerCount,0);assert.equal(e.messages.length,1);assert.equal(e.messages[0].origin,'http://localhost:3210');assert.deepEqual(e.messages[0].data,{type:'box-world-close-game'});assert.equal(e.replacements.length,0);assert.equal(actions(e).length,0);
});

test('unavailable secure nonces fail locally while cryptographic bytes are sufficient for exact scoped requests',async()=>{
 const denied=setup({nonceUnavailable:true});await denied.boot(packet(await canonical()));start(denied);await settle();assert.equal(actions(denied).length,0);assert.match(denied.app.textContent,/安全|操作编号|HTTPS/);const allowed=setup({secureRandomOnly:true});await allowed.boot(packet(await canonical()));start(allowed);assert.equal(actions(allowed).length,1);nonce(actions(allowed)[0].options.body);assert.equal(actions(allowed)[0].options.body.action,'startTower');assert.equal(allowed.saveAccess,0);
});

test('a start response for a different monster or frozen scope cannot authorize a wrong-target turn',async()=>{
 for(const patch of [{targetId:1001},{server:2},{scene:'meditationRoom'},{returnScene:'coffeeroom'}]){const e=setup(),dto=await canonical();await e.boot(packet(dto));start(e);const b=await battle(dto,patch.targetId||1000,patch.targetId?{}:patch);e.ack(actions(e)[0],packet(await canonical({revision:4,tower:b,busy:true})));await settle();assert.equal(e.api.targetId,1000);const attack=findButton(e,/^武器攻击$/);if(attack){assert.equal(attack.disabled,true,JSON.stringify(patch));attack.click();}assert.equal(actions(e).length,1,JSON.stringify(patch));assert.equal(e.saveAccess,0);}
});

test('a committed revision hint during initial read prevents stale gear drawing and coalesces one fresh read',async()=>{
 const e=setup();await settle();for(const req of e.requests){if(req.url.startsWith('/api/players/'))e.ack(req,{user:{account:'1234567',name:'服务器盒子',kuntaAppearance:avatar}});else if(req.url==='/api/kunta/catalog')e.ack(req,await catalog());}await settle();const initial=reads(e)[0];assert.ok(initial);e.emit('box:kunta-updated',{type:'kunta-updated',account:'1234567',revision:4});e.emit('box:kunta-updated',{type:'kunta-updated',account:'1234567',revision:4});assert.equal(reads(e).length,1);const old=await canonical({revision:3});old.avatar={...avatar,boxColor:'#fedcba'};e.ack(initial,packet(old));await settle();assert.equal(e.api.state,null);assert.equal(reads(e).length,2);assert.ok(e.draws.every(draw=>draw.value.boxColor!=='#fedcba'));e.ack(reads(e)[1],packet(await canonical({revision:4})));await settle();assert.equal(e.api.state.revision,4);assert.equal(reads(e).length,2);assert.equal(actions(e).length,0);assert.equal(e.saveAccess,0);
});

test('detached equipment controls cannot resubmit an old item or old revision after canonical redraw',async()=>{
 const e=setup();await e.boot(packet(await canonical()));requireButton(e,/^主武器：/).click();bambooControl(e).click();const stale=requireButton(e,/^装备主武器$/);stale.click();const req=actions(e)[0];e.ack(req,packet(await canonical({revision:4,loadout:{weapon:ids[4],talisman:ids[1],auxiliary:Array(12).fill(null)}})));await settle();stale.emit('click');assert.equal(actions(e).length,1);assert.equal(e.api.state.revision,4);assert.equal(e.api.state.loadout.weapon.instanceId,ids[4]);assert.equal(e.saveAccess,0);
});

test('confirmed start displays a countdown and automatically submits exact server turns without computing damage',async()=>{
 const dto=await canonical(),e=setup();await e.boot(packet(dto));start(e);const b=await battle(dto);e.ack(actions(e)[0],packet(await canonical({revision:4,tower:b,busy:true})));await settle();assert.equal(e.get('.tw-countdown')?.textContent,'3');assert.equal(e.api.state.tower.enemyHp,16);assert.equal(actions(e).length,1);
 for(const count of ['2','1']){e.advance(1000);await settle();assert.equal(e.get('.tw-countdown')?.textContent,count);assert.equal(actions(e).length,1);}e.advance(1000);await settle();assert.equal(e.get('.tw-countdown'),null);e.advance(1500);await settle();assert.equal(actions(e).length,2);const turn=clone(actions(e)[1].options.body);assert.equal(turn.action,'towerTurn');assert.equal(turn.battleId,b.id);assert.equal(turn.targetId,1000);assert.equal(turn.turn,0);assert.equal(turn.move,'attack');assert.equal(e.api.state.tower.enemyHp,16);assert.equal(e.api.state.tower.playerHp,b.playerHp);
 e.ack(actions(e)[1],packet(await canonical({revision:5,tower:{...b,turn:1,enemyHp:12,playerHp:55,attacks:1,nextTurnAt:100800},busy:true}),{serverTime:e.now}));await settle();assert.equal(e.api.state.tower.enemyHp,12);assert.equal(e.api.state.tower.playerHp,55);requireButton(e,/^暂停$/).click();assert.equal(e.timerCount,0);e.advance(5000);await settle();assert.equal(actions(e).length,2);assert.equal(e.api.state.tower.enemyHp,12);assert.equal(e.saveAccess,0);
});

test('abandon acknowledgement must close a settled matching battle rather than a still-active snapshot',async()=>{
 const e=setup(),b=await active(e);requireButton(e,/^返回塔层$/).click();const req=actions(e)[0];e.ack(req,packet(await canonical({revision:5,tower:b,busy:true})));await settle();assert.equal(e.messages.length,0);assert.ok(e.app.children.length);assert.equal(e.api.state?.tower.status,'active');assert.match(e.app.textContent,/核对|确认|结束|同步|读取/);assert.equal(e.saveAccess,0);
});

test('a terminal status without typed receipt cannot display saved victory or be accepted as settlement',async()=>{
 const e=setup(),dto=await canonical({revision:6}),b=await battle(dto,1000,{status:'won',enemyHp:0,attacks:4,endedAt:100400,qualified:true,receipt:null});await e.boot(packet({...dto,tower:b}));const history=findButton(e,/^查看上次结果$/);if(history)history.click();assert.doesNotMatch(e.app.textContent,/战斗胜利|本场记录已由服务器保存/);assert.ok(!e.api.state?.tower||e.api.state.tower.status==='active');assert.equal(actions(e).length,0);assert.equal(e.saveAccess,0);
});

test('initial preparation requires the current owned public tower scene before any authority request',async()=>{
 for(const profilePatch of [{scene:'towerHall'},{scene:'tower1F',visitOwner:'8888888'},{scene:'tower1F',visitTeamId:'foreign-team'}]){const e=setup({profilePatch});await e.boot(packet(await canonical()));assert.equal(e.requests.length,0,JSON.stringify(profilePatch));assert.equal(e.api.state,null);assert.equal(findButton(e,startControl),undefined);assert.equal(e.timerCount,0);assert.match(e.app.textContent,/使命之塔内/);assert.equal(e.saveAccess,0);}
});

test('repeated automatic resume, pause and authoritative redraw retain one timer and one pending turn',async()=>{
 const e=setup(),b=await active(e);for(let i=0;i<3;i++){requireButton(e,/^继续战斗$/).click();assert.equal(e.timerCount,1);requireButton(e,/^暂停$/).click();assert.equal(e.timerCount,0);}e.advance(5000);await settle();assert.equal(actions(e).length,0);
 requireButton(e,/^继续战斗$/).click();const pending=e.api.refresh(),read=reads(e).at(-1);assert.equal(e.timerCount,0);e.ack(read,packet(await canonical({revision:5,tower:b,busy:true}),{serverTime:e.now}));await pending;await settle();assert.equal(e.timerCount,1);e.advance(1500);await settle();assert.equal(actions(e).length,1);assert.equal(e.timerCount,0);const turn=actions(e)[0],count=e.requests.length;await e.api.refresh();e.advance(6000);await settle();assert.equal(e.requests.length,count);assert.equal(actions(e).length,1);assert.equal(e.api.state.tower.turn,0);
 e.ack(turn,packet(await canonical({revision:6,tower:{...b,turn:1,attacks:1,enemyHp:12,playerHp:55,nextTurnAt:e.now},busy:true}),{serverTime:e.now}));await settle();assert.equal(e.timerCount,1);assert.equal(e.api.state.tower.turn,1);requireButton(e,/^暂停$/).click();assert.equal(e.timerCount,0);e.advance(6000);await settle();assert.equal(actions(e).length,1);assert.equal(e.saveAccess,0);
});

test('hiding the document pauses countdown and pending automatic turns until an explicit resume',async()=>{
 const dto=await canonical(),e=setup();await e.boot(packet(dto));start(e);const b=await battle(dto);e.ack(actions(e)[0],packet(await canonical({revision:4,tower:b,busy:true})));await settle();assert.equal(e.get('.tw-countdown')?.textContent,'3');e.document.hidden=true;e.document.emit('visibilitychange');assert.equal(e.get('.tw-countdown'),null);assert.equal(e.timerCount,0);assert.ok(findButton(e,/^继续战斗$/));e.document.hidden=false;e.document.emit('visibilitychange');e.advance(10000);await settle();assert.equal(actions(e).length,1);
 requireButton(e,/^继续战斗$/).click();e.advance(1500);await settle();assert.equal(actions(e).length,2);const turn=actions(e)[1];e.document.hidden=true;e.document.emit('visibilitychange');assert.equal(e.timerCount,0);assert.equal(e.api.state.tower.enemyHp,b.enemyHp);e.ack(turn,packet(await canonical({revision:5,tower:{...b,turn:1,attacks:1,enemyHp:12,playerHp:55,nextTurnAt:e.now},busy:true}),{serverTime:e.now}));await settle();assert.equal(e.api.state.tower.enemyHp,12);assert.equal(e.timerCount,0);assert.ok(findButton(e,/^继续战斗$/));e.document.hidden=false;e.document.emit('visibilitychange');e.advance(10000);await settle();assert.equal(actions(e).length,2);assert.equal(e.saveAccess,0);
});

test('automatic turn replies after page departure cannot repaint or schedule another turn',async()=>{
 for(const leave of [e=>e.context.emit('pagehide'),e=>e.emit('pagehide'),e=>e.update({scene:'towerHall'})]){const e=setup(),b=await active(e);requireButton(e,/^继续战斗$/).click();e.advance(1500);await settle();const pending=actions(e)[0];assert.ok(pending);assert.equal(pending.options.body.action,'towerTurn');const draws=e.draws.length;leave(e);assert.equal(e.api.state,null);assert.equal(e.timerCount,0);assert.equal(e.app.children.length,0);e.ack(pending,packet(await canonical({revision:50,tower:{...b,turn:1,attacks:1,enemyHp:12,playerHp:55,nextTurnAt:e.now},busy:true}),{serverTime:e.now}));await settle();e.advance(10000);await settle();assert.equal(e.api.state,null);assert.equal(e.app.children.length,0);assert.equal(e.draws.length,draws);assert.equal(e.timerCount,0);assert.equal(actions(e).length,1);assert.equal(e.messages.length,0);assert.equal(e.saveAccess,0);}
});

test('unowned, duplicated and inconsistent server equipment snapshots never authorize preparation',async()=>{
 const corruptions={duplicate:dto=>dto.bag.push(clone(dto.bag[0])),unowned:dto=>dto.loadout.weapon.instanceId='unowned-instance-uuid',wrongItem:dto=>dto.loadout.weapon.itemId='local:bamboo',wrongCombat:dto=>dto.combat.stats.total.strength++,wrongHp:dto=>dto.combat.maxHp++};
 for(const [label,corrupt]of Object.entries(corruptions)){const e=setup(),dto=clone(await canonical());corrupt(dto);await e.boot(packet(dto));assert.equal(e.api.state,null,label);assert.equal(findButton(e,startControl),undefined,label);assert.equal(e.draws.length,0,label);assert.equal(actions(e).length,0,label);assert.equal(e.saveAccess,0,label);}
});

test('a turn acknowledgement must match its saved battle and target before replacement or continuation',async()=>{
 for(const wrong of ['target','battle']){const e=setup(),b=await active(e);requireButton(e,/^武器攻击$/).click();const first=actions(e)[0],body=clone(first.options.body),alien=wrong==='target'?await battle(await canonical(),1001):{...b,id:'foreign-battle-id'};alien.turn=1;alien.enemyHp=1;alien.playerHp=1;e.ack(first,packet(await canonical({revision:5,tower:alien,busy:true})));await settle();assert.equal(e.api.state.tower.id,b.id,wrong);assert.equal(e.api.state.tower.target.targetId,1000,wrong);assert.equal(e.api.state.tower.enemyHp,b.enemyHp,wrong);assert.equal(e.api.state.tower.turn,0,wrong);assert.equal(e.timerCount,0,wrong);requireButton(e,/^重试刚才的操作$/).click();const next=actions(e)[1];assert.deepEqual(clone(next.options.body),body,wrong);e.ack(next,packet(await canonical({revision:5,tower:{...b,turn:1,enemyHp:12,playerHp:55,attacks:1,nextTurnAt:e.now},busy:true}),{serverTime:e.now}));await settle();assert.equal(e.api.state.tower.turn,1,wrong);assert.equal(e.api.state.tower.enemyHp,12,wrong);assert.equal(e.api.targetId,1000,wrong);assert.equal(e.saveAccess,0,wrong);}
});

test('a battle with an unowned frozen equipment instance cannot enter combat after confirmed start',async()=>{
 const e=setup(),dto=await canonical();await e.boot(packet(dto));start(e);const req=actions(e)[0],b=await battle(dto);b.ownedLoadout.weapon.instanceId='unowned-frozen-equipment';e.ack(req,packet(await canonical({revision:4,tower:b,busy:true})));await settle();assert.equal(e.api.state.tower,null);assert.equal(e.api.state.revision,3);assert.equal(findButton(e,/^武器攻击$/),undefined);assert.equal(e.timerCount,0);e.advance(10000);await settle();assert.equal(actions(e).length,1);assert.ok(findButton(e,/^重试刚才的操作$/));assert.equal(e.saveAccess,0);
});

test('source floor levels are permanent decorations and retain existing enemy hotspot routes',async()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),d=dom(),root=new d.Events(),calls=[];
 d.Element.prototype.appendChild=function(child){this.append(child);return child;};
 Object.defineProperty(d.Element.prototype,'classList',{get(){const element=this;return {add(...names){element.className=[...new Set([...element.className.split(/\s+/).filter(Boolean),...names])].join(' ');},remove(...names){element.className=element.className.split(/\s+/).filter(name=>!names.includes(name)).join(' ');},contains(name){return element.className.split(/\s+/).includes(name);}};}});
 Object.assign(root,{window:root,document:d.document,console,CustomEvent:class{constructor(type,values={}){this.type=type;Object.assign(this,values);}},setTimeout:()=>0,clearTimeout(){},dispatchEvent(event){return root.emit(event.type,event);}});
 const container=d.document.createElement('div');container.id='mapContainer';const picture=d.document.createElement('img');picture.id='mapPic';container.append(picture);d.document.body.append(container);
 for(const filename of ['local-scenes.js','local-scene-decorations.js'])vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/legacy',filename),'utf8'),root,{filename});
 root.BoxScenes.onHotspot((id,label,detail)=>calls.push({id,label,detail}));assert.equal(root.BoxScenes.load('tower1F',{immediate:true}),true);
 // Receiver IDs and levels come from inspected original 1007.xml, independent
 // of the renderer; keep this app test runnable without the outside SWF archive.
 const sourceLevels=new Map([[1000,2],[1001,4],[1002,6],[1003,8],[1004,10]]),cat=await catalog();assert.equal(cat.tower.targets.length,45);
 for(const target of cat.tower.targets.slice(0,5)){const hotspot=d.document.getElementById(target.elementId),label=hotspot.querySelector('.npcSceneName');assert.ok(label);assert.equal(label.textContent,target.name+' Lv'+sourceLevels.get(target.targetId));assert.equal(label.style.position,'absolute');assert.equal(label.style.pointerEvents,'none');assert.equal(label.style.whiteSpace,'nowrap');for(const key of ['position','left','top','width','height'])assert.equal(hotspot.style[key],undefined,'preserve existing hotspot CSS '+key);assert.equal(hotspot.getAttribute('aria-label'),label.textContent);assert.equal(hotspot.getAttribute('role'),'button');hotspot.click();assert.equal(calls.at(-1).id,target.elementId);assert.equal(calls.at(-1).detail.scene,'tower1F');assert.equal(calls.at(-1).detail.dialogue.name,target.name);assert.equal(calls.at(-1).label,label.textContent);if(target.targetId!==1004)assert.ok(hotspot.querySelector('.scene-decoration-tree-image'));}
 assert.equal(container.querySelectorAll('.npcSceneName').length,6,'five enemy levels plus unchanged trainer name');assert.equal(d.document.getElementById('trainer').querySelector('.npcSceneName').textContent,'小强训练师');assert.equal(d.document.getElementById('trainer').querySelector('.npcSceneName').style.position,undefined);root.BoxScenes.load('towerHall',{immediate:true});assert.equal(container.querySelectorAll('.npcSceneName').length,0);root.BoxScenes.load('tower1F',{immediate:true});assert.equal(container.querySelectorAll('.npcSceneName').length,6,'return renders one level per enemy without duplicate labels');
});

function finishWithPrize(b,won=true){
 b.status=won?'won':'lost';b.turn=won?4:7;b.attacks=b.turn;b.qualified=won;b.enemyHp=won?0:2;b.playerHp=won?36:0;
 const promotion=won?{from:{level:1,stamina:60,strength:6,agility:10},to:{level:2,stamina:64,strength:6,agility:10}}:null;
 const grant={prize:'awarded',xpAdded:won?104:0,worldCoins:won?15:93,ordersAdded:won?3:5,bandsAdded:won?1:2,economicReward:{coins:won?15:93},promotion};
 b.receipt=receipt(b,grant);b.receiptId=b.receipt.id;
 b.growth={...clone(b.receipt),kind:'kuntaTowerSettlement',receiptId:b.receiptId};
 return b;
}

test('server-confirmed rewards drive the result, growth comparison and private material tabs without new writes',async()=>{
 for(const won of [true,false]){
  const targetId=won?1000:1001,e=setup({search:'?target='+targetId});
  const b=finishWithPrize(await battle(await canonical(),targetId),won);
  const dto=await canonical({tower:b,totalXp:won?104:0,revision:5});
  dto.towerPrizes=[{targetId,outcome:b.status}];dto.dojo={energy:93,bands:won?1:2,mud:0};dto.secretOrders=b.receipt.ordersAdded;
  await e.boot(packet(dto));const doc=e.app.textContent;
  assert.match(doc,won?/属性 木力量 9敏捷 4/:/属性 火力量 9敏捷 7/);assert.match(doc,won?/今日已领：胜/:/今日已领：负/);
  e.button('材料').click();assert.equal(e.get('.tw-material').title,'橡皮筋 × '+dto.dojo.bands);
  e.button('武器').click();assert.match(e.get('.tw-bag-item').title,/修炼木剑/);
  e.button('查看上次结果').click();
  assert.deepEqual(e.all('.tw-prize').map(n=>n.title),won?['经验 +104','橡皮筋 +1','盒币 +15','密令 +3']:['橡皮筋 +2','盒币 +93','密令 +5']);
  const title=e.get('.prize-board h2'),picture=title.querySelector('.tw-result-art');
  assert.equal(title.textContent,won?'战斗胜利':'战斗失败');
  assert.equal(picture.src,'assets/episode2/duel-result-r27/'+(won?'victory':'defeat')+'-title-v1.png');
  picture.emit('error');assert.equal(title.classList.contains('has-art'),false);
  picture.naturalWidth=1140;picture.emit('load');assert.equal(title.classList.contains('has-art'),true);
  if(won)assert.match(e.get('.tw-promoted').textContent,/等级：Lv1➜Lv2体力：60➜64/);
  else assert.equal(e.get('.tw-promoted'),null);
  assert.ok(e.button('知道了'));e.button('再次备战').click();assert.ok(e.button('战斗'));
  assert.equal(actions(e).length,0);
 }
});

test('an accepted final hit updates the parent wallet once; the KO drops are transient',async()=>{
 const e=setup({motion:true}),b=await active(e,{patch:{turn:3,attacks:3,enemyHp:4,playerHp:36}});
 const adopted=[];e.host.BoxAPI.adopt=p=>adopted.push(p.coins);
 e.button('武器攻击').click();
 const next=finishWithPrize(clone(b)),dto=await canonical({revision:5,totalXp:104,tower:next});
 e.ack(actions(e)[0],packet(dto,{profile:{...e.profile,coins:e.profile.coins+15,revision:89}}));await settle();
 assert.deepEqual(adopted,[2733]);assert.equal(e.all('.tw-drop').length,0);
 e.tick(1160);assert.equal(e.all('.tw-drop').length,3);assert.equal(e.get('.tw-result'),null);
 e.tick(1300);await settle();assert.equal(e.all('.tw-drop').length,0);assert.ok(e.get('.tw-promoted'));
 assert.equal(e.timerCount,0);assert.equal(actions(e).length,1);
});

test('tower account, ledger, rules, contents and totals must agree before painting a grant',async()=>{
 for(const corrupt of [
  b=>b.receiptId='wrong',b=>b.growth.receiptId='foreign',b=>b.growth.kind='practice',
  b=>b.growth.prize='daily-claimed',b=>b.receipt.ordersAdded++,b=>b.growth.economicReward.coins++,
  b=>b.receipt.promotion.to.stamina=999,b=>b.growth.promotion.from.level++,
  b=>b.receipt.worldCoins=b.growth.worldCoins=b.target.prizes.won.coins=999,
  b=>b.receipt.xpAdded=b.growth.xpAdded=105,b=>b.attacks=0,b=>b.enemyHp=6
 ]){
  const e=setup(),b=finishWithPrize(await battle(await canonical()));corrupt(b);
  await e.boot(packet(await canonical({totalXp:104,tower:b})));
  assert.equal(e.api.state,null);assert.equal(e.button('查看上次结果'),undefined);
  assert.equal(actions(e).length,0);
 }
});

test('塔战慢加载只递交一次，等到真实战场图片就绪才倒计时',async()=>{
 const dto=await canonical(),b=await battle(dto,1000),e=setup({holdBattleArt:true});
 await e.boot(packet(dto));const btn=requireButton(e,startControl);
 btn.click();btn.click();
 assert.equal(actions(e).length,1);
 e.tick(119);assert.equal(e.get('.kb-loading'),null);
 e.battleImages[1].onload();e.tick(1);
 const progress=()=>e.get('.kb-track').getAttribute('aria-valuenow');
 assert.equal(progress(),'25');
 assert.equal(e.get('.kb-percent').textContent,'25%');assert.equal(e.get('.tw-countdown'),null);
 e.ack(actions(e)[0],packet(await canonical({revision:4,tower:b,busy:true})));await settle();
 assert.equal(progress(),'50');
 e.battleImages[0].onload();assert.equal(progress(),'75');
 assert.match(e.battleImages[2].url,/arena-classroom-v1\.png$/);
 e.battleImages[2].onload();await settle();
 assert.equal(e.get('.kb-loading'),null);
 assert.equal(e.get('.tw-countdown').textContent,'3');assert.equal(actions(e).length,1);
});

test('塔战场地图失败或超时仍展示已确认的战斗，关闭后载入回调失效',async()=>{
 for(const mode of ['error','timeout','logout','hidden']){
  const dto=await canonical(),b=await battle(dto,1000),e=setup({holdBattleArt:true});
  await e.boot(packet(dto));start(e);
  e.tick(4500);assert.match(e.get('.kb-note').textContent,/等待战斗资料/);
  e.ack(actions(e)[0],packet(await canonical({revision:4,tower:b,busy:true})));await settle();
  const late=e.battleImages.at(-1).onload;
  if(mode==='logout')e.emit('box:logout');
  if(mode==='timeout')e.tick(3500);
  if(mode==='error')for(const image of e.battleImages)image.onerror();
  if(mode==='hidden'){e.document.hidden=true;e.document.emit('visibilitychange');}
  await settle();late();
  assert.equal(e.get('.kb-loading'),null);
  assert.equal(actions(e).length,1);
  if(mode==='logout'){assert.equal(e.get('.tw-combat-stage'),null);assert.equal(e.timerCount,0);}
  else{
   assert.equal(e.api.state.tower.id,b.id);
   assert.ok(e.get('.tw-combat-stage'));
   if(mode==='hidden'){assert.equal(e.get('.tw-countdown'),null);assert.ok(e.button('继续战斗'));}
  }
 }
});

test('升级提醒只跟随本框架的新塔战结算，等离开结果页才交给主场景',async()=>{
 for(const mode of ['fresh','replayed','noReceipt','again','previous']){
  const e=setup(),sent=[];
  e.host.BoxSocial={notifyTowerLevel(sender){
   assert.equal(sender.BoxTowerBattle,e.api);
   sent.push(sender.BoxTowerBattle.state.tower.receipt.id);
  }};
  const patch={turn:3,attacks:3,enemyHp:4,playerHp:36};
  const b=mode==='previous'?await battle(await canonical(),1000,patch):await active(e,{patch});
  const next=finishWithPrize(clone(b)),dto=await canonical({revision:5,totalXp:104,tower:next});
  if(mode==='previous'){
   await e.boot(packet(dto));e.button('查看上次结果').click();
  }else{
   e.button('武器攻击').click();
   e.ack(actions(e)[0],packet(dto,{growth:mode==='noReceipt'?null:next.growth,replayed:mode==='replayed'}));
   await settle();
  }
  if(mode==='again'){e.button('再次备战').click();e.button('查看上次结果').click();}
  assert.deepEqual(sent,[]);assert.ok(e.get('.tw-promoted'));
  const done=e.button('知道了');done.click();done.click();await settle();
  assert.deepEqual(sent,mode==='fresh'?[next.receiptId]:[]);
  assert.deepEqual(e.messages.map(m=>m.data),[{type:'box-world-close-game'}]);
  assert.equal(actions(e).length,mode==='previous'?0:1);
 }
});

test('all forty upper-floor URLs bind the scene and the local portrait, never an arbitrary art entry',async()=>{
 const cat=await catalog(),dto=await canonical();
 for(const t of cat.tower.targets.slice(5)){
  const e=setup({scene:t.scene,search:'?target='+t.targetId});await e.boot(packet(dto),{catalog:cat});
  assert.ok(e.get('.tw-title').getAttribute('aria-label').startsWith('使命之塔'+'〇一二三四五六七八九'[t.floor]+'层 · '));
  assert.equal(e.api.targetId,t.targetId);assert.ok(e.app.textContent.includes(t.name),e.app.textContent);
  assert.ok(e.all('img').some(img=>img.src==='/legacy/UI/tower/'+t.artKey+'.svg'));
  if(t.towerMask){
   const mask=e.get('.keeper-mask');
   assert.ok(mask.textContent.includes(t.towerMask.name));
   assert.ok(mask.textContent.includes('Lv'+t.towerMask.levelReq+' · '+t.towerMask.attribute));
   assert.equal(mask.textContent.includes('（本地）'),t.floor>=3);
  }else assert.equal(e.get('.keeper-mask'),null);
  start(e);assert.equal(actions(e)[0].options.body.targetId,t.targetId);
  e.api.close();
 }
 for(const patch of [{artKey:'invented'},{scene:'tower9F'},{level:13},{elementId:'treeM1'}]){
  const copy=clone(cat);Object.assign(copy.tower.targets[5],patch);
  const e=setup({scene:'tower2F',search:'?target=1005'});await e.boot(packet(dto),{catalog:copy});
  assert.equal(actions(e).length,0);assert.equal(reads(e).length,0);assert.match(e.app.textContent,/核对/);
 }
});
test('an active ninth floor challenge stays in the right room; a finished battle can be read after descent',async()=>{
 const dto=await canonical(),current=await battle(dto,1044);
 const e=setup({scene:'tower9F',search:'?target=1044'});await e.boot(packet({...dto,tower:current,busy:true}));
 assert.equal(e.api.state.tower.floor,9);assert.match(e.app.textContent,/白面赤狐/);
 const next=setup({scene:'tower2F',search:'?target=1005'});await next.boot(packet({...dto,tower:current,busy:true}));
 assert.equal(next.api.state,null);assert.equal(actions(next).length,0);
 current.status='scope-left';current.receipt=receipt(current);current.receiptId=current.receipt.id;
 const other=setup({scene:'tower2F',search:'?target=1005'});await other.boot(packet({...dto,tower:current}));
 assert.ok(other.api.state);requireButton(other,startControl);
});

test('tower receipt checks the supplied card identity, frozen effect, factor, and remaining uses before showing bonus totals',async()=>{
 for(const corrupt of [null,b=>b.card.factor=3,b=>b.card.itemId='60000019',b=>b.growth.cardUsed.left++,b=>b.receipt.cardUsed=null,b=>b.receipt.xpAdded=b.growth.xpAdded=500]){
  const e=setup(),b=finishWithPrize(await battle(await canonical()));
  b.card={itemId:'60000001',effect:'xp',factor:2,label:'双倍经验卡',used:true};
  for(const row of [b.receipt,b.growth]){row.cardUsed={itemId:b.card.itemId,left:0};row.xpAdded=208;}
  corrupt?.(b);await e.boot(packet(await canonical({totalXp:208,tower:b})));
  if(corrupt)assert.equal(e.api.state,null);
  else assert.equal(e.api.state.tower.receipt.xpAdded,208);
 }
});

test('团结圈圈 · 结算与战报必须对应同一场塔战、正确的等级差和开战赛段',async()=>{
 for(const change of ['valid','missing','other','lost','over','outside','disagreement','empty']){
  const e=setup(),won=change!=='lost';
  const b=finishWithPrize(await battle(await canonical(),won?1000:1001),won);
  b.startedAt=4*86400000;b.endedAt=b.startedAt+1600;
  const sports={itemId:'60013',source:b.id,kind:'tower',week:0,amount:40,total:60,plays:2};
  if(change==='other')sports.source='other-battle';
  if(change==='over')sports.amount=41;
  if(change==='outside')sports.week=1;
  if(change==='empty')sports.plays=0;
  b.receipt.sports=sports;b.growth.sports=clone(sports);
  if(change==='missing')delete b.receipt.sports;
  if(change==='disagreement')b.growth.sports.amount++;
  await e.boot(packet(await canonical({totalXp:won?104:0,tower:b})));
  if(change==='valid'){
   e.button('查看上次结果').click();assert.equal(e.get('.tw-rings').textContent,'团结圈圈 +40');
  }else{
   assert.equal(e.api.state,null);assert.equal(e.button('查看上次结果'),undefined);
   assert.equal(e.get('.tw-rings'),null);
  }
  assert.equal(actions(e).length,0);
 }
});


test('密使塔战 · 备战提示在到期或领过奖励后消失，双倍卡与三倍卡显示不同取舍',async()=>{
 for(const [factor,hint] of [[1,'胜利经验 ×2'],[2,'保留双倍卡'],[3,'三倍卡优先']]){
  const e=setup(),dto=await canonical();
  dto.towerEnvoyUntil=100250;
  if(factor>1)dto.supplies={active:{effect:'xp',factor,left:1,label:'经验卡'}};
  await e.boot(packet(dto));assert.match(e.get('.tw-envoy').textContent,new RegExp(hint));
  e.tick(251);assert.equal(e.get('.tw-envoy'),null);assert.equal(actions(e).length,0);
 }
 const e=setup(),dto=await canonical();
 dto.towerEnvoyUntil=100250;dto.towerPrizes=[{targetId:1000,outcome:'won'}];
 await e.boot(packet(dto));assert.equal(e.get('.tw-envoy'),null);
});

test('密使塔战 · 开局与结算两处的加成一致才显示双倍经验，不能沿用已过期资格',async()=>{
 const paid=async()=>{
  const b=finishWithPrize(await battle(await canonical(),1000,{envoyUntil:100100}));
  b.receipt.envoyXp=b.growth.envoyXp=2;b.receipt.xpAdded=b.growth.xpAdded=208;
  return b;
 };
 const e=setup(),won=await paid();
 await e.boot(packet(await canonical({tower:won,totalXp:208}),{serverTime:110000}));
 e.button('查看上次结果').click();
 assert.equal(e.get('.tw-envoy-xp').textContent,'密使经验 ×2');
 assert.equal(e.get('.tw-prize').title,'经验 +208');
 for(const corrupt of [
  b=>delete b.envoyUntil,b=>b.envoyUntil=b.startedAt,b=>delete b.growth.envoyXp,b=>b.receipt.envoyXp=3,
  b=>b.growth.xpAdded=b.receipt.xpAdded=209,b=>b.growth.xpAdded=b.receipt.xpAdded=104
 ]){
  const x=setup(),b=await paid();corrupt(b);
  await x.boot(packet(await canonical({tower:b,totalXp:208})));
  assert.equal(x.api.state,null);assert.equal(x.button('查看上次结果'),undefined);
 }
});

test('preparation shows the same cost and missing supplies for recorded encounters, regular mobs and keepers',async()=>{
 for(const [targetId,energy,secretOrders,charge,warning] of [
  [1000,4,0,'精力 −3（至少 5 点）','还差 1 点'],[1001,5,0,'精力 −3',''],
  [1003,7,0,'精力 −8','还差 1 点'],[1004,10,16,'精力 −10、密令 −20','还差 4 个'],
  [1044,9,100,'精力 −10、密令 −100','还差 1 点'],[1044,10,100,'精力 −10、密令 −100','']
 ]){
  const scene=targetId===1044?'tower9F':'tower1F',e=setup({scene,search:'?target='+targetId});
  await e.boot(packet({...await canonical(),dojo:{energy},secretOrders}));
  assert.ok(e.get('.tw-policy').textContent.includes(charge),charge);
  assert.equal(e.get('.tw-start').disabled,!!warning);
  if(warning){
   assert.ok(e.get('.tw-status').textContent.includes(warning));
   assert.ok(findButton(e,/重新读取/));start(e);assert.equal(actions(e).length,0);
  }else{
   start(e);assert.deepEqual(Object.keys(actions(e)[0].options.body).sort(),['action','expectedRevision','requestId','targetId']);
  }
 }
});

test('守层首胜的武器必须同时出现在个人回执、战斗记录与本人背包中，升级后旧回执仍可查看',async()=>{
 const hero=await canonical({totalXp:13875});
 const prize=(await catalog()).tower.targets[4].treasure;
 const owned={...prize,instanceId:'weapon-in-this-bag',equippedSlot:null};
 const b=await battle(hero,1004,{status:'won',attacks:6,turn:6,enemyHp:0,qualified:true});
 delete b.target.towerMask; // A weapon-only snapshot from batch 354.
 b.receipt=receipt(b,{prize:'awarded',treasure:'won',itemsGranted:[{itemId:owned.itemId,name:owned.name,instanceId:owned.instanceId}],
  worldCoins:200,ordersAdded:15,bandsAdded:6,economicReward:{coins:200}});
 b.receiptId=b.receipt.id;
 b.growth={...clone(b.receipt),kind:'kuntaTowerSettlement',receiptId:b.receiptId};
 const check=async(bag,patch=()=>{})=>{
  const e=setup({search:'?target=1004'}),dto=clone({...hero,secretOrders:0,bag:hero.bag.concat(bag),tower:b});patch(dto.tower);
  await e.boot(packet(dto));return e;
 };
 for(const item of [owned,{...owned,rank:1,name:owned.name+' +1'}]){
  const e=await check(item);
  assert.match(e.get('.preview').textContent,/绵羊枕头.*已收藏/);
  assert.equal(e.all('.tw-footer').length,1);assert.equal(e.get('.tw-footer').querySelectorAll('button').length,2);
  assert.ok(e.button('重新读取'));
  e.button('查看上次结果').click();
  assert.match(e.get('.found').textContent,/获得武器.*绵羊枕头/);assert.equal(actions(e).length,0);
 }
 assert.equal((await check([])).api.state,null);
 for(const patch of [
  row=>row.receipt.itemsGranted[0].instanceId='other',
  row=>row.growth.itemsGranted[0].itemId='tower:mace',
  row=>row.receipt.treasure='owned',
  row=>row.growth.itemsGranted.push(owned),
  row=>row.target.treasure.name='旧装备'
 ])assert.equal((await check(owned,patch)).api.state,null);
 const miss=await check([],row=>{
  for(const r of [row.receipt,row.growth]){r.treasure='miss';r.itemsGranted=[];}
 });
 miss.button('查看上次结果').click();assert.match(miss.get('.found').textContent,/明天再来/);
});

test('双份奖励逐件核对背包、回执及战斗记录，面具等级和属性取开战时的资料',async()=>{
 const hero=await canonical({totalXp:13875});
 const b=await battle(hero,1004,{status:'won',attacks:6,turn:6,enemyHp:0,qualified:true});
 const bag=[b.target.treasure,b.target.towerMask].map((item,i)=>({...item,instanceId:'bag-'+i,equippedSlot:null}));
 const itemsGranted=bag.map(({itemId,name,instanceId})=>({itemId,name,instanceId}));
 b.receipt=receipt(b,{prize:'awarded',treasure:'won',towerMask:'won',itemsGranted,worldCoins:200,ordersAdded:15,bandsAdded:6,economicReward:{coins:200}});
 b.receiptId=b.receipt.id;
 b.growth={...clone(b.receipt),kind:'kuntaTowerSettlement',receiptId:b.receiptId};
 const read=async(patch=()=>{})=>{
  const e=setup({search:'?target=1004'}),dto=clone({...hero,bag:hero.bag.concat(bag),tower:b});patch(dto.tower,dto.bag);
  await e.boot(packet(dto));return e;
 };
 const e=await read();
 assert.equal(e.all('.preview').length,2);
 assert.match(e.get('.keeper-mask').textContent,/护目金刚面具.*Lv10.*木/);
 e.button('查看上次结果').click();
 assert.equal(e.all('.found').length,2);
 assert.match(e.get('.keeper-mask').textContent,/护目金刚面具.*已获得/);
 for(const invalid of [
  (row,items)=>items.pop(),row=>row.target.towerMask.levelReq=1,row=>row.target.towerMask.attribute='水',
  row=>row.receipt.itemsGranted[1].instanceId='bag-0',row=>row.growth.itemsGranted[1].name='其他',
  row=>delete row.growth.towerMask,row=>row.receipt.itemsGranted.reverse(),row=>row.receipt.towerMask='miss'
 ])assert.equal((await read(invalid)).api.state,null);
 const single=await read((row,items)=>{
  items.splice(-2,1);
  for(const r of [row.receipt,row.growth]){r.itemsGranted.shift();r.treasure='miss';}
 });
 single.button('查看上次结果').click();assert.match(single.get('.found').textContent,/明天再来/);
});

test('新塔战的装备耐久要逐件核对开局、回执和战报，旧战报仍能查看',async()=>{
 for(const change of [
  b=>delete b.receipt.wear,b=>delete b.growth.wear,b=>b.receipt.wear[0].instanceId='another',
  b=>b.receipt.wear[0].after=0,b=>b.growth.wear[0].itemId='another',b=>b.receipt.wear[0].removed=true,
  b=>{b.growth.wear[0].before=b.receipt.wear[0].before=18;},
  b=>b.growth.wear.push(b.growth.wear[0])
 ]){
  const e=setup(),b=finishWithPrize(await battle(await canonical()));
  change(b);await e.boot(packet(await canonical({tower:b,totalXp:104,revision:5})));
  assert.equal(e.api.state,null);assert.equal(actions(e).length,0);
 }
 for(const frozen of [true,false]){
  const e=setup(),b=await battle(await canonical());
  if(frozen){delete b.ownedLoadout.weapon.maxDurability;delete b.ownedLoadout.weapon.durability;}
  finishWithPrize(b);
  await e.boot(packet(await canonical({tower:b,totalXp:104,revision:5})));
  assert.ok(e.api.state);e.button('查看上次结果').click();
  if(frozen)assert.equal(e.get('.tw-wear-result'),null);
  else assert.match(e.get('.tw-wear-result').textContent,/20 → 19/);
  assert.equal(actions(e).length,0);
 }
});

test('勇气之翼 · 使命之塔战报核对本局实际经验、赛段与来源，从得分返回第五季',async()=>{
 for(const patch of [null,s=>s.source='tower:other',s=>s.week=-2*86400000,s=>s.total=10.41,s=>s.amount=11,s=>s.kind='other']){
  const e=setup(),b=finishWithPrize(await battle(await canonical(),1000),true);
  b.startedAt=86400000;b.endedAt=b.startedAt+1600;
  const sports={week:0,itemId:'60015',kind:'rush',plays:1,source:'tower:'+b.id,amount:10.4,total:10.4};
  patch?.(sports);b.receipt.sports=sports;b.growth.sports=clone(sports);
  await e.boot(packet(await canonical({totalXp:104,tower:b})));
  if(patch){assert.equal(e.api.state,null);assert.equal(e.get('.tw-wings'),null);continue;}
  e.button('查看上次结果').click();
  const badge=e.get('.tw-wings');assert.match(badge.textContent,/勇气之翼 \+10\.4/);badge.click();
  const msg=e.messages.at(-1).data;
  assert.equal(msg.rule,'wing-board');assert.equal(msg.destination,'wings');assert.equal(msg.target.scene,'tower1F');
  assert.equal(actions(e).length,0);
 }
});

test('夏日塔战 · 备战时读取七月三小时或八月四小时，按服务器时钟更新，不主动开战',async()=>{
 for(const duration of [3,4]){
  const e=setup(),dto=await canonical(),start=5*3600000,end=start+duration*3600000;
  dto.battleHours={start,end,active:false};
  dto.supplies={active:{effect:'xp',factor:3,left:4,label:'三倍经验卡'}};
  await e.boot(packet(dto,{serverTime:start-30}));assert.equal(e.get('.tw-summer'),null);
  e.tick(30);assert.equal(e.get('.tw-summer').textContent,'夏日经验 ×613:00–'+(13+duration)+':00');
  e.tick(duration*3600000);assert.equal(e.get('.tw-summer'),null);assert.equal(actions(e).length,0);
  e.api.close();assert.equal(e.timerCount,0);
 }
});

test('双倍与三倍经验卡叠加 · 收据的开战时刻、实际经验、卡次及活动标记均需对应',async()=>{
 for(const change of [null,b=>b.summer.at++,b=>b.summer.end+=5,b=>delete b.summer,
  b=>delete b.receipt.summerXp,b=>b.growth.summerXp=3,b=>{b.receipt.xpAdded=b.growth.xpAdded=208;}]){
  const e=setup(),b=finishWithPrize(await battle(await canonical()));
  b.startedAt=5*3600000;b.endedAt=b.startedAt+1700;
  b.summer={start:b.startedAt,end:9*3600000,at:b.startedAt};
  b.card={itemId:'60000004',effect:'xp',factor:3,label:'三倍经验卡',used:true};
  for(const row of [b.receipt,b.growth]){
   row.cardUsed={itemId:b.card.itemId,left:0};row.summerXp=2;row.xpAdded=624;
  }
  change?.(b);
  await e.boot(packet(await canonical({totalXp:624,tower:b}),{serverTime:b.endedAt}));
  if(change){assert.equal(e.api.state,null);continue;}
  e.button('查看上次结果').click();
  assert.equal(e.get('.tw-summer-xp').textContent,'夏日经验 ×6');assert.equal(actions(e).length,0);
 }
});

test('夏日惊喜 · 备战查看当期累计，第三次首胜须与背包、奖励和活动时段相符，手动查看再装备',async()=>{
 const hero=await canonical({totalXp:13875});
 const startedAt=5*3600000,summer={start:startedAt,end:9*3600000,at:startedAt};
 const now=startedAt+2000;
 const offer={...hero,battleHours:{...summer,active:true},summerCase:{owned:false,wins:2,goal:3}};
 const trial=setup();await trial.boot(packet(offer,{serverTime:now}));
 assert.match(trial.get('.tw-case-offer').textContent,/夏日惊喜.*2\/3.*13–17/);
 const template=(await catalog()).items.find(row=>row.itemId==='relic:61020023');
 const item={...template,instanceId:'owned-case',equippedSlot:null};
 const b=await battle(hero,1000,{status:'won',turn:2,attacks:2,qualified:true,enemyHp:0,startedAt,summer:{...summer,caseStart:2}});
 b.receipt=receipt(b,{prize:'awarded',summerCase:{before:2,after:3},itemsGranted:[{itemId:item.itemId,instanceId:item.instanceId,name:item.name}],
  worldCoins:15,ordersAdded:3,bandsAdded:1,economicReward:{coins:15}});
 b.receiptId=b.receipt.id;b.growth={...clone(b.receipt),kind:'kuntaTowerSettlement',receiptId:b.receiptId};
 for(const change of [null,k=>k.bag.pop(),k=>k.summerCase.wins--,k=>k.tower.summer.caseStart--,k=>delete k.tower.summer,
  k=>delete k.tower.receipt.summerCase,k=>k.tower.growth.itemsGranted[0].instanceId='different',
  k=>k.tower.growth.summerCase.before=1,k=>k.tower.receipt.itemsGranted[0].name='其他']){
  const dto=clone({...hero,bag:hero.bag.concat(item),summerCase:{owned:true,wins:3,goal:3},tower:b});
  change?.(dto);
  const e=setup();await e.boot(packet(dto,{serverTime:now}));
  if(change){assert.equal(e.api.state,null);assert.equal(e.get('.tw-case-drop'),null);continue;}
  assert.equal(e.get('.tw-case-offer'),null);e.button('查看上次结果').click();
  assert.match(e.get('.tw-case-drop').textContent,/获得夏日惊喜/);
  e.button('查看法宝').click();assert.equal(actions(e).length,0);
  assert.match(e.get('.tw-panel').textContent,/首击另加 15–300/);
  e.button('装备主法宝').click();assert.equal(actions(e).length,1);
  const body=actions(e)[0].options.body;assert.equal(body.slot,'talisman');assert.equal(body.instanceId,item.instanceId);
 }
});

test('密令加倍 · 备战双时段各自刷新，满级可看密令，已领完不显示',async()=>{
 const start=Date.parse('2012-08-10T13:00:00+08:00'),end=start+14400000,ordersEnd=start+10800000;
 for(const mode of ['new','max','claimed']){
  const e=setup(),dto=await canonical({totalXp:mode==='max'?13875:0});
  if(mode==='claimed')dto.towerPrizes=['lost','won'].map(outcome=>({targetId:1000,outcome}));
  dto.battleHours={start,end,ordersEnd,active:false};
  await e.boot(packet(dto,{serverTime:start-40}));assert.equal(e.get('.tw-order-hours'),null);
  e.tick(40);assert.equal(!!e.get('.tw-summer'),mode==='new');
  assert.equal(!!e.get('.tw-order-hours'),mode!=='claimed');
  if(mode!=='claimed')assert.match(e.get('.tw-order-hours').textContent,/密令 ×2.*16:00/);
  e.tick(10800000);assert.equal(e.get('.tw-order-hours'),null);
  assert.equal(!!e.get('.tw-summer'),mode==='new');assert.equal(actions(e).length,0);
  e.tick(3600000);assert.equal(e.get('.tw-summer'),null);
  e.api.close();assert.equal(e.timerCount,0);
 }
});

test('密令加倍 · 战报逐项核对双倍掉落，旧局无此标记不追补',async()=>{
 for(const change of [null,b=>b.summer.ordersEnd=b.summer.end,b=>delete b.summer.ordersEnd,
   b=>delete b.receipt.summerOrders,b=>b.growth.summerOrders=3,
   b=>{b.growth.ordersAdded=b.receipt.ordersAdded=3;},b=>{b.summer.at=b.startedAt=b.summer.ordersEnd;}]){
  const e=setup(),b=finishWithPrize(await battle(await canonical()));
  const start=Date.parse('2012-08-10T13:00:00+08:00'),ordersEnd=start+10800000;
  b.startedAt=ordersEnd-1;b.endedAt=ordersEnd+1600;
  b.summer={start,end:start+14400000,ordersEnd,at:b.startedAt};
  for(const row of [b.receipt,b.growth]){
   row.summerXp=2;row.xpAdded=208;row.summerOrders=2;row.ordersAdded=6;
  }
  change?.(b);
  await e.boot(packet(await canonical({totalXp:208,tower:b}),{serverTime:b.endedAt}));
  if(change){assert.equal(e.api.state,null);continue;}
  e.button('查看上次结果').click();
  assert.equal(e.get('.tw-order-rate').textContent,'密令 ×2');
  assert.match(e.get('.tw-double-orders').title,/密令 \+6/);assert.equal(actions(e).length,0);
 }
});

const aid429={id:'525e0998-a56e-4832-9591-f829260e3867',skill:'师父驾到',level:12,power:17,day:0};
test('师父驾到 · 不默认使用，带入可撤销，不接受掉包或变更威力的开战回执，重试保持助战选择',async()=>{
 for(const selected of [false,true]){
  const e=setup(),dto=await canonical();dto.mentorAid={...aid429};await e.boot(packet(dto));
  assert.equal(e.get('.tw-mentor').getAttribute('aria-pressed'),'false');
  e.button('带入师父驾到').click();e.button('取消带入师父驾到').click();
  if(selected)e.button('带入师父驾到').click();
  assert.equal(actions(e).length,0);start(e);
  const req=actions(e)[0],body=req.options.body;
  assert.equal(body.mentorAidId,selected?aid429.id:undefined);assert.equal(body.power,undefined);
  const b=await battle(dto),updated=await canonical({revision:4,busy:true,tower:b});
  if(selected)b.mentorAid={...aid429,used:false};
  else updated.mentorAid={...aid429};
  updated.tower=b;
  const bad=clone(updated);bad.tower.mentorAid={...aid429,used:false,power:18};
  e.ack(req,packet(bad));await settle();assert.equal(e.get('.tw-arena'),null);
  requireButton(e,/^重试刚才的操作$/).click();
  const retry=actions(e).at(-1);assert.deepEqual(clone(retry.options.body),clone(body));
  e.ack(retry,packet(updated,{replayed:true}));await settle();
  assert.equal(!!e.get('.tw-mentor-live'),selected);
  assert.ok(e.get('.tw-arena'));
 }
});
test('师父驾到 · 跨零点尚未开战需要重新确认，早于第一次攻击的助战记录不能显示',async()=>{
 const e=setup(),dto=await canonical();dto.mentorAid={...aid429};
 await e.boot(packet(dto,{serverTime:57600000-5000}));
 e.button('带入师父驾到').click();e.tick(5001);await settle();
 assert.ok(e.button('更新助战'));assert.equal(requireButton(e,startControl).disabled,true);
 assert.equal(actions(e).length,0);
 const bad=setup(),b=await battle(dto,1000,{mentorAid:{...aid429,used:true,turn:1}});
 const playing=await canonical({revision:4,busy:true,tower:b});
 await bad.boot(packet(playing));assert.equal(bad.get('.tw-arena'),null);
});
