import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {LIFE_RULES} from '../server/life-catalog.mjs';
import {createStore} from '../server/store.mjs';

const ids=['white','red','purple','three','five','seven'];
const no=(fn,code)=>assert.throws(fn,{code:'BOTTLE_'+code});
function classroom(t,options){
  const x=sceneActivity(t,options),{store,tick,db}=x;
  const p=x.player('小风车','4'),friend=x.player('蓝铃兰','4'),{account,context}=p;
  const city=(station=1)=>p.visit('4',station);
  const read=(who=p)=>store.getMagicBottle(who.account,who.context).bottle;
  const form=(colour='white')=>({action:'mix',colour,ticket:read().ticket,requestId:randomUUID(),confirmed:true});
  const mix=(body,who=p)=>store.magicBottleAction(who.account,body,who.context);
  const farmData=()=>{
    const row=db.prepare('SELECT data FROM farms WHERE account=?').get(account);
    return row?JSON.parse(row.data):null;
  };
  const k=()=>store.getKunta(account).kunta;
  const send=body=>store.kuntaAction(account,body,context);
  function enroll(){
    p.visit('midao');
    store.yinweiMissionAction(account,{action:'guard',missionId:1});
    send({action:'enroll',requestId:randomUUID(),expectedRevision:0});
    city();
  }
  const start=(areaId=2401)=>({action:'startExpedition',areaId,depth:0,gate:0,
    requestId:randomUUID(),expectedRevision:k().revision});
  const hit=b=>({action:'expeditionTurn',expeditionId:b.id,turn:b.turn,move:'attack',requestId:randomUUID()});
  function win(areaId=2401,server=1){
    p.visit(areaId===2402?'illusionSwamp':'gravelDesert',server);
    let b=send(start(areaId)).kunta.expedition,body;
    while(b.status==='active'){
      tick(401);body=hit(b);b=send(body).kunta.expedition;
    }
    assert.equal(b.status,'won');
    return {r:b.receipt,body};
  }
  return {...x,p,friend,account,context,city,read,form,mix,farmData,k,send,enroll,start,hit,win};
}

// 先种棉花换召蝶所需的魔法水晶。只固定额外花粉的抽签，走正常的放飞、减速和收取。
function garden(x,competition=false){
  const {p,friend,account,context,store,db,actors,tick,now}=x;
  const home=(who=p)=>{
    const scene='farm',owner=who.account,server=20;
    store.savePosition(owner,{scene,server,visitOwner:owner});
    actors.set(owner,{scene,server,owner,account:owner,sessionId:who.context.sessionId});
  };
  const act=(action,fields,who=p)=>store.farmAction(who.account,{action,...fields},who.context);
  store.respondFriend(friend.account,store.requestFriend(account,friend.account).request.id,'accept');
  home();home(friend);
  const cropId='22000001';
  act('buy',{cropId,quantity:2});
  for(const plot of [0,1])act('sow',{plot,cropId});
  tick(180010);
  for(const plot of [0,1])act('harvest',{plot});
  act('sell',{cropId,quantity:15});
  if(competition){
    p.visit('1');
    const {wings,ticket}=store.getSports(account,context).sports;
    store.sportsAction(account,{action:'join',answers:[0,0,3],requestId:randomUUID(),ticket},context);
    tick(wings.now.week+5*86400000-now());home();
  }
  const take=butterflyId=>act('collectPollen',{butterflyId});
  const release=(kind='blue',bonus=null,slow=false)=>{
    const {id}=act('summonButterfly',{kind,requestId:randomUUID()}).butterfly;
    act('butterfly',{owner:friend.account,butterflyId:id});
    db.prepare('UPDATE farm_pollen_trips SET bonus=? WHERE id=?').run(bonus,id);
    if(slow)act('slowButterfly',{butterflyId:id},friend);
    tick(LIFE_RULES.butterflyDurationMs);
    return id;
  };
  return {home,take,release};
}
function prepared(t,options){
  const x=classroom(t,options);x.enroll();
  const {take,release}=garden(x);take(release());x.win();x.city();
  return x;
}

test('趣味实验课 · 城东能先看空图鉴，未入会和没有材料都不能实验，只读不初始化农场',t=>{
  const {p,form,mix,enroll,read,win,city,farmData}=classroom(t);
  const empty=read();
  assert.equal(empty.enrolled,false);assert.equal(empty.stones,0);
  assert.equal(empty.scene,'4');assert.equal(empty.server,1);assert.equal(empty.account,p.account);
  assert.equal(empty.last,null);assert.equal(empty.total,0);assert.match(empty.ticket,/^[a-f0-9]{32}$/);
  assert.deepEqual(empty.rows.map(r=>r.id),ids);
  assert.deepEqual(empty.rows.map(r=>r.name),['白色花粉','红色花粉','紫色花粉','三色花粉','五色花粉','七色花粉']);
  assert.ok(empty.rows.every(r=>!r.held&&!r.times));
  const first=form();no(()=>mix(first),'STONES');
  enroll();assert.equal(read().enrolled,true);no(()=>mix(first),'STALE');
  const second=form();no(()=>mix(second),'STONES');
  win();city();no(()=>mix(second),'STALE');
  no(()=>mix(form()),'POLLEN');assert.equal(read().stones,1);
  assert.equal(farmData(),null);
});

test('趣味实验课 · 两地浮石小怪胜利各记一颗，重复回合、普通敌人和旧战报都不增加恶魔石',t=>{
  const {account,store,enroll,win,send,read,k,city,db}=classroom(t);
  enroll();
  assert.equal(win(1176).r.demonStone,undefined);
  for(const [i,id] of [2401,2402,2401].entries()){
    const {r,body}=win(id,i+1);
    assert.deepEqual(r.demonStone,{quantity:1});assert.equal(r.first,i<2);
    assert.deepEqual(r.stones,{before:i*5,quantity:5,after:(i+1)*5});
    assert.equal(send(body).replayed,true);
  }
  city(33);
  assert.equal(read().stones,3);assert.equal(k().craterStones,15);
  assert.ok(!JSON.stringify(store.getPublicKunta(account)).includes('demonStone'));
  // 从两地中去掉一种新标志，模拟升级前已结算过的砂砾石胜利。
  db.prepare(`UPDATE kunta_events SET payload=json_remove(payload,'$.demonStone')
    WHERE account=? AND source_kind='expedition' AND json_extract(payload,'$.areaId')=2402`).run(account);
  assert.equal(read().stones,2);assert.equal(k().craterStones,15);
});

test('趣味实验课 · 撤离、掉线、过期和战报写入中断都不能发石，同一最后一击可重新结算',t=>{
  const {account,actors,db,p,tick,enroll,start,send,hit,k,city,read}=classroom(t);
  enroll();p.visit('gravelDesert');
  assert.throws(()=>send({...start(),demonStone:{quantity:1}}));
  const first=send(start()).kunta.expedition;
  const live=actors.get(account);actors.delete(account);
  assert.throws(()=>send(hit(first)),{code:'EXPEDITION_PRESENCE'});actors.set(account,live);
  send({action:'leaveExpedition',expeditionId:first.id,requestId:randomUUID()});
  send(start());tick(1200000);assert.equal(k().expedition.status,'expired');
  send(start());city();assert.equal(k().expedition.status,'scope-left');assert.equal(read().stones,0);
  p.visit('gravelDesert');
  let b=send(start()).kunta.expedition;
  while(b.enemyHp>b.combat.attackDamage){tick(401);b=send(hit(b)).kunta.expedition;}
  tick(401);const last=hit(b);
  db.exec(`CREATE TRIGGER fail_win AFTER INSERT ON kunta_events WHEN NEW.source_kind='expedition'
    BEGIN SELECT RAISE(ABORT,'模拟战报中断'); END;`);
  assert.throws(()=>send(last),/模拟战报中断/);assert.equal(k().craterStones,0);
  assert.equal(k().expedition.turn,b.turn);
  db.exec('DROP TRIGGER fail_win');
  assert.deepEqual(send(last).kunta.expedition.receipt.demonStone,{quantity:1});
  assert.equal(send(last).replayed,true);city();assert.equal(read().stones,1);
});

test('趣味实验课 · 六种花粉分别入瓶，按人保留图鉴，交砂砾石与实验互不扣取，没有擅发奖品',t=>{
  const x=classroom(t),{account,context,p,friend,store,read,win,k,enroll,form,mix,city,farmData,now}=x;
  enroll();
  const {take,release}=garden(x);
  for(const [kind,bonus] of [['blue','three'],['pearl','five'],['ring','seven']])take(release(kind,bonus));
  for(let i=0;i<6;i++)win(i%2?2402:2401);
  city(8);friend.visit('4',21);
  assert.equal(read().stones,6);assert.equal(k().craterStones,30);
  const {rescue}=store.getCraterRescue(account,context);
  store.craterRescueAction(account,{action:'donate',ticket:rescue.ticket,requestId:randomUUID()},context);
  assert.equal(k().craterStones,5);assert.equal(read().stones,6);
  const reader=p.profile(),before=k(),saved=farmData();
  assert.deepEqual(read().rows.map(r=>r.held),[2,2,2,1,1,1]);
  for(const [i,colour] of ids.entries()){
    const request=form(colour),result=mix(request),held=i<3?2:1;
    assert.equal(result.replayed,false);
    assert.deepEqual(result.receipt,{action:'mix',requestId:request.requestId,colour,ticket:request.ticket,
      number:i+1,at:now(),scene:'4',server:8,
      before:{stones:6-i,held,times:0},after:{stones:5-i,held:held-1,times:1}});
    assert.deepEqual(result.bottle.last,{number:i+1,colour,at:now()});
    assert.notEqual(result.bottle.ticket,request.ticket);
    assert.equal(result.bottle.total,i+1);assert.equal(result.bottle.rows[i].times,1);
    saved.pollen[colour]--;assert.deepEqual(farmData(),saved);
  }
  assert.equal(read().stones,0);assert.ok(read().rows.every(r=>r.times===1));
  no(()=>mix(form()),'STONES');assert.equal(read(friend).total,0);
  assert.deepEqual(k(),before);assert.deepEqual(p.profile(),reader);
  assert.equal(store.getCraterRescue(account,context).rescue.chances,1);
  assert.equal(store.getFarm(friend.account,account).farm.pollen,undefined);
  assert.deepEqual(store.getFarm(account).farm.pollen.stock,saved.pollen);
});

test('趣味实验课 · 只有收回的花粉可用，访客减速和赛季计分沿用原规则，重放采粉不会把已用材料添回来',t=>{
  const x=classroom(t),{account,context,store,read,win,city,mix,form,enroll}=x;
  enroll();win();win(2402);city();
  const {release,take,home}=garden(x,true);
  const id=release('blue','seven',true);
  city();assert.equal(read().rows[0].held,0);no(()=>mix(form()),'POLLEN');
  home();const first=take(id);
  assert.deepEqual(first.pollenHarvest.gains,{white:1,seven:1});
  assert.equal(first.pollenHarvest.sports.amount,2);
  const scores=()=>store.getSports(account,context).sports.wings.now.matches[2].me;
  const before=scores();assert.equal(before.points,2);assert.equal(before.plays,1);
  city();mix(form('seven'));mix(form('white'));
  assert.deepEqual(scores(),before);
  home();const again=take(id);
  assert.equal(again.replayed,true);assert.equal(again.receiptId,first.receiptId);
  assert.equal(again.farm.pollen.stock.seven,0);assert.equal(again.farm.pollen.stock.white,0);
  assert.deepEqual(scores(),before);
});

test('趣味实验课 · 明确确认本人选色，拒绝改量、冒领、错场景、跨站旧单、离线和访客房间',t=>{
  const {account,p,friend,actors,store,read,mix,form,city,farmData}=prepared(t);
  const q=form(),before=read(),saved=farmData();
  for(const fields of [{confirmed:false},{confirmed:1},{action:'claim'},{amount:3},{ticket:123},
    {requestId:'short'},{owner:p.account},{scene:'4'},{held:1},{reward:true}])
    no(()=>mix({...q,...fields}),'FIELDS');
  for(const colour of ['blue','',0,['white'],'__proto__'])no(()=>mix({...q,colour}),'COLOUR');
  no(()=>mix(form('red')),'POLLEN');no(()=>mix(q,friend),'ROOM');
  friend.visit('4');no(()=>mix(q,friend),'STALE');
  no(()=>store.magicBottleAction(account,q,friend.context),'ROOM');
  const live=actors.get(account);
  for(const patch of [{scene:'farm'},{server:2},{owner:account},{teamId:'guest'}]){
    actors.set(account,{...live,...patch});no(()=>mix(q),'ROOM');
  }
  actors.delete(account);no(()=>read(),'ROOM');actors.set(account,live);
  assert.deepEqual(read(),before);
  p.visit('1');no(()=>read(),'PLACE');no(()=>mix(q),'PLACE');
  city(11);no(()=>mix(q),'STALE');assert.deepEqual(farmData(),saved);
  assert.equal(read().total,0);assert.equal(read().stones,1);
});

test('趣味实验课 · 农场库存变化后需重新确认，重开或同单重试只取回原实验结果和最新图鉴',t=>{
  const x=classroom(t),{account,context,actors,enroll,win,read,form,mix,city,now}=x;
  enroll();win();win(2402);
  const {home,take,release}=garden(x);
  take(release());city();const stale=form();
  home();take(release('ring'));city();
  no(()=>mix(stale),'STALE');
  const one=form(),paid=mix(one);
  no(()=>mix({...one,colour:'purple'}),'CONFLICT');
  no(()=>mix({...one,ticket:read().ticket}),'CONFLICT');
  no(()=>mix({...one,requestId:randomUUID()}),'STALE');
  city(8);no(()=>mix(one),'CONFLICT');
  const second=mix(form());assert.equal(second.receipt.before.times,1);
  assert.equal(second.bottle.total,2);assert.equal(second.bottle.rows[0].times,2);
  city();const latest=read();
  assert.deepEqual(mix(one),{receipt:paid.receipt,replayed:true,bottle:latest});
  const boot=createStore({filename:x.filename,now,getLiveActor:a=>actors.get(a)});
  try{
    assert.deepEqual(boot.getMagicBottle(account,context).bottle,latest);
    assert.deepEqual(boot.magicBottleAction(account,one,context),mix(one));
  }finally{boot.close();}
});

test('趣味实验课 · 维护期间可读原单，库存或实验单写入中断则不消耗任一材料',t=>{
  let paused=false;
  const {db,read,mix,form,farmData}=prepared(t,{isDeploymentDraining:()=>paused});
  const q=form(),initial=read(),farm=farmData();
  paused=true;no(()=>mix(q),'PAUSE');paused=false;
  for(const operation of ['AFTER UPDATE ON farms','AFTER INSERT ON magic_bottle_notes']){
    db.exec(`CREATE TRIGGER stop_mix ${operation} BEGIN SELECT RAISE(ABORT,'模拟写入中断'); END;`);
    assert.throws(()=>mix(q),/模拟写入中断/);
    db.exec('DROP TRIGGER stop_mix');
    assert.deepEqual(read(),initial);assert.deepEqual(farmData(),farm);
  }
  db.exec('CREATE TRIGGER skip_mix BEFORE UPDATE ON farms BEGIN SELECT RAISE(IGNORE); END;');
  no(()=>mix(q),'STALE');db.exec('DROP TRIGGER skip_mix');assert.deepEqual(read(),initial);
  const result=mix(q);paused=true;
  assert.equal(mix(q).replayed,true);assert.deepEqual(read(),result.bottle);
  assert.equal(read().stones,0);assert.equal(farmData().pollen.white,1);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('趣味实验课 HTTP · 只收本人在线确认，游客和外站不能操作，并发相同单号只扣一份',async t=>{
  const x=prepared(t),{p,friend,read,form,farmData}=x;
  const request=await activityApi(t,x),path='magic-bottle',post=(who,body)=>request(who,path+'/action',body);
  const q=form();
  assert.equal((await request(null,path)).status,401);
  assert.equal((await post(null,q)).status,401);
  assert.equal((await request(p,path+'/action',q,'https://example.org')).status,403);
  assert.equal((await request(p,path,q)).status,405);
  assert.equal((await request(p,path+'/action')).status,405);
  assert.equal((await post(friend,q)).code,'BOTTLE_ROOM');
  friend.visit('4');assert.equal((await post(friend,q)).code,'BOTTLE_STALE');
  assert.equal((await post(p,{...q,confirmed:false})).status,400);
  const first=await request(p,path);assert.equal(first.status,200);assert.deepEqual(first.bottle,read());
  const pair=await Promise.all([post(p,q),post(p,q)]);
  assert.deepEqual(pair.map(r=>r.status),[200,200]);
  assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);
  assert.deepEqual(pair[0].receipt,pair[1].receipt);assert.deepEqual(pair[0].bottle,pair[1].bottle);
  assert.equal(pair[0].profile,undefined);
  assert.equal((await post(p,{...q,requestId:randomUUID()})).code,'BOTTLE_STALE');
  assert.equal(read().total,1);assert.equal(read().stones,0);assert.equal(farmData().pollen.white,1);
});
