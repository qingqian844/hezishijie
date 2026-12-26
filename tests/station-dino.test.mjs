import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {createStore} from '../server/store.mjs';

const start=Date.parse('2012-10-13T00:00:00+08:00'),span=172800000,day=86400000;
function setup(t,when=start,options={}){
  const g=sceneActivity(t,options),{player,store,tick,now}=g;tick(when-now());
  const a=player('红樱桃','1'),b=player('小叶芽','1');
  const read=(p=a)=>store.getStationDino(p.account,p.context);
  const august=(p=a)=>store.getStationBasket(p.account,p.context);
  const order=(action='claim',p=a,v=read(p))=>{
    const {station:{ticket,windowStart}}=v;
    return {action,ticket,windowStart,confirmed:true,requestId:randomUUID()};
  };
  const send=(body=order(),p=a)=>store.stationDinoAction(p.account,body,p.context);
  return {...g,a,b,read,august,order,send};
}

test('恐龙宝宝 · 北京时间十月十三日零点到十五日零点，第二天仍属首日同场，领奖不改阵营',t=>{
  const {store,read,send,a,b,order,tick,db,player}=setup(t,start-1);
  const early=order('start');assert.equal(read().station.mode,'ready');tick(1);
  assert.throws(()=>send(early),{code:'STATION_DINO_OPEN'});
  assert.equal(read().station.windowStart,start);assert.equal(read().station.windowEnd,start+span);
  assert.equal(read().station.mode,'original');assert.equal(read().station.event,'station-dino');
  const old=a.profile(),request=order(),paid=send(request);
  const row=['10266','恐龙宝宝',0,'Infinity','dino-baby-v1'];
  assert.deepEqual(a.profile().inventory.caps,[...old.inventory.caps,row]);assert.equal(fleaItemDescriptor('caps',row),null);
  assert.deepEqual(a.profile().outfit,old.outfit);assert.equal(a.profile().coins,old.coins);
  assert.throws(()=>store.purchase(a.account,'10266'),{code:'ITEM_NOT_FOUND'});
  store.updateProfile(a.account,{outfit:{hat:'10266'}});assert.equal(a.profile().outfit.hat,'10266');
  assert.equal(store.getStationGameHat(a.account,a.context).station.mode,'ready');
  assert.equal(store.getStationBasket(a.account,a.context).station.mode,'ready');
  const c=player('秋叶','1'),missed=order('claim',c);
  tick(day);assert.equal(read(b).station.windowStart,start);assert.equal(read(b).station.mode,'original');
  tick(day-1);assert.equal(send(order('claim',b),b).receipt.at,start+span-1);tick(1);
  assert.throws(()=>send(missed,c),{code:'STATION_DINO_TIME'});
  assert.equal(read(c).station.mode,'ready');assert.equal(read(b).station.mode,'claimed');
  assert.deepEqual(send(request).receipt,paid.receipt);
  assert.equal(db.prepare("SELECT count(*) AS n FROM station_dinos WHERE entry='claim'").get().n,2);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
test('恐龙宝宝 · 48 小时重温按首次确认计时，和十分钟活动、其他角色的收据各自独立',t=>{
  const {store,send,read,order,august,a,b,tick,now,db,filename,actors}=setup(t,start+4*day);
  const begin=order('start'),june=store.getStationGameHat(a.account,a.context);
  for(const event of [june,august()])assert.throws(()=>send(order('start',a,event)),{code:'STATION_DINO_STALE'});
  send(begin);assert.equal(read().station.mode,'replay');const first=read().station.windowStart;
  assert.equal(read().station.windowEnd-first,span);
  tick(600001);assert.ok(send(begin).replayed);assert.equal(read().station.windowStart,first);
  assert.throws(()=>send(order('start')),{code:'STATION_DINO_FORM'});
  assert.throws(()=>send({...begin,requestId:randomUUID()}),{code:'STATION_DINO_OPEN'});
  send(order('start',b),b);
  const miss=order();tick(span-600001);
  assert.throws(()=>send(miss),{code:'STATION_DINO_TIME'});assert.equal(read().station.mode,'ready');
  assert.equal(read(b).station.mode,'replay');
  const q=order('claim',b);
  b.visit('1',20);assert.throws(()=>send(q,b),{code:'STATION_DINO_STALE'});
  b.visit('4',20);assert.throws(()=>send(q,b),{code:'STATION_DINO_ROOM'});b.visit('1');
  db.exec("CREATE TRIGGER reject_dino BEFORE INSERT ON station_dinos BEGIN SELECT RAISE(ABORT,'rollback dino'); END");
  assert.throws(()=>send(q,b),/rollback dino/);assert.equal(b.profile().inventory.caps.length,0);
  db.exec('DROP TRIGGER reject_dino');
  const paid=send(q,b);
  assert.throws(()=>send({...q,windowStart:first},b),{code:'STATION_DINO_CONFLICT'});
  tick(2*day);const next=createStore({filename,now,getLiveActor:id=>actors.get(id)});
  try{
    const replay=next.stationDinoAction(b.account,q,b.context);
    assert.ok(replay.replayed);assert.deepEqual(replay.receipt,paid.receipt);
    assert.equal(replay.profile.inventory.caps.length,1);
  }finally{next.close();}
});
test('恐龙宝宝 · 进入活动日后以本场为准，旧倒计时不会覆盖或延长正式时间',t=>{
  const {read,send,order,tick}=setup(t,start-10000);
  send(order('start'));const stale=order();tick(10000);
  assert.equal(read().station.mode,'original');assert.equal(read().station.windowEnd,start+span);
  assert.throws(()=>send(stale),{code:'STATION_DINO_TIME'});
  assert.equal(send().receipt.mode,'original');
});
test('恐龙宝宝 · 旧帽保留，另一顶恐龙岛阵营帽独立，满包、停写和两次同时领取',async t=>{
  let paused=false;
  const x=setup(t,start+day,{isDeploymentDraining:()=>paused}),{read,db,a,b,order}=x;
  const http=await activityApi(t,x);
  const row=['10266','恐龙宝宝',0,'Infinity'],camp=['konglong','恐龙',0,'Infinity'];
  const put=(p,rows)=>db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.caps',json(?)) WHERE account=?").run(JSON.stringify(rows),p.account);
  const post=(p,input)=>http(p,'station-dino/action',input);
  const req=order();assert.equal((await http(a,'station-dino?mode=ready')).status,400);
  assert.equal((await http(a,'station-dino')).station.event,'station-dino');
  assert.equal((await post(b,req)).code,'STATION_DINO_STALE');
  for(const extra of [{confirmed:false},{itemId:'konglong'},{coins:1},{action:'send'}])assert.equal((await post(a,{...req,...extra})).status,400);
  put(a,Array.from({length:10000},(_,i)=>[String(30000+i),'盒帽',0,'Infinity']));
  assert.equal((await post(a,req)).code,'STATION_DINO_FULL');
  put(a,[camp]);put(b,[row]);paused=true;
  assert.equal((await post(a,req)).code,'STATION_DINO_PAUSE');paused=false;
  const requests=[req,order()],result=await Promise.all(requests.map(body=>post(a,body)));
  assert.deepEqual(result.map(r=>r.status).sort(),[200,409]);
  const again=await post(a,requests[result.findIndex(r=>r.status===200)]);
  assert.ok(again.replayed);assert.deepEqual(again.profile.inventory.caps.map(c=>c[0]),['konglong','10266']);
  assert.equal((await post(b,order('claim',b))).receipt.changed,false);assert.deepEqual(b.profile().inventory.caps,[row]);
  assert.equal(read().station.claim.itemId,'10266');
});
test('十月萌帽 · 两天都能从车站直达，切换不重开，核对过期旧单，拒绝混用阵营帽',async t=>{
  const {a,read,august,send,tick}=setup(t,start+day+3600000);let clock=0;
  const client=()=>counter('station-basket','1','',{setTimeout:()=>{},performance:{now:()=>clock}},a.profile());
  const ui=client();await ui.reply(august());assert.equal(ui.requests.at(-1).url,'/api/station-dino');
  await ui.reply(read());
  assert.equal(ui.byId('title').textContent,'中央车站 · 恐龙宝宝');
  assert.equal(ui.elements.find(e=>e.isConnected&&e.className==='digits').textContent,'23 : 00 : 00');
  ui.btn('免费领取恐龙宝宝').click();ui.btn('再想想').click();ui.btn('八一 · 五角星帽').click();await ui.reply(august());
  assert.ok(ui.btn('开始十分钟重温'));tick(601000);clock+=601000;
  ui.btn('十月 · 恐龙宝宝').click();await ui.reply(read());
  assert.equal(ui.elements.find(e=>e.isConnected&&e.className==='digits').textContent,'22 : 49 : 59');
  ui.btn('免费领取恐龙宝宝').click();ui.btn('确定').click();
  const body=ui.requests.at(-1).body;send(body);
  ui.pending.shift().reject(Error('lost'));await new Promise(r=>setImmediate(r));tick(day);
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,body);
  await ui.reply(send(body));assert.match(ui.byId('hint').textContent,/原收据/);
  ui.btn('去背包试戴').click();assert.equal(ui.messages[0].destination,'10266');
  for(const change of [v=>v.station.event='station-game-hat',v=>v.station.claim.itemId='konglong',
     v=>v.station.claim.name='恐龙',v=>v.profile.inventory.caps=[],v=>v.station.claim.windowStart+=86400000]){
    const demo=client();await demo.reply(august());demo.btn('十月 · 恐龙宝宝').click();
    const data=read();change(data);await demo.reply(data);
    assert.ok(!demo.btn('去背包试戴'));assert.ok(demo.btn('刷新'));
  }
});
