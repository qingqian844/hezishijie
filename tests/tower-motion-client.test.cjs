const test=require('node:test'),assert=require('node:assert/strict');
const {clone,settle,canonical,packet,battle,receipt,setup,ids}=require('./helpers/tower-client-fixture.cjs');
const writes=e=>e.requests.filter(req=>req.options.method==='POST');
const stage=e=>e.get('.tw-combat-stage');
const fighter=(e,side)=>e.all('.tw-fighter').find(n=>n.classList.contains(side));
const meter=(e,side)=>e.all('.tw-stats').find(n=>n.classList.contains(side)).querySelector('.tw-hp');
const hp=(e,side)=>{
 const bar=meter(e,side);
 assert.equal(bar.getAttribute('role'),'meter');
 assert.equal(bar.querySelector('span').textContent,bar.getAttribute('aria-valuenow')+' 体力');
 assert.equal(bar.title,bar.getAttribute('aria-valuenow')+' / '+bar.getAttribute('aria-valuemax'));
 return bar.getAttribute('aria-valuetext');
};
const phase=e=>stage(e)?.getAttribute('data-motion-phase');
async function open(options={},patch={}){const e=setup({motion:true,...options}),dto=await canonical({revision:4}),b=await battle(dto,1000,{nextTurnAt:100000,...patch});await e.boot(packet({...dto,tower:b,busy:true}));return {e,dto,b};}
async function ackTurn(e,b,patch,{move='武器攻击',extra={}}={}){e.button(move).click();const req=writes(e).at(-1);assert.equal(req.options.body.action,'towerTurn');const next={...b,turn:b.turn+1,nextTurnAt:e.now,...patch};if(next.status!=='active')next.receipt=receipt(next);e.ack(req,packet(await canonical({revision:e.api.state.revision+1,tower:next,busy:next.status==='active'}),{serverTime:e.now,...extra}));await settle();return next;}

test('accepted turn retains actors and owned gear while authoritative HP precedes visual impacts',async()=>{
 const {e,b}=await open(),s=stage(e),me=fighter(e,'me'),en=fighter(e,'enemy'),world=clone(e.profile);e.button('武器攻击').click();const req=writes(e)[0];assert.equal(stage(e),s);assert.equal(fighter(e,'me'),me);assert.equal(phase(e),null);assert.equal(e.api.state.tower.enemyHp,b.enemyHp);
 const next={...b,turn:1,enemyHp:12,playerHp:55,nextTurnAt:e.now};e.ack(req,packet(await canonical({revision:5,tower:next,busy:true})));await settle();assert.equal(e.api.state.tower.enemyHp,12);assert.equal(e.api.state.tower.playerHp,55);assert.equal(hp(e,'enemy'),b.enemyHp+' / '+b.enemyMaxHp);assert.equal(phase(e),'me');assert.equal(fighter(e,'me'),me);assert.equal(fighter(e,'enemy'),en);assert.equal(e.button('武器攻击').disabled,true);assert.equal(e.get('.tw-held-equipment').dataset.instanceId,ids[0]);
 e.tick(580);assert.equal(hp(e,'enemy'),'12 / '+b.enemyMaxHp);assert.equal(hp(e,'me'),b.playerHp+' / '+b.playerMaxHp);assert.equal(e.get('.tw-damage').textContent,'−4');e.tick(580);assert.equal(phase(e),'enemy');e.tick(580);assert.equal(hp(e,'me'),'55 / '+b.playerMaxHp);e.tick(580);await settle();assert.equal(phase(e),null);assert.equal(stage(e),s);assert.equal(writes(e).length,1);assert.equal(e.saveAccess,0);assert.deepEqual(e.profile,world);assert.doesNotMatch(e.app.textContent,/暴击/);
});

test('three acknowledged attack turns expose all six source pose families with cross-field travel',async()=>{
 const {e,b}=await open();let current=b;
 for(const [index,meMove,enMove]of [[0,'punch','spin'],[1,'wheel','leaf'],[2,'kick','charge']]){current=await ackTurn(e,current,{enemyHp:13-index*3,playerHp:60-index*3});assert.equal(fighter(e,'me').getAttribute('data-visual-move'),meMove);e.tick(400);assert.match(fighter(e,'me').querySelector('.tw-pose').style.transform,/translate\([2-9]\d\d/);assert.ok(e.get('.tw-actor-echo'));e.tick(760);assert.equal(phase(e),'enemy');assert.equal(fighter(e,'enemy').getAttribute('data-visual-move'),enMove);e.tick(280);if(enMove==='leaf')assert.ok(e.get('.tw-leaf-projectile'));else assert.match(fighter(e,'enemy').querySelector('.tw-pose').style.transform,/translate\(-[2-9]\d\d/);e.tick(880);await settle();assert.equal(phase(e),null);assert.equal(e.api.state.tower.enemyHp,current.enemyHp);}
 assert.equal(writes(e).length,3);assert.equal(e.saveAccess,0);
});

test('countdown brings actors into the same stable stage and never turns before countdown completion',async()=>{
 const e=setup({motion:true}),dto=await canonical();await e.boot(packet(dto));e.button('战斗').click();const b=await battle(dto);e.ack(writes(e)[0],packet(await canonical({revision:4,tower:b,busy:true})));await settle();const s=stage(e),me=fighter(e,'me');assert.equal(e.get('.tw-countdown').textContent,'3');assert.equal(phase(e),'entry');assert.equal(me.querySelector('.tw-pose').style.opacity,'0');e.tick(500);assert.equal(me.querySelector('.tw-pose').style.opacity,'1');assert.equal(writes(e).length,1);e.tick(400);assert.equal(e.get('.tw-countdown').textContent,'2');assert.equal(stage(e),s);e.tick(1800);assert.equal(e.get('.tw-countdown'),null);assert.equal(fighter(e,'me'),me);assert.equal(writes(e).length,1);e.button('暂停').click();assert.equal(e.timerCount,0);assert.equal(e.saveAccess,0);
});

test('a confirmed enemy KO skips retaliation and holds tears plus one winner hop for 1300ms',async()=>{
 const {e,b}=await open(),next=await ackTurn(e,b,{status:'won',enemyHp:0,qualified:true,endedAt:e.now});assert.equal(e.api.state.tower.status,'won');assert.equal(e.get('.tw-result'),null);e.tick(1160);assert.equal(phase(e),'ko');assert.equal(fighter(e,'enemy').classList.contains('tw-defeated'),true);assert.equal(fighter(e,'me').classList.contains('tw-winner'),true);assert.equal(fighter(e,'enemy').getAttribute('data-visual-move'),null);e.tick(140);assert.match(fighter(e,'me').querySelector('.tw-pose').style.transform,/-38px/);e.tick(1159);assert.equal(e.get('.tw-result'),null);e.tick(1);await settle();assert.ok(e.get('.tw-result'));assert.match(e.app.textContent,/战斗胜利/);assert.match(e.app.textContent,/经验\+0物品0盒币\+0/);assert.doesNotMatch(e.app.textContent,/\+93|暴击/);assert.equal(e.api.state.tower.receipt.id,next.receipt.id);assert.equal(writes(e).length,1);assert.equal(e.timerCount,0);assert.equal(e.saveAccess,0);
});

test('player KO changes only a temporary face copy, leaves the saved appearance intact and delays result',async()=>{
 const {e,b}=await open(),avatar=clone(e.api.state.avatar);await ackTurn(e,b,{status:'lost',playerHp:0,enemyHp:3,endedAt:e.now});e.tick(2320);assert.equal(phase(e),'ko');assert.equal(fighter(e,'me').classList.contains('tw-defeated'),true);assert.equal(fighter(e,'enemy').classList.contains('tw-winner'),true);const face=e.draws.filter(d=>d.canvas===fighter(e,'me').querySelector('canvas')).at(-1).value;assert.equal(face.eye,4);assert.equal(face.mouth,3);assert.equal(face.boxColor,avatar.boxColor);assert.equal(face.hair,avatar.hair);assert.deepEqual(e.api.state.avatar,avatar);e.tick(1299);assert.equal(e.get('.tw-result'),null);e.tick(1);await settle();assert.match(e.get('.tw-result').textContent,/战斗失败/);assert.deepEqual(e.api.state.avatar,avatar);assert.equal(e.saveAccess,0);
});

test('terminal expiry and max-turn loss with positive HP do not invent a KO or tears',async()=>{
 for(const status of ['expired','abandoned','scope-left']){const {e,b}=await open();await ackTurn(e,b,{status,endedAt:e.now});assert.equal(phase(e),null);assert.ok(e.get('.tw-result'));assert.ok(e.all('.tw-fighter').every(n=>!n.classList.contains('tw-defeated')));assert.equal(e.timerCount,0);}
 const {e,b}=await open();await ackTurn(e,b,{status:'lost',enemyHp:12,playerHp:12,endedAt:e.now});e.tick(2320);await settle();assert.equal(phase(e),null);assert.ok(e.get('.tw-result'));assert.ok(e.all('.tw-fighter').every(n=>!n.classList.contains('tw-defeated')));assert.equal(e.timerCount,0);
});

test('pause cancels motion effects and next turns while preserving the accepted HP and stage',async()=>{
 const {e,b}=await open(),s=stage(e),next=await ackTurn(e,b,{enemyHp:12,playerHp:55});e.tick(400);assert.ok(e.get('.tw-actor-echo'));e.button('暂停').click();assert.equal(stage(e),s);assert.equal(e.timerCount,0);assert.equal(phase(e),null);assert.equal(e.get('.tw-actor-echo'),null);assert.equal(e.get('.tw-skill-caption'),null);assert.equal(hp(e,'enemy'),'12 / '+b.enemyMaxHp);assert.equal(e.api.state.tower.turn,next.turn);e.tick(10000);await settle();assert.equal(writes(e).length,1);assert.equal(e.timerCount,0);assert.ok(e.button('继续战斗'));assert.equal(e.saveAccess,0);
});

test('visibility and account/server/scene departure clear every animation callback and reject late repaint',async()=>{
 const triggers=[e=>e.update({account:'8888888'}),e=>e.update({server:2}),e=>e.update({scene:'towerHall'}),e=>e.emit('box:scenechanged',{id:'towerHall'}),e=>e.emit('box:logout'),e=>e.context.emit('pagehide'),e=>e.emit('pagehide')];
 for(const leave of triggers){const {e,b}=await open();await ackTurn(e,b,{enemyHp:12,playerHp:55});e.tick(400);leave(e);const draws=e.draws.length;assert.equal(e.timerCount,0);assert.equal(e.api.state,null);assert.equal(e.app.children.length,0);e.tick(10000);await settle();assert.equal(e.draws.length,draws);assert.equal(e.app.children.length,0);assert.equal(writes(e).length,1);assert.equal(e.saveAccess,0);}
 const {e,b}=await open();await ackTurn(e,b,{enemyHp:12,playerHp:55});e.tick(300);e.document.hidden=true;e.document.emit('visibilitychange');assert.equal(e.timerCount,0);assert.equal(phase(e),null);assert.equal(e.get('.tw-actor-echo'),null);assert.equal(e.api.state.tower.enemyHp,12);e.document.hidden=false;e.document.emit('visibilitychange');e.tick(10000);assert.equal(writes(e).length,1);assert.equal(e.timerCount,0);
});

test('refresh and replayed nonce adopt canonical HP without re-performing an accepted action',async()=>{
 const {e,b}=await open(),next=await ackTurn(e,b,{enemyHp:12,playerHp:55});e.tick(300);const refresh=e.api.refresh(),read=e.requests.at(-1);assert.equal(phase(e),null);e.ack(read,packet(await canonical({revision:5,tower:next,busy:true}),{serverTime:e.now}));await refresh;await settle();assert.equal(e.timerCount,0);assert.equal(phase(e),null);assert.equal(hp(e,'enemy'),'12 / '+b.enemyMaxHp);e.tick(10000);assert.equal(writes(e).length,1);
 const resumed=await open();resumed.e.button('武器攻击').click();const first=writes(resumed.e)[0],body=clone(first.options.body);first.reject(Error('网络结果未知'));await settle();resumed.e.button('重试刚才的操作').click();const retry=writes(resumed.e)[1];assert.deepEqual(clone(retry.options.body),body);resumed.e.ack(retry,packet(await canonical({revision:5,tower:{...resumed.b,turn:1,enemyHp:12,playerHp:55,nextTurnAt:100000},busy:true}),{replayed:true}));await settle();assert.equal(phase(resumed.e),null);assert.equal(resumed.e.timerCount,0);assert.equal(resumed.e.api.state.tower.turn,1);assert.equal(resumed.e.saveAccess,0);
});

test('a hidden pending acknowledgement updates authority but cannot start motion or an automatic turn',async()=>{
 const {e,b}=await open();e.button('继续战斗').click();e.tick(1200);await settle();const req=writes(e)[0];assert.ok(req);e.document.hidden=true;e.document.emit('visibilitychange');e.ack(req,packet(await canonical({revision:5,tower:{...b,turn:1,enemyHp:12,playerHp:55,nextTurnAt:e.now},busy:true}),{serverTime:e.now}));await settle();assert.equal(e.api.state.tower.enemyHp,12);assert.equal(phase(e),null);assert.equal(e.timerCount,0);e.tick(10000);assert.equal(writes(e).length,1);assert.equal(e.saveAccess,0);
});

test('leaving an active visual turn sends abandonment only and cannot emit another automatic turn',async()=>{
 const {e,b}=await open(),next=await ackTurn(e,b,{enemyHp:12,playerHp:55});e.tick(400);e.button('返回塔层').click();const abandon=writes(e)[1];assert.equal(abandon.options.body.action,'abandonTower');assert.equal(e.timerCount,0);assert.equal(e.get('.tw-actor-echo'),null);const ended={...next,status:'abandoned',endedAt:e.now};ended.receipt=receipt(ended);e.ack(abandon,packet(await canonical({revision:6,tower:ended})));await settle();e.tick(10000);assert.equal(e.app.children.length,0);assert.equal(e.api.state,null);assert.equal(writes(e).length,2);assert.equal(e.messages.length,1);assert.equal(e.timerCount,0);assert.equal(e.saveAccess,0);
});

test('reduced motion retains ordered HP feedback while avoiding cross-field movement and duplicate turns',async()=>{
 const {e,b}=await open({reducedMotion:true});await ackTurn(e,b,{enemyHp:12,playerHp:55});assert.equal(phase(e),'me');e.tick(100);assert.equal(hp(e,'enemy'),'12 / '+b.enemyMaxHp);assert.equal(e.get('.tw-actor-echo'),null);assert.equal(e.get('.tw-step-dust'),null);assert.equal(fighter(e,'me').querySelector('.tw-pose').style.transform,'');e.tick(160);assert.equal(phase(e),'enemy');e.tick(100);assert.equal(hp(e,'me'),'55 / '+b.playerMaxHp);e.tick(160);await settle();assert.equal(phase(e),null);assert.equal(e.timerCount,0);assert.equal(writes(e).length,1);
});

test('focus displays net HP only after retaliation, without inventing separate heal or damage amounts',async()=>{
 for(const delta of [3,-3,0]){const {e,b}=await open({}, {playerHp:20});await ackTurn(e,b,{playerHp:20+delta,enemyHp:b.enemyHp,focusUsed:true},{move:'凝神'});assert.equal(e.get('.tw-damage'),null);assert.equal(e.api.state.tower.playerHp,20+delta);assert.equal(hp(e,'me'),'20 / '+b.playerMaxHp);e.tick(760);assert.equal(hp(e,'me'),'20 / '+b.playerMaxHp);assert.equal(phase(e),'enemy');e.tick(580);assert.equal(hp(e,'me'),(20+delta)+' / '+b.playerMaxHp);assert.equal(e.all('.tw-damage').length,1);assert.equal(e.get('.tw-net-hp').textContent,delta===0?'本回合体力未变':'本回合体力净变化 '+(delta>0?'+':'−')+Math.abs(delta));e.tick(1160);await settle();assert.equal(e.get('.tw-damage'),null);assert.equal(writes(e).length,1);assert.equal(e.saveAccess,0);}
});

test('the loaded renderer cannot turn a mismatched or unowned authority response into movement',async()=>{
 for(const wrong of ['battle','target','gear']){const {e,b,dto}=await open(),me=fighter(e,'me'),before=clone(e.api.state.tower);e.button('武器攻击').click();let next={...b,turn:1,enemyHp:1,playerHp:1};if(wrong==='battle')next.id='foreign-battle';if(wrong==='target')next=await battle(dto,1001,{turn:1,enemyHp:1,playerHp:1});if(wrong==='gear')next.ownedLoadout={...clone(next.ownedLoadout),weapon:{...next.ownedLoadout.weapon,instanceId:'unowned-frozen-instance'}};e.ack(writes(e)[0],packet(await canonical({revision:5,tower:next,busy:true})));await settle();assert.deepEqual(e.api.state.tower,before,wrong);assert.equal(fighter(e,'me'),me,wrong);assert.equal(phase(e),null,wrong);assert.equal(e.get('.tw-actor-echo'),null,wrong);assert.equal(e.timerCount,0,wrong);assert.ok(e.button('重试刚才的操作'),wrong);assert.equal(e.saveAccess,0,wrong);}
});

test('defend uses acknowledged damage and only its explicit guard action supplies the guard word',async()=>{
 const {e,b}=await open();await ackTurn(e,b,{enemyHp:b.enemyHp-1,playerHp:b.playerHp-3},{move:'格挡'});assert.equal(fighter(e,'me').getAttribute('data-visual-move'),'guard');e.tick(580);assert.equal(e.get('.tw-damage').textContent,'−1');e.tick(580);assert.equal(phase(e),'enemy');e.tick(580);assert.equal(e.get('.tw-damage').textContent,'−3');assert.equal(e.get('.tw-guard-word').textContent,'挡');e.tick(580);await settle();assert.equal(e.timerCount,0);assert.equal(writes(e).length,1);assert.equal(e.saveAccess,0);
});

test('第二集左右体力槽以各自最大值计算，数字、提示和变色同步且不镜像文字',async()=>{
 for(const [me,enemy,health] of [[60,16,'full'],[45,12,'yellow'],[32,8,'orange'],[24,6,'low']]){
  const {e}=await open({},{playerHp:me,enemyHp:enemy});
  for(const [side,now,max] of [['me',me,60],['enemy',enemy,16]]){
   assert.equal(hp(e,side),now+' / '+max);
   const fill=meter(e,side).querySelector('i');
   assert.equal(fill.style.width,now/max*100+'%');
   assert.equal(fill.dataset.health,health);
  }
 }
 const css=require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/legacy/canvas/yinwei/tower.css'),'utf8');
 assert.match(css,/\.tw-stats\.enemy \.tw-hp i\{left:auto;right:0\}/);
 assert.match(css,/\.tw-stats\.enemy \.tw-identity\{flex-direction:row-reverse/);
});

test('收到本回合新春法宝招式才展示，下一回合不重复上次字幕',async()=>{
 const {e,b}=await open();
 const first=await ackTurn(e,b,{enemyHp:12,playerHp:55,skill:{name:'财神驾到',key:'wealth',turn:b.turn+1,heal:1}});
 assert.equal(e.get('.tw-skill-caption').textContent,'财神驾到');assert.ok(e.get('.tw-festival-flare'));
 e.tick(2320);await settle();
 await ackTurn(e,first,{enemyHp:8,playerHp:51});
 assert.notEqual(e.get('.tw-skill-caption').textContent,'财神驾到');assert.equal(e.get('.tw-festival-flare'),null);
});

test('夏日惊喜在实际触发回合标明伤害，动画按敌人剩余体力扣血，旧字幕不重复',async()=>{
 const load={totalXp:3200,rows:['local:wood','relic:61020023'].map((item_id,i)=>({instance_id:ids[i],item_id}))};
 const dto=await canonical({...load,revision:4});
 const b=await battle(dto,1004,{nextTurnAt:100000});
 // Open the preparation/arena for the keeper rather than a different target.
 const x=setup({motion:true,search:'?target=1004'});await x.boot(packet({...dto,tower:b,busy:true}));
 const skill={key:'summer-case',name:'夏日惊喜',damage:15,turn:1,heal:0};
 const attack=async (turn,damage)=>{
  x.button('武器攻击').click();const next={...b,skill,turn,attacks:turn,enemyHp:b.enemyMaxHp-damage,playerHp:b.playerMaxHp-turn,nextTurnAt:x.now};
  x.ack(writes(x).at(-1),packet(await canonical({...load,revision:4+turn,tower:next,busy:true}),{serverTime:x.now}));await settle();
 };
 await attack(1,25);assert.equal(x.get('.tw-skill-caption').textContent,'夏日惊喜 +15');
 x.tick(580);assert.equal(x.get('.tw-damage').textContent,'−25');x.tick(2020);await settle();
 await attack(2,35);assert.notEqual(x.get('.tw-skill-caption').textContent,'夏日惊喜 +15');
 const data={...b,skill,turn:2,attacks:2};
 const board=x.context.BoxBattleBoard;
 assert.ok(board.validSummerCase(data));
 for(const patch of [{turn:2},{damage:301},{damage:14},{damage:15.5},{name:'不符'}])
  assert.equal(board.validSummerCase({...data,skill:{...skill,...patch}}),false);
 const aside=x.document.createElement('div');
 board.caseResult(aside,data);assert.match(aside.textContent,/首击伤害 \+15/);
});
