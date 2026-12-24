import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import counter from './helpers/scene-counter.cjs';

const start=Date.parse('2012-12-20T00:00:00+08:00'),dayMs=86400000,close=start+21*dayMs;
function setup(t,time=start){
  let paused=false;
  const g=sceneActivity(t,{isDeploymentDraining:()=>paused}),at=value=>g.tick(value-g.now());
  at(time);
  const a=g.player('冬日团子','1'),b=g.player('热橘茶','1');
  const get=(p=a)=>g.store.getWinterEggs(p.account,p.context);
  const send=(q,p=a)=>g.store.winterEggAction(p.account,q,p.context);
  const order=(action='pray',p=a)=>{
    const {scene,server,day}=get(p).festival;
    return {action,scene,server,day,confirmed:true,requestId:randomUUID()};
  };
  return {...g,a,b,get,send,at,order,pause:value=>{paused=value;}};
}

test('元旦乐翻天 · 三枚福蛋，祈祷或祝福每日二选一，同季累计，跨年和跨站不会多领',t=>{
  const {a,b,get,order,send,at,db}=setup(t,start-1);
  assert.equal(get().festival.window,null);
  assert.throws(()=>send(order()),{code:'WINTER_EGG_DAY'});
  let collected=0,first;
  for(let day=0;day<21;day++){
    at(start+day*dayMs);
    const f=get().festival;
    assert.equal(f.stars,collected);assert.equal(f.window.season,2012);
    assert.deepEqual(f.eggs.map(e=>e.name),['中央车站','妞妞小庄','干巴巴湿地']);
    assert.ok(f.eggs.every(e=>e.visit===null));
    let today=0;
    for(const [i,scene] of ['7','5','1'].entries()){
      a.visit(scene,1);const q=order(i%2?'bless':'pray'),r=send(q),saved=r.receipt;
      if(!first)first=q;
      assert.equal(saved.guaranteed,i===2&&!today);
      assert.equal(saved.item,'60032');assert.ok([0,1].includes(saved.amount));
      assert.equal(saved.action,q.action);assert.equal(saved.scene,scene);
      assert.equal(r.festival.eggs.find(e=>e.scene===scene).visit.id,saved.id);
      today+=saved.amount;collected+=saved.amount;
      assert.equal(get().festival.stars,collected);
      assert.deepEqual(send(q).receipt,saved);
      a.visit(scene,20);assert.throws(()=>send(order('bless')),{code:'WINTER_EGG_TAKEN'});
      assert.equal(get(b).festival.stars,0);
    }
    assert.ok(today>=1&&today<=3);
  }
  at(close);a.visit('7');assert.equal(get().festival.stars,0);
  assert.equal(send(first).replayed,true);assert.throws(()=>send(order()),{code:'WINTER_EGG_DAY'});
  at(Date.parse('2013-12-20T00:00:00+08:00'));assert.equal(get().festival.stars,0);
  assert.equal(get().festival.window.season,2013);assert.equal(send(first).festival.stars,0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM winter_eggs').get().n,63);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('元旦乐翻天 · 本人同场才能许愿，并发重试、切日和重启保留原结果，不能指定掉落',async t=>{
  const g=setup(t),api=await activityApi(t,g),{a,b,actors,order,db,get,send,at,pause}=g;
  const q=order('bless'),post=body=>api(a,'winter-eggs/action',body),before=a.profile();
  assert.equal((await api(null,'winter-eggs')).status,401);
  assert.equal((await api(a,'winter-eggs')).festival.account,a.account);
  for(const change of [{confirmed:false},{scene:'5'},{day:q.day+1},{server:20},{amount:1},{stars:3},{account:b.account},
    {action:'give'},{scene:'4'},{item:'60032'},{requestId:'no'}])assert.ok([400,409].includes((await post({...q,...change})).status));
  for(const patch of [{owner:b.account},{teamId:1},{server:2},{scene:'7'},{sessionId:'other'}]){
    Object.assign(actors.get(a.account),patch);
    assert.throws(()=>send(q),{code:'WINTER_EGG_ROOM'});a.visit('1');
  }
  a.visit('home');assert.throws(()=>get(),{code:'WINTER_EGG_ROOM'});a.visit('1');
  pause(true);assert.equal((await post(q)).status,503);pause(false);
  db.exec("CREATE TRIGGER skip_egg BEFORE INSERT ON winter_eggs BEGIN SELECT RAISE(ABORT,'no_egg'); END");
  assert.throws(()=>send(q),/no_egg/);db.exec('DROP TRIGGER skip_egg');
  const [x,y]=await Promise.all([post(q),post(q)]);
  assert.deepEqual([x.status,y.status],[200,200]);assert.notEqual(x.replayed,y.replayed);assert.deepEqual(x.receipt,y.receipt);
  assert.equal(x.receipt.amount,get().festival.stars);
  assert.equal(a.profile().coins,before.coins);assert.deepEqual(a.profile().inventory,before.inventory);
  assert.throws(()=>send({...q,action:'pray'}),{code:'WINTER_EGG_ORDER'});
  assert.throws(()=>send(order()),{code:'WINTER_EGG_TAKEN'});
  pause(true);assert.equal(send(q).replayed,true);pause(false);
  at(start+dayMs);assert.equal(send(q).festival.eggs[0].visit,null);
  assert.throws(()=>send({...q,requestId:randomUUID()}),{code:'WINTER_EGG_DAY'});
  send(order());
  const copy=createStore({filename:g.filename,now:g.now,getLiveActor:id=>g.actors.get(id)});
  try{
    const r=copy.winterEggAction(a.account,q,a.context);
    assert.ok(r.replayed);assert.deepEqual(r.receipt,x.receipt);
    assert.deepEqual(r.festival,get().festival);
  }finally{copy.close();}
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});

test('元旦乐翻天 · 取消不抽取，断线核对原单，旧日收据不占新一天，不采纳错场数据',async t=>{
  const {a,get,send,at}=setup(t),ui=counter('winter-eggs','1','',{},a.profile());
  await ui.reply(get());ui.btn('祈祷').click();ui.btn('再想想').click();assert.equal(ui.requests.length,1);
  ui.btn('祝福').click();ui.btn('确定').click();
  const q=ui.requests.at(-1).body,first=send(q);
  assert.equal(q.action,'bless');assert.equal(q.scene,'1');
  ui.pending.shift().reject(Error('连接断开'));await new Promise(done=>setImmediate(done));
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,q);
  at(start+dayMs);await ui.reply(send(q));
  assert.match(ui.byId('hint').textContent,/已核对原收据。祝福完成/);
  assert.ok(ui.btn('祝福'));assert.equal(ui.adopted.length,0);
  ui.btn('祈祷').click();ui.btn('确定').click();
  const r=send(ui.requests.at(-1).body);
  await ui.reply({...r,receipt:{...r.receipt,amount:1-r.receipt.amount}});
  assert.match(ui.byId('hint').textContent,/收据没有核对上/);
  ui.btn('刷新').click();await ui.reply({...first,festival:{...first.festival,scene:'7'}});
  assert.match(ui.byId('hint').textContent,/收据没有核对上/);
  ui.btn('刷新').click();await ui.reply(get());
  assert.equal(ui.btn('祈祷'),undefined);assert.equal(ui.btn('祝福'),undefined);
  ui.btn('前往妞妞小庄').click();const [m]=ui.messages;
  assert.equal(m.rule,'winterEggs');assert.equal(m.destination,'5');assert.equal(m.target.account,a.account);
  assert.equal(m.target.scene,'1');assert.equal(ui.adopted.length,0);
  at(close);const ended=counter('winter-eggs','1','',{},a.profile());
  await ended.reply(get());assert.match(ended.byId('hint').textContent,/每年/);assert.equal(ended.btn('祝福'),undefined);
});
