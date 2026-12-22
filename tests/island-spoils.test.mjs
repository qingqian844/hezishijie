import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {count} from '../server/island-inventory.mjs';

const action=(name,fields={})=>({action:name,requestId:randomUUID(),...fields});
const pickup=(bossId,item='12079',scene='dinosaur',server=1)=>action('boss-loot',{scene,server,bossId,item});
const backup=(eventId,item='12079',server=1)=>action('spoils',{eventId,item,server});
function island(t){
  const x=sceneActivity(t,{getPresence:account=>({...x.actors.get(account),online:true,authenticated:true})});
  const battle=(p,body,ctx=p.context)=>x.store.worldBattleAction(p.account,body,ctx);
  const scene=(p,body)=>x.store.islandAction(p.account,body,p.context);
  const log=p=>x.store.getIsland(p.account,p.context).island.journal;
  const monster=p=>x.store.getWorldBattles(p.account,p.context).worldBattles.boss;
  const qty=(p,id)=>count(p.profile().inventory.items,id);
  const task=(p,camp,piece)=>scene(p,action('fossil-accept',{camp,piece,server:1})).receipt;
  function fighter(name,camp='konglong',piece=null,map='dinosaur'){
    const p=x.player(name,'stonehenge');
    battle(p,action('camp-choose',{camp}));
    if(piece)task(p,camp,piece);
    p.visit(map);battle(p,action('boss-supply',{weapon:'fireball'}));
    battle(p,action('boss-supply',{weapon:'fireball'}));
    return p;
  }
  function fight(team,shots=12){
    const bossId=battle(team[0],action('boss-start')).worldBattles.boss.id;x.tick(5000);
    for(let i=0;i<shots;i++){
      if(i)x.tick(600);
      battle(team[i%team.length],action('boss-hit',{bossId,weapon:'fireball'}));
    }
    return bossId;
  }
  return {x,battle,scene,monster,log,qty,task,fighter,fight};
}
test('同站联手击败一只巨蚊兽，按各自的剑龙、海蝎、无任务发放，旁观和离场者没有残骸',t=>{
  const {x,battle,scene,monster,log,qty,fighter,fight}=island(t);
  const a=fighter('背鳍小龙','konglong','12090'),b=fighter('古虾海蝎','tuzhu','12091');
  const c=fighter('土贝伙伴'),d=fighter('临时同伴'),e=fighter('远远站着');
  const id=fight([a,b,c,d],11);
  d.visit('beach');x.tick(600);battle(b,action('boss-hit',{weapon:'fireball',bossId:id}));
  assert.equal(monster(a).state,'defeated');
  for(const p of [d,e]){
    assert.equal(log(p).victory,false);assert.equal(qty(p,'12125'),0);
    if(p===d)p.visit('dinosaur');
    assert.equal(monster(p).myLoot,undefined);
    assert.throws(()=>battle(p,pickup(id)),{code:'WORLD_BATTLE_LOOT'});
  }
  for(const [p,item] of [[a,'12110'],[b,'12111'],[c,'12079']]){
    const state=monster(p),order=pickup(id,item);
    assert.equal(state.myLoot,item);assert.equal(state.myReward,15);assert.equal(state.myStone,true);
    for(const field of ['awards','stones','damage','spoils','tasks'])assert.ok(!(field in state));
    assert.ok(!JSON.stringify(state).includes(a.account));
    assert.equal(p.profile().coins,2995);assert.equal(qty(p,'12125'),1);assert.equal(qty(p,item),0);
    assert.throws(()=>battle(p,pickup(id,item==='12079'?'12111':'12079')),{code:'ISLAND_SPOIL'});
    const res=battle(p,order);assert.equal(res.receipt.item,item);
    assert.equal(res.worldBattles.boss.myLoot,null);assert.equal(log(p).victory,false);
    assert.equal(battle(p,order).replayed,true);assert.equal(qty(p,item),1);
    assert.equal(p.profile().coins,2995);assert.equal(qty(p,'12125'),1);
    assert.throws(()=>battle(p,pickup(id,item)),{code:'ISLAND_VICTORY'});
    p.visit('stonehenge');
    assert.throws(()=>scene(p,backup(id,item)),{code:'ISLAND_VICTORY'});
    assert.throws(()=>scene(p,action('trade',{post:'stones'})),{code:'ISLAND_VICTORY'});
  }
});
test('接任务、换阵营与隔日都不更改已经赢到的掉落，回巨石阵重试一次只补一件',t=>{
  const {x,battle,scene,log,qty,fighter,task,fight}=island(t);
  const p=fighter('海风小龙'),id=fight([p]);
  p.visit('stonehenge');task(p,'konglong','12090');
  x.tick(86400000);battle(p,action('camp-choose',{camp:'tuzhu'}));task(p,'tuzhu','12091');
  assert.equal(log(p).spoils.item,'12079');
  const body=backup(id);
  assert.throws(()=>scene(p,backup(id,'12110')),{code:'ISLAND_SPOIL'});
  assert.throws(()=>scene(p,backup(id,'12079',2)),{code:'ISLAND_ROOM'});
  assert.throws(()=>scene(p,action('trade',{post:'stones'})),{code:'ISLAND_SPOIL'});
  x.db.exec("CREATE TRIGGER refuse_loot BEFORE INSERT ON island_receipts BEGIN SELECT RAISE(ABORT,'loot save'); END");
  assert.throws(()=>scene(p,body),/loot save/);assert.equal(qty(p,'12079'),0);assert.ok(log(p).victory);
  x.db.exec('DROP TRIGGER refuse_loot');
  assert.deepEqual(scene(p,body).receipt.rewards,['12079']);
  assert.ok(scene(p,body).replayed);assert.equal(qty(p,'12079'),1);
  assert.throws(()=>scene(p,{...body,item:'12110'}),{code:'ISLAND_CONFLICT'});
  assert.equal(qty(p,'12110')+qty(p,'12111'),0);
  assert.ok(!log(p).victory);
});
test('胜场奖励、掉落归属、伤害和弹药原子结算，残骸验证本人原房间和实际退出时间',t=>{
  const {x,battle,scene,monster,log,qty,fighter,fight}=island(t);
  const p=fighter('火山小队','konglong','12090','volcano'),id=fight([p],11);
  x.tick(600);const final=action('boss-hit',{bossId:id,weapon:'fireball'}),before=p.profile();
  x.db.exec("CREATE TRIGGER stop_drop BEFORE INSERT ON island_spoils BEGIN SELECT RAISE(ABORT,'settlement blocked'); END");
  assert.throws(()=>battle(p,final),/settlement blocked/);assert.deepEqual(p.profile(),before);
  assert.equal(monster(p).hp,15);assert.equal(log(p).victory,false);
  x.db.exec('DROP TRIGGER stop_drop');battle(p,final);assert.equal(battle(p,final).replayed,true);
  const loot=pickup(id,'12110','volcano');
  assert.throws(()=>battle(p,loot,{}),{code:'WORLD_BATTLE_SCOPE'});
  assert.throws(()=>battle(p,{...loot,server:2}),{code:'WORLD_BATTLE_SCOPE'});
  assert.throws(()=>battle(p,{...loot,scene:'dinosaur'}),{code:'WORLD_BATTLE_SCOPE'});
  assert.throws(()=>battle(p,{...loot,bossId:randomUUID()}),{code:'WORLD_BATTLE_LOOT'});
  assert.throws(()=>battle(p,{...loot,quantity:3}),{code:'WORLD_BATTLE_FIELDS'});
  x.tick(60000);assert.throws(()=>battle(p,loot),{code:'WORLD_BATTLE_LOOT'});
  p.visit('stonehenge');const accepted=log(p).fossils[6].ticket;
  scene(p,action('fossil-cancel',{camp:'konglong',piece:'12090',ticket:accepted,server:1}));
  scene(p,backup(id,'12110'));assert.equal(qty(p,'12110'),1);
});
test('同一残骸并发拾取，重开存档后不重复扣弹或发奖，跨请求号冲突可查',async t=>{
  const {x,qty,fighter,fight,log}=island(t);
  const p=fighter('岛上同伴','tuzhu','12091'),id=fight([p]);
  x.tick(59999);const req=await activityApi(t,x),body=pickup(id,'12111');
  const post=b=>req(p,'world-battles/action',b);
  const [a,b]=await Promise.all([post(body),post(body)]);
  assert.equal(a.status,200);assert.equal(b.status,200);assert.notEqual(a.replayed,b.replayed);
  assert.equal((await post({...body,item:'12079'})).status,409);
  assert.equal(qty(p,'12111'),1);assert.equal(log(p).victory,false);
  const other=createStore({filename:x.filename,now:x.now,getLiveActor:account=>x.actors.get(account)});
  try{
    assert.ok(other.worldBattleAction(p.account,body,p.context).replayed);
    assert.equal(other.getIsland(p.account,p.context).island.journal.victory,false);
  }finally{other.close();}
  assert.equal(qty(p,'12111'),1);
});
test('旧双石只跟原胜场走，之后的土贝和任务石都要另领，盒币封顶也有掉落',t=>{
  const {x,log,scene,battle,qty,fighter,fight}=island(t);
  const p=fighter('旧图藏家'),old=randomUUID(),previous=randomUUID();
  for(const key of [old,previous])x.db.prepare("INSERT INTO world_battle_awards VALUES(?,?,'boss','2026-12-09',15)").run(p.account,key);
  x.db.prepare('INSERT INTO island_stones VALUES(?,?)').run(p.account,previous);
  const wins=[];
  for(let n=0;n<3;n++){
    if(n){x.tick(301000);battle(p,action('boss-supply',{weapon:'fireball'}));}
    wins.push(fight([p]));
  }
  assert.equal(p.profile().coins,2990);assert.equal(qty(p,'12125'),3);
  p.visit('stonehenge');
  assert.equal(log(p).victory,true);assert.equal(log(p).spoils,null);
  const order=action('trade',{post:'stones'});
  assert.deepEqual(scene(p,order).receipt.rewards,['12110','12111']);
  assert.ok(scene(p,order).replayed);
  assert.throws(()=>scene(p,action('trade',{post:'stones'})),{code:'ISLAND_SPOIL'});
  for(const key of wins)scene(p,backup(key));
  assert.equal(qty(p,'12079'),3);assert.equal(qty(p,'12110'),1);assert.equal(qty(p,'12111'),1);
  assert.equal(log(p).victory,false);assert.equal(p.profile().coins,2990);
});

test('背包上限和现场领取事务失败都保留胜场，不损失土贝，也不会反复加盒币',t=>{
  const {x,battle,log,qty,fighter,fight}=island(t);
  const p=fighter('拾贝能手'),id=fight([p]),order=pickup(id);
  const before=p.profile(),full=p.profile();
  const save=profile=>x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),p.account);
  full.inventory.items.push(['土贝','12079',3,1000000]);save(full);
  assert.throws(()=>battle(p,order),{code:'ISLAND_FULL'});assert.equal(qty(p,'12079'),1000000);
  assert.equal(log(p).spoils.eventId,id);save(before);
  x.db.exec("CREATE TRIGGER bad_loot BEFORE INSERT ON world_battle_requests BEGIN SELECT RAISE(ABORT,'stopped pickup'); END");
  assert.throws(()=>battle(p,order),/stopped pickup/);assert.equal(log(p).spoils.eventId,id);
  assert.deepEqual(p.profile(),before);x.db.exec('DROP TRIGGER bad_loot');
  battle(p,order);assert.equal(p.profile().coins,before.coins);assert.equal(qty(p,'12079'),1);
});
