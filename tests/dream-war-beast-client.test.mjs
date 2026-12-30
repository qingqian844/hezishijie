import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {campaign} from './helpers/dream-fronts.mjs';
import {command,validReply,validState,effectiveHeal,beastLine} from '../public/legacy/canvas/dream-war/state.mjs';

const ask=(p,action,move)=>command(p.read(),action,move,randomUUID());
const read=p=>{
  const war=p.read();
  assert.ok(validState({war,serverTime:1},war));
  return war;
};
function contest(t,side='red'){
  const {a,b,win,tick,match}=campaign(t);
  win(side);
  const hero=side==='red'?a:b,other=hero===a?b:a;
  function order(move){
    tick(351);
    const w=read(hero),o=ask(hero,move?'beastMove':'beastStart',move);
    assert.ok(o);const res=hero.send(o);
    assert.ok(validReply(res,w,o));
    assert.ok(validReply(hero.check(o.requestId),w,o,true));
    assert.equal(validReply({...res,receipt:{...res.receipt,attempt:0}},w,o),false);
    assert.equal(validReply({...res,receipt:{...res.receipt,outcome:'ended'}},w,o),false);
    assert.equal(validReply({...res,receipt:{...res.receipt,round:38}},w,o),false);
    return res.war.room.beast;
  }
  return {hero,other,order,match};
}
test('盗梦危机 · 只有原站冠军本人回到密道才出现挑战，败方看不到私有回合',t=>{
  const {hero,other,order}=contest(t,'blue');
  assert.equal(ask(hero,'beastStart'),null);
  hero.visit('midao',2);assert.equal(ask(hero,'beastStart'),null);
  hero.visit('midao');other.visit('midao');
  assert.equal(ask(other,'beastStart'),null);order();
  assert.equal(ask(hero,'beastStart'),null);
  assert.equal(ask(hero,'beastMove','focus'),null);
  assert.equal(ask(hero,'beastMove','constructor'),null);
  order('attack');assert.equal(read(other).room.beast,null);
  assert.equal(ask(other,'beastMove','attack'),null);
  hero.visit('6');assert.equal(ask(hero,'beastMove','attack'),null);
  hero.visit('midao');assert.equal(ask(hero,'beastMove','focus').round,2);
});

test('盗梦危机 · 逐招核对体力、咆哮、凝神上限，回执与本局结果一致',t=>{
  const {hero,order}=contest(t);
  hero.visit('midao');order();order('attack');const b=order('focus');
  assert.equal(effectiveHeal(b,b.moves[0].playerHp),8);
  assert.equal(effectiveHeal(b,16),17);
  assert.equal(beastLine(b,b.moves[1]),'凝神恢复 8 点体力。年兽反击，损失 8 点体力。');
  assert.equal(b.danger,true);assert.equal(b.focusUsed,true);
  assert.equal(ask(hero,'beastMove','focus'),null);
  const w=read(hero);
  for(const alter of [x=>x.playerHp++,x=>x.moves[0].enemyHp++,x=>x.danger=false,x=>x.turn++,
    x=>x.focusUsed=false,x=>x.moves[0].move='defend',x=>x.status='won',x=>x.moves[0].round=3]){
    const war=structuredClone(w);alter(war.room.beast);assert.equal(validState({war,serverTime:1},w),false);
  }
  assert.equal(order('defend').playerHp,b.playerHp-2);
});

test('盗梦危机 · 连攻失败再战，胜后只看战报，两队都不能重复挑战',t=>{
  const {hero,other,order}=contest(t);
  hero.visit('midao');const before=read(hero);
  order();for(let j=0;j<3;j++)order('attack');
  assert.equal(order('attack').status,'lost');
  assert.equal(ask(hero,'beastMove','attack'),null);
  assert.equal(order().attempt,2);
  for(const k of ['attack','attack','defend','attack','attack','defend'])order(k);
  const after=read(hero);
  assert.equal(after.room.beast.status,'won');assert.equal(after.room.beast.enemyHp,0);
  assert.equal(ask(hero,'beastStart'),null);assert.equal(ask(hero,'beastMove','attack'),null);
  assert.deepEqual(after.quota,before.quota);
  assert.deepEqual(after.room.flags,before.room.flags);
  const publicView=read(other);assert.equal(publicView.room.beastWon,true);
  assert.equal(publicView.room.beast,null);
  hero.act('leave');assert.equal(read(hero).last.beast.status,'won');
  assert.equal(ask(hero,'beastStart'),null);
});

test('盗梦危机 · 终战中途离局可以再约，旧冠军与旧回合不会转入新局',t=>{
  const {hero,other,order,match}=contest(t);
  hero.visit('midao');order();order('attack');hero.act('leave');
  other.act('leave');match('blue','red');
  const w=read(hero);
  assert.equal(w.room.beast,null);assert.equal(w.room.qualified,false);
  assert.equal(w.last.beast.turn,1);assert.equal(w.last.qualified,false);
  assert.equal(ask(hero,'beastMove','attack'),null);
});
