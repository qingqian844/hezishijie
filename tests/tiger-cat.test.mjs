import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import * as Track from '../public/legacy/canvas/tiger-cat/course.mjs';
import counter from './helpers/scene-counter.cjs';

const {course,replay,turns}=Track;
function plan(day){
  const road=course(day);let moves=[];
  for(const tile of road){
    const {energy}=replay(day,moves);
    moves.push(tile==='log'?'leap':tile==='fish'||energy<2?'pace':'dash');
  }
  return moves;
}
test('虎猫赛跑 · 三种步法与赛道提示相符，每天都有可胜路线、不能透支或超圈',()=>{
  const tracks=new Set();
  for(let d=19900;d<20400;d++){
    const route=course(d);tracks.add(route.join());
    for(const tile of ['log','straight','fish','spring'])assert.ok(route.includes(tile));
    const good=replay(d,plan(d)),lazy=replay(d,Array(turns).fill('pace'));
    assert.ok(good.done&&good.place===1,JSON.stringify({d,route,good}));
    assert.equal(lazy.done,true);assert.notEqual(lazy.place,1);
    assert.equal(route.length,turns);assert.equal(good.scores.length,3);
    assert.equal(replay(d,['dash','dash','dash']),null);
    assert.equal(replay(d,Array(turns+1).fill('pace')),null);
    assert.ok(good.scores[0]<=turns*9);
  }
  assert.ok(tracks.size>100);
  for(const invalid of [['fast'],['toString'],[[]],[0],null,'dash'])assert.equal(replay(20000,invalid),null);
});

function setup(t){
  const x=sceneActivity(t),a=x.player('斑纹虎','gamehall'),b=x.player('蓝眼猫','gamehall');
  const view=(p=a)=>x.store.getTigerCat(p.account,p.context);
  const finish=(p=a,moves)=>{const {day,ticket}=view(p).race;return {action:'finish',ticket,requestId:randomUUID(),moves:moves||plan(day)};};
  const run=(cmd,p=a)=>x.store.tigerCatAction(p.account,cmd,p.context);
  return {...x,a,b,finish,run,view};
}

test('虎猫赛跑 · 只认大棚和完整行动，不收客户端成绩，不排重复，保留当天最好',async t=>{
  const x=setup(t),api=await activityApi(t,x),{a,b,view,finish,run,db,tick}=x;
  const pre=a.profile(),before=view().race,race=finish(),other=finish(b);
  assert.equal(before.day,view(b).race.day);assert.notEqual(before.ticket,other.ticket);
  const post=v=>api(a,'tiger-cat/action',v);
  assert.equal((await api(null,'tiger-cat')).status,401);
  assert.equal((await api(a,'tiger-cat')).race.ticket,before.ticket);
  for(const data of [{score:100},{moves:[]},{moves:Array(turns).fill('dash')},{moves:['a']},{moves:race.moves.slice(1)},{action:'award'}])
    assert.equal((await post({...race,...data})).status,400);
  assert.equal((await post(other)).status,409);
  const result=await post(race);assert.equal(result.status,200);assert.equal(result.receipt.place,1);
  const best=result.receipt.scores[0];assert.equal(result.race.best,best);
  assert.equal(result.race.attempts,1);assert.notEqual(before.ticket,result.race.ticket);assert.equal(result.race.top[0].mine,true);
  assert.equal((await post(race)).replayed,true);assert.equal((await post({...race,requestId:randomUUID()})).status,409);
  assert.equal((await post({...race,moves:Array(turns).fill('pace')})).status,409);
  tick(2);run(other,b);
  const slow=run(finish(a,Array(turns).fill('pace')));assert.equal(slow.race.best,best);assert.equal(slow.race.attempts,2);
  assert.deepEqual(slow.race.top.map(r=>r.name),['斑纹虎','蓝眼猫']);assert.ok(!JSON.stringify(slow.race.top).includes(b.account));
  db.prepare('INSERT INTO social_blocks VALUES(?,?,?)').run(b.account,a.account,x.now());
  assert.equal(view(b).race.top.length,1);assert.equal(view().race.top.length,1);
  assert.deepEqual(pre,a.profile());
  const stale=finish();tick(86400000);
  assert.equal(view().race.best,0);assert.deepEqual(view().race.top,[]);
  assert.equal((await post(stale)).status,409);
  a.visit('1');assert.equal((await api(a,'tiger-cat')).status,409);assert.equal((await post(stale)).status,409);
  a.visit('gamehall');x.actors.get(a.account).server=2;assert.equal((await api(a,'tiger-cat')).status,409);
});

test('虎猫赛跑 · 实点跑完、验证赛果后再来一场，放弃不提交',async t=>{
  const {a,view,run}=setup(t),ui=counter('tiger-cat','gamehall','',{TigerTrack:Track},a.profile());
  await ui.reply(view());
  const actions={pace:'小跑',dash:'冲刺',leap:'跳跃'};
  ui.btn('开始赛跑').click();ui.btn('冲刺').click();ui.btn('冲刺').click();
  assert.equal(ui.btn('冲刺').disabled,true);ui.btn('放弃本局').click();assert.equal(ui.requests.length,1);
  ui.btn('开始赛跑').click();const moves=plan(view().race.day);
  for(const step of moves)ui.btn(actions[step]).click();
  assert.equal(ui.requests.length,2);
  const body=ui.requests.at(-1).body;assert.deepEqual(Array.from(body.moves),moves);
  await ui.reply(run(body));assert.match(ui.byId('hint').textContent,/第 1 名/);
  assert.equal(ui.adopted.length,0);
  ui.btn('再跑一次').click();assert.ok(ui.btn('小跑'));
});
