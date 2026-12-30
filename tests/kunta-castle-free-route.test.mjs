import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {haunted,hauntedMask} from './helpers/haunted.mjs';

test('古堡免费路线 · 两人从零集钥匙，同号骰单各自结算，初始木剑也能打到唯一面具',t=>{
  const {p,store,db,player,tick,random}=haunted(t);
  const q=player('校园练剑生','midao');
  function actor(person){
    const {account,context,profile,visit}=person;
    const read=()=>store.getKunta(account);
    const k=()=>read().kunta,c=()=>k().castle;
    const act=body=>store.kuntaAction(account,body,context);
    function command(action,extra={}){
      return {action,requestId:randomUUID(),expectedRevision:k().revision,...extra};
    }
    function collect(){
      visit('boxSchool');
      for(let i=0;i<18;i++){
        const order=command('startCastleBook',{server:1,scene:'boxSchool',confirmed:true,sourceId:1053});
        const prize=fight(order);
        assert.equal(prize.quantity,Number(i%3===2));
        assert.equal(c().available,Math.floor((i+1)/3));
      }
      visit('1');
    }
    function fight(order){
      let hit,b=act(order).kunta.expedition;
      assert.equal(b.rules.energy,0);
      while(b.status==='active'){
        assert.ok(b.turn<10);tick(501);
        hit={requestId:randomUUID(),action:'expeditionTurn',turn:b.turn,move:'attack',expeditionId:b.id};
        b=act(hit).kunta.expedition;
      }
      assert.equal(b.status,'won');
      const prize=b.receipt.castle;
      if(prize.kind==='king'||prize.quantity===1){
        const again=act(hit);assert.equal(again.replayed,true);assert.deepEqual(again.growth.castle,prize);
      }
      return prize;
    }
    function dice(id,die){
      const board=c();
      random.die=die;
      const order=command('rollCastle',{requestId:id,confirmed:true,server:1,scene:'1',rolls:board.rolls,steps:board.steps,cost:6});
      const row=act(order);assert.equal(row.replayed,false);
      assert.equal(row.castleRoll.source,'keys');
      assert.deepEqual([row.castleRoll.before,row.castleRoll.after,row.castleRoll.die],[6,0,die]);
      return ()=>{const replay=act(order);assert.ok(replay.replayed);assert.deepEqual(replay.castleRoll,row.castleRoll);};
    }
    if(!k()){
      store.yinweiMissionAction(account,{action:'guard',missionId:1});
      act({action:'enroll',requestId:randomUUID(),expectedRevision:0});visit('1');
    }
    const original=profile();
    assert.deepEqual([k().level,k().totalXp,c().wins,c().earned,c().rolls,c().maskOwned],[1,0,0,0,0,false]);
    assert.equal(k().loadout.weapon.itemId,'local:wood');
    const noCharge=()=>{
      const after=profile();assert.deepEqual(after.inventory,original.inventory);assert.deepEqual(after.outfit,original.outfit);
      assert.equal(after.coins,original.coins);assert.equal(read().boxCrystals.balance,0);
      assert.equal(c().cards,0);assert.equal(c().cardLast,null);
      assert.equal(c().earned,c().rolls*6);assert.equal(k().dojo.energy,100);assert.equal(k().level,1);
      assert.equal(db.prepare('SELECT count(*) AS n FROM box_crystal_shop_receipts WHERE account=?').get(account).n,0);
    };
    return {k,c,collect,dice,act,command,fight,noCharge};
  }
  const left=actor(p),right=actor(q);
  // 固定两次空手后的书怪保底和到达王格的骰点，避免随机漫游拖慢回归。
  // 幽灵王仍按实际掉落结算，最迟第三胜。两个角色都不写预获进度。
  random.chance=1;
  left.collect();right.collect();
  const id=randomUUID(),recheckA=left.dice(id,5),recheckB=right.dice(id,2);
  recheckA();recheckB();
  assert.ok(left.c().pending);assert.equal(right.c().pending,false);
  const encounter=a=>a.command('startCastleKing',{server:1,scene:'1',confirmed:true,rolls:a.c().rolls});
  assert.throws(()=>right.act(encounter(right)),{code:'CASTLE_KING'});
  for(let turn=1;turn<=3;turn++){
    const r=left.fight(encounter(left));
    if(r.maskResult==='won')break;
    assert.equal(r.maskResult,'miss');assert.equal(left.c().kingMisses,turn);assert.ok(turn<3);
    left.collect();left.dice(randomUUID(),turn===1?5:6)();
  }
  const items=()=>left.k().bag.filter(item=>item.itemId===hauntedMask);
  assert.equal(items().length,1);assert.equal(items()[0].equippedSlot,null);
  const whenWorn={slot:'mask',instanceId:items()[0].instanceId};
  const wear=left.command('equip',whenWorn),stats=left.k().stats;
  left.act(wear);assert.ok(left.act(wear).replayed);
  assert.equal(items().length,1);assert.equal(items()[0].equippedSlot,'mask');
  assert.deepEqual(left.k().stats,stats);
  assert.throws(()=>right.act(right.command('equip',whenWorn)),{code:'KUNTA_ITEM_NOT_OWNED'});
  assert.ok(!right.k().loadout.mask);assert.equal(right.c().maskOwned,false);assert.equal(right.c().position,2);
  assert.equal(store.getPublicKunta(p.account).loadout.mask.itemId,hauntedMask);
  assert.equal(store.getPublicKunta(p.account).loadout.mask.instanceId,undefined);
  recheckA();recheckB();left.noCharge();right.noCharge();
});
