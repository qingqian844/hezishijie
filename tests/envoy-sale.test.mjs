import counter from './helpers/scene-counter.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

function shop(t,options){
 const x=sceneActivity(t,options),{db,store}=x;
 const p=x.player('青藤','4'),a=p.account;
 const read=()=>store.getEnvoySale(a,p.context);
 function enroll(){
  p.visit('midao');
  store.yinweiMissionAction(a,{action:'guard',missionId:1});
  store.kuntaAction(a,{action:'enroll',requestId:randomUUID(),expectedRevision:0});
  p.visit('4');
 }
 function claim(){
  const {trial:{ticket,day,slot}}=store.getDreamTrial(a,p.context);
  store.dreamTrialAction(a,{action:'claim',day,slot,ticket,requestId:randomUUID(),confirmed:true},p.context);
 }
 const fund=(quantity=400)=>{
  db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(quantity*1000,a);
  store.exchangeBoxCrystals(a,{quantity,requestId:randomUUID(),coinsPerCrystal:1000});
 };
 function order(i){
  const {sale:{ticket,goods}}=read(),{id:itemId,price}=goods[i];
  return {action:'buy',confirmed:true,requestId:randomUUID(),currency:'crystals',price,itemId,ticket};
 }
 const buy=body=>store.envoySaleAction(a,body,p.context);
 const records=()=>db.prepare("SELECT count(*) n FROM box_crystal_shop_receipts WHERE account=?").get(a).n;
 return {...x,p,a,read,enroll,claim,fund,order,buy,records};
}

test('十一月八折 · 四件落入各自仓库，不耗密令、不自动用卡，重放只读原单',t=>{
 const {store,p,a,read,claim,enroll,fund,order,buy,tick,now,records}=shop(t);
 enroll();claim();fund();
 assert.deepEqual(read().sale.goods.map(g=>[g.itemId,g.name,g.listPrice,g.price]),[
  ['14394','春天藤蔓床',159,127],['speed-6h','急速菠菠生长剂',149,119],
  ['60000003','10次双倍经验卡',50,40],['60040009','山药',23,18]]);
 const original=read(),commands=[],receipts=[];
 let balance=400;
 for(const i of [0,1,2,3]){
  const cmd=order(i),before=read(),r=buy(cmd);
  assert.equal(r.replayed,false);assert.equal(r.receipt.balanceBefore,balance);
  assert.equal(r.receipt.balanceAfter,balance-=cmd.price);assert.equal(r.boxCrystals.balance,balance);
  assert.equal(r.receipt.held,before.sale.goods[i].stock+(i===2?10:1));
  assert.equal(r.sale.goods[i].stock,r.receipt.held);
  assert.equal(r.sale.last.id,cmd.itemId);assert.equal(r.sale.last.balance,balance);
  assert.equal(r.boxCrystals.mallPoints,original.boxCrystals.mallPoints);
  assert.equal(r.kuntaUpdated?.revision,i===2?store.getKunta(a).kunta.revision:undefined);
  commands.push(cmd);receipts.push(r.receipt);
 }
 assert.equal(balance,96);assert.equal(records(),4);
 assert.deepEqual(p.profile().inventory.furniture.at(-1),['14394','春天藤蔓床',0,'Infinity']);
 assert.deepEqual(p.profile().inventory.items.at(-1),['山药','60040009',3]);
 assert.equal(store.getFarm(a).farm.supplies.stock['speed-6h'],1);
 assert.equal(store.getKunta(a).kunta.supplies.stock['60000003'],10);
 assert.equal(store.getKunta(a).kunta.supplies.active,null);
 assert.equal(store.getKunta(a).kunta.secretOrders,0);
 tick(read().sale.expiresAt-now());
 const after=read();
 for(const [i,cmd] of commands.entries()){
  const r=buy(cmd);assert.equal(r.replayed,true);
  assert.deepEqual(r.receipt,receipts[i]);assert.deepEqual(r.sale,after.sale);
 }
 assert.equal(records(),4);assert.deepEqual(read(),after);
 assert.throws(()=>buy({...commands[3],price:1}),{code:'SALE_CONFLICT'});
 assert.throws(()=>buy({...commands[1],ticket:commands[3].ticket}),{code:'SALE_CONFLICT'});
 assert.throws(()=>buy(order(3)),{code:'SALE_EXPIRED'});
});

test('八折购买 · 校验报价、资格与钱包版本，新人未入队和库存溢出时整单回滚',t=>{
 let pause=false;
 const {db,a,read,claim,enroll,fund,order,buy,records}=shop(t,{isDeploymentDraining:()=>pause});
 assert.throws(()=>buy(order(0)),{code:'BOX_CRYSTAL_INSUFFICIENT'});
 fund(1000);assert.throws(()=>buy(order(0)),{code:'SALE_EXPIRED'});
 claim();const c=order(1);
 for(const patch of [{price:1},{currency:'coins'},{amount:1},{confirmed:false},{itemId:'14394'}])
  assert.throws(()=>buy({...c,...patch}),{code:patch.price?'BOX_CRYSTAL_SHOP_PRICE_CHANGED':'SALE_FIELDS'});
 pause=true;assert.throws(()=>buy(c),{code:'SALE_PAUSE'});pause=false;
 assert.throws(()=>buy(order(2)),{code:'SALE_ENROLL'});
 assert.equal(read().boxCrystals.balance,1000);assert.equal(records(),0);
 enroll();assert.throws(()=>buy(c),{code:'SALE_STALE'});
 db.prepare("UPDATE kunta_state SET data=json_set(data,'$.cardStock',json_object('60000003',91)) WHERE account=?").run(a);
 const full=read();assert.throws(()=>buy(order(2)),{code:'KUNTA_SUPPLY_LIMIT'});
 assert.deepEqual(read(),full);assert.equal(records(),0);
 buy(order(1));
 db.prepare("UPDATE farms SET data=json_set(data,'$.supplies.stock.speed-6h',9999) WHERE account=?").run(a);
 const bag=read();assert.throws(()=>buy(order(1)),{code:'FARM_SUPPLY_CAPACITY'});
 assert.deepEqual(read(),bag);assert.equal(records(),1);
});

test('城东购物 · 并发双击、另一窗口、旧站台、跨角色和断线复核',async t=>{
 const x=shop(t),{a,p,read,player,actors,claim,order,fund,records}=x;
 const api=await activityApi(t,x),post=cmd=>api(p,'envoy-sale/action',cmd);
 assert.equal((await api(null,'envoy-sale')).status,401);
 assert.equal((await api(p,'envoy-sale?price=1')).status,400);
 claim();fund();const cmd=order(3),stale=order(3);
 assert.deepEqual((await api(p,'envoy-sale')).sale,read().sale);
 const rows=await Promise.all([post(cmd),post(cmd)]);
 assert.deepEqual(rows.map(v=>v.replayed).sort(),[false,true]);
 assert.deepEqual(rows[0].receipt,rows[1].receipt);
 assert.equal((await post(stale)).code,'SALE_STALE');
 assert.equal((await post({...order(2),requestId:cmd.requestId})).code,'BOX_CRYSTAL_REQUEST_REUSED');
 const other=player('青萝','4');
 assert.equal((await api(other,'envoy-sale/action',cmd)).code,'BOX_CRYSTAL_INSUFFICIENT');
 const next=order(3);
 p.visit('1');assert.equal((await post(next)).code,'SALE_PLACE');
 p.visit('4',20);assert.equal((await post(next)).code,'SALE_STALE');
 assert.equal((await post(cmd)).code,'SALE_CONFLICT');
 actors.get(a).owner=other.account;assert.equal((await post(next)).code,'SALE_ROOM');
 actors.delete(a);assert.equal((await post(next)).code,'SALE_ROOM');
 assert.equal(records(),1);
});

test('城东购物 · 双击只交一次，掉线后再查同一张收据并带回道场',async t=>{
 const x=shop(t),{p,enroll,claim,fund,records}=x;
 enroll();claim();fund();
 const call=await activityApi(t,x),ui=counter('envoy-sale','4','',{},p.profile());
 await ui.reply(await call(p,'envoy-sale'));
 const old=ui.btn('18 盒晶购买');old.click();ui.btn('再想想').click();old.click();
 assert.equal(ui.requests.length,1);
 ui.btn('18 盒晶购买').click();const confirm=ui.btn('确定');confirm.click();confirm.click();
 assert.equal(ui.requests.length,2);const req=ui.requests.at(-1).body;
 assert.equal((await call(p,'envoy-sale/action',req)).status,200);
 ui.pending.shift().reject(Error('网络中断'));await new Promise(resolve=>setImmediate(resolve));
 ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,req);
 await ui.reply(await call(p,'envoy-sale/action',req));
 assert.match(ui.byId('hint').textContent,/已核对原收据/);
 assert.equal(ui.adopted.length,1);assert.equal(records(),1);
 ui.btn('道场行囊').click();assert.equal(ui.messages[0].destination,'pack');assert.equal(ui.messages[0].target.scene,'4');
});

test('城东购物 · 钱包、原价、库存、入包、收据有矛盾时不显示成功',async t=>{
 const {claim,fund,read,buy,order}=shop(t);
 claim();fund();const first=read(),result=buy(order(0));
 for(const change of [r=>r.boxCrystals.balance++,r=>r.boxCrystals.revision++,r=>r.sale.goods[0].listPrice+=5,
  r=>r.sale.goods[0].stock++,r=>r.sale.last.price++,r=>r.sale.ticket=first.sale.ticket,
  r=>r.receipt.held++,r=>r.receipt.balanceAfter++,r=>r.receipt.ticket='x',r=>r.receipt.crystalsSpent++,
  r=>r.profile.inventory.furniture.pop(),r=>r.sale.goods.reverse(),r=>r.sale.server++]){
  const ui=counter('envoy-sale','4','',{},structuredClone(first.profile));
  await ui.reply(structuredClone(first));
  ui.btn('127 盒晶购买').click();ui.btn('确定').click();
  const bad=structuredClone(result);bad.receipt.requestId=ui.requests.at(-1).body.requestId;
  change(bad);await ui.reply(bad);
  assert.equal(ui.adopted.length,0);assert.match(ui.byId('hint').textContent,/收据没有核对/);
 }
});
