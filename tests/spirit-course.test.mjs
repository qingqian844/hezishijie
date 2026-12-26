import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';

function course(t){
 const g=sceneActivity(t),{store,player,actors}=g;
 const a=player('闯关小将','spiritRoom');
 function enter(scene='spiritRoom',server=1){
  a.visit(scene,server);actors.get(a.account).owner=a.account;
  store.savePosition(a.account,{scene,server,visitOwner:a.account});
 }
 enter();store.chooseStarterSpirit(a.account,'numbMonkey');
 const read=()=>store.getSpirits(a.account).spirits;
 const act=b=>store.spiritAction(a.account,b,a.context);
 const instanceId=read().owned[0].instanceId;
 const open=()=>{
  const {day,entries,cleared}=read().course;
  return {action:'startFight',mode:'course',stage:cleared+1,instanceId,day,entries};
 };
 const move=f=>({action:'fightTurn',fightId:f.fightId,expectedTurn:f.turn,move:'element'});
 const finish=f=>{
  while(f.status==='active')f=act(move(f)).spirits.fight;
  assert.equal(f.status,'won');return f;
 };
 const play=()=>{
  const p=read().owned[0];
  if(p.hp<p.stats.maxHp||p.mp<p.stats.maxMp)act({action:'rest',instanceId});
  return finish(act(open()).fight);
 };
 const pick=(fightId,choice='spring')=>({action:'openCourseChest',fightId,choice});
 const drinks=()=>read().medicines.find(m=>m.id==='spring')?.count??0;
 return {...g,a,enter,read,act,open,move,finish,play,pick,drinks};
}

test('每日闯关 · 真实五场、两次宝箱、升级、次日重置，普通试炼、任务和周塔各自独立',t=>{
 const g=course(t),{a,act,open,read,play,pick,drinks,tick,db}=g;
 a.mission('1014',1);
 const {tower,event,course:c}=read();
 assert.equal(c.limit,5);assert.equal(c.compass.count,0);
 for(let n=1;n<=5;n++){
   const f=play(),s=read();
   assert.equal(f.reward.xp,8+2*n);
   assert.deepEqual(f.reward.compass,{itemId:'16011',count:1,total:n,source:f.fightId});
   assert.equal(s.course.entries,n);assert.equal(s.course.cleared,n);
   assert.equal(s.course.compass.count,n);
   assert.equal(f.reward.chest,n===3||n===5);
   if(!f.reward.chest)continue;
   assert.throws(()=>act(open()),{code:'SPIRIT_COURSE_CHEST'});
   assert.throws(()=>act(pick('wrong')),{code:'SPIRIT_COURSE_CHANGED'});
   const req=pick(f.fightId),v=act(req),rev=a.profile().revision;
   assert.equal(v.replayed,false);assert.equal(v.opened.stage,n);
   assert.equal(act(req).replayed,true);assert.equal(a.profile().revision,rev);
   assert.throws(()=>act(pick(f.fightId,'lemon')),{code:'SPIRIT_COURSE_CHANGED'});
   assert.equal(drinks(),n===3?1:2);assert.equal(read().course.chest,undefined);
 }
 assert.equal(read().owned[0].xp,70);
 assert.equal(read().event.remaining,event.remaining);assert.deepEqual(read().tower,tower);
 assert.equal(db.prepare('SELECT count(*) n FROM spirit_trial_results').get().n,0);
 assert.equal(a.progress().step,2);assert.throws(()=>act(open()),{code:'SPIRIT_COURSE_DONE'});
 const tomorrow=c.resetAt-g.now();
 tick(tomorrow-1);assert.equal(read().course.cleared,5);tick(1);
 assert.equal(read().course.cleared,0);assert.equal(read().course.entries,0);assert.equal(read().course.compass.count,5);
});

test('每日闯关 · 同请求并发不会重复扣次数、发指南针或领宝箱，未选择的宝箱跨日可取',async t=>{
 const g=course(t),{a,read,play,open,move,pick,tick,now,drinks}=g;
 const call=await activityApi(t,g),post=body=>call(a,'spirits/action',body);
 const start=open();
 for(const patch of [{entry:1},{xp:99},{won:true},{compass:900},{week:5},{cost:0}])
  assert.equal((await post({...start,...patch})).status,400);
 const pair=async body=>Promise.all([post(body),post(body)]);
 const res=await pair(start);
 assert.deepEqual(res.map(r=>r.status).sort(),[200,409]);assert.equal(read().course.entries,1);
 let f=read().fight;
 while(f.status==='active'){
   const out=await pair(move(f));
   assert.deepEqual(out.map(r=>r.status).sort(),[200,409]);f=read().fight;
 }
 assert.equal(read().course.compass.count,1);assert.equal((await post(start)).code,'SPIRIT_COURSE_CHANGED');
 play();const third=play();
 tick(read().course.resetAt-now());
 assert.equal(read().course.chest.fightId,third.fightId);assert.equal(read().course.entries,0);
 assert.equal((await post(open())).code,'SPIRIT_COURSE_CHEST');
 assert.equal((await post(pick(third.fightId,'unknown'))).status,400);
 const claims=await pair(pick(third.fightId));
 assert.ok(claims.every(r=>r.status===200));assert.equal(claims.filter(r=>r.replayed).length,1);
 assert.equal(drinks(),1);assert.equal(read().course.compass.count,3);
 assert.equal((await post(open())).fight.course.stage,1);
});

test('每日闯关 · 进场核对当前会话、站台、私人房间和互动，离场与旧操作不能跳关',t=>{
 const {a,store,actors,read,enter,open,act,move,finish}=course(t);
 const live=actors.get(a.account),cmd=open();
 assert.throws(()=>store.spiritAction(a.account,cmd),{code:'SPIRIT_COURSE_ROOM'});
 for(const patch of [{scene:'1'},{server:2},{sessionId:'old'},{owner:'other'},{teamId:9},{spiritInteraction:true}]){
  actors.set(a.account,{...live,...patch});assert.throws(()=>act(cmd),e=>e.status===409);
 }
 actors.set(a.account,live);
 for(const patch of [{stage:2},{day:0},{entries:2},{stage:'1'}])
  assert.throws(()=>act({...cmd,...patch}),{code:'SPIRIT_COURSE_CHANGED'});
 assert.equal(read().course.entries,0);
 enter('trialFire');assert.equal(read().course,undefined);
 assert.throws(()=>act(cmd),{code:'SPIRIT_COURSE_ROOM'});
 enter('spriteTrial');const f=act(cmd).fight;
 for(const [scene,server] of [['spiritRoom',1],['spriteTrial',2],['trialFire',1]]){
  enter(scene,server);assert.throws(()=>act(move(f)),{code:'SPIRIT_COURSE_ROOM'});
 }
 enter('spriteTrial');assert.equal(read().fight.turn,0);assert.equal(finish(f).reward.compass.count,1);
});

test('每日闯关 · 放弃、战败和超时扣本次机会，不给指南针，不影响普通试炼',t=>{
 const {a,db,act,open,read,tick,move}=course(t);
 const first=open(),f=act(first).fight;
 act({action:'abandonFight',fightId:f.fightId});
 assert.throws(()=>act(first),{code:'SPIRIT_COURSE_CHANGED'});
 const retry=act(open()).fight;tick(retry.expiresAt-retry.startedAt);
 assert.equal(read().fight.status,'abandoned');assert.equal(read().course.entries,2);
 for(let i=0;i<2;i++)act({action:'abandonFight',fightId:act(open()).fight.fightId});
 // Start the final entry with a wounded companion, then let the real
 // enemy counterattack. No assumptions about random damage rolls.
 const profile=a.profile();profile.inventory.spirits[0].hp=1;
 db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),a.account);
 const last=act(move(act(open()).fight)).spirits.fight;
 assert.equal(last.status,'lost');
 assert.equal(read().course.cleared,0);assert.equal(read().course.compass.count,0);
 act({action:'rest',instanceId:f.instanceId});
 assert.throws(()=>act(open()),{code:'SPIRIT_COURSE_DONE'});
 assert.equal(act({action:'startFight',mode:'trial',instanceId:f.instanceId}).fight.mode,'trial');
});

test('每日闯关 · 午夜前开战、重连后完成，存档失败不写指南针或额外扣入场',t=>{
 const g=course(t),{a,db,now,tick,act,open,read,move,finish}=g;
 tick(read().course.resetAt-now()-1);
 const cmd=open();
 const block=()=>db.exec("CREATE TRIGGER no_course BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'no course'); END;");
 const unblock=()=>db.exec('DROP TRIGGER no_course');
 block();assert.throws(()=>act(cmd),/no course/);unblock();assert.equal(read().course.entries,0);
 const f=act(cmd).fight;tick(1);
 block();assert.throws(()=>act(move(f)),/no course/);unblock();
 assert.equal(read().fight.turn,0);assert.equal(read().course.compass.count,0);
 const boot=createStore({filename:g.filename,now,getLiveActor:id=>g.actors.get(id)});
 try{
  const s=boot.getSpirits(a.account).spirits;
  assert.equal(s.fight.fightId,f.fightId);assert.equal(s.course.entries,0);
  finish(boot.spiritAction(a.account,move(f),a.context).spirits.fight);
  assert.equal(boot.getSpirits(a.account).spirits.course.compass.count,1);
 }finally{boot.close();}
 assert.equal(read().course.cleared,0);assert.equal(read().course.entries,0);
 assert.equal(act(open()).fight.course.stage,1);
});

test('每日闯关 · 最后一击和开宝箱遇到落盘失败，重试原操作只领取一份',t=>{
 const {db,read,act,move,open,finish,play,pick,drinks}=course(t);
 const failWhen=condition=>db.exec("CREATE TRIGGER stop_write BEFORE UPDATE ON spirit_state WHEN "+condition+" BEGIN SELECT RAISE(ABORT,'stop write'); END;");
 const restore=()=>db.exec('DROP TRIGGER stop_write');
 failWhen("json_extract(NEW.data,'$.compasses')=1");
 act(open());
 assert.throws(()=>finish(read().fight),/stop write/);
 assert.equal(read().fight.status,'active');assert.equal(read().owned[0].xp,0);
 assert.equal(read().course.cleared,0);assert.equal(read().course.compass.count,0);
 restore();
 const last=move(read().fight);
 assert.equal(act(last).spirits.course.compass.count,1);
 assert.throws(()=>act(last),{code:'FIGHT_FINISHED'});
 play();const claim=pick(play().fightId);
 failWhen("json_extract(NEW.data,'$.courseOpened') IS NOT NULL");
 assert.throws(()=>act(claim),/stop write/);assert.equal(drinks(),0);
 assert.ok(read().course.chest);restore();
 act(claim);act(claim);assert.equal(drinks(),1);assert.equal(read().course.chest,undefined);
});


function activateTrial({a,store,enter}){
 a.visit('4');
 const {slot,day,ticket}=store.getDreamTrial(a.account,a.context).trial;
 const {receipt}=store.dreamTrialAction(a.account,{action:'claim',confirmed:true,requestId:'trial-course-test-'+slot,day,slot,ticket},a.context);
 enter();
 return receipt.expiresAt;
}

test('密使双宝箱 · 实打五关，春水与胶囊分别查单，重复点击与迟到的上关回执都不增发',async t=>{
 const g=course(t),{a,play,pick,read,act,open,drinks,db}=g;
 const call=await activityApi(t,g),post=body=>call(a,'spirits/action',body);
 assert.equal(read().course.trialUntil,undefined);
 const end=activateTrial(g);
 assert.equal(read().course.trialUntil,end);
 const lemons=()=>read().medicines.find(m=>m.id==='lemon')?.count??0;
 const initial=lemons();
 play();play();const third=play();
 assert.equal(third.reward.chestCount,2);
 let c=read().course.chest;
 assert.equal(c.remaining,2);assert.equal(c.limit,2);
 const first=pick(third.fightId);
 for(const patch of [{ordinal:1},{remaining:0},{limit:2},{trialUntil:end}]){
  assert.equal((await post({...first,...patch})).status,400);
 }
 const both=await Promise.all([post(first),post(first)]);
 assert.deepEqual(both.map(r=>r.replayed).sort(),[false,true]);
 assert.deepEqual(both[0].opened,both[1].opened);
 c=read().course.chest;
 assert.equal(c.remaining,1);assert.deepEqual(c.choices.map(o=>o.id),['lemon']);
 assert.equal(drinks(),1);assert.equal(lemons(),initial);
 assert.throws(()=>act(open()),{code:'SPIRIT_COURSE_CHEST'});
 const second=pick(third.fightId,'lemon');
 assert.equal(act(second).opened.ordinal,2);
 play();const fifth=play();
 const two=await Promise.all([post(pick(fifth.fightId,'lemon')),post(pick(fifth.fightId))]);
 assert.deepEqual(two.map(v=>v.opened.ordinal).sort(),[1,2]);
 const rev=a.profile().revision,saved=read().course.opened;
 assert.equal(saved.stage,5);assert.equal(saved.remaining,0);
 assert.equal(read().course.chest,undefined);
 assert.deepEqual(act(first).opened,both[0].opened);assert.equal(act(second).replayed,true);
 assert.deepEqual(read().course.opened,saved);assert.equal(a.profile().revision,rev);
 assert.equal(db.prepare('SELECT count(*) n FROM spirit_course_chests').get().n,4);
 assert.equal(drinks(),2);assert.equal(lemons(),initial+2);assert.equal(read().course.compass.count,5);
});

test('密使双宝箱 · 剩余一箱跨零点、到期及重启，写入失败不吞箱或留假回执',t=>{
 const g=course(t),{a,play,read,pick,act,tick,now,db,drinks}=g;
 const end=activateTrial(g);
 play();play();const third=play();
 act(pick(third.fightId,'lemon'));
 tick(end-now());
 assert.equal(read().course.entries,0);assert.equal(read().course.trialUntil,undefined);
 const boot=createStore({filename:g.filename,now,getLiveActor:id=>g.actors.get(id)});
 try{
  const get=()=>boot.getSpirits(a.account).spirits.course;
  const take=()=>boot.spiritAction(a.account,pick(third.fightId),a.context);
  assert.equal(get().chest.remaining,1);
  db.exec("CREATE TRIGGER stop_second BEFORE UPDATE ON spirit_state BEGIN SELECT RAISE(ABORT,'stop second'); END;");
  assert.throws(take,/stop second/);assert.equal(get().chest.remaining,1);assert.equal(drinks(),0);
  assert.equal(db.prepare('SELECT count(*) n FROM spirit_course_chests').get().n,1);
  db.exec('DROP TRIGGER stop_second');
  assert.equal(take().opened.ordinal,2);assert.equal(take().replayed,true);
  assert.equal(get().chest,undefined);assert.equal(drinks(),1);
 }finally{boot.close();}
 play();play();assert.equal(play().reward.chestCount,1);
});

test('密使双宝箱 · 战斗进行中资格到期按胜利时计算，普通宝箱之后领体验也不会加箱',t=>{
 const g=course(t),{play,read,act,open,tick,now,finish,pick}=g;
 const end=activateTrial(g);tick(end-now()-1);
 play();play();
 act({action:'rest',instanceId:read().owned[0].instanceId});
 const third=act(open()).fight;
 tick(1);
 assert.equal(finish(third).reward.chestCount,1);
 activateTrial(g);
 assert.equal(read().course.chest.limit,1);
 assert.equal(act(pick(third.fightId)).opened.remaining,0);
 assert.throws(()=>act(pick(third.fightId,'lemon')),{code:'SPIRIT_COURSE_CHANGED'});
});

test('旧档未开宝箱仍可任选一份，旧回执不补发',t=>{
 const {a,db,read,act,pick,drinks,play}=course(t);play();
 const old={stage:3,fightId:'old-first',id:'lemon',name:'柠檬味胶囊',count:1};
 db.prepare("UPDATE spirit_state SET data=json_set(data,'$.courseOpened',json(?),'$.courseChest',json(?)) WHERE account=?")
   .run(JSON.stringify(old),JSON.stringify({stage:5,fightId:'old-final'}),a.account);
 assert.equal(act(pick('old-first','lemon')).replayed,true);
 assert.equal(read().course.chest.limit,1);
 assert.equal(read().course.chest.choices.length,2);
 assert.equal(act(pick('old-final')).opened.remaining,0);assert.equal(drinks(),1);
 assert.equal(read().course.chest,undefined);
});


function spendTurns(g,count=5){
 for(let n=0;n<count;n++){
  const f=g.act(g.open()).fight;
  g.act({action:'abandonFight',fightId:f.fightId});
 }
}
function buyEntry(g){
 const {day,entries,cleared}=g.read().course;
 return {action:'buyCourseEntry',requestId:randomUUID(),day,entries,stage:cleared+1,
   price:79,currency:'crystals',confirmed:true,walletRevision:g.store.getBoxCrystals(g.a.account).boxCrystals.revision};
}
function exchange({store,a,db},quantity=79){
 const p=a.profile();p.coins+=quantity*1000;
 db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
 return store.exchangeBoxCrystals(a.account,{requestId:randomUUID(),quantity,coinsPerCrystal:1000}).boxCrystals;
}

test('试炼加次 · 五次用完才报价，重复确认只扣一次 79 盒晶，额外一场也要实打',async t=>{
 const g=course(t),{a,act,open,read,finish,db}=g;
 const call=await activityApi(t,g),post=body=>call(a,'spirits/action',body);
 spendTurns(g,4);assert.equal(read().course.offer,undefined);
 assert.equal((await post(buyEntry(g))).code,'SPIRIT_COURSE_CHANGED');
 const f=act(open()).fight;
 assert.equal(read().course.offer,undefined);
 assert.equal((await post(buyEntry(g))).code,'SPIRIT_COURSE_CHANGED');
 act({action:'abandonFight',fightId:f.fightId});
 assert.deepEqual(read().course.offer,{price:79,currency:'crystals'});
 const poor=buyEntry(g),coins=a.profile().coins;
 assert.equal((await post(poor)).code,'BOX_CRYSTAL_INSUFFICIENT');assert.equal(a.profile().coins,coins);
 exchange(g,158);assert.equal((await post(poor)).code,'SPIRIT_COURSE_WALLET');
 const order=buyEntry(g);
 for(const patch of [{confirmed:false},{amount:1},{account:a.account},{requestId:'x'},{price:1},{currency:'coins'},{day:0},{stage:2},{entries:8}]){
   assert.notEqual((await post({...order,...patch})).status,200);
 }
 const out=await Promise.all([post(order),post(order)]);
 assert.deepEqual(out.map(v=>v.replayed).sort(),[false,true]);
 const paid=out[0].purchase;
 assert.deepEqual(out[1].purchase,paid);assert.equal(paid.crystalsSpent,79);
 assert.equal(paid.balanceAfter,79);assert.equal(out[0].boxCrystals.mallPoints,0);
 assert.equal(a.profile().coins,coins);assert.equal(read().course.entries,5);
 assert.equal(read().course.chanceId,paid.id);assert.equal(read().course.offer,undefined);
 assert.equal((await post(buyEntry(g))).code,'SPIRIT_COURSE_CHANGED');
 assert.equal((await post({...order,stage:2})).code,'SPIRIT_COURSE_CONFLICT');
 assert.equal((await post(open())).code,'SPIRIT_COURSE_CHANGED');
 assert.equal((await post({...open(),chanceId:randomUUID()})).code,'SPIRIT_COURSE_CHANGED');
 const cmd={...open(),chanceId:paid.id},two=await Promise.all([post(cmd),post(cmd)]);
 assert.deepEqual(two.map(row=>row.status).sort(),[200,409]);
 assert.equal(read().course.chanceId,undefined);
 assert.equal(read().course.offer,undefined);assert.equal(read().course.entries,6);
 assert.equal(read().fight.course.chanceId,paid.id);
 assert.equal(finish(read().fight).reward.compass.total,1);
 assert.equal(read().course.cleared,1);assert.equal(read().course.offer.price,79);
 const other=act(buyEntry(g));
 assert.equal(other.boxCrystals.balance,0);
 const again=act(order);
 assert.deepEqual(again.purchase,paid);assert.equal(again.spirits.course.chanceId,other.purchase.id);
 assert.equal(again.boxCrystals.balance,0);assert.equal(db.prepare('SELECT count(*) n FROM spirit_course_entries').get().n,2);
});

test('试炼加次 · 旧站台、访客、跨天或领取中不能扣款，通关后关闭报价',t=>{
 const g=course(t),{actors,a,act,read,pick,play,now,tick}=g;
 exchange(g);spendTurns(g,2);play();play();
 const third=play();
 assert.equal(read().course.offer,undefined);
 assert.throws(()=>act(buyEntry(g)),{code:'SPIRIT_COURSE_CHANGED'});
 act(pick(third.fightId));
 const cmd=buyEntry(g),live=actors.get(a.account);
 for(const patch of [{sessionId:'other'},{scene:'1'},{owner:'other'},{teamId:2},{server:2},{spiritInteraction:true}]){
  actors.set(a.account,{...live,...patch});assert.throws(()=>act(cmd),e=>e.status===409);
 }
 actors.set(a.account,live);
 tick(read().course.resetAt-now());
 assert.throws(()=>act(cmd),{code:'SPIRIT_COURSE_CHANGED'});
 play();play();act(pick(play().fightId));play();act(pick(play().fightId));
 assert.equal(read().course.offer,undefined);
 assert.throws(()=>act(buyEntry(g)),{code:'SPIRIT_COURSE_CHANGED'});
 assert.equal(g.store.getBoxCrystals(a.account).boxCrystals.balance,79);
});

test('试炼加次 · 跨日先走免费次数，再用旧机会，重启可查原付款，不接受旧出战按钮',t=>{
 const g=course(t),{a,now,tick,act,read,open}=g;
 exchange(g);spendTurns(g);
 const order=buyEntry(g),{purchase}=act(order);
 const chanceId=purchase.id,old={...open(),chanceId};
 tick(read().course.resetAt-now());
 assert.equal(read().course.entries,0);assert.equal(read().course.chanceId,chanceId);
 assert.throws(()=>act(old),{code:'SPIRIT_COURSE_CHANGED'});
 assert.throws(()=>act({...open(),chanceId}),{code:'SPIRIT_COURSE_CHANGED'});
 spendTurns(g);
 const boot=createStore({filename:g.filename,now,getLiveActor:id=>g.actors.get(id)});
 try{
  const send=body=>boot.spiritAction(a.account,body,a.context);
  assert.deepEqual(send(order).purchase,purchase);
  assert.equal(send({...open(),chanceId}).fight.course.entry,6);
  const current=send(order);assert.equal(current.replayed,true);
  assert.equal(current.spirits.course.chanceId,undefined);
  assert.equal(current.boxCrystals.balance,0);
 }finally{boot.close();}
});

test('试炼加次 · 扣款后写盘故障一起回滚，开战落盘失败保留额外机会',t=>{
 const g=course(t),{store,db,a,act,read,open}=g;
 const w=exchange(g);spendTurns(g);const order=buyEntry(g);
 const block=()=>db.exec("CREATE TRIGGER stop_entry BEFORE UPDATE ON spirit_state BEGIN SELECT RAISE(ABORT,'stop entry'); END;");
 const unblock=()=>db.exec('DROP TRIGGER stop_entry');
 block();assert.throws(()=>act(order),/stop entry/);unblock();
 assert.deepEqual(store.getBoxCrystals(a.account).boxCrystals,w);
 for(const table of ['spirit_course_entries','box_crystal_shop_receipts'])
   assert.equal(db.prepare('SELECT count(*) n FROM '+table).get().n,0);
 const {purchase}=act(order),cmd={...open(),chanceId:purchase.id};
 block();assert.throws(()=>act(cmd),/stop entry/);unblock();
 assert.equal(read().course.chanceId,purchase.id);assert.equal(read().course.entries,5);
 assert.equal(act(cmd).fight.course.chanceId,purchase.id);
});

function restConfirmation(g){
 const {owned,restOffer}=g.read();
 return {action:'rest',instanceId:owned[0].instanceId,confirmed:true,
   expectedRevision:g.a.profile().revision,...restOffer};
}

test('精灵恢复 · 费用报价绑定本人、实例和版本，普通与密使并发各成功一次',async t=>{
 const g=course(t),{a,read,play,act,player}=g;
 const call=await activityApi(t,g),post=body=>call(a,'spirits/action',body);
 const other=player('另一名小将','spiritRoom');
 for(const trial of [false,true]){
   const until=trial?activateTrial(g):null;
   play();
   const ask=restConfirmation(g),old=read().owned[0],coins=a.profile().coins;
   assert.equal(ask.price,trial?0:5);assert.equal(ask.trialUntil,until);
   for(const [patch,code] of [[{price:trial?5:0},'REST_PRICE'],[{price:-1},'REST_CONFIRM'],
     [{expectedRevision:ask.expectedRevision-1},'SPIRIT_CHANGED'],[{confirmed:false},'REST_CONFIRM'],
     [{trialUntil:123},'REST_PRICE'],[{hp:100},'SPIRIT_FIELDS'],[{coins:0},'SPIRIT_FIELDS']]){
     assert.throws(()=>act({...ask,...patch}),{code});
   }
   assert.notEqual((await call(other,'spirits/action',ask)).status,200);
   assert.equal(a.profile().coins,coins);assert.deepEqual(read().owned[0],old);
   const pair=await Promise.all([post(ask),post(ask)]);
   assert.deepEqual(pair.map(r=>r.status).sort(),[200,409]);
   const result=pair.find(r=>r.status===200);
   assert.deepEqual(result.restored,{price:ask.price,trialUntil:until,instanceId:old.instanceId,
     coinsBefore:coins,coinsAfter:coins-ask.price,hpBefore:old.hp,mpBefore:old.mp,hp:old.stats.maxHp,mp:old.stats.maxMp});
   assert.equal(a.profile().coins,coins-ask.price);assert.equal(read().owned[0].mp,old.stats.maxMp);
   assert.throws(()=>act(restConfirmation(g)),{code:'SPIRIT_ALREADY_RESTED'});
 }
});

test('精灵恢复 · 刚到期或刚领体验均需重看费用，保存失败不会先扣费或加血',t=>{
 const g=course(t),{a,read,act,play,tick,now,db}=g;
 play();const normal=restConfirmation(g);
 const expiry=activateTrial(g);
 assert.throws(()=>act(normal),{code:'REST_PRICE'});
 const free=restConfirmation(g);tick(expiry-now()-1);assert.equal(read().restOffer.price,0);
 tick(1);const before=a.profile();
 assert.throws(()=>act(free),{code:'REST_PRICE'});assert.deepEqual(a.profile(),before);
 const paid=restConfirmation(g);
 db.exec("CREATE TRIGGER stop_rest BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'stop rest'); END");
 assert.throws(()=>act(paid),/stop rest/);db.exec('DROP TRIGGER stop_rest');
 assert.deepEqual(a.profile(),before);
 const result=act(paid);assert.equal(result.restored.price,5);
 assert.equal(result.profile.coins,before.coins-5);
});

test('精灵恢复 · 旧请求格式仍可恢复，按当前有效密使资格免费，战斗占用期禁用',t=>{
 const g=course(t),{a,act,open,finish}=g;
 activateTrial(g);
 const f=act(open()).fight,restore=()=>act({action:'rest',instanceId:f.instanceId});
 assert.throws(restore,{code:'SPIRIT_BUSY'});
 finish(f);const before=a.profile();
 const r=restore();assert.equal(r.restored.price,0);assert.equal(r.profile.coins,before.coins);
 assert.equal(r.spirits.owned[0].hp,r.spirits.owned[0].stats.maxHp);
});

function levelEggTest(t,xp=1800){
 const g=course(t),{db,a,read}=g;
 const setXp=xp=>db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.spirits[0].xp',?) WHERE account=?").run(xp,a.account);
 setXp(xp);
 const view=()=>read().levelGift;
 const body=(id='thunderMice')=>{
   view();
   return {action:'claimLevelEgg',id,server:1,confirmed:true,expectedRevision:a.profile().revision};
 };
 return {...g,setXp,view,body};
}

test('成长礼 · 9 级还差一次培养，10 级可选，手动孵化后读旧收据不再发放',t=>{
 const {act,a,read,view,body,tick,store}=levelEggTest(t,1780);
 assert.deepEqual(view(),{threshold:10,highest:9,space:true,eligible:false,claimed:null});
 assert.throws(()=>act(body()),{code:'LEVEL_EGG_REQUIRED'});
 const instanceId=read().owned[0].instanceId;
 act({action:'train',instanceId});tick(10000);
 assert.equal(view().eligible,false);
 act({action:'finishTraining',instanceId});assert.equal(view().highest,10);assert.equal(view().eligible,true);
 const pick=body(),coins=a.profile().coins,result=act(pick),{eggId}=result.claimed;
 assert.equal(result.replayed,false);assert.equal(result.claimed.level,10);
 assert.equal(result.profile.coins,coins);
 assert.equal(view().eligible,false);assert.deepEqual(view().claimed,result.claimed);
 assert.deepEqual(act(pick).claimed,result.claimed);
 const [egg]=read().eggs;
 assert.equal(egg.eggId,eggId);assert.equal(egg.id,pick.id);
 assert.ok(egg.manual&&!egg.starter&&egg.startedAt===null);
 assert.throws(()=>act(body('dropBaby')),{code:'LEVEL_EGG_TAKEN'});
 act({action:'startHatch',eggId});tick(5000);
 const done=act({action:'hatch',eggId});
 assert.equal(done.hatched.location,'storage');assert.equal(done.hatched.id,pick.id);
 assert.ok(done.spirits.discovered.includes(pick.id));
 act({action:'release',instanceId:done.hatched.instanceId});
 const after=a.profile();assert.equal(after.coins,coins);assert.equal(act(pick).replayed,true);
 assert.deepEqual(a.profile(),after);assert.equal(read().eggs.length,0);
 assert.throws(()=>store.chooseStarterEgg(a.account,'dropBaby'),{code:'STARTER_ALREADY_CHOSEN'});
});

test('成长礼 · 不可在别家、断线或异站领取，等级只看自己当前拥有的精灵',t=>{
 const {view,read,act,body,actors,a,player,store}=levelEggTest(t);
 const friend=player('松子同学','spiritRoom'),id=read().owned[0].instanceId;
 const self=actors.get(a.account),ask=body();
 for(const field of [{owner:friend.account},{scene:'spriteTrial'},{server:2},{sessionId:''}]){
   actors.set(a.account,{...self,...field});assert.throws(()=>act(ask),{code:'BOSS_LOCATION'});
 }
 actors.set(a.account,{...self,spiritInteraction:true});assert.throws(()=>act(ask),{code:'SPIRIT_BUSY'});
 actors.set(a.account,self);
 store.savePosition(a.account,{server:1,scene:'spiritRoom',visitOwner:friend.account});
 assert.equal(view(),undefined);assert.throws(()=>act(ask),{code:'BOSS_LOCATION'});
 store.savePosition(a.account,{server:1,scene:'spiritRoom',visitOwner:a.account});
 act({action:'release',instanceId:id});
 assert.equal(view().highest,0);assert.equal(view().eligible,false);
 assert.throws(()=>act(body()),{code:'LEVEL_EGG_REQUIRED'});
 act({action:'restore',instanceId:id});
 assert.equal(view().eligible,true);assert.equal(read().owned[0].location,'storage');
 assert.throws(()=>act(ask),{code:'SPIRIT_CHANGED'});
 for(const [patch,code] of [[{id:'iceBeard'},'INVALID_SPIRIT'],[{id:'moneyCat'},'INVALID_SPIRIT'],
   [{confirmed:false},'LEVEL_EGG_CONFIRM'],[{level:10},'SPIRIT_FIELDS'],[{price:0},'SPIRIT_FIELDS'],
   [{starter:true},'SPIRIT_FIELDS'],[{server:2},'BOSS_LOCATION']]){
    assert.throws(()=>act({...body(),...patch}),{code});
 }
 assert.equal(read().eggs.length,0);assert.equal(act(body('numbMonkey')).claimed.id,'numbMonkey');
});

test('成长礼 · 同时选同种只发一枚，迟到的另一选择不可覆盖，两个账号各领各的',async t=>{
 const g=levelEggTest(t),{a,player,store,db,actors,body,read}=g;
 const call=await activityApi(t,g),request=body();
 const pair=await Promise.all([call(a,'spirits/action',request),call(a,'spirits/action',request)]);
 assert.deepEqual(pair.map(p=>p.status),[200,200]);assert.deepEqual(pair.map(p=>p.replayed).sort(),[false,true]);
 assert.equal(pair[0].claimed.eggId,pair[1].claimed.eggId);assert.equal(pair[0].profile.revision,pair[1].profile.revision);
 const other=player('火花学员','spiritRoom');actors.get(other.account).owner=other.account;
 store.chooseStarterSpirit(other.account,'seedBaby');
 db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.spirits[0].xp',1800) WHERE account=?").run(other.account);
 const info=store.getSpirits(other.account);
 const race=await Promise.all(['seedBaby','dropBaby'].map(id=>call(other,'spirits/action',{...request,id,expectedRevision:info.profile.revision})));
 assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
 const [egg]=store.getSpirits(other.account).spirits.eggs;
 assert.equal(egg.id,race.find(r=>r.status===200).claimed.id);
 assert.notEqual(egg.eggId,read().eggs[0].eggId);assert.equal(read().eggs.length,1);
});

test('成长礼 · 仓满或事务失败不吞资格，已有同种普通蛋不会被换掉',t=>{
 const {db,a,body,act,view,read}=levelEggTest(t);
 db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',10000) WHERE account=?").run(a.account);
 const [first]=Array.from({length:44},()=>act({action:'buyEgg',id:'seedBaby',incubation:'manual'}).egg);
 assert.equal(read().eggs.length,44);assert.equal(view().space,false);
 assert.throws(()=>act(body()),{code:'SPIRIT_CAPACITY'});
 assert.equal(view().claimed,null);
 act({action:'startHatch',eggId:first.eggId});
 const born=act({action:'instantHatch',eggId:first.eggId}).hatched;
 assert.equal(view().space,false);
 act({action:'release',instanceId:born.instanceId});
 assert.equal(view().space,true);
 const before=read().eggs,choice=body('seedBaby');
 db.exec("CREATE TRIGGER no_gift BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'stop gift'); END");
 assert.throws(()=>act(choice),/stop gift/);db.exec('DROP TRIGGER no_gift');
 assert.equal(view().claimed,null);assert.deepEqual(read().eggs,before);
 const result=act(choice);
 assert.equal(result.spirits.eggs.length,44);assert.deepEqual(result.spirits.eggs.slice(0,43),before);
 assert.equal(result.spirits.eggs.at(-1).eggId,result.claimed.eggId);
});

const competitionDay=86400000;
function wingCourse(t,{joined=true,days=3}={}){
 const g=course(t),{a,store,db,tick,now}=g;
 const board=()=>store.getSports(a.account,a.context).sports;
 const join=()=>store.sportsAction(a.account,{action:'join',answers:[3,2,1],ticket:board().ticket,requestId:randomUUID()},a.context);
 if(joined)join();
 const week=board().wings.now.week;
 const at=(n,delta=0)=>tick(week+n*competitionDay+delta-now());
 const score=()=>board().wings.now.matches.find(m=>m.id==='course').me;
 const list=()=>db.prepare("SELECT * FROM sports_wings WHERE kind='course' ORDER BY rowid").all();
 const snapshot=()=>['users','spirit_state','sports_wings','sports_diamonds'].map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
 at(days);
 return {...g,week,at,board,join,score,list,snapshot};
}

test('勇闯试炼场 · 周日和周一各五次，第 N 关得 20N，指南针、宝箱和第四季互不重复',t=>{
 const g=wingCourse(t),{a,at,week,read,act,board,score,play,pick,list}=g;
 const before=board().diamonds.now.matches[1].me;
 assert.equal(board().wings.current,'course');assert.equal(board().wings.closes,week+5*competitionDay);
 assert.equal(read().course.wingWeek,week);
 for(const day of [3,4]){
  if(day===4){at(4);g.enter('spriteTrial');}
  assert.equal(read().course.entries,0);assert.equal(read().course.cleared,0);
  for(let stage=1;stage<=5;stage++){
   const f=play(),plays=(day-3)*5+stage,total=(day-3)*300+stage*(stage+1)*10;
   assert.equal(f.course.wingWeek,week);
   assert.deepEqual(f.reward.sports,{itemId:'60015',kind:'course',week,source:'course:'+f.fightId,amount:stage*20,total,plays});
   assert.equal(read().course.compass.count,plays);assert.equal(list().at(-1).points,stage*200);
   if(f.reward.chest){
    const claim=pick(f.fightId);act(claim);assert.equal(act(claim).replayed,true);
    assert.equal(list().length,plays);
   }
   assert.deepEqual(score(),{points:total,plays,rank:1});
   assert.equal(board().wings.now.matches[1].rows[0].points,total);
   assert.equal(board().wings.now.board.find(s=>s.id===board().team).points,total);
  }
  assert.throws(()=>act(g.open()),{code:'SPIRIT_COURSE_DONE'});
 }
 assert.deepEqual(board().diamonds.now.matches[1].me,before);assert.equal(board().wings.now.matches[0].me.points,0);
 at(5,-1);assert.equal(board().wings.current,'course');
 at(5);assert.equal(board().wings.now.matches[1].state,'closed');assert.equal(read().course.wingWeek,undefined);
 assert.deepEqual(board().wings.now.board[0].cups,[1,0,0]);
 at(7);assert.equal(score().points,0);assert.equal(board().wings.last.matches[1].me.points,600);
 assert.equal(board().prizes.last.entered,false);assert.equal(list().length,10);
 const boot=createStore({filename:g.filename,now:g.now,getLiveActor:id=>g.actors.get(id)});
 try{
  assert.equal(boot.getSports(a.account,a.context).sports.wings.last.matches[1].me.points,600);
  assert.equal(boot.getSpirits(a.account).spirits.fight.reward.sports.total,600);
 }finally{boot.close();}
});

test('勇闯试炼场 · 同一战局重试不能再次入榜，接口拒绝客端指定过关分数或赛周',async t=>{
 const g=wingCourse(t),{a,act,at,week,read,open,move,list,score}=g;
 const call=await activityApi(t,g),post=body=>call(a,'spirits/action',body);
 const cmd=open();
 for(const patch of [{sports:{}},{wingWeek:week},{points:1},{source:'fake'}])
  assert.equal((await post({...cmd,...patch})).status,400);
 let f=act(cmd).fight;
 assert.equal((await post({...move(f),sports:{amount:500}})).status,400);
 while(f.status==='active'){
  const pair=await Promise.all([post(move(f)),post(move(f))]);
  assert.deepEqual(pair.map(r=>r.status).sort(),[200,409]);f=read().fight;
 }
 assert.equal(f.status,'won');assert.equal(list().length,1);assert.equal(score().points,20);
 assert.equal((await post(move(f))).status,409);
 at(4);assert.equal(list().length,1);assert.equal(read().course.entries,0);
});

test('勇闯试炼场 · 赛前、跨赛段、未报名、中途补报、旧战局只能拿普通奖；场内跨日按开战日占用次数',t=>{
 for(const mode of ['before','after','none','late','old','midnight']){
  using entry=wingCourse(t,{joined:!['none','late'].includes(mode),days:2});
  const {db,at,finish,read,act,join,open,score,list}=entry;
  const day=mode==='after'?5:mode==='before'?3:4;
  at(day,-1);const f=act(open()).fight;
  if(mode==='late')join();
  if(mode==='old')db.exec("UPDATE spirit_state SET data=json_remove(data,'$.fight.course.wingWeek')");
  at(day);
  const won=finish(f);
  assert.equal(won.reward.xp,10);assert.equal(read().course.compass.count,1);
  assert.equal(read().course.entries,0);
  assert.equal(won.reward.sports?.amount,mode==='midnight'?20:undefined,mode);
  assert.equal(score().plays,mode==='midnight'?1:0);assert.equal(list().length,score().plays);
 }
});

test('勇闯试炼场 · 放弃用掉免费入场，普通第 5 次仍可得分，另购入场券只奖励正常经验与指南针',t=>{
 const g=wingCourse(t),{read,act,open,play,finish,score,list}=g;
 spendTurns(g,4);assert.equal(score().plays,0);
 const fifth=play();assert.equal(fifth.course.entry,5);assert.equal(fifth.reward.sports.amount,20);
 exchange(g);const {purchase}=act(buyEntry(g));
 act({action:'rest',instanceId:fifth.instanceId});
 const f=act({...open(),chanceId:purchase.id}).fight;
 assert.equal(f.course.entry,6);assert.equal(f.course.wingWeek,undefined);
 const extra=finish(f);
 assert.equal(extra.reward.stage,2);assert.equal(extra.reward.sports,undefined);
 assert.equal(read().course.compass.count,2);assert.deepEqual(score(),{points:20,plays:1,rank:1});
 assert.equal(list().length,1);
});

test('勇闯试炼场 · 记分前和落盘后故障均不多给，退出、访客房换站和连接中断没有奖励',t=>{
 for(const trigger of ['BEFORE INSERT ON sports_wings','AFTER UPDATE ON spirit_state WHEN json_extract(NEW.data,\'$.fight.status\')=\'won\'']){
  using entry=wingCourse(t);
  const {act,db,a,open,move,read,list,score,actors,snapshot}=entry;
  let f=act(open()).fight;
  const actor=actors.get(a.account);
  for(const patch of [{owner:'other'},{server:2},{scene:'spriteTrial'},{sessionId:'other'}]){
   actors.set(a.account,{...actor,...patch});assert.throws(()=>act(move(f)),{code:'SPIRIT_COURSE_ROOM'});
   assert.equal(list().length,0);
  }
  actors.set(a.account,actor);
  db.exec("CREATE TRIGGER stop_wing "+trigger+" BEGIN SELECT RAISE(ABORT,'stop wing'); END");
  let cmd,before;
  assert.throws(()=>{
   while(f.status==='active'){
    before=snapshot();cmd=move(f);f=act(cmd).spirits.fight;
   }
  },/stop wing/);
  assert.deepEqual(snapshot(),before);assert.equal(score().points,0);assert.equal(read().course.compass.count,0);
  db.exec('DROP TRIGGER stop_wing');
  assert.equal(act(cmd).spirits.fight.reward.sports.amount,20);
  assert.throws(()=>act(cmd));assert.equal(list().length,1);assert.equal(read().course.compass.count,1);
 }
});
