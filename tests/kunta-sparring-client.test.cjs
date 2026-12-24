const test=require('node:test');
const assert=require('node:assert/strict');
const {setup,settle,clone}=require('./helpers/tower-client-fixture.cjs');

async function fixture(t,options={}){
 const {kuntaFixture}=await import('./helpers/kunta-fixture.mjs');
 const x=kuntaFixture(t);
 const register=name=>{const id=x.user(name);x.enroll(id);return id;};
 const a=register('青松'),b=register('竹影'),c=register('雨点');
 x.scene(a,'meditationRoom');x.friends(a,b);
 const e=setup({script:'canvas/yinwei/sparring.js',appId:'sparring',account:a,
  profilePatch:{name:'青松'},scene:'meditationRoom',search:'',motion:true,...options});
 e.host.BoxAPI.adopt=p=>e.update(p);
 const last=()=>e.requests.at(-1),view=()=>e.app.dataset.view;
 const response=(req=last())=>{
  assert.equal(req.options.adoptProfile,false);
  if(req.options.body){
   assert.equal(req.url,'/api/kunta/action');
   assert.equal(req.options.method,'POST');
   return x.act(a,clone(req.options.body));
  }
  const url=new URL(req.url,'http://local');
  assert.equal(url.pathname,'/api/kunta/sparring');
  const q=Object.fromEntries(url.searchParams);q.page=+q.page;
  return x.world.getSparring(a,q);
 };
 const ack=async(data=response())=>{e.ack(last(),data);await settle();return data;};
 const reject=async(status,code)=>{last().reject(Object.assign(Error('正在恢复连接'),{status,code}));await settle();};
 const pick=label=>{const el=e.button(label);assert.ok(el,'missing '+label);el.click();};
 const visit=async()=>{
  await ack();pick('拜访 竹影 Lv1 的道场');await ack();assert.equal(view(),'visit');
 };
 return {x,a,b,c,e,register,last,view,response,ack,reject,pick,visit};
}
test('real recommended roster, paging, accepted friends and separate live-PK entry',async t=>{
 const {e,register,ack,pick,view,last}=await fixture(t);
 for(const i of '甲乙丙丁戊')register('邻居'+i);
 await ack();
 assert.equal(e.all('.sv-seat').length,6);
 assert.equal(e.all('.sv-who').length,6);
 assert.ok(e.button('上一页').disabled);
 pick('下一页');pick('下一页');assert.equal(e.requests.length,2);
 assert.match(last().url,/page=2/);await ack();
 assert.equal(e.all('.sv-who').length,1);
 assert.ok(e.button('下一页').disabled);
 pick('刷新');await ack();assert.equal(e.all('.sv-who').length,6);
 pick('好友');assert.match(last().url,/tab=friends&page=1/);await ack();
 assert.deepEqual(e.all('.sv-who').map(i=>i.textContent),['竹影']);
 pick('拜访 竹影 Lv1 的道场');await ack();assert.equal(view(),'visit');
 assert.match(e.app.textContent,/竹影 的道场/);pick('好友');await ack();
 assert.equal(view(),'roster');pick('收起道场名单');assert.equal(view(),'visit');
 pick('好友');await ack();pick('联机 PK');
 assert.deepEqual(e.messages.at(-1).data,{type:'box-world:yinwei-mission-nav',scene:'meditationRoom',view:'duels',combatMode:'kunta'});
 assert.equal(e.saveAccess,0);assert.equal(e.app.children.length,0);
});
test('challenge shows both loadouts; real unequip then one settlement, full movie and another dojo',async t=>{
 const {x,e,a,b,ack,visit,view,last,pick}=await fixture(t);
 await visit();pick('挑战');assert.equal(view(),'prepare');
 assert.equal(e.all('.tw-slot').length,24);
 assert.match(e.get('.tw-prepare').textContent,/青松.*竹影.*精力 −5/);
 e.get('.tw-main-slot').click();pick('卸下');
 assert.equal(last().options.body.action,'unequip');
 await ack();assert.ok(e.button('装备主武器'));
 pick('关闭');assert.ok(e.button('主武器：未装备'));
 const start=e.button('战斗');start.click();start.click();
 assert.equal(e.requests.length,4);
 const b1=clone(last().options.body);
 assert.equal(b1.expectedRevision,x.revision(a));assert.equal(b1.opponent,b);assert.equal(b1.mode,'challenge');
 e.emit('box:kunta-updated',{account:a,revision:b1.expectedRevision+1});
 assert.equal(e.requests.length,4);
 const r=await ack();
 assert.equal(view(),'movie');assert.equal(e.profile.coins,r.profile.coins);
 assert.equal(e.get('.tw-countdown').textContent,'3');
 e.tick(160000);assert.equal(view(),'collect');assert.equal(e.timerCount,0);
 assert.equal(last().options.body.action,'sparCollect');assert.deepEqual(clone(last().options.body.hits),[]);
 await ack();assert.equal(view(),'result');assert.match(e.app.textContent,/本场未拾取/);
 assert.ok(e.get('.tw-result').classList.contains(r.sparring.outcome));
 assert.deepEqual(e.all('.tw-prize').map(n=>n.title),['经验 +'+r.growth.xpAdded,'密令 +'+r.growth.ordersAdded,'盒币 +'+r.growth.worldCoins]);
 assert.match(e.app.textContent,new RegExp('\\+'+r.growth.worldCoins));
 assert.equal(e.saveAccess,0);pick('知道了');await ack();assert.equal(view(),'visit');
 pick('挑战');await ack();assert.equal(view(),'alternatives');
 assert.equal(e.all('.sv-jump').length,1);
 pick('马上去 雨点 的道场');await ack();
 assert.match(e.app.textContent,/雨点 的道场/);pick('返回');
 assert.equal(e.messages.at(-1).data.type,'box-world-close-game');
 assert.equal(x.world.getSparring(a).visit.history.length,1);
});
test('a title sends the challenger to the master, not the pupil; skip playback does not spend currency',async t=>{
 const {x,e,a,b,c,ack,last,pick,view}=await fixture(t);
 const {day}=x.world.getSparring(a).visit;
 x.db.prepare('INSERT INTO kunta_dojo_titles VALUES(?,?,?,?)').run(b,c,day,x.now());
 await ack();pick('拜访 雨点 Lv1 的道场');await ack();
 pick('徒弟 竹影');assert.equal(view(),'student');
 pick('确定');await ack();assert.match(e.get('.sv-holder').textContent,/雨点/);
 pick('抢徒弟');assert.equal(view(),'ask');
 e.get('.sv-fight').click();assert.equal(view(),'prepare');assert.match(e.app.textContent,/雨点/);
 pick('战斗');const req=last();
 assert.equal(req.options.body.target,b);assert.equal(req.options.body.mode,'recruit');
 assert.equal(req.options.body.opponent,c);
 await ack();pick('跳过');e.tick(110000);assert.equal(view(),'result');
 assert.equal(last(),req);assert.equal(e.timerCount,0);
 pick('知道了');await ack();assert.equal(view(),'visit');
 if(e.button('抢徒已用')){
  assert.equal(e.button('抢徒已用').disabled,true);
  assert.match(e.get('.sv-holder').textContent,/雨点/);
 }else assert.match(e.get('.sv-holder').textContent,/青松/);
 assert.equal(x.world.getSparring(a).visit.mentorDaily.takeover,0);
 assert.equal(x.world.getSparring(a).visit.history.length,1);
});
test('lost response, invalid turn data and durable retry use the same nonce, never award twice',async t=>{
 const {x,e,a,ack,last,pick,view,visit,reject,response}=await fixture(t);
 await visit();pick('收徒弟');assert.equal(view(),'ask');
 e.get('.sv-fight').click();pick('战斗');
 const req=last(),r=response();await reject(503,'SERVICE');
 assert.equal(e.get('.tw-combat-stage'),null);
 pick('重试原操作');assert.deepEqual(last().options.body,req.options.body);
 const tamper=response();tamper.sparring.rounds[0].enemyHp++;
 await ack(tamper);assert.equal(e.get('.tw-combat-stage'),null);
 pick('重试原操作');assert.deepEqual(last().options.body,req.options.body);
 const replay=await ack();assert.ok(replay.replayed);assert.equal(view(),'result');
 assert.match(e.app.textContent,/不重复发奖/);assert.equal(e.get('.tw-promoted'),null);
 assert.equal(e.profile.coins,r.profile.coins);assert.equal(x.world.getSparring(a).visit.history.length,1);
});
test('expired target or challenge cannot silently substitute a new opponent and cannot replay after scene change',async t=>{
 const {x,e,a,b,c,visit,view,ack,reject,last,pick,response}=await fixture(t);
 await visit();pick('收徒弟');e.get('.sv-fight').click();
 const s=x.db.prepare('INSERT INTO kunta_dojo_titles VALUES(?,?,?,?)');
 s.run(b,c,x.world.getSparring(a).visit.day,x.now());
 e.document.emit('visibilitychange');await ack();assert.equal(view(),'visit');
 assert.match(e.app.textContent,/对手已变化/);
 pick('挑战');pick('战斗');await reject(409,'KUNTA_VISIT_CHANGED');
 assert.equal(last().options.body,undefined);
 await ack();assert.equal(view(),'visit');assert.equal(e.get('.tw-prepare'),null);
 pick('挑战');pick('战斗');
 const r=response();e.update({scene:'towerHall'});await ack(r);
 assert.equal(e.app.children.length,0);assert.equal(e.timerCount,0);assert.notEqual(e.profile.coins,r.profile.coins);
});
test('blocks, not enrolled, stale reads and low energy show safe recovery paths',async t=>{
 const {x,e,a,b,view,reject,last,pick,ack,response}=await fixture(t);
 await reject(503);pick('重新读取');
 const old=response();
 const k=x.act(a,{action:'unequip',slot:'talisman',expectedRevision:x.revision(a)}).kunta;
 e.emit('box:kunta-updated',{account:a,revision:k.revision});
 await ack(old);assert.equal(e.requests.length,3);
 await ack();pick('拜访 竹影 Lv1 的道场');
 const data=response();data.kunta.dojo.energy=1;await ack(data);
 pick('挑战');assert.ok(e.button('战斗').disabled);assert.ok(e.button('道场行囊'));
 x.world.blockFriend(b,a);e.emit('box:social',{type:'social-changed'});
 assert.match(last().url,new RegExp(b));await reject(409,'KUNTA_VISIT_UNAVAILABLE');
 assert.equal(view(),'error');assert.doesNotMatch(e.app.textContent,/竹影/);pick('重新读取');await ack();
 assert.doesNotMatch(e.app.textContent,/竹影/);
 const y=await fixture(t);await y.reject(409,'KUNTA_VISIT_ENROLL');y.pick('前往密道');
 assert.equal(y.e.messages.at(-1).data.scene,'midao');
});
test('visibility, logout and nonce availability stop animation and prevent unconfirmed writes',async t=>{
 const {e,visit,pick,ack,view}=await fixture(t);
 await visit();pick('挑战');pick('战斗');await ack();assert.equal(view(),'movie');
 e.document.hidden=true;e.document.emit('visibilitychange');assert.equal(view(),'collect');
 assert.equal((await ack()).pickup.hits.length,0);assert.equal(view(),'result');
 assert.equal(e.timerCount,0);
 e.emit('box:logout');e.tick(100000);assert.equal(e.app.children.length,0);
 const y=await fixture(t,{nonceUnavailable:true});
 await y.visit();y.pick('挑战');y.pick('战斗');
 assert.equal(y.e.requests.length,2);assert.match(y.e.app.textContent,/HTTPS/);
});

test('namesakes carry the correct box number on the roster and visibility changes do not auto-start a fight',async t=>{
 const {register,e,b,ack,pick,view}=await fixture(t);
 const other=register('竹影');await ack();
 assert.ok(e.button('拜访 竹影 · '+other+' Lv1 的道场'));pick('拜访 竹影 · '+b+' Lv1 的道场');
 await ack();e.document.emit('visibilitychange');await ack();assert.equal(view(),'visit');
 assert.ok(e.requests.every(req=>!req.options.body));
});
test('visitor pages include native idle-frame masks, and a shared board renderer',async()=>{
 const fs=require('node:fs'),path=require('node:path');
 const html=fs.readFileSync(path.join(__dirname,'../public/legacy/canvas/yinwei/sparring.html'),'utf8');
 assert.match(html,/href="\/legacy\/local-avatar-geometry\.css"/);
 assert.match(html,/battle-board\.js[\s\S]+sparring\.js/);
});

test('道场切磋先核实已结算的回执，加载期间不会重复扣精力或提早播放',async t=>{
 const {x,a,e,visit,pick,view,ack}=await fixture(t,{holdBattleArt:true});
 await visit();pick('挑战');pick('战斗');e.tick(250);
 assert.equal(e.get('.kb-percent').textContent,'0%');
 assert.equal(e.get('.sv-shade'),null);
 assert.equal(e.button('战斗').disabled,true);
 for(const image of e.battleImages)image.onload();
 assert.equal(e.get('.kb-percent').textContent,'50%');
 const r=await ack();assert.equal(e.get('.kb-percent').textContent,'75%');
 assert.equal(e.get('.tw-countdown'),null);
 assert.ok(e.battleImages.at(-1).url.endsWith('/arena-'+r.sparring.arena+'-v1.png'));
 e.document.emit('visibilitychange');e.battleImages.at(-1).onload();await settle();
 assert.equal(e.get('.kb-loading'),null);assert.equal(view(),'movie');
 assert.equal(e.get('.tw-countdown').textContent,'3');
 assert.equal(x.world.getSparring(a).visit.history.length,1);
 assert.equal(e.requests.filter(r=>r.options.body?.action==='spar').length,1);
});

test('切磋只比较本次升级前后的总属性，不把后续变化算进来',async t=>{
 for(const newer of [false,true]){
  const {x,a,e,visit,pick,ack,response,view}=await fixture(t);
  // 胜负两种奖励都能从当前经验升至 2 级，结果使用实际战斗。
  x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',75) WHERE account=?").run(a);
  await visit();pick('挑战');pick('战斗');
  const r=response();
  assert.equal(r.sparring.me.level,1);assert.equal(r.kunta.level,2);
  if(newer)r.kunta.revision++;
  await ack(r);pick('跳过');assert.equal(view(),'collect');
  await ack();assert.equal(view(),'result');
  assert.deepEqual(e.all('.tw-prize').map(n=>n.title),['经验 +'+r.growth.xpAdded,'密令 +'+r.growth.ordersAdded,'盒币 +'+r.growth.worldCoins]);
  if(!newer)assert.equal(e.get('.tw-promoted').textContent,'升级了：等级：Lv1➜Lv2体力：60➜64力量：6➜6敏捷：10➜10');
  else assert.equal(e.get('.tw-promoted'),null);
  assert.equal(x.world.getSparring(a).visit.history.length,1);
 }
});

test('只有固定战绩入口的道场回访保留原页码和筛选，不接受任意返回链接',async t=>{
 for(const [query,dest] of [
  ['?records=history&page=3&direction=received','records.html?tab=history&page=3&direction=received'],
  ['?records=levels&page=12&direction=all','records.html?tab=levels&page=12&direction=all'],
  ['?records=//other.invalid/&page=1&direction=all',null],
  ['?records=history&page=0&direction=all',null]
 ]){
  const {e,visit,pick}=await fixture(t,{search:query});await visit();pick('返回');
  if(dest){assert.deepEqual(e.replacements,[dest]);assert.equal(e.messages.length,0);}
  else{assert.equal(e.replacements.length,0);assert.equal(e.messages[0].data.type,'box-world-close-game');}
 }
});


test('攻击、受击 · 鼠标和触屏各拾一次，跳过不补发，被截断的收据和断线只有原笔核对',async t=>{
 const {x,a,e,visit,pick,ack,view,last,response,reject}=await fixture(t);
 await visit();pick('挑战');pick('战斗');
 const start=await ack();e.tick(4840);x.advance(4840);
 const first=e.get('.sv-pile-0'),second=e.get('.sv-pile-1');
 assert.ok(first&&second);assert.equal(e.get('.sv-pile-2'),null);
 first.emit('pointerenter',{pointerType:'mouse'});assert.ok(e.get('.sv-pile-0'));
 first.emit('pointermove',{pointerType:'mouse'});assert.equal(e.get('.sv-pile-0'),null);first.click();
 assert.equal(e.get('.sv-pile-0'),null);
 second.emit('pointermove',{pointerType:'touch'});assert.ok(e.get('.sv-pile-1'));
 second.click();second.click();assert.match(e.app.textContent,/盒币 1.*密令 1/);
 pick('跳过');const req=last(),body=clone(req.options.body);
 assert.deepEqual(body.hits,[1,2]);assert.equal(view(),'collect');
 assert.equal(e.all('.sv-drop').length,0);assert.equal(e.timerCount,0);
 const paid=response();await reject(503,'LOST');
 assert.equal(view(),'result');assert.ok(e.button('核对拾取'));assert.match(e.app.textContent,/待核对/);
 assert.equal(e.profile.coins,start.profile.coins);
 pick('核对拾取');assert.deepEqual(clone(last().options.body),body);
 const corrupt=response();corrupt.pickup.hits.pop();await ack(corrupt);assert.ok(e.button('核对拾取'));
 assert.equal(e.profile.coins,start.profile.coins);
 pick('核对拾取');assert.deepEqual(clone(last().options.body),body);
 const replay=await ack();assert.equal(replay.replayed,true);
 assert.deepEqual(replay.pickup,paid.pickup);assert.equal(e.get('.sv-verify'),null);assert.equal(e.get('.sv-collecting'),null);assert.equal(e.all('.tw-result').length,1);
 assert.equal(e.profile.coins,start.profile.coins+1);assert.equal(x.world.getProfile(a).coins,e.profile.coins);
 assert.equal(replay.kunta.secretOrders,start.kunta.secretOrders+1);
 assert.match(e.get('.sv-picked').textContent,/含拾取.*盒币 \+1.*密令 \+1/);
 assert.deepEqual(e.all('.tw-prize').map(n=>n.title),['经验 +'+start.growth.xpAdded,'密令 +'+(start.growth.ordersAdded+1),'盒币 +'+(start.growth.worldCoins+1)]);
 pick('知道了');await ack();assert.equal(view(),'visit');
});

test('战斗掉落 · 未拾的物品留在原位堆叠，离场和登出后的回执不再改画面',async t=>{
 const {x,a,e,visit,pick,ack,view,last}=await fixture(t);
 await visit();pick('挑战');pick('战斗');const r=await ack();
 const count=r.sparring.drops.length;
 const delay=2580+1160*count+1500;
 e.tick(delay);x.advance(delay);
 assert.match(e.get('.sv-tally').textContent,/还可拾取/);
 const piles=e.all('.sv-drop');assert.equal(piles.length,5);
 assert.equal(piles.reduce((n,b)=>n+Number(b.textContent.slice(1)),0),count);
 for(const b of piles)b.click();
 e.tick(3500);
 assert.equal(view(),'collect');
 const req=last();
 assert.deepEqual(clone(req.options.body.hits),Array.from({length:count},(_,i)=>i+1));
 e.emit('box:logout');await ack();
 assert.equal(e.app.children.length,0);assert.equal(e.timerCount,0);assert.equal(e.profile.coins,r.profile.coins);
 assert.equal(x.world.getKuntaRecords(a).records.total,1);
});

test('战斗掉落 · 异常种类、缺少反击、遥远旧场不能发出拾取请求',async t=>{
 const {e,visit,pick,ack,response,last}=await fixture(t);
 await visit();pick('挑战');pick('战斗');
 const original=last(),r=response();r.sparring.drops[0]='weapon';await ack(r);
 assert.equal(e.get('.tw-combat-stage'),null);pick('重试原操作');
 const short=response();short.sparring.drops.pop();await ack(short);
 assert.equal(e.get('.tw-combat-stage'),null);pick('重试原操作');
 const valid=response();await ack(valid);e.tick(80000);
 assert.ok(e.get('.tw-result'));assert.equal(e.all('.sv-drop').length,0);
 assert.equal(last().options.body.requestId,original.options.body.requestId);
});

test('好友挑战 · 密使扭蛋币按结算时加赠，运气点保持原值，跳过回放不影响',async t=>{
 const {x,e,a,visit,pick,ack}=await fixture(t);
 const from=x.now();
 x.db.prepare('INSERT INTO dream_trials VALUES(?,?,?,?)').run(a,0,x.id(),JSON.stringify({claimedAt:from,from,expiresAt:from+1000}));
 await visit();pick('挑战');pick('战斗');
 const r=await ack();assert.equal(r.growth.fortune.capsules,2);
 x.advance(2000);pick('跳过');await ack();
 assert.ok(e.app.textContent.includes('运气点 +'+r.growth.fortune.points+'　扭蛋币 +2（密使双倍）'));
 assert.equal(x.world.getKuntaRecords(a).records.rows[0].rewards.capsules,2);
});

test('勇气之翼 · 道场挑战实得经验回执可返回分榜，拒绝错误单号、时段或夸大的得分',async t=>{
 for(const patch of [null,w=>w.source='spar:other',w=>w.week-=2*86400000,w=>w.total=0,w=>w.amount+=1,w=>w.itemId='60020']){
  const {e,a,ack,visit,view,pick,response}=await fixture(t);
  await visit();pick('挑战');pick('战斗');
  const r=response(),s=r.sparring,amount=r.growth.xpAdded/10;
  const w={itemId:'60015',kind:'rush',week:(s.day-1)*86400000-28800000,source:'spar:'+s.id,amount,total:amount,plays:1};
  patch?.(w);r.growth.sports=w;await ack(r);
  if(patch){
   assert.ok(e.button('重试原操作'));assert.equal(e.get('.tw-wings'),null);
   assert.equal(e.get('.tw-combat-stage'),null);continue;
  }
  e.tick(160000);assert.equal(view(),'collect');await ack();assert.equal(view(),'result');
  const badge=e.get('.tw-wings');assert.ok(badge.textContent.includes('勇气之翼 +'+amount));badge.click();
  const msg=e.messages.at(-1).data;
  assert.equal(msg.rule,'wing-board');assert.equal(msg.destination,'wings');
  assert.equal(msg.target.account,a);assert.equal(msg.target.scene,'meditationRoom');
 }
});

test('道场夏日经验 · 整点更换提示，受理后只按服务器出战记录显示，重复回包不得领取两次',async t=>{
 for(const change of [null,r=>r.sparring.summer.at=r.sparring.summer.end,r=>r.growth.xpAdded++,r=>r.growth.summerXp=4]){
  const {e,x,ack,pick,view,visit,response}=await fixture(t);
  x.advance(Date.parse('2033-05-18T13:00:00+08:00')-x.now()-2);
  await visit();pick('挑战');assert.equal(e.get('.tw-summer'),null);
  e.tick(2);x.advance(2);assert.match(e.get('.tw-summer').textContent,/夏日经验 ×2/);
  pick('战斗');const r=response();
  if(change){
   change(r);
   await ack(r);assert.equal(e.get('.tw-combat-stage'),null);pick('重试原操作');
   const replay=await ack();assert.equal(replay.replayed,true);
  }else{
   await ack(r);e.tick(160000);assert.equal(view(),'collect');await ack();
  }
  assert.equal(view(),'result');assert.equal(e.get('.tw-summer-xp').textContent,'夏日经验 ×2');
  assert.equal(e.timerCount,0);
 }
});

test('道场拾取双倍密令 · 只传接触序号，重试核对倍率、实收数与拾取种类',async t=>{
 const {e,x,visit,pick,ack,response,last,view}=await fixture(t);
 x.advance(Date.parse('2012-08-10T15:59:59.999+08:00')-x.now());
 await visit();pick('挑战');assert.match(e.get('.tw-order-hours').textContent,/密令 ×2/);
 pick('战斗');const r=await ack();assert.ok(r.sparring.ordersEnd);
 e.tick(4840);x.advance(4840);
 const coin=e.get('.sv-pile-0'),order=e.get('.sv-pile-1');
 assert.equal(coin.title,'拾取盒币 ×1');assert.equal(order.title,'拾取密令 ×2');
 order.click();coin.click();order.click();assert.match(e.get('.sv-tally').textContent,/盒币 1.*密令 2/);
 pick('跳过');const body=clone(last().options.body);
 assert.deepEqual(body.hits,[1,2]);assert.equal(body.orderFactor,undefined);
 for(const patch of [p=>{delete p.orderFactor;p.ordersAdded=1;},p=>p.ordersAdded=1,p=>p.worldCoins=0,p=>p.orderFactor=4]){
  const bad=response();patch(bad.pickup);await ack(bad);assert.ok(e.button('核对拾取'));
  pick('核对拾取');assert.deepEqual(clone(last().options.body),body);
 }
 const res=await ack();assert.equal(view(),'result');assert.equal(res.replayed,true);
 assert.equal(res.kunta.secretOrders,r.kunta.secretOrders+2);
 assert.match(e.get('.sv-picked').textContent,/盒币 \+1.*密令 \+2.*已翻倍/);
});

test('道场拾取 · 16 点单独撤下密令牌，收徒和过期的掉落计划不展示双倍',async t=>{
 const at=Date.parse('2012-08-11T16:00:00+08:00');
 for(const mode of ['收徒弟','挑战']){
  const {e,x,visit,pick,ack,response}=await fixture(t);
  x.advance(at-x.now()-10);await visit();pick(mode);
  if(mode==='收徒弟')e.get('.sv-fight').click();
  assert.equal(!!e.get('.tw-order-hours'),mode==='挑战');
  x.advance(10);e.tick(10);
  assert.equal(e.get('.tw-order-hours'),null);assert.ok(e.get('.tw-summer'));
  pick('战斗');const r=response();assert.equal(r.sparring.ordersEnd,undefined);
  r.sparring.ordersEnd=at;await ack(r);assert.ok(e.button('重试原操作'));
  assert.equal(e.get('.sv-drop'),null);
 }
});

test('师徒 · 备战确认显示剩余席位，校验转交师门的回执并以原请求核对',async t=>{
 const {x,a,b,e,visit,pick,ack,last,view,response}=await fixture(t);
 x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',13875) WHERE account=?").run(a);
 await visit();pick('收徒弟');assert.match(e.get('.sv-reminder').textContent,/0 \/ 4.*跨天保留/);
 e.get('.sv-fight').click();pick('战斗');
 const {body}=last().options;
 assert.equal(body.seat,'open');
 const tamper=response();tamper.sparring.school.pupil=a;
 await ack(tamper);assert.notEqual(view(),'movie');
 pick('重试原操作');assert.deepEqual(last().options.body,body);
 await ack();assert.equal(view(),'result');pick('知道了');await ack();
 assert.equal(e.get('.sv-recruit').textContent,'我的徒弟');assert.ok(e.get('.sv-recruit').disabled);
 assert.equal(x.world.getKunta(a).dojoVisitors.students[0].account,b);
});
test('师徒 · 同人重新拜师后不接着上一代关系备战',async t=>{
 const {e,visit,pick,ack,view,response}=await fixture(t);
 await visit();pick('收徒弟');e.get('.sv-fight').click();
 e.document.emit('visibilitychange');const changed=response();
 changed.visit.venue.school.seat='left-11111111-aaaa-bbbb-cccc-123456789123';
 await ack(changed);
 assert.equal(view(),'visit');assert.match(e.app.textContent,/对手已变化/);
});

function startSchool(x,master,pupil){
 x.scene(master,'meditationRoom');x.scene(pupil,'meditationRoom');
 x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',13875) WHERE account=?").run(master);
 const {visit:{venue,day}}=x.world.getSparring(master,{target:pupil});
 const r=x.act(master,{action:'spar',mode:'recruit',target:pupil,opponent:pupil,seat:venue.school.seat,day,server:1,
  expectedRevision:x.revision(master),opponentRevision:venue.kunta.revision});
 assert.equal(r.sparring.titleWon,true);
}
test('我的师门 · 逐出前二次确认，错收据不能更新师门，按原请求重试后刷新四席',async t=>{
 const {e,x,a,b,ack,pick,view,last,response}=await fixture(t,{search:'?school=1'});
 startSchool(x,a,b);await ack();
 assert.equal(view(),'family');assert.equal(e.all('.family-tile').length,4);
 const calls=e.requests.length;
 pick('逐出 竹影');assert.equal(view(),'dismiss');pick('取消');
 assert.equal(e.requests.length,calls);assert.equal(view(),'family');
 pick('逐出 竹影');pick('确定逐出');
 const original=last().options.body;
 assert.equal(original.action,'dismissPupil');assert.equal(original.confirmed,true);
 const broken=response();broken.dismissal.pupil=a;
 await ack(broken);pick('重试原操作');assert.deepEqual(last().options.body,original);
 await ack();await ack();assert.equal(view(),'family');
 assert.match(e.get('.family-note').textContent,/已核对/);
 assert.equal(e.all('.family-empty').length,4);assert.equal(x.world.getKunta(b).dojoVisitors.holder,null);
});
test('我的师门 · 出师失败后返回师门，日内仍可拜访，另一次确认不能代替挑战',async t=>{
 const {e,x,a,b,ack,pick,view,last,response}=await fixture(t,{search:'?school=1'});
 startSchool(x,b,a);await ack();
 pick('退出师门');pick('取消');assert.equal(view(),'family');
 pick('退出师门');pick('接受考验');assert.equal(view(),'prepare');
 pick('取消备战');assert.equal(view(),'family');
 pick('退出师门');pick('接受考验');pick('战斗');
 assert.equal(last().options.body.mode,'graduate');assert.equal(last().options.body.target,b);
 const broken=response();broken.sparring.school.graduated=true;
 await ack(broken);pick('重试原操作');await ack();pick('知道了');await ack();
 assert.equal(view(),'family');assert.ok(e.button('今日已试').disabled);assert.equal(e.button('拜访师父').disabled,false);
 assert.equal(x.world.getKunta(a).dojoVisitors.holder.account,b);
});
test('我的师门 · 师父在备战时逐出徒弟，同步后退回当前师门，不再发送旧考验',async t=>{
 const {e,x,a,b,ack,pick,view}=await fixture(t,{search:'?school=1'});
 startSchool(x,b,a);await ack();
 pick('退出师门');pick('接受考验');
 const {visit:{venue,day}}=x.world.getSparring(b);
 x.act(b,{action:'dismissPupil',target:a,seat:venue.students[0].seat,day,server:1,expectedRevision:x.revision(b),confirmed:true});
 e.host.emit('box:dojo-changed',{detail:{account:a}});await ack();
 assert.equal(view(),'family');assert.equal(e.button('战斗'),undefined);assert.match(e.get('.family-master').textContent,/暂无师父/);
});

test('师父驾到 · 领取须再次确认，错回执保持原请求，返回后使用冻结的威力值',async t=>{
 const {e,x,a,b,ack,pick,view,last,response}=await fixture(t,{search:'?school=1'});
 startSchool(x,b,a);await ack();
 const calls=e.requests.length;
 pick('领取助战');pick('取消');assert.equal(e.requests.length,calls);
 pick('领取助战');pick('确认领取');
 const body=last().options.body;assert.equal(body.action,'claimMentor');
 assert.equal(body.confirmed,true);assert.equal(body.power,undefined);
 const broken=response(),power=broken.aidClaim.power;broken.aidClaim.power++;
 await ack(broken);pick('重试原操作');assert.deepEqual(last().options.body,body);
 await ack();await ack();assert.equal(view(),'family');
 assert.ok(e.button('已领取').disabled);
 assert.ok(e.get('.family-aid').textContent.includes('首击 +'+power));
});

test('我的师门 · 明细展示师徒经验，失联后按原收据核对，不能改余额或重复发放',async t=>{
 const {e,x,a,b,ack,pick,view,last,response}=await fixture(t,{search:'?school=1'});
 startSchool(x,a,b);await ack();
 x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',208) WHERE account=?").run(b);
 pick('师父奖励');await ack();assert.equal(view(),'reward');
 assert.match(e.get('.family-entry').textContent,/竹影.*208/);assert.match(e.get('.family-totals').textContent,/可领 20/);
 const before=e.profile.coins;
 pick('确认领取');const req=last(),fake=response();
 fake.mentorReward.after++;await ack(fake);
 assert.equal(e.profile.coins,before);pick('重试原操作');assert.deepEqual(last().options.body,req.options.body);
 await ack();await ack();assert.equal(view(),'reward');
 assert.ok(e.button('确认领取').disabled);assert.equal(e.profile.coins,x.world.getProfile(a).coins);
 assert.match(e.get('.family-note').textContent,/上次领取.*20.*不重复/);
 pick('刷新明细');await ack();assert.match(e.get('.family-note').textContent,/余下 8/);
 pick('返回师门');assert.equal(view(),'family');
});

test('师徒日限 · 师门面板刷新后保留昨天的两名徒弟，今天只能逐出一名，次日刷新可再逐出',async t=>{
 const {x,a,b,c,e,ack,pick,view,last}=await fixture(t,{search:'?school=1'});
 startSchool(x,a,b);x.advance(86400000);startSchool(x,a,c);
 x.advance(86400000);await ack();
 const meter=()=>e.get('.family-daily').textContent;
 assert.match(meter(),/反抗 1.*收徒 1.*抢徒 1.*踢徒 1.*零点重置/);
 pick('逐出 竹影');assert.match(e.app.textContent,/每天只能逐出一人/);pick('取消');
 assert.match(meter(),/踢徒 1/);
 pick('逐出 竹影');pick('确定逐出');await ack();await ack();
 assert.match(meter(),/反抗 1.*收徒 1.*抢徒 1.*踢徒 0/);
 const current=last();assert.ok(e.button('逐出 雨点').disabled);pick('逐出 雨点');
 assert.equal(view(),'family');assert.equal(last(),current);
 x.advance(86400000);pick('刷新名单');await ack();
 assert.match(meter(),/踢徒 1/);assert.ok(!e.button('逐出 雨点').disabled);
 assert.equal(e.all('.family-empty').length,3);
});

test('师徒日限 · 收过一人后仍能拜访、普通挑战，收徒按钮停用，名单回包越界时不能继续',async t=>{
 const {x,a,b,c,e,pick,view,ack,last}=await fixture(t);
 startSchool(x,a,c);await ack();pick('拜访 竹影 Lv1 的道场');await ack();
 assert.ok(e.button('收徒已用').disabled);
 const prev=last();pick('收徒已用');assert.equal(view(),'visit');assert.equal(last(),prev);
 pick('挑战');assert.equal(view(),'prepare');pick('取消备战');
 assert.equal(view(),'visit');
 const f=await fixture(t,{search:'?school=1'}),bad=f.response();
 bad.visit.mentorDaily.dismiss=2;await f.ack(bad);
 assert.equal(f.view(),'error');assert.ok(f.e.button('重新读取'));
 f.pick('重新读取');const prior=f.response();delete prior.visit.mentorDaily;await f.ack(prior);
 assert.equal(f.view(),'family');assert.equal(f.e.get('.family-daily'),null);
 assert.match(f.e.get('.family-note').textContent,/战胜师父/);
});
