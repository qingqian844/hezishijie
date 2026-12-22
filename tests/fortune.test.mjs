import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import counter from './helpers/scene-counter.cjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const day=86400000;
function fixture(t){
  const x=sceneActivity(t);
  function fighter(name){
    const a=x.player(name,'midao');
    const board=()=>x.store.getFortune(a.account,a.context).fortune;
    const act=body=>x.store.kuntaAction(a.account,{requestId:randomUUID(),...body},a.context);
    const claim=body=>x.store.fortuneAction(a.account,body,a.context);
    const request=(id='level:1')=>({id,ticket:board().ticket,requestId:randomUUID(),action:'claim'});
    const get=()=>x.store.getKunta(a.account).kunta;
    const start=(depth=1)=>act({action:'startExpedition',areaId:depth?1:1073,depth,gate:depth?1:0,expectedRevision:get().revision}).kunta.expedition;
    function enroll(){
      x.store.yinweiMissionAction(a.account,{action:'guard',missionId:1});
      act({action:'enroll',expectedRevision:0});a.visit('boxSchool');
    }
    function fight(depth=1){
      let b=start(depth),body;
      while(b.status==='active'){
        assert.ok(b.turn<60);x.tick(501);
        body={requestId:randomUUID(),action:'expeditionTurn',move:'attack',turn:b.turn,expeditionId:b.id};
        b=act(body).kunta.expedition;
      }
      return {body,receipt:b.receipt};
    }
    return {...a,enroll,board,request,claim,act,get,start,fight};
  }
  return {...x,a:fighter('甲隐卫'),b:fighter('乙隐卫')};
}

test('运气榜只认正式结算；副本可再战，跨服共享每日次数，不重复发经验或累计战绩',t=>{
  const {a,tick}=fixture(t);
  assert.equal(a.board().level,0);assert.throws(()=>a.claim(a.request()),{code:'FORTUNE_ENROLL'});
  a.enroll();assert.equal(a.fight(0).receipt.fortune,undefined);
  const leave=a.start();
  a.act({action:'leaveExpedition',expeditionId:leave.id});assert.equal(a.board().today,0);
  const {body,receipt}=a.fight();assert.equal(receipt.fortune.points,2);
  assert.equal(a.act(body).replayed,true);assert.equal(a.board().weekly,2);
  assert.throws(()=>a.claim(a.request()),{code:'FORTUNE_LOCKED'});
  for(let i=1;i<6;i++){
    const again=a.fight().receipt;assert.equal(again.xpAdded,0);assert.equal(again.fortune.points,2);
  }
  a.visit('boxSchool',2);assert.deepEqual(a.fight().receipt.fortune,{points:0,reason:'full'});
  assert.equal(a.board().today,6);assert.equal(a.board().total,12);
  tick(day);assert.equal(a.board().today,0);assert.equal(a.fight().receipt.fortune.points,2);
  assert.equal(a.board().total,14);
});
test('周一零点换榜，先到先排、双向屏蔽，领上周名次奖不消耗总点，不可跨周冒领',t=>{
  const {a,b,tick,db,now}=fixture(t);
  a.enroll();b.enroll();a.fight();b.fight();
  assert.deepEqual(b.board().current.map(p=>p.mine),[false,true]);
  const top=a.board().current[0];
  assert.deepEqual(top,{rank:1,name:'甲隐卫',mine:true,points:2});
  db.prepare('INSERT INTO social_blocks VALUES(?,?,?)').run(b.account,a.account,now());
  assert.deepEqual(a.board().current[1],{rank:2,hidden:true});
  assert.deepEqual(b.board().current[0],{rank:1,hidden:true});
  const start=a.board().period,old=a.request();
  tick((start+7)*day-8*3600000-now()-1);
  assert.equal(a.board().weekly,2);tick(1);
  assert.equal(a.board().weekly,0);assert.deepEqual(a.board().last[0],top);
  assert.equal(a.board().total,2);
  assert.throws(()=>a.claim(old),{code:'FORTUNE_STALE'});
  const req=a.request('week:'+start),r=a.claim(req);
  assert.deepEqual([r.receipt.bands,r.receipt.orders],[10,6]);
  assert.equal(r.fortune.awards.at(-1).claimed,true);assert.equal(a.board().total,2);
  assert.throws(()=>a.claim(a.request(req.id)),{code:'FORTUNE_CLAIMED'});
  assert.equal(b.board().awards.at(-1).rank,2);
  tick(day*7);assert.equal(b.board().awards.length,6);
  assert.throws(()=>b.claim(b.request(req.id)),{code:'FORTUNE_LOCKED'});
  assert.equal(a.claim(req).replayed,true);
});
test('现场与账号校验；战绩变化作废旧票，档案和领奖凭证原子回滚，同号重试只领一次',t=>{
  const {a,b,store,db}=fixture(t);a.enroll();b.enroll();
  const before=a.request();a.fight();a.fight();const req=a.request();
  assert.throws(()=>a.claim(before),{code:'FORTUNE_STALE'});
  assert.throws(()=>store.getFortune(a.account,b.context),{code:'FORTUNE_ROOM'});
  assert.throws(()=>b.claim(req),{code:'FORTUNE_STALE'});
  assert.throws(()=>a.claim({...req,orders:88}),{code:'FORTUNE_FIELDS'});
  a.visit('1');assert.throws(()=>a.claim(req),{code:'FORTUNE_STALE'});a.visit('boxSchool');
  const old=a.get();
  db.exec("CREATE TRIGGER stop_fortune BEFORE INSERT ON kunta_actions BEGIN SELECT RAISE(ABORT,'test-rollback'); END;");
  assert.throws(()=>a.claim(req),/test-rollback/);db.exec('DROP TRIGGER stop_fortune');
  assert.deepEqual(a.get(),old);assert.equal(a.board().awards[0].claimed,false);
  const granted=a.claim(req),next=a.get();
  assert.equal(next.revision,old.revision+1);assert.equal(next.secretOrders,old.secretOrders+1);
  assert.equal(next.dojo.bands,old.dojo.bands+2);
  assert.deepEqual(granted.receipt,a.claim(req).receipt);assert.deepEqual(next,a.get());
  assert.throws(()=>a.claim({...req,id:'level:3'}),{code:'FORTUNE_CONFLICT'});
});
test('从正式 API 到运气榜：切榜、取消、确认、核对领奖和引导副本',async t=>{
  const x=fixture(t),{a}=x,call=await activityApi(t,x);a.enroll();a.fight();a.fight();
  assert.equal((await call(null,'fortune')).status,401);
  const ui=counter('fortune','boxSchool','',{},a.profile());
  const payload=await call(a,'fortune');assert.equal(payload.status,200);
  await ui.reply(payload);ui.btn('上周').click();ui.btn('本周').click();
  ui.btn('领取 1 级礼包').click();ui.btn('再想想').click();assert.equal(ui.requests.length,1);
  ui.btn('领取 1 级礼包').click();ui.btn('确定').click();
  const result=await call(a,'fortune/action',ui.requests.at(-1).body);
  assert.equal(result.status,200);assert.equal(result.kuntaUpdated,undefined);await ui.reply(result);
  assert.match(ui.byId('hint').textContent,/橡皮筋/);assert.equal(ui.btn('已领取 1 级礼包').disabled,true);
  ui.btn('探险副本').click();assert.equal(ui.messages[0].destination,'trail');
  assert.equal(ui.messages[0].target.scene,'boxSchool');
});

test('计分战按场给币而非按运气给币，跨周积攒；错误、重放、事务失败均不重复抽取',t=>{
  const {a,tick,db}=fixture(t);
  const spin=()=>({action:'spin',id:'capsule',ticket:a.board().ticket,requestId:randomUUID()});
  a.enroll();a.fight(0);
  const leave=a.start();a.act({action:'leaveExpedition',expeditionId:leave.id});
  assert.equal(a.board().capsules.balance,0);
  for(let i=0;i<2;i++)a.fight();
  assert.throws(()=>a.claim(spin()),{code:'FORTUNE_COINS'});
  const stale=spin();
  a.fight();assert.throws(()=>a.claim(stale),{code:'FORTUNE_STALE'});
  for(let i=0;i<4;i++)a.fight();
  assert.equal(a.board().capsules.balance,6);assert.equal(a.board().total,12);
  tick(day*7);a.visit('1',2);assert.equal(a.board().capsules.balance,6);
  const req=spin(),prev=a.get(),original=a.board();
  assert.throws(()=>a.claim({...req,gift:'wealth'}),{code:'FORTUNE_FIELDS'});
  assert.throws(()=>a.claim({...req,vip:true}),{code:'FORTUNE_FIELDS'});
  assert.throws(()=>a.claim({...req,action:'unwrap',id:'__proto__'}),{code:'FORTUNE_FIELDS'});
  assert.throws(()=>a.claim({...req,action:'unwrap',id:'wealth'}),{code:'FORTUNE_PACK'});
  db.exec("CREATE TRIGGER jam BEFORE INSERT ON kunta_actions BEGIN SELECT RAISE(ABORT,'stuck'); END;");
  assert.throws(()=>a.claim(req),/stuck/);db.exec('DROP TRIGGER jam');
  assert.deepEqual(a.board(),original);assert.deepEqual(a.get(),prev);
  const first=a.claim(req),v=first.fortune,r=first.receipt;
  assert.equal(r.spent,3);assert.equal(r.serial,1);assert.equal(v.total,12);
  assert.equal(v.capsules.balance,3);assert.equal(v.capsules.draws,1);
  if(r.gift==='nian')assert.equal(v.nian,original.nian+1);
  else assert.equal(v.capsules[r.gift],1);
  assert.deepEqual(a.claim(req).receipt,r);assert.deepEqual(a.board(),v);
  assert.throws(()=>a.claim({...req,requestId:randomUUID()}),{code:'FORTUNE_STALE'});
  assert.throws(()=>a.claim({...req,action:'unwrap',id:'blessing'}),{code:'FORTUNE_CONFLICT'});
  assert.equal(a.claim(spin()).fortune.capsules.balance,0);assert.throws(()=>a.claim(spin()),{code:'FORTUNE_COINS'});
});

test('实走扭蛋机 API 和面板：先确认再花币，抽中/拆开红包各有独立收据',async t=>{
  const x=fixture(t),{a,db}=x,call=await activityApi(t,x);a.enroll();
  for(let i=0;i<6;i++)a.fight();
  const ui=counter('fortune','boxSchool','',{},a.profile());
  await ui.reply(await call(a,'fortune'));ui.btn('扭蛋机 · 6 币').click();
  ui.btn('扭一次 · 3 枚').click();ui.btn('再想想').click();
  assert.equal(ui.requests.length,1);
  ui.btn('扭一次 · 3 枚').click();ui.btn('确定').click();
  const result=await call(a,'fortune/action',ui.requests.at(-1).body);
  assert.equal(result.status,200);assert.equal(result.receipt.balance,3);await ui.reply(result);
  assert.match(ui.byId('hint').textContent,/第 1 次扭蛋/);
  ui.btn('返回运气榜').click();assert.ok(ui.btn('扭蛋机 · 3 币'));
  // Explicit fixture to exercise both packets independently of draw randomness.
  db.prepare("UPDATE kunta_state SET data=json_set(data,'$.capsules',json(?)) WHERE account=?")
    .run(JSON.stringify({draws:2,wealth:1,blessing:1}),a.account);
  ui.btn('刷新').click();await ui.reply(await call(a,'fortune'));ui.btn('扭蛋机 · 0 币').click();
  assert.ok(ui.btn('还差 3 枚').disabled);
  for(const [name,bands,orders] of [['财神红包',2,4],['福神红包',6,1]]){
    const before=a.get();
    ui.btn('拆开'+name).click();ui.btn('确定').click();
    const body=ui.requests.at(-1).body,r=await call(a,'fortune/action',body);
    assert.equal(r.status,200);await ui.reply(r);
    assert.ok(ui.btn('拆开'+name).disabled);
    assert.match(ui.byId('hint').textContent,new RegExp('拆开'+name));
    assert.equal(a.get().dojo.bands,before.dojo.bands+bands);
    assert.equal(a.get().secretOrders,before.secretOrders+orders);
    const state=a.get();assert.equal(a.claim(body).replayed,true);assert.deepEqual(a.get(),state);
    assert.throws(()=>a.claim({...body,ticket:a.board().ticket,requestId:randomUUID()}),{code:'FORTUNE_PACK'});
  }
});

test('每次扭蛋自选一件新春法宝，旧进度计入，不冒领、不重复，法宝招式只在第一击发动',t=>{
  const {a,tick,db,store}=fixture(t);a.enroll();
  const list=()=>a.board().festival;
  const choose=id=>({action:'souvenir',id,ticket:a.board().ticket,requestId:randomUUID()});
  const spin=()=>a.claim({action:'spin',id:'capsule',ticket:a.board().ticket,requestId:randomUUID()});
  const gear=list().items;
  assert.equal(gear.length,6);assert.equal(list().available,0);
  assert.throws(()=>a.claim(choose(gear[0].itemId)),{code:'FORTUNE_LOCKED'});
  assert.throws(()=>a.claim(choose('relic:61020002')),{code:'FORTUNE_FIELDS'});
  for(let j=0;j<3;j++){
    if(j)tick(day);
    for(let i=0;i<6;i++)a.fight();
    spin();spin();
  }
  assert.equal(list().available,6);
  const bonuses=[4,6,4,0,0,3];
  for(const [idx,item] of gear.entries()){
    const req=choose(item.itemId),result=a.claim(req);
    assert.deepEqual(a.claim(req).receipt,result.receipt);
    assert.throws(()=>a.claim(choose(item.itemId)),{code:'FORTUNE_CLAIMED'});
    const sel=a.get().bag.find(x=>x.itemId===item.itemId);
    assert.equal(sel.name,item.name);
    const dto=a.act({action:'equip',slot:'talisman',instanceId:sel.instanceId,expectedRevision:a.get().revision}).kunta;
    assert.equal(dto.loadout.talisman.name,item.name);assert.equal(store.getPublicKunta(a.account).loadout.talisman.instanceId,undefined);
    let b=a.start();
    const step=move=>{
      tick(500);
      b=a.act({action:'expeditionTurn',expeditionId:b.id,turn:b.turn,move}).kunta.expedition;
    };
    step('defend');assert.equal(b.skill,undefined);
    const hp=b.playerHp,enemy=b.enemyHp;
    step('attack');
    assert.equal(b.skill.turn,2);assert.equal(b.skill.name,item.skill);assert.ok(b.log.at(-1).includes(item.skill));
    assert.equal(enemy-b.enemyHp,b.combat.attackDamage+bonuses[idx]);
    assert.equal(b.skill.heal,[0,0,1,0,1,1][idx]);assert.equal(b.skill.blocked??0,idx===3?5:0);
    assert.equal(b.playerHp,hp+b.skill.heal-(idx===3?0:5));
    step('attack');assert.equal(b.skill.turn,2);assert.ok(!b.log.at(-1).includes(item.skill));
    while(b.status==='active')step('attack');
    assert.equal(list().available,5-idx);
  }
  assert.equal(db.prepare("SELECT count(*) n FROM kunta_items WHERE item_id LIKE 'festival:%'").get().n,6);
  assert.equal(list().items.every(i=>i.owned),true);
});
test('真实扭蛋收据 → 选择新春法宝 → 装备新年爆竹 → 年兽额外加成',async t=>{
  const x=fixture(t),{a}=x,call=await activityApi(t,x);
  a.enroll();for(let i=0;i<3;i++)a.fight();
  a.claim({action:'spin',id:'capsule',ticket:a.board().ticket,requestId:randomUUID()});
  const ui=counter('fortune','boxSchool','',{},a.profile());
  await ui.reply(await call(a,'fortune'));ui.btn('扭蛋机 · 0 币').click();ui.btn('新春法宝 · 1 次').click();
  ui.btn('选择新年爆竹').click();ui.btn('再想想').click();
  assert.equal(ui.requests.length,1);ui.btn('选择新年爆竹').click();ui.btn('确定').click();
  const result=await call(a,'fortune/action',ui.requests.at(-1).body);
  assert.equal(result.status,200);await ui.reply(result);
  assert.equal(ui.btn('拥有新年爆竹').disabled,true);assert.equal(ui.btn('待领金元宝').disabled,true);
  assert.match(ui.byId('hint').textContent,/已领取新年爆竹/);
  const item=a.get().bag.find(i=>i.itemId==='festival:cracker');
  const current=a.act({action:'equip',slot:'talisman',instanceId:item.instanceId,expectedRevision:a.get().revision}).kunta;
  assert.equal(current.nian.bonus,5);
  const b=a.act({action:'startNian',scene:'boxSchool',server:1,expectedRevision:current.revision}).kunta.expedition;
  assert.equal(b.combat.attackDamage,current.combat.attackDamage+5);
  const first=a.act({action:'expeditionTurn',expeditionId:b.id,turn:0,move:'attack'}).kunta.expedition;
  assert.equal(first.skill.name,'新年快乐');
  assert.equal(b.enemyHp-first.enemyHp,b.combat.attackDamage-1+4);
});


function becomeEnvoy(x,a=x.a){
  a.visit('4');
  const {day,slot,ticket}=x.store.getDreamTrial(a.account,a.context).trial;
  const {receipt}=x.store.dreamTrialAction(a.account,{day,slot,ticket,action:'claim',confirmed:true,requestId:randomUUID()},a.context);
  a.visit('boxSchool');
  return receipt;
}
test('密使扭蛋币 · 普通一枚加体验两枚，旧胜场不补发，三枚抽一次，跨周仍按原流水',t=>{
  const x=fixture(t),{a,b,tick}=x;a.enroll();b.enroll();
  const first=a.fight();assert.equal(first.receipt.fortune.capsules,undefined);
  becomeEnvoy(x);
  assert.equal(a.board().capsules.balance,1);assert.equal(a.board().capsules.envoyToday,0);
  const before=a.board(),second=a.fight(),now=a.board();
  assert.deepEqual(second.receipt.fortune,{points:2,capsules:2});
  assert.equal(now.capsules.balance,3);assert.equal(now.capsules.envoyToday,1);assert.equal(now.capsules.earnedToday,3);
  assert.equal(now.total-before.total,2);assert.equal(now.today,2);
  assert.equal(a.act(second.body).replayed,true);assert.equal(a.board().capsules.balance,3);
  assert.equal(a.act(first.body).replayed,true);assert.equal(a.board().capsules.balance,3);
  const pay={action:'spin',id:'capsule',ticket:now.ticket,requestId:randomUUID()};
  const used=a.claim(pay);assert.equal(used.receipt.spent,3);assert.equal(used.receipt.balance,0);
  assert.equal(used.fortune.capsules.earnedToday,3);assert.equal(used.fortune.capsules.draws,1);
  assert.equal(a.claim(pay).replayed,true);assert.equal(a.board().capsules.balance,0);
  assert.equal(b.fight().receipt.fortune.points,2);assert.equal(b.board().capsules.balance,1);
  tick(7*day);a.visit('boxSchool',2);
  assert.equal(a.board().capsules.earnedToday,0);assert.equal(a.board().capsules.draws,1);
  a.fight();assert.equal(a.board().capsules.balance,1);assert.equal(a.board().capsules.envoyToday,0);
});

test('密使扭蛋币 · 第七场不加赠，仍只算六场运气和一份副本首通，界面逐笔核对',async t=>{
  const x=fixture(t),{a}=x;a.enroll();becomeEnvoy(x);
  for(let i=0;i<6;i++){
    const r=a.fight().receipt;
    assert.equal(r.fortune.capsules,2);if(i>0)assert.equal(r.xpAdded,0);
  }
  assert.deepEqual(a.fight().receipt.fortune,{points:0,reason:'full'});
  const v=a.board();
  assert.equal(v.today,6);assert.equal(v.total,12);
  assert.equal(v.capsules.balance,12);assert.equal(v.capsules.envoyToday,6);
  const ui=counter('fortune','boxSchool','',{},a.profile());
  const call=await activityApi(t,x);await ui.reply(await call(a,'fortune'));
  ui.btn('扭蛋机 · 12 币').click();assert.match(ui.byId('hint').textContent,/今天获得 12 枚（含密使加赠 6 枚）/);
});

test('密使扭蛋币 · 道场好友挑战只给发起人，在有效期的最后一毫秒生效，期满不加赠',t=>{
  const x=fixture(t),{a,b,store,now,tick}=x;a.enroll();b.enroll();
  const receipt=becomeEnvoy(x);
  store.respondFriend(b.account,store.requestFriend(a.account,b.account).request.id,'accept');
  const c=x.player('三月天','midao');
  store.yinweiMissionAction(c.account,{action:'guard',missionId:1});
  store.kuntaAction(c.account,{action:'enroll',requestId:randomUUID(),expectedRevision:0},c.context);
  store.respondFriend(c.account,store.requestFriend(a.account,c.account).request.id,'accept');
  a.visit('meditationRoom');b.visit('meditationRoom');
  const spar=target=>{
    const {day,venue}=store.getSparring(a.account,{target}).visit;
    return a.act({action:'spar',mode:'challenge',server:1,day,target,opponent:target,
      expectedRevision:a.get().revision,opponentRevision:venue.kunta.revision});
  };
  tick(receipt.expiresAt-now()-1);
  const early=spar(b.account);assert.equal(early.growth.fortune.capsules,2);
  assert.equal(b.board().capsules.balance,0);assert.equal(a.board().capsules.balance,2);
  tick(1);
  const late=spar(c.account);assert.equal(late.growth.fortune.capsules,undefined);assert.equal(a.board().capsules.balance,3);
  assert.deepEqual(store.getKuntaRecords(a.account).records.rows.map(r=>r.rewards.capsules),[1,2]);
  assert.equal(store.getKuntaRecords(b.account).records.rows[0].rewards.capsules,0);
});

test('密使扭蛋币 · 加赠写入中断回滚到末回合，恢复后只入账一次，不能伪传额外数量',t=>{
  const x=fixture(t),{a,db,tick}=x;a.enroll();becomeEnvoy(x);
  let b=a.start(),turn;
  db.exec("CREATE TRIGGER stop_bonus BEFORE INSERT ON kunta_fortune_envoy BEGIN SELECT RAISE(ABORT,'bonus-rollback'); END");
  assert.throws(()=>{
    while(b.status==='active'){
      assert.ok(b.turn<60);tick(501);
      turn={action:'expeditionTurn',requestId:randomUUID(),turn:b.turn,move:'attack',expeditionId:b.id};
      b=a.act(turn).kunta.expedition;
    }
  },/bonus-rollback/);
  assert.equal(a.get().expedition.status,'active');assert.equal(a.board().capsules.balance,0);assert.equal(a.board().weekly,0);
  db.exec('DROP TRIGGER stop_bonus');
  assert.throws(()=>a.act({...turn,capsules:2}),{code:'KUNTA_FIELDS'});
  assert.equal(a.act(turn).kunta.expedition.receipt.fortune.capsules,2);assert.equal(a.act(turn).replayed,true);
  assert.equal(a.board().capsules.balance,2);
});
