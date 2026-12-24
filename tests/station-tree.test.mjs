import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import {createStore} from '../server/store.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';

const start=Date.parse('2026-12-20T00:00:00+08:00'),end=Date.parse('2027-01-10T00:00:00+08:00');
const cap=['10357','欢乐圣诞帽',0,'Infinity','station-tree-v1'];
function setup(t,options={}){
  const g=sceneActivity(t,options),{store,player,db}=g;
  g.tick(start-g.now());
  const a=player('月台雪花','1'),b=player('小暖炉','1');
  const read=(p=a)=>store.getStationTree(p.account,p.context);
  const order=()=>({action:'claim',item:'10357',server:1,season:2026,requestId:randomUUID(),confirmed:true});
  const send=(body=order(),p=a)=>store.stationTreeAction(p.account,body,p.context);
  const rows=()=>db.prepare('SELECT * FROM station_tree_hats ORDER BY rowid').all();
  return {...g,a,b,read,order,send,rows};
}

test('神奇圣诞树 · 只读预告、北京时间零点和跨年延期，同一盒号只领一顶',t=>{
  const {a,b,order,send,read,tick,now,rows}=setup(t);
  tick(-1);assert.equal(read().tree.window,null);assert.deepEqual(rows(),[]);
  assert.throws(()=>send(),{code:'STATION_TREE_CLOSED'});
  tick(1);assert.equal(read().tree.window.last-read().tree.window.first+1,21);
  const first=order(),receipt=send(first).receipt;
  assert.equal(receipt.at,start);assert.equal(read().tree.wearing,false);
  tick(end-now()-1);assert.equal(read(b).tree.window.season,2026);
  assert.equal(send(order(),b).receipt.at,end-1);
  tick(1);assert.equal(read().tree.window,null);assert.throws(()=>send(),{code:'STATION_TREE_CLOSED'});
  assert.deepEqual(send(first).receipt,receipt);
  tick(365*86400000-(end-start));assert.equal(read().tree.window.season,2027);
  assert.throws(()=>send({...order(),season:2027}),{code:'STATION_TREE_OWNED'});
  assert.throws(()=>send({...first,season:2027}),{code:'STATION_TREE_ORDER'});
  assert.equal(rows().length,2);assert.deepEqual(a.profile().inventory.caps.at(-1),cap);
});

test('神奇圣诞树 · 不替换旧牌圣诞帽，不扣钱，不自动穿戴，活动帽不可寄售',async t=>{
  const g=setup(t),{a,send,read,store,db,b}=g,call=await activityApi(t,g);
  const old=await call(a,'claims',{claim:'christmas'});assert.equal(old.item.id,'10084');
  store.updateProfile(a.account,{outfit:{hat:'10084'}});
  const before=a.profile(),crystals=store.getBoxCrystals(a.account).boxCrystals.balance;
  const r=send();assert.equal(r.replayed,false);assert.equal(r.tree.owned,true);assert.equal(r.tree.wearing,false);
  assert.equal(r.profile.coins,before.coins);assert.equal(store.getBoxCrystals(a.account).boxCrystals.balance,crystals);
  assert.deepEqual(r.profile.inventory.caps,[...before.inventory.caps,cap]);
  assert.deepEqual(r.profile.outfit,before.outfit);assert.equal(r.profile.outfit.hat,'10084');
  assert.equal(fleaItemDescriptor('caps',cap),null);
  store.updateProfile(a.account,{outfit:{hat:'10357'}});assert.equal(read().tree.wearing,true);
  const p=b.profile();p.inventory.caps.push(cap.slice(0,4));
  db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),b.account);
  assert.equal(read(b).tree.owned,true);assert.throws(()=>send(undefined,b),{code:'STATION_TREE_OWNED'});
});

test('神奇圣诞树 · 同站、同场、本人确认，暂停和同时领取不重发',async t=>{
  let drain=false;
  const g=setup(t,{isDeploymentDraining:()=>drain}),{a,b,actors,order,rows,store,send}=g;
  const call=await activityApi(t,g),get=p=>call(p,'station-tree'),post=body=>call(a,'station-tree/action',body);
  const req=order(),live=actors.get(a.account);
  assert.equal((await get(null)).status,401);assert.equal((await call(a,'station-tree?owner=3')).status,400);
  assert.equal((await call(a,'station-tree/action',req,'https://invalid.example')).status,403);
  for(const patch of [{action:'buy'},{server:'1'},{season:0.5},{item:'10084'},{confirmed:1},{bonus:99},
    {requestId:''},{account:b.account},{price:0}])assert.equal((await post({...req,...patch})).status,400);
  for(const [key,value] of [['server',2],['owner',b.account],['teamId',7],['scene','4']]){
    const old=live[key];live[key]=value;assert.equal((await get(a)).code,'STATION_TREE_ROOM');live[key]=old;
  }
  assert.throws(()=>store.stationTreeAction(a.account,req,store.createSession(a.account)),{code:'STATION_TREE_ROOM'});
  a.visit('4');assert.throws(()=>send(req),{code:'STATION_TREE_ROOM'});
  a.visit('1',2);assert.throws(()=>send(req),{code:'STATION_TREE_STATION'});a.visit('1');
  drain=true;assert.equal((await post(req)).status,503);drain=false;assert.deepEqual(rows(),[]);
  const pair=await Promise.all([post(req),post(req)]);
  assert.deepEqual(pair.map(v=>v.replayed).sort(),[false,true]);assert.deepEqual(pair[0].receipt,pair[1].receipt);
  assert.equal((await post(order())).code,'STATION_TREE_OWNED');
  drain=true;assert.equal((await post(req)).replayed,true);
  assert.equal(rows().length,1);
});

test('神奇圣诞树 · 写入失败同时撤回收据与帽子，重启后戴着帽子仍能核对',t=>{
  const {a,db,read,order,send,store,actors,filename,now,rows}=setup(t);
  const req=order(),initial=a.profile().inventory.caps;
  db.exec("CREATE TRIGGER failHat BEFORE UPDATE OF profile ON users BEGIN SELECT RAISE(ABORT,'tree rollback'); END");
  assert.throws(()=>send(req),/tree rollback/);db.exec('DROP TRIGGER failHat');
  assert.deepEqual(a.profile().inventory.caps,initial);assert.equal(read().tree.claim,null);
  const {receipt}=send(req);store.updateProfile(a.account,{outfit:{hat:'10357'}});
  const boot=createStore({filename,now,getLiveActor:id=>actors.get(id)});
  try{
    const r=boot.stationTreeAction(a.account,req,a.context);
    assert.deepEqual(r.receipt,receipt);assert.ok(r.replayed&&r.tree.wearing);
    assert.deepEqual(r.profile.inventory.caps,[...initial,cap]);assert.equal(rows().length,1);
  }finally{boot.close();}
});

test('神奇圣诞树 · 取消不领，确认单发，错服、错帽、错收据都不能覆盖背包',async t=>{
  const {a,read,send}=setup(t),open=()=>counter('station-tree','1','',{},a.profile());
  const ui=open(),claim='免费领取欢乐圣诞帽',pack='去背包看帽子';
  await ui.reply(read());ui.btn(claim).click();ui.btn('再想想').click();assert.equal(ui.requests.length,1);
  ui.btn(claim).click();const yes=ui.btn('确定');yes.click();yes.click();
  assert.equal(ui.requests.length,2);
  const r=send(ui.requests.at(-1).body);await ui.reply(r);
  assert.equal(ui.adopted.length,1);assert.equal(ui.btn(claim),undefined);
  ui.btn(pack).click();assert.equal(ui.messages[0].destination,'10357');assert.equal(ui.messages[0].rule,'stationTree');
  for(const change of [d=>d.tree.item='10084',d=>d.tree.server++,d=>d.tree.day++,d=>d.tree.window.last--,
    d=>d.tree.claim.item='10084',d=>d.profile.inventory.caps=[],d=>d.tree.account='other',d=>d.tree.wearing=true,
    d=>d.tree.supplies=null,d=>d.tree.supplies.today=4,d=>d.tree.supplies.counts['60033']++,d=>d.tree.supplies.earned=-1]){
    const view=open(),packet=read();change(packet);await view.reply(packet);
    assert.equal(view.btn(pack),undefined);assert.equal(view.adopted.length,0);
  }
});
