import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import counter from './helpers/scene-counter.cjs';
import {lifeCatalog} from '../server/life-catalog.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';

const start=Date.parse('2026-08-16T00:00:00+08:00'),day=86400000;
const gifts=[...lifeCatalog().souvenirs,...lifeCatalog().stationSouvenirs];
function setup(t,when=start,options={}){
 const x=sceneActivity(t,options),{store,now,tick,player}=x;
 tick(when-now());
 const p=player('五彩星星','1'),a=p.account,f=player('晚霞','1');
 const read=()=>store.getSports(a,p.context),status=()=>read().sports.closing;
 const send=b=>store.sportsAction(a,b,p.context);
 const claim=()=>{
  const {sports:{ticket,closing:{day,next:item}}}=read();
  return {action:'souvenir',requestId:randomUUID(),ticket,item,day,confirmed:true};
 };
 const square=()=>store.getSummer(a,p.context),act=b=>store.summerAction(a,b,p.context);
 const legacy=()=>({story:'gala',action:'unpack',ticket:square().summer.books.gala.ticket,requestId:randomUUID()});
 return {...x,p,a,f,read,status,claim,send,square,act,legacy};
}

test('中央车站 · 8 月 16 至 20 日不限队伍，按北京时间每日一件，隔天核对旧单与跨站共用',t=>{
 const {read,status,claim,send,p,f,tick,db,a,store,legacy,act,square}=setup(t,start-1);
 const stale=claim();assert.equal(status().original,false);
 tick(1);assert.equal(status().original,true);
 assert.throws(()=>send(stale),{code:'SPORTS_SOUVENIR_STALE'});
 p.visit('square');assert.equal(square().summer.books.gala.stationOnly,true);
 assert.throws(()=>act(legacy()),{code:'SUMMER_STATION'});
 p.visit('1');const coins=p.profile().coins,first=claim();
 for(const [i,g] of gifts.entries()){
  const body=i?claim():first;
  assert.equal(body.item,g.id);assert.equal(body.day,start+i*day);
  assert.equal(status().today,null);assert.equal(status().original,true);
  const r=send(body);assert.equal(r.receipt.item,g.id);assert.ok(!r.replayed);
  assert.equal(status().today,g.id);assert.equal(status().next,gifts[i+1]?.id??null);
  assert.deepEqual(send(body).receipt,r.receipt);
  p.visit('1',20);assert.throws(()=>send({...claim(),item:gifts[i+1]?.id??g.id}),{code:'SPORTS_SOUVENIR_DAILY'});
  tick(day-1);assert.equal(status().today,g.id);tick(1);p.visit('1');
  assert.ok(send(first).replayed);
 }
 assert.equal(status().original,false);assert.equal(status().next,null);
 assert.throws(()=>send({...claim(),item:first.item}),{code:'SPORTS_SOUVENIR_ITEM'});
 assert.deepEqual(p.profile().inventory.furniture,gifts.map(g=>[g.id,g.name,0,'Infinity']));
 assert.equal(db.prepare('SELECT count(*) n FROM gala_station_receipts').get().n,5);
 assert.equal(f.profile().inventory.furniture.length,0);assert.equal(p.profile().coins,coins);
 assert.equal(read().sports.team,null);assert.equal(read().sports.finale.claimed,false);
 assert.equal(store.getBoxCrystals(a).boxCrystals.balance,0);
 p.visit('square');assert.throws(()=>act(legacy()),{code:'SUMMER_STATION'});
});

test('保留旧三件套和收据，座钟与地毯可入仓、摆放、访客只看、转向及收回',t=>{
 const {a,p,f,store,act,legacy,status,claim,send,tick}=setup(t,start-2*day);
 p.visit('square');const order=legacy();assert.equal(act(order).receipt.reward.furniture.length,3);
 tick(day*2);assert.ok(act(order).replayed);
 p.visit('1');assert.equal(status().next,gifts[3].id);
 send(claim());tick(day);send(claim());
 assert.equal(p.profile().inventory.furniture.length,5);
 p.visit('square');assert.ok(act(order).replayed);
 store.respondFriend(f.account,store.requestFriend(a,f.account).request.id,'accept');
 const room='mushroom1',home=body=>store.homeAction(a,body);
 store.savePosition(a,{server:1,scene:room,visitOwner:a});
 for(const {id:itemId,name,image} of gifts){
  assert.ok(existsSync('public'+image));assert.equal(fleaItemDescriptor('furniture',[itemId,name,0,'Infinity']),null);
  assert.throws(()=>home({action:'buy',itemId}),{code:'FURNITURE_NOT_FOUND'});
  assert.throws(()=>home({action:'sellFurniture',room,itemId}),{code:'FURNITURE_NOT_FOUND'});
  assert.throws(()=>store.giftHome(a,{recipient:f.account,itemId,quantity:1}),{code:'FURNITURE_NOT_FOUND'});
  const b={action:'place',room,itemId,x:405,y:413},placementId=home(b).placement.id;
  assert.throws(()=>home(b),{code:'FURNITURE_UNAVAILABLE'});
  home({action:'move',placementId,x:435,y:420,rotation:180});
  const guest=store.getHome(f.account,a).home;
  assert.equal(guest.placements.at(-1).itemId,itemId);assert.equal(guest.placements.at(-1).rotation,180);
  assert.ok(!guest.inventory.some(i=>i.itemId===itemId));
  assert.equal(home({action:'store',placementId}).home.inventory.find(v=>v.itemId===itemId).available,1);
 }
});

test('车站纪念家具 · 场景、空位、停写和收据失败不消耗资格，不能跳选或借用队帽收据',t=>{
 let draining=false;
 const {a,p,db,claim,send,status,read,tick}=setup(t,start-10*day,{isDeploymentDraining:()=>draining});
 const body=claim();assert.equal(status().original,false);
 p.visit('4');assert.throws(()=>send(body),{code:'SPORTS_SOUVENIR_PLACE'});
 p.visit('1');assert.throws(()=>send({...body,confirmed:false}),{status:400});
 assert.throws(()=>send({...body,price:0}),{status:400});
 assert.throws(()=>send({...body,item:gifts[3].id}),{code:'SPORTS_SOUVENIR_ITEM'});
 draining=true;assert.throws(()=>send(body),{status:503});draining=false;
 const save=v=>db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.furniture',json(?)) WHERE account=?").run(JSON.stringify(v),a);
 save(Array.from({length:lifeCatalog().rules.maxFurniture},()=>['14254','普通家具',0,'Infinity']));
 assert.throws(()=>send(body),{code:'SPORTS_SOUVENIR_STOCK'});save([]);
 db.exec("CREATE TRIGGER stop_gala BEFORE INSERT ON gala_station_receipts BEGIN SELECT RAISE(ABORT,'try again'); END");
 assert.throws(()=>send(body),/try again/);assert.equal(status().started,false);assert.equal(p.profile().inventory.furniture.length,0);
 db.exec('DROP TRIGGER stop_gala');
 const join={action:'join',requestId:randomUUID(),ticket:body.ticket,answers:[3,2,1]};
 send(join);assert.throws(()=>send({...claim(),requestId:join.requestId}),{code:'SPORTS_SOUVENIR_REUSE'});
 assert.throws(()=>send(body),{code:'SPORTS_SOUVENIR_STALE'});
 const good=claim();send(good);assert.throws(()=>send({...join,requestId:good.requestId}),{code:'SPORTS_REUSE'});
 assert.throws(()=>send({...good,item:gifts[1].id}),{code:'SPORTS_SOUVENIR_REUSE'});
 tick(day);assert.equal(read().sports.closing.next,gifts[1].id);
});

test('闭幕纪念页 · 当日原单在次日确认，库存、收据和旅行目标均由本人核对',async t=>{
 const x=setup(t),{p,f,tick,read}=x,api=await activityApi(t,x);
 const ui=counter('sports','1','',{},p.profile());await ui.reply(read());
 ui.btn('纪念家具').click();ui.btn('领取五彩环圆桌').click();ui.btn('再想想').click();
 assert.equal(ui.requests.length,1);
 ui.btn('领取五彩环圆桌').click();ui.btn('确定').click();
 const b=ui.requests.at(-1).body;
 assert.equal((await api(f,'sports/action',b)).status,409);
 const paid=await api(p,'sports/action',b);assert.equal(paid.status,200);
 ui.pending.shift().reject(Error('lost'));await new Promise(r=>setImmediate(r));
 tick(day);ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,b);
 const retry=await api(p,'sports/action',b);assert.equal(retry.replayed,true);
 await ui.reply(retry);assert.equal(ui.adopted.length,1);
 assert.ok(ui.btn('领取五彩环软凳'));ui.btn('回小家摆放').click();
 assert.equal(ui.messages.at(-1).destination,'gala-30020001');
 for(const corrupt of [d=>d.sports.closing.day++,d=>d.sports.closing.original=false,
   d=>d.sports.closing.today='30020002',d=>d.sports.closing.next=null,d=>d.profile.inventory.furniture.pop()]){
  const bad=read();corrupt(bad);const testUI=counter('sports','1','#closing',{},p.profile());
  await testUI.reply(bad);assert.ok(testUI.btn('刷新'));assert.ok(!testUI.btn('领取五彩环软凳'));
 }
 p.visit('square');const square=counter('gala','square','',{},p.profile());await square.reply(x.square());
 assert.ok(!square.btn('免费领取一套'));square.btn('去中央车站').click();
 assert.equal(square.messages[0].destination,'station');
});
test('非活动日首次打开可选重温，领过一件后不能再从广场一次拿三件',async t=>{
 const {read,status,claim,send,p,legacy,act,square,tick}=setup(t,start+8*day);
 const entry=counter('sports','1','#closing',{},p.profile());
 await entry.reply(read());assert.ok(entry.btn('去广场找地瓜')&&entry.btn('领取五彩环圆桌'));
 entry.btn('回报名处').click();assert.ok(entry.btn('纪念家具'));
 p.visit('square');const order=legacy();assert.equal(square().summer.books.gala.stationOnly,false);
 p.visit('1');send(claim());assert.ok(status().started);
 p.visit('square');assert.throws(()=>act(order),{code:'SUMMER_STATION'});
 const raw=square();delete raw.summer.books.gala.stationOnly;
 const ui=counter('gala','square','',{},p.profile());
 await ui.reply(raw);assert.ok(ui.btn('刷新'));assert.ok(!ui.btn('免费领取一套'));
 tick(3*day);p.visit('1');const view=read();
 assert.equal(view.sports.closing.next,'30020002');assert.equal(view.sports.closing.original,false);
 const result=send(claim());assert.equal(result.profile.inventory.furniture.length,2);
 assert.throws(()=>send(claim()),{code:'SPORTS_SOUVENIR_DAILY'});
});
