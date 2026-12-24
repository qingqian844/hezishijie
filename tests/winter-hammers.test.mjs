import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import counter from './helpers/scene-counter.cjs';

const start=Date.parse('2012-12-20T10:00:00+08:00'),close=Date.parse('2013-01-10T00:00:00+08:00');
const dayMs=86400000;
function setup(t){
  const g=sceneActivity(t),{store,db,tick,now}=g;
  const at=value=>tick(value-now());at(start);
  const a=g.player('三粒糖','1'),{account}=a;
  const read=()=>store.getWinterEggs(account,a.context);
  const send=body=>store.winterEggAction(account,body,a.context);
  const order=(action='forge',egg=1)=>{
    const {scene,server,day,forge}=read().festival;
    const extra=action==='forge'?{round:forge.used+1}:action==='smash'?{hammer:forge.hammer?.id,egg}:{};
    return {action,scene,server,day,confirmed:true,requestId:randomUUID(),...extra};
  };
  function stars(){
    for(const scene of ['1','5','7']){a.visit(scene);send(order('bless'));}
    a.visit('1');assert.ok(read().festival.stars);
  }
  function materials(){
    for(const {id,source} of read().festival.forge.inputs){
      a.visit(source.scene);
      const {station:s}=store.getStationInteractions(account);
      const spot=[...s.targets.flatMap(r=>[r,...r.choices||[]]),...s.finds||[]].find(m=>m.material.id===id);
      assert.ok(spot,id);store.savePosition(account,spot.position);
      store.stationInteractionAction(account,{targetId:spot.id,action:spot.action,version:s.rules.version,requestId:randomUUID()});
      tick(60001);
    }
    a.visit('1');
  }
  function enroll(){
    a.visit('midao');store.yinweiMissionAction(account,{action:'guard',missionId:1});
    store.kuntaAction(account,{action:'enroll',requestId:randomUUID(),expectedRevision:0});
    a.visit('1');
  }
  const seed=()=>store.getFarm(account).farm.seeds['22000002']||0;
  const energy=()=>store.getProfessions(account).professions.vitality;
  const count=()=>db.prepare("SELECT count(*) n FROM kunta_events WHERE account=? AND source_kind='winter-gold'").get(account).n;
  // Simulate exact boundary draws in the isolated test database only.
  const draws=list=>db.prepare('UPDATE winter_hammers SET draws=? WHERE actor=? AND prize IS NULL').run(JSON.stringify(list),account);
  return {...g,a,read,send,order,stars,materials,enroll,seed,energy,at,count,draws};
}

test('幸运锤 · 收齐三种材料扣职业活力，金蛋实入种仓；两端同时操作只记一次',async t=>{
  const g=setup(t),api=await activityApi(t,g),{store,a,read,db,send,order,stars,materials,energy,seed}=g;
  const post=q=>api(a,'winter-eggs/action',q);
  assert.throws(()=>send(order()),{code:'WINTER_EGG_SHORT'});
  stars();assert.throws(()=>send(order()),{code:'WINTER_EGG_SHORT'});materials();
  const old=read().festival,full=energy(),q=order();
  assert.deepEqual(old.forge.inputs.map(m=>[m.id,m.have]),[['71000017',1],['71000009',1]]);
  for(const change of [{round:0},{round:2},{item:'71000009'},{roll:0},{egg:2},{reward:1},{scene:'7'},{server:2}]){
    assert.ok([400,409].includes((await post({...q,...change})).status));
  }
  const star=old.eggs[0].visit;
  assert.throws(()=>send({...q,requestId:star.requestId}),{code:'WINTER_EGG_ORDER'});
  const [x,y]=await Promise.all([post(q),post(q)]);
  assert.equal(x.status,200);assert.equal(y.status,200);assert.notEqual(x.replayed,y.replayed);
  assert.deepEqual(x.receipt,y.receipt);assert.equal(x.receipt.id,x.festival.forge.hammer.id);
  assert.equal(JSON.stringify(x).includes('draws'),false);
  assert.equal(x.festival.stars,old.stars-1);
  assert.equal(x.festival.forge.vitality,full.value-1);assert.equal(energy().value,full.value-1);
  assert.equal(db.prepare('SELECT count(*) n FROM profession_sessions').get().n,0);
  assert.ok(x.festival.forge.inputs.every(m=>m.have===0));
  assert.throws(()=>send(order()),{code:'WINTER_EGG_ROUND'});
  assert.throws(()=>send({...order('pray'),requestId:q.requestId}),{code:'WINTER_EGG_ORDER'});
  const smash=order('smash',3),before=seed();
  for(const patch of [{hammer:randomUUID()},{egg:0},{egg:4},{egg:'1'},{draws:[0]},{confirmed:false},{round:1}])
    assert.ok([400,409].includes((await post({...smash,...patch})).status));
  const [r,s]=await Promise.all([post(smash),post(smash)]);
  assert.equal(r.status,200);assert.notEqual(r.replayed,s.replayed);assert.deepEqual(r.receipt,s.receipt);
  assert.equal(r.receipt.reward.kind,'seed');assert.equal(seed(),before+1);
  assert.equal(energy().value,full.value-1);
  assert.equal(r.festival.forge.hammer,null);assert.deepEqual(r.festival.forge.last,r.receipt);
  assert.throws(()=>send({...smash,egg:2}),{code:'WINTER_EGG_ORDER'});
  assert.throws(()=>send({...smash,requestId:randomUUID()}),{code:'WINTER_EGG_HAMMER'});
  assert.ok(send(q).replayed);assert.equal(read().festival.forge.hammer,null);
  assert.equal(store.hammerVitality,undefined);assert.equal(store.grantWinterPrize,undefined);
  const next=energy().nextAt;g.at(next);assert.equal(energy().value,full.value);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});

test('幸运锤 · 锤子跨过活动结束日仍能砸，满仓与断电都保留原锤和三枚金蛋',t=>{
  const g=setup(t),{a,db,at,read,send,order,stars,materials,energy,seed}=g;
  stars();materials();
  const q=order(),old=read(),spent=energy();
  db.exec("CREATE TRIGGER no_forge BEFORE INSERT ON winter_hammers BEGIN SELECT RAISE(ABORT,'no forge'); END");
  assert.throws(()=>send(q),/no forge/);db.exec('DROP TRIGGER no_forge');
  assert.deepEqual(energy(),spent);assert.deepEqual(read(),old);
  const made=send(q),early=order('smash',2);
  const rolls=()=>db.prepare('SELECT draws FROM winter_hammers WHERE actor=?').get(a.account).draws;
  const tickets=rolls();assert.equal(JSON.parse(tickets).length,3);
  at(close);assert.throws(()=>send(early),{code:'WINTER_EGG_DAY'});
  const late=order('smash',2);assert.equal(late.hammer,made.receipt.id);
  assert.equal(read().festival.window,null);assert.equal(read().festival.stars,0);
  assert.throws(()=>send(order()),{code:'WINTER_EGG_DAY'});
  const n=seed();
  db.exec("CREATE TRIGGER no_smash BEFORE UPDATE ON winter_hammers BEGIN SELECT RAISE(ABORT,'no smash'); END");
  assert.throws(()=>send(late),/no smash/);db.exec('DROP TRIGGER no_smash');
  assert.equal(seed(),n);assert.equal(rolls(),tickets);
  db.prepare("UPDATE farms SET data=json_set(data,'$.seeds.\"22000002\"',9999) WHERE account=?").run(a.account);
  assert.throws(()=>send(late),{code:'SEED_CAPACITY'});
  assert.equal(read().festival.forge.hammer.id,made.receipt.id);assert.equal(rolls(),tickets);
  db.prepare("UPDATE farms SET data=json_set(data,'$.seeds.\"22000002\"',?) WHERE account=?").run(n,a.account);
  const copy=createStore({filename:g.filename,now:g.now,getLiveActor:id=>g.actors.get(id)});
  try{
    const gift=copy.winterEggAction(a.account,late,a.context);
    assert.equal(gift.receipt.reward.kind,'seed');assert.equal(seed(),n+1);
    assert.deepEqual(send(late).receipt,gift.receipt);assert.ok(send(q).replayed);
    at(Date.parse('2013-12-20T00:00:00+08:00'));
    assert.equal(read().festival.forge.used,0);assert.equal(read().festival.forge.hammer,null);
    assert.deepEqual(read().festival.forge.last,gift.receipt);
  }finally{copy.close();}
});

test('幸运锤 · 三枚金蛋各有固定结果，法宝不重复，战斗卡进库存且不自动启用',t=>{
  const {a,db,at,order,stars,materials,send,enroll,count,draws,seed}=setup(t);
  enroll();const before=seed(),owned=new Set();
  const state=()=>JSON.parse(db.prepare('SELECT data FROM kunta_state WHERE account=?').get(a.account).data);
  const initial=state().revision;
  for(let i=0;i<6;i++){
    at(start+dayMs*i);stars();materials();send(order());draws([0,49,50]);
    const q=order('smash',i<4?1:i-2);
    if(!i){
      db.exec("CREATE TRIGGER stop_rare BEFORE UPDATE ON winter_hammers BEGIN SELECT RAISE(ABORT,'stop rare'); END");
      assert.throws(()=>send(q),/stop rare/);db.exec('DROP TRIGGER stop_rare');
      assert.equal(count(),0);assert.equal(state().revision,initial);
    }
    const r=send(q),{reward}=r.receipt;
    assert.equal(reward.kind,i<3?'relic':i<5?'card':'seed');
    if(i<3){
      assert.ok(!owned.has(reward.itemId));owned.add(reward.itemId);
      const item=db.prepare('SELECT item_id FROM kunta_items WHERE account=? AND instance_id=?').get(a.account,reward.instanceId);
      assert.equal(item.item_id,reward.itemId);
    }
    if(i<5)assert.equal(r.kuntaUpdated.revision,initial+i+1);
    else assert.equal(r.kuntaUpdated,undefined);
    assert.equal(send(q).kuntaUpdated,undefined);assert.equal(count(),Math.min(5,i+1));
  }
  assert.equal(seed(),before+1);assert.equal(state().cardStock['60000001'],2);
  assert.ok(!state().activeCard);assert.equal(state().revision,initial+5);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});

test('幸运锤 · 职业活力见底不消耗材料，恢复一点后可用，日界线后刷新确认',t=>{
  const {a,db,stars,materials,now,at,order,send,read,energy}=setup(t);
  stars();materials();
  db.prepare('INSERT INTO profession_vitality VALUES(?,0,?,?,1)').run(a.account,now(),now());
  const old=read().festival,q=order();
  assert.equal(old.forge.vitality,0);
  assert.throws(()=>send(q),{code:'VITALITY_LOW'});assert.deepEqual(read().festival,old);
  at(energy().nextAt);assert.equal(energy().value,1);
  const r=send(q);assert.equal(r.festival.forge.vitality,0);assert.equal(r.receipt.vitality,0);
  const strike=order('smash',3);at(energy().resetAt);
  assert.throws(()=>send(strike),{code:'WINTER_EGG_DAY'});
  assert.ok(send(order('smash',3)).receipt.reward);assert.equal(energy().value,energy().max);
});

test('元旦乐翻天 · 取消、断线查单、切页与重进。只采纳核对过的材料变化',async t=>{
  const {a,stars,materials,read,send,seed}=setup(t);
  const open=()=>counter('winter-eggs','1','#gold',{},a.profile());
  const first=open();await first.reply(read());
  assert.ok(first.btn('打造幸运锤').disabled);
  first.btn('去收集初级白水晶').click();assert.equal(first.messages[0].destination,'71000009');
  stars();materials();
  const ui=open();await ui.reply(read());
  ui.btn('寻找福蛋').click();ui.btn('去砸金蛋').click();
  ui.btn('打造幸运锤').click();ui.btn('再想想').click();assert.equal(ui.requests.length,1);
  ui.btn('打造幸运锤').click();ui.btn('确定').click();const q=ui.requests.at(-1).body;
  const forge=send(q);assert.equal(forge.receipt.round,1);
  ui.pending.shift().reject(Error('断开'));await new Promise(done=>setImmediate(done));
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,q);
  await ui.reply(send(q));assert.equal(ui.adopted.length,1);assert.ok(ui.btn('砸第二枚'));
  ui.btn('砸第一枚').click();ui.btn('再想想').click();
  ui.btn('砸第二枚').click();ui.btn('确定').click();
  const s=ui.requests.at(-1).body,x=send(s);assert.equal(s.egg,2);assert.equal(s.hammer,forge.receipt.id);
  await ui.reply({...x,receipt:{...x.receipt,egg:3}});
  assert.match(ui.byId('hint').textContent,/收据没有核对上/);
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,s);
  await ui.reply(send(s));assert.equal(seed(),1);
  assert.equal(ui.adopted.length,1);assert.match(ui.byId('hint').textContent,/已核对原收据/);
  assert.match(ui.byId('hint').textContent,/草莓种子/);ui.btn('回到金蛋').click();
  const other=open();await other.reply(read());other.btn('上次礼物').click();other.btn('去种子仓库').click();
  assert.equal(other.messages[0].destination,'farm');assert.equal(other.requests.length,1);
  assert.equal(seed(),1);
});

test('幸运锤 · 雪人战报与三枚福蛋共用一份幸运星余额，补查战报不会冲回锤子消耗',t=>{
  const {a,store,stars,materials,enroll,order,send,read,tick}=setup(t);
  enroll();stars();materials();
  const eggs=read().festival.stars;
  a.visit('midao');
  const act=q=>store.kuntaAction(a.account,q,a.context).kunta.expedition;
  const {server,day}=read().festival;
  let last,b=act({action:'startSnowman',requestId:randomUUID(),scene:'midao',day,server,confirmed:true,
    expectedRevision:store.getKunta(a.account).kunta.revision});
  while(b.status==='active'){
    assert.ok(b.turn<60);tick(550);
    last={action:'expeditionTurn',requestId:randomUUID(),expeditionId:b.id,move:'attack',turn:b.turn};
    b=act(last);
  }
  assert.equal(b.status,'won');
  const earned=eggs+b.receipt.winter.amount;
  assert.equal(read().festival.stars,earned);
  const {festival:f}=send(order());
  assert.equal(f.stars,earned-1);assert.equal(f.forge.earned,earned);assert.equal(f.forge.used,1);
  act(last);a.visit('1');
  assert.equal(read().festival.stars,earned-1);assert.equal(read().festival.forge.hammer.id,f.forge.hammer.id);
});
