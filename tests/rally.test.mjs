import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {serverFixture} from './video-room-fixture.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import counter from './helpers/scene-counter.cjs';

function fixture(t){
  const audience=new Map();
  const x=sceneActivity(t,{stationAudience:id=>audience.get(id)||[]}),{store,player}=x;
  const member=(name,side)=>{
    const p=player(name,'1');
    const view=()=>store.getRally(p.account,p.context);
    const state=()=>view().rally;
    const post=body=>store.rallyAction(p.account,body,p.context);
    const cmd=action=>({action,ticket:state().ticket,requestId:randomUUID()});
    const play=action=>post(cmd(action));
    const tent=side+'Tent',field=side==='dragon'?'snowMount':'treeHouse';
    return {...p,view,state,post,cmd,play,tent,field,side};
  };
  const a=member('阿木','dragon'),b=member('小云','tiger'),c=member('阿金','dragon');
  audience.set(1,[a.account,b.account,c.account]);
  return {...x,a,b,c,audience};
}
const code=id=>e=>e.code==='RALLY_'+id;

test('龙争虎斗 · 选队、回营领帽、搬运、冷却、交仓和双队进度按账号保存',t=>{
  const {a,b,tick}=fixture(t);
  for(const [n,p,hat] of [[1,a,'10074'],[2,b,'10077']]){
    const money=p.profile().coins;
    assert.equal(p.state().side,0);
    p.visit('square');assert.throws(()=>p.play(p.side),code('STATION'));
    assert.throws(()=>p.play('gather'),code('JOIN'));
    p.visit('1');const join=p.cmd(p.side);
    assert.equal(p.post(join).rally.side,n);assert.equal(p.post(join).replayed,true);
    assert.throws(()=>p.play(n===1?'tiger':'dragon'),code('TEAM'));
    assert.throws(()=>p.play('claim'),code('TENT'));
    p.visit(n===1?b.tent:a.tent);assert.throws(()=>p.play('claim'),code('TENT'));
    p.visit(p.tent);const claim=p.cmd('claim');
    assert.equal(p.post(claim).receipt.changed,true);assert.equal(p.post(claim).replayed,true);
    const cap=p.profile().inventory.caps.find(r=>r[0]===hat);
    assert.ok(cap);assert.equal(cap[4],'rally-v1');assert.equal(fleaItemDescriptor('caps',cap),null);
    assert.equal(p.profile().outfit.hat,hat);assert.throws(()=>p.play('claim'),code('HAT'));
    assert.throws(()=>p.play('deliver'),code('EMPTY'));
    p.visit(n===1?b.field:a.field);assert.throws(()=>p.play('gather'),code('FIELD'));
    p.visit(p.field);const route=p.cmd('gather');
    assert.equal(p.post(route).rally.carry,true);assert.equal(p.post(route).replayed,true);
    assert.throws(()=>p.play('gather'),code('CARRY'));
    p.visit(n===1?b.tent:a.tent);assert.throws(()=>p.play('deliver'),code('TENT'));
    p.visit(p.tent);const delivery=p.cmd('deliver'),res=p.post(delivery);
    assert.equal(res.rally.delivered,1);assert.equal(res.rally.carry,false);
    assert.equal(res.receipt.changed,false);assert.equal(p.post(delivery).replayed,true);
    assert.equal(p.state().totals[n-1],1);
    p.visit(p.field,2);assert.equal(p.state().delivered,1);
    tick(44999);assert.throws(()=>p.play('gather'),code('WAIT'));
    tick(1);assert.equal(p.play('gather').rally.carry,true);
    assert.equal(p.profile().coins,money);
  }
  assert.deepEqual(a.state().totals,[1,1]);
});

test('龙虎队 · 只看本站台同队在线昵称，双向拉黑、掉线和换站即时过滤',t=>{
  const {a,b,c,db,audience}=fixture(t);
  a.play('dragon');c.play('dragon');b.play('tiger');
  assert.deepEqual(a.state().members,[{mine:true,name:'阿木',delivered:0},{mine:false,name:'阿金',delivered:0}]);
  assert.deepEqual(b.state().members,[{mine:true,name:'小云',delivered:0}]);
  db.prepare('INSERT INTO social_blocks(actor,target,created_at) VALUES(?,?,1)').run(a.account,c.account);
  assert.deepEqual(a.state().members.map(r=>r.name),['阿木']);assert.deepEqual(c.state().members.map(r=>r.name),['阿金']);
  db.exec('DELETE FROM social_blocks');
  audience.set(1,[a.account,b.account]);assert.equal(a.state().members.length,1);
  c.visit('square',2);audience.set(2,[c.account]);assert.equal(c.state().members.length,1);
});

test('龙虎队 · HTTP 限来源、同账号同场、封闭操作、回执与过期票，只有穿戴才广播',async t=>{
  const x=fixture(t),{a,b,actors}=x,events=[];
  const api=await activityApi(t,x,{onProfile:p=>events.push(p.account)});
  const send=body=>api(a,'rally/action',body);
  assert.equal((await api(null,'rally')).status,401);
  assert.equal((await api(a,'rally?side=1')).status,400);
  const join=a.cmd('dragon');
  for(const patch of [{action:'set'},{hat:10075},{side:1},{team:1},{price:-1},{requestId:'x'},{ticket:'-'}])
    assert.equal((await send({...join,...patch})).status,400);
  assert.equal((await api(b,'rally/action',join)).status,409);
  assert.equal((await send(join)).rally.side,1);
  assert.equal((await send(join)).replayed,true);
  assert.equal((await send({...join,action:'tiger'})).status,409);
  a.visit('dragonTent');const claim=a.cmd('claim');
  a.visit('square');assert.equal((await send(claim)).status,409);
  a.visit('dragonTent');assert.equal((await send(claim)).profile.outfit.hat,'10074');
  assert.equal((await send(claim)).replayed,true);
  assert.deepEqual(events,[a.account]);
  actors.delete(a.account);assert.equal((await api(a,'rally')).status,409);
  assert.equal((await send(claim)).status,409);
});

test('龙虎队 · 只能经广场进营，重入本营可恢复，不能从帐篷直接换阵地',async t=>{
  const {create}=await serverFixture(t);
  const p=create('松果'),s=await p.connect();await s.join('1');
  const reject=await s.join('dragonTent','error');assert.equal(reject.code,'camp');
  assert.equal(reject.resume,'square');assert.equal(p.profile.scene,'1');
  await s.join('square');await s.join('dragonTent');
  assert.equal(p.profile.scene,'dragonTent');
  assert.equal((await s.join('tigerTent','error')).code,'camp');
  assert.equal(p.profile.scene,'dragonTent');
  const q=create('落叶'),u=await q.connect();
  await u.join('square');await u.join('tigerTent');await u.join('tigerTent');await u.join('square');
  assert.equal(q.profile.scene,'square');
});

test('龙虎队 · 选队确认可取消，真实返回值驱动下一段路线，假回执与失效点击无效',async t=>{
  const {a}=fixture(t);
  const ui=counter('rally','1','#rallyJoin',{},a.profile());
  const hit=label=>{const b=ui.btn(label);assert.ok(b,label+' '+ui.byId('hint').textContent);b.click();};
  await ui.reply(a.view());hit('加入龙队');hit('再想想');assert.equal(ui.requests.length,1);
  hit('加入龙队');hit('确定');const body=ui.requests.at(-1).body;assert.equal(body.action,'dragon');
  await ui.reply(a.post(body));assert.equal(ui.adopted.length,0);
  hit('前往冰淇淋雪山');assert.equal(ui.messages.at(-1).destination,'snowMount');
  a.visit('snowMount');const next=counter('rally','snowMount','#rallyIce',{},a.profile());
  await next.reply(a.view());const pick=next.btn('采集冰块');pick.click();pick.click();
  const response=a.post(next.requests.at(-1).body);response.rally.carry=false;
  await next.reply(response);assert.ok(next.btn('核对收据'));assert.equal(next.adopted.length,0);
  a.visit('dragonTent');const camp=counter('rally','dragonTent','#rallyDragon',{},a.profile());
  await camp.reply(a.view());camp.btn('存入冰块').click();await camp.reply(a.post(camp.requests.at(-1).body));
  assert.equal(a.state().delivered,1);
  camp.btn('领取幼龙帽').click();camp.btn('确定').click();await camp.reply(a.post(camp.requests.at(-1).body));
  assert.equal(camp.adopted.length,1);assert.equal(camp.owner.outfit.hat,'10074');
  camp.btn('在线队员表').click();assert.ok(camp.btn('返回宝典'));
  camp.owner.scene='1';camp.events['box:scenechanged']();
  assert.equal(camp.messages.at(-1).type,'box-world-close-game');
});
