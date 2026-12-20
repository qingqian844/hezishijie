import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './helpers/scene-activity.mjs';
import {count} from '../server/island-inventory.mjs';
import {magicItem,MAGIC_ITEMS} from '../server/magic-catalog.mjs';

function rescue(t){
  const {player,db,store,actors}=sceneActivity(t);
  const edit=(u,change)=>{
    const p=u.profile();change(p);
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),u.account);
  };
  function visitor(name,scene='beach'){
    const u=player(name,scene);
    const act=(action,extra={})=>store.islandAction(u.account,{server:1,action,requestId:randomUUID(),...extra},u.context);
    const read=()=>store.getIsland(u.account,u.context).island.rescue;
    const drop=(item,quantity=3,previous=0,extra={})=>act('rescueDrop',{item,quantity,previous,...extra});
    const stock=()=>edit(u,p=>p.inventory.items.push(['填海石','12125',3,4],['黄药水','12127',3,3],
      ['回天石',12126,3],['回天石','12126',3],['回天石','12126',3]));
    return {...u,act,drop,read,stock,has:id=>count(u.profile().inventory.items,id)};
  }
  return {visitor,edit,db,store,actors};
}

test('救岛：先在海滩接取，验证本线和在场状态；每种最多先投三份，跨线可续，站台各记实际支援',t=>{
  const {visitor,actors}=rescue(t),a=visitor('救岛员甲','1'),b=visitor('救岛员乙');
  assert.equal(a.read().status,'available');
  assert.throws(()=>a.act('rescueStart'),{code:'ISLAND_ROOM'});
  a.visit('beach');assert.throws(()=>a.drop('12125'),{code:'ISLAND_START'});
  const requestId=randomUUID();
  a.act('rescueStart',{requestId});assert.ok(a.act('rescueStart',{requestId}).replayed);
  assert.throws(()=>a.act('rescueStart'),{code:'ISLAND_STARTED'});
  assert.throws(()=>a.act('rescueClaim'),{code:'ISLAND_MATERIAL'});
  assert.throws(()=>a.drop('12125'),{code:'ISLAND_LACK'});
  a.stock();
  for(const invalid of [{quantity:0},{quantity:4},{quantity:1.7},{previous:-1},{item:12125},{item:'12120'},{server:0},{coins:1}])
    assert.throws(()=>a.drop('12125',2,0,invalid),{code:'ISLAND_INPUT'});
  assert.throws(()=>a.drop('12125',2,0,{server:2}),{code:'ISLAND_ROOM'});
  const id=randomUUID();
  assert.equal(a.drop('12125',2,0,{requestId:id}).island.rescue.status,'active');
  assert.ok(a.drop('12125',2,0,{requestId:id}).replayed);
  assert.throws(()=>a.drop('12126',2,0,{requestId:id}),{code:'ISLAND_CONFLICT'});
  assert.throws(()=>a.drop('12125',1),{code:'ISLAND_STALE'});
  assert.throws(()=>a.drop('12125',2,2),{code:'ISLAND_ENOUGH'});
  assert.equal(a.has('12125'),2);assert.equal(b.read().station,2);assert.equal(b.read().status,'available');
  a.visit('beach',2);assert.equal(a.read().station,0);
  a.drop('12125',1,2,{server:2});assert.equal(a.read().station,1);
  assert.equal(a.read().donations[0].delivered,3);assert.equal(b.read().station,2);
  actors.delete(a.account);
  assert.throws(()=>a.drop('12126',3,0,{server:2}),{code:'ISLAND_ROOM'});
});

test('漩涡投料、合计、谢礼和收据共同回滚；单件回天石、满包及满额恢复后可重领，额外支援不重复发奖',t=>{
  const {visitor,db,edit,store,actors}=rescue(t),a=visitor('投石手');
  a.stock();a.act('rescueStart');
  const reject=()=>db.exec("CREATE TRIGGER fail_aid BEFORE INSERT ON island_receipts BEGIN SELECT RAISE(ABORT,'receipt full'); END");
  const resume=()=>db.exec('DROP TRIGGER fail_aid');
  reject();assert.throws(()=>a.drop('12126'),/receipt full/);
  assert.equal(a.has('12126'),3);assert.equal(a.read().station,0);resume();
  a.drop('12125');a.drop('12126');a.drop('12127');
  assert.equal(a.has('12126'),0);assert.equal(a.read().station,9);assert.equal(a.read().status,'ready');
  const claim={requestId:randomUUID()},original=a.profile();
  reject();assert.throws(()=>a.act('rescueClaim',claim),/receipt full/);resume();
  assert.equal(a.profile().coins,original.coins);assert.equal(a.has('bananaPop'),0);
  edit(a,p=>p.coins=1_000_000_000);
  assert.throws(()=>a.act('rescueClaim',claim),{code:'BALANCE_LIMIT'});
  edit(a,p=>{p.coins=original.coins;p.inventory.items.push(['香蕉炸弹','bananaPop',3,1000000]);});
  assert.throws(()=>a.act('rescueClaim',claim),{code:'ISLAND_FULL'});
  edit(a,p=>p.inventory.items.pop());
  const out=a.act('rescueClaim',claim);
  assert.deepEqual(out.receipt.reward,{coins:300,honor:10,bombs:1});assert.equal(out.island.rescue.status,'claimed');
  assert.ok(a.act('rescueClaim',claim).replayed);
  assert.equal(a.profile().coins,original.coins+300);
  assert.equal(a.profile().citizen.honor,(original.citizen?.honor||0)+10);
  assert.equal(a.profile().citizen.xp,(original.citizen?.xp||0)+10);
  assert.equal(a.has('bananaPop'),1);assert.equal(a.has('12125'),1);
  a.drop('12125',1,3);assert.equal(a.read().station,10);assert.equal(a.read().status,'claimed');
  assert.throws(()=>a.act('rescueClaim'),{code:'ISLAND_CLAIMED'});
  const itemId='bananaPop';
  assert.equal(magicItem(itemId).purchasable,false);assert.ok(!MAGIC_ITEMS.some(m=>m.id===itemId));
  assert.throws(()=>store.buyMagic(a.account,{itemId,quantity:1,currency:'coins',price:1,requestId:randomUUID()}),{code:'MAGIC_ORDER'});
  const who=actors.get(a.account);who.owner='';
  const cast=target=>store.castMagic(a.account,{itemId,room:{scene:'beach',server:1,owner:''},sessionId:a.context.sessionId,target});
  assert.throws(()=>cast(a.account),{code:'MAGIC_TARGET'});assert.equal(a.has(itemId),1);
  cast();assert.equal(a.has(itemId),0);assert.throws(()=>cast(),{code:'MAGIC_EMPTY'});
  assert.ok(a.act('rescueClaim',claim).replayed);assert.equal(a.has(itemId),0);
});
