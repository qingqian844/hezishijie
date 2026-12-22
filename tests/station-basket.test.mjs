import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import {createStore} from '../server/store.mjs';

import {fleaItemDescriptor} from '../server/flea-catalog.mjs';

const day=86400000,windowMs=600000,original=Date.parse('2027-08-01T08:00:00Z');
function setup(t,options={}){
  const g=sceneActivity(t,options),{store,player,db}=g;
  const a=player('青柠小篮','1'),b=player('月台灯','1');
  const read=(p=a)=>store.getStationBasket(p.account,p.context);
  const order=(action='claim',p=a)=>{
    const {station:{ticket,windowStart}}=read(p);
    return {action,requestId:randomUUID(),ticket,windowStart,confirmed:true};
  };
  const send=(body=order(),p=a)=>store.stationBasketAction(p.account,body,p.context);
  const start=()=>send(order('start'));

  const rows=()=>db.prepare('SELECT entry,detail FROM station_baskets ORDER BY rowid').all();
  return {...g,a,b,read,order,send,start,rows};
}

test('八一小篮筐 · 接口只接受在线车站本人，故障暂停时保留原收据',async t=>{
  let drain=false;
  const g=setup(t,{isDeploymentDraining:()=>drain}),{a,b,order,actors,rows}=g;
  const call=await activityApi(t,g);
  const get=p=>call(p,'station-basket'),post=(body,p=a)=>call(p,'station-basket/action',body);
  assert.equal((await get(null)).status,401);
  assert.equal((await call(a,'station-basket?owner=3')).status,400);
  const req=order('start');
  assert.equal((await call(a,'station-basket/action',req,'https://invalid.example')).status,403);
  assert.equal((await post(req,b)).code,'STATION_BASKET_STALE');
  const live=actors.get(a.account);
  for(const [field,value] of [['server',2],['owner',b.account],['teamId',1]]){
    const old=live[field];live[field]=value;
    assert.equal((await get(a)).code,'STATION_BASKET_ROOM');live[field]=old;
  }
  assert.deepEqual(rows(),[]);
  const r=await post(req);assert.equal(r.status,200);assert.equal(r.station.mode,'replay');
  const take=order();drain=true;
  assert.equal((await post(take)).code,'STATION_BASKET_PAUSE');
  assert.equal((await post(req)).replayed,true);drain=false;
  const [one,two]=await Promise.all([post(take),post({...take,requestId:randomUUID()})]);
  assert.deepEqual([one.status,two.status].sort(),[200,409]);assert.equal(rows().length,2);
});

test('八一小篮筐 · 8 月 1 日北京时间 16:00 开始，16:10 截止，免费一顶，不改当前装扮',t=>{
  const {a,b,read,order,send,tick,now,rows,store}=setup(t);
  tick(original-now()-1);
  assert.equal(read().station.mode,'ready');const early=order('start');tick(1);
  assert.throws(()=>send(early),{code:'STATION_BASKET_OPEN'});
  assert.equal(read().station.mode,'original');assert.equal(read().station.windowEnd,original+windowMs);
  const other=order('claim',b),before=a.profile();tick(windowMs-1);
  assert.deepEqual(rows(),[]);const {receipt:r,profile}=send();
  assert.equal(r.at,original+windowMs-1);assert.equal(r.changed,true);assert.equal(r.itemId,'10044');
  assert.deepEqual(profile.outfit,before.outfit);assert.equal(profile.coins,before.coins);
  const hat=['10044','五角星帽',0,'Infinity','basket-v1'];
  assert.deepEqual(a.profile().inventory.caps,[...before.inventory.caps,hat]);assert.equal(fleaItemDescriptor('caps',hat),null);
  assert.equal(store.getStationTrial(a.account,a.context).station.mode,'ready');
  tick(1);assert.throws(()=>send(other,b),{code:'STATION_BASKET_TIME'});
  assert.equal(read(b).station.mode,'ready');assert.equal(rows().length,1);
});

test('八一小篮筐 · 个人重温和七月体验互不计时，跨午夜可继续，本日错过可次日再来',t=>{
  const {a,read,send,order,now,tick,store,rows}=setup(t);
  const july=()=>store.getStationTrial(a.account,a.context).station;
  tick(Date.parse('2026-12-12T15:59:30Z')-now());
  const open=order('start');assert.deepEqual(rows(),[]);
  for(const fields of [{itemId:'10044'},{confirmed:1},{windowStart:now()},{duration:1500},{amount:5}]){
    assert.throws(()=>send({...open,...fields}),{code:'STATION_BASKET_FORM'});
  }
  assert.throws(()=>send({...open,ticket:july().ticket}),{code:'STATION_BASKET_STALE'});
  const start=send(open),previous=order();assert.equal(july().mode,'ready');
  tick(40000);assert.equal(read().station.windowStart,start.receipt.at);
  assert.equal(send(open).replayed,true);tick(windowMs-40000);assert.equal(read().station.mode,'ready');
  send(order('start'));assert.throws(()=>send(previous),{code:'STATION_BASKET_TIME'});
  tick(windowMs);const next=read().station.retryAt;assert.equal(read().station.mode,'closed');
  assert.throws(()=>send(order('start')),{code:'STATION_BASKET_OPEN'});
  tick(next-now());assert.equal(read().station.mode,'ready');
  send(order('start'));assert.equal(send().receipt.mode,'replay');
  tick(day);assert.equal(read().station.mode,'claimed');assert.equal(july().claim,null);
});

test('八一小篮筐 · 换站、断线、事务失败和重启都不会多出一顶帽子',t=>{
  const {a,db,read,order,start,send,store,actors,filename,now,rows}=setup(t);
  const bag=()=>a.profile().inventory.caps,initial=bag();
  start();const req=order(),other=order(),session=store.createSession(a.account);
  assert.throws(()=>store.stationBasketAction(a.account,req,session),{code:'STATION_BASKET_ROOM'});
  a.visit('1',2);assert.throws(()=>send(req),{code:'STATION_BASKET_STALE'});
  a.visit('4');assert.throws(()=>send(req),{code:'STATION_BASKET_ROOM'});a.visit('1');
  db.exec("CREATE TRIGGER failHat BEFORE INSERT ON station_baskets BEGIN SELECT RAISE(ABORT,'basket rollback'); END");
  assert.throws(()=>send(req),/basket rollback/);db.exec('DROP TRIGGER failHat');
  assert.deepEqual(bag(),initial);assert.equal(read().station.claim,null);
  const got=send(req);assert.throws(()=>send(other),{code:'STATION_BASKET_TAKEN'});
  assert.throws(()=>send({...req,windowStart:req.windowStart+1}),{code:'STATION_BASKET_CONFLICT'});
  const boot=createStore({filename,now,getLiveActor:id=>actors.get(id)});
  try{
    const again=boot.stationBasketAction(a.account,req,a.context);
    assert.equal(again.replayed,true);assert.deepEqual(again.receipt,got.receipt);
    assert.equal(again.profile.inventory.caps.filter(x=>x[0]==='10044').length,1);
  }finally{boot.close();}
  assert.equal(rows().length,2);
});

test('八一小篮筐 · 取消不计时，断线重查原单，回包须与帽子、背包和个人领取记录相符',async t=>{
  const {a,read,send,tick}=setup(t);
  let time=0;const timers=[];
  const ui=counter('station-basket','1','',{performance:{now:()=>time},setTimeout:f=>timers.push(f)},a.profile());
  await ui.reply(read());
  const start=ui.btn('开始十分钟重温');start.click();ui.btn('再想想').click();start.click();
  assert.equal(ui.requests.length,1);assert.equal(ui.btn('确定'),undefined);
  ui.btn('开始十分钟重温').click();ui.btn('确定').click();
  await ui.reply(send(ui.requests.at(-1).body));
  const clock=()=>ui.elements.find(e=>e.isConnected&&e.className==='digits').textContent;
  assert.equal(clock(),'10 : 00');ui.btn('免费领取五角星帽').click();
  time+=61000;tick(61000);timers.shift()();ui.btn('再想想').click();
  assert.equal(clock(),'08 : 59');
  ui.btn('免费领取五角星帽').click();const yes=ui.btn('确定');yes.click();yes.click();
  assert.equal(ui.requests.length,3);
  const req=ui.requests.at(-1).body;send(req);
  ui.pending.shift().reject(Error('断线'));await new Promise(resolve=>setImmediate(resolve));
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,req);
  await ui.reply(send(req));assert.match(ui.byId('hint').textContent,/原收据/);
  assert.equal(ui.btn('免费领取五角星帽'),undefined);assert.equal(ui.adopted.length,1);

  ui.btn('去背包试戴').click();
  assert.equal(ui.messages[0].destination,'10044');assert.equal(ui.messages[0].rule,'stationBasket');
  assert.equal(ui.messages[0].target.account,a.account);
  for(const change of [d=>d.station.claim.itemId='10092',d=>d.profile.inventory.caps=[],d=>d.station.account='wrong']){
    const view=counter('station-basket','1','',{},a.profile()),packet=read();
    change(packet);await view.reply(packet);
    assert.equal(view.btn('去背包试戴'),undefined);assert.equal(view.adopted.length,0);
  }
});
