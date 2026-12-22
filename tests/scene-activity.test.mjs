import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {activityApi,sceneActivity} from './helpers/scene-activity.mjs';

async function merchant(t){
  const x=sceneActivity(t),a=x.player('路上的盒子','midao'),b=x.player('路边的盒子','3');
  const {store}=x,profiles=[],updates=[];
  const req=await activityApi(t,x,{onProfile:p=>profiles.push(p.account),onKunta:(account,revision)=>updates.push([account,revision])});
  const read=(who=a)=>req(who,'kunta/merchant');
  const send=(body,who=a)=>req(who,'kunta/action',body);
  const guard=()=>store.getKunta(a.account).kunta;
  const sale=(fields={})=>({action:'sellMaterial',itemId:'64000001',scene:'3',server:1,requestId:randomUUID(),expectedRevision:guard().revision,...fields});
  const act=body=>store.kuntaAction(a.account,{requestId:randomUUID(),expectedRevision:guard()?.revision??0,...body});
  store.yinweiMissionAction(a.account,{action:'guard',missionId:1});act({action:'enroll'});
  a.visit('meditationRoom');const job=act({action:'startTraining',courseId:1}).trainingReceipt;
  x.tick(3600001);act({action:'claimTraining',trainingId:job.trainingId});
  a.visit('3');a.mission('1032',3);
  return {...x,read,send,guard,sale,a,b,req,profiles,updates};
}

test('路易88：用真实训练所得完成城西轶事，两个相同请求只扣一份材料，任务奖励仍须另领',async t=>{
  const {read,send,sale,a,b,guard,profiles,updates,store}=await merchant(t);
  const shop=await read(),coins=a.profile().coins,gear=guard().bag;
  assert.equal(shop.status,200);assert.equal(shop.enrolled,true);
  assert.deepEqual(shop.offers.map(i=>[i.itemId,i.name,i.count,i.price]),[['64000001','橡皮筋',5,3],['64000002','臭臭泥',1,6]]);
  assert.equal((await read(b)).enrolled,false);
  assert.equal(a.progress().status,'active');
  assert.throws(()=>store.recordTrustedAction(a.account,'specialAction',{action:'yinweiSale',receiptId:randomUUID(),success:true}),{code:'MISSION_EVIDENCE'});
  const body=sale(),r=await Promise.all([send(body),send(body)]);
  assert.deepEqual(r.map(v=>v.status),[200,200]);assert.equal(r.filter(v=>v.replayed).length,1);
  for(const v of r){
    assert.equal(v.advanced,true);assert.equal(v.sale.coinsAdded,3);
    assert.equal(v.profile.coins,coins+3);assert.equal(v.merchant.offers[0].count,4);
    assert.equal(v.kuntaUpdated,undefined);
  }
  assert.equal(a.progress().status,'ready');assert.equal(a.profile().coins,coins+3);
  assert.deepEqual(profiles,[a.account]);assert.deepEqual(updates,[[a.account,shop.revision+1]]);
  assert.equal((await send({...body,itemId:'64000002'})).status,409);
  assert.equal((await send({...body,requestId:randomUUID()})).status,409);
  const mud=await send(sale({itemId:'64000002'}));
  assert.equal(mud.status,200);assert.equal(mud.advanced,false);assert.equal(guard().dojo.mud,0);
  assert.equal((await send(sale({itemId:'64000002'}))).status,409);
  const replay=await send(body);assert.equal(replay.profile.coins,coins+9);assert.equal(replay.merchant.offers[1].count,0);
  assert.deepEqual(guard().bag,gear);assert.equal(guard().dojo.bands,4);
  assert.equal(store.missionAction(a.account,{action:'claim',missionId:'1032'}).reward.coins,240);
  assert.equal(a.profile().coins,coins+249);
});

test('隐卫材料收购：海滩可交易但不能交城西任务；核对会话、场景、服务器、材料和版本',async t=>{
  const {req,a,b,send,sale,read,guard,actors}=await merchant(t);
  const coins=a.profile().coins;
  assert.equal((await req(null,'kunta/merchant')).status,401);
  assert.equal((await req(a,'kunta/merchant?who=x')).status,400);
  assert.equal((await send(sale({expectedRevision:0}),b)).status,409);
  for(const fields of [{price:500},{quantity:3},{itemId:'local:wood'},{itemId:'60040002'},{itemId:'constructor'},{itemId:64000001},{earned:1000},{expectedRevision:'3'}])
    assert.equal((await send(sale(fields))).status,400);
  const live=actors.get(a.account);
  for(const extra of [{scene:'beach'},{server:2},{sessionId:'other'}]){
    actors.set(a.account,{...live,...extra});
    assert.equal((await read()).status,409);assert.equal((await send(sale())).status,409);
  }
  a.visit('tower1F');assert.equal((await read()).status,409);
  a.visit('beach',2);assert.equal((await send(sale())).status,409);
  assert.equal((await send(sale({scene:'beach'}))).status,409);
  assert.equal(guard().dojo.bands,5);assert.equal(a.profile().coins,coins);
  const body=sale({scene:'beach',server:2}),v=await send(body);
  assert.equal(v.status,200);assert.equal(v.advanced,false);assert.equal(v.merchant.scene,'beach');
  a.visit('3');assert.equal((await send(body)).status,409);
  assert.equal(a.progress().status,'active');assert.equal(guard().dojo.bands,4);
  assert.equal(a.profile().coins,coins+3);
});

test('收购交易：余额上限回滚材料、任务、版本与回执，余额恢复后原请求可用',async t=>{
  const {a,db,send,sale,guard}=await merchant(t);
  const set=coins=>db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(coins,a.account);
  const body=sale();set(1000000000);assert.equal((await send(body)).status,400);
  assert.equal(a.progress().status,'active');assert.equal(guard().dojo.bands,5);
  assert.equal(guard().revision,body.expectedRevision);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM kunta_events WHERE source_kind='merchant'").get().n,0);
  set(23);const v=await send(body);assert.equal(v.advanced,true);assert.equal(v.profile.coins,26);
});

test('包裹、包子铺双版本与农舍的任务只认本步骤开局并正常取得的成绩；24 点改由牌桌核验',async t=>{
  const x=sceneActivity(t),req=await activityApi(t,x);
  for(const [scene,id,index,gameId,score,coins] of [
    ['mail','1026',1,'mailhelper',3,0],['baozipu','1033',2,'catchbaozi',2,2],
    ['baozipu','1033',2,'dumplings',80,4],
    // 咖啡馆的 1035 任务见 24point.test.mjs：须提交一整副牌的算式，不再接受裸分数。
    ['nongshe','1042',2,'jiaozi',7,7]
  ]){
    const a=x.player('分拣能手',scene);
    const start=async()=>{const r=await req(a,'rewards/start',{gameId});assert.equal(r.status,200);x.tick(20000);return r.ticket;};
    const claim=(ticket,points=score)=>req(a,'rewards/claim',{ticket,score:points});
    const old=await start();a.mission(id,index);
    assert.equal((await claim(old)).taskAdvanced,undefined);
    assert.throws(()=>x.store.recordTrustedAction(a.account,'gameSettled',{gameId,roundId:randomUUID(),score,completed:true}),{code:'MISSION_EVIDENCE'});
    assert.equal((await claim(await start(),0)).taskAdvanced,undefined);
    a.visit('3');const elsewhere=await start();a.visit(scene);
    assert.equal((await claim(elsewhere)).taskAdvanced,undefined);
    const away=await start();a.visit('3');assert.equal((await claim(away)).taskAdvanced,undefined);
    a.visit(scene);assert.equal(a.progress().stepIndex,index);
    const ticket=await start(),before=a.profile().coins;
    const r=await claim(ticket);assert.equal(r.taskAdvanced,true,gameId);
    assert.equal(a.profile().coins,before+coins);assert.equal(a.progress().stepIndex,index+1);
    assert.equal((await claim(ticket)).status,409);assert.equal(a.profile().coins,before+coins);
  }
});

test('包一笼的 dumplings 不是食神饺子会，奖励互不冒认，不影响续玩和清理旧票',t=>{
  const x=sceneActivity(t),a=x.player('包子师傅','nongshe');a.mission('1042',2);
  const first=x.store.startReward(a.account,'dumplings');x.tick(20000);
  assert.equal(x.store.claimReward(a.account,first.ticket,150).taskAdvanced,undefined);
  assert.equal(a.progress().stepIndex,2);
  const start=()=>x.store.startReward(a.account,'jiaozi'),count=()=>x.db.prepare('SELECT count(*) AS n FROM mission_game_starts').get().n;
  start();x.tick(20000);const live=start();assert.equal(count(),1);
  x.tick(20000);assert.equal(x.store.claimReward(a.account,live.ticket,10).taskAdvanced,true);
  assert.equal(a.progress().status,'ready');
});

test('小强训练师：原训练奖励只花一次，升级只改选中实例，私有背包、公开卡片与真实战斗同步',async t=>{
 const {a,store,guard,send,req,updates,db}=await merchant(t);a.visit('tower1F');
 const kit=await req(a,'kunta/trainer'),gear=kit.gear[0],before=guard(),coins=a.profile().coins;
 assert.equal(kit.gear.length,1);assert.equal(gear.rank,0);assert.equal(gear.equipped,true);
 assert.deepEqual(gear.next,{level:1,bands:3,orders:2});
 const body={action:'temper',instanceId:gear.instanceId,server:1,scene:kit.scene,requestId:randomUUID(),expectedRevision:kit.revision};
 const results=await Promise.all([send(body),send(body)]);assert.deepEqual(results.map(r=>r.status),[200,200]);
 assert.equal(results.filter(r=>r.replayed).length,1);assert.deepEqual(updates,[[a.account,kit.revision+1]]);
 for(const r of results){assert.equal(r.trainer.gear[0].rank,1);assert.equal(r.upgrade.orders,2);assert.equal(r.upgrade.bands,3);}
 const after=guard(),pub=store.getPublicKunta(a.account);
 assert.equal(after.secretOrders,before.secretOrders-2);assert.equal(after.dojo.bands,before.dojo.bands-3);
 assert.equal(after.loadout.weapon.instanceId,gear.instanceId);assert.equal(after.loadout.weapon.rank,1);
 assert.equal(pub.strength,after.strength);assert.equal(pub.strength,before.strength+1);assert.equal(pub.loadout.weapon.instanceId,undefined);
 assert.equal(pub.loadout.weapon.name,'修炼木剑 +1');assert.equal(JSON.stringify(pub).includes(gear.instanceId),false);
 assert.equal(after.combat.attackDamage,before.combat.attackDamage+1);assert.equal(a.profile().coins,coins);
 assert.equal(db.prepare('SELECT count(*) n FROM kunta_item_ranks').get().n,1);
 assert.equal((await send({...body,requestId:randomUUID()})).status,409);
 const fight=await send({action:'startTower',targetId:1000,requestId:randomUUID(),expectedRevision:after.revision});
 assert.equal(fight.kunta.tower.combat.attackDamage,after.combat.attackDamage);
 assert.equal((await send({...body,requestId:randomUUID(),expectedRevision:guard().revision})).code,'KUNTA_BUSY');
});
test('小强训练师：异服跨层、非本人装备、冒充消耗或突破上限均拒绝；未佩戴时不加成，换回仍有效',async t=>{
 const {a,b,db,send,req,guard,actors}=await merchant(t);
 assert.equal((await req(a,'kunta/trainer')).status,409);a.visit('tower9F');b.visit('tower9F');
 const weapon=guard().bag.find(i=>i.type==='weapon'),talisman=guard().bag.find(i=>i.type==='talisman');
 const body=(patch={})=>({action:'temper',instanceId:weapon.instanceId,server:1,scene:'tower9F',requestId:randomUUID(),expectedRevision:guard().revision,...patch});
 const live=actors.get(a.account);
 for(const patch of [{server:2},{scene:'tower8F'},{sessionId:'different'}]){
  actors.set(a.account,{...live,...patch});assert.equal((await send(body())).status,409);
 }
 actors.set(a.account,live);
 assert.equal((await req(b,'kunta/trainer')).enrolled,false);
 assert.equal((await send(body({instanceId:talisman.instanceId}))).status,403);
 assert.equal((await send(body({instanceId:'missing'}))).status,403);
 for(const patch of [{rank:3},{orders:0},{strength:999},{account:b.account}])assert.equal((await send(body(patch))).status,400);
 assert.equal((await send(body({scene:'tower8F'}))).status,409);
 const update=(xp,bands,orders)=>db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',?,'$.dojo.bands',?,'$.secretOrders',?) WHERE account=?").run(xp,bands,orders,a.account);
 update(0,0,9);assert.equal((await send(body())).code,'KUNTA_RANK_SUPPLIES');
 update(0,30,30);const first=body();assert.equal((await send(first)).upgrade.rank,1);
 assert.equal((await send(body())).code,'KUNTA_ITEM_LEVEL');
 update(3000,30,30);
 const equip=(on)=>send({action:on?'equip':'unequip',slot:'weapon',requestId:randomUUID(),expectedRevision:guard().revision,...on?{instanceId:weapon.instanceId}:{}});
 assert.equal((await equip(false)).status,200);const bare=guard().strength;
 for(const rank of [2,3]){const r=await send(body());assert.equal(r.trainer.gear[0].rank,rank);assert.equal(guard().strength,bare);}
 const snapshot=guard();assert.equal((await send(body())).code,'KUNTA_RANK_MAX');assert.deepEqual(guard(),snapshot);
 const replay=await send(first);assert.equal(replay.replayed,true);assert.equal(replay.trainer.gear[0].rank,3);
 assert.equal((await equip(true)).kunta.strength,bare+3);
});
test('小强训练师：入账失败整笔回滚，重试保留原装备编号和道场训练中的计时',async t=>{
 const {a,db,send,guard,store}=await merchant(t);a.visit('meditationRoom');
 const task=store.kuntaAction(a.account,{action:'startTraining',courseId:1,requestId:randomUUID(),expectedRevision:guard().revision}).trainingReceipt;
 a.visit('tower6F');const before=guard();
 const req={action:'temper',instanceId:before.loadout.weapon.instanceId,scene:'tower6F',server:1,requestId:randomUUID(),expectedRevision:before.revision};
 db.exec("CREATE TRIGGER trainer_block BEFORE INSERT ON kunta_events WHEN NEW.source_kind='temper' BEGIN SELECT RAISE(ABORT,'test failure'); END");
 assert.equal((await send(req)).status,500);assert.deepEqual(guard(),before);assert.equal(db.prepare("SELECT count(*) n FROM kunta_item_ranks").get().n,0);
 db.exec('DROP TRIGGER trainer_block');
 assert.equal((await send(req)).upgrade.rank,1);assert.equal(guard().dojo.active.id,task.trainingId);assert.equal(guard().dojo.active.endsAt,task.endsAt);
});

const oldAmber='old-honey-amber';
const gemRequest=(n,other={})=>({action:'sellAmber',itemId:oldAmber,scene:'3',server:1,requestId:randomUUID(),expectedCount:n,...other});
function gems(db,p,ids){
 const items=ids.map(id=>[id,id==='12036'?'琥珀':'老蜜琥珀']);
 db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.gems',json(?)) WHERE account=?").run(JSON.stringify(items),p.account);
}
test('老蜜琥珀 · 原版 12115、旧存档 13、矿场新编号共用矿石栏，非隐卫可卖，普通琥珀和银行售出不重复计价',async t=>{
 const {b,store,read,send,db,profiles,updates}=await merchant(t);
 const coins=b.profile().coins;
 gems(db,b,['12036','12115',13,oldAmber]);
 const row=await read(b);assert.equal(row.enrolled,false);
 assert.deepEqual(row.amber,{itemId:oldAmber,name:'老蜜琥珀',count:3,price:2000});
 const body=gemRequest(3);
 const out=await Promise.all([send(body,b),send(body,b)]);
 assert.deepEqual(out.map(v=>v.status),[200,200]);assert.equal(out.filter(v=>v.replayed).length,1);
 assert.equal(out[0].merchant.amber.count,2);assert.equal(out[0].advanced,false);
 assert.equal(out[0].sale.coinsAdded,2000);assert.equal(out[0].profile.coins,coins+2000);
 assert.deepEqual(profiles,[b.account]);assert.deepEqual(updates,[]);
 assert.equal((await send(gemRequest(3),b)).status,409);
 assert.equal((await send({...body,expectedCount:2},b)).status,409);
 b.visit('bank');assert.equal((await send(body,b)).status,409);
 const bank={items:[{itemId:'12115',quantity:1}],requestId:randomUUID()};
 assert.equal(store.recycleMinerals(b.account,bank).sale.coins,2000);
 b.visit('beach',2);const last=gemRequest(1,{scene:'beach',server:2});
 const sold=await send(last,b);assert.equal(sold.status,200);assert.equal(sold.merchant.amber.count,0);
 assert.equal((await send(gemRequest(1,{scene:'beach',server:2}),b)).status,409);
 b.visit('bank');assert.throws(()=>store.recycleMinerals(b.account,{...bank,requestId:randomUUID()}),/数量不足/);
 assert.equal(b.profile().coins,coins+6000);assert.deepEqual(b.profile().inventory.gems,[['12036','琥珀']]);
});
test('老蜜琥珀 · 异场、访客、乱价、空库存、重复和记账失败都不成交，城西轶事仍只认道场材料',async t=>{
 const {a,b,read,send,guard,actors,db,store}=await merchant(t);
 const wallet=a.profile().coins,dojo=guard().dojo;
 assert.equal((await read()).amber.count,0);assert.equal((await send(gemRequest(1))).status,409);
 gems(db,a,[oldAmber]);
 for(const bad of [{server:2},{scene:'beach'},{scene:'bank'}])assert.equal((await send(gemRequest(1,bad))).status,409);
 for(const bad of [{price:2},{quantity:1},{itemId:'13'},{itemId:'12036'},{itemId:'64000002'},{expectedCount:-1},{expectedCount:0},{expectedCount:'1'}])
  assert.equal((await send(gemRequest(1,bad))).status,400);
 const live=actors.get(a.account);
 actors.set(a.account,{...live,sessionId:b.context.sessionId});
 assert.equal((await send(gemRequest(1))).status,409);actors.set(a.account,live);
 const setVisit=owner=>db.prepare("UPDATE users SET profile=json_set(profile,'$.visitOwner',?) WHERE account=?").run(owner,a.account);
 setVisit(b.account);assert.equal((await send(gemRequest(1))).status,409);setVisit('');
 db.exec("CREATE TRIGGER stop_amber BEFORE INSERT ON kunta_actions BEGIN SELECT raise(ABORT,'rollback sale'); END");
 const body=gemRequest(1);assert.throws(()=>store.kuntaAction(a.account,body,a.context),/rollback sale/);
 assert.equal(a.profile().coins,wallet);assert.equal((await read()).amber.count,1);
 db.exec('DROP TRIGGER stop_amber');
 const r=await send(body);assert.equal(r.status,200);assert.equal(r.advanced,false);
 assert.equal(a.progress().status,'active');assert.equal(a.profile().coins,wallet+2000);assert.deepEqual(guard().dojo,{...dojo,coins:wallet+2000});
});

test('码头能收货但不能把城西轶事做完；转场后旧交易不能复用',async t=>{
  const {a,read,sale,send,guard}=await merchant(t);
  a.visit('matou');const before=await read();
  assert.equal(before.scene,'matou');assert.equal(before.enrolled,true);
  const req=sale({scene:'matou'}),done=await send(req);
  assert.equal(done.status,200);assert.equal(done.advanced,false);
  assert.equal(done.merchant.coins,before.coins+3);assert.equal(guard().dojo.bands,4);
  a.visit('3');assert.equal((await send(req)).status,409);
  assert.equal((await send(sale())).advanced,true);
});


test('小强训练师 · 面具升星只改变选中的实例，保留五行、穿戴门槛与三项属性，开战后不再改动',async t=>{
 const {store,a,send,req,guard,db}=await merchant(t);a.visit('tower1F');
 const insert=db.prepare('INSERT INTO kunta_items VALUES(?,?,?,?)');
 insert.run(a.account,'goggles-held','mask:tower-goggles','test-goggles');
 insert.run(a.account,'snail-held','mask:tower-snail','test-snail');
 const gear=()=>req(a,'kunta/trainer');
 const command=(id,fields={})=>({action:'temper',instanceId:id,server:1,scene:'tower1F',requestId:randomUUID(),expectedRevision:guard().revision,...fields});
 const before=await gear();
 assert.equal(before.gear.length,3);
 const goggles=before.gear.find(i=>i.itemId==='mask:tower-goggles');
 assert.deepEqual(goggles.next,{level:10,orders:2,bands:3});
 assert.equal(goggles.stamina,6);assert.equal(goggles.increase,2);assert.equal(goggles.equipped,false);
 assert.equal((await send(command('goggles-held'))).code,'KUNTA_ITEM_LEVEL');
 db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',5850,'$.dojo.bands',21,'$.secretOrders',17) WHERE account=?").run(a.account);
 const start=guard(),coins=a.profile().coins;
 assert.equal((await send(command('snail-held'))).code,'KUNTA_ITEM_LEVEL');
 assert.equal((await send(command('goggles-held',{increase:9}))).code,'KUNTA_FIELDS');
 const receipt=command('goggles-held');
 const first=await send(receipt);
 assert.equal(first.status,200);assert.equal(first.upgrade.rank,1);
 assert.equal(guard().stamina,start.stamina);assert.equal(guard().strength,start.strength);
 const held=guard().bag.find(g=>g.instanceId==='goggles-held');
 assert.equal(held.bonuses.stamina,8);assert.equal(held.bonuses.strength,1);
 assert.equal(held.bonuses.agility,2);assert.match(held.description,/另加 2 点体力/);
 assert.equal((await send({action:'equip',instanceId:goggles.instanceId,slot:'mask',requestId:randomUUID(),expectedRevision:guard().revision})).status,200);
 assert.equal(guard().stamina,start.stamina+8);assert.equal(guard().attribute,'木');
 for(const rank of [2,3]){
  const r=await send(command('goggles-held'));
  assert.equal(r.status,200);assert.equal(r.upgrade.rank,rank);
  const view=r.trainer.gear.find(g=>g.instanceId===goggles.instanceId);
  assert.equal(view.equipped,true);assert.equal(view.stamina,6+2*rank);
  assert.equal(view.next===null,rank===3);
 }
 assert.equal(guard().stamina,start.stamina+12);assert.equal(guard().secretOrders,0);assert.equal(guard().dojo.bands,0);
 assert.equal(a.profile().coins,coins);
 const other=guard().bag.find(g=>g.instanceId==='snail-held');
 assert.equal(other.rank,undefined);assert.equal(other.bonuses.stamina,10);
 assert.equal((await send(command('goggles-held'))).code,'KUNTA_RANK_MAX');
 const replay=await send(receipt);
 assert.equal(replay.replayed,true);assert.equal(replay.upgrade.rank,1);
 assert.equal(replay.trainer.gear.find(g=>g.instanceId===goggles.instanceId).rank,3);
 const pub=store.getPublicKunta(a.account);
 assert.equal(pub.stamina,guard().stamina);assert.equal(pub.loadout.mask.name,'护目金刚面具 +3');
 assert.equal(pub.loadout.mask.instanceId,undefined);
 const battle=await send({action:'startTower',targetId:1000,requestId:randomUUID(),expectedRevision:guard().revision});
 assert.equal(battle.kunta.tower.playerMaxHp,start.stamina+12);
 assert.equal((await send(command('goggles-held'))).code,'KUNTA_BUSY');
});

test('小强训练师 · 面具材料不足与事务回滚均不动原装备，可核对重试',async t=>{
 const {a,send,guard,db,store}=await merchant(t);a.visit('tower1F');
 db.prepare('INSERT INTO kunta_items VALUES(?,?,?,?)').run(a.account,'red-mask','mask:zhangfei','test-red');
 const command=()=>({action:'temper',instanceId:'red-mask',scene:'tower1F',server:1,expectedRevision:guard().revision,requestId:randomUUID()});
 const original=guard();
 const body=command();
 db.exec("CREATE TRIGGER rollback_mask_star BEFORE INSERT ON kunta_actions BEGIN SELECT RAISE(ABORT,'mask-star-rollback'); END");
 assert.throws(()=>store.kuntaAction(a.account,body,a.context),/mask-star-rollback/);
 db.exec('DROP TRIGGER rollback_mask_star');
 assert.deepEqual(guard(),original);assert.equal(db.prepare('SELECT count(*) n FROM kunta_item_ranks').get().n,0);
 const paid=await send(body);assert.equal(paid.status,200);assert.equal(paid.upgrade.rank,1);
 assert.equal((await send(body)).replayed,true);
 db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',5850) WHERE account=?").run(a.account);
 const old=guard();
 assert.equal((await send(command())).code,'KUNTA_RANK_SUPPLIES');assert.deepEqual(guard(),old);
});
