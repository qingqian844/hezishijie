import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import * as board from '../public/legacy/canvas/energy/rings.mjs';
import counter from './helpers/scene-counter.cjs';

function solve(ticket){
  const steps=[];
  for(let i=0;i<30;i++){
    const view=board.circle(ticket,steps);
    if(view.done){assert.equal(view.won,true);return steps;}
    steps.push(view.alert?0:view.next);
  }
  assert.fail('圈油必须在 30 拍内可完成');
}
function fixture(t){
  const x=sceneActivity(t),{store,player,db}=x;
  function member(name){
    const p=player(name,'1');
    const join=action=>store.rallyAction(p.account,{action,ticket:store.getRally(p.account,p.context).rally.ticket,requestId:randomUUID()},p.context);
    const view=()=>store.getEnergy(p.account,p.context),read=()=>view().energy;
    const cmd=action=>({action,ticket:read().ticket,requestId:randomUUID()});
    const win=()=>{const body=cmd('finish');return {...body,steps:solve(body.ticket)};};
    const play=body=>store.energyAction(p.account,body,p.context);
    const seed=fn=>{
      const v=p.profile();fn(v);
      db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(v),p.account);
    };
    const sale=()=>store.oasisAction(p.account,{action:'sell',requestId:randomUUID(),items:[{id:'16025',count:1}]},p.context);
    return {...p,view,read,join,cmd,win,play,sale,seed};
  }
  return {...x,a:member('阿木'),b:member('小草莓')};
}

test('圈油 · 两轮顺逆方向、守卫明暗、非法步数、越界和多余输入',()=>{
  const starts=new Set(),dirs=new Set();
  for(let i=0;i<128;i++){
    const token=i.toString(16).padStart(2,'0').repeat(16),s=board.circle(token,[]),steps=solve(token);
    starts.add(s.next);dirs.add(s.direction);
    assert.ok(steps.filter(x=>x===0).length>=4);
    assert.equal(steps.filter(x=>x>0).length,16);
    assert.equal(board.circle(token,[0]).won,false);
    const first=steps.indexOf(0);
    assert.equal(board.circle(token,[...steps.slice(0,first),2]).won,false);
    for(const bad of [[9],['1'],[-1],[0,1],null,[...steps,0]])assert.equal(board.circle(token,bad),null);
    assert.equal(board.circle('not-a-board',steps),null);
  }
  assert.equal(starts.size,8);assert.equal(dirs.size,2);
});

test('龙虎能量中心 · 只有敌方可圈油，每天三桶，跨站不重刷，练习不发奖',t=>{
  const {a,b,tick}=fixture(t);
  for(const p of [a,b]){
    const ours=p===a?'dragon':'tiger',other=p===a?'tiger':'dragon';
    p.visit(other+'Tent');assert.throws(()=>p.play(p.win()),e=>e.code==='ENERGY_JOIN');
    p.visit('1');p.join(ours);p.visit(ours+'Tent');
    assert.throws(()=>p.play(p.win()),e=>e.code==='ENERGY_ENEMY');
    assert.throws(()=>p.play(p.cmd('cheer')),e=>e.code==='ENERGY_EMPTY');
    p.visit(other+'Tent');
    const win=p.win();assert.throws(()=>p.play({...win,steps:[0]}),e=>e.code==='ENERGY_GAME');
    assert.throws(()=>p.play({...win,steps:win.steps.slice(0,-1)}),e=>e.code==='ENERGY_GAME');
    const start=p.profile().coins;
    assert.equal(p.play(win).energy.oil,1);assert.equal(p.play(win).replayed,true);
    const shorter=win.steps.slice(0,-1);
    assert.throws(()=>p.play({...win,steps:shorter}),e=>e.code==='ENERGY_CONFLICT');
    assert.throws(()=>p.play({...win,requestId:randomUUID()}),e=>e.code==='ENERGY_STALE');
    assert.throws(()=>p.play(p.cmd('cheer')),e=>e.code==='ENERGY_HOME');
    p.visit(other+'Tent',2);assert.equal(p.read().wins,1);
    for(const oil of [2,3])assert.equal(p.play(p.win()).energy.oil,oil);
    const practice=p.play(p.win());
    assert.equal(practice.receipt.changed,false);assert.equal(practice.energy.oil,3);
    assert.equal(practice.energy.wins,3);assert.equal(p.profile().coins,start);
  }
  const before=b.win();tick(86400000);
  assert.throws(()=>b.play(before),e=>e.code==='ENERGY_STALE');
  assert.equal(b.read().wins,0);assert.equal(b.play(b.win()).energy.oil,4);
});

test('龙虎能量中心 · 火焰山回收与给本队加油二选一；加油计数、星星、广场换帽不重发',t=>{
  const {a,b}=fixture(t);
  a.join('dragon');b.join('tiger');
  const start=a.profile().coins;
  a.visit('tigerTent');for(let i=0;i<3;i++)a.play(a.win());
  a.visit('volcano');assert.equal(a.sale().sale.coins,10);assert.equal(a.read().oil,2);
  assert.equal(a.profile().coins,start+10);
  a.visit('dragonTent');const cheer=a.cmd('cheer');
  assert.equal(a.play(cheer).energy.stars,1);assert.equal(a.play(cheer).replayed,true);
  assert.deepEqual(b.read().totals,[1,0]);assert.equal(a.read().oil,1);
  a.visit('square');assert.throws(()=>a.play(a.cmd('shine')),e=>e.code==='ENERGY_COST');
  a.visit('dragonTent');a.play(a.cmd('cheer'));
  assert.equal(a.read().stars,2);assert.equal(a.read().given,2);assert.equal(a.read().oil,0);
  assert.throws(()=>a.play(a.cmd('shine')),e=>e.code==='ENERGY_SQUARE');
  a.visit('volcano');assert.throws(()=>a.sale(),e=>e.code==='OASIS_STOCK');
  a.visit('square');const shine=a.cmd('shine');
  const done=a.play(shine);assert.equal(done.energy.stars,0);assert.equal(done.profile.outfit.hat,'10092');
  assert.equal(done.profile.coins,start+10);assert.equal(a.play(shine).replayed,true);
  assert.throws(()=>a.play(a.cmd('shine')),e=>e.code==='ENERGY_OWNED');
  const cap=done.profile.inventory.caps.find(r=>r[0]==='10092');
  assert.equal(fleaItemDescriptor('caps',cap),null);
  assert.deepEqual(b.read().totals,[2,0]);assert.equal(b.read().stars,0);
  b.seed(p=>p.inventory.items.push(['星星','12102',3,5],['其他','12102',3,0]));
  b.visit('square');const pine=b.play(b.cmd('pine'));
  assert.equal(pine.energy.stars,2);assert.equal(pine.profile.outfit.hat,'10093');
  assert.ok(pine.profile.inventory.items.some(r=>r[1]==='12102'&&r[3]===2));
});

test('龙虎能量中心 · 旧道具格式、错误道具行、满背包回滚、换出空位后可再次圈油',t=>{
  const {a}=fixture(t);a.join('dragon');
  a.seed(p=>p.inventory.items=[['损坏','16025',3,20],['油桶','16025',8],['油桶',16025],...Array.from({length:497},()=>['油桶','16025',3])]);
  a.visit('tigerTent');const full=a.win();
  assert.throws(()=>a.play(full),e=>e.code==='ENERGY_FULL');
  assert.equal(a.read().wins,0);assert.equal(a.read().oil,498);
  a.visit('dragonTent');assert.equal(a.play(a.cmd('cheer')).energy.oil,497);
  assert.equal(a.read().stars,1);
  a.visit('volcano');a.sale();a.visit('tigerTent');
  assert.equal(a.play(a.win()).energy.oil,497);
});

test('能量中心 · 真实接口核对在线会话、票据、操作范围和广播',async t=>{
  const x=fixture(t),{a,b,actors}=x,events=[];
  a.join('dragon');a.visit('tigerTent');
  const api=await activityApi(t,x,{onProfile:p=>events.push(p.account)});
  const send=body=>api(a,'energy/action',body);
  assert.equal((await api(null,'energy')).status,401);
  assert.equal((await api(a,'energy')).energy.ticket,a.read().ticket);
  const body=a.win();
  for(const patch of [{server:1},{account:b.account},{side:2},{action:'grant'},{stars:20},{steps:'1'},{steps:[9]},{points:9999},{ticket:null}])
    assert.equal((await send({...body,...patch})).status,400);
  assert.equal((await api(b,'energy/action',body)).status,409);
  assert.equal((await send(body)).profile.inventory.items.at(-1)[1],'16025');
  assert.equal((await send(body)).replayed,true);
  assert.deepEqual(events,[a.account]);actors.delete(a.account);
  assert.equal((await send(body)).status,409);
});

test('能量中心 · 面板走完圈油、加油确认和兑换；假收据、失败局和重复点击均不发奖',async t=>{
  const {a}=fixture(t);a.join('tiger');a.visit('dragonTent');
  async function open(hash){
    const ui=counter('energy',a.profile().scene,hash,{EnergyBoard:board},a.profile());
    await ui.reply(a.view());
    const hit=n=>{const btn=ui.btn(n);assert.ok(btn,n+' '+ui.byId('hint').textContent);btn.click();};
    return {ui,hit};
  }
  const {ui,hit}=await open('#dragonCenter');
  hit('开始圈油');hit('躲一下');assert.equal(ui.requests.length,1);hit('再试一次');
  const steps=solve(a.read().ticket);
  steps.forEach(k=>hit(k?'灯 '+k:'躲一下'));
  const body=ui.requests.at(-1).body;assert.deepEqual([...body.steps],steps);
  await ui.reply(a.play(body));assert.ok(ui.btn('去找七大大'));assert.equal(ui.adopted.length,1);
  a.visit('tigerTent');const camp=await open('#tigerCenter');
  camp.hit('加油 1 桶');camp.hit('再想想');assert.equal(camp.ui.requests.length,1);
  camp.hit('加油 1 桶');camp.hit('确定');await camp.ui.reply(a.play(camp.ui.requests.at(-1).body));
  assert.equal(a.read().stars,1);
  a.seed(p=>p.inventory.items.push(['星星','12102',3]));a.visit('square');
  const gift=await open('#giftStars');gift.hit('兑换亮晶晶');gift.hit('确定');
  const res=a.play(gift.ui.requests.at(-1).body);res.energy.stars=2;await gift.ui.reply(res);
  assert.equal(gift.ui.adopted.length,0);assert.ok(gift.ui.btn('核对收据'));
});

test('龙虎能量中心 · 损坏的物品不当油桶或星星使用，背包可直达广场',async t=>{
  assert.deepEqual(board.stock([['油',['16025']],['星',['12102']],['星',12102,5],['星',12102,3,-1]]),{oil:0,stars:0});
  const {a}=fixture(t);a.join('dragon');
  a.seed(p=>p.inventory.items.push(['星星','12102',3]));
  const ui=counter('energy','1','#12102',{EnergyBoard:board},a.profile());
  await ui.reply(a.view());assert.equal(ui.byId('title').textContent,'龙虎对抗赛 · 能量中心');
  ui.btn('前往盒子广场').click();assert.equal(ui.messages.at(-1).destination,'square');
});
