import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import * as IslandBoard from '../public/legacy/canvas/island/board.mjs';

function shelf(t,options){
 const x=sceneActivity(t,options),{db,store}=x;
 const p=x.player('双星','termitarium'),a=p.account;
 db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',501000) WHERE account=?").run(a);
 const fund=()=>store.exchangeBoxCrystals(a,{quantity:500,requestId:randomUUID(),coinsPerCrystal:1000});
 const read=()=>store.getIsland(a,p.context);
 const order=()=>{
  const {gemini:{ticket,price},island:{server,scene}}=read();
  return {action:'ant-hat',requestId:randomUUID(),ticket,price,item:'10243',currency:'crystals',server,scene,confirmed:true};
 };
 const claim=()=>{
  p.visit('4');const {trial:{day,slot,ticket}}=store.getDreamTrial(a,p.context);
  store.dreamTrialAction(a,{action:'claim',day,slot,ticket,requestId:randomUUID(),confirmed:true},p.context);
  p.visit('termitarium');
 };
 const buy=body=>store.islandAction(a,body,p.context);
 const standard=(requestId=randomUUID())=>store.purchase(a,'10243',{currency:'crystals',price:199,requestId});
 return {...x,p,a,order,claim,fund,read,buy,standard};
}

test('双子座 · 仅白蚁窝上架，普通价和密使八折都与商城共用帽子和积分',t=>{
 for(const member of [true,false]){
  const {fund,p,read,claim,order,buy,standard,tick,store,a}=shelf(t);
  const price=member?159:199;
  assert.throws(()=>buy(order()),{code:'BOX_CRYSTAL_INSUFFICIENT'});
  fund();if(member)claim();
  const cmd=order(),r=buy(cmd);
  assert.equal(r.receipt.price,price);assert.equal(r.receipt.payment.crystalsSpent,price);
  assert.equal(r.gemini.owned,true);assert.equal(r.gemini.listed,false);
  assert.equal(r.boxCrystals.balance,500-price);assert.equal(r.boxCrystals.mallPoints,20);
  assert.deepEqual(p.profile().inventory.caps.at(-1),['10243','双子座',0,'Infinity']);
  assert.throws(()=>standard(),{code:'ALREADY_OWNED'});
  assert.throws(()=>standard(cmd.requestId),{code:'BOX_CRYSTAL_REQUEST_REUSED'});
  assert.throws(()=>buy(order()),{code:'ISLAND_OWNED'});
  tick(86400001);
  const rep=buy(cmd);assert.equal(rep.replayed,true);assert.deepEqual(rep.receipt,r.receipt);
  assert.equal(rep.gemini.price,199);assert.deepEqual(read().boxCrystals,r.boxCrystals);
  store.savePosition(a,{scene:'shichang01',server:1,visitOwner:a});
  const market=fields=>store.fleaAction(a,{zone:1,requestId:randomUUID(),expectedVersion:store.getFlea(a,1).flea.version,...fields});
  const {stall}=market({action:'rent',slot:1});
  market({action:'list',stallId:stall.stallId,category:'caps',itemId:'10243',quantity:1,unitPrice:20});
  p.visit('termitarium');assert.equal(read().gemini.listed,true);
  assert.throws(()=>buy(order()),{code:'ISLAND_OWNED'});
  assert.equal(buy(cmd).replayed,true);
  assert.equal(read().profile.inventory.caps.some(row=>row[0]==='10243'),false);
  p.visit('4');assert.equal(read().gemini,undefined);assert.throws(()=>buy(cmd),{code:'ISLAND_ROOM'});
 }
});

test('双子座 · 体验开通、到期、跨站、旧钱包均须重新报价，普通商城已经买过的不能重购',t=>{
 let draining=false;
 const {p,claim,order,read,buy,fund,tick,now,standard,db}=shelf(t,{isDeploymentDraining:()=>draining});
 const old=order();fund();
 assert.throws(()=>buy(old),{code:'ISLAND_QUOTE'});
 const full=order();claim();
 assert.throws(()=>buy(full),{code:'ISLAND_QUOTE'});
 const cmd=order();
 for(const patch of [{confirmed:false},{currency:'coins'},{item:'10245'},{price:-1},{bonus:3}])
  assert.throws(()=>buy({...cmd,...patch}),{status:400});
 assert.throws(()=>buy({...cmd,price:1}),{code:'ISLAND_QUOTE'});
 draining=true;assert.throws(()=>buy(cmd),{code:'ISLAND_PAUSE'});draining=false;
 p.visit('termitarium',12);assert.throws(()=>buy(cmd),{code:'ISLAND_ROOM'});
 p.visit('termitarium');tick(read().gemini.expiresAt-now());
 assert.throws(()=>buy(cmd),{code:'ISLAND_QUOTE'});
 const before=read();assert.equal(before.boxCrystals.balance,500);
 db.exec("CREATE TRIGGER reject_hat BEFORE INSERT ON island_receipts BEGIN SELECT RAISE(ABORT,'checkout rollback'); END");
 assert.throws(()=>buy(order()),/checkout rollback/);assert.deepEqual(read(),before);
 const current=order();standard(current.requestId);
 assert.throws(()=>buy(order()),{code:'ISLAND_OWNED'});
 assert.equal(read().boxCrystals.balance,301);assert.equal(read().boxCrystals.mallPoints,20);
});

test('蚂蚁商城 · 双击、响应丢失、重新核对、定位盒帽与错误收据',async t=>{
 const x=shelf(t),{p,fund,claim,read}=x;
 fund();claim();const call=await activityApi(t,x);
 const initial=await call(p,'island');
 const open=async()=>{
  const ui=counter('island','termitarium','#shop',{IslandBoard},structuredClone(initial.profile));
  await ui.reply(structuredClone(initial));ui.btn('星座盒帽').click();return ui;
 };
 const ui=await open();
 ui.btn('购买双子座').click();ui.btn('再想想').click();assert.equal(ui.requests.length,1);
 ui.btn('购买双子座').click();const yes=ui.btn('确定');yes.click();yes.click();assert.equal(ui.requests.length,2);
 const cmd=ui.requests.at(-1).body,post=()=>call(p,'island/action',cmd);
 const first=await post();assert.equal(first.status,200);assert.equal(first.boxCrystals.balance,341);
 ui.pending.shift().reject(Error('断线'));await new Promise(resolve=>setImmediate(resolve));
 ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,cmd);await ui.reply(await post());
 assert.match(ui.byId('hint').textContent,/原收据/);assert.equal(ui.adopted.length,1);
 ui.btn('去背包试戴').click();assert.equal(ui.messages.at(-1).destination,'10243');
 assert.equal(read().boxCrystals.balance,341);
 for(const change of [d=>d.boxCrystals.balance++,d=>d.receipt.payment.mallPointsAwarded++,
  d=>d.receipt.payment.crystalsSpent++,d=>d.receipt.payment.balanceBefore++,d=>d.gemini.owned=false,
  d=>d.profile.inventory.caps.pop(),d=>d.boxCrystals.revision++]){
  const view=await open();view.btn('购买双子座').click();view.btn('确定').click();
  const bad=structuredClone(first);bad.receipt.requestId=bad.receipt.payment.requestId=view.requests.at(-1).body.requestId;
  change(bad);await view.reply(bad);assert.equal(view.adopted.length,0);
  assert.match(view.byId('hint').textContent,/收据没有核对/);
 }
});
