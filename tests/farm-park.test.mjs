import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createMarketWalletFixture,plain,settle} from './episode2-market-wallet-harness.mjs';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const day=86400000;
function park(t){
 const g=sceneActivity(t),{store,player,actors,db}=g;
 const a=player('米粒','4'),b=player('星光','4');
 const pass=(p=a)=>{
  p.visit('4');
  const {day,slot,ticket}=store.getDreamTrial(p.account,p.context).trial;
  return store.dreamTrialAction(p.account,{action:'claim',confirmed:true,requestId:randomUUID(),day,slot,ticket},p.context);
 };
 function farm(p=a,owner=p){
  p.visit('farm');actors.get(p.account).owner=owner.account;
  store.savePosition(p.account,{server:1,scene:'farm',visitOwner:owner.account});
 }
 const read=(p=a,owner=a)=>store.getFarm(p.account,owner.account).farm.supplies;
 const claim=(p=a)=>{
  const s=read(p,p);
  return {action:'claimPark',requestId:randomUUID(),confirmed:true,supplyId:'park',leaseUntil:s.leases.park??null,trialUntil:s.parkGift.trialUntil};
 };
 const act=(body,p=a)=>store.farmAction(p.account,body,p.context);
 const equip=supplyId=>act({action:'setLandscape',supplyId,requestId:randomUUID()});
 const count=()=>db.prepare("SELECT count(*) n FROM farm_receipts WHERE action='claimPark'").get().n;
 const wallet=()=>store.getBoxCrystals(a.account).boxCrystals;
 function fund(){
  db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',1300000) WHERE account=?").run(a.account);
  store.exchangeBoxCrystals(a.account,{quantity:1250,coinsPerCrystal:1000,requestId:randomUUID()});
 }
 const buy=()=>act({action:'buySupply',quantity:1,supplyId:'park',currency:'crystals',unitPrice:99,requestId:randomUUID()});
 return {...g,a,b,pass,farm,read,claim,act,equip,count,wallet,fund,buy};
}

test('乐园赠礼 · 本人免费领取不自动换装，访客只看到实景，体验到期不清背景，重启仍可核对',t=>{
 const {a,b,pass,farm,read,claim,act,equip,count,wallet,now,tick,filename,actors}=park(t);
 pass();farm();const body=claim(),before=a.profile(),funds=wallet();
 const r=act(body),end=now()+30*day;
 assert.equal(r.supply.cost,0);assert.equal(r.supply.expiresAt,end);assert.equal(r.supply.walletReceipt,undefined);
 assert.equal(read().active,null);assert.deepEqual(read(b),{active:null,expiresAt:null});
 assert.deepEqual(a.profile(),before);assert.deepEqual(wallet(),funds);assert.equal(count(),1);
 equip('park');assert.deepEqual(read(b),{active:'park',expiresAt:end});
 tick(day);assert.equal(read().parkGift.trialUntil,null);assert.equal(read().active,'park');
 equip('default');assert.equal(read().active,null);equip('park');
 tick(29*day);assert.equal(read().active,null);assert.deepEqual(read().leases,{});
 assert.throws(()=>equip('park'),{code:'FARM_LANDSCAPE_EXPIRED'});
 const boot=createStore({filename,now,getLiveActor:id=>actors.get(id)});
 try{
  const again=boot.farmAction(a.account,body,a.context);
  assert.equal(again.replayed,true);assert.equal(again.receiptId,r.receiptId);
  assert.equal(again.farm.supplies.parkGift.claim.expiresAt,end);assert.equal(again.farm.supplies.active,null);
 }finally{boot.close();}
 assert.equal(count(),1);
});

test('乐园赠礼 · 必须本人在场，过期、他人农场、换站、并发领取和账本写入失败',async t=>{
 const g=park(t),{a,b,pass,farm,claim,read,act,actors,db,count,now,tick}=g;
 const call=await activityApi(t,g),post=(body,p=a)=>call(p,'farm/action',body);
 farm();assert.throws(()=>act({...claim(),trialUntil:now()+day}),{code:'FARM_PARK_TRIAL'});
 pass();farm();const order=claim();
 for(const tweak of [{supplyId:'snow'},{trialUntil:null},{confirmed:false},{leaseUntil:1},{quantity:2},{owner:b.account},{days:99}]){
  assert.throws(()=>act({...order,...tweak}));
 }
 farm(b,a);assert.equal((await post(order,b)).code,'FARM_PARK_ROOM');
 farm(a,b);assert.equal((await post(order)).code,'FARM_PARK_ROOM');
 farm();actors.get(a.account).server=2;assert.equal((await post(order)).code,'FARM_PARK_ROOM');farm();
 const before=read();
 db.exec("CREATE TRIGGER parkAbort BEFORE UPDATE ON farms BEGIN SELECT RAISE(ABORT,'no park saved'); END");
 assert.throws(()=>act(order),/no park saved/);db.exec('DROP TRIGGER parkAbort');
 assert.equal(count(),0);assert.deepEqual(read(),before);
 const both=await Promise.all([post(order),post(claim())]);
 assert.deepEqual(both.map(r=>r.status).sort(),[200,409]);
 assert.equal(both.find(r=>r.status===409).code,'FARM_PARK_TAKEN');assert.equal(count(),1);
 const original=both.find(r=>r.status===200).supply.intent;
 assert.equal((await post(original)).replayed,true);
 assert.equal((await post({...original,trialUntil:now()})).code,'FARM_SUPPLY_CONFLICT');
 assert.equal((await post({action:'setLandscape',supplyId:'park',requestId:original.requestId})).code,'FARM_SUPPLY_CONFLICT');
 pass(b);farm(b);const other=claim(b);tick(day);
 assert.throws(()=>act(other,b),{code:'FARM_PARK_TRIAL'});assert.equal(count(),1);
});

test('乐园赠礼 · 已购期限顺延、变化重确认、过期后不自动启用、总时长不越 360 天',t=>{
 const {pass,farm,claim,act,equip,wallet,read,fund,buy,count}=park(t);
 pass();farm();fund();
 const old=claim();buy();assert.throws(()=>act(old),{code:'FARM_PARK_CHANGED'});
 equip('park');const before=wallet(),paidEnd=read().expiresAt;
 const receipt=act(claim());
 assert.equal(receipt.supply.from,paidEnd);assert.equal(read().expiresAt,paidEnd+30*day);
 assert.deepEqual(wallet(),before);
 buy();assert.equal(read().expiresAt,paidEnd+60*day);assert.equal(count(),1);
 const h=park(t);h.farm();h.fund();
 for(let i=0;i<12;i++)h.buy();
 h.equip('park');h.pass();h.farm();const full=h.wallet();
 assert.throws(()=>h.act(h.claim()),{code:'FARM_SUPPLY_LEASE_LIMIT'});
 assert.deepEqual(h.wallet(),full);assert.equal(h.count(),0);
 h.tick(360*day);h.a.visit('1');
 const st=h.store.getStationTrial(h.a.account,h.a.context).station;
 const begin=h.store.stationTrialAction(h.a.account,{action:'start',windowStart:null,ticket:st.ticket,requestId:randomUUID(),confirmed:true},h.a.context);
 h.store.stationTrialAction(h.a.account,{action:'claim',windowStart:begin.station.windowStart,ticket:begin.station.ticket,requestId:randomUUID(),confirmed:true},h.a.context);
 h.farm();h.act(h.claim());assert.equal(h.read().active,null);
 assert.equal(h.read().leases.park,h.now()+30*day);assert.equal(h.count(),1);
});

test('乐园赠礼 · 市场与仓库均须确认，错单后以同一编号重查，不触发购买或换装',async t=>{
 const g=park(t),{a,pass,store,farm,act,count,read}=g;
 pass();farm();
 const h=await createMarketWalletFixture({profile:a.profile(),farmSnapshot:store.getFarm(a.account).farm});
 t.after(()=>h.cleanup());
 const click=name=>{const b=h.label(name);assert.ok(b&&!b.disabled,name);b.click();};
 h.showMarket();await h.replyWalletReads(0);
 click('背景');await h.replyWalletReads(0);click('密使乐园赠礼');click('返回');await h.replyWalletReads(0);
 assert.equal(h.posts().length,0);click('密使乐园赠礼');click('确认领取背景');
 const req=h.posts().at(-1),intent=plain(req.options.body);
 assert.equal(intent.action,'claimPark');assert.equal(intent.confirmed,true);
 const data=act(intent);assert.equal(count(),1);
 req.resolve({...data,supply:{...data.supply,cost:99}});await settle();
 assert.ok(!h.label('去背景仓库'));
 const saved=h.context.sessionStorage.getItem('box-farm-supplies-v1');
 assert.ok(saved?.includes(intent.requestId));
 const after=await createMarketWalletFixture({profile:a.profile(),farmSnapshot:store.getFarm(a.account).farm,
   savedSession:[['box-farm-supplies-v1',saved]]});
 t.after(()=>after.cleanup());after.farm.showDrawer('backgrounds');after.label('密使乐园赠礼').click();
 after.label('核对乐园收据').click();
 const retry=after.posts().at(-1);assert.deepEqual(plain(retry.options.body),intent);
 retry.resolve(act(intent));await settle();assert.ok(after.label('去背景仓库'));
 after.label('去背景仓库').click();assert.ok(after.label('预览主题乐园'));
 assert.equal(after.posts().length,1);assert.equal(read().active,null);assert.equal(count(),1);
});
