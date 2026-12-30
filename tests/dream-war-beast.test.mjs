import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {campaign} from './helpers/dream-fronts.mjs';
const err=key=>({code:'DREAM_WAR_'+key});
const opening={action:'beastStart'};
const attack='attack',guard='defend',focus='focus';
function defenders(t){
  const game=campaign(t),{a,tick}=game;
  const challenge=p=>(p??a).act(opening.action);
  function order(move,p=a){return p.make('beastMove',{round:p.room().beast.turn+1,move});}
  function go(move,p=a){tick(350);return p.send(order(move,p));}
  function track(moves,p=a){
    let result;
    for(const move of moves)result=go(move,p);
    return result;
  }
  return {...game,challenge,order,go,track};
}

test('盗梦终战 · 只准原站冠军本人确认，未成资格、败方、旁观者、代填数值、换站与旧局均拒绝',t=>{
  const {a,b,enlist,match,challenge,fill,fight,agree}=defenders(t);
  const watcher=enlist('年兽观众');
  match();assert.throws(()=>challenge(),err('QUALIFY'));
  a.act('leave');fill();agree();
  const r=fight('blue');
  assert.equal(r.winner,'blue');
  assert.throws(()=>challenge(),err('QUALIFY'));
  assert.throws(()=>watcher.act('beastStart',{roomId:r.roomId}),err('MATCH'));
  assert.throws(()=>challenge(b),err('LOBBY'));
  b.visit('midao',2);assert.throws(()=>challenge(b),err('STATION'));
  b.visit('midao');const body=b.make('beastStart');
  assert.throws(()=>b.send({...body,reward:'mask'}),err('FIELDS'));
  assert.throws(()=>a.send(body),err('STALE'));
  const begun=b.send(body);
  assert.equal(begun.war.room.beast.status,'active');
  assert.equal(a.room().beast,null);
  assert.throws(()=>a.act('beastMove',{move:attack,round:1}),err('QUALIFY'));
  assert.throws(()=>a.check(body.requestId),err('MISSING'));
  b.act('leave');a.act('leave');
  assert.equal(b.read().last.qualified,false);assert.equal(b.read().last.beast.turn,0);
  assert.throws(()=>b.act('beastMove',{round:1,move:attack,roomId:r.roomId}),err('MATCH'));
  match('blue','red');
  assert.equal(b.check(body.requestId).receipt.roomId,r.roomId);
  assert.equal(b.room().beast,null);assert.equal(b.room().qualified,false);
});

test('盗梦终战 · 连攻失败后可重战，攻守躲咆哮，凝神一次，完成回执不重算，不吃其他活动资源',t=>{
  const {a,b,db,win,order,challenge,go,track,tick}=defenders(t);
  win();a.visit('midao');
  const sheet=a.read(),old=a.profile();
  const names=db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'dream_war_%'")
    .all().map(r=>r.name).filter(n=>/^(kunta|tower|yinwei|dream|festival|nian)/.test(n));
  const before=()=>names.map(n=>db.prepare('SELECT * FROM "'+n+'"').all());
  assert.ok(names.length>3);const saved=before();
  let start=challenge();
  assert.equal(start.receipt.attempt,1);assert.equal(start.receipt.outcome,'active');
  assert.throws(()=>challenge(),err('BEAST'));
  assert.throws(()=>go(focus),err('FOCUS'));
  const first=order(attack);
  assert.throws(()=>a.send({...first,move:'guard'}),err('FIELDS'));
  assert.throws(()=>a.send({...first,round:2}),err('ROUND'));
  assert.throws(()=>a.send({...first,damage:99}),err('FIELDS'));
  a.send(first);
  assert.throws(()=>a.send(order(attack)),err('EARLY'));
  assert.equal(go(attack).war.room.beast.danger,true);
  assert.equal(go(attack).war.room.beast.playerHp,5);
  const lost=go(attack);
  assert.equal(lost.receipt.outcome,'lost');assert.equal(lost.war.room.beast.enemyHp,8);
  assert.equal(lost.war.room.beast.playerHp,0);
  assert.throws(()=>go(attack),err('ROUND'));
  start=challenge();assert.equal(start.receipt.attempt,2);
  assert.throws(()=>a.send({...first,requestId:randomUUID()}),err('STALE'));
  go(attack);const healed=go(focus).war.room.beast;
  assert.equal(healed.focusUsed,true);assert.equal(healed.playerHp,32);
  assert.throws(()=>go(focus),err('FOCUS'));
  assert.equal(go(guard).war.room.beast.playerHp,30);
  track([attack,attack,guard]);tick(350);
  const final=order(attack),won=a.send(final);
  assert.equal(won.receipt.outcome,'won');assert.equal(won.receipt.attempt,2);
  assert.equal(won.war.room.beast.moves.length,7);assert.equal(won.war.room.beast.enemyHp,0);
  assert.equal(won.war.room.beastWon,true);assert.equal(b.room().beastWon,true);
  assert.equal(b.room().beast,null);
  assert.throws(()=>challenge(),err('BEAST'));assert.throws(()=>go(attack),err('ROUND'));
  assert.deepEqual(a.send(final).receipt,won.receipt);
  assert.deepEqual(a.check(final.requestId).receipt,won.receipt);
  assert.deepEqual(a.room().history,sheet.room.history);assert.deepEqual(a.room().flags,sheet.room.flags);
  assert.deepEqual(a.read().quota,sheet.quota);
  assert.deepEqual(a.profile(),old);assert.deepEqual(before(),saved);
  b.act('leave');a.act('leave');
  assert.equal(a.read().last.beast.moves.length,7);
});

test('盗梦终战 · 平旗决胜得到资格，断线换站核原招，重开续回合，末招落单失败则整步回滚',t=>{
  const game=defenders(t),{a,b,db,fill,agree,fight,challenge,track,tick,order,filename,now,actors}=game;
  fill();agree();fight('red');fight('red');
  assert.deepEqual(a.room().score,{red:3,blue:3});
  b.act('leave');a.visit('midao');challenge();const middle=track([attack,attack,guard]);
  assert.equal(middle.war.room.beast.turn,3);
  a.visit('midao',2);assert.throws(()=>a.send(order(attack)),err('STATION'));
  const slip=a.check(middle.receipt.requestId);
  assert.equal(slip.receipt.server,1);assert.equal(slip.war.server,2);
  a.visit('midao');tick(350);
  const reset=createStore({filename,now,getLiveActor:id=>actors.get(id)});
  try{
    assert.deepEqual(reset.getDreamWar(a.account,a.context).war.room.beast,middle.war.room.beast);
    reset.dreamWarAction(a.account,order(attack),a.context);
  }finally{reset.close();}
  track([attack]);tick(350);
  const end=order(guard);
  db.exec("CREATE TRIGGER lost_beast BEFORE INSERT ON dream_war_orders BEGIN SELECT RAISE(IGNORE); END");
  assert.throws(()=>a.send(end),err('WRITE'));assert.throws(()=>a.check(end.requestId),err('MISSING'));
  assert.equal(a.room().beastWon,false);assert.equal(a.room().beast.turn,5);
  db.exec('DROP TRIGGER lost_beast');
  assert.equal(a.send(end).receipt.outcome,'won');
  assert.equal(a.send(end).war.room.beast.turn,6);
});
