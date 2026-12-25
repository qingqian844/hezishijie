import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {createStore} from '../server/store.mjs';

const start=Date.parse('2012-06-02T16:00:00+08:00'),span=600000,day=86400000;
function setup(t,when=start,options={}){
  const g=sceneActivity(t,options),{player,store,tick,now}=g;tick(when-now());
  const a=player('红樱桃','1'),b=player('小叶芽','1');
  const read=(p=a)=>store.getStationGameHat(p.account,p.context);
  const august=(p=a)=>store.getStationBasket(p.account,p.context);
  const order=(action='claim',p=a,v=read(p))=>{
    const {station:{ticket,windowStart}}=v;
    return {action,ticket,windowStart,confirmed:true,requestId:randomUUID()};
  };
  const send=(body=order(),p=a)=>store.stationGameHatAction(p.account,body,p.context);
  return {...g,a,b,read,august,order,send};
}

test('欢乐游戏帽 · 六月二日 16 点开场，16 点 10 分停止，七月体验和八一帽子不串单',t=>{
  const {a,b,read,august,store,send,order,tick,db}=setup(t,start-1);
  assert.equal(read().station.mode,'ready');const early=order('start');tick(1);
  assert.throws(()=>send(early),{code:'STATION_GAME_HAT_OPEN'});
  const {station:s}=read();assert.equal(s.event,'station-game-hat');
  assert.equal(s.mode,'original');assert.equal(s.windowStart,start);assert.equal(s.windowEnd,start+span);
  const initial=a.profile(),late=order('claim',b),request=order();
  const paid=send(request);assert.equal(paid.receipt.at,start);
  const hat=['10213','欢乐游戏帽',0,'Infinity','game-hat-v1'];
  assert.deepEqual(a.profile().inventory.caps,[...initial.inventory.caps,hat]);
  assert.deepEqual(a.profile().outfit,initial.outfit);assert.equal(a.profile().coins,initial.coins);
  assert.equal(fleaItemDescriptor('caps',hat),null);
  for(const id of ['10213','happy_game'])assert.throws(()=>store.purchase(a.account,id),{code:'ITEM_NOT_FOUND'});
  store.updateProfile(a.account,{outfit:{hat:'10213'}});
  tick(span);assert.throws(()=>send(late,b),{code:'STATION_GAME_HAT_TIME'});
  assert.equal(august().station.mode,'ready');assert.equal(read(b).station.mode,'ready');
  assert.equal(store.getStationTrial(a.account,a.context).station.mode,'ready');
  const other=body=>store.stationBasketAction(a.account,body,a.context);
  other(order('start',a,august()));other(order('claim',a,august()));
  assert.equal(send(request).replayed,true);assert.equal(a.profile().outfit.hat,'10213');
  assert.deepEqual(a.profile().inventory.caps.map(r=>r[0]),['10213','10044']);
  for(const table of ['station_baskets','station_game_hats'])assert.equal(db.prepare("SELECT count(*) n FROM "+table+" WHERE entry='claim'").get().n,1);
});

test('欢乐游戏帽 · 旧货号和原图名各自保留原帽，只领收据，不替换装扮',t=>{
  const {a,b,db,send,order,store}=setup(t,start+span-1);
  for(const [p,id] of [[a,'happy_game'],[b,'10213']]){
    const original=[[id,'欢乐游戏帽',0,'Infinity']];
    db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.caps',json(?)) WHERE account=?").run(JSON.stringify(original),p.account);
    const body=order('claim',p),r=send(body,p);
    assert.equal(r.receipt.itemId,id);assert.equal(r.receipt.changed,false);
    assert.deepEqual(r.profile.inventory.caps,original);
    assert.throws(()=>send(order('claim',p),p),{code:'STATION_GAME_HAT_FORM'});
    assert.throws(()=>send({...body,requestId:randomUUID()},p),{code:'STATION_GAME_HAT_TAKEN'});
    store.updateProfile(p.account,{outfit:{hat:id}});assert.equal(send(body,p).profile.outfit.hat,id);
  }
});

test('六月重温 · 独立计时和存档，站台变化、错过、回滚和重开',t=>{
  const {a,read,order,send,store,db,tick,now,actors,filename,august}=setup(t,start+day);
  const june=order('start'),aug=order('start',a,august());
  assert.throws(()=>send(aug),{code:'STATION_GAME_HAT_STALE'});
  send(june);tick(span-1);assert.equal(august().station.mode,'ready');
  store.stationBasketAction(a.account,aug,a.context);
  const miss=order();tick(1);
  assert.equal(read().station.mode,'closed');assert.equal(august().station.mode,'replay');
  assert.throws(()=>send(miss),{code:'STATION_GAME_HAT_TIME'});
  assert.throws(()=>send(order('start')),{code:'STATION_GAME_HAT_OPEN'});
  tick(read().station.retryAt-now());send(order('start'));
  const action=order();a.visit('1',20);assert.throws(()=>send(action),{code:'STATION_GAME_HAT_STALE'});
  a.visit('4',20);assert.throws(()=>send(action),{code:'STATION_GAME_HAT_ROOM'});a.visit('1',1);
  db.exec("CREATE TRIGGER failJune BEFORE INSERT ON station_game_hats BEGIN SELECT RAISE(ABORT,'June rollback'); END");
  assert.throws(()=>send(action),/June rollback/);assert.deepEqual(a.profile().inventory.caps,[]);
  db.exec('DROP TRIGGER failJune');const r=send(action);tick(day);
  const second=createStore({filename,now,getLiveActor:id=>actors.get(id)});
  try{
    const check=second.stationGameHatAction(a.account,action,a.context);
    assert.equal(check.replayed,true);assert.deepEqual(check.receipt,r.receipt);
    assert.equal(check.profile.inventory.caps.length,1);assert.equal(check.station.mode,'claimed');
    assert.equal(second.getStationBasket(a.account,a.context).station.mode,'ready');
  }finally{second.close();}
});

test('六月活动 · 在线车站本人操作，满包或停写不消耗资格，两次确认只发一次',async t=>{
  let pause=false;
  const g=setup(t,start,{isDeploymentDraining:()=>pause}),{a,b,order,db}=g,call=await activityApi(t,g);
  const request=order(),post=(body,p=a)=>call(p,'station-game-hat/action',body);
  assert.equal((await call(a,'station-game-hat')).station.event,'station-game-hat');
  assert.equal((await call(a,'station-game-hat?mode=ready')).status,400);
  assert.equal((await post(request,b)).code,'STATION_GAME_HAT_STALE');
  assert.equal((await post({...request,confirmed:false})).status,400);
  assert.equal((await post({...request,itemId:'10044'})).status,400);
  const save=rows=>db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.caps',json(?)) WHERE account=?").run(JSON.stringify(rows),a.account);
  save(Array.from({length:10000},(_,i)=>[String(i+20000),'盒帽',0,'Infinity']));
  assert.equal((await post(request)).code,'STATION_GAME_HAT_FULL');save([]);
  pause=true;assert.equal((await post(request)).code,'STATION_GAME_HAT_PAUSE');pause=false;
  const list=[request,order()],result=await Promise.all(list.map(x=>post(x)));
  assert.deepEqual(result.map(r=>r.status).sort(),[200,409]);
  pause=true;const win=list[result.findIndex(r=>r.status===200)];
  const retry=await post(win);assert.ok(retry.replayed);assert.equal(retry.profile.inventory.caps.length,1);
});

test('限时盒帽篮 · 六月二日优先打开游戏帽，来回切换不延长时间，断线后核单再去背包',async t=>{
  const {a,read,august,send,tick}=setup(t);let clock=0;
  const client=()=>counter('station-basket','1','',{setTimeout:()=>{},performance:{now:()=>clock}},a.profile());
  const ui=client();await ui.reply(august());assert.equal(ui.requests.at(-1).url,'/api/station-game-hat');
  await ui.reply(read());assert.equal(ui.byId('title').textContent,'中央车站 · 欢乐游戏帽');
  ui.btn('免费领取欢乐游戏帽').click();ui.btn('再想想').click();
  ui.btn('八一 · 五角星帽').click();await ui.reply(august());
  assert.ok(ui.btn('开始十分钟重温'));assert.equal(ui.requests.length,3);
  tick(70000);clock+=70000;ui.btn('六月 · 欢乐游戏帽').click();await ui.reply(read());
  assert.equal(ui.elements.find(e=>e.isConnected&&e.className==='digits').textContent,'08 : 50');
  ui.btn('免费领取欢乐游戏帽').click();ui.btn('确定').click();
  const body=ui.requests.at(-1).body;send(body);
  ui.pending.shift().reject(Error('lost'));await new Promise(r=>setImmediate(r));tick(span);
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,body);
  await ui.reply(send(body));assert.equal(ui.adopted.length,1);assert.match(ui.byId('hint').textContent,/原收据/);
  ui.btn('去背包试戴').click();assert.equal(ui.messages[0].destination,'10213');
  for(const alter of [x=>x.station.event='station-basket',x=>x.station.claim.itemId='10044',
      x=>x.station.claim.name='五角星帽',x=>x.profile.inventory.caps=[]]){
    const v=client();await v.reply(august());const packet=read();alter(packet);await v.reply(packet);
    assert.ok(!v.btn('去背包试戴'));assert.ok(v.btn('刷新'));
  }
});
