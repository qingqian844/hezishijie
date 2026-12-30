import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {rollCastle} from '../server/kunta-ghost-castle.mjs';
import {historicalTowerWin} from './helpers/tower-history.mjs';
import {activityApi} from './helpers/scene-activity.mjs';
import {haunted,hauntedSites,hauntedMask} from './helpers/haunted.mjs';

test('幽灵古堡 · 六地利齿书怪必须亲自战胜，各得一把，不发校庆券、秘令、附加经验或塔战凭据',t=>{
  const {p,a,store,c,k,act,book,clock,turn,count,finish}=haunted(t);
  const {totalXp,secretOrders,explored,dojo}=k();
  let n=0;
  for(const [scene,id] of hauntedSites){
    p.visit(scene);
    let extra={};
    if(scene==='deepSea'||scene==='blackHole'){
      const clockwork=scene==='blackHole',claim=clockwork?'space':'shark';
      assert.throws(()=>act(clockwork?clock():book(id)),{code:clockwork?'CASTLE_GEAR':'EXPEDITION_GEAR'});
      p.visit(clockwork?'mall':'matou');
      if(clockwork)store.claimGift(a,claim,p.context);
      else store.rentQuayGear(a,{item:'shark',days:1,requestId:randomUUID()},p.context);
      store.updateProfile(a,{outfit:{hat:claim}});p.visit(scene);
      if(clockwork){
        const ticket=act(clock()).castleClock;
        assert.deepEqual(ticket,c().clock);extra={areaId:9,clockId:ticket.id};
      }
    }
    const order=book(id,extra),r=act(order),b=r.kunta.expedition;
    assert.equal(r.castleBattle.id,b.id);assert.equal(b.target.sourceId,id);
    assert.deepEqual(b.target,c().bookTarget);assert.equal(b.target.name,'利齿书怪');
    assert.equal(b.target.key,'castle:book:'+id);assert.equal(b.earnsTickets,undefined);
    assert.equal(b.rules.energy,0);assert.equal(b.gate,0);
    assert.equal(act(order).replayed,true);
    assert.throws(()=>act(turn(b),{}),{code:'CASTLE_ROOM'});
    assert.equal(c().available,n);
    const {last,receipt}=finish();
    assert.equal(receipt.outcome,'won');assert.equal(receipt.xpAdded,0);
    assert.deepEqual(receipt.castle,{kind:'book',id:b.id,status:'won',scene,server:1,sourceId:id,
      before:n,quantity:1,after:n+1,misses:0});
    n++;
    assert.equal(act(last).replayed,true);
    assert.equal(c().wins,n);assert.equal(c().earned,n);assert.deepEqual(c().lastBook,receipt.castle);
    if(scene==='boxSchool')assert.equal(k().campus.earned,0);
  }
  assert.equal(c().available,6);assert.equal(k().secretOrders,secretOrders);
  assert.deepEqual(k().explored,explored);assert.equal(k().totalXp,totalXp);
  assert.equal(k().dojo.energy,dojo.energy);assert.equal(count('tower'),0);
  assert.equal(count('expedition'),6);assert.equal(count('campusRoll'),0);
});

test('魔幻骰子 · 五钥不够，不受随意点数影响，六钥一次，王格锁定，胜后仅一副面具，可查看并装备',t=>{
  const {a,k,c,store,p,act,seed,roll,king,count,finish,random}=haunted(t);
  seed(5);assert.throws(()=>act(roll()),{code:'CASTLE_KEYS'});
  assert.equal(random.draws.length,0);assert.equal(count('castleRoll'),0);
  seed(12,0,2);const before=k(),bag=p.profile().inventory;
  for(const patch of [{cost:5},{confirmed:false},{die:5},{reward:10},{steps:1},{rolls:1},{mask:hauntedMask}])
    assert.throws(()=>act({...roll(),...patch}));
  const cmd=roll(),r=act(cmd);
  assert.equal(r.castleRoll.before,12);assert.equal(r.castleRoll.after,6);assert.equal(r.castleRoll.die,5);
  assert.equal(r.castleRoll.square,'king');assert.equal(r.castleRoll.source,'keys');
  assert.equal(r.castleRoll.xpAdded,10);assert.equal(r.kunta.totalXp,before.totalXp+10);
  assert.deepEqual(c().last,r.castleRoll);assert.equal(c().pending,true);
  assert.throws(()=>act(roll()),{code:'CASTLE_PENDING'});
  assert.ok(act(cmd).replayed);assert.equal(count('castleRoll'),1);
  p.visit('1',2);const fight=king(),entered=act(fight);
  assert.equal(entered.castleBattle.server,2);assert.equal(entered.castleBattle.roll,1);
  assert.deepEqual(entered.kunta.expedition.target,c().kingTarget);
  assert.equal(c().last.battle.status,'active');
  assert.throws(()=>act(king()));assert.throws(()=>act(roll()));
  const {receipt,last}=finish();
  assert.equal(receipt.outcome,'won');assert.equal(receipt.castle.maskResult,'won');
  assert.equal(receipt.castle.mask.itemId,hauntedMask);
  assert.equal(c().last.battle.status,'won');assert.equal(c().pending,false);assert.equal(c().maskOwned,true);
  assert.equal(c().kingMisses,0);assert.deepEqual(act(last).growth.castle,receipt.castle);
  assert.deepEqual(act(cmd).castleRoll,r.castleRoll);assert.equal(act(fight).replayed,true);
  assert.throws(()=>act(king()),{code:'CASTLE_KING'});
  const item=k().bag.find(row=>row.itemId===hauntedMask);
  assert.equal(item.name,'幽灵王面具');assert.equal(item.artKey,'mask-ghost-king');assert.equal(item.originalItemId,null);
  assert.equal(item.equippedSlot,null);assert.deepEqual(item.bonuses,{strength:0,agility:0,stamina:0});
  const stats=k().stats;
  const worn=act({action:'equip',slot:'mask',instanceId:item.instanceId,expectedRevision:k().revision});
  assert.deepEqual(worn.kunta.stats,stats);assert.equal(worn.kunta.loadout.mask.itemId,hauntedMask);
  const pub=store.getPublicKunta(a);
  assert.equal(pub.loadout.mask.itemId,hauntedMask);assert.equal(pub.loadout.mask.instanceId,undefined);
  assert.equal(pub.castle,undefined);assert.deepEqual(p.profile().inventory,bag);
  act(roll());act(king());assert.equal(finish().receipt.castle.maskResult,'complete');
  assert.equal(k().bag.filter(row=>row.itemId===hauntedMask).length,1);
  assert.equal(c().available,0);assert.equal(c().steps,10);assert.equal(c().position,10);
});

test('发条星球 · 普通黑洞、错内页、过期、换场、换站、不同会话和二次进场一律不能直接碰书怪',t=>{
  const {p,a,store,actors,act,c,book,clock,finish,tick}=haunted(t);
  p.visit('mall');store.claimGift(a,'space',p.context);
  store.updateProfile(a,{outfit:{hat:'10007'}});p.visit('blackHole');
  assert.throws(()=>act(book(1068)),{code:'KUNTA_FIELDS'});
  assert.throws(()=>act({...clock(),areaId:8}),{code:'CASTLE_FORM'});
  assert.throws(()=>act({...clock(),sourceId:1067}),{code:'CASTLE_FORM'});
  const enter=()=>act(clock()).castleClock;
  const fight=id=>book(1068,{areaId:9,clockId:id});
  assert.throws(()=>act(fight(randomUUID())),{code:'CASTLE_CLOCK'});
  const first=enter();
  tick(120000);assert.equal(c().clock,null);assert.throws(()=>act(fight(first.id)),{code:'CASTLE_CLOCK'});
  const second=enter();p.visit('mall');p.visit('blackHole');
  assert.throws(()=>act(fight(second.id)),{code:'CASTLE_CLOCK'});
  const third=enter();p.visit('blackHole',2);assert.throws(()=>act(fight(third.id)),{code:'CASTLE_CLOCK'});
  const page=clock(),proof=act(page).castleClock,request=fight(proof.id);
  const live=actors.get(a),other=store.createSession(a);
  actors.set(a,{...live,sessionId:other.sessionId});
  assert.throws(()=>act(request,other),{code:'CASTLE_CLOCK'});actors.set(a,live);
  assert.deepEqual(act(page).castleClock,proof);
  assert.equal(act(request).castleBattle.sourceId,1068);assert.equal(c().clock,null);
  assert.equal(finish().receipt.castle.after,1);
  assert.throws(()=>act(fight(proof.id)),{code:'CASTLE_CLOCK'});
  assert.ok(act(request).replayed);assert.equal(c().available,1);
});

test('书怪独立计数 · 胜利落空两次后保底，败、退、断场与过时不发钥匙，不消耗校庆券或双倍卡',t=>{
  const {p,c,book,act,finish,set,k,random,leave,tick,now,saved}=haunted(t);
  p.visit('boxSchool');random.chance=1;
  set(s=>{s.cardStock={'60000001':1};s.activeCard='60000001';});
  const campus=k().campus,original=saved().cardStock;
  const start=()=>act(book(1053)).kunta.expedition;
  for(let i=1;i<=2;i++){
    const {last,receipt}=finish(start());
    assert.equal(receipt.castle.quantity,0);assert.equal(receipt.castle.misses,i);
    assert.ok(act(last).replayed);assert.equal(c().wins,i);
  }
  for(const reason of ['lost','abandoned','scope-left','expired']){
    const b=start();
    if(reason==='lost'){set(s=>{s.expedition.playerHp=1;});finish();}
    if(reason==='abandoned')act(leave(b));
    if(reason==='scope-left')p.visit('boxSchool',2);
    if(reason==='expired')tick(b.expiresAt-now());
    assert.equal(c().lastBook.status,reason);assert.equal(c().misses,2);assert.equal(c().available,0);
    assert.equal(c().wins,2);
  }
  const r=finish(start()).receipt;
  assert.equal(r.castle.quantity,1);assert.equal(c().misses,0);assert.equal(c().wins,3);
  assert.deepEqual(random.draws,[[0,2],[0,2]]);
  assert.deepEqual(k().campus,campus);assert.equal(saved().activeCard,'60000001');assert.deepEqual(saved().cardStock,original);
});

test('古堡棋盘 · 空格不抽奖，非空也会落空，掷骰只结算落点，跨过起点继续下一圈',()=>{
  const s={castle:{earned:60,wins:60,steps:0,rolls:0,misses:0,king:{misses:0},last:null,lastBook:null}};
  let xp=0,calls=0;
  const roll=(die,hit=0)=>{
    const c=s.castle,order={requestId:randomUUID(),scene:'1',server:1,steps:c.steps,rolls:c.rolls};
    return rollCastle(s,order,1000,(_,n)=>{xp+=n;return n;},(min,max)=>max===7?die:(calls++,hit));
  };
  assert.equal(roll(2).square,'empty');assert.equal(calls,0);
  assert.equal(roll(2,1).xpAdded,0);assert.equal(calls,1);
  assert.equal(roll(3).square,'prize');assert.equal(xp,10);
  assert.equal(roll(6).position,13);assert.equal(xp,20);
  assert.equal(roll(6).position,1);assert.equal(xp,30);
  assert.equal(s.castle.steps,19);assert.equal(s.castle.last.after,30);
});

test('同名隔离 · 真实六层塔战不会发古堡钥匙，校园普通战发体验券，体验券不能掷魔幻骰',t=>{
  const {p,a,db,k,c,act,tick,set,roll,finish,count}=haunted(t);
  const before=c();
  historicalTowerWin(db,a,5);set(s=>{s.totalXp=13875;});
  p.visit('tower6F');
  const targetId=1025;
  let b=act({action:'startTower',targetId,expectedRevision:k().revision}).kunta.tower;
  assert.equal(b.target.name,'利齿书怪');
  while(b.status==='active'){
    assert.ok(b.turn<60);tick(501);
    b=act({action:'towerTurn',battleId:b.id,targetId,turn:b.turn,move:'attack'}).kunta.tower;
  }
  assert.equal(b.status,'won');assert.equal(c().earned,before.earned);assert.equal(c().wins,0);
  p.visit('boxSchool');
  for(let i=0;i<6&&k().campus.available<6;i++){
    act({action:'startExpedition',areaId:1072,depth:0,gate:0,expectedRevision:k().revision});
    assert.equal(finish().receipt.outcome,'won');
  }
  assert.ok(k().campus.available>=6);assert.equal(c().earned,0);assert.equal(c().wins,0);
  p.visit('1');assert.throws(()=>act(roll()),{code:'CASTLE_KEYS'});assert.equal(count('castleRoll'),0);
});

test('王格续接 · 换站离场、计时过期可从王格再战，战败或主动撤回后可重新掷骰',t=>{
  const {c,k,act,seed,roll,king,p,finish,set,leave,tick,now}=haunted(t);
  seed(24);act(roll());act(king());p.visit('mall',2);
  assert.equal(c().last.battle.status,'scope-left');assert.equal(c().pending,true);
  assert.throws(()=>act(king()),{code:'CASTLE_FORM'});p.visit('1',2);
  const r=act(king());tick(r.kunta.expedition.expiresAt-now());
  assert.equal(c().last.battle.status,'expired');assert.equal(c().pending,true);
  assert.equal(c().available,18);assert.throws(()=>act(roll()),{code:'CASTLE_PENDING'});
  act(king());set(s=>{s.expedition.playerHp=1;});
  assert.equal(finish().receipt.outcome,'lost');assert.equal(c().kingMisses,0);
  assert.equal(c().pending,false);assert.equal(c().last.battle.maskResult,null);
  act(roll());act(king());act(leave(k().expedition));
  assert.equal(c().last.battle.status,'abandoned');assert.equal(c().pending,false);
  assert.equal(c().maskOwned,false);assert.equal(c().kingMisses,0);
  assert.equal(act(roll()).castleRoll.after,6);
});

test('棋盘核单 · HTTP 同单并发、错位、换人、换站、维护与旧回包都不会再扣一遍',async t=>{
  const g=haunted(t),{p,a,c,actors,act,seed,roll,pause,count}=g;
  const api=await activityApi(t,g),post=body=>api(p,'kunta/action',body);
  seed(12);const order=roll();
  assert.throws(()=>act(order,{}),{code:'CASTLE_ROOM'});
  const live=actors.get(a);
  for(const data of [{owner:'1234567'},{server:2},{scene:'mall'},{teamId:1},{account:'7654321'}]){
    actors.set(a,{...live,...data});assert.throws(()=>act(order),{code:'CASTLE_ROOM'});
  }
  actors.set(a,live);pause(true);assert.equal((await post(order)).status,503);pause(false);
  const pair=await Promise.all([post(order),post(order)]);
  assert.deepEqual(pair.map(r=>r.status),[200,200]);
  assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);
  assert.deepEqual(pair[0].castleRoll,pair[1].castleRoll);assert.equal(count('castleRoll'),1);
  assert.equal((await post({...order,requestId:randomUUID()})).code,'KUNTA_REVISION');
  assert.equal((await post({...order,steps:1})).code,'KUNTA_REQUEST_CONFLICT');
  p.visit('1',2);pause(true);
  const check=await post(order);
  assert.equal(check.castleRoll.server,1);assert.deepEqual(check.kunta.castle.last,pair[0].castleRoll);
  assert.equal(check.kunta.castle.available,6);assert.ok(check.replayed);assert.equal(c().rolls,1);
});

test('结算回滚 · 书怪末击、扣六把、面具发放及原单记录同生效，写入中断都可恢复',t=>{
  const {db,seed,act,k,c,p,book,finish,king,roll,count}=haunted(t);
  seed(5,2,2);p.visit('gravelDesert');
  function trigger(table,condition=""){
    db.exec("CREATE TRIGGER refuse_castle AFTER INSERT ON "+table+condition+
      " BEGIN SELECT RAISE(ABORT,'castle-failure'); END");
  }
  const release=()=>db.exec('DROP TRIGGER refuse_castle');
  const lastHit=(what,table)=>{
    trigger(table,what==='king'?" WHEN json_extract(NEW.result,'$.growth.castle.kind')='king'":"");
    let last;
    assert.throws(()=>finish(k().expedition,cmd=>{last=cmd;}),/castle-failure/);
    release();
    assert.equal(k().expedition.status,'active');assert.equal(k().expedition.turn,last.turn);
    assert.equal(c().maskOwned,false);
    if(what==='king')assert.equal(c().last.battle.status,'active');
    else assert.equal(c().available,5);
    const result=act(last).growth.castle;
    assert.equal(result.kind,what);assert.deepEqual(act(last).growth.castle,result);
  };
  act(book(1060));lastHit('book','kunta_events');assert.equal(c().available,6);
  p.visit('1');const cmd=roll(),before=k();
  for(const table of ['kunta_events','kunta_actions']){
    trigger(table);assert.throws(()=>act(cmd),/castle-failure/);release();
    assert.deepEqual(k(),before);assert.equal(count('castleRoll'),0);
  }
  act(cmd);assert.equal(c().available,0);act(king());lastHit('king','kunta_actions');
  assert.equal(count('expedition'),2);assert.ok(c().maskOwned);
  assert.equal(k().bag.filter(item=>item.itemId===hauntedMask).length,1);
});

test('古堡存档 · 保底按本人跨站重开，换角色没有钥匙；旧落点与未迎战名额可重读',t=>{
  const {actors,filename,now,drawCastle,seed,p,a,k,c,act,roll,king,player,store}=haunted(t);
  seed(6,1,2);const cmd=roll(),first=act(cmd);
  const friend=player('另一位勇士','midao');
  store.yinweiMissionAction(friend.account,{action:'guard',missionId:1});
  const other=store.kuntaAction(friend.account,{action:'enroll',expectedRevision:0,requestId:randomUUID()},friend.context);
  assert.equal(other.kunta.castle.earned,0);assert.equal(other.kunta.castle.kingMisses,0);
  p.visit('1',3);
  const again=createStore({filename,now,drawCastle,getLiveActor:(id,ctx)=>
    actors.get(id)?.sessionId===ctx?.sessionId?actors.get(id):null});
  try{
    const check=again.kuntaAction(a,cmd,p.context);
    assert.equal(check.replayed,true);assert.deepEqual(check.castleRoll,first.castleRoll);
    assert.equal(check.kunta.castle.misses,1);assert.equal(check.kunta.castle.kingMisses,2);
    assert.equal(check.kunta.castle.last.server,1);assert.equal(check.kunta.castle.pending,true);
    const entered=again.kuntaAction(a,king(),p.context);
    assert.equal(entered.castleBattle.server,3);assert.equal(entered.castleBattle.kind,'king');
  }finally{again.close();}
  assert.equal(k().expedition.server,3);assert.equal(c().last.roll,1);
});
