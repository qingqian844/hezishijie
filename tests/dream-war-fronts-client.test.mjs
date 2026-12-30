import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {campaign} from './helpers/dream-fronts.mjs';
import {command,validReply,validState,route} from '../public/legacy/canvas/dream-war/state.mjs';

function inspect(p,alter,valid=false){
  const owner=p.read(),war=structuredClone(owner);
  alter?.(war);
  assert.equal(validState({war,serverTime:1},owner),alter?valid:true);
  return owner;
}
const act=(p,k,choice)=>command(p.read(),k,choice,randomUUID());
function dispatch(p,k,choice){
  const owner=p.read(),o=act(p,k,choice);
  assert.ok(o);
  const result=p.send(o);
  assert.ok(validReply(result,owner,o));
  assert.ok(validReply(p.check(o.requestId),owner,o,true));
  assert.equal(validReply(result,owner,{...o,field:o.field==='6'?'8':'6'}),false);
  return result.war.room;
}

test('盗梦危机 · 双倍限额只改本人每日场次，打平不扣，额度跨日不打断已开场的选招',t=>{
  const {a,b,match,arrive,fight,envoy,prepare}=campaign(t);
  envoy(a);match();arrive();
  assert.equal(inspect(a).quota.limit,36);
  assert.equal(inspect(b).quota.limit,18);
  inspect(b,w=>{w.quota.limit=36;});
  inspect(a,w=>{w.quota.remaining=0;});
  const full=b.read();full.quota.used=18;full.quota.remaining=0;
  assert.equal(command(full,'ready',null,randomUUID()),null);
  fight(null);assert.equal(inspect(a).quota.used,0);assert.equal(inspect(b).quota.used,0);
  prepare();
  const active=a.read();active.quota.remaining=0;
  assert.ok(command(active,'move','guard',randomUUID()));
  a.move('guard');b.move('strike');a.move('guard');b.move('strike');
  assert.deepEqual(inspect(a).room.score,{red:1,blue:0});
  assert.equal(inspect(a).quota.remaining,35);
  assert.equal(inspect(b).quota.remaining,17);
});

test('盗梦危机 · 六地齐后才能反抢，拒绝、撤回和改约都不算战斗，回单须对应原图',t=>{
  const {a,b,fill}=campaign(t);
  const initial=fill();
  assert.deepEqual(initial.flags.map(f=>f.scene),route);
  assert.equal(act(a,'offer','midao'),null);
  dispatch(a,'offer','3');
  assert.equal(act(a,'accept','3'),null);
  assert.equal(act(a,'offer','6'),null);
  assert.equal(act(b,'accept','5'),null);
  inspect(a,w=>{w.room.offer.by='other';});
  inspect(b,w=>{w.room.offer.expiresAt++;});
  dispatch(b,'decline','3');dispatch(b,'offer','8');dispatch(b,'decline','8');
  dispatch(b,'offer','6');
  const accepted=dispatch(a,'accept','6');
  assert.equal(accepted.kind,'counter');assert.equal(accepted.scene,'6');
  assert.equal(act(a,'offer','3'),null);
  const revised=dispatch(b,'cancel');
  assert.equal(revised.status,'proposal');assert.equal(revised.offer,null);
  assert.deepEqual(revised.flags,initial.flags);assert.equal(inspect(a).quota.used,6);
});

test('盗梦危机 · 四比二被反抢为三比三，原地决胜不再易旗，胜场与旗数各算',t=>{
  const {a,b,fill,fight,agree}=campaign(t);
  fill(['red','blue','red','blue','red','red']);
  agree('6');const tied=fight('blue');
  assert.equal(tied.kind,'decider');assert.deepEqual(tied.score,{red:3,blue:3});
  assert.equal(tied.flags[0].side,'blue');assert.equal(tied.flags[0].version,2);
  assert.equal(act(b,'offer','8'),null);
  const result=fight('red');
  assert.equal(result.winner,'red');assert.deepEqual(result.flags,tied.flags);
  assert.deepEqual(inspect(a).room.wins,{red:5,blue:3});
  assert.equal(inspect(a).room.qualified,true);assert.equal(inspect(b).room.qualified,false);
  inspect(b,w=>{w.room.qualified=true;});
  inspect(a,w=>{w.room.score.red=4;});
  inspect(a,w=>{w.room.wins.red=3;});
});

test('盗梦危机 · 旗数领先直接夺冠，离局只留下战报，不能从旧战报再拿资格',t=>{
  const {a,b,win}=campaign(t);
  win('blue');
  const won=inspect(b).room;
  assert.equal(won.qualified,true);assert.equal(won.history.length,7);
  dispatch(a,'leave');assert.equal(inspect(a).last.qualified,false);
  assert.equal(inspect(b).room.qualified,true);
  dispatch(b,'leave');assert.equal(inspect(b).last.qualified,false);
  inspect(b,w=>{w.last.qualified=true;});
});
